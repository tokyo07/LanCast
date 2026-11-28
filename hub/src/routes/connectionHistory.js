// Montado en /api/admin/connection-history, con requireAuth (cualquier rol).
const express = require('express');
const connectionHistory = require('../store/connectionHistory');
const manifestStore = require('../store/manifest');

const router = express.Router();

router.get('/', (req, res) => {
  const manifest = manifestStore.get();
  const items = connectionHistory.list().map((entry) => ({
    ...entry,
    screen_name: manifest.screens[entry.screen_id]?.name || entry.screen_id,
  }));
  res.json({ items });
});

router.delete('/:id', (req, res) => {
  if (!connectionHistory.remove(req.params.id)) {
    return res.status(404).json({ error: 'Registro no encontrado' });
  }
  res.json({ ok: true });
});

// Borra TODO el historial. Es el registro que sirve para contestar "¿esta TV
// perdió conexión en algún momento?", así que borrarlo pierde esa evidencia
// -- por eso el panel pide confirmación antes de llamar acá.
router.delete('/', (req, res) => {
  connectionHistory.clear();
  res.json({ ok: true });
});

module.exports = router;
