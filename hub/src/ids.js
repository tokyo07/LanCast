// Validación de identificadores que llegan desde la red (TVs sin login).
//
// - normScreenId: el slug de una pantalla se genera en minúsculas
//   (routes/screens.js), pero una TV puede tenerlo guardado en mayúsculas
//   (versiones viejas de la app ponían el campo en MAYÚSCULAS). Se normaliza
//   acá, en un solo lugar, para que config, playback y el WebSocket comparen
//   igual. Mismo formato que acepta la app Android: [a-z0-9_-]{1,64}.
// - getOwn: los mapas del manifiesto son objetos planos; buscar con
//   obj[clave] usando una clave que viene de la red ("__proto__",
//   "constructor") devolvía propiedades del prototipo y permitía
//   contaminar Object.prototype sin autenticación. Solo claves propias.
const SCREEN_ID_RE = /^[a-z0-9_-]{1,64}$/;

function normScreenId(raw) {
  const id = String(raw == null ? '' : raw).trim().toLowerCase();
  return SCREEN_ID_RE.test(id) ? id : null;
}

function getOwn(obj, key) {
  if (obj == null || typeof key !== 'string') return undefined;
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;
}

module.exports = { normScreenId, getOwn, SCREEN_ID_RE };
