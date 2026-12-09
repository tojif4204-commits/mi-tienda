# Mi Tienda — PWA instalable en Windows

Aplicación web instalable (PWA) para registrar una tienda.

**Nuevo (modo nube opcional):** puede conectarse a Supabase para sincronizar en tiempo real entre varios dispositivos. **Cada cuenta = una tienda** (datos separados). Si no configuras Supabase, sigue funcionando igual en modo local (solo en este dispositivo).

- **Inventario:** productos con precio y cantidad disponible; se puede editar y borrar.
- **Ventas:** de contado o fiado, con **varios productos a la vez**. Al confirmar se descuenta el stock de todos y se muestra, por ejemplo, _“Quedan: Café 8 unds, Leche 3 unds”_.
- **Deudores:** anota quién debe, suma abonos y permite eliminar personas.
- **Tasa del día:** muestra cuántos bolívares vale 1 USD. Se actualiza sola con el **BCV oficial** (`ve.dolarapi.com`) o se puede escribir a mano. Incluye un conversor rápido $ ⇄ Bs.
- **Precio por producto en Bs o USD:** cada producto elige su moneda. Los precios en dólares se convierten con la tasa vigente; los precios en bolívares quedan fijos.
- **Ventas y deudas congeladas:** cada venta y cada movimiento de deuda guarda la tasa del momento, así el historial no cambia cuando la tasa sube o baja.
- **Guardado automático:** después de cada compra o cambio, sin botones extra.
- **Offline:** funciona sin internet después de la primera carga. La tasa se consulta a la red; si no hay conexión, se usa la última guardada.
- **Respaldos:** botones para descargar y restaurar un archivo JSON (incluye la tasa configurada).
- **Moneda base:** bolívares (**Bs**), con dos decimales (ej. `Bs 10,50`). Cada monto puede verse también en dólares (`$ 1,00`) usando la tasa del día.

## Instalar en Windows

### 1. Abrir la app en el navegador

Haz doble clic en **`iniciar.bat`**. El script levanta un servidor local en `http://localhost:8000` y abre Chrome/Edge.

- Si no tienes Python ni Node.js, instala uno de los dos:
  - Python: https://www.python.org/downloads/
  - Node.js: https://nodejs.org/
- También puedes abrir una terminal en esta carpeta y ejecutar una de estas opciones:

```powershell
python -m http.server 8000
```

```powershell
npx --yes serve -l 8000 .
```

Luego visita **http://localhost:8000/index.html**.

> No abuses de `file:///C:/.../index.html`: el modo instalación y el service worker requieren `localhost` o HTTPS. El guardado automático sí funciona en `file://`.

### 2. Instalarla como aplicación

En la cabecera aparece el botón **📲 Instalar app** (Chrome/Edge lo muestran cuando la página se sirve desde localhost o HTTPS).

Si no aparece, usa el menú del navegador:

- **Chrome:** ⋮ → *Guardar y compartir* → *Instalar página como aplicación*.
- **Edge:** ⋯ → *Aplicaciones* → *Instalar este sitio como aplicación*.

Se crea un acceso directo con el icono **T** y la app se abre en su propia ventana, sin barra de direcciones.

### 3. Usarla sin internet

La primera vez debe cargarse desde `localhost` o HTTPS para que el service worker guarde los archivos. Después puedes abrir el acceso directo aunque no haya conexión.

## Uso diario

1. Revisa la tarjeta **Tasa del día**. Pulsa **🔄 Actualizar** para traer la tasa oficial del BCV o **✏️ Editar manual** para escribirla. Sin tasa, solo se pueden usar precios y deudas en bolívares.
2. En **Inventario** agrega nombre, **moneda del precio** (Bs o USD), precio de venta y cantidad disponible. Si eliges USD, abajo se muestra el equivalente en Bs.
3. En **Registrar una venta** elige producto y cantidad y pulsa **➕ Agregar a la venta**. Repite con todos los productos que lleve el cliente: verás el total acumulado en Bs y su equivalente en USD. Puedes cambiar cantidades, quitar productos o vaciar la venta. Al pulsar **✅ Confirmar venta** se descuenta todo el stock de una vez, se congelan los precios con la tasa del momento y se muestra cuántas unidades quedan de cada producto.
4. Marca **Fiado (anotar deuda)** para que el total de toda la venta se sume en **Personas que deben**.
5. En **Personas que deben** puedes registrar abonos en Bs o USD o eliminar a alguien. Las deudas ya anotadas conservan su tasa.
6. Arriba se indica _“Guardado automáticamente · hh:mm”_ tras cada cambio.
7. Usa **⬇️ Respaldar** y **⬆️ Restaurar** para llevar tus datos a otro equipo.

Los datos se guardan en el almacenamiento local del navegador usado para instalar la app (Chrome/Edge). Si borras los datos del sitio, se pierden: haz un respaldo primero.

