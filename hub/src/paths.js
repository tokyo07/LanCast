// Rutas del Hub en un solo lugar.
//
// - APP_DIR: donde está el código (src/, public/). En el programa instalado
//   es de solo lectura (dentro de Archivos de programa o del .app).
// - DATA_ROOT: donde se guardan los datos del usuario (data/, files/,
//   .session-secret). Por defecto es hub/ (así `npm start` sigue igual que
//   siempre); el programa de escritorio la apunta a la carpeta de datos del
//   usuario con LANCAST_DATA_DIR (ver desktop/main.js).
const path = require('path');

const APP_DIR = path.join(__dirname, '..');
const DATA_ROOT = process.env.LANCAST_DATA_DIR ? path.resolve(process.env.LANCAST_DATA_DIR) : APP_DIR;

module.exports = {
  APP_DIR,
  PUBLIC_DIR: path.join(APP_DIR, 'public'),
  DATA_ROOT,
  DATA_DIR: path.join(DATA_ROOT, 'data'),
  FILES_DIR: path.join(DATA_ROOT, 'files'),
  SESSION_SECRET_PATH: path.join(DATA_ROOT, '.session-secret'),
};
