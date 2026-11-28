// Emparejamiento TV <-> Hub por código, para que el usuario no tenga que
// escribir IDs ni IPs con el control remoto.
//
// 1. La TV (sin configurar) muestra un código de 6 dígitos y lo anuncia acá
//    con POST /api/pair cada pocos segundos, junto con un token aleatorio
//    propio (el código lo ve cualquiera que mire la TV; el token no).
// 2. En el panel, "Agregar pantalla" con nombre + código: el Hub crea la
//    pantalla y la asocia a la solicitud pendiente con ese código.
// 3. En su siguiente POST /api/pair la TV recibe { status: 'paired',
//    screen_id } y queda configurada.
//
// En memoria a propósito: una solicitud vive pocos minutos y la TV la vuelve
// a anunciar sola; si el Hub se reinicia, no se pierde nada importante.
const crypto = require('crypto');

const REQUEST_TTL_MS = 10 * 60 * 1000; // la TV renueva cada ~5 s mientras está en la pantalla del código
const PAIRED_TTL_MS = 10 * 60 * 1000; // cuánto se recuerda el resultado para entregárselo a la TV
const MAX_PENDING = 100; // tope defensivo: nadie empareja 100 TVs a la vez

const CODE_RE = /^\d{6}$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{16,128}$/;

// code -> { tokenHash, deviceName, ip, seenAt, screenId|null, pairedAt|null }
const requests = new Map();

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

function purge() {
  const now = Date.now();
  for (const [code, r] of requests) {
    const ttl = r.screenId ? PAIRED_TTL_MS : REQUEST_TTL_MS;
    if (now - (r.pairedAt || r.seenAt) > ttl) requests.delete(code);
  }
}

/**
 * Lo llama la TV. Devuelve:
 *  { status: 'pending' }               -- esperando que alguien escriba el código en el panel
 *  { status: 'paired', screen_id }     -- ya se creó la pantalla
 *  { status: 'conflict' }              -- otra TV está mostrando el mismo código: generar otro
 *  { status: 'invalid' }               -- formato inválido
 *  { status: 'busy' }                  -- demasiadas solicitudes pendientes
 */
function announce({ code, token, deviceName, ip }) {
  if (!CODE_RE.test(String(code || '')) || !TOKEN_RE.test(String(token || ''))) {
    return { status: 'invalid' };
  }
  purge();
  const tokenHash = hashToken(token);
  const existing = requests.get(code);
  if (existing) {
    if (existing.tokenHash !== tokenHash) return { status: 'conflict' };
    existing.seenAt = Date.now();
    existing.ip = ip;
    if (existing.screenId) return { status: 'paired', screen_id: existing.screenId, screen_name: existing.screenName || null };
    return { status: 'pending' };
  }
  if (requests.size >= MAX_PENDING) return { status: 'busy' };
  requests.set(code, {
    tokenHash,
    deviceName: String(deviceName || 'TV').slice(0, 60),
    ip,
    seenAt: Date.now(),
    screenId: null,
    screenName: null,
    pairedAt: null,
  });
  return { status: 'pending' };
}

/** Solicitud pendiente (no emparejada todavía) con ese código, o null. */
function findPending(code) {
  purge();
  const r = requests.get(String(code || '').trim());
  return r && !r.screenId ? r : null;
}

/**
 * Asocia la solicitud pendiente con [code] a la pantalla [screenId]. Devuelve
 * el hash del token de la TV (para guardarlo en la pantalla, ver
 * screenAuth.js) o null si no hay ninguna TV mostrando ese código.
 */
function complete(code, screenId, screenName) {
  const r = findPending(code);
  if (!r) return null;
  r.screenId = screenId;
  r.screenName = screenName || null;
  r.pairedAt = Date.now();
  return r.tokenHash;
}

module.exports = { announce, findPending, complete, CODE_RE };
