// Notificaciones dentro del panel (la "campanita") -- ver ARQUITECTURA.md.
// Mismo espíritu que el centro de alertas de admin-panel-v2 (el proyecto
// heredado del reproductor de referencia), pero simplificado: acá no hay eventos que
// resolver uno por uno, es un registro de actividad reciente que se marca
// como leído en bloque al abrir la campanita.
const fs = require('fs');
const path = require('path');

const { DATA_DIR } = require('../paths');
const NOTIFICATIONS_PATH = path.join(DATA_DIR, 'notifications.json');
const MAX_NOTIFICATIONS = 50;

function load() {
  if (!fs.existsSync(NOTIFICATIONS_PATH)) return [];
  try {
    return JSON.parse(fs.readFileSync(NOTIFICATIONS_PATH, 'utf8'));
  } catch {
    return [];
  }
}

function save(list) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = `${NOTIFICATIONS_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(list, null, 2));
  fs.renameSync(tmpPath, NOTIFICATIONS_PATH);
}

function list() {
  return load();
}

function unreadCount() {
  return load().filter((n) => !n.read).length;
}

function newEntry(type, message, throttleKey) {
  return {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    type,
    message,
    throttleKey: throttleKey || null,
    created_at: new Date().toISOString(),
    read: false,
  };
}

function add(type, message) {
  const current = load();
  current.unshift(newEntry(type, message));
  save(current.slice(0, MAX_NOTIFICATIONS));
}

/**
 * Igual que add(), pero no agrega un aviso nuevo si ya hubo uno con el
 * mismo throttleKey hace menos de throttleMs -- así una TV con wifi
 * inestable reconectando cada rato no llena la campanita de "está en
 * línea" repetido.
 */
function addThrottled(type, message, throttleKey, throttleMs) {
  const current = load();
  const recent = current.find(
    (n) => n.throttleKey === throttleKey && Date.now() - new Date(n.created_at).getTime() < throttleMs,
  );
  if (recent) return;
  current.unshift(newEntry(type, message, throttleKey));
  save(current.slice(0, MAX_NOTIFICATIONS));
}

function markAllRead() {
  save(load().map((n) => ({ ...n, read: true })));
}

/** true si existía y se borró; false si ya no estaba. */
function remove(id) {
  const current = load();
  const quedan = current.filter((n) => n.id !== id);
  if (quedan.length === current.length) return false;
  save(quedan);
  return true;
}

function clear() {
  save([]);
}

module.exports = { list, unreadCount, add, addThrottled, markAllRead, remove, clear };
