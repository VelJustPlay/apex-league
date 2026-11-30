/* ============================================================
   Axion Point System — real file handles (File System Access API)
   Exposes window.Files for saving into an existing file and
   remembering that link between sessions.
   ============================================================ */
(function (global) {
  'use strict';

  var DB_NAME = 'apex-league-files';
  var STORE_NAME = 'handles';
  var TYPES = [{ description: 'Axion Point System save', accept: { 'application/json': ['.json'] } }];
  var supported = typeof global.showSaveFilePicker === 'function' && typeof global.showOpenFilePicker === 'function';

  function database() {
    return new Promise(function (resolve, reject) {
      if (!global.indexedDB) {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      var request = global.indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = function () {
        if (!request.result.objectStoreNames.contains(STORE_NAME)) {
          request.result.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error); };
    });
  }

  function withStore(mode, action) {
    return database().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, mode);
        var request = action(tx.objectStore(STORE_NAME));
        tx.oncomplete = function () { resolve(request ? request.result : undefined); };
        tx.onerror = function () { reject(tx.error); };
        tx.onabort = function () { reject(tx.error); };
      });
    });
  }

  function fileName(name) {
    var slug = String(name || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
    return 'axion-point-' + (slug || 'league') + '.json';
  }

  function pickSave(name) {
    return global.showSaveFilePicker({
      suggestedName: fileName(name),
      types: TYPES
    });
  }

  function pickOpen() {
    return global.showOpenFilePicker({ types: TYPES, multiple: false }).then(function (handles) {
      var handle = handles[0];
      return handle.getFile().then(function (file) {
        return file.text().then(function (text) {
          return { handle: handle, name: file.name, text: text };
        });
      });
    });
  }

  async function write(handle, text) {
    if (typeof handle.queryPermission === 'function') {
      var state = await handle.queryPermission({ mode: 'readwrite' });
      if (state !== 'granted' && typeof handle.requestPermission === 'function') {
        state = await handle.requestPermission({ mode: 'readwrite' });
      }
      if (state !== 'granted') {
        var error = new Error('Write permission was not granted');
        error.name = 'NotAllowedError';
        throw error;
      }
    }
    var writable = await handle.createWritable();
    await writable.write(text);
    await writable.close();
  }

  function remember(id, handle) {
    return withStore('readwrite', function (store) { return store.put(handle, String(id)); });
  }

  function restore(id) {
    return withStore('readonly', function (store) { return store.get(String(id)); })
      .then(function (handle) { return handle || null; });
  }

  function forget(id) {
    return withStore('readwrite', function (store) { return store.delete(String(id)); });
  }

  global.Files = {
    supported: supported,
    fileName: fileName,
    pickSave: pickSave,
    pickOpen: pickOpen,
    write: write,
    remember: remember,
    restore: restore,
    forget: forget
  };
})(window);
