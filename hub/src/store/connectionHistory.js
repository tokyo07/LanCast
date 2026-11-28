// Historial de conexión/desconexión de cada TV por WebSocket -- separado de
// notifications.js a propósito: la campanita se pensó para avisos puntuales
// y accionables (subir/eliminar video, etc.), capados a 50 en total. Esto
// es un registro de actividad por pantalla que se puede querer revisar más
// tarde para ver "¿esta TV perdió conexión en algún momento?", así que
// necesita su propio espacio y un tope más generoso.
const fs = require('fs');
const path = require('path');

const { DATA_DIR } = require('../paths');
const HISTORY_PATH = path.join(DATA_DIR, 'connection_history.json');
const MAX_ENTRIES = 500;

function load() {
  if (!fs.existsSync(HISTORY_PATH)) return [];
  try {
    return JSON.parse(fs.readFileSync(HISTORY_PATH, 'utf8'));
  } catch {
    return [];
  }
}

function save(list) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = `${HISTORY_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(list, null, 2));
  fs.renameSync(tmpPath, HISTORY_PATH);
}

function list() {
  return load();
}

function add(screenId, event, ip) {
  const current = load();
  current.unshift({
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    screen_id: screenId,
    event, // 'online' | 'offline'
    ip: ip || null,
    at: new Date().toISOString(),
  });
  save(current.slice(0, MAX_ENTRIES));
}

/** true si existía y se borró; false si ya no estaba. */
function remove(id) {
  const current = load();
  const quedan = current.filter((e) => e.id !== id);
  if (quedan.length === current.length) return false;
  save(quedan);
  return true;
}

function clear() {
  save([]);
}

module.exports = { list, add, remove, clear };
