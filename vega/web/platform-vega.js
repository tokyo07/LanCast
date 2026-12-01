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

  // «Privacidad y licencias»: la app de Vega lleva además React Native y
  // React (MIT, que exige incluir su aviso) y librerías de Amazon para Vega.
  function addVegaNotices() {
    var box = document.getElementById('legal-notices');
    if (!box) return;
    box.textContent += '\n\n' + VEGA_NOTICES;
  }
  var VEGA_NOTICES = [
    'En Fire TV con Vega OS, la app incluye además:',
    '',
    '- React y React Native. Copyright (c) Meta Platforms, Inc. and affiliates.',
    '  Licencia MIT (texto completo abajo).',
    '- Librerías de Amazon para Vega OS (@amazon-devices: React Native for Vega,',
    '  WebView, Network Manager, Device Info). Copyright Amazon.com, Inc. or its',
    '  affiliates. Bajo el Program Materials License Agreement de Amazon',
    '  (developer.amazon.com/support/legal/pml).',
    '',
    'MIT License',
    '',
    'Permission is hereby granted, free of charge, to any person obtaining a copy',
    'of this software and associated documentation files (the "Software"), to deal',
    'in the Software without restriction, including without limitation the rights',
    'to use, copy, modify, merge, publish, distribute, sublicense, and/or sell',
    'copies of the Software, and to permit persons to whom the Software is',
    'furnished to do so, subject to the following conditions:',
    '',
    'The above copyright notice and this permission notice shall be included in all',
    'copies or substantial portions of the Software.',
    '',
    'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR',
    'IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,',
    'FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE',
    'AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER',
    'LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,',
    'OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE',
    'SOFTWARE.'
  ].join('\n');

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addVegaNotices);
  else addVegaNotices();
})();
