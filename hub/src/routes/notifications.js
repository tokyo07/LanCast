// Montado en /api/admin/notifications, con requireAuth (cualquier rol --
// tanto administrador como publicador quieren enterarse de esta actividad).
const express = require('express');
const notifications = require('../store/notifications');

const router = express.Router();

router.get('/', (req, res) => {
  res.json({ items: notifications.list(), unread: notifications.unreadCount() });
});

router.post('/read', (req, res) => {
  notifications.markAllRead();
  res.json({ ok: true });
});

router.delete('/:id', (req, res) => {
  if (!notifications.remove(req.params.id)) {
    return res.status(404).json({ error: 'Notificación no encontrada' });
  }
  res.json({ ok: true });
});

// Borra TODAS. Sin vuelta atrás, pero es un registro de actividad reciente
// (tope 50), no un dato del que dependa nada del sistema.
router.delete('/', (req, res) => {
  notifications.clear();
  res.json({ ok: true });
});

module.exports = router;
