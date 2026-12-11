/*
 * Flujo de la app (mismo que la app Android de app/):
 *   animación de inicio → bienvenida (si la TV no está vinculada) → paso 1
 *   (QR para descargar el Hub) → paso 2 (código de 6 números) → paso 3
 *   (vinculada) → reproductor en bucle.
 * Con la TV vinculada: OK corto muestra una pista; OK mantenido abre las
 * opciones («Reiniciar LanCast», cambiar la IP del Hub, desvincular).
 */
(function () {
  'use strict';

  var PAIR_RETRY_MS = 4000;
  var SUCCESS_AUTO_CLOSE_S = 60;
  var LONG_PRESS_MS = 1000;
  var HINT_MS = 5000;

  var TEXT = {
    searching: 'Buscando LanCast Hub en tu red…',
    waiting: 'LanCast Hub encontrado. Esperando que escribas el código…',
    notFound: 'No encontramos LanCast Hub. Revisa que la computadora esté encendida, con LanCast Hub abierto y conectada a la misma red Wi-Fi que esta TV.\nSi sigue sin aparecer, elige «Escribir la IP del Hub».',
    emptyUnconfigured: 'Esta TV todavía no está vinculada.\nPulsa OK en el control remoto para configurarla.',
    emptyWaiting: 'Todo listo. Esperando videos…\nAsigna videos a esta pantalla desde LanCast Hub y aparecerán aquí automáticamente.\n\nSi ya los asignaste y no aparecen, mantén presionado OK y elige «Reiniciar LanCast».',
    emptyNoHub: 'Esperando a LanCast Hub…\nLos videos de esta pantalla todavía no están guardados en la TV.\nEnciende la computadora con LanCast Hub para que se descarguen.',
    ipError: 'Escribe solo la IP local del Hub, sin http:// ni puerto (ej. 192.168.1.50)'
  };

  var $ = function (id) { return document.getElementById(id); };

  // ---------------------------------------------------------------- pantallas
  var stack = [];          // páginas abiertas encima del reproductor
  var successTimer = null;
  var hintTimer = null;

  function activePage() { return stack.length ? stack[stack.length - 1] : 'player'; }

  function render() {
    var pages = document.querySelectorAll('.screen.page');
    for (var i = 0; i < pages.length; i++) pages[i].classList.remove('active');
    var top = activePage();
    if (top !== 'player') {
      $(top).classList.add('active');
      Nav.focusDefault($(top));
    } else {
      Nav.focus(null);
    }
    onPageShown(top);
  }

  function open(page) {
    if (activePage() === page) return;
    stack.push(page);
    render();
  }

  /** Reemplaza la página de arriba (sin apilar, como "Ya lo instalé" → código). */
  function replace(page) {
    stack.pop();
    stack.push(page);
    render();
  }

  function back() {
    var top = activePage();
    if (top === 'player') { Platform.exitApp(); return; }
    if (top === 'success') { goToPlayer(); return; }
    stack.pop();
    render();
  }

  function goToPlayer() {
    stack = [];
    render();
  }

  function onPageShown(page) {
    if (page === 'demo') startDemo(); else stopDemo();
    if (page === 'pair') startPairing(); else stopPairing();
    if (page !== 'success') clearInterval(successTimer);
    if (page === 'ip') renderIp();
    if (page === 'options') renderOptions();
    updateEmptyState();
  }

  // ---------------------------------------------------------------- inicio
  function playSplash(done) {
    var splash = $('splash');
    splash.classList.add('active');
    // Doble rAF: que el navegador pinte el estado inicial antes de animar.
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { splash.classList.add('play'); });
    });
    setTimeout(function () { splash.classList.add('out'); }, 1500);
    setTimeout(function () {
      splash.classList.remove('active', 'play', 'out');
      done();
    }, 1900);
  }

  // ---------------------------------------------------------------- demostración
  // Video de muestra incluido en la app (media/demo.mp4, el mismo de
  // app/src/main/res/raw/demo.mp4). No toca la vinculación ni los videos
  // reales: el reproductor de abajo se detiene mientras tanto.
  var demoActive = false;
  var demoHintTimer = null;

  function showDemoHint() {
    var hint = $('demo-hint');
    hint.hidden = false;
    clearTimeout(demoHintTimer);
    demoHintTimer = setTimeout(function () { hint.hidden = true; }, HINT_MS);
  }

  function startDemo() {
    if (demoActive) return;
    demoActive = true;
    Player.stop();
    var v = $('demo-video');
    v.src = 'media/demo.mp4';
    var p = v.play();
    if (p && p.catch) p.catch(function (e) { console.warn('Demostración: play() falló: ' + e.message); });
    showDemoHint();
  }

  function stopDemo() {
    if (!demoActive) return;
    demoActive = false;
    clearTimeout(demoHintTimer);
    var v = $('demo-video');
    v.pause();
    v.removeAttribute('src');
    try { v.load(); } catch (e) { /* nada */ }
    Player.start();
  }

  // ---------------------------------------------------------------- vinculación
  var pairCode = Store.newPairingCode();
  var pairTimer = null;
  var pairBase = null;    // último Hub encontrado: no repetir la búsqueda en cada vuelta
  var pairRunning = false;

  function formatCode(c) { return c.slice(0, 3) + ' ' + c.slice(3); }

  function setPairStatus(text, hubIp) {
    $('pair-status').textContent = text;
    var hub = $('pair-hub');
    if (hubIp) { hub.textContent = 'LanCast Hub: ' + hubIp; hub.hidden = false; } else { hub.hidden = true; }
  }

  function startPairing() {
    $('pair-code').textContent = formatCode(pairCode);
    if (pairRunning) return;
    pairRunning = true;
    setPairStatus(TEXT.searching);
    pairStep();
  }

  function stopPairing() {
    pairRunning = false;
    clearTimeout(pairTimer);
  }

  function scheduleStep() {
    clearTimeout(pairTimer);
    if (pairRunning) pairTimer = setTimeout(pairStep, PAIR_RETRY_MS);
  }

  function pairStep() {
    if (!pairRunning || Store.getScreenId()) return;
    var token = Store.getOrCreatePairingToken();
    var basePromise = pairBase ? Promise.resolve(pairBase) : Hub.resolveBaseUrl();
    basePromise.then(function (base) {
      if (!pairRunning) return null;
      if (!base) { setPairStatus(TEXT.notFound); return null; }
      return Hub.announce(base, pairCode, token).then(function (r) {
        if (!pairRunning) return;
        if (r.status === 'pending') {
          pairBase = base;
          setPairStatus(TEXT.waiting, base.replace(/^http:\/\//, '').replace(/:\d+$/, ''));
        } else if (r.status === 'paired') {
          Store.savePairing(r.screenId, r.screenName, r.hubId);
          onPaired();
        } else if (r.status === 'conflict') {
          pairCode = Store.newPairingCode();
          $('pair-code').textContent = formatCode(pairCode);
        } else {
          pairBase = null; // el Hub se apagó o cambió de IP: volver a buscarlo
          setPairStatus(TEXT.notFound);
        }
      });
    }).then(scheduleStep, scheduleStep);
  }

  function onPaired() {
    stopPairing();
    Player.start(); // por si venía de "Desvincular", que lo detiene
    startSync();
    var name = Store.getScreenName() || Store.getScreenId();
    $('success-named').textContent = 'Se llama «' + name + '» en el panel de LanCast Hub.';
    $('success-steps').textContent = 'Ahora sube tus videos desde la computadora:\n' +
      '1. En el panel, pulsa «Elegir archivo» y luego «Subir».\n' +
      '2. En la pantalla «' + name + '», elige un video y pulsa «Asignar».\n' +
      '3. Se descargan solos y empiezan a reproducirse aquí.';
    stack = ['success'];
    render();
    var left = SUCCESS_AUTO_CLOSE_S;
    var countdown = function () {
      $('success-countdown').textContent = 'Esta pantalla se cerrará sola en ' + left + ' s';
      if (left-- <= 0) goToPlayer();
    };
    clearInterval(successTimer);
    countdown();
    successTimer = setInterval(countdown, 1000);
  }

  /** La TV vuelve al código (por el botón o porque su Hub borró la pantalla). */
  function unpair() {
    Sync.stop();
    Player.stop();
    Player.setPlaylist([]);
    Store.clearPairing();
    VideoCache.clear();
    pairCode = Store.newPairingCode();
    pairBase = null;
    stack = ['pair'];
    render();
  }

  // ---------------------------------------------------------------- opciones
  function renderOptions() {
    var name = Store.getScreenName() || Store.getScreenId() || '';
    $('options-title').textContent = 'Esta TV está vinculada como «' + name + '».';
    var base = Sync.getBaseUrl();
    var hubText = base ? 'LanCast Hub: ' + base.replace(/^http:\/\//, '').replace(/:\d+$/, '') +
      (Sync.isConnected() ? ' · conectado' : '') : 'LanCast Hub no está a la vista ahora.';
    var storage = VideoCache.isAvailable() ? 'Los videos se guardan en la TV.' : 'Esta TV no permite guardar videos: se ven directo desde el Hub.';
    $('options-info').textContent = hubText + '  ·  ' + storage + '  ·  Versión ' + Platform.versionLabel();
  }

  // ---------------------------------------------------------------- IP manual
  var ipValue = '';

  function renderIp() {
    $('ip-value').textContent = ipValue || ' ';
    $('ip-error').hidden = true;
  }

  function ipKey(k) {
    if (k === 'del') ipValue = ipValue.slice(0, -1);
    else if (ipValue.length < 15) ipValue += k;
    renderIp();
  }

  function saveIp() {
    var ip = ipValue.trim();
    if (ip && (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip) || !Hub.isLocalIp(ip))) {
      $('ip-error').textContent = TEXT.ipError;
      $('ip-error').hidden = false;
      return;
    }
    Store.setManualIp(ip || null);
    if (ip) Store.setLastIp(ip);
    Hub.resetScanCooldown();
    pairBase = null;
    stack.pop();
    render();
    if (Store.getScreenId()) Sync.pollNow();
  }

  // ---------------------------------------------------------------- reproductor
  var playerState = { playing: false, count: 0 };

  function updateEmptyState() {
    var el = $('empty-state');
    // Con una página encima no se muestra (se vería a través de su animación de entrada).
    if (playerState.playing || activePage() !== 'player') { el.hidden = true; return; }
    if (!Store.getScreenId()) el.textContent = TEXT.emptyUnconfigured;
    else if (playerState.count > 0) el.textContent = TEXT.emptyNoHub;
    else el.textContent = TEXT.emptyWaiting;
    el.hidden = false;
  }

  function showOptionsHint() {
    var hint = $('options-hint');
    hint.hidden = false;
    clearTimeout(hintTimer);
    hintTimer = setTimeout(function () { hint.hidden = true; }, HINT_MS);
  }

  function reportOnce(kind, id, send) {
    if (Store.wasReported(kind, id)) return;
    var base = Sync.getBaseUrl();
    var screenId = Store.getScreenId();
    if (!base || !screenId) return; // se reintenta la próxima vez que arranque el video
    send(base, screenId).then(function (ok) { if (ok) Store.markReported(kind, id); });
  }

  function startSync() {
    Sync.start({
      onPlaylist: function (list) { Player.setPlaylist(list); },
      onHubChanged: function (base) { Player.setStreamBase(base); },
      onVideoCached: function () { Player.onVideoCached(); },
      onUnpaired: unpair
    });
  }

  // ---------------------------------------------------------------- control remoto
  var enterDownAt = 0;
  var longPressTimer = null;
  var longPressFired = false;

  function onPlayerEnterDown() {
    if (enterDownAt) return; // tecla mantenida: las TVs repiten keydown
    enterDownAt = Date.now();
    longPressFired = false;
    longPressTimer = setTimeout(function () {
      longPressFired = true;
      open(Store.getScreenId() ? 'options' : 'pair');
    }, LONG_PRESS_MS);
  }

  function onPlayerEnterUp() {
    clearTimeout(longPressTimer);
    var wasDown = enterDownAt;
    enterDownAt = 0;
    if (!wasDown || longPressFired) return;
    // Sin vincular, OK corto basta para empezar (es lo que dice la pantalla).
    // Vinculada, hace falta mantenerlo, para no abrir las opciones sin querer.
    if (Store.getScreenId()) showOptionsHint(); else open('welcome');
  }

  document.addEventListener('keydown', function (e) {
    var code = e.keyCode;
    var page = activePage();

    if (page === 'ip') {
      if (code >= 48 && code <= 57) { ipKey(String(code - 48)); e.preventDefault(); return; }
      if (code >= 96 && code <= 105) { ipKey(String(code - 96)); e.preventDefault(); return; }
      if (code === 190 || code === 110) { ipKey('.'); e.preventDefault(); return; }
      if (code === 8) { ipKey('del'); e.preventDefault(); return; }
    }
    if (Platform.isBackKey(code)) { e.preventDefault(); back(); return; }

    // En la demostración, cualquier otra tecla vuelve a mostrar cómo salir.
    if (page === 'demo') { e.preventDefault(); showDemoHint(); return; }

    // En «Privacidad y licencias», arriba/abajo desplazan los avisos (el
    // único botón, «Volver», no necesita foco con flechas).
    if (page === 'legal' && (code === Platform.KEYS.UP || code === Platform.KEYS.DOWN)) {
      e.preventDefault();
      $('legal-notices').scrollTop += (code === Platform.KEYS.DOWN ? 1 : -1) * $('legal-notices').clientHeight * 0.6;
      return;
    }

    if (page === 'player') {
      if (code === Platform.KEYS.ENTER) { e.preventDefault(); onPlayerEnterDown(); }
      return;
    }
    var root = $(page);
    switch (code) {
      case Platform.KEYS.LEFT: Nav.move(root, 'left'); break;
      case Platform.KEYS.RIGHT: Nav.move(root, 'right'); break;
      case Platform.KEYS.UP: Nav.move(root, 'up'); break;
      case Platform.KEYS.DOWN: Nav.move(root, 'down'); break;
      case Platform.KEYS.ENTER:
        if (!e.repeat) Nav.activate();
        break;
      default: return;
    }
    e.preventDefault();
  });

  document.addEventListener('keyup', function (e) {
    if (e.keyCode === Platform.KEYS.ENTER && activePage() === 'player') onPlayerEnterUp();
  });

  // Ratón en la simulación de escritorio: clic = OK; clic largo en el video = OK mantenido.
  $('player').addEventListener('mousedown', function () { if (activePage() === 'player') onPlayerEnterDown(); });
  $('player').addEventListener('mouseup', function () { if (activePage() === 'player') onPlayerEnterUp(); });

  // ---------------------------------------------------------------- botones
  var ACTIONS = {
    'show-download': function () { activePage() === 'pair' ? replace('download') : open('download'); },
    'show-welcome': back,
    'show-pair': function () { activePage() === 'download' ? replace('pair') : open('pair'); },
    'show-demo': function () { open('demo'); },
    'show-legal': function () { $('legal-notices').scrollTop = 0; open('legal'); },
    'close-legal': back,
    'open-ip': function () { ipValue = Store.getManualIp() || Store.getLastIp() || ''; open('ip'); },
    'close-ip': back,
    'save-ip': saveIp,
    'clear-ip': function () { ipValue = ''; renderIp(); },
    'go-player': goToPlayer,
    // Igual que AppRestarter en Android: arranca de cero, conservando la
    // vinculación y los videos guardados.
    'restart': function () { location.reload(); },
    'unpair': unpair
  };

  document.addEventListener('click', function (e) {
    var el = e.target;
    while (el && el !== document.body && !el.classList.contains('focusable')) el = el.parentNode;
    if (!el || el === document.body) return;
    Nav.focus(el);
    var action = el.getAttribute('data-action');
    var key = el.getAttribute('data-key');
    if (action && ACTIONS[action]) ACTIONS[action]();
    else if (key) ipKey(key);
  });

  // ---------------------------------------------------------- pantalla completa
  // Solo en el navegador (p. ej. el Browser de la TV): la app instalada ya
  // abre a pantalla completa. El navegador solo la concede en respuesta a una
  // pulsación, así que se pide en cada OK/clic mientras no se esté en ella.
  function requestFullscreen() {
    var doc = document;
    if (doc.fullscreenElement || doc.webkitFullscreenElement) return;
    var el = doc.documentElement;
    var req = el.requestFullscreen || el.webkitRequestFullscreen || el.webkitRequestFullScreen;
    if (!req) return;
    try {
      var p = req.call(el);
      if (p && typeof p['catch'] === 'function') p['catch'](function () {});
    } catch (err) { /* el navegador no lo permite: se sigue sin pantalla completa */ }
  }
  if (Platform.isBrowser) {
    document.addEventListener('keydown', function (e) {
      if (e.keyCode === Platform.KEYS.ENTER) requestFullscreen();
    }, true);
    document.addEventListener('mousedown', requestFullscreen, true);
  }

  // ---------------------------------------------------------------- arranque
  Platform.registerKeys();
  Platform.keepScreenOn();
  Player.init($('video'), {
    onStarted: function (id) { reportOnce('reported', id, function (b, s) { return Hub.reportPlayback(b, s, id); }); },
    onFailed: function (id, reason) { reportOnce('reported_broken', id, function (b, s) { return Hub.reportPlaybackError(b, s, id, reason); }); },
    onStateChange: function (st) { playerState = st; updateEmptyState(); }
  });
  // Lo último que confirmó el Hub: la TV reproduce aunque el Hub esté apagado.
  Player.setPlaylist(Store.getPlaylist());
  Player.start();
  if (Store.getScreenId()) startSync();
  render();

  playSplash(function () {
    if (!Store.getScreenId()) open('welcome');
  });
})();
