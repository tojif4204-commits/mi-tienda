-- Mi Tienda: esquema multi-dispositivo / multi-tienda
-- Modelo: 1 cuenta = 1 tienda. La misma cuenta puede usarse en varios dispositivos.
-- Ejecuta este script en el SQL Editor de Supabase (una sola vez).

create extension if not exists pgcrypto;

-- Tiendas (una por cuenta/dueño)
create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  nombre text not null default 'Mi Tienda',
  created_at timestamptz not null default now()
);

-- Configuración por tienda (tasa BCV)
create table if not exists public.store_config (
  store_id uuid primary key references public.stores(id) on delete cascade,
  tasa numeric not null default 0,
  fuente text not null default '',
  actualizada timestamptz
);

-- Productos
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  nombre text not null,
  precio numeric not null default 0,
  moneda text not null default 'Bs' check (moneda in ('Bs','USD')),
  stock integer not null default 0,
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists products_store_idx on public.products(store_id);

-- Ventas (cabecera)
create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  fecha timestamptz not null default now(),
  tipo text not null default 'contado' check (tipo in ('contado','fiado')),
  cliente text not null default '',
  total numeric not null default 0,
  tasa_venta numeric not null default 0,
  items jsonb not null default '[]'::jsonb,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists sales_store_fecha_idx on public.sales(store_id, fecha desc);

-- Deudores (saldo actual)
create table if not exists public.debtors (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  nombre text not null,
  deuda numeric not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (store_id, nombre)
);
create index if not exists debtors_store_idx on public.debtors(store_id);

-- Movimientos de deuda (cargos/abonos)
create table if not exists public.debt_movements (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  debtor_id uuid not null references public.debtors(id) on delete cascade,
  fecha timestamptz not null default now(),
  monto numeric not null default 0,
  tipo text not null check (tipo in ('cargo','abono')),
  detalle text not null default '',
  moneda text not null default 'Bs' check (moneda in ('Bs','USD')),
  monto_original numeric not null default 0,
  tasa numeric not null default 0,
  sale_id uuid references public.sales(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists debt_movements_debtor_idx on public.debt_movements(debtor_id, fecha desc);
create index if not exists debt_movements_store_idx on public.debt_movements(store_id, fecha desc);

-- Utilidad: tienda del usuario actual (1 cuenta = 1 tienda)
create or replace function public.current_store_id()
returns uuid
language sql stable security definer
set search_path = public
as $$
  select id from public.stores where owner_id = auth.uid() limit 1;
$$;

-- Crea la tienda y su config si no existen (se llama al iniciar sesión)
create or replace function public.ensure_store(p_nombre text default 'Mi Tienda')
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_store uuid;
  v_nombre text;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;
  select id into v_store from public.stores where owner_id = auth.uid() limit 1;
  if v_store is null then
    v_nombre := coalesce(nullif(trim(p_nombre), ''), 'Mi Tienda');
    insert into public.stores(owner_id, nombre) values (auth.uid(), v_nombre)
    returning id into v_store;
    insert into public.store_config(store_id) values (v_store) on conflict do nothing;
  end if;
  return v_store;
end;
$$;

-- Confirmar venta de forma atómica (evita vender sin stock desde dos dispositivos)
create or replace function public.confirmar_venta(
  p_items jsonb,
  p_tipo text,
  p_cliente text default '',
  p_tasa_venta numeric default 0
)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_store uuid;
  v_item jsonb;
  v_producto record;
  v_cantidad integer;
  v_precio_unit numeric;
  v_subtotal numeric;
  v_total numeric := 0;
  v_items jsonb := '[]'::jsonb;
  v_sale_id uuid;
  v_debtor_id uuid;
  v_nombre_deudor text;
  v_detalle text;
  v_ahora timestamptz := now();
begin
  v_store := public.current_store_id();
  if v_store is null then raise exception 'No tienes una tienda configurada'; end if;
  if p_tipo not in ('contado','fiado') then raise exception 'Tipo de venta inválido'; end if;
  if p_tipo = 'fiado' and coalesce(trim(p_cliente), '') = '' then
    raise exception 'El nombre del cliente es obligatorio para fiado';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'La venta no tiene productos';
  end if;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_cantidad := coalesce((v_item->>'cantidad')::integer, 0);
    if v_cantidad < 1 then raise exception 'Cantidad inválida'; end if;

    select id, nombre, precio, moneda, stock
      into v_producto
      from public.products
     where id = (v_item->>'productoId')::uuid
       and store_id = v_store
       and activo = true
     for update;

    if not found then
      raise exception 'Producto no encontrado (%)', coalesce(v_item->>'nombre','');
    end if;
    if v_producto.stock < v_cantidad then
      raise exception 'Stock insuficiente para % (quedan %)', v_producto.nombre, v_producto.stock;
    end if;
    if v_producto.moneda = 'USD' and coalesce(p_tasa_venta, 0) <= 0 then
      raise exception 'Configura la tasa para vender productos en USD';
    end if;

    v_precio_unit := case when v_producto.moneda = 'USD'
      then round((v_producto.precio * p_tasa_venta)::numeric, 2)
      else round(v_producto.precio::numeric, 2) end;
    v_subtotal := round((v_precio_unit * v_cantidad)::numeric, 2);
    v_total := round((v_total + v_subtotal)::numeric, 2);

    update public.products
       set stock = stock - v_cantidad,
           updated_at = v_ahora
     where id = v_producto.id;

    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'productoId', v_producto.id,
      'nombre', v_producto.nombre,
      'cantidad', v_cantidad,
      'moneda', v_producto.moneda,
      'precioOriginal', v_producto.precio,
      'precioUnitario', v_precio_unit,
      'subtotal', v_subtotal
    ));
  end loop;

  insert into public.sales(store_id, fecha, tipo, cliente, total, tasa_venta, items, created_by)
  values (v_store, v_ahora, p_tipo, case when p_tipo='fiado' then trim(p_cliente) else '' end,
          v_total, coalesce(p_tasa_venta,0), v_items, auth.uid())
  returning id into v_sale_id;

  if p_tipo = 'fiado' then
    v_nombre_deudor := trim(p_cliente);
    select string_agg((it->>'cantidad') || ' × ' || (it->>'nombre'), ', ')
      into v_detalle
      from jsonb_array_elements(v_items) as it;

    insert into public.debtors(store_id, nombre, deuda)
    values (v_store, v_nombre_deudor, v_total)
    on conflict (store_id, nombre)
    do update set deuda = round((public.debtors.deuda + excluded.deuda)::numeric, 2),
                  updated_at = v_ahora
    returning id into v_debtor_id;

    insert into public.debt_movements(store_id, debtor_id, fecha, monto, tipo, detalle, moneda, monto_original, tasa, sale_id)
    values (v_store, v_debtor_id, v_ahora, v_total, 'cargo', coalesce(v_detalle,'Venta fiada'), 'Bs', v_total, coalesce(p_tasa_venta,0), v_sale_id);
  end if;

  return jsonb_build_object(
    'ok', true,
    'sale_id', v_sale_id,
    'total', v_total,
    'items', v_items
  );
