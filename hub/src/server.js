const path = require('path');
const fs = require('fs');
const express = require('express');
const { lanAddresses } = require('./lanAddress');
const session = require('express-session');
const FileStoreFactory = require('session-file-store');

const usersStore = require('./store/users');
const { requireAuth, requireAdmin } = require('./auth');
const configRouter = require('./routes/config');
const pairRouter = require('./routes/pair');
const videosRouter = require('./routes/videos');
const screensRouter = require('./routes/screens');
const usersRouter = require('./routes/users');
const notificationsRouter = require('./routes/notifications');
const connectionHistoryRouter = require('./routes/connectionHistory');
const { publishHub } = require('./discovery');
const { attachSync } = require('./sync');
const { checkDiskSpace } = require('./diskSpace');
const { getHubId } = require('./hubIdentity');
const manifestStore = require('./store/manifest');
const { normScreenId, getOwn } = require('./ids');
const { isAuthorized } = require('./screenAuth');

const FileStore = FileStoreFactory(session);
const crypto = require('crypto');

const PORT = process.env.PORT || 4173;

// Rutas de código y de datos: ver src/paths.js (LANCAST_DATA_DIR).
const { DATA_ROOT, DATA_DIR, FILES_DIR, PUBLIC_DIR, SESSION_SECRET_PATH } = require('./paths');

fs.mkdirSync(path.join(FILES_DIR, 'videos'), { recursive: true });
fs.mkdirSync(path.join(DATA_DIR, 'sessions'), { recursive: true });
fs.mkdirSync(path.join(DATA_DIR, 'tmp-uploads'), { recursive: true });

/**
 * SECURITY FIX (CVE-HUB-SESSION-001): Securely get or generate session secret.
 * Production requires SESSION_SECRET environment variable.
 * Development auto-generates and saves to .session-secret (not tracked in git).
 */
function getSessionSecret() {
  const secretFromEnv = process.env.SESSION_SECRET;

  // 1. If provided via environment, use it (required for production)
  if (secretFromEnv) {
    if (secretFromEnv.length < 32) {
      throw new Error('SESSION_SECRET must be at least 32 characters long');
    }
    console.log('[SESSION] ✓ Using SESSION_SECRET from environment');
    return secretFromEnv;
  }

  // 2. Sin variable de entorno: secreto aleatorio persistido en
  // <datos>/.session-secret (fuera de git). Es igual de seguro que uno puesto a
  // mano; antes, con NODE_ENV=production y sin SESSION_SECRET el Hub se
  // negaba a arrancar, lo que solo servía para dejar a las TVs sin Hub.
  // 3. Reusar el secreto guardado si ya existe
  const devSecretPath = SESSION_SECRET_PATH;
  if (fs.existsSync(devSecretPath)) {
    const secret = fs.readFileSync(devSecretPath, 'utf8').trim();
    console.log('[SESSION] ✓ Usando el secreto de sesión guardado en .session-secret');
    return secret;
  }

  // 4. Generate a new development secret and save it locally
  console.warn('[SESSION] Generating new development session secret...');
  const newSecret = crypto.randomBytes(32).toString('hex');

  // Ensure .gitignore includes .session-secret
  const gitignorePath = path.join(DATA_ROOT, '.gitignore');
  if (fs.existsSync(gitignorePath)) {
    const gitignoreContent = fs.readFileSync(gitignorePath, 'utf8');
    if (!gitignoreContent.includes('.session-secret')) {
      fs.appendFileSync(gitignorePath, '\n.session-secret\n');
      console.log('[SESSION] ✓ Added .session-secret to .gitignore');
    }
  }

  fs.writeFileSync(devSecretPath, newSecret);
  console.log('[SESSION] ✓ Session secret saved to .session-secret (not tracked in git)');
  
  return newSecret;
}

// Get and validate session secret on startup (si falla, lanza: el que
// arranca el Hub decide -- la consola sale con código 1, el programa de
// escritorio muestra un aviso).
const sessionSecret = getSessionSecret();
console.log('[SESSION] ✓ Session security configured successfully');

