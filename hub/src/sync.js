// Canal de sync instantáneo -- ver docs/ARQUITECTURA.md sección 5. Cada TV
// mantiene abierto un WebSocket a ws://[hub]:4173/sync?screen_id=X; cuando el
// manifiesto cambia (manifest.js emite 'changed'), se les avisa a todas con
// {"type":"config_changed"} y cada una vuelve a pedir su propia config por
// REST -- este canal solo avisa "algo cambió", nunca manda el contenido.
//
// El poll de 15 min (Fase 0-1) sigue corriendo del lado Android como red de
// seguridad; este WebSocket es una mejora de latencia, no un reemplazo.
const { WebSocketServer } = require('ws');
const manifestStore = require('./store/manifest');
const notifications = require('./store/notifications');
const connectionHistory = require('./store/connectionHistory');
const { normScreenId, getOwn } = require('./ids');

// No avisar "TV en línea"/"TV sin conexión" de la misma pantalla más de una
// vez cada 5 min -- una TV con wifi inestable reconectando cada rato no debe
// llenar la campanita. El historial de conexión (connectionHistory) SÍ
// registra cada evento sin throttle: para ver "¿en algún momento perdió
// conexión?" conviene el registro completo, no uno recortado.
const CONNECTION_THROTTLE_MS = 5 * 60 * 1000;

// Cuánto esperar después de arrancar el Hub antes de revisar qué pantallas
// no se conectaron -- tiene que ser mayor al intervalo de reintento de la
// app (15s, ver HubSyncClient.kt) para darles varias vueltas de margen antes
// de avisar; si no, cualquier arranque normal dispararía falsos positivos.
const STARTUP_CHECK_DELAY_MS = 90 * 1000;

// Cada cuánto se le manda un ping a cada TV conectada. Sin esto, una TV que
// desaparece de golpe (corte de luz, wifi que se cae, cable desenchufado)
// deja el socket "medio abierto": el Hub la sigue creyendo conectada hasta
// que el TCP del sistema operativo se dé cuenta, que puede tardar horas. Se
// notó en producción con una pantalla que registró dos "online" seguidos y
// ningún "offline" en el medio. Consecuencias de no detectarlo: nunca sale
// el aviso de "se quedó sin conexión", los config_changed se escriben en un
// socket muerto y se pierden en silencio, y el chequeo de arranque cuenta
// como presente una pantalla que no está.
const HEARTBEAT_INTERVAL_MS = 30 * 1000;

/** "::ffff:192.168.1.5" (IPv4 mapeada a IPv6, común en Node) -> "192.168.1.5". */
function normalizeIp(rawIp) {
  if (!rawIp) return null;
  return rawIp.startsWith('::ffff:') ? rawIp.slice('::ffff:'.length) : rawIp;
}

