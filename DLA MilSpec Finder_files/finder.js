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
    'tab-precap': 'precap',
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
    precap: 'tab-precap',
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
      activatePrimaryTab(targetTab, false);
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
          document.getElementById('decoderInput').value = state.decode;
          renderPartDecoder();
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

  /* -------------------- Quick Bookmarks Sidebar -------------------- */

  function setQuickBookmarkStatus(message, isError) {
    var status = document.getElementById('quickBookmarksStatus');
    status.textContent = message;
    status.classList.toggle('is-error', Boolean(isError));
  }

  function sortQuickBookmarks(list) {
    return (list || []).slice().sort(function (a, b) {
      var byName = String(a.name || '').localeCompare(String(b.name || ''), undefined, {
        sensitivity: 'base',
        numeric: true
      });
      if (byName !== 0) return byName;
      return String(a.url || '').localeCompare(String(b.url || ''), undefined, { sensitivity: 'base' });
    });
  }

  function persistQuickBookmarks(nextBookmarks) {
    var sortedBookmarks = sortQuickBookmarks(nextBookmarks);
    try {
      window.localStorage.setItem(QUICK_BOOKMARKS_STORAGE_KEY, JSON.stringify(sortedBookmarks));
      quickBookmarks = sortedBookmarks;
      return true;
    } catch (error) {
      setQuickBookmarkStatus('Bookmarks could not be saved in this browser. Your current list was not changed.', true);
      return false;
    }
  }

  function resetQuickBookmarkForm() {
    editingQuickBookmark = null;
    document.getElementById('quickBookmarkForm').reset();
    document.getElementById('quickBookmarkSubmit').textContent = 'Save bookmark';
    document.getElementById('cancelQuickBookmarkEdit').hidden = true;
  }

  function startQuickBookmarkEdit(bookmark) {
    editingQuickBookmark = bookmark;
    var form = document.getElementById('quickBookmarkForm');
    form.hidden = false;
    document.getElementById('toggleBookmarkForm').setAttribute('aria-expanded', 'true');
    document.getElementById('toggleBookmarkForm').textContent = 'Cancel';
    document.getElementById('quickBookmarkName').value = bookmark.name;
    document.getElementById('quickBookmarkUrl').value = bookmark.url;
    document.getElementById('quickBookmarkSubmit').textContent = 'Update bookmark';
    document.getElementById('cancelQuickBookmarkEdit').hidden = false;
    setQuickBookmarkStatus('Editing "' + bookmark.name + '". Save your changes or cancel.');
    document.getElementById('quickBookmarkName').focus();
  }

  function cancelQuickBookmarkEdit() {
    resetQuickBookmarkForm();
    setQuickBookmarkStatus('Bookmark edit cancelled.');
    document.getElementById('quickBookmarkName').focus();
  }

  function renderQuickBookmarks() {
    var list = document.getElementById('quickBookmarkList');
    list.replaceChildren();
    quickBookmarks.forEach(function (bookmark) {
      var item = document.createElement('li');
      item.className = 'quick-bookmark-item';

      var link = document.createElement('a');
      link.href = bookmark.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = bookmark.name;
      link.title = bookmark.name + ' — ' + bookmark.url;

      var actions = document.createElement('div');
      actions.className = 'quick-bookmark-actions';

      var edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'quick-bookmark-action';
      edit.textContent = '✎';
      edit.title = 'Edit ' + bookmark.name;
      edit.setAttribute('aria-label', 'Edit bookmark ' + bookmark.name);
      edit.addEventListener('click', function () { startQuickBookmarkEdit(bookmark); });

      var remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'quick-bookmark-remove';
      remove.textContent = '×';
      remove.title = 'Remove ' + bookmark.name;
      remove.setAttribute('aria-label', 'Remove bookmark ' + bookmark.name);
      remove.addEventListener('click', function () {
        if (editingQuickBookmark === bookmark) resetQuickBookmarkForm();
        var nextBookmarks = quickBookmarks.filter(function (entry) { return entry !== bookmark; });
        if (persistQuickBookmarks(nextBookmarks)) {
          renderQuickBookmarks();
          setQuickBookmarkStatus('Removed "' + bookmark.name + '".');
          showToast('Removed "' + bookmark.name + '" from Quick links.', function () {
            if (persistQuickBookmarks(quickBookmarks.concat([bookmark]))) {
              renderQuickBookmarks();
              setQuickBookmarkStatus('Restored "' + bookmark.name + '".');
            }
          });
        }
      });

      actions.appendChild(edit);
      actions.appendChild(remove);
      item.appendChild(link);
      item.appendChild(actions);
      list.appendChild(item);
    });
    document.getElementById('quickBookmarkEmpty').hidden = quickBookmarks.length > 0;
    document.getElementById('exportQuickBookmarks').disabled = quickBookmarks.length === 0;
  }

  function loadQuickBookmarks() {
    try {
      var stored = window.localStorage.getItem(QUICK_BOOKMARKS_STORAGE_KEY);
      if (stored) {
        var parsed = JSON.parse(stored);
        if (!Array.isArray(parsed)) throw new Error('Saved bookmarks are not a list.');
        var valid = parsed.map(Utils.normalizeQuickBookmark).filter(Boolean);
        var seenUrls = new Set();
        quickBookmarks = sortQuickBookmarks(valid.filter(function (bookmark) {
          if (seenUrls.has(bookmark.url)) return false;
          seenUrls.add(bookmark.url);
          return true;
        }).slice(0, Utils.MAX_QUICK_BOOKMARKS));
        if (quickBookmarks.length !== parsed.length) {
          setQuickBookmarkStatus('Some invalid, duplicate, or excess bookmarks were skipped.', true);
        }
      }
    } catch (error) {
      setQuickBookmarkStatus('Saved bookmarks could not be loaded from this browser.', true);
    }
    renderQuickBookmarks();
  }

  function addQuickBookmark(event) {
    event.preventDefault();
    var bookmark = Utils.normalizeQuickBookmark({
      name: document.getElementById('quickBookmarkName').value,
      url: document.getElementById('quickBookmarkUrl').value
    });
    if (!bookmark) {
      setQuickBookmarkStatus('Enter a site name and valid website address, such as www.example.com.', true);
      return;
    }
    if (!editingQuickBookmark && quickBookmarks.length >= Utils.MAX_QUICK_BOOKMARKS) {
      setQuickBookmarkStatus('The quick links bar is limited to 20 bookmarks.', true);
      return;
    }
    if (quickBookmarks.some(function (item) { return item !== editingQuickBookmark && item.url === bookmark.url; })) {
      setQuickBookmarkStatus('That website is already bookmarked.', true);
      return;
    }
    var nextBookmarks = quickBookmarks.slice();
    if (editingQuickBookmark) {
      var index = nextBookmarks.indexOf(editingQuickBookmark);
      if (index === -1) {
        resetQuickBookmarkForm();
        setQuickBookmarkStatus('This bookmark is no longer in Quick links. Reload before editing.', true);
        return;
      }
      nextBookmarks[index] = bookmark;
    } else {
      nextBookmarks.unshift(bookmark);
    }
    if (persistQuickBookmarks(nextBookmarks)) {
      var wasEditing = Boolean(editingQuickBookmark);
      resetQuickBookmarkForm();
      renderQuickBookmarks();
      setQuickBookmarkStatus(wasEditing ? 'Bookmark updated.' : 'Bookmark saved.');
      document.getElementById('quickBookmarkName').focus();
    }
  }

  function exportQuickBookmarks() {
    try {
      var backup = {
        format: 'dla-milspec-quick-bookmarks',
        version: 1,
        exportedAt: new Date().toISOString(),
        bookmarks: quickBookmarks
      };
      Storage.downloadFile('quick-links.json', JSON.stringify(backup, null, 2), 'application/json');
      setQuickBookmarkStatus('Quick links backup downloaded.');
    } catch (error) {
      setQuickBookmarkStatus('The Quick links backup could not be created in this browser.', true);
    }
  }

  function importQuickBookmarks(event) {
    var file = event.target.files && event.target.files[0];
    if (!file) return;
    if (file.size > 1000000) {
      setQuickBookmarkStatus('Import failed: the selected backup exceeds the 1 MB limit.', true);
      event.target.value = '';
      return;
    }
    var reader = new FileReader();
    reader.onerror = function () {
      setQuickBookmarkStatus('The selected JSON file could not be read.', true);
      event.target.value = '';
    };
    reader.onload = function () {
      var backup;
      try {
        backup = JSON.parse(reader.result);
      } catch (error) {
        setQuickBookmarkStatus('Import failed: the selected file is not valid JSON.', true);
        event.target.value = '';
        return;
      }
      if (!backup || backup.format !== 'dla-milspec-quick-bookmarks' ||
        backup.version !== 1 || !Array.isArray(backup.bookmarks)) {
        setQuickBookmarkStatus('Import failed: this is not a supported Quick links backup.', true);
        event.target.value = '';
        return;
      }
      if (backup.bookmarks.length > Utils.MAX_QUICK_BOOKMARKS) {
        setQuickBookmarkStatus('Import failed: a backup cannot contain more than 20 bookmarks.', true);
        event.target.value = '';
        return;
      }
      var imported = backup.bookmarks.map(Utils.normalizeQuickBookmark);
      if (imported.some(function (bookmark) { return !bookmark; })) {
        setQuickBookmarkStatus('Import failed: the backup contains an invalid name or website address. No links were changed.', true);
        event.target.value = '';
        return;
      }
      var knownUrls = new Set(quickBookmarks.map(function (bookmark) { return bookmark.url; }));
      var additions = imported.filter(function (bookmark) {
        if (knownUrls.has(bookmark.url)) return false;
        knownUrls.add(bookmark.url);
        return true;
      });
      if (quickBookmarks.length + additions.length > Utils.MAX_QUICK_BOOKMARKS) {
        setQuickBookmarkStatus('Import failed: Quick links can contain at most 20 bookmarks. Remove some before importing.', true);
        event.target.value = '';
        return;
      }
      if (persistQuickBookmarks(quickBookmarks.concat(additions))) {
        renderQuickBookmarks();
        setQuickBookmarkStatus('Imported ' + additions.length + ' bookmark' + (additions.length === 1 ? '' : 's') +
          (additions.length < imported.length ? '; duplicates were skipped.' : '.'));
      }
      event.target.value = '';
    };
    reader.readAsText(file);
  }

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

  function ensureTabInitialized(tabId) {
    if (initializedTabs[tabId]) return;
    initializedTabs[tabId] = true;
    if (tabId === 'tab-standards') {
      renderIpcLibrary();
    } else if (tabId === 'tab-jedec') {
      populateJedecFamilyFilters();
      renderJedecLibrary();
    } else if (DOMAIN_TAB_CONFIG[tabId]) {
      if (tabId === 'tab-nasa') updateIndustryCatalogNote();
      populateDomainCategories(tabId);
      renderDomainReferences(tabId);
    } else if (tabId === 'tab-dla') {
      if (documents.length) {
        document.getElementById('searchHelp').textContent =
          'Search all ' + documents.length.toLocaleString() + ' indexed documents by number, description, FSC, revision, or file name.';
        populateTypeFilter();
        populateFscFilter();
      }
      renderDlaTable();
    } else if (tabId === 'tab-methods') {
      populateTestMethodFilters();
      renderTestMethodPartLinks();
      renderTestMethods();
    } else if (tabId === 'tab-search') {
      renderGlobalSearchFreshness();
      renderGlobalSearch();
    } else if (tabId === 'tab-guides') {
      populateGuideFilters();
      activateGuideSection(activeGuideSection, false);
    } else if (tabId === 'tab-tools') {
      populateDeratingCommodities();
      renderDeratingCalculator();
      renderBomAuditor();
    } else if (tabId === 'tab-mlcc') {
      if (window.MlccDesigner && typeof window.MlccDesigner.initMlccDesigner === 'function') {
        window.MlccDesigner.initMlccDesigner();
      }
    } else if (tabId === 'tab-capmatrix') {
      if (window.CapDatasheet && typeof window.CapDatasheet.initCapDatasheet === 'function') {
        window.CapDatasheet.initCapDatasheet();
      }
    } else if (tabId === 'tab-precap') {
      if (window.PrecapInspector && typeof window.PrecapInspector.initPrecapInspector === 'function') {
        window.PrecapInspector.initPrecapInspector();
      }
    } else if (tabId === 'tab-links') {
      renderSavedLinks();
    }
  }

  var initializedGuideSections = {};

  function ensureGuideSectionInitialized(sectionId) {
    if (initializedGuideSections[sectionId]) return;
    initializedGuideSections[sectionId] = true;
    if (sectionId === 'cheatSheetsSection') {
      renderCheatSheet(activeCheatSheet);
    } else if (sectionId === 'screeningGuidesSection') {
      renderScreeningGuide(activeScreeningGuide);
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
    if (activeTabId === 'tab-guides') syncUrlHash();
  }

  function activatePrimaryTab(tabId, focusTab) {
    activeTabId = tabId;
    document.body.classList.toggle('is-capmatrix-wide', tabId === 'tab-capmatrix');
    primaryTabs.forEach(function (tab) {
      var selected = tab.id === tabId;
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
      tab.tabIndex = selected ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
      if (selected && focusTab) tab.focus();
    });
    ensureTabInitialized(tabId);
    if (tabId === 'tab-search' && globalSearchIndexDirty) {
      renderGlobalSearch();
    }
    syncUrlHash();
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

  /* -------------------- Unified Search All Tab -------------------- */

  function buildUnifiedSearchIndex() {
    var index = [];

    function pushEntry(entry) {
      var searchLower = String(entry.searchText || '').toLocaleLowerCase();
      entry.searchLower = searchLower;
      entry.searchCompact = Utils.normalizeUnifiedSearchText(searchLower);
      entry.numberLower = String(entry.number || '').toLocaleLowerCase();
      entry.numberCompact = Utils.normalizeUnifiedSearchText(entry.number);
      entry.titleLower = String(entry.title || '').toLocaleLowerCase();
      index.push(entry);
    }

    documents.forEach(function (doc) {
      var metadata = [
        doc.typeLabel || doc.type,
        doc.fsc ? 'FSC ' + doc.fsc : '',
        doc.revision ? 'Revision ' + doc.revision : '',
        doc.date
      ].filter(Boolean).join(' · ');
      pushEntry({
        source: 'DLA',
        favId: doc._favId,
        number: doc.number,
        revision: doc.revision,
        title: doc.description || 'Description not provided',
        metadata: metadata,
        searchText: doc._searchLower + ' dla',
        url: doc.url,
        actionLabel: doc.linkType === 'pdf' ? 'Open DLA PDF ↗' : 'View DLA documents ↗',
        related: RELATED_STANDARDS[doc.number] || []
      });
    });

    jedecDocuments.forEach(function (doc) {
      var status = doc.status ? doc.status.replace(/^Status:\s*/i, '') : 'Status not listed by JEDEC';
      pushEntry({
        source: 'JEDEC',
        favId: doc._favId,
        number: doc.number,
        title: doc.title,
        subtitle: doc.use || '',
        metadata: [doc._familyNames.join(' · '), doc.date ? 'Published ' + doc.date : '', status, doc.comments]
          .filter(Boolean).join(' · '),
        searchText: doc._searchLower + ' jedec',
        url: doc.url,
        actionLabel: doc.direct === false ? 'Open JEDEC search landing page ↗' : 'Open JEDEC record ↗',
        related: RELATED_STANDARDS[doc.number] || []
      });
    });

    IPC_STAGES.forEach(function (stage) {
      stage.standards.forEach(function (details) {
        var standard = { number: details[0], description: details[1], use: details[2] };
        var savedLink = findSavedStandardLink(standard.number);
        pushEntry({
          source: 'IPC',
          favId: 'IPC:' + standard.number,
          number: standard.number,
          title: standard.description,
          subtitle: standard.use,
          metadata: stage.title + ' · Curated guide; revision/status not tracked',
          searchText: [standard.number, standard.description, standard.use, stage.title, stage.intro, 'IPC'].join(' '),
          url: savedLink ? savedLink.url : '',
          actionLabel: savedLink ? 'Open saved direct link ↗' : 'Add a direct link',
          related: RELATED_STANDARDS[standard.number] || []
        });
      });
    });

    industryReferences.forEach(function (ref) {
      pushEntry({
        source: 'Industry',
        favId: ref._favId,
        number: ref.number,
        title: ref.title,
        subtitle: ref.summary,
        metadata: [ref.publisher, ref.category, ref.kind, ref.revision].filter(Boolean).join(' · '),
        searchText: ref._searchLower,
        url: ref.url,
        actionLabel: 'Open official source ↗',
        related: RELATED_STANDARDS[ref.number] || []
      });
    });

    MIL_TEST_METHODS.forEach(function (tm) {
      var subtitleParts = [tm.partLabel];
      if (tm.subGroup) subtitleParts.push(tm.subGroup);
      if (tm.conditions) subtitleParts.push(tm.conditions);
      if (tm.note) subtitleParts.push(tm.note);
      pushEntry({
        source: 'Test Method',
        favId: 'TM:' + tm.standard + ':' + tm.baseMethod,
        number: tm.citation,
        methodNumber: String(tm.method || '').toLocaleLowerCase(),
        baseMethod: String(tm.baseMethod || '').toLocaleLowerCase(),
        title: tm.title,
        subtitle: subtitleParts.join(' · '),
        metadata: tm.standard + ' · ' + tm.pdfFile,
        searchText: [
          tm.standard, tm.method, tm.baseMethod,
          'method ' + tm.method, 'method ' + tm.baseMethod,
          'tm ' + tm.baseMethod, 'tm' + tm.baseMethod,
          tm.citation, tm.title, tm.conditions, tm.part, tm.partLabel, tm.subGroup, tm.pdfFile, tm.note, 'test method'
        ].filter(Boolean).join(' '),
        url: tm.url,
        actionLabel: tm.isDirectPdf ? ('Open ' + tm.pdfFile + ' ↗') : ('Open ' + tm.pdfFile + ' ↗'),
        related: [tm.standard]
      });
    });

    savedLinks.forEach(function (link) {
      pushEntry({
        source: 'Saved',
        favId: '',
        number: link.standard,
        title: link.title,
        subtitle: link.notes,
        metadata: [link.collection, 'My saved links'].filter(Boolean).join(' · '),
        searchText: [link.standard, link.title, link.notes, link.url, link.collection, (link.tags || []).join(' '), 'saved link'].join(' '),
        url: link.url,
        actionLabel: 'Open saved link ↗'
      });
    });

    globalSearchIndexDirty = false;
    return index;
  }

  function ensureGlobalSearchIndex() {
    if (!globalSearchIndex || globalSearchIndexDirty) {
      globalSearchIndex = buildUnifiedSearchIndex();
    }
    return globalSearchIndex;
  }

  function searchUnifiedRecords(query, source, favoritesOnly) {
    var index = ensureGlobalSearchIndex();
    var trimmedLower = String(query || '').trim().toLocaleLowerCase();
    var normalizedMethodQuery = trimmedLower.replace(/^(?:method|tm|section|sec\.?)\s*/i, '').trim();
    var terms = query ? query.toLocaleLowerCase().split(/\s+/).filter(Boolean) : [];
    var compactTerms = terms.map(Utils.normalizeUnifiedSearchText);
    var compactQuery = Utils.normalizeUnifiedSearchText(query);
    var expandedGroups = Utils.expandQueryTerms(terms, SEARCH_SYNONYMS);

    var matches = [];
    for (var i = 0; i < index.length; i++) {
      var record = index[i];
      if (source !== 'all' && record.source !== source) continue;
      if (favoritesOnly && (!record.favId || !favorites.has(record.favId))) continue;
      if (terms.length && !Utils.matchesExpandedTerms(record.searchLower, record.searchCompact, expandedGroups)) {
        continue;
      }
      var score = terms.length ? Utils.scoreSearchMatch(record, terms, compactTerms, compactQuery) : 0;
      if (record.source === 'Test Method' && normalizedMethodQuery) {
        var normMethod = (record.methodNumber || '').replace(/^section\s+/i, '');
        if (record.methodNumber === normalizedMethodQuery || record.methodNumber === trimmedLower || normMethod === normalizedMethodQuery) score += 220;
        else if (record.baseMethod === normalizedMethodQuery) score += 160;
      }
      matches.push({ record: record, score: score });
    }

    var isFuzzyFallback = false;
    if (matches.length === 0 && terms.length > 0 && compactQuery.length >= 3) {
      var fuzzyMatches = [];
      for (var k = 0; k < index.length; k++) {
        var candidate = index[k];
        if (source !== 'all' && candidate.source !== source) continue;
        if (favoritesOnly && (!candidate.favId || !favorites.has(candidate.favId))) continue;
        var fScore = Utils.fuzzyMatchScore(candidate, compactQuery, terms);
        if (fScore > 0) fuzzyMatches.push({ record: candidate, score: fScore });
      }
      if (fuzzyMatches.length > 0) {
        isFuzzyFallback = true;
        fuzzyMatches.sort(function (a, b) {
          return b.score - a.score ||
            numericCollator.compare(String(a.record.number || a.record.title), String(b.record.number || b.record.title));
        });
        matches = fuzzyMatches.slice(0, 25);
      }
    } else {
      matches.sort(function (a, b) {
        return b.score - a.score ||
          numericCollator.compare(String(a.record.number || a.record.title), String(b.record.number || b.record.title)) ||
          baseCollator.compare(a.record.source, b.record.source);
      });
    }

    return { matches: matches, terms: terms, isFuzzyFallback: isFuzzyFallback };
  }

  function renderGlobalSearchFreshness() {
    function checkDate(value) {
      var date = new Date(value + 'T00:00:00Z');
      if (isNaN(date.getTime())) return { label: 'date not recorded', stale: true };
      return {
        label: date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }),
        stale: (Date.now() - date.getTime()) / 86400000 > 180
      };
    }
    var dla = checkDate(DLA_SNAPSHOT_DATE);
    var jedec = checkDate(JEDEC_SNAPSHOT_DATE);
    var nasa = checkDate(NASA_SNAPSHOT_DATE);
    var status = document.getElementById('globalSearchFreshness');
    status.textContent = 'Catalog snapshots: DLA ' + dla.label + (dla.stale ? ' (refresh recommended)' : '') +
      ' · JEDEC ' + jedec.label + (jedec.stale ? ' (refresh recommended)' : '') +
      ' · NASA All Standards: ' + nasaCatalog.length.toLocaleString() + ' entries, ' + nasa.label +
      (nasa.stale ? ' (refresh recommended)' : '') +
      ' · IPC and other industry links are curated; verify publisher status and revisions.';
    status.classList.toggle('is-stale', dla.stale || jedec.stale || nasa.stale);
  }

  function renderGlobalSearch() {
    var query = globalSearchInput.value.trim();
    var results = document.getElementById('globalSearchResults');
    var count = document.getElementById('globalSearchCount');
    var empty = document.getElementById('globalSearchEmpty');
    var loadMoreButton = document.getElementById('globalSearchLoadMore');
    document.getElementById('globalFavoritesToggle').setAttribute('aria-pressed', showGlobalFavorites ? 'true' : 'false');
    results.replaceChildren();

    if (!query && !showGlobalFavorites) {
      lastGlobalMatches = [];
      document.getElementById('exportGlobalCsv').disabled = true;
      document.getElementById('copyGlobalMarkdown').disabled = true;
      count.classList.remove('fuzzy-banner-note');
      count.textContent = 'Enter a number or keyword to search all indexed sources, or toggle Favorites.';
      empty.hidden = true;
      loadMoreButton.hidden = true;
      syncUrlHash();
      return;
    }

    var source = globalSourceFilter.value;
    var searchResult = searchUnifiedRecords(query, source, showGlobalFavorites);
    var matches = searchResult.matches;
    var terms = searchResult.terms;
    lastGlobalMatches = matches.map(function (m) { return m.record; });
    document.getElementById('exportGlobalCsv').disabled = matches.length === 0;
    document.getElementById('copyGlobalMarkdown').disabled = matches.length === 0;

    var shown = matches.slice(0, globalVisibleLimit);
    shown.forEach(function (match) {
      var record = match.record;
      var card = document.createElement('article');
      card.className = 'global-search-card';

      var heading = document.createElement('div');
      heading.className = 'global-search-card-heading';
      var sourceLabel = document.createElement('span');
      sourceLabel.className = 'global-source-chip source-' + record.source.toLocaleLowerCase().replace(/\s+/g, '-');
      sourceLabel.textContent = record.source === 'Saved' ? 'Saved link' : record.source;
      heading.appendChild(sourceLabel);

      var number = document.createElement('h3');
      appendHighlightedText(number, record.number || record.title, terms);
      heading.appendChild(number);
      card.appendChild(heading);

      if (record.number && record.title && record.number !== record.title) {
        var title = document.createElement('p');
        title.className = 'global-search-title';
        appendHighlightedText(title, record.title, terms);
        card.appendChild(title);
      }
      if (record.subtitle) {
        var subtitle = document.createElement('p');
        subtitle.className = 'global-search-subtitle';
        appendHighlightedText(subtitle, record.subtitle, terms);
        card.appendChild(subtitle);
      }
      if (record.metadata) {
        var metadata = document.createElement('p');
        metadata.className = 'global-search-metadata';
        metadata.textContent = record.metadata;
        card.appendChild(metadata);
      }
      appendRelatedStandards(card, record.related);

      var footer = document.createElement('div');
      footer.className = 'card-footer-actions';
      if (record.url) {
        var openLink = document.createElement('a');
        openLink.className = 'global-search-open';
        openLink.href = record.url;
        openLink.target = '_blank';
        openLink.rel = 'noopener noreferrer';
        openLink.textContent = record.actionLabel;
        bindRecentTracking(openLink, record.number || record.title, record.url, record.source);
        footer.appendChild(openLink);
      } else {
        var addLink = document.createElement('button');
        addLink.className = 'global-search-open global-search-add-link';
        addLink.type = 'button';
        addLink.textContent = record.actionLabel;
        addLink.addEventListener('click', function () { openSavedLinkEditor({ number: record.number }); });
        footer.appendChild(addLink);
      }

      var miniActions = document.createElement('div');
      miniActions.className = 'card-mini-actions';
      var localGlobalPdf = createLocalPdfButton(record.number || record.title);
      if (localGlobalPdf) miniActions.appendChild(localGlobalPdf);
      miniActions.appendChild(createCopyCitationButton({
        number: record.number,
        revision: record.revision,
        title: record.title,
        url: record.url
      }));
      if (record.favId) {
        miniActions.appendChild(createFavoriteButton(record.favId, record.number || record.title, function () {
          if (showGlobalFavorites) renderGlobalSearch();
        }));
      }
      footer.appendChild(miniActions);
      card.appendChild(footer);
      results.appendChild(card);
    });

    count.classList.toggle('fuzzy-banner-note', searchResult.isFuzzyFallback);
    if (searchResult.isFuzzyFallback) {
      count.textContent = 'No exact matches for "' + query + '" — showing ' + matches.length.toLocaleString() + ' closest fuzzy matches.';
    } else {
      count.textContent = 'Showing ' + shown.length.toLocaleString() + ' of ' + matches.length.toLocaleString() +
        ' matches' + (source === 'all' ? ' across all sources' : ' in ' + source) +
        (showGlobalFavorites ? ' (favorites only)' : '');
    }
    empty.hidden = matches.length > 0;
    loadMoreButton.hidden = shown.length >= matches.length;
    syncUrlHash();
  }

  function openUnifiedSearch(query) {
    activatePrimaryTab('tab-search', false);
    globalSearchInput.value = query;
    globalSourceFilter.value = 'all';
    showGlobalFavorites = false;
    globalVisibleLimit = PAGE_SIZE;
    renderGlobalSearch();
    globalSearchInput.focus();
  }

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

  /* -------------------- Personal Saved Links & Workspace Backup -------------------- */

  function setSavedLinksStatus(message, isError) {
    savedLinksStatus.textContent = message;
    savedLinksStatus.classList.toggle('is-error', Boolean(isError));
  }

  function resetSavedLinkFormState() {
    editingSavedLink = null;
    document.getElementById('savedLinkForm').reset();
    document.getElementById('savedLinkSubmit').textContent = '＋ Save link';
    document.getElementById('cancelSavedLinkEdit').hidden = true;
  }

  function openSavedLinkEditor(standard) {
    activatePrimaryTab('tab-links', false);
    resetSavedLinkFormState();
    document.getElementById('savedLinkStandard').value = standard.number || '';
    document.getElementById('savedLinkTitle').value = standard.number || '';
    setSavedLinksStatus('Add an approved direct URL for ' + standard.number + '. It will open from the standards tab after you save it.');
    document.getElementById('savedLinkUrl').focus();
    document.getElementById('savedLinkForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function loadSavedLinks() {
    try {
      var stored = window.localStorage.getItem(SAVED_LINKS_STORAGE_KEY);
      if (stored) {
        var parsed = JSON.parse(stored);
        if (!Array.isArray(parsed)) throw new Error('Saved links are not a list.');
        var normalized = parsed.map(Utils.normalizeSavedLink);
        var valid = normalized.filter(Boolean);
        var skipped = normalized.length - valid.length;
        savedLinks = valid;
        if (skipped) {
          setSavedLinksStatus(skipped + ' invalid saved link' + (skipped === 1 ? ' was' : 's were') +
            ' skipped while loading. Valid links remain available.', true);
        }
      }
    } catch (error) {
      setSavedLinksStatus('Saved links could not be loaded from this browser. You can restore them by importing a JSON backup.', true);
    }
    globalSearchIndexDirty = true;
  }

  function persistSavedLinks() {
    try {
      window.localStorage.setItem(SAVED_LINKS_STORAGE_KEY, JSON.stringify(savedLinks));
      return true;
    } catch (error) {
      setSavedLinksStatus('Browser storage is unavailable. Links are currently available in this page only; export a JSON backup before closing it.', true);
      return false;
    }
  }

  function startSavedLinkEdit(item) {
    editingSavedLink = item;
    document.getElementById('savedLinkStandard').value = item.standard;
    document.getElementById('savedLinkCollection').value = item.collection === 'Uncategorized' ? '' : item.collection;
    document.getElementById('savedLinkTags').value = item.tags.join(', ');
    document.getElementById('savedLinkTitle').value = item.title;
    document.getElementById('savedLinkUrl').value = item.url;
    document.getElementById('savedLinkNotes').value = item.notes;
    document.getElementById('savedLinkSubmit').textContent = 'Update link';
    document.getElementById('cancelSavedLinkEdit').hidden = false;
    setSavedLinksStatus('Editing ' + item.title + '. Save your changes or cancel.');
    document.getElementById('savedLinkTitle').focus();
    document.getElementById('savedLinkForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function cancelSavedLinkEdit() {
    resetSavedLinkFormState();
    setSavedLinksStatus('Edit cancelled.');
  }

  function renderSavedLinks() {
    var list = document.getElementById('savedLinksList');
    var collectionFilter = document.getElementById('savedLinksCollectionFilter');
    var selectedCollection = collectionFilter.value || 'all';
    var searchTerms = document.getElementById('savedLinksSearch').value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);

    var collections = Array.from(new Set(savedLinks.map(function (item) { return item.collection || 'Uncategorized'; })))
      .sort(function (a, b) { return baseCollator.compare(a, b); });

    collectionFilter.replaceChildren();
    var allCollections = document.createElement('option');
    allCollections.value = 'all';
    allCollections.textContent = 'All collections (' + savedLinks.length.toLocaleString() + ')';
    collectionFilter.appendChild(allCollections);
    collections.forEach(function (collection) {
      var option = document.createElement('option');
      option.value = collection;
      option.textContent = collection + ' (' + savedLinks.filter(function (item) {
        return (item.collection || 'Uncategorized') === collection;
      }).length.toLocaleString() + ')';
      collectionFilter.appendChild(option);
    });
    collectionFilter.value = collections.indexOf(selectedCollection) !== -1 ? selectedCollection : 'all';

    var filteredLinks = savedLinks.filter(function (item) {
      if (collectionFilter.value !== 'all' && item.collection !== collectionFilter.value) return false;
      if (!searchTerms.length) return true;
      var searchable = [
        item.standard, item.title, item.url, item.notes, item.collection, (item.tags || []).join(' ')
      ].join(' ').toLocaleLowerCase();
      return searchTerms.every(function (term) { return searchable.indexOf(term) !== -1; });
    }).sort(function (a, b) {
      return baseCollator.compare(a.collection || 'Uncategorized', b.collection || 'Uncategorized') ||
        baseCollator.compare(a.title, b.title);
    });

    list.replaceChildren();
    filteredLinks.forEach(function (item) {
      var row = document.createElement('li');
      row.className = 'saved-link-row';

      var content = document.createElement('div');
      content.className = 'saved-link-content';
      if (item.standard) {
        var standard = document.createElement('span');
        standard.className = 'saved-link-standard';
        standard.textContent = item.standard;
        content.appendChild(standard);
      }
      var collection = document.createElement('span');
      collection.className = 'saved-link-collection';
      collection.textContent = item.collection || 'Uncategorized';
      content.appendChild(collection);

      var link = document.createElement('a');
      link.href = item.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      appendHighlightedText(link, item.title, searchTerms);
      bindRecentTracking(link, item.standard || item.title, item.url, 'Saved');
      content.appendChild(link);

      if (item.notes) {
        var notes = document.createElement('p');
        appendHighlightedText(notes, item.notes, searchTerms);
        content.appendChild(notes);
      }
      if (item.tags && item.tags.length) {
        var tags = document.createElement('div');
        tags.className = 'saved-link-tags';
        item.tags.forEach(function (tag) {
          var label = document.createElement('span');
          label.className = 'saved-link-tag';
          label.textContent = tag;
          tags.appendChild(label);
        });
        content.appendChild(tags);
      }

      var actions = document.createElement('div');
      actions.className = 'saved-link-actions';
      var localSavedPdf = createLocalPdfButton(item.standard || item.title);
      if (localSavedPdf) actions.appendChild(localSavedPdf);
      actions.appendChild(createCopyCitationButton({ number: item.standard, title: item.title, url: item.url }));

      var edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'saved-link-edit';
      edit.textContent = 'Edit';
      edit.setAttribute('aria-label', 'Edit saved link ' + item.title);
      edit.addEventListener('click', function () { startSavedLinkEdit(item); });

      var remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'saved-link-remove';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label', 'Remove saved link ' + item.title);
      remove.addEventListener('click', function () {
        var removedIndex = savedLinks.indexOf(item);
        if (editingSavedLink === item) cancelSavedLinkEdit();
        savedLinks = savedLinks.filter(function (savedLink) { return savedLink !== item; });
        persistSavedLinks();
        globalSearchIndexDirty = true;
        renderSavedLinks();
        if (initializedTabs['tab-standards']) renderIpcLibrary();
        if (!savedLinksStatus.classList.contains('is-error')) setSavedLinksStatus('Removed "' + item.title + '".');
        showToast('Removed "' + item.title + '" from My saved links.', function () {
          savedLinks.splice(Math.min(removedIndex, savedLinks.length), 0, item);
          persistSavedLinks();
          globalSearchIndexDirty = true;
          renderSavedLinks();
          if (initializedTabs['tab-standards']) renderIpcLibrary();
          setSavedLinksStatus('Restored "' + item.title + '".');
        });
      });

      actions.appendChild(edit);
      actions.appendChild(remove);
      row.appendChild(content);
      row.appendChild(actions);
      list.appendChild(row);
    });

    lastSavedLinksMatches = filteredLinks;
    document.getElementById('savedLinksEmpty').hidden = savedLinks.length > 0;
    document.getElementById('savedLinksNoMatches').hidden = filteredLinks.length > 0 || savedLinks.length === 0;
    document.getElementById('savedLinksCount').textContent = savedLinks.length ? '(' + savedLinks.length + ')' : '';
    document.getElementById('exportSavedLinks').disabled = savedLinks.length === 0;
    document.getElementById('exportSavedLinksCsv').disabled = filteredLinks.length === 0;
    document.getElementById('copySavedLinksMarkdown').disabled = filteredLinks.length === 0;
    globalSearchIndexDirty = true;
    if (activeTabId === 'tab-search') renderGlobalSearch();
    if (activeTabId === 'tab-links') syncUrlHash();
  }

  function addSavedLink(event) {
    event.preventDefault();
    var item = Utils.normalizeSavedLink({
      standard: document.getElementById('savedLinkStandard').value,
      collection: document.getElementById('savedLinkCollection').value,
      tags: document.getElementById('savedLinkTags').value,
      title: document.getElementById('savedLinkTitle').value,
      url: document.getElementById('savedLinkUrl').value,
      notes: document.getElementById('savedLinkNotes').value
    });
    if (!item) {
      setSavedLinksStatus('Enter a label and valid HTTP or HTTPS URL. Standard and collection names are limited to 60 characters; use at most 10 tags of 32 characters each.', true);
      return;
    }
    if (savedLinks.some(function (savedLink) {
      if (savedLink === editingSavedLink) return false;
      return savedLink.url === item.url && Utils.standardKey(savedLink.standard) === Utils.standardKey(item.standard);
    })) {
      setSavedLinksStatus('That URL is already saved for this standard.', true);
      return;
    }
    var wasEditing = Boolean(editingSavedLink);
    if (editingSavedLink) {
      var editedIndex = savedLinks.indexOf(editingSavedLink);
      if (editedIndex === -1) {
        cancelSavedLinkEdit();
        setSavedLinksStatus('This link is no longer in the library. Reload it before editing.', true);
        return;
      }
      item.id = editingSavedLink.id;
      item.savedAt = editingSavedLink.savedAt;
      savedLinks[editedIndex] = item;
      editingSavedLink = null;
    } else {
      savedLinks.unshift(item);
    }
    document.getElementById('savedLinksSearch').value = '';
    document.getElementById('savedLinksCollectionFilter').value = 'all';
    var persisted = persistSavedLinks();
    globalSearchIndexDirty = true;
    renderSavedLinks();
    if (initializedTabs['tab-standards']) renderIpcLibrary();
    if (persisted) {
      if (wasEditing) {
        setSavedLinksStatus('Saved link updated.');
      } else if (item.standard) {
        setSavedLinksStatus('Link saved. ' + item.standard + ' is now clickable in the IPC standards tab.');
      } else {
        setSavedLinksStatus('Link saved in this browser. Export JSON to keep a OneDrive backup.');
      }
    }
    resetSavedLinkFormState();
    document.getElementById('savedLinkTitle').focus();
  }

  function exportSavedLinks() {
    if (!savedLinks.length) return;
    try {
      var backup = {
        format: 'dla-milspec-saved-links',
        version: 1,
        exportedAt: new Date().toISOString(),
        links: savedLinks
      };
      Storage.downloadFile('standards-links.json', JSON.stringify(backup, null, 2), 'application/json');
      setSavedLinksStatus('JSON backup downloaded. Save standards-links.json in OneDrive to sync it between devices.');
    } catch (error) {
      setSavedLinksStatus('The JSON backup could not be created in this browser.', true);
    }
  }

  function importSavedLinks(event) {
    var file = event.target.files && event.target.files[0];
    if (!file) return;
    if (file.size > 12000000) {
      setSavedLinksStatus('Import failed: the selected backup exceeds the 12 MB limit.', true);
      event.target.value = '';
      return;
    }
    var reader = new FileReader();
    reader.onerror = function () {
      setSavedLinksStatus('The selected JSON file could not be read.', true);
      event.target.value = '';
    };
    reader.onload = function () {
      var backup;
      try {
        backup = JSON.parse(reader.result);
      } catch (error) {
        setSavedLinksStatus('Import failed: the selected file is not valid JSON.', true);
        event.target.value = '';
        return;
      }
      if (!backup || backup.format !== 'dla-milspec-saved-links' || backup.version !== 1 || !Array.isArray(backup.links)) {
        setSavedLinksStatus('Import failed: this is not a supported standards-links backup.', true);
        event.target.value = '';
        return;
      }
      if (backup.links.length > Utils.MAX_SAVED_LINKS) {
        setSavedLinksStatus('Import failed: a backup cannot contain more than 5,000 saved links.', true);
        event.target.value = '';
        return;
      }
      var imported = backup.links.map(Utils.normalizeSavedLink);
      if (imported.some(function (link) { return !link; })) {
        setSavedLinksStatus('Import failed: the backup contains an invalid label, URL, collection, or tag. No links were changed.', true);
        event.target.value = '';
        return;
      }
      var existingKeys = new Set(savedLinks.map(function (link) {
        return Utils.standardKey(link.standard) + '\n' + link.url;
      }));
      var additions = imported.filter(function (link) {
        var key = Utils.standardKey(link.standard) + '\n' + link.url;
        if (existingKeys.has(key)) return false;
        existingKeys.add(key);
        return true;
      });
      savedLinks = additions.concat(savedLinks);
      var persisted = persistSavedLinks();
      globalSearchIndexDirty = true;
      renderSavedLinks();
      if (initializedTabs['tab-standards']) renderIpcLibrary();
      if (persisted) {
        setSavedLinksStatus('Imported ' + additions.length + ' link' + (additions.length === 1 ? '' : 's') +
          (additions.length < imported.length ? '; existing duplicates were skipped.' : '.'));
      }
      event.target.value = '';
    };
    reader.readAsText(file);
  }

  function buildWorkspacePayload() {
    return {
      format: 'dla-milspec-workspace-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      quickBookmarks: quickBookmarks,
      savedLinks: savedLinks,
      favorites: Array.from(favorites),
      theme: currentThemePreference
    };
  }

  function applyWorkspaceImportData(rawPayload) {
    var validated = Utils.validateWorkspaceBackup(rawPayload);

    // Merge quick bookmarks (up to 20)
    var knownBookmarkUrls = new Set(quickBookmarks.map(function (b) { return b.url; }));
    var addedBookmarks = 0;
    var nextQuick = quickBookmarks.slice();
    validated.quickBookmarks.forEach(function (b) {
      if (!knownBookmarkUrls.has(b.url) && nextQuick.length < Utils.MAX_QUICK_BOOKMARKS) {
        knownBookmarkUrls.add(b.url);
        nextQuick.push(b);
        addedBookmarks++;
      }
    });
    persistQuickBookmarks(nextQuick);
    renderQuickBookmarks();

    // Merge saved links
    var existingLinkKeys = new Set(savedLinks.map(function (l) {
      return Utils.standardKey(l.standard) + '\n' + l.url;
    }));
    var newLinks = validated.savedLinks.filter(function (l) {
      var key = Utils.standardKey(l.standard) + '\n' + l.url;
      if (existingLinkKeys.has(key)) return false;
      existingLinkKeys.add(key);
      return true;
    });
    savedLinks = newLinks.concat(savedLinks);
    persistSavedLinks();

    // Merge favorites
    var addedFavs = 0;
    validated.favorites.forEach(function (favId) {
      if (!favorites.has(favId)) {
        favorites.add(favId);
        addedFavs++;
      }
    });
    saveFavorites();

    // Apply theme if specified
    if (validated.theme) {
      applyTheme(validated.theme);
      try { window.localStorage.setItem(THEME_STORAGE_KEY, validated.theme); } catch (e) { /* ignore */ }
    }

    globalSearchIndexDirty = true;
    renderSavedLinks();
    if (initializedTabs['tab-standards']) renderIpcLibrary();
    if (initializedTabs['tab-dla']) renderDlaTable();
    if (initializedTabs['tab-jedec']) renderJedecLibrary();
    Object.keys(DOMAIN_TAB_CONFIG).forEach(function (tabId) {
      if (initializedTabs[tabId]) renderDomainReferences(tabId);
    });

    return 'Workspace restored: +' + addedBookmarks + ' quick link' + (addedBookmarks === 1 ? '' : 's') +
      ', +' + newLinks.length + ' saved link' + (newLinks.length === 1 ? '' : 's') +
      ', +' + addedFavs + ' favorite' + (addedFavs === 1 ? '' : 's') + '.';
  }

  function exportWorkspaceBackup() {
    try {
      var today = new Date().toISOString().slice(0, 10);
      Storage.downloadFile('milspec-finder-workspace-' + today + '.json', JSON.stringify(buildWorkspacePayload(), null, 2), 'application/json');
      setSavedLinksStatus('Full workspace backup exported (Quick links, My saved links, Favorites, and theme).');
      showToast('Workspace backup downloaded.');
    } catch (error) {
      setSavedLinksStatus('The workspace backup could not be created in this browser.', true);
    }
  }

  function importWorkspaceBackup(event) {
    var file = event.target.files && event.target.files[0];
    if (!file) return;
    if (file.size > 12000000) {
      setSavedLinksStatus('Workspace import failed: file exceeds the 12 MB limit.', true);
      event.target.value = '';
      return;
    }
    var reader = new FileReader();
    reader.onerror = function () {
      setSavedLinksStatus('The selected workspace backup could not be read.', true);
      event.target.value = '';
    };
    reader.onload = function () {
      try {
        var summary = applyWorkspaceImportData(JSON.parse(reader.result));
        setSavedLinksStatus(summary);
        showToast(summary);
      } catch (error) {
        setSavedLinksStatus('Workspace import failed: ' + error.message, true);
      }
      event.target.value = '';
    };
    reader.readAsText(file);
  }

  function syncWorkspaceToLinkedFile() {
    Storage.WorkspaceFileSync.writeJson(buildWorkspacePayload()).then(function (fileName) {
      document.getElementById('workspaceSyncHint').textContent = 'Synced directly to "' + fileName + '". Click again anytime to overwrite with latest changes.';
      setSavedLinksStatus('Workspace synced to "' + fileName + '".');
      showToast('Synced workspace to ' + fileName);
    }).catch(function (error) {
      if (error && error.name === 'AbortError') return;
      setSavedLinksStatus('Direct file sync failed: ' + (error ? error.message : 'unavailable'), true);
    });
  }

  function loadWorkspaceFromLinkedFile() {
    Storage.WorkspaceFileSync.readJson().then(function (result) {
      var summary = applyWorkspaceImportData(result.data);
      document.getElementById('workspaceSyncHint').textContent = 'Linked to "' + result.name + '". ' + summary;
      setSavedLinksStatus('Loaded "' + result.name + '" — ' + summary);
      showToast('Loaded workspace from ' + result.name);
    }).catch(function (error) {
      if (error && error.name === 'AbortError') return;
      setSavedLinksStatus('Direct file load failed: ' + (error ? error.message : 'unavailable'), true);
    });
  }

  /* -------------------- Per-Tab CSV & Markdown Exports -------------------- */

  function exportGlobalCsv() {
    if (!lastGlobalMatches.length) return;
    var headers = ['Source', 'Number', 'Title', 'Metadata', 'URL'];
    var rows = lastGlobalMatches.map(function (r) {
      return [r.source, r.number || '', r.title || '', r.metadata || '', r.url || ''];
    });
    Storage.downloadFile('standards-search-results.csv', Utils.buildCsv(headers, rows), 'text/csv;charset=utf-8');
    showToast('Exported ' + lastGlobalMatches.length.toLocaleString() + ' Search All matches to CSV.');
  }

  function copyGlobalMarkdown() {
    if (!lastGlobalMatches.length) return;
    var subset = lastGlobalMatches.slice(0, 200);
    var headers = ['Source', 'Number', 'Title', 'Link'];
    var rows = subset.map(function (r) {
      return [r.source, r.number || '', r.title || '', r.url || ''];
    });
    Storage.copyToClipboard(Utils.buildMarkdownTable(headers, rows)).then(function () {
      showToast('Copied Markdown table (' + subset.length.toLocaleString() + ' matches).');
    }).catch(function () { showToast('Could not copy Markdown table.'); });
  }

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

  function exportSavedLinksCsv() {
    if (!lastSavedLinksMatches.length) return;
    var headers = ['Standard', 'Collection', 'Label', 'URL', 'Tags', 'Notes'];
    var rows = lastSavedLinksMatches.map(function (l) {
      return [l.standard || '', l.collection || '', l.title, l.url, (l.tags || []).join('; '), l.notes || ''];
    });
    Storage.downloadFile('my-saved-standards-links.csv', Utils.buildCsv(headers, rows), 'text/csv;charset=utf-8');
    showToast('Exported ' + lastSavedLinksMatches.length.toLocaleString() + ' saved links to CSV.');
  }

  function copySavedLinksMarkdown() {
    if (!lastSavedLinksMatches.length) return;
    var headers = ['Standard', 'Collection', 'Label', 'Tags', 'Link'];
    var rows = lastSavedLinksMatches.map(function (l) {
      return [l.standard || '—', l.collection || '', l.title, (l.tags || []).join(', '), l.url];
    });
    Storage.copyToClipboard(Utils.buildMarkdownTable(headers, rows)).then(function () {
      showToast('Copied Markdown table (' + lastSavedLinksMatches.length.toLocaleString() + ' saved links).');
    }).catch(function () { showToast('Could not copy Markdown table.'); });
  }

  /* -------------------- Tools & Audit: Decoder, Scanner, Local PDF Vault -------------------- */

  function renderPartDecoder() {
    var input = document.getElementById('decoderInput');
    var output = document.getElementById('decoderOutput');
    var raw = input.value.trim();
    output.replaceChildren();

    if (!raw) {
      var placeholder = document.createElement('p');
      placeholder.className = 'tools-placeholder';
      placeholder.textContent = 'Enter a part number or click an example above to inspect its anatomy.';
      output.appendChild(placeholder);
      if (activeTabId === 'tab-tools') syncUrlHash();
      return;
    }

    var decoded = Tools.decodePartOrStandardNumber(raw, ensureGlobalSearchIndex());
    if (!decoded) {
      var none = document.createElement('p');
      none.className = 'tools-placeholder';
      none.textContent = 'Could not recognize "' + raw + '" as a DLA SMD, JAN/JANTX/JANS discrete, M55342 resistor, CDR/M39003/M39014 capacitor, D38999 connector, Mil-Spec, IPC/J-STD, JEDEC, or NASA identifier. Try Search all instead.';
      output.appendChild(none);
      if (activeTabId === 'tab-tools') syncUrlHash();
      return;
    }

    var headerBar = document.createElement('div');
    headerBar.className = 'decoder-header-bar';
    var kindEl = document.createElement('strong');
    kindEl.textContent = decoded.kind;
    var govEl = document.createElement('span');
    govEl.textContent = 'Governing source: ' + decoded.governingSpec;
    headerBar.appendChild(kindEl);
    headerBar.appendChild(govEl);
    output.appendChild(headerBar);

    var segWrap = document.createElement('div');
    segWrap.className = 'decoder-segments';
    decoded.segments.forEach(function (seg) {
      var tile = document.createElement('div');
      tile.className = 'decoder-segment tone-' + (seg.tone || 'blue');
      var codeEl = document.createElement('span');
      codeEl.className = 'decoder-segment-code';
      codeEl.textContent = seg.code;
      var labelEl = document.createElement('span');
      labelEl.className = 'decoder-segment-label';
      labelEl.textContent = seg.label;
      var meaningEl = document.createElement('span');
      meaningEl.className = 'decoder-segment-meaning';
      meaningEl.textContent = seg.meaning;
      tile.appendChild(codeEl);
      tile.appendChild(labelEl);
      tile.appendChild(meaningEl);
      segWrap.appendChild(tile);
    });
    output.appendChild(segWrap);

    if (decoded.guideSpecId || decoded.packageModelId) {
      var guideLinkWrap = document.createElement('div');
      guideLinkWrap.className = 'cheat-sheet-links';
      if (decoded.guideSpecId) {
        var guideBtn = document.createElement('button');
        guideBtn.type = 'button';
        guideBtn.className = 'saved-link-add';
        guideBtn.textContent = 'Open Screening & QCI Guide →';
        guideBtn.addEventListener('click', function () {
          activatePrimaryTab('tab-guides', false);
          activateGuideSection('screeningGuidesSection', false);
          renderScreeningGuide(decoded.guideSpecId);
          syncUrlHash();
        });
        guideLinkWrap.appendChild(guideBtn);
      }
      if (decoded.packageModelId) {
        var pkgBtn = document.createElement('button');
        pkgBtn.type = 'button';
        pkgBtn.id = 'decoderPackageBtn';
        pkgBtn.className = 'export-button';
        pkgBtn.textContent = 'View 3D Package →';
        pkgBtn.addEventListener('click', function () {
          var nextIds = decoded.packageModelId === 'rm0402'
            ? ['rm0402', 'mlcc1812']
            : ['rm0402', decoded.packageModelId];
          pkg3dState.selectedIds = nextIds;
          pkg3dState.zoom = 1.0;
          activatePrimaryTab('tab-guides', false);
          activateGuideSection('packagesSection', false);
          renderPackageVisualizer();
        });
        guideLinkWrap.appendChild(pkgBtn);
      }
      output.appendChild(guideLinkWrap);
    }

    if (decoded.catalogMatch) {
      var match = decoded.catalogMatch;
      var card = document.createElement('div');
      card.className = 'decoder-match-card';
      var info = document.createElement('div');
      info.className = 'decoder-match-info';
      var titleStrong = document.createElement('strong');
      titleStrong.textContent = match.number + ' (' + match.source + ')';
      var descSpan = document.createElement('span');
      descSpan.textContent = match.title + (match.metadata ? ' · ' + match.metadata : '');
      info.appendChild(titleStrong);
      info.appendChild(descSpan);

      var actions = document.createElement('div');
      actions.className = 'decoder-match-actions';
      var localBtn = createLocalPdfButton(match.number);
      if (localBtn) actions.appendChild(localBtn);
      if (match.url) {
        var openLink = document.createElement('a');
        openLink.className = 'open-pdf';
        openLink.href = match.url;
        openLink.target = '_blank';
        openLink.rel = 'noopener noreferrer';
        openLink.textContent = match.actionLabel || 'Open official record ↗';
        bindRecentTracking(openLink, match.number, match.url, match.source);
        actions.appendChild(openLink);
      }
      var searchBtn = document.createElement('button');
      searchBtn.type = 'button';
      searchBtn.className = 'export-button';
      searchBtn.textContent = 'Search in all';
      searchBtn.addEventListener('click', function () { openUnifiedSearch(match.number || decoded.baseNumber); });
      actions.appendChild(searchBtn);

      card.appendChild(info);
      card.appendChild(actions);
      output.appendChild(card);
    }

    if (activeTabId === 'tab-tools') syncUrlHash();
  }

  function runStandardsScanner() {
    var text = document.getElementById('scannerTextInput').value;
    var summaryEl = document.getElementById('scannerSummary');
    var wrapEl = document.getElementById('scannerResultsWrap');
    var tbody = document.getElementById('scannerResultsBody');
    var emptyEl = document.getElementById('scannerEmpty');
    var csvBtn = document.getElementById('exportScannerCsv');
    var mdBtn = document.getElementById('copyScannerMarkdown');

    var callouts = Tools.extractStandardCallouts(text);
    if (!callouts.length) {
      lastScannerAudit = null;
      summaryEl.hidden = true;
      wrapEl.hidden = true;
      emptyEl.hidden = !text.trim();
      csvBtn.disabled = true;
      mdBtn.disabled = true;
      return;
    }

    var audit = Tools.auditCallouts(callouts, ensureGlobalSearchIndex());
    lastScannerAudit = audit;
    emptyEl.hidden = true;
    csvBtn.disabled = false;
    mdBtn.disabled = false;

    summaryEl.replaceChildren();
    var pills = [
      { label: audit.summary.total + ' unique callout' + (audit.summary.total === 1 ? '' : 's'), cls: '' },
      { label: audit.summary.matched + ' current match' + (audit.summary.matched === 1 ? '' : 'es'), cls: 'is-matched' },
      { label: audit.summary.warnings + ' revision / status warning' + (audit.summary.warnings === 1 ? '' : 's'), cls: 'is-warning' },
      { label: audit.summary.unmatched + ' unmatched', cls: 'is-unmatched' }
    ];
    pills.forEach(function (p) {
      var span = document.createElement('span');
      span.className = 'scanner-pill' + (p.cls ? ' ' + p.cls : '');
      span.textContent = p.label;
      summaryEl.appendChild(span);
    });
    summaryEl.hidden = false;

    tbody.replaceChildren();
    var frag = document.createDocumentFragment();
    audit.items.forEach(function (item) {
      var tr = document.createElement('tr');

      var tdCallout = document.createElement('td');
      var codeSpan = document.createElement('span');
      codeSpan.className = 'scanner-callout-code';
      codeSpan.textContent = item.raw;
      tdCallout.appendChild(codeSpan);
      if (item.count > 1) {
        var cnt = document.createElement('span');
        cnt.className = 'scanner-callout-count';
        cnt.textContent = '×' + item.count;
        tdCallout.appendChild(cnt);
      }
      if (item.snippet) {
        var snip = document.createElement('div');
        snip.className = 'scanner-snippet';
        snip.textContent = item.snippet;
        tdCallout.appendChild(snip);
      }
      tr.appendChild(tdCallout);

      var tdStatus = document.createElement('td');
      var badge = document.createElement('span');
      badge.className = 'scanner-status-badge status-' + item.status;
      badge.textContent = item.status === 'matched' ? 'Matched' : item.status === 'warning' ? 'Check rev / status' : 'Unmatched';
      tdStatus.appendChild(badge);
      tr.appendChild(tdStatus);

      var tdNote = document.createElement('td');
      if (item.match) {
        var titleDiv = document.createElement('div');
        titleDiv.className = 'scanner-note-title';
        titleDiv.textContent = item.match.number + ' (' + item.match.source + ') — ' + item.match.title;
        tdNote.appendChild(titleDiv);
      }
      var noteDiv = document.createElement('div');
      noteDiv.className = 'scanner-note-text';
      noteDiv.textContent = item.note;
      tdNote.appendChild(noteDiv);
      tr.appendChild(tdNote);

      var tdActions = document.createElement('td');
      var actWrap = document.createElement('div');
      actWrap.className = 'row-actions';
      var localBtn = createLocalPdfButton(item.match ? item.match.number : item.raw);
      if (localBtn) actWrap.appendChild(localBtn);

      if (item.match && item.match.url) {
        var openEl = document.createElement('a');
        openEl.className = 'open-pdf';
        openEl.href = item.match.url;
        openEl.target = '_blank';
        openEl.rel = 'noopener noreferrer';
        openEl.textContent = 'Open ↗';
        bindRecentTracking(openEl, item.match.number, item.match.url, item.match.source);
        actWrap.appendChild(openEl);
      } else {
        var saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'copy-citation-button';
        saveBtn.textContent = '+ Save link';
        saveBtn.addEventListener('click', function () { openSavedLinkEditor({ number: item.raw }); });
        actWrap.appendChild(saveBtn);
      }

      var decodeBtn = document.createElement('button');
      decodeBtn.type = 'button';
      decodeBtn.className = 'copy-citation-button';
      decodeBtn.textContent = 'Decode';
      decodeBtn.addEventListener('click', function () {
        var decInput = document.getElementById('decoderInput');
        decInput.value = item.raw;
        renderPartDecoder();
        decInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      actWrap.appendChild(decodeBtn);

      tdActions.appendChild(actWrap);
      tr.appendChild(tdActions);
      frag.appendChild(tr);
    });
    tbody.appendChild(frag);
    wrapEl.hidden = false;
  }

  function handleScannerFile(file) {
    if (!file) return;
    if (file.size > 5000000) {
      showToast('Scanner file exceeds the 5 MB text limit.');
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      document.getElementById('scannerTextInput').value = String(reader.result || '');
      runStandardsScanner();
      showToast('Scanned "' + file.name + '" locally.');
    };
    reader.onerror = function () {
      showToast('Could not read "' + file.name + '".');
    };
    reader.readAsText(file);
  }

  function exportScannerCsv() {
    if (!lastScannerAudit || !lastScannerAudit.items.length) return;
    var headers = ['Cited Callout', 'Occurrences', 'Audit Status', 'Resolved Standard', 'Source', 'Audit Note', 'URL'];
    var rows = lastScannerAudit.items.map(function (i) {
      return [
        i.raw, String(i.count), i.status,
        i.match ? i.match.number : '',
        i.match ? i.match.source : '',
        i.note,
        i.match ? (i.match.url || '') : ''
      ];
    });
    Storage.downloadFile('standards-audit-report.csv', Utils.buildCsv(headers, rows), 'text/csv;charset=utf-8');
    showToast('Exported standards audit CSV (' + rows.length + ' callouts).');
  }

  function copyScannerMarkdown() {
    if (!lastScannerAudit || !lastScannerAudit.items.length) return;
    var headers = ['Cited Callout', 'Status', 'Resolved Standard', 'Audit Note', 'Link'];
    var rows = lastScannerAudit.items.map(function (i) {
      return [
        i.raw, i.status.toUpperCase(),
        i.match ? i.match.number + ' (' + i.match.source + ')' : '—',
        i.note,
        i.match && i.match.url ? i.match.url : ''
      ];
    });
    Storage.copyToClipboard(Utils.buildMarkdownTable(headers, rows)).then(function () {
      showToast('Copied Markdown audit table (' + rows.length + ' callouts).');
    }).catch(function () { showToast('Could not copy Markdown audit table.'); });
  }

  function renderLocalVaultBrowser() {
    var browser = document.getElementById('localVaultBrowser');
    var list = document.getElementById('localVaultList');
    var status = document.getElementById('localVaultStatus');
    var unlinkBtn = document.getElementById('unlinkLocalPdfFolder');
    var topbarPill = document.getElementById('topbarVaultStatus');

    if (!localPdfVault || !localPdfVault.count) {
      browser.hidden = true;
      unlinkBtn.hidden = true;
      topbarPill.hidden = true;
      status.classList.add('is-empty');
      status.textContent = 'No local PDF folder linked in this session.';
      return;
    }

    status.classList.remove('is-empty');
    status.textContent = 'Linked "' + localVaultFolderName + '" — ' + localPdfVault.count.toLocaleString() +
      ' local PDF' + (localPdfVault.count === 1 ? '' : 's') + ' indexed in browser memory. Matching cards now display Local PDF ↗.';
    unlinkBtn.hidden = false;
    browser.hidden = false;
    topbarPill.textContent = 'PDF Vault: ' + localPdfVault.count.toLocaleString();
    topbarPill.hidden = false;

    var query = document.getElementById('localVaultSearch').value.trim().toLocaleLowerCase();
    var filtered = localPdfVault.files.filter(function (entry) {
      if (!query) return true;
      return (entry.name + ' ' + entry.path).toLocaleLowerCase().indexOf(query) !== -1;
    }).slice(0, 100);

    list.replaceChildren();
    filtered.forEach(function (entry) {
      var li = document.createElement('li');
      li.className = 'local-vault-row';
      var info = document.createElement('div');
      info.className = 'local-vault-row-info';
      var nameEl = document.createElement('strong');
      nameEl.textContent = entry.name;
      var pathEl = document.createElement('span');
      pathEl.textContent = entry.path;
      info.appendChild(nameEl);
      info.appendChild(pathEl);

      var openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'local-pdf-badge';
      openBtn.textContent = 'Open PDF ↗';
      openBtn.addEventListener('click', function () {
        Storage.LocalPdfVault.openPdf(entry).then(function (fn) {
          showToast('Opened local PDF: ' + fn);
        }).catch(function () {
          showToast('Could not open local PDF.');
        });
      });

      li.appendChild(info);
      li.appendChild(openBtn);
      list.appendChild(li);
    });
  }

  function refreshTabsForVaultChange() {
    renderLocalVaultBrowser();
    if (initializedTabs['tab-standards']) renderIpcLibrary();
    if (initializedTabs['tab-jedec']) renderJedecLibrary();
    Object.keys(DOMAIN_TAB_CONFIG).forEach(function (tabId) {
      if (initializedTabs[tabId]) renderDomainReferences(tabId);
    });
    if (initializedTabs['tab-dla']) renderDlaTable();
    if (initializedTabs['tab-search']) renderGlobalSearch();
    if (initializedTabs['tab-links']) renderSavedLinks();
    if (lastScannerAudit) runStandardsScanner();
    if (document.getElementById('decoderInput').value.trim()) renderPartDecoder();
  }

  function applyLocalPdfVault(folderName, entries) {
    localVaultFolderName = folderName || 'Selected folder';
    localPdfVault = Tools.indexLocalPdfFiles(entries);
    refreshTabsForVaultChange();
    if (localPdfVault.count > 0) {
      showToast('Indexed ' + localPdfVault.count.toLocaleString() + ' local PDFs from "' + localVaultFolderName + '".');
    } else {
      showToast('No .pdf files were found in "' + localVaultFolderName + '".');
    }
  }

  function linkLocalPdfFolder() {
    if (Storage.LocalPdfVault.supportsDirectoryPicker()) {
      Storage.LocalPdfVault.pickFolder().then(function (res) {
        applyLocalPdfVault(res.folderName, res.entries);
      }).catch(function (error) {
        if (error && error.name === 'AbortError') return;
        document.getElementById('localPdfFolderInput').click();
      });
    } else {
      document.getElementById('localPdfFolderInput').click();
    }
  }

  function unlinkLocalPdfFolder() {
    localPdfVault = null;
    localVaultFolderName = '';
    document.getElementById('localPdfFolderInput').value = '';
    document.getElementById('localVaultSearch').value = '';
    refreshTabsForVaultChange();
    showToast('Disconnected local PDF folder.');
  }

  /* -------------------- Reference & Guides: Test Matcher, DLA Authority, Glossary -------------------- */

  function populateGuideFilters() {
    var matcherSelect = document.getElementById('matcherCategoryFilter');
    var prevMatcher = matcherSelect.value || 'all';
    matcherSelect.replaceChildren();
    var allDomains = document.createElement('option');
    allDomains.value = 'all';
    allDomains.textContent = 'All domains (' + FAILURE_TEST_MATCHER.length + ')';
    matcherSelect.appendChild(allDomains);
    var matcherCats = Array.from(new Set(FAILURE_TEST_MATCHER.map(function (m) { return m.category; })));
    matcherCats.forEach(function (cat) {
      var opt = document.createElement('option');
      opt.value = cat;
      var cnt = FAILURE_TEST_MATCHER.filter(function (m) { return m.category === cat; }).length;
      opt.textContent = cat + ' (' + cnt + ')';
      matcherSelect.appendChild(opt);
    });
    matcherSelect.value = matcherCats.indexOf(prevMatcher) !== -1 ? prevMatcher : 'all';

    var glossarySelect = document.getElementById('glossaryCategoryFilter');
    var prevGlossary = glossarySelect.value || 'all';
    glossarySelect.replaceChildren();
    var allCats = document.createElement('option');
    allCats.value = 'all';
    allCats.textContent = 'All categories (' + ENGINEERING_GLOSSARY.length + ')';
    glossarySelect.appendChild(allCats);
    var glossaryCats = Array.from(new Set(ENGINEERING_GLOSSARY.map(function (g) { return g.category; })))
      .sort(function (a, b) { return baseCollator.compare(a, b); });
    glossaryCats.forEach(function (cat) {
      var opt = document.createElement('option');
      opt.value = cat;
      var cnt = ENGINEERING_GLOSSARY.filter(function (g) { return g.category === cat; }).length;
      opt.textContent = cat + ' (' + cnt + ')';
      glossarySelect.appendChild(opt);
    });
    glossarySelect.value = glossaryCats.indexOf(prevGlossary) !== -1 ? prevGlossary : 'all';
  }

  function renderTestMatcher() {
    var query = document.getElementById('matcherSearchInput').value.trim();
    var terms = query ? query.toLocaleLowerCase().split(/\s+/).filter(Boolean) : [];
    var category = document.getElementById('matcherCategoryFilter').value || 'all';
    var matches = Tools.filterTestMatcher(FAILURE_TEST_MATCHER, query, category);
    var grid = document.getElementById('matcherGrid');
    grid.replaceChildren();

    matches.forEach(function (item) {
      var card = document.createElement('article');
      card.className = 'matcher-card';

      var badge = document.createElement('span');
      badge.className = 'jedec-family';
      badge.textContent = item.category;
      card.appendChild(badge);

      var title = document.createElement('h3');
      appendHighlightedText(title, item.mechanism, terms);
      card.appendChild(title);

      var symptoms = document.createElement('p');
      symptoms.className = 'matcher-symptoms';
      appendHighlightedText(symptoms, item.symptoms, terms);
      card.appendChild(symptoms);

      var env = document.createElement('p');
      env.className = 'matcher-env';
      env.textContent = 'Typical environments: ' + item.environments;
      card.appendChild(env);

      var list = document.createElement('ul');
      list.className = 'matcher-standards';
      item.standards.forEach(function (std) {
        var li = document.createElement('li');
        li.className = 'matcher-standard-row';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'related-standard-link';
        btn.textContent = std.number;
        btn.addEventListener('click', function () { openUnifiedSearch(std.number); });
        var role = document.createElement('span');
        role.textContent = std.role;
        li.appendChild(btn);
        li.appendChild(role);
        list.appendChild(li);
      });
      card.appendChild(list);
      grid.appendChild(card);
    });

    document.getElementById('matcherResultCount').textContent =
      'Showing ' + matches.length + ' of ' + FAILURE_TEST_MATCHER.length + ' failure-mechanism & test-method mappings';
    document.getElementById('matcherEmpty').hidden = matches.length > 0;
    if (activeTabId === 'tab-guides') syncUrlHash();
  }

  function renderDlaAuthorityGuide() {
    var container = document.getElementById('dlaAuthorityGrid');
    container.replaceChildren();
    var guideItems = Tools.buildDlaAuthorityGuide(DLA_DOCUMENT_AUTHORITY, documents);
    var tiers = [];
    var byTier = new Map();
    guideItems.forEach(function (item) {
      if (!byTier.has(item.tier)) {
        byTier.set(item.tier, []);
        tiers.push(item.tier);
      }
      byTier.get(item.tier).push(item);
    });

    tiers.forEach(function (tierName) {
      var group = document.createElement('div');
      group.className = 'authority-tier-group';
      var heading = document.createElement('h3');
      heading.textContent = tierName;
      group.appendChild(heading);

      var grid = document.createElement('div');
      grid.className = 'authority-grid';
      byTier.get(tierName).forEach(function (item) {
        var card = document.createElement('article');
        card.className = 'authority-card';

        var top = document.createElement('div');
        top.className = 'authority-card-top';
        var code = document.createElement('span');
        code.className = 'authority-code';
        code.textContent = item.codeLabel;
        var count = document.createElement('span');
        count.className = 'authority-count';
        count.textContent = item.count.toLocaleString() + ' indexed';
        top.appendChild(code);
        top.appendChild(count);
        card.appendChild(top);

        var name = document.createElement('h4');
        name.textContent = item.name;
        card.appendChild(name);

        var auth = document.createElement('span');
        auth.className = 'authority-badge';
        auth.textContent = item.authority;
        card.appendChild(auth);

        var desc = document.createElement('p');
        desc.className = 'authority-desc';
        desc.textContent = item.whenToUse;
        card.appendChild(desc);

        var browse = document.createElement('button');
        browse.type = 'button';
        browse.className = 'authority-browse';
        browse.textContent = item.count > 0
          ? 'Browse ' + item.count.toLocaleString() + ' in DLA tab →'
          : 'Open DLA tab →';
        browse.addEventListener('click', function () {
          activatePrimaryTab('tab-dla', false);
          searchInput.value = '';
          fscFilter.value = 'all';
          showDlaFavorites = false;
          typeFilter.value = item.type;
          visibleLimit = PAGE_SIZE;
          renderDlaTable();
          searchInput.focus();
        });
        card.appendChild(browse);
        grid.appendChild(card);
      });
      group.appendChild(grid);
      container.appendChild(group);
    });
  }

  function renderGlossary() {
    var query = document.getElementById('glossarySearchInput').value.trim();
    var terms = query ? query.toLocaleLowerCase().split(/\s+/).filter(Boolean) : [];
    var category = document.getElementById('glossaryCategoryFilter').value || 'all';
    var matches = Tools.filterGlossary(ENGINEERING_GLOSSARY, query, category);
    var grid = document.getElementById('glossaryGrid');
    grid.replaceChildren();

    matches.forEach(function (entry) {
      var card = document.createElement('article');
      card.className = 'glossary-card';

      var top = document.createElement('div');
      top.className = 'glossary-card-top';
      var termEl = document.createElement('span');
      termEl.className = 'glossary-term';
      appendHighlightedText(termEl, entry.term, terms);
      var catEl = document.createElement('span');
      catEl.className = 'industry-reference-kind';
      catEl.textContent = entry.category;
      top.appendChild(termEl);
      top.appendChild(catEl);
      card.appendChild(top);

      var exp = document.createElement('p');
      exp.className = 'glossary-expansion';
      appendHighlightedText(exp, entry.expansion, terms);
      card.appendChild(exp);

      var def = document.createElement('p');
      def.className = 'glossary-def';
      appendHighlightedText(def, entry.definition, terms);
      card.appendChild(def);

      appendRelatedStandards(card, entry.standards);
      grid.appendChild(card);
    });

    document.getElementById('glossaryResultCount').textContent =
      'Showing ' + matches.length + ' of ' + ENGINEERING_GLOSSARY.length + ' acronyms & engineering terms';
    document.getElementById('glossaryEmpty').hidden = matches.length > 0;
    if (activeTabId === 'tab-guides') syncUrlHash();
  }

  function createStandardChipButton(stdNumber) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'related-standard-link';
    btn.textContent = stdNumber;
    btn.addEventListener('click', function () { openUnifiedSearch(stdNumber); });
    return btn;
  }

  function renderEquivalencyMatrix() {
    var input = document.getElementById('equivSearchInput');
    var query = input ? input.value.trim() : '';
    var terms = query ? query.toLocaleLowerCase().split(/\s+/).filter(Boolean) : [];
    var rows = Tools.filterEquivalencyMatrix(STANDARD_EQUIVALENCY_MATRIX, query);
    var tbody = document.getElementById('equivTableBody');
    tbody.replaceChildren();

    var columns = ['dod', 'nasa', 'ecss', 'ipcJedec', 'autoAvionics'];
    rows.forEach(function (row) {
      var tr = document.createElement('tr');

      var domainTd = document.createElement('td');
      domainTd.className = 'equiv-domain-cell';
      var strong = document.createElement('strong');
      appendHighlightedText(strong, row.domain, terms);
      var note = document.createElement('span');
      appendHighlightedText(note, row.note, terms);
      domainTd.appendChild(strong);
      domainTd.appendChild(note);
      tr.appendChild(domainTd);

      columns.forEach(function (colKey) {
        var td = document.createElement('td');
        var list = document.createElement('div');
        list.className = 'equiv-chip-list';
        (row[colKey] || []).forEach(function (stdNumber) {
          list.appendChild(createStandardChipButton(stdNumber));
        });
        td.appendChild(list);
        tr.appendChild(td);
      });

      tbody.appendChild(tr);
    });

    document.getElementById('equivResultCount').textContent =
      'Showing ' + rows.length + ' of ' + STANDARD_EQUIVALENCY_MATRIX.length + ' cross-ecosystem domains';
    document.getElementById('equivEmpty').hidden = rows.length > 0;
  }

  var specComparatorInitialized = false;
  var activeGraphFocusId = 'MIL-PRF-55681';
  var lastSpecComparison = null;
  var lastGraphSelectionId = '';
  var activeCompPillar = 'all';

  function populateSpecSelectOptions(selectEl) {
    if (!selectEl) return;
    selectEl.replaceChildren();
    var domains = [];
    var byDomain = Object.create(null);
    SPEC_COMPARISON_PROFILES.forEach(function (p) {
      if (!byDomain[p.domain]) {
        byDomain[p.domain] = [];
        domains.push(p.domain);
      }
      byDomain[p.domain].push(p);
    });
    domains.forEach(function (dom) {
      var group = document.createElement('optgroup');
      group.label = dom;
      byDomain[dom].forEach(function (p) {
        var opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.id + ' (' + p.ecosystem + ')';
        group.appendChild(opt);
      });
      selectEl.appendChild(group);
    });
  }

  function initSpecComparator() {
    if (specComparatorInitialized) return;
    var selA = document.getElementById('compSpecASelect');
    var selB = document.getElementById('compSpecBSelect');
    var focusSel = document.getElementById('compGraphFocusSelect');
    var presetBar = document.getElementById('compPresetBar');
    if (!selA || !selB || !focusSel || !presetBar) return;

    populateSpecSelectOptions(selA);
    populateSpecSelectOptions(selB);
    populateSpecSelectOptions(focusSel);

    selA.value = 'MIL-PRF-55681';
    selB.value = 'MIL-PRF-123';
    focusSel.value = 'MIL-PRF-55681';
    activeGraphFocusId = 'MIL-PRF-55681';

    presetBar.replaceChildren();
    SPEC_COMPARISON_PRESETS.forEach(function (preset) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ghost-btn comp-preset-btn';
      btn.textContent = preset.label;
      btn.addEventListener('click', function () {
        selA.value = preset.a;
        selB.value = preset.b;
        activeGraphFocusId = preset.a;
        focusSel.value = preset.a;
        renderSpecComparator();
      });
      presetBar.appendChild(btn);
    });

    specComparatorInitialized = true;
  }

  function inspectGraphNode(node) {
    if (!node) return;
    lastGraphSelectionId = node.id;
    var titleEl = document.getElementById('compInspTitle');
    var metaEl = document.getElementById('compInspMeta');
    var descEl = document.getElementById('compInspDesc');
    var actionsEl = document.getElementById('compInspActions');
    if (!titleEl || !metaEl || !descEl || !actionsEl) return;

    titleEl.textContent = node.label;
    metaEl.textContent = (node.ecosystem || '') + (node.relation ? ' · ' + node.relation : '');
    descEl.textContent = node.description || '';
    actionsEl.replaceChildren();

    if (node.inComparator && node.group !== 'center') {
      var centerBtn = document.createElement('button');
      centerBtn.type = 'button';
      centerBtn.className = 'primary-btn';
      centerBtn.textContent = 'Center graph here';
      centerBtn.addEventListener('click', function () {
        activeGraphFocusId = node.id;
        var focusSel = document.getElementById('compGraphFocusSelect');
        if (focusSel) focusSel.value = node.id;
        renderSpecRelationshipGraph();
      });
      actionsEl.appendChild(centerBtn);

      var setABtn = document.createElement('button');
      setABtn.type = 'button';
      setABtn.className = 'ghost-btn';
      setABtn.textContent = 'Load as Spec A';
      setABtn.addEventListener('click', function () {
        var selA = document.getElementById('compSpecASelect');
        if (selA) {
          selA.value = node.id;
          activeGraphFocusId = node.id;
          var focusSel = document.getElementById('compGraphFocusSelect');
          if (focusSel) focusSel.value = node.id;
          renderSpecComparator();
        }
      });
      actionsEl.appendChild(setABtn);

      var setBBtn = document.createElement('button');
      setBBtn.type = 'button';
      setBBtn.className = 'ghost-btn';
      setBBtn.textContent = 'Load as Spec B';
      setBBtn.addEventListener('click', function () {
        var selB = document.getElementById('compSpecBSelect');
        if (selB) {
          selB.value = node.id;
          renderSpecComparator();
        }
      });
      actionsEl.appendChild(setBBtn);
    }

    if (node.url) {
      var extLink = document.createElement('a');
      extLink.className = 'primary-btn';
      extLink.href = node.url;
      extLink.target = '_blank';
      extLink.rel = 'noopener noreferrer';
      extLink.textContent = 'Open Application Note ↗';
      actionsEl.appendChild(extLink);
    }

    if (node.actionType === 'method') {
      var tmBtn = document.createElement('button');
      tmBtn.type = 'button';
      tmBtn.className = 'primary-btn';
      tmBtn.textContent = 'Open in Test Methods →';
      tmBtn.addEventListener('click', function () {
        var tmInput = document.getElementById('testMethodSearchInput');
        if (tmInput) {
          var codeMatch = String(node.methodQuery || node.label).match(/(?:TM\s*|Sec\s*|CE|RE|CS|RS)(\d+(?:\.\d+)?)/i);
          tmInput.value = codeMatch ? codeMatch[0].replace(/^TM\s*/i, '') : node.label;
        }
        activatePrimaryTab('tab-methods', false);
        if (typeof renderTestMethods === 'function') renderTestMethods();
      });
      actionsEl.appendChild(tmBtn);
    } else {
      var searchBtn = document.createElement('button');
      searchBtn.type = 'button';
      searchBtn.className = 'ghost-btn';
      searchBtn.textContent = 'Search all catalogs →';
      searchBtn.addEventListener('click', function () {
        openInGlobalSearch(node.label);
      });
      actionsEl.appendChild(searchBtn);
    }
  }

  function renderSpecRelationshipGraph() {
    var svg = document.getElementById('compRelationshipSvg');
    if (!svg) return;
    while (svg.firstChild) svg.removeChild(svg.firstChild);

    var opts = {
      includeCounterparts: document.getElementById('compLayerSpecs') ? document.getElementById('compLayerSpecs').checked : true,
      includeTestMethods: document.getElementById('compLayerMethods') ? document.getElementById('compLayerMethods').checked : true,
      includeAppNotes: document.getElementById('compLayerNotes') ? document.getElementById('compLayerNotes').checked : true,
      depth: (document.getElementById('compGraphDepth') && document.getElementById('compGraphDepth').checked) ? 2 : 1
    };
    var graph = Tools.buildSpecRelationshipGraph(
      activeGraphFocusId,
      SPEC_COMPARISON_PROFILES,
      RELATED_STANDARDS,
      STATIC_INDUSTRY_REFERENCES,
      opts
    );
    if (!graph || !graph.nodes.length) return;

    var ns = 'http://www.w3.org/2000/svg';
    var nodeById = Object.create(null);
    graph.nodes.forEach(function (n) { nodeById[n.id] = n; });

    // Subtle orbit rings
    [128, 212].forEach(function (r) {
      var ring = document.createElementNS(ns, 'circle');
      ring.setAttribute('cx', '430');
      ring.setAttribute('cy', '260');
      ring.setAttribute('r', String(r));
      ring.setAttribute('class', 'comp-svg-orbit');
      svg.appendChild(ring);
    });

    // Edges
    graph.edges.forEach(function (edge) {
      var from = nodeById[edge.from];
      var to = nodeById[edge.to];
      if (!from || !to) return;
      var line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', String(from.x));
      line.setAttribute('y1', String(from.y));
      line.setAttribute('x2', String(to.x));
      line.setAttribute('y2', String(to.y));
      line.setAttribute('class', 'comp-svg-edge comp-svg-edge-' + edge.group);
      if (edge.dashed) line.setAttribute('stroke-dasharray', '5 4');
      svg.appendChild(line);
    });

    // Nodes
    graph.nodes.forEach(function (node) {
      var g = document.createElementNS(ns, 'g');
      g.setAttribute('class', 'comp-svg-node comp-svg-node-' + node.group + (lastGraphSelectionId === node.id ? ' is-selected' : ''));
      g.setAttribute('transform', 'translate(' + node.x + ',' + node.y + ')');
      g.setAttribute('tabindex', '0');
      g.setAttribute('role', 'button');
      g.setAttribute('aria-label', node.label + ' (' + node.sublabel + ')');

      var circle = document.createElementNS(ns, 'circle');
      circle.setAttribute('r', String(node.radius));
      g.appendChild(circle);

      var text = document.createElementNS(ns, 'text');
      text.setAttribute('y', String(node.radius + 14));
      text.setAttribute('text-anchor', 'middle');
      text.setAttribute('class', 'comp-svg-label');
      text.textContent = node.label.length > 22 ? node.label.slice(0, 20) + '…' : node.label;
      g.appendChild(text);

      var badge = document.createElementNS(ns, 'text');
      badge.setAttribute('y', '4');
      badge.setAttribute('text-anchor', 'middle');
      badge.setAttribute('class', 'comp-svg-badge');
      badge.textContent = node.group === 'center' ? 'FOCUS' : node.group === 'spec' ? 'SPEC' : node.group === 'method' ? 'TM' : 'APP';
      g.appendChild(badge);

      var selectHandler = function () {
        inspectGraphNode(node);
        Array.prototype.forEach.call(svg.querySelectorAll('.comp-svg-node'), function (el) {
          el.classList.remove('is-selected');
        });
        g.classList.add('is-selected');
      };
      g.addEventListener('click', selectHandler);
      g.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          selectHandler();
        }
      });

      svg.appendChild(g);
    });

    inspectGraphNode(nodeById[lastGraphSelectionId] || graph.nodes[0]);
  }

  function renderSpecComparator() {
    initSpecComparator();
    var selA = document.getElementById('compSpecASelect');
    var selB = document.getElementById('compSpecBSelect');
    var diffOnlyEl = document.getElementById('compDiffOnlyToggle');
    var tbody = document.getElementById('compTableBody');
    var banner = document.getElementById('compSummaryBanner');
    var scoreGrid = document.getElementById('compScoreGrid');
    var riskGrid = document.getElementById('compRiskGrid');
    var upscreenBox = document.getElementById('compUpscreenBox');
    if (!selA || !selB || !tbody || !banner || !riskGrid) return;

    var comparison = Tools.compareSpecs(SPEC_COMPARISON_PROFILES, selA.value, selB.value);
    if (!comparison) return;
    lastSpecComparison = comparison;

    document.getElementById('compColAHeader').textContent = comparison.specA.id + ' (' + comparison.specA.ecosystem + ')';
    document.getElementById('compColBHeader').textContent = comparison.specB.id + ' (' + comparison.specB.ecosystem + ')';

    banner.className = 'comp-summary-banner ' + (comparison.counts.criticalGap > 0 ? 'has-critical' : 'no-critical');
    banner.replaceChildren();
    var sumStrong = document.createElement('strong');
    sumStrong.textContent = comparison.summary;
    var sumCounts = document.createElement('span');
    sumCounts.className = 'comp-summary-counts';
    sumCounts.textContent = comparison.counts.criticalGap + ' critical gaps · ' + comparison.counts.delta + ' deltas · ' + comparison.counts.match + ' aligned';
    banner.appendChild(sumStrong);
    banner.appendChild(sumCounts);

    if (scoreGrid) {
      scoreGrid.replaceChildren();
      var pillars = [
        { key: 'qual', label: 'Qualification & QCI' },
        { key: 'screening', label: '100% Screening' },
        { key: 'materials', label: 'Materials & Finish' },
        { key: 'radiation', label: 'Radiation & RHA' },
        { key: 'reliability', label: 'DPA & Life Test' }
      ];
      pillars.forEach(function (pl) {
        var card = document.createElement('div');
        card.className = 'comp-score-card';
        var title = document.createElement('div');
        title.className = 'comp-score-title';
        title.textContent = pl.label;
        card.appendChild(title);

        [
          { label: comparison.specA.id, val: comparison.scoresA[pl.key], cls: 'is-a' },
          { label: comparison.specB.id, val: comparison.scoresB[pl.key], cls: 'is-b' }
        ].forEach(function (item) {
          var row = document.createElement('div');
          row.className = 'comp-score-row';
          var name = document.createElement('span');
          name.className = 'comp-score-name';
          name.textContent = item.label;
          var barWrap = document.createElement('div');
          barWrap.className = 'comp-score-bar';
          var barFill = document.createElement('span');
          barFill.className = item.cls;
          barFill.style.width = String((item.val / 5) * 100) + '%';
          barWrap.appendChild(barFill);
          var num = document.createElement('span');
          num.className = 'comp-score-num';
          num.textContent = item.val + '/5';
          row.appendChild(name);
          row.appendChild(barWrap);
          row.appendChild(num);
          card.appendChild(row);
        });
        scoreGrid.appendChild(card);
      });
    }

    var radarSvg = document.getElementById('compRadarSvg');
    if (radarSvg) {
      while (radarSvg.firstChild) radarSvg.removeChild(radarSvg.firstChild);
      var rns = 'http://www.w3.org/2000/svg';
      var rcx = 130;
      var rcy = 112;
      var rMax = 76;
      var axes = [
        { key: 'qual', label: 'Qual' },
        { key: 'screening', label: 'Screen' },
        { key: 'materials', label: 'Mat' },
        { key: 'radiation', label: 'Rad' },
        { key: 'reliability', label: 'Rel' }
      ];
      [1, 2, 3, 4, 5].forEach(function (lvl) {
        var pts = axes.map(function (ax, idx) {
          var ang = -Math.PI / 2 + (idx * 2 * Math.PI) / 5;
          var r = (lvl / 5) * rMax;
          return (rcx + r * Math.cos(ang)).toFixed(1) + ',' + (rcy + r * Math.sin(ang)).toFixed(1);
        }).join(' ');
        var poly = document.createElementNS(rns, 'polygon');
        poly.setAttribute('points', pts);
        poly.setAttribute('class', 'comp-radar-grid');
        radarSvg.appendChild(poly);
      });
      axes.forEach(function (ax, idx) {
        var ang = -Math.PI / 2 + (idx * 2 * Math.PI) / 5;
        var x2 = rcx + rMax * Math.cos(ang);
        var y2 = rcy + rMax * Math.sin(ang);
        var line = document.createElementNS(rns, 'line');
        line.setAttribute('x1', String(rcx));
        line.setAttribute('y1', String(rcy));
        line.setAttribute('x2', x2.toFixed(1));
        line.setAttribute('y2', y2.toFixed(1));
        line.setAttribute('class', 'comp-radar-axis');
        radarSvg.appendChild(line);

        var lx = rcx + (rMax + 16) * Math.cos(ang);
        var ly = rcy + (rMax + 14) * Math.sin(ang) + 3;
        var lbl = document.createElementNS(rns, 'text');
        lbl.setAttribute('x', lx.toFixed(1));
        lbl.setAttribute('y', ly.toFixed(1));
        lbl.setAttribute('text-anchor', 'middle');
        lbl.setAttribute('class', 'comp-radar-label');
        lbl.textContent = ax.label;
        radarSvg.appendChild(lbl);
      });
      [
        { scores: comparison.scoresB, cls: 'comp-radar-poly-b' },
        { scores: comparison.scoresA, cls: 'comp-radar-poly-a' }
      ].forEach(function (series) {
        var pts = axes.map(function (ax, idx) {
          var ang = -Math.PI / 2 + (idx * 2 * Math.PI) / 5;
          var val = Math.max(0.5, Math.min(5, series.scores[ax.key] || 1));
          var r = (val / 5) * rMax;
          return (rcx + r * Math.cos(ang)).toFixed(1) + ',' + (rcy + r * Math.sin(ang)).toFixed(1);
        }).join(' ');
        var poly = document.createElementNS(rns, 'polygon');
        poly.setAttribute('points', pts);
        poly.setAttribute('class', series.cls);
        radarSvg.appendChild(poly);
      });
    }

    riskGrid.replaceChildren();
    [comparison.specA, comparison.specB].forEach(function (spec, idx) {
      var card = document.createElement('div');
      card.className = 'comp-risk-card';
      var heading = document.createElement('strong');
      heading.textContent = (idx === 0 ? 'Spec A Risk Note — ' : 'Spec B Risk Note — ') + spec.id;
      var body = document.createElement('p');
      body.textContent = spec.keyGapsAndRisks;
      card.appendChild(heading);
      card.appendChild(body);
      riskGrid.appendChild(card);
    });

    if (upscreenBox) {
      upscreenBox.replaceChildren();
      if (comparison.upscreeningChecklist && comparison.upscreeningChecklist.length) {
        upscreenBox.hidden = false;
        var upHead = document.createElement('strong');
        upHead.textContent = 'Upscreening & Gap-Closure Action Plan (' + comparison.upscreeningChecklist.length + ' gates)';
        upscreenBox.appendChild(upHead);
        var ul = document.createElement('ul');
        comparison.upscreeningChecklist.forEach(function (step) {
          var li = document.createElement('li');
          li.textContent = step;
          ul.appendChild(li);
        });
        upscreenBox.appendChild(ul);
      } else {
        upscreenBox.hidden = true;
      }
    }

    var diffOnly = !!(diffOnlyEl && diffOnlyEl.checked);
    var rowSearchEl = document.getElementById('compRowSearchInput');
    var rowQuery = rowSearchEl ? rowSearchEl.value.trim().toLowerCase() : '';
    tbody.replaceChildren();
    comparison.rows.forEach(function (row) {
      if (activeCompPillar !== 'all' && row.pillar !== activeCompPillar) return;
      if (diffOnly && row.status === 'match') return;
      if (rowQuery) {
        var hay = (row.pillarLabel + ' ' + row.label + ' ' + row.valA + ' ' + row.valB + ' ' + row.impact).toLowerCase();
        if (hay.indexOf(rowQuery) === -1) return;
      }
      var tr = document.createElement('tr');
      tr.className = 'comp-row comp-row-' + row.status;

      var dimTd = document.createElement('td');
      dimTd.className = 'comp-dim-cell';
      var pilTag = document.createElement('span');
      pilTag.className = 'comp-pillar-tag';
      pilTag.textContent = row.pillarLabel;
      var dimStrong = document.createElement('strong');
      dimStrong.textContent = row.label;
      dimTd.appendChild(pilTag);
      dimTd.appendChild(dimStrong);
      tr.appendChild(dimTd);

      var aTd = document.createElement('td');
      aTd.textContent = row.valA;
      tr.appendChild(aTd);

      var bTd = document.createElement('td');
      bTd.textContent = row.valB;
      tr.appendChild(bTd);

      var statusTd = document.createElement('td');
      var badge = document.createElement('span');
      badge.className = 'comp-status-badge comp-status-' + row.status;
      badge.textContent = row.status === 'critical-gap' ? 'Critical Gap' : row.status === 'delta' ? 'Delta' : 'Aligned';
      var impact = document.createElement('div');
      impact.className = 'comp-impact-note';
      impact.textContent = row.impact;
      statusTd.appendChild(badge);
      statusTd.appendChild(impact);
      tr.appendChild(statusTd);

      tbody.appendChild(tr);
    });

    renderSpecRelationshipGraph();
  }

  function copySpecComparatorMarkdown() {
    if (!lastSpecComparison) return;
    var md = Tools.exportSpecComparisonMarkdown(lastSpecComparison);
    if (!md) return;
    copyTextWithToast(md, 'Copied spec comparison Markdown.');
  }

  function exportSpecComparatorCsv() {
    if (!lastSpecComparison) return;
    var csv = Tools.exportSpecComparisonCsv(lastSpecComparison);
    if (!csv) return;
    var name = 'spec-comparison-' + lastSpecComparison.specA.id.replace(/[^a-z0-9_-]+/gi, '_') + '-vs-' + lastSpecComparison.specB.id.replace(/[^a-z0-9_-]+/gi, '_') + '.csv';
    downloadTextFile(name, csv, 'text/csv;charset=utf-8');
  }

  function buildCheatTable(headers, rows, cellRenderer) {
    var wrap = document.createElement('div');
    wrap.className = 'table-wrap';
    var table = document.createElement('table');
    table.className = 'cheat-sheet-table';
    var thead = document.createElement('thead');
    var headRow = document.createElement('tr');
    headers.forEach(function (h) {
      var th = document.createElement('th');
      th.scope = 'col';
      th.textContent = h;
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    var tbody = document.createElement('tbody');
    rows.forEach(function (row) {
      var tr = document.createElement('tr');
      cellRenderer(tr, row);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  function appendCell(tr, text, bold) {
    var td = document.createElement('td');
    if (bold) {
      var strong = document.createElement('strong');
      strong.textContent = text;
      td.appendChild(strong);
    } else {
      td.textContent = text;
    }
    tr.appendChild(td);
  }

  function renderCheatSheet(sheetId) {
    activeCheatSheet = sheetId || 'assurance';
    var tabs = document.querySelectorAll('.cheat-sheet-tab');
    Array.prototype.forEach.call(tabs, function (btn) {
      var selected = btn.getAttribute('data-sheet') === activeCheatSheet;
      btn.setAttribute('aria-selected', selected ? 'true' : 'false');
    });

    var container = document.getElementById('cheatSheetBody');
    container.replaceChildren();

    if (activeCheatSheet === 'assurance') {
      var h1 = document.createElement('h3');
      h1.className = 'cheat-sheet-subheading';
      h1.textContent = 'DLA QML Classes & NASA EEE-INST-002 Assurance Levels';
      container.appendChild(h1);
      container.appendChild(buildCheatTable(
        ['Assurance Tier', 'Governing Spec', 'Package', 'Screening & Controls', 'Typical Mission Profile'],
        ENGINEERING_CHEAT_SHEETS.assuranceTiers || [],
        function (tr, row) {
          appendCell(tr, row.tier, true);
          var specTd = document.createElement('td');
          specTd.appendChild(createStandardChipButton(row.spec));
          tr.appendChild(specTd);
          appendCell(tr, row.packageType, false);
          appendCell(tr, row.screening, false);
          appendCell(tr, row.typicalUse, false);
        }
      ));

      var h2 = document.createElement('h3');
      h2.className = 'cheat-sheet-subheading';
      h2.textContent = 'SMD Radiation Hardness Assurance (RHA) Designators (MIL-PRF-38535)';
      container.appendChild(h2);
      var rhaGrid = document.createElement('div');
      rhaGrid.className = 'rha-grid';
      (ENGINEERING_CHEAT_SHEETS.rhaLevels || []).forEach(function (rha) {
        var card = document.createElement('div');
        card.className = 'rha-card';
        var top = document.createElement('div');
        top.className = 'rha-card-top';
        var code = document.createElement('span');
        code.className = 'rha-code';
        code.textContent = rha.code;
        var dose = document.createElement('span');
        dose.className = 'rha-dose';
        dose.textContent = rha.dose;
        top.appendChild(code);
        top.appendChild(dose);
        var note = document.createElement('p');
        note.className = 'rha-note';
        note.textContent = rha.note;
        card.appendChild(top);
        card.appendChild(note);
        rhaGrid.appendChild(card);
      });
      container.appendChild(rhaGrid);
    } else if (activeCheatSheet === 'ipc') {
      var ipcLinks = document.createElement('div');
      ipcLinks.className = 'cheat-sheet-links';
      var lbl = document.createElement('span');
      lbl.textContent = 'Governing standards:';
      ipcLinks.appendChild(lbl);
      ['IPC-6012', 'IPC-6012ES', 'J-STD-001', 'J-STD-001ES', 'IPC-A-610', 'IPC-A-600'].forEach(function (s) {
        ipcLinks.appendChild(createStandardChipButton(s));
      });
      container.appendChild(ipcLinks);

      container.appendChild(buildCheatTable(
        ['Criterion', 'Class 1 (General)', 'Class 2 (Dedicated)', 'Class 3 (High-Rel)', 'Class 3 + Space Addendum'],
        ENGINEERING_CHEAT_SHEETS.ipcClasses || [],
        function (tr, row) {
          appendCell(tr, row.criterion, true);
          appendCell(tr, row.class1, false);
          appendCell(tr, row.class2, false);
          appendCell(tr, row.class3, false);
          appendCell(tr, row.space, false);
        }
      ));
    } else if (activeCheatSheet === 'msl') {
      var mslLinks = document.createElement('div');
      mslLinks.className = 'cheat-sheet-links';
      var mslLbl = document.createElement('span');
      mslLbl.textContent = 'Governing standards:';
      mslLinks.appendChild(mslLbl);
      ['J-STD-020F', 'J-STD-033D', 'JESD22-A113J', 'IPC-1602'].forEach(function (s) {
        mslLinks.appendChild(createStandardChipButton(s));
      });
      container.appendChild(mslLinks);

      container.appendChild(buildCheatTable(
        ['MSL', 'Floor Life (Out of Bag)', 'Factory Conditions', 'Standard Soak (J-STD-020)', 'Shop-Floor Handling & Baking'],
        ENGINEERING_CHEAT_SHEETS.mslTable || [],
        function (tr, row) {
          appendCell(tr, row.level, true);
          appendCell(tr, row.floorLife, true);
          appendCell(tr, row.conditions, false);
          appendCell(tr, row.soak, false);
          appendCell(tr, row.handling, false);
        }
      ));

      var mslNote = document.createElement('p');
      mslNote.className = 'cheat-sheet-note';
      mslNote.textContent = 'Note: Actual bake times and temperatures (e.g., 125 °C vs. 40 °C low-temp reel bake) depend on package thickness and carrier tape rating — consult J-STD-033D Table 4-1 before baking.';
      container.appendChild(mslNote);
    } else if (activeCheatSheet === 'finishes') {
      var fHead = document.createElement('h3');
      fHead.className = 'cheat-sheet-subheading';
      fHead.textContent = 'PCB Surface Finishes Comparison';
      container.appendChild(fHead);
      container.appendChild(buildCheatTable(
        ['Surface Finish', 'Spec', 'Flatness / Fine Pitch', 'Wire-Bondable', 'Shelf Life', 'Key Reliability Watch-Out'],
        ENGINEERING_CHEAT_SHEETS.surfaceFinishes || [],
        function (tr, row) {
          appendCell(tr, row.finish, true);
          var specTd = document.createElement('td');
          specTd.appendChild(createStandardChipButton(row.spec));
          tr.appendChild(specTd);
          appendCell(tr, row.flatness, false);
          appendCell(tr, row.wireBond, false);
          appendCell(tr, row.shelfLife, false);
          appendCell(tr, row.watchOut, false);
        }
      ));

      var vHead = document.createElement('h3');
      vHead.className = 'cheat-sheet-subheading';
      vHead.textContent = 'IPC-4761 Via Protection Types (I – VII)';
      container.appendChild(vHead);
      var viaLinks = document.createElement('div');
      viaLinks.className = 'cheat-sheet-links';
      var viaLbl = document.createElement('span');
      viaLbl.textContent = 'Governing specs:';
      viaLinks.appendChild(viaLbl);
      ['IPC-4761', 'IPC-2226', 'IPC-SM-840', 'IPC-6012'].forEach(function (s) {
        viaLinks.appendChild(createStandardChipButton(s));
      });
      container.appendChild(viaLinks);
      container.appendChild(buildCheatTable(
        ['Type', 'Name', 'Construction', 'When to Specify'],
        ENGINEERING_CHEAT_SHEETS.viaTypes || [],
        function (tr, row) {
          appendCell(tr, row.type, true);
          appendCell(tr, row.name, true);
          appendCell(tr, row.structure, false);
          appendCell(tr, row.whenToUse, false);
        }
      ));
    } else if (activeCheatSheet === 'screening') {
      var sLinks = document.createElement('div');
      sLinks.className = 'cheat-sheet-links';
      var sLbl = document.createElement('span');
      sLbl.textContent = 'Governing standards:';
      sLinks.appendChild(sLbl);
      ['MIL-STD-883', 'MIL-PRF-38535', 'MIL-STD-750', 'MIL-PRF-19500', 'JS-002-2025'].forEach(function (s) {
        sLinks.appendChild(createStandardChipButton(s));
      });
      container.appendChild(sLinks);

      var hFlow = document.createElement('h3');
      hFlow.className = 'cheat-sheet-subheading';
      hFlow.textContent = 'MIL-STD-883 TM 5004 — 100% Screening Flow (Class B / QML-Q vs. Class S / QML-V)';
      container.appendChild(hFlow);
      container.appendChild(buildCheatTable(
        ['Screening Step', 'Test Method', 'Class B (QML-Q / M)', 'Class S (QML-V Spaceflight)'],
        ENGINEERING_CHEAT_SHEETS.screeningFlow883 || [],
        function (tr, row) {
          appendCell(tr, row.step, true);
          var mTd = document.createElement('td');
          mTd.appendChild(createStandardChipButton(row.method));
          tr.appendChild(mTd);
          appendCell(tr, row.classB, false);
          appendCell(tr, row.classS, false);
        }
      ));

      var hQci = document.createElement('h3');
      hQci.className = 'cheat-sheet-subheading';
      hQci.textContent = 'MIL-STD-883 TM 5005 — Qualification & Quality Conformance Inspection (Groups A–E)';
      container.appendChild(hQci);
      container.appendChild(buildCheatTable(
        ['Group', 'Scope', 'Frequency', 'Representative Tests', 'Key Methods'],
        ENGINEERING_CHEAT_SHEETS.qciGroups883 || [],
        function (tr, row) {
          appendCell(tr, row.group, true);
          appendCell(tr, row.scope, true);
          appendCell(tr, row.frequency, false);
          appendCell(tr, row.keyTests, false);
          var methodsTd = document.createElement('td');
          var wrap = document.createElement('div');
          wrap.className = 'equiv-chip-list';
          (row.methods || []).forEach(function (mName) {
            wrap.appendChild(createStandardChipButton(mName));
          });
          methodsTd.appendChild(wrap);
          tr.appendChild(methodsTd);
        }
      ));

      var h19500 = document.createElement('h3');
      h19500.className = 'cheat-sheet-subheading';
      h19500.textContent = 'MIL-PRF-19500 Discrete Semiconductor Quality Tiers (JAN / JANTX / JANTXV / JANS)';
      container.appendChild(h19500);
      container.appendChild(buildCheatTable(
        ['Quality Level', 'Spec', '100% Screening & Controls', 'Burn-In', 'PDA', 'Typical Application'],
        ENGINEERING_CHEAT_SHEETS.screeningTiers19500 || [],
        function (tr, row) {
          appendCell(tr, row.level, true);
          var specTd = document.createElement('td');
          specTd.appendChild(createStandardChipButton(row.spec));
          tr.appendChild(specTd);
          appendCell(tr, row.screen100, false);
          appendCell(tr, row.burnIn, false);
          appendCell(tr, row.pda, true);
          appendCell(tr, row.typicalUse, false);
        }
      ));

      var stress = ENGINEERING_CHEAT_SHEETS.stressConditions883 || {};

      var h2001 = document.createElement('h3');
      h2001.className = 'cheat-sheet-subheading';
      h2001.textContent = 'TM 2001.4 Constant Acceleration (A–J) & TM 2002.5 Mechanical Shock (A–G)';
      container.appendChild(h2001);
      var mechGrid = document.createElement('div');
      mechGrid.className = 'cheat-sheet-two-col';
      mechGrid.appendChild(buildCheatTable(
        ['TM 2001 Cond', 'Stress (g)', 'Typical Use'],
        stress.constantAccel2001 || [],
        function (tr, row) {
          appendCell(tr, row.cond, true);
          appendCell(tr, row.level, true);
          appendCell(tr, row.note, false);
        }
      ));
      mechGrid.appendChild(buildCheatTable(
        ['TM 2002 Cond', 'Peak (g)', 'Pulse', 'Typical Use'],
        stress.mechShock2002 || [],
        function (tr, row) {
          appendCell(tr, row.cond, true);
          appendCell(tr, row.peak, true);
          appendCell(tr, row.duration, false);
          appendCell(tr, row.note, false);
        }
      ));
      container.appendChild(mechGrid);

      var h1010 = document.createElement('h3');
      h1010.className = 'cheat-sheet-subheading';
      h1010.textContent = 'TM 1010.9 Temperature Cycling (Air) & TM 1011.10 Thermal Shock (Liquid)';
      container.appendChild(h1010);
      container.appendChild(buildCheatTable(
        ['Method', 'Condition', 'Cold Extreme', 'Hot Extreme', 'Cycle & Dwell Parameters'],
        stress.tempThermal1010 || [],
        function (tr, row) {
          appendCell(tr, row.method, true);
          appendCell(tr, row.cond, true);
          appendCell(tr, row.low, false);
          appendCell(tr, row.high, false);
          appendCell(tr, row.note, false);
        }
      ));

      var h1014 = document.createElement('h3');
      h1014.className = 'cheat-sheet-subheading';
      h1014.textContent = 'TM 1014.19 Hermetic Seal Conditions (Fine & Gross Leak)';
      container.appendChild(h1014);
      container.appendChild(buildCheatTable(
        ['Condition', 'Leak Type', 'Test Medium', 'Application Notes'],
        stress.seal1014 || [],
        function (tr, row) {
          appendCell(tr, row.cond, true);
          appendCell(tr, row.kind, true);
          appendCell(tr, row.medium, false);
          appendCell(tr, row.note, false);
        }
      ));

      var hEsd = document.createElement('h3');
      hEsd.className = 'cheat-sheet-subheading';
      hEsd.textContent = 'ESD Sensitivity Classes — TM 3015.9 / JS-001 (HBM) & JS-002 (CDM)';
      container.appendChild(hEsd);
      container.appendChild(buildCheatTable(
        ['HBM Class', 'HBM Threshold (100 pF / 1.5 kΩ)', 'CDM Class (JS-002)', 'CDM Threshold', 'Handling & Control Guidance'],
        stress.esdClasses || [],
        function (tr, row) {
          appendCell(tr, row.hbmClass, true);
          appendCell(tr, row.hbmRange, false);
          appendCell(tr, row.cdmClass, true);
          appendCell(tr, row.cdmRange, false);
          appendCell(tr, row.guidance, false);
        }
      ));
    } else if (sheetId === 'outgassing') {
      var relOut = document.createElement('div');
      relOut.className = 'cheat-sheet-links';
      var relOutLbl = document.createElement('span');
      relOutLbl.textContent = 'Related specs:';
      relOut.appendChild(relOutLbl);
      ['NASA-STD-8739.10', 'MIL-DTL-38999', 'MIL-DTL-83513', 'SAE GEIA-STD-0005-2'].forEach(function (s) {
        relOut.appendChild(createStandardChipButton(s));
      });
      container.appendChild(relOut);

      var hOut = document.createElement('h3');
      hOut.className = 'cheat-sheet-subheading';
      hOut.textContent = 'ASTM E595 / NASA SP-R-0022A / ECSS-Q-ST-70-02C Vacuum Outgassing Limits';
      container.appendChild(hOut);
      container.appendChild(buildCheatTable(
        ['Zone / Application', 'Max TML', 'Max CVCM', 'Test / Bakeout Conditions', 'Engineering Notes'],
        ENGINEERING_CHEAT_SHEETS.outgassingThresholds || [],
        function (tr, row) {
          appendCell(tr, row.metric, true);
          appendCell(tr, row.tml, true);
          appendCell(tr, row.cvcm, true);
          appendCell(tr, row.testCond, false);
          appendCell(tr, row.note, false);
        }
      ));

      var hPro = document.createElement('h3');
      hPro.className = 'cheat-sheet-subheading';
      hPro.textContent = 'Prohibited & Restricted Materials / Finishes for Spaceflight & Hi-Rel Electronics';
      container.appendChild(hPro);
      container.appendChild(buildCheatTable(
        ['Material / Finish', 'Primary Failure / Contamination Risk', 'Procurement & Parts-Control Rule'],
        ENGINEERING_CHEAT_SHEETS.prohibitedMaterials || [],
        function (tr, row) {
          appendCell(tr, row.material, true);
          appendCell(tr, row.risk, false);
          appendCell(tr, row.rule, false);
        }
      ));
    }
  }

  function getScreeningGuideCatalog() {
    return {
      prf38535: {
        shortLabel: 'MIL-PRF-38535 (QML ICs)',
        specs: ['MIL-PRF-38535', 'MIL-STD-883', 'MIL-PRF-38534'],
        levelTitle: 'MIL-PRF-38535 (QML Monolithic ICs) — QML-Q vs. QML-V vs. QML-Y vs. Class N',
        matrixTitle: 'MIL-PRF-38535 Sequential Screening Matrix by Pedigree (TM 5004)',
        qciTitle: 'MIL-PRF-38535 Qualification & QCI Groupings (TM 5005 Groups A–E)',
        data: ENGINEERING_CHEAT_SHEETS.guide38535 || {}
      },
      prf38534: {
        shortLabel: 'MIL-PRF-38534 (Hybrids)',
        specs: ['MIL-PRF-38534', 'MIL-STD-883', 'MIL-PRF-38535'],
        levelTitle: 'MIL-PRF-38534 (Hybrid Microcircuits & MCMs) — Class H (Military) vs. Class K (Space)',
        matrixTitle: 'MIL-PRF-38534 Sequential Screening & Element Evaluation Matrix by Pedigree',
        qciTitle: 'MIL-PRF-38534 Qualification & QCI Inspection Groupings (Groups A–D)',
        data: ENGINEERING_CHEAT_SHEETS.guide38534 || {}
      },
      prf19500: {
        shortLabel: 'MIL-PRF-19500 (Discretes)',
        specs: ['MIL-PRF-19500', 'MIL-STD-750', 'MIL-PRF-38535'],
        levelTitle: 'MIL-PRF-19500 (Discrete Semiconductors) — JAN / JANTX / JANTXV / JANS / JANHC / JANKC',
        matrixTitle: 'MIL-PRF-19500 Sequential Screening & Inspection Matrix by Pedigree (MIL-STD-750)',
        qciTitle: 'MIL-PRF-19500 Qualification & QCI Inspection Groupings (Groups A–E)',
        data: ENGINEERING_CHEAT_SHEETS.guide19500 || {}
      },
      prf32535: {
        shortLabel: 'MIL-PRF-32535 (BME MLCC)',
        specs: ['MIL-PRF-32535', 'MIL-PRF-55681', 'MIL-PRF-123', 'MIL-STD-202'],
        levelTitle: 'MIL-PRF-32535 (BME MLCCs) — Product Levels: M (Standard) vs. T (Space / High-Rel)',
        matrixTitle: 'MIL-PRF-32535 Sequential Screening & Inspection Matrix by Pedigree',
        qciTitle: 'MIL-PRF-32535 Qualification & QCI Inspection Groupings (Groups A, B, C)',
        data: ENGINEERING_CHEAT_SHEETS.guide32535 || {}
      },
      prf123: {
        shortLabel: 'MIL-PRF-123 / 55681 (PME MLCC)',
        specs: ['MIL-PRF-123', 'MIL-PRF-55681', 'MIL-PRF-32535', 'MIL-STD-202'],
        levelTitle: 'MIL-PRF-123 & MIL-PRF-55681 (PME MLCCs) — 55681 ER vs. 123 Level A vs. 123 Level T',
        matrixTitle: 'MIL-PRF-123 / 55681 Sequential Screening Matrix by Pedigree',
        qciTitle: 'MIL-PRF-123 / 55681 Qualification & QCI Inspection Groupings (Groups A, B, C)',
        data: ENGINEERING_CHEAT_SHEETS.guide123 || {}
      },
      prf55342: {
        shortLabel: 'MIL-PRF-55342 (Chip Resistors)',
        specs: ['MIL-PRF-55342', 'MIL-STD-202', 'MIL-PRF-32159'],
        levelTitle: 'MIL-PRF-55342 (Chip Resistors) — Product Levels (C, M/P/R/S, T Space)',
        matrixTitle: 'MIL-PRF-55342 Sequential Screening & Inspection Matrix by Pedigree',
        qciTitle: 'MIL-PRF-55342 Qualification & QCI Inspection Groupings (Groups A, B, C)',
        data: ENGINEERING_CHEAT_SHEETS.guide55342 || {}
      },
      prf55365: {
        shortLabel: 'MIL-PRF-55365 (CWR Tantalum)',
        specs: ['MIL-PRF-55365', 'MIL-STD-202', 'MIL-PRF-39003'],
        levelTitle: 'MIL-PRF-55365 (CWR Solid Tantalum) — Weibull, ER & Space Level T',
        matrixTitle: 'MIL-PRF-55365 Sequential Screening & Inspection Matrix by Pedigree',
        qciTitle: 'MIL-PRF-55365 Qualification & QCI Inspection Groupings (Groups A, B, C)',
        data: ENGINEERING_CHEAT_SHEETS.guide55365 || {}
      },
      prf32700: {
        shortLabel: 'MIL-PRF-32700 (Polymer Ta)',
        specs: ['MIL-PRF-32700', 'MIL-PRF-55365', 'MIL-STD-202'],
        levelTitle: 'MIL-PRF-32700 (Polymer Tantalum Chips) — Level M (Std) vs. Level T (Space)',
        matrixTitle: 'MIL-PRF-32700 Sequential Screening & PRAM Matrix by Pedigree',
        qciTitle: 'MIL-PRF-32700 Qualification & QCI Inspection Groupings (Groups A, B, C)',
        data: ENGINEERING_CHEAT_SHEETS.guide32700 || {}
      },
      prf55310: {
        shortLabel: 'MIL-PRF-55310 (Oscillators)',
        specs: ['MIL-PRF-55310', 'MIL-PRF-38534', 'MIL-STD-883'],
        levelTitle: 'MIL-PRF-55310 (Crystal Oscillators) — Class B (Military) vs. Class S (Space)',
        matrixTitle: 'MIL-PRF-55310 Sequential Screening & Inspection Matrix by Pedigree',
        qciTitle: 'MIL-PRF-55310 Qualification & QCI Inspection Groupings (Groups A, B, C)',
        data: ENGINEERING_CHEAT_SHEETS.guide55310 || {}
      },
      dtl83513: {
        shortLabel: 'MIL-DTL-83513 (Micro-D)',
        specs: ['MIL-DTL-83513', 'MIL-STD-202', 'MIL-DTL-38999'],
        levelTitle: 'MIL-DTL-83513 (Micro-D Connectors) — Standard Military vs. Space-Grade (Mod 429)',
        matrixTitle: 'MIL-DTL-83513 Sequential Screening & Outgassing Matrix by Pedigree',
        qciTitle: 'MIL-DTL-83513 Qualification & QCI Inspection Groupings (Groups A, B, C)',
        data: ENGINEERING_CHEAT_SHEETS.guide83513 || {}
      },
      prf27: {
        shortLabel: 'MIL-PRF-27 (Magnetics)',
        specs: ['MIL-PRF-27', 'MIL-STD-202', 'MIL-STD-981'],
        levelTitle: 'MIL-PRF-27 (Transformers & Inductors) — Level M (Std) vs. Level C/T (High-Rel)',
        matrixTitle: 'MIL-PRF-27 Sequential Screening & Inspection Matrix by Pedigree',
        qciTitle: 'MIL-PRF-27 Qualification & QCI Inspection Groupings (Groups A, B, C)',
        data: ENGINEERING_CHEAT_SHEETS.guide27 || {}
      },
      std981: {
        shortLabel: 'MIL-STD-981 (Space Magnetics)',
        specs: ['MIL-STD-981', 'MIL-PRF-27', 'MIL-STD-202'],
        levelTitle: 'MIL-STD-981 (Custom Space Magnetics) — Class B (Mil) vs. Class S (Space Flight)',
        matrixTitle: 'MIL-STD-981 Sequential Screening & Manufacturing Matrix by Pedigree',
        qciTitle: 'MIL-STD-981 Lot Qualification & QCI Inspection Groupings (Groups A & B)',
        data: ENGINEERING_CHEAT_SHEETS.guide981 || {}
      },
      prf39016: {
        shortLabel: 'MIL-PRF-39016 / 83536 (Relays)',
        specs: ['MIL-PRF-39016', 'MIL-PRF-83536', 'MIL-STD-202'],
        levelTitle: 'MIL-PRF-39016 & MIL-PRF-83536 (Relays) — Std 83536 vs. ER 39016 vs. Space (PIND/X-Ray)',
        matrixTitle: 'MIL-PRF-39016 / 83536 Sequential Screening Matrix by Pedigree',
        qciTitle: 'MIL-PRF-39016 / 83536 Qualification & QCI Inspection Groupings (Groups A, B, C)',
        data: ENGINEERING_CHEAT_SHEETS.guide39016 || {}
      },
      dtl38999: {
        shortLabel: 'MIL-DTL-38999 (Circular Conn)',
        specs: ['MIL-DTL-38999', 'MIL-DTL-83513', 'MIL-STD-202'],
        levelTitle: 'MIL-DTL-38999 (Circular Connectors) — Class W (Cd) vs. Class F/Z (Ni/Zn-Ni) vs. Class K/N/G (Space)',
        matrixTitle: 'MIL-DTL-38999 Sequential Screening & Outgassing Matrix by Pedigree',
        qciTitle: 'MIL-DTL-38999 Qualification & QCI Inspection Groupings (Groups A, B, C)',
        data: ENGINEERING_CHEAT_SHEETS.guide38999 || {}
      },
      prf49470: {
        shortLabel: 'MIL-PRF-49470 (SMPS MLCC)',
        specs: ['MIL-PRF-49470', 'MIL-PRF-32535', 'MIL-STD-202'],
        levelTitle: 'MIL-PRF-49470 (Stacked SMPS MLCCs / DSCC 87106) — Level B vs. Level T (Space)',
        matrixTitle: 'MIL-PRF-49470 Sequential Screening & CSAM Matrix by Pedigree',
        qciTitle: 'MIL-PRF-49470 Qualification & QCI Inspection Groupings (Groups A, B, C)',
        data: ENGINEERING_CHEAT_SHEETS.guide49470 || {}
      },
      prf39006: {
        shortLabel: 'MIL-PRF-39006 (Wet Ta)',
        specs: ['MIL-PRF-39006', 'MIL-PRF-55365', 'MIL-STD-202'],
        levelTitle: 'MIL-PRF-39006 (Wet Slug Tantalum) — CLR79/81 (ER) vs. All-Ta CLR90/91 (Space)',
        matrixTitle: 'MIL-PRF-39006 Sequential Screening & X-Ray Matrix by Pedigree',
        qciTitle: 'MIL-PRF-39006 Qualification & QCI Inspection Groupings (Groups A, B, C)',
        data: ENGINEERING_CHEAT_SHEETS.guide39006 || {}
      },
      prf83401: {
        shortLabel: 'MIL-PRF-83401 (R-Networks)',
        specs: ['MIL-PRF-83401', 'MIL-PRF-55342', 'MIL-STD-202'],
        levelTitle: 'MIL-PRF-83401 (Resistor Networks) — Char K/M vs. Char C/H vs. Space Screened',
        matrixTitle: 'MIL-PRF-83401 Sequential Screening & Hermeticity Matrix by Pedigree',
        qciTitle: 'MIL-PRF-83401 Qualification & QCI Inspection Groupings (Groups A, B, C)',
        data: ENGINEERING_CHEAT_SHEETS.guide83401 || {}
      }
    };
  }

  function buildScreeningFlowDiagram(gData) {
    var cols = (gData && gData.pedigreeColumns) || [];
    var matrix = (gData && gData.matrix) || [];
    if (!cols.length || !matrix.length) return null;

    var card = document.createElement('section');
    card.className = 'screening-flow-card';
    card.setAttribute('aria-label', 'Interactive screening flow comparison diagram');

    var tierAKey = cols[0].key;
    var tierBKey = cols[cols.length - 1].key;
    var diffOnly = false;
    var selectedSeq = null;

    var head = document.createElement('div');
    head.className = 'screening-flow-head';
    var titleWrap = document.createElement('div');
    var hTitle = document.createElement('h3');
    hTitle.className = 'cheat-sheet-subheading';
    hTitle.textContent = 'Interactive Screening Flow Comparison';
    var hSub = document.createElement('p');
    hSub.className = 'screening-flow-sub';
    hSub.textContent = 'Compare sequential 100% screening gates between two assurance tiers. Click any gate to inspect engineering requirements and divergences.';
    titleWrap.appendChild(hTitle);
    titleWrap.appendChild(hSub);
    head.appendChild(titleWrap);

    var controls = document.createElement('div');
    controls.className = 'screening-flow-controls';

    var selA = document.createElement('select');
    selA.className = 'screening-flow-select';
    selA.setAttribute('aria-label', 'Baseline Tier A');
    var selB = document.createElement('select');
    selB.className = 'screening-flow-select';
    selB.setAttribute('aria-label', 'Target Tier B');

    cols.forEach(function (c) {
      var oA = document.createElement('option');
      oA.value = c.key;
      oA.textContent = c.label;
      selA.appendChild(oA);

      var oB = document.createElement('option');
      oB.value = c.key;
      oB.textContent = c.label;
      selB.appendChild(oB);
    });
    selA.value = tierAKey;
    selB.value = tierBKey;

    var lblA = document.createElement('label');
    lblA.className = 'screening-flow-field';
    var spA = document.createElement('span');
    spA.textContent = 'Tier A';
    lblA.appendChild(spA);
    lblA.appendChild(selA);

    var lblB = document.createElement('label');
    lblB.className = 'screening-flow-field';
    var spB = document.createElement('span');
    spB.textContent = 'Tier B';
    lblB.appendChild(spB);
    lblB.appendChild(selB);

    var diffBtn = document.createElement('button');
    diffBtn.type = 'button';
    diffBtn.className = 'export-button screening-flow-diff-btn';
    diffBtn.setAttribute('aria-pressed', 'false');
    diffBtn.textContent = 'Divergences only';

    controls.appendChild(lblA);
    controls.appendChild(lblB);
    controls.appendChild(diffBtn);
    head.appendChild(controls);
    card.appendChild(head);

    var summary = document.createElement('p');
    summary.className = 'screening-flow-summary';
    summary.setAttribute('role', 'status');
    card.appendChild(summary);

    var pipeline = document.createElement('div');
    pipeline.className = 'screening-flow-pipeline';
    card.appendChild(pipeline);

    var inspector = document.createElement('div');
    inspector.className = 'screening-flow-inspector';
    inspector.setAttribute('aria-live', 'polite');
    card.appendChild(inspector);

    function isGateDiff(row) {
      var cA = row[tierAKey] || { status: 'none', label: '—' };
      var cB = row[tierBKey] || { status: 'none', label: '—' };
      return cA.status !== cB.status || cA.label !== cB.label;
    }

    function renderFlow() {
      var colA = cols.find(function (c) { return c.key === tierAKey; }) || cols[0];
      var colB = cols.find(function (c) { return c.key === tierBKey; }) || cols[cols.length - 1];
      var diffCount = matrix.filter(isGateDiff).length;
      var visibleRows = diffOnly ? matrix.filter(isGateDiff) : matrix;

      summary.textContent = matrix.length + ' sequential screening gates · '
        + (tierAKey === tierBKey
          ? 'Select two different tiers to highlight divergences.'
          : diffCount + ' divergence' + (diffCount === 1 ? '' : 's') + ' between ' + colA.label + ' and ' + colB.label + '.');

      if (!visibleRows.length) {
        selectedSeq = null;
      } else if (!visibleRows.some(function (r) { return r.seq === selectedSeq; })) {
        var firstDiff = visibleRows.find(isGateDiff);
        selectedSeq = (firstDiff || visibleRows[0]).seq;
      }

      pipeline.replaceChildren();
      if (!visibleRows.length) {
        var emptyP = document.createElement('p');
        emptyP.className = 'screening-flow-empty';
        emptyP.textContent = 'No divergences between ' + colA.label + ' and ' + colB.label + ' in the 100% screening sequence.';
        pipeline.appendChild(emptyP);
      } else {
        visibleRows.forEach(function (row, idx) {
          var diff = isGateDiff(row);
          var cA = row[tierAKey] || { status: 'none', label: '—' };
          var cB = row[tierBKey] || { status: 'none', label: '—' };

          var node = document.createElement('button');
          node.type = 'button';
          node.className = 'screening-flow-node'
            + (diff ? ' is-diff' : '')
            + (row.seq === selectedSeq ? ' is-active' : '');
          node.setAttribute('data-seq', String(row.seq));
          node.setAttribute('aria-pressed', row.seq === selectedSeq ? 'true' : 'false');

          var top = document.createElement('div');
          top.className = 'screening-flow-node-top';
          var gateNum = document.createElement('span');
          gateNum.className = 'screening-flow-seq';
          gateNum.textContent = 'Gate ' + row.seq;
          top.appendChild(gateNum);
          if (diff) {
            var delta = document.createElement('span');
            delta.className = 'screening-flow-delta';
            delta.textContent = 'Δ';
            delta.title = 'Tier A and Tier B differ at this gate';
            top.appendChild(delta);
          }
          node.appendChild(top);

          var stepEl = document.createElement('strong');
          stepEl.className = 'screening-flow-step';
          stepEl.textContent = row.step;
          node.appendChild(stepEl);

          var methEl = document.createElement('span');
          methEl.className = 'screening-flow-method';
          methEl.textContent = row.method;
          node.appendChild(methEl);

          var pills = document.createElement('div');
          pills.className = 'screening-flow-pills';

          var pA = document.createElement('span');
          pA.className = 'screening-flow-tier-pill';
          var pALbl = document.createElement('em');
          pALbl.textContent = colA.label.split(' ')[0] + ':';
          var pABadge = document.createElement('span');
          pABadge.className = 'cheat-badge cheat-badge--' + cA.status;
          pABadge.textContent = cA.label;
          pA.appendChild(pALbl);
          pA.appendChild(pABadge);
          pills.appendChild(pA);

          if (tierAKey !== tierBKey) {
            var pB = document.createElement('span');
            pB.className = 'screening-flow-tier-pill';
            var pBLbl = document.createElement('em');
            pBLbl.textContent = colB.label.split(' ')[0] + ':';
            var pBBadge = document.createElement('span');
            pBBadge.className = 'cheat-badge cheat-badge--' + cB.status;
            pBBadge.textContent = cB.label;
            pB.appendChild(pBLbl);
            pB.appendChild(pBBadge);
            pills.appendChild(pB);
          }

          node.appendChild(pills);
          node.addEventListener('click', function () {
            selectedSeq = row.seq;
            renderFlow();
          });
          pipeline.appendChild(node);

          if (idx < visibleRows.length - 1) {
            var arrow = document.createElement('span');
            arrow.className = 'screening-flow-arrow';
            arrow.setAttribute('aria-hidden', 'true');
            arrow.textContent = '→';
            pipeline.appendChild(arrow);
          }
        });
      }

      // Inspector panel for selected gate
      inspector.replaceChildren();
      var activeRow = visibleRows.find(function (r) { return r.seq === selectedSeq; });
      if (!activeRow) {
        inspector.hidden = true;
        return;
      }
      inspector.hidden = false;
      var iDiff = isGateDiff(activeRow);
      var iA = activeRow[tierAKey] || { status: 'none', label: '—' };
      var iB = activeRow[tierBKey] || { status: 'none', label: '—' };

      var iHead = document.createElement('div');
      iHead.className = 'screening-flow-inspector-head';
      var iTitle = document.createElement('strong');
      iTitle.textContent = 'Gate ' + activeRow.seq + ' · ' + activeRow.step + ' (' + activeRow.method + ')';
      iHead.appendChild(iTitle);

      var iTag = document.createElement('span');
      iTag.className = 'screening-flow-status-tag ' + (iDiff ? 'is-diff' : 'is-same');
      iTag.textContent = iDiff ? 'Δ Gate diverges between tiers' : 'Identical across selected tiers';
      iHead.appendChild(iTag);

      var tmMatch = String(activeRow.method || '').match(/\b(?:TM|Method)\s*([0-9]{3,4}(?:\.[0-9]+)?)/i);
      if (tmMatch) {
        var tmBtn = document.createElement('button');
        tmBtn.type = 'button';
        tmBtn.className = 'open-button';
        tmBtn.textContent = 'Search TM ' + tmMatch[1] + ' →';
        tmBtn.addEventListener('click', function () {
          openTestMethodSearch(tmMatch[1]);
        });
        iHead.appendChild(tmBtn);
      }
      inspector.appendChild(iHead);

      var iDetail = document.createElement('p');
      iDetail.className = 'screening-flow-inspector-detail';
      iDetail.textContent = activeRow.detail;
      inspector.appendChild(iDetail);

      var iCompare = document.createElement('div');
      iCompare.className = 'screening-flow-inspector-compare';
      var boxA = document.createElement('div');
      boxA.className = 'screening-flow-compare-box';
      var bATitle = document.createElement('span');
      bATitle.textContent = colA.label;
      var bABadge = document.createElement('span');
      bABadge.className = 'cheat-badge cheat-badge--' + iA.status;
      bABadge.textContent = iA.label;
      boxA.appendChild(bATitle);
      boxA.appendChild(bABadge);
      iCompare.appendChild(boxA);

      if (tierAKey !== tierBKey) {
        var boxB = document.createElement('div');
        boxB.className = 'screening-flow-compare-box';
        var bBTitle = document.createElement('span');
        bBTitle.textContent = colB.label;
        var bBBadge = document.createElement('span');
        bBBadge.className = 'cheat-badge cheat-badge--' + iB.status;
        bBBadge.textContent = iB.label;
        boxB.appendChild(bBTitle);
        boxB.appendChild(bBBadge);
        iCompare.appendChild(boxB);
      }
      inspector.appendChild(iCompare);
    }

    selA.addEventListener('change', function () {
      tierAKey = selA.value;
      renderFlow();
    });
    selB.addEventListener('change', function () {
      tierBKey = selB.value;
      renderFlow();
    });
    diffBtn.addEventListener('click', function () {
      diffOnly = !diffOnly;
      diffBtn.setAttribute('aria-pressed', diffOnly ? 'true' : 'false');
      diffBtn.classList.toggle('is-active', diffOnly);
      renderFlow();
    });

    renderFlow();
    return card;
  }

  function renderScreeningGuidePane(targetEl, specId, showOverlay) {
    var guideMeta = getScreeningGuideCatalog()[specId];
    if (!guideMeta) return;

    var relWrap = document.createElement('div');
    relWrap.className = 'cheat-sheet-links';
    var relLbl = document.createElement('span');
    relLbl.textContent = 'Related specs:';
    relWrap.appendChild(relLbl);
    guideMeta.specs.forEach(function (s) {
      relWrap.appendChild(createStandardChipButton(s));
    });
    targetEl.appendChild(relWrap);

    if (showOverlay && EEE_INST_002_OVERLAY[specId]) {
      var ov = EEE_INST_002_OVERLAY[specId];
      var ovCard = document.createElement('div');
      ovCard.className = 'eee-overlay-card';
      [
        { title: 'NASA EEE-INST-002 Level 1 (Critical)', text: ov.level1 },
        { title: 'NASA EEE-INST-002 Level 2 (Standard Flight)', text: ov.level2 },
        { title: 'NASA EEE-INST-002 Level 3 (Low Risk)', text: ov.level3 }
      ].forEach(function (item) {
        var box = document.createElement('div');
        box.className = 'eee-overlay-item';
        var st = document.createElement('strong');
        st.textContent = item.title;
        var sp = document.createElement('span');
        sp.textContent = item.text;
        box.appendChild(st);
        box.appendChild(sp);
        ovCard.appendChild(box);
      });
      targetEl.appendChild(ovCard);
    }

    var gData = guideMeta.data;

    var hLvl = document.createElement('h3');
    hLvl.className = 'cheat-sheet-subheading';
    hLvl.textContent = guideMeta.levelTitle;
    targetEl.appendChild(hLvl);
    targetEl.appendChild(buildCheatTable(
      ['Pedigree / Level', 'Target Application', 'Screening Summary', 'QCI Cadence'],
      gData.levels || [],
      function (tr, row) {
        appendCell(tr, row.level, true);
        appendCell(tr, row.target, false);
        appendCell(tr, row.screening, false);
        appendCell(tr, row.qci, false);
      }
    ));

    var flowDiagram = buildScreeningFlowDiagram(gData);
    if (flowDiagram) targetEl.appendChild(flowDiagram);

    var hMat = document.createElement('h3');
    hMat.className = 'cheat-sheet-subheading';
    hMat.textContent = guideMeta.matrixTitle;
    targetEl.appendChild(hMat);

    var legend = document.createElement('div');
    legend.className = 'cheat-legend';
    [
      { cls: 'cheat-badge--req', text: '☑ 100% / Mandatory' },
      { cls: 'cheat-badge--sample', text: '◐ Sample / Lot-by-Lot / Periodic' },
      { cls: 'cheat-badge--opt', text: '★ Optional / If Specified' },
      { cls: 'cheat-badge--none', text: '— Not Required' }
    ].forEach(function (item) {
      var span = document.createElement('span');
      span.className = 'cheat-legend-item';
      var badge = document.createElement('span');
      badge.className = 'cheat-badge ' + item.cls;
      badge.textContent = item.text;
      span.appendChild(badge);
      legend.appendChild(span);
    });
    targetEl.appendChild(legend);

    var cols = gData.pedigreeColumns || [];
    var matHeaders = ['Seq · Inspection Step', 'Spec / Method'].concat(cols.map(function (c) { return c.label; })).concat(['Key Conditions & Notes']);
    var matTableWrap = buildCheatTable(
      matHeaders,
      gData.matrix || [],
      function (tr, row) {
        var stepTd = document.createElement('td');
        var numSpan = document.createElement('span');
        numSpan.className = 'cheat-step-num';
        numSpan.textContent = String(row.seq);
        var titleStrong = document.createElement('strong');
        titleStrong.textContent = row.step;
        stepTd.appendChild(numSpan);
        stepTd.appendChild(titleStrong);
        tr.appendChild(stepTd);

        appendCell(tr, row.method, false);

        cols.forEach(function (c) {
          var td = document.createElement('td');
          td.className = 'pedigree-cell';
          var cellInfo = row[c.key] || { status: 'none', label: '—' };
          var badge = document.createElement('span');
          badge.className = 'cheat-badge cheat-badge--' + cellInfo.status;
          badge.textContent = cellInfo.label;
          td.appendChild(badge);
          tr.appendChild(td);
        });

        appendCell(tr, row.detail, false);
      }
    );
    var matTableEl = matTableWrap.querySelector('table');
    if (matTableEl) {
      matTableEl.classList.add('pedigree-matrix-table');
      var ths = matTableEl.querySelectorAll('thead th');
      for (var ci = 2; ci < 2 + cols.length; ci += 1) {
        if (ths[ci]) ths[ci].classList.add('pedigree-col');
      }
    }
    targetEl.appendChild(matTableWrap);

    if (gData.surgeOptions && gData.surgeOptions.length) {
      var hSurge = document.createElement('h3');
      hSurge.className = 'cheat-sheet-subheading';
      hSurge.textContent = 'MIL-PRF-55365 Surge Current Screening Options (A / B / C)';
      targetEl.appendChild(hSurge);
      targetEl.appendChild(buildCheatTable(
        ['Option Code', 'Temperature', 'Cycles', 'Engineering & NASA Guidance'],
        gData.surgeOptions,
        function (tr, row) {
          appendCell(tr, row.code, true);
          appendCell(tr, row.temp, false);
          appendCell(tr, row.cycles, false);
          appendCell(tr, row.guidance, false);
        }
      ));
    }

    var hQciGrp = document.createElement('h3');
    hQciGrp.className = 'cheat-sheet-subheading';
    hQciGrp.textContent = guideMeta.qciTitle;
    targetEl.appendChild(hQciGrp);

    var qciHeaders = ['Group / Subgroup', 'Individual Inspection', 'Spec / Method'].concat(cols.map(function (c) { return c.label; })).concat(['Key Conditions & Notes']);
    var qciTableWrap = buildCheatTable(
      qciHeaders,
      gData.qciMatrix || [],
      function (tr, row) {
        appendCell(tr, row.group, true);
        appendCell(tr, row.step, true);
        appendCell(tr, row.method, false);
        cols.forEach(function (c) {
          var td = document.createElement('td');
          td.className = 'pedigree-cell';
          var cellInfo = row[c.key] || { status: 'none', label: '—' };
          var badge = document.createElement('span');
          badge.className = 'cheat-badge cheat-badge--' + cellInfo.status;
          badge.textContent = cellInfo.label;
          td.appendChild(badge);
          tr.appendChild(td);
        });
        appendCell(tr, row.detail, false);
      }
    );
    var qciTableEl = qciTableWrap.querySelector('table');
    if (qciTableEl) {
      qciTableEl.classList.add('pedigree-matrix-table');
      var qciThs = qciTableEl.querySelectorAll('thead th');
      for (var qciCi = 3; qciCi < 3 + cols.length; qciCi += 1) {
        if (qciThs[qciCi]) qciThs[qciCi].classList.add('pedigree-col');
      }
    }
    targetEl.appendChild(qciTableWrap);
  }

  function renderScreeningGuide(specId) {
    var catalog = getScreeningGuideCatalog();
    activeScreeningGuide = catalog[specId] ? specId : 'prf32535';
    var tabs = document.querySelectorAll('.screening-guide-tab');
    Array.prototype.forEach.call(tabs, function (btn) {
      var selected = btn.getAttribute('data-spec') === activeScreeningGuide;
      btn.setAttribute('aria-selected', selected ? 'true' : 'false');
    });

    var pedSelect = document.getElementById('screeningPedigreeSelect');
    var cols = (catalog[activeScreeningGuide].data && catalog[activeScreeningGuide].data.pedigreeColumns) || [];
    if (pedSelect) {
      var prevPed = pedSelect.value;
      pedSelect.replaceChildren();
      cols.forEach(function (c) {
        var opt = document.createElement('option');
        opt.value = c.key;
        opt.textContent = c.label;
        pedSelect.appendChild(opt);
      });
      if (cols.some(function (c) { return c.key === prevPed; })) {
        pedSelect.value = prevPed;
      } else if (cols.length) {
        pedSelect.value = cols[cols.length - 1].key;
      }
    }

    var cmpSelect = document.getElementById('screeningCompareSelect');
    if (cmpSelect) {
      var prevCmp = cmpSelect.value;
      cmpSelect.replaceChildren();
      var noneOpt = document.createElement('option');
      noneOpt.value = '';
      noneOpt.textContent = 'None (single spec view)';
      cmpSelect.appendChild(noneOpt);
      Object.keys(catalog).forEach(function (id) {
        if (id === activeScreeningGuide) return;
        var opt = document.createElement('option');
        opt.value = id;
        opt.textContent = catalog[id].shortLabel;
        cmpSelect.appendChild(opt);
      });
      if (prevCmp && prevCmp !== activeScreeningGuide && catalog[prevCmp]) {
        cmpSelect.value = prevCmp;
      }
    }

    var container = document.getElementById('screeningGuideBody');
    if (!container) return;
    container.replaceChildren();

    var showOverlay = !!(document.getElementById('toggleEeeOverlay') && document.getElementById('toggleEeeOverlay').checked);
    var compareId = cmpSelect ? cmpSelect.value : '';

    if (compareId && catalog[compareId]) {
      var grid = document.createElement('div');
      grid.className = 'screening-compare-grid';
      var leftPane = document.createElement('div');
      leftPane.className = 'screening-compare-pane';
      renderScreeningGuidePane(leftPane, activeScreeningGuide, showOverlay);
      var rightPane = document.createElement('div');
      rightPane.className = 'screening-compare-pane';
      renderScreeningGuidePane(rightPane, compareId, showOverlay);
      grid.appendChild(leftPane);
      grid.appendChild(rightPane);
      container.appendChild(grid);
    } else {
      renderScreeningGuidePane(container, activeScreeningGuide, showOverlay);
    }
  }

  function buildScreeningChecklistRows() {
    var catalog = getScreeningGuideCatalog();
    var meta = catalog[activeScreeningGuide];
    if (!meta) return { headers: [], rows: [], title: '' };
    var pedSelect = document.getElementById('screeningPedigreeSelect');
    var cols = (meta.data && meta.data.pedigreeColumns) || [];
    var pedKey = (pedSelect && pedSelect.value) || (cols[cols.length - 1] && cols[cols.length - 1].key) || '';
    var pedCol = cols.find(function (c) { return c.key === pedKey; }) || { label: pedKey };
    var rows = [];
    (meta.data.matrix || []).forEach(function (r) {
      var cell = r[pedKey] || { status: 'none', label: '—' };
      if (cell.status !== 'none') {
        rows.push(['Screening · Step ' + r.seq, r.step, r.method, cell.label, r.detail]);
      }
    });
    (meta.data.qciMatrix || []).forEach(function (r) {
      var cell = r[pedKey] || { status: 'none', label: '—' };
      if (cell.status !== 'none') {
        rows.push([r.group, r.step, r.method, cell.label, r.detail]);
      }
    });
    return {
      title: meta.shortLabel + ' — ' + pedCol.label,
      headers: ['Phase / Group', 'Inspection / Step', 'Spec / Method', 'Requirement', 'Conditions & Notes'],
      rows: rows
    };
  }

  function exportScreeningChecklistCsv() {
    var data = buildScreeningChecklistRows();
    if (!data.rows.length) return;
    downloadTextFile('screening-checklist-' + activeScreeningGuide + '.csv', Utils.buildCsv(data.headers, data.rows), 'text/csv');
    showToast('Exported ' + data.title + ' checklist CSV.', 'success');
  }

  function copyScreeningChecklistMarkdown() {
    var data = buildScreeningChecklistRows();
    if (!data.rows.length) return;
    var md = '### ' + data.title + '\n\n' + Utils.buildMarkdownTable(data.headers, data.rows);
    copyTextToClipboard(md, 'Copied ' + data.title + ' checklist as Markdown.');
  }

  function openTestMethodSearch(query, std) {
    activatePrimaryTab('tab-methods', false);
    var searchEl = document.getElementById('testMethodSearchInput');
    var stdEl = document.getElementById('testMethodStandardFilter');
    if (stdEl && std) {
      stdEl.value = std;
      populateTestMethodPartFilter(std);
    }
    if (searchEl) searchEl.value = query || '';
    visibleTestMethodsLimit = TEST_METHOD_PAGE_SIZE;
    renderTestMethods();
  }

  var tutorialSearchCache = {};

  function getTutorialSearchText(t) {
    if (tutorialSearchCache[t.id]) return tutorialSearchCache[t.id];
    var parts = [t.title, t.badge, t.eyebrow, t.headline, t.intro];
    (t.principles || []).forEach(function (p) { parts.push(p.label, p.detail); });
    (t.keyNumbers || []).forEach(function (k) { parts.push(k.value, k.label); });
    (t.families || []).forEach(function (f) {
      parts.push(f.title, f.stress, f.catches, f.whenToUse);
      (f.methods || []).forEach(function (m) { parts.push(m.label); });
    });
    (t.decisionRows || []).forEach(function (r) { parts.push(r.scenario, r.cite, r.pitfall); });
    (t.pitfalls || []).forEach(function (p) { parts.push(p); });
    tutorialSearchCache[t.id] = parts.filter(Boolean).join(' ').toLowerCase();
    return tutorialSearchCache[t.id];
  }

  function renderTutorials(tutorialId) {
    var tabsWrap = document.getElementById('tutorialTabs');
    var body = document.getElementById('tutorialBody');
    var filterIn = document.getElementById('tutorialFilterInput');
    var filterCount = document.getElementById('tutorialFilterCount');
    if (!tabsWrap || !body || !TUTORIAL_PLAYBOOKS.length) return;

    var q = filterIn ? filterIn.value.trim().toLowerCase() : '';
    var qTerms = q ? q.split(/\s+/).filter(Boolean) : [];
    var visibleList = qTerms.length
      ? TUTORIAL_PLAYBOOKS.filter(function (t) {
        var hay = getTutorialSearchText(t);
        return qTerms.every(function (term) { return hay.indexOf(term) !== -1; });
      })
      : TUTORIAL_PLAYBOOKS;

    if (filterCount) {
      filterCount.textContent = q
        ? 'Showing ' + visibleList.length + ' of ' + TUTORIAL_PLAYBOOKS.length + ' playbooks'
        : TUTORIAL_PLAYBOOKS.length + ' playbooks available';
    }

    var selected = visibleList.find(function (t) { return t.id === tutorialId; })
      || TUTORIAL_PLAYBOOKS.find(function (t) { return t.id === tutorialId; })
      || visibleList[0]
      || TUTORIAL_PLAYBOOKS[0];
    activeTutorialId = selected.id;
    if (activeTabId === 'tab-guides' && activeGuideSection === 'tutorialsSection') syncUrlHash();

    tabsWrap.replaceChildren();
    if (!visibleList.length) {
      var emptyMsg = document.createElement('div');
      emptyMsg.className = 'tutorial-empty-filter';
      var span = document.createElement('span');
      span.textContent = 'No playbooks match "' + filterIn.value.trim() + '".';
      var clrBtn = document.createElement('button');
      clrBtn.type = 'button';
      clrBtn.className = 'export-button';
      clrBtn.textContent = 'Clear filter';
      clrBtn.addEventListener('click', function () {
        if (filterIn) filterIn.value = '';
        renderTutorials(activeTutorialId);
      });
      emptyMsg.appendChild(span);
      emptyMsg.appendChild(clrBtn);
      tabsWrap.appendChild(emptyMsg);
    }
    visibleList.forEach(function (tut) {
      var globalIdx = TUTORIAL_PLAYBOOKS.indexOf(tut);
      var num = (globalIdx + 1 < 10 ? '0' : '') + (globalIdx + 1);
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cheat-sheet-tab tutorial-tab';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('data-tutorial', tut.id);
      btn.setAttribute('aria-selected', tut.id === activeTutorialId ? 'true' : 'false');
      btn.textContent = num + ' · ' + tut.title;
      btn.addEventListener('click', function () {
        renderTutorials(tut.id);
      });
      tabsWrap.appendChild(btn);
    });

    body.replaceChildren();

    // Hero
    var hero = document.createElement('div');
    hero.className = 'tutorial-hero';
    var eyebrow = document.createElement('p');
    eyebrow.className = 'eyebrow';
    eyebrow.textContent = selected.eyebrow;
    var h3 = document.createElement('h3');
    h3.textContent = selected.headline;
    var intro = document.createElement('p');
    intro.textContent = selected.intro;
    hero.appendChild(eyebrow);
    hero.appendChild(h3);
    hero.appendChild(intro);
    body.appendChild(hero);

    // Key Principles
    if (selected.principles && selected.principles.length) {
      var pWrap = document.createElement('div');
      pWrap.className = 'tutorial-principles';
      selected.principles.forEach(function (pr) {
        var card = document.createElement('div');
        card.className = 'tutorial-principle';
        var st = document.createElement('strong');
        st.textContent = pr.label;
        var p = document.createElement('p');
        p.textContent = pr.detail;
        card.appendChild(st);
        card.appendChild(p);
        pWrap.appendChild(card);
      });
      body.appendChild(pWrap);
    }

    // Quantitative Engineering Benchmarks
    if (selected.keyNumbers && selected.keyNumbers.length) {
      var bWrap = document.createElement('div');
      bWrap.className = 'tutorial-benchmarks';
      selected.keyNumbers.forEach(function (bn) {
        var bCard = document.createElement('div');
        bCard.className = 'tutorial-benchmark';
        var val = document.createElement('strong');
        val.textContent = bn.value;
        var lbl = document.createElement('span');
        lbl.textContent = bn.label;
        bCard.appendChild(val);
        bCard.appendChild(lbl);
        bWrap.appendChild(bCard);
      });
      body.appendChild(bWrap);
    }

    function runTutorialAction(item) {
      if (item.action === 'decode') {
        activatePrimaryTab('tab-tools', false);
        var decIn = document.getElementById('decoderInput');
        if (decIn) {
          decIn.value = item.value || '';
          renderPartDecoder();
        }
      } else if (item.action === 'guide') {
        activatePrimaryTab('tab-guides', false);
        activateGuideSection('screeningGuidesSection', false);
        renderScreeningGuide(item.value || 'prf55342');
      } else if (item.action === 'derating') {
        activatePrimaryTab('tab-tools', false);
        var derCom = document.getElementById('deratingCommodity');
        if (derCom && item.value) derCom.value = item.value;
        renderDeratingCalculator();
        var derSec = document.getElementById('deratingSection');
        if (derSec && derSec.scrollIntoView) derSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (item.action === 'cheatsheet') {
        activatePrimaryTab('tab-guides', false);
        activateGuideSection('cheatSheetsSection', false);
        renderCheatSheet(item.value || 'assurance');
      } else if (item.action === 'matcher') {
        activatePrimaryTab('tab-guides', false);
        activateGuideSection('matcherSection', false);
        var mIn = document.getElementById('matcherSearchInput');
        if (mIn) {
          mIn.value = item.value || '';
          renderTestMatcher();
        }
      } else if (item.action === 'authority') {
        activatePrimaryTab('tab-guides', false);
        activateGuideSection('dlaAuthoritySection', false);
      } else if (item.action === 'bom') {
        activatePrimaryTab('tab-tools', false);
        var bomSec = document.getElementById('bomAuditorSection');
        if (bomSec && bomSec.scrollIntoView) bomSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        var bomIn = document.getElementById('bomInput');
        if (bomIn) bomIn.focus();
      } else if (item.action === 'rfp') {
        activatePrimaryTab('tab-tools', false);
        var rfpIn = document.getElementById('scannerTextInput');
        if (rfpIn) {
          if (rfpIn.scrollIntoView) rfpIn.scrollIntoView({ behavior: 'smooth', block: 'center' });
          rfpIn.focus();
        }
      } else if (item.action === 'equivalency') {
        activatePrimaryTab('tab-guides', false);
        activateGuideSection('equivalencySection', false);
      } else {
        openTestMethodSearch(item.q, item.std);
      }
    }

    // Core Test Families
    if (selected.families && selected.families.length) {
      var famTitle = document.createElement('h3');
      famTitle.className = 'cheat-sheet-subhead';
      famTitle.textContent = '1. Core Topics & Technical Nuances (Click Any Chip to Jump)';
      body.appendChild(famTitle);

      var grid = document.createElement('div');
      grid.className = 'tutorial-grid';
      selected.families.forEach(function (fam) {
        var card = document.createElement('article');
        card.className = 'tutorial-card';

        var h4 = document.createElement('h4');
        h4.textContent = fam.title;
        card.appendChild(h4);

        var chips = document.createElement('div');
        chips.className = 'tutorial-method-chips';
        (fam.methods || []).forEach(function (m) {
          var chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'tutorial-method-chip';
          chip.textContent = m.label + ' →';
          chip.addEventListener('click', function () {
            runTutorialAction(m);
          });
          chips.appendChild(chip);
        });
        card.appendChild(chips);

        var pStress = document.createElement('p');
        var bStress = document.createElement('strong');
        bStress.textContent = 'What it stresses: ';
        pStress.appendChild(bStress);
        pStress.appendChild(document.createTextNode(fam.stress));
        card.appendChild(pStress);

        var pCatches = document.createElement('p');
        var bCatches = document.createElement('strong');
        bCatches.textContent = 'Failure modes caught: ';
        pCatches.appendChild(bCatches);
        pCatches.appendChild(document.createTextNode(fam.catches));
        card.appendChild(pCatches);

        var pWhen = document.createElement('p');
        var bWhen = document.createElement('strong');
        bWhen.textContent = 'When to use: ';
        pWhen.appendChild(bWhen);
        pWhen.appendChild(document.createTextNode(fam.whenToUse));
        card.appendChild(pWhen);

        grid.appendChild(card);
      });
      body.appendChild(grid);
    }

    // Decision Table
    if (selected.decisionRows && selected.decisionRows.length) {
      var decTitle = document.createElement('h3');
      decTitle.className = 'cheat-sheet-subhead';
      decTitle.textContent = '2. Quick Citation Decision Table ("Which Method Do I Cite?")';
      body.appendChild(decTitle);

      var wrap = document.createElement('div');
      wrap.className = 'table-wrap';
      var table = document.createElement('table');
      table.className = 'cheat-sheet-table';
      var thead = document.createElement('thead');
      var hr = document.createElement('tr');
      ['Engineering Goal / Scenario', 'Standard & Method to Cite', 'Phase', 'Watch Out For', 'Action'].forEach(function (col) {
        var th = document.createElement('th');
        th.scope = 'col';
        th.textContent = col;
        hr.appendChild(th);
      });
      thead.appendChild(hr);
      table.appendChild(thead);

      var tbody = document.createElement('tbody');
      selected.decisionRows.forEach(function (row) {
        var tr = document.createElement('tr');
        [row.scenario, row.cite, row.phase, row.pitfall].forEach(function (val) {
          var td = document.createElement('td');
          td.textContent = val;
          tr.appendChild(td);
        });
        var tdAct = document.createElement('td');
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'export-button';
        btn.textContent = row.action && row.action !== 'method' ? 'Open →' : 'Search →';
        btn.addEventListener('click', function () {
          runTutorialAction(row);
        });
        tdAct.appendChild(btn);
        tr.appendChild(tdAct);
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      wrap.appendChild(table);
      body.appendChild(wrap);
    }

    // Common Pitfalls
    if (selected.pitfalls && selected.pitfalls.length) {
      var pitTitle = document.createElement('h3');
      pitTitle.className = 'cheat-sheet-subhead';
      pitTitle.textContent = '3. Common Implementation Pitfalls';
      body.appendChild(pitTitle);

      var ul = document.createElement('ul');
      ul.className = 'tutorial-pitfall-list';
      selected.pitfalls.forEach(function (pt) {
        var li = document.createElement('li');
        li.textContent = pt;
        ul.appendChild(li);
      });
      body.appendChild(ul);
    }

    // Previous / Next Playbook Navigation
    var curIdx = TUTORIAL_PLAYBOOKS.indexOf(selected);
    var navFooter = document.createElement('div');
    navFooter.className = 'tutorial-nav-footer';
    var prevTut = curIdx > 0 ? TUTORIAL_PLAYBOOKS[curIdx - 1] : null;
    var nextTut = curIdx >= 0 && curIdx < TUTORIAL_PLAYBOOKS.length - 1 ? TUTORIAL_PLAYBOOKS[curIdx + 1] : null;

    var prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'export-button tutorial-prev-btn';
    prevBtn.disabled = !prevTut;
    prevBtn.textContent = prevTut ? '← Previous: ' + prevTut.title : '← Start of Playbooks';
    if (prevTut) {
      prevBtn.addEventListener('click', function () {
        renderTutorials(prevTut.id);
        var sec = document.getElementById('tutorialsSection');
        if (sec && sec.scrollIntoView) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    var nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'export-button tutorial-next-btn';
    nextBtn.disabled = !nextTut;
    nextBtn.textContent = nextTut ? 'Next: ' + nextTut.title + ' →' : 'End of Playbooks →';
    if (nextTut) {
      nextBtn.addEventListener('click', function () {
        renderTutorials(nextTut.id);
        var sec = document.getElementById('tutorialsSection');
        if (sec && sec.scrollIntoView) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    navFooter.appendChild(prevBtn);
    navFooter.appendChild(nextBtn);
    body.appendChild(navFooter);
  }

  /* -------------------- 3D Package & Chip Size Visualizer -------------------- */

  var pkg3dState = {
    selectedIds: ['rm0402', 'mlcc1812', 'cdfp14'],
    yaw: 0.58,
    pitch: 0.56,
    zoom: 1.0,
    trueScale: true,
    showDims: true,
    showLabels: true,
    eventsBound: false
  };

  function shadeHex(hex, factor) {
    var clean = String(hex || '#7f8c9a').replace('#', '');
    if (clean.length === 3) clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    var r = parseInt(clean.slice(0, 2), 16) || 120;
    var g = parseInt(clean.slice(2, 4), 16) || 130;
    var b = parseInt(clean.slice(4, 6), 16) || 140;
    r = Math.max(0, Math.min(255, Math.round(r * factor)));
    g = Math.max(0, Math.min(255, Math.round(g * factor)));
    b = Math.max(0, Math.min(255, Math.round(b * factor)));
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  function renderPackage3dCanvas() {
    var canvas = document.getElementById('pkg3dCanvas');
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    var cssW = Math.max(320, canvas.clientWidth || 780);
    var cssH = Math.max(280, canvas.clientHeight || 390);
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var cs = getComputedStyle(document.documentElement);
    var bgPaper = (cs.getPropertyValue('--surface') || '#f7fafc').trim();
    var lineSoft = (cs.getPropertyValue('--line') || '#dce6ec').trim();
    var inkColor = (cs.getPropertyValue('--ink-heading') || '#24364a').trim();
    var mutedColor = (cs.getPropertyValue('--muted') || '#667586').trim();
    var accentColor = (cs.getPropertyValue('--accent') || '#17699b').trim();

    ctx.fillStyle = bgPaper;
    ctx.fillRect(0, 0, cssW, cssH);

    var pkgs = pkg3dState.selectedIds
      .map(function (id) { return DLA_PACKAGE_MODELS.find(function (p) { return p.id === id; }); })
      .filter(Boolean);
    if (!pkgs.length) return;

    var cosY = Math.cos(pkg3dState.yaw);
    var sinY = Math.sin(pkg3dState.yaw);
    var cosP = Math.cos(pkg3dState.pitch);
    var sinP = Math.sin(pkg3dState.pitch);

    function rot(x, y, z) {
      var x1 = x * cosY - y * sinY;
      var y1 = x * sinY + y * cosY;
      var y2 = y1 * cosP - z * sinP;
      var z2 = y1 * sinP + z * cosP;
      return { x: x1, y: y2, z: z2 };
    }

    // Compute slot widths & layout positions along X in mm
    var normSpan = 12; // mm target span in equalized mode
    var spans = pkgs.map(function (p) {
      var fw = Math.max(p.footprintL || p.L, p.footprintW || p.W, p.H);
      return pkg3dState.trueScale ? Math.max(p.footprintL || p.L, p.L) : normSpan;
    });
    var gap = pkg3dState.trueScale ? Math.max(4.5, Math.min(9, Math.max.apply(null, spans) * 0.25)) : 5.5;
    var totalSpanX = spans.reduce(function (a, b) { return a + b; }, 0) + gap * Math.max(0, pkgs.length - 1);
    var maxSpanY = Math.max.apply(null, pkgs.map(function (p) {
      return pkg3dState.trueScale ? Math.max(p.footprintW || p.W, p.W) : normSpan;
    }));
    var maxH = Math.max.apply(null, pkgs.map(function (p) {
      var s = pkg3dState.trueScale ? 1 : (normSpan / Math.max(p.footprintL || p.L, p.footprintW || p.W, 1));
      return p.H * s;
    }));

    var baseScale = Math.min(
      (cssW * 0.74) / Math.max(totalSpanX, 6),
      (cssH * 0.56) / Math.max(maxSpanY + maxH * 0.9, 5)
    );
    var pxPerMm = baseScale * pkg3dState.zoom;
    var cx = cssW * 0.5;
    var cy = cssH * 0.56;

    function proj(x, y, z) {
      var r = rot(x, y, z);
      return { x: cx + r.x * pxPerMm, y: cy - r.z * pxPerMm, depth: r.y };
    }

    // Ground plane grid (1 mm or 5 mm step depending on zoom)
    var gridStep = pxPerMm < 6 ? 5 : 1;
    var gridHalfX = Math.ceil((totalSpanX * 0.65 + 4) / gridStep) * gridStep;
    var gridHalfY = Math.ceil((maxSpanY * 0.75 + 4) / gridStep) * gridStep;
    ctx.strokeStyle = lineSoft;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (var gx = -gridHalfX; gx <= gridHalfX; gx += gridStep) {
      var g1 = proj(gx, -gridHalfY, 0);
      var g2 = proj(gx, gridHalfY, 0);
      ctx.moveTo(g1.x, g1.y);
      ctx.lineTo(g2.x, g2.y);
    }
    for (var gy = -gridHalfY; gy <= gridHalfY; gy += gridStep) {
      var g3 = proj(-gridHalfX, gy, 0);
      var g4 = proj(gridHalfX, gy, 0);
      ctx.moveTo(g3.x, g3.y);
      ctx.lineTo(g4.x, g4.y);
    }
    ctx.stroke();

    // Collect 3D polygons for painter's sort
    var faces = [];
    function pushPoly(pts3d, fill, stroke) {
      var p2 = pts3d.map(function (pt) { return proj(pt[0], pt[1], pt[2]); });
      var d = p2.reduce(function (s, p) { return s + p.depth; }, 0) / p2.length;
      faces.push({ pts: p2, depth: d, fill: fill, stroke: stroke });
    }

    function addBox(x0, x1, y0, y1, z0, z1, baseHex, strokeHex) {
      var str = strokeHex || 'rgba(0,0,0,0.28)';
      var v = [
        [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
        [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]
      ];
      var quads = [
        { idx: [4, 5, 6, 7], n: [0, 0, 1], f: 1.08 },   // top
        { idx: [0, 3, 2, 1], n: [0, 0, -1], f: 0.55 },  // bottom
        { idx: [0, 1, 5, 4], n: [0, -1, 0], f: 0.88 },  // front
        { idx: [2, 3, 7, 6], n: [0, 1, 0], f: 0.72 },   // back
        { idx: [1, 2, 6, 5], n: [1, 0, 0], f: 0.78 },   // right
        { idx: [3, 0, 4, 7], n: [-1, 0, 0], f: 0.96 }   // left
      ];
      quads.forEach(function (q) {
        var nr = rot(q.n[0], q.n[1], q.n[2]);
        // Backface cull relative to viewer looking along +y
        if (nr.y > 0.05) return;
        pushPoly(q.idx.map(function (i) { return v[i]; }), shadeHex(baseHex, q.f), str);
      });
    }

    function addCylinderZ(ox, oy, z0, z1, radius, segs, baseHex) {
      var step = (Math.PI * 2) / segs;
      var topRing = [];
      var botRing = [];
      for (var i = 0; i < segs; i++) {
        var a = i * step;
        var px = ox + Math.cos(a) * radius;
        var py = oy + Math.sin(a) * radius;
        topRing.push([px, py, z1]);
        botRing.push([px, py, z0]);
      }
      pushPoly(topRing, shadeHex(baseHex, 1.08), 'rgba(0,0,0,0.22)');
      for (var j = 0; j < segs; j++) {
        var k = (j + 1) % segs;
        var mx = Math.cos((j + 0.5) * step);
        var my = Math.sin((j + 0.5) * step);
        var nr = rot(mx, my, 0);
        if (nr.y > 0.15) continue;
        var light = 0.78 + 0.25 * Math.max(0, -nr.x * 0.5 - nr.y * 0.5);
        pushPoly([botRing[j], botRing[k], topRing[k], topRing[j]], shadeHex(baseHex, light), 'rgba(0,0,0,0.12)');
      }
    }

    function addCylinderX(x0, x1, oy, oz, radius, segs, baseHex) {
      var step = (Math.PI * 2) / segs;
      var lRing = [];
      var rRing = [];
      for (var i = 0; i < segs; i++) {
        var a = i * step;
        var py = oy + Math.cos(a) * radius;
        var pz = oz + Math.sin(a) * radius;
        lRing.push([x0, py, pz]);
        rRing.push([x1, py, pz]);
      }
      pushPoly(lRing, shadeHex(baseHex, 0.94), 'rgba(0,0,0,0.22)');
      pushPoly(rRing, shadeHex(baseHex, 0.78), 'rgba(0,0,0,0.22)');
      for (var j = 0; j < segs; j++) {
        var k = (j + 1) % segs;
        var my = Math.cos((j + 0.5) * step);
        var mz = Math.sin((j + 0.5) * step);
        var nr = rot(0, my, mz);
        if (nr.y > 0.15) continue;
        var light = 0.76 + 0.30 * Math.max(0, mz * 0.7 + 0.3);
        pushPoly([lRing[j], lRing[k], rRing[k], rRing[j]], shadeHex(baseHex, light), 'rgba(0,0,0,0.10)');
      }
    }

    // Place packages side-by-side along X
    var cursorX = -totalSpanX / 2;
    var labelAnchors = [];

    pkgs.forEach(function (p, idx) {
      var s = pkg3dState.trueScale ? 1 : (normSpan / Math.max(p.footprintL || p.L, p.footprintW || p.W, 1));
      var spanX = spans[idx];
      var ox = cursorX + spanX / 2;
      cursorX += spanX + gap;

      var L = p.L * s;
      var W = p.W * s;
      var H = p.H * s;
      var fW = (p.footprintW || p.W) * s;
      var metalHex = '#c5cdd6';
      var goldHex = p.lidColor || '#d4af37';

      // Shadow pad on PCB
      pushPoly([
        [ox - (p.footprintL * s) / 2, -fW / 2, 0.01],
        [ox + (p.footprintL * s) / 2, -fW / 2, 0.01],
        [ox + (p.footprintL * s) / 2, fW / 2, 0.01],
        [ox - (p.footprintL * s) / 2, fW / 2, 0.01]
      ], 'rgba(15, 23, 42, 0.08)', 'rgba(15, 23, 42, 0.14)');

      if (p.shape === 'chip') {
        var tLen = (p.termLen || L * 0.18) * s;
        var mid0 = ox - L / 2 + tLen;
        var mid1 = ox + L / 2 - tLen;
        addBox(mid0, mid1, -W / 2, W / 2, 0.02, H, p.bodyColor);
        addBox(ox - L / 2, mid0, -W / 2 - 0.02 * s, W / 2 + 0.02 * s, 0, H + 0.02 * s, metalHex);
        addBox(mid1, ox + L / 2, -W / 2 - 0.02 * s, W / 2 + 0.02 * s, 0, H + 0.02 * s, metalHex);
        if (p.polarized) {
          addBox(ox - L / 2 + tLen * 0.1, ox - L / 2 + tLen * 1.15, -W * 0.42, W * 0.42, H, H + 0.06 * s, '#e59f2a');
        }
      } else if (p.shape === 'smps_stacked') {
        var lfW = 0.9 * s;
        addBox(ox - L / 2, ox - L / 2 + lfW, -W / 2, W / 2, 0, H * 0.88, metalHex);
        addBox(ox + L / 2 - lfW, ox + L / 2, -W / 2, W / 2, 0, H * 0.88, metalHex);
        addBox(ox - L / 2 + lfW, ox + L / 2 - lfW, -W * 0.46, W * 0.46, H * 0.12, H * 0.52, p.bodyColor);
        addBox(ox - L / 2 + lfW, ox + L / 2 - lfW, -W * 0.46, W * 0.46, H * 0.56, H, p.bodyColor);
      } else if (p.shape === 'flatpack') {
        var bodyZ0 = 0.25 * s;
        addBox(ox - L / 2, ox + L / 2, -W / 2, W / 2, bodyZ0, H, p.bodyColor);
        addBox(ox - L * 0.38, ox + L * 0.38, -W * 0.36, W * 0.36, H, H + 0.18 * s, goldHex);
        var perSide = Math.max(2, Math.floor((p.pins || 14) / 2));
        var pPitch = (p.pitch || 1.27) * s;
        var spanLeads = (perSide - 1) * pPitch;
        var leadW = Math.min(0.45 * s, pPitch * 0.42);
        var leadExt = (fW - W) / 2;
        for (var li = 0; li < perSide; li++) {
          var lx = ox - spanLeads / 2 + li * pPitch;
          addBox(lx - leadW / 2, lx + leadW / 2, -W / 2 - leadExt, -W / 2, 0, bodyZ0 + 0.3 * s, goldHex);
          addBox(lx - leadW / 2, lx + leadW / 2, W / 2, W / 2 + leadExt, 0, bodyZ0 + 0.3 * s, goldHex);
        }
        // Pin 1 dot
        addBox(ox - L * 0.35, ox - L * 0.27, -W * 0.34, -W * 0.24, H + 0.18 * s, H + 0.22 * s, '#1e293b');
      } else if (p.shape === 'dip') {
        var dipZ0 = H * 0.35;
        addBox(ox - L / 2, ox + L / 2, -W / 2, W / 2, dipZ0, H, p.bodyColor);
        addBox(ox - L * 0.36, ox + L * 0.36, -W * 0.34, W * 0.34, H, H + 0.16 * s, goldHex);
        var dSide = Math.max(2, Math.floor((p.pins || 16) / 2));
        var dPitch = (p.pitch || 2.54) * s;
        var dSpan = (dSide - 1) * dPitch;
        for (var di = 0; di < dSide; di++) {
          var dx = ox - dSpan / 2 + di * dPitch;
          addBox(dx - 0.25 * s, dx + 0.25 * s, -W / 2 - 0.35 * s, -W / 2, 0, dipZ0 + 0.4 * s, metalHex);
          addBox(dx - 0.25 * s, dx + 0.25 * s, W / 2, W / 2 + 0.35 * s, 0, dipZ0 + 0.4 * s, metalHex);
        }
      } else if (p.shape === 'lcc') {
        addBox(ox - L / 2, ox + L / 2, -W / 2, W / 2, 0, H, p.bodyColor);
        addBox(ox - L * 0.38, ox + L * 0.38, -W * 0.38, W * 0.38, H, H + 0.15 * s, goldHex);
        var perEdge = Math.max(1, Math.round((p.pins || 20) / 4));
        for (var ci = 0; ci < perEdge; ci++) {
          var frac = perEdge === 1 ? 0 : (ci / (perEdge - 1) - 0.5) * 0.72;
          var pw = Math.min(L, W) * 0.08;
          addBox(ox + frac * L - pw, ox + frac * L + pw, -W / 2 - 0.05 * s, -W / 2, 0, H * 0.7, goldHex);
          addBox(ox + frac * L - pw, ox + frac * L + pw, W / 2, W / 2 + 0.05 * s, 0, H * 0.7, goldHex);
        }
      } else if (p.shape === 'qfp') {
        var qZ0 = 0.4 * s;
        addBox(ox - L / 2, ox + L / 2, -W / 2, W / 2, qZ0, H, p.bodyColor);
        addBox(ox - L * 0.38, ox + L * 0.38, -W * 0.38, W * 0.38, H, H + 0.16 * s, goldHex);
        var qSide = Math.max(3, Math.floor((p.pins || 44) / 4));
        var qExt = Math.max(1.2 * s, (fW - W) / 2);
        for (var qi = 0; qi < qSide; qi++) {
          var qPos = (qi / (qSide - 1) - 0.5) * L * 0.82;
          var qw = L * 0.025;
          addBox(ox + qPos - qw, ox + qPos + qw, -W / 2 - qExt, -W / 2, 0, qZ0 + 0.4 * s, goldHex);
          addBox(ox + qPos - qw, ox + qPos + qw, W / 2, W / 2 + qExt, 0, qZ0 + 0.4 * s, goldHex);
          addBox(-L / 2 + ox - qExt, ox - L / 2, qPos - qw, qPos + qw, 0, qZ0 + 0.4 * s, goldHex);
          addBox(ox + L / 2, ox + L / 2 + qExt, qPos - qw, qPos + qw, 0, qZ0 + 0.4 * s, goldHex);
        }
      } else if (p.shape === 'bga') {
        var colH = H * 0.42;
        addBox(ox - L / 2, ox + L / 2, -W / 2, W / 2, colH, H, p.bodyColor);
        addBox(ox - L * 0.36, ox + L * 0.36, -W * 0.36, W * 0.36, H, H + 0.2 * s, p.lidColor || goldHex);
        var gridN = 6;
        for (var bx = 0; bx < gridN; bx++) {
          for (var by = 0; by < gridN; by++) {
            var bpx = ox + (bx / (gridN - 1) - 0.5) * L * 0.82;
            var bpy = (by / (gridN - 1) - 0.5) * W * 0.82;
            addCylinderZ(bpx, bpy, 0, colH, L * 0.028, 6, metalHex);
          }
        }
      } else if (p.shape === 'cylinder_axial') {
        var rad = W / 2;
        addCylinderX(ox - L / 2, ox + L / 2, 0, rad, rad, 12, p.bodyColor);
        addCylinderX(ox - L / 2, ox - L / 2 + L * 0.14, 0, rad, rad * 1.02, 12, metalHex);
        addCylinderX(ox + L / 2 - L * 0.14, ox + L / 2, 0, rad, rad * 1.02, 12, metalHex);
        if ((p.footprintL * s) > L * 1.1) {
          var leadSpan = ((p.footprintL * s) - L) / 2;
          addCylinderX(ox - L / 2 - leadSpan, ox - L / 2, 0, rad, rad * 0.16, 8, metalHex);
          addCylinderX(ox + L / 2, ox + L / 2 + leadSpan, 0, rad, rad * 0.16, 8, metalHex);
        }
      } else if (p.shape === 'can_radial') {
        var cRad = Math.min(L, W) / 2;
        var pinH = H * 0.25;
        addCylinderZ(ox, 0, pinH, pinH + H * 0.12, cRad * 1.06, 16, metalHex);
        addCylinderZ(ox, 0, pinH + H * 0.12, H, cRad * 0.94, 16, p.bodyColor);
        for (var ri = 0; ri < 6; ri++) {
          var ra = (ri / 6) * Math.PI * 2;
          addCylinderZ(ox + Math.cos(ra) * cRad * 0.55, Math.sin(ra) * cRad * 0.55, 0, pinH, cRad * 0.06, 6, goldHex);
        }
      } else if (p.shape === 'power_tab') {
        var tabH = H * 0.24;
        addBox(ox - L / 2, ox + L / 2, -W / 2, W / 2, 0, tabH, metalHex);
        addBox(ox - L * 0.34, ox + L * 0.34, -W * 0.36, W * 0.36, tabH, H, p.bodyColor);
        var pinExt = Math.max(2 * s, ((p.footprintL * s) - L) * 0.7);
        for (var pi = -1; pi <= 1; pi++) {
          addCylinderX(ox + L / 2, ox + L / 2 + pinExt, pi * W * 0.24, tabH * 0.6, 0.35 * s, 8, goldHex);
        }
      } else if (p.shape === 'connector_d') {
        addBox(ox - L / 2, ox + L / 2, -W / 2, W / 2, 0, H * 0.28, p.bodyColor);
        addBox(ox - L * 0.36, ox + L * 0.36, -W * 0.42, W * 0.42, H * 0.28, H, p.bodyColor);
        addBox(ox - L * 0.32, ox + L * 0.32, -W * 0.30, W * 0.30, H, H + 0.15 * s, '#1f2937');
      } else if (p.shape === 'connector_circ') {
        var cr = Math.min(W, H) / 2;
        addCylinderX(ox - L * 0.48, ox - L * 0.35, 0, cr, cr * 1.12, 18, p.bodyColor);
        addCylinderX(ox - L * 0.35, ox + L * 0.18, 0, cr, cr * 0.94, 18, p.bodyColor);
        addCylinderX(ox + L * 0.18, ox + L * 0.48, 0, cr, cr * 1.02, 18, '#4b5563');
      }

      labelAnchors.push({ pkg: p, ox: ox, L: L, W: W, H: H, fW: fW });
    });

    // Draw all sorted polygons
    faces.sort(function (a, b) { return b.depth - a.depth; });
    faces.forEach(function (f) {
      ctx.beginPath();
      ctx.moveTo(f.pts[0].x, f.pts[0].y);
      for (var i = 1; i < f.pts.length; i++) ctx.lineTo(f.pts[i].x, f.pts[i].y);
      ctx.closePath();
      ctx.fillStyle = f.fill;
      ctx.fill();
      if (f.stroke) {
        ctx.strokeStyle = f.stroke;
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }
    });

    // Overlays: dimension callouts & pill-backed leader labels
    labelAnchors.forEach(function (a, aIdx) {
      if (pkg3dState.showDims) {
        var frontY = -a.fW / 2 - 1.1;
        var d1 = proj(a.ox - a.L / 2, frontY, 0);
        var d2 = proj(a.ox + a.L / 2, frontY, 0);
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(d1.x, d1.y);
        ctx.lineTo(d2.x, d2.y);
        ctx.stroke();
        var dimText = a.pkg.L.toFixed(2) + ' × ' + a.pkg.W.toFixed(2) + ' mm';
        var dmx = (d1.x + d2.x) / 2;
        var dmy = Math.max(d1.y, d2.y) + 14;
        ctx.font = '600 10.5px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = bgPaper;
        var tw = ctx.measureText(dimText).width + 8;
        ctx.fillRect(dmx - tw / 2, dmy - 10, tw, 13);
        ctx.fillStyle = accentColor;
        ctx.fillText(dimText, dmx, dmy);
      }
      if (pkg3dState.showLabels) {
        var topP = proj(a.ox, 0, a.H);
        var lift = 28 + (aIdx % 2) * 26;
        var lblY = Math.max(24, topP.y - lift);
        ctx.strokeStyle = lineSoft;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(topP.x, topP.y - 2);
        ctx.lineTo(topP.x, lblY + 12);
        ctx.stroke();

        var titleTxt = a.pkg.code;
        var subTxt = 'H: ' + a.pkg.H.toFixed(2) + ' mm';
        ctx.font = '700 11px system-ui, -apple-system, sans-serif';
        var w1 = ctx.measureText(titleTxt).width;
        ctx.font = '500 9.5px system-ui, -apple-system, sans-serif';
        var w2 = ctx.measureText(subTxt).width;
        var boxW = Math.max(w1, w2) + 14;
        var boxH = 26;
        ctx.fillStyle = bgPaper;
        ctx.strokeStyle = lineSoft;
        ctx.lineWidth = 1;
        ctx.fillRect(topP.x - boxW / 2, lblY - 12, boxW, boxH);
        ctx.strokeRect(topP.x - boxW / 2, lblY - 12, boxW, boxH);

        ctx.textAlign = 'center';
        ctx.fillStyle = inkColor;
        ctx.font = '700 11px system-ui, -apple-system, sans-serif';
        ctx.fillText(titleTxt, topP.x, lblY);
        ctx.fillStyle = mutedColor;
        ctx.font = '500 9.5px system-ui, -apple-system, sans-serif';
        ctx.fillText(subTxt, topP.x, lblY + 11);
      }
    });

    // Scale bar in bottom-left corner (only meaningful in True 1:1 Scale)
    if (pkg3dState.trueScale) {
      var barMm = pxPerMm >= 25 ? 2 : pxPerMm >= 8 ? 5 : 10;
      var barPx = barMm * pxPerMm;
      var bx0 = 16;
      var by0 = cssH - 18;
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx0, by0 - 4);
      ctx.lineTo(bx0, by0);
      ctx.lineTo(bx0 + barPx, by0);
      ctx.lineTo(bx0 + barPx, by0 - 4);
      ctx.stroke();
      ctx.fillStyle = inkColor;
      ctx.font = '700 10.5px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(barMm + ' mm (1:1 relative scale)', bx0 + barPx + 8, by0 - 1);
    }

    var hud = document.getElementById('pkgCanvasHud');
    if (hud) {
      hud.textContent = (pkg3dState.trueScale ? 'True 1:1 Scale · ' + gridStep + ' mm grid' : 'Equalized Fit Mode')
        + ' · Zoom ' + Math.round(pkg3dState.zoom * 100) + '% · Drag to orbit';
    }
  }

  function renderPackageVisualizer() {
    var presetBar = document.getElementById('pkgPresetBar');
    var chipGrid = document.getElementById('pkgChipGrid');
    var tbody = document.getElementById('pkgCompareBody');
    var detailGrid = document.getElementById('pkgDetailGrid');
    var stageCount = document.getElementById('pkgStageCount');
    var searchEl = document.getElementById('pkgSearchInput');
    var famEl = document.getElementById('pkgFamilySelect');
    if (!presetBar || !chipGrid || !tbody || !DLA_PACKAGE_MODELS.length) return;

    // Presets
    presetBar.replaceChildren();
    var pLbl = document.createElement('span');
    pLbl.className = 'pkg-preset-label';
    pLbl.textContent = 'Presets:';
    presetBar.appendChild(pLbl);
    DLA_PACKAGE_PRESETS.forEach(function (pr) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tools-jump-chip pkg-preset-btn';
      var isActive = pr.ids.length === pkg3dState.selectedIds.length
        && pr.ids.every(function (id, i) { return pkg3dState.selectedIds[i] === id; });
      if (isActive) btn.classList.add('is-active');
      btn.textContent = pr.label;
      btn.addEventListener('click', function () {
        pkg3dState.selectedIds = pr.ids.slice();
        pkg3dState.zoom = 1.0;
        renderPackageVisualizer();
      });
      presetBar.appendChild(btn);
    });

    if (stageCount) {
      stageCount.textContent = pkg3dState.selectedIds.length + ' of 4 packages on stage';
    }

    // Filterable picker chips
    var q = searchEl ? searchEl.value.trim().toLowerCase() : '';
    var fam = famEl ? famEl.value : 'all';
    var filtered = DLA_PACKAGE_MODELS.filter(function (p) {
      if (fam !== 'all' && p.family !== fam) return false;
      if (!q) return true;
      var hay = [p.code, p.name, p.family, p.finish, p.notes].concat(p.specs || []).join(' ').toLowerCase();
      return hay.indexOf(q) !== -1;
    });

    chipGrid.replaceChildren();
    filtered.forEach(function (p) {
      var isSel = pkg3dState.selectedIds.indexOf(p.id) !== -1;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pkg-pick-chip' + (isSel ? ' is-selected' : '');
      btn.setAttribute('data-pkg-id', p.id);
      btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      var codeEl = document.createElement('strong');
      codeEl.textContent = p.code;
      var dimEl = document.createElement('span');
      dimEl.textContent = p.L.toFixed(1) + '×' + p.W.toFixed(1) + '×' + p.H.toFixed(1) + ' mm';
      btn.appendChild(codeEl);
      btn.appendChild(dimEl);
      btn.addEventListener('click', function () {
        var idx = pkg3dState.selectedIds.indexOf(p.id);
        if (idx !== -1) {
          if (pkg3dState.selectedIds.length === 1) return; // keep at least 1 package on stage
          pkg3dState.selectedIds.splice(idx, 1);
        } else {
          if (pkg3dState.selectedIds.length >= 4) pkg3dState.selectedIds.shift();
          pkg3dState.selectedIds.push(p.id);
        }
        renderPackageVisualizer();
      });
      chipGrid.appendChild(btn);
    });

    // Comparison Table
    var selectedPkgs = pkg3dState.selectedIds
      .map(function (id) { return DLA_PACKAGE_MODELS.find(function (p) { return p.id === id; }); })
      .filter(Boolean);
    var minArea = Math.min.apply(null, selectedPkgs.map(function (p) { return (p.footprintL || p.L) * (p.footprintW || p.W); }));

    tbody.replaceChildren();
    selectedPkgs.forEach(function (p) {
      var tr = document.createElement('tr');
      var area = (p.footprintL || p.L) * (p.footprintW || p.W);
      var ratio = minArea > 0 ? +(area / minArea).toFixed(1) : 1;
      var milsL = Math.round((p.L / 25.4) * 1000);
      var milsW = Math.round((p.W / 25.4) * 1000);
      var milsH = Math.round((p.H / 25.4) * 1000);

      appendCell(tr, p.code, true);
      appendCell(tr, p.L.toFixed(2) + ' × ' + p.W.toFixed(2) + ' × ' + p.H.toFixed(2), false);
      appendCell(tr, milsL + ' × ' + milsW + ' × ' + milsH + ' mil', false);
      appendCell(tr, (p.footprintL || p.L).toFixed(2) + ' × ' + (p.footprintW || p.W).toFixed(2) + ' mm (' + area.toFixed(1) + ' mm²)', false);
      appendCell(tr, ratio === 1 ? '1.0× (smallest)' : ratio + '× larger', true);
      appendCell(tr, p.pins + (p.pitch ? ' @ ' + p.pitch + ' mm' : ' term'), false);
      appendCell(tr, p.finish, false);

      var specTd = document.createElement('td');
      var specWrap = document.createElement('div');
      specWrap.className = 'pkg-spec-chips';
      (p.specs || []).forEach(function (s) {
        specWrap.appendChild(createStandardChipButton(s));
      });
      specTd.appendChild(specWrap);
      tr.appendChild(specTd);
      tbody.appendChild(tr);
    });

    // Detail Engineering Cards
    if (detailGrid) {
      detailGrid.replaceChildren();
      selectedPkgs.forEach(function (p) {
        var card = document.createElement('article');
        card.className = 'pkg-detail-card';
        var h4 = document.createElement('h4');
        h4.textContent = p.name + ' (' + p.code + ')';
        var meta = document.createElement('p');
        meta.className = 'pkg-detail-meta';
        meta.textContent = p.family + ' · ' + p.pins + ' terminations' + (p.pitch ? ' · ' + p.pitch + ' mm pitch' : '') + ' · ' + p.finish;
        var note = document.createElement('p');
        note.className = 'pkg-detail-note';
        note.textContent = p.notes;
        var precapBtn = document.createElement('button');
        precapBtn.type = 'button';
        precapBtn.className = 'tools-jump-chip pkg-precap-btn';
        precapBtn.textContent = 'Pre-Cap Visual Inspection →';
        precapBtn.addEventListener('click', function () {
          var famStr = (p.family || '').toLowerCase();
          var codeStr = (p.code || '').toLowerCase();
          var targetProfile = '2017K';
          var targetCommodity = 'package';
          if (famStr.indexOf('resistor') !== -1 || codeStr.indexOf('rm') === 0) {
            targetProfile = '2032';
            targetCommodity = 'resistor';
          } else if (famStr.indexOf('mlcc') !== -1 || famStr.indexOf('tantalum') !== -1 || famStr.indexOf('capacitor') !== -1) {
            targetProfile = '2032';
            targetCommodity = 'capacitor';
          } else if (famStr.indexOf('discrete') !== -1 || /to-257|to-254|to-3/.test(codeStr)) {
            targetProfile = '750';
            targetCommodity = 'die';
          }
          var precapTab = document.getElementById('tab-precap');
          if (precapTab) precapTab.click();
          var profSel = document.getElementById('precapProfileSelect');
          if (profSel) {
            profSel.value = targetProfile;
            profSel.dispatchEvent(new Event('change'));
          }
          var commBtn = document.querySelector('#precapCommodityNav [data-commodity="' + targetCommodity + '"]');
          if (commBtn) commBtn.click();
        });
        card.appendChild(h4);
        card.appendChild(meta);
        card.appendChild(note);
        card.appendChild(precapBtn);
        detailGrid.appendChild(card);
      });
    }

    renderPackage3dCanvas();
  }

  function bindPackageVisualizerEvents() {
    if (pkg3dState.eventsBound) return;
    pkg3dState.eventsBound = true;

    var searchEl = document.getElementById('pkgSearchInput');
    var famEl = document.getElementById('pkgFamilySelect');
    if (searchEl) searchEl.addEventListener('input', Utils.debounce(renderPackageVisualizer, 80));
    if (famEl) famEl.addEventListener('change', renderPackageVisualizer);

    Array.prototype.forEach.call(document.querySelectorAll('.pkg-cam-btn'), function (btn) {
      btn.addEventListener('click', function () {
        var cam = btn.getAttribute('data-cam');
        Array.prototype.forEach.call(document.querySelectorAll('.pkg-cam-btn'), function (b) {
          b.classList.toggle('is-active', b === btn);
        });
        if (cam === 'iso') { pkg3dState.yaw = 0.58; pkg3dState.pitch = 0.56; }
        else if (cam === 'top') { pkg3dState.yaw = 0.0; pkg3dState.pitch = 1.54; }
        else if (cam === 'side') { pkg3dState.yaw = 1.57; pkg3dState.pitch = 0.06; }
        else if (cam === 'front') { pkg3dState.yaw = 0.0; pkg3dState.pitch = 0.06; }
        renderPackage3dCanvas();
      });
    });

    var zIn = document.getElementById('pkgZoomIn');
    var zOut = document.getElementById('pkgZoomOut');
    var zReset = document.getElementById('pkgZoomReset');
    var sMode = document.getElementById('pkgScaleMode');
    var dToggle = document.getElementById('pkgToggleDims');
    var lToggle = document.getElementById('pkgToggleLabels');

    if (zIn) zIn.addEventListener('click', function () { pkg3dState.zoom = Math.min(4, pkg3dState.zoom * 1.25); renderPackage3dCanvas(); });
    if (zOut) zOut.addEventListener('click', function () { pkg3dState.zoom = Math.max(0.35, pkg3dState.zoom * 0.8); renderPackage3dCanvas(); });
    if (zReset) zReset.addEventListener('click', function () {
      pkg3dState.yaw = 0.58; pkg3dState.pitch = 0.56; pkg3dState.zoom = 1.0;
      renderPackage3dCanvas();
    });
    if (sMode) sMode.addEventListener('click', function () {
      pkg3dState.trueScale = !pkg3dState.trueScale;
      sMode.setAttribute('aria-pressed', pkg3dState.trueScale ? 'true' : 'false');
      sMode.classList.toggle('is-active', pkg3dState.trueScale);
      sMode.textContent = pkg3dState.trueScale ? 'True 1:1 Scale' : 'Equalized Fit';
      renderPackage3dCanvas();
    });
    if (dToggle) dToggle.addEventListener('change', function () { pkg3dState.showDims = dToggle.checked; renderPackage3dCanvas(); });
    if (lToggle) lToggle.addEventListener('change', function () { pkg3dState.showLabels = lToggle.checked; renderPackage3dCanvas(); });

    var canvas = document.getElementById('pkg3dCanvas');
    if (canvas) {
      var dragging = false;
      var lastX = 0;
      var lastY = 0;
      canvas.addEventListener('mousedown', function (e) { dragging = true; lastX = e.clientX; lastY = e.clientY; });
      window.addEventListener('mousemove', function (e) {
        if (!dragging) return;
        var dx = e.clientX - lastX;
        var dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        pkg3dState.yaw += dx * 0.01;
        pkg3dState.pitch = Math.max(0.05, Math.min(1.55, pkg3dState.pitch + dy * 0.01));
        renderPackage3dCanvas();
      });
      window.addEventListener('mouseup', function () { dragging = false; });
      canvas.addEventListener('wheel', function (e) {
        e.preventDefault();
        pkg3dState.zoom = Math.max(0.35, Math.min(4, pkg3dState.zoom * (e.deltaY < 0 ? 1.12 : 0.89)));
        renderPackage3dCanvas();
      }, { passive: false });
      window.addEventListener('resize', Utils.debounce(function () {
        if (activeTabId === 'tab-guides' && activeGuideSection === 'packagesSection') renderPackage3dCanvas();
      }, 100));
    }
  }

  /* -------------------- #4: BOM / Parts List Pedigree Auditor -------------------- */

  var lastBomRows = [];

  function renderBomAuditor() {
    var input = document.getElementById('bomInput');
    var tbody = document.getElementById('bomResultsBody');
    var summary = document.getElementById('bomSummary');
    var empty = document.getElementById('bomEmpty');
    var expCsv = document.getElementById('exportBomCsv');
    var expMd = document.getElementById('copyBomMarkdown');
    if (!input || !tbody) return;

    var baselineEl = document.getElementById('bomBaselineSelect');
    var filterEl = document.getElementById('bomStatusFilter');
    var baseline = baselineEl ? baselineEl.value : 'space';
    var statusFilter = filterEl ? filterEl.value : 'all';
    var rows = Tools.auditBomPartNumbers(input.value, ensureGlobalSearchIndex(), baseline);
    lastBomRows = rows;
    tbody.replaceChildren();
    if (expCsv) expCsv.disabled = rows.length === 0;
    if (expMd) expMd.disabled = rows.length === 0;

    if (!rows.length) {
      summary.textContent = '';
      if (empty) empty.hidden = false;
      return;
    }
    if (empty) empty.hidden = true;

    var passCount = rows.filter(function (r) { return r.status === 'pass'; }).length;
    var reviewCount = rows.filter(function (r) { return r.status === 'review'; }).length;
    var flagCount = rows.filter(function (r) { return r.status === 'flag'; }).length;
    var readyWord = baseline === 'military' ? 'hi-rel ready' : 'space-ready';
    var visibleRows = rows.filter(function (r) {
      if (statusFilter === 'all') return true;
      if (statusFilter === 'issues') return r.status !== 'pass';
      return r.status === statusFilter;
    });
    summary.textContent = rows.length + ' unique parts audited: ' + passCount + ' ' + readyWord + ', ' + reviewCount + ' review needed, ' + flagCount + ' flagged.'
      + (visibleRows.length !== rows.length ? ' Showing ' + visibleRows.length + '.' : '');

    if (!visibleRows.length) {
      var emptyTr = document.createElement('tr');
      var emptyTd = document.createElement('td');
      emptyTd.colSpan = 5;
      emptyTd.className = 'bom-filter-empty';
      emptyTd.textContent = 'No parts match the selected filter.';
      emptyTr.appendChild(emptyTd);
      tbody.appendChild(emptyTr);
      return;
    }

    visibleRows.forEach(function (r) {
      var tr = document.createElement('tr');
      appendCell(tr, r.partNumber, true);

      var statusTd = document.createElement('td');
      var badge = document.createElement('span');
      badge.className = 'cheat-badge ' + (r.status === 'pass' ? 'cheat-badge--req' : r.status === 'review' ? 'cheat-badge--sample' : 'cheat-badge--opt');
      badge.textContent = r.status === 'pass' ? '☑ PASS' : r.status === 'review' ? '◐ REVIEW' : '⚠ FLAG';
      statusTd.appendChild(badge);
      tr.appendChild(statusTd);

      appendCell(tr, r.pedigree, false);
      appendCell(tr, r.findings, false);

      var actTd = document.createElement('td');
      if (r.guideSpecId) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'open-button';
        btn.textContent = 'Guide →';
        btn.addEventListener('click', function () {
          activatePrimaryTab('tab-guides', false);
          activateGuideSection('screeningGuidesSection', false);
          renderScreeningGuide(r.guideSpecId);
          syncUrlHash();
        });
        actTd.appendChild(btn);
      }
      tr.appendChild(actTd);
      tbody.appendChild(tr);
    });
  }

  function exportBomCsv() {
    if (!lastBomRows.length) return;
    var headers = ['Part Number', 'Readiness', 'Decoded Pedigree', 'Governing Spec', 'Audit Findings'];
    var rows = lastBomRows.map(function (r) { return [r.partNumber, r.status.toUpperCase(), r.pedigree, r.governingSpec, r.findings]; });
    downloadTextFile('bom-pedigree-audit.csv', Utils.buildCsv(headers, rows), 'text/csv');
    showToast('Exported BOM pedigree audit CSV.', 'success');
  }

  function copyBomMarkdown() {
    if (!lastBomRows.length) return;
    var headers = ['Part Number', 'Readiness', 'Decoded Pedigree', 'Governing Spec', 'Audit Findings'];
    var rows = lastBomRows.map(function (r) { return [r.partNumber, r.status.toUpperCase(), r.pedigree, r.governingSpec, r.findings]; });
    copyTextToClipboard(Utils.buildMarkdownTable(headers, rows), 'Copied BOM pedigree audit as Markdown.');
  }

  /* -------------------- #5: Spaceflight Derating Calculator -------------------- */

  function populateDeratingCommodities() {
    var sel = document.getElementById('deratingCommodity');
    if (!sel || sel.options.length) return;
    DERATING_RULES.forEach(function (rule) {
      var opt = document.createElement('option');
      opt.value = rule.id;
      opt.textContent = rule.label;
      sel.appendChild(opt);
    });
  }

  function renderDeratingCalculator() {
    var sel = document.getElementById('deratingCommodity');
    var lvlEl = document.getElementById('deratingLevel');
    var vEl = document.getElementById('deratingVoltage');
    var pEl = document.getElementById('deratingPower');
    var tEl = document.getElementById('deratingTemp');
    var out = document.getElementById('deratingResults');
    if (!sel || !lvlEl || !out) return;

    var rule = DERATING_RULES.find(function (r) { return r.id === sel.value; }) || DERATING_RULES[0];
    var res = Tools.calculateDerating(rule, lvlEl.value, vEl ? vEl.value : 0, pEl ? pEl.value : 0, tEl ? tEl.value : 125);
    out.replaceChildren();
    if (!res) return;

    var cards = [
      { label: 'Max Allowed Voltage (' + res.vRatioPct + '%)', val: res.maxAllowedVoltage !== null ? res.maxAllowedVoltage + ' V' : '—' },
      { label: 'Max Allowed Power / Current (' + res.pRatioPct + '%)', val: res.maxAllowedPower !== null ? String(res.maxAllowedPower) : '—' },
      { label: 'Max Operating Temp', val: res.maxAllowedTempC + ' °C' }
    ];
    if (res.minSeriesResistanceOhm !== null) {
      cards.push({ label: 'Min Series Resistance (MIL-PRF-55365)', val: res.minSeriesResistanceOhm + ' Ω' });
    }
    cards.forEach(function (c) {
      var card = document.createElement('div');
      card.className = 'derating-stat-card';
      var sp = document.createElement('span');
      sp.textContent = c.label;
      var st = document.createElement('strong');
      st.textContent = c.val;
      card.appendChild(sp);
      card.appendChild(st);
      out.appendChild(card);
    });
    var note = document.createElement('p');
    note.className = 'derating-note';
    note.textContent = res.note;
    out.appendChild(note);

    // Applied-stress margin check
    var stressOut = document.getElementById('deratingStressResults');
    var applied = {
      voltage: (document.getElementById('deratingAppliedVoltage') || {}).value,
      power: (document.getElementById('deratingAppliedPower') || {}).value,
      temp: (document.getElementById('deratingAppliedTemp') || {}).value
    };
    var stress = Tools.evaluateDeratingStress(res, applied);
    lastDerating = { result: res, stress: stress, levelLabel: lvlEl.options[lvlEl.selectedIndex] ? lvlEl.options[lvlEl.selectedIndex].textContent : lvlEl.value, rated: { v: vEl ? vEl.value : '', p: pEl ? pEl.value : '', t: tEl ? tEl.value : '' } };
    if (!stressOut) return;
    stressOut.replaceChildren();
    if (!stress.checks.length) {
      stressOut.hidden = true;
      return;
    }
    stressOut.hidden = false;
    var statusText = { pass: 'PASS', marginal: 'MARGINAL', fail: 'FAIL' };
    var head = document.createElement('div');
    head.className = 'derating-stress-head';
    var overallBadge = document.createElement('span');
    overallBadge.className = 'derating-stress-badge is-' + stress.overall;
    overallBadge.textContent = statusText[stress.overall];
    var headText = document.createElement('span');
    headText.textContent = stress.overall === 'pass'
      ? 'All applied stresses are within the derated limits with ≥10% guard band.'
      : stress.overall === 'marginal'
        ? 'Within derated limits but inside the 10% guard band (or <10 °C thermal headroom) — document margin rationale.'
        : 'One or more applied stresses exceed the derated limit — requires redesign or an approved derating waiver.';
    head.appendChild(overallBadge);
    head.appendChild(headText);
    stressOut.appendChild(head);

    stress.checks.forEach(function (c) {
      var row = document.createElement('div');
      row.className = 'derating-stress-row is-' + c.status;
      var label = document.createElement('span');
      label.className = 'derating-stress-label';
      label.textContent = c.label;
      var detail = document.createElement('span');
      detail.className = 'derating-stress-detail';
      var unit = c.unit ? ' ' + c.unit : '';
      detail.textContent = c.applied + unit + ' applied vs. ' + c.limit + unit + ' limit'
        + (c.pctOfLimit !== null ? ' (' + c.pctOfLimit + '% of derated limit)' : ' (' + c.headroom + ' °C headroom)');
      var bar = document.createElement('span');
      bar.className = 'derating-stress-bar';
      var fill = document.createElement('span');
      var pctFill = c.pctOfLimit !== null ? c.pctOfLimit : (c.limit !== 0 ? Math.max(0, (c.applied / c.limit) * 100) : 0);
      fill.style.width = Math.min(100, Math.max(0, pctFill)) + '%';
      bar.appendChild(fill);
      var badge = document.createElement('span');
      badge.className = 'derating-stress-badge is-' + c.status;
      badge.textContent = statusText[c.status];
      row.appendChild(label);
      row.appendChild(detail);
      row.appendChild(bar);
      row.appendChild(badge);
      stressOut.appendChild(row);
    });
  }

  var lastDerating; // populated by renderDeratingCalculator()

  function copyDeratingMarkdown() {
    renderDeratingCalculator();
    if (!lastDerating) return;
    var r = lastDerating.result;
    var lines = [
      '## Derating Worksheet — ' + r.commodity,
      '',
      '- **Assurance level:** ' + lastDerating.levelLabel,
      '- **Rated:** ' + (lastDerating.rated.v || '—') + ' V · ' + (lastDerating.rated.p || '—') + ' W/A · ' + (lastDerating.rated.t || '—') + ' °C',
      '',
      Utils.buildMarkdownTable(['Parameter', 'Derating Factor', 'Max Allowed'], [
        ['Voltage', r.vRatioPct + '%', r.maxAllowedVoltage !== null ? r.maxAllowedVoltage + ' V' : '—'],
        ['Power / Current', r.pRatioPct + '%', r.maxAllowedPower !== null ? String(r.maxAllowedPower) : '—'],
        ['Temperature', '—', r.maxAllowedTempC + ' °C']
      ].concat(r.minSeriesResistanceOhm !== null ? [['Min Series Resistance', '—', r.minSeriesResistanceOhm + ' Ω']] : []))
    ];
    if (lastDerating.stress.checks.length) {
      lines.push('', '### Applied Stress Check — ' + lastDerating.stress.overall.toUpperCase(), '');
      lines.push(Utils.buildMarkdownTable(['Parameter', 'Applied', 'Limit', '% of Limit / Headroom', 'Status'],
        lastDerating.stress.checks.map(function (c) {
          return [c.label, c.applied + (c.unit ? ' ' + c.unit : ''), c.limit + (c.unit ? ' ' + c.unit : ''),
            c.pctOfLimit !== null ? c.pctOfLimit + '%' : c.headroom + ' °C', c.status.toUpperCase()];
        })));
    }
    if (r.note) lines.push('', '> ' + r.note);
    copyTextToClipboard(lines.join('\n'), 'Copied derating worksheet as Markdown.');
  }

  /* -------------------- Complete Test Methods Directory (883 / 750 / 202 / 810H / 461G / DO-160G) -------------------- */

  function renderTestMethodPartLinks() {
    var container = document.getElementById('testMethodPartLinks');
    if (!container) return;
    container.replaceChildren();

    MIL_TEST_METHOD_STANDARDS.forEach(function (std) {
      var group = document.createElement('div');
      group.className = 'test-method-part-group';

      var head = document.createElement('div');
      head.className = 'test-method-part-group-head';
      var title = document.createElement('strong');
      title.textContent = std.id;
      var meta = document.createElement('span');
      meta.textContent = std.title + ' (' + std.revision + ')';
      head.appendChild(title);
      head.appendChild(meta);
      group.appendChild(head);

      var links = document.createElement('div');
      links.className = 'official-source-links';

      if (std.mainPdfUrl && std.mainPdfUrl !== std.dlaPageUrl) {
        var mainLink = document.createElement('a');
        mainLink.href = std.mainPdfUrl;
        mainLink.target = '_blank';
        mainLink.rel = 'noopener noreferrer';
        mainLink.textContent = 'Main Body (' + std.mainPdfUrl.split('/').pop() + ') ↗';
        bindRecentTracking(mainLink, std.id + ' Main Body', std.mainPdfUrl, 'Test Method');
        links.appendChild(mainLink);
      }

      (std.parts || []).forEach(function (part) {
        if (!part.isDirectPdf) return;
        var a = document.createElement('a');
        a.href = part.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = part.id + ' (' + part.pdfFile + ') ↗';
        a.title = std.id + ' ' + part.label;
        bindRecentTracking(a, std.id + ' ' + part.id, part.url, 'Test Method');
        links.appendChild(a);
      });

      var dlaPage = document.createElement('a');
      dlaPage.href = std.dlaPageUrl;
      dlaPage.target = '_blank';
      dlaPage.rel = 'noopener noreferrer';
      dlaPage.textContent = (std.sourceLinkLabel || ('DLA ' + std.id + ' page')) + ' ↗';
      bindRecentTracking(dlaPage, std.id + ' Official Source', std.dlaPageUrl, 'Test Method');
      links.appendChild(dlaPage);

      group.appendChild(links);
      container.appendChild(group);
    });
  }

  function populateTestMethodPartFilter(selectedStandard) {
    var partSelect = document.getElementById('testMethodPartFilter');
    if (!partSelect) return;
    var previous = partSelect.value || 'all';
    partSelect.replaceChildren();

    var allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = 'All parts / series';
    partSelect.appendChild(allOpt);

    var parts = [];
    var seen = new Set();
    MIL_TEST_METHOD_STANDARDS.forEach(function (std) {
      if (selectedStandard && selectedStandard !== 'all' && std.id !== selectedStandard) return;
      (std.parts || []).forEach(function (part) {
        var key = selectedStandard && selectedStandard !== 'all' ? part.id : (std.id + ':' + part.id);
        if (seen.has(part.id)) return;
        seen.add(part.id);
        var count = MIL_TEST_METHODS.filter(function (m) {
          return (!selectedStandard || selectedStandard === 'all' || m.standard === selectedStandard) && m.part === part.id;
        }).length;
        parts.push({ id: part.id, label: (selectedStandard && selectedStandard !== 'all' ? part.label : part.id) + ' (' + count + ')' });
        void key;
      });
    });

    parts.forEach(function (p) {
      var opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.label;
      partSelect.appendChild(opt);
    });

    partSelect.value = parts.some(function (p) { return p.id === previous; }) ? previous : 'all';
  }

  function populateTestMethodFilters() {
    var stdSelect = document.getElementById('testMethodStandardFilter');
    if (!stdSelect) return;
    stdSelect.replaceChildren();

    var allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = 'All standards (' + MIL_TEST_METHODS.length.toLocaleString() + ')';
    stdSelect.appendChild(allOpt);

    MIL_TEST_METHOD_STANDARDS.forEach(function (std) {
      var count = MIL_TEST_METHODS.filter(function (m) { return m.standard === std.id; }).length;
      var opt = document.createElement('option');
      opt.value = std.id;
      opt.textContent = std.id + ' (' + count.toLocaleString() + ')';
      stdSelect.appendChild(opt);
    });

    populateTestMethodPartFilter('all');
  }

  function renderTestMethods() {
    var tbody = document.getElementById('testMethodsTableBody');
    if (!tbody) return;
    var query = document.getElementById('testMethodSearchInput').value;
    var stdFilter = document.getElementById('testMethodStandardFilter').value || 'all';
    var partFilter = document.getElementById('testMethodPartFilter').value || 'all';
    var terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);

    var matches = Tools.filterTestMethods(MIL_TEST_METHODS, query, stdFilter, partFilter);
    lastTestMethodMatches = matches;

    var shown = matches.slice(0, visibleTestMethodsLimit);
    tbody.replaceChildren();

    shown.forEach(function (tm) {
      var tr = document.createElement('tr');

      var methodTd = document.createElement('td');
      methodTd.className = 'tm-method-cell';
      var methodBadge = document.createElement('span');
      methodBadge.className = 'tm-method-badge';
      appendHighlightedText(methodBadge, tm.method, terms);
      methodTd.appendChild(methodBadge);
      tr.appendChild(methodTd);

      var titleTd = document.createElement('td');
      titleTd.className = 'tm-title-cell';
      var titleEl = document.createElement('strong');
      appendHighlightedText(titleEl, tm.title, terms);
      titleTd.appendChild(titleEl);
      if (tm.conditions) {
        var condLine = document.createElement('span');
        condLine.className = 'tm-conditions-summary';
        appendHighlightedText(condLine, tm.conditions, terms);
        titleTd.appendChild(condLine);
      }
      if (tm.subGroup || tm.note) {
        var metaLine = document.createElement('span');
        metaLine.className = 'tm-title-meta' + (tm.note && /Cancelled|Superseded/i.test(tm.note) ? ' is-warning' : '');
        metaLine.textContent = [tm.subGroup, tm.note].filter(Boolean).join(' · ');
        titleTd.appendChild(metaLine);
      }
      tr.appendChild(titleTd);

      var stdTd = document.createElement('td');
      stdTd.className = 'tm-part-cell';
      var stdTag = document.createElement('span');
      stdTag.className = 'tm-std-tag';
      stdTag.textContent = tm.standard;
      var partDesc = document.createElement('span');
      partDesc.className = 'tm-part-label';
      partDesc.textContent = tm.partLabel;
      stdTd.appendChild(stdTag);
      stdTd.appendChild(partDesc);
      tr.appendChild(stdTd);

      var actionsTd = document.createElement('td');
      actionsTd.className = 'tm-actions-cell';
      var actions = document.createElement('div');
      actions.className = 'row-actions';

      var favId = 'TM:' + tm.standard + ':' + tm.baseMethod;
      actions.appendChild(createFavoriteButton(favId, tm.citation, function () {
        if (initializedTabs['tab-search']) renderGlobalSearch();
      }));

      actions.appendChild(createCopyCitationButton({
        number: tm.citation,
        title: tm.title,
        url: tm.url
      }));

      var openLink = document.createElement('a');
      openLink.className = 'open-button' + (tm.isDirectPdf ? '' : ' is-detail');
      openLink.href = tm.url;
      openLink.target = '_blank';
      openLink.rel = 'noopener noreferrer';
      openLink.textContent = tm.actionLabel || (tm.isDirectPdf ? (tm.pdfFile + ' ↗') : (tm.pdfFile + ' ↗'));
      openLink.title = 'Open ' + tm.standard + ' ' + tm.part + ' (' + tm.pdfFile + ')';
      bindRecentTracking(openLink, tm.citation + ' — ' + tm.title, tm.url, 'Test Method');
      actions.appendChild(openLink);

      actionsTd.appendChild(actions);
      tr.appendChild(actionsTd);
      tbody.appendChild(tr);
    });

    document.getElementById('testMethodsResultCount').textContent =
      'Showing ' + shown.length.toLocaleString() + ' of ' + matches.length.toLocaleString() +
      ' matching test method' + (matches.length === 1 ? '' : 's') +
      ' (' + MIL_TEST_METHODS.length.toLocaleString() + ' indexed across MIL-STD-883, 750, 202, 810H, 461G & RTCA DO-160G)';

    var hasMore = shown.length < matches.length;
    var loadMoreBtn = document.getElementById('testMethodsLoadMore');
    loadMoreBtn.hidden = !hasMore;
    document.getElementById('testMethodsShownCount').textContent = hasMore
      ? ('Showing ' + shown.length.toLocaleString() + ' of ' + matches.length.toLocaleString())
      : '';
    document.getElementById('testMethodsEmpty').hidden = matches.length > 0;
    document.getElementById('exportTestMethodsCsv').disabled = matches.length === 0;
    document.getElementById('copyTestMethodsMarkdown').disabled = matches.length === 0;
  }

  function exportTestMethodsCsv() {
    if (!lastTestMethodMatches.length) return;
    var headers = ['Standard', 'Method', 'Base Method', 'Title', 'Conditions / Range', 'Part', 'Sub-Group', 'Source File', 'URL', 'Notes'];
    var rows = lastTestMethodMatches.map(function (tm) {
      return [tm.standard, tm.method, tm.baseMethod, tm.title, tm.conditions || '', tm.partLabel, tm.subGroup, tm.pdfFile, tm.url, tm.note];
    });
    Storage.downloadFile('mil-std-test-methods.csv', Utils.buildCsv(headers, rows), 'text/csv;charset=utf-8');
    showToast('Exported ' + lastTestMethodMatches.length.toLocaleString() + ' test methods to CSV.');
  }

  function copyTestMethodsMarkdown() {
    if (!lastTestMethodMatches.length) return;
    var subset = lastTestMethodMatches.slice(0, 200);
    var headers = ['Citation', 'Title', 'Part', 'Official Source'];
    var rows = subset.map(function (tm) {
      return [tm.citation, tm.title, tm.partLabel, tm.url];
    });
    Storage.copyToClipboard(Utils.buildMarkdownTable(headers, rows)).then(function () {
      showToast('Copied Markdown table (' + subset.length.toLocaleString() + ' test methods).');
    }).catch(function () { showToast('Could not copy Markdown table.'); });
  }

  /* -------------------- Command Palette (Ctrl+K / Cmd+K) -------------------- */

  function getPaletteCommands() {
    return [
      { type: 'Tab', title: 'Search all catalogs', sub: 'Cross-catalog search across DLA, Test Methods, JEDEC, IPC, NASA, and Saved links', run: function () { activatePrimaryTab('tab-search', false); globalSearchInput.focus(); } },
      { type: 'Tab', title: 'Test methods (883 · 750 · 202 · 810H · 461G · DO-160G)', sub: '426 component & system test methods linking to DLA PDFs, ASSIST, and RTCA', run: function () { activatePrimaryTab('tab-methods', false); document.getElementById('testMethodSearchInput').focus(); } },
      { type: 'Tab', title: 'DLA documents', sub: 'Search 7,445 DLA Weapons Support drawings, SMDs, and specs', run: function () { activatePrimaryTab('tab-dla', false); searchInput.focus(); } },
      { type: 'Tab', title: 'IPC standards lifecycle', sub: '54 IPC & J-STD specs across design, fab, assembly, inspection, and test/repair', run: function () { activatePrimaryTab('tab-standards', false); } },
      { type: 'Tab', title: 'JEDEC documents', sub: 'Search JEDEC standards by family, status, and publication date', run: function () { activatePrimaryTab('tab-jedec', false); jedecSearchInput.focus(); } },
      { type: 'Tab', title: 'NASA & spaceflight standards', sub: 'NASA All Standards, NEPP, EEE-INST-002, NPSL & ESA/ECSS space specs', run: function () { activatePrimaryTab('tab-nasa', false); DOMAIN_TAB_CONFIG['tab-nasa'].searchInput.focus(); } },
      { type: 'Tab', title: 'Aerospace, avionics & DoD system standards', sub: 'DoD ASSIST (810H/461G/704F/1275F), SAE Counterfeit/Quality & RTCA DO-160G/254/178C', run: function () { activatePrimaryTab('tab-aerospace', false); DOMAIN_TAB_CONFIG['tab-aerospace'].searchInput.focus(); } },
      { type: 'Tab', title: 'Automotive & ESD standards', sub: 'AEC-Q100..Q200, ISO 26262/21434/16750/7637, IATF 16949 & ANSI/ESD S20.20', run: function () { activatePrimaryTab('tab-automotive', false); DOMAIN_TAB_CONFIG['tab-automotive'].searchInput.focus(); } },
      { type: 'Tab', title: 'Tools & audit (Decoder · Scanner · PDF Vault · BOM Auditor · Derating)', sub: 'Decode PINs, audit RFP/BOMs, compute EEE-INST-002 derating & link local PDFs', run: function () { activatePrimaryTab('tab-tools', false); document.getElementById('decoderInput').focus(); } },
      { type: 'Tool', title: 'BOM / Parts List Pedigree Auditor', sub: 'Batch-decode MIL part numbers & flag non-space pedigrees or Cd/pure-Sn risks', run: function () { activatePrimaryTab('tab-tools', false); document.getElementById('bomInput').focus(); } },
      { type: 'Tool', title: 'Spaceflight Derating Calculator (EEE-INST-002 / ECSS)', sub: 'Compute max flight V, P/I, temperature & MIL-PRF-55365 min series resistance', run: function () { activatePrimaryTab('tab-tools', false); document.getElementById('deratingCommodity').focus(); } },
      { type: 'Tab', title: 'Reference & guides (Cheat Sheets · MIL-PRF Screening · Equivalency · Matcher · Authority · Glossary)', sub: 'Organized sub-tabs for engineering tables, screening matrices, and acronyms', run: function () { activatePrimaryTab('tab-guides', false); } },
      { type: 'Guide', title: 'Quick-Reference Cheat Sheets (QML/RHA · Screening & Conditions · IPC · MSL · Vias)', sub: 'TM 5004/5005, 19500 JAN/JANS, 2001/2002/1010/1014/3015 conditions, QML, IPC & MSL tables', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('cheatSheetsSection', false); } },
      { type: 'Guide', title: '883 / 750 / 19500 Screening Flows & Stress Condition Lookup Tables', sub: 'TM 5004 Class B vs S, TM 5005 Groups A–E, JAN–JANS tiers, 2001/2002/1010/1014/ESD tables', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('cheatSheetsSection', false); renderCheatSheet('screening'); } },
      { type: 'Guide', title: 'MIL-PRF Screening & QCI Guides (13 Commodity Specs)', sub: '38535 · 38534 · 19500 · 32535 · 123/55681 · 55342 · 55365 · 32700 · 55310 · 83513 · 27 · 981 · 39016', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('screeningGuidesSection', false); } },
      { type: 'Guide', title: 'MIL-PRF-38535 Screening Guide (QML ICs)', sub: 'QML-Q vs QML-V vs QML-Y vs Class N, TM 5004 screening & TM 5005 Groups A–E', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('screeningGuidesSection', false); renderScreeningGuide('prf38535'); } },
      { type: 'Guide', title: 'MIL-PRF-123 / 55681 Screening Guide (PME MLCCs)', sub: '55681 ER vs 123 Level A vs Level T (ultrasonic), LVH & Groups A/B/C', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('screeningGuidesSection', false); renderScreeningGuide('prf123'); } },
      { type: 'Guide', title: 'MIL-PRF-39016 / 83536 Screening Guide (Relays)', sub: '83536 Std vs 39016 ER (L–R) vs Space (PIND/X-Ray), miss-test & Groups A/B/C', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('screeningGuidesSection', false); renderScreeningGuide('prf39016'); } },
      { type: 'Guide', title: 'MIL-PRF-32535 Screening Guide (BME MLCCs)', sub: 'Product Levels M vs T, thermal shock, voltage conditioning, ultrasonic exam & Group A/B/C', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('screeningGuidesSection', false); renderScreeningGuide('prf32535'); } },
      { type: 'Guide', title: 'MIL-PRF-55342 Screening Guide (Chip Resistors)', sub: 'Product Levels C, M/P/R/S, T (Space), thermal shock, power conditioning & Group A/B/C', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('screeningGuidesSection', false); renderScreeningGuide('prf55342'); } },
      { type: 'Guide', title: 'MIL-PRF-55365 Screening Guide (CWR Tantalum)', sub: 'Weibull B/C/D, ER M/P/R/S, Space Level T, Surge Options A/B/C & Group A/B/C', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('screeningGuidesSection', false); renderScreeningGuide('prf55365'); } },
      { type: 'Guide', title: 'MIL-PRF-19500 Screening Guide (Discretes)', sub: 'JAN / JANTX / JANTXV / JANS / JANHC / JANKC, MIL-STD-750 flow, App D/E & Groups A–E', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('screeningGuidesSection', false); renderScreeningGuide('prf19500'); } },
      { type: 'Guide', title: 'MIL-PRF-38534 Screening Guide (Hybrids & MCMs)', sub: 'Class H vs Class K, Element Eval App C, PIND, burn-in, X-ray & Groups A–D', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('screeningGuidesSection', false); renderScreeningGuide('prf38534'); } },
      { type: 'Guide', title: 'MIL-PRF-55310 Screening Guide (Crystal Oscillators)', sub: 'Class B vs Class S, swept quartz, PIND, aging, RGA & Groups A/B/C', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('screeningGuidesSection', false); renderScreeningGuide('prf55310'); } },
      { type: 'Guide', title: 'MIL-DTL-83513 Screening Guide (Micro-D Connectors)', sub: 'Std Mil vs Space-Grade (Mod 429), ASTM E595 outgassing & Groups A/B/C', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('screeningGuidesSection', false); renderScreeningGuide('dtl83513'); } },
      { type: 'Guide', title: 'MIL-PRF-27 Screening Guide (Transformers & Inductors)', sub: 'Level M vs C/T, Grade 4/5/6, thermal shock, corona, seal & Groups A/B/C', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('screeningGuidesSection', false); renderScreeningGuide('prf27'); } },
      { type: 'Guide', title: 'MIL-STD-981 Screening Guide (Custom Space Magnetics)', sub: 'Class B vs Class S, SLDC, outgassing, 25-cyc thermal shock, X-ray & Groups A/B', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('screeningGuidesSection', false); renderScreeningGuide('std981'); } },
      { type: 'Guide', title: 'MIL-PRF-32700 Screening Guide (Polymer Tantalum)', sub: 'Level M vs Level T (Space), voltage aging, Surge Opt C, PRAM & Groups A/B/C', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('screeningGuidesSection', false); renderScreeningGuide('prf32700'); } },
      { type: 'Guide', title: 'Standard Equivalency Matrix (DoD ↔ NASA ↔ ECSS ↔ IPC ↔ Auto)', sub: 'Translate counterpart standards across ecosystems', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('equivalencySection', false); document.getElementById('equivSearchInput').focus(); } },
      { type: 'Guide', title: 'Side-by-Side Spec Comparator & Relationship Map', sub: 'Compare screening, RHA/ELDRS, pure-tin & DPA gaps across 24 specs + interactive graph', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('comparatorSection', false); document.getElementById('compSpecASelect').focus(); } },
      { type: 'Guide', title: 'Failure-Mechanism & Test-Environment Matcher', sub: 'Match symptoms or environments (tin whiskers, black pad, HIRF, radiation) to specs', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('matcherSection', false); document.getElementById('matcherSearchInput').focus(); } },
      { type: 'Guide', title: 'DLA Document Authority & Precedence Guide', sub: 'Procurement hierarchy across all 16 DLA document types (MIL-PRF, SMD, VID, A-A, HDBK)', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('dlaAuthoritySection', false); } },
      { type: 'Guide', title: '3D Package & Chip Size Visualizer (0402 vs 1812 vs CDFP-14)', sub: 'Interactive true-to-scale 3D physical comparison of 35 DLA/MIL packages', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('packagesSection', false); } },
      { type: 'Tool', title: 'MLCC Master Designer & Physics Studio', sub: 'Dynamic MLCC datasheet, 3D cutaway, microstructure, MIL-STD-690 FR & bathtub burn-in', run: function () { activatePrimaryTab('tab-mlcc', false); } },
      { type: 'Tool', title: 'Merged Capacitor Datasheet (32535 / 55681 / 55365)', sub: 'KEMET, KYOCERA AVX & Vishay overlay matrix, MIL-Spec PIN builder & CV disparity explorer', run: function () { activatePrimaryTab('tab-capmatrix', false); } },
      { type: 'Tool', title: 'Pre-Cap Internal Visual Inspection Module (2010 / 2017 / 750 / 2032)', sub: '120-point commodity & pre-seal checklist (883-2010/2017/2032, 750-2069/2070/2072/2073 & epoxy spacing)', run: function () { activatePrimaryTab('tab-precap', false); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: Understanding Test Methods', sub: '883 / 750 / 202 / 810H / 461G / DO-160G explained with interactive citation table & pitfalls', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('test-methods'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: MIL-PRF-55342 Chip Resistors', sub: 'Thin/thick film construction, termination metallurgy (B/C/G/U/W), VCR/noise, derating & Level T', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('prf55342-deep-dive'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: Tantalum Capacitors (MnO₂ & Polymer)', sub: '55365 / 39003 / 32700, surge ignition, 0.3 Ω/V impedance, Weibull & benign polymer failure', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('tantalum-capacitors'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: Ceramic Capacitors (BME & PME MLCC)', sub: '32535 / 123 / 55681, Class I vs II DC bias, flex cracking, LVH & ultrasonic CSAM screening', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('ceramic-mlcc'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: MIL-PRF-38535 & 38534 (QML ICs & Hybrids)', sub: 'QML-Q/V/Y/N vs Hybrid Class H/K, WLA, Element Eval App C, PIND & RHA', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('prf38535-38534'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: MIL-PRF-19500 Discretes (JAN–JANS)', sub: 'JAN/JANTX/JANTXV/JANS, JANHC/JANKC, MIL-STD-750, HTRB & RHA suffixes', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('prf19500-discretes'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: Radiation Effects & RHA (TID, ELDRS & SEE)', sub: 'TM 1019, ELDRS in bipolar ICs, Displacement Damage & SEL/SEU/SEB/SEGR', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('radiation-rha'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: Space & Military Magnetics (981 vs 27)', sub: 'MIL-STD-981 Class S vs MIL-PRF-27, SLDC, Type R flux, outgassing & corona', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('magnetics-981-27'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: Connectors & Relays (38999, 83513 & 39016)', sub: 'Cd Finish W vs Ni/Mod 429, outgassing, relay miss-test & PIND/X-Ray', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('connectors-relays'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: Tin Whiskers & Gold Embrittlement', sub: 'GEIA-STD-0005-2, SnPb alloying, AuSn₄ embrittlement & Hot-Solder-Dip (HSD)', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('tin-whiskers-au'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: Auditing a BOM & SOW for Parts Control', sub: '4-step PDR/CDR audit playbook with RFP Scanner, BOM Auditor & Derating', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('bom-sow-audit'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: Reading Military Part Numbers (PINs)', sub: 'Segment-by-segment anatomy of 5962, JAN, M55342, CDR & D38999 PINs', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('reading-mil-pins'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: Crystal Oscillators & Timing (55310)', sub: 'Class B vs Class S, swept quartz radiation hardness, PIND, aging & RGA', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('oscillators-55310'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: Counterfeit Parts Avoidance (AS5553 / AS6171)', sub: 'Blacktopping, remarking, XRF, X-Ray, decapsulation & GIDEP reporting', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('counterfeit-as5553'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: PCB Finishes & Via Types (31032 / 6012 / 4761)', sub: 'ENIG Black Pad vs ENEPIG vs SnPb HASL, IPC-4761 Type VII & CAF', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('pcb-finishes-vias'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: MSL (J-STD-020) & Space Soldering (J-STD-001)', sub: 'MSL 1–6 floor life, popcorning, baking limits & J-STD-001ES cleanliness/SIR', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('msl-reflow-soldering'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: EMI/EMC, HIRF & Lightning (461G vs DO-160G)', sub: 'CE/CS/RE/RS vs Sec 20/21/22, LISNs, 360° backshells & TVS clamping', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('emi-hirf-lightning'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: Destructive Physical Analysis (MIL-STD-1580)', sub: 'Lot DPA sequence (RGA before delid), bond pull, die shear & MLCC cross-sectioning', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('dpa-1580'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: ESD Physics & Controls (HBM, CDM & S20.20)', sub: 'TM 3015 / JS-001 HBM vs JS-002 CDM sub-ns failure & ANSI/ESD S20.20 ionization', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('esd-hbm-cdm'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: Cross-Ecosystem Translation (DoD ↔ NASA ↔ ECSS ↔ Auto)', sub: 'Mapping DLA, NASA, ESA ECSS, IPC Space Addenda & AEC-Q100/Q200 gaps', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('cross-ecosystem'); } },
      { type: 'Tab', title: 'My saved links & backups', sub: 'Manage personal links, workspace sync, and catalog snapshots', run: function () { activatePrimaryTab('tab-links', false); } },
      { type: 'Action', title: 'Link local PDF folder', sub: 'Index local licensed PDFs in memory for one-click access', run: function () { activatePrimaryTab('tab-tools', false); linkLocalPdfFolder(); } },
      { type: 'Action', title: 'Toggle light / dark theme', sub: 'Switch appearance between Light and Dark mode', run: toggleTheme },
      { type: 'Action', title: 'Theme: Orbital Blueprint (Dark)', sub: 'Deep blueprint navy with crisp cyan-blue accents', run: function () { setTheme('orbital'); } },
      { type: 'Action', title: 'Theme: Avionics Night Console (Dark)', sub: 'Low-glare charcoal console with warm amber & emerald accents', run: function () { setTheme('console'); } },
      { type: 'Action', title: 'Theme: Engineering Paper (Light)', sub: 'Warm low-glare parchment background for extended reading', run: function () { setTheme('parchment'); } },
      { type: 'Action', title: 'Theme: High-Contrast Lab (Dark)', sub: 'Maximum legibility with crisp white text and strong borders', run: function () { setTheme('contrast'); } },
      { type: 'Action', title: 'Toggle Quick links sidebar', sub: 'Collapse or expand the left Quick links panel', run: toggleSidebar },
      { type: 'Action', title: 'Export full workspace backup', sub: 'Download Quick links, Saved links, Favorites, and Theme as JSON', run: exportWorkspaceBackup }
    ];
  }

  function updatePaletteSelection(nextIndex) {
    if (!paletteItems.length) {
      paletteSelectedIndex = 0;
      return;
    }
    paletteSelectedIndex = (nextIndex + paletteItems.length) % paletteItems.length;
    var list = document.getElementById('commandPaletteResults');
    Array.prototype.forEach.call(list.children, function (li, idx) {
      var btn = li.firstChild;
      var isSelected = idx === paletteSelectedIndex;
      btn.setAttribute('aria-selected', isSelected ? 'true' : 'false');
      if (isSelected && typeof btn.scrollIntoView === 'function') {
        btn.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  function executePaletteItem(item) {
    closeCommandPalette(false);
    if (!item) return;
    if (typeof item.run === 'function') {
      item.run();
    } else if (item.url) {
      recordRecentDoc(item.title, item.url, item.type);
      window.open(item.url, '_blank', 'noopener,noreferrer');
    } else if (item.standardNumber) {
      openSavedLinkEditor({ number: item.standardNumber });
    }
  }

  function renderCommandPalette() {
    var input = document.getElementById('commandPaletteInput');
    var list = document.getElementById('commandPaletteResults');
    var status = document.getElementById('commandPaletteStatus');
    var query = input.value.trim();
    var lowerQuery = query.toLocaleLowerCase();
    paletteItems = [];

    var commands = getPaletteCommands();
    if (!query) {
      commands.forEach(function (cmd) { paletteItems.push(cmd); });
      quickBookmarks.slice(0, 6).forEach(function (b) {
        paletteItems.push({ type: 'Quick link', title: b.name, sub: b.url, url: b.url });
      });
      recentDocs.slice(0, 5).forEach(function (r) {
        paletteItems.push({ type: 'Recent', title: r.label, sub: r.url, url: r.url });
      });
      status.textContent = 'Type to search 9,000+ standards, acronyms, quick links, or tabs.';
    } else {
      commands.forEach(function (cmd) {
        if ((cmd.title + ' ' + cmd.sub).toLocaleLowerCase().indexOf(lowerQuery) !== -1) {
          paletteItems.push(cmd);
        }
      });
      Tools.filterGlossary(ENGINEERING_GLOSSARY, query, 'all').slice(0, 4).forEach(function (g) {
        paletteItems.push({
          type: 'Glossary',
          title: g.term + ' — ' + g.expansion,
          sub: g.definition,
          run: function () {
            activatePrimaryTab('tab-guides', false);
            document.getElementById('glossaryCategoryFilter').value = 'all';
            document.getElementById('glossarySearchInput').value = g.term;
            renderGlossary();
            document.getElementById('glossarySection').scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        });
      });
      quickBookmarks.forEach(function (b) {
        if ((b.name + ' ' + b.url).toLocaleLowerCase().indexOf(lowerQuery) !== -1) {
          paletteItems.push({ type: 'Quick link', title: b.name, sub: b.url, url: b.url });
        }
      });
      var searchRes = searchUnifiedRecords(query, 'all', false);
      searchRes.matches.slice(0, 14).forEach(function (match) {
        var r = match.record;
        paletteItems.push({
          type: r.source,
          title: r.number || r.title,
          sub: (r.number && r.title && r.number !== r.title ? r.title : r.metadata || ''),
          url: r.url,
          standardNumber: r.url ? '' : r.number
        });
      });
      status.textContent = paletteItems.length
        ? (searchRes.isFuzzyFallback
          ? 'Showing closest fuzzy matches for "' + query + '"'
          : 'Showing ' + paletteItems.length + ' quick jump results')
        : 'No matches for "' + query + '".';
    }

    list.replaceChildren();
    paletteSelectedIndex = 0;
    paletteItems.forEach(function (item, idx) {
      var li = document.createElement('li');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'command-palette-item';
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', idx === 0 ? 'true' : 'false');

      var main = document.createElement('span');
      main.className = 'command-palette-item-main';
      var titleEl = document.createElement('span');
      titleEl.className = 'command-palette-item-title';
      titleEl.textContent = item.title;
      var subEl = document.createElement('span');
      subEl.className = 'command-palette-item-sub';
      subEl.textContent = item.sub || '';
      main.appendChild(titleEl);
      if (item.sub) main.appendChild(subEl);

      var badge = document.createElement('span');
      badge.className = 'command-palette-item-badge';
      badge.textContent = item.type;

      btn.appendChild(main);
      btn.appendChild(badge);
      btn.addEventListener('mouseenter', function () { updatePaletteSelection(idx); });
      btn.addEventListener('click', function () { executePaletteItem(item); });
      li.appendChild(btn);
      list.appendChild(li);
    });
  }

  function openCommandPalette() {
    var backdrop = document.getElementById('commandPalette');
    var input = document.getElementById('commandPaletteInput');
    paletteReturnFocus = document.activeElement;
    backdrop.hidden = false;
    input.value = '';
    renderCommandPalette();
    input.focus();
  }

  function closeCommandPalette(restoreFocus) {
    var backdrop = document.getElementById('commandPalette');
    if (backdrop.hidden) return;
    backdrop.hidden = true;
    if (restoreFocus !== false && paletteReturnFocus && typeof paletteReturnFocus.focus === 'function') {
      paletteReturnFocus.focus();
    }
    paletteReturnFocus = null;
  }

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
    tab.addEventListener('keydown', function (event) {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft' && event.key !== 'Home' && event.key !== 'End') return;
      event.preventDefault();
      var index = primaryTabs.indexOf(tab);
      if (event.key === 'Home') index = 0;
      else if (event.key === 'End') index = primaryTabs.length - 1;
      else index = (index + (event.key === 'ArrowRight' ? 1 : -1) + primaryTabs.length) % primaryTabs.length;
      activatePrimaryTab(primaryTabs[index].id, true);
    });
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
  document.getElementById('unlinkLocalPdfFolder').addEventListener('click', unlinkLocalPdfFolder);
  document.getElementById('localPdfFolderInput').addEventListener('change', function (event) {
    var files = event.target.files;
    if (!files || !files.length) return;
    var parsed = Storage.LocalPdfVault.fromFileList(files);
    applyLocalPdfVault(parsed.folderName, parsed.entries);
  });
  document.getElementById('localVaultSearch').addEventListener('input', Utils.debounce(renderLocalVaultBrowser, 80));
  document.getElementById('topbarVaultStatus').addEventListener('click', function () {
    activatePrimaryTab('tab-tools', false);
    document.getElementById('vaultHeading').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // BOM Pedigree Auditor & Spaceflight Derating Calculator listeners
  document.getElementById('bomInput').addEventListener('input', Utils.debounce(renderBomAuditor, 120));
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
    if (el) el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', renderDeratingCalculator);
  });
  document.getElementById('copyDeratingMarkdown').addEventListener('click', copyDeratingMarkdown);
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
    activeGraphFocusId = this.value;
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
    activeGraphFocusId = selA.value;
    var focusSel = document.getElementById('compGraphFocusSelect');
    if (focusSel) focusSel.value = selA.value;
    renderSpecComparator();
  });
  document.getElementById('compDiffOnlyToggle').addEventListener('change', renderSpecComparator);
  document.getElementById('compGraphFocusSelect').addEventListener('change', function () {
    activeGraphFocusId = this.value;
    renderSpecRelationshipGraph();
  });
  ['compLayerSpecs', 'compLayerMethods', 'compLayerNotes', 'compGraphDepth'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.addEventListener('change', renderSpecRelationshipGraph);
  });
  Array.prototype.forEach.call(document.querySelectorAll('#compPillarTabs .comp-pillar-tab'), function (btn) {
    btn.addEventListener('click', function () {
      activeCompPillar = btn.getAttribute('data-pillar') || 'all';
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
      activatePrimaryTab('tab-capmatrix', false);
      if (window.CapDatasheet && typeof window.CapDatasheet.focusFilterFromExternal === 'function') {
        window.CapDatasheet.focusFilterFromExternal({
          caseId: mCase,
          dielectric: mDiel === 'C0G' ? 'C0G' : (mDiel === 'X7R' ? 'X7R' : 'all')
        });
      }
      syncUrlHash();
    });
  }
  ['capmOpenMlccBtn', 'capmHeaderOpenMlccBtn'].forEach(function (btnId) {
    var btn = document.getElementById(btnId);
    if (!btn) return;
    btn.addEventListener('click', function () {
      var sel = (window.CapDatasheet && typeof window.CapDatasheet.getCurrentSelection === 'function')
        ? window.CapDatasheet.getCurrentSelection().builder
        : { specId: '32535', caseId: '0805', dielectric: 'E2', voltage: 50 };
      activatePrimaryTab('tab-mlcc', false);
      if (window.MlccDesigner && typeof window.MlccDesigner.loadFromCapSpec === 'function') {
        window.MlccDesigner.loadFromCapSpec(sel);
      }
      syncUrlHash();
    });
  });
  var capmOpen3dBtn = document.getElementById('capmOpen3dPkgBtn');
  if (capmOpen3dBtn) {
    capmOpen3dBtn.addEventListener('click', function () {
      var sel = (window.CapDatasheet && typeof window.CapDatasheet.getCurrentSelection === 'function')
        ? window.CapDatasheet.getCurrentSelection().builder
        : { specId: '32535', caseId: '0805' };
      var pkgId = 'mlcc0805';
      if (sel.specId === '55365') {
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
      pkg3dState.selectedIds = pkgId === 'rm0402' ? ['rm0402', 'mlcc0805'] : ['rm0402', pkgId];
      pkg3dState.zoom = 1.0;
      activatePrimaryTab('tab-guides', false);
      activateGuideSection('packagesSection', false);
      renderPackageVisualizer();
    });
  }
  var capmOpenPrecapBtn = document.getElementById('capmOpenPrecapBtn');
  if (capmOpenPrecapBtn) {
    capmOpenPrecapBtn.addEventListener('click', function () {
      activatePrimaryTab('tab-precap', false);
      var commCapBtn = document.querySelector('#precapCommodityNav [data-commodity="capacitor"]');
      if (commCapBtn) commCapBtn.click();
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
  loadSidebarState();
  loadFavorites();
  loadRecentDocs();
  loadQuickBookmarks();
  loadSavedLinks();

  if (!applyHashState()) {
    activatePrimaryTab('tab-search', false);
  }

  loadCatalogOverridesAsync();

  if ((window.location.protocol === 'https:' || window.location.protocol === 'http:') &&
    'serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(function () {
      // Ignore service worker registration errors in restricted origins.
    });
  }
})();
