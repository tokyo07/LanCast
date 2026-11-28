// Último estado reportado por cada TV: qué versión de la app tiene instalada
// y cuándo se la vio por última vez. Lo manda la propia TV en cada consulta
// de configuración (ver routes/config.js y ConfigRepository.kt).
//
// Deliberadamente FUERA del manifiesto, por dos razones. Una conceptual: el
// manifiesto es el contrato de contenido que se les publica a las pantallas,
// no un registro de telemetría. Y otra práctica, que es la que manda: cada
// escritura del manifiesto emite 'changed', que dispara un config_changed
// por WebSocket, que hace que las 13 TVs vuelvan a consultar su
// configuración... que escribiría de nuevo. Guardarlo acá corta ese bucle.
const fs = require('fs');
const path = require('path');

const { DATA_DIR } = require('../paths');
const STATUS_PATH = path.join(DATA_DIR, 'screen_status.json');

function load() {
  if (!fs.existsSync(STATUS_PATH)) return {};
  try {
    return JSON.parse(fs.readFileSync(STATUS_PATH, 'utf8'));
  } catch {
    return {};
  }
}

function save(status) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = `${STATUS_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(status, null, 2));
  fs.renameSync(tmpPath, STATUS_PATH);
}

function get() {
  return load();
}

/**
 * [appVersionCode] y [appVersionName] pueden venir vacíos: una TV con una
 * versión vieja de la app todavía no los manda. En ese caso igual se
 * registra el "última vez vista", que es útil por sí solo.
 */
function report(screenId, { appVersionCode, appVersionName, ws }) {
  const status = load();
  const anterior = status[screenId] || {};
  status[screenId] = {
    app_version_code: appVersionCode ?? anterior.app_version_code ?? null,
    app_version_name: appVersionName ?? anterior.app_version_name ?? null,
    // Estado del WebSocket según la propia TV. Se guarda solo si vino en esta
    // consulta: una versión anterior de la app no lo manda, y en ese caso es
    // mejor conservar lo último que se supo que pisarlo con nulls.
    ws: ws ?? anterior.ws ?? null,
    last_seen_at: new Date().toISOString(),
  };
  save(status);
}

module.exports = { get, report };