const app = express();
app.disable('x-powered-by');
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// ✓ FIXED: Use securely generated/provided secret with security flags
app.use(
  session({
    store: new FileStore({ path: path.join(DATA_DIR, 'sessions') }),
    secret: sessionSecret,  // ✓ No default value, securely configured
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,         // ✓ Prevent JS access
      // El Hub corre en HTTP plano dentro de la LAN (ARQUITECTURA.md 8.5). Con
      // secure:true el navegador descarta la cookie y el login "funciona" pero
      // no queda ninguna sesión. Antes se activaba con NODE_ENV=production
      // (una variable de entorno de Windows bastaba para romper el panel).
      // Solo encenderlo si algún día el Hub se sirve por HTTPS.
      secure: process.env.HUB_HTTPS === '1',
      sameSite: 'Strict',     // ✓ CSRF protection
      maxAge: 30 * 24 * 60 * 60 * 1000  // 30 days
    },
  }),
);

// --- Público: lo consultan las TVs, sin login (ver ARQUITECTURA.md sección 5) ---

// CORS solo para las rutas públicas de las TVs. La app web de Samsung/LG
// (tv-web/) corre desde su propio origen (file://, app://, o localhost en la
// simulación) y sin estos encabezados el navegador de la TV bloquea las
// respuestas. Es seguro abrirlo a "*": estas rutas no usan cookies ni sesión
// (el panel sigue sin CORS, así que ninguna página ajena puede leerlo).
const TV_PUBLIC_PATHS = ['/api/screens', '/api/pair', '/api/hub', '/files'];
app.use(TV_PUBLIC_PATHS, (req, res, next) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
  if (req.method === 'OPTIONS') {
    res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type, Range, X-LanCast-Token');
    // Chrome (Private Network Access) lo pide antes de dejar que una página
    // hable con una IP de la red local.
    res.set('Access-Control-Allow-Private-Network', 'true');
    res.set('Access-Control-Max-Age', '600');
    return res.sendStatus(204);
  }
  next();
});

// Identificación liviana del Hub: la app web de TV no puede usar mDNS, así
// que prueba las IPs de su propia subred con esta ruta (ver tv-web/js/hub.js).
// Solo dice "soy un LanCast Hub" y su hub_id; nada privado.
app.get('/api/hub', (req, res) => res.json({ app: 'lancast-hub', hub_id: getHubId() }));

app.use('/api/screens', configRouter);
app.use('/api/pair', pairRouter);
// Videos: solo para la TV vinculada a una pantalla que tenga ese video
// asignado (?screen=<id>&token=<token>, o el header X-LanCast-Token). Antes
// eran públicos para toda la red local. sendFile atiende los pedidos por
// rangos (Range), que usan la descarga reanudable y el <video> de la app web.
app.get('/files/videos/:file', async (req, res, next) => {
  const match = /^([A-Za-z0-9_-]{1,128})\.mp4$/.exec(req.params.file);
  const screenId = normScreenId(req.query.screen);
  const manifest = manifestStore.get();
  const screen = screenId && getOwn(manifest.screens, screenId);
  if (!match || !screen || !screen.video_ids.includes(match[1])) return res.sendStatus(404);
  try {
    if (!(await isAuthorized(req, screenId, screen))) return res.sendStatus(401);
  } catch (err) {
    return next(err);
  }
  res.sendFile(path.join(FILES_DIR, 'videos', `${match[1]}.mp4`), { dotfiles: 'deny' }, (err) => {
    if (err && !res.headersSent) res.sendStatus(err.status || 404);
  });
});

// --- Primer arranque: crear la cuenta de administrador desde el navegador ---
// Reemplaza a `npm run crear-admin` (consola) para usuarios sin conocimientos
// técnicos. Solo funciona mientras no exista ningún administrador y solo
// desde la propia PC del Hub: si no, cualquier equipo de la red podría
// adelantarse y quedarse con la primera cuenta.
const LOCAL_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const isLocalRequest = (req) => LOCAL_ADDRESSES.has(req.socket.remoteAddress);

app.get('/setup', (req, res) => {
  if (usersStore.hasAnyAdmin()) return res.redirect('/login');
  res.sendFile(path.join(PUBLIC_DIR, 'setup.html'));
});

