/* Capa de sincronización (Supabase). Modo opcional: si no hay config, la app usa localStorage. */
(() => {
  const URL = (window.MITIENDA_SUPABASE_URL || '').trim();
  const KEY = (window.MITIENDA_SUPABASE_ANON_KEY || '').trim();
  const habilitada = !!(URL && KEY && !URL.includes('PEGA_AQUI'));

  let cliente = null;
  let tiendaId = null;
  let canal = null;
  let usuario = null;

  async function cargarCliente() {
    if (cliente) return cliente;
    const mod = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
    cliente = mod.createClient(URL, KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    return cliente;
  }

  function normalizarProducto(p) {
    return {
      id: String(p.id),
      nombre: String(p.nombre || 'Producto sin nombre'),
      precio: Math.max(0, Number(p.precio) || 0),
      moneda: p.moneda === 'USD' ? 'USD' : 'Bs',
      stock: Math.max(0, Math.floor(Number(p.stock) || 0))
    };
  }

  function normalizarVenta(v) {
    const items = Array.isArray(v.items) ? v.items : [];
    const venta = {
      id: String(v.id),
      fecha: v.fecha || v.created_at || new Date().toISOString(),
      productoId: items[0] ? String(items[0].productoId || '') : '',
      nombre: items.length === 1 ? String(items[0].nombre || 'Producto') : (items.length ? `${items.length} productos` : 'Venta'),
      cantidad: items.reduce((s, i) => s + Math.max(1, Math.floor(Number(i.cantidad) || 1)), 0) || 1,
      precioUnitario: items.length === 1 ? Math.max(0, Number(items[0].precioUnitario) || 0) : 0,
      total: Math.max(0, Number(v.total) || 0),
      tipo: v.tipo === 'fiado' ? 'fiado' : 'contado',
      cliente: String(v.cliente || ''),
      tasaVenta: Math.max(0, Number(v.tasa_venta ?? v.tasaVenta) || 0),
      items: items.map((item) => {
        const cantidad = Math.max(1, Math.floor(Number(item.cantidad) || 1));
        const precioUnitario = Math.max(0, Number(item.precioUnitario) || 0);
        return {
          productoId: String(item.productoId || ''),
          nombre: String(item.nombre || 'Producto'),
          cantidad,
          moneda: item.moneda === 'USD' ? 'USD' : 'Bs',
          precioOriginal: Math.max(0, Number(item.precioOriginal) || precioUnitario || 0),
          precioUnitario,
          subtotal: Math.max(0, Number(item.subtotal) || Math.round((precioUnitario * cantidad + Number.EPSILON) * 100) / 100)
        };
      })
    };
    if (!venta.items.length) {
      venta.items = [{
        productoId: venta.productoId,
        nombre: venta.nombre,
        cantidad: venta.cantidad,
        moneda: 'Bs',
        precioOriginal: venta.precioUnitario,
        precioUnitario: venta.precioUnitario,
        subtotal: venta.total
      }];
    }
    return venta;
  }

  function normalizarMovimiento(m) {
    return {
      id: String(m.id),
      fecha: m.fecha || m.created_at || new Date().toISOString(),
      monto: Math.max(0, Number(m.monto) || 0),
      tipo: m.tipo === 'abono' ? 'abono' : 'cargo',
      detalle: String(m.detalle || ''),
      moneda: m.moneda === 'USD' ? 'USD' : 'Bs',
      montoOriginal: Math.max(0, Number(m.monto_original ?? m.montoOriginal) || Number(m.monto) || 0),
      tasa: Math.max(0, Number(m.tasa) || 0)
    };
  }

  async function sesion() {
    const sb = await cargarCliente();
    const { data } = await sb.auth.getSession();
    usuario = data.session ? data.session.user : null;
    return usuario;
  }

  async function entrar(email, password) {
    const sb = await cargarCliente();
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    usuario = data.user;
    return usuario;
  }

  async function registrar(email, password, nombreTienda) {
    const sb = await cargarCliente();
    const { data, error } = await sb.auth.signUp({
      email,
      password,
      options: { data: { store_name: nombreTienda || 'Mi Tienda' } }
    });
    if (error) throw error;
    usuario = data.user || (data.session && data.session.user) || null;
    // Si la confirmación de correo está desactivada habrá sesión.
    if (data.session) {
      await asegurarTienda(nombreTienda);
    }
    return { usuario, session: data.session };
  }

  async function salir() {
    const sb = await cargarCliente();
    await desuscribir();
    await sb.auth.signOut();
    usuario = null;
    tiendaId = null;
  }

  async function asegurarTienda(nombre) {
    const sb = await cargarCliente();
    const { data, error } = await sb.rpc('ensure_store', { p_nombre: nombre || 'Mi Tienda' });
    if (error) throw error;
    tiendaId = data;
    return tiendaId;
  }

  async function obtenerTienda() {
    const sb = await cargarCliente();
    const { data, error } = await sb.from('stores').select('id,nombre,owner_id').maybeSingle();
    if (error) throw error;
    if (data) tiendaId = data.id;
    return data;
  }

  async function cargarTodo() {
    const sb = await cargarCliente();
    if (!tiendaId) await asegurarTienda();
    const [prodRes, ventasRes, deudRes, movRes, cfgRes] = await Promise.all([
      sb.from('products').select('id,nombre,precio,moneda,stock').eq('activo', true).order('created_at', { ascending: true }),
      sb.from('sales').select('id,fecha,tipo,cliente,total,tasa_venta,items').order('fecha', { ascending: false }).limit(500),
      sb.from('debtors').select('id,nombre,deuda').order('nombre', { ascending: true }),
      sb.from('debt_movements').select('id,debtor_id,fecha,monto,tipo,detalle,moneda,monto_original,tasa').order('fecha', { ascending: false }).limit(1000),
      sb.from('store_config').select('tasa,fuente,actualizada').maybeSingle()
    ]);
    const primero = [prodRes, ventasRes, deudRes, movRes, cfgRes].find((r) => r.error);
    if (primero) throw primero.error;

    const movimientosPorDeudor = new Map();
    for (const m of (movRes.data || [])) {
      const lista = movimientosPorDeudor.get(m.debtor_id) || [];
      lista.push(normalizarMovimiento(m));
      movimientosPorDeudor.set(m.debtor_id, lista);
    }

    return {
      productos: (prodRes.data || []).map(normalizarProducto),
      ventas: (ventasRes.data || []).map(normalizarVenta),
      deudores: (deudRes.data || []).map((d) => ({
        id: String(d.id),
        nombre: String(d.nombre || 'Sin nombre'),
        deuda: Math.max(0, Number(d.deuda) || 0),
        movimientos: movimientosPorDeudor.get(d.id) || []
      })),
      config: {
        tasa: Math.max(0, Number(cfgRes.data && cfgRes.data.tasa) || 0),
        fuente: cfgRes.data && cfgRes.data.fuente === 'manual' ? 'manual' : (cfgRes.data && cfgRes.data.fuente === 'oficial' ? 'oficial' : ''),
        actualizada: cfgRes.data && cfgRes.data.actualizada ? String(cfgRes.data.actualizada) : ''
      }
    };
  }

  async function guardarProducto(producto, id) {
    const sb = await cargarCliente();
    const payload = {
      store_id: tiendaId,
      nombre: producto.nombre,
      precio: producto.precio,
      moneda: producto.moneda,
      stock: producto.stock,
      activo: true,
      updated_at: new Date().toISOString()
    };
    if (id) {
      const { error } = await sb.from('products').update(payload).eq('id', id).eq('store_id', tiendaId);
      if (error) throw error;
      return id;
    }
    const { data, error } = await sb.from('products').insert(payload).select('id').single();
    if (error) throw error;
    return data.id;
  }

  async function eliminarProducto(id) {
    const sb = await cargarCliente();
    const { error } = await sb.from('products').update({ activo: false, updated_at: new Date().toISOString() }).eq('id', id).eq('store_id', tiendaId);
    if (error) throw error;
  }

  async function confirmarVenta(items, tipo, cliente, tasaVenta) {
    const sb = await cargarCliente();
    const { data, error } = await sb.rpc('confirmar_venta', {
      p_items: items.map((i) => ({ productoId: i.productoId, cantidad: i.cantidad, nombre: i.nombre })),
      p_tipo: tipo,
      p_cliente: cliente || '',
      p_tasa_venta: tasaVenta || 0
    });
    if (error) throw error;
    return data;
  }

  async function guardarTasa(config) {
    const sb = await cargarCliente();
    const { error } = await sb.from('store_config').upsert({
      store_id: tiendaId,
      tasa: config.tasa,
      fuente: config.fuente || '',
      actualizada: config.actualizada || new Date().toISOString()
    });
    if (error) throw error;
  }

  async function registrarAbono(debtorId, montoOriginal, moneda, tasa) {
    const sb = await cargarCliente();
    const { data, error } = await sb.rpc('registrar_abono', {
      p_debtor_id: debtorId,
      p_monto_original: montoOriginal,
      p_moneda: moneda,
      p_tasa: tasa || 0
    });
    if (error) throw error;
    return data;
  }

  async function anotarDeuda(nombre, montoOriginal, moneda, tasa, detalle) {
    const sb = await cargarCliente();
    const tasaNum = Math.max(0, Number(tasa) || 0);
    const montoBs = moneda === 'USD' ? Math.round((montoOriginal * tasaNum + Number.EPSILON) * 100) / 100 : Math.round((montoOriginal + Number.EPSILON) * 100) / 100;
    const ahora = new Date().toISOString();

    const existente = await sb.from('debtors').select('id,deuda').eq('store_id', tiendaId).ilike('nombre', nombre).maybeSingle();
    if (existente.error) throw existente.error;

    let debtorId;
    if (existente.data) {
      debtorId = existente.data.id;
      const nueva = Math.round((Number(existente.data.deuda || 0) + montoBs + Number.EPSILON) * 100) / 100;
      const upd = await sb.from('debtors').update({ deuda: nueva, updated_at: ahora }).eq('id', debtorId).eq('store_id', tiendaId);
      if (upd.error) throw upd.error;
    } else {
      const ins = await sb.from('debtors').insert({ store_id: tiendaId, nombre, deuda: montoBs }).select('id').single();
      if (ins.error) throw ins.error;
      debtorId = ins.data.id;
    }

    const mov = await sb.from('debt_movements').insert({
      store_id: tiendaId,
      debtor_id: debtorId,
      fecha: ahora,
      monto: montoBs,
      tipo: 'cargo',
      detalle: detalle || 'Deuda anotada en tienda',
      moneda,
      monto_original: montoOriginal,
      tasa: tasaNum
    });
    if (mov.error) throw mov.error;
  }

  async function borrarDeudor(id) {
    const sb = await cargarCliente();
    const { error } = await sb.from('debtors').delete().eq('id', id).eq('store_id', tiendaId);
    if (error) throw error;
  }

  async function limpiarVentas() {
    const sb = await cargarCliente();
    const { error } = await sb.from('sales').delete().eq('store_id', tiendaId);
    if (error) throw error;
  }

  async function importarLocal(estado) {
    const sb = await cargarCliente();
    if (!tiendaId) await asegurarTienda();

    const config = estado && estado.config ? estado.config : { tasa: 0, fuente: '', actualizada: '' };
    await guardarTasa({
      tasa: Math.max(0, Number(config.tasa) || 0),
      fuente: config.fuente === 'manual' ? 'manual' : (config.fuente === 'oficial' ? 'oficial' : ''),
      actualizada: config.actualizada || null
    });

    const mapaProductos = new Map();
    for (const p of (estado.productos || [])) {
      const { data, error } = await sb.from('products').insert({
        store_id: tiendaId,
        nombre: p.nombre,
        precio: p.precio,
        moneda: p.moneda === 'USD' ? 'USD' : 'Bs',
        stock: Math.max(0, Math.floor(Number(p.stock) || 0)),
        activo: true
      }).select('id').single();
      if (error) throw error;
      mapaProductos.set(p.id, data.id);
    }

    const mapaDeudores = new Map();
    for (const d of (estado.deudores || [])) {
      const { data, error } = await sb.from('debtors').insert({
        store_id: tiendaId,
        nombre: d.nombre,
        deuda: Math.max(0, Number(d.deuda) || 0)
      }).select('id').single();
      if (error) throw error;
      mapaDeudores.set(d.id, data.id);
    }

    // Ventas (se insertan sin volver a descontar stock; ya quedó en productos).
    for (const v of (estado.ventas || []).slice().reverse()) {
      const { error } = await sb.from('sales').insert({
        store_id: tiendaId,
        fecha: v.fecha || new Date().toISOString(),
        tipo: v.tipo === 'fiado' ? 'fiado' : 'contado',
        cliente: v.cliente || '',
        total: Math.max(0, Number(v.total) || 0),
        tasa_venta: Math.max(0, Number(v.tasaVenta) || 0),
        items: (v.items || []).map((i) => ({
          productoId: mapaProductos.get(i.productoId) || i.productoId || null,
          nombre: i.nombre,
          cantidad: i.cantidad,
          moneda: i.moneda === 'USD' ? 'USD' : 'Bs',
          precioOriginal: i.precioOriginal,
          precioUnitario: i.precioUnitario,
          subtotal: i.subtotal
        }))
      });
      if (error) throw error;
    }

    for (const d of (estado.deudores || [])) {
      const debtorId = mapaDeudores.get(d.id);
      if (!debtorId) continue;
      for (const m of (d.movimientos || []).slice().reverse()) {
        const { error } = await sb.from('debt_movements').insert({
          store_id: tiendaId,
          debtor_id: debtorId,
          fecha: m.fecha || new Date().toISOString(),
          monto: Math.max(0, Number(m.monto) || 0),
          tipo: m.tipo === 'abono' ? 'abono' : 'cargo',
          detalle: m.detalle || '',
          moneda: m.moneda === 'USD' ? 'USD' : 'Bs',
          monto_original: Math.max(0, Number(m.montoOriginal) || Number(m.monto) || 0),
          tasa: Math.max(0, Number(m.tasa) || 0)
        });
        if (error) throw error;
      }
    }
  }

  async function suscribir(onCambio) {
    const sb = await cargarCliente();
    await desuscribir();
    if (!tiendaId) return;
    canal = sb.channel('tienda-' + tiendaId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products', filter: `store_id=eq.${tiendaId}` }, onCambio)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sales', filter: `store_id=eq.${tiendaId}` }, onCambio)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'debtors', filter: `store_id=eq.${tiendaId}` }, onCambio)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'debt_movements', filter: `store_id=eq.${tiendaId}` }, onCambio)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'store_config', filter: `store_id=eq.${tiendaId}` }, onCambio)
      .subscribe();
  }

  async function desuscribir() {
    if (canal) {
      try { await cliente.removeChannel(canal); } catch { /* noop */ }
      canal = null;
    }
  }

  function alCambiarAuth(cb) {
    cargarCliente().then((sb) => {
      sb.auth.onAuthStateChange((_evento, session) => {
        usuario = session ? session.user : null;
        cb(usuario);
      });
    });
  }

  window.TiendaNube = {
    habilitada,
    cargarCliente,
    sesion,
    entrar,
    registrar,
    salir,
    asegurarTienda,
    obtenerTienda,
    cargarTodo,
    guardarProducto,
    eliminarProducto,
    confirmarVenta,
    guardarTasa,
    registrarAbono,
    anotarDeuda,
    borrarDeudor,
    limpiarVentas,
    importarLocal,
    suscribir,
    desuscribir,
    alCambiarAuth,
    getUsuario: () => usuario,
    getTiendaId: () => tiendaId
  };
})();