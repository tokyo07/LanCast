// Identidad permanente de este Hub: un id aleatorio que se genera la primera
// vez y se guarda junto a los datos (DATA_DIR/hub-id.txt).
//
// Para qué sirve: la TV recuerda con qué Hub se vinculó. Así puede
//  - buscar por mDNS solo SU Hub, aunque haya otro LanCast Hub en la red
//    (el id viaja en el registro TXT del anuncio, ver discovery.js), y
//  - estar segura de que un "pantalla no encontrada" (404) viene de su propio
//    Hub antes de desvincularse y volver a mostrar el código.
// Si se borran los datos del Hub (reinstalación limpia), el id cambia: es
// correcto, porque las pantallas de antes ya no existen.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DATA_DIR } = require('./paths');

const ID_PATH = path.join(DATA_DIR, 'hub-id.txt');
let cached = null;

function getHubId() {
  if (cached) return cached;
  try {
    const existing = fs.readFileSync(ID_PATH, 'utf8').trim();
    if (/^[a-f0-9]{16,64}$/.test(existing)) {
      cached = existing;
      return cached;
    }
  } catch {
    /* todavía no existe */
  }
  cached = crypto.randomBytes(12).toString('hex');
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(ID_PATH, cached);
  } catch (err) {
    console.warn(`No se pudo guardar la identidad del Hub: ${err.message}`);
  }
  return cached;
}

module.exports = { getHubId };
