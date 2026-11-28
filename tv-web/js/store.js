/*
 * Lo que la TV recuerda entre encendidos (equivale a ScreenIdentityStore +
 * PlaylistOrderStore + BrokenVideoStore de Android). En localStorage: en
 * Samsung y LG sobrevive a apagar la TV y a actualizar la app; se pierde
 * solo si se desinstala.
 */
var Store = (function () {
  'use strict';

  var PREFIX = 'lancast.';

  function get(key) {
    try { return window.localStorage.getItem(PREFIX + key); } catch (e) { return null; }
  }
  function set(key, value) {
    try {
      if (value === null || value === undefined || value === '') window.localStorage.removeItem(PREFIX + key);
      else window.localStorage.setItem(PREFIX + key, String(value));
    } catch (e) {
      console.warn('No se pudo guardar ' + key + ': ' + e.message);
    }
  }
  function getJson(key, fallback) {
    var raw = get(key);
    if (!raw) return fallback;
    try { return JSON.parse(raw); } catch (e) { return fallback; }
  }
  function setJson(key, value) { set(key, JSON.stringify(value)); }

  function randomHex(bytes) {
    var arr = new Uint8Array(bytes);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(arr);
    } else {
      for (var i = 0; i < bytes; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    var out = '';
    for (var j = 0; j < arr.length; j++) out += (arr[j] < 16 ? '0' : '') + arr[j].toString(16);
    return out;
  }

  return {
    // --- Identidad de la pantalla ---
    getScreenId: function () { return get('screen_id'); },
    getScreenName: function () { return get('screen_name'); },
    setScreenName: function (n) { set('screen_name', n ? String(n).slice(0, 80) : null); },
    getHubId: function () { return get('hub_id'); },
    savePairing: function (screenId, screenName, hubId) {
      set('screen_id', screenId);
      set('screen_name', screenName ? String(screenName).slice(0, 80) : null);
      set('hub_id', hubId || null);
    },
    /** Olvida la pantalla y su Hub: la TV vuelve a mostrar un código. */
    clearPairing: function () {
      set('screen_id', null);
      set('screen_name', null);
      set('hub_id', null);
      set('playlist', null);
      set('reported', null);
      set('reported_broken', null);
      set('broken', null);
    },

    /** Token secreto del emparejamiento: se genera una vez y no se muestra nunca. */
    getOrCreatePairingToken: function () {
      var t = get('pairing_token');
      if (!t) { t = randomHex(24); set('pairing_token', t); }
      return t;
    },
    newPairingCode: function () {
      var n = parseInt(randomHex(4), 16) % 900000;
      return String(100000 + n);
    },

    // --- Dónde está el Hub ---
    /** IP escrita a mano en "Escribir la IP del Hub". */
    getManualIp: function () { return get('hub_ip_manual'); },
    setManualIp: function (ip) { set('hub_ip_manual', ip); },
    /** Última IP donde se encontró el Hub (por búsqueda en la red o a mano). */
    getLastIp: function () { return get('hub_ip_last'); },
    setLastIp: function (ip) { set('hub_ip_last', ip); },

    // --- Lista de videos (lo último que confirmó el Hub) ---
    /** [{id, url, size_bytes, filename}] en el orden del panel. */
    getPlaylist: function () { return getJson('playlist', []); },
    setPlaylist: function (list) { setJson('playlist', list); },

    // --- Videos que esta TV no puede reproducir (formato no soportado) ---
    isBroken: function (id) { return getJson('broken', {})[id] === true; },
    markBroken: function (id) { var b = getJson('broken', {}); b[id] = true; setJson('broken', b); },

    // --- Avisos ya enviados al Hub (una sola vez por video) ---
    wasReported: function (kind, id) { return getJson(kind, {})[id] === true; },
    markReported: function (kind, id) { var r = getJson(kind, {}); r[id] = true; setJson(kind, r); }
  };
})();