app.post('/setup', (req, res, next) => {
  if (usersStore.hasAnyAdmin()) {
    return res.status(409).json({ error: 'Ya existe una cuenta de administrador. Inicia sesión.' });
  }
  if (!isLocalRequest(req)) {
    return res.status(403).json({
      error: 'Por seguridad, la primera cuenta solo se puede crear desde la computadora donde está instalado LanCast Hub.',
    });
  }
  // Aceptación expresa de los términos (TERMS.md): la cuenta de administrador
  // es el paso por el que pasa siempre quien instala el Hub.
  if ((req.body || {}).accept_terms !== true) {
    return res.status(400).json({ error: 'Para continuar tienes que aceptar los términos de uso y la política de privacidad.' });
  }
  const username = String((req.body || {}).username || '').trim();
  const password = String((req.body || {}).password || '');
  if (!/^[\p{L}\p{N}._-]{1,40}$/u.test(username)) {
    return res.status(400).json({ error: 'El usuario solo puede tener letras, números, punto, guion y guion bajo (máx. 40).' });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: 'La contraseña tiene que tener al menos 8 caracteres.' });
  }
  let user;
  try {
    user = usersStore.createUser({ username, password, role: 'administrador' });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
  req.session.regenerate((err) => {
    if (err) return next(err);
    req.session.user = { username: user.username, role: user.role, password_changed_at: null };
    console.log(`Cuenta de administrador creada; términos de uso aceptados (${new Date().toISOString()})`);
    res.json({ ok: true });
  });
});

// --- Login ---
app.get('/login', (req, res) => {
  if (!usersStore.hasAnyAdmin()) return res.redirect('/setup');
  if (req.session.user) return res.redirect('/admin');
  res.sendFile(path.join(PUBLIC_DIR, 'login.html'));
});

// Límite de intentos de login por IP: sin esto, cualquier equipo de la LAN
// podía probar contraseñas sin freno. En memoria a propósito (se reinicia con
// el Hub); 10 intentos fallidos por IP cada 15 minutos.
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILS = 10;
const loginFails = new Map(); // ip -> { count, since }

function loginBlocked(ip) {
  const entry = loginFails.get(ip);
  if (!entry) return false;
  if (Date.now() - entry.since > LOGIN_WINDOW_MS) {
    loginFails.delete(ip);
    return false;
  }
  return entry.count >= LOGIN_MAX_FAILS;
}

function registerLoginFail(ip) {
  const entry = loginFails.get(ip);
  if (!entry || Date.now() - entry.since > LOGIN_WINDOW_MS) {
    loginFails.set(ip, { count: 1, since: Date.now() });
  } else {
    entry.count += 1;
  }
}

app.post('/login', async (req, res, next) => {
  try {
    const ip = req.socket.remoteAddress || 'desconocida';
    if (loginBlocked(ip)) {
      return res.status(429).json({ error: 'Demasiados intentos fallidos. Espera unos minutos y vuelve a intentarlo.' });
    }
    const { username, password } = req.body || {};
    const user = await usersStore.verifyPassword(String(username || ''), String(password || ''));
    if (!user) {
      registerLoginFail(ip);
      return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
    }
    loginFails.delete(ip);
    // Sesión nueva al iniciar sesión (evita fijación de sesión).
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.user = {
        username: user.username,
        role: user.role,
        password_changed_at: user.password_changed_at || null,
      };
      res.json({ ok: true, user: { username: user.username, role: user.role } });
    });
  } catch (err) {
    next(err);
  }
});

app.post('/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get('/api/me', requireAuth, (req, res) => res.json({ username: req.session.user.username, role: req.session.user.role }));
// IP de esta computadora en la red: el panel la muestra para escribirla en la
// TV (Configuración avanzada) cuando la TV no encuentra el Hub sola.
app.get('/api/admin/hub-info', requireAuth, (req, res) => res.json({ addresses: lanAddresses() }));

// --- Panel: requiere sesión iniciada ---
app.get('/admin', requireAuth, (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'admin.html'));
});

app.use('/api/admin/videos', requireAuth, videosRouter);
app.use('/api/admin/screens', requireAuth, screensRouter);
app.use('/api/admin/users', requireAuth, requireAdmin, usersRouter);
app.use('/api/admin/notifications', requireAuth, notificationsRouter);
app.use('/api/admin/connection-history', requireAuth, connectionHistoryRouter);

