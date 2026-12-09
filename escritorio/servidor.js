/* Servidor local mínimo para servir la PWA dentro de Electron.
 * Usa un puerto fijo para que localStorage conserve los datos entre sesiones. */
const http = require('http');
const fs = require('fs');
const path = require('path');

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

function crearServidor(raiz, puerto) {
  const base = path.resolve(raiz);

  const servidor = http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { allow: 'GET, HEAD' });
      res.end('Método no permitido');
      return;
    }

    let ruta;
    try {
      ruta = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    } catch {
      res.writeHead(400);
      res.end('Solicitud inválida');
      return;
    }

    if (ruta === '/' || ruta === '') ruta = '/index.html';
    const archivo = path.resolve(base, '.' + ruta);

    if (archivo !== base && !archivo.startsWith(base + path.sep)) {
      res.writeHead(403);
      res.end('Prohibido');
      return;
    }

    fs.readFile(archivo, (error, datos) => {
      if (error) {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('No encontrado');
        return;
      }
      const ext = path.extname(archivo).toLowerCase();
      res.writeHead(200, {
        'content-type': TIPOS[ext] || 'application/octet-stream',
        'cache-control': ext === '.html' || ext === '.js' ? 'no-cache' : 'public, max-age=3600',
        'x-content-type-options': 'nosniff'
      });
      if (req.method === 'HEAD') res.end();
      else res.end(datos);
    });
  });

  return new Promise((resolve, reject) => {
    servidor.once('error', reject);
    servidor.listen(puerto, '127.0.0.1', () => {
      servidor.off('error', reject);
      resolve(servidor);
    });
  });
}

module.exports = { crearServidor };
