// Anuncio mDNS/Bonjour del Hub en la LAN — ver docs/ARQUITECTURA.md sección 6.
// Publica `_lancast._tcp.local` mientras el proceso está vivo; el mismo
// protocolo que usan impresoras y Chromecast para anunciarse en una red
// doméstica. Las TVs lo descubren del otro lado con NsdManager, buscando de
// forma continua porque el Hub va a estar apagado la mayor parte del tiempo
// (ver ARQUITECTURA.md sección 3.1). Las TVs buscan por TIPO, no por nombre:
// el nombre de instancia puede ser cualquiera.
//
// Nombre único: si dos Hubs se anuncian con el mismo nombre (dos PCs con
// LanCast Hub, o dos copias en la misma PC), bonjour-service detecta el
// choque al sondear la red, detiene el servicio y solo escribe "Service name
// is already in use on the network" en la consola -- sin emitir ningún
// evento. El Hub seguía respondiendo por HTTP pero quedaba sin anunciarse y
// las TVs no lo encontraban. Por eso: nombre con el nombre del equipo y, si
// aun así choca, reintento con " 2", " 3", ...
const os = require('os');
const { Bonjour } = require('bonjour-service');
const { getHubId } = require('./hubIdentity');

// El sondeo de bonjour-service son 3 consultas separadas 250 ms; si en este
// tiempo no llegó 'up' y el servicio quedó desactivado, fue un choque.
const PROBE_TIMEOUT_MS = 3000;
const MAX_ATTEMPTS = 10;

function shortHostname() {
  return os.hostname().replace(/\.local$/i, '').split('.')[0] || 'PC';
}

function baseName() {
  // mDNS admite hasta 63 bytes por etiqueta.
  return `LanCast Hub (${shortHostname()})`.slice(0, 50);
}

// Nombre de host propio para los registros A/SRV del anuncio. Por defecto
// bonjour-service usa os.hostname(), el MISMO nombre que ya anuncia el
// sistema (mDNSResponder en Mac, el mDNS de Windows): el sistema lo toma como
// un choque y se renombra solo ("MacBook-de-X-2", "-3", ... en cada arranque
// del Hub). Con un nombre propio no pisa al del equipo.
function serviceHost() {
  const label = `lancast-${shortHostname()}`.toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 63);
  return `${label}.local`;
}

function publishHub(port) {
  // Sin este segundo argumento, bonjour-service hace `throw err` ante
  // cualquier fallo al responder una consulta mDNS (por ejemplo EHOSTUNREACH
  // hacia 224.0.0.251 cuando una interfaz de red -- VPN, Wi-Fi cambiando,
  // Ethernet desconectada -- no llega al grupo multicast, o macOS todavía no
  // dio permiso de "Red local"). Eso tumbaba el proceso: en la app de
  // escritorio salía un cuadro "A JavaScript error occurred in the main
  // process". Es un fallo pasajero de un envío: se registra y se sigue.
  const bonjour = new Bonjour({}, (err) => {
    console.warn(`mDNS: falló un envío (${err.code || err.message}); se reintenta en la próxima consulta.`);
  });
  const base = baseName();
  const host = serviceHost();
  let service = null;
  let probeTimer = null;
  let stopped = false;

  function attempt(n) {
    if (stopped) return;
    const name = n === 1 ? base : `${base} ${n}`;
    // txt.id: la TV vinculada busca SU Hub por este id (ver hubIdentity.js).
    const current = bonjour.publish({ name, type: 'lancast', port, host, txt: { id: getHubId() } });
    service = current;

    current.on('up', () => {
      clearTimeout(probeTimer);
      console.log(`mDNS: anunciando "${name}" (_lancast._tcp.local) en el puerto ${port}`);
    });
    // Por si una versión futura de bonjour-service sí emite el error.
    current.on('error', (err) => {
      clearTimeout(probeTimer);
      retry(n, name, err.message);
    });

    probeTimer = setTimeout(() => {
      if (!current.published && !current.activated) retry(n, name, 'nombre en uso en la red');
    }, PROBE_TIMEOUT_MS);
    probeTimer.unref();
  }

  function retry(n, name, reason) {
    if (stopped) return;
    if (n >= MAX_ATTEMPTS) {
      console.warn(`mDNS: no se pudo anunciar el Hub (${reason}). Las TVs tendrán que usar la IP manual.`);
      return;
    }
    console.warn(`mDNS: "${name}" ya está en uso en la red (${reason}); pruebo con otro nombre.`);
    attempt(n + 1);
  }

  attempt(1);

  return {
    stop() {
      stopped = true;
      clearTimeout(probeTimer);
      return new Promise((resolve) => {
        const done = () => bonjour.destroy(resolve);
        if (service) service.stop(done);
        else done();
      });
    },
  };
}

module.exports = { publishHub };
