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
    'tab-resmatrix': 'resmatrix',
    'tab-bomval': 'bomval',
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
    resmatrix: 'tab-resmatrix',
    bomval: 'tab-bomval',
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
      } else if (targetTab === 'tab-capmatrix' && window.CapDatasheet) {
        if (state.sub && window.CapDatasheet.setCapmSubtab) {
          window.CapDatasheet.setCapmSubtab(state.sub);
        }
        if (state.pdn && window.CapDatasheet.applyPdnHashParam) {
          window.CapDatasheet.applyPdnHashParam(state.pdn);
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
      refreshDossierPreview();
    } else if (tabId === 'tab-mlcc') {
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
    document.body.classList.toggle('is-capmatrix-wide', tabId === 'tab-capmatrix' || tabId === 'tab-resmatrix' || tabId === 'tab-bomval');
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
      { type: 'Tool', title: 'PDN Decoupling Solution Analyzer & WCA Plots', sub: 'Target impedance, 5-strategy trade study, step-load droop ΔV(t) & Multi-Rail CCA consolidator', run: function () { activatePrimaryTab('tab-capmatrix', false); if (window.CapDatasheet && window.CapDatasheet.setCapmSubtab) window.CapDatasheet.setCapmSubtab('trade'); } },
      { type: 'Tool', title: 'Capacitor BOM Dispersion & Consolidation Analyzer', sub: 'Cluster QPL/commercial BOMs by case × capacitance, detect voltage spread & merge PNs', run: function () { activatePrimaryTab('tab-capmatrix', false); if (window.CapDatasheet && window.CapDatasheet.setCapmSubtab) window.CapDatasheet.setCapmSubtab('bom'); } },
      { type: 'Tool', title: 'MIL-Spec Capacitor PIN Builder & Compare Tray', sub: 'Build 32535 / 55681 / 55365 PINs, check DC-bias & EEE-INST-002 derating, compare QPLs', run: function () { activatePrimaryTab('tab-capmatrix', false); if (window.CapDatasheet && window.CapDatasheet.setCapmSubtab) window.CapDatasheet.setCapmSubtab('builder'); } },
      { type: 'Tool', title: 'Capacitor CV Disparity & Vendor Leadership Insights', sub: 'Compare KEMET vs KYOCERA AVX vs Vishay max capacitance & MIL-Spec rules', run: function () { activatePrimaryTab('tab-capmatrix', false); if (window.CapDatasheet && window.CapDatasheet.setCapmSubtab) window.CapDatasheet.setCapmSubtab('insights'); } },
      { type: 'Tool', title: 'MIL-PRF-55342 Chip Resistor Trade Study & PIN Builder', sub: '12 slash sheets (RM0402–RM2512), TCR E/H/K/M, 70→150 °C derating & pulse overload', run: function () { activatePrimaryTab('tab-resmatrix', false); } },
      { type: 'Tool', title: 'BOM Validator & Engineering Part Decoder (Caps & Resistors)', sub: 'Decode pasted BOM PINs + RefDes, catch configuration errors, and flag redundant values or traps', run: function () { activatePrimaryTab('tab-bomval', false); } },
      { type: 'Tool', title: 'PDR / CDR Review Dossier Exporter (PDF & Markdown)', sub: 'Aggregate Cap Trade, PDN WCA/MC, 55342 Resistors, BOM Audit & Derating into one package', run: function () { activatePrimaryTab('tab-tools', false); refreshDossierPreview(); var el = document.getElementById('reviewDossierSection'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } },
      { type: 'Tool', title: 'Pre-Cap Internal Visual Inspection Module (2010 / 2017 / 750 / 2032)', sub: '120-point commodity & pre-seal checklist (883-2010/2017/2032, 750-2069/2070/2072/2073 & epoxy spacing)', run: function () { activatePrimaryTab('tab-precap', false); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: Understanding Test Methods', sub: '883 / 750 / 202 / 810H / 461G / DO-160G explained with interactive citation table & pitfalls', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('test-methods'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: MIL-PRF-55342 Chip Resistors', sub: 'Thin/thick film construction, termination metallurgy (B/C/G/U/W), VCR/noise, derating & Level T', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('prf55342-deep-dive'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: Tantalum Capacitors (MnO₂ & Polymer)', sub: '55365 / 39003 / 32700, surge ignition, 0.3 Ω/V impedance, Weibull & benign polymer failure', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('tantalum-capacitors'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: Ceramic Capacitors (BME & PME MLCC)', sub: '32535 / 123 / 55681, Class I vs II DC bias, flex cracking, LVH & ultrasonic CSAM screening', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('ceramic-mlcc'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: MIL-PRF-38535 & 38534 (QML ICs & Hybrids)', sub: 'QML-Q/V/Y/N vs Hybrid Class H/K, WLA, Element Eval App C, PIND & RHA', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('prf38535-38534'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: MIL-PRF-19500 Discretes (JAN–JANS)', sub: 'JAN/JANTX/JANTXV/JANS, JANHC/JANKC, MIL-STD-750, HTRB & RHA suffixes', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('prf19500-discretes'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: Radiation Effects & RHA (TID, ELDRS & SEE)', sub: 'TM 1019, ELDRS in bipolar ICs, Displacement Damage & SEL/SEU/SEB/SEGR', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('radiation-rha'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: Space & Military Magnetics (981 vs 27)', sub: 'MIL-STD-981 Class S vs MIL-PRF-27, SLDC, Type R flux, outgassing & corona', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('magnetics-981-27'); } },
      { type: 'Guide', title: 'Tutorials & Playbooks: DPA Thinning Metallization & Current Density', sub: 'TM 2018 step coverage, FIB/SEM 52° tilt correction, J = I/(W·t_min), Black MTF & MRB Use-As-Is', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('dpa-thinning-metallization'); } },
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
      activatePrimaryTab('tab-precap', false);
      var commCapBtn = document.querySelector('#precapCommodityNav [data-commodity="capacitor"]');
      if (commCapBtn) commCapBtn.click();
      syncUrlHash();
    });
  }

  /* -------------------- #7 PDR / CDR Review Dossier & #6 Resistor Cross-Links -------------------- */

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
        derating: Boolean((document.getElementById('dossierIncDerating') || {}).checked !== false)
      },
      capSnapshot: capSnap,
      resSnapshot: resSnap,
      bomSnapshot: bomSnap,
      deratingSnapshot: derSnap
    });
  }

  function refreshDossierPreview() {
    var sumEl = document.getElementById('dossierPreviewSummary');
    if (!sumEl) return;
    var p = gatherReviewDossierPayload();
    if (!p) return;
    sumEl.textContent = 'Ready: ' + p.includedSections.length + ' section(s) captured (' + (p.includedSections.join(', ') || 'none') + ') · Gate Status: ' + p.overallReadiness;
  }

  ['dossierProgramInput', 'dossierGateSelect', 'dossierAuthorInput', 'dossierIncCap', 'dossierIncPdn', 'dossierIncRes', 'dossierIncBom', 'dossierIncDerating'].forEach(function (id) {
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
      activatePrimaryTab('tab-tools', false);
      refreshDossierPreview();
      var sec = document.getElementById('reviewDossierSection');
      if (sec && sec.scrollIntoView) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
      syncUrlHash();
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
      activatePrimaryTab('tab-precap', false);
      var commResBtn = document.querySelector('#precapCommodityNav [data-commodity="resistor"]');
      if (commResBtn) commResBtn.click();
      syncUrlHash();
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
