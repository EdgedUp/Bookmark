(function () {
  'use strict';

  var Data = window.MilSpecFinderData;
  var Utils = window.MilSpecFinderUtils;
  var Tools = window.MilSpecFinderTools;
  var Storage = window.MilSpecFinderStorage;

  var PAGE_SIZE = 50;
  var JEDEC_PAGE_SIZE = 50;
  var RECENT_LIMIT = 8;

  var FAVORITES_STORAGE_KEY = 'dla-milspec-favorites';
  var SAVED_LINKS_STORAGE_KEY = 'dla-milspec-saved-links-v1';
  var QUICK_BOOKMARKS_STORAGE_KEY = 'dla-milspec-quick-bookmarks-v1';
  var RECENT_DOCS_STORAGE_KEY = 'dla-milspec-recent-v1';
  var THEME_STORAGE_KEY = 'dla-milspec-theme-v1';
  var SIDEBAR_STORAGE_KEY = 'dla-milspec-sidebar-v1';

  var numericCollator = new Intl.Collator(undefined, { numeric: true });
  var baseCollator = new Intl.Collator(undefined, { sensitivity: 'base' });

  var IPC_STAGES = Data.IPC_STAGES;
  var RELATED_STANDARDS = Data.RELATED_STANDARDS;
  var SEARCH_SYNONYMS = Data.SEARCH_SYNONYMS || {};
  var INDUSTRY_CATEGORIES = Data.INDUSTRY_CATEGORIES;
  var STATIC_INDUSTRY_REFERENCES = Data.STATIC_INDUSTRY_REFERENCES;
  var JEDEC_QUICK_REFERENCES = Data.JEDEC_QUICK_REFERENCES;
  var ENGINEERING_GLOSSARY = Data.ENGINEERING_GLOSSARY || [];
  var FAILURE_TEST_MATCHER = Data.FAILURE_TEST_MATCHER || [];
  var DLA_DOCUMENT_AUTHORITY = Data.DLA_DOCUMENT_AUTHORITY || [];
  var STANDARD_EQUIVALENCY_MATRIX = Data.STANDARD_EQUIVALENCY_MATRIX || [];
  var ENGINEERING_CHEAT_SHEETS = Data.ENGINEERING_CHEAT_SHEETS || {};
  var EEE_INST_002_OVERLAY = Data.EEE_INST_002_OVERLAY || {};
  var DERATING_RULES = Data.DERATING_RULES || [];
  var TUTORIAL_PLAYBOOKS = Data.TUTORIAL_PLAYBOOKS || [];
  var DLA_PACKAGE_MODELS = Data.DLA_PACKAGE_MODELS || [];
  var DLA_PACKAGE_PRESETS = Data.DLA_PACKAGE_PRESETS || [];
  var SPEC_COMPARISON_PROFILES = Data.SPEC_COMPARISON_PROFILES || [];
  var SPEC_COMPARISON_PRESETS = Data.SPEC_COMPARISON_PRESETS || [];
  var activeCheatSheet = 'assurance';
  var activeScreeningGuide = 'prf32535';
  var activeTutorialId = (TUTORIAL_PLAYBOOKS[0] && TUTORIAL_PLAYBOOKS[0].id) || 'test-methods';
  var TestMethodsData = window.MilSpecTestMethods || { STANDARDS: [], METHODS: [] };
  var MIL_TEST_METHOD_STANDARDS = Array.isArray(TestMethodsData.STANDARDS) ? TestMethodsData.STANDARDS : [];
  var MIL_TEST_METHODS = Array.isArray(TestMethodsData.METHODS) ? TestMethodsData.METHODS : [];
  var TEST_METHOD_PAGE_SIZE = 75;
  var visibleTestMethodsLimit = TEST_METHOD_PAGE_SIZE;
  var lastTestMethodMatches = [];

  var DEFAULT_DLA_SNAPSHOT_DATE = document.getElementById('dlaSnapshotNote').getAttribute('data-snapshot-date') || '';
  var DEFAULT_JEDEC_SNAPSHOT_DATE = document.getElementById('jedecSnapshotNote').getAttribute('data-snapshot-date') || '2026-11-19';
  var DEFAULT_NASA_SNAPSHOT_DATE = window.NASA_STANDARDS_CATALOG_SNAPSHOT_DATE || '';

  var DLA_SNAPSHOT_DATE = DEFAULT_DLA_SNAPSHOT_DATE;
  var JEDEC_SNAPSHOT_DATE = DEFAULT_JEDEC_SNAPSHOT_DATE;
  var NASA_SNAPSHOT_DATE = DEFAULT_NASA_SNAPSHOT_DATE;

  var NASA_STANDARDS_CATALOG_SNAPSHOT = window.NASA_STANDARDS_CATALOG_SNAPSHOT || null;
  var nasaCatalog = Array.isArray(window.NASA_STANDARDS_CATALOG) ? window.NASA_STANDARDS_CATALOG.slice() : [];
  var jedecCatalog = Array.isArray(window.JEDEC_CATALOG) ? window.JEDEC_CATALOG.slice() : [];
  var jedecFamilies = Array.isArray(window.JEDEC_FAMILIES) ? window.JEDEC_FAMILIES.slice() : [];
  var jedecFamilyLabels = buildJedecFamilyLabels(jedecFamilies);
  var jedecDocuments = enrichJedecDocuments(Utils.buildJedecDocuments(jedecCatalog, JEDEC_QUICK_REFERENCES), jedecFamilyLabels);
  var documents = enrichDlaDocuments(Array.isArray(window.DLA_CATALOG) ? window.DLA_CATALOG : []);
  var industryReferences = enrichIndustryReferences(Utils.buildNasaReferences(nasaCatalog).concat(STATIC_INDUSTRY_REFERENCES));

  var catalogOverrides = {};
  var catalogUpdateCandidate = null;
  var favorites = new Set();
  var recentDocs = [];
  var savedLinks = [];
  var quickBookmarks = [];
  var editingSavedLink = null;
  var editingQuickBookmark = null;

  var showDlaFavorites = false;
  var showJedecFavorites = false;
  var showGlobalFavorites = false;

  var visibleLimit = PAGE_SIZE;
  var visibleJedecLimit = JEDEC_PAGE_SIZE;
  var globalVisibleLimit = PAGE_SIZE;

  var activeTabId = 'tab-search';
  var activeIpcStage = IPC_STAGES[0].id;
  var activeGuideSection = 'cheatSheetsSection';
  var currentThemePreference = 'system';
  var sidebarCollapsed = false;
  var isApplyingHash = false;

  var initializedTabs = {
    'tab-search': false,
    'tab-dla': false,
    'tab-methods': false,
    'tab-standards': false,
    'tab-jedec': false,
    'tab-nasa': false,
    'tab-aerospace': false,
    'tab-automotive': false,
    'tab-tools': false,
    'tab-guides': false,
    'tab-links': false
  };
  var LAZY_MODULE_BUNDLES = {
    'tab-mlcc': ['mlcc-designer.js'],
    'tab-capmatrix': ['pdf-report.js', 'cap-data.js', 'cap-bom.js', 'cap-decoupling.js', 'cap-bom-ui.js', 'cap-pdn-ui.js', 'cap-datasheet.js'],
    'tab-resmatrix': ['pdf-report.js', 'res-datasheet.js', 'res-advanced.js'],
    'tab-bomval': ['pdf-report.js', 'cap-data.js', 'res-datasheet.js', 'res-advanced.js', 'qpl-supply-risk.js', 'bom-validator.js'],
    'tab-precap': ['precap-fundamentals-data.js', 'precap-fundamentals-ui.js', 'precap-inspector-data.js', 'precap-inspector.js'],
    'tab-fa': ['pdf-report.js', 'fa-diagnostics.js', 'fa-workbench.js'],
    'tab-tools': ['pdf-report.js', 'cap-data.js', 'res-datasheet.js', 'qpl-supply-risk.js', 'radiation-tracker.js', 'review-dossier.js', 'msl-bake-calc.js'],
    'upscreening-builder': ['pdf-report.js', 'upscreening-builder.js'],
    'radiation-tracker': ['pdf-report.js', 'radiation-tracker.js'],
    'dpa-metal-calc': ['pdf-report.js', 'dpa-metal-calc.js'],
    'ipc6012-calc': ['pdf-report.js', 'ipc6012-calc.js'],
    'wirebond-calc': ['wirebond-calc.js'],
    'thermal-calc': ['thermal-calc.js'],
    'msl-bake-calc': ['msl-bake-calc.js'],
    'esd-sim': ['esd-sim.js'],
    'res55342-calc': ['res55342-calc.js']
  };
  var LAZY_CSS_BUNDLES = {
    'tab-precap': ['finder-workbenches.css', 'precap-fundamentals.css'],
    'tab-capmatrix': ['finder-workbenches.css'],
    'tab-resmatrix': ['finder-workbenches.css'],
    'tab-bomval': ['finder-workbenches.css'],
    'tab-fa': ['finder-workbenches.css'],
    'tab-tools': ['finder-workbenches.css']
  };
  var loadedCssPromises = Object.create(null);
  var loadedScriptPromises = Object.create(null);
  var tabInitPromises = Object.create(null);

  function loadStylesheetOnce(fileName) {
    if (loadedCssPromises[fileName]) return loadedCssPromises[fileName];
    var p = new Promise(function (resolve) {
      if (typeof document === 'undefined' || !document.head) {
        resolve();
        return;
      }
      var existing = document.querySelector('link[data-lazy-css="' + fileName + '"]');
      if (existing) {
        resolve();
        return;
      }
      var link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = './DLA MilSpec Finder_files/' + fileName;
      link.setAttribute('data-lazy-css', fileName);
      link.onload = function () { resolve(); };
      link.onerror = function () {
        delete loadedCssPromises[fileName];
        link.remove();
        resolve();
      };
      document.head.appendChild(link);
    });
    loadedCssPromises[fileName] = p;
    return p;
  }

  function loadScriptOnce(fileName) {
    if (loadedScriptPromises[fileName]) return loadedScriptPromises[fileName];
    var p = new Promise(function (resolve, reject) {
      if (typeof document === 'undefined' || !document.head) {
        resolve();
        return;
      }
      var existing = document.querySelector('script[data-lazy-module="' + fileName + '"]');
      if (existing) {
        resolve();
        return;
      }
      var s = document.createElement('script');
      s.src = './DLA MilSpec Finder_files/' + fileName;
      s.async = false;
      s.setAttribute('data-lazy-module', fileName);
      s.onload = function () { resolve(); };
      s.onerror = function () {
        delete loadedScriptPromises[fileName];
        s.remove();
        reject(new Error('Failed to load module: ' + fileName));
      };
      document.head.appendChild(s);
    });
    loadedScriptPromises[fileName] = p;
    return p;
  }

  function loadLazyBundle(bundleKey) {
    var cssFiles = LAZY_CSS_BUNDLES[bundleKey] || [];
    var files = LAZY_MODULE_BUNDLES[bundleKey] || [];
    var cssPromise = Promise.all(cssFiles.map(loadStylesheetOnce));
    var jsPromise = files.reduce(function (chain, fileName) {
      return chain.then(function () { return loadScriptOnce(fileName); });
    }, Promise.resolve());
    return Promise.all([cssPromise, jsPromise]).then(function () {});
  }

  window.MilSpecFinderLoader = {
    bundles: LAZY_MODULE_BUNDLES,
    cssBundles: LAZY_CSS_BUNDLES,
    loadStylesheet: loadStylesheetOnce,
    loadBundle: loadLazyBundle,
    whenTabReady: function (tabId) {
      return tabInitPromises[tabId] || Promise.resolve();
    }
  };

  var globalSearchIndex = null;
  var globalSearchIndexDirty = true;

  var lastGlobalMatches = [];
  var lastJedecMatches = [];
  var lastSavedLinksMatches = [];
  var lastScannerAudit = null;

  var localPdfVault = null;
  var localVaultFolderName = '';

  var paletteItems = [];
  var paletteSelectedIndex = 0;
  var paletteReturnFocus = null;

  var toastTimer = null;
  var pendingUndoHandler = null;

  // Cached DOM references
  var primaryTabs = Array.prototype.slice.call(document.querySelectorAll('.primary-tab'));
  var globalSearchInput = document.getElementById('globalSearchInput');
  var globalSourceFilter = document.getElementById('globalSourceFilter');
  var jedecSearchInput = document.getElementById('jedecSearchInput');
  var jedecTypeFilter = document.getElementById('jedecTypeFilter');
  var jedecStatusFilter = document.getElementById('jedecStatusFilter');
  var jedecSortFilter = document.getElementById('jedecSortFilter');
  var jedecLoadMore = document.getElementById('jedecLoadMore');
  var searchInput = document.getElementById('searchInput');
  var typeFilter = document.getElementById('typeFilter');
  var fscFilter = document.getElementById('fscFilter');
  var sortFilter = document.getElementById('sortFilter');
  var resultsBody = document.getElementById('resultsBody');
  var resultCount = document.getElementById('resultCount');
  var shownCount = document.getElementById('shownCount');
  var statusMessage = document.getElementById('statusMessage');
  var loadMore = document.getElementById('loadMore');
  var emptyState = document.getElementById('emptyState');
  var savedLinksStatus = document.getElementById('savedLinksStatus');

  var DOMAIN_TAB_CONFIG = {
    'tab-nasa': {
      categories: ['NASA Standards', 'NASA & space'],
      allLabel: 'All NASA & space',
      searchInput: document.getElementById('nasaSearchInput'),
      categoryFilter: document.getElementById('nasaCategoryFilter'),
      favToggle: document.getElementById('nasaFavoritesToggle'),
      favCount: document.getElementById('nasaFavoriteCount'),
      listEl: document.getElementById('nasaReferenceList'),
      countEl: document.getElementById('nasaResultCount'),
      emptyEl: document.getElementById('nasaEmpty'),
      exportCsvBtn: document.getElementById('exportNasaCsv'),
      copyMdBtn: document.getElementById('copyNasaMarkdown'),
      csvFilename: 'nasa-space-standards.csv',
      showFavorites: false,
      lastMatches: [],
      showNasaNote: true
    },
    'tab-aerospace': {
      categories: ['DoD System & ASSIST', 'Aerospace & Counterfeit', 'Avionics & Certification'],
      allLabel: 'All aerospace & DoD',
      searchInput: document.getElementById('aerospaceSearchInput'),
      categoryFilter: document.getElementById('aerospaceCategoryFilter'),
      favToggle: document.getElementById('aerospaceFavoritesToggle'),
      favCount: document.getElementById('aerospaceFavoriteCount'),
      listEl: document.getElementById('aerospaceReferenceList'),
      countEl: document.getElementById('aerospaceResultCount'),
      emptyEl: document.getElementById('aerospaceEmpty'),
      exportCsvBtn: document.getElementById('exportAerospaceCsv'),
      copyMdBtn: document.getElementById('copyAerospaceMarkdown'),
      csvFilename: 'aerospace-dod-standards.csv',
      showFavorites: false,
      lastMatches: []
    },
    'tab-automotive': {
      categories: ['Automotive', 'ESD & workmanship'],
      allLabel: 'All automotive & ESD',
      searchInput: document.getElementById('automotiveSearchInput'),
      categoryFilter: document.getElementById('automotiveCategoryFilter'),
      favToggle: document.getElementById('automotiveFavoritesToggle'),
      favCount: document.getElementById('automotiveFavoriteCount'),
      listEl: document.getElementById('automotiveReferenceList'),
      countEl: document.getElementById('automotiveResultCount'),
      emptyEl: document.getElementById('automotiveEmpty'),
      exportCsvBtn: document.getElementById('exportAutomotiveCsv'),
      copyMdBtn: document.getElementById('copyAutomotiveMarkdown'),
      csvFilename: 'automotive-esd-standards.csv',
      showFavorites: false,
      lastMatches: []
    }
  };

  var GUIDE_SECTION_HASH_NAMES = {
    cheatSheetsSection: 'cheatsheets',
    screeningGuidesSection: 'screening',
    equivalencySection: 'equivalency',
    comparatorSection: 'comparator',
    matcherSection: 'matcher',
    dlaAuthoritySection: 'authority',
    glossarySection: 'glossary',
    tutorialsSection: 'tutorials',
    packagesSection: 'packages'
  };
  var HASH_TO_GUIDE_SECTION = {
    cheatsheets: 'cheatSheetsSection',
    screening: 'screeningGuidesSection',
    equivalency: 'equivalencySection',
    comparator: 'comparatorSection',
    matcher: 'matcherSection',
    authority: 'dlaAuthoritySection',
    glossary: 'glossarySection',
    tutorials: 'tutorialsSection',
    packages: 'packagesSection'
  };

  var TAB_HASH_NAMES = {
    'tab-search': 'search',
    'tab-dla': 'dla',
    'tab-methods': 'methods',
    'tab-standards': 'standards',
    'tab-jedec': 'jedec',
    'tab-nasa': 'nasa',
    'tab-aerospace': 'aerospace',
    'tab-automotive': 'automotive',
    'tab-tools': 'tools',
    'tab-guides': 'guides',
    'tab-mlcc': 'mlcc',
    'tab-capmatrix': 'capmatrix',
    'tab-resmatrix': 'resmatrix',
    'tab-bomval': 'bomval',
    'tab-precap': 'precap',
    'tab-fa': 'fa',
    'tab-links': 'links'
  };
  var HASH_NAME_TO_TAB = {
    search: 'tab-search',
    dla: 'tab-dla',
    methods: 'tab-methods',
    standards: 'tab-standards',
    jedec: 'tab-jedec',
    nasa: 'tab-nasa',
    aerospace: 'tab-aerospace',
    automotive: 'tab-automotive',
    industry: 'tab-aerospace',
    tools: 'tab-tools',
    guides: 'tab-guides',
    mlcc: 'tab-mlcc',
    capmatrix: 'tab-capmatrix',
    resmatrix: 'tab-resmatrix',
    bomval: 'tab-bomval',
    precap: 'tab-precap',
    fa: 'tab-fa',
    links: 'tab-links'
  };

  /* -------------------- Data enrichment -------------------- */

  function buildJedecFamilyLabels(families) {
    return (families || []).reduce(function (labels, family) {
      labels[family.id] = family.label;
      return labels;
    }, {});
  }

  function enrichDlaDocuments(list) {
    return (list || []).map(function (doc) {
      var copy = Object.assign({}, doc);
      copy._favId = doc.code + ':' + doc.number;
      copy._timestamp = doc.date ? (Date.parse(doc.date) || 0) : 0;
      copy._searchLower = [
        doc.number, doc.description, doc.fsc, doc.revision, doc.date, doc.file,
        doc.type, doc.typeLabel, doc.typeShort
      ].join(' ').toLocaleLowerCase();
      return copy;
    });
  }

  function enrichJedecDocuments(list, familyLabels) {
    return (list || []).map(function (doc) {
      var copy = Object.assign({}, doc);
      var families = Array.isArray(doc.families) && doc.families.length ? doc.families : [doc.family];
      var familyNames = families.map(function (item) { return familyLabels[item] || item; });
      copy._families = families;
      copy._familyNames = familyNames;
      copy._favId = 'JEDEC:' + doc.number;
      copy._timestamp = Utils.parseJedecDate(doc.date);
      copy._searchLower = [
        families.join(' '), familyNames.join(' '), doc.number, doc.title,
        doc.date, doc.status, doc.comments, doc.use
      ].join(' ').toLocaleLowerCase();
      return copy;
    });
  }

  function enrichIndustryReferences(list) {
    return (list || []).map(function (ref) {
      var copy = Object.assign({}, ref);
      copy._favId = 'Industry:' + ref.number;
      copy._searchLower = [
        ref.number, ref.title, ref.summary, ref.publisher,
        ref.kind, ref.category, ref.revision, ref.keywords
      ].join(' ').toLocaleLowerCase();
      return copy;
    });
  }

  function stripInternalFields(record) {
    var clean = {};
    Object.keys(record).forEach(function (key) {
      if (key.charAt(0) !== '_') clean[key] = record[key];
    });
    return clean;
  }

  /* -------------------- UI Helpers: Alert, Toast, Theme, Highlight, Citation -------------------- */

  function showAppAlert(message) {
    var banner = document.getElementById('appAlertBanner');
    document.getElementById('appAlertBannerText').textContent = message;
    banner.hidden = false;
  }

  function showToast(message, undoHandler) {
    var toast = document.getElementById('appToast');
    var msgEl = document.getElementById('appToastMessage');
    var undoBtn = document.getElementById('appToastUndo');
    if (toastTimer !== null) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    pendingUndoHandler = typeof undoHandler === 'function' ? undoHandler : null;
    msgEl.textContent = message;
    undoBtn.hidden = !pendingUndoHandler;
    toast.hidden = false;
    toastTimer = window.setTimeout(hideToast, pendingUndoHandler ? 8000 : 3500);
  }

  function hideToast() {
    if (toastTimer !== null) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    pendingUndoHandler = null;
    document.getElementById('appToast').hidden = true;
  }

  function appendHighlightedText(parent, text, terms) {
    var source = String(text || '');
    var ranges = Utils.getHighlightRanges(source, terms);
    if (!ranges.length) {
      parent.textContent = source;
      return;
    }
    parent.replaceChildren();
    var cursor = 0;
    ranges.forEach(function (range) {
      if (range[0] > cursor) {
        parent.appendChild(document.createTextNode(source.slice(cursor, range[0])));
      }
      var mark = document.createElement('mark');
      mark.textContent = source.slice(range[0], range[1]);
      parent.appendChild(mark);
      cursor = range[1];
    });
    if (cursor < source.length) {
      parent.appendChild(document.createTextNode(source.slice(cursor)));
    }
  }

  function createCopyCitationButton(citationItem) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'copy-citation-button';
    btn.textContent = 'Copy';
    btn.title = 'Copy document citation';
    btn.setAttribute('aria-label', 'Copy citation for ' + (citationItem.number || citationItem.title));
    btn.addEventListener('click', function () {
      var text = Utils.formatCitation(citationItem);
      Storage.copyToClipboard(text).then(function () {
        btn.textContent = 'Copied';
        btn.classList.add('is-copied');
        showToast('Copied: ' + (citationItem.number || citationItem.title));
        window.setTimeout(function () {
          btn.textContent = 'Copy';
          btn.classList.remove('is-copied');
        }, 1600);
      }).catch(function () {
        showToast('Could not copy to clipboard in this browser.');
      });
    });
    return btn;
  }

  function createLocalPdfButton(standardNumber) {
    var entry = Tools.matchLocalPdf(standardNumber, localPdfVault);
    if (!entry) return null;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'local-pdf-badge';
    btn.textContent = 'Local PDF ↗';
    btn.title = 'Open local file: ' + entry.path;
    btn.setAttribute('aria-label', 'Open local PDF ' + entry.name);
    btn.addEventListener('click', function () {
      Storage.LocalPdfVault.openPdf(entry).then(function (fileName) {
        showToast('Opened local PDF: ' + fileName);
      }).catch(function () {
        showToast('Could not open local PDF. Re-link the folder in Tools & audit.');
      });
    });
    return btn;
  }

  function createFavoriteButton(favId, label, onToggle) {
    var isFav = favorites.has(favId);
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'favorite-button' + (isFav ? ' is-favorite' : '');
    btn.textContent = isFav ? '★' : '☆';
    btn.setAttribute('aria-label', (isFav ? 'Remove ' : 'Add ') + label + (isFav ? ' from' : ' to') + ' favorites');
    btn.setAttribute('aria-pressed', isFav ? 'true' : 'false');
    btn.addEventListener('click', function () {
      var nowFav;
      if (favorites.has(favId)) {
        favorites.delete(favId);
        nowFav = false;
      } else {
        favorites.add(favId);
        nowFav = true;
      }
      saveFavorites();
      btn.classList.toggle('is-favorite', nowFav);
      btn.textContent = nowFav ? '★' : '☆';
      btn.setAttribute('aria-label', (nowFav ? 'Remove ' : 'Add ') + label + (nowFav ? ' from' : ' to') + ' favorites');
      btn.setAttribute('aria-pressed', nowFav ? 'true' : 'false');
      if (typeof onToggle === 'function') onToggle(nowFav);
    });
    return btn;
  }

  var VALID_THEMES = { light: 'light', parchment: 'light', dark: 'dark', orbital: 'dark', console: 'dark', contrast: 'dark' };
  var THEME_COLORS = {
    light: '#10233f',
    parchment: '#1f3d52',
    dark: '#0d1620',
    orbital: '#081322',
    console: '#0d1310',
    contrast: '#06090c'
  };

  function applyTheme(preference) {
    currentThemePreference = VALID_THEMES[preference] ? preference : 'system';
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var resolved = currentThemePreference === 'system' ? (prefersDark ? 'dark' : 'light') : currentThemePreference;
    document.documentElement.setAttribute('data-theme', resolved);
    var metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', THEME_COLORS[resolved] || '#10233f');
    var themeSelect = document.getElementById('themeSelect');
    if (themeSelect) themeSelect.value = currentThemePreference;
    var isDark = VALID_THEMES[resolved] === 'dark';
    var icon = document.getElementById('themeToggleIcon');
    var label = document.getElementById('themeToggleLabel');
    var btn = document.getElementById('themeToggle');
    if (isDark) {
      icon.textContent = '☀';
      label.textContent = 'Light';
      btn.title = 'Switch to light theme';
    } else {
      icon.textContent = '☾';
      label.textContent = 'Dark';
      btn.title = 'Switch to dark theme';
    }
  }

  function loadTheme() {
    var saved = 'system';
    try {
      saved = window.localStorage.getItem(THEME_STORAGE_KEY) || 'system';
    } catch (error) {
      saved = 'system';
    }
    applyTheme(saved);
  }

  function setTheme(preference) {
    applyTheme(preference);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, currentThemePreference);
    } catch (error) {
      // Ignore storage errors for theme toggle.
    }
  }

  function toggleTheme() {
    var currentResolved = document.documentElement.getAttribute('data-theme') || 'light';
    var next = VALID_THEMES[currentResolved] === 'dark' ? 'light' : 'dark';
    setTheme(next);
  }

  /* -------------------- Recently opened documents -------------------- */

  function loadRecentDocs() {
    try {
      var raw = window.localStorage.getItem(RECENT_DOCS_STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          recentDocs = parsed.filter(function (entry) {
            return entry && typeof entry.label === 'string' && Utils.isWebUrl(entry.url);
          }).slice(0, RECENT_LIMIT);
        }
      }
    } catch (error) {
      recentDocs = [];
    }
    renderRecentDocs();
  }

  function persistRecentDocs() {
    try {
      window.localStorage.setItem(RECENT_DOCS_STORAGE_KEY, JSON.stringify(recentDocs));
    } catch (error) {
      // Ignore storage errors for recent list.
    }
  }

  function recordRecentDoc(label, url, source) {
    if (!label || !Utils.isWebUrl(url)) return;
    recentDocs = recentDocs.filter(function (entry) { return entry.url !== url; });
    recentDocs.unshift({ label: String(label).slice(0, 80), url: url, source: source || '' });
    if (recentDocs.length > RECENT_LIMIT) recentDocs = recentDocs.slice(0, RECENT_LIMIT);
    persistRecentDocs();
    renderRecentDocs();
  }

  function renderRecentDocs() {
    var bar = document.getElementById('recentDocsBar');
    var list = document.getElementById('recentDocsList');
    list.replaceChildren();
    bar.hidden = recentDocs.length === 0;
    recentDocs.forEach(function (entry) {
      var link = document.createElement('a');
      link.className = 'recent-doc-chip';
      link.href = entry.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = entry.label;
      link.title = (entry.source ? '[' + entry.source + '] ' : '') + entry.label + ' — ' + entry.url;
      list.appendChild(link);
    });
  }

  function bindRecentTracking(anchor, label, url, source) {
    anchor.addEventListener('click', function () {
      recordRecentDoc(label, url, source);
    });
  }

  /* -------------------- Favorites -------------------- */

  function countFavoritesForSource(source) {
    var count = 0;
    favorites.forEach(function (id) {
      if (source === 'ALL') {
        count++;
      } else if (source === 'JEDEC' && id.indexOf('JEDEC:') === 0) {
        count++;
      } else if (source === 'Industry' && id.indexOf('Industry:') === 0) {
        count++;
      } else if (source === 'IPC' && id.indexOf('IPC:') === 0) {
        count++;
      } else if (source === 'DLA' && id.indexOf('JEDEC:') !== 0 && id.indexOf('Industry:') !== 0 && id.indexOf('IPC:') !== 0) {
        count++;
      }
    });
    return count;
  }

  function updateFavoriteCounts() {
    document.getElementById('favoriteCount').textContent = countFavoritesForSource('DLA');
    document.getElementById('jedecFavoriteCount').textContent = countFavoritesForSource('JEDEC');
    document.getElementById('globalFavoriteCount').textContent = countFavoritesForSource('ALL');
    Object.keys(DOMAIN_TAB_CONFIG).forEach(function (tabId) {
      var cfg = DOMAIN_TAB_CONFIG[tabId];
      if (!cfg.favCount) return;
      var count = industryReferences.filter(function (ref) {
        return cfg.categories.indexOf(ref.category) !== -1 && favorites.has(ref._favId);
      }).length;
      cfg.favCount.textContent = count;
    });
  }

  function loadFavorites() {
    try {
      var stored = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (stored) {
        var parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          parsed.forEach(function (item) {
            if (typeof item === 'string' && item) favorites.add(item);
          });
        }
      }
    } catch (error) {
      statusMessage.textContent = 'Browser storage is unavailable; favorites will be kept only until this page is closed.';
    }
    updateFavoriteCounts();
  }

  function saveFavorites() {
    try {
      window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(Array.from(favorites)));
    } catch (error) {
      statusMessage.textContent = 'Browser storage is unavailable; favorites will be kept only until this page is closed.';
    }
    updateFavoriteCounts();
  }

  function applySidebarState(collapsed) {
    sidebarCollapsed = Boolean(collapsed);
    var layout = document.getElementById('appLayout');
    var btn = document.getElementById('toggleSidebar');
    var label = document.getElementById('toggleSidebarLabel');
    layout.classList.toggle('is-sidebar-collapsed', sidebarCollapsed);
    btn.setAttribute('aria-expanded', sidebarCollapsed ? 'false' : 'true');
    label.textContent = sidebarCollapsed ? 'Show sidebar' : 'Hide sidebar';
  }

  function loadSidebarState() {
    var saved = false;
    try {
      saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'collapsed';
    } catch (error) {
      saved = false;
    }
    applySidebarState(saved);
  }

  function toggleSidebar() {
    applySidebarState(!sidebarCollapsed);
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, sidebarCollapsed ? 'collapsed' : 'expanded');
    } catch (error) {
      // Ignore storage errors for sidebar preference.
    }
  }

  /* -------------------- URL Hash State -------------------- */

  function syncUrlHash() {
    if (isApplyingHash) return;
    var state = { tab: TAB_HASH_NAMES[activeTabId] || 'search' };
    if (activeTabId === 'tab-standards' && activeIpcStage !== IPC_STAGES[0].id) {
      state.stage = activeIpcStage;
    } else if (activeTabId === 'tab-search') {
      state.q = globalSearchInput.value.trim();
      state.source = globalSourceFilter.value;
      if (showGlobalFavorites) state.fav = '1';
    } else if (activeTabId === 'tab-jedec') {
      state.q = jedecSearchInput.value.trim();
      state.family = jedecTypeFilter.value;
      state.status = jedecStatusFilter.value;
      if (jedecSortFilter.value !== 'number') state.sort = jedecSortFilter.value;
      if (showJedecFavorites) state.fav = '1';
    } else if (DOMAIN_TAB_CONFIG[activeTabId]) {
      var domCfg = DOMAIN_TAB_CONFIG[activeTabId];
      state.q = domCfg.searchInput.value.trim();
      state.topic = domCfg.categoryFilter.value;
      if (domCfg.showFavorites) state.fav = '1';
    } else if (activeTabId === 'tab-dla') {
      state.q = searchInput.value.trim();
      state.type = typeFilter.value;
      state.fsc = fscFilter.value;
      if (sortFilter.value !== 'number') state.sort = sortFilter.value;
      if (showDlaFavorites) state.fav = '1';
    } else if (activeTabId === 'tab-methods') {
      state.q = document.getElementById('testMethodSearchInput').value.trim();
      state.std = document.getElementById('testMethodStandardFilter').value;
      state.part = document.getElementById('testMethodPartFilter').value;
    } else if (activeTabId === 'tab-tools') {
      state.decode = document.getElementById('decoderInput').value.trim();
    } else if (activeTabId === 'tab-guides') {
      if (activeGuideSection !== 'cheatSheetsSection') {
        state.guide = GUIDE_SECTION_HASH_NAMES[activeGuideSection] || 'cheatsheets';
      }
      if (activeGuideSection === 'cheatSheetsSection' && activeCheatSheet !== 'assurance') {
        state.sheet = activeCheatSheet;
      }
      if (activeGuideSection === 'screeningGuidesSection' && activeScreeningGuide !== 'prf32535') {
        state.spec = activeScreeningGuide;
      }
      if (activeGuideSection === 'tutorialsSection' && activeTutorialId !== 'test-methods') {
        state.tutorial = activeTutorialId;
      }
      state.matcher = document.getElementById('matcherSearchInput').value.trim();
      state.glossary = document.getElementById('glossarySearchInput').value.trim();
    } else if (activeTabId === 'tab-links') {
      state.q = document.getElementById('savedLinksSearch').value.trim();
      state.collection = document.getElementById('savedLinksCollectionFilter').value;
    }
    var nextHash = Utils.serializeHashState(state);
    try {
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, '', nextHash || '#tab=search');
      }
    } catch (error) {
      // Ignore history errors in restricted sandboxes.
    }
  }

  function applyHashState() {
    var state = Utils.parseHashState(window.location.hash);
    if (!state.tab) return false;
    var targetTab = HASH_NAME_TO_TAB[state.tab];
    if (!targetTab) return false;

    // Preserve legacy #tab=industry&topic=... links by routing to the right separated domain tab
    if (state.tab === 'industry' && state.topic) {
      if (state.topic === 'NASA & space') targetTab = 'tab-nasa';
      else if (state.topic === 'Automotive' || state.topic === 'ESD & workmanship') targetTab = 'tab-automotive';
    }

    isApplyingHash = true;
    try {
      var tabInitPromise = Promise.resolve(activatePrimaryTab(targetTab, false));
      if (targetTab === 'tab-standards' && state.stage) {
        var validStage = IPC_STAGES.some(function (s) { return s.id === state.stage; });
        if (validStage) activateIpcStage(state.stage, false);
      } else if (targetTab === 'tab-search') {
        globalSearchInput.value = state.q || '';
        globalSourceFilter.value = state.source || 'all';
        showGlobalFavorites = state.fav === '1';
        globalVisibleLimit = PAGE_SIZE;
        renderGlobalSearch();
      } else if (targetTab === 'tab-jedec') {
        jedecSearchInput.value = state.q || '';
        jedecTypeFilter.value = state.family || 'all';
        jedecStatusFilter.value = state.status || 'all';
        jedecSortFilter.value = state.sort || 'number';
        showJedecFavorites = state.fav === '1';
        visibleJedecLimit = JEDEC_PAGE_SIZE;
        syncJedecFamilyChipState();
        renderJedecLibrary();
      } else if (DOMAIN_TAB_CONFIG[targetTab]) {
        var domCfg = DOMAIN_TAB_CONFIG[targetTab];
        domCfg.searchInput.value = state.q || '';
        domCfg.categoryFilter.value = state.topic || 'all';
        domCfg.showFavorites = state.fav === '1';
        renderDomainReferences(targetTab);
      } else if (targetTab === 'tab-dla') {
        searchInput.value = state.q || '';
        typeFilter.value = state.type || 'all';
        fscFilter.value = state.fsc || 'all';
        sortFilter.value = state.sort || 'number';
        showDlaFavorites = state.fav === '1';
        visibleLimit = PAGE_SIZE;
        renderDlaTable();
      } else if (targetTab === 'tab-methods') {
        document.getElementById('testMethodSearchInput').value = state.q || '';
        if (state.std) {
          document.getElementById('testMethodStandardFilter').value = state.std;
          populateTestMethodPartFilter(state.std);
        }
        if (state.part) document.getElementById('testMethodPartFilter').value = state.part;
        visibleTestMethodsLimit = TEST_METHOD_PAGE_SIZE;
        renderTestMethods();
      } else if (targetTab === 'tab-tools') {
        if (state.decode) {
          var decEl = document.getElementById('decoderInput');
          if (decEl) {
            decEl.value = state.decode;
            renderPartDecoder();
            if (decEl.scrollIntoView) decEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }
        if (state.importBom === '1' && Storage && Storage.ActiveProjectBom) {
          var activeRecTools = Storage.ActiveProjectBom.load();
          var bomElTools = document.getElementById('bomInput');
          if (activeRecTools && activeRecTools.text && bomElTools) {
            bomElTools.value = activeRecTools.text;
            renderBomAuditor();
            var toolsSec = document.getElementById('bomAuditorSection');
            if (toolsSec && toolsSec.scrollIntoView) toolsSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }
      } else if (targetTab === 'tab-bomval') {
        if (state.importBom === '1' && Storage && Storage.ActiveProjectBom) {
          var activeRecVal = Storage.ActiveProjectBom.load();
          tabInitPromise.then(function () {
            if (activeRecVal && activeRecVal.text && window.BomValidator && typeof window.BomValidator.loadBomText === 'function') {
              window.BomValidator.loadBomText(activeRecVal.text);
            }
          });
        }
      } else if (targetTab === 'tab-guides') {
        if (state.guide && HASH_TO_GUIDE_SECTION[state.guide]) {
          activateGuideSection(HASH_TO_GUIDE_SECTION[state.guide], false);
        }
        if (state.sheet) {
          renderCheatSheet(state.sheet);
        }
        if (state.spec) {
          renderScreeningGuide(state.spec);
        }
        if (state.tutorial) {
          renderTutorials(state.tutorial);
        }
        if (state.matcher !== undefined) {
          document.getElementById('matcherSearchInput').value = state.matcher;
          renderTestMatcher();
        }
        if (state.glossary !== undefined) {
          document.getElementById('glossarySearchInput').value = state.glossary;
          renderGlossary();
        }
      } else if (targetTab === 'tab-capmatrix') {
        tabInitPromise.then(function () {
          if (activeTabId !== 'tab-capmatrix' || !window.CapDatasheet) return;
          isApplyingHash = true;
          try {
            if (state.sub && window.CapDatasheet.setCapmSubtab) {
              window.CapDatasheet.setCapmSubtab(state.sub);
            }
            if (state.pdn && window.CapDatasheet.applyPdnHashParam) {
              window.CapDatasheet.applyPdnHashParam(state.pdn);
            }
            if (state.importBom === '1' && Storage && Storage.ActiveProjectBom) {
              var activeRecCap = Storage.ActiveProjectBom.load();
              if (activeRecCap && activeRecCap.text) {
                if (window.CapDatasheet.setCapmSubtab) window.CapDatasheet.setCapmSubtab('bom');
                if (window.CapDatasheet.applyBomTextAndRun) window.CapDatasheet.applyBomTextAndRun(activeRecCap.text);
              }
            }
          } finally {
            isApplyingHash = false;
          }
        });
      } else if (targetTab === 'tab-links') {
        document.getElementById('savedLinksSearch').value = state.q || '';
        document.getElementById('savedLinksCollectionFilter').value = state.collection || 'all';
        renderSavedLinks();
      }
    } finally {
      isApplyingHash = false;
    }
    return true;
  }

  /* -------------------- Quick Bookmarks Sidebar (delegated to FinderSavedUi) -------------------- */

  function setQuickBookmarkStatus(message, isError) { return savedCtrl && savedCtrl.setQuickBookmarkStatus(message, isError); }
  function resetQuickBookmarkForm() { return savedCtrl && savedCtrl.resetQuickBookmarkForm(); }
  function startQuickBookmarkEdit(bookmark) { return savedCtrl && savedCtrl.startQuickBookmarkEdit(bookmark); }
  function cancelQuickBookmarkEdit() { return savedCtrl && savedCtrl.cancelQuickBookmarkEdit(); }
  function renderQuickBookmarks() { return savedCtrl && savedCtrl.renderQuickBookmarks(); }
  function loadQuickBookmarks() { return savedCtrl && savedCtrl.loadQuickBookmarks(); }
  function addQuickBookmark(event) { return savedCtrl && savedCtrl.addQuickBookmark(event); }
  function exportQuickBookmarks() { return savedCtrl && savedCtrl.exportQuickBookmarks(); }
  function importQuickBookmarks(event) { return savedCtrl && savedCtrl.importQuickBookmarks(event); }

  /* -------------------- Catalog Snapshots & IndexedDB Overrides -------------------- */

  function setCatalogUpdateStatus(message, isError) {
    var status = document.getElementById('catalogUpdateStatus');
    status.textContent = message;
    status.classList.toggle('is-error', Boolean(isError));
  }

  function formatSnapshotDate(value) {
    var date = new Date(value + 'T00:00:00Z');
    if (isNaN(date.getTime())) return value || 'unknown date';
    return date.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: 'UTC'
    });
  }

  function updateSnapshotDate(source, value) {
    if (source === 'DLA') {
      DLA_SNAPSHOT_DATE = value;
      document.getElementById('dlaSnapshotNote').setAttribute('data-snapshot-date', value);
      document.getElementById('dlaSnapshotLabel').textContent =
        'DLA Weapons Support catalog snapshot: ' + formatSnapshotDate(value) + '.';
    } else if (source === 'JEDEC') {
      JEDEC_SNAPSHOT_DATE = value;
      document.getElementById('jedecSnapshotNote').setAttribute('data-snapshot-date', value);
      document.getElementById('jedecSnapshotLabel').textContent =
        'JEDEC catalog snapshot: ' + formatSnapshotDate(value) + '.';
    } else if (source === 'NASA') {
      NASA_SNAPSHOT_DATE = value;
      updateIndustryCatalogNote();
    }
  }

  function updateIndustryCatalogNote() {
    document.getElementById('industryCatalogNote').textContent =
      'NASA Standards includes all ' + nasaCatalog.length.toLocaleString() +
      ' entries in NASA\'s All Standards index captured ' + NASA_SNAPSHOT_DATE +
      '. This is a local snapshot, not an auto-refreshing feed; open each NTSS record for scope, status, and access. ' +
      'NEPP publications are technical guidance, not necessarily normative standards. Other industry links are selected, not exhaustive; AIAG/IATF documents may require purchase or licensing.';
  }

  function getCurrentCatalogSnapshot(source) {
    if (source === 'NASA') {
      return Object.assign({}, NASA_STANDARDS_CATALOG_SNAPSHOT || {
        format: 'nasa-all-standards-snapshot',
        version: 1,
        source: 'NASA',
        sourceUrl: 'https://standards.nasa.gov/all-standards'
      }, {
        snapshotDate: NASA_SNAPSHOT_DATE,
        recordCount: nasaCatalog.length,
        records: nasaCatalog
      });
    }
    return {
      format: 'dla-milspec-catalog-snapshot',
      version: 1,
      source: source,
      snapshotDate: source === 'DLA' ? DLA_SNAPSHOT_DATE : JEDEC_SNAPSHOT_DATE,
      records: source === 'DLA' ? documents.map(stripInternalFields) : jedecCatalog,
      families: source === 'JEDEC' ? jedecFamilies : []
    };
  }

  function setCatalogSnapshotInMemory(snapshot) {
    if (snapshot.source === 'DLA') {
      documents = enrichDlaDocuments(snapshot.records);
    } else if (snapshot.source === 'JEDEC') {
      jedecCatalog = snapshot.records;
      jedecFamilies = snapshot.families;
      jedecFamilyLabels = buildJedecFamilyLabels(jedecFamilies);
      jedecDocuments = enrichJedecDocuments(Utils.buildJedecDocuments(jedecCatalog, JEDEC_QUICK_REFERENCES), jedecFamilyLabels);
    } else if (snapshot.source === 'NASA') {
      nasaCatalog = snapshot.records;
      industryReferences = enrichIndustryReferences(Utils.buildNasaReferences(nasaCatalog).concat(STATIC_INDUSTRY_REFERENCES));
    }
    updateSnapshotDate(snapshot.source, snapshot.snapshotDate);
    globalSearchIndexDirty = true;
  }

  function refreshAfterCatalogChange() {
    visibleLimit = PAGE_SIZE;
    visibleJedecLimit = JEDEC_PAGE_SIZE;
    globalVisibleLimit = PAGE_SIZE;
    globalSearchIndexDirty = true;
    document.getElementById('searchHelp').textContent =
      'Search all ' + documents.length.toLocaleString() + ' indexed documents by number, description, FSC, revision, or file name.';

    if (initializedTabs['tab-dla']) {
      populateTypeFilter();
      populateFscFilter();
      renderDlaTable();
    }
    if (initializedTabs['tab-jedec']) {
      populateJedecFamilyFilters();
      renderJedecLibrary();
    }
    Object.keys(DOMAIN_TAB_CONFIG).forEach(function (tabId) {
      if (initializedTabs[tabId]) {
        populateDomainCategories(tabId);
        renderDomainReferences(tabId);
      }
    });
    if (initializedTabs['tab-search']) {
      renderGlobalSearchFreshness();
      renderGlobalSearch();
    }
    if (initializedTabs['tab-guides']) {
      renderDlaAuthorityGuide();
    }
  }

  function loadCatalogOverridesAsync() {
    return Storage.CatalogOverrideStore.loadAll().then(function (stored) {
      if (!stored || typeof stored !== 'object') return;
      var appliedAny = false;
      ['DLA', 'JEDEC', 'NASA'].forEach(function (source) {
        if (!stored[source]) return;
        try {
          var snapshot = Utils.validateCatalogSnapshot(stored[source]);
          if (snapshot.source !== source) throw new Error('Saved snapshot source mismatch.');
          catalogOverrides[source] = snapshot;
          setCatalogSnapshotInMemory(snapshot);
          appliedAny = true;
        } catch (error) {
          showAppAlert('A saved ' + source + ' catalog override was invalid; the built-in catalog remains active.');
          setCatalogUpdateStatus('A saved ' + source + ' update is invalid; its built-in catalog remains active.', true);
        }
      });
      if (appliedAny) refreshAfterCatalogChange();
    }).catch(function () {
      setCatalogUpdateStatus('Saved catalog updates could not be read. Built-in catalogs remain active.', true);
    });
  }

  function previewCatalogUpdate(event) {
    event.preventDefault();
    var file = document.getElementById('catalogUpdateFile').files[0];
    var applyButton = document.getElementById('applyCatalogUpdate');
    catalogUpdateCandidate = null;
    applyButton.hidden = true;
    if (!file) {
      setCatalogUpdateStatus('Choose a catalog snapshot JSON file first.', true);
      return;
    }
    if (file.size > 12000000) {
      setCatalogUpdateStatus('The selected snapshot exceeds the 12 MB import limit.', true);
      return;
    }
    var reader = new FileReader();
    reader.onerror = function () {
      setCatalogUpdateStatus('The selected catalog snapshot could not be read.', true);
    };
    reader.onload = function () {
      try {
        var snapshot = Utils.validateCatalogSnapshot(JSON.parse(reader.result));
        var current = snapshot.source === 'DLA'
          ? documents.map(stripInternalFields)
          : snapshot.source === 'JEDEC'
            ? jedecCatalog
            : nasaCatalog;
        var differences = Utils.compareCatalogRecords(snapshot.source, current, snapshot.records);
        catalogUpdateCandidate = snapshot;
        applyButton.hidden = false;
        setCatalogUpdateStatus(
          snapshot.source + ' snapshot dated ' + formatSnapshotDate(snapshot.snapshotDate) +
          ': ' + snapshot.records.length.toLocaleString() + ' record' + (snapshot.records.length === 1 ? '' : 's') + '; ' +
          differences.added.toLocaleString() + ' added, ' +
          differences.changed.toLocaleString() + ' changed, ' +
          differences.removed.toLocaleString() + ' removed. Applying replaces this source\'s local catalog.',
          false
        );
      } catch (error) {
        setCatalogUpdateStatus('Import preview failed: ' + error.message, true);
      }
    };
    reader.readAsText(file);
  }

  function applyCatalogUpdate() {
    if (!catalogUpdateCandidate) {
      setCatalogUpdateStatus('Review a valid snapshot before applying it.', true);
      return;
    }
    var candidate = catalogUpdateCandidate;
    Storage.CatalogOverrideStore.save(candidate.source, candidate).then(function (backend) {
      catalogOverrides[candidate.source] = candidate;
      setCatalogSnapshotInMemory(candidate);
      refreshAfterCatalogChange();
      setCatalogUpdateStatus(
        candidate.source + ' snapshot applied and saved locally (' +
        (backend === 'indexeddb' ? 'IndexedDB' : 'browser storage') + ').',
        false
      );
      showToast(candidate.source + ' catalog snapshot updated.');
      catalogUpdateCandidate = null;
      document.getElementById('catalogUpdateForm').reset();
      document.getElementById('applyCatalogUpdate').hidden = true;
    }).catch(function () {
      setCatalogUpdateStatus('The update could not be saved in browser storage. The active catalog was not changed.', true);
    });
  }

  function downloadCatalogSnapshot(source) {
    try {
      var snapshot = getCurrentCatalogSnapshot(source);
      var filename = source === 'NASA'
        ? 'nasa-all-standards-snapshot-' + snapshot.snapshotDate + '.json'
        : source.toLocaleLowerCase() + '-catalog-snapshot-' + snapshot.snapshotDate + '.json';
      Storage.downloadFile(filename, JSON.stringify(snapshot, null, 2), 'application/json');
      setCatalogUpdateStatus(source + ' snapshot exported (' + snapshot.records.length.toLocaleString() + ' records).', false);
    } catch (error) {
      setCatalogUpdateStatus('The ' + source + ' snapshot could not be exported in this browser.', true);
    }
  }

  function restoreBuiltinCatalogs() {
    if (!window.confirm('Restore all shipped DLA, JEDEC, and NASA catalog snapshots? This removes local catalog overrides while keeping your saved links, quick links, and favorites.')) return;
    Storage.CatalogOverrideStore.clearAll().then(function () {
      catalogOverrides = {};
      documents = enrichDlaDocuments(Array.isArray(window.DLA_CATALOG) ? window.DLA_CATALOG : []);
      jedecCatalog = Array.isArray(window.JEDEC_CATALOG) ? window.JEDEC_CATALOG.slice() : [];
      jedecFamilies = Array.isArray(window.JEDEC_FAMILIES) ? window.JEDEC_FAMILIES.slice() : [];
      jedecFamilyLabels = buildJedecFamilyLabels(jedecFamilies);
      jedecDocuments = enrichJedecDocuments(Utils.buildJedecDocuments(jedecCatalog, JEDEC_QUICK_REFERENCES), jedecFamilyLabels);
      nasaCatalog = Array.isArray(window.NASA_STANDARDS_CATALOG) ? window.NASA_STANDARDS_CATALOG.slice() : [];
      industryReferences = enrichIndustryReferences(Utils.buildNasaReferences(nasaCatalog).concat(STATIC_INDUSTRY_REFERENCES));
      updateSnapshotDate('DLA', DEFAULT_DLA_SNAPSHOT_DATE);
      updateSnapshotDate('JEDEC', DEFAULT_JEDEC_SNAPSHOT_DATE);
      updateSnapshotDate('NASA', DEFAULT_NASA_SNAPSHOT_DATE);
      refreshAfterCatalogChange();
      setCatalogUpdateStatus('Built-in DLA, JEDEC, and NASA catalogs restored. Personal links and favorites were kept.', false);
      showToast('Built-in catalogs restored.');
    }).catch(function () {
      setCatalogUpdateStatus('Saved catalog overrides could not be removed from browser storage.', true);
    });
  }

  /* -------------------- Tabs & Lazy Initialization -------------------- */

  var toolsSyncInitialized = false;

  function ensureTabInitialized(tabId) {
    if (tabInitPromises[tabId]) return tabInitPromises[tabId];
    if (initializedTabs[tabId]) return Promise.resolve();
    initializedTabs[tabId] = true;

    if (tabId === 'tab-standards') {
      renderIpcLibrary();
      tabInitPromises[tabId] = Promise.resolve();
      return tabInitPromises[tabId];
    } else if (tabId === 'tab-jedec') {
      populateJedecFamilyFilters();
      renderJedecLibrary();
      tabInitPromises[tabId] = Promise.resolve();
      return tabInitPromises[tabId];
    } else if (DOMAIN_TAB_CONFIG[tabId]) {
      if (tabId === 'tab-nasa') updateIndustryCatalogNote();
      populateDomainCategories(tabId);
      renderDomainReferences(tabId);
      tabInitPromises[tabId] = Promise.resolve();
      return tabInitPromises[tabId];
    } else if (tabId === 'tab-dla') {
      if (documents.length) {
        document.getElementById('searchHelp').textContent =
          'Search all ' + documents.length.toLocaleString() + ' indexed documents by number, description, FSC, revision, or file name.';
        populateTypeFilter();
        populateFscFilter();
      }
      renderDlaTable();
      tabInitPromises[tabId] = Promise.resolve();
      return tabInitPromises[tabId];
    } else if (tabId === 'tab-methods') {
      populateTestMethodFilters();
      renderTestMethodPartLinks();
      renderTestMethods();
      tabInitPromises[tabId] = Promise.resolve();
      return tabInitPromises[tabId];
    } else if (tabId === 'tab-search') {
      renderGlobalSearchFreshness();
      renderGlobalSearch();
      tabInitPromises[tabId] = Promise.resolve();
      return tabInitPromises[tabId];
    } else if (tabId === 'tab-guides') {
      populateGuideFilters();
      activateGuideSection(activeGuideSection, false);
      tabInitPromises[tabId] = Promise.resolve();
      return tabInitPromises[tabId];
    } else if (tabId === 'tab-links') {
      renderSavedLinks();
      tabInitPromises[tabId] = Promise.resolve();
      return tabInitPromises[tabId];
    }

    var tabEl = document.getElementById(tabId);
    var panelEl = tabEl ? document.getElementById(tabEl.getAttribute('aria-controls')) : null;

    if (tabId === 'tab-tools') {
      if (!toolsSyncInitialized) {
        toolsSyncInitialized = true;
        populateDeratingCommodities();
        renderDeratingCalculator();
        renderPsdaBatch();
        renderBomAuditor();
      }
      if (panelEl) panelEl.setAttribute('aria-busy', 'true');
      var toolsPromise = loadLazyBundle('tab-tools').then(function () {
        var mslMount = document.getElementById('mslBakeCalcMount');
        if (mslMount && window.MslBakeCalc && typeof window.MslBakeCalc.mountMslBakeCalculator === 'function') {
          window.MslBakeCalc.mountMslBakeCalculator(mslMount);
        }
        var radMount = document.getElementById('radiationTrackerMount');
        if (radMount && window.RadiationTracker && typeof window.RadiationTracker.mountRadiationTracker === 'function') {
          window.RadiationTracker.mountRadiationTracker(radMount, { idPrefix: 'rad' });
        }
        if (document.getElementById('bomInput') && document.getElementById('bomInput').value.trim()) {
          renderBomAuditor();
        }
        refreshDossierPreview();
        if (panelEl) panelEl.removeAttribute('aria-busy');
      }).catch(function (err) {
        if (panelEl) panelEl.removeAttribute('aria-busy');
        initializedTabs[tabId] = false;
        delete tabInitPromises[tabId];
        showAppAlert('Could not load the ' + tabId + ' module. Check your connection or reload.');
        throw err;
      });
      tabInitPromises[tabId] = toolsPromise;
      return toolsPromise;
    }

    if (LAZY_MODULE_BUNDLES[tabId]) {
      if (panelEl) panelEl.setAttribute('aria-busy', 'true');
      var lazyPromise = loadLazyBundle(tabId).then(function () {
        if (tabId === 'tab-mlcc') {
          if (window.MlccDesigner && typeof window.MlccDesigner.initMlccDesigner === 'function') {
            window.MlccDesigner.initMlccDesigner();
          }
        } else if (tabId === 'tab-capmatrix') {
          if (window.CapDatasheet && typeof window.CapDatasheet.initCapDatasheet === 'function') {
            window.CapDatasheet.initCapDatasheet();
          }
        } else if (tabId === 'tab-resmatrix') {
          if (window.ResDatasheet && typeof window.ResDatasheet.initResDatasheet === 'function') {
            window.ResDatasheet.initResDatasheet();
          }
        } else if (tabId === 'tab-bomval') {
          if (window.BomValidator && typeof window.BomValidator.initBomValidator === 'function') {
            window.BomValidator.initBomValidator();
          }
        } else if (tabId === 'tab-precap') {
          if (window.PrecapFundamentalsUI && typeof window.PrecapFundamentalsUI.init === 'function') {
            window.PrecapFundamentalsUI.init('precapFundamentalsRoot');
          }
          if (window.PrecapInspector && typeof window.PrecapInspector.initPrecapInspector === 'function') {
            window.PrecapInspector.initPrecapInspector();
          }
        } else if (tabId === 'tab-fa') {
          if (window.FaWorkbench && typeof window.FaWorkbench.initFaWorkbench === 'function') {
            window.FaWorkbench.initFaWorkbench();
          }
        }
        if (panelEl) panelEl.removeAttribute('aria-busy');
      }).catch(function (err) {
        if (panelEl) panelEl.removeAttribute('aria-busy');
        initializedTabs[tabId] = false;
        delete tabInitPromises[tabId];
        showAppAlert('Could not load the ' + tabId + ' module. Check your connection or reload.');
        throw err;
      });
      tabInitPromises[tabId] = lazyPromise;
      return lazyPromise;
    }

    tabInitPromises[tabId] = Promise.resolve();
    return tabInitPromises[tabId];
  }

  var initializedGuideSections = {};

  function ensureGuideSectionInitialized(sectionId) {
    if (initializedGuideSections[sectionId]) return;
    initializedGuideSections[sectionId] = true;
    if (sectionId === 'cheatSheetsSection') {
      renderCheatSheet(activeCheatSheet);
    } else if (sectionId === 'screeningGuidesSection') {
      renderScreeningGuide(activeScreeningGuide);
      loadLazyBundle('upscreening-builder').then(function () {
        var uMount = document.getElementById('upscreeningBuilderMount');
        if (uMount && window.UpscreeningBuilder && typeof window.UpscreeningBuilder.mountUpscreeningBuilder === 'function') {
          window.UpscreeningBuilder.mountUpscreeningBuilder(uMount, {
            cheatSheets: Data.ENGINEERING_CHEAT_SHEETS || {},
            eeeOverlay: EEE_INST_002_OVERLAY,
            initialSpecId: activeScreeningGuide
          });
        }
      }).catch(function () {});
    } else if (sectionId === 'equivalencySection') {
      renderEquivalencyMatrix();
    } else if (sectionId === 'comparatorSection') {
      initSpecComparator();
      renderSpecComparator();
    } else if (sectionId === 'matcherSection') {
      renderTestMatcher();
    } else if (sectionId === 'dlaAuthoritySection') {
      renderDlaAuthorityGuide();
    } else if (sectionId === 'glossarySection') {
      renderGlossary();
    } else if (sectionId === 'tutorialsSection') {
      renderTutorials(activeTutorialId);
    }
  }

  function activateGuideSection(sectionId, focusTab) {
    if (!GUIDE_SECTION_HASH_NAMES[sectionId]) return;
    activeGuideSection = sectionId;
    var subtabs = document.querySelectorAll('.guides-subtab');
    Array.prototype.forEach.call(subtabs, function (btn) {
      var targetId = btn.getAttribute('data-guide-section');
      var selected = targetId === activeGuideSection;
      btn.setAttribute('aria-selected', selected ? 'true' : 'false');
      btn.tabIndex = selected ? 0 : -1;
      var panel = document.getElementById(targetId);
      if (panel) panel.hidden = !selected;
      if (selected && focusTab) btn.focus();
    });
    ensureGuideSectionInitialized(activeGuideSection);
    if (activeGuideSection === 'packagesSection') {
      renderPackageVisualizer();
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(renderPackage3dCanvas);
    }
    syncNavGroupActiveState();
    if (activeTabId === 'tab-guides') syncUrlHash();
  }

  var GUIDE_SECTION_SHORT_LABELS = {
    cheatSheetsSection: 'Cheat Sheets',
    screeningGuidesSection: 'Screening',
    equivalencySection: 'Equivalency',
    comparatorSection: 'Comparator',
    matcherSection: 'Test Matcher',
    dlaAuthoritySection: 'DLA Authority',
    glossarySection: 'Acronyms',
    tutorialsSection: 'Tutorials',
    packagesSection: '3D Packages'
  };

  function closeAllNavDropdowns(exceptDropdown) {
    var dropdowns = document.querySelectorAll('.nav-dropdown');
    Array.prototype.forEach.call(dropdowns, function (dd) {
      if (exceptDropdown && dd === exceptDropdown) return;
      var panel = dd.querySelector('.nav-dropdown-panel');
      var trigger = dd.querySelector('.nav-dropdown-trigger');
      if (panel) panel.hidden = true;
      if (trigger) trigger.setAttribute('aria-expanded', 'false');
      dd.classList.remove('is-open');
    });
    if (exceptDropdown !== 'labs') {
      var lBtn = document.getElementById('labsMenuBtn');
      var lDrop = document.getElementById('labsMenuDropdown');
      if (lDrop) lDrop.hidden = true;
      if (lBtn) lBtn.setAttribute('aria-expanded', 'false');
    }
  }

  function syncNavGroupActiveState() {
    var activeTabEl = document.getElementById(activeTabId);
    var dropdowns = document.querySelectorAll('.nav-dropdown');
    Array.prototype.forEach.call(dropdowns, function (dd) {
      var trigger = dd.querySelector('.nav-dropdown-trigger');
      var badge = dd.querySelector('.nav-group-active-badge');
      var containsActive = Boolean(activeTabEl && dd.contains(activeTabEl));
      if (trigger) trigger.classList.toggle('is-group-active', containsActive);
      if (badge) {
        if (containsActive && activeTabEl) {
          var lbl = activeTabId === 'tab-guides'
            ? (GUIDE_SECTION_SHORT_LABELS[activeGuideSection] || activeTabEl.getAttribute('data-tab-label') || 'Guides')
            : (activeTabEl.getAttribute('data-tab-label') || activeTabEl.textContent.trim());
          badge.textContent = lbl;
          badge.hidden = false;
        } else {
          badge.textContent = '';
          badge.hidden = true;
        }
      }
    });
    Array.prototype.forEach.call(document.querySelectorAll('.nav-guide-jump'), function (btn) {
      var isJumpActive = activeTabId === 'tab-guides' && btn.getAttribute('data-nav-guide-section') === activeGuideSection;
      btn.classList.toggle('is-active-jump', isJumpActive);
    });
  }

  function activatePrimaryTab(tabId, focusTab) {
    activeTabId = tabId;
    document.body.classList.toggle('is-capmatrix-wide', tabId === 'tab-capmatrix' || tabId === 'tab-resmatrix' || tabId === 'tab-bomval');
    closeAllNavDropdowns();
    primaryTabs.forEach(function (tab) {
      var selected = tab.id === tabId;
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
      tab.tabIndex = selected ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
      if (selected && focusTab) tab.focus();
    });
    syncNavGroupActiveState();
    var initPromise = ensureTabInitialized(tabId);
    if (tabId === 'tab-search' && globalSearchIndexDirty) {
      renderGlobalSearch();
    }
    syncUrlHash();
    return initPromise;
  }

  function activateIpcStage(stageId, focusTab) {
    activeIpcStage = stageId;
    var tabs = document.querySelectorAll('.ipc-stage-tab');
    Array.prototype.forEach.call(tabs, function (tab) {
      var selected = tab.getAttribute('aria-controls') === 'ipc-panel-' + stageId;
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
      tab.tabIndex = selected ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
      if (selected && focusTab) tab.focus();
    });
    syncUrlHash();
  }

  function appendRelatedStandards(container, relatedNumbers) {
    if (!relatedNumbers || !relatedNumbers.length) return;
    var related = document.createElement('div');
    related.className = 'related-standards';
    var label = document.createElement('span');
    label.textContent = 'Often used with';
    related.appendChild(label);
    relatedNumbers.forEach(function (number) {
      var link = document.createElement('button');
      link.type = 'button';
      link.className = 'related-standard-link';
      link.textContent = number;
      link.addEventListener('click', function () { openUnifiedSearch(number); });
      related.appendChild(link);
    });
    container.appendChild(related);
  }

  /* -------------------- IPC Library Tab -------------------- */

  function findSavedStandardLink(number) {
    var key = Utils.standardKey(number);
    return savedLinks.find(function (link) {
      var linkedNumber = Utils.standardKey(link.standard);
      if (linkedNumber === key) return true;
      if (linkedNumber) return false;
      return Utils.standardKey(link.title) === key;
    });
  }

  function renderIpcLibrary() {
    var tabs = document.getElementById('ipcStageTabs');
    var panels = document.getElementById('ipcStagePanels');
    tabs.replaceChildren();
    panels.replaceChildren();

    IPC_STAGES.forEach(function (stage) {
      var tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'ipc-stage-tab';
      tab.id = 'ipc-tab-' + stage.id;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', 'ipc-panel-' + stage.id);
      tab.textContent = stage.step + '  ' + stage.title;
      tab.addEventListener('click', function () { activateIpcStage(stage.id, false); });
      tab.addEventListener('keydown', function (event) {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
        event.preventDefault();
        var currentIndex = IPC_STAGES.findIndex(function (item) { return item.id === stage.id; });
        var offset = event.key === 'ArrowRight' ? 1 : -1;
        var next = IPC_STAGES[(currentIndex + offset + IPC_STAGES.length) % IPC_STAGES.length];
        activateIpcStage(next.id, true);
      });
      tabs.appendChild(tab);

      var panel = document.createElement('section');
      panel.id = 'ipc-panel-' + stage.id;
      panel.className = 'ipc-stage-panel';
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', tab.id);

      var heading = document.createElement('div');
      heading.className = 'ipc-stage-summary';
      var stageLabel = document.createElement('span');
      stageLabel.textContent = 'LIFECYCLE STEP ' + stage.step;
      var title = document.createElement('h3');
      title.textContent = stage.title;
      var intro = document.createElement('p');
      intro.textContent = stage.intro;
      heading.appendChild(stageLabel);
      heading.appendChild(title);
      heading.appendChild(intro);
      panel.appendChild(heading);

      var list = document.createElement('div');
      list.className = 'ipc-standard-grid';
      stage.standards.forEach(function (details) {
        var standard = { number: details[0], description: details[1], use: details[2] };
        var savedLink = findSavedStandardLink(standard.number);
        var entry = document.createElement('article');
        entry.className = 'ipc-standard-entry';

        var card = document.createElement('div');
        card.className = 'ipc-standard-card';
        card.setAttribute('data-standard', standard.number);

        var header = document.createElement('div');
        header.className = 'ipc-standard-header';
        var primaryTrigger = document.createElement(savedLink ? 'a' : 'button');
        primaryTrigger.className = 'ipc-standard-link';
        primaryTrigger.textContent = standard.number;
        if (savedLink) {
          primaryTrigger.href = savedLink.url;
          primaryTrigger.target = '_blank';
          primaryTrigger.rel = 'noopener noreferrer';
          primaryTrigger.title = 'Open saved direct link for ' + standard.number;
          bindRecentTracking(primaryTrigger, standard.number, savedLink.url, 'IPC');
        } else {
          primaryTrigger.type = 'button';
          primaryTrigger.title = 'Add a direct link for ' + standard.number;
          primaryTrigger.addEventListener('click', function () { openSavedLinkEditor(standard); });
        }
        header.appendChild(primaryTrigger);

        var miniActions = document.createElement('div');
        miniActions.className = 'card-mini-actions';
        var localIpcPdf = createLocalPdfButton(standard.number);
        if (localIpcPdf) miniActions.appendChild(localIpcPdf);
        miniActions.appendChild(createCopyCitationButton({
          number: standard.number,
          title: standard.description,
          url: savedLink ? savedLink.url : ''
        }));
        miniActions.appendChild(createFavoriteButton('IPC:' + standard.number, standard.number));
        header.appendChild(miniActions);
        card.appendChild(header);

        var desc = document.createElement('span');
        desc.className = 'ipc-standard-desc';
        desc.textContent = standard.description;
        card.appendChild(desc);

        var utility = document.createElement('p');
        utility.className = 'ipc-standard-use';
        utility.textContent = standard.use;
        card.appendChild(utility);

        var footer = document.createElement('div');
        footer.className = 'card-footer-actions';
        var actionEl = document.createElement(savedLink ? 'a' : 'button');
        actionEl.className = 'ipc-standard-action';
        actionEl.textContent = savedLink ? 'Open saved link ↗' : 'Add direct link +';
        if (savedLink) {
          actionEl.href = savedLink.url;
          actionEl.target = '_blank';
          actionEl.rel = 'noopener noreferrer';
          bindRecentTracking(actionEl, standard.number, savedLink.url, 'IPC');
        } else {
          actionEl.type = 'button';
          actionEl.addEventListener('click', function () { openSavedLinkEditor(standard); });
        }
        footer.appendChild(actionEl);
        card.appendChild(footer);

        entry.appendChild(card);
        appendRelatedStandards(entry, RELATED_STANDARDS[standard.number]);
        list.appendChild(entry);
      });
      panel.appendChild(list);
      panels.appendChild(panel);
    });

    activateIpcStage(activeIpcStage, false);
  }

  /* -------------------- JEDEC Tab -------------------- */

  function syncJedecFamilyChipState() {
    var selected = jedecTypeFilter.value;
    Array.prototype.forEach.call(document.querySelectorAll('.jedec-family-count'), function (button) {
      button.setAttribute('aria-pressed', button.dataset.familyId === selected ? 'true' : 'false');
    });
  }

  function populateJedecFamilyFilters() {
    var counts = document.getElementById('jedecCatalogCounts');
    var familyTotal = 0;
    var previousValue = jedecTypeFilter.value || 'all';
    jedecTypeFilter.replaceChildren();
    var defaultOption = document.createElement('option');
    defaultOption.value = 'all';
    defaultOption.textContent = 'All families';
    jedecTypeFilter.appendChild(defaultOption);
    counts.replaceChildren();

    jedecFamilies.forEach(function (family) {
      familyTotal += family.count;
      var option = document.createElement('option');
      option.value = family.id;
      option.textContent = family.id + ' — ' + family.label + ' (' + family.count.toLocaleString() + ')';
      jedecTypeFilter.appendChild(option);

      var button = document.createElement('button');
      button.className = 'jedec-family-count';
      button.type = 'button';
      button.dataset.familyId = family.id;
      button.textContent = family.id + ' · ' + family.label + ' (' + family.count.toLocaleString() + ')';
      button.setAttribute(
        'aria-label',
        'Filter by ' + family.label + ', ' + family.count +
          (family.count === 1 ? ' catalog entry' : ' catalog entries')
      );
      button.setAttribute('aria-pressed', 'false');
      button.addEventListener('click', function () {
        // Clicking an already-selected chip toggles back to all families.
        jedecTypeFilter.value = jedecTypeFilter.value === family.id ? 'all' : family.id;
        jedecTypeFilter.dispatchEvent(new Event('change'));
        jedecTypeFilter.focus();
      });
      counts.appendChild(button);
    });

    jedecTypeFilter.value = jedecFamilies.some(function (f) { return f.id === previousValue; }) ? previousValue : 'all';
    syncJedecFamilyChipState();
    document.getElementById('jedecFamilySummary').textContent =
      'Browse all ' + jedecFamilies.length + ' categories · ' + familyTotal.toLocaleString() + ' catalog listings';
  }

  function renderJedecLibrary() {
    var query = jedecSearchInput.value.trim().toLocaleLowerCase();
    var terms = query ? query.split(/\s+/).filter(Boolean) : [];
    var family = jedecTypeFilter.value;
    var statusFilter = jedecStatusFilter.value;
    var sortBy = jedecSortFilter.value;

    var matches = jedecDocuments.filter(function (doc) {
      if (family !== 'all' && doc._families.indexOf(family) === -1) return false;
      if (!Utils.matchesJedecStatus(doc.status, statusFilter)) return false;
      if (showJedecFavorites && !favorites.has(doc._favId)) return false;
      if (!terms.length) return true;
      return terms.every(function (term) { return doc._searchLower.indexOf(term) !== -1; });
    });

    if (sortBy === 'newest') {
      matches.sort(function (a, b) {
        return b._timestamp - a._timestamp || numericCollator.compare(a.number, b.number);
      });
    } else if (sortBy === 'oldest') {
      matches.sort(function (a, b) {
        var ta = a._timestamp || Number.MAX_SAFE_INTEGER;
        var tb = b._timestamp || Number.MAX_SAFE_INTEGER;
        return ta - tb || numericCollator.compare(a.number, b.number);
      });
    } else {
      matches.sort(function (a, b) {
        return numericCollator.compare(a.number, b.number);
      });
    }

    lastJedecMatches = matches;
    document.getElementById('exportJedecCsv').disabled = matches.length === 0;
    document.getElementById('copyJedecMarkdown').disabled = matches.length === 0;

    var shown = matches.slice(0, visibleJedecLimit);
    var list = document.getElementById('jedecDocumentList');
    list.replaceChildren();

    shown.forEach(function (doc) {
      var card = document.createElement('article');
      card.className = 'jedec-document-card';

      var familyLabel = document.createElement('span');
      familyLabel.className = 'jedec-family';
      familyLabel.textContent = doc._familyNames.join(' · ');

      var heading = document.createElement('h3');
      var numberLink = document.createElement('a');
      numberLink.href = doc.url;
      numberLink.target = '_blank';
      numberLink.rel = 'noopener noreferrer';
      appendHighlightedText(numberLink, doc.number, terms);
      numberLink.title = doc.direct === false
        ? 'Open the JEDEC catalog; search for ' + doc.number
        : 'Open the official JEDEC record for ' + doc.number;
      bindRecentTracking(numberLink, doc.number, doc.url, 'JEDEC');
      heading.appendChild(numberLink);

      var title = document.createElement('p');
      title.className = 'jedec-document-title';
      appendHighlightedText(title, doc.title, terms);

      var metadata = [];
      if (doc.date) metadata.push('Published ' + doc.date);
      if (doc.status) metadata.push(doc.status.replace(/^Status:\s*/i, ''));
      if (doc.comments) metadata.push(doc.comments);
      var meta = document.createElement('p');
      meta.className = 'jedec-document-meta';
      meta.textContent = metadata.join(' · ');

      var footer = document.createElement('div');
      footer.className = 'card-footer-actions';
      var openLink = document.createElement('a');
      openLink.className = 'jedec-open-link';
      openLink.href = doc.url;
      openLink.target = '_blank';
      openLink.rel = 'noopener noreferrer';
      openLink.textContent = doc.direct === false ? 'Search in official catalog ↗' : 'Open official record ↗';
      bindRecentTracking(openLink, doc.number, doc.url, 'JEDEC');

      var miniActions = document.createElement('div');
      miniActions.className = 'card-mini-actions';
      var localJedecPdf = createLocalPdfButton(doc.number);
      if (localJedecPdf) miniActions.appendChild(localJedecPdf);
      miniActions.appendChild(createCopyCitationButton({ number: doc.number, title: doc.title, url: doc.url }));
      miniActions.appendChild(createFavoriteButton(doc._favId, doc.number, function () {
        if (showJedecFavorites) renderJedecLibrary();
      }));

      footer.appendChild(openLink);
      footer.appendChild(miniActions);

      card.appendChild(familyLabel);
      card.appendChild(heading);
      card.appendChild(title);
      if (doc.use) {
        var use = document.createElement('p');
        use.className = 'jedec-document-use';
        use.textContent = doc.use;
        card.appendChild(use);
      }
      if (meta.textContent) card.appendChild(meta);
      appendRelatedStandards(card, RELATED_STANDARDS[doc.number]);
      card.appendChild(footer);
      list.appendChild(card);
    });

    document.getElementById('jedecResultCount').textContent =
      'Showing ' + shown.length.toLocaleString() + ' of ' + matches.length.toLocaleString() +
      ' matching records (' + jedecDocuments.length.toLocaleString() + ' total indexed)';
    document.getElementById('jedecEmpty').hidden = matches.length > 0;
    jedecLoadMore.hidden = shown.length >= matches.length;
    document.getElementById('jedecFavoritesToggle').setAttribute('aria-pressed', showJedecFavorites ? 'true' : 'false');
    syncUrlHash();
  }

  /* -------------------- Domain Reference Tabs (NASA & Space, Aerospace & DoD, Automotive & ESD) -------------------- */

  function populateDomainCategories(tabId) {
    var cfg = DOMAIN_TAB_CONFIG[tabId];
    if (!cfg || !cfg.categoryFilter) return;
    var previous = cfg.categoryFilter.value || 'all';
    cfg.categoryFilter.replaceChildren();
    var domainRefs = industryReferences.filter(function (ref) {
      return cfg.categories.indexOf(ref.category) !== -1;
    });
    var allOption = document.createElement('option');
    allOption.value = 'all';
    allOption.textContent = cfg.allLabel + ' (' + domainRefs.length.toLocaleString() + ')';
    cfg.categoryFilter.appendChild(allOption);

    cfg.categories.forEach(function (category) {
      var option = document.createElement('option');
      option.value = category;
      var count = domainRefs.filter(function (ref) { return ref.category === category; }).length;
      option.textContent = category + ' (' + count.toLocaleString() + ')';
      cfg.categoryFilter.appendChild(option);
    });
    cfg.categoryFilter.value = cfg.categories.indexOf(previous) !== -1 ? previous : 'all';
  }

  function renderDomainReferences(tabId) {
    var cfg = DOMAIN_TAB_CONFIG[tabId];
    if (!cfg) return;
    var query = cfg.searchInput.value.trim().toLocaleLowerCase();
    var terms = query ? query.split(/\s+/).filter(Boolean) : [];
    var category = cfg.categoryFilter.value;

    var domainRefs = industryReferences.filter(function (ref) {
      return cfg.categories.indexOf(ref.category) !== -1;
    });

    var matches = domainRefs.filter(function (ref) {
      if (category !== 'all' && ref.category !== category) return false;
      if (cfg.showFavorites && !favorites.has(ref._favId)) return false;
      if (!terms.length) return true;
      return terms.every(function (term) { return ref._searchLower.indexOf(term) !== -1; });
    });

    cfg.lastMatches = matches;
    cfg.exportCsvBtn.disabled = matches.length === 0;
    cfg.copyMdBtn.disabled = matches.length === 0;

    cfg.listEl.replaceChildren();
    matches.forEach(function (ref) {
      var card = document.createElement('article');
      card.className = 'industry-reference-card';

      var badges = document.createElement('div');
      badges.className = 'industry-reference-badges';
      var categoryBadge = document.createElement('span');
      categoryBadge.className = 'industry-reference-category';
      categoryBadge.textContent = ref.category;
      badges.appendChild(categoryBadge);
      var kindBadge = document.createElement('span');
      kindBadge.className = 'industry-reference-kind';
      kindBadge.textContent = ref.kind;
      badges.appendChild(kindBadge);
      card.appendChild(badges);

      var heading = document.createElement('h3');
      var link = document.createElement('a');
      link.href = ref.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      appendHighlightedText(link, ref.number, terms);
      bindRecentTracking(link, ref.number, ref.url, ref.publisher);
      heading.appendChild(link);
      card.appendChild(heading);

      var title = document.createElement('p');
      title.className = 'industry-reference-title';
      appendHighlightedText(title, ref.title, terms);
      card.appendChild(title);

      var summary = document.createElement('p');
      summary.className = 'industry-reference-summary';
      summary.textContent = ref.summary;
      card.appendChild(summary);

      var metadata = document.createElement('p');
      metadata.className = 'industry-reference-meta';
      metadata.textContent = ref.publisher + ' · ' + ref.revision;
      card.appendChild(metadata);

      appendRelatedStandards(card, RELATED_STANDARDS[ref.number]);

      var footer = document.createElement('div');
      footer.className = 'card-footer-actions';
      var openLink = document.createElement('a');
      openLink.className = 'industry-reference-open';
      openLink.href = ref.url;
      openLink.target = '_blank';
      openLink.rel = 'noopener noreferrer';
      openLink.textContent = 'Open official source ↗';
      bindRecentTracking(openLink, ref.number, ref.url, ref.publisher);

      var miniActions = document.createElement('div');
      miniActions.className = 'card-mini-actions';
      var localIndPdf = createLocalPdfButton(ref.number);
      if (localIndPdf) miniActions.appendChild(localIndPdf);
      miniActions.appendChild(createCopyCitationButton({ number: ref.number, title: ref.title, url: ref.url }));
      miniActions.appendChild(createFavoriteButton(ref._favId, ref.number, function () {
        if (cfg.showFavorites) renderDomainReferences(tabId);
      }));

      footer.appendChild(openLink);
      footer.appendChild(miniActions);
      card.appendChild(footer);
      cfg.listEl.appendChild(card);
    });

    cfg.countEl.textContent = 'Showing ' + matches.length.toLocaleString() + ' of ' + domainRefs.length.toLocaleString() +
      ' references' + (cfg.showNasaNote ? (' · NASA index: ' + nasaCatalog.length.toLocaleString() + ' entries captured ' + NASA_SNAPSHOT_DATE) : '');
    cfg.emptyEl.hidden = matches.length > 0;
    cfg.favToggle.setAttribute('aria-pressed', cfg.showFavorites ? 'true' : 'false');
    syncUrlHash();
  }

  /* -------------------- Unified Search All Tab (delegated to FinderSearchUi) -------------------- */

  function buildUnifiedSearchIndex() { return searchCtrl ? searchCtrl.buildUnifiedSearchIndex() : []; }
  function ensureGlobalSearchIndex() { return searchCtrl ? searchCtrl.ensureGlobalSearchIndex() : []; }
  function searchUnifiedRecords(query, source, favoritesOnly) { return searchCtrl ? searchCtrl.searchUnifiedRecords(query, source, favoritesOnly) : { matches: [], terms: [], isFuzzyFallback: false }; }
  function renderGlobalSearchFreshness() { return searchCtrl && searchCtrl.renderGlobalSearchFreshness(); }
  function renderGlobalSearch() { return searchCtrl && searchCtrl.renderGlobalSearch(); }
  function openUnifiedSearch(query) { return searchCtrl && searchCtrl.openUnifiedSearch(query); }

  /* -------------------- DLA Documents Tab -------------------- */

  function makeCell(text, className) {
    var cell = document.createElement('td');
    if (className) cell.className = className;
    cell.textContent = text || '—';
    return cell;
  }

  function makeSvg(pathData) {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('aria-hidden', 'true');
    var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', pathData);
    svg.appendChild(path);
    return svg;
  }

  function populateTypeFilter() {
    var previous = typeFilter.value || 'all';
    typeFilter.replaceChildren();
    var allTypes = document.createElement('option');
    allTypes.value = 'all';
    allTypes.textContent = 'All catalog categories';
    typeFilter.appendChild(allTypes);
    var counts = new Map();
    documents.forEach(function (doc) {
      var type = counts.get(doc.type) || { label: doc.typeLabel || doc.type, count: 0 };
      type.count++;
      counts.set(doc.type, type);
    });
    Array.from(counts.entries()).sort(function (a, b) {
      return baseCollator.compare(a[1].label, b[1].label);
    }).forEach(function (entry) {
      var option = document.createElement('option');
      option.value = entry[0];
      option.textContent = entry[1].label + ' (' + entry[1].count.toLocaleString() + ')';
      typeFilter.appendChild(option);
    });
    typeFilter.value = counts.has(previous) ? previous : 'all';
  }

  function populateFscFilter() {
    var previous = fscFilter.value || 'all';
    fscFilter.replaceChildren();
    var allClasses = document.createElement('option');
    allClasses.value = 'all';
    allClasses.textContent = 'All FSCs';
    fscFilter.appendChild(allClasses);
    var classes = new Set();
    documents.forEach(function (doc) {
      if (doc.fsc) classes.add(doc.fsc);
    });
    Array.from(classes).sort(function (a, b) {
      return numericCollator.compare(a, b);
    }).forEach(function (fsc) {
      var option = document.createElement('option');
      option.value = fsc;
      option.textContent = fsc;
      fscFilter.appendChild(option);
    });
    fscFilter.value = classes.has(previous) ? previous : 'all';
  }

  function getFilteredDlaDocuments() {
    var query = searchInput.value.trim().toLocaleLowerCase();
    var terms = query ? query.split(/\s+/).filter(Boolean) : [];
    var selectedType = typeFilter.value;
    var selectedFsc = fscFilter.value;

    var filtered = documents.filter(function (doc) {
      if (selectedType !== 'all' && doc.type !== selectedType) return false;
      if (selectedFsc !== 'all' && doc.fsc !== selectedFsc) return false;
      if (showDlaFavorites && !favorites.has(doc._favId)) return false;
      if (!terms.length) return true;
      return terms.every(function (term) { return doc._searchLower.indexOf(term) !== -1; });
    });

    if (sortFilter.value === 'description') {
      filtered.sort(function (a, b) {
        return baseCollator.compare(a.description, b.description);
      });
    } else if (sortFilter.value === 'updated') {
      filtered.sort(function (a, b) {
        return b._timestamp - a._timestamp || numericCollator.compare(a.number, b.number);
      });
    } else {
      filtered.sort(function (a, b) {
        return numericCollator.compare(a.number, b.number) || baseCollator.compare(a.type, b.type);
      });
    }
    return { filtered: filtered, terms: terms };
  }

  function createDlaRow(doc, terms) {
    var row = document.createElement('tr');
    var docCell = document.createElement('td');
    docCell.className = 'document-cell';

    var numberLink = document.createElement('a');
    numberLink.className = 'document-number';
    numberLink.href = doc.url;
    numberLink.target = '_blank';
    numberLink.rel = 'noopener noreferrer';
    appendHighlightedText(numberLink, doc.number, terms);
    numberLink.title = doc.linkType === 'pdf'
      ? 'Open ' + doc.number + ' PDF on the DLA website'
      : 'Open the DLA document page for ' + doc.number;
    bindRecentTracking(numberLink, doc.number, doc.url, 'DLA');

    var description = document.createElement('div');
    description.className = 'document-description';
    appendHighlightedText(description, doc.description || 'Description not provided', terms);

    var type = document.createElement('span');
    type.className = 'type-chip ' + (doc.type === 'SMD' ? 'smd' : doc.type === 'Drawing' ? 'drawing' : 'standard');
    type.textContent = doc.typeShort || doc.typeLabel || doc.type;

    docCell.appendChild(numberLink);
    docCell.appendChild(description);
    docCell.appendChild(type);
    row.appendChild(docCell);
    row.appendChild(makeCell(doc.fsc));
    row.appendChild(makeCell(doc.revision));
    row.appendChild(makeCell(doc.date || '—'));
    row.appendChild(makeCell(doc.size));

    var actionCell = document.createElement('td');
    var actions = document.createElement('div');
    actions.className = 'row-actions';

    var documentLink = document.createElement('a');
    documentLink.className = 'open-pdf';
    documentLink.href = doc.url;
    documentLink.target = '_blank';
    documentLink.rel = 'noopener noreferrer';
    documentLink.title = doc.linkType === 'pdf' ? 'Open PDF' : 'Open the DLA page with available documents';
    documentLink.appendChild(makeSvg('M11 2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6M11 2v5h5M11 2l5 5m-8 7h6'));
    var documentLabel = document.createElement('span');
    documentLabel.textContent = doc.linkType === 'pdf' ? 'Open PDF' : 'View docs';
    documentLink.appendChild(documentLabel);
    bindRecentTracking(documentLink, doc.number, doc.url, 'DLA');

    actions.appendChild(documentLink);
    var localDlaPdf = createLocalPdfButton(doc.number);
    if (localDlaPdf) actions.appendChild(localDlaPdf);
    actions.appendChild(createCopyCitationButton({
      number: doc.number,
      revision: doc.revision,
      title: doc.description,
      url: doc.url
    }));
    actions.appendChild(createFavoriteButton(doc._favId, doc.number, function () {
      // Only re-render the table if currently filtered to favorites; otherwise update button in-place!
      if (showDlaFavorites) renderDlaTable();
    }));

    actionCell.appendChild(actions);
    row.appendChild(actionCell);
    return row;
  }

  function renderDlaTable() {
    var result = getFilteredDlaDocuments();
    var filtered = result.filtered;
    var terms = result.terms;
    var shown = filtered.slice(0, visibleLimit);
    resultsBody.replaceChildren();
    var fragment = document.createDocumentFragment();
    shown.forEach(function (doc) { fragment.appendChild(createDlaRow(doc, terms)); });
    resultsBody.appendChild(fragment);

    resultCount.textContent = '(' + filtered.length.toLocaleString() + ')';
    shownCount.textContent = filtered.length
      ? 'Showing ' + shown.length.toLocaleString() + ' of ' + filtered.length.toLocaleString() + ' documents'
      : '';
    loadMore.hidden = shown.length >= filtered.length;
    emptyState.hidden = filtered.length > 0;
    document.getElementById('exportButton').disabled = filtered.length === 0;
    document.getElementById('copyDlaMarkdown').disabled = filtered.length === 0;
    document.getElementById('clearSearch').hidden = searchInput.value.length === 0;
    document.getElementById('favoritesToggle').setAttribute('aria-pressed', showDlaFavorites ? 'true' : 'false');

    if (!documents.length) {
      statusMessage.textContent = 'The catalog index did not load. Reopen this page with its companion DLA MilSpec Finder_files folder in the same location.';
      return;
    }
    if (showDlaFavorites && !countFavoritesForSource('DLA')) {
      statusMessage.textContent = 'No DLA favorites saved yet. Select the star beside a document to add it here.';
    } else if (statusMessage.textContent.indexOf('Browser storage is unavailable') !== 0) {
      statusMessage.textContent = '';
    }
    syncUrlHash();
  }

  function exportDlaCsvResults() {
    var filtered = getFilteredDlaDocuments().filtered;
    var headings = ['Document type', 'Document number', 'Description', 'FSC', 'Revision', 'Date', 'File name', 'File size', 'DLA PDF'];
    var rows = filtered.map(function (doc) {
      return [doc.type, doc.number, doc.description, doc.fsc, doc.revision, doc.date, doc.file, doc.size, doc.url];
    });
    Storage.downloadFile('dla-milspec-search-results.csv', Utils.buildCsv(headings, rows), 'text/csv;charset=utf-8');
    showToast('Exported ' + filtered.length.toLocaleString() + ' DLA results to CSV.');
  }

  function copyDlaMarkdownResults() {
    var filtered = getFilteredDlaDocuments().filtered.slice(0, 200);
    var headings = ['Document', 'Description', 'FSC', 'Rev', 'Date', 'Link'];
    var rows = filtered.map(function (doc) {
      return [doc.number, doc.description || '', doc.fsc || '', doc.revision || '', doc.date || '', doc.url];
    });
    Storage.copyToClipboard(Utils.buildMarkdownTable(headings, rows)).then(function () {
      showToast('Copied Markdown table (' + filtered.length.toLocaleString() + ' DLA rows).');
    }).catch(function () {
      showToast('Could not copy Markdown table in this browser.');
    });
  }

  function resetDlaFilters() {
    searchInput.value = '';
    typeFilter.value = 'all';
    fscFilter.value = 'all';
    sortFilter.value = 'number';
    showDlaFavorites = false;
    visibleLimit = PAGE_SIZE;
    renderDlaTable();
    searchInput.focus();
  }

  /* -------------------- Personal Saved Links & Workspace Backup (delegated to FinderSavedUi) -------------------- */

  function setSavedLinksStatus(message, isError) { return savedCtrl && savedCtrl.setSavedLinksStatus(message, isError); }
  function resetSavedLinkFormState() { return savedCtrl && savedCtrl.resetSavedLinkFormState(); }
  function openSavedLinkEditor(standard) { return savedCtrl && savedCtrl.openSavedLinkEditor(standard); }
  function loadSavedLinks() { return savedCtrl && savedCtrl.loadSavedLinks(); }
  function persistSavedLinks() { return savedCtrl ? savedCtrl.persistSavedLinks() : false; }
  function startSavedLinkEdit(item) { return savedCtrl && savedCtrl.startSavedLinkEdit(item); }
  function cancelSavedLinkEdit() { return savedCtrl && savedCtrl.cancelSavedLinkEdit(); }
  function renderSavedLinks() { return savedCtrl && savedCtrl.renderSavedLinks(); }
  function addSavedLink(event) { return savedCtrl && savedCtrl.addSavedLink(event); }
  function exportSavedLinks() { return savedCtrl && savedCtrl.exportSavedLinks(); }
  function importSavedLinks(event) { return savedCtrl && savedCtrl.importSavedLinks(event); }
  function buildWorkspacePayload() { return savedCtrl ? savedCtrl.buildWorkspacePayload() : {}; }
  function applyWorkspaceImportData(rawPayload) { return savedCtrl ? savedCtrl.applyWorkspaceImportData(rawPayload) : ''; }
  function exportWorkspaceBackup() { return savedCtrl && savedCtrl.exportWorkspaceBackup(); }
  function importWorkspaceBackup(event) { return savedCtrl && savedCtrl.importWorkspaceBackup(event); }
  function syncWorkspaceToLinkedFile() { return savedCtrl && savedCtrl.syncWorkspaceToLinkedFile(); }
  function loadWorkspaceFromLinkedFile() { return savedCtrl && savedCtrl.loadWorkspaceFromLinkedFile(); }

  /* -------------------- Per-Tab CSV & Markdown Exports -------------------- */

  function exportGlobalCsv() { return searchCtrl && searchCtrl.exportGlobalCsv(); }
  function copyGlobalMarkdown() { return searchCtrl && searchCtrl.copyGlobalMarkdown(); }

  function exportJedecCsv() {
    if (!lastJedecMatches.length) return;
    var headers = ['Families', 'Number', 'Title', 'Published', 'Status', 'Comments', 'URL'];
    var rows = lastJedecMatches.map(function (d) {
      return [d._families.join('; '), d.number, d.title, d.date || '', d.status || '', d.comments || '', d.url];
    });
    Storage.downloadFile('jedec-standards-results.csv', Utils.buildCsv(headers, rows), 'text/csv;charset=utf-8');
    showToast('Exported ' + lastJedecMatches.length.toLocaleString() + ' JEDEC records to CSV.');
  }

  function copyJedecMarkdown() {
    if (!lastJedecMatches.length) return;
    var subset = lastJedecMatches.slice(0, 200);
    var headers = ['Family', 'Number', 'Title', 'Published', 'Status', 'Link'];
    var rows = subset.map(function (d) {
      return [d._families.join(', '), d.number, d.title, d.date || '', d.status || 'Active', d.url];
    });
    Storage.copyToClipboard(Utils.buildMarkdownTable(headers, rows)).then(function () {
      showToast('Copied Markdown table (' + subset.length.toLocaleString() + ' JEDEC rows).');
    }).catch(function () { showToast('Could not copy Markdown table.'); });
  }

  function exportDomainCsv(tabId) {
    var cfg = DOMAIN_TAB_CONFIG[tabId];
    if (!cfg || !cfg.lastMatches.length) return;
    var headers = ['Category', 'Kind', 'Number', 'Title', 'Publisher', 'Revision', 'URL'];
    var rows = cfg.lastMatches.map(function (r) {
      return [r.category, r.kind, r.number, r.title, r.publisher, r.revision, r.url];
    });
    Storage.downloadFile(cfg.csvFilename, Utils.buildCsv(headers, rows), 'text/csv;charset=utf-8');
    showToast('Exported ' + cfg.lastMatches.length.toLocaleString() + ' references to CSV.');
  }

  function copyDomainMarkdown(tabId) {
    var cfg = DOMAIN_TAB_CONFIG[tabId];
    if (!cfg || !cfg.lastMatches.length) return;
    var subset = cfg.lastMatches.slice(0, 200);
    var headers = ['Category', 'Number', 'Title', 'Publisher', 'Link'];
    var rows = subset.map(function (r) {
      return [r.category, r.number, r.title, r.publisher, r.url];
    });
    Storage.copyToClipboard(Utils.buildMarkdownTable(headers, rows)).then(function () {
      showToast('Copied Markdown table (' + subset.length.toLocaleString() + ' references).');
    }).catch(function () { showToast('Could not copy Markdown table.'); });
  }

  function exportSavedLinksCsv() { return savedCtrl && savedCtrl.exportSavedLinksCsv(); }
  function copySavedLinksMarkdown() { return savedCtrl && savedCtrl.copySavedLinksMarkdown(); }

  /* -------------------- Modular UI Controllers (Packages 3D, Tools, Guides) -------------------- */

  var appendCell = function (tr, text, bold) {
    return guidesCtrl ? guidesCtrl.appendCell(tr, text, bold) : (function () {
      var td = document.createElement('td');
      if (bold) { var s = document.createElement('strong'); s.textContent = text; td.appendChild(s); }
      else { td.textContent = text; }
      tr.appendChild(td);
    }());
  };

  var guidesCtrl = (window.FinderGuidesUi && typeof window.FinderGuidesUi.createGuidesController === 'function')
    ? window.FinderGuidesUi.createGuidesController({
        Utils: Utils,
        Tools: Tools,
        Data: Data,
        relatedStandards: RELATED_STANDARDS,
        staticIndustryReferences: STATIC_INDUSTRY_REFERENCES,
        engineeringGlossary: ENGINEERING_GLOSSARY,
        failureTestMatcher: FAILURE_TEST_MATCHER,
        dlaDocumentAuthority: DLA_DOCUMENT_AUTHORITY,
        standardEquivalencyMatrix: STANDARD_EQUIVALENCY_MATRIX,
        engineeringCheatSheets: ENGINEERING_CHEAT_SHEETS,
        eeeInst002Overlay: EEE_INST_002_OVERLAY,
        tutorialPlaybooks: TUTORIAL_PLAYBOOKS,
        specComparisonProfiles: SPEC_COMPARISON_PROFILES,
        specComparisonPresets: SPEC_COMPARISON_PRESETS,
        baseCollator: baseCollator,
        getActiveTabId: function () { return activeTabId; },
        getActiveGuideSection: function () { return activeGuideSection; },
        getActiveCheatSheet: function () { return activeCheatSheet; },
        setActiveCheatSheet: function (v) { activeCheatSheet = v; },
        getActiveScreeningGuide: function () { return activeScreeningGuide; },
        setActiveScreeningGuide: function (v) { activeScreeningGuide = v; },
        getActiveTutorialId: function () { return activeTutorialId; },
        setActiveTutorialId: function (v) { activeTutorialId = v; },
        resetTestMethodsLimit: function () { visibleTestMethodsLimit = TEST_METHOD_PAGE_SIZE; },
        syncUrlHash: function () { return syncUrlHash(); },
        activatePrimaryTab: function (id, focus) { return activatePrimaryTab(id, focus); },
        activateGuideSection: function (id, focus) { return activateGuideSection(id, focus); },
        appendHighlightedText: function (p, t, terms) { return appendHighlightedText(p, t, terms); },
        appendRelatedStandards: function (el, list) { return appendRelatedStandards(el, list); },
        copyTextToClipboard: function (text, msg) { return copyTextToClipboard(text, msg); },
        copyTextWithToast: function (text, msg) { return copyTextWithToast(text, msg); },
        downloadTextFile: function (name, content, mime) { return downloadTextFile(name, content, mime); },
        showToast: function (msg, tone) { return showToast(msg, tone); },
        openUnifiedSearch: function (q) { return openUnifiedSearch(q); },
        openInGlobalSearch: function (q) { return openInGlobalSearch(q); },
        renderDlaTable: function () { return renderDlaTable(); },
        populateTestMethodPartFilter: function (std) { return populateTestMethodPartFilter(std); },
        renderTestMethods: function () { return renderTestMethods(); },
        renderPartDecoder: function () { return renderPartDecoder(); },
        renderDeratingCalculator: function () { return renderDeratingCalculator(); },
        loadLazyBundle: loadLazyBundle,
        documents: documents,
        browseDlaByType: function (docType) {
          activatePrimaryTab('tab-dla', false);
          searchInput.value = '';
          fscFilter.value = 'all';
          showDlaFavorites = false;
          typeFilter.value = docType;
          visibleLimit = PAGE_SIZE;
          renderDlaTable();
          searchInput.focus();
        }
      })
    : null;

  var packages3dCtrl = (window.FinderPackages3d && typeof window.FinderPackages3d.createPackages3dController === 'function')
    ? window.FinderPackages3d.createPackages3dController({
        models: DLA_PACKAGE_MODELS,
        presets: DLA_PACKAGE_PRESETS,
        debounce: Utils.debounce,
        appendCell: function (tr, text, bold) { return appendCell(tr, text, bold); },
        createStandardChipButton: function (std) { return createStandardChipButton(std); },
        isVisible: function () { return activeTabId === 'tab-guides' && activeGuideSection === 'packagesSection'; }
      })
    : null;

  var searchCtrl = (window.FinderSearchUi && typeof window.FinderSearchUi.createSearchController === 'function')
    ? window.FinderSearchUi.createSearchController({
        Utils: Utils,
        Tools: Tools,
        Storage: Storage,
        Data: Data,
        PAGE_SIZE: PAGE_SIZE,
        SEARCH_SYNONYMS: SEARCH_SYNONYMS,
        RELATED_STANDARDS: RELATED_STANDARDS,
        IPC_STAGES: IPC_STAGES,
        ENGINEERING_GLOSSARY: ENGINEERING_GLOSSARY,
        MIL_TEST_METHODS: MIL_TEST_METHODS,
        DOMAIN_TAB_CONFIG: DOMAIN_TAB_CONFIG,
        getDocuments: function () { return documents; },
        getJedecDocuments: function () { return jedecDocuments; },
        getNasaCatalog: function () { return nasaCatalog; },
        getIndustryReferences: function () { return industryReferences; },
        getSavedLinks: function () { return savedLinks; },
        getQuickBookmarks: function () { return quickBookmarks; },
        getRecentDocs: function () { return recentDocs; },
        getFavorites: function () { return favorites; },
        getSnapshotDates: function () { return { dla: DLA_SNAPSHOT_DATE, jedec: JEDEC_SNAPSHOT_DATE, nasa: NASA_SNAPSHOT_DATE }; },
        getGlobalSearchIndex: function () { return globalSearchIndex; },
        setGlobalSearchIndex: function (v) { globalSearchIndex = v; },
        isGlobalSearchIndexDirty: function () { return globalSearchIndexDirty; },
        setGlobalSearchIndexDirty: function (v) { globalSearchIndexDirty = v; },
        getLastGlobalMatches: function () { return lastGlobalMatches; },
        setLastGlobalMatches: function (v) { lastGlobalMatches = v; },
        getShowGlobalFavorites: function () { return showGlobalFavorites; },
        setShowGlobalFavorites: function (v) { showGlobalFavorites = v; },
        getGlobalVisibleLimit: function () { return globalVisibleLimit; },
        setGlobalVisibleLimit: function (v) { globalVisibleLimit = v; },
        getPaletteItems: function () { return paletteItems; },
        setPaletteItems: function (v) { paletteItems = v; },
        getPaletteSelectedIndex: function () { return paletteSelectedIndex; },
        setPaletteSelectedIndex: function (v) { paletteSelectedIndex = v; },
        getPaletteReturnFocus: function () { return paletteReturnFocus; },
        setPaletteReturnFocus: function (v) { paletteReturnFocus = v; },
        findSavedStandardLink: function (num) { return findSavedStandardLink(num); },
        activatePrimaryTab: function (id, focus) { return activatePrimaryTab(id, focus); },
        activateGuideSection: function (id, focus) { return activateGuideSection(id, focus); },
        renderScreeningGuide: function (id) { return renderScreeningGuide(id); },
        renderCheatSheet: function (id) { return renderCheatSheet(id); },
        renderGlossary: function () { return renderGlossary(); },
        renderTutorials: function (id) { return renderTutorials(id); },
        refreshDossierPreview: function () { return refreshDossierPreview(); },
        openSavedLinkEditor: function (std) { return openSavedLinkEditor(std); },
        createFavoriteButton: function (id, lbl, cb) { return createFavoriteButton(id, lbl, cb); },
        createCopyCitationButton: function (item) { return createCopyCitationButton(item); },
        createLocalPdfButton: function (num) { return createLocalPdfButton(num); },
        bindRecentTracking: function (el, lbl, url, cat) { return bindRecentTracking(el, lbl, url, cat); },
        recordRecentDoc: function (lbl, url, cat) { return recordRecentDoc(lbl, url, cat); },
        appendHighlightedText: function (p, t, terms) { return appendHighlightedText(p, t, terms); },
        appendRelatedStandards: function (el, list) { return appendRelatedStandards(el, list); },
        showToast: function (msg, undoCb) { return showToast(msg, undoCb); },
        syncUrlHash: function () { return syncUrlHash(); },
        linkLocalPdfFolder: function () { return linkLocalPdfFolder(); },
        toggleTheme: function () { return toggleTheme(); },
        setTheme: function (t) { return setTheme(t); },
        toggleSidebar: function () { return toggleSidebar(); },
        exportWorkspaceBackup: function () { return exportWorkspaceBackup(); },
        numericCollator: numericCollator,
        baseCollator: baseCollator
      })
    : null;

  var savedCtrl = (window.FinderSavedUi && typeof window.FinderSavedUi.createSavedController === 'function')
    ? window.FinderSavedUi.createSavedController({
        Utils: Utils,
        Storage: Storage,
        QUICK_BOOKMARKS_STORAGE_KEY: QUICK_BOOKMARKS_STORAGE_KEY,
        SAVED_LINKS_STORAGE_KEY: SAVED_LINKS_STORAGE_KEY,
        THEME_STORAGE_KEY: THEME_STORAGE_KEY,
        DOMAIN_TAB_CONFIG: DOMAIN_TAB_CONFIG,
        getQuickBookmarks: function () { return quickBookmarks; },
        setQuickBookmarks: function (v) { quickBookmarks = v; },
        getEditingQuickBookmark: function () { return editingQuickBookmark; },
        setEditingQuickBookmark: function (v) { editingQuickBookmark = v; },
        getSavedLinks: function () { return savedLinks; },
        setSavedLinks: function (v) { savedLinks = v; },
        getEditingSavedLink: function () { return editingSavedLink; },
        setEditingSavedLink: function (v) { editingSavedLink = v; },
        getLastSavedLinksMatches: function () { return lastSavedLinksMatches; },
        setLastSavedLinksMatches: function (v) { lastSavedLinksMatches = v; },
        getFavorites: function () { return favorites; },
        saveFavorites: function () { return saveFavorites(); },
        getCurrentThemePreference: function () { return currentThemePreference; },
        applyTheme: function (t) { return applyTheme(t); },
        getActiveTabId: function () { return activeTabId; },
        isTabInitialized: function (id) { return Boolean(initializedTabs[id]); },
        markGlobalSearchDirty: function () { globalSearchIndexDirty = true; },
        activatePrimaryTab: function (id, focus) { return activatePrimaryTab(id, focus); },
        renderIpcLibrary: function () { return renderIpcLibrary(); },
        renderDlaTable: function () { return renderDlaTable(); },
        renderJedecLibrary: function () { return renderJedecLibrary(); },
        renderDomainReferences: function (id) { return renderDomainReferences(id); },
        renderGlobalSearch: function () { return renderGlobalSearch(); },
        syncUrlHash: function () { return syncUrlHash(); },
        showToast: function (msg, undoCb) { return showToast(msg, undoCb); },
        createLocalPdfButton: function (num) { return createLocalPdfButton(num); },
        createCopyCitationButton: function (item) { return createCopyCitationButton(item); },
        bindRecentTracking: function (el, lbl, url, cat) { return bindRecentTracking(el, lbl, url, cat); },
        appendHighlightedText: function (p, t, terms) { return appendHighlightedText(p, t, terms); },
        baseCollator: baseCollator
      })
    : null;

  var toolsCtrl = (window.FinderToolsUi && typeof window.FinderToolsUi.createToolsController === 'function')
    ? window.FinderToolsUi.createToolsController({
        Utils: Utils,
        Tools: Tools,
        Storage: Storage,
        Data: Data,
        deratingRules: DERATING_RULES,
        milTestMethodStandards: MIL_TEST_METHOD_STANDARDS,
        milTestMethods: MIL_TEST_METHODS,
        getActiveTabId: function () { return activeTabId; },
        syncUrlHash: function () { return syncUrlHash(); },
        ensureGlobalSearchIndex: function () { return ensureGlobalSearchIndex(); },
        activatePrimaryTab: function (id, focus) { return activatePrimaryTab(id, focus); },
        activateGuideSection: function (id, focus) { return activateGuideSection(id, focus); },
        renderScreeningGuide: function (id) { return renderScreeningGuide(id); },
        setPackage3dIds: function (ids) { if (packages3dCtrl) packages3dCtrl.setSelectedIds(ids); },
        renderPackageVisualizer: function () { return renderPackageVisualizer(); },
        createLocalPdfButton: function (num) { return createLocalPdfButton(num); },
        bindRecentTracking: function (el, lbl, url, cat) { return bindRecentTracking(el, lbl, url, cat); },
        openUnifiedSearch: function (q) { return openUnifiedSearch(q); },
        openSavedLinkEditor: function (std) { return openSavedLinkEditor(std); },
        showToast: function (msg, tone) { return showToast(msg, tone); },
        copyTextToClipboard: function (text, msg) { return copyTextToClipboard(text, msg); },
        downloadTextFile: function (name, content, mime) { return downloadTextFile(name, content, mime); },
        appendCell: function (tr, text, bold) { return appendCell(tr, text, bold); },
        appendHighlightedText: function (p, t, terms) { return appendHighlightedText(p, t, terms); },
        createFavoriteButton: function (id, lbl, cb) { return createFavoriteButton(id, lbl, cb); },
        createCopyCitationButton: function (item) { return createCopyCitationButton(item); },
        isTabInitialized: function (tabId) { return Boolean(initializedTabs[tabId]); },
        renderGlobalSearch: function () { return renderGlobalSearch(); },
        refreshInitializedTabsAfterVault: function () {
          if (initializedTabs['tab-standards']) renderIpcLibrary();
          if (initializedTabs['tab-jedec']) renderJedecLibrary();
          Object.keys(DOMAIN_TAB_CONFIG).forEach(function (tabId) {
            if (initializedTabs[tabId]) renderDomainReferences(tabId);
          });
          if (initializedTabs['tab-dla']) renderDlaTable();
          if (initializedTabs['tab-search']) renderGlobalSearch();
          if (initializedTabs['tab-links']) renderSavedLinks();
        },
        getLocalPdfVault: function () { return localPdfVault; },
        setLocalPdfVault: function (v) { localPdfVault = v; },
        getLocalVaultFolderName: function () { return localVaultFolderName; },
        setLocalVaultFolderName: function (n) { localVaultFolderName = n; },
        getVisibleTestMethodsLimit: function () { return visibleTestMethodsLimit; },
        getLastTestMethodMatches: function () { return lastTestMethodMatches; },
        setLastTestMethodMatches: function (m) { lastTestMethodMatches = m; }
      })
    : null;

  function renderPartDecoder() { return toolsCtrl && toolsCtrl.renderPartDecoder(); }
  function runStandardsScanner() { return toolsCtrl && toolsCtrl.runStandardsScanner(); }
  function handleScannerFile(file) { return toolsCtrl && toolsCtrl.handleScannerFile(file); }
  function exportScannerCsv() { return toolsCtrl && toolsCtrl.exportScannerCsv(); }
  function copyScannerMarkdown() { return toolsCtrl && toolsCtrl.copyScannerMarkdown(); }
  function renderLocalVaultBrowser() { return toolsCtrl && toolsCtrl.renderLocalVaultBrowser(); }
  function refreshTabsForVaultChange() { return toolsCtrl && toolsCtrl.refreshTabsForVaultChange(); }
  function applyLocalPdfVault(folderName, entries) { return toolsCtrl && toolsCtrl.applyLocalPdfVault(folderName, entries); }
  function linkLocalPdfFolder() { return toolsCtrl && toolsCtrl.linkLocalPdfFolder(); }
  function unlinkLocalPdfFolder() { return toolsCtrl && toolsCtrl.unlinkLocalPdfFolder(); }
  function renderBomAuditor() { return toolsCtrl && toolsCtrl.renderBomAuditor(); }
  function exportBomCsv() { return toolsCtrl && toolsCtrl.exportBomCsv(); }
  function copyBomMarkdown() { return toolsCtrl && toolsCtrl.copyBomMarkdown(); }
  function populateDeratingCommodities() { return toolsCtrl && toolsCtrl.populateDeratingCommodities(); }
  function renderDeratingCalculator() { return toolsCtrl && toolsCtrl.renderDeratingCalculator(); }
  function copyDeratingMarkdown() { return toolsCtrl && toolsCtrl.copyDeratingMarkdown(); }
  function renderPsdaBatch() { return toolsCtrl && toolsCtrl.renderPsdaBatch(); }
  function loadPsdaSample() { return toolsCtrl && toolsCtrl.loadPsdaSample(); }
  function importActiveBomToPsda() { return toolsCtrl && toolsCtrl.importActiveBomToPsda(); }
  function resetPsdaDraft() { return toolsCtrl && toolsCtrl.resetPsdaDraft(); }
  function exportPsdaCsv() { return toolsCtrl && toolsCtrl.exportPsdaCsv(); }
  function copyPsdaMarkdown() { return toolsCtrl && toolsCtrl.copyPsdaMarkdown(); }
  function exportPsdaPdf() { return toolsCtrl && toolsCtrl.exportPsdaPdf(); }
  function renderTestMethodPartLinks() { return toolsCtrl && toolsCtrl.renderTestMethodPartLinks(); }
  function populateTestMethodPartFilter(selectedStandard) { return toolsCtrl && toolsCtrl.populateTestMethodPartFilter(selectedStandard); }
  function populateTestMethodFilters() { return toolsCtrl && toolsCtrl.populateTestMethodFilters(); }
  function renderTestMethods() { return toolsCtrl && toolsCtrl.renderTestMethods(); }
  function exportTestMethodsCsv() { return toolsCtrl && toolsCtrl.exportTestMethodsCsv(); }
  function copyTestMethodsMarkdown() { return toolsCtrl && toolsCtrl.copyTestMethodsMarkdown(); }

  function populateGuideFilters() { return guidesCtrl && guidesCtrl.populateGuideFilters(); }
  function renderTestMatcher() { return guidesCtrl && guidesCtrl.renderTestMatcher(); }
  function renderDlaAuthorityGuide() { return guidesCtrl && guidesCtrl.renderDlaAuthorityGuide(); }
  function renderGlossary() { return guidesCtrl && guidesCtrl.renderGlossary(); }
  function createStandardChipButton(stdNumber) { return guidesCtrl ? guidesCtrl.createStandardChipButton(stdNumber) : document.createElement('button'); }
  function renderEquivalencyMatrix() { return guidesCtrl && guidesCtrl.renderEquivalencyMatrix(); }
  function initSpecComparator() { return guidesCtrl && guidesCtrl.initSpecComparator(); }
  function renderSpecRelationshipGraph() { return guidesCtrl && guidesCtrl.renderSpecRelationshipGraph(); }
  function renderSpecComparator() { return guidesCtrl && guidesCtrl.renderSpecComparator(); }
  function copySpecComparatorMarkdown() { return guidesCtrl && guidesCtrl.copySpecComparatorMarkdown(); }
  function exportSpecComparatorCsv() { return guidesCtrl && guidesCtrl.exportSpecComparatorCsv(); }
  function renderCheatSheet(sheetId) { return guidesCtrl && guidesCtrl.renderCheatSheet(sheetId); }
  function renderScreeningGuide(specId) { return guidesCtrl && guidesCtrl.renderScreeningGuide(specId); }
  function exportScreeningChecklistCsv() { return guidesCtrl && guidesCtrl.exportScreeningChecklistCsv(); }
  function copyScreeningChecklistMarkdown() { return guidesCtrl && guidesCtrl.copyScreeningChecklistMarkdown(); }
  function openTestMethodSearch(query, std) { return guidesCtrl && guidesCtrl.openTestMethodSearch(query, std); }
  function renderTutorials(tutorialId) { return guidesCtrl && guidesCtrl.renderTutorials(tutorialId); }

  function renderPackage3dCanvas() { return packages3dCtrl && packages3dCtrl.renderPackage3dCanvas(); }
  function renderPackageVisualizer() { return packages3dCtrl && packages3dCtrl.renderPackageVisualizer(); }
  function bindPackageVisualizerEvents() { return packages3dCtrl && packages3dCtrl.bindPackageVisualizerEvents(); }


  /* -------------------- Command Palette (Ctrl+K / Cmd+K, delegated to FinderSearchUi) -------------------- */

  function updatePaletteSelection(nextIndex) { return searchCtrl && searchCtrl.updatePaletteSelection(nextIndex); }
  function executePaletteItem(item) { return searchCtrl && searchCtrl.executePaletteItem(item); }
  function renderCommandPalette() { return searchCtrl && searchCtrl.renderCommandPalette(); }
  function openCommandPalette() { return searchCtrl && searchCtrl.openCommandPalette(); }
  function closeCommandPalette(restoreFocus) { return searchCtrl && searchCtrl.closeCommandPalette(restoreFocus); }

  /* -------------------- Event Listeners -------------------- */

  document.getElementById('openCommandPalette').addEventListener('click', openCommandPalette);
  document.getElementById('closeCommandPalette').addEventListener('click', function () { closeCommandPalette(true); });
  document.getElementById('commandPalette').addEventListener('click', function (event) {
    if (event.target === event.currentTarget) closeCommandPalette(true);
  });
  document.getElementById('commandPaletteInput').addEventListener('input', Utils.debounce(renderCommandPalette, 80));
  document.getElementById('commandPaletteInput').addEventListener('keydown', function (event) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      updatePaletteSelection(paletteSelectedIndex + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      updatePaletteSelection(paletteSelectedIndex - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      executePaletteItem(paletteItems[paletteSelectedIndex]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeCommandPalette(true);
    }
  });

  document.getElementById('toggleSidebar').addEventListener('click', toggleSidebar);
  document.getElementById('themeToggle').addEventListener('click', toggleTheme);
  var themeSelectEl = document.getElementById('themeSelect');
  if (themeSelectEl) {
    themeSelectEl.addEventListener('change', function () {
      setTheme(themeSelectEl.value);
    });
  }
  var labsMenuBtn = document.getElementById('labsMenuBtn');
  var labsMenuDropdown = document.getElementById('labsMenuDropdown');
  if (labsMenuBtn && labsMenuDropdown) {
    function setLabsMenuOpen(open) {
      if (open) closeAllNavDropdowns('labs');
      labsMenuDropdown.hidden = !open;
      labsMenuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    labsMenuBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      setLabsMenuOpen(labsMenuDropdown.hidden);
    });
    labsMenuDropdown.addEventListener('click', function () {
      setLabsMenuOpen(false);
    });
    document.addEventListener('click', function (e) {
      if (!labsMenuDropdown.hidden && !labsMenuDropdown.contains(e.target) && e.target !== labsMenuBtn) {
        setLabsMenuOpen(false);
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !labsMenuDropdown.hidden) {
        setLabsMenuOpen(false);
        labsMenuBtn.focus();
      }
    });
  }

  var navDropdowns = Array.prototype.slice.call(document.querySelectorAll('.nav-dropdown'));
  var navTopItems = Array.prototype.slice.call(document.querySelectorAll('.nav-top-item'));

  function openNavDropdown(dd) {
    if (!dd) return;
    closeAllNavDropdowns(dd);
    var panel = dd.querySelector('.nav-dropdown-panel');
    var trigger = dd.querySelector('.nav-dropdown-trigger');
    if (panel) panel.hidden = false;
    if (trigger) trigger.setAttribute('aria-expanded', 'true');
    dd.classList.add('is-open');
  }

  function getDropdownFocusables(panel) {
    return panel ? Array.prototype.slice.call(panel.querySelectorAll('.nav-menu-item, .nav-menu-link')) : [];
  }

  navDropdowns.forEach(function (dd) {
    var trigger = dd.querySelector('.nav-dropdown-trigger');
    var panel = dd.querySelector('.nav-dropdown-panel');
    if (!trigger || !panel) return;
    var openTimer = null;
    var closeTimer = null;

    function clearTimers() {
      if (openTimer) { clearTimeout(openTimer); openTimer = null; }
      if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
    }

    trigger.addEventListener('click', function (e) {
      e.stopPropagation();
      clearTimers();
      if (panel.hidden) openNavDropdown(dd);
      else closeAllNavDropdowns();
    });

    dd.addEventListener('pointerenter', function (e) {
      if (e.pointerType !== 'mouse') return;
      if (typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 960px)').matches) return;
      clearTimeout(closeTimer);
      closeTimer = null;
      openTimer = setTimeout(function () {
        openNavDropdown(dd);
      }, 110);
    });

    dd.addEventListener('pointerleave', function (e) {
      if (e.pointerType !== 'mouse') return;
      if (typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 960px)').matches) return;
      clearTimeout(openTimer);
      openTimer = null;
      closeTimer = setTimeout(function () {
        panel.hidden = true;
        trigger.setAttribute('aria-expanded', 'false');
        dd.classList.remove('is-open');
      }, 180);
    });

    trigger.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        clearTimers();
        openNavDropdown(dd);
        var items = getDropdownFocusables(panel);
        if (items.length) items[0].focus();
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        clearTimers();
        if (panel.hidden) {
          openNavDropdown(dd);
          var list = getDropdownFocusables(panel);
          if (list.length) list[0].focus();
        } else {
          closeAllNavDropdowns();
        }
      }
    });

    panel.addEventListener('keydown', function (e) {
      var items = getDropdownFocusables(panel);
      if (!items.length) return;
      var idx = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        items[(idx + 1 + items.length) % items.length].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        items[(idx - 1 + items.length) % items.length].focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        items[0].focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        items[items.length - 1].focus();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeAllNavDropdowns();
        trigger.focus();
      }
    });
  });

  navTopItems.forEach(function (item) {
    item.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return;
      e.preventDefault();
      var idx = navTopItems.indexOf(item);
      if (e.key === 'Home') idx = 0;
      else if (e.key === 'End') idx = navTopItems.length - 1;
      else idx = (idx + (e.key === 'ArrowRight' ? 1 : -1) + navTopItems.length) % navTopItems.length;
      closeAllNavDropdowns();
      navTopItems[idx].focus();
    });
  });

  document.addEventListener('click', function (e) {
    var openPanel = document.querySelector('.nav-dropdown.is-open');
    if (openPanel && !openPanel.contains(e.target)) {
      closeAllNavDropdowns();
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      var openDropdown = document.querySelector('.nav-dropdown.is-open');
      if (openDropdown) {
        var openTrigger = openDropdown.querySelector('.nav-dropdown-trigger');
        closeAllNavDropdowns();
        if (openTrigger) openTrigger.focus();
      }
    }
  });

  Array.prototype.forEach.call(document.querySelectorAll('.nav-guide-jump'), function (btn) {
    btn.addEventListener('click', function () {
      var sectionId = btn.getAttribute('data-nav-guide-section');
      closeAllNavDropdowns();
      Promise.resolve(activatePrimaryTab('tab-guides', false)).then(function () {
        if (sectionId) activateGuideSection(sectionId, false);
      });
    });
  });

  Array.prototype.forEach.call(document.querySelectorAll('.global-search-chip'), function (chip) {
    chip.addEventListener('click', function () {
      var q = chip.getAttribute('data-global-query') || chip.textContent.trim();
      globalSearchInput.value = q;
      globalVisibleLimit = PAGE_SIZE;
      renderGlobalSearch();
      globalSearchInput.focus();
    });
  });
  var tutorialFilterEl = document.getElementById('tutorialFilterInput');
  if (tutorialFilterEl) {
    tutorialFilterEl.addEventListener('input', function () {
      renderTutorials(activeTutorialId);
    });
  }
  var screeningFilterEl = document.getElementById('screeningFilterInput');
  var screeningFilterCountEl = document.getElementById('screeningFilterCount');
  if (screeningFilterEl) {
    screeningFilterEl.addEventListener('input', function () {
      var q = screeningFilterEl.value.trim().toLowerCase();
      var tabs = document.querySelectorAll('.screening-guide-tab');
      var shown = 0;
      Array.prototype.forEach.call(tabs, function (btn) {
        var match = !q || btn.textContent.toLowerCase().indexOf(q) !== -1;
        btn.hidden = !match;
        if (match) shown += 1;
      });
      if (screeningFilterCountEl) {
        screeningFilterCountEl.textContent = q
          ? 'Showing ' + shown + ' of ' + tabs.length + ' specs'
          : tabs.length + ' specs available';
      }
    });
  }
  var scrollTopBtn = document.getElementById('scrollTopBtn');
  if (scrollTopBtn) {
    window.addEventListener('scroll', function () {
      scrollTopBtn.hidden = window.scrollY < 360;
    }, { passive: true });
    scrollTopBtn.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }
  Array.prototype.forEach.call(document.querySelectorAll('.tools-jump-chip'), function (chip) {
    chip.addEventListener('click', function () {
      var target = document.getElementById(chip.getAttribute('data-scroll-target'));
      if (target && target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
  var shortcutsModalEl = document.getElementById('shortcutsModal');
  var openShortcutsBtn = document.getElementById('openShortcutsHelp');
  var closeShortcutsBtn = document.getElementById('closeShortcutsModal');
  if (openShortcutsBtn && shortcutsModalEl) {
    openShortcutsBtn.addEventListener('click', function () {
      shortcutsModalEl.hidden = false;
      if (closeShortcutsBtn) closeShortcutsBtn.focus();
    });
  }
  if (closeShortcutsBtn && shortcutsModalEl) {
    closeShortcutsBtn.addEventListener('click', function () {
      shortcutsModalEl.hidden = true;
      if (openShortcutsBtn) openShortcutsBtn.focus();
    });
  }
  if (shortcutsModalEl) {
    shortcutsModalEl.addEventListener('click', function (event) {
      if (event.target === shortcutsModalEl) shortcutsModalEl.hidden = true;
    });
  }
  document.getElementById('dismissAppAlert').addEventListener('click', function () {
    document.getElementById('appAlertBanner').hidden = true;
  });
  document.getElementById('appToastDismiss').addEventListener('click', hideToast);
  document.getElementById('appToastUndo').addEventListener('click', function () {
    var handler = pendingUndoHandler;
    hideToast();
    if (handler) handler();
  });
  document.getElementById('clearRecentDocs').addEventListener('click', function () {
    var previous = recentDocs.slice();
    recentDocs = [];
    persistRecentDocs();
    renderRecentDocs();
    showToast('Cleared recently opened documents.', function () {
      recentDocs = previous;
      persistRecentDocs();
      renderRecentDocs();
    });
  });

  primaryTabs.forEach(function (tab) {
    tab.addEventListener('click', function () { activatePrimaryTab(tab.id, false); });
  });

  // Debounced search inputs for responsive typing over 9,000+ records
  searchInput.addEventListener('input', Utils.debounce(function () {
    visibleLimit = PAGE_SIZE;
    renderDlaTable();
  }, 120));
  globalSearchInput.addEventListener('input', Utils.debounce(function () {
    globalVisibleLimit = PAGE_SIZE;
    renderGlobalSearch();
  }, 120));
  jedecSearchInput.addEventListener('input', Utils.debounce(function () {
    visibleJedecLimit = JEDEC_PAGE_SIZE;
    renderJedecLibrary();
  }, 120));
  document.getElementById('savedLinksSearch').addEventListener('input', Utils.debounce(renderSavedLinks, 100));

  globalSourceFilter.addEventListener('change', function () {
    globalVisibleLimit = PAGE_SIZE;
    renderGlobalSearch();
  });
  document.getElementById('globalFavoritesToggle').addEventListener('click', function () {
    showGlobalFavorites = !showGlobalFavorites;
    globalVisibleLimit = PAGE_SIZE;
    renderGlobalSearch();
  });
  document.getElementById('globalSearchLoadMore').addEventListener('click', function () {
    globalVisibleLimit += PAGE_SIZE;
    renderGlobalSearch();
  });
  document.getElementById('exportGlobalCsv').addEventListener('click', exportGlobalCsv);
  document.getElementById('copyGlobalMarkdown').addEventListener('click', copyGlobalMarkdown);

  jedecTypeFilter.addEventListener('change', function () {
    visibleJedecLimit = JEDEC_PAGE_SIZE;
    syncJedecFamilyChipState();
    renderJedecLibrary();
  });
  jedecStatusFilter.addEventListener('change', function () {
    visibleJedecLimit = JEDEC_PAGE_SIZE;
    renderJedecLibrary();
  });
  jedecSortFilter.addEventListener('change', function () {
    visibleJedecLimit = JEDEC_PAGE_SIZE;
    renderJedecLibrary();
  });
  document.getElementById('jedecFavoritesToggle').addEventListener('click', function () {
    showJedecFavorites = !showJedecFavorites;
    visibleJedecLimit = JEDEC_PAGE_SIZE;
    renderJedecLibrary();
  });
  jedecLoadMore.addEventListener('click', function () {
    visibleJedecLimit += JEDEC_PAGE_SIZE;
    renderJedecLibrary();
  });
  document.getElementById('exportJedecCsv').addEventListener('click', exportJedecCsv);
  document.getElementById('copyJedecMarkdown').addEventListener('click', copyJedecMarkdown);

  Object.keys(DOMAIN_TAB_CONFIG).forEach(function (tabId) {
    var cfg = DOMAIN_TAB_CONFIG[tabId];
    cfg.searchInput.addEventListener('input', Utils.debounce(function () { renderDomainReferences(tabId); }, 100));
    cfg.categoryFilter.addEventListener('change', function () { renderDomainReferences(tabId); });
    cfg.favToggle.addEventListener('click', function () {
      cfg.showFavorites = !cfg.showFavorites;
      renderDomainReferences(tabId);
    });
    cfg.exportCsvBtn.addEventListener('click', function () { exportDomainCsv(tabId); });
    cfg.copyMdBtn.addEventListener('click', function () { copyDomainMarkdown(tabId); });
  });

  typeFilter.addEventListener('change', function () { visibleLimit = PAGE_SIZE; renderDlaTable(); });
  fscFilter.addEventListener('change', function () { visibleLimit = PAGE_SIZE; renderDlaTable(); });
  sortFilter.addEventListener('change', function () { visibleLimit = PAGE_SIZE; renderDlaTable(); });
  document.getElementById('clearSearch').addEventListener('click', function () {
    searchInput.value = '';
    visibleLimit = PAGE_SIZE;
    renderDlaTable();
    searchInput.focus();
  });
  document.getElementById('favoritesToggle').addEventListener('click', function () {
    showDlaFavorites = !showDlaFavorites;
    visibleLimit = PAGE_SIZE;
    renderDlaTable();
  });
  document.getElementById('exportButton').addEventListener('click', exportDlaCsvResults);
  document.getElementById('copyDlaMarkdown').addEventListener('click', copyDlaMarkdownResults);
  document.getElementById('resetFilters').addEventListener('click', resetDlaFilters);
  loadMore.addEventListener('click', function () {
    visibleLimit += PAGE_SIZE;
    renderDlaTable();
  });

  document.getElementById('savedLinkForm').addEventListener('submit', addSavedLink);
  document.getElementById('cancelSavedLinkEdit').addEventListener('click', cancelSavedLinkEdit);
  document.getElementById('savedLinksCollectionFilter').addEventListener('change', renderSavedLinks);
  document.getElementById('exportSavedLinks').addEventListener('click', exportSavedLinks);
  document.getElementById('exportSavedLinksCsv').addEventListener('click', exportSavedLinksCsv);
  document.getElementById('copySavedLinksMarkdown').addEventListener('click', copySavedLinksMarkdown);
  document.getElementById('importSavedLinksButton').addEventListener('click', function () {
    document.getElementById('importSavedLinksFile').click();
  });
  document.getElementById('importSavedLinksFile').addEventListener('change', importSavedLinks);

  document.getElementById('exportWorkspaceBackup').addEventListener('click', exportWorkspaceBackup);
  document.getElementById('importWorkspaceBackupButton').addEventListener('click', function () {
    document.getElementById('importWorkspaceBackupFile').click();
  });
  document.getElementById('importWorkspaceBackupFile').addEventListener('change', importWorkspaceBackup);
  document.getElementById('syncWorkspaceSaveFile').addEventListener('click', syncWorkspaceToLinkedFile);
  document.getElementById('syncWorkspaceLoadFile').addEventListener('click', loadWorkspaceFromLinkedFile);

  document.getElementById('quickBookmarkForm').addEventListener('submit', addQuickBookmark);
  document.getElementById('toggleBookmarkForm').addEventListener('click', function () {
    var form = document.getElementById('quickBookmarkForm');
    var toggle = document.getElementById('toggleBookmarkForm');
    form.hidden = !form.hidden;
    toggle.setAttribute('aria-expanded', form.hidden ? 'false' : 'true');
    toggle.textContent = form.hidden ? '＋ Add site' : 'Cancel';
    if (form.hidden) {
      resetQuickBookmarkForm();
    } else {
      document.getElementById('quickBookmarkName').focus();
    }
  });
  document.getElementById('cancelQuickBookmarkEdit').addEventListener('click', cancelQuickBookmarkEdit);
  document.getElementById('exportQuickBookmarks').addEventListener('click', exportQuickBookmarks);
  document.getElementById('importQuickBookmarksButton').addEventListener('click', function () {
    document.getElementById('importQuickBookmarksFile').click();
  });
  document.getElementById('importQuickBookmarksFile').addEventListener('change', importQuickBookmarks);

  document.getElementById('catalogUpdateForm').addEventListener('submit', previewCatalogUpdate);
  document.getElementById('catalogUpdateFile').addEventListener('change', function () {
    catalogUpdateCandidate = null;
    document.getElementById('applyCatalogUpdate').hidden = true;
    setCatalogUpdateStatus('', false);
  });
  document.getElementById('applyCatalogUpdate').addEventListener('click', applyCatalogUpdate);
  document.getElementById('exportDlaCatalog').addEventListener('click', function () { downloadCatalogSnapshot('DLA'); });
  document.getElementById('exportJedecCatalog').addEventListener('click', function () { downloadCatalogSnapshot('JEDEC'); });
  document.getElementById('exportNasaCatalog').addEventListener('click', function () { downloadCatalogSnapshot('NASA'); });
  document.getElementById('restoreBuiltinCatalogs').addEventListener('click', restoreBuiltinCatalogs);

  // Tools & Audit listeners (#1 Scanner, #2 Decoder, #3 Local PDF Vault)
  document.getElementById('decoderInput').addEventListener('input', Utils.debounce(renderPartDecoder, 90));
  Array.prototype.forEach.call(document.querySelectorAll('.decoder-example-chip'), function (chip) {
    chip.addEventListener('click', function () {
      var input = document.getElementById('decoderInput');
      input.value = chip.getAttribute('data-decode') || '';
      renderPartDecoder();
      input.focus();
    });
  });

  document.getElementById('runStandardsScan').addEventListener('click', runStandardsScanner);
  document.getElementById('exportScannerCsv').addEventListener('click', exportScannerCsv);
  document.getElementById('copyScannerMarkdown').addEventListener('click', copyScannerMarkdown);
  document.getElementById('clearScanner').addEventListener('click', function () {
    document.getElementById('scannerTextInput').value = '';
    runStandardsScanner();
    document.getElementById('scannerTextInput').focus();
  });
  document.getElementById('loadScannerSample').addEventListener('click', function () {
    document.getElementById('scannerTextInput').value = [
      'NOTES (UNLESS OTHERWISE SPECIFIED):',
      '1. FABRICATE RIGID PRINTED BOARD PER IPC-6012F CLASS 3 AND MIL-PRF-31032.',
      '2. SOLDERED ASSEMBLIES PER J-STD-001 AND INSPECT PER IPC-A-610H; CABLE HARNESSES PER IPC/WHMA-A-620.',
      '3. MICROCIRCUITS SHALL CONFORM TO MIL-PRF-38535L AND INCLUDE SMD 5962R0050101VXC AND 5962-0053601Q2A.',
      '4. MOISTURE SENSITIVE DEVICES PER J-STD-020E AND J-STD-033D; ESD CONTROLS PER ANSI/ESD S20.20-2021 AND JS-002-2025.',
      '5. SPACEFLIGHT EEE ASSURANCE PER NASA-STD-8739.10 AND WORKMANSHIP PER NASA-STD-8739.1B.',
      '6. QUALIFICATION TESTING REFERENCES JESD22-A104F.01, AEC-Q100, AND CUSTOM-SPEC-9999.'
    ].join('\n');
    runStandardsScanner();
  });
  document.getElementById('scannerBrowseFile').addEventListener('click', function () {
    document.getElementById('scannerFileInput').click();
  });
  document.getElementById('scannerFileInput').addEventListener('change', function (event) {
    var file = event.target.files && event.target.files[0];
    if (file) handleScannerFile(file);
    event.target.value = '';
  });
  (function bindScannerDropzone() {
    var zone = document.getElementById('scannerDropzone');
    zone.addEventListener('dragover', function (event) {
      event.preventDefault();
      zone.classList.add('is-dragover');
    });
    zone.addEventListener('dragleave', function () {
      zone.classList.remove('is-dragover');
    });
    zone.addEventListener('drop', function (event) {
      event.preventDefault();
      zone.classList.remove('is-dragover');
      var file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) handleScannerFile(file);
    });
  })();

  document.getElementById('linkLocalPdfFolder').addEventListener('click', linkLocalPdfFolder);
  var linkFilesBtn = document.getElementById('linkLocalPdfFiles');
  if (linkFilesBtn) {
    linkFilesBtn.addEventListener('click', function () {
      if (toolsCtrl && toolsCtrl.linkLocalPdfFiles) toolsCtrl.linkLocalPdfFiles();
    });
  }
  document.getElementById('unlinkLocalPdfFolder').addEventListener('click', unlinkLocalPdfFolder);
  document.getElementById('localPdfFolderInput').addEventListener('change', function (event) {
    var files = event.target.files;
    if (!files || !files.length) return;
    var parsed = Storage.LocalPdfVault.fromFileList(files);
    applyLocalPdfVault(parsed.folderName, parsed.entries);
    event.target.value = '';
  });
  var localFilesInput = document.getElementById('localPdfFilesInput');
  if (localFilesInput) {
    localFilesInput.addEventListener('change', function (event) {
      var files = event.target.files;
      if (!files || !files.length) return;
      var parsed = Storage.LocalPdfVault.fromFileList(files);
      applyLocalPdfVault(files.length + ' selected PDFs', parsed.entries);
      event.target.value = '';
    });
  }
  document.getElementById('localVaultSearch').addEventListener('input', Utils.debounce(renderLocalVaultBrowser, 80));
  document.getElementById('topbarVaultStatus').addEventListener('click', function () {
    activatePrimaryTab('tab-tools', false);
    document.getElementById('vaultHeading').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // Unified Active Project BOM Handoff coordinator across Pedigree Auditor, BOM Validator, Cap Consolidator & ECAD Studio
  window.MilSpecBomHandoff = {
    save: function (text, source, fileName) {
      if (!Storage || !Storage.ActiveProjectBom) return null;
      return Storage.ActiveProjectBom.save({
        text: text,
        source: source,
        fileName: fileName
      });
    },
    load: function () {
      if (!Storage || !Storage.ActiveProjectBom) return null;
      return Storage.ActiveProjectBom.load();
    },
    clear: function () {
      if (Storage && Storage.ActiveProjectBom) Storage.ActiveProjectBom.clear();
    },
    sendTo: function (target, text, source, fileName) {
      var cleanText = String(text || '').trim();
      if (!cleanText) return false;
      this.save(cleanText, source || 'finder', fileName || 'active-project-bom.csv');
      if (target === 'pedigree') {
        Promise.resolve(activatePrimaryTab('tab-tools', false)).then(function () {
          var inp = document.getElementById('bomInput');
          if (inp) {
            inp.value = cleanText;
            renderBomAuditor();
            var sec = document.getElementById('bomAuditorSection');
            if (sec && sec.scrollIntoView) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
          syncUrlHash();
        });
        return true;
      }
      if (target === 'validator') {
        Promise.resolve(activatePrimaryTab('tab-bomval', false)).then(function () {
          if (window.BomValidator && typeof window.BomValidator.loadBomText === 'function') {
            window.BomValidator.loadBomText(cleanText);
          }
          syncUrlHash();
        });
        return true;
      }
      if (target === 'capbom') {
        Promise.resolve(activatePrimaryTab('tab-capmatrix', false)).then(function () {
          if (window.CapDatasheet) {
            if (typeof window.CapDatasheet.setCapmSubtab === 'function') {
              window.CapDatasheet.setCapmSubtab('bom');
            }
            if (typeof window.CapDatasheet.applyBomTextAndRun === 'function') {
              window.CapDatasheet.applyBomTextAndRun(cleanText);
            }
          }
          syncUrlHash();
        });
        return true;
      }
      if (target === 'ecad') {
        var ecadUrl = './ecad-cross-probe/index.html#importBom=1';
        try {
          window.open(ecadUrl, '_blank', 'noopener,noreferrer');
        } catch (err) {
          window.location.href = ecadUrl;
        }
        return true;
      }
      return false;
    }
  };

  // BOM Pedigree Auditor & Spaceflight Derating Calculator listeners
  document.getElementById('bomInput').addEventListener('input', Utils.debounce(renderBomAuditor, 120));
  (function wirePedigreeBomHandoff() {
    var statusEl = document.getElementById('bomHandoffStatus');
    function bindSend(btnId, target, label) {
      var btn = document.getElementById(btnId);
      if (!btn) return;
      btn.addEventListener('click', function () {
        var inp = document.getElementById('bomInput');
        var txt = inp ? inp.value.trim() : '';
        if (!txt) {
          if (statusEl) statusEl.textContent = 'Enter or load a BOM first.';
          return;
        }
        window.MilSpecBomHandoff.sendTo(target, txt, 'pedigree', 'pedigree-bom.csv');
        if (statusEl) statusEl.textContent = 'Sent BOM \u2192 ' + label;
      });
    }
    bindSend('bomSendToValidatorBtn', 'validator', 'BOM Validator');
    bindSend('bomSendToCapBomBtn', 'capbom', 'Cap Consolidator');
    bindSend('bomSendToEcadBtn', 'ecad', 'ECAD Studio');
    var loadBtn = document.getElementById('bomLoadActiveBtn');
    if (loadBtn) {
      loadBtn.addEventListener('click', function () {
        var rec = window.MilSpecBomHandoff.load();
        if (!rec || !rec.text) {
          if (statusEl) statusEl.textContent = 'No Active Project BOM saved yet.';
          return;
        }
        var inp = document.getElementById('bomInput');
        if (inp) {
          inp.value = rec.text;
          renderBomAuditor();
        }
        if (statusEl) statusEl.textContent = 'Loaded Active BOM (' + (rec.source || 'project') + ').';
      });
    }
  })();
  document.getElementById('loadSampleBom').addEventListener('click', function () {
    document.getElementById('bomInput').value = [
      '5962R0421501VXC',
      '5962-8958101QEA',
      'JANTXV2N2222A',
      'JANS1N4148-1',
      'M55342K06B10E0R',
      'M55342H12B100DT',
      'CWR11HC226KBA',
      'D38999/26WD35PN'
    ].join('\n');
    renderBomAuditor();
  });
  document.getElementById('exportBomCsv').addEventListener('click', exportBomCsv);
  document.getElementById('copyBomMarkdown').addEventListener('click', copyBomMarkdown);
  ['bomBaselineSelect', 'bomStatusFilter'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.addEventListener('change', renderBomAuditor);
  });

  ['deratingCommodity', 'deratingLevel', 'deratingVoltage', 'deratingPower', 'deratingTemp',
    'deratingAppliedVoltage', 'deratingAppliedPower', 'deratingAppliedTemp'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', function () {
      renderDeratingCalculator();
      if (id === 'deratingLevel') renderPsdaBatch();
    });
  });
  document.getElementById('copyDeratingMarkdown').addEventListener('click', copyDeratingMarkdown);
  (function wirePsdaBatchEvents() {
    var psdaInp = document.getElementById('psdaInput');
    if (psdaInp) psdaInp.addEventListener('input', Utils.debounce(renderPsdaBatch, 90));
    var bindClick = function (id, fn) {
      var b = document.getElementById(id);
      if (b) b.addEventListener('click', fn);
    };
    bindClick('psdaLoadSampleBtn', loadPsdaSample);
    bindClick('psdaImportActiveBomBtn', importActiveBomToPsda);
    bindClick('psdaExportCsvBtn', exportPsdaCsv);
    bindClick('psdaCopyMdBtn', copyPsdaMarkdown);
    bindClick('psdaExportPdfBtn', exportPsdaPdf);
    bindClick('psdaResetDraftBtn', resetPsdaDraft);
    var upBtn = document.getElementById('psdaUploadCsvBtn');
    var fInp = document.getElementById('psdaFileInput');
    if (upBtn && fInp) {
      upBtn.addEventListener('click', function () { fInp.click(); });
      fInp.addEventListener('change', function () {
        var f = fInp.files && fInp.files[0];
        if (!f) return;
        var reader = new FileReader();
        reader.onload = function () {
          if (psdaInp) psdaInp.value = String(reader.result || '');
          renderPsdaBatch();
        };
        reader.readAsText(f);
        fInp.value = '';
      });
    }
  })();
  document.getElementById('screeningCompareSelect').addEventListener('change', function () {
    renderScreeningGuide(activeScreeningGuide);
  });
  document.getElementById('toggleEeeOverlay').addEventListener('change', function () {
    renderScreeningGuide(activeScreeningGuide);
  });
  document.getElementById('exportScreeningCsv').addEventListener('click', exportScreeningChecklistCsv);
  document.getElementById('copyScreeningMarkdown').addEventListener('click', copyScreeningChecklistMarkdown);

  // Test Methods & Reference Guides listeners
  document.getElementById('testMethodSearchInput').addEventListener('input', Utils.debounce(function () {
    visibleTestMethodsLimit = TEST_METHOD_PAGE_SIZE;
    renderTestMethods();
  }, 90));
  document.getElementById('testMethodStandardFilter').addEventListener('change', function () {
    visibleTestMethodsLimit = TEST_METHOD_PAGE_SIZE;
    populateTestMethodPartFilter(this.value);
    renderTestMethods();
  });
  document.getElementById('testMethodPartFilter').addEventListener('change', function () {
    visibleTestMethodsLimit = TEST_METHOD_PAGE_SIZE;
    renderTestMethods();
  });
  document.getElementById('testMethodsLoadMore').addEventListener('click', function () {
    visibleTestMethodsLimit += TEST_METHOD_PAGE_SIZE;
    renderTestMethods();
  });
  document.getElementById('exportTestMethodsCsv').addEventListener('click', exportTestMethodsCsv);
  document.getElementById('copyTestMethodsMarkdown').addEventListener('click', copyTestMethodsMarkdown);
  document.getElementById('openTestMethodsGuide').addEventListener('click', function () {
    activatePrimaryTab('tab-methods', false);
    document.getElementById('testMethodSearchInput').focus();
  });

  document.getElementById('equivSearchInput').addEventListener('input', Utils.debounce(renderEquivalencyMatrix, 90));
  document.getElementById('compSpecASelect').addEventListener('change', function () {
    if (guidesCtrl) guidesCtrl.setActiveGraphFocusId(this.value);
    var focusSel = document.getElementById('compGraphFocusSelect');
    if (focusSel) focusSel.value = this.value;
    renderSpecComparator();
  });
  document.getElementById('compSpecBSelect').addEventListener('change', renderSpecComparator);
  document.getElementById('compSwapBtn').addEventListener('click', function () {
    var selA = document.getElementById('compSpecASelect');
    var selB = document.getElementById('compSpecBSelect');
    var tmp = selA.value;
    selA.value = selB.value;
    selB.value = tmp;
    if (guidesCtrl) guidesCtrl.setActiveGraphFocusId(selA.value);
    var focusSel = document.getElementById('compGraphFocusSelect');
    if (focusSel) focusSel.value = selA.value;
    renderSpecComparator();
  });
  document.getElementById('compDiffOnlyToggle').addEventListener('change', renderSpecComparator);
  document.getElementById('compGraphFocusSelect').addEventListener('change', function () {
    if (guidesCtrl) guidesCtrl.setActiveGraphFocusId(this.value);
    renderSpecRelationshipGraph();
  });
  ['compLayerSpecs', 'compLayerMethods', 'compLayerNotes', 'compGraphDepth'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.addEventListener('change', renderSpecRelationshipGraph);
  });
  Array.prototype.forEach.call(document.querySelectorAll('#compPillarTabs .comp-pillar-tab'), function (btn) {
    btn.addEventListener('click', function () {
      if (guidesCtrl) guidesCtrl.setActiveCompPillar(btn.getAttribute('data-pillar') || 'all');
      Array.prototype.forEach.call(document.querySelectorAll('#compPillarTabs .comp-pillar-tab'), function (b) {
        var active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      renderSpecComparator();
    });
  });
  document.getElementById('compRowSearchInput').addEventListener('input', Utils.debounce(renderSpecComparator, 90));
  document.getElementById('compCopyMdBtn').addEventListener('click', copySpecComparatorMarkdown);
  document.getElementById('compExportCsvBtn').addEventListener('click', exportSpecComparatorCsv);
  Array.prototype.forEach.call(document.querySelectorAll('.cheat-sheet-tab[data-sheet]'), function (btn) {
    btn.addEventListener('click', function () {
      renderCheatSheet(btn.getAttribute('data-sheet'));
      if (activeTabId === 'tab-guides') syncUrlHash();
    });
  });
  Array.prototype.forEach.call(document.querySelectorAll('.screening-guide-tab[data-spec]'), function (btn) {
    btn.addEventListener('click', function () {
      renderScreeningGuide(btn.getAttribute('data-spec'));
      if (activeTabId === 'tab-guides') syncUrlHash();
    });
  });
  (function bindGuideSubtabs() {
    var subtabs = Array.prototype.slice.call(document.querySelectorAll('.guides-subtab'));
    subtabs.forEach(function (btn, index) {
      btn.addEventListener('click', function () {
        activateGuideSection(btn.getAttribute('data-guide-section'), false);
      });
      btn.addEventListener('keydown', function (event) {
        var nextIdx = -1;
        if (event.key === 'ArrowRight') nextIdx = (index + 1) % subtabs.length;
        else if (event.key === 'ArrowLeft') nextIdx = (index - 1 + subtabs.length) % subtabs.length;
        else if (event.key === 'Home') nextIdx = 0;
        else if (event.key === 'End') nextIdx = subtabs.length - 1;
        if (nextIdx !== -1) {
          event.preventDefault();
          activateGuideSection(subtabs[nextIdx].getAttribute('data-guide-section'), true);
        }
      });
    });
  })();
  document.getElementById('matcherSearchInput').addEventListener('input', Utils.debounce(renderTestMatcher, 90));
  document.getElementById('matcherCategoryFilter').addEventListener('change', renderTestMatcher);
  document.getElementById('glossarySearchInput').addEventListener('input', Utils.debounce(renderGlossary, 90));
  document.getElementById('glossaryCategoryFilter').addEventListener('change', renderGlossary);
  document.getElementById('openDlaAuthorityGuide').addEventListener('click', function () {
    activatePrimaryTab('tab-guides', false);
    activateGuideSection('dlaAuthoritySection', false);
  });

  document.addEventListener('keydown', function (event) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      var palette = document.getElementById('commandPalette');
      if (palette.hidden) openCommandPalette();
      else closeCommandPalette(true);
      return;
    }

    var paletteBackdrop = document.getElementById('commandPalette');
    if (!paletteBackdrop.hidden) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeCommandPalette(true);
      }
      return;
    }

    var activeElement = document.activeElement;
    var activeTag = activeElement ? activeElement.tagName : '';
    var isEditable = activeElement && (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT' || activeElement.isContentEditable);

    if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !isEditable) {
      event.preventDefault();
      if (activeTabId === 'tab-dla') searchInput.focus();
      else if (activeTabId === 'tab-methods') document.getElementById('testMethodSearchInput').focus();
      else if (activeTabId === 'tab-jedec') jedecSearchInput.focus();
      else if (DOMAIN_TAB_CONFIG[activeTabId]) DOMAIN_TAB_CONFIG[activeTabId].searchInput.focus();
      else if (activeTabId === 'tab-tools') document.getElementById('decoderInput').focus();
      else if (activeTabId === 'tab-guides') {
        if (activeGuideSection === 'equivalencySection') document.getElementById('equivSearchInput').focus();
        else if (activeGuideSection === 'matcherSection') document.getElementById('matcherSearchInput').focus();
        else if (activeGuideSection === 'glossarySection') document.getElementById('glossarySearchInput').focus();
        else if (activeGuideSection === 'tutorialsSection') document.getElementById('tutorialFilterInput').focus();
        else if (activeGuideSection === 'screeningGuidesSection') document.getElementById('screeningFilterInput').focus();
        else {
          var activeSub = document.querySelector('.guides-subtab[aria-selected="true"]');
          if (activeSub) activeSub.focus();
        }
      } else if (activeTabId === 'tab-links') document.getElementById('savedLinksSearch').focus();
      else {
        activatePrimaryTab('tab-search', false);
        globalSearchInput.focus();
      }
    } else if (event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey && !isEditable) {
      event.preventDefault();
      var sModal = document.getElementById('shortcutsModal');
      if (sModal) sModal.hidden = !sModal.hidden;
    } else if (event.key === 'Escape' && document.getElementById('shortcutsModal') && !document.getElementById('shortcutsModal').hidden) {
      document.getElementById('shortcutsModal').hidden = true;
    } else if (event.key === 'Escape' && activeElement === globalSearchInput) {
      globalSearchInput.value = '';
      globalVisibleLimit = PAGE_SIZE;
      renderGlobalSearch();
    } else if (event.key === 'Escape' && activeElement === searchInput) {
      searchInput.value = '';
      visibleLimit = PAGE_SIZE;
      renderDlaTable();
    } else if (event.key === 'Escape' && activeElement === jedecSearchInput) {
      jedecSearchInput.value = '';
      visibleJedecLimit = JEDEC_PAGE_SIZE;
      renderJedecLibrary();
    } else if (event.key === 'Escape' && DOMAIN_TAB_CONFIG[activeTabId] && activeElement === DOMAIN_TAB_CONFIG[activeTabId].searchInput) {
      activeElement.value = '';
      renderDomainReferences(activeTabId);
    } else if (event.key === 'Escape' && activeElement === document.getElementById('decoderInput')) {
      activeElement.value = '';
      renderPartDecoder();
    } else if (event.key === 'Escape' && activeElement === document.getElementById('testMethodSearchInput')) {
      activeElement.value = '';
      visibleTestMethodsLimit = TEST_METHOD_PAGE_SIZE;
      renderTestMethods();
    } else if (event.key === 'Escape' && activeElement === document.getElementById('equivSearchInput')) {
      activeElement.value = '';
      renderEquivalencyMatrix();
    } else if (event.key === 'Escape' && activeElement === document.getElementById('matcherSearchInput')) {
      activeElement.value = '';
      renderTestMatcher();
    } else if (event.key === 'Escape' && activeElement === document.getElementById('glossarySearchInput')) {
      activeElement.value = '';
      renderGlossary();
    } else if (event.key === 'Escape' && activeElement === document.getElementById('savedLinksSearch')) {
      activeElement.value = '';
      renderSavedLinks();
    }
  });

  window.addEventListener('hashchange', applyHashState);
  bindPackageVisualizerEvents();
  var mlccGuideBtn = document.getElementById('mlccOpenGuideBtn');
  if (mlccGuideBtn) {
    mlccGuideBtn.addEventListener('click', function () {
      var diel = (document.getElementById('mlccDielMat') || {}).value;
      var targetSpec = diel === 'C0G' ? 'prf123' : 'prf32535';
      activatePrimaryTab('tab-guides', false);
      activateGuideSection('screeningGuidesSection', false);
      renderScreeningGuide(targetSpec);
      syncUrlHash();
    });
  }
  var mlccCapMatrixBtn = document.getElementById('mlccOpenCapMatrixBtn');
  if (mlccCapMatrixBtn) {
    mlccCapMatrixBtn.addEventListener('click', function () {
      var mCase = (document.getElementById('mlccCaseSize') || {}).value;
      var mDiel = (document.getElementById('mlccDielMat') || {}).value;
      Promise.resolve(activatePrimaryTab('tab-capmatrix', false)).then(function () {
        if (window.CapDatasheet && typeof window.CapDatasheet.focusFilterFromExternal === 'function') {
          window.CapDatasheet.focusFilterFromExternal({
            caseId: mCase,
            dielectric: mDiel === 'C0G' ? 'C0G' : (mDiel === 'X7R' ? 'X7R' : 'all')
          });
        }
        syncUrlHash();
      });
    });
  }
  ['capmOpenMlccBtn', 'capmHeaderOpenMlccBtn'].forEach(function (btnId) {
    var btn = document.getElementById(btnId);
    if (!btn) return;
    btn.addEventListener('click', function () {
      var sel = (window.CapDatasheet && typeof window.CapDatasheet.getCurrentSelection === 'function')
        ? window.CapDatasheet.getCurrentSelection().builder
        : { specId: '32535', caseId: '0805', dielectric: 'E2', voltage: 50 };
      Promise.resolve(activatePrimaryTab('tab-mlcc', false)).then(function () {
        if (window.MlccDesigner && typeof window.MlccDesigner.loadFromCapSpec === 'function') {
          window.MlccDesigner.loadFromCapSpec(sel);
        }
        syncUrlHash();
      });
    });
  });
  var capmOpen3dBtn = document.getElementById('capmOpen3dPkgBtn');
  if (capmOpen3dBtn) {
    capmOpen3dBtn.addEventListener('click', function () {
      var sel = (window.CapDatasheet && typeof window.CapDatasheet.getCurrentSelection === 'function')
        ? window.CapDatasheet.getCurrentSelection().builder
        : { specId: '32535', caseId: '0805' };
      var pkgId = 'mlcc0805';
      if (sel.specId === '55365' || sel.specId === '32700') {
        var cwrMap = {
          'CWR-A': 'cwr_a', 'CWR-B': 'cwr_b', 'CWR-C': 'cwr_c', 'CWR-D': 'cwr_d',
          'CWR-E': 'cwr_b', 'CWR-F': 'cwr_c', 'CWR-G': 'cwr_c', 'CWR-H': 'cwr_h', 'CWR-X': 'cwr_h',
          '1206': 'cwr_a', '1210': 'cwr_b', '1812': 'cwr_c', '2220': 'cwr_h'
        };
        pkgId = cwrMap[sel.caseId] || 'cwr_a';
      } else {
        var mlccMap = { '0402': 'rm0402', '0603': 'rm0603', '0805': 'mlcc0805', '1206': 'mlcc1206', '1210': 'mlcc1210', '1812': 'mlcc1812', '2220': 'mlcc2220' };
        pkgId = mlccMap[sel.caseId] || 'mlcc0805';
      }
      if (packages3dCtrl) {
        packages3dCtrl.setSelectedIds(pkgId === 'rm0402' ? ['rm0402', 'mlcc0805'] : ['rm0402', pkgId]);
      }
      activatePrimaryTab('tab-guides', false);
      activateGuideSection('packagesSection', false);
      renderPackageVisualizer();
    });
  }
  var capmOpenPrecapBtn = document.getElementById('capmOpenPrecapBtn');
  if (capmOpenPrecapBtn) {
    capmOpenPrecapBtn.addEventListener('click', function () {
      Promise.resolve(activatePrimaryTab('tab-precap', false)).then(function () {
        var commCapBtn = document.querySelector('#precapCommodityNav [data-commodity="capacitor"]');
        if (commCapBtn) commCapBtn.click();
        syncUrlHash();
      });
    });
  }

  /* -------------------- #7 PDR / CDR Review Dossier & #6 Resistor Cross-Links -------------------- */

  function readDossierLocalJson(key) {
    try {
      var raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function gatherReviewDossierPayload() {
    if (!window.ReviewDossier || typeof window.ReviewDossier.collectDossierPayload !== 'function') return null;
    var capSnap = (window.CapDatasheet && typeof window.CapDatasheet.getDossierSnapshot === 'function')
      ? window.CapDatasheet.getDossierSnapshot()
      : null;
    var resSnap = (window.ResDatasheet && typeof window.ResDatasheet.getDossierSnapshot === 'function')
      ? window.ResDatasheet.getDossierSnapshot()
      : null;
    var bomSnap = (toolsCtrl && typeof toolsCtrl.getBomAuditSnapshot === 'function')
      ? toolsCtrl.getBomAuditSnapshot()
      : null;
    var derSnap = (toolsCtrl && typeof toolsCtrl.getDeratingSnapshot === 'function')
      ? toolsCtrl.getDeratingSnapshot()
      : null;
    var bomValSnap = (window.BomValidator && typeof window.BomValidator.getDossierSnapshot === 'function')
      ? window.BomValidator.getDossierSnapshot()
      : null;
    if (!bomValSnap) {
      var bDraft = readDossierLocalJson('dla_bomval_draft_v1');
      if (bDraft && typeof bDraft.text === 'string' && bDraft.text.trim()) {
        var bLines = bDraft.text.split(/\r?\n/).filter(function (l) { return l.trim(); });
        bomValSnap = { hasData: true, baseline: bDraft.baseline || 'space', summary: { totalLines: bLines.length, totalParts: bLines.length, healthScore: 'Pending', grade: '—', validCount: 0, warningCount: 0, errorCount: 0 }, topFindings: [] };
      }
    }
    var precapSnap = (window.PrecapInspector && typeof window.PrecapInspector.getDossierSnapshot === 'function')
      ? window.PrecapInspector.getDossierSnapshot()
      : null;
    if (!precapSnap) {
      var pDraft = readDossierLocalJson('dla_precap_draft_v1');
      if (pDraft && pDraft.dispositions && Object.keys(pDraft.dispositions).length) {
        var pVals = Object.keys(pDraft.dispositions).map(function (k) { return pDraft.dispositions[k]; });
        precapSnap = {
          hasData: true,
          profileId: pDraft.profileId || 'all',
          profileLabel: pDraft.profileId || 'All Profiles',
          lotId: pDraft.lotId || 'Unspecified',
          inspector: pDraft.inspector || 'Unspecified',
          summary: {
            total: pVals.length,
            pass: pVals.filter(function (v) { return v === 'pass'; }).length,
            fail: pVals.filter(function (v) { return v === 'fail'; }).length,
            na: pVals.filter(function (v) { return v === 'na'; }).length
          },
          failedItems: []
        };
      }
    }
    var faSnap = (window.FaWorkbench && typeof window.FaWorkbench.getDossierSnapshot === 'function')
      ? window.FaWorkbench.getDossierSnapshot()
      : null;
    if (!faSnap) {
      var fDraft = readDossierLocalJson('dla_fa_workbench_draft_v1');
      if (fDraft && fDraft.mrb) {
        faSnap = {
          hasData: true,
          scenarioId: fDraft.scenarioId || '',
          scenarioTitle: fDraft.scenarioId || 'FA Scenario',
          completedCount: Array.isArray(fDraft.completedIds) ? fDraft.completedIds.length : 0,
          totalSteps: 0,
          violationsCount: 0,
          mrb: fDraft.mrb,
          disposition: { disposition: 'Draft Saved', riskScore: 0, severityTone: 'marginal', affectedPct: 0 }
        };
      }
    }
    var dpaMetalSnap = (window.DpaMetalCalc && typeof window.DpaMetalCalc.getDossierSnapshot === 'function')
      ? window.DpaMetalCalc.getDossierSnapshot()
      : readDossierLocalJson('dla_dpa_metal_snapshot_v1');
    var thermalSnap = (window.ThermalCalc && typeof window.ThermalCalc.getDossierSnapshot === 'function')
      ? window.ThermalCalc.getDossierSnapshot()
      : readDossierLocalJson('dla_thermal_snapshot_v1');
    var mslSnap = (window.MslBakeCalc && typeof window.MslBakeCalc.getDossierSnapshot === 'function')
      ? window.MslBakeCalc.getDossierSnapshot()
      : readDossierLocalJson('dla_msl_bake_snapshot_v1');
    var lessonsSnap = readDossierLocalJson('dla_lessons_dossier_snapshot_v1');

    return window.ReviewDossier.collectDossierPayload({
      meta: {
        program: (document.getElementById('dossierProgramInput') || {}).value,
        gate: (document.getElementById('dossierGateSelect') || {}).value,
        author: (document.getElementById('dossierAuthorInput') || {}).value
      },
      include: {
        capTrade: Boolean((document.getElementById('dossierIncCap') || {}).checked !== false),
        pdn: Boolean((document.getElementById('dossierIncPdn') || {}).checked !== false),
        resTrade: Boolean((document.getElementById('dossierIncRes') || {}).checked !== false),
        bomAudit: Boolean((document.getElementById('dossierIncBom') || {}).checked !== false),
        derating: Boolean((document.getElementById('dossierIncDerating') || {}).checked !== false),
        bomValidator: Boolean((document.getElementById('dossierIncBomVal') || {}).checked !== false),
        precapLot: Boolean((document.getElementById('dossierIncPrecap') || {}).checked !== false),
        faMrb: Boolean((document.getElementById('dossierIncFa') || {}).checked !== false),
        dpaMetal: Boolean((document.getElementById('dossierIncDpaMetal') || {}).checked !== false),
        thermal: Boolean((document.getElementById('dossierIncThermal') || {}).checked !== false),
        mslBake: Boolean((document.getElementById('dossierIncMsl') || {}).checked !== false),
        lessonsLearned: Boolean((document.getElementById('dossierIncLessons') || {}).checked !== false)
      },
      capSnapshot: capSnap,
      resSnapshot: resSnap,
      bomSnapshot: bomSnap,
      deratingSnapshot: derSnap,
      bomValSnapshot: bomValSnap,
      precapSnapshot: precapSnap,
      faSnapshot: faSnap,
      dpaMetalSnapshot: dpaMetalSnap,
      thermalSnapshot: thermalSnap,
      mslSnapshot: mslSnap,
      lessonsSnapshot: lessonsSnap
    });
  }

  function refreshDossierPreview() {
    var sumEl = document.getElementById('dossierPreviewSummary');
    if (!sumEl) return;
    var p = gatherReviewDossierPayload();
    if (!p) return;
    sumEl.textContent = 'Ready: ' + p.includedSections.length + ' section(s) captured (' + (p.includedSections.join(', ') || 'none') + ') · Gate Status: ' + p.overallReadiness;
  }

  [
    'dossierProgramInput', 'dossierGateSelect', 'dossierAuthorInput',
    'dossierIncCap', 'dossierIncPdn', 'dossierIncRes', 'dossierIncBom', 'dossierIncDerating',
    'dossierIncBomVal', 'dossierIncPrecap', 'dossierIncFa', 'dossierIncDpaMetal', 'dossierIncThermal', 'dossierIncMsl', 'dossierIncLessons'
  ].forEach(function (id) {
    var node = document.getElementById(id);
    if (node) node.addEventListener(node.type === 'text' ? 'input' : 'change', refreshDossierPreview);
  });

  var expDossierPdfBtn = document.getElementById('exportDossierPdfBtn');
  if (expDossierPdfBtn) {
    expDossierPdfBtn.addEventListener('click', function () {
      var p = gatherReviewDossierPayload();
      if (!p || !window.ReviewDossier || !window.PdfReport) return;
      var bytes = window.ReviewDossier.buildReviewDossierPdfBytes(p, window.PdfReport);
      var blob = new Blob([bytes], { type: 'application/pdf' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = (p.meta.gate || 'PDR').toLowerCase() + '-eee-review-dossier.pdf';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      var orig = expDossierPdfBtn.textContent;
      expDossierPdfBtn.textContent = '✓ Exported PDF';
      setTimeout(function () { expDossierPdfBtn.textContent = orig; }, 1400);
    });
  }

  var expDossierMdBtn = document.getElementById('exportDossierMdBtn');
  if (expDossierMdBtn) {
    expDossierMdBtn.addEventListener('click', function () {
      var p = gatherReviewDossierPayload();
      if (!p || !window.ReviewDossier) return;
      var md = window.ReviewDossier.buildReviewDossierMarkdown(p);
      Storage.downloadFile((p.meta.gate || 'PDR').toLowerCase() + '-eee-review-dossier.md', md, 'text/markdown;charset=utf-8');
      showToast('Exported ' + p.meta.gate + ' review dossier Markdown.', 'success');
    });
  }

  var copyDossierMdBtn = document.getElementById('copyDossierMdBtn');
  if (copyDossierMdBtn) {
    copyDossierMdBtn.addEventListener('click', function () {
      var p = gatherReviewDossierPayload();
      if (!p || !window.ReviewDossier) return;
      var md = window.ReviewDossier.buildReviewDossierMarkdown(p);
      Storage.copyToClipboard(md).then(function () {
        showToast('Copied ' + p.meta.gate + ' review dossier Markdown.');
      }).catch(function () {});
      var orig = copyDossierMdBtn.textContent;
      copyDossierMdBtn.textContent = '✓ Copied MD';
      setTimeout(function () { copyDossierMdBtn.textContent = orig; }, 1400);
    });
  }

  ['capmOpenDossierBtn', 'resmOpenDossierBtn'].forEach(function (btnId) {
    var btn = document.getElementById(btnId);
    if (!btn) return;
    btn.addEventListener('click', function () {
      Promise.resolve(activatePrimaryTab('tab-tools', false)).then(function () {
        refreshDossierPreview();
        var sec = document.getElementById('reviewDossierSection');
        if (sec && sec.scrollIntoView) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        syncUrlHash();
      });
    });
  });

  var resmOpen3dBtn = document.getElementById('resmOpen3dPkgBtn');
  if (resmOpen3dBtn) {
    resmOpen3dBtn.addEventListener('click', function () {
      var sel = (window.ResDatasheet && typeof window.ResDatasheet.getCurrentSelection === 'function')
        ? window.ResDatasheet.getCurrentSelection().builder
        : { pkg3dId: 'rm0603' };
      if (packages3dCtrl) {
        packages3dCtrl.setSelectedIds(sel.pkg3dId === 'rm0402' ? ['rm0402', 'rm0603'] : ['rm0402', sel.pkg3dId]);
      }
      activatePrimaryTab('tab-guides', false);
      activateGuideSection('packagesSection', false);
      renderPackageVisualizer();
    });
  }

  var resmOpenPrecapBtn = document.getElementById('resmOpenPrecapBtn');
  if (resmOpenPrecapBtn) {
    resmOpenPrecapBtn.addEventListener('click', function () {
      Promise.resolve(activatePrimaryTab('tab-precap', false)).then(function () {
        var commResBtn = document.querySelector('#precapCommodityNav [data-commodity="resistor"]');
        if (commResBtn) commResBtn.click();
        syncUrlHash();
      });
    });
  }

  var resmDecodeBtn = document.getElementById('resmDecodeInToolsBtn');
  if (resmDecodeBtn) {
    resmDecodeBtn.addEventListener('click', function () {
      var pin = (document.getElementById('resmPinOutput') || {}).textContent || 'M55342H12T10E0T';
      activatePrimaryTab('tab-tools', false);
      var decIn = document.getElementById('decoderInput');
      if (decIn) {
        decIn.value = pin;
        renderPartDecoder();
        if (decIn.scrollIntoView) decIn.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      syncUrlHash();
    });
  }

  /* -------------------- Startup -------------------- */

  if (NASA_STANDARDS_CATALOG_SNAPSHOT) {
    var nasaUniqueNumbers = new Set(nasaCatalog.map(function (standard) { return standard.number; }));
    if (nasaUniqueNumbers.size !== nasaCatalog.length ||
      nasaCatalog.length !== NASA_STANDARDS_CATALOG_SNAPSHOT.recordCount ||
      NASA_STANDARDS_CATALOG_SNAPSHOT.format !== 'nasa-all-standards-snapshot') {
      showAppAlert('The shipped NASA snapshot appears incomplete or inconsistent. Other catalogs remain available.');
      setCatalogUpdateStatus('The NASA snapshot is incomplete or inconsistent. The remaining catalog tabs remain available.', true);
    }
  }

  if (Storage.WorkspaceFileSync.isSupported()) {
    document.getElementById('syncWorkspaceSaveFile').hidden = false;
    document.getElementById('syncWorkspaceLoadFile').hidden = false;
  }

  loadTheme();
  window.addEventListener('storage', function (e) {
    if (e && e.key === THEME_STORAGE_KEY) {
      loadTheme();
    }
  });
  loadSidebarState();
  loadFavorites();
  loadRecentDocs();
  loadQuickBookmarks();
  loadSavedLinks();

  if (!applyHashState()) {
    activatePrimaryTab('tab-search', false);
  }

  loadCatalogOverridesAsync();

  var scheduleIdlePrewarm = typeof window.requestIdleCallback === 'function'
    ? function (fn) { window.requestIdleCallback(fn, { timeout: 1500 }); }
    : function (fn) { window.setTimeout(fn, 350); };
  scheduleIdlePrewarm(function () {
    if (globalSearchIndexDirty && typeof ensureGlobalSearchIndex === 'function') {
      ensureGlobalSearchIndex();
    }
  });

  var offlineStatusEl = document.getElementById('offlineCacheStatus');
  var offlineProgressEl = document.getElementById('offlineCacheProgress');
  var precacheImagesBtn = document.getElementById('precacheImagesBtn');

  function updateOfflineCacheUi(msg) {
    if (!msg) return;
    var cachedCount = Number(msg.cachedCount) || 0;
    var totalCount = Number(msg.totalCount) || 0;
    var optionalCachedCount = Number(msg.optionalCachedCount);
    var optionalTotalCount = Number(msg.optionalTotalCount);
    var hasFull = Number.isFinite(Number(msg.fullTotalCount)) && Number(msg.fullTotalCount) > 0;
    var fullCachedCount = hasFull ? (Number(msg.fullCachedCount) || 0) : cachedCount;
    var fullTotalCount = hasFull ? Number(msg.fullTotalCount) : totalCount;
    var failedCount = Number(msg.failedCount) || 0;
    var done = Number(msg.done);
    if (!Number.isFinite(done)) done = cachedCount;

    if (msg.type === 'CACHE_STATUS') {
      if (offlineProgressEl) offlineProgressEl.hidden = true;
      if (offlineStatusEl) {
        if (fullTotalCount > 0 && fullCachedCount >= fullTotalCount) {
          offlineStatusEl.textContent = 'All ' + fullTotalCount + ' apps, workbenches & inspection plates are cached for offline use.';
        } else if (hasFull && Number.isFinite(optionalTotalCount)) {
          offlineStatusEl.textContent = fullCachedCount + ' / ' + fullTotalCount + ' offline assets cached (' + (optionalCachedCount || 0) + '/' + optionalTotalCount + ' apps & workbenches · ' + cachedCount + '/' + totalCount + ' plates).';
        } else {
          offlineStatusEl.textContent = cachedCount + ' / ' + totalCount + ' offline assets cached.';
        }
      }
      if (precacheImagesBtn) {
        if (fullTotalCount > 0 && fullCachedCount >= fullTotalCount) {
          precacheImagesBtn.disabled = true;
          precacheImagesBtn.textContent = 'Full offline suite cached';
        } else {
          precacheImagesBtn.disabled = false;
          precacheImagesBtn.textContent = 'Download full offline pack';
        }
      }
    } else if (msg.type === 'PRECACHE_IMAGES_PROGRESS') {
      if (offlineProgressEl) {
        offlineProgressEl.hidden = false;
        offlineProgressEl.max = Math.max(1, totalCount);
        offlineProgressEl.value = Math.min(offlineProgressEl.max, Math.max(0, done));
      }
      if (msg.complete) {
        if (offlineStatusEl) {
          var summary = cachedCount + ' / ' + totalCount + ' cached offline.';
          if (failedCount > 0) summary += ' (' + failedCount + ' failed — retry online.)';
          offlineStatusEl.textContent = summary;
        }
        if (precacheImagesBtn) {
          if (totalCount > 0 && cachedCount >= totalCount && failedCount === 0) {
            precacheImagesBtn.disabled = true;
            precacheImagesBtn.textContent = 'Full offline suite cached';
          } else {
            precacheImagesBtn.disabled = false;
            precacheImagesBtn.textContent = 'Retry missing assets';
          }
        }
      } else if (offlineStatusEl) {
        offlineStatusEl.textContent = 'Caching full offline pack: ' + done + ' / ' + totalCount + ' (' + cachedCount + ' saved)…';
      }
    }
  }

  if ((window.location.protocol === 'https:' || window.location.protocol === 'http:') &&
    'serviceWorker' in navigator) {
    var getActiveSw = function () {
      return navigator.serviceWorker.ready.then(function (reg) {
        return reg.active || navigator.serviceWorker.controller || null;
      }).catch(function () { return null; });
    };

    var requestSwCacheStatus = function () {
      getActiveSw().then(function (sw) {
        if (sw) sw.postMessage({ type: 'GET_CACHE_STATUS' });
      });
    };

    navigator.serviceWorker.addEventListener('message', function (event) {
      var data = event && event.data;
      if (data && (data.type === 'CACHE_STATUS' || data.type === 'PRECACHE_IMAGES_PROGRESS')) {
        updateOfflineCacheUi(data);
      }
    });

    navigator.serviceWorker.addEventListener('controllerchange', requestSwCacheStatus);

    window.__DLA_SW_REGISTERED__ = true;
    navigator.serviceWorker.register('./sw.js').then(function () {
      requestSwCacheStatus();
    }).catch(function () {
      if (offlineStatusEl) {
        offlineStatusEl.textContent = 'Service Worker offline caching is unavailable on this origin.';
      }
    });

    if (precacheImagesBtn) {
      precacheImagesBtn.addEventListener('click', function () {
        precacheImagesBtn.disabled = true;
        if (offlineStatusEl) offlineStatusEl.textContent = 'Caching apps, workbenches & inspection plates for offline use…';
        if (offlineProgressEl) {
          offlineProgressEl.hidden = false;
          offlineProgressEl.value = 0;
        }
        getActiveSw().then(function (sw) {
          if (sw) {
            sw.postMessage({ type: 'PRECACHE_OFFLINE_PACK' });
          } else {
            precacheImagesBtn.disabled = false;
            if (offlineStatusEl) offlineStatusEl.textContent = 'Service Worker is still initializing — try again in a moment.';
          }
        });
      });
    }
  } else {
    if (offlineStatusEl) {
      offlineStatusEl.textContent = 'Offline caching is available when served over HTTP/HTTPS (e.g., GitHub Pages or local server). Direct file:// mode loads local files directly.';
    }
    if (precacheImagesBtn) precacheImagesBtn.disabled = true;
    if (offlineProgressEl) offlineProgressEl.hidden = true;
  }
})();
