/*
 * Copia local de los videos, para que la TV siga reproduciendo con el Hub
 * apagado (como la app Android, que los descarga a disco).
 *
 * Las apps web de TV no tienen un sistema de archivos común a Samsung y LG,
 * así que se guardan como Blob en IndexedDB. Límites (ver README):
 *  - El espacio lo decide la TV, no la app. Suele alcanzar para unos cientos
 *    de MB; si un video no entra, se reproduce directo desde el Hub
 *    (necesita el Hub encendido) y se vuelve a intentar guardar más tarde.
 *  - El sistema puede borrar estos datos si se queda sin espacio. Se pide
 *    almacenamiento "persistente" donde existe (navigator.storage.persist).
 *  - Si IndexedDB no existe o no acepta Blobs, todo se reproduce desde el
 *    Hub (modo "transmisión").
 */
var VideoCache = (function () {
  'use strict';

  var DB_NAME = 'lancast-videos';
  var STORE = 'videos';
  var dbPromise = null;
  var available = !!window.indexedDB;

  function open() {
    if (!available) return Promise.reject(new Error('IndexedDB no disponible'));
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      var req = window.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        req.result.createObjectStore(STORE);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { available = false; reject(req.error || new Error('no se pudo abrir IndexedDB')); };
    });
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(function () { /* no es crítico */ });
    }
    return dbPromise;
  }

  function tx(mode, fn) {
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t = db.transaction(STORE, mode);
        var store = t.objectStore(STORE);
        var result;
        fn(store, function (r) { result = r; });
        t.oncomplete = function () { resolve(result); };
        t.onerror = function () { reject(t.error || new Error('error en IndexedDB')); };
        t.onabort = function () { reject(t.error || new Error('IndexedDB abortó (¿sin espacio?)')); };
      });
    });
  }

  /** Blob guardado para ese video, o null. */
  function get(id) {
    return tx('readonly', function (store, done) {
      var r = store.get(id);
      r.onsuccess = function () { done(r.result || null); };
    }).catch(function () { return null; });
  }

  /** Ids de los videos guardados. */
  function keys() {
    return tx('readonly', function (store, done) {
      var ids = [];
      var cursorReq = store.openCursor();
      cursorReq.onsuccess = function () {
        var c = cursorReq.result;
        if (c) { ids.push(c.key); c['continue'](); } else { done(ids); }
      };
    }).catch(function () { return []; });
  }

  function remove(id) {
    return tx('readwrite', function (store) { store['delete'](id); }).catch(function () { /* nada */ });
  }

  /**
   * Descarga el video y lo guarda. Resuelve true si quedó guardado; false si
   * no hay espacio o falló la red (se reintenta en la próxima sincronización).
   */
  function download(id, url, expectedSize) {
    if (!available) return Promise.resolve(false);
    return new Promise(function (resolve) {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', url, true);
      xhr.responseType = 'blob';
      xhr.timeout = 30 * 60 * 1000; // un video grande por Wi-Fi puede tardar
      xhr.onload = function () { resolve(xhr.status === 200 ? xhr.response : null); };
      xhr.onerror = function () { resolve(null); };
      xhr.ontimeout = function () { resolve(null); };
      xhr.send();
    }).then(function (blob) {
      if (!blob) return false;
      // Sin sha256 (crypto.subtle no existe fuera de https en las TVs): al
      // menos se confirma que llegó completo.
      if (expectedSize && blob.size !== expectedSize) {
        console.warn('El video ' + id + ' llegó incompleto (' + blob.size + ' de ' + expectedSize + ' bytes)');
        return false;
      }
      return tx('readwrite', function (store) { store.put(blob, id); })
        .then(function () { return true; })
        .catch(function (e) {
          console.warn('No se pudo guardar ' + id + ' en la TV: ' + (e && e.message));
          return false;
        });
    });
  }

  /** Borra lo que el Hub ya no asigna a esta pantalla. */
  function prune(keepIds) {
    return keys().then(function (ids) {
      var jobs = [];
      for (var i = 0; i < ids.length; i++) if (keepIds.indexOf(ids[i]) < 0) jobs.push(remove(ids[i]));
      return Promise.all(jobs);
    });
  }

  function clear() {
    return tx('readwrite', function (store) { store.clear(); }).catch(function () { /* nada */ });
  }

  return {
    isAvailable: function () { return available; },
    get: get,
    keys: keys,
    download: download,
    prune: prune,
    clear: clear
  };
})();
