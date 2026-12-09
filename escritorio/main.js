/* Proceso principal de Mi Tienda para Windows. */
const { app, BrowserWindow, dialog, shell } = require('electron');
const path = require('path');
const { crearServidor } = require('./servidor');

const PUERTO = 47821; // Fijo: cambiarlo cambiaría el origen y ocultaría los datos guardados.
const URL_APP = `http://127.0.0.1:${PUERTO}/index.html`;

let ventana = null;
let servidor = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId('com.mitienda.pwa');

  app.on('second-instance', () => {
    if (!ventana) return;
    if (ventana.isMinimized()) ventana.restore();
    ventana.focus();
  });

  app.whenReady().then(async () => {
    try {
      servidor = await crearServidor(path.join(__dirname, 'app'), PUERTO);
    } catch (error) {
      dialog.showErrorBox(
        'Mi Tienda',
        'No se pudo iniciar el servidor local en el puerto ' + PUERTO + '.\n\n' +
        'Cierra otra instancia de Mi Tienda o el programa que use ese puerto.\n\n' + error.message
      );
      app.quit();
      return;
    }

    crearVentana();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) crearVentana();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    if (servidor) {
      servidor.close();
      servidor = null;
    }
  });
}

function crearVentana() {
  ventana = new BrowserWindow({
    width: 1280,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    title: 'Mi Tienda',
    backgroundColor: '#f3f5fb',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon.ico'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true
    }
  });

  ventana.loadURL(URL_APP);

  ventana.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  ventana.webContents.on('will-navigate', (evento, url) => {
    if (!url.startsWith(`http://127.0.0.1:${PUERTO}/`)) {
      evento.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });

  ventana.on('closed', () => {
    ventana = null;
  });
}
