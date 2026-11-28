#!/usr/bin/env node
// Respaldo manual o programado -- ver docs/ARQUITECTURA.md sección 11.
// Comprime data/ y files/ en un .zip con fecha. Pensado para correr a mano
// (`npm run respaldo`) o desde el Programador de Tareas de Windows -- ver
// hub/README.md para el comando exacto de cómo programarlo.
//
// Por defecto guarda en respaldos/ junto a los datos (hub/ o LANCAST_DATA_DIR) (cómodo para probar, pero vive en el
// mismo disco que el original -- no protege contra que se rompa ese disco).
// Para un respaldo de verdad, definir BACKUP_DIR apuntando a un disco
// externo o una carpeta de red antes de correr esto.
const fs = require('fs');
const path = require('path');
const { ZipArchive } = require('archiver');

const { DATA_ROOT, DATA_DIR, FILES_DIR } = require('../src/paths');
const BACKUPS_DIR = process.env.BACKUP_DIR || path.join(DATA_ROOT, 'respaldos');

function timestamp() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
}

async function main() {
  const hasData = fs.existsSync(DATA_DIR);
  const hasFiles = fs.existsSync(FILES_DIR);
  if (!hasData && !hasFiles) {
    console.log('Nada que respaldar todavía -- no existen ni data/ ni files/ (¿corriste el Hub al menos una vez?).');
    return;
  }

  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  const outPath = path.join(BACKUPS_DIR, `respaldo-${timestamp()}.zip`);

  await new Promise((resolve, reject) => {
    const output = fs.createWriteStream(outPath);
    const archive = new ZipArchive({ zlib: { level: 9 } });

    output.on('close', resolve);
    archive.on('error', reject);
    archive.pipe(output);

    if (hasData) archive.directory(DATA_DIR, 'data');
    if (hasFiles) archive.directory(FILES_DIR, 'files');

    archive.finalize();
  });

  const sizeMb = (fs.statSync(outPath).size / (1024 * 1024)).toFixed(1);
  console.log(`Respaldo listo: ${outPath} (${sizeMb} MB)`);
  if (!process.env.BACKUP_DIR) {
    console.log('[aviso] Guardado en el mismo disco que el original (BACKUP_DIR no está definido) -- no es un respaldo real todavía.');
  }
}

main().catch((err) => {
  console.error('Error al generar el respaldo:', err.message);
  process.exitCode = 1;
});
