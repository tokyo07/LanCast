// Rutas protegidas — cualquier usuario logueado (administrador o
// publicador) puede subir y borrar videos. Montado en /api/admin/videos.
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
const manifestStore = require('../store/manifest');
const notifications = require('../store/notifications');
const { checkDiskSpace } = require('../diskSpace');

const { DATA_DIR, FILES_DIR } = require('../paths');
const VIDEOS_DIR = path.join(FILES_DIR, 'videos');
const TMP_DIR = path.join(DATA_DIR, 'tmp-uploads');

const upload = multer({
  dest: TMP_DIR,
  limits: { fileSize: 2 * 1024 * 1024 * 1024 }, // 2 GB, generoso para un video de cartelería
  fileFilter(req, file, cb) {
    if (!file.originalname.toLowerCase().endsWith('.mp4')) {
      return cb(new Error('Solo se aceptan archivos .mp4'));
    }
    cb(null, true);
  },
});

/** SHA-256 leyendo el archivo por partes: readFileSync cargaba un video de
 * 1,5 GB entero en RAM, congelaba el Hub (TVs y heartbeat incluidos) y falla
 * con ERR_FS_FILE_TOO_LARGE cerca de los 2 GiB. */
function sha256OfFile(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    fs.createReadStream(filePath)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')))
      .on('error', reject);
  });
}

const { getOwn } = require('../ids');
const router = express.Router();

/**
 * "presa de pollo.mp4" subido el 8 de septiembre de 2026 -> "presa de
 * pollo 08-09-2026.mp4" -- fecha del propio Hub (el servidor), no la del
 * navegador de quien sube, para que sea consistente sin importar desde
 * qué compu se publique.
 */
function withUploadDate(originalName) {
  const ext = path.extname(originalName);
  const base = path.basename(originalName, ext);
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const fecha = `${pad(now.getDate())}-${pad(now.getMonth() + 1)}-${now.getFullYear()}`;
  return `${base} ${fecha}${ext}`;
}

router.get('/', (req, res) => {
  const manifest = manifestStore.get();
  const videos = Object.entries(manifest.videos).map(([id, v]) => ({ id, ...v }));
  res.json(videos);
});

router.post('/', upload.single('video'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Falta el archivo de video (campo "video")' });
  }
  try {
    const id = crypto.randomBytes(4).toString('hex');
    fs.mkdirSync(VIDEOS_DIR, { recursive: true });
    const destPath = path.join(VIDEOS_DIR, `${id}.mp4`);

    const sha256 = await sha256OfFile(req.file.path);

    fs.renameSync(req.file.path, destPath);

    const videoMeta = {
      filename: withUploadDate(req.file.originalname),
      size_bytes: req.file.size,
      sha256,
      uploaded_at: new Date().toISOString(),
      uploaded_by: req.session.user.username,
      // Se completa la primera vez que una TV avisa que lo está reproduciendo
      // de verdad (ver POST /api/screens/:screenId/playback) -- así se puede
      // mandar UNA sola confirmación por video, no una por cada vuelta del
      // bucle en cada pantalla.
      first_played_at: null,
    };

    await manifestStore.mutate((m) => {
      m.videos[id] = videoMeta;
    });
    notifications.add('video_uploaded', `${req.session.user.username} subió "${videoMeta.filename}"`);
    checkDiskSpace(FILES_DIR);

    res.status(201).json({ id, ...videoMeta });
  } catch (err) {
    fs.promises.unlink(req.file.path).catch(() => {});
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:videoId', async (req, res) => {
  const { videoId } = req.params;
  const manifest = manifestStore.get();
  if (!getOwn(manifest.videos, videoId)) {
    return res.status(404).json({ error: 'Video no encontrado' });
  }
  const { filename } = manifest.videos[videoId];

  await manifestStore.mutate((m) => {
    delete m.videos[videoId];
    Object.values(m.screens).forEach((screen) => {
      screen.video_ids = screen.video_ids.filter((id) => id !== videoId);
    });
  });

  fs.promises.unlink(path.join(VIDEOS_DIR, `${videoId}.mp4`)).catch(() => {});
  notifications.add('video_deleted', `${req.session.user.username} eliminó "${filename}"`);

  res.json({ ok: true });
});

// multer / errores de validación (ej. archivo no-mp4) llegan acá
router.use((err, req, res, next) => {
  if (err) return res.status(400).json({ error: err.message });
  next();
});

module.exports = router;