app.get('/', (req, res) => {
  if (!usersStore.hasAnyAdmin()) return res.redirect('/setup');
  res.redirect(req.session.user ? '/admin' : '/login');
});
app.use(express.static(PUBLIC_DIR));

// Manejador de errores de último recurso — evita que un throw inesperado
// tire el proceso entero (Express 5 ya reenvía acá los rechazos de
// handlers async, no hace falta try/catch en cada uno).
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Error interno del Hub' });
});

/**
 * Arranca el Hub. Devuelve una promesa que se resuelve cuando el puerto ya
 * está escuchando (o se rechaza, p. ej. con EADDRINUSE si ya hay otro Hub).
 * La usan `node src/server.js` (abajo) y el programa de escritorio
 * (desktop/main.js), que corre el Hub dentro de su propio proceso.
 */
function start({ port = PORT } = {}) {
  return new Promise((resolve, reject) => {
    const server = app.listen(port);
    server.once('error', reject);
    server.once('listening', () => {
      server.off('error', reject);
      console.log(`Hub Local escuchando en http://localhost:${port}`);
      console.log(`Panel: http://localhost:${port}/admin`);
      console.log(`Datos en: ${DATA_ROOT}`);
      if (!usersStore.hasAnyAdmin()) {
        console.log(`Primer arranque: abre http://localhost:${port} en esta computadora para crear la cuenta de administrador.`);
      }

      const wss = attachSync(server);
      const mdns = publishHub(port);

      // Al arrancar, y después cada 6 horas mientras el Hub siga prendido (la
      // otra vía es justo después de cada subida, ver routes/videos.js) -- así se
      // nota un disco lleno aunque nadie suba nada en un rato largo.
      checkDiskSpace(FILES_DIR);
      const diskSpaceInterval = setInterval(() => checkDiskSpace(FILES_DIR), 6 * 60 * 60 * 1000);
      diskSpaceInterval.unref();

      // Retirar el anuncio mDNS prolijamente al cerrar — si no, algunas TVs
      // pueden quedarse con la entrada vieja en caché unos minutos hasta que
      // expire sola. Devuelve una promesa que se resuelve al terminar.
      let stopping = null;
      function stop() {
        if (stopping) return stopping;
        console.log('\nCerrando Hub Local...');
        clearInterval(diskSpaceInterval);

        // Cerrar los WebSocket a mano ANTES que el servidor. server.close() deja de
        // aceptar conexiones nuevas pero espera a que terminen las abiertas, y un
        // WebSocket no termina nunca: sin esto el proceso queda vivo para siempre.
        //
        // No es teórico, y las consecuencias eran peores que "no se apaga": el
        // proceso viejo soltaba el puerto pero seguía sosteniendo las conexiones de
        // las TVs, así que al arrancar uno nuevo quedaban dos Hubs. Las TVs seguían
        // habladas con el zombi -- que les contestaba los pings, o sea que veían una
        // conexión sana y nunca reconectaban -- mientras sus polls iban al Hub nuevo,
        // que no las tenía. Desde el panel: "ninguna pantalla conectada", sin que
        // nada del lado de la TV estuviera mal.
        for (const ws of wss.clients) {
          ws.terminate();
        }

        stopping = Promise.resolve(mdns.stop())
          .catch(() => {})
          .then(
            () =>
              new Promise((done) => {
                server.close(() => done());
                if (server.closeAllConnections) server.closeAllConnections();
                // Red de seguridad por si algo más quedó reteniendo el servidor: es
                // preferible cortar de una que dejar otro proceso colgado.
                setTimeout(done, 3000).unref();
              }),
          );
        return stopping;
      }

      resolve({ server, port, stop });
    });
  });
}

module.exports = { start, app };

// `npm start` / `node src/server.js`: arranca solo y sale con Ctrl+C.
if (require.main === module) {
  start()
    .then(({ stop }) => {
      const shutdown = () => stop().then(() => process.exit(0));
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch((err) => {
      if (err.code === 'EADDRINUSE') {
        console.error(`[HUB] ✗ El puerto ${PORT} ya está en uso (¿hay otro LanCast Hub abierto?).`);
      } else {
        console.error('[HUB] ✗ FATAL:', err.message);
      }
      process.exit(1);
    });
}
