// LanCast Hub como programa de escritorio (Electron).
//
// Corre el servidor de src/server.js dentro de este mismo proceso (Electron
// trae su propio Node: el usuario no instala nada), pone un ícono en la
// bandeja de Windows / barra de menú de Mac y abre el panel en el navegador.
// No hay ventanas propias: el panel es la misma web de siempre.
//
// Los datos (data/, files/, .session-secret) van a la carpeta de datos del
// usuario -- %APPDATA%\LanCast Hub en Windows, ~/Library/Application
// Support/LanCast Hub en Mac -- y no a la carpeta del programa, que en una
// instalación normal es de solo lectura y se borra al desinstalar.
const path = require('path');
const fs = require('fs');
const { app, Tray, Menu, nativeImage, shell, dialog } = require('electron');
const { lanAddresses } = require('../src/lanAddress');

// Sin ventanas propias (solo el ícono de la bandeja): no hace falta la GPU.
// Evita que Electron cargue el driver gráfico y su caché en disco.
app.disableHardwareAcceleration();

const PORT = Number(process.env.PORT) || 4173;
const PANEL_URL = `http://localhost:${PORT}`;
// Así arranca cuando lo lanza el inicio de sesión: sin abrir el navegador.
const HIDDEN_ARG = '--oculto';

let tray = null;
let hub = null;

// LANCAST_DATA_DIR ya definida (pruebas de desarrollo) manda sobre la
// carpeta de datos del usuario.
const DATA_DIR = process.env.LANCAST_DATA_DIR || app.getPath('userData');
function dataDir() {
  return DATA_DIR;
}

// --- Registro en <datos>/logs/hub.log (para soporte: no hay consola) ---
function setupLog() {
  const logsDir = path.join(dataDir(), 'logs');
  fs.mkdirSync(logsDir, { recursive: true });
  const logPath = path.join(logsDir, 'hub.log');
  // Que no crezca para siempre: se reinicia al pasar de 5 MB.
  try {
    if (fs.statSync(logPath).size > 5 * 1024 * 1024) fs.renameSync(logPath, `${logPath}.1`);
  } catch {
    /* no existe todavía */
  }
  const stream = fs.createWriteStream(logPath, { flags: 'a' });
  for (const level of ['log', 'info', 'warn', 'error']) {
    const original = console[level].bind(console);
    console[level] = (...args) => {
      original(...args);
      const line = args.map((a) => (a instanceof Error ? a.stack : typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
      stream.write(`${new Date().toISOString()} [${level}] ${line}\n`);
    };
  }
  return logPath;
}

// --- Red de seguridad: ningún error de fondo muestra un cuadro técnico ---
// Electron, ante una excepción no atrapada en el proceso principal, muestra
// "A JavaScript error occurred in the main process" con el stack: algo que
// asusta a un usuario no técnico y no le dice qué hacer. El Hub corre en este
// mismo proceso, así que un fallo pasajero de red (mDNS, un socket) caería
// acá. Se registra en hub.log y el programa sigue; los errores que sí impiden
// funcionar (no poder abrir el puerto) se avisan aparte, con un mensaje claro.
process.on('uncaughtException', (err) => {
  console.error('[ESCRITORIO] Error no atrapado (el programa sigue):', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[ESCRITORIO] Promesa rechazada sin manejar (el programa sigue):', reason);
});

// --- Preferencias del programa (no del Hub) ---
function settingsPath() {
  return path.join(dataDir(), 'escritorio.json');
}
function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsPath(), 'utf8'));
  } catch {
    return {};
  }
}
function writeSettings(settings) {
  fs.writeFileSync(settingsPath(), JSON.stringify(settings, null, 2));
}

function openPanel() {
  shell.openExternal(PANEL_URL);
}

// --- Iniciar con Windows / al iniciar sesión en Mac ---
// En Linux setLoginItemSettings no hace nada; el menú lo oculta.
const loginItemSupported = process.platform === 'win32' || process.platform === 'darwin';
function startsAtLogin() {
  return app.getLoginItemSettings({ args: [HIDDEN_ARG] }).openAtLogin;
}
function setStartsAtLogin(enabled) {
  app.setLoginItemSettings({ openAtLogin: enabled, args: [HIDDEN_ARG] });
}