## Tasa y modo offline

- La tasa se consulta a `https://ve.dolarapi.com/v1/dolares/oficial` (BCV oficial, sin clave) al abrir la app y al pulsar **Actualizar**.
- Si no hay internet, la app arranca con la **última tasa guardada** y todo sigue funcionando; la tarjeta indica que no se pudo actualizar.
- Si nunca se configuró una tasa, los productos en USD quedan bloqueados hasta que pulses **Actualizar** o escribas una tasa manual.
- Al **editar la tasa a mano**, la app deja de actualizarla automáticamente al abrir para respetar tu valor.
- Los precios en USD se convierten a Bs con la tasa vigente en el momento de la venta; las ventas y deudas anteriores no se recalculan.

## Publicarla para instalar desde cualquier equipo

Sube esta carpeta a GitHub Pages, Netlify, Vercel o cualquier hosting con HTTPS. La URL resultante se puede instalar igual que desde localhost. Recuerda incluir `manifest.webmanifest`, `sw.js` y la carpeta `icons/`.

Versión publicada: **https://tojif4204-commits.github.io/mi-tienda/**

## App de escritorio para Windows (instalador .exe)

La carpeta `escritorio/` empaqueta la misma app con **Electron**, sin depender de un navegador ni de internet. Incluye un servidor local en `127.0.0.1:47821` para que el guardado y el modo offline funcionen igual que en la PWA.

Requisitos: Node.js 18 o superior.

```powershell
cd escritorio
npm install
npm run dist
```

Los archivos quedan en `escritorio/dist/`:

- `Mi-Tienda-Instalador-1.1.0.exe`: instalador con accesos directos en el escritorio y el menú Inicio.
- `Mi-Tienda-Portable-1.1.0.exe`: versión portátil, sin instalación.

También puedes probarla sin empaquetar con `npm run iniciar`.

> La app de escritorio guarda sus datos por separado del navegador. Para pasar la información existente, usa **Respaldar** en el navegador y **Restaurar** en la app de escritorio. El puerto local es fijo a propósito: si se cambia, el navegador interno perdería los datos guardados.

## Archivos principales

| Archivo | Función |
| --- | --- |
| `index.html` | Interfaz y lógica de inventario, ventas y deudores |
| `manifest.webmanifest` | Nombre, iconos y modo `standalone` de la PWA |
| `sw.js` | Caché offline |
| `icons/icon-192.png`, `icons/icon-512.png` | Iconos de instalación |
| `iniciar.bat` | Servidor local + apertura del navegador en Windows |

## Solución de problemas

- **No aparece “Instalar app”:** comprueba que la dirección empiece por `http://localhost:8000` o `https://`, y usa Chrome o Edge.
- **No funciona offline la primera vez:** abre la app con internet una vez para que el service worker descargue los archivos.
- **No se guardan los datos:** revisa que el navegador no esté en modo privado y que no se hayan borrado los datos del sitio.
- **Quieres empezar de cero:** abajo, *Restablecer todos los datos*.


## Modo varios dispositivos / varias tiendas (nube, opcional)

Permite usar la **misma cuenta en varios dispositivos a la vez** (sincronización en tiempo real) y tener **tiendas separadas**.

- **1 cuenta = 1 tienda.** Cada cuenta ve solo sus datos.
- Para otra tienda, crea otra cuenta.
- Si no configuras la nube, la app sigue funcionando como antes (solo en este dispositivo).

### Activación (una vez)
1. Crea un proyecto en [Supabase](https://supabase.com).
2. En **SQL Editor** ejecuta supabase/schema.sql (tablas + seguridad RLS + funciones atómicas).
3. En **Authentication > Providers** habilita **Email**. (Para pruebas puedes desactivar la confirmación por correo).
4. En **Settings > API** copia la **Project URL** y la clave **anon public**.
5. Pégalas en config.js:
`js
window.MITIENDA_SUPABASE_URL = 'https://TU-PROYECTO.supabase.co';
window.MITIENDA_SUPABASE_ANON_KEY = 'TU_ANON_KEY';
`
6. Publica/recarga la app y usa el botón **👤 Cuenta**.

### Uso
- Crea tu cuenta = se crea tu tienda. En otros dispositivos inicia sesión con la misma cuenta.
- Productos, ventas, deudas y tasa se sincronizan en tiempo real.
- Para subir los datos que ya tenías en este dispositivo: inicia sesión y usa **☁️ Subir datos locales** (o Restaurar un respaldo).
- Las ventas/abonos se confirman en servidor de forma atómica (evita vender el mismo stock desde dos dispositivos a la vez).

> Seguridad: la clave non va en el frontend; la protección real es RLS en la base de datos. Nunca uses la clave service_role en la app.
