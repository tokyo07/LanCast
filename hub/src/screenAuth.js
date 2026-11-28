// Autenticación de las TVs frente al Hub.
//
// Al vincularse, cada TV manda un token secreto aleatorio (ver
// store/pairing.js); el Hub guarda solo su hash SHA-256 en la pantalla
// (manifest.screens[id].token_hash). Desde entonces, la configuración, los
// reportes de reproducción y la descarga de videos exigen ese token: así un
// equipo cualquiera de la red no puede leer qué videos hay ni descargarlos,
// aunque adivine el id de una pantalla.
//
// Pantallas vinculadas antes de que existiera esto no tienen token_hash: se
// adopta el primer token válido que presente su TV ("confianza en el primer
// uso"), y a partir de ahí queda protegida igual.
const crypto = require('crypto');
const manifestStore = require('./store/manifest');

const TOKEN_RE = /^[A-Za-z0-9_-]{16,128}$/;

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

/** Token de la TV: header X-LanCast-Token (app Android) o ?token= (app web, que lo necesita en <video src>). */
function tokenFrom(req) {
  const raw = req.get('x-lancast-token') || req.query.token;
  const token = typeof raw === 'string' ? raw : '';
  return TOKEN_RE.test(token) ? token : null;
}

function sameHash(a, b) {
  const ba = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

/**
 * true si el token de [req] corresponde a la pantalla [screenId] (ya leída del
 * manifiesto como [screen]). Para pantallas viejas sin token_hash, guarda el
 * primero que llegue.
 */
async function isAuthorized(req, screenId, screen) {
  const token = tokenFrom(req);
  if (!token) return false;
  const hash = hashToken(token);
  if (screen.token_hash) return sameHash(hash, screen.token_hash);
  await manifestStore.mutate((m) => {
    if (m.screens[screenId] && !m.screens[screenId].token_hash) m.screens[screenId].token_hash = hash;
  });
  console.log(`Pantalla ${screenId}: se registró el token de su TV (vinculada antes de esta versión)`);
  return true;
}

module.exports = { isAuthorized, tokenFrom };
