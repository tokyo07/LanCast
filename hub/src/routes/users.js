// Rutas de solo-administrador — montado en /api/admin/users, con
// requireAdmin ya aplicado desde server.js. Ver docs/ARQUITECTURA.md
// sección 8 ("Autenticación y roles").
const express = require('express');
const usersStore = require('../store/users');

const router = express.Router();

router.get('/', (req, res) => {
  res.json(usersStore.listUsers());
});

router.post('/', (req, res) => {
  const { username, password, role } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Falta usuario o contraseña' });
  }
  if (!['administrador', 'publicador'].includes(role)) {
    return res.status(400).json({ error: 'El rol tiene que ser "administrador" o "publicador"' });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: 'La contraseña tiene que tener al menos 8 caracteres' });
  }
  try {
    const user = usersStore.createUser({ username, password, role });
    const { password_hash: _omit, ...safe } = user;
    res.status(201).json(safe);
  } catch (err) {
    res.status(409).json({ error: err.message });
  }
});

router.post('/:username/password', (req, res) => {
  const { password } = req.body;
  if (!password || password.length < 8) {
    return res.status(400).json({ error: 'La contraseña tiene que tener al menos 8 caracteres' });
  }
  try {
    usersStore.changePassword(req.params.username, password);
    res.json({ ok: true });
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

router.delete('/:username', (req, res) => {
  if (req.params.username === req.session.user.username) {
    return res.status(400).json({ error: 'No podés eliminar tu propio usuario mientras tenés la sesión iniciada' });
  }
  const ok = usersStore.deleteUser(req.params.username);
  if (!ok) return res.status(404).json({ error: 'Usuario no encontrado' });
  res.json({ ok: true });
});

module.exports = router;
