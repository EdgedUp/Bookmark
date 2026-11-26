(function (root) {
  'use strict';

  var DB_NAME = 'dla-milspec-catalog-db';
  var DB_VERSION = 1;
  var STORE_NAME = 'overrides';
  var LEGACY_OVERRIDES_KEY = 'dla-milspec-catalog-overrides-v1';

  function downloadFile(filename, content, mimeType) {
    var blob = new Blob([content], { type: mimeType || 'application/octet-stream' });
    var downloadUrl = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = downloadUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(downloadUrl); }, 1000);
  }

  function copyToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).catch(function () {
        return fallbackCopy(text);
      });
    }
    return fallbackCopy(text);
  }

  function fallbackCopy(text) {
    return new Promise(function (resolve, reject) {
      try {
        var area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.top = '-9999px';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        var ok = document.execCommand('copy');
        area.remove();
        if (ok) resolve();
        else reject(new Error('Clipboard copy was rejected.'));
      } catch (error) {
        reject(error);
      }
    });
  }

  function openDatabase() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB is unavailable.'));
        return;
      }
      var request;
      try {
        request = indexedDB.open(DB_NAME, DB_VERSION);
      } catch (error) {
        reject(error);
        return;
      }
      request.onupgradeneeded = function () {
        var db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error || new Error('Failed to open IndexedDB.')); };
    });
  }

  function readAllFromDb(db) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE_NAME, 'readonly');
      var store = tx.objectStore(STORE_NAME);
      var result = {};
      var cursorRequest = store.openCursor();
      cursorRequest.onsuccess = function (event) {
        var cursor = event.target.result;
        if (cursor) {
          result[cursor.key] = cursor.value;
          cursor.continue();
        } else {
          resolve(result);
        }
      };
      cursorRequest.onerror = function () { reject(cursorRequest.error); };
    });
  }

  function writeToDb(db, source, snapshot) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(snapshot, source);
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error || new Error('IndexedDB write failed.')); };
    });
  }

  function clearDb(db) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error || new Error('IndexedDB clear failed.')); };
    });
  }

  function readLegacyLocalStorageOverrides() {
    try {
      var raw = window.localStorage.getItem(LEGACY_OVERRIDES_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch (error) {
      return null;
    }
  }

  var CatalogOverrideStore = {
    loadAll: function () {
      var legacy = readLegacyLocalStorageOverrides();
      return openDatabase().then(function (db) {
        return readAllFromDb(db).then(function (stored) {
          if (!legacy) {
            db.close();
            return stored;
          }
          var sources = ['DLA', 'JEDEC', 'NASA'].filter(function (source) {
            return legacy[source] && !stored[source];
          });
          return sources.reduce(function (chain, source) {
            return chain.then(function () {
              stored[source] = legacy[source];
              return writeToDb(db, source, legacy[source]);
            });
          }, Promise.resolve()).then(function () {
            try {
              window.localStorage.removeItem(LEGACY_OVERRIDES_KEY);
            } catch (error) {
              // Ignore cleanup errors if storage is read-only.
            }
            db.close();
            return stored;
          });
        });
      }).catch(function () {
        return legacy || {};
      });
    },

    save: function (source, snapshot) {
      return openDatabase().then(function (db) {
        return writeToDb(db, source, snapshot).then(function () {
          db.close();
          return 'indexeddb';
        });
      }).catch(function () {
        var existing = readLegacyLocalStorageOverrides() || {};
        existing[source] = snapshot;
        window.localStorage.setItem(LEGACY_OVERRIDES_KEY, JSON.stringify(existing));
        return 'localstorage';
      });
    },

    clearAll: function () {
      try {
        window.localStorage.removeItem(LEGACY_OVERRIDES_KEY);
      } catch (error) {
        // Ignore if localStorage is unavailable.
      }
      return openDatabase().then(function (db) {
        return clearDb(db).then(function () {
          db.close();
        });
      }).catch(function () {
        // IndexedDB already unavailable; legacy key cleared above.
      });
    }
  };

  var linkedFileHandle = null;

  var WorkspaceFileSync = {
    isSupported: function () {
      return typeof window !== 'undefined' &&
        typeof window.showSaveFilePicker === 'function' &&
        typeof window.showOpenFilePicker === 'function';
    },

    getFileName: function () {
      return linkedFileHandle ? linkedFileHandle.name : '';
    },

    linkSaveFile: function (suggestedName) {
      if (!WorkspaceFileSync.isSupported()) {
        return Promise.reject(new Error('Direct file sync requires a Chromium browser (Chrome or Edge).'));
      }
      return window.showSaveFilePicker({
        suggestedName: suggestedName || 'milspec-finder-workspace.json',
        types: [{ description: 'JSON workspace backup', accept: { 'application/json': ['.json'] } }]
      }).then(function (handle) {
        linkedFileHandle = handle;
        return handle;
      });
    },

    linkOpenFile: function () {
      if (!WorkspaceFileSync.isSupported()) {
        return Promise.reject(new Error('Direct file sync requires a Chromium browser (Chrome or Edge).'));
      }
      return window.showOpenFilePicker({
        multiple: false,
        types: [{ description: 'JSON workspace backup', accept: { 'application/json': ['.json'] } }]
      }).then(function (handles) {
        linkedFileHandle = handles[0];
        return linkedFileHandle;
      });
    },

    writeJson: function (dataObject) {
      var ensureHandle = linkedFileHandle
        ? Promise.resolve(linkedFileHandle)
        : WorkspaceFileSync.linkSaveFile();
      return ensureHandle.then(function (handle) {
        return handle.createWritable().then(function (writable) {
          return writable.write(JSON.stringify(dataObject, null, 2)).then(function () {
            return writable.close();
          }).then(function () {
            return handle.name;
          });
        });
      });
    },

    readJson: function () {
      var ensureHandle = linkedFileHandle
        ? Promise.resolve(linkedFileHandle)
        : WorkspaceFileSync.linkOpenFile();
      return ensureHandle.then(function (handle) {
        return handle.getFile().then(function (file) {
          return file.text().then(function (text) {
            return { name: handle.name, data: JSON.parse(text) };
          });
        });
      });
    }
  };

  var storage = {
    downloadFile: downloadFile,
    copyToClipboard: copyToClipboard,
    CatalogOverrideStore: CatalogOverrideStore,
    WorkspaceFileSync: WorkspaceFileSync
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = storage;
  } else {
    root.MilSpecFinderStorage = storage;
  }
})(typeof window !== 'undefined' ? window : globalThis);
