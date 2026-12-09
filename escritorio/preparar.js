/* Copia la app web a escritorio/app antes de iniciar o empaquetar. */
const fs = require('fs');
const path = require('path');

const ORIGEN = path.resolve(__dirname, '..');
const DESTINO = path.join(__dirname, 'app');

fs.rmSync(DESTINO, { recursive: true, force: true });
fs.mkdirSync(DESTINO, { recursive: true });

const ARCHIVOS = ['index.html', 'config.js', 'nube.js', 'sw.js', 'manifest.webmanifest'];

function copiar(relativo) {
  const desde = path.join(ORIGEN, relativo);
  const hasta = path.join(DESTINO, relativo);
  fs.mkdirSync(path.dirname(hasta), { recursive: true });
  fs.copyFileSync(desde, hasta);
}

ARCHIVOS.forEach(copiar);

const iconos = path.join(ORIGEN, 'icons');
if (fs.existsSync(iconos)) {
  fs.mkdirSync(path.join(DESTINO, 'icons'), { recursive: true });
  for (const nombre of fs.readdirSync(iconos)) {
    const desde = path.join(iconos, nombre);
    if (fs.statSync(desde).isFile()) {
      fs.copyFileSync(desde, path.join(DESTINO, 'icons', nombre));
    }
  }
}

console.log(App web copiada a );
