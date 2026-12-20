/*
 * Shared 3D Lab shell helpers (theme sync + SFX toggle) across all 4 3D labs.
 * Pure UMD module, zero innerHTML sinks, 100% file:// compatible.
 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.Lab3dCommon = api;
  }
}(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  var THEME_STORAGE_KEY = 'dla-milspec-theme-v1';

  function getSystemPrefersDark() {
    try {
      if (root && typeof root.matchMedia === 'function') {
        return root.matchMedia('(prefers-color-scheme: dark)').matches;
      }
    } catch (_e) { /* ignore */ }
    return true;
  }

  function resolveLabTheme(pref, prefersDark) {
    var p = String(pref || '').trim().toLowerCase();
    if (p === 'light' || p === 'parchment') return 'light';
    if (p === 'dark' || p === 'orbital' || p === 'console' || p === 'contrast') return 'dark';
    if (p === 'system') {
      var dark = typeof prefersDark === 'boolean' ? prefersDark : getSystemPrefersDark();
      return dark ? 'dark' : 'light';
    }
    return null;
  }

  function readStoredLabTheme(fallbackTheme) {
    try {
      if (root && root.localStorage) {
        var raw = root.localStorage.getItem(THEME_STORAGE_KEY);
        var resolved = resolveLabTheme(raw);
        if (resolved) return resolved;
      }
    } catch (_e) { /* ignore */ }
    return fallbackTheme === 'light' ? 'light' : 'dark';
  }

  function bindLabThemeToggle(opts) {
    var cfg = opts || {};
    var doc = typeof document !== 'undefined' ? document : null;
    var btn = doc && cfg.buttonId ? doc.getElementById(cfg.buttonId) : null;
    var lightLabel = cfg.lightLabel || '🌙 Lab Dark';
    var darkLabel = cfg.darkLabel || '☀️ Lab Light';
    var defaultTheme = cfg.defaultTheme === 'light' ? 'light' : 'dark';
    var currentTheme = defaultTheme;
    var storageTarget = cfg.storageTarget || root;

    function apply(nextTheme, persist) {
      var clean = nextTheme === 'light' ? 'light' : 'dark';
      currentTheme = clean;
      if (doc && doc.documentElement) {
        doc.documentElement.setAttribute('data-theme', clean);
      }
      if (doc && (cfg.lightMetaColor || cfg.darkMetaColor)) {
        var meta = doc.querySelector('meta[name="theme-color"]');
        if (meta) {
          var metaColor = clean === 'light' ? cfg.lightMetaColor : cfg.darkMetaColor;
          if (metaColor) meta.setAttribute('content', metaColor);
        }
      }
      if (btn) {
        btn.textContent = clean === 'light' ? lightLabel : darkLabel;
      }
      if (persist) {
        try {
          if (root && root.localStorage) {
            root.localStorage.setItem(THEME_STORAGE_KEY, clean);
          }
        } catch (_e) { /* ignore */ }
      }
      if (typeof cfg.onApply === 'function') {
        cfg.onApply(clean, Boolean(persist));
      }
      return clean;
    }

    var initial = readStoredLabTheme(defaultTheme);
    apply(initial, false);

    if (btn && !btn._lab3dThemeBound) {
      btn._lab3dThemeBound = true;
      btn.addEventListener('click', function () {
        apply(currentTheme === 'light' ? 'dark' : 'light', true);
      });
    }

    if (storageTarget && typeof storageTarget.addEventListener === 'function') {
      var guardKey = '_lab3dThemeStorage_' + String(cfg.buttonId || 'default');
      if (!storageTarget[guardKey]) {
        storageTarget[guardKey] = true;
        storageTarget.addEventListener('storage', function (e) {
          if (e && (e.key === THEME_STORAGE_KEY || e.key === null)) {
            var synced = resolveLabTheme(e.newValue);
            if (synced) apply(synced, false);
          }
        });
      }
    }

    return {
      apply: apply,
      getTheme: function () { return currentTheme; }
    };
  }

  function bindLabSoundToggle(opts) {
    var cfg = opts || {};
    var doc = typeof document !== 'undefined' ? document : null;
    var btn = doc && cfg.buttonId ? doc.getElementById(cfg.buttonId) : null;
    var onLabel = cfg.onLabel || '🔊 SFX On';
    var offLabel = cfg.offLabel || '🔇 SFX Off';

    function syncLabel() {
      if (!btn || typeof cfg.getEnabled !== 'function') return;
      btn.textContent = cfg.getEnabled() ? onLabel : offLabel;
    }

    syncLabel();

    if (btn && !btn._lab3dSoundBound) {
      btn._lab3dSoundBound = true;
      btn.addEventListener('click', function () {
        var next = !(typeof cfg.getEnabled === 'function' && cfg.getEnabled());
        if (typeof cfg.setEnabled === 'function') cfg.setEnabled(next);
        syncLabel();
        if (typeof cfg.onToggle === 'function') cfg.onToggle(next);
      });
    }

    return { syncLabel: syncLabel };
  }

  return {
    THEME_STORAGE_KEY: THEME_STORAGE_KEY,
    resolveLabTheme: resolveLabTheme,
    readStoredLabTheme: readStoredLabTheme,
    bindLabThemeToggle: bindLabThemeToggle,
    bindLabSoundToggle: bindLabSoundToggle
  };
}));
