// Aviso de espacio en disco bajo -- el Hub vive en la PC personal del
// administrador, no en un server dedicado con disco monitoreado, y la
// biblioteca de videos solo crece con el tiempo. Sin esto, la primera señal
// de que el disco se llenó sería una subida que falla sin explicación.
const fs = require('fs');
const notifications = require('./store/notifications');

const LOW_SPACE_THRESHOLD_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB

// No repetir el aviso más de una vez por día -- una vez que el disco está
// bajo, va a seguir estándolo en cada chequeo hasta que alguien libere
// espacio; sin este throttle la campanita se llenaría de avisos idénticos.
const THROTTLE_MS = 24 * 60 * 60 * 1000;

/** [dir] tiene que existir -- se revisa el volumen que lo contiene. */
function checkDiskSpace(dir) {
  let stats;
  try {
    stats = fs.statfsSync(dir);
  } catch (err) {
    console.warn(`[aviso] No se pudo revisar el espacio en disco de ${dir}: ${err.message}`);
    return;
  }
  const freeBytes = stats.bavail * stats.bsize;
  if (freeBytes < LOW_SPACE_THRESHOLD_BYTES) {
    const freeGb = (freeBytes / (1024 * 1024 * 1024)).toFixed(1);
    // Corre dentro de un setInterval: una excepción al escribir el JSON de
    // avisos (disco lleno, justamente) tumbaría el proceso entero.
    try {
      notifications.addThrottled(
        'low_disk_space',
        `Queda poco espacio en el disco del Hub (${freeGb} GB libres) -- las subidas de video pueden empezar a fallar pronto`,
        'low_disk_space',
        THROTTLE_MS,
      );
    } catch (err) {
      console.warn(`[aviso] No se pudo registrar el aviso de poco espacio: ${err.message}`);
    }
  }
}

module.exports = { checkDiskSpace, LOW_SPACE_THRESHOLD_BYTES };
