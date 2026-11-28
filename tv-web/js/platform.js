/*
 * Lo que cambia entre Samsung (Tizen), LG (webOS) y el navegador de
 * escritorio (simulación): teclas del control remoto, IP de la TV, nombre del
 * modelo, salir de la app y protector de pantalla. El resto de la app no
 * pregunta nunca en qué plataforma corre: le pregunta a este objeto.
 *
 * Escrito en ES5 a propósito: las TVs de 2016-2018 traen navegadores viejos
 * (webOS 3 = Chromium 38, Tizen 3 = Chromium 47) que no entienden const,
 * funciones flecha ni async/await.
 */
var Platform = (function () {
  'use strict';

  var VERSION_CODE = 1;
  var VERSION_NAME = '1.0.0';

  var isTizen = typeof window.tizen !== 'undefined';
  var isWebOS = !isTizen && (typeof window.PalmSystem !== 'undefined' || /Web0S|webOS/i.test(navigator.userAgent));
  var name = isTizen ? 'tizen' : isWebOS ? 'webos' : 'browser';

  // Códigos de tecla. Las flechas y OK (13) son iguales en todas partes;
  // "Atrás" no: 10009 en Samsung, 461 en LG, Escape/Retroceso en el navegador.
  var KEYS = {
    LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13,
    BACK: isTizen ? 10009 : isWebOS ? 461 : 27
  };

  function isBackKey(code) {
    return code === KEYS.BACK || code === 10009 || code === 461 || code === 27 || code === 8;
  }

  /** En Samsung, los números del control llegan a la app solo si se registran. */
  function registerKeys() {
    if (!isTizen) return;
    try {
      var keys = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
      for (var i = 0; i < keys.length; i++) {
        window.tizen.tvinputdevice.registerKey(keys[i]);
      }
    } catch (e) {
      console.warn('No se pudieron registrar las teclas numéricas: ' + e.message);
    }
  }

  /** La TV no debe apagar la pantalla ni mostrar el protector mientras pasa los videos. */
  function keepScreenOn() {
    if (isTizen) {
      try {
        window.webapis.appcommon.setScreenSaver(window.webapis.appcommon.AppCommonScreenSaverState.SCREEN_SAVER_OFF);
      } catch (e) {
        console.warn('No se pudo apagar el protector de pantalla: ' + e.message);
      }
    }
    // webOS: el protector no aparece mientras un <video> se está reproduciendo.
  }

  /** Llamada a un servicio del sistema de LG (lo mismo que hace webOSTV.js, sin la librería). */
  function lunaRequest(uri, params) {
    return new Promise(function (resolve, reject) {
      if (typeof window.PalmServiceBridge === 'undefined') return reject(new Error('sin PalmServiceBridge'));
      var bridge = new window.PalmServiceBridge();
      var timer = setTimeout(function () { reject(new Error('sin respuesta de ' + uri)); }, 4000);
      bridge.onservicecallback = function (msg) {
        clearTimeout(timer);
        try { resolve(JSON.parse(msg)); } catch (e) { reject(e); }
      };
      bridge.call(uri, JSON.stringify(params || {}));
    });
  }

  /**
   * IP de esta TV en la red local, o null. Sirve para buscar el Hub en la
   * misma subred (las apps web de TV no pueden usar mDNS).
   */
  function getOwnIp() {
    if (isTizen) {
      try {
        var ip = window.webapis.network.getIp();
        return Promise.resolve(ip || null);
      } catch (e) {
        return Promise.resolve(null);
      }
    }
    if (isWebOS) {
      return lunaRequest('luna://com.palm.connectionmanager/getStatus', {})
        .then(function (r) {
          var wired = r.wired && r.wired.state === 'connected' ? r.wired.ipAddress : null;
          var wifi = r.wifi && r.wifi.state === 'connected' ? r.wifi.ipAddress : null;
          return wired || wifi || null;
        })
        .catch(function () { return null; });
    }
    // Navegador: no hay forma de saberla. En la simulación se puede pasar
    // ?tv_ip=192.168.1.20 para probar la búsqueda por subred.
    var m = /[?&]tv_ip=([0-9.]+)/.exec(location.search);
    return Promise.resolve(m ? m[1] : null);
  }

  /** Nombre que el Hub muestra para la solicitud de vinculación. */
  function deviceName() {
    try {
      if (isTizen) return ('Samsung ' + window.webapis.productinfo.getRealModel()).slice(0, 60);
    } catch (e) { /* sigue abajo */ }
    try {
      if (isWebOS && window.PalmSystem && window.PalmSystem.deviceInfo) {
        var info = JSON.parse(window.PalmSystem.deviceInfo);
        return ('LG ' + (info.modelName || 'webOS TV')).slice(0, 60);
      }
    } catch (e) { /* sigue abajo */ }
    if (isTizen) return 'Samsung TV';
    if (isWebOS) return 'LG TV';
    return 'Navegador (simulación)';
  }

  /** Cierra la app (botón Atrás en el reproductor, igual que en Android). */
  function exitApp() {
    try {
      if (isTizen) return window.tizen.application.getCurrentApplication().exit();
      if (isWebOS && window.PalmSystem && window.PalmSystem.platformBack) return window.PalmSystem.platformBack();
    } catch (e) {
      console.warn('No se pudo cerrar la app: ' + e.message);
    }
    window.close();
  }

  function versionLabel() {
    var suffix = isTizen ? 'Samsung' : isWebOS ? 'LG' : 'navegador';
    return VERSION_NAME + ' (' + suffix + ')';
  }

  return {
    name: name,
    isTizen: isTizen,
    isWebOS: isWebOS,
    isBrowser: !isTizen && !isWebOS,
    KEYS: KEYS,
    VERSION_CODE: VERSION_CODE,
    versionLabel: versionLabel,
    isBackKey: isBackKey,
    registerKeys: registerKeys,
    keepScreenOn: keepScreenOn,
    getOwnIp: getOwnIp,
    deviceName: deviceName,
    exitApp: exitApp
  };
})();
