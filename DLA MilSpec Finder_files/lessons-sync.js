/*
 * DLA MilSpec Finder — Lessons Learned Sync, Storage, Normalization & Baseline Engine
 * Pure UMD module (zero external dependencies, zero innerHTML sinks).
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.LessonsSync = api;
  }
}(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var THEME_STORAGE_KEY = 'dla-milspec-theme-v1';
  var OVERLAY_STORAGE_KEY = 'dla_lessons_local_overlay_v1';
  var UNC_STORAGE_KEY = 'dla_lessons_unc_base_v1';
  var HANDLE_DB_NAME = 'dla_lessons_dir_handles_v1';
  var HANDLE_STORE_NAME = 'handles';
  var HANDLE_KEY = 'active_folder';
  var DATA_DB_NAME = 'dla_lessons_data_v1';
  var DATA_KV_STORE = 'kv';
  var DATA_BLOB_STORE = 'blobs';
  var DATA_OVERLAY_KEY = 'overlay';
  var MAX_IDB_BLOB_BYTES = 50 * 1024 * 1024;
  var COPILOT_LOCATION_KEY = 'dla_lessons_copilot_location_v1';
  var DELETED_STORAGE_KEY = 'dla_lessons_deleted_v1';
  var METADATA_VAULT_KEY = 'dla_lessons_metadata_vault_v1';
  var DELETED_ARCHIVE_KEY = 'dla_lessons_deleted_archive_v1';
  var LAST_SCAN_STORAGE_KEY = 'dla_lessons_last_scan_v1';
  var PINNED_STORAGE_KEY = 'dla_lessons_pinned_v1';
  var DOSSIER_SNAPSHOT_KEY = 'dla_lessons_dossier_snapshot_v1';
  var DATA_VAULT_KEY = 'metadata_vault';
  var DATA_DELETED_ARCHIVE_KEY = 'deleted_archive';
  var SHARED_CATALOG_FILENAME = 'lessons_catalog.json';
  var SHARED_FOLDER_META_KEY = 'dla_lessons_shared_folder_v1';
  var SHARED_CATALOG_STORAGE_KEY = 'dla_lessons_shared_catalog_v1';
  var DATA_SHARED_CATALOG_KEY = 'shared_catalog';
  var DATA_SHARED_DELETED_KEY = 'shared_deleted_tombstones';
  var DEMO_SAMPLE_HASHES = {
    'a14e8d9c0b724f31e25a9c6d48f13a72b90c5e61d34f8290a7c1e5b249f03d11': true,
    'b82f910d33e7614c890ab45ef120987cd31a45f90e8172b6c4a9120e38d74a22': true,
    'c79d401e6a238b551f0972ca84de61b3920f48ab156cde7890123456789abc33': true
  };

  function isDemoSampleHash(fileHash) {
    var clean = String(fileHash || '').trim().toLowerCase();
    return Boolean(clean && DEMO_SAMPLE_HASHES[clean]);
  }

  function formatSavedFolderLabel(folderName) {
    var clean = String(folderName || '').trim();
    if (!clean) return 'Rescan Saved Folder';
    var shortName = clean.length > 22 ? (clean.slice(0, 21) + '…') : clean;
    return 'Rescan "' + shortName + '"';
  }

  function ensureDirectoryPermission(handle, preferredMode) {
    if (!handle) return Promise.resolve({ granted: false, mode: 'denied' });
    var readOnly = preferredMode === 'read';
    if (typeof handle.queryPermission !== 'function' && typeof handle.requestPermission !== 'function') {
      return Promise.resolve({ granted: true, mode: readOnly ? 'read' : 'readwrite' });
    }
    function checkMode(modeName) {
      var q = typeof handle.queryPermission === 'function'
        ? Promise.resolve(handle.queryPermission({ mode: modeName }))
        : Promise.resolve('prompt');
      return q.then(function (st) {
        if (st === 'granted') return true;
        if (typeof handle.requestPermission === 'function') {
          return Promise.resolve(handle.requestPermission({ mode: modeName })).then(function (reqSt) {
            return reqSt === 'granted';
          });
        }
        return false;
      });
    }
    if (readOnly) {
      return checkMode('read').then(function (okR) {
        return okR ? { granted: true, mode: 'read' } : { granted: false, mode: 'denied' };
      }).catch(function () {
        return { granted: false, mode: 'denied' };
      });
    }
    return checkMode('readwrite').then(function (okRw) {
      if (okRw) return { granted: true, mode: 'readwrite' };
      return checkMode('read').then(function (okR) {
        return okR ? { granted: true, mode: 'read' } : { granted: false, mode: 'denied' };
      });
    }).catch(function () {
      return checkMode('read').then(function (okR) {
        return okR ? { granted: true, mode: 'read' } : { granted: false, mode: 'denied' };
      }).catch(function () {
        return { granted: false, mode: 'denied' };
      });
    });
  }

  function canUseShowDirectoryPicker(win) {
    var targetWin = win || (typeof window !== 'undefined' ? window : null);
    if (!targetWin || typeof targetWin.showDirectoryPicker !== 'function') return false;
    var proto = targetWin.location && targetWin.location.protocol;
    if (proto === 'file:') {
      try {
        var fnSrc = Function.prototype.toString.call(targetWin.showDirectoryPicker);
        if (fnSrc.indexOf('[native code]') !== -1) return false;
      } catch (_e) {
        return false;
      }
    }
    return true;
  }

  function createHandleStore(idbFactory) {
    var factory = arguments.length ? idbFactory : (typeof indexedDB !== 'undefined' ? indexedDB : null);

    function openDb() {
      if (!factory || typeof factory.open !== 'function') return Promise.resolve(null);
      return new Promise(function (resolve) {
        try {
          var req = factory.open(HANDLE_DB_NAME, 1);
          req.onupgradeneeded = function (ev) {
            var db = ev && ev.target ? ev.target.result : req.result;
            if (db && db.objectStoreNames && !db.objectStoreNames.contains(HANDLE_STORE_NAME)) {
              db.createObjectStore(HANDLE_STORE_NAME);
            }
          };
          req.onsuccess = function () {
            resolve(req.result || null);
          };
          req.onerror = function () {
            resolve(null);
          };
        } catch (_e) {
          resolve(null);
        }
      });
    }

    return {
      save: function (handle) {
        if (!handle) return Promise.resolve(false);
        return openDb().then(function (db) {
          if (!db) return false;
          return new Promise(function (resolve) {
            try {
              var tx = db.transaction(HANDLE_STORE_NAME, 'readwrite');
              var store = tx.objectStore(HANDLE_STORE_NAME);
              var putReq = store.put(handle, HANDLE_KEY);
              var settled = false;
              function finish(val) {
                if (settled) return;
                settled = true;
                try { if (typeof db.close === 'function') db.close(); } catch (_c) {}
                resolve(val);
              }
              tx.oncomplete = function () { finish(true); };
              tx.onabort = function () { finish(false); };
              tx.onerror = function () { finish(false); };
              if (putReq) {
                putReq.onerror = function () { finish(false); };
              }
            } catch (_err) {
              try { if (typeof db.close === 'function') db.close(); } catch (_c2) {}
              resolve(false);
            }
          });
        });
      },
      load: function () {
        return openDb().then(function (db) {
          if (!db) return null;
          return new Promise(function (resolve) {
            try {
              var tx = db.transaction(HANDLE_STORE_NAME, 'readonly');
              var store = tx.objectStore(HANDLE_STORE_NAME);
              var getReq = store.get(HANDLE_KEY);
              var settled = false;
              function finish(val) {
                if (settled) return;
                settled = true;
                try { if (typeof db.close === 'function') db.close(); } catch (_c) {}
                resolve(val);
              }
              getReq.onsuccess = function () { finish(getReq.result || null); };
              getReq.onerror = function () { finish(null); };
              tx.onabort = function () { finish(null); };
              tx.onerror = function () { finish(null); };
            } catch (_err) {
              try { if (typeof db.close === 'function') db.close(); } catch (_c2) {}
              resolve(null);
            }
          });
        });
      },
      clear: function () {
        return openDb().then(function (db) {
          if (!db) return false;
          return new Promise(function (resolve) {
            try {
              var tx = db.transaction(HANDLE_STORE_NAME, 'readwrite');
              var store = tx.objectStore(HANDLE_STORE_NAME);
              var delReq = store.delete(HANDLE_KEY);
              var settled = false;
              function finish(val) {
                if (settled) return;
                settled = true;
                try { if (typeof db.close === 'function') db.close(); } catch (_c) {}
                resolve(val);
              }
              tx.oncomplete = function () { finish(true); };
              tx.onabort = function () { finish(false); };
              tx.onerror = function () { finish(false); };
              if (delReq) {
                delReq.onerror = function () { finish(false); };
              }
            } catch (_err) {
              try { if (typeof db.close === 'function') db.close(); } catch (_c2) {}
              resolve(false);
            }
          });
        });
      }
    };
  }

  function createDataStore(idbFactory) {
    var factory = arguments.length ? idbFactory : (typeof indexedDB !== 'undefined' ? indexedDB : null);

    function openDb() {
      if (!factory || typeof factory.open !== 'function') return Promise.resolve(null);
      return new Promise(function (resolve) {
        try {
          var req = factory.open(DATA_DB_NAME, 1);
          req.onupgradeneeded = function (ev) {
            var db = ev && ev.target ? ev.target.result : req.result;
            if (!db || !db.objectStoreNames) return;
            if (!db.objectStoreNames.contains(DATA_KV_STORE)) {
              db.createObjectStore(DATA_KV_STORE);
            }
            if (!db.objectStoreNames.contains(DATA_BLOB_STORE)) {
              db.createObjectStore(DATA_BLOB_STORE);
            }
          };
          req.onsuccess = function () {
            resolve(req.result || null);
          };
          req.onerror = function () {
            resolve(null);
          };
        } catch (_e) {
          resolve(null);
        }
      });
    }

    function runTx(storeName, mode, actionFn, fallbackValue) {
      return openDb().then(function (db) {
        if (!db) return fallbackValue;
        return new Promise(function (resolve) {
          var settled = false;
          function finish(val) {
            if (settled) return;
            settled = true;
            try { if (typeof db.close === 'function') db.close(); } catch (_c) {}
            resolve(val);
          }
          try {
            if (db.objectStoreNames && typeof db.objectStoreNames.contains === 'function' && !db.objectStoreNames.contains(storeName)) {
              finish(fallbackValue);
              return;
            }
            var tx = db.transaction(storeName, mode);
            var store = tx.objectStore(storeName);
            actionFn(store, tx, finish);
          } catch (_err) {
            finish(fallbackValue);
          }
        });
      });
    }

    return {
      saveOverlay: function (overlayMap) {
        var clean = (overlayMap && typeof overlayMap === 'object' && !Array.isArray(overlayMap)) ? overlayMap : {};
        return runTx(DATA_KV_STORE, 'readwrite', function (store, tx, finish) {
          var req = store.put(clean, DATA_OVERLAY_KEY);
          tx.oncomplete = function () { finish(true); };
          tx.onabort = function () { finish(false); };
          tx.onerror = function () { finish(false); };
          if (req) req.onerror = function () { finish(false); };
        }, false);
      },
      loadOverlay: function () {
        return runTx(DATA_KV_STORE, 'readonly', function (store, tx, finish) {
          var req = store.get(DATA_OVERLAY_KEY);
          req.onsuccess = function () {
            var res = req.result;
            finish((res && typeof res === 'object' && !Array.isArray(res)) ? res : null);
          };
          req.onerror = function () { finish(null); };
          tx.onabort = function () { finish(null); };
          tx.onerror = function () { finish(null); };
        }, null);
      },
      clearOverlay: function () {
        return runTx(DATA_KV_STORE, 'readwrite', function (store, tx, finish) {
          var req = store.delete(DATA_OVERLAY_KEY);
          tx.oncomplete = function () { finish(true); };
          tx.onabort = function () { finish(false); };
          tx.onerror = function () { finish(false); };
          if (req) req.onerror = function () { finish(false); };
        }, false);
      },
      putFileBlob: function (fileHash, blobObj, meta) {
        var cleanHash = String(fileHash || '').trim().toLowerCase();
        if (!cleanHash || !blobObj || typeof blobObj !== 'object') return Promise.resolve(false);
        var byteSize = Number(blobObj.size);
        if (!isNaN(byteSize) && byteSize > MAX_IDB_BLOB_BYTES) return Promise.resolve(false);
        var m = meta || {};
        var record = {
          blob: blobObj,
          filename: String(m.filename || blobObj.name || ''),
          file_type: String(m.file_type || ''),
          size: isNaN(byteSize) ? 0 : byteSize,
          saved_at: new Date().toISOString()
        };
        return runTx(DATA_BLOB_STORE, 'readwrite', function (store, tx, finish) {
          var req = store.put(record, cleanHash);
          tx.oncomplete = function () { finish(true); };
          tx.onabort = function () { finish(false); };
          tx.onerror = function () { finish(false); };
          if (req) req.onerror = function () { finish(false); };
        }, false);
      },
      getFileBlob: function (fileHash) {
        var cleanHash = String(fileHash || '').trim().toLowerCase();
        if (!cleanHash) return Promise.resolve(null);
        return runTx(DATA_BLOB_STORE, 'readonly', function (store, tx, finish) {
          var req = store.get(cleanHash);
          req.onsuccess = function () {
            var val = req.result;
            if (!val) {
              finish(null);
              return;
            }
            finish(val.blob || val);
          };
          req.onerror = function () { finish(null); };
          tx.onabort = function () { finish(null); };
          tx.onerror = function () { finish(null); };
        }, null);
      },
      listBlobHashes: function () {
        return runTx(DATA_BLOB_STORE, 'readonly', function (store, tx, finish) {
          if (typeof store.getAllKeys === 'function') {
            var req = store.getAllKeys();
            req.onsuccess = function () {
              var keys = Array.isArray(req.result) ? req.result : [];
              finish(keys.map(function (k) { return String(k).toLowerCase(); }));
            };
            req.onerror = function () { finish([]); };
          } else if (typeof store.openKeyCursor === 'function') {
            var out = [];
            var cReq = store.openKeyCursor();
            cReq.onsuccess = function (ev) {
              var cursor = ev && ev.target ? ev.target.result : cReq.result;
              if (cursor) {
                out.push(String(cursor.key).toLowerCase());
                cursor.continue();
              } else {
                finish(out);
              }
            };
            cReq.onerror = function () { finish(out); };
          } else {
            finish([]);
          }
          tx.onabort = function () { finish([]); };
          tx.onerror = function () { finish([]); };
        }, []);
      },
      deleteFileBlob: function (fileHash) {
        var cleanHash = String(fileHash || '').trim().toLowerCase();
        if (!cleanHash) return Promise.resolve(false);
        return runTx(DATA_BLOB_STORE, 'readwrite', function (store, tx, finish) {
          var req = store.delete(cleanHash);
          tx.oncomplete = function () { finish(true); };
          tx.onabort = function () { finish(false); };
          tx.onerror = function () { finish(false); };
          if (req) req.onerror = function () { finish(false); };
        }, false);
      },
      clearBlobs: function () {
        return runTx(DATA_BLOB_STORE, 'readwrite', function (store, tx, finish) {
          var req = typeof store.clear === 'function' ? store.clear() : null;
          tx.oncomplete = function () { finish(true); };
          tx.onabort = function () { finish(false); };
          tx.onerror = function () { finish(false); };
          if (req) req.onerror = function () { finish(false); };
        }, false);
      },
      saveKv: function (key, value) {
        var cleanKey = String(key || '').trim();
        if (!cleanKey) return Promise.resolve(false);
        return runTx(DATA_KV_STORE, 'readwrite', function (store, tx, finish) {
          var req = store.put(value, cleanKey);
          tx.oncomplete = function () { finish(true); };
          tx.onabort = function () { finish(false); };
          tx.onerror = function () { finish(false); };
          if (req) req.onerror = function () { finish(false); };
        }, false);
      },
      loadKv: function (key) {
        var cleanKey = String(key || '').trim();
        if (!cleanKey) return Promise.resolve(null);
        return runTx(DATA_KV_STORE, 'readonly', function (store, tx, finish) {
          var req = store.get(cleanKey);
          req.onsuccess = function () { finish(req.result !== undefined ? req.result : null); };
          req.onerror = function () { finish(null); };
          tx.onabort = function () { finish(null); };
          tx.onerror = function () { finish(null); };
        }, null);
      },
      deleteKv: function (key) {
        var cleanKey = String(key || '').trim();
        if (!cleanKey) return Promise.resolve(false);
        return runTx(DATA_KV_STORE, 'readwrite', function (store, tx, finish) {
          var req = store.delete(cleanKey);
          tx.oncomplete = function () { finish(true); };
          tx.onabort = function () { finish(false); };
          tx.onerror = function () { finish(false); };
          if (req) req.onerror = function () { finish(false); };
        }, false);
      }
    };
  }
  var SUPPORTED_EXT_RE = /\.(pptx|pdf|docx)$/i;
  var IGNORED_DIRS = {
    _contributions: true,
    _processed: true,
    _archive: true,
    'system volume information': true,
    '$recycle.bin': true,
    recycler: true,
    '.git': true,
    node_modules: true,
    __pycache__: true
  };

  function isIgnoredSegment(name) {
    var s = String(name || '').trim();
    if (!s) return false;
    var low = s.toLowerCase();
    return Boolean(IGNORED_DIRS[low] || s.charAt(0) === '.' || s.charAt(0) === '$');
  }

  function extractRelativePathsFromFileList(files) {
    var arr = Array.prototype.slice.call(files || []);
    var candidates = [];
    arr.forEach(function (f) {
      if (!f || !f.name || f.name.charAt(0) === '.' || f.name.indexOf('~$') === 0) return;
      if (!SUPPORTED_EXT_RE.test(f.name)) return;
      var rawRel = String(f.webkitRelativePath || f.name).replace(/\\/g, '/').replace(/^[a-zA-Z]:\/+/, '').replace(/^\/+/, '');
      var segs = rawRel.split('/').filter(Boolean);
      if (!segs.length) return;
      if (segs.slice(0, -1).some(isIgnoredSegment)) return;
      candidates.push({ file: f, segs: segs });
    });
    if (!candidates.length) return [];
    var canStripRoot = candidates.every(function (c) { return c.segs.length >= 2; })
      && candidates.every(function (c) { return c.segs[0] === candidates[0].segs[0]; });
    return candidates.map(function (c) {
      var relSegs = canStripRoot ? c.segs.slice(1) : c.segs;
      return { relPath: relSegs.join('/'), file: c.file };
    });
  }

  var DEFAULT_CATEGORIES = [
    'Design',
    'Manufacturing',
    'Test',
    'Failure Analysis',
    'Process',
    'Reliability'
  ];

  // Deterministic 128-bit FNV-1a ID helper (zero cryptographic overhead, works over file://)
  var FNV_SEEDS = [0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35];
  var FNV_PRIMES = [0x01000193, 0x010001b5, 0x010001cb, 0x010001f1];

  function fnv128Hex(input) {
    var bytes = typeof input === 'string' ? encodeUtf8Bytes(input) : toUint8Array(input);
    var hex = '';
    for (var lane = 0; lane < 4; lane += 1) {
      var h = FNV_SEEDS[lane] >>> 0;
      var prime = FNV_PRIMES[lane];
      for (var i = 0; i < bytes.length; i += 1) {
        h ^= (bytes[i] ^ ((lane * 31 + i) & 0xff));
        h = Math.imul(h, prime) >>> 0;
      }
      h ^= h >>> 16;
      h = Math.imul(h, 0x85ebca6b) >>> 0;
      h = (h ^ (h >>> 13)) >>> 0;
      hex += ('00000000' + h.toString(16)).slice(-8);
    }
    return hex;
  }

  function computeFastFileId(fileOrMeta, relPathOverride) {
    var meta = fileOrMeta || {};
    var rawRel = relPathOverride || meta.relative_path || meta.relPath || meta.webkitRelativePath || meta.filename || meta.name || '';
    var normRel = String(rawRel).replace(/\\/g, '/').replace(/^\/+/, '').trim().toLowerCase();
    var sz = Math.max(0, Number(meta.size) || 0);
    var lm = Number(meta.lastModified != null ? meta.lastModified : (meta.modified_ms || 0)) || 0;
    var sig = 'll-fast-v2|' + normRel + '|' + sz + '|' + lm;
    return fnv128Hex(sig);
  }

  function shouldAutoExtractText(fileSize, totalFiles, options) {
    var opts = (typeof options === 'boolean' || typeof options === 'string')
      ? { extractText: options }
      : (options || {});
    var sz = Math.max(0, Number(fileSize) || 0);
    var count = Math.max(1, Number(totalFiles) || 1);
    if (opts.extractText === true) return sz <= 25 * 1024 * 1024;
    if (opts.extractText === false) return false;
    return count <= 5 && sz <= 2 * 1024 * 1024;
  }

  function cleanTitleFromFilename(filename) {
    var stem = String(filename || '').replace(/\.[^.]+$/, '');
    var cleaned = stem.replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim();
    return cleaned || String(filename || 'Untitled Presentation');
  }

  function stripOuterQuotes(str) {
    var s = String(str || '').trim();
    while (s.length >= 2 &&
      ((s.charAt(0) === '"' && s.charAt(s.length - 1) === '"') ||
       (s.charAt(0) === "'" && s.charAt(s.length - 1) === "'"))) {
      s = s.slice(1, -1).trim();
    }
    return s;
  }

  function buildUncPath(baseUnc, relativePath) {
    var base = stripOuterQuotes(baseUnc).replace(/[\\/]+$/, '');
    var rel = stripOuterQuotes(relativePath).replace(/\//g, '\\').replace(/^\\+/, '');
    if (!base) return rel;
    if (!rel) return base;
    return base + '\\' + rel;
  }

  function getMimeTypeForFileType(fileType) {
    var ext = String(fileType || '').trim().toLowerCase().replace(/^\./, '');
    if (ext === 'pdf') return 'application/pdf';
    if (ext === 'pptx') return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    if (ext === 'docx') return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    return 'application/octet-stream';
  }

  function buildFileUrl(pathStr) {
    var s = stripOuterQuotes(pathStr);
    if (!s) return '';
    if (/^(?:javascript|data|vbscript):/i.test(s)) return '';
    if (/^https?:\/\//i.test(s) || /^file:\/\//i.test(s)) return s;

    var uncMatch = /^\\\\([^\\/]+)[\\/](.+)$/.exec(s);
    if (uncMatch) {
      var host = uncMatch[1];
      var uncParts = uncMatch[2].split(/[\\/]+/).filter(Boolean).map(encodeURIComponent);
      return uncParts.length ? ('file://' + host + '/' + uncParts.join('/')) : ('file://' + host);
    }

    var drvMatch = /^([a-zA-Z]):[\\/](.*)$/.exec(s);
    if (drvMatch) {
      var drive = drvMatch[1].toUpperCase();
      var drvParts = drvMatch[2].split(/[\\/]+/).filter(Boolean).map(encodeURIComponent);
      return 'file:///' + drive + ':/' + drvParts.join('/');
    }

    var posixMatch = /^\/(.+)$/.exec(s);
    if (posixMatch) {
      var posixParts = posixMatch[1].split(/\/+/).filter(Boolean).map(encodeURIComponent);
      return 'file:///' + posixParts.join('/');
    }

    return '';
  }

  function resolveOpenAction(rec, options) {
    var opts = options || {};
    var r = rec || {};
    var hasLiveFile = Boolean(opts.hasLiveFile);
    var pageProtocol = String(opts.pageProtocol || '').toLowerCase();
    var rawPath = String(r.unc_path || '').trim();
    var fileType = String(r.file_type || '').trim().toLowerCase();

    if (hasLiveFile) {
      return {
        mode: 'live_blob',
        url: '',
        label: fileType === 'pdf' ? 'Open PDF ↗' : 'Open File ↗',
        hint: 'Opens directly from the folder scanned in this session.'
      };
    }
    if (/^https?:\/\//i.test(rawPath)) {
      return {
        mode: 'http_url',
        url: rawPath,
        label: 'Open File ↗',
        hint: 'Opens hosted presentation link in a new tab.'
      };
    }
    var directUrl = buildFileUrl(rawPath);
    if (pageProtocol === 'file:' && directUrl) {
      return {
        mode: 'file_url',
        url: directUrl,
        label: 'Open File ↗',
        hint: 'Opens directly via local/UNC file:// link.'
      };
    }
    return {
      mode: 'copy_guided',
      url: directUrl,
      label: 'Open File',
      hint: 'Browsers block direct file:// links from web pages. Copies path for Win+R, or scan your folder once to open directly.'
    };
  }

  function normalizeTags(rawTags) {
    var list = Array.isArray(rawTags)
      ? rawTags.map(function (t) { return String(t || '').trim(); })
      : String(rawTags || '').split(',').map(function (t) { return t.trim(); });
    var seen = {};
    var out = [];
    list.forEach(function (tag) {
      if (!tag) return;
      var k = tag.toLowerCase();
      if (!seen[k]) {
        seen[k] = true;
        out.push(tag);
      }
    });
    return out;
  }

  function flattenExtractedText(extractedText) {
    if (typeof extractedText === 'string') return extractedText;
    if (!Array.isArray(extractedText)) return '';
    return extractedText.map(function (item) {
      if (typeof item === 'string') return item;
      if (!item || typeof item !== 'object') return '';
      var prefix = item.slide_or_page != null ? ('[Slide/Page ' + item.slide_or_page + '] ') : '';
      return prefix + String(item.text || '');
    }).filter(Boolean).join('\n');
  }

  var VALID_SEVERITIES = { critical: 'critical', high: 'high', medium: 'medium', low: 'low' };

  function normalizeSeverity(raw) {
    var s = String(raw || '').trim().toLowerCase();
    return VALID_SEVERITIES[s] || '';
  }

  function normalizeAffectedSpecs(raw) {
    var list = [];
    if (Array.isArray(raw)) {
      list = raw;
    } else if (typeof raw === 'string') {
      list = raw.split(/[,;|]+/);
    }
    var seen = {};
    var out = [];
    list.forEach(function (item) {
      var clean = String(item || '').replace(/\s+/g, ' ').replace(/[.,;:]+$/, '').trim().toUpperCase();
      if (clean && !seen[clean]) {
        seen[clean] = true;
        out.push(clean);
      }
    });
    return out;
  }

  function extractSpecReferences(recordOrText) {
    var textParts = [];
    var explicit = [];
    if (typeof recordOrText === 'string') {
      textParts.push(recordOrText);
    } else if (recordOrText && typeof recordOrText === 'object') {
      if (Array.isArray(recordOrText.affected_specs)) {
        explicit = normalizeAffectedSpecs(recordOrText.affected_specs);
      } else if (typeof recordOrText.affected_specs === 'string') {
        explicit = normalizeAffectedSpecs(recordOrText.affected_specs);
      }
      textParts.push(
        recordOrText.title || '',
        recordOrText.topic_or_component || '',
        Array.isArray(recordOrText.tags) ? recordOrText.tags.join(' ') : (recordOrText.tags || ''),
        recordOrText.root_cause || '',
        recordOrText.key_takeaway || '',
        recordOrText.ai_summary || '',
        recordOrText.review_check || '',
        flattenExtractedText(recordOrText.extracted_text)
      );
    }
    var fullText = textParts.join(' ');
    var combinedSeen = {};
    var ordered = [];
    function pushSpec(code) {
      var norm = String(code || '').replace(/\s+/g, ' ').replace(/[.,;:]+$/, '').trim().toUpperCase();
      if (!norm || combinedSeen[norm]) return;
      combinedSeen[norm] = true;
      ordered.push(norm);
    }
    explicit.forEach(pushSpec);

    if (fullText) {
      var specRe = /\b(?:MIL-STD-\d+[A-Z]?(?:\s*(?:TM|Method)\s*\d+(?:\.\d+)?)?|MIL-PRF-\d+[A-Z]?|MIL-DTL-\d+[A-Z]?|MIL-HDBK-\d+[A-Z]?|TM\s*\d{3,4}(?:\.\d+)?|IPC-[A-Z0-9-]+|J-STD-\d+[A-Z0-9-]*|JESD\d+[A-Z0-9-]*|AEC-Q\d+|AS\d{4}[A-Z]?|NASA-(?:STD|HDBK)-[A-Z0-9.-]+|EEE-INST-\d+|DO-\d+[A-Z]?|5962-\d{5,})\b/gi;
      var m;
      while ((m = specRe.exec(fullText)) !== null) {
        pushSpec(m[0].replace(/\bMethod\b/i, 'TM'));
      }
    }

    // Remove bare TM xxxx if full MIL-STD-xxx TM xxxx already exists
    return ordered.filter(function (item) {
      if (/^TM\s*\d+/i.test(item)) {
        var tmSuffix = item.toUpperCase();
        var shadowed = ordered.some(function (other) {
          return other !== item && other.indexOf('MIL-STD-') === 0 && other.indexOf(tmSuffix) !== -1;
        });
        if (shadowed) return false;
      }
      return true;
    });
  }

  function buildSpecFinderUrl(specCode) {
    var code = String(specCode || '').trim();
    var tmMatch = /\b(?:TM|Method)\s*(\d+(?:\.\d+)?)/i.exec(code);
    if (tmMatch) {
      return './DLA MilSpec Finder.html#tab=methods&q=' + encodeURIComponent(tmMatch[1]);
    }
    return './DLA MilSpec Finder.html#tab=search&q=' + encodeURIComponent(code);
  }

  function findRelatedLessons(targetRec, stateMap, limit) {
    var maxItems = Number(limit) > 0 ? Number(limit) : 3;
    if (!targetRec || !stateMap || typeof stateMap !== 'object') return [];
    var targetHash = String(targetRec.file_hash || '').trim().toLowerCase();
    var targetSpecs = {};
    extractSpecReferences(targetRec).forEach(function (sp) { targetSpecs[sp] = true; });
    var targetTags = {};
    (targetRec.tags || []).forEach(function (t) { targetTags[String(t).toLowerCase()] = true; });
    var targetCat = String(targetRec.category || '').trim().toLowerCase();
    var targetProg = String(targetRec.program_or_system || '').trim().toLowerCase();
    var targetTopicTokens = {};
    String(targetRec.topic_or_component || '').toLowerCase().split(/[^a-z0-9]+/).forEach(function (w) {
      if (w.length >= 3) targetTopicTokens[w] = true;
    });

    var scored = [];
    Object.keys(stateMap).forEach(function (h) {
      var cand = stateMap[h];
      if (!cand || String(cand.file_hash || h).toLowerCase() === targetHash) return;
      var score = 0;
      extractSpecReferences(cand).forEach(function (sp) {
        if (targetSpecs[sp]) score += 5;
      });
      (cand.tags || []).forEach(function (t) {
        if (targetTags[String(t).toLowerCase()]) score += 3;
      });
      if (targetCat && String(cand.category || '').trim().toLowerCase() === targetCat) score += 2;
      if (targetProg && String(cand.program_or_system || '').trim().toLowerCase() === targetProg) score += 1.5;
      var seenTok = {};
      String(cand.topic_or_component || '').toLowerCase().split(/[^a-z0-9]+/).forEach(function (w) {
        if (w.length >= 3 && targetTopicTokens[w] && !seenTok[w]) {
          seenTok[w] = true;
          score += 2;
        }
      });
      if (score > 0) {
        scored.push({ record: cand, score: score });
      }
    });

    scored.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return String(a.record.title || '').localeCompare(String(b.record.title || ''));
    });
    return scored.slice(0, maxItems).map(function (it) { return it.record; });
  }

  function normalizeRecord(rawRec, fallbackHash) {
    var r = rawRec || {};
    var hash = String(r.file_hash || fallbackHash || '').trim().toLowerCase();
    var filename = String(r.filename || '').trim();
    var relPath = String(r.relative_path || filename).trim();
    var fileType = String(r.file_type || '').trim().toLowerCase();
    if (!fileType && filename) {
      var m = /\.([^.]+)$/.exec(filename);
      fileType = m ? m[1].toLowerCase() : '';
    }
    var extracted = Array.isArray(r.extracted_text)
      ? r.extracted_text.map(function (item, idx) {
          if (typeof item === 'string') return { slide_or_page: idx + 1, text: item };
          return {
            slide_or_page: Number(item && item.slide_or_page) || (idx + 1),
            text: String((item && item.text) || '')
          };
        })
      : (typeof r.extracted_text === 'string' && r.extracted_text.trim()
        ? [{ slide_or_page: 1, text: r.extracted_text.trim() }]
        : []);
    var statusRaw = String(r.status || '').trim().toLowerCase();
    var status = statusRaw === 'verified' ? 'verified' : 'needs_metadata';
    var rawThumb = String(r.thumbnail_data || '').trim();
    var safeThumb = /^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(rawThumb) ? rawThumb : '';

    return {
      file_hash: hash,
      filename: filename,
      relative_path: relPath,
      unc_path: String(r.unc_path || buildUncPath('', relPath)).trim(),
      file_type: fileType,
      modified_date: String(r.modified_date || '').trim(),
      extracted_text: extracted,
      title: String(r.title || '').trim() || cleanTitleFromFilename(filename || hash.slice(0, 8)),
      category: String(r.category || '').trim(),
      program_or_system: String(r.program_or_system || '').trim(),
      topic_or_component: String(r.topic_or_component || '').trim(),
      root_cause: String(r.root_cause || '').trim(),
      key_takeaway: String(r.key_takeaway || '').trim(),
      ai_summary: String(r.ai_summary || '').trim(),
      tags: normalizeTags(r.tags),
      contributor: String(r.contributor || '').trim(),
      status: status,
      severity: normalizeSeverity(r.severity),
      lifecycle_phase: String(r.lifecycle_phase || '').trim(),
      affected_specs: normalizeAffectedSpecs(r.affected_specs),
      incident_date: String(r.incident_date || '').trim(),
      review_check: String(r.review_check || '').trim(),
      thumbnail_data: safeThumb,
      updated_at: String(r.updated_at || r.submitted_at || '').trim(),
      source_folder: String(r.source_folder || '').trim()
    };
  }

  function hasDistinctFolderOrigin(a, b) {
    if (!a || !b) return false;
    var sa = String(a.source_folder || '').trim().toLowerCase();
    var sb = String(b.source_folder || '').trim().toLowerCase();
    if (!sa || !sb || sa === sb) return false;
    var ua = normPathKey(a.unc_path);
    var ub = normPathKey(b.unc_path);
    if (ua && ub && ua !== ub) return true;
    var ra = normRelKey(a.relative_path);
    var rb = normRelKey(b.relative_path);
    if (!ra || !rb) return true;
    var pa = ra.indexOf('/') !== -1 ? ra.split('/')[0] : '';
    var pb = rb.indexOf('/') !== -1 ? rb.split('/')[0] : '';
    if (!pa || !pb || pa !== pb) return true;
    return false;
  }

  function normalizeLinkedFolders(rawFolders) {
    var list = Array.isArray(rawFolders) ? rawFolders : [];
    var byKey = {};
    var order = [];
    list.forEach(function (lf) {
      if (!lf || typeof lf !== 'object') return;
      var folderName = String(lf.folder_name || lf.folderName || lf.name || '').trim();
      var uncBase = stripOuterQuotes(lf.unc_base || lf.uncBase || '');
      if (!folderName && !uncBase) return;
      var id = String(lf.id || (folderName.toLowerCase() + '|' + uncBase.toLowerCase())).trim();
      var existing = byKey[id];
      var linkedAt = String(lf.linked_at || lf.linkedAt || lf.last_synced_at || '').trim();
      var lastSynced = String(lf.last_synced_at || lf.lastSyncedAt || linkedAt || '').trim();
      var fileCount = Number(lf.file_count != null ? lf.file_count : lf.fileCount) || 0;
      if (existing) {
        if (linkedAt && (!existing.linked_at || linkedAt < existing.linked_at)) existing.linked_at = linkedAt;
        if (lastSynced && (!existing.last_synced_at || lastSynced >= existing.last_synced_at)) {
          existing.last_synced_at = lastSynced;
          if (fileCount > 0) existing.file_count = fileCount;
        }
        if (uncBase && !isPlaceholderUncBase(uncBase)) existing.unc_base = uncBase;
        return;
      }
      var entry = {
        id: id,
        folder_name: folderName || uncBase,
        unc_base: uncBase,
        linked_at: linkedAt,
        last_synced_at: lastSynced,
        file_count: fileCount
      };
      byKey[id] = entry;
      order.push(id);
    });
    return order.map(function (id) { return byKey[id]; });
  }

  function normalizeTombstonesMap(rawTombs) {
    var out = {};
    function ingestTomb(t, fallbackKey) {
      if (!t || typeof t !== 'object') return;
      var rel = String(t.relative_path || '').trim();
      var sf = String(t.source_folder || '').trim();
      var th = String(t.file_hash || fallbackKey || '').trim().toLowerCase();
      if (!th && rel) th = fnv128Hex('tomb|' + normRelKey((sf ? sf + '/' : '') + rel));
      if (!th) return;
      var delAt = String(t.deleted_at || t.submitted_at || '').trim();
      if (out[th] && out[th].deleted_at && (!delAt || out[th].deleted_at > delAt)) return;
      out[th] = {
        file_hash: th,
        relative_path: rel,
        filename: String(t.filename || '').trim(),
        title: String(t.title || '').trim(),
        source_folder: sf,
        deleted_at: delAt
      };
    }
    if (Array.isArray(rawTombs)) {
      rawTombs.forEach(function (t) { ingestTomb(t, ''); });
    } else if (rawTombs && typeof rawTombs === 'object') {
      Object.keys(rawTombs).forEach(function (k) { ingestTomb(rawTombs[k], k); });
    }
    return out;
  }

  function normalizeCatalog(rawCatalog) {
    var src = rawCatalog || {};
    var recMap = {};
    if (src.records && typeof src.records === 'object' && !Array.isArray(src.records)) {
      Object.keys(src.records).forEach(function (k) {
        var norm = normalizeRecord(src.records[k], k);
        if (norm.file_hash) recMap[norm.file_hash] = norm;
      });
    } else if (Array.isArray(src.records)) {
      src.records.forEach(function (item) {
        var norm = normalizeRecord(item, '');
        if (norm.file_hash) recMap[norm.file_hash] = norm;
      });
    }
    return {
      schema_version: String(src.schema_version || '1.0'),
      generated_at: String(src.generated_at || ''),
      base_unc_path: String(src.base_unc_path || ''),
      deleted_tombstones: normalizeTombstonesMap(src.deleted_tombstones),
      linked_folders: normalizeLinkedFolders(src.linked_folders),
      records: recMap
    };
  }

  function parseSearchQuery(rawQuery) {
    var raw = String(rawQuery || '').trim();
    if (!raw) return { include: [], exclude: [], raw: '' };
    var include = [];
    var exclude = [];
    var incSeen = {};
    var exclSeen = {};
    var tokenRe = /(?:(-)"([^"]*)"|"([^"]*)"|(\S+))/g;
    var m;
    while ((m = tokenRe.exec(raw)) !== null) {
      if (m[1] === '-') {
        var negPhrase = String(m[2] || '').trim().toLowerCase();
        if (negPhrase && !exclSeen[negPhrase]) {
          exclSeen[negPhrase] = true;
          exclude.push(negPhrase);
        }
      } else if (m[3] !== undefined) {
        var posPhrase = String(m[3] || '').trim().toLowerCase();
        if (posPhrase && !incSeen[posPhrase]) {
          incSeen[posPhrase] = true;
          include.push(posPhrase);
        }
      } else if (m[4]) {
        var tok = String(m[4]).trim().toLowerCase();
        if (!tok || tok === '-') continue;
        if (tok.charAt(0) === '-' && tok.length > 1) {
          var negWord = tok.slice(1).replace(/^["']|["']$/g, '').trim();
          if (negWord && !exclSeen[negWord]) {
            exclSeen[negWord] = true;
            exclude.push(negWord);
          }
        } else {
          if (!incSeen[tok]) {
            incSeen[tok] = true;
            include.push(tok);
          }
        }
      }
    }
    return { include: include, exclude: exclude, raw: raw };
  }

  var searchEntryCache = typeof WeakMap === 'function' ? new WeakMap() : null;

  function buildLessonSearchEntry(rec) {
    var r = rec || {};
    var isObj = Boolean(rec && typeof rec === 'object');
    var stamp = isObj
      ? (String(r.updated_at || '') + '|' + String(r.title || '') + '|' + String(r.status || '') +
        '|' + String(r.root_cause || '') + '|' + String(r.key_takeaway || '') +
        '|' + (Array.isArray(r.extracted_text) ? r.extracted_text.length : (typeof r.extracted_text === 'string' ? r.extracted_text.length : 0)) +
        '|' + (Array.isArray(r.tags) ? r.tags.length : 0) +
        '|' + (Array.isArray(r.affected_specs) ? r.affected_specs.length : 0))
      : '';
    if (searchEntryCache && isObj) {
      var cached = searchEntryCache.get(rec);
      if (cached && cached.stamp === stamp) return cached.entry;
    }
    var title = String(r.title || '').toLowerCase();
    var specs = Array.isArray(r.affected_specs) ? r.affected_specs.join(' ').toLowerCase() : '';
    var topic = String(r.topic_or_component || '').toLowerCase();
    var tags = (r.tags || []).join(' ').toLowerCase();
    var takeaway = String(r.key_takeaway || '').toLowerCase();
    var reviewCheck = String(r.review_check || '').toLowerCase();
    var rootCause = String(r.root_cause || '').toLowerCase();
    var program = String(r.program_or_system || '').toLowerCase();
    var category = String(r.category || '').toLowerCase();
    var summary = String(r.ai_summary || '').toLowerCase();
    var filename = String(r.filename || '').toLowerCase();
    var relPath = String(r.relative_path || '').toLowerCase();
    var contributor = String(r.contributor || '').toLowerCase();
    var severity = String(r.severity || '').toLowerCase();
    var phase = String(r.lifecycle_phase || '').toLowerCase();
    var extracted = flattenExtractedText(r.extracted_text).toLowerCase();
    var fullHaystack = [
      title, filename, relPath, category, program, topic, rootCause,
      takeaway, reviewCheck, summary, contributor, specs, severity, phase, tags, extracted
    ].join(' \n ');
    var entry = {
      title: title,
      specs: specs,
      topic: topic,
      tags: tags,
      takeaway: takeaway,
      reviewCheck: reviewCheck,
      rootCause: rootCause,
      program: program,
      category: category,
      summary: summary,
      filename: filename,
      relPath: relPath,
      extracted: extracted,
      fullHaystack: fullHaystack
    };
    if (searchEntryCache && isObj) {
      searchEntryCache.set(rec, { stamp: stamp, entry: entry });
    }
    return entry;
  }

  function scoreLessonRelevance(rec, includeTermsOrQuery, cachedEntry) {
    if (!rec) return 0;
    var terms = Array.isArray(includeTermsOrQuery)
      ? includeTermsOrQuery.map(function (t) { return String(t || '').trim().toLowerCase(); }).filter(Boolean)
      : parseSearchQuery(includeTermsOrQuery).include;
    var entry = cachedEntry || buildLessonSearchEntry(rec);
    var score = rec.status === 'verified' ? 1.5 : 0;
    for (var i = 0; i < terms.length; i += 1) {
      var term = terms[i];
      if (entry.title.indexOf(term) !== -1) {
        score += 10;
        if (entry.title.indexOf(term) === 0 || (' ' + entry.title).indexOf(' ' + term) !== -1) {
          score += 5;
        }
      }
      if (entry.specs.indexOf(term) !== -1) score += 7;
      if (entry.topic.indexOf(term) !== -1) score += 7;
      if (entry.tags.indexOf(term) !== -1) score += 7;
      if (entry.takeaway.indexOf(term) !== -1) score += 6;
      if (entry.reviewCheck.indexOf(term) !== -1) score += 6;
      if (entry.rootCause.indexOf(term) !== -1) score += 5;
      if (entry.program.indexOf(term) !== -1) score += 4;
      if (entry.category.indexOf(term) !== -1) score += 4;
      if (entry.summary.indexOf(term) !== -1) score += 3;
      if (entry.filename.indexOf(term) !== -1 || entry.relPath.indexOf(term) !== -1) score += 3;
      if (entry.extracted.indexOf(term) !== -1) score += 2;
    }
    return score;
  }

  function findTextSnippet(record, query) {
    var parsed = parseSearchQuery(query);
    var terms = parsed.include;
    if (!terms.length || !record || !Array.isArray(record.extracted_text)) return null;
    var bestPage = null;
    var bestPageNum = 1;
    var bestHitCount = 0;
    var bestEarliestIdx = -1;
    var bestTermLen = 0;

    for (var i = 0; i < record.extracted_text.length; i += 1) {
      var pg = record.extracted_text[i];
      var txt = String((pg && pg.text) || '');
      if (!txt) continue;
      var lowTxt = txt.toLowerCase();
      var hitCount = 0;
      var earliestIdx = -1;
      var earliestLen = 0;
      for (var t = 0; t < terms.length; t += 1) {
        var idx = lowTxt.indexOf(terms[t]);
        if (idx !== -1) {
          hitCount += 1;
          if (earliestIdx === -1 || idx < earliestIdx) {
            earliestIdx = idx;
            earliestLen = terms[t].length;
          }
        }
      }
      if (hitCount > bestHitCount) {
        bestHitCount = hitCount;
        bestPage = txt;
        bestPageNum = pg.slide_or_page || (i + 1);
        bestEarliestIdx = earliestIdx;
        bestTermLen = earliestLen;
      }
    }
    if (!bestPage || bestEarliestIdx === -1) return null;
    var start = Math.max(0, bestEarliestIdx - 45);
    var end = Math.min(bestPage.length, bestEarliestIdx + bestTermLen + 95);
    var prefix = start > 0 ? '…' : '';
    var suffix = end < bestPage.length ? '…' : '';
    return {
      slide_or_page: bestPageNum,
      hitCount: bestHitCount,
      excerpt: prefix + bestPage.slice(start, end).replace(/\s+/g, ' ').trim() + suffix
    };
  }

  var SEVERITY_RANK = { critical: 4, high: 3, medium: 2, low: 1 };

  function serializeLessonsUrlState(stateObj) {
    var s = stateObj || {};
    var params = new URLSearchParams();
    var addIf = function (k, v, def) {
      var clean = String(v == null ? '' : v).trim();
      if (clean && clean !== def) params.set(k, clean);
    };
    addIf('q', s.q, '');
    addIf('cat', s.cat, 'all');
    addIf('prog', s.prog, 'all');
    addIf('topic', s.topic, 'all');
    addIf('type', s.type, 'all');
    addIf('tag', s.tag, 'all');
    addIf('status', s.status, 'all');
    addIf('sev', s.sev, 'all');
    addIf('phase', s.phase, 'all');
    addIf('view', s.view, 'cards');
    addIf('sort', s.sort, 'needs_first');
    if (s.pinned) params.set('pinned', '1');
    addIf('lesson', s.lesson, '');
    var qs = params.toString();
    return qs ? ('?' + qs) : '';
  }

  function parseLessonsUrlState(rawSearchOrUrl) {
    var str = String(rawSearchOrUrl || '').trim();
    var queryPart = '';
    var qIdx = str.indexOf('?');
    var hIdx = str.indexOf('#');
    if (qIdx !== -1) {
      queryPart = str.slice(qIdx + 1);
      var hashAfterQ = queryPart.indexOf('#');
      if (hashAfterQ !== -1) queryPart = queryPart.slice(0, hashAfterQ);
    } else if (hIdx !== -1) {
      queryPart = str.slice(hIdx + 1).replace(/^\?/, '');
    } else {
      queryPart = str;
    }
    var params = new URLSearchParams(queryPart);
    return {
      q: String(params.get('q') || '').trim(),
      cat: String(params.get('cat') || 'all').trim() || 'all',
      prog: String(params.get('prog') || 'all').trim() || 'all',
      topic: String(params.get('topic') || 'all').trim() || 'all',
      type: String(params.get('type') || 'all').trim().toLowerCase() || 'all',
      tag: String(params.get('tag') || 'all').trim() || 'all',
      status: String(params.get('status') || 'all').trim().toLowerCase() || 'all',
      sev: String(params.get('sev') || 'all').trim().toLowerCase() || 'all',
      phase: String(params.get('phase') || 'all').trim() || 'all',
      view: String(params.get('view') || 'cards').trim() || 'cards',
      sort: String(params.get('sort') || 'needs_first').trim() || 'needs_first',
      pinned: params.get('pinned') === '1' || params.get('pinned') === 'true',
      lesson: String(params.get('lesson') || '').trim().toLowerCase()
    };
  }

  function filterLessons(recordsInput, filters) {
    var f = filters || {};
    var records = Array.isArray(recordsInput)
      ? recordsInput
      : Object.keys(recordsInput || {}).map(function (k) { return recordsInput[k]; });
    var parsedQuery = parseSearchQuery(f.query || '');
    var includeTerms = parsedQuery.include;
    var excludeTerms = parsedQuery.exclude;
    var cat = String(f.category || 'all');
    var prog = String(f.program || 'all');
    var topic = String(f.topic || 'all').trim().toLowerCase();
    var ftype = String(f.fileType || 'all').toLowerCase();
    var tag = String(f.tag || 'all').toLowerCase();
    var status = String(f.status || 'all').toLowerCase();
    var severity = String(f.severity || 'all').toLowerCase();
    var phase = String(f.phase || 'all').toLowerCase();
    var pinnedOnly = Boolean(f.pinnedOnly);
    var pinnedMap = f.pinnedMap || null;
    var haystackCache = f.haystackCache || null;
    var needQuery = includeTerms.length > 0 || excludeTerms.length > 0;
    var sortBy = String(f.sortBy || 'needs_first').toLowerCase();

    function getCachedEntry(rec) {
      if (!haystackCache) return buildLessonSearchEntry(rec);
      var key = rec.file_hash || rec.relative_path || rec.filename;
      if (typeof haystackCache.get === 'function') {
        var hit = haystackCache.get(key);
        if (!hit) {
          hit = buildLessonSearchEntry(rec);
          haystackCache.set(key, hit);
        }
        return hit;
      }
      if (!haystackCache[key]) haystackCache[key] = buildLessonSearchEntry(rec);
      return haystackCache[key];
    }

    function isPinnedHash(h) {
      if (!pinnedMap || !h) return false;
      if (typeof pinnedMap.has === 'function') return pinnedMap.has(h);
      return Boolean(pinnedMap[h]);
    }

    var scoreMap = needQuery && sortBy === 'relevance' ? {} : null;

    var filtered = records.filter(function (rec) {
      if (!rec) return false;
      if (pinnedOnly && !isPinnedHash(rec.file_hash)) return false;
      if (cat === '__uncategorized__') {
        if (String(rec.category || '').trim()) return false;
      } else if (cat !== 'all' && rec.category !== cat) {
        return false;
      }
      if (prog !== 'all' && rec.program_or_system !== prog) return false;
      if (topic !== 'all' && String(rec.topic_or_component || '').trim().toLowerCase() !== topic) return false;
      if (ftype !== 'all' && String(rec.file_type || '').toLowerCase() !== ftype) return false;
      if (status !== 'all' && String(rec.status || '').toLowerCase() !== status) return false;
      if (severity !== 'all' && String(rec.severity || '').toLowerCase() !== severity) return false;
      if (phase !== 'all' && String(rec.lifecycle_phase || '').trim().toLowerCase() !== phase) return false;
      if (tag !== 'all') {
        var hasTag = (rec.tags || []).some(function (t) { return t.toLowerCase() === tag; });
        if (!hasTag) return false;
      }
      if (needQuery) {
        var entry = getCachedEntry(rec);
        var hay = entry.fullHaystack;
        for (var i = 0; i < includeTerms.length; i += 1) {
          if (hay.indexOf(includeTerms[i]) === -1) return false;
        }
        for (var j = 0; j < excludeTerms.length; j += 1) {
          if (hay.indexOf(excludeTerms[j]) !== -1) return false;
        }
        if (scoreMap) {
          scoreMap[rec.file_hash] = scoreLessonRelevance(rec, includeTerms, entry);
        }
      }
      return true;
    });

    return filtered.sort(function (a, b) {
      if (sortBy === 'relevance') {
        var sa = scoreMap ? (scoreMap[a.file_hash] || 0) : scoreLessonRelevance(a, includeTerms);
        var sb = scoreMap ? (scoreMap[b.file_hash] || 0) : scoreLessonRelevance(b, includeTerms);
        if (sb !== sa) return sb - sa;
        return String(b.modified_date || '').localeCompare(String(a.modified_date || ''))
          || String(a.title || '').localeCompare(String(b.title || ''));
      }
      if (sortBy === 'severity_first') {
        var ra = SEVERITY_RANK[String(a.severity || '').toLowerCase()] || 0;
        var rb = SEVERITY_RANK[String(b.severity || '').toLowerCase()] || 0;
        if (rb !== ra) return rb - ra;
        return String(b.modified_date || '').localeCompare(String(a.modified_date || ''))
          || String(a.title || '').localeCompare(String(b.title || ''));
      }
      if (sortBy === 'newest') {
        return String(b.modified_date || '').localeCompare(String(a.modified_date || ''))
          || String(a.title || '').localeCompare(String(b.title || ''));
      }
      if (sortBy === 'title_asc') {
        return String(a.title || '').localeCompare(String(b.title || ''));
      }
      if (sortBy === 'category') {
        return String(a.category || 'zzz').localeCompare(String(b.category || 'zzz'))
          || String(a.title || '').localeCompare(String(b.title || ''));
      }
      if (sortBy === 'verified_first') {
        if (a.status !== b.status) {
          return a.status === 'verified' ? -1 : 1;
        }
        return String(b.modified_date || '').localeCompare(String(a.modified_date || ''))
          || String(a.title || '').localeCompare(String(b.title || ''));
      }
      if (a.status !== b.status) {
        return a.status === 'needs_metadata' ? -1 : 1;
      }
      return String(b.modified_date || '').localeCompare(String(a.modified_date || ''))
        || String(a.title || '').localeCompare(String(b.title || ''));
    });
  }

  var CATEGORY_META = {
    'Failure Analysis': { icon: '⚡', tone: 'danger' },
    'Reliability': { icon: '🛡', tone: 'teal' },
    'Design': { icon: '📐', tone: 'blue' },
    'Manufacturing': { icon: '🏭', tone: 'gold' },
    'Test': { icon: '🔬', tone: 'cyan' },
    'Process': { icon: '⚙', tone: 'green' }
  };

  function applyRecordDeletion(recordsMap, deletedMap, fileHash, isBaseCatalogRecord) {
    var cleanHash = String(fileHash || '').trim().toLowerCase();
    var nextRecords = {};
    Object.keys(recordsMap || {}).forEach(function (k) {
      if (k !== cleanHash && recordsMap[k]) {
        nextRecords[k] = recordsMap[k];
      }
    });
    var nextDeleted = {};
    Object.keys(deletedMap || {}).forEach(function (k) {
      if (deletedMap[k]) nextDeleted[k] = true;
    });
    var removedRecord = cleanHash && recordsMap && recordsMap[cleanHash] ? recordsMap[cleanHash] : null;
    if (cleanHash && isBaseCatalogRecord !== false) {
      nextDeleted[cleanHash] = true;
    }
    return {
      nextRecords: nextRecords,
      nextDeleted: nextDeleted,
      removedRecord: removedRecord
    };
  }

  function buildTopicFacetSummary(recordsInput) {
    var list = Array.isArray(recordsInput)
      ? recordsInput.slice()
      : Object.keys(recordsInput || {}).map(function (k) { return recordsInput[k]; });
    list = list.filter(Boolean);

    var catBuckets = {};
    DEFAULT_CATEGORIES.forEach(function (c) {
      var meta = CATEGORY_META[c] || { icon: '📁', tone: 'neutral' };
      catBuckets[c] = {
        name: c,
        filterValue: c,
        count: 0,
        verifiedCount: 0,
        needsCount: 0,
        icon: meta.icon,
        tone: meta.tone,
        topicFreq: {},
        tagFreq: {}
      };
    });

    var tagCounts = {};
    var topicCounts = {};
    var programCounts = {};
    var verifiedTotal = 0;
    var needsTotal = 0;

    list.forEach(function (rec) {
      var rawCat = String(rec.category || '').trim();
      var catKey = rawCat || '__uncategorized__';
      var isVer = rec.status === 'verified';
      if (isVer) verifiedTotal += 1;
      else needsTotal += 1;

      if (!catBuckets[catKey]) {
        var meta = CATEGORY_META[catKey] || { icon: catKey === '__uncategorized__' ? '⚠' : '📁', tone: catKey === '__uncategorized__' ? 'gold' : 'neutral' };
        catBuckets[catKey] = {
          name: catKey === '__uncategorized__' ? 'Uncategorized' : catKey,
          filterValue: catKey,
          count: 0,
          verifiedCount: 0,
          needsCount: 0,
          icon: meta.icon,
          tone: meta.tone,
          topicFreq: {},
          tagFreq: {}
        };
      }
      var bucket = catBuckets[catKey];
      bucket.count += 1;
      if (isVer) bucket.verifiedCount += 1;
      else bucket.needsCount += 1;

      var topComp = String(rec.topic_or_component || '').trim();
      if (topComp) {
        topicCounts[topComp] = (topicCounts[topComp] || 0) + 1;
        bucket.topicFreq[topComp] = (bucket.topicFreq[topComp] || 0) + 1;
      }

      var prog = String(rec.program_or_system || '').trim();
      if (prog) {
        programCounts[prog] = (programCounts[prog] || 0) + 1;
      }

      (rec.tags || []).forEach(function (t) {
        var cleanTag = String(t || '').trim();
        if (!cleanTag) return;
        tagCounts[cleanTag] = (tagCounts[cleanTag] || 0) + 1;
        bucket.tagFreq[cleanTag] = (bucket.tagFreq[cleanTag] || 0) + 1;
      });
    });

    function toSortedArray(freqObj, limit) {
      var arr = Object.keys(freqObj).map(function (k) {
        return { name: k, count: freqObj[k] };
      }).sort(function (a, b) {
        return (b.count - a.count) || a.name.localeCompare(b.name);
      });
      return limit ? arr.slice(0, limit) : arr;
    }

    var categories = Object.keys(catBuckets).map(function (k) {
      var b = catBuckets[k];
      var mergedTop = toSortedArray(b.topicFreq, 3).map(function (x) { return x.name; });
      if (mergedTop.length < 3) {
        toSortedArray(b.tagFreq, 3).forEach(function (tx) {
          if (mergedTop.length < 3 && mergedTop.indexOf('#' + tx.name) === -1 && mergedTop.indexOf(tx.name) === -1) {
            mergedTop.push('#' + tx.name);
          }
        });
      }
      return {
        name: b.name,
        filterValue: b.filterValue,
        count: b.count,
        verifiedCount: b.verifiedCount,
        needsCount: b.needsCount,
        topTopics: mergedTop,
        icon: b.icon,
        tone: b.tone
      };
    }).sort(function (a, b) {
      var aPop = a.count > 0 ? 1 : 0;
      var bPop = b.count > 0 ? 1 : 0;
      if (aPop !== bPop) return bPop - aPop;
      if (a.count !== b.count) return b.count - a.count;
      return a.name.localeCompare(b.name);
    });

    return {
      total: list.length,
      verified: verifiedTotal,
      needs: needsTotal,
      categories: categories,
      tags: toSortedArray(tagCounts, 18),
      topics: toSortedArray(topicCounts, 16),
      programs: toSortedArray(programCounts, 16)
    };
  }

  function buildAiPrompt(record) {
    var r = normalizeRecord(record);
    var slideText = flattenExtractedText(r.extracted_text) || '[No extracted text recorded — infer from filename: ' + r.filename + ']';
    if (slideText.length > 14000) {
      slideText = slideText.slice(0, 14000) + '\n... [truncated for length]';
    }
    return [
      'You are an Aerospace & EEE Parts Engineering librarian.',
      'Analyze the presentation/document content below and return ONLY valid JSON (no commentary outside JSON) matching this exact schema:',
      '{',
      '  "title": "Concise descriptive engineering lesson title",',
      '  "category": "One of: Design, Manufacturing, Test, Failure Analysis, Process, Reliability",',
      '  "program_or_system": "Affected program, subsystem, or payload (or General Avionics)",',
      '  "topic_or_component": "Component family, spec, or inspection method (e.g. X7R MLCC, MIL-STD-883 TM 2020)",',
      '  "root_cause": "1-2 sentences describing the underlying failure mechanism or requirement gap",',
      '  "key_takeaway": "1-2 sentences stating the concrete design/inspection/screening rule for future teams",',
      '  "ai_summary": "2-3 sentence executive technical summary",',
      '  "tags": ["lowercase-tag-1", "lowercase-tag-2", "lowercase-tag-3"],',
      '  "severity": "One of: critical, high, medium, low (based on flight/hardware risk)",',
      '  "lifecycle_phase": "One of: Design, Parts Selection, PCB / Assembly, Test / Qual, Failure Analysis, Ops / Field",',
      '  "affected_specs": ["MIL-STD-883 TM 2020", "MIL-PRF-32535"],',
      '  "incident_date": "YYYY or YYYY-MM-DD if stated in slides (or empty string)",',
      '  "review_check": "One concise verification question for PDR/CDR checklist reviews",',
      '  "status": "verified"',
      '}',
      '',
      'File Metadata:',
      '- filename: ' + r.filename,
      '- relative_path: ' + r.relative_path,
      '- file_hash: ' + r.file_hash,
      '',
      'Extracted Slide / Page Text:',
      slideText
    ].join('\n');
  }

  function parseAiMetadataResponse(rawText) {
    var txt = String(rawText || '').trim();
    if (!txt) {
      throw new Error('Paste the JSON response from your AI before clicking Apply.');
    }
    // Strip ```json ... ``` fences cleanly if present
    var fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(txt);
    if (fenceMatch) {
      txt = fenceMatch[1].trim();
    } else if (txt.charAt(0) !== '{') {
      var firstBrace = txt.indexOf('{');
      var lastBrace = txt.lastIndexOf('}');
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        txt = txt.slice(firstBrace, lastBrace + 1);
      }
    }
    var parsed = JSON.parse(txt);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Expected a JSON object containing metadata fields.');
    }
    return {
      title: parsed.title != null ? String(parsed.title).trim() : '',
      category: parsed.category != null ? String(parsed.category).trim() : '',
      program_or_system: parsed.program_or_system != null ? String(parsed.program_or_system).trim() : '',
      topic_or_component: parsed.topic_or_component != null ? String(parsed.topic_or_component).trim() : '',
      root_cause: parsed.root_cause != null ? String(parsed.root_cause).trim() : '',
      key_takeaway: parsed.key_takeaway != null ? String(parsed.key_takeaway).trim() : '',
      ai_summary: parsed.ai_summary != null ? String(parsed.ai_summary).trim() : '',
      tags: parsed.tags != null ? normalizeTags(parsed.tags) : [],
      contributor: parsed.contributor != null ? String(parsed.contributor).trim() : '',
      severity: normalizeSeverity(parsed.severity),
      lifecycle_phase: parsed.lifecycle_phase != null ? String(parsed.lifecycle_phase).trim() : '',
      affected_specs: parsed.affected_specs != null ? normalizeAffectedSpecs(parsed.affected_specs) : [],
      incident_date: parsed.incident_date != null ? String(parsed.incident_date).trim() : '',
      review_check: parsed.review_check != null ? String(parsed.review_check).trim() : '',
      status: String(parsed.status || 'verified').trim().toLowerCase() === 'needs_metadata' ? 'needs_metadata' : 'verified'
    };
  }

  function buildContributionFilename(fileHash, dateObj) {
    var cleanHash = String(fileHash || 'unknown').trim().toLowerCase().replace(/[^a-f0-9_-]/g, '') || 'unknown';
    var d = dateObj instanceof Date ? dateObj : new Date();
    var stamp = d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    return cleanHash + '_' + stamp + '.json';
  }

  function buildContributionPayload(record, formValues) {
    var base = normalizeRecord(record);
    var v = formValues || {};
    var nextTags = v.tags !== undefined ? normalizeTags(v.tags) : base.tags;
    var nextSpecs = v.affected_specs !== undefined ? normalizeAffectedSpecs(v.affected_specs) : base.affected_specs;
    var nextSeverity = v.severity !== undefined ? normalizeSeverity(v.severity) : base.severity;
    var nextStatus = String(v.status || base.status || 'verified').trim().toLowerCase() === 'needs_metadata'
      ? 'needs_metadata'
      : 'verified';
    return {
      schema_version: '1.0',
      submitted_at: new Date().toISOString(),
      file_hash: base.file_hash,
      filename: base.filename,
      relative_path: base.relative_path,
      unc_path: base.unc_path,
      title: String(v.title !== undefined ? v.title : base.title).trim() || base.filename,
      category: String(v.category !== undefined ? v.category : base.category).trim(),
      program_or_system: String(v.program_or_system !== undefined ? v.program_or_system : base.program_or_system).trim(),
      topic_or_component: String(v.topic_or_component !== undefined ? v.topic_or_component : base.topic_or_component).trim(),
      root_cause: String(v.root_cause !== undefined ? v.root_cause : base.root_cause).trim(),
      key_takeaway: String(v.key_takeaway !== undefined ? v.key_takeaway : base.key_takeaway).trim(),
      ai_summary: String(v.ai_summary !== undefined ? v.ai_summary : base.ai_summary).trim(),
      tags: nextTags,
      contributor: String(v.contributor !== undefined ? v.contributor : base.contributor).trim(),
      severity: nextSeverity,
      lifecycle_phase: String(v.lifecycle_phase !== undefined ? v.lifecycle_phase : base.lifecycle_phase).trim(),
      affected_specs: nextSpecs,
      incident_date: String(v.incident_date !== undefined ? v.incident_date : base.incident_date).trim(),
      review_check: String(v.review_check !== undefined ? v.review_check : base.review_check).trim(),
      status: nextStatus
    };
  }

  function buildAiBatchPayload(recordsInput) {
    var list = Array.isArray(recordsInput)
      ? recordsInput
      : Object.keys(recordsInput || {}).map(function (k) { return recordsInput[k]; });
    var pending = list.filter(function (r) { return r && r.status === 'needs_metadata'; });
    return {
      instructions: 'Return a JSON array or {"records": {"<file_hash>": { ... }}} populating title, category, program_or_system, topic_or_component, root_cause, key_takeaway, ai_summary, tags, severity, lifecycle_phase, affected_specs, review_check, status="verified".',
      exported_at: new Date().toISOString(),
      pending_count: pending.length,
      records: pending
    };
  }

  function normRelKey(p) {
    return stripOuterQuotes(p)
      .replace(/\\/g, '/')
      .replace(/^(?:\.\/)+/, '')
      .replace(/^\/+/, '')
      .replace(/\/+/g, '/')
      .toLowerCase();
  }

  function normPathKey(p) {
    var s = stripOuterQuotes(p).replace(/\//g, '\\');
    if (!s) return '';
    if (s.indexOf('\\\\') === 0) {
      return ('\\\\' + s.slice(2).replace(/\\+/g, '\\')).replace(/\\+$/, '').toLowerCase();
    }
    return s.replace(/\\+/g, '\\').replace(/\\+$/, '').toLowerCase();
  }

  function isRelativePathSuffix(shorterRel, longerRel) {
    var s = normRelKey(shorterRel);
    var l = normRelKey(longerRel);
    if (!s || !l || s === l) return false;
    return l.length > s.length && l.slice(l.length - s.length - 1) === ('/' + s);
  }

  function isCustomizedTitle(titleStr, record) {
    var t = String(titleStr || '').trim();
    if (!t || t === 'Untitled Presentation') return false;
    var r = record || {};
    var fn = String(r.filename || '').trim();
    var hPrefix = String(r.file_hash || '').trim().slice(0, 8);
    if (fn && (t === fn || t === cleanTitleFromFilename(fn))) return false;
    if (hPrefix && t === hPrefix) return false;
    return true;
  }

  function hasCuratedMetadata(record) {
    if (!record || typeof record !== 'object') return false;
    var r = normalizeRecord(record, record.file_hash);
    if (r.status === 'verified') return true;
    if (r.category || r.program_or_system || r.topic_or_component || r.root_cause || r.key_takeaway || r.ai_summary || r.contributor ||
        r.severity || r.lifecycle_phase || r.review_check || r.incident_date) {
      return true;
    }
    if (r.tags && r.tags.length > 0) return true;
    if (r.affected_specs && r.affected_specs.length > 0) return true;
    if (isCustomizedTitle(r.title, r)) return true;
    return false;
  }

  function mergePreservingMetadata(originalRec, incomingRec) {
    if (!originalRec || typeof originalRec !== 'object') {
      return {
        record: normalizeRecord(incomingRec || {}),
        metadataRetained: false
      };
    }
    var orig = normalizeRecord(originalRec, originalRec.file_hash);
    var inc = normalizeRecord(incomingRec || {}, (incomingRec && incomingRec.file_hash) || orig.file_hash);
    var origCurated = hasCuratedMetadata(orig);
    var incVerified = inc.status === 'verified';

    var nextTitle = orig.title;
    if (incVerified && isCustomizedTitle(inc.title, inc)) {
      nextTitle = inc.title;
    } else if (!isCustomizedTitle(orig.title, orig) && isCustomizedTitle(inc.title, inc)) {
      nextTitle = inc.title;
    } else if (!origCurated) {
      nextTitle = inc.title || orig.title;
    }

    function pickField(field) {
      if (incVerified) {
        return inc[field] || orig[field] || '';
      }
      return orig[field] || inc[field] || '';
    }

    var nextTags = (orig.tags.length && inc.tags.length)
      ? normalizeTags(orig.tags.concat(inc.tags))
      : (orig.tags.length ? orig.tags.slice() : inc.tags.slice());

    var nextSpecs = (orig.affected_specs.length && inc.affected_specs.length)
      ? normalizeAffectedSpecs(orig.affected_specs.concat(inc.affected_specs))
      : (orig.affected_specs.length ? orig.affected_specs.slice() : inc.affected_specs.slice());

    var nextExtracted = (inc.extracted_text && inc.extracted_text.length)
      ? inc.extracted_text
      : orig.extracted_text;

    var nextUpdatedAt = '';
    if (orig.updated_at && inc.updated_at) {
      nextUpdatedAt = orig.updated_at >= inc.updated_at ? orig.updated_at : inc.updated_at;
    } else {
      nextUpdatedAt = inc.updated_at || orig.updated_at || '';
    }

    var merged = normalizeRecord({
      file_hash: inc.file_hash || orig.file_hash,
      filename: inc.filename || orig.filename,
      relative_path: inc.relative_path || orig.relative_path,
      unc_path: inc.unc_path || orig.unc_path,
      file_type: inc.file_type || orig.file_type,
      modified_date: inc.modified_date || orig.modified_date,
      extracted_text: nextExtracted,
      title: nextTitle,
      category: pickField('category'),
      program_or_system: pickField('program_or_system'),
      topic_or_component: pickField('topic_or_component'),
      root_cause: pickField('root_cause'),
      key_takeaway: pickField('key_takeaway'),
      ai_summary: pickField('ai_summary'),
      tags: nextTags,
      contributor: pickField('contributor'),
      severity: pickField('severity'),
      lifecycle_phase: pickField('lifecycle_phase'),
      affected_specs: nextSpecs,
      incident_date: pickField('incident_date'),
      review_check: pickField('review_check'),
      thumbnail_data: inc.thumbnail_data || orig.thumbnail_data || '',
      updated_at: nextUpdatedAt,
      source_folder: inc.source_folder || orig.source_folder || '',
      status: (orig.status === 'verified' || inc.status === 'verified') ? 'verified' : 'needs_metadata'
    }, inc.file_hash || orig.file_hash);

    return {
      record: merged,
      metadataRetained: origCurated
    };
  }

  function findExistingMetadataMatch(candidate, stateMap, baseRecordsMap, vaultMap) {
    var cand = candidate || {};
    var cleanHash = String(cand.file_hash || '').trim().toLowerCase();
    var st = stateMap || {};
    var base = baseRecordsMap || {};
    var vault = vaultMap || {};

    if (cleanHash && st[cleanHash] && hasCuratedMetadata(st[cleanHash]) && !hasDistinctFolderOrigin(cand, st[cleanHash])) {
      return { record: st[cleanHash], reason: 'active_hash', matchedHash: cleanHash };
    }
    if (cleanHash && base[cleanHash] && hasCuratedMetadata(base[cleanHash]) && !hasDistinctFolderOrigin(cand, base[cleanHash])) {
      return { record: base[cleanHash], reason: 'base_hash', matchedHash: cleanHash };
    }
    if (cleanHash && vault[cleanHash] && hasCuratedMetadata(vault[cleanHash]) && !hasDistinctFolderOrigin(cand, vault[cleanHash])) {
      return { record: vault[cleanHash], reason: 'vault_hash', matchedHash: cleanHash };
    }
    if (cleanHash && st[cleanHash] && !hasDistinctFolderOrigin(cand, st[cleanHash])) {
      return { record: st[cleanHash], reason: 'active_hash', matchedHash: cleanHash };
    }
    if (cleanHash && base[cleanHash] && !hasDistinctFolderOrigin(cand, base[cleanHash])) {
      return { record: base[cleanHash], reason: 'base_hash', matchedHash: cleanHash };
    }
    if (cleanHash && vault[cleanHash] && !hasDistinctFolderOrigin(cand, vault[cleanHash])) {
      return { record: vault[cleanHash], reason: 'vault_hash', matchedHash: cleanHash };
    }

    var candRel = normRelKey(cand.relative_path);
    if (candRel) {
      var relSources = [st, base, vault];
      for (var s = 0; s < relSources.length; s += 1) {
        var srcMap = relSources[s];
        var keys = Object.keys(srcMap);
        for (var j = 0; j < keys.length; j += 1) {
          var hk = keys[j];
          var r = srcMap[hk];
          if (!r || !hasCuratedMetadata(r)) continue;
          if (hasDistinctFolderOrigin(cand, r)) continue;
          if (normRelKey(r.relative_path) === candRel) {
            return { record: r, reason: 'relative_path', matchedHash: String(r.file_hash || hk).toLowerCase() };
          }
        }
      }
    }

    var candFn = normalizeFilenameKey(cand.filename);
    if (candFn) {
      var seenByHash = {};
      var fnMatches = [];
      [st, base, vault].forEach(function (srcMap) {
        Object.keys(srcMap).forEach(function (hk) {
          var r = srcMap[hk];
          if (!r || !hasCuratedMetadata(r)) return;
          if (hasDistinctFolderOrigin(cand, r)) return;
          var rHash = String(r.file_hash || hk).trim().toLowerCase();
          if (normalizeFilenameKey(r.filename) === candFn && !seenByHash[rHash]) {
            seenByHash[rHash] = true;
            fnMatches.push({ hash: rHash, record: r });
          }
        });
      });
      if (fnMatches.length === 1) {
        return { record: fnMatches[0].record, reason: 'filename', matchedHash: fnMatches[0].hash };
      }
    }

    return null;
  }

  function classifyDiscoveredFile(fileMeta, stateMap, baseRecords, vaultMap) {
    var meta = fileMeta || {};
    var rawRel = String(meta.relative_path || meta.relPath || meta.filename || meta.name || '').trim();
    var filename = String(meta.filename || meta.name || rawRel.split(/[\\/]/).pop() || '').trim();
    var fastId = computeFastFileId(meta, rawRel || filename);
    var uncPath = buildUncPath(meta.uncBase || '', rawRel || filename);
    var relKey = normRelKey(rawRel || filename);
    var st = stateMap || {};

    var activeRec = st[fastId] || null;
    var matchReason = activeRec ? 'fast_id' : '';
    if (!activeRec && relKey) {
      var stKeys = Object.keys(st);
      for (var i = 0; i < stKeys.length; i += 1) {
        var candidateRec = st[stKeys[i]];
        if (!candidateRec) continue;
        if (normRelKey(candidateRec.relative_path) === relKey) {
          activeRec = candidateRec;
          matchReason = 'relative_path';
          break;
        }
      }
    }

    if (activeRec) {
      var activeRelKey = normRelKey(activeRec.relative_path);
      if (matchReason === 'fast_id' && relKey && activeRelKey && activeRelKey !== relKey) {
        return {
          fastId: fastId,
          status: 'path_updated',
          matchedHash: String(activeRec.file_hash || fastId).toLowerCase(),
          existingRecord: activeRec,
          uncPath: uncPath,
          locationAccounted: false,
          metadataAccounted: hasCuratedMetadata(activeRec),
          matchReason: matchReason
        };
      }
      var isVer = activeRec.status === 'verified';
      return {
        fastId: fastId,
        status: isVer ? 'accounted_verified' : 'accounted_needs',
        matchedHash: String(activeRec.file_hash || fastId).toLowerCase(),
        existingRecord: activeRec,
        uncPath: uncPath,
        locationAccounted: true,
        metadataAccounted: isVer,
        matchReason: matchReason
      };
    }

    var vHit = findExistingMetadataMatch(
      { file_hash: fastId, filename: filename, relative_path: rawRel || filename },
      st,
      baseRecords,
      vaultMap
    );
    if (vHit && vHit.record && hasCuratedMetadata(vHit.record)) {
      return {
        fastId: fastId,
        status: 'metadata_retained',
        matchedHash: vHit.matchedHash || String(vHit.record.file_hash || fastId).toLowerCase(),
        existingRecord: vHit.record,
        uncPath: uncPath,
        locationAccounted: Boolean(relKey && normRelKey(vHit.record.relative_path) === relKey),
        metadataAccounted: true,
        matchReason: vHit.reason || 'vault'
      };
    }

    return {
      fastId: fastId,
      status: 'new',
      matchedHash: '',
      existingRecord: null,
      uncPath: uncPath,
      locationAccounted: false,
      metadataAccounted: false,
      matchReason: ''
    };
  }

  function findExistingRecordMatch(candidate, recordMap) {
    var cand = candidate || {};
    var map = recordMap || {};
    var cleanHash = String(cand.file_hash || '').trim().toLowerCase();
    if (cleanHash) {
      if (map[cleanHash] && !hasDistinctFolderOrigin(cand, map[cleanHash])) {
        return { record: map[cleanHash], hash: cleanHash, reason: 'hash' };
      }
      var allKeysH = Object.keys(map);
      for (var i = 0; i < allKeysH.length; i += 1) {
        var rH = map[allKeysH[i]];
        if (rH && String(rH.file_hash || '').trim().toLowerCase() === cleanHash && !hasDistinctFolderOrigin(cand, rH)) {
          return { record: rH, hash: allKeysH[i], reason: 'hash' };
        }
      }
    }

    var candRel = normRelKey(cand.relative_path || cand.relPath);
    var candUnc = normPathKey(cand.unc_path);
    var keys = Object.keys(map);
    var relMatch = null;
    var uncMatch = null;

    function scoreRecordForMatch(rec) {
      if (!rec) return 0;
      var score = 0;
      if (rec.status === 'verified') score += 100;
      if (hasCuratedMetadata(rec)) score += 40;
      if (flattenExtractedText(rec.extracted_text).length > 0) score += 10;
      return score;
    }

    for (var j = 0; j < keys.length; j += 1) {
      var k = keys[j];
      var r = map[k];
      if (!r || typeof r !== 'object') continue;
      if (hasDistinctFolderOrigin(cand, r)) continue;
      if (candRel) {
        var rRel = normRelKey(r.relative_path);
        if (rRel && rRel === candRel) {
          if (!relMatch || scoreRecordForMatch(r) > scoreRecordForMatch(relMatch.record)) {
            relMatch = { record: r, hash: k, reason: 'relative_path' };
          }
          continue;
        }
      }
      if (candUnc && candUnc.indexOf('\\') !== -1) {
        var rUnc = normPathKey(r.unc_path);
        var rRelCheck = normRelKey(r.relative_path);
        if (rUnc && rUnc === candUnc && (!candRel || !rRelCheck || candRel === rRelCheck)) {
          if (!uncMatch || scoreRecordForMatch(r) > scoreRecordForMatch(uncMatch.record)) {
            uncMatch = { record: r, hash: k, reason: 'unc_path' };
          }
        }
      }
    }

    if (relMatch) return relMatch;
    if (uncMatch) return uncMatch;

    if (candRel) {
      var candFn = normalizeFilenameKey(cand.filename || candRel);
      var suffixMatches = [];
      for (var m = 0; m < keys.length; m += 1) {
        var mk = keys[m];
        var mr = map[mk];
        if (!mr || typeof mr !== 'object') continue;
        if (hasDistinctFolderOrigin(cand, mr)) continue;
        var mrRel = normRelKey(mr.relative_path);
        if (!mrRel) continue;
        if (candFn && normalizeFilenameKey(mr.filename || mrRel) !== candFn) continue;
        if (isRelativePathSuffix(candRel, mrRel) || isRelativePathSuffix(mrRel, candRel)) {
          suffixMatches.push({ record: mr, hash: mk, reason: 'relative_path_suffix' });
        }
      }
      if (suffixMatches.length === 1) {
        return suffixMatches[0];
      }
    }

    return null;
  }

  function deduplicateRecordMap(recordMap, baseRecordsMap) {
    var src = recordMap || {};
    var base = baseRecordsMap || {};
    var groups = {};
    var groupOrder = [];
    var entries = Object.keys(src);

    function pathDepth(relStr) {
      var rk = normRelKey(relStr);
      return rk ? rk.split('/').filter(Boolean).length : 0;
    }

    for (var i = 0; i < entries.length; i += 1) {
      var rawKey = entries[i];
      var rawRec = src[rawKey];
      if (!rawRec || typeof rawRec !== 'object') continue;
      var norm = normalizeRecord(rawRec, rawKey);
      var keyHash = String(norm.file_hash || rawKey || '').trim().toLowerCase();
      if (!keyHash) continue;
      norm.file_hash = keyHash;

      var relK = normRelKey(norm.relative_path);
      var uncK = normPathKey(norm.unc_path);
      var groupKey = relK
        ? ('rel:' + relK)
        : ((uncK && uncK.indexOf('\\') !== -1) ? ('unc:' + uncK) : ('hash:' + keyHash));

      if (!groups[groupKey]) {
        groups[groupKey] = [];
        groupOrder.push(groupKey);
      }
      groups[groupKey].push({ key: rawKey, hash: keyHash, rec: norm, depth: pathDepth(norm.relative_path) });
    }

    function keeperPriority(item, includeDepth) {
      var inBase = Boolean(base[item.hash]) ? 100000 : 0;
      var verified = item.rec.status === 'verified' ? 40000 : 0;
      var curated = hasCuratedMetadata(item.rec) ? 10000 : 0;
      var depthScore = includeDepth ? (Math.min(20, item.depth || 0) * 200) : 0;
      var textLen = Math.min(99, flattenExtractedText(item.rec.extracted_text).length);
      return inBase + verified + curated + depthScore + textLen;
    }

    var pass1 = {};
    var pass1Order = [];
    var removedHashes = [];
    var mergedInto = {};

    groupOrder.forEach(function (gk) {
      var list = groups[gk];
      if (!list || !list.length) return;
      var subBuckets = [];
      list.forEach(function (it) {
        var targetBucket = null;
        for (var bi = 0; bi < subBuckets.length; bi += 1) {
          var bList = subBuckets[bi];
          var incompatible = bList.some(function (existingIt) {
            return hasDistinctFolderOrigin(it.rec, existingIt.rec);
          });
          if (!incompatible) {
            targetBucket = bList;
            break;
          }
        }
        if (targetBucket) targetBucket.push(it);
        else subBuckets.push([it]);
      });

      subBuckets.forEach(function (subList) {
        if (subList.length === 1) {
          pass1[subList[0].hash] = subList[0];
          pass1Order.push(subList[0].hash);
          return;
        }

        var sortedForKeeper = subList.slice().sort(function (a, b) {
          var diff = keeperPriority(b, false) - keeperPriority(a, false);
          if (diff !== 0) return diff;
          return String(b.rec.modified_date || '').localeCompare(String(a.rec.modified_date || ''));
        });
        var keeperHash = sortedForKeeper[0].hash;
        var accRec = sortedForKeeper[0].rec;

        for (var m = 1; m < sortedForKeeper.length; m += 1) {
          var other = sortedForKeeper[m];
          accRec = mergePreservingMetadata(accRec, Object.assign({}, other.rec, { file_hash: keeperHash })).record;
          if (other.hash !== keeperHash) {
            removedHashes.push(other.hash);
            mergedInto[other.hash] = keeperHash;
          }
        }
        accRec.file_hash = keeperHash;
        var normAcc = normalizeRecord(accRec, keeperHash);
        pass1[keeperHash] = { key: keeperHash, hash: keeperHash, rec: normAcc, depth: pathDepth(normAcc.relative_path) };
        pass1Order.push(keeperHash);
      });
    });

    // Pass 2: Collapse unambiguous path-suffix duplicates (e.g. Deck.pptx vs FA/Deck.pptx vs Root/FA/Deck.pptx)
    var byFilename = {};
    pass1Order.forEach(function (h) {
      var item = pass1[h];
      if (!item || !item.rec) return;
      var fn = normalizeFilenameKey(item.rec.filename || item.rec.relative_path);
      if (!fn) return;
      if (!byFilename[fn]) byFilename[fn] = [];
      byFilename[fn].push(item);
    });

    var suffixParent = {};
    Object.keys(byFilename).forEach(function (fn) {
      var bucket = byFilename[fn];
      if (!bucket || bucket.length < 2) return;
      bucket.sort(function (a, b) { return a.depth - b.depth; });
      for (var bi = 0; bi < bucket.length; bi += 1) {
        var curItem = bucket[bi];
        var curRel = normRelKey(curItem.rec.relative_path);
        if (!curRel) continue;
        var deeper = [];
        for (var bj = 0; bj < bucket.length; bj += 1) {
          if (bi === bj) continue;
          var candItem = bucket[bj];
          if (hasDistinctFolderOrigin(curItem.rec, candItem.rec)) continue;
          if (isRelativePathSuffix(curRel, candItem.rec.relative_path)) {
            deeper.push(candItem);
          }
        }
        if (!deeper.length) continue;
        var maximalTargets = deeper.filter(function (dItem) {
          return !deeper.some(function (otherD) {
            return otherD.hash !== dItem.hash && isRelativePathSuffix(dItem.rec.relative_path, otherD.rec.relative_path);
          });
        });
        if (maximalTargets.length === 1) {
          suffixParent[curItem.hash] = maximalTargets[0].hash;
        } else if (maximalTargets.length > 1 && curItem.rec.modified_date) {
          var dateMatches = maximalTargets.filter(function (dItem) {
            return dItem.rec.modified_date && dItem.rec.modified_date === curItem.rec.modified_date;
          });
          if (dateMatches.length === 1) {
            suffixParent[curItem.hash] = dateMatches[0].hash;
          }
        }
      }
    });

    function resolveClusterRoot(h) {
      var cur = h;
      var guard = 0;
      while (suffixParent[cur] && guard < 32) {
        cur = suffixParent[cur];
        guard += 1;
      }
      return cur;
    }

    var clusters = {};
    var clusterOrder = [];
    pass1Order.forEach(function (h) {
      var rootHash = resolveClusterRoot(h);
      if (!clusters[rootHash]) {
        clusters[rootHash] = [];
        clusterOrder.push(rootHash);
      }
      clusters[rootHash].push(pass1[h]);
    });

    var deduped = {};
    clusterOrder.forEach(function (ck) {
      var list = clusters[ck];
      if (!list || !list.length) return;
      if (list.length === 1) {
        deduped[list[0].hash] = list[0].rec;
        return;
      }

      var sortedForKeeper = list.slice().sort(function (a, b) {
        var diff = keeperPriority(b, true) - keeperPriority(a, true);
        if (diff !== 0) return diff;
        return String(b.rec.modified_date || '').localeCompare(String(a.rec.modified_date || ''));
      });
      var keeperHash = sortedForKeeper[0].hash;
      var accRec = sortedForKeeper[0].rec;

      var sortedByDepth = list.slice().sort(function (a, b) {
        if (b.depth !== a.depth) return b.depth - a.depth;
        return String(b.rec.modified_date || '').localeCompare(String(a.rec.modified_date || ''));
      });
      var deepestItem = sortedByDepth[0];

      for (var k = 1; k < sortedForKeeper.length; k += 1) {
        var otherItem = sortedForKeeper[k];
        accRec = mergePreservingMetadata(accRec, Object.assign({}, otherItem.rec, { file_hash: keeperHash })).record;
        if (otherItem.hash !== keeperHash) {
          removedHashes.push(otherItem.hash);
          mergedInto[otherItem.hash] = keeperHash;
        }
      }

      var keeperBaseRec = base[keeperHash];
      var keeperBaseHasSubdir = keeperBaseRec && normRelKey(keeperBaseRec.relative_path).indexOf('/') !== -1;
      if (!keeperBaseHasSubdir && deepestItem && deepestItem.rec && deepestItem.rec.relative_path) {
        accRec.relative_path = deepestItem.rec.relative_path;
        if (deepestItem.rec.unc_path) {
          accRec.unc_path = deepestItem.rec.unc_path;
        }
      }
      accRec.file_hash = keeperHash;
      deduped[keeperHash] = normalizeRecord(accRec, keeperHash);
    });

    // Ensure transitive mergedInto pointers resolve directly to final keeper hashes
    Object.keys(mergedInto).forEach(function (dupH) {
      var target = mergedInto[dupH];
      var guard = 0;
      while (mergedInto[target] && mergedInto[target] !== target && guard < 32) {
        target = mergedInto[target];
        guard += 1;
      }
      mergedInto[dupH] = target;
    });

    return {
      records: deduped,
      removedHashes: removedHashes,
      mergedInto: mergedInto,
      removedCount: removedHashes.length
    };
  }

  function buildCatalogBackupPayload(stateMap, options) {
    var opts = options || {};
    var recordsOut = {};
    var verifiedCount = 0;
    var list = Array.isArray(stateMap)
      ? stateMap
      : Object.keys(stateMap || {}).map(function (k) { return stateMap[k]; });
    list.forEach(function (item) {
      if (!item || typeof item !== 'object') return;
      var norm = normalizeRecord(item, item.file_hash);
      if (!norm.file_hash) return;
      recordsOut[norm.file_hash] = norm;
      if (norm.status === 'verified') verifiedCount += 1;
    });

    var vaultOut = {};
    Object.keys(opts.metadataVault || {}).forEach(function (k) {
      var v = opts.metadataVault[k];
      if (!v || typeof v !== 'object') return;
      var normV = normalizeRecord(v, k);
      if (normV.file_hash) vaultOut[normV.file_hash] = normV;
    });
    Object.keys(recordsOut).forEach(function (h) {
      if (hasCuratedMetadata(recordsOut[h])) {
        vaultOut[h] = vaultOut[h]
          ? mergePreservingMetadata(vaultOut[h], recordsOut[h]).record
          : recordsOut[h];
      }
    });

    var delArchiveOut = {};
    Object.keys(opts.deletedArchive || {}).forEach(function (k) {
      var ent = opts.deletedArchive[k];
      if (!ent || typeof ent !== 'object') return;
      var recObj = ent.record ? normalizeRecord(ent.record, k) : normalizeRecord(ent, k);
      if (!recObj.file_hash) return;
      delArchiveOut[recObj.file_hash] = {
        record: recObj,
        deleted_at: String(ent.deleted_at || ''),
        is_base: Boolean(ent.is_base)
      };
    });

    var recordCount = Object.keys(recordsOut).length;
    return {
      backup_type: 'dla_lessons_learned_backup',
      schema_version: '2.0',
      exported_at: String(opts.exportedAt || new Date().toISOString()),
      base_unc_path: String(opts.baseUncPath || '').trim(),
      record_count: recordCount,
      verified_count: verifiedCount,
      records: recordsOut,
      metadata_vault: vaultOut,
      deleted_archive: delArchiveOut
    };
  }

  function buildPortableCatalogJs(stateMap, options) {
    var opts = options || {};
    var exportedAt = String(opts.exportedAt || opts.generatedAt || new Date().toISOString());
    var recMap = {};
    var list = Array.isArray(stateMap)
      ? stateMap
      : Object.keys(stateMap || {}).map(function (k) { return stateMap[k]; });
    list.forEach(function (item) {
      if (!item || typeof item !== 'object') return;
      var norm = normalizeRecord(item, item.file_hash);
      if (norm.file_hash) recMap[norm.file_hash] = norm;
    });
    var catalogObj = {
      schema_version: String(opts.schema_version || opts.schemaVersion || '1.0'),
      generated_at: exportedAt,
      base_unc_path: String(opts.baseUncPath || opts.base_unc_path || '').trim()
    };
    if (opts.stats && typeof opts.stats === 'object') {
      catalogObj.stats = opts.stats;
    }
    var rawTombs = opts.deleted_tombstones || opts.deletedTombstones;
    if (rawTombs && typeof rawTombs === 'object') {
      catalogObj.deleted_tombstones = normalizeTombstonesMap(rawTombs);
    }
    var rawLinked = opts.linked_folders || opts.linkedFolders;
    if (Array.isArray(rawLinked)) {
      catalogObj.linked_folders = normalizeLinkedFolders(rawLinked);
    }
    catalogObj.records = recMap;
    var safeJson = JSON.stringify(catalogObj, null, 2)
      .replace(/<\//g, '<\\/')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
    return '/* Exported from Lessons Learned Knowledge Base on ' + exportedAt + ' */\nwindow.LESSONS_CATALOG = ' + safeJson + ';\n';
  }

  function parseCatalogBackupPayload(rawText) {
    var txt = String(rawText || '').replace(/^\uFEFF/, '').trim();
    if (!txt) {
      throw new Error('Select or paste a valid backup JSON or lessons_catalog.js file.');
    }

    var body = txt;
    // Strip JS comments and window.LESSONS_CATALOG = ... wrapper without eval()
    if (!/^[\[{]/.test(body)) {
      body = body
        .replace(/^\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/[^\r\n]*[\r\n]+\s*)*/g, '')
        .replace(/^(?:window|globalThis|self)\.LESSONS_CATALOG\s*=\s*/i, '')
        .replace(/;\s*(?:\/\/[^\r\n]*|\/\*[\s\S]*?\*\/\s*)?$/g, '')
        .trim();
    }

    var parsed;
    try {
      parsed = JSON.parse(body);
    } catch (_err) {
      throw new Error('Could not parse backup file as JSON or portable lessons_catalog.js.');
    }

    var records = {};
    var vault = {};
    var deletedArchive = {};
    var baseUncPath = '';
    var backupType = 'catalog';

    function ingestRec(raw, fallbackHash) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
      var norm = normalizeRecord(raw, fallbackHash);
      if (norm.file_hash) records[norm.file_hash] = norm;
    }

    if (Array.isArray(parsed)) {
      parsed.forEach(function (item) { ingestRec(item, ''); });
    } else if (parsed && typeof parsed === 'object') {
      baseUncPath = String(parsed.base_unc_path || '').trim();
      backupType = String(parsed.backup_type || (parsed.metadata_vault ? 'dla_lessons_learned_backup' : 'catalog'));
      if (parsed.records && typeof parsed.records === 'object') {
        if (Array.isArray(parsed.records)) {
          parsed.records.forEach(function (item) { ingestRec(item, ''); });
        } else {
          Object.keys(parsed.records).forEach(function (k) { ingestRec(parsed.records[k], k); });
        }
      } else if (parsed.file_hash) {
        ingestRec(parsed, parsed.file_hash);
      }

      if (parsed.metadata_vault && typeof parsed.metadata_vault === 'object' && !Array.isArray(parsed.metadata_vault)) {
        Object.keys(parsed.metadata_vault).forEach(function (k) {
          var normV = normalizeRecord(parsed.metadata_vault[k], k);
          if (normV.file_hash) vault[normV.file_hash] = normV;
        });
      }

      if (parsed.deleted_archive && typeof parsed.deleted_archive === 'object' && !Array.isArray(parsed.deleted_archive)) {
        Object.keys(parsed.deleted_archive).forEach(function (k) {
          var ent = parsed.deleted_archive[k];
          if (!ent || typeof ent !== 'object') return;
          var recObj = ent.record ? normalizeRecord(ent.record, k) : normalizeRecord(ent, k);
          if (recObj.file_hash) {
            deletedArchive[recObj.file_hash] = {
              record: recObj,
              deleted_at: String(ent.deleted_at || ''),
              is_base: Boolean(ent.is_base)
            };
          }
        });
      }

      var deletedTombstones = {};
      if (parsed.deleted_tombstones && typeof parsed.deleted_tombstones === 'object' && !Array.isArray(parsed.deleted_tombstones)) {
        Object.keys(parsed.deleted_tombstones).forEach(function (k) {
          var t = parsed.deleted_tombstones[k];
          if (!t || typeof t !== 'object') return;
          var th = String(t.file_hash || k || '').trim().toLowerCase();
          if (!th) return;
          deletedTombstones[th] = {
            file_hash: th,
            relative_path: String(t.relative_path || '').trim(),
            filename: String(t.filename || '').trim(),
            title: String(t.title || '').trim(),
            deleted_at: String(t.deleted_at || '').trim()
          };
        });
      }
    } else {
      throw new Error('Unsupported backup payload format.');
    }

    if (!Object.keys(records).length && !Object.keys(vault).length && !Object.keys(deletedArchive).length) {
      throw new Error('No lesson records found in the selected backup file.');
    }

    return {
      backup_type: backupType,
      base_unc_path: baseUncPath,
      records: records,
      metadata_vault: vault,
      deleted_archive: deletedArchive,
      deleted_tombstones: deletedTombstones || {}
    };
  }

  function extractTimestampFromFilename(filename) {
    var m = /(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z/.exec(String(filename || ''));
    if (!m) return '';
    return m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':' + m[6] + 'Z';
  }

  function extractSharedFolderEntriesFromFileList(files) {
    var arr = Array.prototype.slice.call(files || []);
    var candidates = [];
    arr.forEach(function (f) {
      if (!f || !f.name || f.name.charAt(0) === '.' || f.name.indexOf('~$') === 0) return;
      var rawRel = String(f.webkitRelativePath || f.name).replace(/\\/g, '/').replace(/^[a-zA-Z]:\/+/, '').replace(/^\/+/, '');
      var segs = rawRel.split('/').filter(Boolean);
      if (!segs.length) return;
      candidates.push({ file: f, segs: segs });
    });

    if (!candidates.length) {
      return {
        folderName: '',
        presentations: [],
        catalogFiles: [],
        contributionFiles: []
      };
    }

    var canStripRoot = candidates.every(function (c) { return c.segs.length >= 2; })
      && candidates.every(function (c) { return c.segs[0] === candidates[0].segs[0]; });
    var folderName = canStripRoot ? candidates[0].segs[0] : '';

    var presentations = [];
    var catalogFiles = [];
    var contributionFiles = [];

    candidates.forEach(function (c) {
      var relSegs = canStripRoot ? c.segs.slice(1) : c.segs;
      if (!relSegs.length) return;
      var relPath = relSegs.join('/');
      var relLow = relPath.toLowerCase();

      if (relSegs.length === 2 && relSegs[0].toLowerCase() === '_contributions' && /\.json$/i.test(relSegs[1]) && !isIgnoredSegment(relSegs[1])) {
        contributionFiles.push({
          relPath: relPath,
          filename: c.file.name,
          file: c.file
        });
        return;
      }

      var catPriority = 0;
      if (relLow === 'lessons_catalog.json') catPriority = 1;
      else if (relLow === 'lessons_catalog.js') catPriority = 2;
      else if (relLow === 'data/lessons_catalog_ai.json') catPriority = 3;
      else if (relLow === 'data/lessons_catalog.js') catPriority = 4;

      if (catPriority > 0) {
        catalogFiles.push({
          relPath: relPath,
          priority: catPriority,
          file: c.file
        });
        return;
      }

      if (relSegs.slice(0, -1).some(isIgnoredSegment)) return;
      if (SUPPORTED_EXT_RE.test(c.file.name)) {
        presentations.push({
          relPath: relPath,
          file: c.file
        });
      }
    });

    catalogFiles.sort(function (a, b) { return a.priority - b.priority; });
    contributionFiles.sort(function (a, b) { return a.relPath.localeCompare(b.relPath); });

    return {
      folderName: folderName,
      presentations: presentations,
      catalogFiles: catalogFiles,
      contributionFiles: contributionFiles
    };
  }

  function parseSharedCatalogPayload(rawText) {
    var txt = String(rawText || '').replace(/^\uFEFF/, '').trim();
    if (!txt) {
      return { ok: false, error: 'Empty shared catalog file.' };
    }

    var body = txt;
    if (!/^[\[{]/.test(body)) {
      body = body
        .replace(/^\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/[^\r\n]*[\r\n]+\s*)*/g, '')
        .replace(/^(?:window|globalThis|self)\.LESSONS_CATALOG\s*=\s*/i, '')
        .replace(/;\s*(?:\/\/[^\r\n]*|\/\*[\s\S]*?\*\/\s*)?$/g, '')
        .trim();
    }

    var parsed;
    try {
      parsed = JSON.parse(body);
    } catch (_err) {
      return { ok: false, error: 'Could not parse shared catalog JSON.' };
    }

    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Unsupported shared catalog format.' };
    }
    if (Array.isArray(parsed)) {
      parsed = { records: parsed };
    }

    var records = {};
    function ingest(raw, fallbackHash) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
      var norm = normalizeRecord(raw, fallbackHash);
      if (norm.file_hash) records[norm.file_hash] = norm;
    }

    if (parsed.records && typeof parsed.records === 'object') {
      if (Array.isArray(parsed.records)) {
        parsed.records.forEach(function (item) { ingest(item, ''); });
      } else {
        Object.keys(parsed.records).forEach(function (k) { ingest(parsed.records[k], k); });
      }
    } else if (parsed.file_hash) {
      ingest(parsed, parsed.file_hash);
    }

    var tombstones = {};
    function ingestTombstone(t, fallbackHash) {
      if (!t || typeof t !== 'object') return;
      var th = String(t.file_hash || fallbackHash || '').trim().toLowerCase();
      var tRel = String(t.relative_path || '').trim();
      if (!th && tRel) th = fnv128Hex('tomb|' + normRelKey(tRel));
      if (!th) return;
      tombstones[th] = {
        file_hash: th,
        relative_path: tRel,
        filename: String(t.filename || '').trim(),
        title: String(t.title || '').trim(),
        deleted_at: String(t.deleted_at || '').trim()
      };
    }

    if (parsed.deleted_tombstones && typeof parsed.deleted_tombstones === 'object') {
      if (Array.isArray(parsed.deleted_tombstones)) {
        parsed.deleted_tombstones.forEach(function (t) { ingestTombstone(t, ''); });
      } else {
        Object.keys(parsed.deleted_tombstones).forEach(function (k) { ingestTombstone(parsed.deleted_tombstones[k], k); });
      }
    }

    return {
      ok: true,
      sync_format: String(parsed.sync_format || '').trim(),
      generated_at: String(parsed.generated_at || parsed.exported_at || '').trim(),
      folder_name: String(parsed.folder_name || '').trim(),
      base_unc_path: String(parsed.base_unc_path || '').trim(),
      records: records,
      deleted_tombstones: tombstones
    };
  }

  function parseSharedContributionFile(rawText, meta) {
    var m = meta || {};
    var filename = String(m.filename || '').trim();
    var txt = String(rawText || '').replace(/^\uFEFF/, '').trim();
    if (!txt) {
      return { ok: false, filename: filename, timestamp: '', ops: [], error: 'Empty contribution file.' };
    }

    var parsed;
    try {
      parsed = JSON.parse(txt);
    } catch (_err) {
      return { ok: false, filename: filename, timestamp: '', ops: [], error: 'Malformed JSON in contribution file.' };
    }

    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, filename: filename, timestamp: '', ops: [], error: 'Contribution root is not an object or array.' };
    }

    var baseTs = String(
      (!Array.isArray(parsed) && (parsed.submitted_at || parsed.deleted_at || parsed.updated_at)) ||
      m.lastModifiedIso ||
      extractTimestampFromFilename(filename) ||
      ''
    ).trim();

    var ops = [];

    function collectProvidedFields(rawObj) {
      var pf = {};
      if (!rawObj || typeof rawObj !== 'object') return pf;
      Object.keys(rawObj).forEach(function (k) {
        pf[k] = true;
      });
      return pf;
    }

    function pushDeleteOp(item, fallbackTs) {
      if (!item || typeof item !== 'object') return;
      var h = String(item.file_hash || '').trim().toLowerCase();
      var rel = String(item.relative_path || '').trim();
      var fn = String(item.filename || '').trim();
      if (!h && !rel && !fn) return;
      ops.push({
        type: 'delete',
        timestamp: String(item.deleted_at || item.submitted_at || fallbackTs || '').trim(),
        file_hash: h,
        relative_path: rel,
        filename: fn,
        title: String(item.title || fn || h.slice(0, 8)).trim()
      });
    }

    function pushRecordOp(opType, rawObj, fallbackHash, fallbackTs) {
      if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) return;
      var h = String(rawObj.file_hash || fallbackHash || '').trim().toLowerCase();
      var rel = String(rawObj.relative_path || '').trim();
      var fn = String(rawObj.filename || '').trim();
      if (!h && !rel && !fn) return;
      var ts = String(rawObj.updated_at || rawObj.submitted_at || fallbackTs || '').trim();
      var norm = normalizeRecord(Object.assign({}, rawObj, { updated_at: ts }), h || fallbackHash);
      if (!norm.file_hash && (rel || fn)) {
        norm.file_hash = fnv128Hex('contrib|' + normRelKey(rel || fn));
      }
      if (!norm.file_hash) return;
      ops.push({
        type: opType,
        timestamp: ts,
        record: norm,
        providedFields: collectProvidedFields(rawObj)
      });
    }

    if (Array.isArray(parsed)) {
      parsed.forEach(function (entry) {
        if (!entry || typeof entry !== 'object') return;
        if (entry.action === 'delete') {
          if (Array.isArray(entry.deleted)) entry.deleted.forEach(function (d) { pushDeleteOp(d, baseTs); });
          else pushDeleteOp(entry, baseTs);
        } else {
          pushRecordOp(entry.action === 'restore' ? 'restore' : 'upsert', entry, '', baseTs);
        }
      });
    } else if (parsed.action === 'delete') {
      if (Array.isArray(parsed.deleted)) {
        parsed.deleted.forEach(function (d) { pushDeleteOp(d, baseTs); });
      } else {
        pushDeleteOp(parsed, baseTs);
      }
    } else if (parsed.action === 'restore') {
      if (parsed.records && typeof parsed.records === 'object') {
        if (Array.isArray(parsed.records)) {
          parsed.records.forEach(function (item) { pushRecordOp('restore', item, '', baseTs); });
        } else {
          Object.keys(parsed.records).forEach(function (k) { pushRecordOp('restore', parsed.records[k], k, baseTs); });
        }
      } else {
        pushRecordOp('restore', parsed, parsed.file_hash, baseTs);
      }
    } else if (parsed.records && typeof parsed.records === 'object') {
      if (Array.isArray(parsed.records)) {
        parsed.records.forEach(function (item) { pushRecordOp('upsert', item, '', baseTs); });
      } else {
        Object.keys(parsed.records).forEach(function (k) { pushRecordOp('upsert', parsed.records[k], k, baseTs); });
      }
    } else {
      pushRecordOp('upsert', parsed, parsed.file_hash, baseTs);
    }

    return {
      ok: true,
      filename: filename,
      timestamp: baseTs,
      ops: ops
    };
  }

  function buildDeleteContributionPayload(recordsList, dateObj) {
    var d = dateObj instanceof Date ? dateObj : new Date();
    var iso = d.toISOString();
    var list = Array.isArray(recordsList) ? recordsList : [recordsList];
    var deleted = [];
    list.forEach(function (r) {
      if (!r || typeof r !== 'object') return;
      var norm = normalizeRecord(r, r.file_hash);
      if (!norm.file_hash && !norm.relative_path && !norm.filename) return;
      deleted.push({
        file_hash: norm.file_hash,
        relative_path: norm.relative_path,
        filename: norm.filename,
        title: norm.title,
        deleted_at: iso
      });
    });
    return {
      schema_version: '1.0',
      action: 'delete',
      submitted_at: iso,
      deleted_at: iso,
      deleted: deleted
    };
  }

  function buildRestoreContributionPayload(recordsList, dateObj) {
    var d = dateObj instanceof Date ? dateObj : new Date();
    var iso = d.toISOString();
    var list = Array.isArray(recordsList) ? recordsList : [recordsList];
    var recMap = {};
    list.forEach(function (r) {
      if (!r || typeof r !== 'object') return;
      var norm = normalizeRecord(Object.assign({}, r, { updated_at: iso }), r.file_hash);
      if (norm.file_hash) recMap[norm.file_hash] = norm;
    });
    return {
      schema_version: '1.0',
      action: 'restore',
      submitted_at: iso,
      records: recMap
    };
  }

  function buildSharedCatalogJsonPayload(stateMap, options) {
    var opts = options || {};
    var exportedAt = String(opts.generatedAt || opts.exportedAt || new Date().toISOString());
    var rawMap = {};
    var list = Array.isArray(stateMap)
      ? stateMap
      : Object.keys(stateMap || {}).map(function (k) { return stateMap[k]; });
    list.forEach(function (item) {
      if (!item || typeof item !== 'object') return;
      var norm = normalizeRecord(item, item.file_hash);
      if (norm.file_hash) rawMap[norm.file_hash] = norm;
    });
    var deduped = deduplicateRecordMap(rawMap, {}).records;
    var keys = Object.keys(deduped).sort();
    var recordsOut = {};
    var verifiedCount = 0;
    var needsCount = 0;
    keys.forEach(function (h) {
      var rec = deduped[h];
      recordsOut[h] = rec;
      if (rec.status === 'verified') verifiedCount += 1;
      else needsCount += 1;
    });

    var tombstonesOut = {};
    Object.keys(opts.tombstones || {}).sort().forEach(function (th) {
      var t = opts.tombstones[th];
      if (!t || typeof t !== 'object') return;
      var cleanTh = String(t.file_hash || th || '').trim().toLowerCase();
      if (!cleanTh) return;
      tombstonesOut[cleanTh] = {
        file_hash: cleanTh,
        relative_path: String(t.relative_path || '').trim(),
        filename: String(t.filename || '').trim(),
        title: String(t.title || '').trim(),
        source_folder: String(t.source_folder || '').trim(),
        deleted_at: String(t.deleted_at || '').trim()
      };
    });

    return {
      schema_version: '2.0',
      sync_format: 'dla_shared_folder_catalog',
      generated_at: exportedAt,
      folder_name: String(opts.folderName || '').trim(),
      base_unc_path: String(opts.baseUncPath || '').trim(),
      stats: {
        total: keys.length,
        verified: verifiedCount,
        needs_metadata: needsCount
      },
      deleted_tombstones: tombstonesOut,
      records: recordsOut
    };
  }

  function isRecordSuppressedByTombstone(candidate, tombstonesMap) {
    if (!candidate || !tombstonesMap || typeof tombstonesMap !== 'object') return null;
    var candHash = String(candidate.file_hash || '').trim().toLowerCase();
    var candRel = normRelKey(candidate.relative_path);
    var candUpdated = String(candidate.updated_at || '').trim();
    var hit = null;

    if (candHash && tombstonesMap[candHash] && !hasDistinctFolderOrigin(candidate, tombstonesMap[candHash])) {
      hit = tombstonesMap[candHash];
    } else if (candRel) {
      var tKeys = Object.keys(tombstonesMap);
      for (var i = 0; i < tKeys.length; i += 1) {
        var t = tombstonesMap[tKeys[i]];
        if (!t) continue;
        if (hasDistinctFolderOrigin(candidate, t)) continue;
        if (t.relative_path && normRelKey(t.relative_path) === candRel) {
          hit = t;
          break;
        }
      }
    }
    if (!hit) return null;
    if (candUpdated && hit.deleted_at && candUpdated > hit.deleted_at) {
      return null;
    }
    return hit;
  }

  function mergeSharedFolderCatalog(inputs) {
    var inp = inputs || {};
    var parsedCatalog = null;
    var hadSharedCatalog = false;
    if (typeof inp.sharedCatalog === 'string') {
      var pCat = parseSharedCatalogPayload(inp.sharedCatalog);
      if (pCat.ok) {
        parsedCatalog = pCat;
        hadSharedCatalog = true;
      }
    } else if (inp.sharedCatalog && typeof inp.sharedCatalog === 'object') {
      if (inp.sharedCatalog.ok === false) {
        parsedCatalog = null;
        hadSharedCatalog = false;
      } else {
        parsedCatalog = {
          ok: true,
          base_unc_path: String(inp.sharedCatalog.base_unc_path || '').trim(),
          records: inp.sharedCatalog.records || {},
          deleted_tombstones: inp.sharedCatalog.deleted_tombstones || {}
        };
        hadSharedCatalog = true;
      }
    }

    var mergedRecords = {};
    var tombstones = {};
    if (parsedCatalog) {
      Object.keys(parsedCatalog.records || {}).forEach(function (k) {
        var norm = normalizeRecord(parsedCatalog.records[k], k);
        if (norm.file_hash) mergedRecords[norm.file_hash] = norm;
      });
      Object.keys(parsedCatalog.deleted_tombstones || {}).forEach(function (tk) {
        var t = parsedCatalog.deleted_tombstones[tk];
        if (!t || typeof t !== 'object') return;
        var cleanTk = String(t.file_hash || tk || '').trim().toLowerCase();
        if (!cleanTk) return;
        tombstones[cleanTk] = {
          file_hash: cleanTk,
          relative_path: String(t.relative_path || '').trim(),
          filename: String(t.filename || '').trim(),
          title: String(t.title || '').trim(),
          deleted_at: String(t.deleted_at || '').trim()
        };
      });
    }

    var effectiveUncBase = '';
    if (inp.uncBase && !isPlaceholderUncBase(inp.uncBase)) {
      effectiveUncBase = String(inp.uncBase).trim();
    } else if (parsedCatalog && parsedCatalog.base_unc_path && !isPlaceholderUncBase(parsedCatalog.base_unc_path)) {
      effectiveUncBase = parsedCatalog.base_unc_path;
    } else {
      effectiveUncBase = String(inp.uncBase || (parsedCatalog && parsedCatalog.base_unc_path) || '').trim();
    }

    var stats = {
      contributionsParsed: 0,
      contributionsSkipped: 0,
      contributionsApplied: 0,
      newOnDisk: 0,
      matchedOnDisk: 0,
      pathUpdatedOnDisk: 0,
      rescuedLocalMeta: 0,
      suppressedDeleted: 0,
      tombstonesCreated: 0,
      tombstonesCleared: 0,
      duplicatesCollapsed: 0
    };

    var parsedContribs = [];
    (inp.contributionFiles || []).forEach(function (cf) {
      if (!cf) return;
      if (typeof cf.ok === 'boolean' && Array.isArray(cf.ops)) {
        if (cf.ok) {
          parsedContribs.push(cf);
          stats.contributionsParsed += 1;
        } else {
          stats.contributionsSkipped += 1;
        }
        return;
      }
      var res = parseSharedContributionFile(cf.text != null ? cf.text : cf, {
        filename: cf.filename || cf.name || '',
        lastModifiedIso: cf.lastModifiedIso || ''
      });
      if (res.ok && res.ops.length) {
        parsedContribs.push(res);
        stats.contributionsParsed += 1;
      } else {
        stats.contributionsSkipped += 1;
      }
    });

    parsedContribs.sort(function (a, b) {
      var ta = String(a.timestamp || '');
      var tb = String(b.timestamp || '');
      if (ta !== tb) return ta.localeCompare(tb);
      return String(a.filename || '').localeCompare(String(b.filename || ''));
    });

    function findRecordInMerged(cand) {
      var hit = findExistingRecordMatch(cand, mergedRecords);
      if (hit) return hit;
      var candFn = normalizeFilenameKey((cand && (cand.filename || cand.relative_path)) || '');
      if (!candFn) return null;
      var fnHits = [];
      Object.keys(mergedRecords).forEach(function (hk) {
        var r = mergedRecords[hk];
        if (r && normalizeFilenameKey(r.filename || r.relative_path) === candFn) {
          fnHits.push({ hash: hk, record: r, reason: 'filename' });
        }
      });
      return fnHits.length === 1 ? fnHits[0] : null;
    }

    function applyContributionToExisting(existingRec, op) {
      var orig = normalizeRecord(existingRec, existingRec.file_hash);
      var inc = normalizeRecord(op.record, orig.file_hash);
      var opTs = String(op.timestamp || inc.updated_at || '').trim();
      var origTs = String(orig.updated_at || '').trim();

      if (op.type === 'upsert' && hasCuratedMetadata(orig) && !hasCuratedMetadata(inc)) {
        return mergePreservingMetadata(orig, Object.assign({}, inc, { file_hash: orig.file_hash })).record;
      }

      var hasFieldMap = op.providedFields && Object.keys(op.providedFields).length > 0;
      function hasKey(fieldName) {
        return !hasFieldMap || Boolean(op.providedFields[fieldName]);
      }

      if (!origTs || !opTs || opTs >= origTs) {
        var nextTitle = orig.title;
        if (hasKey('title') && inc.title) {
          if (isCustomizedTitle(inc.title, inc) || !isCustomizedTitle(orig.title, orig)) {
            nextTitle = inc.title;
          }
        }
        var nextStatus = orig.status;
        if (hasKey('status')) {
          nextStatus = inc.status;
        } else if (op.type === 'restore' && hasCuratedMetadata(inc)) {
          nextStatus = inc.status;
        }

        var patched = normalizeRecord({
          file_hash: orig.file_hash,
          filename: (hasKey('filename') && inc.filename) ? inc.filename : orig.filename,
          relative_path: (hasKey('relative_path') && inc.relative_path) ? inc.relative_path : orig.relative_path,
          unc_path: (hasKey('unc_path') && inc.unc_path) ? inc.unc_path : orig.unc_path,
          file_type: inc.file_type || orig.file_type,
          modified_date: inc.modified_date || orig.modified_date,
          extracted_text: (inc.extracted_text && inc.extracted_text.length) ? inc.extracted_text : orig.extracted_text,
          title: nextTitle,
          category: hasKey('category') ? inc.category : orig.category,
          program_or_system: hasKey('program_or_system') ? inc.program_or_system : orig.program_or_system,
          topic_or_component: hasKey('topic_or_component') ? inc.topic_or_component : orig.topic_or_component,
          root_cause: hasKey('root_cause') ? inc.root_cause : orig.root_cause,
          key_takeaway: hasKey('key_takeaway') ? inc.key_takeaway : orig.key_takeaway,
          ai_summary: hasKey('ai_summary') ? inc.ai_summary : orig.ai_summary,
          tags: hasKey('tags') ? inc.tags : orig.tags,
          contributor: hasKey('contributor') ? inc.contributor : orig.contributor,
          severity: hasKey('severity') ? inc.severity : orig.severity,
          lifecycle_phase: hasKey('lifecycle_phase') ? inc.lifecycle_phase : orig.lifecycle_phase,
          affected_specs: hasKey('affected_specs') ? inc.affected_specs : orig.affected_specs,
          incident_date: hasKey('incident_date') ? inc.incident_date : orig.incident_date,
          review_check: hasKey('review_check') ? inc.review_check : orig.review_check,
          thumbnail_data: inc.thumbnail_data || orig.thumbnail_data || '',
          updated_at: opTs || origTs,
          source_folder: inc.source_folder || orig.source_folder || '',
          status: nextStatus
        }, orig.file_hash);
        return patched;
      }

      // Older contribution compared to snapshot: backfill empty fields only, preserve newer snapshot values
      return normalizeRecord({
        file_hash: orig.file_hash,
        filename: orig.filename || inc.filename,
        relative_path: orig.relative_path || inc.relative_path,
        unc_path: orig.unc_path || inc.unc_path,
        file_type: orig.file_type || inc.file_type,
        modified_date: orig.modified_date || inc.modified_date,
        extracted_text: (orig.extracted_text && orig.extracted_text.length) ? orig.extracted_text : inc.extracted_text,
        title: isCustomizedTitle(orig.title, orig) ? orig.title : (isCustomizedTitle(inc.title, inc) ? inc.title : orig.title),
        category: orig.category || inc.category,
        program_or_system: orig.program_or_system || inc.program_or_system,
        topic_or_component: orig.topic_or_component || inc.topic_or_component,
        root_cause: orig.root_cause || inc.root_cause,
        key_takeaway: orig.key_takeaway || inc.key_takeaway,
        ai_summary: orig.ai_summary || inc.ai_summary,
        tags: (orig.tags && orig.tags.length) ? orig.tags : inc.tags,
        contributor: orig.contributor || inc.contributor,
        severity: orig.severity || inc.severity,
        lifecycle_phase: orig.lifecycle_phase || inc.lifecycle_phase,
        affected_specs: (orig.affected_specs && orig.affected_specs.length) ? orig.affected_specs : inc.affected_specs,
        incident_date: orig.incident_date || inc.incident_date,
        review_check: orig.review_check || inc.review_check,
        thumbnail_data: orig.thumbnail_data || inc.thumbnail_data || '',
        updated_at: origTs,
        source_folder: orig.source_folder || inc.source_folder || '',
        status: orig.status === 'verified' ? 'verified' : inc.status
      }, orig.file_hash);
    }

    parsedContribs.forEach(function (cf) {
      cf.ops.forEach(function (op) {
        if (op.type === 'delete') {
          var opRel = normRelKey(op.relative_path);
          var opHash = String(op.file_hash || '').trim().toLowerCase();
          var targetKeys = [];
          if (opHash && mergedRecords[opHash]) {
            targetKeys.push(opHash);
          }
          if (opRel) {
            Object.keys(mergedRecords).forEach(function (mk) {
              if (targetKeys.indexOf(mk) === -1 && normRelKey(mergedRecords[mk].relative_path) === opRel) {
                targetKeys.push(mk);
              }
            });
          }

          var blockedByNewerEdit = false;
          targetKeys.forEach(function (tk) {
            var exRec = mergedRecords[tk];
            if (exRec && exRec.updated_at && op.timestamp && op.timestamp < exRec.updated_at) {
              blockedByNewerEdit = true;
            }
          });
          if (blockedByNewerEdit) return;

          var tombRel = op.relative_path || '';
          var tombFn = op.filename || '';
          var tombTitle = op.title || '';
          var tombHash = opHash;
          var anyDeleteEffect = false;

          targetKeys.forEach(function (tk) {
            var ex = mergedRecords[tk];
            if (ex) {
              if (!tombRel) tombRel = ex.relative_path || '';
              if (!tombFn) tombFn = ex.filename || '';
              if (!tombTitle) tombTitle = ex.title || '';
              if (!tombHash) tombHash = tk;
            }
            delete mergedRecords[tk];
            anyDeleteEffect = true;
            tombstones[tk] = {
              file_hash: tk,
              relative_path: tombRel,
              filename: tombFn,
              title: tombTitle,
              deleted_at: op.timestamp || ''
            };
          });

          if (!targetKeys.length) {
            var fallbackKey = tombHash || (opRel ? fnv128Hex('tomb|' + opRel) : '');
            if (fallbackKey) {
              var prevTomb = tombstones[fallbackKey];
              if (!prevTomb || (op.timestamp && (!prevTomb.deleted_at || op.timestamp > prevTomb.deleted_at))) {
                anyDeleteEffect = true;
                tombstones[fallbackKey] = {
                  file_hash: fallbackKey,
                  relative_path: tombRel || (prevTomb && prevTomb.relative_path) || '',
                  filename: tombFn || (prevTomb && prevTomb.filename) || '',
                  title: tombTitle || (prevTomb && prevTomb.title) || '',
                  deleted_at: op.timestamp || (prevTomb && prevTomb.deleted_at) || ''
                };
              }
            }
          }
          if (anyDeleteEffect) {
            stats.tombstonesCreated += 1;
            stats.contributionsApplied += 1;
          }
          return;
        }

        // upsert or restore
        var recIn = op.record;
        if (!recIn) return;
        var opTimestamp = String(op.timestamp || recIn.updated_at || '').trim();
        var recHash = String(recIn.file_hash || '').trim().toLowerCase();
        var recRel = normRelKey(recIn.relative_path);

        var matchingTombKeys = [];
        var stalePreDelete = false;
        Object.keys(tombstones).forEach(function (tk) {
          var t = tombstones[tk];
          if (!t) return;
          var hashMatch = Boolean(recHash && tk === recHash);
          var relMatch = Boolean(recRel && t.relative_path && normRelKey(t.relative_path) === recRel);
          if (hashMatch || relMatch) {
            if (op.type !== 'restore' && t.deleted_at && (!opTimestamp || opTimestamp <= t.deleted_at)) {
              stalePreDelete = true;
            } else {
              matchingTombKeys.push(tk);
            }
          }
        });
        if (stalePreDelete) return;

        matchingTombKeys.forEach(function (tk) {
          delete tombstones[tk];
          stats.tombstonesCleared += 1;
        });

        var hit = findRecordInMerged(recIn);
        if (hit && hit.record) {
          var beforeRec = hit.record;
          var afterRec = applyContributionToExisting(beforeRec, op);
          mergedRecords[hit.hash] = afterRec;
          var changedMeta = recordMetadataFingerprint(afterRec) !== recordMetadataFingerprint(beforeRec) ||
            afterRec.updated_at !== beforeRec.updated_at ||
            flattenExtractedText(afterRec.extracted_text).length > flattenExtractedText(beforeRec.extracted_text).length;
          if (changedMeta) {
            stats.contributionsApplied += 1;
          }
        } else if (recIn.filename || recIn.relative_path) {
          var cleanIns = normalizeRecord(Object.assign({}, recIn, {
            updated_at: recIn.updated_at || opTimestamp
          }), recIn.file_hash);
          mergedRecords[cleanIns.file_hash] = cleanIns;
          stats.contributionsApplied += 1;
        }
      });
    });

    var matchedByRelPath = {};
    if (Array.isArray(inp.discoveredFiles)) {
      var seenDiskRel = {};
      inp.discoveredFiles.forEach(function (dItem) {
        if (!dItem || typeof dItem !== 'object') return;
        var relPath = String(dItem.relPath || dItem.relative_path || dItem.filename || dItem.name || '').trim();
        var relKey = normRelKey(relPath);
        if (relKey && seenDiskRel[relKey]) return;
        if (relKey) seenDiskRel[relKey] = true;

        var filename = String(dItem.filename || dItem.name || relPath.split(/[\\/]/).pop() || '').trim();
        if (!filename) return;
        var extMatch = /\.([^.]+)$/.exec(filename);
        var ext = extMatch ? extMatch[1].toLowerCase() : String(dItem.file_type || '').toLowerCase();
        var fileModIso = String(
          dItem.modified_date ||
          (dItem.lastModified ? new Date(dItem.lastModified).toISOString().replace(/\.\d+Z$/, 'Z') : '')
        ).trim();
        var candidateHash = computeFastFileId({
          filename: filename,
          relative_path: relPath || filename,
          size: dItem.size,
          lastModified: dItem.lastModified,
          modified_ms: dItem.modified_ms
        }, relPath || filename);
        var targetUnc = buildUncPath(effectiveUncBase, relPath || filename);

        if (isRecordSuppressedByTombstone({
          file_hash: candidateHash,
          relative_path: relPath,
          filename: filename
        }, tombstones)) {
          stats.suppressedDeleted += 1;
          return;
        }

        var diskHit = findExistingRecordMatch({
          file_hash: candidateHash,
          filename: filename,
          relative_path: relPath,
          unc_path: targetUnc
        }, mergedRecords);

        if (diskHit && diskHit.record) {
          var existingRec = diskHit.record;
          if (normRelKey(existingRec.relative_path) !== relKey) {
            stats.pathUpdatedOnDisk += 1;
          }
          mergedRecords[diskHit.hash] = normalizeRecord(Object.assign({}, existingRec, {
            filename: filename,
            relative_path: relPath || existingRec.relative_path,
            unc_path: targetUnc || existingRec.unc_path,
            file_type: ext || existingRec.file_type,
            modified_date: fileModIso || existingRec.modified_date
          }), diskHit.hash);
          stats.matchedOnDisk += 1;
          if (relKey) matchedByRelPath[relKey] = diskHit.hash;
          return;
        }

        var vaultHit = findExistingMetadataMatch(
          { file_hash: candidateHash, filename: filename, relative_path: relPath },
          {},
          inp.localVault || {},
          inp.localOverlay || {}
        );
        var rescueSource = (vaultHit && vaultHit.record && hasCuratedMetadata(vaultHit.record)) ? vaultHit.record : null;

        var incomingRec = normalizeRecord({
          file_hash: candidateHash,
          filename: filename,
          relative_path: relPath || filename,
          unc_path: targetUnc,
          file_type: ext,
          modified_date: fileModIso,
          title: cleanTitleFromFilename(filename),
          status: 'needs_metadata'
        }, candidateHash);

        var finalRec;
        if (rescueSource) {
          var rescued = mergePreservingMetadata(rescueSource, incomingRec).record;
          finalRec = normalizeRecord(Object.assign({}, rescued, {
            file_hash: candidateHash,
            filename: filename,
            relative_path: relPath || rescued.relative_path,
            unc_path: targetUnc
          }), candidateHash);
          stats.rescuedLocalMeta += 1;
        } else {
          finalRec = incomingRec;
          stats.newOnDisk += 1;
        }

        mergedRecords[candidateHash] = finalRec;
        if (relKey) matchedByRelPath[relKey] = candidateHash;
      });
    }

    var dedupedRes = deduplicateRecordMap(mergedRecords, {});
    stats.duplicatesCollapsed = dedupedRes.removedCount;
    if (dedupedRes.removedCount && dedupedRes.mergedInto) {
      Object.keys(matchedByRelPath).forEach(function (rk) {
        var mapped = matchedByRelPath[rk];
        if (dedupedRes.mergedInto[mapped]) {
          matchedByRelPath[rk] = dedupedRes.mergedInto[mapped];
        }
      });
    }

    var dirty = Boolean(
      !hadSharedCatalog ||
      stats.contributionsApplied > 0 ||
      stats.newOnDisk > 0 ||
      stats.rescuedLocalMeta > 0 ||
      stats.pathUpdatedOnDisk > 0 ||
      stats.duplicatesCollapsed > 0 ||
      stats.tombstonesCreated > 0 ||
      stats.tombstonesCleared > 0
    );

    return {
      records: dedupedRes.records,
      tombstones: tombstones,
      baseUncPath: effectiveUncBase,
      stats: stats,
      dirty: dirty,
      matchedByRelPath: matchedByRelPath
    };
  }

  function mergeSiteBaselineCatalog(currentCatalog, mutation) {
    var current = normalizeCatalog(currentCatalog);
    var mut = mutation || {};
    var action = String(mut.action || 'merge').trim().toLowerCase();
    var nowIso = String(mut.submitted_at || new Date().toISOString());

    var records = {};
    Object.keys(current.records || {}).forEach(function (k) {
      records[k] = current.records[k];
    });
    var tombstones = normalizeTombstonesMap(current.deleted_tombstones);
    var linkedFolders = normalizeLinkedFolders(current.linked_folders);
    var baseUnc = String(current.base_unc_path || '').trim();
    if (mut.base_unc_path && !isPlaceholderUncBase(mut.base_unc_path)) {
      baseUnc = stripOuterQuotes(mut.base_unc_path);
    } else if (!baseUnc && mut.base_unc_path) {
      baseUnc = stripOuterQuotes(mut.base_unc_path);
    }

    function clearMatchingTombstonesFor(cand) {
      var candHash = String((cand && cand.file_hash) || '').trim().toLowerCase();
      var candRel = normRelKey((cand && cand.relative_path) || '');
      Object.keys(tombstones).forEach(function (tk) {
        var t = tombstones[tk];
        if (!t) return;
        if (hasDistinctFolderOrigin(cand, t)) return;
        var hashMatch = Boolean(candHash && (tk === candHash || String(t.file_hash || '').toLowerCase() === candHash));
        var relMatch = Boolean(candRel && t.relative_path && normRelKey(t.relative_path) === candRel);
        if (hashMatch || relMatch) {
          delete tombstones[tk];
        }
      });
    }

    function pickNonPlaceholderUnc(preferredUnc, fallbackUnc) {
      var p = String(preferredUnc || '').trim();
      var f = String(fallbackUnc || '').trim();
      if (p && !isPlaceholderUncBase(p)) return p;
      if (f && !isPlaceholderUncBase(f)) return f;
      return p || f;
    }

    function mergeSiteRecordPair(existingRec, incomingRec, preferIncomingFields) {
      var orig = normalizeRecord(existingRec, existingRec.file_hash);
      var inc = normalizeRecord(incomingRec, orig.file_hash);

      if (!hasCuratedMetadata(inc) && !preferIncomingFields) {
        var preserved = mergePreservingMetadata(orig, Object.assign({}, inc, { file_hash: orig.file_hash })).record;
        preserved.unc_path = pickNonPlaceholderUnc(orig.unc_path, inc.unc_path);
        preserved.source_folder = orig.source_folder || inc.source_folder || '';
        if (orig.updated_at && (!inc.updated_at || orig.updated_at >= inc.updated_at)) {
          preserved.updated_at = orig.updated_at;
        }
        return preserved;
      }

      var origTs = String(orig.updated_at || '').trim();
      var incTs = String(inc.updated_at || '').trim();
      if (!origTs || !incTs || incTs >= origTs) {
        var nextTitle = orig.title;
        if (preferIncomingFields && inc.title) {
          nextTitle = inc.title;
        } else if (inc.title && (isCustomizedTitle(inc.title, inc) || !isCustomizedTitle(orig.title, orig))) {
          nextTitle = inc.title;
        }
        return normalizeRecord({
          file_hash: orig.file_hash,
          filename: inc.filename || orig.filename,
          relative_path: (inc.relative_path && inc.relative_path.length >= orig.relative_path.length)
            ? inc.relative_path
            : (orig.relative_path || inc.relative_path),
          unc_path: pickNonPlaceholderUnc(inc.unc_path, orig.unc_path),
          file_type: inc.file_type || orig.file_type,
          modified_date: inc.modified_date || orig.modified_date,
          extracted_text: (inc.extracted_text && inc.extracted_text.length) ? inc.extracted_text : orig.extracted_text,
          title: nextTitle,
          category: preferIncomingFields ? inc.category : (inc.category || orig.category),
          program_or_system: preferIncomingFields ? inc.program_or_system : (inc.program_or_system || orig.program_or_system),
          topic_or_component: preferIncomingFields ? inc.topic_or_component : (inc.topic_or_component || orig.topic_or_component),
          root_cause: preferIncomingFields ? inc.root_cause : (inc.root_cause || orig.root_cause),
          key_takeaway: preferIncomingFields ? inc.key_takeaway : (inc.key_takeaway || orig.key_takeaway),
          ai_summary: preferIncomingFields ? inc.ai_summary : (inc.ai_summary || orig.ai_summary),
          tags: preferIncomingFields ? inc.tags : (inc.tags.length ? normalizeTags(orig.tags.concat(inc.tags)) : orig.tags),
          contributor: preferIncomingFields ? inc.contributor : (inc.contributor || orig.contributor),
          severity: preferIncomingFields ? inc.severity : (inc.severity || orig.severity),
          lifecycle_phase: preferIncomingFields ? inc.lifecycle_phase : (inc.lifecycle_phase || orig.lifecycle_phase),
          affected_specs: preferIncomingFields
            ? inc.affected_specs
            : (inc.affected_specs.length ? normalizeAffectedSpecs(orig.affected_specs.concat(inc.affected_specs)) : orig.affected_specs),
          incident_date: preferIncomingFields ? inc.incident_date : (inc.incident_date || orig.incident_date),
          review_check: preferIncomingFields ? inc.review_check : (inc.review_check || orig.review_check),
          thumbnail_data: inc.thumbnail_data || orig.thumbnail_data || '',
          updated_at: incTs || origTs,
          source_folder: inc.source_folder || orig.source_folder || '',
          status: preferIncomingFields
            ? inc.status
            : ((inc.status === 'verified' || orig.status === 'verified') ? 'verified' : 'needs_metadata')
        }, orig.file_hash);
      }

      // Existing record is newer than incoming; only backfill missing metadata/text/thumb fields
      var backfilled = mergePreservingMetadata(inc, Object.assign({}, orig, { file_hash: orig.file_hash })).record;
      backfilled.unc_path = pickNonPlaceholderUnc(orig.unc_path, inc.unc_path);
      backfilled.source_folder = orig.source_folder || inc.source_folder || '';
      backfilled.updated_at = origTs;
      return backfilled;
    }

    if (action === 'delete') {
      var delItems = [];
      if (Array.isArray(mut.deleted)) delItems = mut.deleted;
      else if (Array.isArray(mut.records)) delItems = mut.records;
      else if (mut.deleted && typeof mut.deleted === 'object') {
        Object.keys(mut.deleted).forEach(function (k) { delItems.push(mut.deleted[k]); });
      } else if (mut.record) delItems = [mut.record];

      var delTs = String(mut.deleted_at || nowIso).trim();
      delItems.forEach(function (rawDel) {
        if (!rawDel || typeof rawDel !== 'object') return;
        var dn = normalizeRecord(rawDel, rawDel.file_hash);
        var dHash = dn.file_hash;
        var dRel = normRelKey(dn.relative_path);
        var targetKeys = [];
        if (dHash && records[dHash] && !hasDistinctFolderOrigin(dn, records[dHash])) {
          targetKeys.push(dHash);
        }
        if (dRel) {
          Object.keys(records).forEach(function (rk) {
            if (targetKeys.indexOf(rk) !== -1) return;
            var er = records[rk];
            if (!er) return;
            if (hasDistinctFolderOrigin(dn, er)) return;
            if (normRelKey(er.relative_path) === dRel) targetKeys.push(rk);
          });
        }
        var tombTs = String(rawDel.deleted_at || delTs || nowIso).trim();
        targetKeys.forEach(function (tk) {
          var er = records[tk];
          delete records[tk];
          tombstones[tk] = {
            file_hash: tk,
            relative_path: (er && er.relative_path) || dn.relative_path || '',
            filename: (er && er.filename) || dn.filename || '',
            title: (er && er.title) || dn.title || '',
            source_folder: (er && er.source_folder) || dn.source_folder || '',
            deleted_at: tombTs
          };
        });
        if (!targetKeys.length) {
          var fallbackKey = dHash || (dRel ? fnv128Hex('tomb|' + normRelKey((dn.source_folder ? dn.source_folder + '/' : '') + dRel)) : '');
          if (fallbackKey) {
            tombstones[fallbackKey] = {
              file_hash: fallbackKey,
              relative_path: dn.relative_path || '',
              filename: dn.filename || '',
              title: dn.title || '',
              source_folder: dn.source_folder || '',
              deleted_at: tombTs
            };
          }
        }
      });
    } else if (action === 'restore') {
      var restItems = [];
      if (Array.isArray(mut.restored)) restItems = mut.restored;
      else if (Array.isArray(mut.records)) restItems = mut.records;
      else if (mut.records && typeof mut.records === 'object') {
        Object.keys(mut.records).forEach(function (k) { restItems.push(mut.records[k]); });
      } else if (mut.record) restItems = [mut.record];

      restItems.forEach(function (rawRest) {
        if (!rawRest || typeof rawRest !== 'object') return;
        var rn = normalizeRecord(Object.assign({}, rawRest, {
          updated_at: String(rawRest.updated_at || nowIso).trim()
        }), rawRest.file_hash);
        if (!rn.file_hash && (rn.relative_path || rn.filename)) {
          rn.file_hash = fnv128Hex('ll-id-v2|' + normRelKey((rn.source_folder ? rn.source_folder + '/' : '') + (rn.relative_path || rn.filename)));
        }
        if (!rn.file_hash) return;
        clearMatchingTombstonesFor(rn);
        var rHit = findExistingRecordMatch(rn, records);
        if (rHit && rHit.record) {
          records[rHit.hash] = mergeSiteRecordPair(rHit.record, rn, true);
        } else {
          records[rn.file_hash] = rn;
        }
      });
    } else if (action === 'replace_all') {
      var replaced = {};
      var repList = Array.isArray(mut.records)
        ? mut.records
        : Object.keys(mut.records || {}).map(function (k) { return mut.records[k]; });
      var repHasReal = repList.some(function (x) { return x && !isDemoSampleHash(x.file_hash); });
      repList.forEach(function (rawRep) {
        if (!rawRep || typeof rawRep !== 'object') return;
        var rn = normalizeRecord(rawRep, rawRep.file_hash);
        if (!rn.file_hash) return;
        if (mut.drop_demo_samples && repHasReal && isDemoSampleHash(rn.file_hash)) return;
        replaced[rn.file_hash] = rn;
      });
      records = replaced;
    } else {
      // 'merge' (default cumulative baseline merge)
      var incomingList = [];
      if (Array.isArray(mut.records)) incomingList = mut.records;
      else if (mut.records && typeof mut.records === 'object') {
        Object.keys(mut.records).forEach(function (k) {
          if (mut.records[k] && typeof mut.records[k] === 'object') {
            incomingList.push(Object.assign({ file_hash: k }, mut.records[k]));
          }
        });
      } else if (mut.record && typeof mut.record === 'object') {
        incomingList = [mut.record];
      }

      var hasNonDemoIncoming = incomingList.some(function (item) {
        return item && !isDemoSampleHash(item.file_hash);
      });
      if (mut.drop_demo_samples && hasNonDemoIncoming) {
        Object.keys(DEMO_SAMPLE_HASHES).forEach(function (dh) {
          delete records[dh];
        });
      }

      incomingList.forEach(function (rawInc) {
        if (!rawInc || typeof rawInc !== 'object') return;
        var inc = normalizeRecord(rawInc, rawInc.file_hash);
        if (!inc.file_hash && (inc.relative_path || inc.filename)) {
          var rawRelKey = normRelKey((inc.source_folder ? inc.source_folder + '/' : '') + (inc.relative_path || inc.filename));
          inc.file_hash = fnv128Hex('ll-id-v2|' + rawRelKey);
        }
        if (!inc.file_hash) return;

        if (mut.allow_resurrect) {
          if (!inc.updated_at) inc.updated_at = nowIso;
          clearMatchingTombstonesFor(inc);
        } else {
          var supp = isRecordSuppressedByTombstone(inc, tombstones);
          if (supp) return;
          clearMatchingTombstonesFor(inc);
        }

        if (records[inc.file_hash] && hasDistinctFolderOrigin(records[inc.file_hash], inc)) {
          var cleanRel = String(inc.relative_path || inc.filename || '').replace(/^[\\\/]+/, '');
          var qualRel = (inc.source_folder ? (inc.source_folder + '/') : '') + cleanRel;
          inc.relative_path = qualRel;
          inc.file_hash = fnv128Hex('ll-id-v2|' + normRelKey(qualRel));
        }

        var hit = findExistingRecordMatch(inc, records);
        if (hit && hit.record) {
          var mergedRec = mergeSiteRecordPair(hit.record, inc, Boolean(mut.prefer_incoming_fields || mut.allow_resurrect));
          records[hit.hash] = normalizeRecord(Object.assign({}, mergedRec, { file_hash: hit.hash }), hit.hash);
        } else {
          records[inc.file_hash] = inc;
        }
      });

      if (mut.linked_folder && typeof mut.linked_folder === 'object') {
        var lf = mut.linked_folder;
        var lfName = String(lf.folder_name || lf.folderName || lf.name || '').trim();
        var lfUnc = stripOuterQuotes(lf.unc_base || lf.uncBase || baseUnc || '');
        if (lfName || lfUnc) {
          linkedFolders = normalizeLinkedFolders(linkedFolders.concat([{
            id: lf.id || (lfName.toLowerCase() + '|' + lfUnc.toLowerCase()),
            folder_name: lfName,
            unc_base: lfUnc,
            linked_at: String(lf.linked_at || lf.linkedAt || nowIso),
            last_synced_at: String(lf.last_synced_at || lf.lastSyncedAt || nowIso),
            file_count: Number(lf.file_count != null ? lf.file_count : lf.fileCount) || incomingList.length
          }]));
        }
      }
    }

    var dedupedOut = deduplicateRecordMap(records, {});
    var cleanMap = dedupedOut.records || {};

    // Recompute accurate per-folder file counts across deduplicated baseline
    if (linkedFolders.length) {
      var countBySource = {};
      Object.keys(cleanMap).forEach(function (hk) {
        var rec = cleanMap[hk];
        var sf = String((rec && rec.source_folder) || '').trim().toLowerCase();
        if (sf) countBySource[sf] = (countBySource[sf] || 0) + 1;
      });
      linkedFolders = linkedFolders.map(function (lf) {
        var sfKey = String(lf.folder_name || '').trim().toLowerCase();
        return Object.assign({}, lf, {
          file_count: sfKey && countBySource[sfKey] !== undefined ? countBySource[sfKey] : lf.file_count
        });
      });
    }

    var sortedKeys = Object.keys(cleanMap).sort();
    var sortedRecords = {};
    var verifiedCount = 0;
    var needsCount = 0;
    sortedKeys.forEach(function (k) {
      sortedRecords[k] = cleanMap[k];
      if (cleanMap[k].status === 'verified') verifiedCount += 1;
      else needsCount += 1;
    });

    var statsOut = {
      total: sortedKeys.length,
      verified: verifiedCount,
      needs_metadata: needsCount
    };

    var catalogOut = {
      schema_version: '2.0',
      generated_at: nowIso,
      base_unc_path: baseUnc,
      stats: statsOut,
      deleted_tombstones: tombstones,
      linked_folders: linkedFolders,
      records: sortedRecords
    };

    return {
      catalog: catalogOut,
      stats: statsOut
    };
  }

  function recordMetadataFingerprint(rec) {
    var r = normalizeRecord(rec || {});
    return [
      r.status,
      r.title,
      r.category,
      r.program_or_system,
      r.topic_or_component,
      r.root_cause,
      r.key_takeaway,
      r.ai_summary,
      r.contributor,
      (r.tags || []).join('|'),
      r.severity,
      r.lifecycle_phase,
      (r.affected_specs || []).join('|'),
      r.incident_date,
      r.review_check
    ].join('\u0001');
  }

  function planCatalogBackupRestore(parsedBackup, currentStateMap, currentVaultMap, options) {
    var opts = options || {};
    var mode = opts.mode === 'restore_overwrite' ? 'restore_overwrite' : 'merge_preserve';
    var parsed = parsedBackup || {};

    var nextRecords = {};
    Object.keys(currentStateMap || {}).forEach(function (k) {
      var r = currentStateMap[k];
      if (!r) return;
      var norm = normalizeRecord(r, k);
      if (norm.file_hash) nextRecords[norm.file_hash] = norm;
    });

    var nextVault = {};
    Object.keys(currentVaultMap || {}).forEach(function (k) {
      var v = currentVaultMap[k];
      if (!v) return;
      var normV = normalizeRecord(v, k);
      if (normV.file_hash) nextVault[normV.file_hash] = normV;
    });

    var relIndex = {};
    var fnBuckets = {};
    Object.keys(nextRecords).forEach(function (h) {
      var r = nextRecords[h];
      var rk = normRelKey(r.relative_path);
      if (rk && !relIndex[rk]) relIndex[rk] = h;
      var fn = normalizeFilenameKey(r.filename);
      if (fn) {
        if (!fnBuckets[fn]) fnBuckets[fn] = [];
        fnBuckets[fn].push(h);
      }
    });

    var restoredMissingCount = 0;
    var metadataRecoveredCount = 0;
    var overwrittenCount = 0;
    var unchangedCount = 0;
    var restoredHashes = [];

    var backupRecs = parsed.records || {};
    var backupKeys = Object.keys(backupRecs);
    var backupList = [];
    var backupFnCounts = {};

    backupKeys.forEach(function (bk) {
      var bRec = normalizeRecord(backupRecs[bk], bk);
      if (!bRec.file_hash) return;
      backupList.push({ key: bk, rec: bRec });
      var bFn = normalizeFilenameKey(bRec.filename);
      if (bFn) backupFnCounts[bFn] = (backupFnCounts[bFn] || 0) + 1;
    });

    var claimedTargetHashes = {};
    var resolvedTargets = {};

    // Pass 1: exact file_hash match
    backupList.forEach(function (item) {
      var h = item.rec.file_hash;
      if (nextRecords[h] && !claimedTargetHashes[h]) {
        resolvedTargets[h] = h;
        claimedTargetHashes[h] = true;
      }
    });

    // Pass 2: exact relative_path match
    backupList.forEach(function (item) {
      var bRec = item.rec;
      if (resolvedTargets[bRec.file_hash] || !bRec.relative_path) return;
      var relHit = relIndex[normRelKey(bRec.relative_path)];
      if (relHit && nextRecords[relHit] && !claimedTargetHashes[relHit]) {
        resolvedTargets[bRec.file_hash] = relHit;
        claimedTargetHashes[relHit] = true;
      }
    });

    // Pass 3: unique filename fallback (only when unique in both backup and current state)
    backupList.forEach(function (item) {
      var bRec = item.rec;
      if (resolvedTargets[bRec.file_hash] || !bRec.filename) return;
      var bFn = normalizeFilenameKey(bRec.filename);
      var candidates = fnBuckets[bFn] || [];
      if (backupFnCounts[bFn] === 1 && candidates.length === 1 && nextRecords[candidates[0]] && !claimedTargetHashes[candidates[0]]) {
        resolvedTargets[bRec.file_hash] = candidates[0];
        claimedTargetHashes[candidates[0]] = true;
      }
    });

    backupList.forEach(function (item) {
      var bRec = item.rec;
      var targetHash = resolvedTargets[bRec.file_hash] || '';

      if (!targetHash) {
        nextRecords[bRec.file_hash] = bRec;
        restoredMissingCount += 1;
        restoredHashes.push(bRec.file_hash);
        var bRel = normRelKey(bRec.relative_path);
        if (bRel && !relIndex[bRel]) relIndex[bRel] = bRec.file_hash;
        var bFn = normalizeFilenameKey(bRec.filename);
        if (bFn) {
          if (!fnBuckets[bFn]) fnBuckets[bFn] = [];
          fnBuckets[bFn].push(bRec.file_hash);
        }
        return;
      }

      var curRec = nextRecords[targetHash];
      var beforeFp = recordMetadataFingerprint(curRec);

      if (mode === 'restore_overwrite') {
        var overwritten = normalizeRecord(Object.assign({}, curRec, bRec, {
          file_hash: curRec.file_hash,
          filename: curRec.filename || bRec.filename,
          relative_path: curRec.relative_path || bRec.relative_path,
          extracted_text: (curRec.extracted_text && curRec.extracted_text.length) ? curRec.extracted_text : bRec.extracted_text
        }), curRec.file_hash);
        if (recordMetadataFingerprint(overwritten) !== beforeFp) {
          nextRecords[targetHash] = overwritten;
          overwrittenCount += 1;
          restoredHashes.push(targetHash);
        } else {
          unchangedCount += 1;
        }
        return;
      }

      var curCurated = hasCuratedMetadata(curRec);
      var bCurated = hasCuratedMetadata(bRec);
      var mergedRes;
      if ((!curCurated && bCurated) || (curRec.status !== 'verified' && bRec.status === 'verified')) {
        mergedRes = mergePreservingMetadata(bRec, Object.assign({}, curRec, {
          file_hash: curRec.file_hash,
          filename: curRec.filename,
          relative_path: curRec.relative_path,
          unc_path: curRec.unc_path,
          file_type: curRec.file_type,
          modified_date: curRec.modified_date,
          extracted_text: curRec.extracted_text
        }));
      } else {
        mergedRes = mergePreservingMetadata(curRec, Object.assign({}, bRec, {
          status: 'needs_metadata',
          file_hash: curRec.file_hash,
          filename: curRec.filename,
          relative_path: curRec.relative_path,
          unc_path: curRec.unc_path,
          file_type: curRec.file_type,
          modified_date: curRec.modified_date,
          extracted_text: curRec.extracted_text
        }));
      }

      if (recordMetadataFingerprint(mergedRes.record) !== beforeFp || (mergedRes.record.extracted_text.length > curRec.extracted_text.length)) {
        nextRecords[targetHash] = mergedRes.record;
        metadataRecoveredCount += 1;
        restoredHashes.push(targetHash);
      } else {
        unchangedCount += 1;
      }
    });

    // Populate metadata_vault from backup vault, deleted_archive, and active records
    Object.keys(parsed.metadata_vault || {}).forEach(function (vh) {
      var bVal = normalizeRecord(parsed.metadata_vault[vh], vh);
      if (!bVal.file_hash || !hasCuratedMetadata(bVal)) return;
      nextVault[bVal.file_hash] = nextVault[bVal.file_hash]
        ? mergePreservingMetadata(nextVault[bVal.file_hash], bVal).record
        : bVal;
    });
    Object.keys(parsed.deleted_archive || {}).forEach(function (dh) {
      var ent = parsed.deleted_archive[dh];
      var dRec = ent && ent.record ? normalizeRecord(ent.record, dh) : normalizeRecord(ent, dh);
      if (dRec.file_hash && hasCuratedMetadata(dRec)) {
        nextVault[dRec.file_hash] = nextVault[dRec.file_hash]
          ? mergePreservingMetadata(nextVault[dRec.file_hash], dRec).record
          : dRec;
      }
    });
    Object.keys(nextRecords).forEach(function (rh) {
      if (hasCuratedMetadata(nextRecords[rh])) {
        nextVault[rh] = nextVault[rh]
          ? mergePreservingMetadata(nextVault[rh], nextRecords[rh]).record
          : nextRecords[rh];
      }
    });

    return {
      nextRecords: nextRecords,
      nextVault: nextVault,
      restoredMissingCount: restoredMissingCount,
      metadataRecoveredCount: metadataRecoveredCount,
      overwrittenCount: overwrittenCount,
      unchangedCount: unchangedCount,
      restoredHashes: restoredHashes,
      totalBackupRecords: backupKeys.length,
      suggestedUncBase: String(parsed.base_unc_path || '').trim()
    };
  }

  function isPlaceholderUncBase(basePath) {
    var s = String(basePath || '').trim();
    return !s || /^\\\\fileserver(?:\\|$)/i.test(s);
  }

  function encodeUtf8Bytes(str) {
    var s = String(str == null ? '' : str);
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(s);
    }
    var utf8 = unescape(encodeURIComponent(s));
    var out = new Uint8Array(utf8.length);
    for (var i = 0; i < utf8.length; i += 1) {
      out[i] = utf8.charCodeAt(i);
    }
    return out;
  }

  function toUint8Array(data) {
    if (data instanceof Uint8Array) return data;
    if (typeof ArrayBuffer !== 'undefined' && data instanceof ArrayBuffer) return new Uint8Array(data);
    if (data && typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView(data)) {
      return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    }
    if (typeof data === 'string') return encodeUtf8Bytes(data);
    if (Array.isArray(data)) return new Uint8Array(data);
    return new Uint8Array(0);
  }

  function normalizeFilenameKey(name) {
    var base = String(name || '').trim().replace(/^.*[\\/]/, '');
    return base.replace(/\s+/g, ' ').toLowerCase();
  }

  function normalizeStemKey(name) {
    var base = normalizeFilenameKey(name).replace(/\.[^.]+$/, '');
    return base.replace(/[^a-z0-9]+/g, ' ').trim();
  }

  return {
    THEME_STORAGE_KEY: THEME_STORAGE_KEY,
    OVERLAY_STORAGE_KEY: OVERLAY_STORAGE_KEY,
    UNC_STORAGE_KEY: UNC_STORAGE_KEY,
    HANDLE_DB_NAME: HANDLE_DB_NAME,
    HANDLE_STORE_NAME: HANDLE_STORE_NAME,
    HANDLE_KEY: HANDLE_KEY,
    DATA_DB_NAME: DATA_DB_NAME,
    DATA_KV_STORE: DATA_KV_STORE,
    DATA_BLOB_STORE: DATA_BLOB_STORE,
    DATA_OVERLAY_KEY: DATA_OVERLAY_KEY,
    MAX_IDB_BLOB_BYTES: MAX_IDB_BLOB_BYTES,
    COPILOT_LOCATION_KEY: COPILOT_LOCATION_KEY,
    DELETED_STORAGE_KEY: DELETED_STORAGE_KEY,
    METADATA_VAULT_KEY: METADATA_VAULT_KEY,
    DELETED_ARCHIVE_KEY: DELETED_ARCHIVE_KEY,
    LAST_SCAN_STORAGE_KEY: LAST_SCAN_STORAGE_KEY,
    PINNED_STORAGE_KEY: PINNED_STORAGE_KEY,
    DOSSIER_SNAPSHOT_KEY: DOSSIER_SNAPSHOT_KEY,
    DATA_VAULT_KEY: DATA_VAULT_KEY,
    DATA_DELETED_ARCHIVE_KEY: DATA_DELETED_ARCHIVE_KEY,
    SHARED_CATALOG_FILENAME: SHARED_CATALOG_FILENAME,
    SHARED_FOLDER_META_KEY: SHARED_FOLDER_META_KEY,
    SHARED_CATALOG_STORAGE_KEY: SHARED_CATALOG_STORAGE_KEY,
    DATA_SHARED_CATALOG_KEY: DATA_SHARED_CATALOG_KEY,
    DATA_SHARED_DELETED_KEY: DATA_SHARED_DELETED_KEY,
    DEMO_SAMPLE_HASHES: DEMO_SAMPLE_HASHES,
    isDemoSampleHash: isDemoSampleHash,
    formatSavedFolderLabel: formatSavedFolderLabel,
    ensureDirectoryPermission: ensureDirectoryPermission,
    canUseShowDirectoryPicker: canUseShowDirectoryPicker,
    createHandleStore: createHandleStore,
    createDataStore: createDataStore,
    SUPPORTED_EXT_RE: SUPPORTED_EXT_RE,
    isIgnoredSegment: isIgnoredSegment,
    extractRelativePathsFromFileList: extractRelativePathsFromFileList,
    DEFAULT_CATEGORIES: DEFAULT_CATEGORIES,
    fnv128Hex: fnv128Hex,
    computeFastFileId: computeFastFileId,
    shouldAutoExtractText: shouldAutoExtractText,
    cleanTitleFromFilename: cleanTitleFromFilename,
    stripOuterQuotes: stripOuterQuotes,
    buildUncPath: buildUncPath,
    getMimeTypeForFileType: getMimeTypeForFileType,
    buildFileUrl: buildFileUrl,
    resolveOpenAction: resolveOpenAction,
    normalizeTags: normalizeTags,
    flattenExtractedText: flattenExtractedText,
    normalizeSeverity: normalizeSeverity,
    normalizeAffectedSpecs: normalizeAffectedSpecs,
    extractSpecReferences: extractSpecReferences,
    buildSpecFinderUrl: buildSpecFinderUrl,
    findRelatedLessons: findRelatedLessons,
    normalizeRecord: normalizeRecord,
    hasDistinctFolderOrigin: hasDistinctFolderOrigin,
    normalizeLinkedFolders: normalizeLinkedFolders,
    normalizeTombstonesMap: normalizeTombstonesMap,
    normalizeCatalog: normalizeCatalog,
    parseSearchQuery: parseSearchQuery,
    buildLessonSearchEntry: buildLessonSearchEntry,
    scoreLessonRelevance: scoreLessonRelevance,
    findTextSnippet: findTextSnippet,
    serializeLessonsUrlState: serializeLessonsUrlState,
    parseLessonsUrlState: parseLessonsUrlState,
    filterLessons: filterLessons,
    CATEGORY_META: CATEGORY_META,
    applyRecordDeletion: applyRecordDeletion,
    buildTopicFacetSummary: buildTopicFacetSummary,
    buildAiPrompt: buildAiPrompt,
    parseAiMetadataResponse: parseAiMetadataResponse,
    buildContributionFilename: buildContributionFilename,
    buildContributionPayload: buildContributionPayload,
    buildAiBatchPayload: buildAiBatchPayload,
    normRelKey: normRelKey,
    isRelativePathSuffix: isRelativePathSuffix,
    hasCuratedMetadata: hasCuratedMetadata,
    mergePreservingMetadata: mergePreservingMetadata,
    findExistingMetadataMatch: findExistingMetadataMatch,
    classifyDiscoveredFile: classifyDiscoveredFile,
    findExistingRecordMatch: findExistingRecordMatch,
    deduplicateRecordMap: deduplicateRecordMap,
    buildCatalogBackupPayload: buildCatalogBackupPayload,
    buildPortableCatalogJs: buildPortableCatalogJs,
    parseCatalogBackupPayload: parseCatalogBackupPayload,
    extractSharedFolderEntriesFromFileList: extractSharedFolderEntriesFromFileList,
    parseSharedCatalogPayload: parseSharedCatalogPayload,
    parseSharedContributionFile: parseSharedContributionFile,
    buildDeleteContributionPayload: buildDeleteContributionPayload,
    buildRestoreContributionPayload: buildRestoreContributionPayload,
    buildSharedCatalogJsonPayload: buildSharedCatalogJsonPayload,
    isRecordSuppressedByTombstone: isRecordSuppressedByTombstone,
    mergeSharedFolderCatalog: mergeSharedFolderCatalog,
    mergeSiteBaselineCatalog: mergeSiteBaselineCatalog,
    recordMetadataFingerprint: recordMetadataFingerprint,
    planCatalogBackupRestore: planCatalogBackupRestore,
    isPlaceholderUncBase: isPlaceholderUncBase,
    encodeUtf8Bytes: encodeUtf8Bytes,
    toUint8Array: toUint8Array,
    normalizeFilenameKey: normalizeFilenameKey,
    normalizeStemKey: normalizeStemKey
  };
}));
