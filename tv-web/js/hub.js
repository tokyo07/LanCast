/*
 * Cómo habla la TV con LanCast Hub: buscarlo en la red, vincular por código,
 * pedir la lista de videos y avisar qué se reproduce.
 *
 * Las apps web de Samsung y LG no pueden usar mDNS (la app Android busca el
 * Hub por `_lancast._tcp`). En su lugar, en este orden:
 *   1. la última IP donde se encontró el Hub (y la escrita a mano);
 *   2. si la TV sabe su propia IP (Tizen y webOS la dan), prueba las 254
 *      direcciones de su subred con GET /api/hub, ~32 a la vez;
 *   3. si nada funciona, la persona escribe la IP que muestra el panel en la
 *      tarjeta «Pantallas» (pantalla "Escribir la IP del Hub").
 * Con la TV vinculada solo se acepta el Hub con su hub_id (como en Android),
 * así que si el Hub cambia de IP por DHCP la TV lo vuelve a encontrar sola.
 */
var Hub = (function () {
  'use strict';

  // Puerto fijo del Hub (hub/src/server.js). Solo en la simulación de
  // escritorio se puede cambiar con ?hub_port=4373, para probar contra un Hub
  // de prueba sin cerrar el que ya está instalado.
  var PORT = 4173;
  var portParam = /[?&]hub_port=(\d{2,5})/.exec(location.search);
  if (portParam && !window.tizen && !window.PalmSystem) PORT = +portParam[1];
  var SCAN_CONCURRENCY = 32;
  var SCAN_TIMEOUT_MS = 1500;
  /** No repetir la búsqueda por subred más de una vez cada 30 s. */
  var SCAN_COOLDOWN_MS = 30 * 1000;

  var SCREEN_ID_RE = /^[a-z0-9_\-]{1,64}$/;
  var HUB_ID_RE = /^[a-f0-9]{16,64}$/;
  var SAFE_VIDEO_ID_RE = /^[A-Za-z0-9_\-]{1,128}$/;

  var lastScanAt = 0;

  /**
   * Misma regla que HubUrlPolicy.kt: http:// solo hacia una IP literal de red
   * local (privada, loopback o link-local). Nunca un nombre ni una IP pública.
   */
  function isLocalIp(host) {
    if (host === 'localhost') return true;
    var m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host || '');
    if (!m) return false;
    var o = [+m[1], +m[2], +m[3], +m[4]];
    for (var i = 0; i < 4; i++) if (o[i] > 255) return false;
    return o[0] === 10 || o[0] === 127 ||
      (o[0] === 172 && o[1] >= 16 && o[1] <= 31) ||
      (o[0] === 192 && o[1] === 168) ||
      (o[0] === 169 && o[1] === 254);
  }

  function baseUrlFor(ip) { return 'http://' + ip + ':' + PORT; }

  /**
   * XMLHttpRequest con promesa (fetch no existe en webOS 3). Resuelve con
   * {status, json} para cualquier respuesta HTTP y rechaza solo si no hubo
   * respuesta (Hub apagado, red, tiempo agotado).
   */
  function request(method, url, body, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open(method, url, true);
      xhr.timeout = timeoutMs || 8000;
      if (body !== undefined) xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.onload = function () {
        var json = null;
        try { json = JSON.parse(xhr.responseText); } catch (e) { /* respuesta rara: json = null */ }
        resolve({ status: xhr.status, json: json });
      };
      xhr.onerror = function () { reject(new Error('sin conexión con ' + url)); };
      xhr.ontimeout = function () { reject(new Error('tiempo agotado: ' + url)); };
      xhr.send(body === undefined ? null : JSON.stringify(body));
    });
  }

  /** ¿Hay un LanCast Hub en esta IP? (y, si se pide, ¿es el nuestro?) */
  function probe(ip, expectedHubId, timeoutMs) {
    return request('GET', baseUrlFor(ip) + '/api/hub', undefined, timeoutMs || 2500)
      .then(function (r) {
        if (r.status !== 200 || !r.json || r.json.app !== 'lancast-hub') return null;
        if (expectedHubId && r.json.hub_id && r.json.hub_id !== expectedHubId) return null;
        return ip;
      })
      .catch(function () { return null; });
  }

  /** Prueba las 254 IPs de la subred /24 de la TV. La primera que responde gana. */
  function scanSubnet(ownIp, expectedHubId) {
    var m = /^(\d+\.\d+\.\d+)\.(\d+)$/.exec(ownIp || '');
    if (!m || !isLocalIp(ownIp)) return Promise.resolve(null);
    var prefix = m[1];
    var own = +m[2];
    // .1 suele ser el router: se salta. La propia TV también.
    var order = [];
    var i;
    for (i = 2; i <= 254; i++) if (i !== own) order.push(i);
    var next = 0;
    var found = null;
    var running = 0;

    return new Promise(function (resolve) {
      function launch() {
        while (!found && running < SCAN_CONCURRENCY && next < order.length) {
          (function (ip) {
            running++;
            probe(ip, expectedHubId, SCAN_TIMEOUT_MS).then(function (ok) {
              running--;
              if (ok && !found) { found = ok; resolve(ok); return; }
              if (!found && next >= order.length && running === 0) { resolve(null); return; }
              launch();
            });
          })(prefix + '.' + order[next++]);
        }
      }
      launch();
    });
  }

  /**
   * Devuelve la URL base del Hub ("http://192.168.1.50:4173") o null.
   * Cuanto más rápido el camino, antes se prueba.
   */
  function resolveBaseUrl() {
    var expected = Store.getHubId();
    var candidates = [];
    var last = Store.getLastIp();
    var manual = Store.getManualIp();
    if (last) candidates.push(last);
    if (manual && manual !== last) candidates.push(manual);
    // Simulación: ?hub=192.168.1.50 o ?hub=localhost
    var q = /[?&]hub=([0-9a-z.]+)/i.exec(location.search);
    if (q && isLocalIp(q[1]) && candidates.indexOf(q[1]) < 0) candidates.unshift(q[1]);

    function tryNext(i) {
      if (i >= candidates.length) return Promise.resolve(null);
      return probe(candidates[i], expected).then(function (ok) { return ok || tryNext(i + 1); });
    }

    return tryNext(0).then(function (ip) {
      if (ip) return ip;
      if (Date.now() - lastScanAt < SCAN_COOLDOWN_MS) return null;
      lastScanAt = Date.now();
      return Platform.getOwnIp().then(function (ownIp) { return ownIp ? scanSubnet(ownIp, expected) : null; });
    }).then(function (ip) {
      if (!ip) return null;
      Store.setLastIp(ip);
      return baseUrlFor(ip);
    });
  }

  /** Permite volver a buscar en la subred de inmediato (p. ej. al guardar una IP). */
  function resetScanCooldown() { lastScanAt = 0; }

  /**
   * Anuncia el código de 6 dígitos (ver hub/src/store/pairing.js). Devuelve
   * {status: 'pending'|'paired'|'conflict'|'unreachable', screenId, screenName, hubId}.
   */
  function announce(baseUrl, code, token) {
    return request('POST', baseUrl + '/api/pair', { code: code, token: token, device_name: Platform.deviceName() }, 5000)
      .then(function (r) {
        if (r.status === 409) return { status: 'conflict' };
        if (r.status < 200 || r.status > 299 || !r.json) return { status: 'unreachable' };
        var j = r.json;
        if (j.status === 'pending') return { status: 'pending' };
        if (j.status === 'conflict') return { status: 'conflict' };
        if (j.status === 'paired' && SCREEN_ID_RE.test(j.screen_id || '')) {
          return {
            status: 'paired',
            screenId: j.screen_id,
            screenName: j.screen_name || null,
            hubId: HUB_ID_RE.test(j.hub_id || '') ? j.hub_id : null
          };
        }
        return { status: 'unreachable' };
      })
      .catch(function () { return { status: 'unreachable' }; });
  }

  /**
   * Pide la lista de videos. Igual que ScreenConfigResult en Android:
   *  {kind: 'videos', videos, screenName}  -- el Hub respondió (lista vacía = no hay ninguno)
   *  {kind: 'gone'}                         -- SU Hub dice que la pantalla ya no existe
   *  {kind: 'unknown'}                      -- no se pudo confirmar nada: no tocar nada
   */
  /**
   * Token secreto de la vinculación: el Hub solo le da la configuración y los
   * videos a la TV vinculada (ver hub/src/screenAuth.js). Va como ?token= y no
   * como header para no disparar el pedido previo de CORS y para poder usarlo
   * en las URLs de los videos.
   */
  function authQuery(screenId) {
    return 'screen=' + encodeURIComponent(screenId) + '&token=' + encodeURIComponent(Store.getOrCreatePairingToken());
  }

  /** URL de descarga de un video para esta pantalla, con su token. */
  function videoUrl(baseUrl, path, screenId) {
    return baseUrl + path + '?' + authQuery(screenId);
  }

  function fetchConfig(baseUrl, screenId, wsState) {
    var expected = Store.getHubId();
    var url = baseUrl + '/api/screens/' + encodeURIComponent(screenId) + '/config' +
      '?version_code=' + Platform.VERSION_CODE +
      '&version_name=' + encodeURIComponent(Platform.versionLabel()) +
      '&ws=' + (wsState.connected ? 1 : 0) +
      '&ws_intentos=' + wsState.attempts +
      (wsState.lastAttemptAt ? '&ws_hace=' + Math.round((Date.now() - wsState.lastAttemptAt) / 1000) : '') +
      (wsState.lastError ? '&ws_error=' + encodeURIComponent(wsState.lastError) : '') +
      '&' + authQuery(screenId);

    return request('GET', url, undefined, 8000).then(function (r) {
      if (r.status === 404) {
        var hubId = r.json && r.json.hub_id;
        if (hubId && (!expected || hubId === expected)) return { kind: 'gone' };
        return { kind: 'unknown' };
      }
      if (r.status < 200 || r.status > 299 || !r.json || !(r.json.videos instanceof Array)) return { kind: 'unknown' };
      if (expected && r.json.hub_id && r.json.hub_id !== expected) return { kind: 'unknown' };
      var videos = [];
      for (var i = 0; i < r.json.videos.length; i++) {
        var v = r.json.videos[i] || {};
        var path = String(v.url || '');
        // Mismas validaciones que ConfigRepository.parseVideos: el id se usa
        // como clave local y la url se pega detrás de baseUrl.
        if (!SAFE_VIDEO_ID_RE.test(v.id || '') || path.charAt(0) !== '/' || path.indexOf('//') === 0 ||
            path.indexOf('..') >= 0 || path.indexOf('\\') >= 0 || path.indexOf('?') >= 0) {
          console.warn('Se ignora un video con id/url inválidos del Hub', v.id, path);
          continue;
        }
        videos.push({ id: v.id, path: path, size_bytes: v.size_bytes || null, filename: v.filename || '' });
      }
      return { kind: 'videos', videos: videos, screenName: r.json.screen_name || null };
    }).catch(function () { return { kind: 'unknown' }; });
  }

  /** Aviso "sin respuesta" a propósito: un fallo acá nunca afecta la reproducción. */
  function reportPlayback(baseUrl, screenId, videoId) {
    return request('POST', baseUrl + '/api/screens/' + encodeURIComponent(screenId) + '/playback?' + authQuery(screenId), { video_id: videoId }, 8000)
      .then(function (r) { return r.status >= 200 && r.status <= 299; })
      .catch(function () { return false; });
  }

  function reportPlaybackError(baseUrl, screenId, videoId, reason) {
    return request('POST', baseUrl + '/api/screens/' + encodeURIComponent(screenId) + '/playback-error?' + authQuery(screenId),
      { video_id: videoId, reason: String(reason || '').slice(0, 200) }, 8000)
      .then(function (r) { return r.status >= 200 && r.status <= 299; })
      .catch(function () { return false; });
  }

  return {
    PORT: PORT,
    videoUrl: videoUrl,
    isLocalIp: isLocalIp,
    baseUrlFor: baseUrlFor,
    resolveBaseUrl: resolveBaseUrl,
    resetScanCooldown: resetScanCooldown,
    announce: announce,
    fetchConfig: fetchConfig,
    reportPlayback: reportPlayback,
    reportPlaybackError: reportPlaybackError
  };
})();