end;
$$;

-- Registrar abono de forma atómica
create or replace function public.registrar_abono(
  p_debtor_id uuid,
  p_monto_original numeric,
  p_moneda text default 'Bs',
  p_tasa numeric default 0
)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_store uuid;
  v_deudor record;
  v_monto numeric;
  v_monto_original numeric;
  v_tasa numeric;
  v_ahora timestamptz := now();
begin
  v_store := public.current_store_id();
  if v_store is null then raise exception 'No tienes una tienda configurada'; end if;
  if p_moneda not in ('Bs','USD') then raise exception 'Moneda inválida'; end if;
  v_monto_original := coalesce(p_monto_original, 0);
  v_tasa := coalesce(p_tasa, 0);
  if v_monto_original <= 0 then raise exception 'Monto inválido'; end if;
  if p_moneda = 'USD' and v_tasa <= 0 then raise exception 'Configura la tasa para abonar en USD'; end if;

  select id, nombre, deuda into v_deudor
    from public.debtors
   where id = p_debtor_id and store_id = v_store
   for update;
  if not found then raise exception 'Deudor no encontrado'; end if;

  v_monto := case when p_moneda = 'USD' then round((v_monto_original * v_tasa)::numeric, 2) else round(v_monto_original::numeric, 2) end;
  if v_monto > v_deudor.deuda then
    v_monto := v_deudor.deuda;
    if p_moneda = 'USD' and v_tasa > 0 then v_monto_original := round((v_monto / v_tasa)::numeric, 2); end if;
  end if;

  update public.debtors
     set deuda = round((deuda - v_monto)::numeric, 2), updated_at = v_ahora
   where id = v_deudor.id;

  insert into public.debt_movements(store_id, debtor_id, fecha, monto, tipo, detalle, moneda, monto_original, tasa)
  values (v_store, v_deudor.id, v_ahora, v_monto, 'abono', 'Abono recibido', p_moneda, v_monto_original, v_tasa);

  return jsonb_build_object('ok', true, 'monto', v_monto, 'deuda', round((v_deudor.deuda - v_monto)::numeric, 2));
end;
$$;

-- =====================
-- RLS (aislamiento por tienda/cuenta)
-- =====================
alter table public.stores enable row level security;
alter table public.store_config enable row level security;
alter table public.products enable row level security;
alter table public.sales enable row level security;
alter table public.debtors enable row level security;
alter table public.debt_movements enable row level security;

-- stores: solo el dueño
drop policy if exists stores_owner on public.stores;
create policy stores_owner on public.stores
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- helper de pertenencia
-- (usamos current_store_id() para las políticas)
drop policy if exists store_config_owner on public.store_config;
create policy store_config_owner on public.store_config
  for all using (store_id = public.current_store_id()) with check (store_id = public.current_store_id());

drop policy if exists products_owner on public.products;
create policy products_owner on public.products
  for all using (store_id = public.current_store_id()) with check (store_id = public.current_store_id());

drop policy if exists sales_owner on public.sales;
create policy sales_owner on public.sales
  for all using (store_id = public.current_store_id()) with check (store_id = public.current_store_id());

drop policy if exists debtors_owner on public.debtors;
create policy debtors_owner on public.debtors
  for all using (store_id = public.current_store_id()) with check (store_id = public.current_store_id());

drop policy if exists debt_movements_owner on public.debt_movements;
create policy debt_movements_owner on public.debt_movements
  for all using (store_id = public.current_store_id()) with check (store_id = public.current_store_id());

-- Realtime (para ver cambios en otros dispositivos)
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='products') then
    alter publication supabase_realtime add table public.products;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='sales') then
    alter publication supabase_realtime add table public.sales;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='debtors') then
    alter publication supabase_realtime add table public.debtors;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='debt_movements') then
    alter publication supabase_realtime add table public.debt_movements;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='store_config') then
    alter publication supabase_realtime add table public.store_config;
  end if;
end $$;

-- Grants mínimos para el rol autenticado
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.stores, public.store_config, public.products, public.sales, public.debtors, public.debt_movements to authenticated;
grant execute on function public.current_store_id() to authenticated;
grant execute on function public.ensure_store(text) to authenticated;
grant execute on function public.confirmar_venta(jsonb, text, text, numeric) to authenticated;
grant execute on function public.registrar_abono(uuid, numeric, text, numeric) to authenticated;
