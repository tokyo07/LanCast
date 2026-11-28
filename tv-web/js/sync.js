/*
 * Sincronización con el Hub (equivale a ConfigPollingWorker + HubSyncClient
 * de Android):
 *  - Poll cada 15 min como red de seguridad.
 *  - WebSocket a /sync?screen_id=... que avisa {"type":"config_changed"} al
 *    instante; entonces se vuelve a pedir la config. Reintenta cada 15 s.
 *  - Descarga a la TV lo que falte y borra lo que ya no está asignado.
 *
 * Regla heredada: una falla de red es "no sé", nunca "cero videos". Solo se
 * cambia la lista cuando el Hub respondió de verdad, y la TV solo se
 * desvincula si SU Hub dice que la pantalla ya no existe.
 */
var Sync = (function () {
  'use strict';

  var POLL_INTERVAL_MS = 15 * 60 * 1000;
  var WS_RETRY_MS = 15 * 1000;

  var cb = {};
  var running = false;
  var pollTimer = null;
  var wsTimer = null;
  var ws = null;
  var polling = false;
  var pollAgain = false;
  var downloading = false;
  var baseUrl = null;

  // Estado del WebSocket que viaja en cada poll (ver SyncStatus.kt): así el
  // panel muestra por qué una pantalla no recibe los avisos instantáneos.
  var wsState = { connected: false, attempts: 0, lastAttemptAt: 0, lastError: null };

  function start(callbacks) {
    cb = callbacks || {};
    if (running) return;
    running = true;
    pollNow();
    pollTimer = setInterval(function () { pollNow('timer'); }, POLL_INTERVAL_MS);
    connectWs();
  }

  function stop() {
    running = false;
    clearInterval(pollTimer);
    clearTimeout(wsTimer);
    if (ws) { try { ws.close(1000, 'app cerrada'); } catch (e) { /* nada */ } ws = null; }
  }

  function setBase(base) {
    baseUrl = base;
    if (cb.onHubChanged) cb.onHubChanged(base);
  }

  /**
   * Pide la config ya. Si ya hay un pedido en curso, repite al terminar.
   * [reason] = 'timer' para el poll periódico (ver más abajo).
   */
  function pollNow(reason) {
    if (!running) return;
    if (polling) { pollAgain = true; return; }
    polling = true;
    var screenId = Store.getScreenId();
    if (!screenId) { polling = false; return; }

    Hub.resolveBaseUrl().then(function (base) {
      if (!base) { setBase(null); return null; }
      setBase(base);
      return Hub.fetchConfig(base, screenId, wsState).then(function (result) {
        if (result.kind === 'gone') {
          console.warn('El Hub dice que esta pantalla ya no existe: se desvincula');
          if (cb.onUnpaired) cb.onUnpaired();
          return;
        }
        if (result.kind !== 'videos') return;
        if (result.screenName) Store.setScreenName(result.screenName);
        var changed = JSON.stringify(Store.getPlaylist()) !== JSON.stringify(result.videos);
        // El navegador no avisa si el WebSocket quedó "medio abierto" (Hub
        // reiniciado con el cierre TCP perdido en el camino): sigue diciendo
        // conectado y no llegan los avisos. Si el poll periódico trae un
        // cambio que el WebSocket "conectado" no avisó, se lo da por muerto.
        if (reason === 'timer' && changed && wsState.connected && ws) {
          console.warn('El WebSocket no avisó un cambio: se reconecta');
          try { ws.close(); } catch (e) { /* nada */ }
          ws = null;
          wsState.connected = false;
          wsState.lastError = 'no avisó un cambio (conexión muerta)';
        }
        Store.setPlaylist(result.videos);
        if (cb.onPlaylist) cb.onPlaylist(result.videos);
        var keep = [];
        for (var i = 0; i < result.videos.length; i++) keep.push(result.videos[i].id);
        VideoCache.prune(keep);
        downloadMissing();
        // Si el poll funciona pero el WebSocket no, reconectar ya en vez de
        // esperar el próximo reintento.
        if (!wsState.connected) { clearTimeout(wsTimer); connectWs(); }
      });
    }).catch(function (e) {
      console.warn('Falló la sincronización: ' + (e && e.message));
    }).then(function () {
      polling = false;
      if (pollAgain) { pollAgain = false; pollNow(); }
    });
  }

  /** Descarga uno por uno los videos de la lista que no estén guardados. */
  function downloadMissing() {
    if (downloading || !VideoCache.isAvailable()) return;
    downloading = true;
    VideoCache.keys().then(function (have) {
      var list = Store.getPlaylist();
      var pending = [];
      for (var i = 0; i < list.length; i++) {
        if (have.indexOf(list[i].id) < 0 && !Store.isBroken(list[i].id)) pending.push(list[i]);
      }
      function next(i) {
        if (i >= pending.length || !running || !baseUrl) return Promise.resolve();
        var item = pending[i];
        console.log('Guardando en la TV: ' + (item.filename || item.id));
        return VideoCache.download(item.id, Hub.videoUrl(baseUrl, item.path, Store.getScreenId()), item.size_bytes).then(function (ok) {
          if (ok) {
            console.log('Guardado: ' + (item.filename || item.id));
            if (cb.onVideoCached) cb.onVideoCached(item.id);
          }
          return next(i + 1);
        });
      }
      return next(0);
    }).catch(function (e) {
      console.warn('Falló la descarga: ' + (e && e.message));
    }).then(function () { downloading = false; });
  }

  function scheduleWs() {
    clearTimeout(wsTimer);
    if (running) wsTimer = setTimeout(connectWs, WS_RETRY_MS);
  }

  function connectWs() {
    if (!running) return;
    if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
    wsState.attempts++;
    wsState.lastAttemptAt = Date.now();
    var screenId = Store.getScreenId();
    if (!screenId) { wsState.lastError = 'sin screen_id configurado'; scheduleWs(); return; }

    Hub.resolveBaseUrl().then(function (base) {
      if (!running) return;
      if (!base) {
        wsState.connected = false;
        wsState.lastError = 'no se encontró el Hub (ni en la red ni con la IP escrita)';
        setBase(null);
        scheduleWs();
        return;
      }
      setBase(base);
      var url = base.replace(/^http:/, 'ws:') + '/sync?screen_id=' + encodeURIComponent(screenId);
      var socket;
      try {
        socket = new WebSocket(url);
      } catch (e) {
        wsState.lastError = 'WebSocket: ' + e.message;
        scheduleWs();
        return;
      }
      ws = socket;
      socket.onopen = function () {
        console.log('Conectado al Hub por WebSocket');
        wsState.connected = true;
        wsState.lastError = null;
        // Al reconectar puede haber cambios que se perdieron mientras tanto.
        pollNow();
      };
      socket.onmessage = function (ev) {
        var type = null;
        try { type = JSON.parse(ev.data).type; } catch (e) { /* mensaje raro: ignorar */ }
        if (type === 'config_changed') {
          console.log('El Hub avisó un cambio de contenido, sincronizando ya');
          pollNow();
        }
      };
      socket.onclose = function (ev) {
        wsState.connected = false;
        if (ev.code !== 1000) wsState.lastError = 'cerrada por el Hub (' + ev.code + ')';
        if (ws === socket) ws = null;
        scheduleWs();
      };
      socket.onerror = function () {
        wsState.lastError = 'error de conexión';
      };
    });
  }

  return {
    start: start,
    stop: stop,
    pollNow: pollNow,
    isConnected: function () { return wsState.connected; },
    getBaseUrl: function () { return baseUrl; }
  };
})();
