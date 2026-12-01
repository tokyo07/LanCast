/*
 * Ajustes de la app web (tv-web/) cuando corre dentro de la app de Vega OS
 * (Fire TV Stick 4K Select, Fire TV Stick HD de 2.ª generación y siguientes).
 *
 * El empaquetado (vega/tools/copiar-web.sh) copia tv-web/ tal cual en
 * assets/web/ y carga este archivo justo después de js/platform.js. La parte
 * nativa (src/App.tsx) deja en window.__LANCAST_VEGA__ la IP y el modelo de
 * la TV antes de que cargue la página, porque una página web no puede
 * averiguarlos por su cuenta.
 *
 * ES5, como el resto de tv-web.
 */
(function () {
  'use strict';

  var info = window.__LANCAST_VEGA__;
  if (!info || typeof Platform === 'undefined') return;

  function postToNative(type) {
    try {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: type }));
    } catch (e) {
      console.warn('No se pudo avisar a la parte nativa: ' + e.message);
    }
  }

  Platform.name = 'vega';
  Platform.isVega = true;
  Platform.isBrowser = false;
  // En el WebView de Vega, Atrás llega como Escape (27) con allowSystemKeyEvents.
  Platform.KEYS.BACK = 27;

  Platform.getOwnIp = function () {
    return Promise.resolve(info.ip || null);
  };

  Platform.deviceName = function () {
    return String(info.model || 'Fire TV (Vega OS)').slice(0, 60);
  };

  Platform.exitApp = function () {
    postToNative('exit');
  };

  // La pantalla la mantiene encendida la parte nativa mientras la app está
  // al frente; acá no hay nada que hacer.
  Platform.keepScreenOn = function () {};

  Platform.versionLabel = function () {
    return (info.versionName || '1.0.0') + ' (Vega OS)';
  };
})();
