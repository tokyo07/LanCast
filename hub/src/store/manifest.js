const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');

const { DATA_DIR } = require('../paths');
const MANIFEST_PATH = path.join(DATA_DIR, 'manifest.json');

// Único punto de verdad de "el manifiesto cambió" -- sync.js se suscribe acá
// para avisar por WebSocket (Fase 2), sin que cada ruta que llama a mutate()
// tenga que saber que existe un WebSocket.
const emitter = new EventEmitter();

function emptyManifest() {
  return { version: 0, updated_at: new Date().toISOString(), screens: {}, videos: {} };
}

let manifest = null;
// Encadena todas las escrituras para que nunca se pisen entre sí — ver
// docs/ARQUITECTURA.md sección 4 ("Concurrencia").
let writeQueue = Promise.resolve();

function load() {
  if (manifest) return manifest;
  if (fs.existsSync(MANIFEST_PATH)) {
    manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  } else {
    manifest = emptyManifest();
  }
  return manifest;
}

function persist() {
  const escritura = writeQueue.then(
    () =>
      new Promise((resolve, reject) => {
        fs.mkdir(DATA_DIR, { recursive: true }, (mkdirErr) => {
          if (mkdirErr) return reject(mkdirErr);
          // Escritura atómica: primero a un archivo temporal, después rename
          // — así una caída a mitad de escritura nunca deja manifest.json corrupto.
          const tmpPath = `${MANIFEST_PATH}.tmp`;
          fs.writeFile(tmpPath, JSON.stringify(manifest, null, 2), (writeErr) => {
            if (writeErr) return reject(writeErr);
            fs.rename(tmpPath, MANIFEST_PATH, (renameErr) => (renameErr ? reject(renameErr) : resolve()));
          });
        });
      }),
  );

  // La cola encadena para que dos escrituras nunca se superpongan (es lo que
  // hace seguro que todas compartan el mismo archivo .tmp), pero NO tiene que
  // heredar el rechazo de una que falló: sin este .catch(), writeQueue quedaría
  // siendo una promesa rechazada y todo .then() posterior saltearía su callback
  // -- ninguna escritura volvería a ejecutarse hasta reiniciar el Hub, y encima
  // fallando siempre con el error viejo. Un bloqueo momentáneo del archivo (el
  // antivirus, una carpeta sincronizada) alcanzaba para dejar el Hub sin poder
  // guardar nada.
  writeQueue = escritura.catch(() => {});

  // Lo que se devuelve sí propaga el error, así la ruta que llamó responde 500
  // con el motivo real. Y 'changed' se emite solo si de verdad se guardó: no se
  // le avisa a las TVs de un cambio que no llegó al disco.
  return escritura.then(() => {
    emitter.emit('changed');
  });
}

function get() {
  return load();
}

/** Aplica `fn` al manifiesto en memoria, sube la versión, y persiste en cola. */
function mutate(fn) {
  load();
  fn(manifest);
  manifest.version += 1;
  manifest.updated_at = new Date().toISOString();
  return persist();
}

/** Se llama con cada cambio confirmado en disco -- ver sync.js. */
function onChanged(listener) {
  emitter.on('changed', listener);
}

module.exports = { get, mutate, onChanged };
