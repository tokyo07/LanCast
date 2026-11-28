// Empaquetado de LanCast Hub como programa de escritorio (ver hub/README.md,
// "Programa de escritorio"). `npm run dist` genera el instalador de Windows;
// `npm run dist:mac`, los .dmg de Mac.
const fs = require('fs');
const os = require('os');
const path = require('path');

// Carpeta de salida. Por defecto hub/dist/, salvo dos casos:
// - LANCAST_DIST_DIR definida: se usa esa.
// - El proyecto está en un disco exFAT/FAT (como el disco externo donde se
//   desarrolla): macOS llena esos discos de archivos "._*" y uno de ellos,
//   "._app.asar", rompe el empaquetado ("offset is out of range"). Se nota
//   porque existe hub/._package.json; en ese caso se compila en
//   ~/LanCast-dist, que está en el disco interno.
function outputDir() {
  if (process.env.LANCAST_DIST_DIR) return path.resolve(process.env.LANCAST_DIST_DIR);
  // dot_clean borra hub/._package.json, así que en Mac también se toma como
  // señal que el proyecto esté en un disco externo (/Volumes/...).
  const externalMacDisk = process.platform === 'darwin' && __dirname.startsWith('/Volumes/');
  if (externalMacDisk || fs.existsSync(path.join(__dirname, '._package.json'))) {
    const dir = path.join(os.homedir(), 'LanCast-dist');
    console.log(`  • disco con archivos "._*" detectado: los instaladores quedan en ${dir}`);
    return dir;
  }
  return 'dist';
}

module.exports = {
  appId: 'com.lancast.hub',
  productName: 'LanCast Hub',
  copyright: 'Copyright © 2026 Douglas Macias',

  directories: {
    output: outputDir(),
    buildResources: 'desktop/build',
  },

  files: [
    'package.json',
    'src/**/*',
    'public/**/*',
    'desktop/main.js',
    'desktop/icon.png',
    'scripts/respaldo.js',
    // Metadatos de macOS que aparecen en discos exFAT
    '!**/._*',
    '!**/.DS_Store',
  ],

  // Avisos legales visibles en la carpeta del programa instalado: la licencia
  // de LanCast y la de cada paquete de npm (scripts/licencias.js). Electron
  // agrega solo LICENSE.electron.txt y LICENSES.chromium.html.
  extraResources: [
    { from: '../LICENSE', to: 'LICENSE.txt' },
    { from: 'THIRD_PARTY_LICENSES_HUB.txt', to: 'THIRD_PARTY_LICENSES_HUB.txt' },
  ],

  win: {
    icon: 'desktop/icon.png',
    target: [{ target: 'nsis', arch: ['x64'] }],
    // Nombres sin versión: el README enlaza a
    // releases/latest/download/<nombre> y así nunca queda desactualizado.
    artifactName: 'LanCast-Hub-Windows.${ext}',
  },

  nsis: {
    // Instalador de un clic: pide permiso de administrador (hace falta para
    // abrir el firewall), instala en Archivos de programa y abre el Hub.
    oneClick: true,
    perMachine: true,
    runAfterFinish: true,
    createDesktopShortcut: 'always',
    createStartMenuShortcut: true,
    shortcutName: 'LanCast Hub',
    // Los datos del usuario (videos, cuentas) NO se borran al desinstalar.
    deleteAppDataOnUninstall: false,
    // Reglas de firewall (TCP 4173, mDNS UDP 5353, el programa).
    include: 'desktop/build/installer.nsh',
  },

  mac: {
    icon: 'desktop/icon.png',
    category: 'public.app-category.video',
    target: [{ target: 'dmg', arch: ['arm64', 'x64'] }],
    artifactName: 'LanCast-Hub-Mac-${arch}.${ext}',
    extendInfo: {
      // Sin ventana ni ícono en el Dock: solo el ícono en la barra de menú.
      LSUIElement: true,
      NSLocalNetworkUsageDescription: 'LanCast Hub necesita la red local para enviar los videos a tus TVs.',
      NSBonjourServices: ['_lancast._tcp'],
    },
  },
};