function attachSync(server) {
  const wss = new WebSocketServer({ server, path: '/sync' });
  const clients = new Set();
  // Cuántos sockets abiertos tiene cada pantalla. Un Set perdía la cuenta si
  // una TV reconectaba antes de que se cerrara el socket viejo: al cerrarse
  // ese, la pantalla figuraba desconectada aunque siguiera conectada.
  const connectedScreenIds = new Map();

  // Lo que se hace al conectar/desconectar escribe JSON en disco; en Windows
  // un antivirus u OneDrive puede bloquear el archivo un instante. Una
  // excepción dentro de un evento de ws no la atrapa Express y tumbaba el
  // proceso entero (panel y todas las TVs). Se registra y se sigue.
  const safely = (label, fn) => {
    try {
      fn();
    } catch (err) {
      console.warn(`WebSocket: falló ${label}: ${err.message}`);
    }
  };

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url, 'http://localhost');
    const screenId = normScreenId(url.searchParams.get('screen_id'));
    const ip = normalizeIp(req.socket.remoteAddress);
    const screen = screenId ? getOwn(manifestStore.get().screens, screenId) : undefined;
    if (!screen) {
      // Sin esto, cualquier equipo de la LAN podía abrir /sync con un id
      // inventado y llenar la campanita de avisos "en línea/sin conexión".
      console.log(`WebSocket: conexión rechazada, pantalla desconocida (${ip})`);
      ws.close(1008, 'pantalla desconocida');
      return;
    }
    console.log(`WebSocket: ${screenId} se conectó (${ip})`);
    clients.add(ws);
    connectedScreenIds.set(screenId, (connectedScreenIds.get(screenId) || 0) + 1);

    // Lo pone en true cada vez que la TV contesta un ping (ver el intervalo
    // más abajo). OkHttp, del lado Android, responde los pings solo: es
    // parte del protocolo, no hace falta código en la app.
    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    const screenLabel = screen.name;
    safely('registrar la conexión', () => {
      connectionHistory.add(screenId, 'online', ip);
      notifications.addThrottled(
        'tv_online',
        `"${screenLabel}" está en línea`,
        `tv_online:${screenId}`,
        CONNECTION_THROTTLE_MS,
      );
    });

    ws.on('close', () => {
      console.log(`WebSocket: ${screenId} se desconectó`);
      clients.delete(ws);
      const remaining = (connectedScreenIds.get(screenId) || 1) - 1;
      if (remaining > 0) {
        connectedScreenIds.set(screenId, remaining);
        return; // sigue conectada por otro socket (reconexión)
      }
      connectedScreenIds.delete(screenId);
      safely('registrar la desconexión', () => {
        connectionHistory.add(screenId, 'offline', ip);
        notifications.addThrottled(
          'tv_offline',
          `"${screenLabel}" se quedó sin conexión`,
          `tv_offline:${screenId}`,
          CONNECTION_THROTTLE_MS,
        );
      });
    });

    ws.on('error', (err) => {
      console.warn(`WebSocket: error en la conexión de ${screenId}: ${err.message}`);
    });
  });

  // Da por muerta a la TV que no contestó el ping anterior. terminate()
  // dispara el evento 'close' de arriba, así que la baja queda registrada en
  // el historial y sale el aviso, igual que una desconexión limpia.
  const heartbeat = setInterval(() => {
    for (const ws of clients) {
      if (ws.isAlive === false) {
        console.log('WebSocket: una pantalla no respondió el ping, se la da por desconectada');
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, HEARTBEAT_INTERVAL_MS);
  heartbeat.unref();
  wss.on('close', () => clearInterval(heartbeat));

  /**
   * Chequeo único, a los STARTUP_CHECK_DELAY_MS de este arranque del Hub:
   * qué pantallas registradas todavía no se conectaron. Es la única señal
   * práctica de "esta TV puede tener un problema físico" -- sin esto, la
   * única forma de notarlo es ir a mirar cada una de las 13 pantallas en
   * persona. Un solo aviso agrupado (no uno por pantalla) para no llenar la
   * campanita si varias TVs tardan en prender a la vez.
   */
  setTimeout(() => {
    const manifest = manifestStore.get();
    const missingNames = Object.entries(manifest.screens)
      .filter(([id]) => !connectedScreenIds.has(id))
      .map(([, s]) => s.name);
    if (missingNames.length > 0) {
      safely('avisar pantallas ausentes', () => notifications.add(
        'screens_missing_at_startup',
        `Al arrancar el Hub, estas pantallas no se conectaron todavía: ${missingNames.join(', ')} -- revisar que estén prendidas y conectadas a la red`,
      ));
    }
  }, STARTUP_CHECK_DELAY_MS).unref();

  manifestStore.onChanged(() => {
    const message = JSON.stringify({ type: 'config_changed' });
    for (const ws of clients) {
      if (ws.readyState === ws.OPEN) {
        ws.send(message);
      }
    }
    if (clients.size > 0) {
      console.log(`WebSocket: config_changed avisado a ${clients.size} pantalla(s) conectada(s)`);
    }
  });

  return wss;
}

module.exports = { attachSync };
