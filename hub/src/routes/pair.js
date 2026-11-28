// Endpoint público del emparejamiento por código (ver store/pairing.js). Sin
// login: lo llama la TV antes de tener identidad.
const express = require('express');
const pairing = require('../store/pairing');
const { getHubId } = require('../hubIdentity');

const router = express.Router();

// Límite simple por IP: una TV legítima anuncia cada ~5 s.
const WINDOW_MS = 60 * 1000;
const MAX_PER_WINDOW = 40;
const hits = new Map(); // ip -> { count, since }

router.post('/', (req, res) => {
  const ip = req.socket.remoteAddress || 'desconocida';
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || now - h.since > WINDOW_MS) {
    hits.set(ip, { count: 1, since: now });
  } else if (++h.count > MAX_PER_WINDOW) {
    return res.status(429).json({ status: 'busy' });
  }
  if (hits.size > 1000) hits.clear(); // que el mapa no crezca sin límite

  const { code, token, device_name: deviceName } = req.body || {};
  const result = pairing.announce({ code, token, deviceName, ip });
  const httpStatus = result.status === 'invalid' ? 400 : result.status === 'conflict' ? 409 : 200;
  // hub_id: la TV lo guarda para reconocer a su Hub (ver hubIdentity.js).
  res.status(httpStatus).json({ ...result, hub_id: getHubId() });
});

module.exports = router;
