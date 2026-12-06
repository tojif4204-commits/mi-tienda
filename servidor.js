const http = require('http');
const fs = require('fs');
const path = require('path');

const RAIZ = __dirname;
const PUERTO = Number(process.env.PUERTO) || 8000;

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.md': 'text/markdown; charset=utf-8'
};

http.createServer((solicitud, respuesta) => {
  let ruta;
  try {
    ruta = decodeURIComponent(new URL(solicitud.url, 'http://localhost').pathname);
  } catch (error) {
    respuesta.writeHead(400);
    respuesta.end('Solicitud no válida');
    return;
  }

  if (ruta === '/') ruta = '/index.html';
  const archivo = path.resolve(RAIZ, '.' + ruta);

  if (!archivo.startsWith(RAIZ + path.sep)) {
    respuesta.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    respuesta.end('Acceso prohibido');
    return;
  }

  fs.stat(archivo, (error, datos) => {
    if (error || !datos.isFile()) {
      respuesta.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      respuesta.end('No encontrado');
      return;
    }

    const extension = path.extname(archivo).toLowerCase();
    respuesta.writeHead(200, {
      'Content-Type': TIPOS[extension] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    fs.createReadStream(archivo).pipe(respuesta);
  });
}).listen(PUERTO, '0.0.0.0', () => {
  console.log(`Mi Tienda servida en http://localhost:${PUERTO}`);
  console.log(`También en http://127.0.0.1:${PUERTO}`);
});
