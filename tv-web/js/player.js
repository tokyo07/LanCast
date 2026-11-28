/*
 * Reproductor a pantalla completa en bucle (equivale a PlaybackController +
 * el watchdog de PlayerActivity en Android).
 *
 * Cada video sale de la copia guardada en la TV (VideoCache) si existe; si
 * no, directo desde el Hub mientras esté encendido. Cambiar la lista no
 * corta el video que se está viendo: el cambio se nota al pasar al siguiente.
 */
var Player = (function () {
  'use strict';

  var WATCHDOG_MS = 15 * 1000;

  var video = null;
  var cb = {};
  var playlist = [];      // [{id, path, ...}] en el orden del panel
  var streamBase = null;  // "http://ip:4173" si el Hub está a la vista, si no null
  var currentId = null;
  var currentFromCache = false;
  var currentObjectUrl = null;
  var failuresInARow = 0;
  var stalledChecks = 0;
  var started = false;
  var loading = false;

  function init(videoEl, callbacks) {
    video = videoEl;
    cb = callbacks || {};
    // En el navegador de escritorio el video solo arranca solo si está en
    // silencio (política de autoplay). En la TV, con sonido.
    video.muted = Platform.isBrowser;
    video.addEventListener('ended', function () { playNextAfter(currentId); });
    video.addEventListener('playing', function () {
      failuresInARow = 0;
      if (currentId && cb.onStarted) cb.onStarted(currentId);
      notify();
    });
    video.addEventListener('error', onVideoError);
    setInterval(watchdog, WATCHDOG_MS);
  }

  function onVideoError() {
    var err = video.error;
    var code = err ? err.code : 0;
    var id = currentId;
    // 3 = no se pudo decodificar; 4 = formato no soportado. Si viene de la
    // copia local, el problema es el archivo o la TV, no la red: se marca
    // para no volver a intentarlo y se avisa al panel (como BrokenVideoStore).
    // Desde el Hub, un 4 también puede ser el Hub que se apagó: no se marca.
    var broken = code === 3 || (code === 4 && currentFromCache);
    console.warn('No se pudo reproducir ' + id + ' (código ' + code + ')');
    if (broken && id) {
      Store.markBroken(id);
      if (cb.onFailed) cb.onFailed(id, code === 3 ? 'no se pudo decodificar en esta TV' : 'formato no soportado por esta TV');
    }
    failuresInARow++;
    if (failuresInARow > playlist.length) {
      // Nada se puede reproducir ahora: no girar en vacío, el watchdog reintenta.
      stopVideo();
      notify();
      return;
    }
    playNextAfter(id);
  }

  function playable(item) { return item && !Store.isBroken(item.id); }

  function indexOfId(id) {
    for (var i = 0; i < playlist.length; i++) if (playlist[i].id === id) return i;
    return -1;
  }

  /** Pasa al video siguiente al [id] según el orden actual (o al primero). */
  function playNextAfter(id) {
    if (playlist.length === 0) { stopVideo(); notify(); return; }
    var start = (indexOfId(id) + 1) % playlist.length;
    tryFrom(start, 0);
  }

  function tryFrom(index, tried) {
    if (tried >= playlist.length) { stopVideo(); notify(); return; }
    var item = playlist[index];
    if (!playable(item)) return tryFrom((index + 1) % playlist.length, tried + 1);
    loading = true;
    VideoCache.get(item.id).then(function (blob) {
      loading = false;
      var src = null;
      var fromCache = false;
      if (blob) {
        fromCache = true;
      } else if (streamBase) {
        src = Hub.videoUrl(streamBase, item.path, Store.getScreenId());
      } else {
        return tryFrom((index + 1) % playlist.length, tried + 1);
      }
      // Mismo video otra vez (lista de uno): volver al principio sin recargar.
      if (item.id === currentId && fromCache === currentFromCache && video.currentSrc) {
        video.currentTime = 0;
        safePlay();
        return;
      }
      if (currentObjectUrl) { URL.revokeObjectURL(currentObjectUrl); currentObjectUrl = null; }
      if (fromCache) { currentObjectUrl = URL.createObjectURL(blob); src = currentObjectUrl; }
      currentId = item.id;
      currentFromCache = fromCache;
      video.src = src;
      safePlay();
      notify();
    });
  }

  function safePlay() {
    var p = video.play();
    if (p && p['catch']) p['catch'](function (e) { console.warn('play() falló: ' + e.message); });
  }

  function stopVideo() {
    if (!video) return;
    video.pause();
    video.removeAttribute('src');
    try { video.load(); } catch (e) { /* nada */ }
    if (currentObjectUrl) { URL.revokeObjectURL(currentObjectUrl); currentObjectUrl = null; }
    currentId = null;
  }

  function isPlaying() {
    return !!currentId && !video.paused && !video.ended && !video.error;
  }

  function notify() {
    if (cb.onStateChange) cb.onStateChange({ playing: !!currentId || loading, count: playlist.length });
  }

  /**
   * Red de seguridad contra la pantalla negra: si hay algo para reproducir y
   * el reproductor está quieto dos chequeos seguidos, rearma desde cero (lo
   * mismo que hacía apagar y prender la TV).
   */
  function watchdog() {
    if (!started || loading || playlist.length === 0) { stalledChecks = 0; return; }
    if (isPlaying()) { stalledChecks = 0; return; }
    stalledChecks++;
    if (stalledChecks >= 2) {
      stalledChecks = 0;
      failuresInARow = 0;
      console.warn('Reproductor detenido con videos en la lista: se rearma');
      tryFrom(0, 0);
    }
  }

  /** Nueva lista (de Store o recién confirmada por el Hub). */
  function setPlaylist(list) {
    playlist = (list || []).slice();
    if (!started) return;
    if (currentId && indexOfId(currentId) < 0) {
      // Lo que se estaba viendo ya no está asignado: pasar al primero.
      stopVideo();
      tryFrom(0, 0);
    } else if (!currentId) {
      tryFrom(0, 0);
    }
    notify();
  }

  /** URL base del Hub para ver directo lo que no está guardado (null = Hub apagado). */
  function setStreamBase(base) {
    var wasNull = !streamBase;
    streamBase = base;
    if (started && wasNull && base && !currentId) tryFrom(0, 0);
  }

  /** Un video terminó de guardarse: si no hay nada en pantalla, arrancar. */
  function onVideoCached() {
    if (started && !currentId && !loading) { failuresInARow = 0; tryFrom(0, 0); }
  }

  function start() {
    started = true;
    tryFrom(0, 0);
  }

  function stop() {
    started = false;
    stopVideo();
    notify();
  }

  return {
    init: init,
    start: start,
    stop: stop,
    setPlaylist: setPlaylist,
    setStreamBase: setStreamBase,
    onVideoCached: onVideoCached
  };
})();
