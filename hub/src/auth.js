const usersStore = require('./store/users');

function requireAuth(req, res, next) {
  // La sesión dura 30 días: sin revalidar contra users.json, un usuario
  // borrado (o con la contraseña cambiada) seguía operando, y un cambio de
  // rol no se aplicaba hasta volver a iniciar sesión.
  if (req.session.user) {
    const current = usersStore.findByUsername(req.session.user.username);
    const stale = !current ||
      (current.password_changed_at || null) !== (req.session.user.password_changed_at || null);
    if (stale) {
      delete req.session.user;
    } else {
      req.session.user.role = current.role;
    }
  }
  if (!req.session.user) {
    // req.originalUrl (no req.path): al montar este middleware con
    // app.use('/api/admin/x', requireAuth, router), Express recorta el
    // prefijo de montaje de req.path/req.url para toda la cadena — solo
    // req.originalUrl conserva la ruta completa que pidió el navegador.
    if (req.originalUrl.startsWith('/api/')) {
      return res.status(401).json({ error: 'No autenticado' });
    }
    return res.redirect('/login');
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.session.user || req.session.user.role !== 'administrador') {
    return res.status(403).json({ error: 'Esta acción requiere el rol de administrador' });
  }
  next();
}

module.exports = { requireAuth, requireAdmin };