function buildMenu() {
  const ip = lanAddresses()[0];
  const items = [
    { label: hub ? 'LanCast Hub está funcionando' : 'LanCast Hub', enabled: false },
  ];
  if (ip) items.push({ label: `Dirección en tu red: ${ip}`, enabled: false });
  items.push(
    { type: 'separator' },
    { label: 'Abrir panel', click: openPanel },
    { label: 'Abrir carpeta de datos', click: () => shell.openPath(dataDir()) },
  );
  if (loginItemSupported) {
    items.push({
      label: process.platform === 'win32' ? 'Iniciar con Windows' : 'Abrir al iniciar sesión',
      type: 'checkbox',
      checked: startsAtLogin(),
      click: (item) => {
        setStartsAtLogin(item.checked);
        tray.setContextMenu(buildMenu());
      },
    });
  }
  items.push({ type: 'separator' }, { label: 'Salir', click: () => app.quit() });
  return Menu.buildFromTemplate(items);
}

function createTray() {
  const size = process.platform === 'darwin' ? 18 : 32;
  const icon = nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: size, height: size });
  tray = new Tray(icon);
  tray.setToolTip(`LanCast Hub — ${PANEL_URL}`);
  tray.setContextMenu(buildMenu());
  // Windows: clic izquierdo en el ícono abre el panel (el derecho, el menú).
  if (process.platform === 'win32') tray.on('click', openPanel);
  // La IP puede cambiar (otra red Wi-Fi): refrescar el menú al abrirlo.
  tray.on('right-click', () => tray.setContextMenu(buildMenu()));
}

async function main() {
  // Tiene que quedar definida ANTES de cargar el servidor: src/paths.js la lee
  // al importarse.
  process.env.LANCAST_DATA_DIR = dataDir();
  fs.mkdirSync(dataDir(), { recursive: true });
  const logPath = setupLog();

  await app.whenReady();
  if (process.platform === 'darwin' && app.dock) app.dock.hide();

  // Primera vez: dejarlo activado para que el Hub esté prendido siempre que
  // la PC lo esté (las TVs dependen de él). Se puede apagar desde el menú.
  const settings = readSettings();
  // Solo en el programa instalado: con `npm run escritorio` registraría el
  // Electron de node_modules como programa de inicio.
  if (!settings.firstRunDone && app.isPackaged) {
    if (loginItemSupported) setStartsAtLogin(true);
    writeSettings({ ...settings, firstRunDone: true });
  }

  try {
    const { start } = require('../src/server');
    hub = await start({ port: PORT });
  } catch (err) {
    console.error('[ESCRITORIO] No se pudo arrancar el Hub:', err);
    if (err.code === 'EADDRINUSE') {
      const { response } = await dialog.showMessageBox({
        type: 'warning',
        title: 'LanCast Hub',
        message: 'LanCast Hub ya está funcionando',
        detail: `Otro programa está usando el puerto ${PORT}; probablemente LanCast Hub ya está abierto en esta computadora. Puedes abrir el panel o cerrar esta copia.`,
        buttons: ['Abrir panel', 'Cerrar'],
        defaultId: 0,
      });
      if (response === 0) openPanel();
    } else {
      dialog.showErrorBox(
        'LanCast Hub no pudo arrancar',
        `${err.message}\n\nEl detalle quedó guardado en:\n${logPath}`,
      );
    }
    app.exit(1);
    return;
  }

  createTray();
  if (!process.argv.includes(HIDDEN_ARG)) openPanel();
}

// Sin ventanas: que cerrar ventanas (no hay) no cierre el programa.
app.on('window-all-closed', (e) => e.preventDefault());

// Al salir, apagar el Hub con cuidado (retira el anuncio mDNS y corta los
// WebSocket de las TVs para que se enteren enseguida).
let quitting = false;
app.on('before-quit', (e) => {
  if (!hub || quitting) return;
  e.preventDefault();
  quitting = true;
  hub.stop().finally(() => app.exit(0));
});
// Señales del sistema (cerrar sesión, apagar, `kill`): mismo camino que «Salir».
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => app.quit());

// Una sola copia abierta. Si el usuario vuelve a hacer doble clic en el
// ícono, la copia que ya corre abre el panel y la nueva se cierra.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => openPanel());
  main();
}
