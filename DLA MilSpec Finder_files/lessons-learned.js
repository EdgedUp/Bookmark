/*
 * DLA MilSpec Finder — Lessons Learned & Presentations Engine + Zero-Backend UI
 * Works cleanly over file:// or HTTP with zero external CDNs and zero innerHTML sinks.
 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.LessonsLearned = api;
  }
}(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  var THEME_STORAGE_KEY = 'dla-milspec-theme-v1';
  var OVERLAY_STORAGE_KEY = 'dla_lessons_local_overlay_v1';
  var UNC_STORAGE_KEY = 'dla_lessons_unc_base_v1';
  var HANDLE_DB_NAME = 'dla_lessons_dir_handles_v1';
  var HANDLE_STORE_NAME = 'handles';
  var HANDLE_KEY = 'active_folder';
  var COPILOT_LOCATION_KEY = 'dla_lessons_copilot_location_v1';
  var DELETED_STORAGE_KEY = 'dla_lessons_deleted_v1';

  function formatSavedFolderLabel(folderName) {
    var clean = String(folderName || '').trim();
    if (!clean) return 'Rescan Saved Folder';
    var shortName = clean.length > 22 ? (clean.slice(0, 21) + '…') : clean;
    return 'Rescan "' + shortName + '"';
  }

  function ensureDirectoryPermission(handle) {
    if (!handle) return Promise.resolve({ granted: false, mode: 'denied' });
    if (typeof handle.queryPermission !== 'function' && typeof handle.requestPermission !== 'function') {
      return Promise.resolve({ granted: true, mode: 'readwrite' });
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

  // FIPS 180-4 SHA-256 pure-JS implementation for reliable file:// hashing without secure context
  var SHA256_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function rotr(x, n) {
    return (x >>> n) | (x << (32 - n));
  }

  function sha256Bytes(bytes) {
    var data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
    var bitLen = data.length * 8;
    var paddedLen = Math.ceil((data.length + 9) / 64) * 64;
    var padded = new Uint8Array(paddedLen);
    padded.set(data);
    padded[data.length] = 0x80;
    var view = new DataView(padded.buffer);
    view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
    view.setUint32(paddedLen - 4, bitLen >>> 0, false);

    var h0 = 0x6a09e667;
    var h1 = 0xbb67ae85;
    var h2 = 0x3c6ef372;
    var h3 = 0xa54ff53a;
    var h4 = 0x510e527f;
    var h5 = 0x9b05688c;
    var h6 = 0x1f83d9ab;
    var h7 = 0x5be0cd19;
    var w = new Uint32Array(64);

    for (var offset = 0; offset < paddedLen; offset += 64) {
      var i;
      for (i = 0; i < 16; i += 1) {
        w[i] = view.getUint32(offset + i * 4, false);
      }
      for (i = 16; i < 64; i += 1) {
        var s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        var s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      var a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (i = 0; i < 64; i += 1) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ ((~e) & g);
        var temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + temp1) >>> 0;
        d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0;
      h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0;
      h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }

    var words = [h0, h1, h2, h3, h4, h5, h6, h7];
    var hex = '';
    for (var j = 0; j < words.length; j += 1) {
      hex += ('00000000' + words[j].toString(16)).slice(-8);
    }
    return hex;
  }

  function computeFileSha256(file) {
    return Promise.resolve(file.arrayBuffer()).then(function (buf) {
      var u8 = new Uint8Array(buf);
      if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
        return crypto.subtle.digest('SHA-256', u8).then(function (digest) {
          var arr = new Uint8Array(digest);
          var out = '';
          for (var i = 0; i < arr.length; i += 1) {
            out += ('00' + arr[i].toString(16)).slice(-2);
          }
          return out;
        }).catch(function () {
          return sha256Bytes(u8);
        });
      }
      return sha256Bytes(u8);
    });
  }

  function cleanTitleFromFilename(filename) {
    var stem = String(filename || '').replace(/\.[^.]+$/, '');
    var cleaned = stem.replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim();
    return cleaned || String(filename || 'Untitled Presentation');
  }

  function buildUncPath(baseUnc, relativePath) {
    var base = String(baseUnc || '').trim().replace(/[\\/]+$/, '');
    var rel = String(relativePath || '').trim().replace(/\//g, '\\').replace(/^\\+/, '');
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
    var s = String(pathStr || '').trim();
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
      status: status
    };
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
      records: recMap
    };
  }

  function findTextSnippet(record, query) {
    var q = String(query || '').trim().toLowerCase();
    if (!q || !record || !Array.isArray(record.extracted_text)) return null;
    for (var i = 0; i < record.extracted_text.length; i += 1) {
      var pg = record.extracted_text[i];
      var txt = String((pg && pg.text) || '');
      var idx = txt.toLowerCase().indexOf(q);
      if (idx !== -1) {
        var start = Math.max(0, idx - 45);
        var end = Math.min(txt.length, idx + q.length + 95);
        var prefix = start > 0 ? '…' : '';
        var suffix = end < txt.length ? '…' : '';
        return {
          slide_or_page: pg.slide_or_page || (i + 1),
          excerpt: prefix + txt.slice(start, end).replace(/\s+/g, ' ').trim() + suffix
        };
      }
    }
    return null;
  }

  function filterLessons(recordsInput, filters) {
    var f = filters || {};
    var records = Array.isArray(recordsInput)
      ? recordsInput
      : Object.keys(recordsInput || {}).map(function (k) { return recordsInput[k]; });
    var query = String(f.query || '').trim().toLowerCase();
    var terms = query ? query.split(/\s+/).filter(Boolean) : [];
    var cat = String(f.category || 'all');
    var prog = String(f.program || 'all');
    var topic = String(f.topic || 'all').trim().toLowerCase();
    var ftype = String(f.fileType || 'all').toLowerCase();
    var tag = String(f.tag || 'all').toLowerCase();
    var status = String(f.status || 'all').toLowerCase();

    var filtered = records.filter(function (rec) {
      if (!rec) return false;
      if (cat === '__uncategorized__') {
        if (String(rec.category || '').trim()) return false;
      } else if (cat !== 'all' && rec.category !== cat) {
        return false;
      }
      if (prog !== 'all' && rec.program_or_system !== prog) return false;
      if (topic !== 'all' && String(rec.topic_or_component || '').trim().toLowerCase() !== topic) return false;
      if (ftype !== 'all' && String(rec.file_type || '').toLowerCase() !== ftype) return false;
      if (status !== 'all' && String(rec.status || '').toLowerCase() !== status) return false;
      if (tag !== 'all') {
        var hasTag = (rec.tags || []).some(function (t) { return t.toLowerCase() === tag; });
        if (!hasTag) return false;
      }
      if (terms.length) {
        var haystack = [
          rec.title,
          rec.filename,
          rec.relative_path,
          rec.category,
          rec.program_or_system,
          rec.topic_or_component,
          rec.root_cause,
          rec.key_takeaway,
          rec.ai_summary,
          rec.contributor,
          (rec.tags || []).join(' '),
          flattenExtractedText(rec.extracted_text)
        ].join(' \n ').toLowerCase();
        for (var i = 0; i < terms.length; i += 1) {
          if (haystack.indexOf(terms[i]) === -1) return false;
        }
      }
      return true;
    });

    var sortBy = String(f.sortBy || 'needs_first').toLowerCase();

    return filtered.sort(function (a, b) {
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
      status: nextStatus
    };
  }

  function buildAiBatchPayload(recordsInput) {
    var list = Array.isArray(recordsInput)
      ? recordsInput
      : Object.keys(recordsInput || {}).map(function (k) { return recordsInput[k]; });
    var pending = list.filter(function (r) { return r && r.status === 'needs_metadata'; });
    return {
      instructions: 'Return a JSON array or {"records": {"<file_hash>": { ... }}} populating title, category, program_or_system, topic_or_component, root_cause, key_takeaway, ai_summary, tags, status="verified".',
      exported_at: new Date().toISOString(),
      pending_count: pending.length,
      records: pending
    };
  }

  function isPlaceholderUncBase(basePath) {
    var s = String(basePath || '').trim();
    return !s || /^\\\\fileserver(?:\\|$)/i.test(s);
  }

  function parseZipEntries(u8) {
    var bytes = u8 instanceof Uint8Array ? u8 : new Uint8Array(u8 || []);
    if (bytes.length < 22) return [];
    var minOff = Math.max(0, bytes.length - 65557);
    var eocdOff = -1;
    for (var i = bytes.length - 22; i >= minOff; i -= 1) {
      if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
        var cmtLen = bytes[i + 20] | (bytes[i + 21] << 8);
        if (i + 22 + cmtLen === bytes.length) {
          eocdOff = i;
          break;
        }
      }
    }
    if (eocdOff === -1) return [];
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var cdSize = dv.getUint32(eocdOff + 12, true);
    var cdOffset = dv.getUint32(eocdOff + 16, true);
    if (cdOffset + cdSize > bytes.length) return [];

    var dec = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;
    var entries = [];
    var pos = cdOffset;
    var cdEnd = cdOffset + cdSize;
    while (pos + 46 <= cdEnd) {
      if (dv.getUint32(pos, true) !== 0x02014b50) break;
      var compMethod = dv.getUint16(pos + 10, true);
      var compSize = dv.getUint32(pos + 20, true);
      var fnameLen = dv.getUint16(pos + 28, true);
      var extraLen = dv.getUint16(pos + 30, true);
      var commentLen = dv.getUint16(pos + 32, true);
      var localOff = dv.getUint32(pos + 42, true);
      if (pos + 46 + fnameLen > cdEnd) break;
      var nameBytes = bytes.subarray(pos + 46, pos + 46 + fnameLen);
      var name = dec ? dec.decode(nameBytes) : Array.prototype.map.call(nameBytes, function (b) { return String.fromCharCode(b); }).join('');
      pos += 46 + fnameLen + extraLen + commentLen;

      if (localOff + 30 <= bytes.length && dv.getUint32(localOff, true) === 0x04034b50) {
        var locNameLen = dv.getUint16(localOff + 26, true);
        var locExtraLen = dv.getUint16(localOff + 28, true);
        var dataStart = localOff + 30 + locNameLen + locExtraLen;
        var dataEnd = dataStart + compSize;
        if (dataStart >= 0 && dataEnd <= bytes.length) {
          entries.push({
            name: name,
            compression: compMethod,
            data: bytes.subarray(dataStart, dataEnd)
          });
        }
      }
    }
    return entries;
  }

  function inflateRawBytes(compBytes, compression) {
    if (compression === 0) return Promise.resolve(compBytes);
    if (compression !== 8) {
      return Promise.reject(new Error('Unsupported ZIP compression method: ' + compression));
    }
    if (typeof DecompressionStream !== 'undefined' && typeof ReadableStream !== 'undefined' && typeof Response !== 'undefined') {
      try {
        var stream = new ReadableStream({
          start: function (controller) {
            controller.enqueue(compBytes);
            controller.close();
          }
        }).pipeThrough(new DecompressionStream('deflate-raw'));
        return new Response(stream).arrayBuffer().then(function (buf) {
          return new Uint8Array(buf);
        });
      } catch (err) {
        return Promise.reject(err);
      }
    }
    if (typeof require === 'function') {
      try {
        var zlib = require('zlib');
        var outBuf = zlib.inflateRawSync(compBytes);
        return Promise.resolve(new Uint8Array(outBuf.buffer, outBuf.byteOffset, outBuf.byteLength));
      } catch (zErr) {
        return Promise.reject(zErr);
      }
    }
    return Promise.reject(new Error('Deflate decompression unavailable in this environment'));
  }

  function decodeXmlEntities(str) {
    return String(str || '')
      .replace(/&#x([0-9a-fA-F]+);/g, function (_m, hex) { return String.fromCodePoint(parseInt(hex, 16)); })
      .replace(/&#(\d+);/g, function (_m, dec) { return String.fromCodePoint(parseInt(dec, 10)); })
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');
  }

  function extractXmlParagraphs(xmlStr) {
    var s = String(xmlStr || '');
    if (!s) return '';
    if (typeof DOMParser !== 'undefined') {
      try {
        var doc = new DOMParser().parseFromString(s, 'application/xml');
        if (doc && !doc.querySelector('parsererror')) {
          var all = doc.getElementsByTagName('*');
          var lines = [];
          for (var i = 0; i < all.length; i += 1) {
            var node = all[i];
            if (node.localName === 'p') {
              var sub = node.getElementsByTagName('*');
              var chunks = [];
              for (var j = 0; j < sub.length; j += 1) {
                if (sub[j].localName === 't' && sub[j].textContent) {
                  chunks.push(sub[j].textContent);
                }
              }
              var line = chunks.join('').replace(/\s+/g, ' ').trim();
              if (line) lines.push(line);
            }
          }
          if (lines.length) return lines.join('\n');
        }
      } catch (_domErr) { /* fall back to regex parser */ }
    }
    var outLines = [];
    var pRe = /<(?:\w+:)?p\b[^>]*>([\s\S]*?)<\/(?:\w+:)?p>/g;
    var pMatch;
    while ((pMatch = pRe.exec(s)) !== null) {
      var tRe = /<(?:\w+:)?t\b[^>]*>([\s\S]*?)<\/(?:\w+:)?t>/g;
      var tMatch;
      var tChunks = [];
      while ((tMatch = tRe.exec(pMatch[1])) !== null) {
        tChunks.push(decodeXmlEntities(tMatch[1]));
      }
      var cleaned = tChunks.join('').replace(/\s+/g, ' ').trim();
      if (cleaned) outLines.push(cleaned);
    }
    return outLines.join('\n');
  }

  function extractDocxPagesFromXml(xmlStr) {
    var s = String(xmlStr || '');
    if (!s) return [{ slide_or_page: 1, text: '(Empty document)' }];
    if (typeof DOMParser !== 'undefined') {
      try {
        var doc = new DOMParser().parseFromString(s, 'application/xml');
        if (doc && !doc.querySelector('parsererror')) {
          var pages = [[]];
          var all = doc.getElementsByTagName('*');
          for (var i = 0; i < all.length; i += 1) {
            var node = all[i];
            if (node.localName === 'p') {
              var sub = node.getElementsByTagName('*');
              var pChunks = [];
              for (var j = 0; j < sub.length; j += 1) {
                var sn = sub[j];
                if (sn.localName === 't' && sn.textContent) {
                  pChunks.push(sn.textContent);
                } else if (sn.localName === 'br') {
                  var bType = sn.getAttribute('w:type') || sn.getAttribute('type') || '';
                  if (bType === 'page') {
                    var before = pChunks.join('').replace(/\s+/g, ' ').trim();
                    if (before) { pages[pages.length - 1].push(before); pChunks = []; }
                    pages.push([]);
                  }
                } else if (sn.localName === 'lastRenderedPageBreak') {
                  var beforeLb = pChunks.join('').replace(/\s+/g, ' ').trim();
                  if (beforeLb) { pages[pages.length - 1].push(beforeLb); pChunks = []; }
                  if (pages[pages.length - 1].length) pages.push([]);
                }
              }
              var line = pChunks.join('').replace(/\s+/g, ' ').trim();
              if (line) pages[pages.length - 1].push(line);
            }
          }
          var domOut = [];
          for (var k = 0; k < pages.length; k += 1) {
            var joined = pages[k].join('\n').trim();
            if (joined || k === 0) domOut.push({ slide_or_page: k + 1, text: joined || '(Empty document)' });
          }
          return domOut;
        }
      } catch (_domErr) { /* fall back */ }
    }
    var rawChunks = s.split(/<(?:w:)?(?:br\b[^>]*type=["']page["'][^>]*|lastRenderedPageBreak\b[^>]*)\/?>/i);
    var fbOut = [];
    for (var pIdx = 0; pIdx < rawChunks.length; pIdx += 1) {
      var pgTxt = extractXmlParagraphs(rawChunks[pIdx]);
      if (pgTxt || pIdx === 0) {
        fbOut.push({ slide_or_page: pIdx + 1, text: pgTxt || '(Empty document)' });
      }
    }
    return fbOut;
  }

  function decodeZipEntryText(entry) {
    if (!entry || !entry.data || entry.data.length > 15 * 1024 * 1024) {
      return Promise.resolve('');
    }
    return inflateRawBytes(entry.data, entry.compression).then(function (u8) {
      if (u8.length > 15 * 1024 * 1024) return '';
      if (typeof TextDecoder !== 'undefined') {
        return new TextDecoder('utf-8').decode(u8);
      }
      var out = '';
      for (var i = 0; i < u8.length; i += 1) out += String.fromCharCode(u8[i]);
      return out;
    }).catch(function () {
      return '';
    });
  }

  function extractPptxTextFromBytes(u8) {
    var entries = parseZipEntries(u8);
    if (!entries.length) return Promise.resolve([]);
    var slides = [];
    var notesMap = {};
    entries.forEach(function (ent) {
      var sm = /^ppt\/slides\/slide(\d+)\.xml$/.exec(ent.name);
      if (sm) slides.push({ num: parseInt(sm[1], 10), entry: ent });
      var nm = /^ppt\/notesSlides\/notesSlide(\d+)\.xml$/.exec(ent.name);
      if (nm) notesMap[parseInt(nm[1], 10)] = ent;
    });
    if (!slides.length) return Promise.resolve([]);
    slides.sort(function (a, b) { return a.num - b.num; });

    var pages = [];
    return slides.reduce(function (chain, item) {
      return chain.then(function () {
        return decodeZipEntryText(item.entry).then(function (slideXml) {
          var slideText = extractXmlParagraphs(slideXml);
          var noteEnt = notesMap[item.num];
          if (!noteEnt) {
            pages.push({ slide_or_page: item.num, text: slideText || '(Empty slide)' });
            return;
          }
          return decodeZipEntryText(noteEnt).then(function (noteXml) {
            var rawNotes = extractXmlParagraphs(noteXml);
            var noteLines = rawNotes ? rawNotes.split('\n').filter(function (ln) {
              var tr = ln.trim();
              return tr && tr !== String(item.num);
            }) : [];
            var notesPart = noteLines.length ? ('\n[Speaker Notes] ' + noteLines.join(' ')) : '';
            var combined = (slideText + notesPart).trim();
            pages.push({ slide_or_page: item.num, text: combined || '(Empty slide)' });
          });
        });
      });
    }, Promise.resolve()).then(function () {
      return pages;
    }).catch(function () {
      return [];
    });
  }

  function extractDocxTextFromBytes(u8) {
    var entries = parseZipEntries(u8);
    if (!entries.length) return Promise.resolve([]);
    var docEntry = null;
    for (var i = 0; i < entries.length; i += 1) {
      if (entries[i].name === 'word/document.xml') {
        docEntry = entries[i];
        break;
      }
    }
    if (!docEntry) return Promise.resolve([]);
    return decodeZipEntryText(docEntry).then(function (xmlStr) {
      if (!xmlStr) return [];
      return extractDocxPagesFromXml(xmlStr);
    }).catch(function () {
      return [];
    });
  }

  function inflateZlibBytes(compBytes) {
    if (typeof DecompressionStream !== 'undefined' && typeof ReadableStream !== 'undefined' && typeof Response !== 'undefined') {
      try {
        var stream = new ReadableStream({
          start: function (controller) {
            controller.enqueue(compBytes);
            controller.close();
          }
        }).pipeThrough(new DecompressionStream('deflate'));
        return new Response(stream).arrayBuffer().then(function (buf) {
          return new Uint8Array(buf);
        }).catch(function (streamErr) {
          if (typeof require === 'function') {
            var zlibFallback = require('zlib');
            var outFallback = zlibFallback.inflateSync(compBytes);
            return new Uint8Array(outFallback.buffer, outFallback.byteOffset, outFallback.byteLength);
          }
          return Promise.reject(streamErr);
        });
      } catch (err) {
        return Promise.reject(err);
      }
    }
    if (typeof require === 'function') {
      try {
        var zlib = require('zlib');
        var outBuf = zlib.inflateSync(compBytes);
        return Promise.resolve(new Uint8Array(outBuf.buffer, outBuf.byteOffset, outBuf.byteLength));
      } catch (zErr) {
        return Promise.reject(zErr);
      }
    }
    return Promise.reject(new Error('Zlib decompression unavailable in this environment'));
  }

  function decodePdfLiteralString(raw) {
    var s = String(raw || '');
    var out = '';
    for (var i = 0; i < s.length; i += 1) {
      var ch = s.charAt(i);
      if (ch !== '\\') {
        out += ch;
        continue;
      }
      i += 1;
      if (i >= s.length) break;
      var esc = s.charAt(i);
      if (esc === 'n') out += '\n';
      else if (esc === 'r') out += ' ';
      else if (esc === 't') out += ' ';
      else if (esc === 'b') out += '';
      else if (esc === 'f') out += ' ';
      else if (esc === '(' || esc === ')' || esc === '\\') out += esc;
      else if (esc >= '0' && esc <= '7') {
        var oct = esc;
        if (i + 1 < s.length && s.charAt(i + 1) >= '0' && s.charAt(i + 1) <= '7') {
          oct += s.charAt(i + 1);
          i += 1;
          if (i + 1 < s.length && s.charAt(i + 1) >= '0' && s.charAt(i + 1) <= '7') {
            oct += s.charAt(i + 1);
            i += 1;
          }
        }
        var code = parseInt(oct, 8);
        if (code >= 32) out += String.fromCharCode(code);
      } else if (esc === '\r' && i + 1 < s.length && s.charAt(i + 1) === '\n') {
        i += 1;
      } else if (esc !== '\n' && esc !== '\r') {
        out += esc;
      }
    }
    return out;
  }

  function extractPdfLiteralsFromSegment(seg) {
    var parts = [];
    var i = 0;
    while (i < seg.length) {
      if (seg.charAt(i) === '(') {
        var depth = 1;
        var j = i + 1;
        var raw = '';
        while (j < seg.length && depth > 0) {
          var c = seg.charAt(j);
          if (c === '\\' && j + 1 < seg.length) {
            raw += c + seg.charAt(j + 1);
            j += 2;
            continue;
          }
          if (c === '(') depth += 1;
          else if (c === ')') depth -= 1;
          if (depth > 0) raw += c;
          j += 1;
        }
        var decoded = decodePdfLiteralString(raw);
        if (decoded) parts.push(decoded);
        i = j;
      } else {
        i += 1;
      }
    }
    return parts.join(' ');
  }

  function extractTextFromPdfContentStream(streamStr) {
    var s = String(streamStr || '');
    if (!s) return '';
    var btRe = /\bBT\b([\s\S]*?)\bET\b/g;
    var chunks = [];
    var btMatch;
    while ((btMatch = btRe.exec(s)) !== null) {
      var extracted = extractPdfLiteralsFromSegment(btMatch[1]);
      if (extracted) chunks.push(extracted);
    }
    var joined = chunks.join(' ').replace(/\s+/g, ' ').trim();
    return joined;
  }

  function isReadableExtractedText(txt) {
    var s = String(txt || '').replace(/\s+/g, ' ').trim();
    if (s.length < 15) return false;
    var printable = 0;
    for (var i = 0; i < s.length; i += 1) {
      var c = s.charCodeAt(i);
      if ((c >= 32 && c <= 126) || c === 181 || c === 176 || c === 177 || c === 8211 || c === 8212 || c === 8217 || c === 8220 || c === 8221) {
        printable += 1;
      }
    }
    if ((printable / s.length) < 0.72) return false;
    var words = s.match(/[a-zA-Z0-9]{2,}/g);
    return Boolean(words && words.length >= 3);
  }

  function extractPdfTextFromBytes(u8) {
    var bytes = u8 instanceof Uint8Array ? u8 : new Uint8Array(u8 || []);
    if (bytes.length < 20) return Promise.resolve([]);
    var capBytes = bytes.length > 20 * 1024 * 1024 ? bytes.subarray(0, 20 * 1024 * 1024) : bytes;
    var latin = '';
    if (typeof TextDecoder !== 'undefined') {
      try {
        latin = new TextDecoder('latin1').decode(capBytes);
      } catch (_tdErr) {
        latin = '';
      }
    }
    if (!latin) {
      var chs = [];
      for (var b = 0; b < capBytes.length; b += 1) chs.push(String.fromCharCode(capBytes[b]));
      latin = chs.join('');
    }
    if (latin.indexOf('%PDF-') === -1) return Promise.resolve([]);

    var candidates = [];
    var searchPos = 0;
    while (candidates.length < 40) {
      var stIdx = latin.indexOf('stream', searchPos);
      if (stIdx === -1) break;
      searchPos = stIdx + 6;
      if (stIdx >= 3 && latin.slice(stIdx - 3, stIdx) === 'end') continue;
      if (stIdx > 0 && !/[\s>\]\/]/.test(latin.charAt(stIdx - 1))) continue;

      var dataStart = -1;
      if (latin.slice(stIdx, stIdx + 8) === 'stream\r\n') dataStart = stIdx + 8;
      else if (latin.slice(stIdx, stIdx + 7) === 'stream\n') dataStart = stIdx + 7;
      else if (latin.slice(stIdx, stIdx + 7) === 'stream\r') dataStart = stIdx + 7;
      if (dataStart === -1) continue;

      var endIdx = latin.indexOf('endstream', dataStart);
      if (endIdx === -1) break;
      searchPos = endIdx + 9;

      var dataEnd = endIdx;
      if (dataEnd > dataStart && capBytes[dataEnd - 1] === 10) dataEnd -= 1;
      if (dataEnd > dataStart && capBytes[dataEnd - 1] === 13) dataEnd -= 1;
      if (dataEnd <= dataStart || (dataEnd - dataStart) > 4 * 1024 * 1024) continue;

      var dictHeader = latin.slice(Math.max(0, stIdx - 360), stIdx);
      if (/\/(?:Image|DCTDecode|JPXDecode|CCITTFaxDecode|JBIG2Decode|Crypt|FontFile\d?)\b/.test(dictHeader)) {
        continue;
      }
      candidates.push({
        isFlate: /\/FlateDecode\b/.test(dictHeader),
        slice: capBytes.subarray(dataStart, dataEnd),
        rawLatin: latin.slice(dataStart, dataEnd)
      });
    }

    if (!candidates.length) return Promise.resolve([]);
    var pages = [];
    var totalChars = 0;
    return candidates.reduce(function (chain, cand) {
      return chain.then(function () {
        if (pages.length >= 25 || totalChars >= 40000) return;
        var streamTextPromise = cand.isFlate
          ? inflateZlibBytes(cand.slice).then(function (outBytes) {
              if (typeof TextDecoder !== 'undefined') return new TextDecoder('latin1').decode(outBytes);
              var arr = [];
              for (var k = 0; k < outBytes.length; k += 1) arr.push(String.fromCharCode(outBytes[k]));
              return arr.join('');
            }).catch(function () { return ''; })
          : Promise.resolve(cand.rawLatin);

        return streamTextPromise.then(function (contentStr) {
          if (!contentStr || contentStr.indexOf('BT') === -1) return;
          var txt = extractTextFromPdfContentStream(contentStr);
          if (isReadableExtractedText(txt)) {
            pages.push({ slide_or_page: pages.length + 1, text: txt });
            totalChars += txt.length;
          }
        });
      });
    }, Promise.resolve()).then(function () {
      return pages;
    }).catch(function () {
      return [];
    });
  }

  function extractTextFromBrowserFile(fileObj, fileType) {
    var ft = String(fileType || '').trim().toLowerCase();
    if (!fileObj || (ft !== 'pptx' && ft !== 'docx' && ft !== 'pdf') || typeof fileObj.arrayBuffer !== 'function') {
      return Promise.resolve([]);
    }
    return fileObj.arrayBuffer().then(function (buf) {
      var u8 = new Uint8Array(buf);
      if (ft === 'pptx') return extractPptxTextFromBytes(u8);
      if (ft === 'docx') return extractDocxTextFromBytes(u8);
      return extractPdfTextFromBytes(u8);
    }).catch(function () {
      return [];
    });
  }

  function sanitizeBatchPatch(obj) {
    var src = obj || {};
    var patch = {};
    if (src.title != null && String(src.title).trim()) patch.title = String(src.title).trim();
    if (src.category != null && String(src.category).trim()) patch.category = String(src.category).trim();
    if (src.program_or_system != null && String(src.program_or_system).trim()) patch.program_or_system = String(src.program_or_system).trim();
    if (src.topic_or_component != null && String(src.topic_or_component).trim()) patch.topic_or_component = String(src.topic_or_component).trim();
    if (src.root_cause != null && String(src.root_cause).trim()) patch.root_cause = String(src.root_cause).trim();
    if (src.key_takeaway != null && String(src.key_takeaway).trim()) patch.key_takeaway = String(src.key_takeaway).trim();
    if (src.ai_summary != null && String(src.ai_summary).trim()) patch.ai_summary = String(src.ai_summary).trim();
    if (src.tags !== undefined) {
      var normTags = normalizeTags(src.tags);
      if (normTags.length) patch.tags = normTags;
    }
    if (src.contributor != null && String(src.contributor).trim()) patch.contributor = String(src.contributor).trim();
    if (src.status != null && String(src.status).trim()) {
      var st = String(src.status).trim().toLowerCase();
      patch.status = st === 'needs_metadata' ? 'needs_metadata' : 'verified';
    }
    return patch;
  }

  function normalizeFilenameKey(name) {
    var base = String(name || '').trim().replace(/^.*[\\/]/, '');
    return base.replace(/\s+/g, ' ').toLowerCase();
  }

  function normalizeStemKey(name) {
    var base = normalizeFilenameKey(name).replace(/\.[^.]+$/, '');
    return base.replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function formatShortId(indexZeroBased, totalCount) {
    var numStr = String(indexZeroBased + 1);
    var width = Math.max(3, String(Math.max(1, totalCount || 1)).length);
    while (numStr.length < width) numStr = '0' + numStr;
    return 'L' + numStr;
  }

  var HIGH_SIGNAL_SLIDE_RE = /\b(root\s*cause|summary|conclusion|takeaway|lesson|recommend|corrective|action|finding|mitigation|disposition|failure\s*mode|prevent|screening|key\s*point)\b/i;

  function prioritizeExtractedText(extractedText, maxChars) {
    var budget = Number(maxChars) > 0 ? Number(maxChars) : 2200;
    var pages = [];
    if (typeof extractedText === 'string') {
      var trimmed = extractedText.replace(/\s+/g, ' ').trim();
      if (trimmed) pages.push({ slide_or_page: 1, text: trimmed });
    } else if (Array.isArray(extractedText)) {
      extractedText.forEach(function (item, idx) {
        if (typeof item === 'string') {
          var s = item.replace(/\s+/g, ' ').trim();
          if (s) pages.push({ slide_or_page: idx + 1, text: s });
          return;
        }
        if (!item || typeof item !== 'object') return;
        var txt = String(item.text || '').replace(/\s+/g, ' ').trim();
        if (txt) {
          pages.push({
            slide_or_page: Number(item.slide_or_page) || (idx + 1),
            text: txt
          });
        }
      });
    }
    if (!pages.length) return '';

    var formatted = pages.map(function (pg) {
      return '[Slide/Page ' + pg.slide_or_page + '] ' + pg.text;
    });
    var full = formatted.join('\n');
    if (full.length <= budget) return full;

    var priorityIndices = [0];
    for (var i = 1; i < pages.length - 1; i += 1) {
      if (HIGH_SIGNAL_SLIDE_RE.test(pages[i].text)) {
        priorityIndices.push(i);
      }
    }
    if (pages.length > 1) priorityIndices.push(pages.length - 1);
    for (var j = 1; j < pages.length - 1; j += 1) {
      if (priorityIndices.indexOf(j) === -1) {
        priorityIndices.push(j);
      }
    }

    var chosenMap = {};
    var runningLen = 0;
    for (var k = 0; k < priorityIndices.length; k += 1) {
      var idx = priorityIndices[k];
      if (chosenMap[idx]) continue;
      var line = formatted[idx];
      var extraLen = runningLen === 0 ? line.length : (line.length + 1);
      if (runningLen === 0 || runningLen + extraLen <= budget) {
        chosenMap[idx] = true;
        runningLen += extraLen;
      }
    }

    var orderedLines = [];
    var chosenCount = 0;
    for (var p = 0; p < pages.length; p += 1) {
      if (chosenMap[p]) {
        orderedLines.push(formatted[p]);
        chosenCount += 1;
      }
    }

    var combined = orderedLines.join('\n');
    if (combined.length > budget) {
      combined = combined.slice(0, budget).trimEnd();
    }
    if (chosenCount < pages.length || full.length > budget) {
      combined += '\n... [truncated]';
    }
    return combined;
  }

  function buildStagedUploadPromptBundle(stagedRecords, options) {
    var opts = options || {};
    var modeRaw = String(opts.mode || 'direct_attach').toLowerCase();
    var mode = (modeRaw === 'digest_packet' || modeRaw === 'embedded_text') ? modeRaw : 'direct_attach';
    var rawChunkSize = opts.chunkSize === undefined ? 5 : Number(opts.chunkSize);
    var chunkSize = !isNaN(rawChunkSize) ? rawChunkSize : 5;
    var onlyUntagged = opts.onlyUntagged !== false;
    var defaultMaxChars = mode === 'digest_packet' ? 2600 : 1800;
    var maxCharsPerFile = Number(opts.maxCharsPerFile) > 0 ? Number(opts.maxCharsPerFile) : defaultMaxChars;

    var rawList = Array.isArray(stagedRecords)
      ? stagedRecords.slice()
      : Object.keys(stagedRecords || {}).map(function (k) { return stagedRecords[k]; });
    var allList = rawList
      .map(function (item) { return (item && item.record && !item.file_hash) ? item.record : item; })
      .filter(function (r) { return r && r.file_hash; })
      .sort(function (a, b) {
        return String(a.relative_path || a.filename || '').localeCompare(String(b.relative_path || b.filename || ''))
          || String(a.file_hash || '').localeCompare(String(b.file_hash || ''));
      });

    var totalStaged = allList.length;
    var taggedCount = allList.filter(function (r) { return r.status === 'verified'; }).length;
    var untaggedCount = totalStaged - taggedCount;
    var withTextCount = allList.filter(function (r) { return r.extracted_text && r.extracted_text.length > 0; }).length;
    var withoutTextCount = totalStaged - withTextCount;

    var targets = (onlyUntagged && untaggedCount > 0)
      ? allList.filter(function (r) { return r.status !== 'verified'; })
      : allList.slice();

    var pendingCount = targets.length;
    var effectiveChunkSize = chunkSize <= 0 ? Math.max(1, pendingCount) : Math.max(1, chunkSize);
    var totalChunks = pendingCount > 0 ? Math.ceil(pendingCount / effectiveChunkSize) : 1;
    var safeChunkIdx = Math.max(0, Math.min(Number(opts.chunkIndex) || 0, totalChunks - 1));

    var shortIdMap = {};
    var numberedTargets = targets.map(function (rec, idx) {
      var sid = formatShortId(idx, pendingCount);
      shortIdMap[sid] = rec.file_hash;
      return {
        id: sid,
        record: rec
      };
    });

    var startIdx = safeChunkIdx * effectiveChunkSize;
    var sliceItems = numberedTargets.slice(startIdx, startIdx + effectiveChunkSize);
    var firstId = sliceItems.length ? sliceItems[0].id : 'L001';
    var lastId = sliceItems.length ? sliceItems[sliceItems.length - 1].id : firstId;
    var packetFileName = 'copilot_text_packet_batch_' + (safeChunkIdx + 1) + '_of_' + totalChunks + '.txt';

    var lines = [];
    if (sliceItems.length) {
      lines.push(
        'You are helping an Aerospace & EEE Parts engineer curate Lessons Learned metadata in Windows Copilot before uploading these files to our catalog.',
        'Batch ' + (safeChunkIdx + 1) + ' of ' + totalChunks + ' (' + firstId + '–' + lastId + ', ' + sliceItems.length + ' staged file(s)):'
      );
      lines.push('');
      lines.push('INSTRUCTIONS FOR COPILOT:');
      if (mode === 'direct_attach') {
        lines.push('1. I have attached the ' + sliceItems.length + ' presentation file(s) listed below directly to this chat prompt. Open and inspect each attached file carefully (slides, tables, notes, and charts).');
      } else if (mode === 'digest_packet') {
        lines.push('1. I have attached ONE combined text packet file ("' + packetFileName + '") containing extracted slide/page text for the ' + sliceItems.length + ' presentation(s) listed below. Read every section carefully.');
      } else {
        lines.push('1. Read the extracted slide/page text included under each file entry below carefully.');
      }
      lines.push('2. Extract accurate engineering metadata ONLY from real content you find. Do NOT fabricate facts — if a file cannot be opened or has no readable content, keep "status": "needs_metadata".');
      lines.push('3. Reply with ONE ```json code block containing JSONL (one JSON object per line, no trailing commas) keeping the EXACT "id" and "filename":');
      lines.push('   {"id":"' + firstId + '","filename":"example.pptx","title":"Concise lesson title","category":"Failure Analysis","program_or_system":"Program or payload","topic_or_component":"Component or spec","root_cause":"1-2 sentences","key_takeaway":"1-2 actionable rules","ai_summary":"2-3 sentence summary","tags":["tag1","tag2"],"status":"verified"}');
      lines.push('');
      lines.push('Allowed values for "category": Design, Manufacturing, Test, Failure Analysis, Process, Reliability');
      lines.push('');
      lines.push(
        mode === 'direct_attach'
          ? 'ATTACHED FILES TO PROCESS:'
          : (mode === 'digest_packet' ? ('FILES INCLUDED IN ' + packetFileName + ':') : 'STAGED FILES TO PROCESS:')
      );
      sliceItems.forEach(function (entry) {
        var r = entry.record;
        var typeUpper = String(r.file_type || 'FILE').toUpperCase();
        lines.push('[' + entry.id + '] filename="' + r.filename + '" (' + typeUpper + ')');
        if (mode === 'embedded_text') {
          var excerpt = prioritizeExtractedText(r.extracted_text, maxCharsPerFile);
          if (excerpt) {
            lines.push('--- Extracted Text (' + entry.id + ') ---');
            lines.push(excerpt);
            lines.push('--- End ' + entry.id + ' ---');
          } else {
            lines.push('(No local text extracted for ' + entry.id + ' — attach "' + r.filename + '" directly in Copilot if it is image-only or scanned.)');
          }
        }
      });
    } else {
      lines.push('Select or drop .pptx, .pdf, or .docx files in Step 1 to generate a Windows Copilot prompt.');
    }

    var packetLines = [
      'LESSONS LEARNED DIGEST PACKET · WINDOWS COPILOT',
      'Batch ' + (safeChunkIdx + 1) + ' of ' + totalChunks + ' (' + firstId + '–' + lastId + ', ' + sliceItems.length + ' file(s))',
      'Output ONE JSONL code block keeping exact "id" (L001...) and "filename".',
      ''
    ];
    sliceItems.forEach(function (entry) {
      var r = entry.record;
      var typeUpper = String(r.file_type || 'FILE').toUpperCase();
      packetLines.push('=== [' + entry.id + '] filename="' + r.filename + '" | type="' + typeUpper + '" ===');
      var pktExcerpt = prioritizeExtractedText(r.extracted_text, Number(opts.maxCharsPerFile) > 0 ? Number(opts.maxCharsPerFile) : 2600);
      if (pktExcerpt) {
        packetLines.push(pktExcerpt);
      } else {
        packetLines.push('(No embedded text extracted locally — attach "' + r.filename + '" directly in Copilot for vision/OCR)');
      }
      packetLines.push('');
    });

    return {
      totalStaged: totalStaged,
      pendingCount: pendingCount,
      taggedCount: taggedCount,
      untaggedCount: untaggedCount,
      withTextCount: withTextCount,
      withoutTextCount: withoutTextCount,
      totalChunks: totalChunks,
      chunkIndex: safeChunkIdx,
      chunkSize: effectiveChunkSize,
      firstId: firstId,
      lastId: lastId,
      mode: mode,
      items: sliceItems,
      shortIdMap: shortIdMap,
      packetFileName: packetFileName,
      promptText: lines.join('\n'),
      digestPacketText: packetLines.join('\n')
    };
  }

  function buildCopilotExportBundle(recordsInput, options) {
    var opts = options || {};
    var locationStr = String(opts.location || '').trim() || '\\\\fileserver\\Engineering\\Presentations';
    var rawMode = String(opts.mode || 'onedrive').toLowerCase();
    var mode = (rawMode === 'embedded_text' || rawMode === 'direct_attach' || rawMode === 'digest_packet') ? rawMode : 'onedrive';
    var rawChunkSize = Number(opts.chunkSize);
    var chunkSize = !isNaN(rawChunkSize) ? rawChunkSize : 10;
    var maxCharsPerFile = Number(opts.maxCharsPerFile) > 0 ? Number(opts.maxCharsPerFile) : (mode === 'digest_packet' ? 2600 : 1800);

    var allList = Array.isArray(recordsInput)
      ? recordsInput.slice()
      : Object.keys(recordsInput || {}).map(function (k) { return recordsInput[k]; });
    var unverified = allList
      .filter(function (r) { return r && r.status !== 'verified'; })
      .sort(function (a, b) {
        return String(a.relative_path || a.filename || '').localeCompare(String(b.relative_path || b.filename || ''))
          || String(a.file_hash || '').localeCompare(String(b.file_hash || ''));
      });

    var totalUnverified = unverified.length;
    var effectiveChunkSize = chunkSize <= 0 ? Math.max(1, totalUnverified) : Math.max(1, chunkSize);
    var totalChunks = totalUnverified > 0 ? Math.ceil(totalUnverified / effectiveChunkSize) : 1;
    var safeChunkIdx = Math.max(0, Math.min(Number(opts.chunkIndex) || 0, totalChunks - 1));

    var shortIdMap = {};
    var numberedAll = unverified.map(function (rec, idx) {
      var sid = formatShortId(idx, totalUnverified);
      shortIdMap[sid] = rec.file_hash;
      return {
        id: sid,
        record: rec,
        targetPath: buildUncPath(locationStr, rec.relative_path || rec.filename)
      };
    });

    var startIdx = safeChunkIdx * effectiveChunkSize;
    var sliceItems = numberedAll.slice(startIdx, startIdx + effectiveChunkSize);
    var startNumber = totalUnverified > 0 ? startIdx + 1 : 0;
    var endNumber = totalUnverified > 0 ? startIdx + sliceItems.length : 0;
    var firstId = sliceItems.length ? sliceItems[0].id : 'L001';
    var lastId = sliceItems.length ? sliceItems[sliceItems.length - 1].id : firstId;
    var packetFileName = 'copilot_unverified_batch_' + (safeChunkIdx + 1) + '_of_' + totalChunks + '.txt';

    var step1Instruction = '1. Search the folder / OneDrive / SharePoint location above to locate and open each file matching the exact filename below.';
    if (mode === 'direct_attach') {
      step1Instruction = '1. I have attached the ' + sliceItems.length + ' presentation file(s) listed below directly to this chat message. Open and inspect each attached file carefully.';
    } else if (mode === 'digest_packet') {
      step1Instruction = '1. I have attached "' + packetFileName + '" containing extracted slide/page text for the ' + sliceItems.length + ' file(s) listed below. Read each section carefully.';
    } else if (mode === 'embedded_text') {
      step1Instruction = '1. Read the pre-extracted slide/document text provided under each entry below (use the target folder location only if extracted text is missing).';
    }

    var lines = [
      'You are helping an Aerospace & EEE Parts engineer curate our Lessons Learned library inside Microsoft Windows Copilot.',
      'Target Windows Folder / OneDrive / SharePoint Location: ' + locationStr,
      'Batch ' + (safeChunkIdx + 1) + ' of ' + totalChunks + (sliceItems.length ? (' (' + firstId + '–' + lastId + ', ' + sliceItems.length + ' of ' + totalUnverified + ' unverified files):') : ' (0 unverified files).'),
      '',
      'INSTRUCTIONS FOR COPILOT:',
      step1Instruction,
      '2. Extract accurate engineering metadata ONLY from real content you find. Do NOT fabricate facts for any file you cannot open — skip inaccessible files or keep "status": "needs_metadata".',
      '3. Reply with ONE ```json code block containing JSONL (one JSON object per line, no trailing commas) keeping the EXACT "id" and "filename":',
      '   {"id":"' + firstId + '","filename":"example.pptx","title":"Concise lesson title","category":"Failure Analysis","program_or_system":"Program or payload","topic_or_component":"Component or spec","root_cause":"1-2 sentences","key_takeaway":"1-2 actionable rules","ai_summary":"2-3 sentence summary","tags":["tag1","tag2"],"status":"verified"}',
      '',
      'Allowed values for "category": Design, Manufacturing, Test, Failure Analysis, Process, Reliability',
      '',
      'FILES TO PROCESS:'
    ];

    sliceItems.forEach(function (entry) {
      var r = entry.record;
      lines.push(
        '[' + entry.id + '] filename="' + r.filename + '" | relative_path="' + r.relative_path + '" | expected_location="' + entry.targetPath + '"'
      );
      if (mode === 'embedded_text') {
        var clipped = prioritizeExtractedText(r.extracted_text, maxCharsPerFile);
        if (clipped) {
          lines.push('--- Extracted Text (' + entry.id + ') ---');
          lines.push(clipped);
          lines.push('--- End ' + entry.id + ' ---');
        } else {
          lines.push('(No local text cached for ' + entry.id + ' — attach "' + r.filename + '" directly in Copilot if needed)');
        }
      }
    });

    var packetLines = [
      'LESSONS LEARNED UNVERIFIED DIGEST PACKET · WINDOWS COPILOT',
      'Batch ' + (safeChunkIdx + 1) + ' of ' + totalChunks + ' (' + firstId + '–' + lastId + ', ' + sliceItems.length + ' file(s))',
      'Output ONE JSONL code block keeping exact "id" (L001...) and "filename".',
      ''
    ];
    sliceItems.forEach(function (entry) {
      var r = entry.record;
      packetLines.push('=== [' + entry.id + '] filename="' + r.filename + '" | type="' + String(r.file_type || 'FILE').toUpperCase() + '" ===');
      var pkt = prioritizeExtractedText(r.extracted_text, Number(opts.maxCharsPerFile) > 0 ? Number(opts.maxCharsPerFile) : 2600);
      packetLines.push(pkt || '(No local text cached — attach "' + r.filename + '" directly in Copilot)');
      packetLines.push('');
    });

    var csvHeaders = ['ID', 'Filename', 'Relative Path', 'Target Location', 'File Type', 'Has Extracted Text', 'File Hash'];
    var csvRows = [csvHeaders.map(csvSafeCell).join(',')];
    numberedAll.forEach(function (entry) {
      var r = entry.record;
      csvRows.push([
        entry.id,
        r.filename,
        r.relative_path,
        entry.targetPath,
        (r.file_type || '').toUpperCase(),
        (r.extracted_text && r.extracted_text.length) ? 'Yes' : 'No',
        r.file_hash
      ].map(csvSafeCell).join(','));
    });

    return {
      totalUnverified: totalUnverified,
      totalChunks: totalChunks,
      chunkIndex: safeChunkIdx,
      chunkSize: effectiveChunkSize,
      startNumber: startNumber,
      endNumber: endNumber,
      firstId: firstId,
      lastId: lastId,
      location: locationStr,
      mode: mode,
      items: sliceItems,
      shortIdMap: shortIdMap,
      packetFileName: packetFileName,
      promptText: lines.join('\n'),
      digestPacketText: packetLines.join('\n'),
      unverifiedCsv: csvRows.join('\r\n') + '\r\n',
      unverifiedJson: {
        instructions: 'Return JSONL or JSON array keeping exact id (L001...) or filename.',
        target_location: locationStr,
        mode: mode,
        total_unverified: totalUnverified,
        chunk_index: safeChunkIdx,
        total_chunks: totalChunks,
        files: sliceItems.map(function (entry) {
          var recObj = {
            id: entry.id,
            file_hash: entry.record.file_hash,
            filename: entry.record.filename,
            relative_path: entry.record.relative_path,
            expected_location: entry.targetPath,
            file_type: entry.record.file_type
          };
          if ((mode === 'embedded_text' || mode === 'digest_packet') && entry.record.extracted_text && entry.record.extracted_text.length) {
            recObj.extracted_text = entry.record.extracted_text;
          }
          return recObj;
        })
      }
    };
  }

  function normalizeParsedEntry(obj, fallbackKey) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    var fk = String(fallbackKey || '').trim();
    var shortIdRaw = obj.id || obj.short_id || obj.lesson_id || obj.item_id || (/^L\d{1,6}$/i.test(fk) ? fk : '');
    var shortId = String(shortIdRaw || '').trim().toUpperCase();
    var explicitHash = obj.file_hash || (!/^L\d{1,6}$/i.test(fk) && /^[a-f0-9]{8,64}$/i.test(fk) ? fk : '');
    var hash = String(explicitHash || '').trim().toLowerCase();
    var filename = String(obj.filename || obj.file_name || obj.file || '').trim();
    var relPath = String(obj.relative_path || obj.path || obj.filepath || '').trim();
    if (!shortId && !hash && !filename && !relPath) return null;
    return {
      short_id: shortId,
      file_hash: hash,
      filename: filename,
      relative_path: relPath,
      patch: sanitizeBatchPatch(obj)
    };
  }

  function extractJsonObjectsFromText(rawText) {
    var s = String(rawText || '');
    var found = [];
    var depth = 0;
    var start = -1;
    var inStr = false;
    var esc = false;
    for (var i = 0; i < s.length; i += 1) {
      var ch = s.charAt(i);
      if (inStr) {
        if (esc) { esc = false; continue; }
        if (ch === '\\') { esc = true; continue; }
        if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') { inStr = true; continue; }
      if (ch === '{') {
        if (depth === 0) start = i;
        depth += 1;
      } else if (ch === '}') {
        if (depth > 0) depth -= 1;
        if (depth === 0 && start !== -1) {
          var candidate = s.slice(start, i + 1);
          start = -1;
          try {
            var parsed = JSON.parse(candidate);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              if (parsed.records && typeof parsed.records === 'object') {
                if (Array.isArray(parsed.records)) {
                  parsed.records.forEach(function (it) {
                    var e1 = normalizeParsedEntry(it, '');
                    if (e1) found.push(e1);
                  });
                } else {
                  Object.keys(parsed.records).forEach(function (k) {
                    var e2 = normalizeParsedEntry(parsed.records[k], k);
                    if (e2) found.push(e2);
                  });
                }
              } else {
                var e3 = normalizeParsedEntry(parsed, '');
                if (e3) found.push(e3);
              }
            }
          } catch (_ignoreBadObj) { /* continue scanning */ }
        }
      }
    }
    return found;
  }

  function mapHeaderToField(headerText) {
    var h = String(headerText || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (h === 'id' || h === 'short id' || h === 'lesson id') return 'id';
    if (h === 'file hash' || h === 'hash' || h === 'sha256') return 'file_hash';
    if (h === 'filename' || h === 'file name' || h === 'file' || h === 'name') return 'filename';
    if (h === 'relative path' || h === 'path' || h === 'filepath') return 'relative_path';
    if (h === 'title' || h === 'lesson title') return 'title';
    if (h === 'category' || h === 'type') return 'category';
    if (h === 'program' || h === 'program or system' || h === 'program system' || h === 'system') return 'program_or_system';
    if (h === 'topic' || h === 'topic or component' || h === 'component') return 'topic_or_component';
    if (h === 'root cause' || h === 'cause') return 'root_cause';
    if (h === 'key takeaway' || h === 'takeaway' || h === 'rule') return 'key_takeaway';
    if (h === 'ai summary' || h === 'summary') return 'ai_summary';
    if (h === 'tags' || h === 'keywords') return 'tags';
    if (h === 'contributor' || h === 'author') return 'contributor';
    if (h === 'status') return 'status';
    return '';
  }

  function parseMarkdownTableBatch(rawText) {
    var lines = String(rawText || '').split(/\r?\n/);
    function splitPipeRow(ln) {
      var trimmed = ln.trim().replace(/^\|/, '').replace(/\|$/, '');
      return trimmed.split('|').map(function (c) { return c.trim(); });
    }
    for (var i = 0; i < lines.length - 2; i += 1) {
      if (lines[i].indexOf('|') === -1 || lines[i + 1].indexOf('|') === -1) continue;
      if (!/^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/.test(lines[i + 1]) && !/^\s*\|(?:\s*:?-{2,}:?\s*\|)+\s*$/.test(lines[i + 1])) {
        continue;
      }
      var headers = splitPipeRow(lines[i]).map(mapHeaderToField);
      if (!headers.some(function (f) { return f === 'id' || f === 'filename' || f === 'file_hash' || f === 'relative_path'; })) {
        continue;
      }
      var items = [];
      for (var r = i + 2; r < lines.length; r += 1) {
        if (lines[r].indexOf('|') === -1 || !lines[r].trim()) break;
        var cells = splitPipeRow(lines[r]);
        var rowObj = {};
        for (var c = 0; c < headers.length; c += 1) {
          if (headers[c] && c < cells.length) {
            rowObj[headers[c]] = cells[c];
          }
        }
        var norm = normalizeParsedEntry(rowObj, '');
        if (norm) items.push(norm);
      }
      if (items.length) return items;
    }
    return [];
  }

  function parseDelimitedLine(line, delim) {
    var cells = [];
    var cur = '';
    var inQ = false;
    for (var i = 0; i < line.length; i += 1) {
      var ch = line.charAt(i);
      if (inQ) {
        if (ch === '"') {
          if (i + 1 < line.length && line.charAt(i + 1) === '"') {
            cur += '"';
            i += 1;
          } else {
            inQ = false;
          }
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQ = true;
      } else if (ch === delim) {
        cells.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  }

  function parseDelimitedBatch(rawText) {
    var lines = String(rawText || '').split(/\r?\n/).filter(function (ln) { return ln.trim().length > 0; });
    if (lines.length < 2) return [];
    var delim = lines[0].indexOf('\t') !== -1 ? '\t' : ',';
    if (lines[0].indexOf(delim) === -1) return [];
    var headers = parseDelimitedLine(lines[0], delim).map(mapHeaderToField);
    if (!headers.some(function (f) { return f === 'id' || f === 'filename' || f === 'file_hash' || f === 'relative_path'; })) {
      return [];
    }
    var items = [];
    for (var r = 1; r < lines.length; r += 1) {
      var cells = parseDelimitedLine(lines[r], delim);
      var rowObj = {};
      for (var c = 0; c < headers.length; c += 1) {
        if (headers[c] && c < cells.length) rowObj[headers[c]] = cells[c];
      }
      var norm = normalizeParsedEntry(rowObj, '');
      if (norm) items.push(norm);
    }
    return items;
  }

  function parseAiBatchResponse(rawText) {
    var txt = String(rawText || '').trim();
    if (!txt) {
      throw new Error('Paste Copilot JSON, JSONL, Markdown table, or CSV reply before previewing.');
    }
    var body = txt;
    var fenceMatch = /```(?:json|jsonl|csv|tsv)?\s*([\s\S]*?)```/i.exec(txt);
    if (fenceMatch) {
      body = fenceMatch[1].trim();
    } else if (/^```/i.test(body)) {
      body = body.replace(/^```(?:json|jsonl|csv|tsv)?\s*/i, '').trim();
    }

    var rawItems = [];
    var trimmedBody = body.trim();
    if (trimmedBody.charAt(0) === '{' || trimmedBody.charAt(0) === '[') {
      try {
        var parsed = JSON.parse(trimmedBody);
        if (Array.isArray(parsed)) {
          parsed.forEach(function (it) {
            var eArr = normalizeParsedEntry(it, '');
            if (eArr) rawItems.push(eArr);
          });
        } else if (parsed && typeof parsed === 'object') {
          if (Array.isArray(parsed.records)) {
            parsed.records.forEach(function (it) {
              var eRecArr = normalizeParsedEntry(it, '');
              if (eRecArr) rawItems.push(eRecArr);
            });
          } else if (parsed.records && typeof parsed.records === 'object') {
            Object.keys(parsed.records).forEach(function (k) {
              var eRecMap = normalizeParsedEntry(parsed.records[k], k);
              if (eRecMap) rawItems.push(eRecMap);
            });
          } else if (parsed.id || parsed.short_id || parsed.file_hash || parsed.filename || parsed.relative_path) {
            var eSingle = normalizeParsedEntry(parsed, '');
            if (eSingle) rawItems.push(eSingle);
          } else {
            Object.keys(parsed).forEach(function (k) {
              if (parsed[k] && typeof parsed[k] === 'object') {
                var eMap = normalizeParsedEntry(parsed[k], k);
                if (eMap) rawItems.push(eMap);
              }
            });
          }
        }
      } catch (_strictJsonErr) { /* fall through to tolerant extractors */ }
    }

    if (!rawItems.length) {
      rawItems = extractJsonObjectsFromText(body);
    }
    if (!rawItems.length && body !== txt) {
      rawItems = extractJsonObjectsFromText(txt);
    }
    if (!rawItems.length) {
      rawItems = parseMarkdownTableBatch(txt);
    }
    if (!rawItems.length) {
      rawItems = parseDelimitedBatch(body);
    }
    if (!rawItems.length) {
      throw new Error('Could not find lesson records. Accepts JSON, JSONL, Markdown table, or CSV with id/filename columns.');
    }
    return rawItems;
  }

  function planAiBatchImport(parsedItems, stateMap, shortIdMap) {
    var map = stateMap || {};
    var idMap = shortIdMap || {};
    var allHashes = Object.keys(map);
    var byRel = {};
    var byNameList = {};
    var byStemList = {};

    allHashes.forEach(function (h) {
      var r = map[h];
      if (!r) return;
      if (r.relative_path) {
        var relKey = r.relative_path.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
        byRel[relKey] = r;
      }
      if (r.filename) {
        var fn = normalizeFilenameKey(r.filename);
        if (fn) {
          if (!byNameList[fn]) byNameList[fn] = [];
          byNameList[fn].push(r);
        }
        var stem = normalizeStemKey(r.filename);
        if (stem) {
          if (!byStemList[stem]) byStemList[stem] = [];
          byStemList[stem].push(r);
        }
      }
    });

    function pickBestCandidate(list) {
      if (!list || !list.length) return null;
      if (list.length === 1) return list[0];
      var unverifiedOnly = list.filter(function (item) { return item.status !== 'verified'; });
      return unverifiedOnly.length === 1 ? unverifiedOnly[0] : null;
    }

    var matched = [];
    var unmatched = [];
    (parsedItems || []).forEach(function (item) {
      var target = null;
      var reason = '';

      if (item.short_id && idMap[item.short_id.toUpperCase()] && map[idMap[item.short_id.toUpperCase()]]) {
        target = map[idMap[item.short_id.toUpperCase()]];
        reason = 'short_id';
      }
      if (!target && item.file_hash && map[item.file_hash]) {
        target = map[item.file_hash];
        reason = 'file_hash';
      }
      if (!target && item.file_hash && /^[a-f0-9]{8,63}$/i.test(item.file_hash)) {
        var prefix = item.file_hash.toLowerCase();
        var prefMatches = allHashes.filter(function (h) { return h.indexOf(prefix) === 0; });
        if (prefMatches.length === 1) {
          target = map[prefMatches[0]];
          reason = 'hash_prefix';
        }
      }
      if (!target && item.relative_path) {
        var normRel = item.relative_path.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
        if (byRel[normRel]) {
          target = byRel[normRel];
          reason = 'relative_path';
        }
      }
      if (!target && item.filename) {
        var fnHit = pickBestCandidate(byNameList[normalizeFilenameKey(item.filename)]);
        if (fnHit) {
          target = fnHit;
          reason = 'filename';
        }
      }
      if (!target && (item.filename || item.relative_path)) {
        var stemHit = pickBestCandidate(byStemList[normalizeStemKey(item.filename || item.relative_path)]);
        if (stemHit) {
          target = stemHit;
          reason = 'filename_stem';
        }
      }

      if (!target) {
        unmatched.push(item);
        return;
      }

      var mergedPatch = Object.assign({}, item.patch);
      if (!mergedPatch.status && (mergedPatch.category || mergedPatch.key_takeaway || mergedPatch.root_cause || mergedPatch.ai_summary || (mergedPatch.tags && mergedPatch.tags.length))) {
        mergedPatch.status = 'verified';
      }
      var nextRec = normalizeRecord(Object.assign({}, target, mergedPatch), target.file_hash);
      matched.push({
        file_hash: target.file_hash,
        matchReason: reason,
        existing: target,
        patch: mergedPatch,
        nextRecord: nextRec
      });
    });
    return { matched: matched, unmatched: unmatched };
  }

  function csvSafeCell(val) {
    var s = String(val == null ? '' : val);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function buildLessonsCsv(records) {
    var headers = [
      'Title',
      'Status',
      'Category',
      'Program/System',
      'Topic/Component',
      'File Type',
      'Key Takeaway',
      'Root Cause',
      'Tags',
      'Contributor',
      'Modified Date',
      'UNC Path',
      'File Hash'
    ];
    var rows = [headers.map(csvSafeCell).join(',')];
    (records || []).forEach(function (r) {
      if (!r) return;
      rows.push([
        r.title,
        r.status,
        r.category,
        r.program_or_system,
        r.topic_or_component,
        (r.file_type || '').toUpperCase(),
        r.key_takeaway,
        r.root_cause,
        (r.tags || []).join('; '),
        r.contributor,
        r.modified_date,
        r.unc_path,
        r.file_hash
      ].map(csvSafeCell).join(','));
    });
    return rows.join('\r\n') + '\r\n';
  }

  function buildLessonsMarkdown(records, meta) {
    var list = records || [];
    var m = meta || {};
    var verified = list.filter(function (r) { return r && r.status === 'verified'; }).length;
    var needs = list.filter(function (r) { return r && r.status === 'needs_metadata'; }).length;
    var lines = [
      '# Engineering Lessons Learned Brief',
      '',
      '- **Exported:** ' + (m.exportedAt || new Date().toISOString().slice(0, 10)),
      '- **Records Included:** ' + list.length + ' (' + verified + ' verified, ' + needs + ' needing metadata)',
      m.query ? ('- **Active Search Filter:** `' + m.query + '`') : '',
      '',
      '| Title | Category | Program / System | Status | Key Takeaway |',
      '| --- | --- | --- | --- | --- |'
    ].filter(function (ln, idx) { return !(idx === 4 && ln === ''); });

    function mdEsc(v) {
      return String(v || '—').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
    }

    list.forEach(function (r) {
      if (!r) return;
      lines.push(
        '| ' + mdEsc(r.title) + ' | ' + mdEsc(r.category || 'Uncategorized') + ' | ' +
        mdEsc(r.program_or_system || '—') + ' | ' + mdEsc(r.status) + ' | ' + mdEsc(r.key_takeaway || 'Pending curation') + ' |'
      );
    });

    lines.push('', '---', '');
    list.forEach(function (r, idx) {
      if (!r) return;
      lines.push('## ' + (idx + 1) + '. ' + (r.title || r.filename));
      lines.push('- **File:** `' + (r.filename || '') + '` (`' + (r.file_type || '').toUpperCase() + '`) · **Status:** `' + r.status + '`');
      if (r.category || r.program_or_system || r.topic_or_component) {
        lines.push('- **Classification:** ' + [r.category, r.program_or_system, r.topic_or_component].filter(Boolean).join(' · '));
      }
      if (r.key_takeaway) lines.push('- **Key Takeaway:** ' + r.key_takeaway);
      if (r.root_cause) lines.push('- **Root Cause:** ' + r.root_cause);
      if (r.ai_summary) lines.push('- **Summary:** ' + r.ai_summary);
      if (r.tags && r.tags.length) lines.push('- **Tags:** ' + r.tags.map(function (t) { return '`' + t + '`'; }).join(' '));
      if (r.unc_path) lines.push('- **Path:** `' + r.unc_path + '`');
      lines.push('');
    });
    return lines.join('\n');
  }

  // -------------------------------------------------------------------------
  // Browser DOM Controller (auto-runs when #llCardsGrid exists)
  // -------------------------------------------------------------------------
  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function initDomController() {
    if (typeof document === 'undefined' || !document.getElementById('llCardsGrid')) return null;

    var VALID_THEMES = { light: 'light', parchment: 'light', dark: 'dark', orbital: 'dark', console: 'dark', contrast: 'dark' };
    var THEME_COLORS = {
      light: '#10233f',
      parchment: '#1f3d52',
      dark: '#0d1620',
      orbital: '#081322',
      console: '#0d1310',
      contrast: '#06090c'
    };

    var currentThemePref = 'system';
    var toastTimer = null;
    var activeDirHandle = null;
    var savedDirHandle = null;
    var dirHandlePersisted = false;
    var handleStore = createHandleStore(typeof indexedDB !== 'undefined' ? indexedDB : null);
    var activeEditingHash = '';
    var activePreviewHash = '';
    var pendingDeleteHash = '';
    var placeholderUncDismissed = false;
    var activeTopicFilter = 'all';
    var activeFacetTab = 'tags';
    var activeViewMode = 'cards';
    var lastFilteredMatches = [];
    var pendingAiBatchPlan = null;
    var copilotChunkIndex = 0;
    var activeShortIdMap = {};
    var stagedFilesMap = {};
    var stagedChunkIndex = 0;
    var stagedShortIdMap = {};
    var liveFileMap = {};
    var liveHandleMap = {};
    var activeBlobUrls = {};

    var baseCatalog = normalizeCatalog(root.LESSONS_CATALOG || {});
    var storedUncBase = loadStoredUnc();
    var customUncBase = storedUncBase || baseCatalog.base_unc_path || '\\\\fileserver\\Engineering\\Presentations';
    var copilotLocation = loadStoredCopilotLocation() || customUncBase;
    var deletedHashes = loadStoredDeleted();
    var localOverlay = loadStoredOverlay();
    var state = buildLiveRecords();

    function loadStoredUnc() {
      try {
        return (window.localStorage && window.localStorage.getItem(UNC_STORAGE_KEY)) || '';
      } catch (e) {
        return '';
      }
    }

    function saveStoredUnc(val) {
      try {
        if (window.localStorage) window.localStorage.setItem(UNC_STORAGE_KEY, val);
      } catch (e) { /* ignore */ }
    }

    function loadStoredCopilotLocation() {
      try {
        return (window.localStorage && window.localStorage.getItem(COPILOT_LOCATION_KEY)) || '';
      } catch (e) {
        return '';
      }
    }

    function saveStoredCopilotLocation(val) {
      try {
        if (window.localStorage) window.localStorage.setItem(COPILOT_LOCATION_KEY, val);
      } catch (e) { /* ignore */ }
    }

    function loadStoredDeleted() {
      try {
        var raw = window.localStorage && window.localStorage.getItem(DELETED_STORAGE_KEY);
        if (!raw) return {};
        var parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
        var clean = {};
        Object.keys(parsed).forEach(function (k) {
          if (parsed[k]) clean[String(k).trim().toLowerCase()] = true;
        });
        return clean;
      } catch (e) {
        return {};
      }
    }

    function saveStoredDeleted() {
      if (typeof window === 'undefined' || !window.localStorage) return;
      try {
        window.localStorage.setItem(DELETED_STORAGE_KEY, JSON.stringify(deletedHashes));
      } catch (e) { /* ignore */ }
    }

    function loadStoredOverlay() {
      try {
        var raw = window.localStorage && window.localStorage.getItem(OVERLAY_STORAGE_KEY);
        if (!raw) return {};
        var parsed = JSON.parse(raw);
        return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
      } catch (e) {
        return {};
      }
    }

    function saveStoredOverlay() {
      if (typeof window === 'undefined' || !window.localStorage) return;
      try {
        window.localStorage.setItem(OVERLAY_STORAGE_KEY, JSON.stringify(localOverlay));
      } catch (_err) {
        try {
          var compact = {};
          Object.keys(localOverlay).forEach(function (k) {
            var rec = localOverlay[k];
            if (!rec || typeof rec !== 'object') return;
            var txtLen = flattenExtractedText(rec.extracted_text).length;
            compact[k] = txtLen > 4000 ? Object.assign({}, rec, { extracted_text: [] }) : rec;
          });
          window.localStorage.setItem(OVERLAY_STORAGE_KEY, JSON.stringify(compact));
        } catch (_err2) { /* ignore */ }
      }
    }

    function buildLiveRecords() {
      var map = {};
      Object.keys(baseCatalog.records).forEach(function (h) {
        if (!deletedHashes[h]) {
          map[h] = normalizeRecord(baseCatalog.records[h], h);
        }
      });
      Object.keys(localOverlay).forEach(function (h) {
        if (deletedHashes[h]) return;
        var ov = localOverlay[h];
        if (!ov || typeof ov !== 'object') return;
        if (map[h]) {
          map[h] = normalizeRecord(Object.assign({}, map[h], ov), h);
        } else {
          map[h] = normalizeRecord(ov, h);
        }
      });
      if (storedUncBase) {
        Object.keys(map).forEach(function (h) {
          if (map[h].relative_path) {
            map[h].unc_path = buildUncPath(storedUncBase, map[h].relative_path);
          }
        });
      }
      return map;
    }

    function showToast(msg) {
      var box = document.getElementById('llToast');
      var txt = document.getElementById('llToastMessage');
      if (!box || !txt) return;
      txt.textContent = msg;
      box.hidden = false;
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { box.hidden = true; }, 3200);
    }

    function copyText(text, successMsg) {
      var str = String(text || '');
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        return navigator.clipboard.writeText(str).then(function () {
          showToast(successMsg);
          return true;
        }).catch(function () {
          return fallbackCopyText(str, successMsg);
        });
      }
      return Promise.resolve(fallbackCopyText(str, successMsg));
    }

    function fallbackCopyText(str, successMsg) {
      try {
        var area = document.createElement('textarea');
        area.value = str;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
        showToast(successMsg);
        return true;
      } catch (e) {
        showToast('Copy unavailable in this browser context.');
        return false;
      }
    }

    function downloadTextFile(filename, content, mimeType) {
      var blob = new Blob([content], { type: mimeType || 'application/json;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    }

    function showOpenHelpBanner(pathText) {
      var banner = document.getElementById('llOpenHelpBanner');
      var pathEl = document.getElementById('llOpenHelpPath');
      if (pathEl) pathEl.textContent = String(pathText || '');
      if (banner) banner.hidden = false;
    }

    function hideOpenHelpBanner() {
      var banner = document.getElementById('llOpenHelpBanner');
      if (banner) banner.hidden = true;
    }

    function bindLiveFile(hash, fileObj, fileHandle) {
      if (!hash) return;
      if (fileObj) liveFileMap[hash] = fileObj;
      if (fileHandle) liveHandleMap[hash] = fileHandle;
      if (activeBlobUrls[hash]) {
        try { URL.revokeObjectURL(activeBlobUrls[hash]); } catch (_e) { /* ignore */ }
        delete activeBlobUrls[hash];
      }
    }

    function getLiveBlobUrl(rec) {
      if (!rec || !rec.file_hash) return Promise.resolve('');
      var hash = rec.file_hash;
      if (activeBlobUrls[hash]) return Promise.resolve(activeBlobUrls[hash]);
      var handle = liveHandleMap[hash];
      var filePromise = handle && typeof handle.getFile === 'function'
        ? handle.getFile().catch(function () { return liveFileMap[hash] || null; })
        : Promise.resolve(liveFileMap[hash] || null);
      return filePromise.then(function (fileObj) {
        if (!fileObj) return '';
        var expectedMime = getMimeTypeForFileType(rec.file_type);
        if (typeof Blob !== 'undefined' && fileObj instanceof Blob) {
          var typedBlob = (expectedMime && fileObj.type !== expectedMime && typeof fileObj.slice === 'function')
            ? fileObj.slice(0, fileObj.size, expectedMime)
            : fileObj;
          var url = URL.createObjectURL(typedBlob);
          activeBlobUrls[hash] = url;
          return url;
        }
        if (typeof fileObj.arrayBuffer === 'function') {
          return fileObj.arrayBuffer().then(function (buf) {
            var blob = new Blob([buf], { type: expectedMime });
            var url = URL.createObjectURL(blob);
            activeBlobUrls[hash] = url;
            return url;
          });
        }
        return '';
      }).catch(function () {
        return '';
      });
    }

    function openRecordFile(rec) {
      if (!rec) return Promise.resolve();
      var hasLive = Boolean(liveFileMap[rec.file_hash] || liveHandleMap[rec.file_hash]);
      var pageProtocol = typeof window !== 'undefined' && window.location ? window.location.protocol : '';
      var action = resolveOpenAction(rec, { hasLiveFile: hasLive, pageProtocol: pageProtocol });

      if (action.mode === 'live_blob') {
        return getLiveBlobUrl(rec).then(function (blobUrl) {
          if (!blobUrl) {
            var fallbackPath = rec.unc_path || rec.relative_path || rec.filename;
            copyText(fallbackPath, 'File handle expired — copied path to clipboard.');
            showOpenHelpBanner(fallbackPath);
            return;
          }
          if (rec.file_type === 'pdf') {
            var opened = null;
            try { opened = window.open(blobUrl, '_blank', 'noopener'); } catch (_e) { opened = null; }
            if (!opened) {
              var aPdf = document.createElement('a');
              aPdf.href = blobUrl;
              aPdf.target = '_blank';
              aPdf.rel = 'noopener';
              document.body.appendChild(aPdf);
              aPdf.click();
              document.body.removeChild(aPdf);
            }
            showToast('Opened "' + (rec.filename || rec.title) + '" in a new tab.');
          } else {
            var aDoc = document.createElement('a');
            aDoc.href = blobUrl;
            aDoc.download = rec.filename || rec.title || 'presentation';
            document.body.appendChild(aDoc);
            aDoc.click();
            document.body.removeChild(aDoc);
            showToast('Opening "' + (rec.filename || rec.title) + '" — click the file in your downloads bar if PowerPoint/Word does not launch automatically.');
          }
        });
      }

      if (action.mode === 'http_url' || action.mode === 'file_url') {
        if (action.mode === 'http_url') {
          var openedHttp = null;
          try { openedHttp = window.open(action.url, '_blank', 'noopener,noreferrer'); } catch (_e) { openedHttp = null; }
          if (openedHttp) return Promise.resolve();
        }
        var aLink = document.createElement('a');
        aLink.href = action.url;
        aLink.target = '_blank';
        aLink.rel = action.mode === 'http_url' ? 'noopener noreferrer' : 'noopener';
        document.body.appendChild(aLink);
        aLink.click();
        document.body.removeChild(aLink);
        return Promise.resolve();
      }

      var targetPath = rec.unc_path || rec.relative_path || rec.filename;
      showOpenHelpBanner(targetPath);
      return copyText(
        targetPath,
        'Copied path — press Win+R, Ctrl+V, Enter to open in Windows, or click "Browse Drive / Share" once to open files directly.'
      );
    }

    function createOpenFileControl(rec, extraClass) {
      var hasLive = Boolean(rec && (liveFileMap[rec.file_hash] || liveHandleMap[rec.file_hash]));
      var pageProtocol = typeof window !== 'undefined' && window.location ? window.location.protocol : '';
      var action = resolveOpenAction(rec, { hasLiveFile: hasLive, pageProtocol: pageProtocol });
      var cls = extraClass ? (' ' + extraClass) : '';

      if ((action.mode === 'file_url' || action.mode === 'http_url') && action.url) {
        var anchor = el('a', 'saved-link-add ll-open-file-btn' + cls, action.label);
        anchor.href = action.url;
        anchor.target = '_blank';
        anchor.rel = action.mode === 'http_url' ? 'noopener noreferrer' : 'noopener';
        anchor.title = action.hint;
        return anchor;
      }

      var baseClass = action.mode === 'live_blob'
        ? 'saved-link-add is-live-file ll-open-file-btn'
        : 'export-button ll-open-file-btn';
      var btn = el('button', baseClass + cls, action.label);
      btn.type = 'button';
      btn.title = action.hint;
      btn.addEventListener('click', function () {
        openRecordFile(rec);
      });
      return btn;
    }

    function appendHighlightedText(parentEl, text, query) {
      var str = String(text || '');
      var q = String(query || '').trim();
      if (!q) {
        parentEl.appendChild(document.createTextNode(str));
        return;
      }
      var lowStr = str.toLowerCase();
      var lowQ = q.toLowerCase();
      var pos = 0;
      var idx = lowStr.indexOf(lowQ);
      if (idx === -1) {
        parentEl.appendChild(document.createTextNode(str));
        return;
      }
      while (idx !== -1) {
        if (idx > pos) {
          parentEl.appendChild(document.createTextNode(str.slice(pos, idx)));
        }
        parentEl.appendChild(el('mark', 'll-highlight', str.slice(idx, idx + q.length)));
        pos = idx + q.length;
        idx = lowStr.indexOf(lowQ, pos);
      }
      if (pos < str.length) {
        parentEl.appendChild(document.createTextNode(str.slice(pos)));
      }
    }

    // Theme Sync (global across DLA MilSpec Finder pages)
    function applyTheme(pref) {
      currentThemePref = VALID_THEMES[pref] ? pref : 'system';
      var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      var resolved = currentThemePref === 'system' ? (prefersDark ? 'dark' : 'light') : currentThemePref;
      document.documentElement.setAttribute('data-theme', resolved);
      var metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) metaTheme.setAttribute('content', THEME_COLORS[resolved] || '#10233f');
      var sel = document.getElementById('llThemeSelect');
      if (sel) sel.value = currentThemePref;
      var icon = document.getElementById('llThemeToggleIcon');
      if (icon) icon.textContent = VALID_THEMES[resolved] === 'dark' ? '☀' : '☾';
    }

    function loadTheme() {
      var saved = 'system';
      try { saved = window.localStorage.getItem(THEME_STORAGE_KEY) || 'system'; } catch (e) { saved = 'system'; }
      applyTheme(saved);
    }

    function setTheme(pref) {
      applyTheme(pref);
      try { window.localStorage.setItem(THEME_STORAGE_KEY, currentThemePref); } catch (e) { /* ignore */ }
    }

    // Populate filter dropdowns dynamically from live state
    function syncFilterOptions() {
      var recs = Object.keys(state).map(function (k) { return state[k]; });
      var cats = {};
      var progs = {};
      var tags = {};
      var hasUncategorized = false;
      var topicsSet = {};
      DEFAULT_CATEGORIES.forEach(function (c) { cats[c] = true; });
      recs.forEach(function (r) {
        if (r.category) cats[r.category] = true;
        else hasUncategorized = true;
        if (r.program_or_system) progs[r.program_or_system] = true;
        if (r.topic_or_component) topicsSet[String(r.topic_or_component).trim().toLowerCase()] = true;
        (r.tags || []).forEach(function (t) { tags[t] = true; });
      });

      var catSel = document.getElementById('llCategoryFilter');
      if (catSel) {
        var prevCat = catSel.value || 'all';
        catSel.replaceChildren();
        catSel.appendChild(el('option', null, 'All categories')).value = 'all';
        Object.keys(cats).sort(function (a, b) { return a.localeCompare(b); }).forEach(function (val) {
          var opt = el('option', null, val);
          opt.value = val;
          catSel.appendChild(opt);
        });
        if (hasUncategorized) {
          var uncatOpt = el('option', null, 'Uncategorized');
          uncatOpt.value = '__uncategorized__';
          catSel.appendChild(uncatOpt);
        }
        catSel.value = (prevCat === 'all' || (prevCat === '__uncategorized__' && hasUncategorized) || cats[prevCat]) ? prevCat : 'all';
      }

      function fillSelect(selId, allLabel, keysObj) {
        var sel = document.getElementById(selId);
        if (!sel) return;
        var prev = sel.value || 'all';
        sel.replaceChildren();
        sel.appendChild(el('option', null, allLabel)).value = 'all';
        Object.keys(keysObj).sort(function (a, b) { return a.localeCompare(b); }).forEach(function (val) {
          var opt = el('option', null, val);
          opt.value = val;
          sel.appendChild(opt);
        });
        sel.value = (prev === 'all' || keysObj[prev]) ? prev : 'all';
      }

      fillSelect('llProgramFilter', 'All programs', progs);
      fillSelect('llTagFilter', 'All tags', tags);
      if (activeTopicFilter !== 'all' && !topicsSet[activeTopicFilter.toLowerCase()]) {
        activeTopicFilter = 'all';
      }
    }

    function syncRestoreDeletedBtn() {
      var restoreBtn = document.getElementById('llRestoreDeletedBtn');
      if (!restoreBtn) return;
      var delCount = Object.keys(deletedHashes).filter(function (k) { return Boolean(deletedHashes[k]); }).length;
      restoreBtn.hidden = delCount === 0;
      restoreBtn.textContent = 'Restore Deleted (' + delCount + ')';
    }

    function syncStatsAndQueue() {
      var all = Object.keys(state).map(function (k) { return state[k]; });
      var verified = all.filter(function (r) { return r.status === 'verified'; }).length;
      var needs = all.filter(function (r) { return r.status === 'needs_metadata'; }).length;

      var allEl = document.getElementById('llCountAll');
      var verEl = document.getElementById('llCountVerified');
      var needEl = document.getElementById('llCountNeeds');
      if (allEl) allEl.textContent = String(all.length);
      if (verEl) verEl.textContent = String(verified);
      if (needEl) needEl.textContent = String(needs);

      var banner = document.getElementById('llNeedsQueueBanner');
      var badge = document.getElementById('llNeedsQueueCount');
      if (banner && badge) {
        banner.hidden = needs === 0;
        badge.textContent = needs + (needs === 1 ? ' file needs metadata' : ' files need metadata');
      }

      var meta = document.getElementById('llCatalogMeta');
      if (meta) {
        var gen = baseCatalog.generated_at ? ('Indexed ' + baseCatalog.generated_at.slice(0, 10)) : 'Live local catalog';
        meta.textContent = all.length + ' lessons indexed (' + verified + ' verified, ' + needs + ' needs metadata) · ' + gen + ' · Base UNC: ' + customUncBase;
      }

      var statusFilterVal = document.getElementById('llStatusFilter').value || 'all';
      Array.prototype.forEach.call(document.querySelectorAll('.ll-status-pill'), function (btn) {
        btn.classList.toggle('is-active', btn.getAttribute('data-status-pill') === statusFilterVal);
      });
      syncRestoreDeletedBtn();
    }

    function openDeleteConfirmModal(fileHash) {
      var rec = state[fileHash];
      var modal = document.getElementById('llDeleteConfirmModal');
      if (!rec || !modal) return;
      pendingDeleteHash = fileHash;
      var descEl = document.getElementById('llDeleteConfirmDesc');
      if (descEl) {
        descEl.textContent = 'Are you sure you want to delete "' + (rec.title || rec.filename) + '" (' + (rec.filename || fileHash.slice(0, 12)) + ') from the catalog?';
      }
      var metaEl = document.getElementById('llDeleteConfirmMeta');
      if (metaEl) {
        metaEl.textContent = baseCatalog.records[fileHash]
          ? 'You can restore deleted shipped catalog entries anytime under Settings / UNC.'
          : 'Browser-uploaded entry — rescan or re-upload later if you want it back.';
      }
      modal.hidden = false;
      var cancelBtn = document.getElementById('llCancelDeleteBtn');
      if (cancelBtn) cancelBtn.focus();
    }

    function closeDeleteConfirmModal() {
      var modal = document.getElementById('llDeleteConfirmModal');
      if (modal) modal.hidden = true;
      pendingDeleteHash = '';
    }

    function executeConfirmedDelete() {
      var hash = pendingDeleteHash;
      var rec = state[hash];
      if (!rec) {
        closeDeleteConfirmModal();
        return;
      }
      var isBase = Boolean(baseCatalog.records[hash]);
      var delRes = applyRecordDeletion(state, deletedHashes, hash, isBase);
      state = delRes.nextRecords;
      deletedHashes = delRes.nextDeleted;
      delete localOverlay[hash];
      if (isBase) saveStoredDeleted();
      saveStoredOverlay();

      if (activeBlobUrls[hash]) {
        try { URL.revokeObjectURL(activeBlobUrls[hash]); } catch (_e) { /* ignore */ }
        delete activeBlobUrls[hash];
      }
      delete liveFileMap[hash];
      delete liveHandleMap[hash];

      closeDeleteConfirmModal();
      if (activePreviewHash === hash) closePreviewModal();
      if (activeEditingHash === hash) closeEditorModal();

      renderCards();
      showToast('Deleted "' + (rec.title || rec.filename) + '" from catalog.');
    }

    function renderTopicExplorer() {
      var facets = buildTopicFacetSummary(state);
      var catVal = (document.getElementById('llCategoryFilter') && document.getElementById('llCategoryFilter').value) || 'all';
      var progVal = (document.getElementById('llProgramFilter') && document.getElementById('llProgramFilter').value) || 'all';
      var tagVal = (document.getElementById('llTagFilter') && document.getElementById('llTagFilter').value) || 'all';
      var typeVal = (document.getElementById('llTypeFilter') && document.getElementById('llTypeFilter').value) || 'all';
      var statusVal = (document.getElementById('llStatusFilter') && document.getElementById('llStatusFilter').value) || 'all';
      var queryVal = (document.getElementById('llSearchInput') && document.getElementById('llSearchInput').value.trim()) || '';

      var tilesGrid = document.getElementById('llCategoryTilesGrid');
      if (tilesGrid) {
        tilesGrid.replaceChildren();

        var allTile = el('button', 'll-topic-tile tone-blue' + (catVal === 'all' ? ' is-active' : ''));
        allTile.type = 'button';
        allTile.setAttribute('data-topic-cat', 'all');
        var allHead = el('div', 'll-topic-tile-head');
        allHead.appendChild(el('span', 'll-topic-tile-name', '✦ All Topics'));
        allHead.appendChild(el('span', 'll-topic-tile-count', String(facets.total)));
        allTile.appendChild(allHead);
        var allBar = el('div', 'll-topic-tile-bar');
        var allFill = el('div', 'll-topic-tile-fill');
        allFill.style.width = (facets.total ? Math.round((facets.verified / facets.total) * 100) : 0) + '%';
        allBar.appendChild(allFill);
        allTile.appendChild(allBar);
        allTile.appendChild(el('div', 'll-topic-tile-topics', facets.verified + ' verified · ' + facets.needs + ' needs metadata'));
        allTile.addEventListener('click', function () {
          var sel = document.getElementById('llCategoryFilter');
          if (sel) sel.value = 'all';
          renderCards();
        });
        tilesGrid.appendChild(allTile);

        facets.categories.forEach(function (cat) {
          var isAct = catVal === cat.filterValue;
          var tile = el(
            'button',
            'll-topic-tile tone-' + cat.tone + (isAct ? ' is-active' : '') + (cat.count === 0 ? ' is-empty' : '')
          );
          tile.type = 'button';
          tile.setAttribute('data-topic-cat', cat.filterValue);
          tile.title = 'Filter by ' + cat.name + ' (' + cat.count + ' lesson' + (cat.count === 1 ? '' : 's') + ')';
          var head = el('div', 'll-topic-tile-head');
          head.appendChild(el('span', 'll-topic-tile-name', cat.icon + ' ' + cat.name));
          head.appendChild(el('span', 'll-topic-tile-count', String(cat.count)));
          tile.appendChild(head);

          var bar = el('div', 'll-topic-tile-bar');
          var fill = el('div', 'll-topic-tile-fill');
          fill.style.width = (cat.count ? Math.round((cat.verifiedCount / cat.count) * 100) : 0) + '%';
          bar.appendChild(fill);
          tile.appendChild(bar);

          var subTxt = cat.topTopics && cat.topTopics.length
            ? cat.topTopics.join(' · ')
            : (cat.count ? (cat.verifiedCount + ' verified') : 'No lessons yet');
          tile.appendChild(el('div', 'll-topic-tile-topics', subTxt));

          tile.addEventListener('click', function () {
            var sel = document.getElementById('llCategoryFilter');
            if (!sel) return;
            sel.value = sel.value === cat.filterValue ? 'all' : cat.filterValue;
            renderCards();
          });
          tilesGrid.appendChild(tile);
        });
      }

      Array.prototype.forEach.call(document.querySelectorAll('.ll-facet-tab'), function (tabBtn) {
        var mode = tabBtn.getAttribute('data-facet-tab') || 'tags';
        var isSel = mode === activeFacetTab;
        tabBtn.classList.toggle('is-active', isSel);
        tabBtn.setAttribute('aria-selected', isSel ? 'true' : 'false');
      });

      var cloudEl = document.getElementById('llFacetCloud');
      if (cloudEl) {
        cloudEl.replaceChildren();
        var items = facets[activeFacetTab] || [];
        if (!items.length) {
          cloudEl.appendChild(el('span', 'll-catalog-meta', 'No populated items yet — curate presentation metadata with Copilot to populate this topic cloud.'));
        } else {
          items.forEach(function (it) {
            var isMatch = activeFacetTab === 'tags'
              ? (tagVal !== 'all' && tagVal.toLowerCase() === it.name.toLowerCase())
              : (activeFacetTab === 'topics'
                ? (activeTopicFilter !== 'all' && activeTopicFilter.toLowerCase() === it.name.toLowerCase())
                : (progVal !== 'all' && progVal === it.name));
            var pill = el('button', 'll-facet-pill' + (isMatch ? ' is-active' : ''));
            pill.type = 'button';
            pill.appendChild(document.createTextNode(activeFacetTab === 'tags' ? ('#' + it.name) : it.name));
            pill.appendChild(el('span', 'll-facet-pill-count', String(it.count)));
            pill.addEventListener('click', function () {
              if (activeFacetTab === 'tags') {
                var tf = document.getElementById('llTagFilter');
                if (tf) tf.value = (tf.value.toLowerCase() === it.name.toLowerCase()) ? 'all' : it.name;
              } else if (activeFacetTab === 'topics') {
                activeTopicFilter = (activeTopicFilter.toLowerCase() === it.name.toLowerCase()) ? 'all' : it.name;
              } else {
                var pf = document.getElementById('llProgramFilter');
                if (pf) pf.value = (pf.value === it.name) ? 'all' : it.name;
              }
              renderCards();
            });
            cloudEl.appendChild(pill);
          });
        }
      }

      var chipsEl = document.getElementById('llActiveFilterChips');
      if (chipsEl) {
        chipsEl.replaceChildren();
        var activeList = [];
        if (catVal !== 'all') {
          activeList.push({
            label: 'Category: ' + (catVal === '__uncategorized__' ? 'Uncategorized' : catVal),
            clear: function () { document.getElementById('llCategoryFilter').value = 'all'; }
          });
        }
        if (activeTopicFilter !== 'all') {
          activeList.push({
            label: 'Topic: ' + activeTopicFilter,
            clear: function () { activeTopicFilter = 'all'; }
          });
        }
        if (progVal !== 'all') {
          activeList.push({
            label: 'Program: ' + progVal,
            clear: function () { document.getElementById('llProgramFilter').value = 'all'; }
          });
        }
        if (tagVal !== 'all') {
          activeList.push({
            label: 'Tag: #' + tagVal,
            clear: function () { document.getElementById('llTagFilter').value = 'all'; }
          });
        }
        if (typeVal !== 'all') {
          activeList.push({
            label: 'Type: ' + typeVal.toUpperCase(),
            clear: function () { document.getElementById('llTypeFilter').value = 'all'; }
          });
        }
        if (statusVal !== 'all') {
          activeList.push({
            label: 'Status: ' + (statusVal === 'verified' ? 'Verified' : 'Needs Metadata'),
            clear: function () { document.getElementById('llStatusFilter').value = 'all'; }
          });
        }
        if (queryVal) {
          activeList.push({
            label: 'Search: "' + queryVal + '"',
            clear: function () { document.getElementById('llSearchInput').value = ''; }
          });
        }

        if (!activeList.length) {
          chipsEl.hidden = true;
        } else {
          chipsEl.hidden = false;
          chipsEl.appendChild(el('span', 'll-active-label', 'Active Filters:'));
          activeList.forEach(function (item) {
            var chip = el('button', 'll-active-chip', item.label + ' ×');
            chip.type = 'button';
            chip.title = 'Remove filter';
            chip.addEventListener('click', function () {
              item.clear();
              renderCards();
            });
            chipsEl.appendChild(chip);
          });
          var clearAllChip = el('button', 'll-active-chip is-clear', 'Clear All');
          clearAllChip.type = 'button';
          clearAllChip.addEventListener('click', function () {
            document.getElementById('llResetFiltersBtn').click();
          });
          chipsEl.appendChild(clearAllChip);
        }
      }
    }

    function buildLessonCardElement(rec, query, isCompact) {
      if (isCompact) {
        var rowCard = el('article', 'll-card ll-card-compact' + (rec.status === 'needs_metadata' ? ' is-needs-metadata' : ''));
        rowCard.setAttribute('data-file-hash', rec.file_hash);

        var leftCol = el('div', 'll-compact-main');
        var topLine = el('div', 'll-compact-title-row');
        var stBadgeCompact = el(
          'span',
          'll-badge ll-badge-status ' + (rec.status === 'verified' ? 'is-verified' : 'is-needs'),
          rec.status === 'verified' ? '✓ Verified' : '⚠ Needs'
        );
        topLine.appendChild(stBadgeCompact);
        if (rec.category) {
          var compactCatBtn = el('button', 'll-badge ll-badge-cat ll-badge-clickable', rec.category);
          compactCatBtn.type = 'button';
          compactCatBtn.title = 'Filter to ' + rec.category;
          compactCatBtn.addEventListener('click', function () {
            var cf = document.getElementById('llCategoryFilter');
            if (cf) {
              cf.value = cf.value === rec.category ? 'all' : rec.category;
              renderCards();
            }
          });
          topLine.appendChild(compactCatBtn);
        }
        topLine.appendChild(el('span', 'll-badge ll-badge-type', (rec.file_type || 'file').toUpperCase()));

        var cTitleBtn = el('button', 'll-card-title-btn ll-compact-title-btn', rec.title);
        cTitleBtn.type = 'button';
        cTitleBtn.addEventListener('click', function () {
          openPreviewModal(rec.file_hash);
        });
        topLine.appendChild(cTitleBtn);
        leftCol.appendChild(topLine);

        var summaryLine = [rec.program_or_system, rec.topic_or_component, rec.key_takeaway || rec.filename].filter(Boolean).join(' · ');
        leftCol.appendChild(el('div', 'll-compact-summary', summaryLine));
        rowCard.appendChild(leftCol);

        var compactActions = el('div', 'll-card-actions');
        compactActions.appendChild(createOpenFileControl(rec));
        var cPreviewBtn = el('button', 'export-button ll-preview-btn', 'Preview');
        cPreviewBtn.type = 'button';
        cPreviewBtn.addEventListener('click', function () { openPreviewModal(rec.file_hash); });
        compactActions.appendChild(cPreviewBtn);

        var cEditBtn = el('button', rec.status === 'needs_metadata' ? 'saved-link-add ll-edit-btn' : 'export-button ll-edit-btn', 'Edit');
        cEditBtn.type = 'button';
        cEditBtn.addEventListener('click', function () { openEditorModal(rec.file_hash); });
        compactActions.appendChild(cEditBtn);

        var cDelBtn = el('button', 'export-button ll-delete-btn', 'Delete');
        cDelBtn.type = 'button';
        cDelBtn.addEventListener('click', function () { openDeleteConfirmModal(rec.file_hash); });
        compactActions.appendChild(cDelBtn);

        rowCard.appendChild(compactActions);
        return rowCard;
      }

      var card = el('article', 'll-card' + (rec.status === 'needs_metadata' ? ' is-needs-metadata' : ''));
      card.setAttribute('data-file-hash', rec.file_hash);

      var top = el('div', 'll-card-top');
      var badges = el('div', 'll-card-badges');
      if (rec.category) {
        var catBtn = el('button', 'll-badge ll-badge-cat ll-badge-clickable', rec.category);
        catBtn.type = 'button';
        catBtn.title = 'Filter by category: ' + rec.category;
        catBtn.addEventListener('click', function () {
          var cf = document.getElementById('llCategoryFilter');
          if (cf) {
            cf.value = cf.value === rec.category ? 'all' : rec.category;
            renderCards();
          }
        });
        badges.appendChild(catBtn);
      }
      badges.appendChild(el('span', 'll-badge ll-badge-type', (rec.file_type || 'file').toUpperCase()));
      top.appendChild(badges);

      var stBadge = el(
        'span',
        'll-badge ll-badge-status ' + (rec.status === 'verified' ? 'is-verified' : 'is-needs'),
        rec.status === 'verified' ? '✓ Verified' : '⚠ Needs Metadata'
      );
      top.appendChild(stBadge);
      card.appendChild(top);

      var titleHeading = el('h3', 'll-card-title');
      var titleBtn = el('button', 'll-card-title-btn', rec.title);
      titleBtn.type = 'button';
      titleBtn.title = 'Preview slides / document & lesson details';
      titleBtn.addEventListener('click', function () {
        openPreviewModal(rec.file_hash);
      });
      titleHeading.appendChild(titleBtn);
      card.appendChild(titleHeading);

      var subParts = [];
      if (rec.program_or_system) subParts.push('Program: ' + rec.program_or_system);
      if (rec.topic_or_component) subParts.push('Topic: ' + rec.topic_or_component);
      if (rec.extracted_text && rec.extracted_text.length) subParts.push(rec.extracted_text.length + ' slide/pages');
      if (subParts.length) {
        card.appendChild(el('div', 'll-card-sub', subParts.join(' · ')));
      }

      if (rec.key_takeaway) {
        card.appendChild(el('p', 'll-card-takeaway', 'Takeaway: ' + rec.key_takeaway));
      } else if (rec.status === 'needs_metadata') {
        card.appendChild(el('p', 'll-card-takeaway', 'Metadata pending — click Edit / Add Metadata or use Copy Prompt for AI to populate takeaway and tags.'));
      }

      if (rec.root_cause) {
        card.appendChild(el('p', 'll-card-root', 'Root Cause: ' + rec.root_cause));
      }

      var snippet = query ? findTextSnippet(rec, query) : null;
      if (snippet) {
        card.appendChild(el('div', 'll-card-snippet', 'Match on slide/page ' + snippet.slide_or_page + ': "' + snippet.excerpt + '"'));
      }

      if (rec.tags && rec.tags.length) {
        var tagsRow = el('div', 'll-tags-row');
        rec.tags.forEach(function (t) {
          var tBtn = el('button', 'll-tag-chip', '#' + t);
          tBtn.type = 'button';
          tBtn.addEventListener('click', function () {
            var tf = document.getElementById('llTagFilter');
            if (tf) {
              tf.value = t;
              renderCards();
            }
          });
          tagsRow.appendChild(tBtn);
        });
        card.appendChild(tagsRow);
      }

      var uncRow = el('div', 'll-unc-row', rec.unc_path);
      uncRow.title = rec.unc_path;
      card.appendChild(uncRow);

      var footer = el('div', 'll-card-footer');
      footer.appendChild(el('span', 'll-card-contrib', rec.contributor ? ('By ' + rec.contributor) : (rec.modified_date ? ('Modified ' + rec.modified_date.slice(0, 10)) : rec.filename)));

      var actions = el('div', 'll-card-actions');
      actions.appendChild(createOpenFileControl(rec));

      var previewBtn = el('button', 'export-button ll-preview-btn', 'Preview');
      previewBtn.type = 'button';
      previewBtn.addEventListener('click', function () {
        openPreviewModal(rec.file_hash);
      });
      actions.appendChild(previewBtn);

      var uncBtn = el('button', 'export-button ll-copy-unc-btn', 'Copy UNC Path');
      uncBtn.type = 'button';
      uncBtn.addEventListener('click', function () {
        copyText(rec.unc_path, 'Copied UNC path to clipboard — paste into Windows Explorer or Win+R.');
      });
      actions.appendChild(uncBtn);

      var editBtn = el('button', rec.status === 'needs_metadata' ? 'saved-link-add ll-edit-btn' : 'export-button ll-edit-btn', 'Edit / Add Metadata');
      editBtn.type = 'button';
      editBtn.addEventListener('click', function () {
        openEditorModal(rec.file_hash);
      });
      actions.appendChild(editBtn);

      var deleteBtn = el('button', 'export-button ll-delete-btn', 'Delete');
      deleteBtn.type = 'button';
      deleteBtn.title = 'Remove lesson from catalog';
      deleteBtn.addEventListener('click', function () {
        openDeleteConfirmModal(rec.file_hash);
      });
      actions.appendChild(deleteBtn);

      footer.appendChild(actions);
      card.appendChild(footer);
      return card;
    }

    function renderCards() {
      var grid = document.getElementById('llCardsGrid');
      var empty = document.getElementById('llEmptyState');
      var countEl = document.getElementById('llResultCount');
      if (!grid) return;

      syncFilterOptions();
      syncStatsAndQueue();
      renderTopicExplorer();

      Array.prototype.forEach.call(document.querySelectorAll('.ll-view-btn'), function (vBtn) {
        var mode = vBtn.getAttribute('data-view-mode') || 'cards';
        var active = mode === activeViewMode;
        vBtn.classList.toggle('is-active', active);
        vBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });

      var query = (document.getElementById('llSearchInput').value || '').trim();
      var sortEl = document.getElementById('llSortSelect');
      var filters = {
        query: query,
        category: document.getElementById('llCategoryFilter').value || 'all',
        program: document.getElementById('llProgramFilter').value || 'all',
        topic: activeTopicFilter || 'all',
        fileType: document.getElementById('llTypeFilter').value || 'all',
        tag: document.getElementById('llTagFilter').value || 'all',
        status: document.getElementById('llStatusFilter').value || 'all',
        sortBy: (sortEl && sortEl.value) || 'needs_first'
      };

      var matches = filterLessons(state, filters);
      lastFilteredMatches = matches;
      var totalCount = Object.keys(state).length;
      if (countEl) {
        countEl.textContent = 'Showing ' + matches.length + ' of ' + totalCount + ' lessons';
      }

      var isGrouped = activeViewMode === 'by_category' || activeViewMode === 'by_program';
      var isCompact = activeViewMode === 'compact';
      grid.classList.toggle('is-grouped', isGrouped);
      grid.classList.toggle('is-compact', isCompact);

      grid.replaceChildren();
      if (empty) empty.hidden = matches.length > 0;
      if (!matches.length) return;

      var frag = document.createDocumentFragment();
      if (isGrouped) {
        var groupsMap = {};
        matches.forEach(function (rec) {
          var grpKey = activeViewMode === 'by_category'
            ? (String(rec.category || '').trim() || 'Uncategorized')
            : (String(rec.program_or_system || '').trim() || 'General / Unassigned');
          if (!groupsMap[grpKey]) groupsMap[grpKey] = [];
          groupsMap[grpKey].push(rec);
        });
        var fallbackBucket = activeViewMode === 'by_category' ? 'Uncategorized' : 'General / Unassigned';
        var groupKeys = Object.keys(groupsMap).sort(function (a, b) {
          if (a === fallbackBucket && b !== fallbackBucket) return 1;
          if (b === fallbackBucket && a !== fallbackBucket) return -1;
          if (groupsMap[a].length !== groupsMap[b].length) return groupsMap[b].length - groupsMap[a].length;
          return a.localeCompare(b);
        });
        groupKeys.forEach(function (gKey) {
          var groupRecs = groupsMap[gKey];
          var verInGroup = groupRecs.filter(function (r) { return r.status === 'verified'; }).length;
          var meta = CATEGORY_META[gKey] || { icon: activeViewMode === 'by_program' ? '🚀' : '📁', tone: 'neutral' };
          var det = el('details', 'll-group-section');
          det.open = true;

          var sum = el('summary', 'll-group-head');
          sum.appendChild(el('span', 'll-group-title', meta.icon + ' ' + gKey));
          var statsRow = el('span', 'll-group-stats');
          statsRow.appendChild(el('span', 'll-meta-chip', groupRecs.length + ' lesson' + (groupRecs.length === 1 ? '' : 's')));
          statsRow.appendChild(el('span', 'll-meta-chip', verInGroup + ' verified'));
          sum.appendChild(statsRow);
          det.appendChild(sum);

          var groupGrid = el('div', 'll-group-cards');
          groupRecs.forEach(function (rec) {
            groupGrid.appendChild(buildLessonCardElement(rec, query, false));
          });
          det.appendChild(groupGrid);
          frag.appendChild(det);
        });
      } else {
        matches.forEach(function (rec) {
          frag.appendChild(buildLessonCardElement(rec, query, isCompact));
        });
      }
      grid.appendChild(frag);
    }

    // Document / Slide Preview Modal
    function openPreviewModal(fileHash) {
      var rec = state[fileHash];
      var modal = document.getElementById('llPreviewModal');
      if (!rec || !modal) return;
      activePreviewHash = fileHash;

      document.getElementById('llPreviewTitle').textContent = rec.title || rec.filename;
      var metaParts = [(rec.file_type || 'FILE').toUpperCase()];
      if (rec.extracted_text && rec.extracted_text.length) {
        metaParts.push(rec.extracted_text.length + ' slide/pages');
      }
      if (rec.program_or_system) metaParts.push(rec.program_or_system);
      if (rec.category) metaParts.push(rec.category);
      document.getElementById('llPreviewMeta').textContent = metaParts.join(' · ');

      var uncSpan = document.getElementById('llPreviewUncPath');
      var displayPath = rec.unc_path || rec.relative_path || rec.filename;
      uncSpan.textContent = displayPath;
      uncSpan.title = displayPath;

      var openSlot = document.getElementById('llPreviewOpenSlot');
      if (openSlot) {
        openSlot.replaceChildren();
        openSlot.appendChild(createOpenFileControl(rec, 'll-preview-open-btn'));
      }

      var sumBox = document.getElementById('llPreviewSummaryBox');
      sumBox.replaceChildren();
      var hasSummaryRows = Boolean(rec.key_takeaway || rec.root_cause || rec.ai_summary);
      sumBox.hidden = !hasSummaryRows;
      if (rec.key_takeaway) {
        var pTake = el('p');
        pTake.appendChild(el('strong', null, 'Key Takeaway: '));
        pTake.appendChild(document.createTextNode(rec.key_takeaway));
        sumBox.appendChild(pTake);
      }
      if (rec.root_cause) {
        var pRoot = el('p');
        pRoot.appendChild(el('strong', null, 'Root Cause: '));
        pRoot.appendChild(document.createTextNode(rec.root_cause));
        sumBox.appendChild(pRoot);
      }
      if (rec.ai_summary) {
        var pSum = el('p');
        pSum.appendChild(el('strong', null, 'Summary: '));
        pSum.appendChild(document.createTextNode(rec.ai_summary));
        sumBox.appendChild(pSum);
      }

      var contentEl = document.getElementById('llPreviewContent');
      contentEl.replaceChildren();

      var isLivePdf = rec.file_type === 'pdf' && Boolean(liveFileMap[rec.file_hash] || liveHandleMap[rec.file_hash]);
      if (isLivePdf) {
        getLiveBlobUrl(rec).then(function (blobUrl) {
          if (!blobUrl || activePreviewHash !== rec.file_hash) return;
          var frame = document.createElement('iframe');
          frame.className = 'll-pdf-frame';
          frame.title = (rec.title || rec.filename || 'PDF') + ' preview';
          frame.src = blobUrl;
          contentEl.insertBefore(frame, contentEl.firstChild);
        });
      }

      var activeQuery = (document.getElementById('llSearchInput') && document.getElementById('llSearchInput').value) || '';
      if (rec.extracted_text && rec.extracted_text.length) {
        var slidesWrap = el('div', 'll-preview-slides');
        rec.extracted_text.forEach(function (pg) {
          var item = el('div', 'll-extract-page');
          item.appendChild(el('strong', null, 'Slide / Page ' + pg.slide_or_page));
          appendHighlightedText(item, pg.text || '', activeQuery);
          slidesWrap.appendChild(item);
        });
        contentEl.appendChild(slidesWrap);
      } else if (!isLivePdf) {
        var emptyBox = el('div', 'll-preview-empty');
        emptyBox.appendChild(document.createTextNode('No cached slide/page text yet. Click '));
        emptyBox.appendChild(el('strong', null, 'Open File'));
        emptyBox.appendChild(document.createTextNode(' above to view the file directly, or run '));
        emptyBox.appendChild(el('code', null, 'scripts/run_indexer.bat'));
        emptyBox.appendChild(document.createTextNode(' to extract searchable slide/page text.'));
        contentEl.appendChild(emptyBox);
      }

      modal.hidden = false;
      var closeBtn = document.getElementById('llClosePreviewBtn');
      if (closeBtn) closeBtn.focus();
    }

    function closePreviewModal() {
      var modal = document.getElementById('llPreviewModal');
      if (modal) modal.hidden = true;
      activePreviewHash = '';
      var contentEl = document.getElementById('llPreviewContent');
      if (contentEl) contentEl.replaceChildren();
    }

    // Metadata Editor Modal
    function openEditorModal(fileHash) {
      var rec = state[fileHash];
      if (!rec) return;
      activeEditingHash = fileHash;
      var modal = document.getElementById('llEditorModal');
      document.getElementById('llEditorFileName').textContent = rec.filename || rec.title;
      document.getElementById('llEditorFileMeta').textContent = (rec.file_type || 'FILE').toUpperCase() + ' · ' + (rec.extracted_text ? rec.extracted_text.length : 0) + ' slide/pages';
      var editorOpenSlot = document.getElementById('llEditorOpenSlot');
      if (editorOpenSlot) {
        editorOpenSlot.replaceChildren();
        editorOpenSlot.appendChild(createOpenFileControl(rec, 'll-editor-open-btn'));
      }
      document.getElementById('llEditorHash').textContent = 'SHA-256: ' + rec.file_hash;
      document.getElementById('llEditorUncPath').textContent = 'UNC: ' + rec.unc_path;

      document.getElementById('llEditTitle').value = rec.title || '';
      document.getElementById('llEditCategory').value = rec.category || '';
      document.getElementById('llEditProgram').value = rec.program_or_system || '';
      document.getElementById('llEditTopic').value = rec.topic_or_component || '';
      document.getElementById('llEditStatus').value = rec.status || 'needs_metadata';
      document.getElementById('llEditContributor').value = rec.contributor || '';
      document.getElementById('llEditTags').value = (rec.tags || []).join(', ');
      document.getElementById('llEditRootCause').value = rec.root_cause || '';
      document.getElementById('llEditKeyTakeaway').value = rec.key_takeaway || '';
      document.getElementById('llEditAiSummary').value = rec.ai_summary || '';
      document.getElementById('llAiJsonInput').value = '';

      var parseSt = document.getElementById('llAiParseStatus');
      parseSt.textContent = '';
      parseSt.classList.remove('is-error');

      var extList = document.getElementById('llEditorExtractList');
      extList.replaceChildren();
      if (rec.extracted_text && rec.extracted_text.length) {
        rec.extracted_text.forEach(function (pg) {
          var item = el('div', 'll-extract-page');
          item.appendChild(el('strong', null, 'Slide / Page ' + pg.slide_or_page));
          item.appendChild(document.createTextNode(pg.text || ''));
          extList.appendChild(item);
        });
      } else {
        extList.appendChild(el('div', 'll-extract-page', 'No extracted text cached yet. Run Python indexer (scripts/run_indexer.bat) to populate slide/page text.'));
      }

      modal.hidden = false;
      document.getElementById('llEditTitle').focus();
    }

    function closeEditorModal() {
      var modal = document.getElementById('llEditorModal');
      if (modal) modal.hidden = true;
      activeEditingHash = '';
    }

    function handleCopyAiPrompt() {
      var rec = state[activeEditingHash];
      if (!rec) return;
      var prompt = buildAiPrompt(rec);
      copyText(prompt, 'Copied AI prompt with extracted slide/page text & schema to clipboard.');
      var st = document.getElementById('llAiParseStatus');
      if (st) {
        st.textContent = '✓ Copied prompt to clipboard — run in your LLM and paste JSON below.';
        st.classList.remove('is-error');
      }
    }

    function handleApplyAiJson() {
      var raw = document.getElementById('llAiJsonInput').value;
      var st = document.getElementById('llAiParseStatus');
      try {
        var parsed = parseAiMetadataResponse(raw);
        if (parsed.title) document.getElementById('llEditTitle').value = parsed.title;
        if (parsed.category) document.getElementById('llEditCategory').value = parsed.category;
        if (parsed.program_or_system) document.getElementById('llEditProgram').value = parsed.program_or_system;
        if (parsed.topic_or_component) document.getElementById('llEditTopic').value = parsed.topic_or_component;
        if (parsed.root_cause) document.getElementById('llEditRootCause').value = parsed.root_cause;
        if (parsed.key_takeaway) document.getElementById('llEditKeyTakeaway').value = parsed.key_takeaway;
        if (parsed.ai_summary) document.getElementById('llEditAiSummary').value = parsed.ai_summary;
        if (parsed.tags && parsed.tags.length) document.getElementById('llEditTags').value = parsed.tags.join(', ');
        if (parsed.contributor) document.getElementById('llEditContributor').value = parsed.contributor;
        document.getElementById('llEditStatus').value = parsed.status || 'verified';
        st.textContent = '✓ Applied AI metadata fields — review and click Save Metadata.';
        st.classList.remove('is-error');
      } catch (err) {
        st.textContent = 'Error parsing AI JSON: ' + err.message;
        st.classList.add('is-error');
      }
    }

    function writeContributionToFolder(filename, jsonText) {
      if (!activeDirHandle || typeof activeDirHandle.getDirectoryHandle !== 'function') {
        return Promise.resolve(false);
      }
      return activeDirHandle.getDirectoryHandle('_contributions', { create: true }).then(function (contribDir) {
        return contribDir.getFileHandle(filename, { create: true });
      }).then(function (fileHandle) {
        return fileHandle.createWritable().then(function (writable) {
          return writable.write(jsonText).then(function () {
            return writable.close();
          });
        });
      }).then(function () {
        return true;
      }).catch(function () {
        return false;
      });
    }

    function handleSaveMetadata(event) {
      if (event) event.preventDefault();
      var rec = state[activeEditingHash];
      if (!rec) return;

      var formStatus = document.getElementById('llEditStatus').value;
      var formValues = {
        title: document.getElementById('llEditTitle').value,
        category: document.getElementById('llEditCategory').value,
        program_or_system: document.getElementById('llEditProgram').value,
        topic_or_component: document.getElementById('llEditTopic').value,
        root_cause: document.getElementById('llEditRootCause').value,
        key_takeaway: document.getElementById('llEditKeyTakeaway').value,
        ai_summary: document.getElementById('llEditAiSummary').value,
        tags: document.getElementById('llEditTags').value,
        contributor: document.getElementById('llEditContributor').value,
        status: formStatus
      };

      // Auto-promote newly curated items to verified when substantive metadata was added
      if (formValues.status === 'needs_metadata' &&
          (formValues.category.trim() || formValues.key_takeaway.trim() || formValues.root_cause.trim() || formValues.ai_summary.trim())) {
        formValues.status = 'verified';
      }

      var contribPayload = buildContributionPayload(rec, formValues);
      var updated = normalizeRecord(Object.assign({}, rec, contribPayload), rec.file_hash);
      state[rec.file_hash] = updated;
      localOverlay[rec.file_hash] = updated;
      saveStoredOverlay();

      var outFileName = buildContributionFilename(rec.file_hash, new Date());
      var outJson = JSON.stringify(contribPayload, null, 2) + '\n';

      closeEditorModal();
      renderCards();

      writeContributionToFolder(outFileName, outJson).then(function (wroteDirectly) {
        if (wroteDirectly) {
          showToast('Saved _contributions/' + outFileName + ' directly and updated live UI.');
        } else {
          downloadTextFile(outFileName, outJson);
          showToast('Downloaded ' + outFileName + ' (drop into _contributions/) and updated live UI.');
        }
      });
    }

    function updateScanProgress(current, total, filename) {
      var bar = document.getElementById('llScanProgressBar');
      var txtEl = document.getElementById('llScanProgressText');
      var cntEl = document.getElementById('llScanProgressCount');
      var fillEl = document.getElementById('llScanProgressFill');
      if (!bar) return;
      bar.hidden = false;
      if (txtEl) txtEl.textContent = filename ? ('Scanning ' + filename + '…') : 'Scanning files…';
      if (cntEl) cntEl.textContent = String(current) + ' / ' + String(total);
      if (fillEl) {
        var pct = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0;
        fillEl.style.width = pct + '%';
      }
    }

    function hideScanProgress() {
      var bar = document.getElementById('llScanProgressBar');
      var fillEl = document.getElementById('llScanProgressFill');
      if (bar) bar.hidden = true;
      if (fillEl) fillEl.style.width = '0%';
    }

    function maybeShowPlaceholderUncBanner() {
      var banner = document.getElementById('llPlaceholderUncBanner');
      if (!banner) return;
      if (!placeholderUncDismissed && isPlaceholderUncBase(customUncBase)) {
        var quickIn = document.getElementById('llQuickUncInput');
        if (quickIn && !quickIn.value) quickIn.value = customUncBase;
        banner.hidden = false;
      } else {
        banner.hidden = true;
      }
    }

    function hidePlaceholderUncBanner() {
      var banner = document.getElementById('llPlaceholderUncBanner');
      if (banner) banner.hidden = true;
    }

    function applyBaseUncPath(newBase) {
      var trimmed = String(newBase || '').trim() || '\\\\fileserver\\Engineering\\Presentations';
      customUncBase = trimmed;
      storedUncBase = trimmed;
      saveStoredUnc(customUncBase);
      var mainUncIn = document.getElementById('llUncBaseInput');
      if (mainUncIn) mainUncIn.value = customUncBase;
      var quickUncIn = document.getElementById('llQuickUncInput');
      if (quickUncIn) quickUncIn.value = customUncBase;
      var stageUncIn = document.getElementById('llStageUncBaseInput');
      if (stageUncIn) stageUncIn.value = customUncBase;
      Object.keys(state).forEach(function (h) {
        if (state[h].relative_path) {
          var nextUnc = buildUncPath(customUncBase, state[h].relative_path);
          state[h].unc_path = nextUnc;
          if (localOverlay[h]) localOverlay[h].unc_path = nextUnc;
        }
      });
      if (!isPlaceholderUncBase(customUncBase)) {
        hidePlaceholderUncBanner();
      }
      saveStoredOverlay();
      renderCards();
      showToast('Updated Base Folder / UNC Path across live catalog.');
    }

    function getCurrentCopilotBundle() {
      var locEl = document.getElementById('llCopilotLocationInput');
      var modeEl = document.getElementById('llCopilotModeSelect');
      var chunkEl = document.getElementById('llCopilotChunkSizeSelect');
      var locVal = (locEl && locEl.value.trim()) || copilotLocation || customUncBase;
      var modeVal = (modeEl && modeEl.value) || 'onedrive';
      var chunkVal = chunkEl ? Number(chunkEl.value) : 10;
      var bundle = buildCopilotExportBundle(state, {
        location: locVal,
        mode: modeVal,
        chunkSize: isNaN(chunkVal) ? 10 : chunkVal,
        chunkIndex: copilotChunkIndex
      });
      copilotChunkIndex = bundle.chunkIndex;
      activeShortIdMap = bundle.shortIdMap;

      var summaryEl = document.getElementById('llCopilotQueueSummary');
      if (summaryEl) {
        summaryEl.textContent = bundle.totalUnverified > 0
          ? (bundle.totalUnverified + ' unverified file(s) · Batch ' + (bundle.chunkIndex + 1) + ' of ' + bundle.totalChunks + ' (' + bundle.firstId + '–' + bundle.lastId + ')')
          : '0 unverified files — all verified!';
      }
      var previewEl = document.getElementById('llCopilotPromptPreviewText');
      if (previewEl) {
        previewEl.textContent = bundle.totalUnverified > 0
          ? bundle.promptText
          : 'All indexed presentations are already marked Verified.';
      }
      var prevBtn = document.getElementById('llCopilotPrevChunkBtn');
      var nextBtn = document.getElementById('llCopilotNextChunkBtn');
      if (prevBtn) prevBtn.disabled = bundle.chunkIndex <= 0 || bundle.totalUnverified === 0;
      if (nextBtn) nextBtn.disabled = bundle.chunkIndex >= (bundle.totalChunks - 1) || bundle.totalUnverified === 0;

      var copyBtn = document.getElementById('llCopyCopilotPromptBtn');
      var txtBtn = document.getElementById('llDownloadCopilotTxtBtn');
      var csvBtn = document.getElementById('llDownloadUnverifiedCsvBtn');
      if (copyBtn) copyBtn.disabled = bundle.totalUnverified === 0;
      if (txtBtn) txtBtn.disabled = bundle.totalUnverified === 0;
      if (csvBtn) csvBtn.disabled = bundle.totalUnverified === 0;
      return bundle;
    }

    function renderAiBatchPreview(plan) {
      var statusEl = document.getElementById('llAiBatchStatus');
      var previewBox = document.getElementById('llAiBatchPreviewBox');
      if (!previewBox || !statusEl) return;
      previewBox.replaceChildren();
      if (!plan) {
        previewBox.hidden = true;
        return;
      }
      statusEl.classList.remove('is-error');
      statusEl.textContent = 'Ready: ' + plan.matched.length + ' matched lesson(s)' +
        (plan.unmatched.length ? (', ' + plan.unmatched.length + ' unmatched item(s).') : '.');
      previewBox.hidden = false;
      plan.matched.forEach(function (m) {
        var row = el('div', 'll-batch-preview-item');
        row.appendChild(el('strong', null, '✓ ' + m.nextRecord.title));
        var metaBits = [];
        if (m.nextRecord.category) metaBits.push(m.nextRecord.category);
        if (m.matchReason) metaBits.push('matched via ' + m.matchReason);
        if (m.nextRecord.tags && m.nextRecord.tags.length) metaBits.push('#' + m.nextRecord.tags.slice(0, 4).join(' #'));
        row.appendChild(el('span', null, metaBits.join(' · ') || 'Verified'));
        previewBox.appendChild(row);
      });
      plan.unmatched.forEach(function (u) {
        var row = el('div', 'll-batch-preview-item is-unmatched');
        row.appendChild(el('strong', null, '⚠ Unmatched: ' + (u.filename || u.relative_path || u.short_id || u.file_hash.slice(0, 12))));
        row.appendChild(el('span', null, 'Not in current catalog'));
        previewBox.appendChild(row);
      });
    }

    function openAiBatchModal() {
      var modal = document.getElementById('llAiBatchModal');
      if (!modal) return;
      pendingAiBatchPlan = null;
      copilotChunkIndex = 0;
      var locEl = document.getElementById('llCopilotLocationInput');
      if (locEl && !locEl.value.trim()) {
        locEl.value = copilotLocation || customUncBase;
      }
      var input = document.getElementById('llAiBatchInput');
      var statusEl = document.getElementById('llAiBatchStatus');
      var previewBox = document.getElementById('llAiBatchPreviewBox');
      if (input) input.value = '';
      if (statusEl) {
        statusEl.textContent = '';
        statusEl.classList.remove('is-error');
      }
      if (previewBox) {
        previewBox.replaceChildren();
        previewBox.hidden = true;
      }
      getCurrentCopilotBundle();
      modal.hidden = false;
      if (locEl) locEl.focus();
    }

    function closeAiBatchModal() {
      var modal = document.getElementById('llAiBatchModal');
      if (modal) modal.hidden = true;
      pendingAiBatchPlan = null;
    }

    function previewAiBatchText() {
      var input = document.getElementById('llAiBatchInput');
      var statusEl = document.getElementById('llAiBatchStatus');
      try {
        if (!Object.keys(activeShortIdMap).length) {
          activeShortIdMap = buildCopilotExportBundle(state, { location: copilotLocation || customUncBase }).shortIdMap;
        }
        var parsed = parseAiBatchResponse(input ? input.value : '');
        pendingAiBatchPlan = planAiBatchImport(parsed, state, activeShortIdMap);
        renderAiBatchPreview(pendingAiBatchPlan);
        return pendingAiBatchPlan;
      } catch (err) {
        pendingAiBatchPlan = null;
        if (statusEl) {
          statusEl.textContent = 'Error parsing Copilot reply: ' + err.message;
          statusEl.classList.add('is-error');
        }
        var previewBox = document.getElementById('llAiBatchPreviewBox');
        if (previewBox) previewBox.hidden = true;
        return null;
      }
    }

    function applyAiBatchImport(keepOpenAndCopyNext) {
      var plan = previewAiBatchText();
      if (!plan) return;
      var statusEl = document.getElementById('llAiBatchStatus');
      if (!plan.matched.length) {
        if (statusEl) {
          statusEl.textContent = 'No matching catalog records found to update.';
          statusEl.classList.add('is-error');
        }
        return;
      }

      var contribRecords = {};
      plan.matched.forEach(function (m) {
        state[m.file_hash] = m.nextRecord;
        localOverlay[m.file_hash] = m.nextRecord;
        contribRecords[m.file_hash] = buildContributionPayload(m.nextRecord, m.patch);
      });
      saveStoredOverlay();
      renderCards();

      var stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
      var outFileName = 'ai_batch_' + stamp + '.json';
      var outJson = JSON.stringify({
        schema_version: '1.0',
        submitted_at: new Date().toISOString(),
        records: contribRecords
      }, null, 2) + '\n';

      if (keepOpenAndCopyNext) {
        var input = document.getElementById('llAiBatchInput');
        if (input) input.value = '';
        var previewBox = document.getElementById('llAiBatchPreviewBox');
        if (previewBox) {
          previewBox.replaceChildren();
          previewBox.hidden = true;
        }
        pendingAiBatchPlan = null;
        copilotChunkIndex = 0;
        var nextBundle = getCurrentCopilotBundle();
        if (nextBundle.totalUnverified > 0) {
          copyText(
            nextBundle.promptText,
            'Saved ' + plan.matched.length + ' lesson(s) & copied next batch (' + nextBundle.firstId + '–' + nextBundle.lastId + ') to clipboard!'
          );
          if (statusEl) {
            statusEl.classList.remove('is-error');
            statusEl.textContent = '✓ Saved ' + plan.matched.length + ' lesson(s). Copied next batch (' + nextBundle.firstId + '–' + nextBundle.lastId + ') — paste into Windows Copilot.';
          }
        } else {
          if (statusEl) {
            statusEl.classList.remove('is-error');
            statusEl.textContent = '✓ Saved ' + plan.matched.length + ' lesson(s). All unverified files are now curated!';
          }
          showToast('All unverified files are now Verified!');
        }
        writeContributionToFolder(outFileName, outJson).then(function (wroteDirectly) {
          if (!wroteDirectly) downloadTextFile(outFileName, outJson);
        });
        return;
      }

      closeAiBatchModal();
      writeContributionToFolder(outFileName, outJson).then(function (wroteDirectly) {
        if (wroteDirectly) {
          showToast('Applied AI batch metadata to ' + plan.matched.length + ' lesson(s) & saved _contributions/' + outFileName + '.');
        } else {
          downloadTextFile(outFileName, outJson);
          showToast('Applied AI batch metadata to ' + plan.matched.length + ' lesson(s) & downloaded ' + outFileName + '.');
        }
      });
    }

    // Pre-Upload Copilot Intake Wizard Controller
    function formatBytesShort(bytes) {
      var b = Number(bytes) || 0;
      if (b < 1024) return b + ' B';
      if (b < 1024 * 1024) return Math.round(b / 1024) + ' KB';
      return (b / (1024 * 1024)).toFixed(1) + ' MB';
    }

    function getStagedBundle() {
      var modeEl = document.getElementById('llStageModeSelect');
      var chunkEl = document.getElementById('llStageChunkSizeSelect');
      var modeVal = (modeEl && modeEl.value) || 'direct_attach';
      var chunkVal = chunkEl ? Number(chunkEl.value) : 5;
      var entries = Object.keys(stagedFilesMap).map(function (h) { return stagedFilesMap[h].record; });
      var bundle = buildStagedUploadPromptBundle(entries, {
        mode: modeVal,
        chunkSize: isNaN(chunkVal) ? 5 : chunkVal,
        chunkIndex: stagedChunkIndex,
        onlyUntagged: true
      });
      stagedChunkIndex = bundle.chunkIndex;
      stagedShortIdMap = bundle.shortIdMap;
      return bundle;
    }

    function renderUploadStageUi() {
      var bundle = getStagedBundle();
      var allHashes = Object.keys(stagedFilesMap);
      var totalStaged = allHashes.length;

      var hashToShort = {};
      Object.keys(bundle.shortIdMap || {}).forEach(function (sid) {
        hashToShort[bundle.shortIdMap[sid]] = sid;
      });

      var summaryEl = document.getElementById('llStageQueueSummary');
      if (summaryEl) {
        summaryEl.textContent = totalStaged
          ? (totalStaged + ' file' + (totalStaged === 1 ? '' : 's') + ' staged (' + bundle.taggedCount + ' ready, ' + bundle.untaggedCount + ' pending)')
          : '0 files staged';
      }

      var listEl = document.getElementById('llStageFilesList');
      if (listEl) {
        listEl.replaceChildren();
        if (!totalStaged) {
          listEl.hidden = true;
        } else {
          listEl.hidden = false;
          var sortedHashes = allHashes.slice().sort(function (a, b) {
            var ra = stagedFilesMap[a].record;
            var rb = stagedFilesMap[b].record;
            return String(ra.relative_path || ra.filename || '').localeCompare(String(rb.relative_path || rb.filename || ''))
              || a.localeCompare(b);
          });
          sortedHashes.forEach(function (h) {
            var item = stagedFilesMap[h];
            var r = item.record;
            var isReady = Boolean(item.metadataApplied || r.status === 'verified');
            var sid = hashToShort[h] || 'READY';
            var row = el('div', 'll-stage-file-row' + (isReady ? ' is-ready' : ''));

            var left = el('div', 'll-stage-file-main');
            var topLine = el('div', 'll-stage-file-title');
            topLine.appendChild(el('span', 'll-stage-id-chip', sid));
            topLine.appendChild(el('strong', null, r.filename));
            topLine.appendChild(el('span', 'll-meta-chip', String(r.file_type || 'FILE').toUpperCase() + ' · ' + formatBytesShort(item.size)));
            if (item.alreadyInCatalog) {
              topLine.appendChild(el('span', 'll-meta-chip', 'In Catalog'));
            }
            left.appendChild(topLine);

            var subLine = el('div', 'll-stage-file-sub');
            var slideCnt = r.extracted_text ? r.extracted_text.length : 0;
            subLine.appendChild(el(
              'span',
              'll-stage-extract-badge' + (slideCnt ? ' is-ok' : ' is-warn'),
              slideCnt ? ('✓ ' + slideCnt + ' slide/page(s) extracted') : '⚠ No local text — attach file directly'
            ));
            var statusLabel = isReady
              ? ('✓ Metadata Ready: ' + r.title + (r.category ? (' [' + r.category + ']') : ''))
              : 'Pending Copilot Metadata';
            subLine.appendChild(el('span', 'll-stage-meta-badge' + (isReady ? ' is-ready' : ''), statusLabel));
            left.appendChild(subLine);

            var rmBtn = el('button', 'export-button ll-stage-remove-btn', 'Remove');
            rmBtn.type = 'button';
            rmBtn.title = 'Remove ' + r.filename + ' from staging queue';
            rmBtn.addEventListener('click', function () {
              delete stagedFilesMap[h];
              stagedChunkIndex = 0;
              renderUploadStageUi();
            });

            row.appendChild(left);
            row.appendChild(rmBtn);
            listEl.appendChild(row);
          });
        }
      }

      var batchBadge = document.getElementById('llStageBatchBadge');
      if (batchBadge) {
        if (!totalStaged) {
          batchBadge.textContent = 'Add files in Step 1';
        } else if (bundle.untaggedCount === 0) {
          batchBadge.textContent = 'All ' + totalStaged + ' file(s) Metadata Ready';
        } else {
          batchBadge.textContent = 'Batch ' + (bundle.chunkIndex + 1) + ' of ' + bundle.totalChunks + ' (' + bundle.firstId + '–' + bundle.lastId + ')';
        }
      }

      var calloutEl = document.getElementById('llStageAttachCallout');
      if (calloutEl) {
        if (!totalStaged) {
          calloutEl.textContent = 'Select files in Step 1 to generate a ready-to-paste Windows Copilot prompt.';
        } else if (bundle.mode === 'direct_attach') {
          var namesList = bundle.items.map(function (it) { return it.record.filename; }).join(', ');
          calloutEl.textContent = 'Attach these ' + bundle.items.length + ' file(s) directly inside Windows Copilot, then paste the copied prompt: ' + namesList;
        } else if (bundle.mode === 'digest_packet') {
          calloutEl.textContent = 'Click "Download Text Packet (.txt)", attach "' + bundle.packetFileName + '" inside Windows Copilot, and paste the short prompt (' + bundle.items.length + ' files in 1 upload' +
            (bundle.withoutTextCount ? ('; ' + bundle.withoutTextCount + ' file(s) had no extractable text') : '') + ').';
        } else {
          calloutEl.textContent = 'Click "Copy Copilot Prompt" and paste directly into Windows Copilot — extracted slide/PDF text is embedded inline.';
        }
      }

      var promptPre = document.getElementById('llStagePromptPreview');
      if (promptPre) promptPre.textContent = bundle.promptText;

      var clearBtn = document.getElementById('llStageClearBtn');
      var copyBtn = document.getElementById('llStageCopyPromptBtn');
      var pktBtn = document.getElementById('llStageDownloadPacketBtn');
      var prevBtn = document.getElementById('llStagePrevChunkBtn');
      var nextBtn = document.getElementById('llStageNextChunkBtn');
      var applyBtn = document.getElementById('llStageApplyReplyBtn');
      var verifiedOnlyCheck = document.getElementById('llStageVerifiedOnlyCheck');
      var commitBtn = document.getElementById('llStageCommitBtn');
      var commitHint = document.getElementById('llStageCommitHint');

      if (clearBtn) clearBtn.disabled = totalStaged === 0;
      if (copyBtn) copyBtn.disabled = bundle.items.length === 0;
      if (pktBtn) pktBtn.disabled = bundle.items.length === 0;
      if (prevBtn) prevBtn.disabled = totalStaged === 0 || bundle.chunkIndex <= 0;
      if (nextBtn) nextBtn.disabled = totalStaged === 0 || bundle.chunkIndex >= (bundle.totalChunks - 1);
      if (applyBtn) applyBtn.disabled = totalStaged === 0;

      var onlyVerified = Boolean(verifiedOnlyCheck && verifiedOnlyCheck.checked);
      var readyToUploadCount = onlyVerified ? bundle.taggedCount : totalStaged;
      if (commitBtn) {
        commitBtn.disabled = readyToUploadCount === 0;
        commitBtn.textContent = 'Upload to Catalog (' + readyToUploadCount + ')';
      }
      if (commitHint) {
        if (!totalStaged) {
          commitHint.textContent = 'Nothing is added to the catalog until you click Upload to Catalog.';
        } else if (onlyVerified) {
          commitHint.textContent = bundle.taggedCount + ' file(s) with Copilot metadata ready to upload (' + bundle.untaggedCount + ' pending will stay staged).';
        } else {
          commitHint.textContent = totalStaged + ' staged file(s) ready to upload (' + bundle.taggedCount + ' Verified, ' + bundle.untaggedCount + ' Needs Metadata).';
        }
      }
      return bundle;
    }

    function openUploadStageModal() {
      var modal = document.getElementById('llUploadStageModal');
      if (!modal) return;
      var uncIn = document.getElementById('llStageUncBaseInput');
      if (uncIn && !uncIn.value.trim()) {
        uncIn.value = customUncBase;
      }
      var progEl = document.getElementById('llStageProgressText');
      if (progEl) progEl.hidden = true;
      var statusEl = document.getElementById('llStageReplyStatus');
      if (statusEl) {
        statusEl.textContent = '';
        statusEl.classList.remove('is-error');
      }
      renderUploadStageUi();
      modal.hidden = false;
      var pickBtn = document.getElementById('llStagePickFilesBtn');
      if (pickBtn) pickBtn.focus();
    }

    function closeUploadStageModal() {
      var modal = document.getElementById('llUploadStageModal');
      if (modal) modal.hidden = true;
    }

    function stageDiscoveredFiles(fileItems) {
      var validItems = (fileItems || []).filter(function (item) {
        var f = item && item.file;
        return Boolean(f && f.name && f.name.charAt(0) !== '.' && f.name.indexOf('~$') !== 0 && SUPPORTED_EXT_RE.test(f.name));
      });
      if (!validItems.length) {
        showToast('Select or drop .pptx, .pdf, or .docx files to stage.');
        return Promise.resolve();
      }
      var progEl = document.getElementById('llStageProgressText');
      var uncIn = document.getElementById('llStageUncBaseInput');
      var activeStageUnc = (uncIn && uncIn.value.trim()) || customUncBase;
      var added = 0;
      var updated = 0;

      return validItems.reduce(function (chain, item, idx) {
        return chain.then(function () {
          var f = item.file;
          if (progEl) {
            progEl.hidden = false;
            progEl.classList.remove('is-error');
            progEl.textContent = 'Staging ' + (idx + 1) + ' / ' + validItems.length + ': ' + f.name + ' (computing SHA-256 & extracting text)…';
          }
          var rel = String(item.relPath || f.name).trim();
          var extMatch = /\.([^.]+)$/.exec(f.name);
          var ext = extMatch ? extMatch[1].toLowerCase() : '';
          var fileModIso = f.lastModified ? new Date(f.lastModified).toISOString().replace(/\.\d+Z$/, 'Z') : new Date().toISOString().replace(/\.\d+Z$/, 'Z');

          return computeFileSha256(f).then(function (hash) {
            var prevStaged = stagedFilesMap[hash];
            var catExisting = state[hash];
            var existingRec = prevStaged ? prevStaged.record : catExisting;
            var needsExtract = (ext === 'pptx' || ext === 'docx' || ext === 'pdf') &&
              (!existingRec || !existingRec.extracted_text || !existingRec.extracted_text.length);
            var extractPromise = needsExtract ? extractTextFromBrowserFile(f, ext) : Promise.resolve(null);

            return extractPromise.then(function (slides) {
              var hasExtracted = Boolean(slides && slides.length);
              var rec;
              if (existingRec) {
                rec = normalizeRecord(Object.assign({}, existingRec, {
                  file_hash: hash,
                  filename: f.name,
                  relative_path: rel,
                  unc_path: buildUncPath(activeStageUnc, rel),
                  file_type: ext || existingRec.file_type,
                  modified_date: fileModIso,
                  extracted_text: hasExtracted ? slides : (existingRec.extracted_text || [])
                }), hash);
                updated += 1;
              } else {
                rec = normalizeRecord({
                  file_hash: hash,
                  filename: f.name,
                  relative_path: rel,
                  unc_path: buildUncPath(activeStageUnc, rel),
                  file_type: ext,
                  modified_date: fileModIso,
                  extracted_text: hasExtracted ? slides : [],
                  title: cleanTitleFromFilename(f.name),
                  status: 'needs_metadata'
                }, hash);
                added += 1;
              }
              stagedFilesMap[hash] = {
                record: rec,
                file: f,
                handle: item.handle || null,
                size: Number(f.size) || 0,
                metadataApplied: Boolean((prevStaged && prevStaged.metadataApplied) || rec.status === 'verified'),
                alreadyInCatalog: Boolean(catExisting)
              };
            });
          });
        });
      }, Promise.resolve()).then(function () {
        if (progEl) progEl.hidden = true;
        stagedChunkIndex = 0;
        renderUploadStageUi();
        showToast('Staged ' + validItems.length + ' file(s) (' + added + ' new, ' + updated + ' updated) — copy the prompt in Step 2 before uploading.');
      });
    }

    function applyReplyToStagedQueue(options) {
      var opts = options || {};
      var replyEl = document.getElementById('llStageReplyInput');
      var statusEl = document.getElementById('llStageReplyStatus');
      var raw = replyEl ? replyEl.value : '';
      if (!raw || !raw.trim()) {
        if (opts.silentEmpty) return { ok: true, matchedCount: 0, unmatchedCount: 0 };
        if (statusEl) {
          statusEl.textContent = 'Paste Copilot’s reply above before clicking Apply Reply.';
          statusEl.classList.add('is-error');
        }
        return { ok: false, matchedCount: 0, unmatchedCount: 0 };
      }

      var stagedRecordMap = {};
      Object.keys(stagedFilesMap).forEach(function (h) {
        stagedRecordMap[h] = stagedFilesMap[h].record;
      });
      if (!Object.keys(stagedRecordMap).length) {
        if (statusEl) {
          statusEl.textContent = 'Stage files in Step 1 before applying a Copilot reply.';
          statusEl.classList.add('is-error');
        }
        return { ok: false, matchedCount: 0, unmatchedCount: 0 };
      }

      try {
        var parsed = parseAiBatchResponse(raw);
        if (!Object.keys(stagedShortIdMap).length) {
          getStagedBundle();
        }
        var plan = planAiBatchImport(parsed, stagedRecordMap, stagedShortIdMap);
        if (!plan.matched.length) {
          if (statusEl) {
            statusEl.textContent = 'No staged files matched that Copilot reply — check the Short IDs (L001…) or filenames.';
            statusEl.classList.add('is-error');
          }
          return { ok: false, matchedCount: 0, unmatchedCount: plan.unmatched.length };
        }

        plan.matched.forEach(function (m) {
          if (stagedFilesMap[m.file_hash]) {
            stagedFilesMap[m.file_hash].record = m.nextRecord;
            stagedFilesMap[m.file_hash].metadataApplied = true;
          }
        });
        if (replyEl) replyEl.value = '';
        stagedChunkIndex = 0;
        renderUploadStageUi();
        if (statusEl) {
          statusEl.classList.remove('is-error');
          statusEl.textContent = '✓ Applied Copilot metadata to ' + plan.matched.length + ' staged file(s)' +
            (plan.unmatched.length ? (' (' + plan.unmatched.length + ' unmatched item(s) ignored).') : ' — click Upload to Catalog when ready.');
        }
        return { ok: true, matchedCount: plan.matched.length, unmatchedCount: plan.unmatched.length };
      } catch (err) {
        if (statusEl) {
          statusEl.textContent = 'Error parsing Copilot reply: ' + err.message;
          statusEl.classList.add('is-error');
        }
        return { ok: false, matchedCount: 0, unmatchedCount: 0, error: err };
      }
    }

    function commitStagedUploads() {
      var replyCheck = applyReplyToStagedQueue({ silentEmpty: true });
      if (!replyCheck.ok) return;

      var allHashes = Object.keys(stagedFilesMap);
      if (!allHashes.length) return;

      var verifiedOnlyCheck = document.getElementById('llStageVerifiedOnlyCheck');
      var onlyVerified = Boolean(verifiedOnlyCheck && verifiedOnlyCheck.checked);
      var statusEl = document.getElementById('llStageReplyStatus');

      var targetHashes = allHashes.filter(function (h) {
        if (!onlyVerified) return true;
        var ent = stagedFilesMap[h];
        return Boolean(ent && (ent.metadataApplied || ent.record.status === 'verified'));
      });
      if (!targetHashes.length) {
        if (statusEl) {
          statusEl.textContent = 'No staged files have verified Copilot metadata yet — apply a reply in Step 3 or uncheck "Only upload files that have Copilot metadata".';
          statusEl.classList.add('is-error');
        }
        return;
      }

      var uncIn = document.getElementById('llStageUncBaseInput');
      var stageUncVal = (uncIn && uncIn.value.trim()) || '';
      if (stageUncVal && stageUncVal !== customUncBase) {
        customUncBase = stageUncVal;
        storedUncBase = stageUncVal;
        saveStoredUnc(customUncBase);
        var mainUncIn = document.getElementById('llUncBaseInput');
        if (mainUncIn) mainUncIn.value = customUncBase;
        var quickUncIn = document.getElementById('llQuickUncInput');
        if (quickUncIn) quickUncIn.value = customUncBase;
        if (!isPlaceholderUncBase(customUncBase)) {
          hidePlaceholderUncBanner();
        }
      }

      var contribRecords = {};
      var verifiedCount = 0;
      var needsCount = 0;
      var deletedChanged = false;

      targetHashes.forEach(function (h) {
        var entry = stagedFilesMap[h];
        var nextRec = normalizeRecord(Object.assign({}, entry.record, {
          unc_path: buildUncPath(customUncBase, entry.record.relative_path || entry.record.filename)
        }), h);
        if (deletedHashes[h]) {
          delete deletedHashes[h];
          deletedChanged = true;
        }
        bindLiveFile(h, entry.file, entry.handle);
        state[h] = nextRec;
        localOverlay[h] = nextRec;
        contribRecords[h] = buildContributionPayload(nextRec, nextRec);
        if (nextRec.status === 'verified') verifiedCount += 1;
        else needsCount += 1;
        delete stagedFilesMap[h];
      });

      if (deletedChanged) saveStoredDeleted();
      saveStoredOverlay();
      maybeShowPlaceholderUncBanner();
      renderCards();

      var stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
      var outFileName = 'upload_batch_' + stamp + '.json';
      var outJson = JSON.stringify({
        schema_version: '1.0',
        submitted_at: new Date().toISOString(),
        records: contribRecords
      }, null, 2) + '\n';

      var remainingCount = Object.keys(stagedFilesMap).length;
      if (remainingCount === 0) {
        closeUploadStageModal();
      } else {
        stagedChunkIndex = 0;
        renderUploadStageUi();
        if (statusEl) {
          statusEl.classList.remove('is-error');
          statusEl.textContent = '✓ Uploaded ' + targetHashes.length + ' file(s) to catalog. ' + remainingCount + ' pending file(s) remain staged.';
        }
      }

      writeContributionToFolder(outFileName, outJson).then(function (wroteDirectly) {
        if (!wroteDirectly && verifiedCount > 0) {
          downloadTextFile(outFileName, outJson);
        }
        showToast(
          'Uploaded ' + targetHashes.length + ' lesson(s) to catalog (' +
          verifiedCount + ' Verified, ' + needsCount + ' Needs Metadata)' +
          (wroteDirectly ? (' & saved _contributions/' + outFileName + '.') : '.')
        );
      });
    }

    // Directory scanning (File System Access API + webkitdirectory fallback)
    function ingestDiscoveredFiles(fileItems) {
      var byRel = {};
      var byNameMeta = {};
      Object.keys(state).forEach(function (h) {
        var r = state[h];
        if (r.relative_path) byRel[r.relative_path.toLowerCase()] = r;
        if (r.filename) byNameMeta[(r.filename + '|' + (r.modified_date || '')).toLowerCase()] = r;
      });

      var newCount = 0;
      var updatedPathCount = 0;
      var extractedSlidesCount = 0;
      var deletedCleared = false;
      var totalFiles = fileItems.length;
      if (totalFiles > 0) updateScanProgress(0, totalFiles, fileItems[0].file && fileItems[0].file.name);

      return fileItems.reduce(function (chain, item, idx) {
        return chain.then(function () {
          updateScanProgress(idx + 1, totalFiles, item.file && item.file.name);
          var relKey = item.relPath.toLowerCase();
          var fileModIso = item.file.lastModified ? new Date(item.file.lastModified).toISOString().replace(/\.\d+Z$/, 'Z') : new Date().toISOString().replace(/\.\d+Z$/, 'Z');
          var extMatch = /\.([^.]+)$/.exec(item.file.name);
          var ext = extMatch ? extMatch[1].toLowerCase() : '';
          var matchedByRel = byRel[relKey];
          var matchedByMeta = byNameMeta[(item.file.name + '|' + fileModIso).toLowerCase()];
          var alreadyMatched = (matchedByRel && (!matchedByRel.modified_date || matchedByRel.modified_date === fileModIso))
            ? matchedByRel
            : ((matchedByMeta && matchedByMeta.relative_path === item.relPath) ? matchedByMeta : null);

          if (alreadyMatched) {
            bindLiveFile(alreadyMatched.file_hash, item.file, item.handle);
            if ((!alreadyMatched.extracted_text || !alreadyMatched.extracted_text.length) && (ext === 'pptx' || ext === 'docx' || ext === 'pdf')) {
              return extractTextFromBrowserFile(item.file, ext).then(function (slides) {
                if (slides && slides.length) {
                  var enriched = normalizeRecord(Object.assign({}, state[alreadyMatched.file_hash] || alreadyMatched, {
                    extracted_text: slides
                  }), alreadyMatched.file_hash);
                  state[alreadyMatched.file_hash] = enriched;
                  localOverlay[alreadyMatched.file_hash] = enriched;
                  extractedSlidesCount += 1;
                }
              });
            }
            return;
          }

          return computeFileSha256(item.file).then(function (hash) {
            if (deletedHashes[hash]) {
              delete deletedHashes[hash];
              deletedCleared = true;
            }
            bindLiveFile(hash, item.file, item.handle);
            var existing = state[hash];
            var needsExtract = (ext === 'pptx' || ext === 'docx' || ext === 'pdf') && (!existing || !existing.extracted_text || !existing.extracted_text.length);
            var extractPromise = needsExtract ? extractTextFromBrowserFile(item.file, ext) : Promise.resolve(null);
            return extractPromise.then(function (slides) {
              var hasExtracted = Boolean(slides && slides.length);
              if (hasExtracted) extractedSlidesCount += 1;
              if (existing) {
                var nextExisting = normalizeRecord(Object.assign({}, existing, {
                  filename: item.file.name,
                  relative_path: item.relPath,
                  unc_path: buildUncPath(customUncBase, item.relPath),
                  modified_date: fileModIso,
                  extracted_text: hasExtracted ? slides : existing.extracted_text
                }), hash);
                if (existing.relative_path !== item.relPath) updatedPathCount += 1;
                state[hash] = nextExisting;
                localOverlay[hash] = nextExisting;
                return;
              }
              var newRec = normalizeRecord({
                file_hash: hash,
                filename: item.file.name,
                relative_path: item.relPath,
                unc_path: buildUncPath(customUncBase, item.relPath),
                file_type: ext,
                modified_date: fileModIso,
                extracted_text: hasExtracted ? slides : [],
                title: cleanTitleFromFilename(item.file.name),
                status: 'needs_metadata'
              }, hash);
              state[hash] = newRec;
              localOverlay[hash] = newRec;
              newCount += 1;
            });
          });
        });
      }, Promise.resolve()).then(function () {
        hideScanProgress();
        hideOpenHelpBanner();
        maybeShowPlaceholderUncBanner();
        if (deletedCleared) saveStoredDeleted();
        saveStoredOverlay();
        renderCards();
        showToast(
          'Scanned ' + fileItems.length + ' file(s): ' + newCount + ' new Need Metadata, ' +
          updatedPathCount + ' moved/renamed' +
          (extractedSlidesCount ? (', ' + extractedSlidesCount + ' extracted in-browser') : '') +
          '. Click "Open File" on scanned cards to open directly.'
        );
      });
    }

    function walkDirectoryHandle(dirHandle, prefix, outList) {
      var iter = typeof dirHandle.values === 'function' ? dirHandle.values() : null;
      if (!iter) return Promise.resolve(outList);
      function nextStep() {
        return iter.next().then(function (step) {
          if (step.done) return outList;
          var entry = step.value;
          if (!entry || !entry.name || entry.name.indexOf('~$') === 0 || isIgnoredSegment(entry.name)) {
            return nextStep();
          }
          var rel = prefix ? (prefix + '/' + entry.name) : entry.name;
          if (entry.kind === 'directory') {
            return walkDirectoryHandle(entry, rel, outList).then(nextStep);
          }
          if (entry.kind === 'file' && SUPPORTED_EXT_RE.test(entry.name)) {
            return entry.getFile().then(function (fileObj) {
              outList.push({ relPath: rel, file: fileObj, handle: entry });
            }).then(nextStep);
          }
          return nextStep();
        });
      }
      return nextStep();
    }

    function showScanHelpBanner() {
      var banner = document.getElementById('llScanHelpBanner');
      if (banner) banner.hidden = false;
    }

    function hideScanHelpBanner() {
      var banner = document.getElementById('llScanHelpBanner');
      if (banner) banner.hidden = true;
    }

    function openCompatDrivePicker() {
      hideScanHelpBanner();
      var fallbackInput = document.getElementById('llFallbackDirInput');
      if (fallbackInput) fallbackInput.click();
    }

    function syncSavedFolderUi(statusNote) {
      var rescanBtn = document.getElementById('llRescanSavedBtn');
      var rescanLabel = document.getElementById('llRescanSavedLabel');
      var forgetBtn = document.getElementById('llForgetFolderBtn');
      var connEl = document.getElementById('llFolderConnStatus');
      if (savedDirHandle) {
        var shortLabel = formatSavedFolderLabel(savedDirHandle.name);
        if (rescanLabel) rescanLabel.textContent = shortLabel;
        if (rescanBtn) {
          rescanBtn.hidden = false;
          rescanBtn.title = '1-click rescan of saved folder "' + (savedDirHandle.name || 'Saved Folder') + '" (re-binds Open File & detects new presentations)';
        }
        if (forgetBtn) forgetBtn.hidden = false;
      } else {
        if (rescanLabel) rescanLabel.textContent = 'Rescan Saved Folder';
        if (rescanBtn) rescanBtn.hidden = true;
        if (forgetBtn) forgetBtn.hidden = true;
      }
      if (connEl && statusNote) {
        connEl.textContent = statusNote;
      }
    }

    function handleScanFolderClick() {
      if (typeof window.showDirectoryPicker === 'function') {
        window.showDirectoryPicker({ mode: 'readwrite' }).catch(function (err) {
          if (err && err.name === 'AbortError') throw err;
          return window.showDirectoryPicker({ mode: 'read' });
        }).then(function (handle) {
          if (!handle) return;
          hideScanHelpBanner();
          activeDirHandle = handle;
          savedDirHandle = handle;
          syncSavedFolderUi('Connected folder: "' + handle.name + '" — saving edits writes JSON directly to _contributions/.');
          handleStore.save(handle).then(function (persisted) {
            dirHandlePersisted = persisted;
            if (savedDirHandle === handle && persisted) {
              syncSavedFolderUi('Connected folder: "' + handle.name + '" (saved for 1-click rescan across sessions) — saving edits writes JSON directly to _contributions/.');
            }
          });
          return walkDirectoryHandle(handle, '', []).then(ingestDiscoveredFiles);
        }).catch(function (err) {
          showScanHelpBanner();
          if (err && err.name === 'AbortError') return;
          showToast('Chrome blocked direct folder access (or permission denied). Use "Browse Drive / Share" below or drag & drop files onto the page.');
        });
      } else {
        openCompatDrivePicker();
      }
    }

    function handleRescanSavedFolderClick() {
      if (!savedDirHandle) {
        handleScanFolderClick();
        return Promise.resolve();
      }
      var targetHandle = savedDirHandle;
      return ensureDirectoryPermission(targetHandle).then(function (perm) {
        if (!perm || !perm.granted) {
          showToast('Permission to read "' + (targetHandle.name || 'saved folder') + '" was not granted. Click again to allow or choose another folder.');
          return;
        }
        hideScanHelpBanner();
        activeDirHandle = targetHandle;
        syncSavedFolderUi(
          'Rescanned folder: "' + (targetHandle.name || 'Saved Folder') + '"' +
          (perm.mode === 'readwrite' ? ' — saving edits writes JSON directly to _contributions/.' : ' (read-only access).')
        );
        return walkDirectoryHandle(targetHandle, '', []).then(ingestDiscoveredFiles);
      }).catch(function () {
        showToast('Saved folder "' + (targetHandle.name || '') + '" could not be reached — check VPN/mapped drive or click "Scan Folder for New Files" to pick another folder.');
      });
    }

    function handleForgetSavedFolderClick() {
      savedDirHandle = null;
      activeDirHandle = null;
      dirHandlePersisted = false;
      return handleStore.clear().then(function () {
        syncSavedFolderUi('Zero-server mode active (catalog loaded from data/lessons_catalog.js). Scan a folder to enable direct _contributions JSON writes.');
        showToast('Cleared saved folder from browser storage.');
      });
    }

    function restoreSavedDirHandle() {
      return handleStore.load().then(function (handle) {
        if (!handle || savedDirHandle) return null;
        savedDirHandle = handle;
        dirHandlePersisted = true;
        syncSavedFolderUi(
          'Saved folder remembered: "' + (handle.name || 'Saved Folder') + '" — click "' +
          formatSavedFolderLabel(handle.name) + '" in the top bar for 1-click rescan & live Open File access.'
        );
        return handle;
      });
    }

    function handleFallbackDirChange(event) {
      var files = Array.prototype.slice.call((event.target && event.target.files) || []);
      if (!files.length) return;
      hideScanHelpBanner();
      var items = extractRelativePathsFromFileList(files);
      event.target.value = '';
      if (!items.length) {
        showToast('No .pptx, .pdf, or .docx presentations found in that selection.');
        return;
      }
      ingestDiscoveredFiles(items);
    }

    function readAllDirectoryEntries(reader) {
      return new Promise(function (resolve) {
        var acc = [];
        function readNext() {
          reader.readEntries(function (batch) {
            if (!batch || !batch.length) {
              resolve(acc);
            } else {
              for (var i = 0; i < batch.length; i++) acc.push(batch[i]);
              readNext();
            }
          }, function () {
            resolve(acc);
          });
        }
        readNext();
      });
    }

    function walkWebkitEntry(entry, prefix, outList) {
      if (!entry || !entry.name || entry.name.indexOf('~$') === 0 || isIgnoredSegment(entry.name)) {
        return Promise.resolve(outList);
      }
      var rel = prefix ? (prefix + '/' + entry.name) : entry.name;
      if (entry.isDirectory) {
        var reader = entry.createReader();
        return readAllDirectoryEntries(reader).then(function (children) {
          return children.reduce(function (chain, child) {
            return chain.then(function () {
              return walkWebkitEntry(child, rel, outList);
            });
          }, Promise.resolve());
        }).then(function () {
          return outList;
        });
      }
      if (entry.isFile && SUPPORTED_EXT_RE.test(entry.name)) {
        return new Promise(function (resolve) {
          entry.file(function (fileObj) {
            outList.push({ relPath: rel, file: fileObj });
            resolve(outList);
          }, function () {
            resolve(outList);
          });
        });
      }
      return Promise.resolve(outList);
    }

    function extractDroppedItemsFromDataTransfer(dataTransfer) {
      if (!dataTransfer) return Promise.resolve([]);
      var itemsList = dataTransfer.items ? Array.prototype.slice.call(dataTransfer.items) : [];
      var entries = [];
      for (var i = 0; i < itemsList.length; i++) {
        if (itemsList[i] && typeof itemsList[i].webkitGetAsEntry === 'function') {
          var ent = itemsList[i].webkitGetAsEntry();
          if (ent) entries.push(ent);
        }
      }
      if (entries.length) {
        var outList = [];
        return entries.reduce(function (chain, ent) {
          return chain.then(function () {
            return walkWebkitEntry(ent, '', outList);
          });
        }, Promise.resolve()).then(function () {
          return outList;
        });
      }
      var rawFiles = dataTransfer.files ? Array.prototype.slice.call(dataTransfer.files) : [];
      return Promise.resolve(extractRelativePathsFromFileList(rawFiles));
    }

    function handleDroppedDataTransfer(dataTransfer) {
      return extractDroppedItemsFromDataTransfer(dataTransfer).then(function (items) {
        hideScanHelpBanner();
        if (!items.length) {
          showToast('No .pptx, .pdf, or .docx presentations found in dropped items.');
          return;
        }
        return ingestDiscoveredFiles(items);
      });
    }

    // Wire events
    loadTheme();
    document.getElementById('llUncBaseInput').value = customUncBase;

    document.getElementById('llThemeToggle').addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme') || 'light';
      setTheme(VALID_THEMES[cur] === 'dark' ? 'light' : 'dark');
    });
    document.getElementById('llThemeSelect').addEventListener('change', function (e) {
      setTheme(e.target.value);
    });
    document.getElementById('llScanFolderBtn').addEventListener('click', handleScanFolderClick);
    var rescanSavedBtn = document.getElementById('llRescanSavedBtn');
    if (rescanSavedBtn) rescanSavedBtn.addEventListener('click', handleRescanSavedFolderClick);
    document.getElementById('llFallbackDirInput').addEventListener('change', handleFallbackDirChange);

    var compatScanBtn = document.getElementById('llCompatScanBtn');
    if (compatScanBtn) compatScanBtn.addEventListener('click', openCompatDrivePicker);

    var compatScanInlineBtn = document.getElementById('llCompatScanInlineBtn');
    if (compatScanInlineBtn) compatScanInlineBtn.addEventListener('click', openCompatDrivePicker);

    var dismissScanHelpBtn = document.getElementById('llDismissScanHelpBtn');
    if (dismissScanHelpBtn) dismissScanHelpBtn.addEventListener('click', hideScanHelpBanner);

    // Pre-Upload Copilot Intake Wizard wiring
    var uploadFilesBtn = document.getElementById('llUploadFilesBtn');
    if (uploadFilesBtn) uploadFilesBtn.addEventListener('click', openUploadStageModal);
    var toolbarUploadBtn = document.getElementById('llToolbarUploadBtn');
    if (toolbarUploadBtn) toolbarUploadBtn.addEventListener('click', openUploadStageModal);

    var stagePickFilesBtn = document.getElementById('llStagePickFilesBtn');
    var stageFilesInput = document.getElementById('llStageFilesInput');
    if (stagePickFilesBtn && stageFilesInput) {
      stagePickFilesBtn.addEventListener('click', function () {
        stageFilesInput.click();
      });
      stageFilesInput.addEventListener('change', function (e) {
        var files = Array.prototype.slice.call((e.target && e.target.files) || []);
        e.target.value = '';
        if (!files.length) return;
        stageDiscoveredFiles(extractRelativePathsFromFileList(files));
      });
    }

    var stagePickFolderBtn = document.getElementById('llStagePickFolderBtn');
    var stageFolderInput = document.getElementById('llStageFolderInput');
    if (stagePickFolderBtn && stageFolderInput) {
      stagePickFolderBtn.addEventListener('click', function () {
        stageFolderInput.click();
      });
      stageFolderInput.addEventListener('change', function (e) {
        var files = Array.prototype.slice.call((e.target && e.target.files) || []);
        e.target.value = '';
        if (!files.length) return;
        stageDiscoveredFiles(extractRelativePathsFromFileList(files));
      });
    }

    var stageDropZone = document.getElementById('llStageDropZone');
    if (stageDropZone) {
      stageDropZone.addEventListener('dragover', function (e) {
        if (!e.dataTransfer || (e.dataTransfer.types && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') === -1)) return;
        e.preventDefault();
        e.stopPropagation();
        stageDropZone.classList.add('is-drag-over');
      });
      stageDropZone.addEventListener('dragleave', function (e) {
        if (e.target === stageDropZone || !stageDropZone.contains(e.relatedTarget)) {
          stageDropZone.classList.remove('is-drag-over');
        }
      });
      stageDropZone.addEventListener('drop', function (e) {
        stageDropZone.classList.remove('is-drag-over');
        if (!e.dataTransfer) return;
        var hasFiles = (e.dataTransfer.items && e.dataTransfer.items.length) || (e.dataTransfer.files && e.dataTransfer.files.length);
        if (!hasFiles) return;
        e.preventDefault();
        e.stopPropagation();
        extractDroppedItemsFromDataTransfer(e.dataTransfer).then(stageDiscoveredFiles);
      });
    }

    var stageClearBtn = document.getElementById('llStageClearBtn');
    if (stageClearBtn) {
      stageClearBtn.addEventListener('click', function () {
        stagedFilesMap = {};
        stagedChunkIndex = 0;
        stagedShortIdMap = {};
        var statusEl = document.getElementById('llStageReplyStatus');
        if (statusEl) {
          statusEl.textContent = '';
          statusEl.classList.remove('is-error');
        }
        renderUploadStageUi();
      });
    }

    var stageModeSelect = document.getElementById('llStageModeSelect');
    if (stageModeSelect) {
      stageModeSelect.addEventListener('change', function () {
        stagedChunkIndex = 0;
        renderUploadStageUi();
      });
    }
    var stageChunkSelect = document.getElementById('llStageChunkSizeSelect');
    if (stageChunkSelect) {
      stageChunkSelect.addEventListener('change', function () {
        stagedChunkIndex = 0;
        renderUploadStageUi();
      });
    }
    var stagePrevBtn = document.getElementById('llStagePrevChunkBtn');
    if (stagePrevBtn) {
      stagePrevBtn.addEventListener('click', function () {
        stagedChunkIndex = Math.max(0, stagedChunkIndex - 1);
        renderUploadStageUi();
      });
    }
    var stageNextBtn = document.getElementById('llStageNextChunkBtn');
    if (stageNextBtn) {
      stageNextBtn.addEventListener('click', function () {
        stagedChunkIndex += 1;
        renderUploadStageUi();
      });
    }
    var stageCopyPromptBtn = document.getElementById('llStageCopyPromptBtn');
    if (stageCopyPromptBtn) {
      stageCopyPromptBtn.addEventListener('click', function () {
        var bundle = getStagedBundle();
        if (!bundle.items.length) return;
        copyText(
          bundle.promptText,
          'Copied Copilot prompt for ' + bundle.firstId + '–' + bundle.lastId + ' — paste into Windows Copilot!'
        );
      });
    }
    var stageDownloadPacketBtn = document.getElementById('llStageDownloadPacketBtn');
    if (stageDownloadPacketBtn) {
      stageDownloadPacketBtn.addEventListener('click', function () {
        var bundle = getStagedBundle();
        if (!bundle.items.length) return;
        downloadTextFile(bundle.packetFileName, bundle.digestPacketText + '\n', 'text/plain;charset=utf-8');
        showToast('Downloaded ' + bundle.packetFileName + ' — attach this single file in Windows Copilot!');
      });
    }
    var stageUploadReplyBtn = document.getElementById('llStageUploadReplyBtn');
    var stageReplyFileInput = document.getElementById('llStageReplyFileInput');
    if (stageUploadReplyBtn && stageReplyFileInput) {
      stageUploadReplyBtn.addEventListener('click', function () {
        stageReplyFileInput.click();
      });
      stageReplyFileInput.addEventListener('change', function (e) {
        var f = e.target && e.target.files && e.target.files[0];
        if (!f) return;
        f.text().then(function (txt) {
          var box = document.getElementById('llStageReplyInput');
          if (box) box.value = txt;
          applyReplyToStagedQueue();
          e.target.value = '';
        }).catch(function () {
          e.target.value = '';
        });
      });
    }
    var stageApplyReplyBtn = document.getElementById('llStageApplyReplyBtn');
    if (stageApplyReplyBtn) {
      stageApplyReplyBtn.addEventListener('click', function () {
        applyReplyToStagedQueue();
      });
    }
    var stageVerifiedOnlyCheck = document.getElementById('llStageVerifiedOnlyCheck');
    if (stageVerifiedOnlyCheck) {
      stageVerifiedOnlyCheck.addEventListener('change', renderUploadStageUi);
    }
    var stageCommitBtn = document.getElementById('llStageCommitBtn');
    if (stageCommitBtn) stageCommitBtn.addEventListener('click', commitStagedUploads);
    var stageCancelBtn = document.getElementById('llStageCancelBtn');
    if (stageCancelBtn) stageCancelBtn.addEventListener('click', closeUploadStageModal);
    var closeUploadStageBtn = document.getElementById('llCloseUploadStageBtn');
    if (closeUploadStageBtn) closeUploadStageBtn.addEventListener('click', closeUploadStageModal);
    var stageModalEl = document.getElementById('llUploadStageModal');
    if (stageModalEl) {
      stageModalEl.addEventListener('click', function (e) {
        if (e.target === e.currentTarget) closeUploadStageModal();
      });
    }

    var dragDepth = 0;
    function setDropOverlayVisible(visible) {
      var overlay = document.getElementById('llDropOverlay');
      if (overlay) overlay.hidden = !visible;
    }

    document.addEventListener('dragenter', function (e) {
      if (!e.dataTransfer || (e.dataTransfer.types && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') === -1)) return;
      e.preventDefault();
      var stModal = document.getElementById('llUploadStageModal');
      if (stModal && !stModal.hidden) return;
      dragDepth++;
      setDropOverlayVisible(true);
    });

    document.addEventListener('dragover', function (e) {
      if (!e.dataTransfer || (e.dataTransfer.types && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') === -1)) return;
      e.preventDefault();
    });

    document.addEventListener('dragleave', function (e) {
      if (!e.dataTransfer || (e.dataTransfer.types && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') === -1)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) setDropOverlayVisible(false);
    });

    document.addEventListener('drop', function (e) {
      dragDepth = 0;
      setDropOverlayVisible(false);
      if (!e.dataTransfer) return;
      var hasFiles = (e.dataTransfer.items && e.dataTransfer.items.length) || (e.dataTransfer.files && e.dataTransfer.files.length);
      if (!hasFiles) return;
      e.preventDefault();
      var stModal = document.getElementById('llUploadStageModal');
      if (stModal && !stModal.hidden) {
        extractDroppedItemsFromDataTransfer(e.dataTransfer).then(stageDiscoveredFiles);
        return;
      }
      handleDroppedDataTransfer(e.dataTransfer);
    });

    var settingsBtn = document.getElementById('llSettingsBtn');
    var settingsPanel = document.getElementById('llSettingsPanel');
    settingsBtn.addEventListener('click', function () {
      var nextOpen = settingsPanel.hidden;
      settingsPanel.hidden = !nextOpen;
      settingsBtn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
    });
    document.getElementById('llCloseSettingsBtn').addEventListener('click', function () {
      settingsPanel.hidden = true;
      settingsBtn.setAttribute('aria-expanded', 'false');
    });
    document.getElementById('llSaveUncBtn').addEventListener('click', function () {
      applyBaseUncPath(document.getElementById('llUncBaseInput').value);
    });
    document.getElementById('llClearLocalOverlayBtn').addEventListener('click', function () {
      localOverlay = {};
      deletedHashes = {};
      saveStoredDeleted();
      saveStoredOverlay();
      state = buildLiveRecords();
      renderCards();
      showToast('Cleared browser-scanned overlay entries & restored any deleted catalog items.');
    });
    var restoreDeletedBtn = document.getElementById('llRestoreDeletedBtn');
    if (restoreDeletedBtn) {
      restoreDeletedBtn.addEventListener('click', function () {
        var count = Object.keys(deletedHashes).filter(function (k) { return Boolean(deletedHashes[k]); }).length;
        deletedHashes = {};
        saveStoredDeleted();
        state = buildLiveRecords();
        renderCards();
        showToast('Restored ' + count + ' deleted catalog lesson(s).');
      });
    }
    var forgetFolderBtn = document.getElementById('llForgetFolderBtn');
    if (forgetFolderBtn) forgetFolderBtn.addEventListener('click', handleForgetSavedFolderClick);

    var quickUncSaveBtn = document.getElementById('llQuickUncSaveBtn');
    var quickUncInput = document.getElementById('llQuickUncInput');
    if (quickUncSaveBtn) {
      quickUncSaveBtn.addEventListener('click', function () {
        applyBaseUncPath(quickUncInput ? quickUncInput.value : '');
      });
    }
    if (quickUncInput) {
      quickUncInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          applyBaseUncPath(quickUncInput.value);
        }
      });
    }
    var dismissPlaceholderUncBtn = document.getElementById('llDismissPlaceholderUncBtn');
    if (dismissPlaceholderUncBtn) {
      dismissPlaceholderUncBtn.addEventListener('click', function () {
        placeholderUncDismissed = true;
        hidePlaceholderUncBanner();
      });
    }

    var openHelpCompatBtn = document.getElementById('llOpenHelpCompatBtn');
    if (openHelpCompatBtn) {
      openHelpCompatBtn.addEventListener('click', function () {
        hideOpenHelpBanner();
        openCompatDrivePicker();
      });
    }
    var dismissOpenHelpBtn = document.getElementById('llDismissOpenHelpBtn');
    if (dismissOpenHelpBtn) dismissOpenHelpBtn.addEventListener('click', hideOpenHelpBanner);

    document.getElementById('llOpenNeedsQueueBtn').addEventListener('click', function () {
      document.getElementById('llStatusFilter').value = 'needs_metadata';
      renderCards();
    });
    document.getElementById('llExportAiBatchBtn').addEventListener('click', function () {
      var batch = buildAiBatchPayload(state);
      downloadTextFile('lessons_needs_metadata_ai_batch.json', JSON.stringify(batch, null, 2) + '\n');
      showToast('Exported ' + batch.pending_count + ' item(s) for batch AI enrichment.');
    });

    var importAiBatchBtn = document.getElementById('llImportAiBatchBtn');
    if (importAiBatchBtn) importAiBatchBtn.addEventListener('click', openAiBatchModal);
    var openAiBatchBtn = document.getElementById('llOpenAiBatchBtn');
    if (openAiBatchBtn) openAiBatchBtn.addEventListener('click', openAiBatchModal);

    var aiBatchUploadBtn = document.getElementById('llAiBatchUploadBtn');
    var aiBatchFileInput = document.getElementById('llAiBatchFileInput');
    if (aiBatchUploadBtn && aiBatchFileInput) {
      aiBatchUploadBtn.addEventListener('click', function () {
        aiBatchFileInput.click();
      });
      aiBatchFileInput.addEventListener('change', function (e) {
        var f = e.target && e.target.files && e.target.files[0];
        if (!f) return;
        f.text().then(function (txt) {
          var box = document.getElementById('llAiBatchInput');
          if (box) box.value = txt;
          previewAiBatchText();
          e.target.value = '';
        }).catch(function () {
          e.target.value = '';
        });
      });
    }
    var previewAiBatchBtn = document.getElementById('llPreviewAiBatchBtn');
    if (previewAiBatchBtn) previewAiBatchBtn.addEventListener('click', previewAiBatchText);
    var applyAiBatchBtn = document.getElementById('llApplyAiBatchBtn');
    if (applyAiBatchBtn) {
      applyAiBatchBtn.addEventListener('click', function () {
        applyAiBatchImport(false);
      });
    }
    var applyAndNextBatchBtn = document.getElementById('llApplyAndNextBatchBtn');
    if (applyAndNextBatchBtn) {
      applyAndNextBatchBtn.addEventListener('click', function () {
        applyAiBatchImport(true);
      });
    }

    var copilotLocInput = document.getElementById('llCopilotLocationInput');
    if (copilotLocInput) {
      copilotLocInput.addEventListener('input', function () {
        copilotLocation = copilotLocInput.value.trim();
        saveStoredCopilotLocation(copilotLocation);
        getCurrentCopilotBundle();
      });
      copilotLocInput.addEventListener('change', function () {
        copilotLocation = copilotLocInput.value.trim();
        saveStoredCopilotLocation(copilotLocation);
        getCurrentCopilotBundle();
      });
    }
    var copilotModeSelect = document.getElementById('llCopilotModeSelect');
    if (copilotModeSelect) {
      copilotModeSelect.addEventListener('change', function () {
        copilotChunkIndex = 0;
        getCurrentCopilotBundle();
      });
    }
    var copilotChunkSelect = document.getElementById('llCopilotChunkSizeSelect');
    if (copilotChunkSelect) {
      copilotChunkSelect.addEventListener('change', function () {
        copilotChunkIndex = 0;
        getCurrentCopilotBundle();
      });
    }
    var copilotPrevBtn = document.getElementById('llCopilotPrevChunkBtn');
    if (copilotPrevBtn) {
      copilotPrevBtn.addEventListener('click', function () {
        copilotChunkIndex = Math.max(0, copilotChunkIndex - 1);
        getCurrentCopilotBundle();
      });
    }
    var copilotNextBtn = document.getElementById('llCopilotNextChunkBtn');
    if (copilotNextBtn) {
      copilotNextBtn.addEventListener('click', function () {
        copilotChunkIndex += 1;
        getCurrentCopilotBundle();
      });
    }
    var copyCopilotPromptBtn = document.getElementById('llCopyCopilotPromptBtn');
    if (copyCopilotPromptBtn) {
      copyCopilotPromptBtn.addEventListener('click', function () {
        var bundle = getCurrentCopilotBundle();
        if (!bundle.totalUnverified) return;
        copyText(
          bundle.promptText,
          'Copied Windows Copilot prompt for ' + bundle.firstId + '–' + bundle.lastId + ' — paste into Copilot!'
        );
      });
    }
    var downloadCopilotTxtBtn = document.getElementById('llDownloadCopilotTxtBtn');
    if (downloadCopilotTxtBtn) {
      downloadCopilotTxtBtn.addEventListener('click', function () {
        var bundle = getCurrentCopilotBundle();
        if (!bundle.totalUnverified) return;
        var fname = bundle.mode === 'digest_packet'
          ? bundle.packetFileName
          : ('copilot_unverified_batch_' + (bundle.chunkIndex + 1) + '_of_' + bundle.totalChunks + '.txt');
        var payloadText = bundle.mode === 'digest_packet' ? bundle.digestPacketText : bundle.promptText;
        downloadTextFile(fname, payloadText + '\n', 'text/plain;charset=utf-8');
        showToast('Downloaded ' + fname + ' — attach or paste into Windows Copilot.');
      });
    }
    var downloadUnverifiedCsvBtn = document.getElementById('llDownloadUnverifiedCsvBtn');
    if (downloadUnverifiedCsvBtn) {
      downloadUnverifiedCsvBtn.addEventListener('click', function () {
        var bundle = getCurrentCopilotBundle();
        if (!bundle.totalUnverified) return;
        var day = new Date().toISOString().slice(0, 10);
        downloadTextFile('lessons_unverified_files_' + day + '.csv', bundle.unverifiedCsv, 'text/csv;charset=utf-8');
        showToast('Downloaded list of ' + bundle.totalUnverified + ' unverified file(s) as CSV.');
      });
    }

    var closeAiBatchBtn = document.getElementById('llCloseAiBatchBtn');
    if (closeAiBatchBtn) closeAiBatchBtn.addEventListener('click', closeAiBatchModal);
    var cancelAiBatchBtn = document.getElementById('llCancelAiBatchBtn');
    if (cancelAiBatchBtn) cancelAiBatchBtn.addEventListener('click', closeAiBatchModal);
    var aiBatchModalEl = document.getElementById('llAiBatchModal');
    if (aiBatchModalEl) {
      aiBatchModalEl.addEventListener('click', function (e) {
        if (e.target === e.currentTarget) closeAiBatchModal();
      });
    }

    Array.prototype.forEach.call(document.querySelectorAll('.ll-facet-tab'), function (tabBtn) {
      tabBtn.addEventListener('click', function () {
        activeFacetTab = tabBtn.getAttribute('data-facet-tab') || 'tags';
        renderTopicExplorer();
      });
    });

    Array.prototype.forEach.call(document.querySelectorAll('.ll-view-btn'), function (vBtn) {
      vBtn.addEventListener('click', function () {
        activeViewMode = vBtn.getAttribute('data-view-mode') || 'cards';
        renderCards();
      });
    });

    Array.prototype.forEach.call(document.querySelectorAll('.ll-status-pill'), function (pill) {
      pill.addEventListener('click', function () {
        document.getElementById('llStatusFilter').value = pill.getAttribute('data-status-pill') || 'all';
        renderCards();
      });
    });

    ['llSearchInput'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', renderCards);
    });
    ['llCategoryFilter', 'llProgramFilter', 'llTypeFilter', 'llTagFilter', 'llStatusFilter', 'llSortSelect'].forEach(function (id) {
      var ctrl = document.getElementById(id);
      if (ctrl) ctrl.addEventListener('change', renderCards);
    });
    document.getElementById('llResetFiltersBtn').addEventListener('click', function () {
      document.getElementById('llSearchInput').value = '';
      document.getElementById('llCategoryFilter').value = 'all';
      document.getElementById('llProgramFilter').value = 'all';
      document.getElementById('llTypeFilter').value = 'all';
      document.getElementById('llTagFilter').value = 'all';
      document.getElementById('llStatusFilter').value = 'all';
      activeTopicFilter = 'all';
      var sortEl = document.getElementById('llSortSelect');
      if (sortEl) sortEl.value = 'needs_first';
      renderCards();
    });

    var exportCsvBtn = document.getElementById('llExportCsvBtn');
    if (exportCsvBtn) {
      exportCsvBtn.addEventListener('click', function () {
        if (!lastFilteredMatches.length) {
          showToast('No matching lessons to export — adjust or reset filters.');
          return;
        }
        var day = new Date().toISOString().slice(0, 10);
        downloadTextFile('lessons_learned_' + day + '.csv', buildLessonsCsv(lastFilteredMatches), 'text/csv;charset=utf-8');
        showToast('Exported ' + lastFilteredMatches.length + ' lesson(s) to CSV.');
      });
    }

    var exportMdBtn = document.getElementById('llExportMdBtn');
    if (exportMdBtn) {
      exportMdBtn.addEventListener('click', function () {
        if (!lastFilteredMatches.length) {
          showToast('No matching lessons to export — adjust or reset filters.');
          return;
        }
        var day = new Date().toISOString().slice(0, 10);
        var activeQ = (document.getElementById('llSearchInput') && document.getElementById('llSearchInput').value.trim()) || '';
        downloadTextFile('lessons_learned_' + day + '.md', buildLessonsMarkdown(lastFilteredMatches, { exportedAt: day, query: activeQ }), 'text/markdown;charset=utf-8');
        showToast('Exported ' + lastFilteredMatches.length + ' lesson(s) to Markdown brief.');
      });
    }

    var previewCopyPathBtn = document.getElementById('llPreviewCopyPathBtn');
    if (previewCopyPathBtn) {
      previewCopyPathBtn.addEventListener('click', function () {
        var rec = state[activePreviewHash];
        if (!rec) return;
        copyText(rec.unc_path || rec.relative_path || rec.filename, 'Copied UNC path to clipboard — paste into Windows Explorer or Win+R.');
      });
    }
    var previewEditBtn = document.getElementById('llPreviewEditBtn');
    if (previewEditBtn) {
      previewEditBtn.addEventListener('click', function () {
        var hash = activePreviewHash;
        closePreviewModal();
        if (hash) openEditorModal(hash);
      });
    }
    var previewDeleteBtn = document.getElementById('llPreviewDeleteBtn');
    if (previewDeleteBtn) {
      previewDeleteBtn.addEventListener('click', function () {
        if (activePreviewHash) openDeleteConfirmModal(activePreviewHash);
      });
    }
    var closePreviewBtn = document.getElementById('llClosePreviewBtn');
    if (closePreviewBtn) closePreviewBtn.addEventListener('click', closePreviewModal);
    var previewModalEl = document.getElementById('llPreviewModal');
    if (previewModalEl) {
      previewModalEl.addEventListener('click', function (e) {
        if (e.target === e.currentTarget) closePreviewModal();
      });
    }

    var editorDeleteBtn = document.getElementById('llEditorDeleteBtn');
    if (editorDeleteBtn) {
      editorDeleteBtn.addEventListener('click', function () {
        if (activeEditingHash) openDeleteConfirmModal(activeEditingHash);
      });
    }
    var confirmDeleteBtn = document.getElementById('llConfirmDeleteBtn');
    if (confirmDeleteBtn) confirmDeleteBtn.addEventListener('click', executeConfirmedDelete);
    var cancelDeleteBtn = document.getElementById('llCancelDeleteBtn');
    if (cancelDeleteBtn) cancelDeleteBtn.addEventListener('click', closeDeleteConfirmModal);
    var closeDeleteConfirmBtn = document.getElementById('llCloseDeleteConfirmBtn');
    if (closeDeleteConfirmBtn) closeDeleteConfirmBtn.addEventListener('click', closeDeleteConfirmModal);
    var deleteConfirmModalEl = document.getElementById('llDeleteConfirmModal');
    if (deleteConfirmModalEl) {
      deleteConfirmModalEl.addEventListener('click', function (e) {
        if (e.target === e.currentTarget) closeDeleteConfirmModal();
      });
    }

    document.getElementById('llCopyAiPromptBtn').addEventListener('click', handleCopyAiPrompt);
    document.getElementById('llApplyAiJsonBtn').addEventListener('click', handleApplyAiJson);
    document.getElementById('llEditorForm').addEventListener('submit', handleSaveMetadata);
    document.getElementById('llCancelEditorBtn').addEventListener('click', closeEditorModal);
    document.getElementById('llCloseEditorBtn').addEventListener('click', closeEditorModal);
    document.getElementById('llEditorModal').addEventListener('click', function (e) {
      if (e.target === e.currentTarget) closeEditorModal();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      var delModal = document.getElementById('llDeleteConfirmModal');
      if (delModal && !delModal.hidden) {
        closeDeleteConfirmModal();
        return;
      }
      var stageModal = document.getElementById('llUploadStageModal');
      if (stageModal && !stageModal.hidden) {
        closeUploadStageModal();
        return;
      }
      var batchModal = document.getElementById('llAiBatchModal');
      if (batchModal && !batchModal.hidden) {
        closeAiBatchModal();
        return;
      }
      var previewModal = document.getElementById('llPreviewModal');
      if (previewModal && !previewModal.hidden) {
        closePreviewModal();
        return;
      }
      var editorModal = document.getElementById('llEditorModal');
      if (editorModal && !editorModal.hidden) {
        closeEditorModal();
      }
    });

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('beforeunload', function () {
        Object.keys(activeBlobUrls).forEach(function (h) {
          try { URL.revokeObjectURL(activeBlobUrls[h]); } catch (_e) { /* ignore */ }
        });
      });
    }

    renderCards();
    restoreSavedDirHandle();
    return {
      refresh: renderCards,
      getState: function () { return state; }
    };
  }

  initDomController();

  return {
    THEME_STORAGE_KEY: THEME_STORAGE_KEY,
    OVERLAY_STORAGE_KEY: OVERLAY_STORAGE_KEY,
    UNC_STORAGE_KEY: UNC_STORAGE_KEY,
    HANDLE_DB_NAME: HANDLE_DB_NAME,
    COPILOT_LOCATION_KEY: COPILOT_LOCATION_KEY,
    DELETED_STORAGE_KEY: DELETED_STORAGE_KEY,
    DEFAULT_CATEGORIES: DEFAULT_CATEGORIES,
    formatSavedFolderLabel: formatSavedFolderLabel,
    ensureDirectoryPermission: ensureDirectoryPermission,
    createHandleStore: createHandleStore,
    isPlaceholderUncBase: isPlaceholderUncBase,
    parseZipEntries: parseZipEntries,
    inflateRawBytes: inflateRawBytes,
    inflateZlibBytes: inflateZlibBytes,
    decodeXmlEntities: decodeXmlEntities,
    extractXmlParagraphs: extractXmlParagraphs,
    extractDocxPagesFromXml: extractDocxPagesFromXml,
    extractPptxTextFromBytes: extractPptxTextFromBytes,
    extractDocxTextFromBytes: extractDocxTextFromBytes,
    extractPdfTextFromBytes: extractPdfTextFromBytes,
    extractTextFromBrowserFile: extractTextFromBrowserFile,
    prioritizeExtractedText: prioritizeExtractedText,
    normalizeFilenameKey: normalizeFilenameKey,
    normalizeStemKey: normalizeStemKey,
    buildStagedUploadPromptBundle: buildStagedUploadPromptBundle,
    buildCopilotExportBundle: buildCopilotExportBundle,
    extractJsonObjectsFromText: extractJsonObjectsFromText,
    parseMarkdownTableBatch: parseMarkdownTableBatch,
    parseDelimitedBatch: parseDelimitedBatch,
    sha256Bytes: sha256Bytes,
    computeFileSha256: computeFileSha256,
    cleanTitleFromFilename: cleanTitleFromFilename,
    buildUncPath: buildUncPath,
    getMimeTypeForFileType: getMimeTypeForFileType,
    buildFileUrl: buildFileUrl,
    resolveOpenAction: resolveOpenAction,
    normalizeTags: normalizeTags,
    flattenExtractedText: flattenExtractedText,
    normalizeRecord: normalizeRecord,
    normalizeCatalog: normalizeCatalog,
    findTextSnippet: findTextSnippet,
    filterLessons: filterLessons,
    applyRecordDeletion: applyRecordDeletion,
    buildTopicFacetSummary: buildTopicFacetSummary,
    buildAiPrompt: buildAiPrompt,
    parseAiMetadataResponse: parseAiMetadataResponse,
    parseAiBatchResponse: parseAiBatchResponse,
    planAiBatchImport: planAiBatchImport,
    csvSafeCell: csvSafeCell,
    buildLessonsCsv: buildLessonsCsv,
    buildLessonsMarkdown: buildLessonsMarkdown,
    buildContributionFilename: buildContributionFilename,
    buildContributionPayload: buildContributionPayload,
    buildAiBatchPayload: buildAiBatchPayload,
    extractRelativePathsFromFileList: extractRelativePathsFromFileList
  };
}));
