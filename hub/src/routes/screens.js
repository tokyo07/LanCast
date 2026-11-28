// Rutas protegidas — cualquier usuario logueado puede gestionar pantallas.
// Montado en /api/admin/screens. El endpoint público que consulta la TV
// (GET /api/screens/:id/config) vive en routes/config.js, separado a
// propósito para no mezclar rutas públicas con protegidas bajo el mismo prefijo.
const express = require('express');
const manifestStore = require('../store/manifest');
const screenStatus = require('../store/screenStatus');
const { getOwn } = require('../ids');
const pairing = require('../store/pairing');
const notifications = require('../store/notifications');

const router = express.Router();

function slugify(name) {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // saca los acentos (Ó -> O -> "") tras NFD
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    // La app Android rechaza ids de más de 64 caracteres para el WebSocket.
    .slice(0, 64)
    .replace(/-+$/, '');
}

router.get('/', (req, res) => {
  const manifest = manifestStore.get();
  const status = screenStatus.get();
  // token_hash (ver screenAuth.js) no sale del Hub: el panel no lo necesita.
  const screens = Object.entries(manifest.screens).map(([id, { token_hash: _omit, ...s }]) => ({
    id,
    ...s,
    // Puede no haber nada todavía: una pantalla recién creada que aún no
    // consultó su configuración, o una TV con una versión de la app anterior
    // a que empezara a reportarla.
    ...(status[id] || {}),
  }));
  res.json(screens);
});

router.post('/', async (req, res) => {
  const name = String(req.body.name || '').trim().slice(0, 80);
  // Código de 6 dígitos que muestra la TV (opcional: también se puede crear
  // la pantalla primero y emparejar la TV después). Ver store/pairing.js.
  const pairCode = String(req.body.pair_code || '').replace(/\s+/g, '');
  if (!name) {
    return res.status(400).json({ error: 'Falta el nombre de la pantalla' });
  }
  if (pairCode && !pairing.CODE_RE.test(pairCode)) {
    return res.status(400).json({ error: 'El código de la TV tiene 6 números' });
  }
  if (pairCode && !pairing.findPending(pairCode)) {
    return res.status(404).json({
      error: 'Ninguna TV está mostrando ese código. Revisa que la TV tenga LanCast abierto y esté en la misma red que esta PC.',
    });
  }
  const id = slugify(name);
  if (!id) {
    return res.status(400).json({ error: 'Nombre inválido — usá al menos una letra o número' });
  }

  const manifest = manifestStore.get();
  if (getOwn(manifest.screens, id)) {
    return res.status(409).json({ error: `Ya existe una pantalla "${name}"` });
  }

  await manifestStore.mutate((m) => {
    m.screens[id] = { name, video_ids: [] };
  });

  let paired = false;
  if (pairCode) {
    const tokenHash = pairing.complete(pairCode, id, name);
    paired = Boolean(tokenHash);
    if (paired) {
      // Solo esta TV podrá pedir la configuración y los videos de la pantalla.
      await manifestStore.mutate((m) => {
        if (m.screens[id]) m.screens[id].token_hash = tokenHash;
      });
      try {
        notifications.add('tv_paired', `La TV "${name}" quedó vinculada`);
      } catch (err) {
        console.warn(`No se pudo registrar el aviso de vinculación: ${err.message}`);
      }
    }
  }

  res.status(201).json({ id, name, video_ids: [], paired });
});

/** Vincular una TV a una pantalla que ya existe (reemplazo de TV, TV reseteada). */
router.post('/:screenId/pair', async (req, res) => {
  const { screenId } = req.params;
  const screen = getOwn(manifestStore.get().screens, screenId);
  if (!screen) {
    return res.status(404).json({ error: 'Pantalla no encontrada' });
  }
  const pairCode = String((req.body || {}).pair_code || '').replace(/\s+/g, '');
  if (!pairing.CODE_RE.test(pairCode)) {
    return res.status(400).json({ error: 'El código de la TV tiene 6 números' });
  }
  const tokenHash = pairing.complete(pairCode, screenId, screen.name);
  if (!tokenHash) {
    return res.status(404).json({
      error: 'Ninguna TV está mostrando ese código. Revisa que la TV tenga LanCast abierto y esté en la misma red que esta PC.',
    });
  }
  // La TV nueva reemplaza a la anterior: la vieja deja de tener acceso.
  await manifestStore.mutate((m) => {
    if (m.screens[screenId]) m.screens[screenId].token_hash = tokenHash;
  });
  res.json({ ok: true, id: screenId });
});

router.put('/:screenId/videos', async (req, res) => {
  const { screenId } = req.params;
  const { video_ids: videoIds } = req.body;
  const manifest = manifestStore.get();

  if (!getOwn(manifest.screens, screenId)) {
    return res.status(404).json({ error: 'Pantalla no encontrada' });
  }
  if (!Array.isArray(videoIds)) {
    return res.status(400).json({ error: 'video_ids tiene que ser un array de IDs de video' });
  }
  const invalid = videoIds.filter((id) => !getOwn(manifest.videos, id));
  if (invalid.length) {
    return res.status(400).json({ error: `Video(s) inexistente(s): ${invalid.join(', ')}` });
  }

  await manifestStore.mutate((m) => {
    m.screens[screenId].video_ids = videoIds;
  });

  res.json({ id: screenId, video_ids: videoIds });
});

router.delete('/:screenId', async (req, res) => {
  const { screenId } = req.params;
  const manifest = manifestStore.get();
  if (!getOwn(manifest.screens, screenId)) {
    return res.status(404).json({ error: 'Pantalla no encontrada' });
  }

  await manifestStore.mutate((m) => {
    delete m.screens[screenId];
  });

  res.json({ ok: true });
});

module.exports = router;
