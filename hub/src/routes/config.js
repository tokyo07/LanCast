// Endpoint público — lo consultan las TVs, sin login. Ver docs/ARQUITECTURA.md
// sección 5 (protocolo de sincronización): en la Fase 0 este es el único
// camino de sync, por poll; el WebSocket llega en la Fase 2.
const express = require('express');
const manifestStore = require('../store/manifest');
const notifications = require('../store/notifications');
const screenStatus = require('../store/screenStatus');
const { normScreenId, getOwn } = require('../ids');
const { getHubId } = require('../hubIdentity');
const { isAuthorized } = require('../screenAuth');

const router = express.Router();

// Normaliza el :screenId de todas las rutas de este router (ver ids.js). Un id
// con formato inválido responde 404 sin tocar el manifiesto ni screen_status.
router.param('screenId', (req, res, next, raw) => {
  const id = normScreenId(raw);
  if (!id) return res.status(404).json({ error: 'Pantalla no encontrada', hub_id: getHubId() });
  req.screenId = id;
  next();
});

// Todas las rutas de la TV exigen el token de la TV vinculada (ver
// screenAuth.js). 404 si la pantalla no existe -- la TV se desvincula solo si
// lo dice SU Hub (hub_id) --; 401 si el token no corresponde, que la TV toma
// como "no sé" y no borra nada.
router.use('/:screenId', async (req, res, next) => {
  // router.param no corre para router.use: se normaliza acá también.
  req.screenId = normScreenId(req.params.screenId);
  const screen = req.screenId && getOwn(manifestStore.get().screens, req.screenId);
  if (!screen) return res.status(404).json({ error: 'Pantalla no encontrada', hub_id: getHubId() });
  try {
    if (await isAuthorized(req, req.screenId, screen)) return next();
  } catch (err) {
    return next(err);
  }
  res.status(401).json({ error: 'Esta TV no está vinculada a esta pantalla', hub_id: getHubId() });
});

router.get('/:screenId/config', (req, res) => {
  const manifest = manifestStore.get();
  const screen = getOwn(manifest.screens, req.screenId);
  if (!screen) {
    // hub_id: la TV solo se desvincula si el 404 viene de SU Hub.
    return res.status(404).json({ error: 'Pantalla no encontrada', hub_id: getHubId() });
  }

  // La TV manda qué versión de la app tiene instalada. Es el único momento en
  // que el Hub puede enterarse -- sin esto, después de publicar una
  // actualización no hay forma de saber qué pantallas la tomaron y cuáles
  // quedaron atrás, salvo ir a mirarlas una por una.
  const versionCode = parseInt(req.query.version_code, 10);
  const intentos = parseInt(req.query.ws_intentos, 10);
  const hace = parseInt(req.query.ws_hace, 10);
  // El estado del WebSocket solo viaja si la app es lo bastante nueva para
  // mandarlo (ver SyncStatus.kt); si no vino, se deja undefined y el store
  // conserva lo anterior.
  const ws = req.query.ws === undefined ? undefined : {
    conectado: req.query.ws === '1',
    intentos: Number.isInteger(intentos) ? intentos : null,
    // Segundos desde el último intento, no una fecha: el reloj de una TV
    // puede estar mal y arruinaría la lectura.
    hace_segundos: Number.isInteger(hace) ? hace : null,
    ultimo_error: req.query.ws_error ? String(req.query.ws_error).slice(0, 200) : null,
    reportado_at: new Date().toISOString(),
  };
  // Que falle guardar el estado de la TV (archivo bloqueado por el antivirus,
  // disco lleno) no puede dejar a la pantalla sin su configuración.
  try {
    screenStatus.report(req.screenId, {
      appVersionCode: Number.isInteger(versionCode) ? versionCode : undefined,
      appVersionName: req.query.version_name ? String(req.query.version_name).slice(0, 50) : undefined,
      ws,
    });
  } catch (err) {
    console.warn(`No se pudo guardar el estado de ${req.screenId}: ${err.message}`);
  }

  const videos = screen.video_ids
    .map((id) => {
      const video = getOwn(manifest.videos, id);
      if (!video) return null;
      // Siempre ".mp4": routes/videos.js guarda cada subida como "<id>.mp4"
      // sin importar su nombre original. Usar la extensión original
      // (".MP4", ".mov") publicaba una URL que daba 404 en la TV.
      return {
        id,
        filename: video.filename,
        url: `/files/videos/${id}.mp4`,
        sha256: video.sha256,
        size_bytes: video.size_bytes,
      };
    })
    .filter(Boolean);

  res.json({ version: manifest.version, hub_id: getHubId(), screen_id: req.screenId, screen_name: screen.name, videos });
});

/**
 * Lo llama la TV cuando un video arranca a reproducirse de verdad (no
 * cuando termina de descargarse). Público como el resto de esta ruta -- la
 * TV no tiene sesión. Solo la PRIMERA llamada por video dispara la
 * confirmación en la campanita del panel; las siguientes vueltas del bucle
 * (o el mismo video en otra pantalla) no vuelven a avisar.
 */
router.post('/:screenId/playback', async (req, res) => {
  const manifest = manifestStore.get();
  const screen = getOwn(manifest.screens, req.screenId);
  if (!screen) {
    // hub_id: la TV solo se desvincula si el 404 viene de SU Hub.
    return res.status(404).json({ error: 'Pantalla no encontrada', hub_id: getHubId() });
  }
  const videoId = (req.body || {}).video_id;
  const video = getOwn(manifest.videos, videoId);
  if (!video) {
    return res.status(404).json({ error: 'Video no encontrado' });
  }

  if (!video.first_played_at) {
    await manifestStore.mutate((m) => {
      const v = getOwn(m.videos, videoId);
      if (v) v.first_played_at = new Date().toISOString();
    });
    notifications.add('video_playing', `"${video.filename}" ya se está reproduciendo en "${screen.name}"`);
  }

  res.json({ ok: true });
});

/**
 * Lo llama la TV cuando ExoPlayer no puede reproducir un video (formato o
 * resolución que el decoder de hardware de ese dispositivo no soporta,
 * archivo corrupto, etc.) -- ver PlaybackController.kt del lado Android. La
 * TV ya se recupera sola (descarta el video y sigue con el resto de la
 * cola); esto es solo para que quede visible en el panel, porque si no la
 * única forma de enterarse es yendo a mirar la pantalla en persona o el
 * logcat del dispositivo.
 */
router.post('/:screenId/playback-error', (req, res) => {
  const manifest = manifestStore.get();
  const screen = getOwn(manifest.screens, req.screenId);
  if (!screen) {
    // hub_id: la TV solo se desvincula si el 404 viene de SU Hub.
    return res.status(404).json({ error: 'Pantalla no encontrada', hub_id: getHubId() });
  }
  const videoId = (req.body || {}).video_id;
  const reason = String((req.body || {}).reason || 'motivo desconocido').slice(0, 200);
  const label = getOwn(manifest.videos, videoId)?.filename || String(videoId || '(video desconocido)').slice(0, 64);

  notifications.add('video_broken', `"${label}" no se pudo reproducir en "${screen.name}" (${reason})`);

  res.json({ ok: true });
});

module.exports = router;
