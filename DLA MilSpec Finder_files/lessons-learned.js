/*
 * DLA MilSpec Finder — Lessons Learned & Presentations UI Controller + Unified UMD Facade
 * Loads modular pure engines: lessons-sync.js, lessons-extractors.js, lessons-export.js.
 * Works cleanly over file:// or HTTP with zero external CDNs and zero innerHTML sinks.
 */
(function (root, factory) {
  'use strict';
  var isNode = typeof module !== 'undefined' && module.exports;
  var sync = isNode ? require('./lessons-sync.js') : (root && root.LessonsSync);
  var extractors = isNode ? require('./lessons-extractors.js') : (root && root.LessonsExtractors);
  var exporter = isNode ? require('./lessons-export.js') : (root && root.LessonsExport);
  var api = factory(root, sync, extractors, exporter);
  if (isNode) {
    module.exports = api;
  }
  if (root) {
    root.LessonsLearned = api;
  }
}(typeof window !== 'undefined' ? window : globalThis, function (root, sync, extractors, exporter) {
  'use strict';

  var THEME_STORAGE_KEY = sync.THEME_STORAGE_KEY;
  var OVERLAY_STORAGE_KEY = sync.OVERLAY_STORAGE_KEY;
  var UNC_STORAGE_KEY = sync.UNC_STORAGE_KEY;
  var HANDLE_DB_NAME = sync.HANDLE_DB_NAME;
  var HANDLE_STORE_NAME = sync.HANDLE_STORE_NAME;
  var HANDLE_KEY = sync.HANDLE_KEY;
  var DATA_DB_NAME = sync.DATA_DB_NAME;
  var DATA_KV_STORE = sync.DATA_KV_STORE;
  var DATA_BLOB_STORE = sync.DATA_BLOB_STORE;
  var DATA_OVERLAY_KEY = sync.DATA_OVERLAY_KEY;
  var MAX_IDB_BLOB_BYTES = sync.MAX_IDB_BLOB_BYTES;
  var COPILOT_LOCATION_KEY = sync.COPILOT_LOCATION_KEY;
  var DELETED_STORAGE_KEY = sync.DELETED_STORAGE_KEY;
  var METADATA_VAULT_KEY = sync.METADATA_VAULT_KEY;
  var DELETED_ARCHIVE_KEY = sync.DELETED_ARCHIVE_KEY;
  var LAST_SCAN_STORAGE_KEY = sync.LAST_SCAN_STORAGE_KEY;
  var PINNED_STORAGE_KEY = sync.PINNED_STORAGE_KEY;
  var DOSSIER_SNAPSHOT_KEY = sync.DOSSIER_SNAPSHOT_KEY;
  var DATA_VAULT_KEY = sync.DATA_VAULT_KEY;
  var DATA_DELETED_ARCHIVE_KEY = sync.DATA_DELETED_ARCHIVE_KEY;
  var SHARED_CATALOG_FILENAME = sync.SHARED_CATALOG_FILENAME;
  var SHARED_FOLDER_META_KEY = sync.SHARED_FOLDER_META_KEY;
  var SHARED_CATALOG_STORAGE_KEY = sync.SHARED_CATALOG_STORAGE_KEY;
  var DATA_SHARED_CATALOG_KEY = sync.DATA_SHARED_CATALOG_KEY;
  var DATA_SHARED_DELETED_KEY = sync.DATA_SHARED_DELETED_KEY;
  var DEMO_SAMPLE_HASHES = sync.DEMO_SAMPLE_HASHES;
  var isDemoSampleHash = sync.isDemoSampleHash;
  var formatSavedFolderLabel = sync.formatSavedFolderLabel;
  var ensureDirectoryPermission = sync.ensureDirectoryPermission;
  var canUseShowDirectoryPicker = sync.canUseShowDirectoryPicker;
  var createHandleStore = sync.createHandleStore;
  var createDataStore = sync.createDataStore;
  var SUPPORTED_EXT_RE = sync.SUPPORTED_EXT_RE;
  var isIgnoredSegment = sync.isIgnoredSegment;
  var extractRelativePathsFromFileList = sync.extractRelativePathsFromFileList;
  var DEFAULT_CATEGORIES = sync.DEFAULT_CATEGORIES;
  var fnv128Hex = sync.fnv128Hex;
  var computeFastFileId = sync.computeFastFileId;
  var shouldAutoExtractText = sync.shouldAutoExtractText;
  var cleanTitleFromFilename = sync.cleanTitleFromFilename;
  var stripOuterQuotes = sync.stripOuterQuotes;
  var buildUncPath = sync.buildUncPath;
  var getMimeTypeForFileType = sync.getMimeTypeForFileType;
  var buildFileUrl = sync.buildFileUrl;
  var resolveOpenAction = sync.resolveOpenAction;
  var normalizeTags = sync.normalizeTags;
  var flattenExtractedText = sync.flattenExtractedText;
  var normalizeSeverity = sync.normalizeSeverity;
  var normalizeAffectedSpecs = sync.normalizeAffectedSpecs;
  var extractSpecReferences = sync.extractSpecReferences;
  var buildSpecFinderUrl = sync.buildSpecFinderUrl;
  var findRelatedLessons = sync.findRelatedLessons;
  var normalizeRecord = sync.normalizeRecord;
  var hasDistinctFolderOrigin = sync.hasDistinctFolderOrigin;
  var normalizeLinkedFolders = sync.normalizeLinkedFolders;
  var normalizeTombstonesMap = sync.normalizeTombstonesMap;
  var normalizeCatalog = sync.normalizeCatalog;
  var parseSearchQuery = sync.parseSearchQuery;
  var buildLessonSearchEntry = sync.buildLessonSearchEntry;
  var scoreLessonRelevance = sync.scoreLessonRelevance;
  var findTextSnippet = sync.findTextSnippet;
  var serializeLessonsUrlState = sync.serializeLessonsUrlState;
  var parseLessonsUrlState = sync.parseLessonsUrlState;
  var filterLessons = sync.filterLessons;
  var CATEGORY_META = sync.CATEGORY_META;
  var applyRecordDeletion = sync.applyRecordDeletion;
  var buildTopicFacetSummary = sync.buildTopicFacetSummary;
  var buildAiPrompt = sync.buildAiPrompt;
  var parseAiMetadataResponse = sync.parseAiMetadataResponse;
  var buildContributionFilename = sync.buildContributionFilename;
  var buildContributionPayload = sync.buildContributionPayload;
  var buildAiBatchPayload = sync.buildAiBatchPayload;
  var normRelKey = sync.normRelKey;
  var isRelativePathSuffix = sync.isRelativePathSuffix;
  var hasCuratedMetadata = sync.hasCuratedMetadata;
  var mergePreservingMetadata = sync.mergePreservingMetadata;
  var findExistingMetadataMatch = sync.findExistingMetadataMatch;
  var classifyDiscoveredFile = sync.classifyDiscoveredFile;
  var findExistingRecordMatch = sync.findExistingRecordMatch;
  var deduplicateRecordMap = sync.deduplicateRecordMap;
  var buildCatalogBackupPayload = sync.buildCatalogBackupPayload;
  var buildPortableCatalogJs = sync.buildPortableCatalogJs;
  var parseCatalogBackupPayload = sync.parseCatalogBackupPayload;
  var extractSharedFolderEntriesFromFileList = sync.extractSharedFolderEntriesFromFileList;
  var parseSharedCatalogPayload = sync.parseSharedCatalogPayload;
  var parseSharedContributionFile = sync.parseSharedContributionFile;
  var buildDeleteContributionPayload = sync.buildDeleteContributionPayload;
  var buildRestoreContributionPayload = sync.buildRestoreContributionPayload;
  var buildSharedCatalogJsonPayload = sync.buildSharedCatalogJsonPayload;
  var isRecordSuppressedByTombstone = sync.isRecordSuppressedByTombstone;
  var mergeSharedFolderCatalog = sync.mergeSharedFolderCatalog;
  var mergeSiteBaselineCatalog = sync.mergeSiteBaselineCatalog;
  var recordMetadataFingerprint = sync.recordMetadataFingerprint;
  var planCatalogBackupRestore = sync.planCatalogBackupRestore;
  var isPlaceholderUncBase = sync.isPlaceholderUncBase;
  var encodeUtf8Bytes = sync.encodeUtf8Bytes;
  var toUint8Array = sync.toUint8Array;
  var normalizeFilenameKey = sync.normalizeFilenameKey;
  var normalizeStemKey = sync.normalizeStemKey;

  var crc32Bytes = extractors.crc32Bytes;
  var sanitizeZipEntryName = extractors.sanitizeZipEntryName;
  var buildZipArchive = extractors.buildZipArchive;
  var parseZipEntries = extractors.parseZipEntries;
  var inflateRawBytes = extractors.inflateRawBytes;
  var inflateZlibBytes = extractors.inflateZlibBytes;
  var decodeXmlEntities = extractors.decodeXmlEntities;
  var extractXmlParagraphs = extractors.extractXmlParagraphs;
  var extractDocxPagesFromXml = extractors.extractDocxPagesFromXml;
  var parsePdfToUnicodeMap = extractors.parsePdfToUnicodeMap;
  var decodePdfHexString = extractors.decodePdfHexString;
  var extractOfficeThumbnailFromBytes = extractors.extractOfficeThumbnailFromBytes;
  var extractPptxMediaImagesFromBytes = extractors.extractPptxMediaImagesFromBytes;
  var extractPptxTextFromBytes = extractors.extractPptxTextFromBytes;
  var extractDocxTextFromBytes = extractors.extractDocxTextFromBytes;
  var extractPdfTextFromBytes = extractors.extractPdfTextFromBytes;
  var extractTextFromBrowserFile = extractors.extractTextFromBrowserFile;

  var prioritizeExtractedText = exporter.prioritizeExtractedText;
  var buildBatchCsvText = exporter.buildBatchCsvText;
  var buildWindowsBatchCollectorScript = exporter.buildWindowsBatchCollectorScript;
  var buildStagedUploadPromptBundle = exporter.buildStagedUploadPromptBundle;
  var buildCopilotExportBundle = exporter.buildCopilotExportBundle;
  var extractJsonObjectsFromText = exporter.extractJsonObjectsFromText;
  var parseMarkdownTableBatch = exporter.parseMarkdownTableBatch;
  var parseDelimitedBatch = exporter.parseDelimitedBatch;
  var parseAiBatchResponse = exporter.parseAiBatchResponse;
  var planAiBatchImport = exporter.planAiBatchImport;
  var csvSafeCell = exporter.csvSafeCell;
  var buildLessonsCsv = exporter.buildLessonsCsv;
  var buildLessonsMarkdown = exporter.buildLessonsMarkdown;
  var buildLessonsPdfBytes = exporter.buildLessonsPdfBytes;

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
    var dataStore = createDataStore(typeof indexedDB !== 'undefined' ? indexedDB : null);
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
    var cachedBlobHashes = {};
    var excludedBatchHashes = {};
    var excludedStageHashes = {};
    var relinkReturnToBatchModal = false;
    var activeBlobUrls = {};
    var scanSession = null;
    var lastCompletedScanSession = null;
    var activeStageExtractPromise = null;
    var activeScanPrimaryAction = null;
    var activeScanFallbackTarget = 'catalog';
    var scanHeartbeatTimer = null;
    var scanManualFallbackFn = null;
    var catalogVersion = 1;
    var lastSyncedVersion = 0;
    var searchIndexCache = typeof Map !== 'undefined' ? new Map() : {};
    var cachedTopicFacets = null;
    var CARDS_PAGE_SIZE = 48;
    var visibleCardsLimit = CARDS_PAGE_SIZE;
    var searchDebounceTimer = null;
    var userChangedSort = false;
    var pendingUrlLessonHash = '';
    var urlSyncInitialized = false;
    var pinnedHashes = {};
    var pinnedOnlyMode = false;
    var bulkSelectMode = false;
    var selectedBulkHashes = {};
    var pendingDeleteHashes = [];
    var previewSlideMode = 'all';
    var previewSlideIndex = 0;

    function loadStoredPinned() {
      try {
        var raw = window.localStorage && window.localStorage.getItem(PINNED_STORAGE_KEY);
        if (!raw) return {};
        var parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
        var clean = {};
        Object.keys(parsed).forEach(function (k) {
          if (parsed[k]) clean[String(k).trim().toLowerCase()] = true;
        });
        return clean;
      } catch (_e) {
        return {};
      }
    }

    function syncLessonsDossierSnapshot() {
      if (typeof window === 'undefined' || !window.localStorage) return;
      try {
        var pinnedRecs = Object.keys(pinnedHashes || {})
          .filter(function (h) { return pinnedHashes[h] && state && state[h]; })
          .map(function (h) { return state[h]; });
        if (!pinnedRecs.length) {
          window.localStorage.removeItem(DOSSIER_SNAPSHOT_KEY);
          return;
        }
        var snapshot = {
          hasData: true,
          pinnedCount: pinnedRecs.length,
          criticalCount: pinnedRecs.filter(function (r) { return r.severity === 'critical'; }).length,
          highCount: pinnedRecs.filter(function (r) { return r.severity === 'high'; }).length,
          updatedAt: new Date().toISOString(),
          items: pinnedRecs.slice(0, 30).map(function (r) {
            return {
              file_hash: r.file_hash,
              title: r.title || r.filename,
              category: r.category || '',
              severity: r.severity || '',
              lifecycle_phase: r.lifecycle_phase || '',
              affected_specs: extractSpecReferences(r).slice(0, 4),
              review_check: r.review_check || r.key_takeaway || ''
            };
          })
        };
        window.localStorage.setItem(DOSSIER_SNAPSHOT_KEY, JSON.stringify(snapshot));
      } catch (_e) { /* ignore storage errors */ }
    }

    function saveStoredPinned() {
      if (typeof window === 'undefined' || !window.localStorage) return;
      try {
        var keys = Object.keys(pinnedHashes || {}).filter(function (k) { return pinnedHashes[k]; });
        if (!keys.length) {
          window.localStorage.removeItem(PINNED_STORAGE_KEY);
        } else {
          window.localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify(pinnedHashes));
        }
      } catch (_e) { /* ignore storage errors */ }
      syncLessonsDossierSnapshot();
    }

    function syncPinnedUi() {
      var pinnedCount = Object.keys(pinnedHashes || {}).filter(function (h) {
        return pinnedHashes[h] && state && state[h];
      }).length;
      var cntEl = document.getElementById('llPinnedCount');
      if (cntEl) cntEl.textContent = String(pinnedCount);
      var btn = document.getElementById('llPinnedFilterBtn');
      if (btn) {
        btn.classList.toggle('is-active', Boolean(pinnedOnlyMode));
        btn.setAttribute('aria-pressed', pinnedOnlyMode ? 'true' : 'false');
      }
    }

    function togglePinHash(fileHash) {
      var h = String(fileHash || '').trim().toLowerCase();
      if (!h || !state || !state[h]) return false;
      if (pinnedHashes[h]) {
        delete pinnedHashes[h];
      } else {
        pinnedHashes[h] = true;
      }
      saveStoredPinned();
      syncPinnedUi();
      var previewPinBtn = document.getElementById('llPreviewPinBtn');
      if (previewPinBtn && activePreviewHash === h) {
        var nowPinned = Boolean(pinnedHashes[h]);
        previewPinBtn.textContent = nowPinned ? '★ Pinned' : '☆ Pin';
        previewPinBtn.setAttribute('aria-pressed', nowPinned ? 'true' : 'false');
        previewPinBtn.classList.toggle('is-active', nowPinned);
      }
      if (pinnedOnlyMode) {
        renderCards();
      } else {
        var cards = document.querySelectorAll('#llCardsGrid .ll-card[data-file-hash]');
        Array.prototype.forEach.call(cards, function (cardEl) {
          if (cardEl.getAttribute('data-file-hash') !== h) return;
          var cardPinBtn = cardEl.querySelector('.ll-pin-btn');
          if (cardPinBtn) {
            var isP = Boolean(pinnedHashes[h]);
            cardPinBtn.textContent = isP ? '★' : '☆';
            cardPinBtn.classList.toggle('is-pinned', isP);
            cardPinBtn.setAttribute('aria-pressed', isP ? 'true' : 'false');
          }
        });
      }
      showToast(pinnedHashes[h] ? 'Shortlisted / pinned for PDR/CDR review.' : 'Removed lesson from shortlist.');
      return Boolean(pinnedHashes[h]);
    }

    function getSelectedBulkHashes() {
      return Object.keys(selectedBulkHashes || {}).filter(function (h) {
        return selectedBulkHashes[h] && state && state[h];
      });
    }

    function syncBulkBarUi() {
      var bar = document.getElementById('llBulkBar');
      var modeBtn = document.getElementById('llBulkModeBtn');
      if (modeBtn) {
        modeBtn.classList.toggle('is-active', Boolean(bulkSelectMode));
        modeBtn.setAttribute('aria-pressed', bulkSelectMode ? 'true' : 'false');
      }
      if (!bar) return;
      bar.hidden = !bulkSelectMode;
      var sel = getSelectedBulkHashes();
      var cntBadge = document.getElementById('llBulkCountBadge');
      if (cntBadge) cntBadge.textContent = sel.length + ' selected';
      var none = sel.length === 0;
      [
        'llBulkClearBtn',
        'llBulkApplyCategoryBtn',
        'llBulkApplyTagBtn',
        'llBulkApplySeverityBtn',
        'llBulkPinBtn',
        'llBulkExportPdfBtn',
        'llBulkDeleteBtn'
      ].forEach(function (id) {
        var b = document.getElementById(id);
        if (b) b.disabled = none;
      });
    }

    function setBulkSelectMode(on) {
      bulkSelectMode = Boolean(on);
      if (!bulkSelectMode) selectedBulkHashes = {};
      syncBulkBarUi();
      renderCards({ keepLimit: true, skipUrlSync: true });
    }

    function getSortedUnverifiedQueue() {
      return Object.keys(state || {})
        .map(function (k) { return state[k]; })
        .filter(function (r) { return r && r.status === 'needs_metadata'; })
        .sort(function (a, b) {
          var dm = String(b.modified_date || '').localeCompare(String(a.modified_date || ''));
          if (dm !== 0) return dm;
          return String(a.title || a.filename || '').localeCompare(String(b.title || b.filename || ''));
        });
    }

    function bumpCatalogVersion() {
      catalogVersion += 1;
      cachedTopicFacets = null;
      if (searchIndexCache && typeof searchIndexCache.clear === 'function') {
        searchIndexCache.clear();
      } else {
        searchIndexCache = {};
      }
    }

    function stopScanHeartbeat() {
      if (scanHeartbeatTimer) {
        clearInterval(scanHeartbeatTimer);
        scanHeartbeatTimer = null;
      }
    }

    function setScanSwitchManualVisible(visible, fn) {
      scanManualFallbackFn = (visible && typeof fn === 'function') ? fn : null;
      var btn = document.getElementById('llScanSwitchManualBtn');
      if (btn) btn.hidden = !visible;
    }

    function ensureScanCatalogSnapshot() {
      if (!scanSession) return [];
      if (Array.isArray(scanSession.catalogSnapshot)) return scanSession.catalogSnapshot;
      var snap = Object.keys(state || {}).map(function (k) {
        var r = state[k];
        if (!r) return null;
        return {
          file_hash: r.file_hash || k,
          filename: r.filename || '',
          title: r.title || r.filename || '',
          relative_path: r.relative_path || r.filename || '',
          unc_path: r.unc_path || '',
          status: r.status || 'needs_metadata'
        };
      }).filter(Boolean);
      snap.sort(function (a, b) {
        if (a.status !== b.status) return a.status === 'verified' ? -1 : 1;
        return String(a.relative_path || a.filename).localeCompare(String(b.relative_path || b.filename));
      });
      scanSession.catalogSnapshot = snap;
      return snap;
    }

    function updateScanElapsedUi() {
      if (!scanSession || !scanSession.active) return;
      var secs = Math.max(0, Math.floor((Date.now() - (scanSession.startedAt || Date.now())) / 1000));
      var lblEl = document.getElementById('llScanModalProgressLabel');
      var cntEl = document.getElementById('llScanModalProgressCount');
      if (scanSession.phase === 'waiting_picker') {
        if (cntEl) cntEl.textContent = secs + 's elapsed';
        if (lblEl) {
          lblEl.textContent = scanSession.focusReturned
            ? ('Browser reading selected folder contents… (' + secs + 's)')
            : ((scanSession.lastProgressLabelBase || 'Waiting for folder dialog…') + (secs > 0 ? (' (' + secs + 's)') : ''));
        }
      } else if (scanSession.phase === 'scanning') {
        if (cntEl) {
          var found = scanSession.totalFound || 0;
          var checked = scanSession.entriesScanned || 0;
          cntEl.textContent = (found > 0 ? (found + ' found') : (checked + ' item(s) checked')) + (secs > 0 ? (' · ' + secs + 's') : '');
        }
      }
    }

    function startScanHeartbeat() {
      stopScanHeartbeat();
      updateScanElapsedUi();
      scanHeartbeatTimer = setInterval(updateScanElapsedUi, 500);
    }

    function updateScanPhase(heading, detail, bannerClass) {
      var bannerEl = document.getElementById('llScanPhaseBanner');
      var hEl = document.getElementById('llScanPhaseHeading');
      var dEl = document.getElementById('llScanPhaseDetail');
      if (hEl && heading !== undefined) hEl.textContent = String(heading);
      if (dEl && detail !== undefined) dEl.textContent = String(detail);
      if (bannerEl) {
        bannerEl.className = 'll-scan-phase-banner ' + (bannerClass || 'is-running');
      }
      if (scanSession) {
        scanSession.lastSummary = {
          heading: hEl ? hEl.textContent : '',
          detail: dEl ? dEl.textContent : '',
          bannerClass: bannerClass || 'is-running'
        };
      }
    }

    function updateScanModalProgress(current, total, label, indeterminate) {
      var lblEl = document.getElementById('llScanModalProgressLabel');
      var cntEl = document.getElementById('llScanModalProgressCount');
      var fillEl = document.getElementById('llScanModalProgressFill');
      if (lblEl && label !== undefined) lblEl.textContent = String(label);
      var countStr = indeterminate
        ? (scanSession && scanSession.phase === 'waiting_picker'
          ? (Math.max(0, Math.floor((Date.now() - (scanSession.startedAt || Date.now())) / 1000)) + 's elapsed')
          : (String(scanSession ? scanSession.totalFound : current) + ' found'))
        : (String(current) + ' / ' + String(total));
      if (cntEl) cntEl.textContent = countStr;
      if (fillEl) {
        if (indeterminate) {
          fillEl.classList.add('is-indeterminate');
          fillEl.style.width = '38%';
        } else {
          fillEl.classList.remove('is-indeterminate');
          var pct = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0;
          fillEl.style.width = pct + '%';
        }
      }
      if (scanSession) {
        scanSession.lastProgressCount = countStr;
        scanSession.lastProgressLabel = lblEl ? lblEl.textContent : '';
      }
    }

    function syncScanFilterPillLabels() {
      var entries = (scanSession && scanSession.entries) || [];
      var c = (scanSession && scanSession.counts) || { verified: 0, trackedNeeds: 0, newFiles: 0, retained: 0, issues: 0 };
      var catLen = (scanSession && Array.isArray(scanSession.catalogSnapshot))
        ? scanSession.catalogSnapshot.length
        : Object.keys(state || {}).length;
      var labels = {
        all: 'All (' + entries.length + ')',
        new: 'New Only (' + (c.newFiles || 0) + ')',
        accounted: 'Verified / Unchanged (' + ((c.verified || 0) + (c.trackedNeeds || 0)) + ')',
        retained: 'Metadata Retained (' + (c.retained || 0) + ')',
        issues: 'Skipped / Issues (' + (c.issues || 0) + ')',
        catalog: 'Current Catalog (' + catLen + ')'
      };
      Array.prototype.forEach.call(document.querySelectorAll('#llScanLogFilters .ll-scan-filter-btn'), function (btn) {
        var f = btn.getAttribute('data-scan-filter') || 'all';
        if (labels[f]) btn.textContent = labels[f];
      });
    }

    function syncScanKpiUi() {
      var c = (scanSession && scanSession.counts) || { verified: 0, trackedNeeds: 0, newFiles: 0, retained: 0, issues: 0 };
      var vEl = document.getElementById('llScanStatVerified');
      var tEl = document.getElementById('llScanStatTrackedNeeds');
      var nEl = document.getElementById('llScanStatNew');
      var rEl = document.getElementById('llScanStatRetained');
      var iEl = document.getElementById('llScanStatIssues');
      if (vEl) vEl.textContent = String(c.verified || 0);
      if (tEl) tEl.textContent = String(c.trackedNeeds || 0);
      if (nEl) nEl.textContent = String(c.newFiles || 0);
      if (rEl) rEl.textContent = String(c.retained || 0);
      if (iEl) iEl.textContent = String(c.issues || 0);
      syncScanFilterPillLabels();
    }

    function matchesScanFilter(entry, filterName) {
      if (!entry) return false;
      var f = filterName || 'all';
      if (f === 'all') return true;
      if (f === 'new') return entry.status === 'new';
      if (f === 'accounted') return entry.status === 'accounted_verified' || entry.status === 'accounted_needs' || entry.status === 'path_updated';
      if (f === 'retained') return entry.status === 'metadata_retained';
      if (f === 'issues') return entry.status === 'issue';
      return true;
    }

    function buildScanLogRow(entry) {
      var st = entry.status || 'new';
      var tone = 'is-new';
      var pillLabel = '★ New';
      if (st === 'accounted_verified') {
        tone = 'is-verified';
        pillLabel = '✓ Verified';
      } else if (st === 'accounted_needs') {
        tone = 'is-tracked';
        pillLabel = '⚠ Tracked';
      } else if (st === 'path_updated') {
        tone = 'is-tracked';
        pillLabel = '↻ Path Updated';
      } else if (st === 'metadata_retained') {
        tone = 'is-retained';
        pillLabel = '✓ Metadata Retained';
      } else if (st === 'issue') {
        tone = 'is-issue';
        pillLabel = '⚠ Skipped';
      }

      var row = el('div', 'll-scan-log-row ' + tone);
      var top = el('div', 'll-scan-log-top');
      top.appendChild(el('strong', null, entry.filename || 'Untitled File'));
      top.appendChild(el('span', 'll-scan-log-pill ' + tone, pillLabel));
      row.appendChild(top);
      if (entry.location) {
        row.appendChild(el('div', 'll-scan-log-loc', '📍 Location: ' + entry.location));
      }
      var metaStr = [entry.metaNote, entry.detail].filter(Boolean).join(' · ');
      if (metaStr) {
        row.appendChild(el('div', 'll-scan-log-meta', metaStr));
      }
      return row;
    }

    function renderScanStatusLog() {
      var activeFilter = (scanSession && scanSession.activeFilter) || 'all';
      Array.prototype.forEach.call(document.querySelectorAll('#llScanLogFilters .ll-scan-filter-btn'), function (btn) {
        var btnFilter = btn.getAttribute('data-scan-filter') || 'all';
        btn.classList.toggle('is-active', btnFilter === activeFilter);
      });
      syncScanFilterPillLabels();

      var listEl = document.getElementById('llScanStatusLog');
      var noteEl = document.getElementById('llScanLogNote');
      if (!listEl) return;
      listEl.replaceChildren();

      if (activeFilter === 'catalog') {
        var catSnap = (scanSession && Array.isArray(scanSession.catalogSnapshot)) ? scanSession.catalogSnapshot : [];
        var matchedMap = (scanSession && scanSession.matchedCatalogHashes) || {};
        var matchedCount = Object.keys(matchedMap).length;
        var visibleCat = catSnap.slice(0, 300);
        visibleCat.forEach(function (rec) {
          var mState = matchedMap[rec.file_hash];
          var isVer = rec.status === 'verified';
          var stVal = mState === 'path_updated'
            ? 'path_updated'
            : (isVer ? 'accounted_verified' : 'accounted_needs');
          var noteVal = mState === 'path_updated'
            ? ('↻ Path Updated in this scan · ' + (rec.title || rec.filename))
            : (mState
              ? (isVer
                ? ('✓ Verified & Unchanged in this folder · ' + (rec.title || rec.filename))
                : ('⚠ Needs Metadata & Unchanged in this folder · ' + (rec.title || rec.filename)))
              : (isVer
                ? ('✓ Verified (In Catalog) · ' + (rec.title || rec.filename))
                : ('⚠ Needs Metadata (In Catalog) · ' + (rec.title || rec.filename))));
          listEl.appendChild(buildScanLogRow({
            status: stVal,
            filename: rec.filename || rec.title || 'Untitled File',
            location: rec.unc_path || rec.relative_path || rec.filename,
            metaNote: noteVal
          }));
        });
        if (!visibleCat.length) {
          listEl.appendChild(el('div', 'll-batch-files-empty', 'No existing catalog files were loaded before this scan.'));
        }
        if (noteEl) {
          noteEl.textContent = catSnap.length
            ? (catSnap.length + ' catalog file(s) · ' + matchedCount + ' matched as unchanged in this upload/scan.')
            : 'Catalog was empty before this scan.';
        }
        return;
      }

      var allEntries = (scanSession && scanSession.entries) || [];
      var matched = allEntries.filter(function (ent) {
        return matchesScanFilter(ent, activeFilter);
      });
      var cap = 300;
      var visible = matched.slice(0, cap);
      visible.forEach(function (ent) {
        listEl.appendChild(buildScanLogRow(ent));
      });
      if (!visible.length) {
        var emptyTxt = allEntries.length
          ? 'No files match this filter.'
          : 'Waiting for files…';
        listEl.appendChild(el('div', 'll-batch-files-empty', emptyTxt));
      }
      if (noteEl) {
        if (!allEntries.length) {
          noteEl.textContent = scanSession && scanSession.active ? 'Discovering files…' : 'No files processed.';
        } else if (matched.length > cap) {
          noteEl.textContent = 'Showing first ' + cap + ' of ' + matched.length + ' matching files (' + allEntries.length + ' total checked).';
        } else {
          noteEl.textContent = matched.length + ' matching file(s) (' + allEntries.length + ' total checked).';
        }
      }
    }

    function appendScanLogEntry(entry) {
      if (!scanSession) return;
      var normEntry = {
        status: (entry && entry.status) || 'new',
        filename: String((entry && entry.filename) || 'Untitled'),
        location: String((entry && entry.location) || ''),
        metaNote: String((entry && entry.metaNote) || ''),
        detail: String((entry && entry.detail) || '')
      };
      scanSession.entries.push(normEntry);

      var st = normEntry.status;
      if (st === 'accounted_verified') scanSession.counts.verified += 1;
      else if (st === 'accounted_needs' || st === 'path_updated') scanSession.counts.trackedNeeds += 1;
      else if (st === 'metadata_retained') scanSession.counts.retained += 1;
      else if (st === 'issue') scanSession.counts.issues += 1;
      else scanSession.counts.newFiles += 1;

      syncScanKpiUi();

      var listEl = document.getElementById('llScanStatusLog');
      var noteEl = document.getElementById('llScanLogNote');
      if (listEl && matchesScanFilter(normEntry, scanSession.activeFilter)) {
        if (listEl.querySelector('.ll-batch-files-empty')) {
          listEl.replaceChildren();
        }
        if (listEl.children.length < 300) {
          listEl.appendChild(buildScanLogRow(normEntry));
        }
      }
      if (noteEl && scanSession.activeFilter !== 'catalog') {
        noteEl.textContent = scanSession.entries.length + ' file(s) checked so far…';
      }
    }

    function openScanStatusModal(opts) {
      var o = opts || {};
      stopScanHeartbeat();
      scanSession = {
        active: true,
        cancelled: false,
        phase: o.phase || 'verifying',
        focusReturned: false,
        targetMode: o.targetMode || 'catalog',
        title: o.title || 'Scanning Folder & Verifying Files',
        startedAt: Date.now(),
        totalFound: 0,
        entriesScanned: 0,
        foldersVisited: 0,
        totalToVerify: 0,
        counts: { verified: 0, trackedNeeds: 0, newFiles: 0, retained: 0, issues: 0 },
        entries: [],
        catalogSnapshot: null,
        matchedCatalogHashes: {},
        addedCatalogHashes: {},
        activeFilter: 'all',
        lastSummary: null,
        lastProgressCount: '0 / 0',
        lastProgressLabel: '',
        lastProgressLabelBase: o.progressLabel || 'Waiting…'
      };
      ensureScanCatalogSnapshot();
      activeScanPrimaryAction = null;
      activeScanFallbackTarget = o.targetMode || 'catalog';

      var modal = document.getElementById('llScanStatusModal');
      var titleEl = document.getElementById('llScanStatusTitle');
      var fbBox = document.getElementById('llScanFallbackBox');
      var cancelBtn = document.getElementById('llScanCancelBtn');
      var primaryBtn = document.getElementById('llScanActionPrimaryBtn');

      if (titleEl) titleEl.textContent = scanSession.title;
      if (fbBox) fbBox.hidden = true;
      if (cancelBtn) {
        cancelBtn.hidden = false;
        cancelBtn.disabled = false;
        cancelBtn.textContent = scanSession.phase === 'waiting_picker' ? 'Cancel' : 'Stop Scan';
      }
      if (primaryBtn) primaryBtn.hidden = true;
      setScanSwitchManualVisible(Boolean(o.onSwitchManual), o.onSwitchManual);

      syncScanKpiUi();
      updateScanPhase(
        o.heading || 'Preparing folder scan…',
        o.detail || 'Fast Mode — checking locations & existing metadata without encrypting files.',
        'is-running'
      );
      updateScanModalProgress(0, 0, o.progressLabel || 'Waiting…', o.indeterminate !== false);
      renderScanStatusLog();
      if (modal) modal.hidden = false;
      if (scanSession.phase === 'waiting_picker' || scanSession.phase === 'scanning') {
        startScanHeartbeat();
      }
    }

    function openWaitingForPickerModal(opts) {
      var o = Object.assign({}, opts || {}, {
        phase: 'waiting_picker',
        indeterminate: true
      });
      openScanStatusModal(o);
    }

    function showScanFallbackInModal(reasonText, targetMode) {
      stopScanHeartbeat();
      setScanSwitchManualVisible(false);
      if (scanSession) {
        scanSession.active = false;
        scanSession.phase = 'fallback';
      }
      activeScanFallbackTarget = targetMode || 'catalog';
      var fbBox = document.getElementById('llScanFallbackBox');
      var fbReason = document.getElementById('llScanFallbackReason');
      var cancelBtn = document.getElementById('llScanCancelBtn');
      var primaryBtn = document.getElementById('llScanActionPrimaryBtn');
      var fillEl = document.getElementById('llScanModalProgressFill');
      if (cancelBtn) cancelBtn.hidden = true;
      if (primaryBtn) primaryBtn.hidden = true;
      if (fillEl) fillEl.classList.remove('is-indeterminate');
      if (fbReason) fbReason.textContent = String(reasonText || 'Direct folder access was blocked by browser security rules.');
      if (fbBox) fbBox.hidden = false;
      updateScanPhase(
        'Browser blocked direct folder picker — Compatibility Picker ready',
        'Drive roots (like F:\\ or Z:\\) or restricted network shares work right away using the compatibility picker button below.',
        'is-warn'
      );
      var modal = document.getElementById('llScanStatusModal');
      if (modal) modal.hidden = false;
    }

    function finishScanStatusModal(heading, detail, bannerClass, primaryAction) {
      stopScanHeartbeat();
      setScanSwitchManualVisible(false);
      if (scanSession) {
        scanSession.active = false;
        scanSession.phase = 'done';
      }
      var cancelBtn = document.getElementById('llScanCancelBtn');
      var primaryBtn = document.getElementById('llScanActionPrimaryBtn');
      var viewLastBtn = document.getElementById('llOpenLastScanStatusBtn');
      var fillEl = document.getElementById('llScanModalProgressFill');
      var cntEl = document.getElementById('llScanModalProgressCount');
      var lblEl = document.getElementById('llScanModalProgressLabel');

      if (cancelBtn) {
        cancelBtn.hidden = true;
        cancelBtn.textContent = 'Stop Scan';
      }
      if (fillEl) {
        fillEl.classList.remove('is-indeterminate');
        fillEl.style.width = '100%';
      }
      if (scanSession && cntEl && scanSession.totalToVerify > 0) {
        cntEl.textContent = String(scanSession.entries.length) + ' / ' + String(scanSession.totalToVerify);
        scanSession.lastProgressCount = cntEl.textContent;
      }
      if (lblEl) {
        lblEl.textContent = 'Finished verification';
      }

      updateScanPhase(heading, detail, bannerClass || 'is-done');
      syncScanKpiUi();
      renderScanStatusLog();
      if (scanSession) {
        lastCompletedScanSession = scanSession;
      }
      if (viewLastBtn) viewLastBtn.hidden = !lastCompletedScanSession;

      activeScanPrimaryAction = primaryAction || null;
      if (primaryBtn) {
        if (primaryAction && primaryAction.label) {
          primaryBtn.textContent = primaryAction.label;
          primaryBtn.hidden = false;
        } else {
          primaryBtn.hidden = true;
        }
      }
    }

    function closeScanStatusModal() {
      stopScanHeartbeat();
      setScanSwitchManualVisible(false);
      if (scanSession && scanSession.phase === 'waiting_picker') {
        scanSession.cancelled = true;
        scanSession.active = false;
      }
      var modal = document.getElementById('llScanStatusModal');
      if (modal) modal.hidden = true;
    }

    function reopenLastScanStatusModal() {
      if (!lastCompletedScanSession) {
        showToast('Run a folder scan or file staging first to inspect the report.');
        return;
      }
      stopScanHeartbeat();
      setScanSwitchManualVisible(false);
      scanSession = lastCompletedScanSession;
      var modal = document.getElementById('llScanStatusModal');
      var titleEl = document.getElementById('llScanStatusTitle');
      var fbBox = document.getElementById('llScanFallbackBox');
      var cancelBtn = document.getElementById('llScanCancelBtn');
      var primaryBtn = document.getElementById('llScanActionPrimaryBtn');
      var fillEl = document.getElementById('llScanModalProgressFill');
      var cntEl = document.getElementById('llScanModalProgressCount');
      var lblEl = document.getElementById('llScanModalProgressLabel');
      if (titleEl) titleEl.textContent = scanSession.title || 'Last Folder Scan Report';
      if (fbBox) fbBox.hidden = true;
      if (cancelBtn) cancelBtn.hidden = true;
      if (primaryBtn) primaryBtn.hidden = !activeScanPrimaryAction;
      if (fillEl) {
        fillEl.classList.remove('is-indeterminate');
        fillEl.style.width = '100%';
      }
      if (cntEl && scanSession.lastProgressCount) cntEl.textContent = scanSession.lastProgressCount;
      if (lblEl) lblEl.textContent = scanSession.lastProgressLabel || 'Finished verification';
      if (scanSession.lastSummary) {
        updateScanPhase(scanSession.lastSummary.heading, scanSession.lastSummary.detail, scanSession.lastSummary.bannerClass);
      }
      syncScanKpiUi();
      renderScanStatusLog();
      if (modal) modal.hidden = false;
    }

    var baseCatalog = normalizeCatalog(root.LESSONS_CATALOG || {});
    var storedUncBase = loadStoredUnc();
    var customUncBase = storedUncBase || baseCatalog.base_unc_path || '\\\\fileserver\\Engineering\\Presentations';
    var copilotLocation = loadStoredCopilotLocation() || customUncBase;
    var deletedHashes = loadStoredDeleted();
    var deletedArchive = loadStoredDeletedArchive();
    var metadataVault = loadStoredMetadataVault();
    var lastScanMeta = loadStoredLastScanMeta();
    var localOverlay = loadStoredOverlay();
    var sharedFolderMeta = loadStoredSharedFolderMeta();
    var sharedCatalogRecords = loadStoredSharedCatalog();
    var sharedDeletedTombstones = {};
    var sharedSyncEpoch = 0;
    pinnedHashes = loadStoredPinned();
    seedVaultFromMaps();
    var state = buildLiveRecords();
    cleanupStoredDuplicates();
    syncLessonsDossierSnapshot();

    var siteApiCfg = (typeof window !== 'undefined' && window.LESSONS_SITE_API && window.LESSONS_SITE_API.writable)
      ? window.LESSONS_SITE_API
      : null;
    var siteApiActive = Boolean(siteApiCfg);
    var siteApiBaseUrl = siteApiCfg ? String(siteApiCfg.baseUrl || './api/lessons').replace(/\/+$/, '') : '';
    var siteCatalogFile = (siteApiCfg && siteApiCfg.catalogFile) || 'data/lessons_catalog.js';
    var siteDataDirHandle = null;
    var siteSyncQueue = Promise.resolve();
    var siteClientId = 'll-' + Math.random().toString(36).slice(2, 10) + '-' + Date.now().toString(36);
    var lastKnownSiteGeneratedAt = String((baseCatalog && baseCatalog.generated_at) || '');
    var siteEventSource = null;
    var pendingLiveUpdateMeta = null;

    function hideLiveUpdateNotice() {
      pendingLiveUpdateMeta = null;
      var noticeEl = document.getElementById('llLiveUpdateNotice');
      if (noticeEl) noticeEl.hidden = true;
    }

    function showLiveUpdateNotice(meta) {
      pendingLiveUpdateMeta = meta || {};
      var noticeEl = document.getElementById('llLiveUpdateNotice');
      var txtEl = document.getElementById('llLiveUpdateText');
      if (txtEl) {
        var countNote = (meta && typeof meta.total === 'number') ? (' (' + meta.total + ' lessons)') : '';
        txtEl.textContent = 'Teammate updated the team baseline' + countNote + '. Click Apply Updates when ready.';
      }
      if (noticeEl) noticeEl.hidden = false;
    }

    function hasActiveBlockingEditModal() {
      var ids = ['llEditorModal', 'llUploadStageModal', 'llAiBatchModal', 'llDeleteConfirmModal'];
      return ids.some(function (id) {
        var m = document.getElementById(id);
        return Boolean(m && !m.hidden);
      });
    }

    function handleIncomingSiteBaselineSignal(meta) {
      if (!siteApiActive || !meta || typeof meta !== 'object') return;
      if (sharedFolderMeta && sharedFolderMeta.active) return;
      if (meta.client_id && meta.client_id === siteClientId) return;
      var incomingTs = String(meta.generated_at || '').trim();
      if (incomingTs && lastKnownSiteGeneratedAt && incomingTs <= lastKnownSiteGeneratedAt) return;
      if (hasActiveBlockingEditModal()) {
        showLiveUpdateNotice(meta);
        return;
      }
      refreshSiteBaseline({ reason: 'live' });
    }

    function initSiteBaselineLiveSync() {
      if (!siteApiActive || typeof window === 'undefined') return;
      if (!siteEventSource && typeof EventSource === 'function') {
        try {
          siteEventSource = new EventSource(siteApiBaseUrl + '/events');
          siteEventSource.addEventListener('baseline_updated', function (ev) {
            try {
              var parsed = JSON.parse(ev && ev.data ? ev.data : '{}');
              handleIncomingSiteBaselineSignal(parsed);
            } catch (_e) { /* ignore malformed SSE payload */ }
          });
        } catch (_esErr) {
          siteEventSource = null;
        }
      }
      if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('visibilitychange', function () {
          if (document.visibilityState !== 'visible') return;
          if (!siteApiActive || (sharedFolderMeta && sharedFolderMeta.active) || typeof fetch !== 'function') return;
          fetch(siteApiBaseUrl + '/status', { cache: 'no-store' }).then(function (res) {
            if (!res || !res.ok) return null;
            return res.json().catch(function () { return null; });
          }).then(function (data) {
            if (!data || !data.ok || !data.generated_at) return;
            handleIncomingSiteBaselineSignal({
              generated_at: data.generated_at,
              total: data.stats && typeof data.stats.total === 'number' ? data.stats.total : undefined
            });
          }).catch(function () { /* ignore visibility probe errors */ });
        });
      }
    }

    function applyAuthoritativeSiteCatalog(catalogObj, syncedHashesToClear) {
      if (!catalogObj || typeof catalogObj !== 'object') return;
      baseCatalog = normalizeCatalog(catalogObj);
      root.LESSONS_CATALOG = baseCatalog;
      if (baseCatalog.generated_at) {
        lastKnownSiteGeneratedAt = String(baseCatalog.generated_at);
      }
      hideLiveUpdateNotice();

      var overlayDirty = false;
      var delDirty = false;
      var delArchDirty = false;

      if (Array.isArray(syncedHashesToClear)) {
        syncedHashesToClear.forEach(function (h) {
          var cleanH = String(h || '').trim().toLowerCase();
          if (!cleanH) return;
          if (localOverlay[cleanH]) {
            delete localOverlay[cleanH];
            overlayDirty = true;
          }
          if (deletedHashes[cleanH]) {
            delete deletedHashes[cleanH];
            delDirty = true;
          }
        });
      }

      var hasRealBase = Object.keys(baseCatalog.records || {}).some(function (k) {
        return !isDemoSampleHash(k);
      });

      Object.keys(localOverlay || {}).forEach(function (k) {
        var ov = localOverlay[k];
        if (!ov || typeof ov !== 'object') {
          delete localOverlay[k];
          overlayDirty = true;
          return;
        }
        if (hasRealBase && isDemoSampleHash(k)) {
          delete localOverlay[k];
          overlayDirty = true;
          return;
        }
        if (isRecordSuppressedByTombstone(ov, baseCatalog.deleted_tombstones)) {
          delete localOverlay[k];
          overlayDirty = true;
          return;
        }
        if (baseCatalog.records[k]) {
          var bUpd = String(baseCatalog.records[k].updated_at || '').trim();
          var oUpd = String(ov.updated_at || '').trim();
          if (!oUpd || (bUpd && bUpd >= oUpd)) {
            delete localOverlay[k];
            overlayDirty = true;
          }
        }
      });

      Object.keys(baseCatalog.records || {}).forEach(function (k) {
        if (deletedArchive[k]) {
          delete deletedArchive[k];
          delArchDirty = true;
        }
      });

      if (overlayDirty) saveStoredOverlay();
      if (delDirty) saveStoredDeleted();
      if (delArchDirty) saveDeletedArchive();

      if (baseCatalog.base_unc_path && !isPlaceholderUncBase(baseCatalog.base_unc_path) && isPlaceholderUncBase(customUncBase)) {
        customUncBase = baseCatalog.base_unc_path;
        storedUncBase = baseCatalog.base_unc_path;
        copilotLocation = baseCatalog.base_unc_path;
        saveStoredUnc(customUncBase);
        saveStoredCopilotLocation(copilotLocation);
        ['llUncBaseInput', 'llQuickUncInput', 'llStageUncBaseInput', 'llCopilotLocationInput'].forEach(function (id) {
          var elIn = document.getElementById(id);
          if (elIn) elIn.value = customUncBase;
        });
        if (typeof hidePlaceholderUncBanner === 'function') hidePlaceholderUncBanner();
      }

      state = buildLiveRecords();
      seedVaultFromMaps();
      saveMetadataVault();

      if (typeof syncSharedFolderBarUi === 'function') syncSharedFolderBarUi();
      if (typeof syncStageFolderUi === 'function') syncStageFolderUi();
      if (typeof renderCards === 'function') renderCards({ keepLimit: true });

      var aiModal = document.getElementById('llAiBatchModal');
      if (aiModal && !aiModal.hidden && typeof getCurrentCopilotBundle === 'function') {
        getCurrentCopilotBundle();
      }
      var bkModal = document.getElementById('llBackupModal');
      if (bkModal && !bkModal.hidden && typeof renderBackupModalUi === 'function') {
        renderBackupModalUi();
      }
    }

    function syncSiteBaseline(mutation, opts) {
      var options = opts || {};
      if (!siteApiActive && !siteDataDirHandle) {
        return Promise.resolve({ ok: false, skipped: true });
      }
      var run = siteSyncQueue.then(function () {
        if (siteApiActive && typeof fetch === 'function') {
          return fetch(siteApiBaseUrl + '/baseline', {
            method: 'POST',
            cache: 'no-store',
            headers: {
              'Content-Type': 'application/json',
              'X-Lessons-Client-Id': siteClientId
            },
            body: JSON.stringify(mutation || {})
          }).then(function (res) {
            return res.json().catch(function () { return null; }).then(function (data) {
              if (!res.ok || !data || !data.ok) {
                var errMsg = (data && data.error) || ('HTTP ' + res.status);
                return { ok: false, error: errMsg };
              }
              if (data.catalog) {
                applyAuthoritativeSiteCatalog(data.catalog, options.syncedHashes);
              }
              return {
                ok: true,
                mode: 'server',
                catalog: data.catalog || baseCatalog,
                stats: data.stats || (data.catalog && data.catalog.stats) || null
              };
            });
          }).catch(function (err) {
            return { ok: false, error: (err && err.message) || 'Network error updating site baseline.' };
          });
        }
        if (siteDataDirHandle && typeof writeFileToDirHandle === 'function') {
          var merged = mergeSiteBaselineCatalog(baseCatalog, mutation || {});
          var cat = merged.catalog;
          var aiJsonText = JSON.stringify(cat, null, 2) + '\n';
          var jsText = buildPortableCatalogJs(cat.records, {
            baseUncPath: cat.base_unc_path,
            generatedAt: cat.generated_at,
            schema_version: cat.schema_version,
            stats: cat.stats,
            deleted_tombstones: cat.deleted_tombstones,
            linked_folders: cat.linked_folders
          });
          return Promise.all([
            writeFileToDirHandle(siteDataDirHandle, 'lessons_catalog_ai.json', aiJsonText),
            writeFileToDirHandle(siteDataDirHandle, 'lessons_catalog.js', jsText)
          ]).then(function (resPair) {
            if (!resPair || !resPair[1]) {
              return { ok: false, error: 'Failed writing lessons_catalog.js into selected data/ folder.' };
            }
            applyAuthoritativeSiteCatalog(cat, options.syncedHashes);
            return { ok: true, mode: 'dir_handle', catalog: cat, stats: merged.stats };
          }).catch(function (err) {
            return { ok: false, error: (err && err.message) || 'Failed writing to data/ folder handle.' };
          });
        }
        return { ok: false, skipped: true };
      });
      siteSyncQueue = run.catch(function () { return null; });
      return run;
    }

    function refreshSiteBaseline(opts) {
      var options = opts || {};
      if (!siteApiActive || typeof fetch !== 'function') {
        if (!options.silent) {
          showToast('Site Baseline refresh requires the team server (scripts/start_server.bat or npm run serve).');
        }
        return Promise.resolve({ ok: false, skipped: true });
      }
      return fetch(siteApiBaseUrl + '/catalog', { cache: 'no-store' }).then(function (res) {
        return res.json().catch(function () { return null; }).then(function (data) {
          if (!res.ok || !data || !data.ok || !data.catalog) {
            var errMsg = (data && data.error) || ('HTTP ' + res.status);
            if (!options.silent) showToast('Could not refresh site baseline: ' + errMsg);
            return { ok: false, error: errMsg };
          }
          applyAuthoritativeSiteCatalog(data.catalog);
          var total = Object.keys(state || {}).length;
          if (!options.silent) {
            showToast(
              options.reason === 'live'
                ? ('Team baseline updated live (' + total + ' lesson(s)).')
                : ('Refreshed team baseline from ' + siteCatalogFile + ' (' + total + ' lesson(s)).')
            );
          }
          return { ok: true, catalog: data.catalog };
        });
      }).catch(function (err) {
        var msg = (err && err.message) || 'Network error refreshing site baseline.';
        if (!options.silent) showToast('Could not refresh site baseline: ' + msg);
        return { ok: false, error: msg };
      });
    }

    function saveToWebsiteDataFolder() {
      var effectiveUnc = !isPlaceholderUncBase(customUncBase) ? customUncBase : (baseCatalog.base_unc_path || '');
      if (siteApiActive) {
        return syncSiteBaseline({
          action: 'replace_all',
          records: state,
          base_unc_path: effectiveUnc,
          drop_demo_samples: true
        }, { syncedHashes: Object.keys(state || {}) }).then(function (res) {
          if (res && res.ok) {
            showToast('Saved updated catalog to ' + siteCatalogFile + ' (' + Object.keys(state || {}).length + ' lesson(s)).');
          } else {
            showToast('Could not save site baseline: ' + ((res && res.error) || 'Unknown error'));
          }
          return res;
        });
      }

      var merged = mergeSiteBaselineCatalog(baseCatalog, {
        action: 'replace_all',
        records: state,
        base_unc_path: effectiveUnc,
        drop_demo_samples: true
      });
      var cat = merged.catalog;
      var aiJsonText = JSON.stringify(cat, null, 2) + '\n';
      var jsText = buildPortableCatalogJs(cat.records, {
        baseUncPath: cat.base_unc_path,
        generatedAt: cat.generated_at,
        schema_version: cat.schema_version,
        stats: cat.stats,
        deleted_tombstones: cat.deleted_tombstones,
        linked_folders: cat.linked_folders
      });

      function fallbackDownloadCatalogJs() {
        downloadTextFile('lessons_catalog.js', jsText, 'application/javascript;charset=utf-8');
        showToast('Downloaded lessons_catalog.js — copy it into your website data/ folder so every visitor loads it.');
        return { ok: true, mode: 'download', catalog: cat };
      }

      if (!canUseShowDirectoryPicker(window)) {
        return Promise.resolve(fallbackDownloadCatalogJs());
      }

      var dirPromise = siteDataDirHandle
        ? ensureDirectoryPermission(siteDataDirHandle, 'readwrite').then(function (perm) {
            if (perm && perm.granted && perm.mode === 'readwrite') return siteDataDirHandle;
            return window.showDirectoryPicker({ mode: 'readwrite' });
          }).catch(function () {
            return window.showDirectoryPicker({ mode: 'readwrite' });
          })
        : Promise.resolve().then(function () {
            return window.showDirectoryPicker({ mode: 'readwrite' });
          });

      return dirPromise.then(function (handle) {
        if (!handle) return { ok: false, cancelled: true };
        return ensureDirectoryPermission(handle, 'readwrite').then(function (perm) {
          if (!perm || !perm.granted || perm.mode !== 'readwrite') {
            return fallbackDownloadCatalogJs();
          }
          siteDataDirHandle = handle;
          return Promise.all([
            writeFileToDirHandle(handle, 'lessons_catalog_ai.json', aiJsonText),
            writeFileToDirHandle(handle, 'lessons_catalog.js', jsText)
          ]).then(function (resPair) {
            if (!resPair || !resPair[1]) {
              return fallbackDownloadCatalogJs();
            }
            applyAuthoritativeSiteCatalog(cat, Object.keys(state || {}));
            showToast('Saved lessons_catalog.js & lessons_catalog_ai.json into "' + (handle.name || 'data') + '/"!');
            return { ok: true, mode: 'dir_handle', catalog: cat };
          });
        });
      }).catch(function (err) {
        if (err && err.name === 'AbortError') return { ok: false, cancelled: true };
        return fallbackDownloadCatalogJs();
      });
    }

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

    function loadStoredMetadataVault() {
      try {
        var raw = window.localStorage && window.localStorage.getItem(METADATA_VAULT_KEY);
        if (!raw) return {};
        var parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
        var clean = {};
        Object.keys(parsed).forEach(function (k) {
          var v = parsed[k];
          if (!v || typeof v !== 'object') return;
          var norm = normalizeRecord(v, k);
          if (norm.file_hash) clean[norm.file_hash] = norm;
        });
        return clean;
      } catch (_e) {
        return {};
      }
    }

    function compactRecordMapForStorage(recMap) {
      var metaOnly = {};
      Object.keys(recMap || {}).forEach(function (k) {
        var r = recMap[k];
        if (!r || typeof r !== 'object') return;
        metaOnly[k] = Object.assign({}, r, { extracted_text: [], thumbnail_data: '' });
      });
      return metaOnly;
    }

    function saveMetadataVault() {
      dataStore.saveKv(DATA_VAULT_KEY, metadataVault);
      if (typeof window === 'undefined' || !window.localStorage) return;
      try {
        window.localStorage.setItem(METADATA_VAULT_KEY, JSON.stringify(metadataVault));
      } catch (_err) {
        try {
          window.localStorage.setItem(METADATA_VAULT_KEY, JSON.stringify(compactRecordMapForStorage(metadataVault)));
        } catch (_err2) { /* IDB holds full copy */ }
      }
    }

    function loadStoredDeletedArchive() {
      try {
        var raw = window.localStorage && window.localStorage.getItem(DELETED_ARCHIVE_KEY);
        if (!raw) return {};
        var parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
        var clean = {};
        Object.keys(parsed).forEach(function (k) {
          var ent = parsed[k];
          if (!ent || typeof ent !== 'object') return;
          var recObj = ent.record ? normalizeRecord(ent.record, k) : normalizeRecord(ent, k);
          if (recObj.file_hash) {
            clean[recObj.file_hash] = {
              record: recObj,
              deleted_at: String(ent.deleted_at || ''),
              is_base: Boolean(ent.is_base)
            };
          }
        });
        return clean;
      } catch (_e) {
        return {};
      }
    }

    function saveDeletedArchive() {
      dataStore.saveKv(DATA_DELETED_ARCHIVE_KEY, deletedArchive);
      if (typeof window === 'undefined' || !window.localStorage) return;
      try {
        window.localStorage.setItem(DELETED_ARCHIVE_KEY, JSON.stringify(deletedArchive));
      } catch (_err) {
        try {
          var compact = {};
          Object.keys(deletedArchive).forEach(function (k) {
            var ent = deletedArchive[k];
            if (!ent || !ent.record) return;
            compact[k] = {
              record: Object.assign({}, ent.record, { extracted_text: [] }),
              deleted_at: ent.deleted_at || '',
              is_base: Boolean(ent.is_base)
            };
          });
          window.localStorage.setItem(DELETED_ARCHIVE_KEY, JSON.stringify(compact));
        } catch (_err2) { /* IDB holds full copy */ }
      }
    }

    function loadStoredLastScanMeta() {
      try {
        var raw = window.localStorage && window.localStorage.getItem(LAST_SCAN_STORAGE_KEY);
        if (!raw) return null;
        var parsed = JSON.parse(raw);
        return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : null;
      } catch (_e) {
        return null;
      }
    }

    function saveLastScanMeta(metaObj) {
      lastScanMeta = metaObj || null;
      if (typeof window === 'undefined' || !window.localStorage) return;
      try {
        if (lastScanMeta) window.localStorage.setItem(LAST_SCAN_STORAGE_KEY, JSON.stringify(lastScanMeta));
        else window.localStorage.removeItem(LAST_SCAN_STORAGE_KEY);
      } catch (_e) { /* ignore */ }
    }

    function seedVaultFromMaps() {
      [baseCatalog.records, localOverlay].forEach(function (srcMap) {
        Object.keys(srcMap || {}).forEach(function (h) {
          var r = srcMap[h];
          if (!r || !hasCuratedMetadata(r)) return;
          var norm = normalizeRecord(r, h);
          if (!norm.file_hash) return;
          metadataVault[norm.file_hash] = metadataVault[norm.file_hash]
            ? mergePreservingMetadata(metadataVault[norm.file_hash], norm).record
            : norm;
        });
      });
    }

    function recordMetadataSnapshot(rec, options) {
      if (!rec || typeof rec !== 'object') return false;
      var norm = normalizeRecord(rec, rec.file_hash);
      if (!norm.file_hash) return false;
      var force = Boolean(options && options.force);
      if (!force && !hasCuratedMetadata(norm)) return false;
      metadataVault[norm.file_hash] = metadataVault[norm.file_hash]
        ? mergePreservingMetadata(metadataVault[norm.file_hash], norm).record
        : norm;
      saveMetadataVault();
      return true;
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
      bumpCatalogVersion();
      dataStore.saveOverlay(localOverlay);
      syncLessonsDossierSnapshot();
      if (typeof window === 'undefined' || !window.localStorage) return;
      try {
        window.localStorage.setItem(OVERLAY_STORAGE_KEY, JSON.stringify(localOverlay));
      } catch (_err) {
        try {
          var compact = {};
          Object.keys(localOverlay).forEach(function (k) {
            var rec = localOverlay[k];
            if (!rec || typeof rec !== 'object') return;
            var txt = flattenExtractedText(rec.extracted_text);
            if (txt.length > 1000 || rec.thumbnail_data) {
              compact[k] = Object.assign({}, rec, {
                thumbnail_data: '',
                extracted_text: txt.length > 1000
                  ? [{ slide_or_page: 1, text: prioritizeExtractedText(rec.extracted_text, 1000) }]
                  : rec.extracted_text
              });
            } else {
              compact[k] = rec;
            }
          });
          window.localStorage.setItem(OVERLAY_STORAGE_KEY, JSON.stringify(compact));
        } catch (_err2) {
          try {
            window.localStorage.setItem(OVERLAY_STORAGE_KEY, JSON.stringify(compactRecordMapForStorage(localOverlay)));
          } catch (_err3) {
            showToast('Browser localStorage quota reached — drafts preserved in IndexedDB; export a backup JSON if needed.');
          }
        }
      }
    }

    function loadStoredSharedFolderMeta() {
      try {
        var raw = window.localStorage && window.localStorage.getItem(SHARED_FOLDER_META_KEY);
        if (!raw) return { active: false };
        var parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { active: false };
        return {
          active: Boolean(parsed.active),
          folderName: String(parsed.folderName || '').trim(),
          lastSyncedAt: String(parsed.lastSyncedAt || '').trim(),
          writable: Boolean(parsed.writable),
          mode: String(parsed.mode || '').trim(),
          catalogFile: String(parsed.catalogFile || '').trim(),
          recordCount: Number(parsed.recordCount) || 0,
          contributionsApplied: Number(parsed.contributionsApplied) || 0
        };
      } catch (_e) {
        return { active: false };
      }
    }

    function loadStoredSharedCatalog() {
      try {
        var raw = window.localStorage && window.localStorage.getItem(SHARED_CATALOG_STORAGE_KEY);
        if (!raw) return {};
        var parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
        var clean = {};
        Object.keys(parsed).forEach(function (k) {
          var v = parsed[k];
          if (!v || typeof v !== 'object') return;
          var norm = normalizeRecord(v, k);
          if (norm.file_hash) clean[norm.file_hash] = norm;
        });
        return clean;
      } catch (_e) {
        return {};
      }
    }

    function saveSharedFolderState() {
      bumpCatalogVersion();
      dataStore.saveKv(DATA_SHARED_CATALOG_KEY, sharedCatalogRecords);
      dataStore.saveKv(DATA_SHARED_DELETED_KEY, sharedDeletedTombstones);
      syncLessonsDossierSnapshot();
      if (typeof window === 'undefined' || !window.localStorage) return;
      try {
        if (sharedFolderMeta && sharedFolderMeta.active) {
          window.localStorage.setItem(SHARED_FOLDER_META_KEY, JSON.stringify(sharedFolderMeta));
        } else {
          window.localStorage.removeItem(SHARED_FOLDER_META_KEY);
        }
      } catch (_mErr) { /* ignore */ }

      if (!sharedFolderMeta || !sharedFolderMeta.active) {
        try {
          window.localStorage.removeItem(SHARED_CATALOG_STORAGE_KEY);
        } catch (_rErr) { /* ignore */ }
        return;
      }

      try {
        window.localStorage.setItem(SHARED_CATALOG_STORAGE_KEY, JSON.stringify(sharedCatalogRecords));
      } catch (_err) {
        try {
          var compact = {};
          Object.keys(sharedCatalogRecords).forEach(function (k) {
            var rec = sharedCatalogRecords[k];
            if (!rec || typeof rec !== 'object') return;
            var txt = flattenExtractedText(rec.extracted_text);
            if (txt.length > 1000 || rec.thumbnail_data) {
              compact[k] = Object.assign({}, rec, {
                thumbnail_data: '',
                extracted_text: txt.length > 1000
                  ? [{ slide_or_page: 1, text: prioritizeExtractedText(rec.extracted_text, 1000) }]
                  : rec.extracted_text
              });
            } else {
              compact[k] = rec;
            }
          });
          window.localStorage.setItem(SHARED_CATALOG_STORAGE_KEY, JSON.stringify(compact));
        } catch (_err2) {
          try {
            window.localStorage.setItem(SHARED_CATALOG_STORAGE_KEY, JSON.stringify(compactRecordMapForStorage(sharedCatalogRecords)));
          } catch (_err3) {
            showToast('Browser localStorage quota reached — shared catalog preserved in IndexedDB.');
          }
        }
      }
    }

    function hydrateDataStore() {
      var hydrateEpoch = sharedSyncEpoch;
      return Promise.all([
        dataStore.loadOverlay().catch(function () { return null; }),
        dataStore.listBlobHashes().catch(function () { return []; }),
        dataStore.loadKv(DATA_VAULT_KEY).catch(function () { return null; }),
        dataStore.loadKv(DATA_DELETED_ARCHIVE_KEY).catch(function () { return null; }),
        dataStore.loadKv(DATA_SHARED_CATALOG_KEY).catch(function () { return null; }),
        dataStore.loadKv(DATA_SHARED_DELETED_KEY).catch(function () { return null; })
      ]).then(function (results) {
        var idbOverlay = results[0];
        var blobHashes = Array.isArray(results[1]) ? results[1] : [];
        var idbVault = results[2];
        var idbDelArchive = results[3];
        var idbSharedCatalog = results[4];
        var idbSharedDeleted = results[5];
        var changed = false;

        if (hydrateEpoch === sharedSyncEpoch && sharedFolderMeta && sharedFolderMeta.active && idbSharedDeleted && typeof idbSharedDeleted === 'object') {
          Object.keys(idbSharedDeleted).forEach(function (th) {
            var t = idbSharedDeleted[th];
            if (!t || typeof t !== 'object') return;
            var cleanTh = String(t.file_hash || th || '').trim().toLowerCase();
            if (cleanTh && !sharedDeletedTombstones[cleanTh]) {
              sharedDeletedTombstones[cleanTh] = t;
              changed = true;
            }
          });
        }

        if (hydrateEpoch === sharedSyncEpoch && sharedFolderMeta && sharedFolderMeta.active && idbSharedCatalog && typeof idbSharedCatalog === 'object') {
          Object.keys(idbSharedCatalog).forEach(function (h) {
            var sRec = idbSharedCatalog[h];
            if (!sRec || typeof sRec !== 'object') return;
            var normS = normalizeRecord(sRec, h);
            if (!normS.file_hash || isRecordSuppressedByTombstone(normS, sharedDeletedTombstones)) return;
            var curS = sharedCatalogRecords[normS.file_hash];
            if (!curS) {
              sharedCatalogRecords[normS.file_hash] = normS;
              changed = true;
            } else {
              var curSText = flattenExtractedText(curS.extracted_text).length;
              var idbSText = flattenExtractedText(normS.extracted_text).length;
              if (idbSText > curSText || (normS.updated_at && (!curS.updated_at || normS.updated_at > curS.updated_at))) {
                sharedCatalogRecords[normS.file_hash] = Object.assign({}, curS, normS);
                changed = true;
              }
            }
          });
        }

        if (idbDelArchive && typeof idbDelArchive === 'object') {
          Object.keys(idbDelArchive).forEach(function (h) {
            var ent = idbDelArchive[h];
            if (!ent || !ent.record) return;
            var recNorm = normalizeRecord(ent.record, h);
            if (!recNorm.file_hash || state[recNorm.file_hash]) return;
            if (!deletedArchive[recNorm.file_hash]) {
              deletedArchive[recNorm.file_hash] = {
                record: recNorm,
                deleted_at: String(ent.deleted_at || ''),
                is_base: Boolean(ent.is_base)
              };
              changed = true;
            }
          });
        }

        if (idbVault && typeof idbVault === 'object') {
          Object.keys(idbVault).forEach(function (h) {
            var vRec = idbVault[h];
            if (!vRec || typeof vRec !== 'object') return;
            var normV = normalizeRecord(vRec, h);
            if (!normV.file_hash || !hasCuratedMetadata(normV)) return;
            if (!metadataVault[normV.file_hash]) {
              metadataVault[normV.file_hash] = normV;
            } else {
              var curVText = flattenExtractedText(metadataVault[normV.file_hash].extracted_text).length;
              var idbVText = flattenExtractedText(normV.extracted_text).length;
              if (idbVText > curVText) {
                metadataVault[normV.file_hash] = Object.assign({}, metadataVault[normV.file_hash], { extracted_text: normV.extracted_text });
              }
            }
          });
        }

        blobHashes.forEach(function (h) {
          if (h && !cachedBlobHashes[h]) {
            cachedBlobHashes[h] = true;
            changed = true;
          }
        });

        if (idbOverlay && typeof idbOverlay === 'object') {
          Object.keys(idbOverlay).forEach(function (h) {
            if (deletedHashes[h] || deletedArchive[h]) return;
            var idbRec = idbOverlay[h];
            if (!idbRec || typeof idbRec !== 'object') return;
            var cur = localOverlay[h];
            if (!cur) {
              localOverlay[h] = idbRec;
              changed = true;
            } else {
              var curTextLen = flattenExtractedText(cur.extracted_text).length;
              var idbTextLen = flattenExtractedText(idbRec.extracted_text).length;
              if (idbTextLen > curTextLen || (idbRec.status === 'verified' && cur.status !== 'verified')) {
                localOverlay[h] = Object.assign({}, cur, idbRec);
                changed = true;
              }
            }
          });
        }

        if (cleanupStoredDuplicates()) {
          changed = true;
        }
        if (changed) {
          seedVaultFromMaps();
          state = buildLiveRecords();
          syncLessonsDossierSnapshot();
          if (typeof syncSharedFolderBarUi === 'function') syncSharedFolderBarUi();
          renderCards();
          var aiModal = document.getElementById('llAiBatchModal');
          if (aiModal && !aiModal.hidden) getCurrentCopilotBundle();
          var stModal = document.getElementById('llUploadStageModal');
          if (stModal && !stModal.hidden) renderUploadStageUi();
          var bkModal = document.getElementById('llBackupModal');
          if (bkModal && !bkModal.hidden && typeof renderBackupModalUi === 'function') renderBackupModalUi();
        }
        if (pendingUrlLessonHash && state[pendingUrlLessonHash]) {
          var targetLessonHash = pendingUrlLessonHash;
          pendingUrlLessonHash = '';
          openPreviewModal(targetLessonHash);
        }
      }).catch(function () { /* ignore IDB hydration errors */ });
    }

    function buildLiveRecords(skipDedup) {
      var map = {};
      if (sharedFolderMeta && sharedFolderMeta.active) {
        Object.keys(sharedCatalogRecords || {}).forEach(function (h) {
          var sRec = sharedCatalogRecords[h];
          if (!sRec || typeof sRec !== 'object') return;
          var normS = normalizeRecord(sRec, h);
          if (!normS.file_hash) return;
          if (isRecordSuppressedByTombstone(normS, sharedDeletedTombstones)) return;
          map[normS.file_hash] = normS;
        });
        if (storedUncBase) {
          Object.keys(map).forEach(function (h) {
            if (map[h].relative_path) {
              map[h].unc_path = buildUncPath(storedUncBase, map[h].relative_path);
            }
          });
        }
        if (skipDedup) return map;
        bumpCatalogVersion();
        return deduplicateRecordMap(map, {}).records;
      }

      Object.keys(baseCatalog.records).forEach(function (h) {
        if (!deletedHashes[h]) {
          map[h] = normalizeRecord(baseCatalog.records[h], h);
        }
      });
      Object.keys(localOverlay).forEach(function (h) {
        if (deletedHashes[h]) return;
        var ov = localOverlay[h];
        if (!ov || typeof ov !== 'object') return;
        if (isRecordSuppressedByTombstone(ov, baseCatalog.deleted_tombstones)) return;
        if (map[h]) {
          map[h] = normalizeRecord(Object.assign({}, map[h], ov), h);
        } else {
          map[h] = normalizeRecord(ov, h);
        }
      });
      if (storedUncBase) {
        Object.keys(map).forEach(function (h) {
          if (map[h].relative_path) {
            if (siteApiActive && map[h].source_folder && map[h].unc_path && !isPlaceholderUncBase(map[h].unc_path)) {
              return;
            }
            map[h].unc_path = buildUncPath(storedUncBase, map[h].relative_path);
          }
        });
      }
      if (skipDedup) return map;
      bumpCatalogVersion();
      return deduplicateRecordMap(map, baseCatalog.records).records;
    }

    function cleanupStoredDuplicates() {
      var isShared = Boolean(sharedFolderMeta && sharedFolderMeta.active);
      var rawMap = buildLiveRecords(true);
      var dedup = deduplicateRecordMap(rawMap, isShared ? {} : baseCatalog.records);
      if (!dedup || !dedup.removedCount) return false;

      var overlayDirty = false;
      var vaultDirty = false;
      var delDirty = false;

      (dedup.removedHashes || []).forEach(function (dupHash) {
        var winnerHash = dedup.mergedInto[dupHash];
        var oldRec = rawMap[dupHash];
        if (oldRec && hasCuratedMetadata(oldRec)) {
          recordMetadataSnapshot(oldRec);
          vaultDirty = true;
        }
        if (liveFileMap[dupHash] && winnerHash && !liveFileMap[winnerHash]) {
          liveFileMap[winnerHash] = liveFileMap[dupHash];
        }
        if (liveHandleMap[dupHash] && winnerHash && !liveHandleMap[winnerHash]) {
          liveHandleMap[winnerHash] = liveHandleMap[dupHash];
        }
        if (cachedBlobHashes[dupHash] && winnerHash && !cachedBlobHashes[winnerHash]) {
          cachedBlobHashes[winnerHash] = true;
        }
        delete liveFileMap[dupHash];
        delete liveHandleMap[dupHash];
        delete cachedBlobHashes[dupHash];
        dataStore.deleteFileBlob(dupHash);
        if (isShared) {
          delete sharedCatalogRecords[dupHash];
        } else {
          if (localOverlay[dupHash]) {
            delete localOverlay[dupHash];
            overlayDirty = true;
          }
          if (baseCatalog.records[dupHash] && winnerHash && winnerHash !== dupHash && !deletedHashes[dupHash]) {
            deletedHashes[dupHash] = true;
            delDirty = true;
          }
        }
      });

      Object.keys(dedup.records).forEach(function (keeperHash) {
        var hadDup = Object.keys(dedup.mergedInto || {}).some(function (dk) {
          return dedup.mergedInto[dk] === keeperHash;
        });
        if (hadDup) {
          var mergedRec = dedup.records[keeperHash];
          if (isShared) {
            sharedCatalogRecords[keeperHash] = mergedRec;
          } else {
            localOverlay[keeperHash] = mergedRec;
            overlayDirty = true;
          }
          if (hasCuratedMetadata(mergedRec)) {
            recordMetadataSnapshot(mergedRec);
            vaultDirty = true;
          }
        }
      });

      state = dedup.records;
      if (vaultDirty) saveMetadataVault();
      if (isShared) {
        sharedCatalogRecords = dedup.records;
        sharedFolderMeta.recordCount = Object.keys(dedup.records).length;
        saveSharedFolderState();
      } else {
        if (delDirty) saveStoredDeleted();
        if (overlayDirty) saveStoredOverlay();
      }
      return true;
    }

    function runDeduplicateAndReport() {
      var beforeCount = Object.keys(state).length;
      var changed = cleanupStoredDuplicates();
      if (!changed) {
        showToast('No duplicate lesson entries detected (' + beforeCount + ' unique entries).');
        return 0;
      }
      var afterCount = Object.keys(state).length;
      var removed = Math.max(1, beforeCount - afterCount);
      if (typeof syncSharedFolderBarUi === 'function') syncSharedFolderBarUi();
      renderCards();
      var isShared = Boolean(sharedFolderMeta && sharedFolderMeta.active);
      if (isShared && typeof syncWriteSharedCatalog === 'function') {
        syncWriteSharedCatalog();
      } else if (!isShared && (siteApiActive || siteDataDirHandle)) {
        syncSiteBaseline({
          action: 'replace_all',
          records: state,
          base_unc_path: isPlaceholderUncBase(customUncBase) ? (baseCatalog.base_unc_path || '') : customUncBase
        }, { syncedHashes: Object.keys(state || {}) });
      }
      showToast('Collapsed ' + removed + ' duplicate lesson(s) while preserving curated metadata (' + afterCount + ' total).');
      return removed;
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

    function downloadBlobFile(filename, blob) {
      if (!blob) return;
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename || 'download.bin';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    }

    function downloadTextFile(filename, content, mimeType) {
      var blob = new Blob([content], { type: mimeType || 'application/json;charset=utf-8' });
      downloadBlobFile(filename, blob);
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

    function bindLiveFile(hash, fileObj, fileHandle, cachedBytes, recMeta, options) {
      if (!hash) return;
      var opts = options || {};
      if (fileObj) liveFileMap[hash] = fileObj;
      if (fileHandle) liveHandleMap[hash] = fileHandle;
      if (activeBlobUrls[hash]) {
        try { URL.revokeObjectURL(activeBlobUrls[hash]); } catch (_e) { /* ignore */ }
        delete activeBlobUrls[hash];
      }
      var shouldPersistBlob = opts.persistBlob !== false &&
        !fileHandle &&
        !(opts.batchSize > 20);
      if (!shouldPersistBlob) return;
      var mime = getMimeTypeForFileType(recMeta && recMeta.file_type);
      var persistBlob = null;
      if (typeof Blob !== 'undefined' && fileObj instanceof Blob) {
        persistBlob = fileObj;
      } else if (cachedBytes instanceof Uint8Array && cachedBytes.length && typeof Blob !== 'undefined') {
        persistBlob = new Blob([cachedBytes], { type: mime });
      }
      var maxBlobBytes = Math.min(MAX_IDB_BLOB_BYTES, 8 * 1024 * 1024);
      if (persistBlob && persistBlob.size <= maxBlobBytes) {
        cachedBlobHashes[hash] = true;
        dataStore.putFileBlob(hash, persistBlob, {
          filename: (recMeta && recMeta.filename) || (fileObj && fileObj.name) || '',
          file_type: (recMeta && recMeta.file_type) || ''
        }).then(function (ok) {
          if (ok) cachedBlobHashes[hash] = true;
        });
      }
    }

    function isFileDownloadable(hash) {
      if (!hash) return false;
      return Boolean(liveFileMap[hash] || liveHandleMap[hash] || cachedBlobHashes[hash]);
    }

    function getLiveFileObject(rec) {
      if (!rec || !rec.file_hash) return Promise.resolve(null);
      var hash = rec.file_hash;
      var handle = liveHandleMap[hash];
      if (handle && typeof handle.getFile === 'function') {
        return handle.getFile().then(function (f) {
          if (f) return f;
          return liveFileMap[hash] || dataStore.getFileBlob(hash);
        }).catch(function () {
          return liveFileMap[hash] || dataStore.getFileBlob(hash);
        });
      }
      if (liveFileMap[hash]) return Promise.resolve(liveFileMap[hash]);
      if (cachedBlobHashes[hash]) {
        return dataStore.getFileBlob(hash).catch(function () { return null; });
      }
      return dataStore.getFileBlob(hash).catch(function () { return null; });
    }

    function fileObjToUint8Array(fileObj) {
      if (!fileObj || typeof fileObj.arrayBuffer !== 'function') return Promise.resolve(null);
      return fileObj.arrayBuffer().then(function (buf) {
        return new Uint8Array(buf);
      }).catch(function () {
        return null;
      });
    }

    function downloadSingleRecordFile(rec) {
      if (!rec) return Promise.resolve(false);
      return getLiveFileObject(rec).then(function (fileObj) {
        if (!fileObj) {
          var targetPath = rec.unc_path || rec.relative_path || rec.filename;
          copyText(targetPath, 'Local file bytes not cached — copied path. Click "Link / Rescan Folder" or run the Windows Collector (.bat).');
          return false;
        }
        var expectedMime = getMimeTypeForFileType(rec.file_type);
        if (typeof Blob !== 'undefined' && fileObj instanceof Blob) {
          downloadBlobFile(rec.filename || rec.title || 'lesson.bin', fileObj);
          showToast('Downloaded "' + (rec.filename || rec.title) + '" for Copilot upload.');
          return true;
        }
        return fileObjToUint8Array(fileObj).then(function (u8) {
          if (!u8) return false;
          downloadBlobFile(rec.filename || rec.title || 'lesson.bin', new Blob([u8], { type: expectedMime }));
          showToast('Downloaded "' + (rec.filename || rec.title) + '" for Copilot upload.');
          return true;
        });
      });
    }

    function downloadBatchAsZip(bundle, excludedMap, stagedSourceMap) {
      var items = (bundle && bundle.items) || [];
      var excluded = excludedMap || {};
      var selectedItems = items.filter(function (entry) {
        return entry && entry.record && !excluded[entry.record.file_hash];
      });
      if (!selectedItems.length) {
        showToast('Select at least one file in the active batch to download.');
        return Promise.resolve({ includedFilesCount: 0, missingCount: 0 });
      }

      var zipEntries = [
        { name: '00_COPILOT_METADATA_PROMPT.txt', data: (bundle && bundle.promptText) || '' },
        { name: '00_BATCH_MANIFEST.csv', data: buildBatchCsvText(selectedItems) }
      ];
      var includedFilesCount = 0;
      var missingItems = [];

      return selectedItems.reduce(function (chain, entry) {
        return chain.then(function () {
          var rec = entry.record;
          var stagedEnt = stagedSourceMap && stagedSourceMap[rec.file_hash];
          var filePromise = (stagedEnt && stagedEnt.file)
            ? Promise.resolve(stagedEnt.file)
            : getLiveFileObject(rec);
          return filePromise.then(function (fileObj) {
            if (!fileObj) {
              missingItems.push(entry);
              return;
            }
            return fileObjToUint8Array(fileObj).then(function (u8) {
              if (!u8) {
                missingItems.push(entry);
                return;
              }
              zipEntries.push({
                name: rec.filename || (entry.id + '.' + (rec.file_type || 'bin')),
                data: u8
              });
              includedFilesCount += 1;
            });
          }).catch(function () {
            missingItems.push(entry);
          });
        });
      }, Promise.resolve()).then(function () {
        if (missingItems.length) {
          var missLines = [
            'FILES REQUIRING LOCAL FOLDER LINK OR WINDOWS COLLECTOR SCRIPT:',
            'These files came from data/lessons_catalog.js without browser-cached file bytes yet.',
            'Option A: Click "Link / Rescan Folder" inside the modal and select your presentation folder once.',
            'Option B: Download and double-click the "Windows Collector (.bat)" script to copy these exact files automatically.',
            ''
          ];
          missingItems.forEach(function (entry) {
            missLines.push('[' + entry.id + '] ' + (entry.record.filename || '') + ' -> ' + (entry.targetPath || entry.record.unc_path || entry.record.relative_path || ''));
          });
          zipEntries.push({ name: '00_MISSING_LOCAL_FILES.txt', data: missLines.join('\r\n') + '\r\n' });
        }

        var zipBytes = buildZipArchive(zipEntries);
        var zipName = (bundle && bundle.zipFileName) || 'lessons_batch.zip';
        downloadBlobFile(zipName, new Blob([zipBytes], { type: 'application/zip' }));

        if (includedFilesCount === 0) {
          showToast('Downloaded ' + zipName + ' (Copilot prompt + manifest only). Click "Link / Rescan Folder" or "Windows Collector (.bat)" to include raw files.');
        } else if (missingItems.length > 0) {
          showToast('Downloaded ' + zipName + ': ' + includedFilesCount + ' file(s) bundled (' + missingItems.length + ' needed folder link) + Copilot prompt.');
        } else {
          showToast('Downloaded ' + zipName + ': ' + includedFilesCount + ' presentation file(s) + Copilot prompt!');
        }
        return {
          includedFilesCount: includedFilesCount,
          missingCount: missingItems.length,
          zipFileName: zipName,
          totalEntries: zipEntries.length
        };
      });
    }

    function downloadBatchIndividually(bundle, excludedMap, stagedSourceMap) {
      var items = (bundle && bundle.items) || [];
      var excluded = excludedMap || {};
      var selectedItems = items.filter(function (entry) {
        return entry && entry.record && !excluded[entry.record.file_hash];
      });
      if (!selectedItems.length) {
        showToast('Select at least one file in the active batch to download.');
        return Promise.resolve({ downloaded: 0, missing: 0 });
      }
      var downloadable = [];
      var missingCount = 0;

      return selectedItems.reduce(function (chain, entry) {
        return chain.then(function () {
          var rec = entry.record;
          var stagedEnt = stagedSourceMap && stagedSourceMap[rec.file_hash];
          var filePromise = (stagedEnt && stagedEnt.file)
            ? Promise.resolve(stagedEnt.file)
            : getLiveFileObject(rec);
          return filePromise.then(function (fileObj) {
            if (!fileObj) {
              missingCount += 1;
              return;
            }
            if (typeof Blob !== 'undefined' && fileObj instanceof Blob) {
              downloadable.push({ filename: rec.filename || 'lesson.bin', blob: fileObj });
              return;
            }
            return fileObjToUint8Array(fileObj).then(function (u8) {
              if (!u8) {
                missingCount += 1;
                return;
              }
              downloadable.push({
                filename: rec.filename || 'lesson.bin',
                blob: new Blob([u8], { type: getMimeTypeForFileType(rec.file_type) })
              });
            });
          });
        });
      }, Promise.resolve()).then(function () {
        if (!downloadable.length) {
          showToast('No local file bytes cached for this batch yet — click "Link / Rescan Folder" or use "Windows Collector (.bat)".');
          return { downloaded: 0, missing: missingCount };
        }
        downloadable.forEach(function (item, idx) {
          setTimeout(function () {
            downloadBlobFile(item.filename, item.blob);
          }, idx * 180);
        });
        showToast(
          'Downloading ' + downloadable.length + ' individual file(s)' +
          (missingCount ? (' (' + missingCount + ' skipped — link folder to download all)') : '') + '.'
        );
        return { downloaded: downloadable.length, missing: missingCount };
      });
    }

    function getLiveBlobUrl(rec) {
      if (!rec || !rec.file_hash) return Promise.resolve('');
      var hash = rec.file_hash;
      if (activeBlobUrls[hash]) return Promise.resolve(activeBlobUrls[hash]);
      var expectedMime = getMimeTypeForFileType(rec.file_type);

      function clearStaleBinding() {
        delete liveFileMap[hash];
        delete liveHandleMap[hash];
        if (activeBlobUrls[hash]) {
          try { URL.revokeObjectURL(activeBlobUrls[hash]); } catch (_rErr) { /* ignore */ }
          delete activeBlobUrls[hash];
        }
      }

      function toCleanBlobUrl(fileObj) {
        if (!fileObj) return Promise.resolve('');
        if (typeof fileObj.arrayBuffer === 'function') {
          return fileObj.arrayBuffer().then(function (buf) {
            if (!buf || !buf.byteLength) return '';
            var mimeType = expectedMime || (fileObj && fileObj.type) || 'application/octet-stream';
            var cleanBlob = new Blob([buf], { type: mimeType });
            var url = URL.createObjectURL(cleanBlob);
            activeBlobUrls[hash] = url;
            return url;
          }).catch(function () {
            return '';
          });
        }
        if (typeof Blob !== 'undefined' && fileObj instanceof Blob && Number(fileObj.size) > 0) {
          var typedBlob = (expectedMime && fileObj.type !== expectedMime && typeof fileObj.slice === 'function')
            ? fileObj.slice(0, fileObj.size, expectedMime)
            : fileObj;
          var fallbackUrl = URL.createObjectURL(typedBlob);
          activeBlobUrls[hash] = fallbackUrl;
          return Promise.resolve(fallbackUrl);
        }
        return Promise.resolve('');
      }

      return getLiveFileObject(rec).then(function (fileObj) {
        return toCleanBlobUrl(fileObj).then(function (url) {
          if (url) return url;
          clearStaleBinding();
          if (cachedBlobHashes[hash]) {
            return dataStore.getFileBlob(hash).then(function (cachedObj) {
              return toCleanBlobUrl(cachedObj).then(function (cachedUrl) {
                if (!cachedUrl) delete cachedBlobHashes[hash];
                return cachedUrl;
              });
            }).catch(function () {
              delete cachedBlobHashes[hash];
              return '';
            });
          }
          return '';
        });
      }).catch(function () {
        clearStaleBinding();
        return '';
      });
    }

    function openRecordFile(rec) {
      if (!rec) return Promise.resolve();
      var hasLive = isFileDownloadable(rec.file_hash);
      var pageProtocol = typeof window !== 'undefined' && window.location ? window.location.protocol : '';
      var action = resolveOpenAction(rec, { hasLiveFile: hasLive, pageProtocol: pageProtocol });

      if (action.mode === 'live_blob') {
        return getLiveBlobUrl(rec).then(function (blobUrl) {
          if (!blobUrl) {
            var fallbackPath = rec.unc_path || rec.relative_path || rec.filename;
            var directFallbackUrl = (pageProtocol === 'file:') ? buildFileUrl(fallbackPath) : '';
            renderCards();
            if (directFallbackUrl) {
              var aDirect = document.createElement('a');
              aDirect.href = directFallbackUrl;
              aDirect.target = '_blank';
              document.body.appendChild(aDirect);
              aDirect.click();
              document.body.removeChild(aDirect);
              return;
            }
            copyText(fallbackPath, 'File handle expired or file unreadable — copied path to clipboard.');
            showOpenHelpBanner(fallbackPath);
            return;
          }
          if (rec.file_type === 'pdf') {
            var opened = null;
            try { opened = window.open(blobUrl, '_blank'); } catch (_e) { opened = null; }
            if (!opened) {
              var aPdf = document.createElement('a');
              aPdf.href = blobUrl;
              aPdf.target = '_blank';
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
          try { openedHttp = window.open(action.url, '_blank'); } catch (_e) { openedHttp = null; }
          if (openedHttp) {
            try { openedHttp.opener = null; } catch (_opErr) { /* ignore cross-origin opener lock */ }
            return Promise.resolve();
          }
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
      var hasLive = Boolean(rec && isFileDownloadable(rec.file_hash));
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

    function escapeRegexChars(str) {
      return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    function appendHighlightedText(parentEl, text, query) {
      var str = String(text || '');
      var parsed = parseSearchQuery(query);
      var terms = parsed.include
        .filter(function (t) { return t.length >= 1; })
        .sort(function (a, b) { return b.length - a.length; });
      if (!terms.length || !str) {
        parentEl.appendChild(document.createTextNode(str));
        return;
      }
      var re = new RegExp('(' + terms.map(escapeRegexChars).join('|') + ')', 'gi');
      var pos = 0;
      var match;
      var matchedAny = false;
      while ((match = re.exec(str)) !== null) {
        if (!match[0]) {
          re.lastIndex += 1;
          continue;
        }
        matchedAny = true;
        if (match.index > pos) {
          parentEl.appendChild(document.createTextNode(str.slice(pos, match.index)));
        }
        parentEl.appendChild(el('mark', 'll-mark ll-highlight', match[0]));
        pos = match.index + match[0].length;
      }
      if (!matchedAny) {
        parentEl.appendChild(document.createTextNode(str));
        return;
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

    function getAllDeletedHashesList() {
      var seen = {};
      var out = [];
      var isShared = Boolean(sharedFolderMeta && sharedFolderMeta.active);
      Object.keys(deletedArchive || {}).forEach(function (h) {
        if (!state[h] && !seen[h]) {
          seen[h] = true;
          out.push(h);
        }
      });
      if (isShared) {
        Object.keys(sharedDeletedTombstones || {}).forEach(function (h) {
          if (!state[h] && !seen[h]) {
            seen[h] = true;
            out.push(h);
          }
        });
      } else {
        Object.keys(deletedHashes || {}).forEach(function (h) {
          if (deletedHashes[h] && !state[h] && !seen[h]) {
            seen[h] = true;
            out.push(h);
          }
        });
        Object.keys((baseCatalog && baseCatalog.deleted_tombstones) || {}).forEach(function (h) {
          if (!state[h] && !seen[h]) {
            seen[h] = true;
            out.push(h);
          }
        });
      }
      return out;
    }

    function syncRestoreDeletedBtn() {
      var restoreBtn = document.getElementById('llRestoreDeletedBtn');
      if (!restoreBtn) return;
      var delCount = getAllDeletedHashesList().length;
      restoreBtn.hidden = delCount === 0;
      restoreBtn.textContent = 'Restore Deleted (' + delCount + ')';
    }

    function restoreDeletedRecord(fileHash, opts) {
      var cleanHash = String(fileHash || '').trim().toLowerCase();
      if (!cleanHash) return false;
      var isShared = Boolean(sharedFolderMeta && sharedFolderMeta.active);
      var archivedEnt = deletedArchive[cleanHash];
      var baseRec = isShared ? null : baseCatalog.records[cleanHash];
      var vaultRec = metadataVault[cleanHash];
      var baseTombRec = (!isShared && baseCatalog && baseCatalog.deleted_tombstones) ? baseCatalog.deleted_tombstones[cleanHash] : null;
      var tombRec = sharedDeletedTombstones[cleanHash] || baseTombRec;

      var candidate = null;
      if (archivedEnt && archivedEnt.record) {
        candidate = vaultRec ? mergePreservingMetadata(vaultRec, archivedEnt.record).record : archivedEnt.record;
      } else if (baseRec) {
        candidate = vaultRec ? mergePreservingMetadata(vaultRec, baseRec).record : baseRec;
      } else if (vaultRec) {
        candidate = vaultRec;
      } else if (tombRec) {
        candidate = {
          file_hash: cleanHash,
          relative_path: tombRec.relative_path || '',
          filename: tombRec.filename || '',
          title: tombRec.title || '',
          source_folder: tombRec.source_folder || '',
          status: 'needs_metadata'
        };
      }
      if (!candidate) return false;

      var nowDate = new Date();
      var nowIso = nowDate.toISOString();
      var restoredRec = normalizeRecord(Object.assign({}, candidate, {
        unc_path: candidate.relative_path ? buildUncPath(customUncBase, candidate.relative_path) : candidate.unc_path,
        updated_at: nowIso
      }), cleanHash);

      delete deletedHashes[cleanHash];
      delete deletedArchive[cleanHash];
      delete sharedDeletedTombstones[cleanHash];
      if (!isShared && baseCatalog && baseCatalog.deleted_tombstones) {
        delete baseCatalog.deleted_tombstones[cleanHash];
      }
      if (restoredRec.relative_path) {
        var rKey = normRelKey(restoredRec.relative_path);
        Object.keys(sharedDeletedTombstones).forEach(function (tk) {
          var t = sharedDeletedTombstones[tk];
          if (t && t.relative_path && normRelKey(t.relative_path) === rKey && !hasDistinctFolderOrigin(t, restoredRec)) {
            delete sharedDeletedTombstones[tk];
          }
        });
        if (!isShared && baseCatalog && baseCatalog.deleted_tombstones) {
          Object.keys(baseCatalog.deleted_tombstones).forEach(function (tk) {
            var t = baseCatalog.deleted_tombstones[tk];
            if (t && t.relative_path && normRelKey(t.relative_path) === rKey && !hasDistinctFolderOrigin(t, restoredRec)) {
              delete baseCatalog.deleted_tombstones[tk];
            }
          });
        }
      }

      state[cleanHash] = restoredRec;
      if (hasCuratedMetadata(restoredRec)) {
        recordMetadataSnapshot(restoredRec);
      }
      if (isShared) {
        sharedCatalogRecords[cleanHash] = restoredRec;
        sharedFolderMeta.recordCount = Object.keys(state).length;
        saveSharedFolderState();
      } else {
        if (siteApiActive || siteDataDirHandle) {
          baseCatalog.records[cleanHash] = restoredRec;
        }
        if (!baseRec || hasCuratedMetadata(restoredRec) || (archivedEnt && archivedEnt.record)) {
          localOverlay[cleanHash] = restoredRec;
        }
      }
      saveStoredDeleted();
      saveDeletedArchive();
      if (!isShared) saveStoredOverlay();

      if (!(opts && opts.deferSharedSync)) {
        if (!isShared && (siteApiActive || siteDataDirHandle)) {
          syncSiteBaseline({ action: 'restore', restored: [restoredRec] }, { syncedHashes: [cleanHash] });
        }
        if (isShared || activeDirHandle) {
          var stamp = nowIso.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
          var restoreJson = JSON.stringify(buildRestoreContributionPayload([restoredRec], nowDate), null, 2) + '\n';
          writeContributionToFolder('restore_' + stamp + '.json', restoreJson).then(function () {
            if (isShared && typeof syncWriteSharedCatalog === 'function') {
              return syncWriteSharedCatalog();
            }
          });
        }
      }
      return restoredRec;
    }

    function restoreAllDeletedRecords() {
      var targets = getAllDeletedHashesList();
      var restoredRecs = [];
      targets.forEach(function (h) {
        var r = restoreDeletedRecord(h, { deferSharedSync: true });
        if (r) restoredRecs.push(r);
      });
      var restored = restoredRecs.length;
      if (restored > 0) {
        var isShared = Boolean(sharedFolderMeta && sharedFolderMeta.active);
        renderCards();
        renderBackupModalUi();
        if (typeof syncSharedFolderBarUi === 'function') syncSharedFolderBarUi();
        if (!isShared && (siteApiActive || siteDataDirHandle)) {
          syncSiteBaseline(
            { action: 'restore', restored: restoredRecs },
            { syncedHashes: restoredRecs.map(function (item) { return item.file_hash; }) }
          );
        }
        if (isShared || activeDirHandle) {
          var nowDate = new Date();
          var stamp = nowDate.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
          var restoreJson = JSON.stringify(buildRestoreContributionPayload(restoredRecs, nowDate), null, 2) + '\n';
          writeContributionToFolder('restore_' + stamp + '.json', restoreJson).then(function () {
            if (isShared && typeof syncWriteSharedCatalog === 'function') {
              return syncWriteSharedCatalog();
            }
          });
        }
        showToast('Restored ' + restored + ' deleted lesson(s) with original metadata.');
      }
      return restored;
    }

    function renderBackupModalUi() {
      var summaryEl = document.getElementById('llBackupSummaryChip');
      var listEl = document.getElementById('llDeletedRecoveryList');
      var restoreAllBtn = document.getElementById('llBackupRestoreAllDeletedBtn');
      var allRecs = Object.keys(state).map(function (k) { return state[k]; });
      var verCount = allRecs.filter(function (r) { return r && r.status === 'verified'; }).length;
      var vaultCount = Object.keys(metadataVault).length;
      var delHashes = getAllDeletedHashesList();

      if (summaryEl) {
        summaryEl.textContent = allRecs.length + ' active (' + verCount + ' verified) · ' +
          vaultCount + ' in Safety Vault · ' + delHashes.length + ' deleted recoverable';
      }
      if (restoreAllBtn) {
        restoreAllBtn.disabled = delHashes.length === 0;
        restoreAllBtn.textContent = 'Restore All Deleted (' + delHashes.length + ')';
      }
      if (!listEl) return;
      listEl.replaceChildren();
      if (!delHashes.length) {
        listEl.appendChild(el('div', 'll-batch-files-empty', 'No deleted lessons waiting for recovery. Any deleted lesson automatically archives here with its original metadata intact.'));
        return;
      }

      delHashes.sort(function (a, b) {
        var ta = (deletedArchive[a] && deletedArchive[a].deleted_at) ||
          (sharedDeletedTombstones[a] && sharedDeletedTombstones[a].deleted_at) ||
          (baseCatalog && baseCatalog.deleted_tombstones && baseCatalog.deleted_tombstones[a] && baseCatalog.deleted_tombstones[a].deleted_at) || '';
        var tb = (deletedArchive[b] && deletedArchive[b].deleted_at) ||
          (sharedDeletedTombstones[b] && sharedDeletedTombstones[b].deleted_at) ||
          (baseCatalog && baseCatalog.deleted_tombstones && baseCatalog.deleted_tombstones[b] && baseCatalog.deleted_tombstones[b].deleted_at) || '';
        return tb.localeCompare(ta);
      });

      delHashes.forEach(function (h) {
        var ent = deletedArchive[h];
        var tomb = sharedDeletedTombstones[h] || (baseCatalog && baseCatalog.deleted_tombstones && baseCatalog.deleted_tombstones[h]);
        var rec = (ent && ent.record) || metadataVault[h] || baseCatalog.records[h] || tomb;
        if (!rec) return;
        var norm = normalizeRecord(rec, h);
        var row = el('div', 'll-deleted-row');
        var info = el('div', 'll-deleted-info');
        var titleRow = el('div', 'll-batch-file-name-row');
        titleRow.appendChild(el('strong', null, norm.title || norm.filename));
        titleRow.appendChild(el('span', 'll-status-chip ' + (norm.status === 'verified' ? 'is-verified' : 'is-needs'), norm.status === 'verified' ? 'Verified' : 'Needs Metadata'));
        if (norm.category) titleRow.appendChild(el('span', 'll-meta-chip', norm.category));
        info.appendChild(titleRow);

        var delDate = (ent && ent.deleted_at) || (tomb && tomb.deleted_at) || '';
        var subParts = [norm.filename || h.slice(0, 12)];
        if (delDate) subParts.push('Deleted ' + delDate.slice(0, 10));
        if (norm.key_takeaway) subParts.push('Takeaway: ' + norm.key_takeaway);
        var subLine = el('div', 'll-batch-file-path', subParts.join(' · '));
        info.appendChild(subLine);
        row.appendChild(info);

        var recBtn = el('button', 'saved-link-add ll-mini-btn', '↺ Restore');
        recBtn.type = 'button';
        recBtn.addEventListener('click', function () {
          if (restoreDeletedRecord(h)) {
            renderCards();
            renderBackupModalUi();
            if (typeof syncSharedFolderBarUi === 'function') syncSharedFolderBarUi();
            showToast('Restored "' + (norm.title || norm.filename) + '" with original metadata.');
          }
        });
        row.appendChild(recBtn);
        listEl.appendChild(row);
      });
    }

    function openBackupModal() {
      var modal = document.getElementById('llBackupModal');
      if (!modal) return;
      var stEl = document.getElementById('llBackupStatus');
      if (stEl) {
        stEl.textContent = '';
        stEl.classList.remove('is-error');
      }
      renderBackupModalUi();
      modal.hidden = false;
      var expBtn = document.getElementById('llBackupExportJsonBtn');
      if (expBtn) expBtn.focus();
    }

    function closeBackupModal() {
      var modal = document.getElementById('llBackupModal');
      if (modal) modal.hidden = true;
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

      var topBatchCount = document.getElementById('llTopBatchHubCount');
      if (topBatchCount) {
        topBatchCount.textContent = String(needs);
      }

      var meta = document.getElementById('llCatalogMeta');
      if (meta) {
        var gen = (sharedFolderMeta && sharedFolderMeta.active)
          ? ('Shared Folder "' + (sharedFolderMeta.folderName || 'Team Share') + '"' + (sharedFolderMeta.lastSyncedAt ? (' · Synced ' + sharedFolderMeta.lastSyncedAt.slice(0, 10)) : ''))
          : (baseCatalog.generated_at ? ('Indexed ' + baseCatalog.generated_at.slice(0, 10)) : 'Live local catalog');
        meta.textContent = all.length + ' lessons indexed (' + verified + ' verified, ' + needs + ' needs metadata) · ' + gen + ' · Base UNC: ' + customUncBase;
      }

      var statusFilterVal = document.getElementById('llStatusFilter').value || 'all';
      Array.prototype.forEach.call(document.querySelectorAll('.ll-status-pill'), function (btn) {
        btn.classList.toggle('is-active', btn.getAttribute('data-status-pill') === statusFilterVal);
      });
      syncRestoreDeletedBtn();
    }

    function openDeleteConfirmModal(hashOrHashes) {
      var rawList = Array.isArray(hashOrHashes) ? hashOrHashes : [hashOrHashes];
      var seen = {};
      var validHashes = [];
      rawList.forEach(function (h) {
        var norm = String(h || '').trim().toLowerCase();
        if (norm && !seen[norm] && state[norm]) {
          seen[norm] = true;
          validHashes.push(norm);
        }
      });
      var modal = document.getElementById('llDeleteConfirmModal');
      if (!validHashes.length || !modal) return;
      pendingDeleteHashes = validHashes;
      pendingDeleteHash = validHashes[0];
      var descEl = document.getElementById('llDeleteConfirmDesc');
      if (descEl) {
        if (validHashes.length === 1) {
          var singleRec = state[validHashes[0]];
          descEl.textContent = 'Are you sure you want to delete "' + (singleRec.title || singleRec.filename) + '" (' + (singleRec.filename || validHashes[0].slice(0, 12)) + ') from the catalog?';
        } else {
          descEl.textContent = 'Are you sure you want to delete ' + validHashes.length + ' selected lessons from the catalog?';
        }
      }
      var metaEl = document.getElementById('llDeleteConfirmMeta');
      if (metaEl) {
        metaEl.textContent = 'Original metadata is automatically preserved in the Safety Vault — restore anytime under Backup / Restore or if the file is re-uploaded.';
      }
      modal.hidden = false;
      var cancelBtn = document.getElementById('llCancelDeleteBtn');
      if (cancelBtn) cancelBtn.focus();
    }

    function closeDeleteConfirmModal() {
      var modal = document.getElementById('llDeleteConfirmModal');
      if (modal) modal.hidden = true;
      pendingDeleteHash = '';
      pendingDeleteHashes = [];
    }

    function executeConfirmedDelete() {
      var hashes = (pendingDeleteHashes && pendingDeleteHashes.length)
        ? pendingDeleteHashes.slice()
        : (pendingDeleteHash ? [pendingDeleteHash] : []);
      var deletedCount = 0;
      var lastTitle = '';
      var anyBaseDeleted = false;
      var pinnedChanged = false;
      var isShared = Boolean(sharedFolderMeta && sharedFolderMeta.active);
      var nowDate = new Date();
      var nowIso = nowDate.toISOString();
      var deletedRecs = [];

      hashes.forEach(function (hash) {
        var rec = state[hash];
        if (!rec) return;
        deletedCount += 1;
        lastTitle = rec.title || rec.filename;
        var isBase = !isShared && Boolean(baseCatalog.records[hash]);
        var snapshot = normalizeRecord(rec, hash);
        deletedRecs.push(snapshot);
        if (hasCuratedMetadata(snapshot)) {
          recordMetadataSnapshot(snapshot);
        }
        deletedArchive[hash] = {
          record: snapshot,
          deleted_at: nowIso,
          is_base: isBase
        };

        var delRes = applyRecordDeletion(state, deletedHashes, hash, isBase);
        state = delRes.nextRecords;
        deletedHashes = delRes.nextDeleted;
        if (isBase) anyBaseDeleted = true;
        delete localOverlay[hash];
        if (isShared) {
          delete sharedCatalogRecords[hash];
          sharedDeletedTombstones[hash] = {
            file_hash: hash,
            relative_path: snapshot.relative_path || '',
            filename: snapshot.filename || '',
            title: snapshot.title || snapshot.filename || '',
            source_folder: snapshot.source_folder || '',
            deleted_at: nowIso
          };
        } else if (siteApiActive || siteDataDirHandle) {
          delete baseCatalog.records[hash];
          if (!baseCatalog.deleted_tombstones) baseCatalog.deleted_tombstones = {};
          baseCatalog.deleted_tombstones[hash] = {
            file_hash: hash,
            relative_path: snapshot.relative_path || '',
            filename: snapshot.filename || '',
            title: snapshot.title || snapshot.filename || '',
            source_folder: snapshot.source_folder || '',
            deleted_at: nowIso
          };
        }
        if (selectedBulkHashes[hash]) delete selectedBulkHashes[hash];
        if (pinnedHashes[hash]) {
          delete pinnedHashes[hash];
          pinnedChanged = true;
        }

        if (activeBlobUrls[hash]) {
          try { URL.revokeObjectURL(activeBlobUrls[hash]); } catch (_e) { /* ignore */ }
          delete activeBlobUrls[hash];
        }
        delete liveFileMap[hash];
        delete liveHandleMap[hash];
        delete cachedBlobHashes[hash];
        dataStore.deleteFileBlob(hash);
      });

      if (!deletedCount) {
        closeDeleteConfirmModal();
        return;
      }

      saveDeletedArchive();
      if (anyBaseDeleted) saveStoredDeleted();
      if (pinnedChanged) saveStoredPinned();
      if (isShared) {
        sharedFolderMeta.recordCount = Object.keys(state).length;
        saveSharedFolderState();
        if (typeof syncSharedFolderBarUi === 'function') syncSharedFolderBarUi();
      } else {
        saveStoredOverlay();
        if ((siteApiActive || siteDataDirHandle) && typeof syncSharedFolderBarUi === 'function') {
          syncSharedFolderBarUi();
        }
      }

      var shouldClosePreview = hashes.indexOf(activePreviewHash) !== -1;
      var shouldCloseEditor = hashes.indexOf(activeEditingHash) !== -1;
      closeDeleteConfirmModal();
      if (shouldClosePreview) closePreviewModal();
      if (shouldCloseEditor) closeEditorModal();

      renderCards();
      var bkModal = document.getElementById('llBackupModal');
      if (bkModal && !bkModal.hidden) renderBackupModalUi();

      if (isShared && activeDirHandle) {
        var delStamp = nowIso.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
        var delJson = JSON.stringify(buildDeleteContributionPayload(deletedRecs, nowDate), null, 2) + '\n';
        writeContributionToFolder('delete_' + delStamp + '.json', delJson).then(function () {
          if (typeof syncWriteSharedCatalog === 'function') {
            return syncWriteSharedCatalog();
          }
        });
      } else if (!isShared && (siteApiActive || siteDataDirHandle)) {
        syncSiteBaseline({
          action: 'delete',
          deleted: deletedRecs,
          deleted_at: nowIso
        }, { syncedHashes: hashes });
      }

      showToast(
        deletedCount === 1
          ? ('Deleted "' + lastTitle + '" (metadata saved in Backup / Restore vault).')
          : ('Deleted ' + deletedCount + ' selected lessons (metadata saved in Backup / Restore vault).')
      );
    }

    function renderTopicExplorer() {
      var facets = cachedTopicFacets || buildTopicFacetSummary(state);
      cachedTopicFacets = facets;
      var catVal = (document.getElementById('llCategoryFilter') && document.getElementById('llCategoryFilter').value) || 'all';
      var progVal = (document.getElementById('llProgramFilter') && document.getElementById('llProgramFilter').value) || 'all';
      var tagVal = (document.getElementById('llTagFilter') && document.getElementById('llTagFilter').value) || 'all';
      var typeVal = (document.getElementById('llTypeFilter') && document.getElementById('llTypeFilter').value) || 'all';
      var statusVal = (document.getElementById('llStatusFilter') && document.getElementById('llStatusFilter').value) || 'all';
      var sevEl = document.getElementById('llSeverityFilter');
      var sevVal = (sevEl && sevEl.value) || 'all';
      var phaseEl = document.getElementById('llPhaseFilter');
      var phaseVal = (phaseEl && phaseEl.value) || 'all';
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
          visibleCardsLimit = CARDS_PAGE_SIZE;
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
            visibleCardsLimit = CARDS_PAGE_SIZE;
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
              visibleCardsLimit = CARDS_PAGE_SIZE;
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
        if (sevVal !== 'all' && sevEl) {
          activeList.push({
            label: 'Severity: ' + sevVal.toUpperCase(),
            clear: function () { sevEl.value = 'all'; }
          });
        }
        if (phaseVal !== 'all' && phaseEl) {
          activeList.push({
            label: 'Phase: ' + phaseVal,
            clear: function () { phaseEl.value = 'all'; }
          });
        }
        if (pinnedOnlyMode) {
          activeList.push({
            label: '★ Shortlist Only',
            clear: function () {
              pinnedOnlyMode = false;
              syncPinnedUi();
            }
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
              visibleCardsLimit = CARDS_PAGE_SIZE;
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

    function createCardPinButton(rec) {
      var isPinned = Boolean(pinnedHashes[rec.file_hash]);
      var pinBtn = el('button', 'll-pin-btn' + (isPinned ? ' is-pinned' : ''), isPinned ? '★' : '☆');
      pinBtn.type = 'button';
      pinBtn.title = isPinned ? 'Remove from PDR/CDR shortlist' : 'Shortlist / Pin for PDR/CDR review';
      pinBtn.setAttribute('aria-pressed', isPinned ? 'true' : 'false');
      pinBtn.setAttribute('aria-label', (isPinned ? 'Unpin ' : 'Pin ') + (rec.title || rec.filename));
      pinBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        togglePinHash(rec.file_hash);
      });
      return pinBtn;
    }

    function createCardBulkCheckbox(rec) {
      if (!bulkSelectMode) return null;
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.className = 'll-bulk-card-cb';
      cb.checked = Boolean(selectedBulkHashes[rec.file_hash]);
      cb.title = 'Select lesson for bulk action';
      cb.setAttribute('aria-label', 'Select ' + (rec.title || rec.filename));
      cb.addEventListener('click', function (e) {
        e.stopPropagation();
      });
      cb.addEventListener('change', function () {
        if (cb.checked) selectedBulkHashes[rec.file_hash] = true;
        else delete selectedBulkHashes[rec.file_hash];
        syncBulkBarUi();
      });
      return cb;
    }

    function buildLessonCardElement(rec, query, isCompact) {
      if (isCompact) {
        var rowCard = el('article', 'll-card ll-card-compact' + (rec.status === 'needs_metadata' ? ' is-needs-metadata' : ''));
        rowCard.setAttribute('data-file-hash', rec.file_hash);

        var leftCol = el('div', 'll-compact-main');
        var topLine = el('div', 'll-compact-title-row');
        var compactCb = createCardBulkCheckbox(rec);
        if (compactCb) topLine.appendChild(compactCb);
        topLine.appendChild(createCardPinButton(rec));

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
              visibleCardsLimit = CARDS_PAGE_SIZE;
              renderCards();
            }
          });
          topLine.appendChild(compactCatBtn);
        }
        if (rec.severity) {
          topLine.appendChild(el('span', 'll-badge ll-sev-badge is-' + rec.severity, rec.severity.toUpperCase()));
        }
        if (rec.lifecycle_phase) {
          topLine.appendChild(el('span', 'll-badge ll-phase-badge', rec.lifecycle_phase));
        }
        topLine.appendChild(el('span', 'll-badge ll-badge-type', (rec.file_type || 'file').toUpperCase()));

        var cTitleBtn = el('button', 'll-card-title-btn ll-compact-title-btn');
        cTitleBtn.type = 'button';
        appendHighlightedText(cTitleBtn, rec.title, query);
        cTitleBtn.addEventListener('click', function () {
          openPreviewModal(rec.file_hash);
        });
        topLine.appendChild(cTitleBtn);
        leftCol.appendChild(topLine);

        var summaryLine = [rec.program_or_system, rec.topic_or_component, rec.key_takeaway || rec.filename].filter(Boolean).join(' · ');
        var cSumEl = el('div', 'll-compact-summary');
        appendHighlightedText(cSumEl, summaryLine, query);
        leftCol.appendChild(cSumEl);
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
      var fullCb = createCardBulkCheckbox(rec);
      if (fullCb) badges.appendChild(fullCb);
      if (rec.category) {
        var catBtn = el('button', 'll-badge ll-badge-cat ll-badge-clickable', rec.category);
        catBtn.type = 'button';
        catBtn.title = 'Filter by category: ' + rec.category;
        catBtn.addEventListener('click', function () {
          var cf = document.getElementById('llCategoryFilter');
          if (cf) {
            cf.value = cf.value === rec.category ? 'all' : rec.category;
            visibleCardsLimit = CARDS_PAGE_SIZE;
            renderCards();
          }
        });
        badges.appendChild(catBtn);
      }
      if (rec.severity) {
        badges.appendChild(el('span', 'll-badge ll-sev-badge is-' + rec.severity, rec.severity.toUpperCase()));
      }
      if (rec.lifecycle_phase) {
        badges.appendChild(el('span', 'll-badge ll-phase-badge', rec.lifecycle_phase));
      }
      badges.appendChild(el('span', 'll-badge ll-badge-type', (rec.file_type || 'file').toUpperCase()));
      top.appendChild(badges);

      var topRight = el('div', 'll-card-top-right');
      topRight.appendChild(createCardPinButton(rec));
      var stBadge = el(
        'span',
        'll-badge ll-badge-status ' + (rec.status === 'verified' ? 'is-verified' : 'is-needs'),
        rec.status === 'verified' ? '✓ Verified' : '⚠ Needs Metadata'
      );
      topRight.appendChild(stBadge);
      top.appendChild(topRight);
      card.appendChild(top);

      if (rec.thumbnail_data && String(rec.thumbnail_data).indexOf('data:image/') === 0) {
        var thumbImg = document.createElement('img');
        thumbImg.className = 'll-card-thumb';
        thumbImg.loading = 'lazy';
        thumbImg.alt = (rec.title || rec.filename || 'Document') + ' slide thumbnail';
        thumbImg.src = rec.thumbnail_data;
        thumbImg.addEventListener('click', function () {
          openPreviewModal(rec.file_hash);
        });
        card.appendChild(thumbImg);
      }

      var titleHeading = el('h3', 'll-card-title');
      var titleBtn = el('button', 'll-card-title-btn');
      titleBtn.type = 'button';
      titleBtn.title = 'Preview slides / document & lesson details';
      appendHighlightedText(titleBtn, rec.title, query);
      titleBtn.addEventListener('click', function () {
        openPreviewModal(rec.file_hash);
      });
      titleHeading.appendChild(titleBtn);
      card.appendChild(titleHeading);

      var subParts = [];
      if (rec.program_or_system) subParts.push('Program: ' + rec.program_or_system);
      if (rec.topic_or_component) subParts.push('Topic: ' + rec.topic_or_component);
      if (rec.incident_date) subParts.push('Date: ' + rec.incident_date);
      if (rec.extracted_text && rec.extracted_text.length) subParts.push(rec.extracted_text.length + ' slide/pages');
      if (subParts.length) {
        card.appendChild(el('div', 'll-card-sub', subParts.join(' · ')));
      }

      if (rec.key_takeaway) {
        var pTakeCard = el('p', 'll-card-takeaway');
        pTakeCard.appendChild(document.createTextNode('Takeaway: '));
        appendHighlightedText(pTakeCard, rec.key_takeaway, query);
        card.appendChild(pTakeCard);
      } else if (rec.status === 'needs_metadata') {
        card.appendChild(el('p', 'll-card-takeaway', 'Metadata pending — click Edit / Add Metadata or use Copy Prompt for AI to populate takeaway and tags.'));
      }

      if (rec.root_cause) {
        var pRootCard = el('p', 'll-card-root');
        pRootCard.appendChild(document.createTextNode('Root Cause: '));
        appendHighlightedText(pRootCard, rec.root_cause, query);
        card.appendChild(pRootCard);
      }

      if (rec.review_check) {
        var chkBox = el('div', 'll-review-check-box');
        chkBox.appendChild(el('strong', null, 'Review Check: '));
        appendHighlightedText(chkBox, rec.review_check, query);
        card.appendChild(chkBox);
      }

      var snippet = query ? findTextSnippet(rec, query) : null;
      if (snippet) {
        var snipEl = el('div', 'll-card-snippet');
        snipEl.appendChild(document.createTextNode('Match on slide/page ' + snippet.slide_or_page + ': "'));
        appendHighlightedText(snipEl, snippet.excerpt, query);
        snipEl.appendChild(document.createTextNode('"'));
        card.appendChild(snipEl);
      }

      var cardSpecs = extractSpecReferences(rec).slice(0, 4);
      if (cardSpecs.length) {
        var specsRow = el('div', 'll-specs-row');
        cardSpecs.forEach(function (sp) {
          var aSpec = document.createElement('a');
          aSpec.className = 'll-spec-link';
          aSpec.href = buildSpecFinderUrl(sp);
          aSpec.target = '_blank';
          aSpec.rel = 'noopener noreferrer';
          aSpec.textContent = sp + ' ↗';
          aSpec.title = 'Open ' + sp + ' in DLA MilSpec Finder';
          specsRow.appendChild(aSpec);
        });
        card.appendChild(specsRow);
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
              visibleCardsLimit = CARDS_PAGE_SIZE;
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

    var lastSyncedUrlTarget = '';

    function getCurrentUrlState() {
      var searchIn = document.getElementById('llSearchInput');
      var catEl = document.getElementById('llCategoryFilter');
      var progEl = document.getElementById('llProgramFilter');
      var typeEl = document.getElementById('llTypeFilter');
      var tagEl = document.getElementById('llTagFilter');
      var stEl = document.getElementById('llStatusFilter');
      var sevEl = document.getElementById('llSeverityFilter');
      var phaseEl = document.getElementById('llPhaseFilter');
      var sortEl = document.getElementById('llSortSelect');
      return {
        q: (searchIn && searchIn.value.trim()) || '',
        cat: (catEl && catEl.value) || 'all',
        prog: (progEl && progEl.value) || 'all',
        topic: activeTopicFilter || 'all',
        type: (typeEl && typeEl.value) || 'all',
        tag: (tagEl && tagEl.value) || 'all',
        status: (stEl && stEl.value) || 'all',
        sev: (sevEl && sevEl.value) || 'all',
        phase: (phaseEl && phaseEl.value) || 'all',
        view: activeViewMode || 'cards',
        sort: (sortEl && sortEl.value) || 'needs_first',
        pinned: typeof pinnedOnlyMode !== 'undefined' ? Boolean(pinnedOnlyMode) : false,
        lesson: activePreviewHash || ''
      };
    }

    function syncUrlFromState() {
      if (!urlSyncInitialized || typeof window === 'undefined' || !window.location) return;
      var qs = serializeLessonsUrlState(getCurrentUrlState());
      var isFileProto = window.location.protocol === 'file:';
      var basePath = window.location.pathname || '';
      var nextTarget = isFileProto
        ? (qs ? ('#' + qs.slice(1)) : basePath)
        : (basePath + qs);
      if (nextTarget === lastSyncedUrlTarget) return;
      lastSyncedUrlTarget = nextTarget;
      if (window.history && typeof window.history.replaceState === 'function') {
        try {
          window.history.replaceState(null, '', nextTarget);
        } catch (_e) { /* ignore file:// history restrictions */ }
      }
    }

    function buildLessonShareUrl(fileHash) {
      var h = String(fileHash || '').trim();
      var base = '';
      if (typeof window !== 'undefined' && window.location) {
        var href = String(window.location.href || '');
        var cutIdx = href.search(/[?#]/);
        base = cutIdx !== -1 ? href.slice(0, cutIdx) : href;
      }
      var qs = h ? serializeLessonsUrlState({ lesson: h }) : '';
      if (typeof window !== 'undefined' && window.location && window.location.protocol === 'file:') {
        return base + (qs ? ('#' + qs.slice(1)) : '');
      }
      return base + qs;
    }

    function setSelectIfValid(selId, val, fallback) {
      var sel = document.getElementById(selId);
      if (!sel) return;
      var target = String(val || fallback || 'all');
      var hasOpt = Array.prototype.some.call(sel.options || [], function (opt) { return opt.value === target; });
      sel.value = hasOpt ? target : (fallback || 'all');
    }

    function applyUrlState(parsed, opts) {
      var p = parsed || {};
      var searchIn = document.getElementById('llSearchInput');
      if (searchIn) searchIn.value = p.q || '';
      setSelectIfValid('llCategoryFilter', p.cat, 'all');
      setSelectIfValid('llProgramFilter', p.prog, 'all');
      activeTopicFilter = p.topic || 'all';
      setSelectIfValid('llTypeFilter', p.type, 'all');
      setSelectIfValid('llTagFilter', p.tag, 'all');
      setSelectIfValid('llStatusFilter', p.status, 'all');
      setSelectIfValid('llSeverityFilter', p.sev, 'all');
      setSelectIfValid('llPhaseFilter', p.phase, 'all');
      var validViews = { cards: true, by_category: true, by_program: true, compact: true };
      activeViewMode = validViews[p.view] ? p.view : 'cards';
      setSelectIfValid('llSortSelect', p.sort, 'needs_first');
      userChangedSort = Boolean(p.sort && p.sort !== 'needs_first');
      pinnedOnlyMode = Boolean(p.pinned);
      syncPinnedUi();
      visibleCardsLimit = CARDS_PAGE_SIZE;
      if (p.lesson) {
        if (state[p.lesson]) {
          pendingUrlLessonHash = '';
          openPreviewModal(p.lesson, { skipUrlSync: Boolean(opts && opts.skipUrlSync) });
        } else {
          pendingUrlLessonHash = p.lesson;
        }
      } else if (opts && opts.closeMissingPreview && activePreviewHash) {
        closePreviewModal({ skipUrlSync: true });
      }
    }

    function renderCards(renderOpts) {
      var grid = document.getElementById('llCardsGrid');
      var empty = document.getElementById('llEmptyState');
      var countEl = document.getElementById('llResultCount');
      var loadMoreWrap = document.getElementById('llLoadMoreWrap');
      var loadMoreBtn = document.getElementById('llLoadMoreBtn');
      var showAllBtn = document.getElementById('llShowAllBtn');
      if (!grid) return;

      if (catalogVersion !== lastSyncedVersion) {
        syncFilterOptions();
        syncStatsAndQueue();
        lastSyncedVersion = catalogVersion;
      }
      syncPinnedUi();
      syncBulkBarUi();

      var statusFilterVal = (document.getElementById('llStatusFilter') && document.getElementById('llStatusFilter').value) || 'all';
      Array.prototype.forEach.call(document.querySelectorAll('.ll-status-pill'), function (btn) {
        btn.classList.toggle('is-active', btn.getAttribute('data-status-pill') === statusFilterVal);
      });

      renderTopicExplorer();

      Array.prototype.forEach.call(document.querySelectorAll('.ll-view-btn'), function (vBtn) {
        var mode = vBtn.getAttribute('data-view-mode') || 'cards';
        var active = mode === activeViewMode;
        vBtn.classList.toggle('is-active', active);
        vBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });

      var query = (document.getElementById('llSearchInput').value || '').trim();
      var sortEl = document.getElementById('llSortSelect');
      var rawSort = (sortEl && sortEl.value) || 'needs_first';
      var effectiveSort = (query && rawSort === 'needs_first' && !userChangedSort) ? 'relevance' : rawSort;
      var sevEl = document.getElementById('llSeverityFilter');
      var phaseEl = document.getElementById('llPhaseFilter');
      var filters = {
        query: query,
        category: document.getElementById('llCategoryFilter').value || 'all',
        program: document.getElementById('llProgramFilter').value || 'all',
        topic: activeTopicFilter || 'all',
        fileType: document.getElementById('llTypeFilter').value || 'all',
        tag: document.getElementById('llTagFilter').value || 'all',
        status: statusFilterVal,
        severity: (sevEl && sevEl.value) || 'all',
        phase: (phaseEl && phaseEl.value) || 'all',
        pinnedOnly: pinnedOnlyMode,
        pinnedMap: pinnedHashes,
        haystackCache: searchIndexCache,
        sortBy: effectiveSort
      };

      var matches = filterLessons(state, filters);
      lastFilteredMatches = matches;
      var totalCount = Object.keys(state).length;
      var shownMatches = matches.length > visibleCardsLimit ? matches.slice(0, visibleCardsLimit) : matches;

      if (countEl) {
        countEl.textContent = shownMatches.length < matches.length
          ? ('Showing ' + shownMatches.length + ' of ' + matches.length + ' matching (' + totalCount + ' total lessons)')
          : ('Showing ' + matches.length + ' of ' + totalCount + ' lessons');
      }

      if (loadMoreWrap) {
        var remaining = Math.max(0, matches.length - shownMatches.length);
        loadMoreWrap.hidden = remaining === 0;
        if (remaining > 0) {
          var nextChunk = Math.min(CARDS_PAGE_SIZE, remaining);
          if (loadMoreBtn) loadMoreBtn.textContent = 'Load ' + nextChunk + ' More (' + remaining + ' remaining)';
          if (showAllBtn) showAllBtn.textContent = 'Show All (' + matches.length + ')';
        }
      }

      var isGrouped = activeViewMode === 'by_category' || activeViewMode === 'by_program';
      var isCompact = activeViewMode === 'compact';
      grid.classList.toggle('is-grouped', isGrouped);
      grid.classList.toggle('is-compact', isCompact);

      grid.replaceChildren();
      if (empty) empty.hidden = matches.length > 0;
      if (!renderOpts || !renderOpts.skipUrlSync) {
        syncUrlFromState();
      }
      if (!shownMatches.length) return;

      var frag = document.createDocumentFragment();
      if (isGrouped) {
        var groupsMap = {};
        shownMatches.forEach(function (rec) {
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
        shownMatches.forEach(function (rec) {
          frag.appendChild(buildLessonCardElement(rec, query, isCompact));
        });
      }
      grid.appendChild(frag);
    }

    function renderPreviewSlides(rec, activeQuery) {
      var slideNav = document.getElementById('llPreviewSlideNav');
      var slidesHost = document.getElementById('llPreviewSlidesHost');
      var pages = (rec && Array.isArray(rec.extracted_text)) ? rec.extracted_text : [];
      if (!slidesHost) return;

      if (!pages.length) {
        if (slideNav) {
          slideNav.hidden = true;
          slideNav.replaceChildren();
        }
        slidesHost.replaceChildren();
        return;
      }

      if (previewSlideIndex < 0) previewSlideIndex = 0;
      if (previewSlideIndex >= pages.length) previewSlideIndex = pages.length - 1;

      var includeTerms = parseSearchQuery(activeQuery || '').include;
      var hitSet = {};
      if (includeTerms.length) {
        pages.forEach(function (pg, idx) {
          var lower = String((pg && pg.text) || '').toLowerCase();
          var anyHit = includeTerms.some(function (t) { return lower.indexOf(t) !== -1; });
          if (anyHit) hitSet[idx] = true;
        });
      }

      if (slideNav) {
        slideNav.replaceChildren();
        if (pages.length <= 1) {
          slideNav.hidden = true;
        } else {
          slideNav.hidden = false;
          var ctrlRow = el('div', 'll-slide-nav-controls');
          var modeGroup = el('div', 'll-slide-mode-group');
          var allBtn = el('button', 'export-button ll-mini-btn ll-slide-nav-btn' + (previewSlideMode === 'all' ? ' is-active' : ''), 'All Slides');
          allBtn.type = 'button';
          allBtn.addEventListener('click', function () {
            previewSlideMode = 'all';
            renderPreviewSlides(rec, activeQuery);
          });
          var singleBtn = el('button', 'export-button ll-mini-btn ll-slide-nav-btn' + (previewSlideMode === 'single' ? ' is-active' : ''), 'Single Slide');
          singleBtn.type = 'button';
          singleBtn.addEventListener('click', function () {
            previewSlideMode = 'single';
            renderPreviewSlides(rec, activeQuery);
          });
          modeGroup.appendChild(allBtn);
          modeGroup.appendChild(singleBtn);
          ctrlRow.appendChild(modeGroup);

          if (previewSlideMode === 'single') {
            var stepGroup = el('div', 'll-slide-step-group');
            var prevBtn = el('button', 'export-button ll-mini-btn ll-slide-nav-btn', '← Prev');
            prevBtn.type = 'button';
            prevBtn.disabled = previewSlideIndex <= 0;
            prevBtn.addEventListener('click', function () {
              if (previewSlideIndex > 0) {
                previewSlideIndex -= 1;
                renderPreviewSlides(rec, activeQuery);
              }
            });
            var posLbl = el('span', 'll-slide-pos-label', 'Slide ' + (previewSlideIndex + 1) + ' / ' + pages.length);
            var nextBtn = el('button', 'export-button ll-mini-btn ll-slide-nav-btn', 'Next →');
            nextBtn.type = 'button';
            nextBtn.disabled = previewSlideIndex >= pages.length - 1;
            nextBtn.addEventListener('click', function () {
              if (previewSlideIndex < pages.length - 1) {
                previewSlideIndex += 1;
                renderPreviewSlides(rec, activeQuery);
              }
            });
            stepGroup.appendChild(prevBtn);
            stepGroup.appendChild(posLbl);
            stepGroup.appendChild(nextBtn);
            ctrlRow.appendChild(stepGroup);
          }
          slideNav.appendChild(ctrlRow);

          var chipsWrap = el('div', 'll-slide-chips');
          pages.forEach(function (pg, idx) {
            var chipCls = 'll-slide-chip' + (idx === previewSlideIndex ? ' is-active' : '') + (hitSet[idx] ? ' has-hit' : '');
            var cBtn = el('button', chipCls, 'Slide ' + pg.slide_or_page);
            cBtn.type = 'button';
            cBtn.title = hitSet[idx] ? 'Search term match on Slide/Page ' + pg.slide_or_page : 'Jump to Slide/Page ' + pg.slide_or_page;
            cBtn.addEventListener('click', function () {
              previewSlideIndex = idx;
              if (previewSlideMode === 'single') {
                renderPreviewSlides(rec, activeQuery);
              } else {
                Array.prototype.forEach.call(chipsWrap.querySelectorAll('.ll-slide-chip'), function (other, oIdx) {
                  other.classList.toggle('is-active', oIdx === idx);
                });
                var targetPageEl = document.getElementById('llPreviewSlide-' + idx);
                if (targetPageEl && typeof targetPageEl.scrollIntoView === 'function') {
                  targetPageEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
              }
            });
            chipsWrap.appendChild(cBtn);
          });
          slideNav.appendChild(chipsWrap);
        }
      }

      slidesHost.replaceChildren();
      var subset = previewSlideMode === 'single'
        ? [{ pg: pages[previewSlideIndex], idx: previewSlideIndex }]
        : pages.map(function (pg, idx) { return { pg: pg, idx: idx }; });
      subset.forEach(function (itemObj) {
        var pg = itemObj.pg;
        var item = el('div', 'll-extract-page');
        item.id = 'llPreviewSlide-' + itemObj.idx;
        var headingTxt = 'Slide / Page ' + pg.slide_or_page + (hitSet[itemObj.idx] ? ' ★ Search match' : '');
        item.appendChild(el('strong', null, headingTxt));
        appendHighlightedText(item, pg.text || '', activeQuery);
        slidesHost.appendChild(item);
      });
    }

    // Document / Slide Preview Modal
    function openPreviewModal(fileHash, previewOpts) {
      var rec = state[fileHash];
      var modal = document.getElementById('llPreviewModal');
      if (!rec || !modal) return;
      activePreviewHash = fileHash;
      previewSlideMode = 'all';
      previewSlideIndex = 0;
      if (!previewOpts || !previewOpts.skipUrlSync) {
        syncUrlFromState();
      }

      document.getElementById('llPreviewTitle').textContent = rec.title || rec.filename;
      var metaParts = [(rec.file_type || 'FILE').toUpperCase()];
      if (rec.severity) metaParts.push(rec.severity.toUpperCase());
      if (rec.lifecycle_phase) metaParts.push(rec.lifecycle_phase);
      if (rec.incident_date) metaParts.push(rec.incident_date);
      if (rec.extracted_text && rec.extracted_text.length) {
        metaParts.push(rec.extracted_text.length + ' slide/pages');
      }
      if (rec.program_or_system) metaParts.push(rec.program_or_system);
      if (rec.category) metaParts.push(rec.category);
      document.getElementById('llPreviewMeta').textContent = metaParts.join(' · ');

      var previewPinBtn = document.getElementById('llPreviewPinBtn');
      if (previewPinBtn) {
        var isPinned = Boolean(pinnedHashes[fileHash]);
        previewPinBtn.textContent = isPinned ? '★ Pinned' : '☆ Pin';
        previewPinBtn.setAttribute('aria-pressed', isPinned ? 'true' : 'false');
        previewPinBtn.classList.toggle('is-active', isPinned);
      }

      var ft = String(rec.file_type || '').toLowerCase();
      var canExtractNow = isFileDownloadable(fileHash) &&
        (ft === 'pptx' || ft === 'docx' || ft === 'pdf') &&
        (!rec.extracted_text || !rec.extracted_text.length);
      var previewExtractBtn = document.getElementById('llPreviewExtractNowBtn');
      if (previewExtractBtn) previewExtractBtn.hidden = !canExtractNow;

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
      var previewSpecs = extractSpecReferences(rec);
      var hasThumb = Boolean(rec.thumbnail_data && String(rec.thumbnail_data).indexOf('data:image/') === 0);
      var hasSummaryRows = Boolean(
        rec.key_takeaway || rec.root_cause || rec.ai_summary || rec.review_check ||
        rec.incident_date || previewSpecs.length || hasThumb
      );
      sumBox.hidden = !hasSummaryRows;
      if (hasThumb) {
        var pThumb = document.createElement('img');
        pThumb.className = 'll-preview-thumb';
        pThumb.src = rec.thumbnail_data;
        pThumb.alt = (rec.title || rec.filename || 'Presentation') + ' cover thumbnail';
        sumBox.appendChild(pThumb);
      }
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
      if (rec.review_check) {
        var pCheck = el('p');
        pCheck.appendChild(el('strong', null, 'Review Check: '));
        pCheck.appendChild(document.createTextNode(rec.review_check));
        sumBox.appendChild(pCheck);
      }
      if (rec.ai_summary) {
        var pSum = el('p');
        pSum.appendChild(el('strong', null, 'Summary: '));
        pSum.appendChild(document.createTextNode(rec.ai_summary));
        sumBox.appendChild(pSum);
      }
      if (rec.incident_date) {
        var pDate = el('p');
        pDate.appendChild(el('strong', null, 'Incident Date: '));
        pDate.appendChild(document.createTextNode(rec.incident_date));
        sumBox.appendChild(pDate);
      }
      if (previewSpecs.length) {
        var specBar = el('div', 'll-specs-row');
        previewSpecs.forEach(function (sp) {
          var spLink = document.createElement('a');
          spLink.className = 'll-spec-link';
          spLink.href = buildSpecFinderUrl(sp);
          spLink.target = '_blank';
          spLink.rel = 'noopener noreferrer';
          spLink.textContent = sp + ' ↗';
          spLink.title = 'Open ' + sp + ' in DLA MilSpec Finder';
          specBar.appendChild(spLink);
        });
        sumBox.appendChild(specBar);
      }

      var contentEl = document.getElementById('llPreviewContent');
      contentEl.replaceChildren();

      var isLivePdf = ft === 'pdf' && isFileDownloadable(rec.file_hash);
      if (isLivePdf) {
        getLiveBlobUrl(rec).then(function (blobUrl) {
          if (activePreviewHash !== rec.file_hash) return;
          if (!blobUrl) {
            if (!rec.extracted_text || !rec.extracted_text.length) {
              var expiredBox = el('div', 'll-preview-empty');
              expiredBox.appendChild(document.createTextNode('Local PDF handle could not be read or expired. Click '));
              expiredBox.appendChild(el('strong', null, 'Browse Drive / Share'));
              expiredBox.appendChild(document.createTextNode(' or re-select the folder to re-link live PDF previews.'));
              contentEl.appendChild(expiredBox);
            }
            return;
          }
          var frame = document.createElement('iframe');
          frame.className = 'll-pdf-frame';
          frame.title = (rec.title || rec.filename || 'PDF') + ' preview';
          frame.src = blobUrl;
          contentEl.insertBefore(frame, contentEl.firstChild);
        });
      } else if (ft === 'pptx' && isFileDownloadable(rec.file_hash)) {
        getLiveFileObject(rec).then(function (fileObj) {
          return fileObj ? fileObjToUint8Array(fileObj) : null;
        }).then(function (u8) {
          return u8 ? extractPptxMediaImagesFromBytes(u8, 4) : [];
        }).then(function (imgs) {
          if (activePreviewHash !== rec.file_hash || !imgs || !imgs.length) return;
          var strip = el('div', 'll-preview-media-strip');
          imgs.forEach(function (im) {
            if (!im || !im.dataUrl) return;
            var mImg = document.createElement('img');
            mImg.className = 'll-preview-media-img';
            mImg.src = im.dataUrl;
            mImg.alt = (im.name || 'PPTX slide media') + ' preview';
            mImg.title = (im.name || 'Embedded image') + ' (click to zoom)';
            mImg.addEventListener('click', function () {
              mImg.classList.toggle('is-zoomed');
            });
            strip.appendChild(mImg);
          });
          if (strip.children.length) {
            contentEl.insertBefore(strip, contentEl.firstChild);
          }
        }).catch(function () { /* ignore PPTX image preview errors */ });
      }

      var activeQuery = (document.getElementById('llSearchInput') && document.getElementById('llSearchInput').value) || '';
      var slideNav = document.getElementById('llPreviewSlideNav');
      if (rec.extracted_text && rec.extracted_text.length) {
        var slidesHost = el('div', 'll-preview-slides');
        slidesHost.id = 'llPreviewSlidesHost';
        contentEl.appendChild(slidesHost);
        renderPreviewSlides(rec, activeQuery);
      } else {
        if (slideNav) {
          slideNav.hidden = true;
          slideNav.replaceChildren();
        }
        if (!isLivePdf) {
          var emptyBox = el('div', 'll-preview-empty');
          emptyBox.appendChild(document.createTextNode('No cached slide/page text yet. Click '));
          emptyBox.appendChild(el('strong', null, canExtractNow ? '⚡ Extract Slide/Page Text Now' : 'Open File'));
          emptyBox.appendChild(document.createTextNode(' above, or run '));
          emptyBox.appendChild(el('code', null, 'scripts/run_indexer.bat'));
          emptyBox.appendChild(document.createTextNode(' to extract searchable slide/page text.'));
          contentEl.appendChild(emptyBox);
        }
      }

      var relatedBox = document.getElementById('llPreviewRelatedBox');
      if (relatedBox) {
        relatedBox.replaceChildren();
        var related = findRelatedLessons(rec, state, 3);
        if (!related.length) {
          relatedBox.hidden = true;
        } else {
          relatedBox.hidden = false;
          relatedBox.appendChild(el('div', 'll-related-heading', 'Related Lessons'));
          var relList = el('div', 'll-related-list');
          related.forEach(function (rel) {
            var relBtn = el('button', 'll-related-item');
            relBtn.type = 'button';
            relBtn.appendChild(el('strong', null, rel.title || rel.filename));
            var relSub = [rel.category, rel.severity ? rel.severity.toUpperCase() : '', rel.program_or_system].filter(Boolean).join(' · ');
            if (relSub) relBtn.appendChild(el('span', 'll-related-meta', relSub));
            relBtn.addEventListener('click', function () {
              openPreviewModal(rel.file_hash);
            });
            relList.appendChild(relBtn);
          });
          relatedBox.appendChild(relList);
        }
      }

      modal.hidden = false;
      var closeBtn = document.getElementById('llClosePreviewBtn');
      if (closeBtn) closeBtn.focus();
    }

    function closePreviewModal(closeOpts) {
      var modal = document.getElementById('llPreviewModal');
      if (modal) modal.hidden = true;
      activePreviewHash = '';
      previewSlideMode = 'all';
      previewSlideIndex = 0;
      var contentEl = document.getElementById('llPreviewContent');
      if (contentEl) contentEl.replaceChildren();
      var slideNav = document.getElementById('llPreviewSlideNav');
      if (slideNav) {
        slideNav.hidden = true;
        slideNav.replaceChildren();
      }
      var relatedBox = document.getElementById('llPreviewRelatedBox');
      if (relatedBox) {
        relatedBox.hidden = true;
        relatedBox.replaceChildren();
      }
      if (!closeOpts || !closeOpts.skipUrlSync) {
        syncUrlFromState();
      }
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
      document.getElementById('llEditorHash').textContent = 'Record ID: ' + rec.file_hash;
      document.getElementById('llEditorUncPath').textContent = 'UNC: ' + rec.unc_path;

      var queue = getSortedUnverifiedQueue();
      var qIdx = queue.findIndex(function (r) { return r.file_hash === fileHash; });
      var hasAnotherUnverified = queue.some(function (r) { return r.file_hash !== fileHash; });
      var qCounter = document.getElementById('llEditorQueueCounter');
      if (qCounter) {
        if (qIdx !== -1 && queue.length > 0) {
          qCounter.textContent = 'Unverified ' + (qIdx + 1) + ' of ' + queue.length;
          qCounter.hidden = false;
        } else if (queue.length > 0) {
          qCounter.textContent = queue.length + ' unverified left';
          qCounter.hidden = false;
        } else {
          qCounter.textContent = '';
          qCounter.hidden = true;
        }
      }
      var saveNextBtn = document.getElementById('llSaveAndNextBtn');
      if (saveNextBtn) saveNextBtn.hidden = !hasAnotherUnverified;

      var ft = String(rec.file_type || '').toLowerCase();
      var canExtractNow = isFileDownloadable(fileHash) &&
        (ft === 'pptx' || ft === 'docx' || ft === 'pdf') &&
        (!rec.extracted_text || !rec.extracted_text.length);
      var edExtBtn = document.getElementById('llEditorExtractNowBtn');
      if (edExtBtn) edExtBtn.hidden = !canExtractNow;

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
      var editSev = document.getElementById('llEditSeverity');
      if (editSev) editSev.value = rec.severity || '';
      var editPhase = document.getElementById('llEditPhase');
      if (editPhase) editPhase.value = rec.lifecycle_phase || '';
      var editSpecs = document.getElementById('llEditSpecs');
      if (editSpecs) editSpecs.value = (rec.affected_specs || []).join(', ');
      var editDate = document.getElementById('llEditIncidentDate');
      if (editDate) editDate.value = rec.incident_date || '';
      var editCheck = document.getElementById('llEditReviewCheck');
      if (editCheck) editCheck.value = rec.review_check || '';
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
        extList.appendChild(el('div', 'll-extract-page', 'No extracted text cached yet. Click ⚡ Extract Slide/Page Text Now above or run Python indexer (scripts/run_indexer.bat) to populate slide/page text.'));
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
        if (parsed.severity && document.getElementById('llEditSeverity')) {
          document.getElementById('llEditSeverity').value = parsed.severity;
        }
        if (parsed.lifecycle_phase && document.getElementById('llEditPhase')) {
          document.getElementById('llEditPhase').value = parsed.lifecycle_phase;
        }
        if (parsed.affected_specs && parsed.affected_specs.length && document.getElementById('llEditSpecs')) {
          document.getElementById('llEditSpecs').value = parsed.affected_specs.join(', ');
        }
        if (parsed.incident_date && document.getElementById('llEditIncidentDate')) {
          document.getElementById('llEditIncidentDate').value = parsed.incident_date;
        }
        if (parsed.review_check && document.getElementById('llEditReviewCheck')) {
          document.getElementById('llEditReviewCheck').value = parsed.review_check;
        }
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
      return ensureDirectoryPermission(activeDirHandle, 'readwrite').then(function (perm) {
        if (!perm || !perm.granted || perm.mode !== 'readwrite') return false;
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
        });
      }).catch(function () {
        return false;
      });
    }

    function writeFileToDirHandle(dirHandle, filename, textContent) {
      if (!dirHandle || typeof dirHandle.getFileHandle !== 'function') {
        return Promise.resolve(false);
      }
      return ensureDirectoryPermission(dirHandle, 'readwrite').then(function (perm) {
        if (!perm || !perm.granted || perm.mode !== 'readwrite') return false;
        return dirHandle.getFileHandle(filename, { create: true }).then(function (fh) {
          return fh.createWritable().then(function (writable) {
            return writable.write(textContent).then(function () {
              return writable.close();
            });
          });
        }).then(function () {
          return true;
        });
      }).catch(function () {
        return false;
      });
    }

    function readTextFromDirSegments(rootDir, segments) {
      if (!rootDir || !Array.isArray(segments) || !segments.length) {
        return Promise.resolve(null);
      }
      var chain = Promise.resolve(rootDir);
      for (var i = 0; i < segments.length - 1; i += 1) {
        (function (dirName) {
          chain = chain.then(function (curDir) {
            if (!curDir || typeof curDir.getDirectoryHandle !== 'function') return null;
            return curDir.getDirectoryHandle(dirName).catch(function () { return null; });
          });
        }(segments[i]));
      }
      var leafName = segments[segments.length - 1];
      return chain.then(function (leafDir) {
        if (!leafDir || typeof leafDir.getFileHandle !== 'function') return null;
        return leafDir.getFileHandle(leafName).then(function (fh) {
          if (!fh || typeof fh.getFile !== 'function') return null;
          return fh.getFile().then(function (f) {
            return f && typeof f.text === 'function' ? f.text() : null;
          });
        }).catch(function () {
          return null;
        });
      }).catch(function () {
        return null;
      });
    }

    function readSharedArtifactsFromDirHandle(dirHandle) {
      if (!dirHandle || typeof dirHandle.getFileHandle !== 'function') {
        return Promise.resolve({ sharedCatalog: null, catalogFilename: '', contributionFiles: [] });
      }
      var candidates = [
        { path: 'lessons_catalog.json', segments: ['lessons_catalog.json'] },
        { path: 'lessons_catalog.js', segments: ['lessons_catalog.js'] },
        { path: 'data/lessons_catalog_ai.json', segments: ['data', 'lessons_catalog_ai.json'] },
        { path: 'data/lessons_catalog.js', segments: ['data', 'lessons_catalog.js'] }
      ];

      function tryNextCandidate(idx) {
        if (idx >= candidates.length) {
          return Promise.resolve({ sharedCatalog: null, catalogFilename: '' });
        }
        var cand = candidates[idx];
        return readTextFromDirSegments(dirHandle, cand.segments).then(function (rawTxt) {
          if (rawTxt && rawTxt.trim()) {
            var parsed = parseSharedCatalogPayload(rawTxt);
            if (parsed && parsed.ok) {
              return { sharedCatalog: parsed, catalogFilename: cand.path };
            }
          }
          return tryNextCandidate(idx + 1);
        });
      }

      function readContribDir() {
        if (typeof dirHandle.getDirectoryHandle !== 'function') {
          return Promise.resolve([]);
        }
        return dirHandle.getDirectoryHandle('_contributions').then(function (contribDir) {
          if (!contribDir || typeof contribDir.values !== 'function') return [];
          var iter;
          try {
            iter = contribDir.values();
          } catch (_e) {
            return [];
          }
          var out = [];
          function stepNext() {
            return Promise.resolve(iter.next()).then(function (step) {
              if (!step || step.done) return out;
              var entry = step.value;
              if (!entry || entry.kind !== 'file' || !entry.name || entry.name.charAt(0) === '.' || !/\.json$/i.test(entry.name) || typeof entry.getFile !== 'function') {
                return stepNext();
              }
              return Promise.resolve(entry.getFile()).then(function (f) {
                return f.text().then(function (txt) {
                  out.push({
                    filename: entry.name,
                    text: txt,
                    lastModifiedIso: f.lastModified ? new Date(f.lastModified).toISOString().replace(/\.\d+Z$/, 'Z') : ''
                  });
                });
              }).catch(function () { /* ignore unreadable contribution */ }).then(stepNext);
            });
          }
          return stepNext();
        }).catch(function () {
          return [];
        });
      }

      return Promise.all([tryNextCandidate(0), readContribDir()]).then(function (res) {
        return {
          sharedCatalog: res[0].sharedCatalog,
          catalogFilename: res[0].catalogFilename,
          contributionFiles: res[1] || []
        };
      });
    }

    function syncWriteSharedCatalog(options) {
      var opts = options || {};
      if (!activeDirHandle || typeof activeDirHandle.getFileHandle !== 'function') {
        return Promise.resolve({ wrote: false, unsupported: true });
      }
      if (!opts.forceWrite && (!sharedFolderMeta || !sharedFolderMeta.active)) {
        return Promise.resolve({ wrote: false, inactive: true });
      }
      return ensureDirectoryPermission(activeDirHandle, 'readwrite').then(function (perm) {
        if (!perm || !perm.granted || perm.mode !== 'readwrite') {
          return { wrote: false, readOnly: true };
        }
        return readSharedArtifactsFromDirHandle(activeDirHandle).then(function (artifacts) {
          var combinedRecs = Object.assign({}, (artifacts && artifacts.sharedCatalog && artifacts.sharedCatalog.records) || {});
          var combinedTombs = Object.assign({}, (artifacts && artifacts.sharedCatalog && artifacts.sharedCatalog.deleted_tombstones) || {}, sharedDeletedTombstones);

          Object.keys(state).forEach(function (hk) {
            var localR = state[hk];
            if (!localR) return;
            var diskR = combinedRecs[hk];
            if (!diskR || !diskR.updated_at || (localR.updated_at && localR.updated_at >= diskR.updated_at)) {
              combinedRecs[hk] = localR;
            }
          });
          Object.keys(combinedTombs).forEach(function (tk) {
            var tb = combinedTombs[tk];
            var curR = combinedRecs[tk];
            if (curR && (!curR.updated_at || (tb.deleted_at && tb.deleted_at >= curR.updated_at))) {
              delete combinedRecs[tk];
            }
          });

          var effectiveUnc = !isPlaceholderUncBase(customUncBase)
            ? customUncBase
            : ((artifacts && artifacts.sharedCatalog && artifacts.sharedCatalog.base_unc_path) || customUncBase);

          var merged = mergeSharedFolderCatalog({
            sharedCatalog: {
              ok: true,
              records: combinedRecs,
              deleted_tombstones: combinedTombs,
              base_unc_path: effectiveUnc
            },
            contributionFiles: (artifacts && artifacts.contributionFiles) || [],
            uncBase: effectiveUnc
          });

          sharedCatalogRecords = merged.records;
          sharedDeletedTombstones = merged.tombstones;
          if (sharedFolderMeta && sharedFolderMeta.active) {
            state = buildLiveRecords();
          }

          var payload = buildSharedCatalogJsonPayload(sharedCatalogRecords, {
            folderName: (sharedFolderMeta && sharedFolderMeta.folderName) || activeDirHandle.name || '',
            baseUncPath: effectiveUnc,
            tombstones: sharedDeletedTombstones
          });
          var jsonOut = JSON.stringify(payload, null, 2) + '\n';
          return writeFileToDirHandle(activeDirHandle, SHARED_CATALOG_FILENAME, jsonOut).then(function (ok) {
            if (ok && sharedFolderMeta && sharedFolderMeta.active) {
              sharedFolderMeta.lastSyncedAt = payload.generated_at;
              sharedFolderMeta.writable = true;
              sharedFolderMeta.catalogFile = SHARED_CATALOG_FILENAME;
              sharedFolderMeta.recordCount = Object.keys(state).length;
              saveSharedFolderState();
              if (typeof syncSharedFolderBarUi === 'function') syncSharedFolderBarUi();
              syncStatsAndQueue();
            }
            return { wrote: ok, recordCount: Object.keys(sharedCatalogRecords).length };
          });
        });
      }).catch(function () {
        return { wrote: false };
      });
    }

    function saveActiveEditorMetadata(opts) {
      var rec = state[activeEditingHash];
      if (!rec) return;

      var formStatus = document.getElementById('llEditStatus').value;
      var sevEl = document.getElementById('llEditSeverity');
      var phaseEl = document.getElementById('llEditPhase');
      var specsEl = document.getElementById('llEditSpecs');
      var dateEl = document.getElementById('llEditIncidentDate');
      var checkEl = document.getElementById('llEditReviewCheck');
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
        severity: sevEl ? sevEl.value : '',
        lifecycle_phase: phaseEl ? phaseEl.value : '',
        affected_specs: specsEl ? specsEl.value : '',
        incident_date: dateEl ? dateEl.value : '',
        review_check: checkEl ? checkEl.value : '',
        status: formStatus
      };

      // Auto-promote newly curated items to verified when substantive metadata was added
      if (formValues.status === 'needs_metadata' &&
          (formValues.category.trim() || formValues.key_takeaway.trim() || formValues.root_cause.trim() || formValues.ai_summary.trim() || formValues.review_check.trim())) {
        formValues.status = 'verified';
      }

      var isShared = Boolean(sharedFolderMeta && sharedFolderMeta.active);
      var contribPayload = buildContributionPayload(rec, formValues);
      var updated = normalizeRecord(Object.assign({}, rec, contribPayload, {
        source_folder: rec.source_folder || '',
        updated_at: contribPayload.submitted_at
      }), rec.file_hash);
      state[rec.file_hash] = updated;
      recordMetadataSnapshot(updated);
      if (isShared) {
        delete sharedDeletedTombstones[rec.file_hash];
        sharedCatalogRecords[rec.file_hash] = updated;
        sharedFolderMeta.recordCount = Object.keys(state).length;
        saveSharedFolderState();
        if (typeof syncSharedFolderBarUi === 'function') syncSharedFolderBarUi();
      } else {
        if (baseCatalog && baseCatalog.deleted_tombstones) {
          delete baseCatalog.deleted_tombstones[rec.file_hash];
        }
        if (siteApiActive || siteDataDirHandle) {
          baseCatalog.records[rec.file_hash] = updated;
        }
        localOverlay[rec.file_hash] = updated;
        saveStoredOverlay();
      }

      var outFileName = buildContributionFilename(rec.file_hash, new Date());
      var outJson = JSON.stringify(contribPayload, null, 2) + '\n';

      var openNext = Boolean(opts && opts.openNextUnverified);
      var remainingQueue = openNext
        ? getSortedUnverifiedQueue().filter(function (item) { return item.file_hash !== rec.file_hash; })
        : [];

      renderCards({ keepLimit: true });

      if (openNext && remainingQueue.length) {
        openEditorModal(remainingQueue[0].file_hash);
      } else {
        closeEditorModal();
      }

      var siteSyncPromise = (!isShared && (siteApiActive || siteDataDirHandle))
        ? syncSiteBaseline({
            action: 'merge',
            records: [updated],
            allow_resurrect: true,
            prefer_incoming_fields: true,
            drop_demo_samples: !isDemoSampleHash(rec.file_hash)
          }, { syncedHashes: [rec.file_hash] })
        : Promise.resolve({ ok: false, skipped: true });

      Promise.all([
        writeContributionToFolder(outFileName, outJson),
        siteSyncPromise
      ]).then(function (pair) {
        var wroteDirectly = Boolean(pair && pair[0]);
        var siteRes = pair && pair[1];
        var savedToSite = Boolean(siteRes && siteRes.ok);
        if (wroteDirectly && isShared) {
          syncWriteSharedCatalog();
        }
        if (openNext && !remainingQueue.length) {
          showToast('Saved "' + updated.title + '" — all unverified lessons processed!');
        } else if (savedToSite && wroteDirectly) {
          showToast('Saved "' + updated.title + '" to ' + siteCatalogFile + ' and _contributions/' + outFileName + '.');
        } else if (savedToSite) {
          showToast('Saved "' + updated.title + '" to ' + siteCatalogFile + '.');
        } else if (wroteDirectly) {
          showToast('Saved _contributions/' + outFileName + ' directly and updated live UI.');
        } else {
          downloadTextFile(outFileName, outJson);
          showToast('Downloaded ' + outFileName + ' (drop into _contributions/) and updated live UI.');
        }
      });
    }

    function handleSaveMetadata(event) {
      if (event) event.preventDefault();
      saveActiveEditorMetadata({ openNextUnverified: false });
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
      var trimmed = stripOuterQuotes(newBase) || '\\\\fileserver\\Engineering\\Presentations';
      customUncBase = trimmed;
      storedUncBase = trimmed;
      copilotLocation = trimmed;
      saveStoredUnc(customUncBase);
      saveStoredCopilotLocation(copilotLocation);
      var mainUncIn = document.getElementById('llUncBaseInput');
      if (mainUncIn) mainUncIn.value = customUncBase;
      var quickUncIn = document.getElementById('llQuickUncInput');
      if (quickUncIn) quickUncIn.value = customUncBase;
      var stageUncIn = document.getElementById('llStageUncBaseInput');
      if (stageUncIn) stageUncIn.value = customUncBase;
      var batchLocIn = document.getElementById('llCopilotLocationInput');
      if (batchLocIn) batchLocIn.value = customUncBase;
      var isShared = Boolean(sharedFolderMeta && sharedFolderMeta.active);
      Object.keys(state).forEach(function (h) {
        if (state[h].relative_path) {
          var nextUnc = buildUncPath(customUncBase, state[h].relative_path);
          state[h].unc_path = nextUnc;
          if (localOverlay[h]) localOverlay[h].unc_path = nextUnc;
          if (isShared && sharedCatalogRecords[h]) sharedCatalogRecords[h].unc_path = nextUnc;
          if (!isShared && baseCatalog.records[h]) baseCatalog.records[h].unc_path = nextUnc;
        }
      });
      if (!isPlaceholderUncBase(customUncBase)) {
        hidePlaceholderUncBanner();
      }
      if (isShared) {
        saveSharedFolderState();
        if (activeDirHandle) syncWriteSharedCatalog();
      } else {
        saveStoredOverlay();
        if (siteApiActive || siteDataDirHandle) {
          syncSiteBaseline({
            action: 'merge',
            records: state,
            base_unc_path: customUncBase
          }, { syncedHashes: Object.keys(state || {}) });
        }
      }
      if (typeof syncStageFolderUi === 'function') syncStageFolderUi();
      renderCards();
      showToast('Updated Base Folder / UNC Path across live catalog.');
    }

    function extractTextFromBytes(u8, fileType) {
      var ft = String(fileType || '').trim().toLowerCase();
      if (!(u8 instanceof Uint8Array) || !u8.length) return Promise.resolve([]);
      if (ft === 'pptx') return extractPptxTextFromBytes(u8).catch(function () { return []; });
      if (ft === 'docx') return extractDocxTextFromBytes(u8).catch(function () { return []; });
      if (ft === 'pdf') return extractPdfTextFromBytes(u8).catch(function () { return []; });
      return Promise.resolve([]);
    }

    function extractLiveRecordContentNow(fileHash) {
      var h = String(fileHash || '').trim().toLowerCase();
      var rec = state[h];
      if (!rec) return Promise.resolve(false);
      var ft = String(rec.file_type || '').trim().toLowerCase();
      if (ft !== 'pptx' && ft !== 'docx' && ft !== 'pdf') {
        showToast('On-demand text extraction supports PPTX, DOCX, and PDF files.');
        return Promise.resolve(false);
      }
      return getLiveFileObject(rec).then(function (fileObj) {
        return fileObj ? fileObjToUint8Array(fileObj) : null;
      }).then(function (u8) {
        if (!(u8 instanceof Uint8Array) || !u8.length) {
          showToast('Live local file is not linked yet — upload the file or scan its folder first.');
          return false;
        }
        var thumbP = (ft === 'pptx' || ft === 'docx')
          ? extractOfficeThumbnailFromBytes(u8, 45000).catch(function () { return ''; })
          : Promise.resolve('');
        return Promise.all([extractTextFromBytes(u8, ft), thumbP]).then(function (pair) {
          var slides = Array.isArray(pair[0]) ? pair[0] : [];
          var thumbData = pair[1] || '';
          if (!slides.length && !thumbData) {
            showToast('No extractable text found in ' + (rec.filename || rec.title) + '.');
            return false;
          }
          var updated = normalizeRecord(Object.assign({}, state[h] || rec, {
            extracted_text: slides.length ? slides : (rec.extracted_text || []),
            thumbnail_data: thumbData || rec.thumbnail_data || ''
          }), h);
          state[h] = updated;
          localOverlay[h] = updated;
          if (hasCuratedMetadata(updated)) recordMetadataSnapshot(updated);
          saveStoredOverlay();
          renderCards({ keepLimit: true });
          if (activePreviewHash === h) {
            openPreviewModal(h, { skipUrlSync: true });
          }
          if (activeEditingHash === h) {
            var metaEl = document.getElementById('llEditorFileMeta');
            if (metaEl) {
              metaEl.textContent = (updated.file_type || 'FILE').toUpperCase() + ' · ' + (updated.extracted_text ? updated.extracted_text.length : 0) + ' slide/pages';
            }
            var edExtBtn = document.getElementById('llEditorExtractNowBtn');
            if (edExtBtn) edExtBtn.hidden = true;
            var extList = document.getElementById('llEditorExtractList');
            if (extList) {
              extList.replaceChildren();
              (updated.extracted_text || []).forEach(function (pg) {
                var item = el('div', 'll-extract-page');
                item.appendChild(el('strong', null, 'Slide / Page ' + pg.slide_or_page));
                item.appendChild(document.createTextNode(pg.text || ''));
                extList.appendChild(item);
              });
            }
          }
          showToast('Extracted ' + slides.length + ' slide/page(s) from ' + (updated.filename || updated.title) + '.');
          return true;
        });
      }).catch(function () {
        showToast('Could not extract text from local file.');
        return false;
      });
    }

    function yieldToUi() {
      return new Promise(function (resolve) { setTimeout(resolve, 0); });
    }

    function getBatchChunkSize(selectId, customInputId, fallbackSize) {
      var customEl = customInputId ? document.getElementById(customInputId) : null;
      if (customEl && customEl.value !== '') {
        var customNum = parseInt(customEl.value, 10);
        if (!isNaN(customNum) && customNum > 0) return customNum;
      }
      var selEl = selectId ? document.getElementById(selectId) : null;
      var val = selEl ? Number(selEl.value) : fallbackSize;
      return !isNaN(val) ? val : fallbackSize;
    }

    function renderCopilotBatchFilesList(bundle) {
      var listEl = document.getElementById('llCopilotBatchFilesList');
      if (!listEl) return;
      listEl.replaceChildren();
      var items = (bundle && bundle.items) || [];
      if (!items.length) {
        listEl.appendChild(el('div', 'll-batch-files-empty', 'All catalog lessons are already verified! Switch to Upload New Files or reset statuses to queue more.'));
        return;
      }
      items.forEach(function (entry) {
        var r = entry.record;
        var hash = r.file_hash;
        var ready = isFileDownloadable(hash);
        var checked = !excludedBatchHashes[hash];

        var row = el('div', 'll-batch-file-row' + (ready ? ' is-file-ready' : ' is-file-missing'));

        var checkLabel = el('label', 'll-batch-check-wrap');
        var cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = checked;
        cb.setAttribute('aria-label', 'Include ' + r.filename + ' in batch download');
        cb.addEventListener('change', function () {
          if (cb.checked) delete excludedBatchHashes[hash];
          else excludedBatchHashes[hash] = true;
          getCurrentCopilotBundle({ skipListRender: true });
        });
        checkLabel.appendChild(cb);
        checkLabel.appendChild(el('span', 'll-stage-id-chip', entry.id));
        row.appendChild(checkLabel);

        var info = el('div', 'll-batch-file-info');
        var titleLine = el('div', 'll-batch-file-name-row');
        titleLine.appendChild(el('strong', null, r.filename || r.title));
        titleLine.appendChild(el('span', 'll-meta-chip', String(r.file_type || 'FILE').toUpperCase()));
        titleLine.appendChild(el(
          'span',
          'll-file-avail-pill ' + (ready ? 'is-ready' : 'is-missing'),
          ready ? '✓ File Ready' : '⚠ Link Folder'
        ));
        info.appendChild(titleLine);
        var pathLine = el('div', 'll-batch-file-path', entry.targetPath || r.relative_path || r.filename);
        pathLine.title = entry.targetPath || r.relative_path || '';
        info.appendChild(pathLine);
        row.appendChild(info);

        var rowActions = el('div', 'll-batch-file-actions');
        var dlOneBtn = el('button', ready ? 'saved-link-add ll-mini-btn' : 'export-button ll-mini-btn', ready ? '⬇ Download' : '🔗 Locate');
        dlOneBtn.type = 'button';
        dlOneBtn.title = ready ? ('Download ' + r.filename + ' directly') : ('Copy expected path or link folder for ' + r.filename);
        dlOneBtn.addEventListener('click', function () {
          downloadSingleRecordFile(r);
        });
        rowActions.appendChild(dlOneBtn);

        var cpNameBtn = el('button', 'export-button ll-mini-btn', 'Copy Name');
        cpNameBtn.type = 'button';
        cpNameBtn.title = 'Copy filename & expected location';
        cpNameBtn.addEventListener('click', function () {
          copyText(r.filename, 'Copied "' + r.filename + '" to clipboard.');
        });
        rowActions.appendChild(cpNameBtn);
        row.appendChild(rowActions);
        listEl.appendChild(row);
      });
    }

    function syncBatchDownloadBar(bundle) {
      var items = (bundle && bundle.items) || [];
      var selectedItems = items.filter(function (it) {
        return it && it.record && !excludedBatchHashes[it.record.file_hash];
      });
      var readyCount = selectedItems.filter(function (it) {
        return isFileDownloadable(it.record.file_hash);
      }).length;
      var missingCount = selectedItems.length - readyCount;

      var zipBtn = document.getElementById('llDownloadBatchZipBtn');
      var indivBtn = document.getElementById('llDownloadBatchIndividualBtn');
      var batBtn = document.getElementById('llDownloadBatchScriptBtn');
      var copyNamesBtn = document.getElementById('llCopyBatchFilenamesBtn');
      var relinkBtn = document.getElementById('llBatchRelinkFolderBtn');
      var availNote = document.getElementById('llBatchAvailSummary');

      if (zipBtn) {
        zipBtn.disabled = selectedItems.length === 0;
        zipBtn.textContent = selectedItems.length
          ? ('📦 Download Batch Files (.zip · ' + selectedItems.length + ')')
          : '📦 Download Batch Files (.zip)';
      }
      if (indivBtn) {
        indivBtn.disabled = selectedItems.length === 0 || readyCount === 0;
        indivBtn.textContent = '⬇ Download Files (' + readyCount + ')';
      }
      if (batBtn) batBtn.disabled = selectedItems.length === 0;
      if (copyNamesBtn) copyNamesBtn.disabled = selectedItems.length === 0;
      if (relinkBtn) relinkBtn.hidden = missingCount === 0 && items.length > 0;
      if (availNote) {
        if (!items.length) {
          availNote.textContent = 'No unverified files waiting.';
        } else if (!selectedItems.length) {
          availNote.textContent = '0 files checked in this batch — check at least one file above.';
        } else if (missingCount === 0) {
          availNote.textContent = '✓ All ' + readyCount + ' file(s) in this batch are cached locally and ready for 1-click ZIP or individual download.';
        } else {
          availNote.textContent = readyCount + ' ready in browser · ' + missingCount + ' from catalog index (click "Link / Rescan Folder" once or use "Windows Collector (.bat)").';
        }
      }
    }

    function getCurrentCopilotBundle(renderOpts) {
      var opts = renderOpts || {};
      var locEl = document.getElementById('llCopilotLocationInput');
      var modeEl = document.getElementById('llCopilotModeSelect');
      var locVal = (locEl && locEl.value.trim()) || copilotLocation || customUncBase;
      var modeVal = (modeEl && modeEl.value) || 'direct_attach';
      var chunkVal = getBatchChunkSize('llCopilotChunkSizeSelect', 'llCopilotCustomChunkInput', 10);
      var bundle = buildCopilotExportBundle(state, {
        location: locVal,
        mode: modeVal,
        chunkSize: chunkVal,
        chunkIndex: copilotChunkIndex,
        excludedHashes: excludedBatchHashes
      });
      copilotChunkIndex = bundle.chunkIndex;
      activeShortIdMap = bundle.shortIdMap;

      var allRecs = Object.keys(state).map(function (k) { return state[k]; });
      var totalCount = allRecs.length;
      var verifiedCount = allRecs.filter(function (r) { return r && r.status === 'verified'; }).length;
      var progLabel = document.getElementById('llCopilotProgressLabel');
      var progFill = document.getElementById('llCopilotProgressBarFill');
      if (progLabel) {
        progLabel.textContent = verifiedCount + ' of ' + totalCount + ' lessons verified (' + bundle.totalUnverified + ' remaining in queue)';
      }
      if (progFill) {
        progFill.style.width = (totalCount > 0 ? Math.round((verifiedCount / totalCount) * 100) : 100) + '%';
      }

      var summaryEl = document.getElementById('llCopilotQueueSummary');
      if (summaryEl) {
        summaryEl.textContent = bundle.totalUnverified > 0
          ? (bundle.totalUnverified + ' unverified file(s) · Batch ' + (bundle.chunkIndex + 1) + ' of ' + bundle.totalChunks + ' (' + bundle.firstId + '–' + bundle.lastId + ')')
          : '0 unverified files — all verified!';
      }

      if (!opts.skipListRender) {
        var jumpSel = document.getElementById('llCopilotBatchJumpSelect');
        if (jumpSel) {
          jumpSel.replaceChildren();
          for (var bIdx = 0; bIdx < bundle.totalChunks; bIdx += 1) {
            var opt = el('option', null, 'Batch ' + (bIdx + 1) + ' of ' + bundle.totalChunks);
            opt.value = String(bIdx);
            jumpSel.appendChild(opt);
          }
          jumpSel.value = String(bundle.chunkIndex);
          jumpSel.disabled = bundle.totalUnverified === 0;
        }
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
      if (copyBtn) copyBtn.disabled = bundle.totalUnverified === 0 || bundle.selectedCount === 0;
      if (txtBtn) txtBtn.disabled = bundle.totalUnverified === 0 || bundle.selectedCount === 0;
      if (csvBtn) csvBtn.disabled = bundle.totalUnverified === 0;

      if (!opts.skipListRender) {
        renderCopilotBatchFilesList(bundle);
      }
      syncBatchDownloadBar(bundle);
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

      var isShared = Boolean(sharedFolderMeta && sharedFolderMeta.active);
      var nowIso = new Date().toISOString();
      var contribRecords = {};
      var matchedMap = {};
      plan.matched.forEach(function (m) {
        var prevSrc = state[m.file_hash] || m.nextRecord;
        var nextRec = normalizeRecord(Object.assign({}, m.nextRecord, {
          source_folder: (prevSrc && prevSrc.source_folder) || '',
          updated_at: nowIso
        }), m.file_hash);
        state[m.file_hash] = nextRec;
        matchedMap[m.file_hash] = nextRec;
        recordMetadataSnapshot(nextRec);
        if (isShared) {
          delete sharedDeletedTombstones[m.file_hash];
          sharedCatalogRecords[m.file_hash] = nextRec;
        } else {
          if (baseCatalog && baseCatalog.deleted_tombstones) {
            delete baseCatalog.deleted_tombstones[m.file_hash];
          }
          if (siteApiActive || siteDataDirHandle) {
            baseCatalog.records[m.file_hash] = nextRec;
          }
          localOverlay[m.file_hash] = nextRec;
        }
        contribRecords[m.file_hash] = buildContributionPayload(nextRec, m.patch);
      });
      if (isShared) {
        sharedFolderMeta.recordCount = Object.keys(state).length;
        saveSharedFolderState();
        if (typeof syncSharedFolderBarUi === 'function') syncSharedFolderBarUi();
      } else {
        saveStoredOverlay();
      }
      renderCards();

      var stamp = nowIso.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
      var outFileName = 'ai_batch_' + stamp + '.json';
      var outJson = JSON.stringify({
        schema_version: '1.0',
        submitted_at: nowIso,
        records: contribRecords
      }, null, 2) + '\n';

      var syncedKeys = Object.keys(matchedMap);
      var hasRealMatched = syncedKeys.some(function (k) { return !isDemoSampleHash(k); });
      var siteSyncPromise = (!isShared && (siteApiActive || siteDataDirHandle))
        ? syncSiteBaseline({
            action: 'merge',
            records: matchedMap,
            allow_resurrect: true,
            prefer_incoming_fields: true,
            drop_demo_samples: hasRealMatched
          }, { syncedHashes: syncedKeys })
        : Promise.resolve({ ok: false, skipped: true });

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
            statusEl.textContent = '✓ Saved ' + plan.matched.length + ' lesson(s). Ready on next batch (' + nextBundle.firstId + '–' + nextBundle.lastId + ') — download ZIP or copy Copilot prompt.';
          }
        } else {
          if (statusEl) {
            statusEl.classList.remove('is-error');
            statusEl.textContent = '✓ Saved ' + plan.matched.length + ' lesson(s). All unverified files are now curated!';
          }
          showToast('All unverified files are now Verified!');
        }
        Promise.all([
          writeContributionToFolder(outFileName, outJson),
          siteSyncPromise
        ]).then(function (pair) {
          var wroteDirectly = Boolean(pair && pair[0]);
          var siteRes = pair && pair[1];
          var savedToSite = Boolean(siteRes && siteRes.ok);
          if (wroteDirectly && isShared) {
            syncWriteSharedCatalog();
          } else if (!wroteDirectly && !savedToSite) {
            downloadTextFile(outFileName, outJson);
          }
        });
        return;
      }

      closeAiBatchModal();
      Promise.all([
        writeContributionToFolder(outFileName, outJson),
        siteSyncPromise
      ]).then(function (pair) {
        var wroteDirectly = Boolean(pair && pair[0]);
        var siteRes = pair && pair[1];
        var savedToSite = Boolean(siteRes && siteRes.ok);
        if (wroteDirectly && isShared) {
          syncWriteSharedCatalog();
        }
        if (savedToSite && wroteDirectly) {
          showToast('Applied AI batch metadata to ' + plan.matched.length + ' lesson(s), saved ' + siteCatalogFile + ' & _contributions/' + outFileName + '.');
        } else if (savedToSite) {
          showToast('Applied AI batch metadata to ' + plan.matched.length + ' lesson(s) & saved to ' + siteCatalogFile + '.');
        } else if (wroteDirectly) {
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

    function syncStageFolderUi() {
      var statusEl = document.getElementById('llStageFolderStatus');
      var rescanBtn = document.getElementById('llStageRescanFolderBtn');
      var uncIn = document.getElementById('llStageUncBaseInput');
      var activePath = (uncIn && uncIn.value.trim()) || customUncBase || '';

      if (rescanBtn) {
        if (savedDirHandle && savedDirHandle.name) {
          var shortDir = savedDirHandle.name.length > 20 ? (savedDirHandle.name.slice(0, 19) + '…') : savedDirHandle.name;
          rescanBtn.textContent = '↻ Rescan "' + shortDir + '" for New Files';
        } else {
          rescanBtn.textContent = '↻ Rescan for New Files';
        }
      }
      if (statusEl) {
        var bits = [];
        if (savedDirHandle && savedDirHandle.name) {
          bits.push('Linked Folder: "' + savedDirHandle.name + '"');
        } else {
          bits.push('No folder linked yet — click "Link & Scan Folder…" once');
        }
        if (activePath && !isPlaceholderUncBase(activePath)) {
          bits.push('Path: ' + activePath);
        }
        if (lastScanMeta && lastScanMeta.scanned_at) {
          bits.push(
            'Last scan (' + String(lastScanMeta.scanned_at).slice(0, 16).replace('T', ' ') + 'Z): ' +
            (Number(lastScanMeta.new_count) || 0) + ' new · ' +
            (Number(lastScanMeta.total_seen) || 0) + ' total'
          );
        }
        statusEl.textContent = bits.join(' · ');
      }
    }

    function syncStageLocationFromInput() {
      var uncIn = document.getElementById('llStageUncBaseInput');
      var typedVal = (uncIn && uncIn.value.trim()) || '';
      if (typedVal && typedVal !== customUncBase) {
        applyBaseUncPath(typedVal);
      }
    }

    function getStagedBundle() {
      var modeEl = document.getElementById('llStageModeSelect');
      var uncIn = document.getElementById('llStageUncBaseInput');
      var locVal = (uncIn && uncIn.value.trim()) || customUncBase || '';
      var modeVal = (modeEl && modeEl.value) || 'direct_attach';
      var chunkVal = getBatchChunkSize('llStageChunkSizeSelect', 'llStageCustomChunkInput', 5);
      var entries = Object.keys(stagedFilesMap).map(function (h) { return stagedFilesMap[h].record; });
      var bundle = buildStagedUploadPromptBundle(entries, {
        mode: modeVal,
        location: locVal,
        chunkSize: chunkVal,
        chunkIndex: stagedChunkIndex,
        onlyUntagged: true,
        excludedHashes: excludedStageHashes
      });
      stagedChunkIndex = bundle.chunkIndex;
      stagedShortIdMap = bundle.shortIdMap;
      return bundle;
    }

    function syncUploadStageOutputs(bundle) {
      var allHashes = Object.keys(stagedFilesMap);
      var totalStaged = allHashes.length;
      var activeItems = (bundle && bundle.activeItems) || [];
      var activeCount = activeItems.length;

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
          calloutEl.textContent = 'Select files, drop presentations, or rescan a linked folder in Step 1 to build your Windows Copilot metadata prompt.';
        } else if (bundle.items.length > 0 && activeCount === 0) {
          calloutEl.textContent = 'Check at least one file in the staged list above to build your Windows Copilot prompt or Batch ZIP.';
        } else if (bundle.mode === 'direct_attach') {
          var namesList = activeItems.map(function (it) { return it.record.filename; }).join(', ');
          calloutEl.textContent = 'Attach these ' + activeCount + ' file(s) directly inside Windows Copilot (or download the Batch ZIP above), then paste the prompt: ' + namesList;
        } else if (bundle.mode === 'digest_packet') {
          calloutEl.textContent = 'Click "Download Text Packet (.txt)", attach "' + bundle.packetFileName + '" inside Windows Copilot, and paste the short prompt (' + activeCount + ' files in 1 upload' +
            (bundle.withoutTextCount ? ('; ' + bundle.withoutTextCount + ' file(s) had no extractable text') : '') + ').';
        } else {
          calloutEl.textContent = 'Click "Copy Copilot Prompt" and paste directly into Windows Copilot — extracted slide/PDF text is embedded inline.';
        }
      }

      var promptPre = document.getElementById('llStagePromptPreview');
      if (promptPre) promptPre.textContent = bundle.promptText;

      var clearBtn = document.getElementById('llStageClearBtn');
      var dlZipBtn = document.getElementById('llStageDownloadZipBtn');
      var dlIndivBtn = document.getElementById('llStageDownloadIndividualBtn');
      var copyBtn = document.getElementById('llStageCopyPromptBtn');
      var pktBtn = document.getElementById('llStageDownloadPacketBtn');
      var prevBtn = document.getElementById('llStagePrevChunkBtn');
      var nextBtn = document.getElementById('llStageNextChunkBtn');
      var applyBtn = document.getElementById('llStageApplyReplyBtn');
      var applyNextBtn = document.getElementById('llStageApplyNextBtn');
      var verifiedOnlyCheck = document.getElementById('llStageVerifiedOnlyCheck');
      var commitBtn = document.getElementById('llStageCommitBtn');
      var commitHint = document.getElementById('llStageCommitHint');

      if (clearBtn) clearBtn.disabled = totalStaged === 0;
      if (dlZipBtn) {
        dlZipBtn.disabled = activeCount === 0;
        dlZipBtn.textContent = activeCount
          ? ('📦 Download Batch ZIP (' + activeCount + ')')
          : '📦 Download Batch ZIP';
      }
      if (dlIndivBtn) dlIndivBtn.disabled = activeCount === 0;
      if (copyBtn) copyBtn.disabled = activeCount === 0;
      if (pktBtn) pktBtn.disabled = activeCount === 0;
      if (prevBtn) prevBtn.disabled = totalStaged === 0 || bundle.chunkIndex <= 0;
      if (nextBtn) nextBtn.disabled = totalStaged === 0 || bundle.chunkIndex >= (bundle.totalChunks - 1);
      if (applyBtn) applyBtn.disabled = totalStaged === 0;
      if (applyNextBtn) applyNextBtn.disabled = totalStaged === 0;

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
    }

    function renderUploadStageUi() {
      var bundle = getStagedBundle();
      var allHashes = Object.keys(stagedFilesMap);
      var totalStaged = allHashes.length;

      var hashToShort = {};
      Object.keys(bundle.shortIdMap || {}).forEach(function (sid) {
        hashToShort[bundle.shortIdMap[sid]] = sid;
      });
      var inBatchMap = {};
      (bundle.items || []).forEach(function (it) {
        if (it && it.record) inBatchMap[it.record.file_hash] = true;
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
            var inCurBatch = Boolean(inBatchMap[h]);
            var row = el('div', 'll-stage-file-row' + (isReady ? ' is-ready' : '') + (inCurBatch ? ' is-in-batch' : ''));

            var cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = !excludedStageHashes[h];
            cb.setAttribute('aria-label', 'Include ' + r.filename + ' in batch download');
            cb.addEventListener('change', function () {
              if (cb.checked) delete excludedStageHashes[h];
              else excludedStageHashes[h] = true;
              syncUploadStageOutputs(getStagedBundle());
            });

            var left = el('div', 'll-stage-file-main');
            var topLine = el('div', 'll-stage-file-title');
            topLine.appendChild(cb);
            topLine.appendChild(el('span', 'll-stage-id-chip', sid));
            if (inCurBatch) {
              topLine.appendChild(el('span', 'll-file-avail-pill is-ready', 'Active Batch'));
            }
            topLine.appendChild(el('strong', null, r.filename));
            topLine.appendChild(el('span', 'll-meta-chip', String(r.file_type || 'FILE').toUpperCase() + ' · ' + formatBytesShort(item.size)));
            if (item.alreadyInCatalog) {
              topLine.appendChild(el('span', 'll-meta-chip', 'In Catalog'));
            }
            if (item.metadataRetained) {
              topLine.appendChild(el(
                'span',
                'll-meta-retained-badge',
                item.metadataRestoredFromVault ? '✓ Restored from Vault' : '✓ Metadata Retained'
              ));
            }
            left.appendChild(topLine);

            var subLine = el('div', 'll-stage-file-sub');
            var slideCnt = r.extracted_text ? r.extracted_text.length : 0;
            var modeElNow = document.getElementById('llStageModeSelect');
            var activeStageMode = (modeElNow && modeElNow.value) || 'direct_attach';
            if (slideCnt > 0) {
              subLine.appendChild(el('span', 'll-stage-extract-badge is-ok', '✓ ' + slideCnt + ' slide/page(s) extracted'));
            } else if (activeStageMode === 'direct_attach') {
              subLine.appendChild(el('span', 'll-stage-extract-badge is-ok', '⚡ Fast-indexed (location & filename ready — attach file to Copilot)'));
            } else {
              subLine.appendChild(el('span', 'll-stage-extract-badge is-warn', '⚠ No extracted text — attach file directly'));
            }
            var statusLabel = isReady
              ? ('✓ Metadata Ready: ' + r.title + (r.category ? (' [' + r.category + ']') : ''))
              : 'Pending Copilot Metadata';
            subLine.appendChild(el('span', 'll-stage-meta-badge' + (isReady ? ' is-ready' : ''), statusLabel));
            left.appendChild(subLine);

            var rowBtns = el('div', 'll-batch-file-actions');
            var hasDlFile = Boolean(item.file || isFileDownloadable(h));
            var dlBtn = el('button', 'export-button ll-mini-btn', '⬇ File');
            dlBtn.type = 'button';
            dlBtn.disabled = !hasDlFile;
            dlBtn.title = 'Download ' + r.filename + ' directly for AI attachment';
            dlBtn.addEventListener('click', function () {
              if (item.file) {
                downloadBlobFile(r.filename || 'lesson.bin', item.file instanceof Blob ? item.file : new Blob([item.file]));
                showToast('Downloaded "' + r.filename + '".');
              } else {
                downloadSingleRecordFile(r);
              }
            });
            rowBtns.appendChild(dlBtn);

            var rmBtn = el('button', 'export-button ll-stage-remove-btn', 'Remove');
            rmBtn.type = 'button';
            rmBtn.title = 'Remove ' + r.filename + ' from staging queue';
            rmBtn.addEventListener('click', function () {
              delete stagedFilesMap[h];
              delete excludedStageHashes[h];
              stagedChunkIndex = 0;
              renderUploadStageUi();
            });
            rowBtns.appendChild(rmBtn);

            row.appendChild(left);
            row.appendChild(rowBtns);
            listEl.appendChild(row);
          });
        }
      }

      syncUploadStageOutputs(bundle);
      return bundle;
    }

    function openUploadStageModal() {
      var modal = document.getElementById('llUploadStageModal');
      if (!modal) return;
      var uncIn = document.getElementById('llStageUncBaseInput');
      if (uncIn && !uncIn.value.trim()) {
        uncIn.value = customUncBase || copilotLocation;
      }
      var progEl = document.getElementById('llStageProgressText');
      if (progEl) progEl.hidden = true;
      var statusEl = document.getElementById('llStageReplyStatus');
      if (statusEl) {
        statusEl.textContent = '';
        statusEl.classList.remove('is-error');
      }
      syncStageFolderUi();
      renderUploadStageUi();
      modal.hidden = false;
      var pickBtn = document.getElementById('llStagePickFilesBtn');
      if (pickBtn) pickBtn.focus();
    }

    function closeUploadStageModal() {
      var modal = document.getElementById('llUploadStageModal');
      if (modal) modal.hidden = true;
    }

    function ensureStagedTextExtracted() {
      var pendingKeys = Object.keys(stagedFilesMap).filter(function (h) {
        var entry = stagedFilesMap[h];
        if (!entry || !entry.record) return false;
        if (entry.record.extracted_text && entry.record.extracted_text.length) return false;
        var ext = String(entry.record.file_type || '').toLowerCase();
        if (ext !== 'pptx' && ext !== 'docx' && ext !== 'pdf') return false;
        return Boolean(entry.file || entry.handle);
      });
      if (!pendingKeys.length) return Promise.resolve();

      var progEl = document.getElementById('llStageProgressText');
      if (progEl) {
        progEl.hidden = false;
        progEl.classList.remove('is-error');
        progEl.textContent = 'Reading slide/PDF text on demand for ' + pendingKeys.length + ' file(s)…';
      }

      var touchedState = false;
      var runPromise = Promise.all(pendingKeys.map(function (h) {
        var entry = stagedFilesMap[h];
        if (!entry) return Promise.resolve();
        var filePromise = entry.file
          ? Promise.resolve(entry.file)
          : (entry.handle && typeof entry.handle.getFile === 'function' ? entry.handle.getFile() : Promise.resolve(null));
        return filePromise.then(function (f) {
          if (!f) return null;
          return fileObjToUint8Array(f);
        }).then(function (u8) {
          if (!u8) return null;
          var ext = String((entry.record && entry.record.file_type) || '').toLowerCase();
          return extractTextFromBytes(u8, ext);
        }).then(function (slides) {
          if (!slides || !slides.length) return;
          if (stagedFilesMap[h] && stagedFilesMap[h].record) {
            stagedFilesMap[h].record.extracted_text = slides;
          } else if (state[h]) {
            var updatedRec = normalizeRecord(Object.assign({}, state[h], { extracted_text: slides }), h);
            state[h] = updatedRec;
            localOverlay[h] = updatedRec;
            touchedState = true;
          }
        }).catch(function () { /* skip extraction error */ });
      })).then(function () {
        if (activeStageExtractPromise === runPromise) {
          activeStageExtractPromise = null;
        }
        if (progEl) progEl.hidden = true;
        if (touchedState) {
          saveStoredOverlay();
          renderCards();
        }
        renderUploadStageUi();
      }, function () {
        if (activeStageExtractPromise === runPromise) {
          activeStageExtractPromise = null;
        }
        if (progEl) progEl.hidden = true;
      });

      activeStageExtractPromise = runPromise;
      return runPromise;
    }

    function stageDiscoveredFiles(fileItems, options) {
      var opts = options || {};
      var newOnly = Boolean(opts.newOnly);
      var isRescan = Boolean(opts.isRescan);
      var isFolderScan = Boolean(opts.isFolderScan);
      var stageSourceFolder = String(opts.folderName || (savedDirHandle && savedDirHandle.name) || '').trim();
      var validItems = (fileItems || []).filter(function (item) {
        var f = item && item.file;
        return Boolean(f && f.name && f.name.charAt(0) !== '.' && f.name.indexOf('~$') !== 0 && SUPPORTED_EXT_RE.test(f.name));
      });
      var progEl = document.getElementById('llStageProgressText');

      if (!validItems.length) {
        if (isRescan && progEl) {
          progEl.hidden = false;
          progEl.classList.remove('is-error');
          progEl.textContent = '✓ Rescan complete: 0 presentation files found in the selected folder.';
        }
        if (opts.keepStatusModalOpen) {
          finishScanStatusModal(
            'Scan Complete — 0 Presentation Files Found',
            'No supported .pptx, .pdf, or .docx files were found inside "' + (opts.folderName || 'selected folder') + '".',
            'is-warn',
            null
          );
        }
        showToast(isRescan ? 'Rescanned folder — no .pptx, .pdf, or .docx files found.' : 'Select or drop .pptx, .pdf, or .docx files to stage.');
        return Promise.resolve();
      }

      var modeEl = document.getElementById('llStageModeSelect');
      var modeVal = (modeEl && modeEl.value) || 'direct_attach';
      var extractChk = document.getElementById('llStageExtractTextCheck');
      var extractTextFlag = Boolean(extractChk && extractChk.checked) || modeVal === 'digest_packet' || modeVal === 'embedded_text';

      if (!opts.keepStatusModalOpen) {
        openScanStatusModal({
          targetMode: 'stage',
          title: 'Fast Staging & Metadata Verification',
          heading: 'Checking ' + validItems.length + ' selected file(s)…',
          detail: 'Recording file locations & matching existing Safety Vault metadata (zero full-file encryption).',
          progressLabel: '0 / ' + validItems.length,
          indeterminate: false
        });
      } else {
        if (scanSession) {
          scanSession.phase = 'verifying';
          scanSession.active = true;
        }
        setScanSwitchManualVisible(false);
        updateScanPhase(
          'Step 3/3 · Checking ' + validItems.length + ' file(s) against catalog & Safety Vault…',
          'Verifying file locations and whether metadata is already accounted for (Fast Mode — zero encryption)…',
          'is-running'
        );
      }
      if (scanSession) {
        ensureScanCatalogSnapshot();
        scanSession.totalFound = Math.max(scanSession.totalFound, validItems.length);
        scanSession.totalToVerify = validItems.length;
      }
      updateScanModalProgress(0, validItems.length, 'Preparing verification…', false);

      var uncIn = document.getElementById('llStageUncBaseInput');
      var activeStageUnc = (uncIn && stripOuterQuotes(uncIn.value)) || customUncBase;
      var stagedRecordMap = {};
      Object.keys(stagedFilesMap).forEach(function (sh) {
        if (stagedFilesMap[sh] && stagedFilesMap[sh].record) {
          stagedRecordMap[sh] = stagedFilesMap[sh].record;
        }
      });

      var added = 0;
      var updated = 0;
      var skippedExistingCount = 0;
      var retainedMetaCount = 0;
      var restoredMetaCount = 0;
      var touchedCatalog = false;
      var failedCount = 0;
      var processedCount = 0;
      var seenRelInBatch = {};
      var failedNames = [];

      return validItems.reduce(function (chain, item, idx) {
        return chain.then(function () {
          if (scanSession && scanSession.cancelled) return;
          processedCount = idx + 1;
          var f = item.file;
          var rawRel = String(item.relPath || f.name).trim();
          var rel = rawRel;
          var relKey = normRelKey(rel);
          if (idx === 0 || idx === validItems.length - 1 || (idx + 1) % 5 === 0) {
            if (progEl) {
              progEl.hidden = false;
              progEl.classList.remove('is-error');
              progEl.textContent = (isRescan ? 'Rescanning ' : 'Fast staging ') + (idx + 1) + ' / ' + validItems.length + ': ' + f.name + '…';
            }
            updateScanModalProgress(idx + 1, validItems.length, 'Verifying: ' + rel, false);
          }

          if (relKey && seenRelInBatch[relKey]) {
            if ((idx + 1) % 10 === 0) return yieldToUi();
            return;
          }
          if (relKey) seenRelInBatch[relKey] = true;

          var extMatch = /\.([^.]+)$/.exec(f.name);
          var ext = extMatch ? extMatch[1].toLowerCase() : '';
          var fileModIso = f.lastModified ? new Date(f.lastModified).toISOString().replace(/\.\d+Z$/, 'Z') : new Date().toISOString().replace(/\.\d+Z$/, 'Z');
          var targetUnc = buildUncPath(activeStageUnc, rel);
          var clsInfo = classifyDiscoveredFile({
            filename: f.name,
            relative_path: rel,
            size: f.size,
            lastModified: f.lastModified,
            uncBase: activeStageUnc,
            file_type: ext
          }, state, baseCatalog.records, metadataVault);

          if (stageSourceFolder) {
            var stageOwner = state[clsInfo.fastId] || baseCatalog.records[clsInfo.fastId];
            if (stageOwner && hasDistinctFolderOrigin({ source_folder: stageSourceFolder }, stageOwner)) {
              rel = stageSourceFolder + '/' + rawRel.replace(/^[\\\/]+/, '');
              targetUnc = buildUncPath(activeStageUnc, rel);
              clsInfo = classifyDiscoveredFile({
                filename: f.name,
                relative_path: rel,
                size: f.size,
                lastModified: f.lastModified,
                uncBase: activeStageUnc,
                file_type: ext
              }, state, baseCatalog.records, metadataVault);
            }
          }

          var catMatch = findExistingRecordMatch({
            file_hash: clsInfo.fastId,
            filename: f.name,
            relative_path: rel,
            source_folder: stageSourceFolder,
            unc_path: targetUnc
          }, state);

          if (newOnly) {
            var matchedCatRec = (catMatch && catMatch.record && state[catMatch.hash]) ? state[catMatch.hash] : null;
            if (matchedCatRec) {
              var catRec = matchedCatRec;
              skippedExistingCount += 1;
              bindLiveFile(catRec.file_hash, f, item.handle, null, catRec, { persistBlob: false, batchSize: validItems.length });
              var pathUpdated = false;
              if (catRec.relative_path && rel && normRelKey(catRec.relative_path) !== relKey && catRec.file_hash === clsInfo.fastId) {
                var movedRec = normalizeRecord(Object.assign({}, catRec, {
                  filename: f.name,
                  relative_path: rel,
                  source_folder: catRec.source_folder || stageSourceFolder,
                  unc_path: targetUnc,
                  modified_date: fileModIso
                }), catRec.file_hash);
                state[catRec.file_hash] = movedRec;
                localOverlay[catRec.file_hash] = movedRec;
                touchedCatalog = true;
                pathUpdated = true;
                catRec = movedRec;
              }
              if (scanSession) {
                scanSession.matchedCatalogHashes[catRec.file_hash] = pathUpdated ? 'path_updated' : 'unchanged';
              }
              appendScanLogEntry({
                status: pathUpdated ? 'path_updated' : (catRec.status === 'verified' ? 'accounted_verified' : 'accounted_needs'),
                filename: f.name,
                location: targetUnc,
                metaNote: pathUpdated
                  ? ('↻ Path Updated (' + (catRec.status === 'verified' ? 'Verified metadata kept' : 'Needs Metadata') + ')')
                  : (catRec.status === 'verified'
                    ? ('✓ Verified & Unchanged · ' + (catRec.title || f.name))
                    : '⚠ Tracked & Unchanged — Needs Metadata')
              });
              if ((idx + 1) % 10 === 0) return yieldToUi();
              return;
            }
          }

          var stagedHit = findExistingRecordMatch({
            file_hash: clsInfo.fastId,
            filename: f.name,
            relative_path: rel,
            source_folder: stageSourceFolder,
            unc_path: targetUnc
          }, stagedRecordMap);
          var hash = (catMatch && catMatch.record && state[catMatch.hash])
            ? catMatch.hash
            : (stagedHit ? stagedHit.hash : clsInfo.fastId);
          var prevStaged = stagedFilesMap[hash];
          var catExisting = state[hash];
          if (catExisting && scanSession) {
            scanSession.matchedCatalogHashes[hash] = 'unchanged';
          }
          var metaMatch = null;
          var existingSource = prevStaged ? prevStaged.record : (catExisting || null);
          var supersededHash = '';
          if (!existingSource || !hasCuratedMetadata(existingSource)) {
            metaMatch = findExistingMetadataMatch(
              { file_hash: hash, filename: f.name, relative_path: rel, source_folder: stageSourceFolder },
              state,
              baseCatalog.records,
              metadataVault
            );
            if (metaMatch && metaMatch.record && hasCuratedMetadata(metaMatch.record)) {
              existingSource = metaMatch.record;
              if (metaMatch.reason === 'relative_path' && metaMatch.matchedHash && metaMatch.matchedHash !== hash &&
                  state[metaMatch.matchedHash] && !baseCatalog.records[metaMatch.matchedHash]) {
                supersededHash = metaMatch.matchedHash;
              }
            }
          }

          var doExtract = extractTextFlag && shouldAutoExtractText(f.size, validItems.length, { extractText: true });
          var needsExtract = doExtract && (ext === 'pptx' || ext === 'docx' || ext === 'pdf') &&
            (!existingSource || !existingSource.extracted_text || !existingSource.extracted_text.length);
          var extractPromise = needsExtract
            ? fileObjToUint8Array(f).then(function (u8) {
                return extractTextFromBytes(u8, ext).then(function (slides) {
                  return { bytes: u8, slides: slides };
                });
              })
            : Promise.resolve({ bytes: null, slides: null });

          return extractPromise.then(function (extRes) {
            var slides = extRes && extRes.slides;
            var u8Bytes = extRes && extRes.bytes;
            var hasExtracted = Boolean(slides && slides.length);
            var incomingRec = normalizeRecord({
              file_hash: hash,
              filename: f.name,
              relative_path: rel,
              source_folder: (existingSource && existingSource.source_folder) || stageSourceFolder,
              unc_path: targetUnc,
              file_type: ext || (existingSource && existingSource.file_type) || '',
              modified_date: fileModIso,
              extracted_text: hasExtracted ? slides : ((existingSource && existingSource.extracted_text) || []),
              title: cleanTitleFromFilename(f.name),
              status: 'needs_metadata'
            }, hash);

            var mergeRes = existingSource
              ? mergePreservingMetadata(existingSource, incomingRec)
              : { record: incomingRec, metadataRetained: false };
            var finalRec = normalizeRecord(Object.assign({}, mergeRes.record, {
              file_hash: hash,
              source_folder: mergeRes.record.source_folder || stageSourceFolder
            }), hash);

            if (prevStaged || catExisting) {
              updated += 1;
            } else {
              added += 1;
            }
            if (mergeRes.metadataRetained) {
              if ((metaMatch && metaMatch.matchedHash !== hash) || (metaMatch && metaMatch.reason === 'vault_hash')) {
                restoredMetaCount += 1;
              } else {
                retainedMetaCount += 1;
              }
              appendScanLogEntry({
                status: 'metadata_retained',
                filename: f.name,
                location: targetUnc,
                metaNote: '✓ Metadata Retained (' + (finalRec.title || f.name) + ')'
              });
            } else if (catExisting) {
              appendScanLogEntry({
                status: catExisting.status === 'verified' ? 'accounted_verified' : 'accounted_needs',
                filename: f.name,
                location: targetUnc,
                metaNote: catExisting.status === 'verified'
                  ? ('✓ Verified & Unchanged · ' + (catExisting.title || f.name))
                  : '⚠ Tracked (Needs Metadata) — Staged for AI'
              });
            } else {
              appendScanLogEntry({
                status: 'new',
                filename: f.name,
                location: targetUnc,
                metaNote: '★ New File Staged — Ready for Copilot Metadata'
              });
            }

            if (stagedHit && stagedHit.hash !== hash) {
              delete stagedFilesMap[stagedHit.hash];
            }
            stagedRecordMap[hash] = finalRec;
            stagedFilesMap[hash] = {
              record: finalRec,
              file: f,
              cachedBytes: u8Bytes,
              handle: item.handle || null,
              folderName: finalRec.source_folder || stageSourceFolder,
              fromFolderScan: Boolean(isFolderScan || item.handle),
              size: Number(f.size) || (u8Bytes ? u8Bytes.length : 0),
              metadataApplied: Boolean((prevStaged && prevStaged.metadataApplied) || finalRec.status === 'verified' || mergeRes.metadataRetained),
              metadataRetained: Boolean(mergeRes.metadataRetained),
              metadataRestoredFromVault: Boolean(metaMatch && (metaMatch.reason === 'vault_hash' || metaMatch.matchedHash !== hash)),
              alreadyInCatalog: Boolean(catExisting),
              supersededHash: supersededHash || (prevStaged && prevStaged.supersededHash) || ''
            };
          }).catch(function (err) {
            failedCount += 1;
            if (failedNames.length < 5) failedNames.push(f.name);
            appendScanLogEntry({
              status: 'issue',
              filename: f.name,
              location: targetUnc,
              metaNote: 'Skipped during staging',
              detail: err && err.message ? err.message : 'Unreadable file'
            });
          }).then(function () {
            if (doExtract ? ((idx + 1) % 3 === 0) : ((idx + 1) % 10 === 0)) return yieldToUi();
          });
        });
      }, Promise.resolve()).then(function () {
        if (touchedCatalog) {
          saveStoredOverlay();
          renderCards();
        }
        if (isRescan || opts.folderName) {
          saveLastScanMeta({
            scanned_at: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
            folder_name: String(opts.folderName || (savedDirHandle && savedDirHandle.name) || ''),
            total_seen: validItems.length,
            new_count: added,
            skipped_existing: skippedExistingCount,
            restored_meta: restoredMetaCount
          });
          syncStageFolderUi();
        }

        if (progEl) {
          if (failedCount > 0) {
            progEl.hidden = false;
            progEl.classList.add('is-error');
            progEl.textContent = '⚠ ' + failedCount + ' file(s) could not be read (' + failedNames.join(', ') + '). ' + (added + updated) + ' staged cleanly.';
          } else if (isRescan) {
            progEl.hidden = false;
            progEl.classList.remove('is-error');
            if (added === 0 && updated === 0) {
              progEl.textContent = '✓ Rescan complete: No new files found — all ' + skippedExistingCount + ' catalog file(s) kept with original metadata.';
            } else {
              progEl.textContent = '✓ Rescan complete: ' + added + ' new file(s) staged' +
                (skippedExistingCount ? (' · ' + skippedExistingCount + ' existing skipped') : '') +
                (restoredMetaCount ? (' · ' + restoredMetaCount + ' recovered from Safety Vault') : '') + '.';
            }
          } else {
            progEl.hidden = true;
          }
        }

        stagedChunkIndex = 0;
        renderUploadStageUi();

        var wasStopped = Boolean(scanSession && scanSession.cancelled);
        var elapsedSec = scanSession && scanSession.startedAt ? ((Date.now() - scanSession.startedAt) / 1000).toFixed(2) : '0.00';
        var preservedTotal = retainedMetaCount + restoredMetaCount;
        var stagedCountNow = Object.keys(stagedFilesMap).length;
        finishScanStatusModal(
          wasStopped
            ? ('Scan Stopped (' + processedCount + ' of ' + validItems.length + ' checked)')
            : ((isRescan ? 'Folder Rescan Complete' : 'Fast Verification Complete') + ' — ' + validItems.length + ' file(s) checked in ' + elapsedSec + 's'),
          added + ' new staged · ' + skippedExistingCount + ' already accounted for · ' + preservedTotal + ' metadata retained · ' + failedCount + ' skipped/locked.',
          wasStopped ? 'is-warn' : 'is-done',
          stagedCountNow > 0 ? {
            label: 'Review Staged Files (' + stagedCountNow + ') →',
            onClick: closeScanStatusModal
          } : null
        );

        if (isRescan && added === 0 && updated === 0) {
          showToast('Rescan complete: No new files found (' + skippedExistingCount + ' existing unchanged).');
        } else {
          showToast(
            (isRescan ? 'Rescanned folder: ' : 'Staged ') +
            added + ' new' +
            (updated ? (', ' + updated + ' updated') : '') +
            (skippedExistingCount ? (', ' + skippedExistingCount + ' existing skipped') : '') +
            (preservedTotal ? (', ' + preservedTotal + ' metadata retained') : '') +
            (failedCount ? (', ' + failedCount + ' skipped') : '') + '.'
          );
        }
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
        var nextBundle = renderUploadStageUi();
        if (opts.copyNextPrompt && nextBundle.items.length > 0) {
          copyText(
            nextBundle.promptText,
            'Applied ' + plan.matched.length + ' match(es) & copied next batch (' + nextBundle.firstId + '–' + nextBundle.lastId + ') prompt!'
          );
        }
        if (statusEl) {
          statusEl.classList.remove('is-error');
          statusEl.textContent = '✓ Applied Copilot metadata to ' + plan.matched.length + ' staged file(s)' +
            (plan.unmatched.length ? (' (' + plan.unmatched.length + ' unmatched item(s) ignored)') : '') +
            (nextBundle.untaggedCount > 0 ? (' — ' + nextBundle.untaggedCount + ' pending remain.') : ' — click Upload to Catalog when ready.');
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

    function loadUnverifiedCatalogIntoStaged() {
      var unverifiedRecs = Object.keys(state)
        .map(function (h) { return state[h]; })
        .filter(function (r) { return r && r.status !== 'verified'; });
      if (!unverifiedRecs.length) {
        showToast('All catalog files are already Verified!');
        return;
      }
      unverifiedRecs.forEach(function (rec) {
        if (!stagedFilesMap[rec.file_hash]) {
          stagedFilesMap[rec.file_hash] = {
            record: normalizeRecord(rec, rec.file_hash),
            file: liveFileMap[rec.file_hash] || null,
            handle: liveHandleMap[rec.file_hash] || null,
            size: 0,
            metadataApplied: false,
            alreadyInCatalog: true
          };
        }
      });
      stagedChunkIndex = 0;
      renderUploadStageUi();
      showToast('Loaded ' + unverifiedRecs.length + ' unverified catalog file(s) into staging queue.');
    }

    function commitStagedUploads() {
      if (activeStageExtractPromise) {
        var inFlight = activeStageExtractPromise;
        return inFlight.then(function () {
          return commitStagedUploadsInner();
        });
      }
      return commitStagedUploadsInner();
    }

    function commitStagedUploadsInner() {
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
      var stageUncVal = (uncIn && stripOuterQuotes(uncIn.value)) || '';
      if (stageUncVal && stageUncVal !== customUncBase) {
        customUncBase = stageUncVal;
        storedUncBase = stageUncVal;
        saveStoredUnc(customUncBase);
        copilotLocation = stageUncVal;
        saveStoredCopilotLocation(copilotLocation);
        var mainUncIn = document.getElementById('llUncBaseInput');
        if (mainUncIn) mainUncIn.value = customUncBase;
        var quickUncIn = document.getElementById('llQuickUncInput');
        if (quickUncIn) quickUncIn.value = customUncBase;
        var batchLocIn = document.getElementById('llCopilotLocationInput');
        if (batchLocIn) batchLocIn.value = customUncBase;
        if (!isPlaceholderUncBase(customUncBase)) {
          hidePlaceholderUncBanner();
        }
      }

      var isShared = Boolean(sharedFolderMeta && sharedFolderMeta.active);
      var nowIso = new Date().toISOString();
      var contribRecords = {};
      var uploadedMap = {};
      var linkedFolderName = String((savedDirHandle && savedDirHandle.name) || '').trim();
      var verifiedCount = 0;
      var needsCount = 0;
      var retainedCount = 0;
      var deletedChanged = false;
      var deletedArchiveChanged = false;

      targetHashes.forEach(function (h) {
        var entry = stagedFilesMap[h];
        var nextRec = normalizeRecord(Object.assign({}, entry.record, {
          source_folder: (entry.record && entry.record.source_folder) || entry.folderName || '',
          unc_path: buildUncPath(customUncBase, entry.record.relative_path || entry.record.filename),
          updated_at: entry.record.updated_at || nowIso
        }), h);
        if (!linkedFolderName && (nextRec.source_folder || entry.folderName)) {
          linkedFolderName = String(nextRec.source_folder || entry.folderName || '').trim();
        }

        var targetKey = h;
        var dupMatch = !state[targetKey] ? findExistingRecordMatch(nextRec, state) : null;
        if (dupMatch && dupMatch.record && state[dupMatch.hash]) {
          targetKey = dupMatch.hash;
          nextRec = normalizeRecord(Object.assign({}, nextRec, { file_hash: targetKey }), targetKey);
        }

        // Final safety net: never let a redundant unverified upload overwrite curated/verified metadata
        var safetyOrig = state[targetKey] || null;
        if (!safetyOrig) {
          var safetyHit = findExistingMetadataMatch(nextRec, state, isShared ? {} : baseCatalog.records, metadataVault);
          if (safetyHit && safetyHit.record) {
            safetyOrig = safetyHit.record;
          }
        }
        if (safetyOrig && hasCuratedMetadata(safetyOrig)) {
          var safeMerge = mergePreservingMetadata(safetyOrig, nextRec);
          nextRec = normalizeRecord(Object.assign({}, safeMerge.record, {
            file_hash: targetKey,
            source_folder: safeMerge.record.source_folder || nextRec.source_folder || '',
            updated_at: nowIso
          }), targetKey);
          if (safeMerge.metadataRetained) retainedCount += 1;
        } else if (entry.metadataRetained) {
          retainedCount += 1;
        }

        if (entry.supersededHash && entry.supersededHash !== targetKey && state[entry.supersededHash] && (isShared || !baseCatalog.records[entry.supersededHash])) {
          var oldSup = state[entry.supersededHash];
          if (hasCuratedMetadata(oldSup)) recordMetadataSnapshot(oldSup);
          delete state[entry.supersededHash];
          delete localOverlay[entry.supersededHash];
          if (isShared) delete sharedCatalogRecords[entry.supersededHash];
          delete liveFileMap[entry.supersededHash];
          delete liveHandleMap[entry.supersededHash];
          delete cachedBlobHashes[entry.supersededHash];
          dataStore.deleteFileBlob(entry.supersededHash);
        }

        if (deletedHashes[targetKey]) {
          delete deletedHashes[targetKey];
          deletedChanged = true;
        }
        if (deletedArchive[targetKey]) {
          delete deletedArchive[targetKey];
          deletedArchiveChanged = true;
        }
        if (isShared) {
          delete sharedDeletedTombstones[targetKey];
          if (nextRec.relative_path) {
            var nRelKey = normRelKey(nextRec.relative_path);
            Object.keys(sharedDeletedTombstones).forEach(function (tk) {
              var t = sharedDeletedTombstones[tk];
              if (t && t.relative_path && normRelKey(t.relative_path) === nRelKey && !hasDistinctFolderOrigin(t, nextRec)) {
                delete sharedDeletedTombstones[tk];
              }
            });
          }
        } else if (baseCatalog && baseCatalog.deleted_tombstones) {
          delete baseCatalog.deleted_tombstones[targetKey];
          if (nextRec.relative_path) {
            var bRelKey = normRelKey(nextRec.relative_path);
            Object.keys(baseCatalog.deleted_tombstones).forEach(function (tk) {
              var t = baseCatalog.deleted_tombstones[tk];
              if (t && t.relative_path && normRelKey(t.relative_path) === bRelKey && !hasDistinctFolderOrigin(t, nextRec)) {
                delete baseCatalog.deleted_tombstones[tk];
              }
            });
          }
        }
        bindLiveFile(targetKey, entry.file, entry.handle, entry.cachedBytes, nextRec, {
          batchSize: targetHashes.length,
          persistBlob: !entry.fromFolderScan && targetHashes.length <= 20
        });
        state[targetKey] = nextRec;
        uploadedMap[targetKey] = nextRec;
        if (isShared) {
          sharedCatalogRecords[targetKey] = nextRec;
        } else {
          if (siteApiActive || siteDataDirHandle) {
            baseCatalog.records[targetKey] = nextRec;
          }
          localOverlay[targetKey] = nextRec;
        }
        if (hasCuratedMetadata(nextRec)) recordMetadataSnapshot(nextRec);
        contribRecords[targetKey] = buildContributionPayload(nextRec, nextRec);
        if (nextRec.status === 'verified') verifiedCount += 1;
        else needsCount += 1;
        delete stagedFilesMap[h];
        delete excludedStageHashes[h];
      });

      if (deletedChanged) saveStoredDeleted();
      if (deletedArchiveChanged) saveDeletedArchive();
      if (isShared) {
        sharedFolderMeta.recordCount = Object.keys(state).length;
        saveSharedFolderState();
        if (typeof syncSharedFolderBarUi === 'function') syncSharedFolderBarUi();
      } else {
        saveStoredOverlay();
      }
      maybeShowPlaceholderUncBanner();
      syncStageFolderUi();
      renderCards();

      var stamp = nowIso.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
      var outFileName = 'upload_batch_' + stamp + '.json';
      var outJson = JSON.stringify({
        schema_version: '1.0',
        submitted_at: nowIso,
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

      var uploadedKeys = Object.keys(uploadedMap);
      var hasRealUploaded = uploadedKeys.some(function (k) { return !isDemoSampleHash(k); });
      var siteSyncPromise = (!isShared && (siteApiActive || siteDataDirHandle))
        ? syncSiteBaseline({
            action: 'merge',
            records: uploadedMap,
            linked_folder: linkedFolderName ? {
              folder_name: linkedFolderName,
              unc_base: isPlaceholderUncBase(customUncBase) ? '' : customUncBase,
              file_count: uploadedKeys.length
            } : null,
            base_unc_path: isPlaceholderUncBase(customUncBase) ? '' : customUncBase,
            allow_resurrect: true,
            prefer_incoming_fields: true,
            drop_demo_samples: hasRealUploaded
          }, { syncedHashes: uploadedKeys })
        : Promise.resolve({ ok: false, skipped: true });

      Promise.all([
        writeContributionToFolder(outFileName, outJson),
        siteSyncPromise
      ]).then(function (pair) {
        var wroteDirectly = Boolean(pair && pair[0]);
        var siteRes = pair && pair[1];
        var savedToSite = Boolean(siteRes && siteRes.ok);
        if (wroteDirectly && isShared) {
          syncWriteSharedCatalog();
        }
        if (!wroteDirectly && !savedToSite && verifiedCount > 0) {
          downloadTextFile(outFileName, outJson);
        }
        showToast(
          'Uploaded ' + targetHashes.length + ' lesson(s) (' +
          verifiedCount + ' Verified, ' + needsCount + ' Needs Metadata' +
          (retainedCount ? (', ' + retainedCount + ' metadata retained') : '') + ')' +
          (savedToSite ? (' & saved to ' + siteCatalogFile + '.') : (wroteDirectly ? (' & saved _contributions/' + outFileName + '.') : '.'))
        );
      });
    }

    // Directory scanning (File System Access API + webkitdirectory fallback)
    function ingestDiscoveredFiles(fileItems, options) {
      var opts = options || {};
      var itemsList = Array.isArray(fileItems) ? fileItems : [];
      var totalFiles = itemsList.length;

      if (!totalFiles) {
        if (opts.keepStatusModalOpen) {
          finishScanStatusModal(
            'Scan Complete — 0 Presentation Files Found',
            'No supported .pptx, .pdf, or .docx files were found inside "' + (opts.folderName || 'selected folder') + '".',
            'is-warn',
            null
          );
        }
        showToast('No .pptx, .pdf, or .docx files found.');
        return Promise.resolve();
      }

      if (!opts.keepStatusModalOpen) {
        openScanStatusModal({
          targetMode: 'catalog',
          title: 'Scanning & Verifying Selected Files',
          heading: 'Checking ' + totalFiles + ' presentation(s)…',
          detail: 'Fast Mode — verifying file locations & existing metadata (no full-file encryption).',
          progressLabel: '0 / ' + totalFiles,
          indeterminate: false
        });
      } else {
        if (scanSession) {
          scanSession.phase = 'verifying';
          scanSession.active = true;
        }
        setScanSwitchManualVisible(false);
        updateScanPhase(
          'Step 3/3 · Verifying ' + totalFiles + ' file(s) & checking metadata…',
          'Checking file locations against your catalog and Safety Vault without encrypting or copying files…',
          'is-running'
        );
      }
      if (scanSession) {
        ensureScanCatalogSnapshot();
        scanSession.totalFound = Math.max(scanSession.totalFound, totalFiles);
        scanSession.totalToVerify = totalFiles;
      }

      var newCount = 0;
      var updatedPathCount = 0;
      var extractedSlidesCount = 0;
      var restoredMetaCount = 0;
      var accountedCount = 0;
      var suppressedCount = 0;
      var failedCount = 0;
      var processedCount = 0;
      var deletedCleared = false;
      var deletedArchiveCleared = false;
      var seenRelInBatch = {};
      var touchedForSiteBaseline = {};
      var sourceFolder = String(opts.folderName || (savedDirHandle && savedDirHandle.name) || '').trim();
      var persistBlobsAllowed = !opts.isFolderScan && totalFiles <= 20;
      var extractOption = opts.extractText !== undefined ? opts.extractText : 'auto';
      updateScanProgress(0, totalFiles, itemsList[0].file && itemsList[0].file.name);
      updateScanModalProgress(0, totalFiles, 'Preparing verification…', false);

      return itemsList.reduce(function (chain, item, idx) {
        return chain.then(function () {
          if (scanSession && scanSession.cancelled) return;
          processedCount = idx + 1;
          updateScanProgress(idx + 1, totalFiles, item.file && item.file.name);
          if (idx === 0 || idx === totalFiles - 1 || (idx + 1) % 5 === 0) {
            updateScanModalProgress(idx + 1, totalFiles, 'Verifying: ' + (item.relPath || (item.file && item.file.name) || ''), false);
          }
          var rawRelPathVal = String(item.relPath || (item.file && item.file.name) || '').trim();
          var relPathVal = rawRelPathVal;
          var relKey = normRelKey(relPathVal);
          if (relKey && seenRelInBatch[relKey]) {
            if ((idx + 1) % 10 === 0) return yieldToUi();
            return;
          }
          if (relKey) seenRelInBatch[relKey] = true;

          var fileModIso = item.file.lastModified ? new Date(item.file.lastModified).toISOString().replace(/\.\d+Z$/, 'Z') : new Date().toISOString().replace(/\.\d+Z$/, 'Z');
          var extMatch = /\.([^.]+)$/.exec(item.file.name);
          var ext = extMatch ? extMatch[1].toLowerCase() : '';
          var targetUnc = buildUncPath(customUncBase, relPathVal || item.file.name);
          var shouldExtract = shouldAutoExtractText(item.file.size, totalFiles, extractOption);
          var candidateHash = computeFastFileId(item.file, relPathVal);

          if (sourceFolder) {
            var hashOwner = state[candidateHash] ||
              baseCatalog.records[candidateHash] ||
              (baseCatalog.deleted_tombstones && baseCatalog.deleted_tombstones[candidateHash]);
            if (hashOwner && hasDistinctFolderOrigin({ source_folder: sourceFolder }, hashOwner)) {
              relPathVal = sourceFolder + '/' + rawRelPathVal.replace(/^[\\\/]+/, '');
              relKey = normRelKey(relPathVal);
              targetUnc = buildUncPath(customUncBase, relPathVal || item.file.name);
              candidateHash = computeFastFileId(item.file, relPathVal);
            }
          }

          if (siteApiActive && isRecordSuppressedByTombstone({
            file_hash: candidateHash,
            filename: item.file.name,
            relative_path: relPathVal,
            source_folder: sourceFolder
          }, baseCatalog.deleted_tombstones)) {
            suppressedCount += 1;
            appendScanLogEntry({
              status: 'issue',
              filename: item.file.name,
              location: targetUnc,
              metaNote: '⊘ Skipped (Deleted in Team Baseline)'
            });
            if ((idx + 1) % 10 === 0) return yieldToUi();
            return;
          }

          var recMatch = findExistingRecordMatch({
            file_hash: candidateHash,
            filename: item.file.name,
            relative_path: relPathVal,
            source_folder: sourceFolder,
            unc_path: targetUnc
          }, state);

          if (recMatch && recMatch.record && state[recMatch.hash]) {
            var curHash = recMatch.hash;
            var curRec = state[curHash];
            var moved = Boolean(curRec.relative_path && relPathVal && normRelKey(curRec.relative_path) !== relKey);
            if (moved) updatedPathCount += 1;
            else accountedCount += 1;
            if (scanSession) {
              scanSession.matchedCatalogHashes[curHash] = moved ? 'path_updated' : 'unchanged';
            }
            var needsExistingText = shouldExtract && (!curRec.extracted_text || !curRec.extracted_text.length) &&
              (ext === 'pptx' || ext === 'docx' || ext === 'pdf');
            var needsExistingThumb = (ext === 'pptx' || ext === 'docx') && !curRec.thumbnail_data;

            if (needsExistingText) {
              return fileObjToUint8Array(item.file).then(function (u8) {
                bindLiveFile(curHash, item.file, item.handle, u8, curRec, { persistBlob: persistBlobsAllowed, batchSize: totalFiles });
                var thumbP = needsExistingThumb
                  ? extractOfficeThumbnailFromBytes(u8, 40000).catch(function () { return ''; })
                  : Promise.resolve('');
                return Promise.all([extractTextFromBytes(u8, ext), thumbP]);
              }).then(function (resPair) {
                var slides = resPair && resPair[0];
                var thumbData = (resPair && resPair[1]) || '';
                if ((slides && slides.length) || thumbData) {
                  var enriched = normalizeRecord(Object.assign({}, state[curHash] || curRec, {
                    relative_path: relPathVal || curRec.relative_path,
                    source_folder: curRec.source_folder || sourceFolder,
                    unc_path: targetUnc || curRec.unc_path,
                    modified_date: fileModIso || curRec.modified_date,
                    extracted_text: (slides && slides.length) ? slides : curRec.extracted_text,
                    thumbnail_data: thumbData || curRec.thumbnail_data
                  }), curHash);
                  state[curHash] = enriched;
                  localOverlay[curHash] = enriched;
                  curRec = enriched;
                  if (slides && slides.length) extractedSlidesCount += 1;
                } else if (moved || (!curRec.source_folder && sourceFolder)) {
                  var movedOnlyRec = normalizeRecord(Object.assign({}, curRec, {
                    filename: item.file.name,
                    relative_path: relPathVal,
                    source_folder: curRec.source_folder || sourceFolder,
                    unc_path: targetUnc,
                    modified_date: fileModIso
                  }), curHash);
                  state[curHash] = movedOnlyRec;
                  localOverlay[curHash] = movedOnlyRec;
                  curRec = movedOnlyRec;
                }
              }).catch(function () {
                failedCount += 1;
              }).then(function () {
                if (state[curHash] || curRec) touchedForSiteBaseline[curHash] = state[curHash] || curRec;
                appendScanLogEntry({
                  status: moved ? 'path_updated' : (curRec.status === 'verified' ? 'accounted_verified' : 'accounted_needs'),
                  filename: item.file.name,
                  location: targetUnc,
                  metaNote: moved
                    ? ('↻ Path Updated (' + (curRec.status === 'verified' ? 'Verified metadata kept' : 'Needs Metadata') + ')')
                    : (curRec.status === 'verified'
                      ? ('✓ Verified & Unchanged · ' + (curRec.title || item.file.name))
                      : '⚠ Tracked & Unchanged — Needs Metadata')
                });
                if ((idx + 1) % 10 === 0) return yieldToUi();
              });
            }

            if (moved || (targetUnc && curRec.unc_path !== targetUnc) || (!curRec.source_folder && sourceFolder)) {
              var patchedRec = normalizeRecord(Object.assign({}, curRec, {
                filename: item.file.name,
                relative_path: relPathVal || curRec.relative_path,
                source_folder: curRec.source_folder || sourceFolder,
                unc_path: targetUnc || curRec.unc_path,
                modified_date: fileModIso || curRec.modified_date
              }), curHash);
              state[curHash] = patchedRec;
              if (!baseCatalog.records[curHash] || moved || hasCuratedMetadata(patchedRec)) {
                localOverlay[curHash] = patchedRec;
              }
              curRec = patchedRec;
            }
            touchedForSiteBaseline[curHash] = curRec;
            bindLiveFile(curHash, item.file, item.handle, null, curRec, { persistBlob: persistBlobsAllowed, batchSize: totalFiles });
            appendScanLogEntry({
              status: moved ? 'path_updated' : (curRec.status === 'verified' ? 'accounted_verified' : 'accounted_needs'),
              filename: item.file.name,
              location: targetUnc,
              metaNote: moved
                ? ('↻ Path Updated (' + (curRec.status === 'verified' ? 'Verified metadata kept' : 'Needs Metadata') + ')')
                : (curRec.status === 'verified'
                  ? ('✓ Verified & Unchanged · ' + (curRec.title || item.file.name))
                  : '⚠ Tracked & Unchanged — Needs Metadata')
            });
            if ((idx + 1) % 10 === 0) return yieldToUi();
            return;
          }

          var hash = candidateHash;
          if (deletedHashes[hash]) {
            delete deletedHashes[hash];
            deletedCleared = true;
          }
          if (deletedArchive[hash]) {
            delete deletedArchive[hash];
            deletedArchiveCleared = true;
          }
          var existing = state[hash];
          var vaultMatch = !existing
            ? findExistingMetadataMatch({ file_hash: hash, filename: item.file.name, relative_path: relPathVal, source_folder: sourceFolder }, state, baseCatalog.records, metadataVault)
            : null;
          var metaSource = existing || (vaultMatch && hasCuratedMetadata(vaultMatch.record) ? vaultMatch.record : null);

          var needsExtract = shouldExtract && (ext === 'pptx' || ext === 'docx' || ext === 'pdf') && (!metaSource || !metaSource.extracted_text || !metaSource.extracted_text.length);
          var readAndExtractPromise = needsExtract
            ? fileObjToUint8Array(item.file).then(function (u8) {
                var thumbP = (ext === 'pptx' || ext === 'docx')
                  ? extractOfficeThumbnailFromBytes(u8, 40000).catch(function () { return ''; })
                  : Promise.resolve('');
                return Promise.all([extractTextFromBytes(u8, ext), thumbP]).then(function (resPair) {
                  return { bytes: u8, slides: resPair[0], thumb: resPair[1] || '' };
                });
              })
            : Promise.resolve({ bytes: null, slides: null, thumb: '' });

          return readAndExtractPromise.then(function (extRes) {
            var slides = extRes && extRes.slides;
            var u8Bytes = extRes && extRes.bytes;
            var thumbData = (extRes && extRes.thumb) || '';
            var hasExtracted = Boolean(slides && slides.length);
            if (hasExtracted) extractedSlidesCount += 1;

            if (existing) {
              var nextExisting = normalizeRecord(Object.assign({}, existing, {
                filename: item.file.name,
                relative_path: relPathVal,
                source_folder: existing.source_folder || sourceFolder,
                unc_path: targetUnc,
                modified_date: fileModIso,
                extracted_text: hasExtracted ? slides : existing.extracted_text,
                thumbnail_data: thumbData || existing.thumbnail_data
              }), hash);
              bindLiveFile(hash, item.file, item.handle, u8Bytes, nextExisting, { persistBlob: persistBlobsAllowed, batchSize: totalFiles });
              var movedEx = existing.relative_path !== relPathVal;
              if (movedEx) updatedPathCount += 1;
              else accountedCount += 1;
              if (scanSession) scanSession.matchedCatalogHashes[hash] = movedEx ? 'path_updated' : 'unchanged';
              state[hash] = nextExisting;
              localOverlay[hash] = nextExisting;
              touchedForSiteBaseline[hash] = nextExisting;
              appendScanLogEntry({
                status: movedEx ? 'path_updated' : (nextExisting.status === 'verified' ? 'accounted_verified' : 'accounted_needs'),
                filename: item.file.name,
                location: targetUnc,
                metaNote: movedEx
                  ? ('↻ Path Updated (' + (nextExisting.status === 'verified' ? 'Verified metadata kept' : 'Needs Metadata') + ')')
                  : (nextExisting.status === 'verified' ? ('✓ Verified & Unchanged · ' + nextExisting.title) : '⚠ Already Tracked — Needs Metadata')
              });
              return;
            }

            var incomingRec = normalizeRecord({
              file_hash: hash,
              filename: item.file.name,
              relative_path: relPathVal,
              source_folder: sourceFolder,
              unc_path: targetUnc,
              file_type: ext,
              modified_date: fileModIso,
              extracted_text: hasExtracted ? slides : [],
              thumbnail_data: thumbData,
              title: cleanTitleFromFilename(item.file.name),
              status: 'needs_metadata',
              updated_at: ''
            }, hash);
            var mergedRes = metaSource
              ? mergePreservingMetadata(metaSource, incomingRec)
              : { record: incomingRec, metadataRetained: false };
            var finalRec = normalizeRecord(Object.assign({}, mergedRes.record, {
              source_folder: mergedRes.record.source_folder || sourceFolder
            }), hash);
            if (!hasCuratedMetadata(finalRec) && !(metaSource && metaSource.updated_at)) {
              finalRec.updated_at = '';
            }

            if (vaultMatch && vaultMatch.reason === 'relative_path' && vaultMatch.matchedHash && vaultMatch.matchedHash !== hash &&
                state[vaultMatch.matchedHash] && !baseCatalog.records[vaultMatch.matchedHash]) {
              if (hasCuratedMetadata(state[vaultMatch.matchedHash])) recordMetadataSnapshot(state[vaultMatch.matchedHash]);
              delete state[vaultMatch.matchedHash];
              delete localOverlay[vaultMatch.matchedHash];
              delete liveFileMap[vaultMatch.matchedHash];
              delete liveHandleMap[vaultMatch.matchedHash];
              delete cachedBlobHashes[vaultMatch.matchedHash];
              dataStore.deleteFileBlob(vaultMatch.matchedHash);
            }

            bindLiveFile(hash, item.file, item.handle, u8Bytes, finalRec, { persistBlob: persistBlobsAllowed, batchSize: totalFiles });
            state[hash] = finalRec;
            localOverlay[hash] = finalRec;
            touchedForSiteBaseline[hash] = finalRec;
            if (scanSession) scanSession.addedCatalogHashes[hash] = true;
            if (hasCuratedMetadata(finalRec)) recordMetadataSnapshot(finalRec);
            if (mergedRes.metadataRetained) {
              restoredMetaCount += 1;
              appendScanLogEntry({
                status: 'metadata_retained',
                filename: item.file.name,
                location: targetUnc,
                metaNote: '✓ Metadata Retained from Safety Vault · ' + (finalRec.title || item.file.name)
              });
            } else {
              newCount += 1;
              appendScanLogEntry({
                status: 'new',
                filename: item.file.name,
                location: targetUnc,
                metaNote: '★ New File Added — Needs Metadata'
              });
            }
          }).catch(function (err) {
            failedCount += 1;
            appendScanLogEntry({
              status: 'issue',
              filename: item.file && item.file.name ? item.file.name : 'Unknown file',
              location: targetUnc,
              metaNote: 'Skipped during verification',
              detail: err && err.message ? err.message : 'Unreadable file'
            });
          }).then(function () {
            if ((idx + 1) % 10 === 0) return yieldToUi();
          });
        });
      }, Promise.resolve()).then(function () {
        hideScanProgress();
        hideOpenHelpBanner();
        maybeShowPlaceholderUncBanner();
        if (deletedCleared) saveStoredDeleted();
        if (deletedArchiveCleared) saveDeletedArchive();
        saveStoredOverlay();
        saveLastScanMeta({
          scanned_at: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
          folder_name: sourceFolder,
          total_seen: totalFiles,
          new_count: newCount,
          skipped_existing: accountedCount,
          restored_meta: restoredMetaCount
        });

        var isShared = Boolean(sharedFolderMeta && sharedFolderMeta.active);
        var effectiveBaseUnc = !isPlaceholderUncBase(customUncBase)
          ? customUncBase
          : (!isPlaceholderUncBase(baseCatalog.base_unc_path) ? baseCatalog.base_unc_path : '');
        var siteSyncKeys = Object.keys(touchedForSiteBaseline);
        var baselineSyncPromise = (!isShared && (siteApiActive || siteDataDirHandle) && (siteSyncKeys.length || sourceFolder))
          ? syncSiteBaseline({
              action: 'merge',
              records: touchedForSiteBaseline,
              linked_folder: sourceFolder ? {
                folder_name: sourceFolder,
                unc_base: effectiveBaseUnc,
                file_count: Math.max(0, totalFiles - suppressedCount)
              } : null,
              base_unc_path: effectiveBaseUnc,
              drop_demo_samples: true,
              allow_resurrect: false
            }, { syncedHashes: siteSyncKeys })
          : Promise.resolve({ ok: false, skipped: true });

        return baselineSyncPromise.then(function (siteRes) {
          syncStageFolderUi();
          renderCards();
          var aiModal = document.getElementById('llAiBatchModal');
          if (relinkReturnToBatchModal || (aiModal && !aiModal.hidden)) {
            relinkReturnToBatchModal = false;
            getCurrentCopilotBundle();
          }
          var stModal = document.getElementById('llUploadStageModal');
          if (stModal && !stModal.hidden) {
            renderUploadStageUi();
          }

          var wasStopped = Boolean(scanSession && scanSession.cancelled);
          var elapsedSec = scanSession && scanSession.startedAt ? ((Date.now() - scanSession.startedAt) / 1000).toFixed(2) : '0.00';
          var unverifiedCount = Object.keys(state).filter(function (k) { return state[k] && state[k].status !== 'verified'; }).length;
          var savedToSiteNote = (siteRes && siteRes.ok) ? (' · Saved to ' + siteCatalogFile) : '';
          var deletedSkipNote = suppressedCount ? (' · ' + suppressedCount + ' deleted skipped') : '';
          finishScanStatusModal(
            wasStopped
              ? ('Scan Stopped (' + processedCount + ' of ' + totalFiles + ' checked)')
              : ('Folder Verification Complete — ' + totalFiles + ' file(s) checked in ' + elapsedSec + 's'),
            newCount + ' new · ' + accountedCount + ' unchanged/accounted · ' + restoredMetaCount + ' metadata retained' + deletedSkipNote + ' · ' + failedCount + ' skipped/locked' + savedToSiteNote + '.',
            wasStopped ? 'is-warn' : 'is-done',
            unverifiedCount > 0 ? {
              label: 'Filter to Needs Metadata (' + unverifiedCount + ')',
              onClick: function () {
                closeScanStatusModal();
                var sf = document.getElementById('llStatusFilter');
                if (sf) sf.value = 'needs_metadata';
                renderCards();
              }
            } : null
          );

          showToast(
            'Scanned ' + processedCount + ' file(s): ' + newCount + ' new Need Metadata, ' +
            updatedPathCount + ' moved/renamed' +
            (restoredMetaCount ? (', ' + restoredMetaCount + ' metadata recovered from vault') : '') +
            (extractedSlidesCount ? (', ' + extractedSlidesCount + ' extracted in-browser') : '') +
            (suppressedCount ? (', ' + suppressedCount + ' deleted skipped') : '') +
            (failedCount ? (', ' + failedCount + ' skipped') : '') +
            ((siteRes && siteRes.ok) ? (' · Saved to ' + siteCatalogFile + '.') : '. Click "Open File" on scanned cards to open directly.')
          );
        });
      });
    }

    function walkDirectoryHandle(dirHandle, prefix, outList, hooks) {
      var hks = hooks || {};
      if (hks.isCancelled && hks.isCancelled()) return Promise.resolve(outList);
      var folderPath = prefix || (dirHandle && dirHandle.name) || 'Root';
      if (hks.onFolder) hks.onFolder(folderPath);
      var iter = null;
      try {
        iter = dirHandle && typeof dirHandle.values === 'function' ? dirHandle.values() : null;
      } catch (iterErr) {
        if (hks.onError) hks.onError(folderPath, iterErr);
        return Promise.resolve(outList);
      }
      if (!iter) return Promise.resolve(outList);

      var visitedEntries = 0;
      function maybeYield() {
        visitedEntries += 1;
        return (visitedEntries % 8 === 0) ? yieldToUi() : Promise.resolve();
      }

      function nextStep() {
        if (hks.isCancelled && hks.isCancelled()) return Promise.resolve(outList);
        return Promise.resolve(iter.next()).then(function (step) {
          if (!step || step.done) return outList;
          var entry = step.value;
          if (!entry || !entry.name || entry.name.indexOf('~$') === 0 || isIgnoredSegment(entry.name)) {
            return maybeYield().then(nextStep);
          }
          if (hks.onItemVisited) hks.onItemVisited(folderPath, entry.name);
          var rel = prefix ? (prefix + '/' + entry.name) : entry.name;
          if (entry.kind === 'directory') {
            return walkDirectoryHandle(entry, rel, outList, hks).then(function () {
              return maybeYield().then(nextStep);
            }, function (dirErr) {
              if (hks.onError) hks.onError(rel, dirErr);
              return maybeYield().then(nextStep);
            });
          }
          if (entry.kind === 'file' && SUPPORTED_EXT_RE.test(entry.name)) {
            return Promise.resolve(entry.getFile()).then(function (fileObj) {
              outList.push({ relPath: rel, file: fileObj, handle: entry });
              if (hks.onFileFound) hks.onFileFound(rel, outList.length);
            }, function (fileErr) {
              if (hks.onError) hks.onError(rel, fileErr);
            }).then(maybeYield).then(nextStep);
          }
          return maybeYield().then(nextStep);
        }).catch(function (stepErr) {
          if (hks.onError) hks.onError(folderPath, stepErr);
          return outList;
        });
      }
      return nextStep();
    }

    function buildWalkHooks(folderLabel) {
      var folderName = folderLabel || 'Folder';
      var throttleLast = 0;
      return {
        isCancelled: function () { return Boolean(scanSession && scanSession.cancelled); },
        onItemVisited: function (dirPath) {
          if (!scanSession) return;
          scanSession.entriesScanned = (scanSession.entriesScanned || 0) + 1;
          var now = Date.now();
          if (scanSession.totalFound === 0 && (scanSession.entriesScanned === 1 || now - throttleLast > 140)) {
            throttleLast = now;
            updateScanModalProgress(
              0,
              0,
              'Scanning "' + dirPath + '" · ' + scanSession.entriesScanned + ' item(s) checked (' + scanSession.foldersVisited + ' folder(s))',
              true
            );
          }
        },
        onFolder: function (dirPath) {
          if (scanSession) scanSession.foldersVisited += 1;
          var now = Date.now();
          if (now - throttleLast > 80) {
            throttleLast = now;
            var foundNow = scanSession ? scanSession.totalFound : 0;
            updateScanPhase(
              'Step 2/3 · Discovering files in "' + folderName + '"…',
              'Scanning subfolder: ' + dirPath + ' (' + foundNow + ' presentation(s) found so far)',
              'is-running'
            );
            updateScanModalProgress(0, 0, 'Searching "' + dirPath + '" · ' + foundNow + ' file(s) found', true);
          }
        },
        onFileFound: function (relPath, countSoFar) {
          if (scanSession) scanSession.totalFound = countSoFar;
          var now = Date.now();
          if (now - throttleLast > 60 || countSoFar <= 5) {
            throttleLast = now;
            updateScanModalProgress(0, 0, 'Found ' + countSoFar + ' presentation(s)… latest: ' + relPath, true);
          }
        },
        onError: function (relPath, err) {
          appendScanLogEntry({
            status: 'issue',
            filename: String(relPath || '').split('/').pop() || relPath || 'Folder',
            location: String(relPath || ''),
            metaNote: 'Skipped — could not read folder/file',
            detail: err && err.message ? err.message : 'Access denied or locked file'
          });
        }
      };
    }

    function showScanHelpBanner() {
      var banner = document.getElementById('llScanHelpBanner');
      if (banner) banner.hidden = false;
    }

    function hideScanHelpBanner() {
      var banner = document.getElementById('llScanHelpBanner');
      if (banner) banner.hidden = true;
    }

    function triggerInputWithScanModal(inputEl, modalOpts) {
      if (!inputEl) return;
      var mOpts = modalOpts || {};
      openWaitingForPickerModal({
        targetMode: mOpts.targetMode || 'catalog',
        title: mOpts.title || 'Select Folder or Files',
        heading: mOpts.heading || 'Step 1 · Select folder or files in browser dialog…',
        detail: mOpts.detail || 'After choosing a folder, Chrome may spend a few seconds reading subfolder entries before counting begins — zero encryption runs.',
        progressLabel: mOpts.progressLabel || 'Waiting for browser file picker…'
      });
      var waiterToken = scanSession;
      var cleanCancel = function () {
        inputEl.removeEventListener('change', cleanOnChange);
        if (scanSession === waiterToken && scanSession && scanSession.phase === 'waiting_picker') {
          closeScanStatusModal();
        }
      };
      var cleanOnChange = function () {
        inputEl.removeEventListener('cancel', cleanCancel);
      };
      var cleanOnFocus = function () {
        setTimeout(function () {
          if (scanSession === waiterToken && scanSession && scanSession.active && scanSession.phase === 'waiting_picker') {
            scanSession.focusReturned = true;
            updateScanPhase(
              mOpts.readingHeading || 'Step 1 · Reading folder structure from drive…',
              'If you clicked Select/Upload, your browser is collecting filenames across subfolders before verification starts (large or network folders can take a few seconds). Click Cancel if you closed the dialog.',
              'is-running'
            );
            updateScanElapsedUi();
          }
        }, 180);
      };
      inputEl.addEventListener('cancel', cleanCancel, { once: true });
      inputEl.addEventListener('change', cleanOnChange, { once: true });
      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('focus', cleanOnFocus, { once: true });
      }
      inputEl.click();
    }

    function openCompatDrivePicker() {
      hideScanHelpBanner();
      var fallbackInput = document.getElementById('llFallbackDirInput');
      triggerInputWithScanModal(fallbackInput, {
        targetMode: 'catalog',
        title: 'Upload / Scan Folder Into Catalog',
        heading: 'Step 1 · Select folder in Windows dialog…',
        detail: 'Pick any local drive, USB, OneDrive, or network folder. Fast Mode checks filenames & existing catalog entries without encrypting or reading full files.',
        progressLabel: 'Waiting for folder dialog…',
        readingHeading: 'Step 1 · Reading selected folder contents from disk…'
      });
    }

    function openStageManualFolderPicker() {
      var stageFolderIn = document.getElementById('llStageFolderInput');
      triggerInputWithScanModal(stageFolderIn, {
        targetMode: 'stage',
        title: 'Upload Folder & Verify New vs Existing',
        heading: 'Step 1 · Select folder in Windows dialog…',
        detail: 'Fast Mode discerns New files from existing catalog files without duplicating entries or encrypting files. Large folders may take a few seconds to list.',
        progressLabel: 'Waiting for folder dialog…',
        readingHeading: 'Step 1 · Reading selected folder & subfolders from disk…'
      });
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
      syncStageFolderUi();
    }

    function handleStageLinkFolderClick() {
      syncStageLocationFromInput();
      var newOnlyChk = document.getElementById('llStageNewOnlyCheck');
      var newOnly = !newOnlyChk || Boolean(newOnlyChk.checked);
      if (!canUseShowDirectoryPicker(window)) {
        stageCompatFromLink = true;
        showToast('Opening compatibility folder picker (safe on file:// pages)…');
        openStageManualFolderPicker();
        return Promise.resolve();
      }

      openWaitingForPickerModal({
        targetMode: 'stage',
        title: 'Link Folder & Verify Presentations',
        heading: 'Step 1/3 · Select folder in Windows dialog…',
        detail: 'Waiting for folder selection. Fast Mode checks filenames, locations & existing metadata without encrypting or reading full files.',
        progressLabel: 'Waiting for browser folder dialog…',
        onSwitchManual: function () {
          stageCompatFromLink = true;
          openStageManualFolderPicker();
        }
      });
      var waiterToken = scanSession;

      var pickerPromise;
      try {
        pickerPromise = Promise.resolve(window.showDirectoryPicker({ mode: 'read' }));
      } catch (syncErr) {
        pickerPromise = Promise.reject(syncErr);
      }
      return pickerPromise.then(function (handle) {
        if (scanSession !== waiterToken || (scanSession && scanSession.cancelled)) return;
        if (!handle) {
          closeScanStatusModal();
          return;
        }
        hideScanHelpBanner();
        activeDirHandle = handle;
        savedDirHandle = handle;
        if (scanSession) scanSession.phase = 'scanning';
        setScanSwitchManualVisible(false);
        syncSavedFolderUi('Connected folder: "' + handle.name + '" — fast scan active.');
        handleStore.save(handle).then(function (persisted) {
          dirHandlePersisted = persisted;
          if (savedDirHandle === handle && persisted) {
            syncSavedFolderUi('Connected folder: "' + handle.name + '" (saved for 1-click rescan across sessions).');
          }
        });
        updateScanPhase(
          'Step 2/3 · Scanning "' + handle.name + '"…',
          'Walking folder tree for .pptx, .pdf, and .docx presentations (zero file-content encryption)…',
          'is-running'
        );
        return walkDirectoryHandle(handle, '', [], buildWalkHooks(handle.name)).then(function (items) {
          if (scanSession !== waiterToken) return;
          return stageDiscoveredFiles(items, {
            newOnly: newOnly,
            isRescan: true,
            isFolderScan: true,
            folderName: handle.name,
            keepStatusModalOpen: true
          });
        });
      }).catch(function (err) {
        if (scanSession !== waiterToken) return;
        if (err && err.name === 'AbortError') {
          closeScanStatusModal();
          return;
        }
        var reason = (err && err.message) ? err.message : 'Browser blocked direct folder access on this drive root or share.';
        showScanFallbackInModal(reason, 'stage');
        showToast('Direct folder access blocked — click "Open Compatibility Folder Picker" in the popup.');
      });
    }

    function handleStageRescanFolderClick() {
      syncStageLocationFromInput();
      var newOnlyChk = document.getElementById('llStageNewOnlyCheck');
      var newOnly = !newOnlyChk || Boolean(newOnlyChk.checked);
      if (!savedDirHandle) {
        var uncIn = document.getElementById('llStageUncBaseInput');
        var locTxt = (uncIn && stripOuterQuotes(uncIn.value)) || '';
        if (locTxt && !isPlaceholderUncBase(locTxt) && typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          try { navigator.clipboard.writeText(locTxt); } catch (_cpErr) { /* ignore */ }
        }
        return handleStageLinkFolderClick();
      }
      var targetHandle = savedDirHandle;
      var folderTitle = targetHandle.name || 'Saved Folder';
      openWaitingForPickerModal({
        targetMode: 'stage',
        title: 'Rescan "' + folderTitle + '" for New Files',
        heading: 'Step 1/3 · Verifying folder permission for "' + folderTitle + '"…',
        detail: 'Requesting read access to detect newly added files while keeping existing metadata untouched.',
        progressLabel: 'Checking read permission…',
        onSwitchManual: function () {
          stageCompatFromLink = true;
          openStageManualFolderPicker();
        }
      });
      var waiterToken = scanSession;

      return ensureDirectoryPermission(targetHandle, 'read').then(function (perm) {
        if (scanSession !== waiterToken || (scanSession && scanSession.cancelled)) return;
        if (!perm || !perm.granted) {
          showScanFallbackInModal(
            'Read permission for "' + folderTitle + '" was declined or expired. Use Compatibility Mode below or re-link the folder.',
            'stage'
          );
          showToast('Permission to read "' + folderTitle + '" was not granted.');
          return;
        }
        hideScanHelpBanner();
        activeDirHandle = targetHandle;
        if (scanSession) scanSession.phase = 'scanning';
        setScanSwitchManualVisible(false);
        updateScanPhase(
          'Step 2/3 · Scanning "' + folderTitle + '"…',
          'Checking for newly added .pptx, .pdf, and .docx files…',
          'is-running'
        );
        return walkDirectoryHandle(targetHandle, '', [], buildWalkHooks(folderTitle)).then(function (items) {
          if (scanSession !== waiterToken) return;
          return stageDiscoveredFiles(items, {
            newOnly: newOnly,
            isRescan: true,
            isFolderScan: true,
            folderName: folderTitle,
            keepStatusModalOpen: true
          });
        });
      }).catch(function (err) {
        if (scanSession !== waiterToken) return;
        showScanFallbackInModal(
          'Saved folder "' + folderTitle + '" could not be reached (' + ((err && err.message) || 'check VPN/network share or pick the folder again') + ').',
          'stage'
        );
        showToast('Saved folder "' + folderTitle + '" could not be reached — check network/VPN or re-link.');
      });
    }

    function syncSharedFolderBarUi() {
      var bar = document.getElementById('llSharedFolderBar');
      var titleEl = document.getElementById('llSharedFolderTitle');
      var badgeEl = document.getElementById('llSharedFolderBadge');
      var detailEl = document.getElementById('llSharedFolderDetail');
      var baselineBtn = document.getElementById('llBaselineLinkFolderBtn');
      var refreshBaselineBtn = document.getElementById('llRefreshSiteBaselineBtn');
      var saveWebsiteDataBtn = document.getElementById('llSaveWebsiteDataBtn');
      var linkedFoldersEl = document.getElementById('llLinkedFoldersList');
      var advSyncMenu = document.getElementById('llAdvancedSyncMenu');
      var advSyncDrop = document.getElementById('llAdvancedSyncMenuDropdown');
      var advSyncBtn = document.getElementById('llAdvancedSyncMenuBtn');
      var connectBtn = document.getElementById('llConnectSharedFolderBtn');
      var syncBtn = document.getElementById('llSyncSharedFolderBtn');
      var compatBtn = document.getElementById('llSharedCompatPickerBtn');
      var saveCatalogBtn = document.getElementById('llSaveSharedCatalogBtn');
      var disconnectBtn = document.getElementById('llDisconnectSharedFolderBtn');
      var connEl = document.getElementById('llFolderConnStatus');
      var count = Object.keys(state || {}).length;

      function hideAdvSyncMenu() {
        if (advSyncMenu) advSyncMenu.hidden = true;
        if (advSyncDrop) advSyncDrop.hidden = true;
        if (advSyncBtn) advSyncBtn.setAttribute('aria-expanded', 'false');
      }

      if (!bar) return;
      bar.classList.remove('is-local', 'is-pending', 'is-synced', 'is-readonly');

      if (linkedFoldersEl) {
        var linkedList = Array.isArray(baseCatalog && baseCatalog.linked_folders) ? baseCatalog.linked_folders : [];
        linkedFoldersEl.replaceChildren();
        if (linkedList.length && !(sharedFolderMeta && sharedFolderMeta.active)) {
          linkedFoldersEl.hidden = false;
          linkedFoldersEl.appendChild(el('span', 'll-linked-folders-label', 'Linked Folders:'));
          linkedList.forEach(function (lf) {
            var labelText = (lf.folder_name || lf.unc_base || 'Linked Folder') +
              (lf.file_count ? (' (' + lf.file_count + ')') : '');
            var chip = el('span', 'll-linked-folder-chip', labelText);
            if (lf.unc_base) {
              chip.title = lf.unc_base + (lf.last_synced_at ? (' · Synced ' + lf.last_synced_at.slice(0, 16).replace('T', ' ') + ' UTC') : '');
            }
            linkedFoldersEl.appendChild(chip);
          });
        } else {
          linkedFoldersEl.hidden = true;
        }
      }

      if (sharedFolderMeta && sharedFolderMeta.active) {
        var fName = sharedFolderMeta.folderName || 'Shared Folder';
        var syncStamp = sharedFolderMeta.lastSyncedAt ? sharedFolderMeta.lastSyncedAt.slice(0, 16).replace('T', ' ') + ' UTC' : '';
        hideLiveUpdateNotice();
        hideAdvSyncMenu();
        if (baselineBtn) baselineBtn.hidden = true;
        if (refreshBaselineBtn) refreshBaselineBtn.hidden = true;
        if (saveWebsiteDataBtn) saveWebsiteDataBtn.hidden = true;
        if (!activeDirHandle && sharedFolderMeta.mode === 'fsa') {
          bar.classList.add('is-pending');
          if (titleEl) titleEl.textContent = 'Shared Folder: "' + fName + '" (Click Sync Now to refresh)';
          if (badgeEl) badgeEl.textContent = 'Cached · ' + count + ' lessons';
          if (detailEl) {
            detailEl.textContent = 'Showing last synced shared catalog' +
              (syncStamp ? (' (' + syncStamp + ')') : '') +
              '. Click "↻ Sync Now" to pull teammate updates and enable direct Open File.';
          }
          if (connectBtn) connectBtn.hidden = true;
          if (syncBtn) syncBtn.hidden = false;
          if (compatBtn) compatBtn.hidden = false;
          if (saveCatalogBtn) saveCatalogBtn.hidden = false;
          if (disconnectBtn) disconnectBtn.hidden = false;
        } else if (sharedFolderMeta.writable) {
          bar.classList.add('is-synced');
          if (titleEl) titleEl.textContent = 'Shared Folder Synced: "' + fName + '"';
          if (badgeEl) badgeEl.textContent = 'Read / Write · ' + count + ' lessons';
          if (detailEl) {
            detailEl.textContent = 'Team edits, deletes & ' + SHARED_CATALOG_FILENAME + ' save directly into "' + fName + '"' +
              (syncStamp ? (' (last synced ' + syncStamp + ')') : '') + '.';
          }
          if (connectBtn) connectBtn.hidden = true;
          if (syncBtn) syncBtn.hidden = false;
          if (compatBtn) compatBtn.hidden = true;
          if (saveCatalogBtn) saveCatalogBtn.hidden = false;
          if (disconnectBtn) disconnectBtn.hidden = false;
        } else {
          bar.classList.add('is-readonly');
          var modeText = sharedFolderMeta.mode === 'compat' ? 'Compatibility Mode' : 'Read-Only';
          if (titleEl) titleEl.textContent = 'Shared Folder Linked: "' + fName + '" (' + modeText + ')';
          if (badgeEl) badgeEl.textContent = modeText + ' · ' + count + ' lessons';
          if (detailEl) {
            detailEl.textContent = 'Loaded ' + (sharedFolderMeta.catalogFile || 'shared folder') +
              (syncStamp ? (' (' + syncStamp + ')') : '') +
              '. Edits download a _contributions JSON or can be exported via Save ' + SHARED_CATALOG_FILENAME + '.';
          }
          if (connectBtn) connectBtn.hidden = sharedFolderMeta.mode !== 'compat';
          if (syncBtn) syncBtn.hidden = !savedDirHandle;
          if (compatBtn) compatBtn.hidden = false;
          if (saveCatalogBtn) saveCatalogBtn.hidden = false;
          if (disconnectBtn) disconnectBtn.hidden = false;
        }
        if (connEl) {
          connEl.textContent = 'Shared Folder Mode active ("' + fName + '") — ' +
            (sharedFolderMeta.writable
              ? ('read/write sync enabled (' + SHARED_CATALOG_FILENAME + ' + _contributions/).')
              : 'read-only / compatibility view.');
        }
        return;
      }

      if (siteApiActive) {
        bar.classList.add('is-synced');
        if (titleEl) titleEl.textContent = 'Team Baseline Active — auto-saving to ' + siteCatalogFile;
        if (badgeEl) badgeEl.textContent = 'Site Baseline · ' + count + ' lessons';
        if (detailEl) {
          detailEl.textContent = 'Zero-setup mode: every visitor & Incognito session automatically loads ' +
            siteCatalogFile + '. Link any folder, edit, or delete to save into the shared baseline.';
        }
        if (baselineBtn) baselineBtn.hidden = false;
        if (refreshBaselineBtn) refreshBaselineBtn.hidden = false;
        if (saveWebsiteDataBtn) saveWebsiteDataBtn.hidden = true;
        if (advSyncMenu) advSyncMenu.hidden = false;
        if (connectBtn) connectBtn.hidden = true;
        if (syncBtn) syncBtn.hidden = true;
        if (compatBtn) compatBtn.hidden = true;
        if (saveCatalogBtn) saveCatalogBtn.hidden = true;
        if (disconnectBtn) disconnectBtn.hidden = true;
        if (connEl && !savedDirHandle) {
          connEl.textContent = 'Team Baseline auto-save active — linked folders and edits persist directly to ' + siteCatalogFile + '.';
        }
        return;
      }

      hideAdvSyncMenu();
      bar.classList.add('is-local');
      if (titleEl) titleEl.textContent = 'Local Browser Mode — connect a shared Windows / OneDrive folder for a team-wide list';
      if (badgeEl) badgeEl.textContent = 'Local Mode · ' + count + ' lessons';
      if (detailEl) {
        detailEl.textContent = 'Everyone who connects the same shared folder loads its shared ' +
          SHARED_CATALOG_FILENAME + ' + _contributions/*.json instead of per-browser drafts (works in Incognito too).';
      }
      if (baselineBtn) baselineBtn.hidden = false;
      if (refreshBaselineBtn) refreshBaselineBtn.hidden = true;
      if (saveWebsiteDataBtn) saveWebsiteDataBtn.hidden = false;
      if (connectBtn) connectBtn.hidden = false;
      if (syncBtn) syncBtn.hidden = true;
      if (compatBtn) compatBtn.hidden = false;
      if (saveCatalogBtn) saveCatalogBtn.hidden = true;
      if (disconnectBtn) disconnectBtn.hidden = true;
      if (connEl && !savedDirHandle) {
        connEl.textContent = 'Zero-server mode active (catalog loaded from data/lessons_catalog.js). Scan or connect a shared folder to sync _contributions JSON.';
      }
    }

    function openSharedCompatPicker() {
      var sharedIn = document.getElementById('llSharedCompatInput');
      if (!sharedIn) {
        openCompatDrivePicker();
        return;
      }
      triggerInputWithScanModal(sharedIn, {
        targetMode: 'shared',
        title: 'Sync Shared Folder (Compatibility Mode)',
        heading: 'Step 1 · Select shared folder in Windows / OneDrive dialog…',
        detail: 'Pick your shared Windows/OneDrive folder. Reads ' + SHARED_CATALOG_FILENAME + ', _contributions/*.json, and presentation filenames without encrypting files.',
        progressLabel: 'Waiting for folder dialog…',
        readingHeading: 'Step 1 · Reading shared folder contents from disk…'
      });
    }

    function finalizeSharedFolderSyncResult(merged, items, handle, options) {
      var opts = options || {};
      if (opts.syncEpoch !== undefined && opts.syncEpoch !== sharedSyncEpoch) {
        return Promise.resolve(null);
      }
      var folderName = opts.folderName || (handle && handle.name) || 'Shared Folder';
      var writable = Boolean(opts.writable);
      var mode = opts.mode || 'fsa';
      var catalogFile = opts.catalogFile || '';
      var silent = Boolean(opts.silent);

      if (merged.baseUncPath && !isPlaceholderUncBase(merged.baseUncPath) && isPlaceholderUncBase(customUncBase)) {
        customUncBase = merged.baseUncPath;
        storedUncBase = merged.baseUncPath;
        copilotLocation = merged.baseUncPath;
        saveStoredUnc(customUncBase);
        saveStoredCopilotLocation(copilotLocation);
        var mainUncIn = document.getElementById('llUncBaseInput');
        if (mainUncIn) mainUncIn.value = customUncBase;
        var quickUncIn = document.getElementById('llQuickUncInput');
        if (quickUncIn) quickUncIn.value = customUncBase;
        var stageUncIn = document.getElementById('llStageUncBaseInput');
        if (stageUncIn) stageUncIn.value = customUncBase;
        var batchLocIn = document.getElementById('llCopilotLocationInput');
        if (batchLocIn) batchLocIn.value = customUncBase;
      }

      liveFileMap = {};
      liveHandleMap = {};
      (items || []).forEach(function (it) {
        if (!it || !it.file) return;
        var rk = normRelKey(it.relPath);
        var targetH = (merged.matchedByRelPath && rk && merged.matchedByRelPath[rk]) || '';
        if (!targetH) {
          var m = findExistingRecordMatch({ relative_path: it.relPath, filename: it.file.name }, merged.records);
          if (m) targetH = m.hash;
        }
        if (targetH && merged.records[targetH]) {
          bindLiveFile(targetH, it.file, it.handle || null, null, merged.records[targetH], {
            persistBlob: false,
            batchSize: (items && items.length) || 0
          });
        }
      });

      sharedCatalogRecords = merged.records;
      sharedDeletedTombstones = merged.tombstones;
      sharedFolderMeta = {
        active: true,
        folderName: folderName,
        lastSyncedAt: new Date().toISOString(),
        writable: writable,
        mode: mode,
        catalogFile: catalogFile || SHARED_CATALOG_FILENAME,
        recordCount: Object.keys(merged.records).length,
        contributionsApplied: (merged.stats && merged.stats.contributionsApplied) || 0
      };

      state = buildLiveRecords();
      sharedFolderMeta.recordCount = Object.keys(state).length;
      seedVaultFromMaps();
      saveMetadataVault();
      saveSharedFolderState();
      saveLastScanMeta({
        scanned_at: sharedFolderMeta.lastSyncedAt.replace(/\.\d+Z$/, 'Z'),
        folder_name: folderName,
        total_seen: (items || []).length,
        new_count: (merged.stats && merged.stats.newOnDisk) || 0,
        skipped_existing: (merged.stats && merged.stats.matchedOnDisk) || 0,
        restored_meta: (merged.stats && merged.stats.rescuedLocalMeta) || 0
      });
      hideOpenHelpBanner();
      maybeShowPlaceholderUncBanner();
      syncSavedFolderUi(
        'Connected shared folder: "' + folderName + '"' +
        (writable ? ' — edits & deletes sync directly to ' + SHARED_CATALOG_FILENAME + ' + _contributions/.' : ' (' + (mode === 'compat' ? 'Compatibility Mode' : 'Read-Only') + ').')
      );
      syncSharedFolderBarUi();
      syncStageFolderUi();
      renderCards();
      var aiModal = document.getElementById('llAiBatchModal');
      if (aiModal && !aiModal.hidden) getCurrentCopilotBundle();
      var bkModal = document.getElementById('llBackupModal');
      if (bkModal && !bkModal.hidden) renderBackupModalUi();

      var writePromise = Promise.resolve(false);
      var shouldWriteSnapshot = Boolean(
        writable &&
        handle &&
        typeof handle.getFileHandle === 'function' &&
        (!opts.hadSharedCatalog || catalogFile !== SHARED_CATALOG_FILENAME || merged.dirty)
      );
      if (shouldWriteSnapshot) {
        var payload = buildSharedCatalogJsonPayload(state, {
          folderName: folderName,
          baseUncPath: merged.baseUncPath || customUncBase,
          tombstones: sharedDeletedTombstones
        });
        writePromise = writeFileToDirHandle(handle, SHARED_CATALOG_FILENAME, JSON.stringify(payload, null, 2) + '\n').then(function (ok) {
          if (opts.syncEpoch !== undefined && opts.syncEpoch !== sharedSyncEpoch) return false;
          if (ok) {
            sharedFolderMeta.lastSyncedAt = payload.generated_at;
            sharedFolderMeta.catalogFile = SHARED_CATALOG_FILENAME;
            saveSharedFolderState();
            syncSharedFolderBarUi();
            syncStatsAndQueue();
          }
          return ok;
        });
      }

      var siteMergePromise = Promise.resolve({ ok: false, skipped: true });
      if (siteApiActive) {
        var taggedForSite = {};
        Object.keys(merged.records || {}).forEach(function (k) {
          var sr = merged.records[k];
          if (!sr) return;
          taggedForSite[k] = normalizeRecord(Object.assign({}, sr, {
            source_folder: sr.source_folder || folderName
          }), k);
        });
        var siteHasReal = Object.keys(taggedForSite).some(function (k) { return !isDemoSampleHash(k); });
        siteMergePromise = syncSiteBaseline({
          action: 'merge',
          records: taggedForSite,
          linked_folder: folderName ? {
            folder_name: folderName,
            unc_base: merged.baseUncPath || (isPlaceholderUncBase(customUncBase) ? '' : customUncBase),
            file_count: Object.keys(taggedForSite).length
          } : null,
          base_unc_path: merged.baseUncPath || (isPlaceholderUncBase(customUncBase) ? '' : customUncBase),
          drop_demo_samples: siteHasReal,
          allow_resurrect: false
        }, { syncedHashes: Object.keys(taggedForSite) });
      }

      return Promise.all([writePromise, siteMergePromise]).then(function (pair) {
        var wroteSnapshot = Boolean(pair && pair[0]);
        var siteRes = pair && pair[1];
        if (opts.syncEpoch !== undefined && opts.syncEpoch !== sharedSyncEpoch) return null;
        var st = merged.stats || {};
        if (!silent) {
          if (scanSession) {
            ensureScanCatalogSnapshot();
            Object.keys(state).forEach(function (h) {
              var rec = state[h];
              if (!rec) return;
              var entryStatus = rec.status === 'verified' ? 'accounted_verified' : 'accounted_needs';
              if (Array.isArray(scanSession.entries) && scanSession.entries.length < 300) {
                appendScanLogEntry({
                  status: entryStatus,
                  filename: rec.filename || rec.title || h.slice(0, 8),
                  location: rec.unc_path || rec.relative_path || '',
                  metaNote: rec.status === 'verified'
                    ? ('✓ Verified · ' + (rec.title || rec.filename))
                    : '⚠ Needs Metadata'
                });
              }
            });
          }
          var totalActive = Object.keys(state).length;
          var verTotal = Object.keys(state).filter(function (k) { return state[k] && state[k].status === 'verified'; }).length;
          var summaryDetail = totalActive + ' shared lessons (' + verTotal + ' verified)' +
            (st.contributionsApplied ? (' · ' + st.contributionsApplied + ' contribution(s) merged') : '') +
            (st.newOnDisk ? (' · ' + st.newOnDisk + ' new on disk') : '') +
            (st.rescuedLocalMeta ? (' · ' + st.rescuedLocalMeta + ' local metadata rescued') : '') +
            (st.duplicatesCollapsed ? (' · ' + st.duplicatesCollapsed + ' duplicates collapsed') : '') +
            (st.suppressedDeleted ? (' · ' + st.suppressedDeleted + ' deleted hidden') : '') +
            (wroteSnapshot ? (' · Saved ' + SHARED_CATALOG_FILENAME) : '') +
            ((siteRes && siteRes.ok) ? (' · Saved to ' + siteCatalogFile) : '');

          finishScanStatusModal(
            'Shared Folder Synced — "' + folderName + '"',
            summaryDetail,
            'is-done',
            null
          );
          showToast('Synced "' + folderName + '": ' + summaryDetail);
        }
        return { records: state, stats: st, wroteSnapshot: wroteSnapshot };
      });
    }

    function runSharedFolderSyncWithHandle(handle, options) {
      var opts = options || {};
      var silent = Boolean(opts.silent);
      var myEpoch = (opts.syncEpoch !== undefined) ? opts.syncEpoch : sharedSyncEpoch;
      var folderName = (handle && handle.name) || (sharedFolderMeta && sharedFolderMeta.folderName) || 'Shared Folder';
      var waiterToken = scanSession;

      if (!silent) {
        updateScanPhase(
          'Step 1/3 · Reading shared catalog & _contributions in "' + folderName + '"…',
          'Checking ' + SHARED_CATALOG_FILENAME + ' and teammate contributions…',
          'is-running'
        );
      }

      return readSharedArtifactsFromDirHandle(handle).then(function (artifacts) {
        if (myEpoch !== sharedSyncEpoch) return null;
        if (!silent && scanSession !== waiterToken) return null;
        if (!silent) {
          updateScanPhase(
            'Step 2/3 · Scanning "' + folderName + '" for presentations…',
            'Walking folder tree for .pptx, .pdf, and .docx files (zero file encryption)…',
            'is-running'
          );
        }
        return walkDirectoryHandle(handle, '', [], silent ? {} : buildWalkHooks(folderName)).then(function (items) {
          if (myEpoch !== sharedSyncEpoch) return null;
          if (!silent && scanSession !== waiterToken) return null;
          if (!silent) {
            updateScanPhase(
              'Step 3/3 · Reconciling shared catalog & teammate edits…',
              'Merging ' + ((artifacts && artifacts.contributionFiles && artifacts.contributionFiles.length) || 0) + ' contribution file(s) with ' + items.length + ' on-disk file(s)…',
              'is-running'
            );
          }
          var discoveredMeta = items.map(function (it) {
            return {
              relPath: it.relPath,
              filename: it.file && it.file.name,
              size: it.file && it.file.size,
              lastModified: it.file && it.file.lastModified
            };
          });
          var merged = mergeSharedFolderCatalog({
            sharedCatalog: artifacts && artifacts.sharedCatalog,
            contributionFiles: (artifacts && artifacts.contributionFiles) || [],
            discoveredFiles: discoveredMeta,
            localVault: metadataVault,
            localOverlay: localOverlay,
            uncBase: customUncBase,
            authoritative: true
          });

          var writablePromise;
          if (opts.writable !== undefined) {
            writablePromise = Promise.resolve(Boolean(opts.writable));
          } else if (typeof handle.queryPermission === 'function') {
            writablePromise = Promise.resolve(handle.queryPermission({ mode: 'readwrite' })).then(function (st) {
              return st === 'granted';
            }).catch(function () { return false; });
          } else {
            writablePromise = Promise.resolve(true);
          }

          return writablePromise.then(function (isWritable) {
            if (myEpoch !== sharedSyncEpoch) return null;
            return finalizeSharedFolderSyncResult(merged, items, handle, {
              folderName: folderName,
              writable: isWritable,
              mode: 'fsa',
              catalogFile: (artifacts && artifacts.catalogFilename) || '',
              hadSharedCatalog: Boolean(artifacts && artifacts.sharedCatalog && artifacts.sharedCatalog.ok),
              silent: silent,
              syncEpoch: myEpoch
            });
          });
        });
      });
    }

    function connectAndSyncSharedFolder() {
      if (!canUseShowDirectoryPicker(window)) {
        openSharedCompatPicker();
        return Promise.resolve();
      }
      sharedSyncEpoch += 1;
      var myEpoch = sharedSyncEpoch;
      openWaitingForPickerModal({
        targetMode: 'shared',
        title: 'Connect & Sync Shared Folder',
        heading: 'Step 1/3 · Select shared folder in Windows / OneDrive dialog…',
        detail: 'Choose your team shared folder (e.g. \\\\server\\share\\Presentations or OneDrive folder). Reads ' + SHARED_CATALOG_FILENAME + ', _contributions/*.json, and presentations.',
        progressLabel: 'Waiting for browser folder dialog…',
        onSwitchManual: function () {
          openSharedCompatPicker();
        }
      });
      var waiterToken = scanSession;

      var pickerPromise;
      try {
        pickerPromise = Promise.resolve(window.showDirectoryPicker({ mode: 'readwrite' })).catch(function (rwErr) {
          if (rwErr && rwErr.name === 'AbortError') throw rwErr;
          return window.showDirectoryPicker({ mode: 'read' });
        });
      } catch (syncErr) {
        pickerPromise = Promise.reject(syncErr);
      }

      return pickerPromise.then(function (handle) {
        if (myEpoch !== sharedSyncEpoch || scanSession !== waiterToken || (scanSession && scanSession.cancelled)) return;
        if (!handle) {
          closeScanStatusModal();
          return;
        }
        hideScanHelpBanner();
        activeDirHandle = handle;
        savedDirHandle = handle;
        if (scanSession) scanSession.phase = 'scanning';
        setScanSwitchManualVisible(false);
        handleStore.save(handle).then(function (persisted) {
          dirHandlePersisted = persisted;
        });

        var rwCheck = typeof handle.queryPermission === 'function'
          ? Promise.resolve(handle.queryPermission({ mode: 'readwrite' })).then(function (st) { return st === 'granted'; }).catch(function () { return false; })
          : Promise.resolve(true);

        return rwCheck.then(function (isWritable) {
          if (myEpoch !== sharedSyncEpoch) return null;
          return runSharedFolderSyncWithHandle(handle, { writable: isWritable, silent: false, syncEpoch: myEpoch });
        });
      }).catch(function (err) {
        if (myEpoch !== sharedSyncEpoch || scanSession !== waiterToken) return;
        if (err && err.name === 'AbortError') {
          closeScanStatusModal();
          return;
        }
        var reason = (err && err.message) ? err.message : 'Browser blocked direct folder access on this drive root or share.';
        showScanFallbackInModal(reason, 'shared');
        showToast('Direct folder access blocked — click "Open Compatibility Folder Picker" in the popup.');
      });
    }

    function syncSavedSharedFolder() {
      if (!savedDirHandle) {
        return connectAndSyncSharedFolder();
      }
      sharedSyncEpoch += 1;
      var myEpoch = sharedSyncEpoch;
      var targetHandle = savedDirHandle;
      var folderTitle = targetHandle.name || (sharedFolderMeta && sharedFolderMeta.folderName) || 'Shared Folder';
      openWaitingForPickerModal({
        targetMode: 'shared',
        title: 'Sync Shared Folder "' + folderTitle + '"',
        heading: 'Step 1/3 · Verifying access to "' + folderTitle + '"…',
        detail: 'Checking folder permissions and pulling shared catalog + _contributions updates…',
        progressLabel: 'Checking folder permission…',
        onSwitchManual: function () {
          openSharedCompatPicker();
        }
      });
      var waiterToken = scanSession;
      return ensureDirectoryPermission(targetHandle, 'readwrite').then(function (perm) {
        if (myEpoch !== sharedSyncEpoch || scanSession !== waiterToken || (scanSession && scanSession.cancelled)) return;
        if (!perm || !perm.granted) {
          showScanFallbackInModal(
            'Permission to read "' + folderTitle + '" was not granted. Use Compatibility Mode below or reconnect the folder.',
            'shared'
          );
          showToast('Permission to read "' + folderTitle + '" was not granted.');
          return;
        }
        hideScanHelpBanner();
        activeDirHandle = targetHandle;
        if (scanSession) scanSession.phase = 'scanning';
        setScanSwitchManualVisible(false);
        return runSharedFolderSyncWithHandle(targetHandle, {
          writable: perm.mode === 'readwrite',
          silent: false,
          syncEpoch: myEpoch
        });
      }).catch(function (err) {
        if (myEpoch !== sharedSyncEpoch || scanSession !== waiterToken) return;
        showScanFallbackInModal(
          'Shared folder "' + folderTitle + '" could not be reached (' + ((err && err.message) || 'check VPN or mapped drive') + ').',
          'shared'
        );
        showToast('Shared folder "' + folderTitle + '" could not be reached — check network/VPN or reconnect.');
      });
    }

    function handleSharedCompatDirChange(event) {
      var files = Array.prototype.slice.call((event.target && event.target.files) || []);
      event.target.value = '';
      if (!files.length) {
        if (scanSession && scanSession.phase === 'waiting_picker') closeScanStatusModal();
        return;
      }
      sharedSyncEpoch += 1;
      var myEpoch = sharedSyncEpoch;
      hideScanHelpBanner();
      var hadActiveModal = Boolean(scanSession && scanSession.active);
      var entries = extractSharedFolderEntriesFromFileList(files);
      var folderTitle = entries.folderName || 'Shared Folder';

      if (!hadActiveModal) {
        openScanStatusModal({
          targetMode: 'shared',
          title: 'Syncing Shared Folder "' + folderTitle + '"',
          heading: 'Reading shared catalog & contributions…',
          detail: 'Fast Mode (Compatibility Picker) — zero encryption.',
          progressLabel: 'Reading files…',
          indeterminate: true
        });
      } else {
        if (scanSession) {
          scanSession.phase = 'scanning';
          scanSession.active = true;
        }
        updateScanPhase(
          'Step 2/3 · Reading shared catalog & contributions…',
          'Found ' + entries.presentations.length + ' presentation(s), ' + entries.catalogFiles.length + ' catalog file(s), ' + entries.contributionFiles.length + ' contribution(s)…',
          'is-running'
        );
      }

      var catalogPromise = entries.catalogFiles.length
        ? entries.catalogFiles[0].file.text().then(function (txt) {
            return { catalog: parseSharedCatalogPayload(txt), filename: entries.catalogFiles[0].relPath };
          }).catch(function () {
            return { catalog: null, filename: '' };
          })
        : Promise.resolve({ catalog: null, filename: '' });

      var contribPromises = entries.contributionFiles.map(function (cf) {
        return cf.file.text().then(function (txt) {
          return {
            filename: cf.filename,
            text: txt,
            lastModifiedIso: cf.file.lastModified ? new Date(cf.file.lastModified).toISOString().replace(/\.\d+Z$/, 'Z') : ''
          };
        }).catch(function () {
          return null;
        });
      });

      return Promise.all([catalogPromise, Promise.all(contribPromises)]).then(function (res) {
        if (myEpoch !== sharedSyncEpoch) return null;
        var catInfo = res[0];
        var contribList = (res[1] || []).filter(Boolean);
        var discoveredMeta = entries.presentations.map(function (it) {
          return {
            relPath: it.relPath,
            filename: it.file.name,
            size: it.file.size,
            lastModified: it.file.lastModified
          };
        });
        var merged = mergeSharedFolderCatalog({
          sharedCatalog: catInfo.catalog,
          contributionFiles: contribList,
          discoveredFiles: discoveredMeta,
          localVault: metadataVault,
          localOverlay: localOverlay,
          uncBase: customUncBase,
          authoritative: true
        });
        return finalizeSharedFolderSyncResult(merged, entries.presentations, null, {
          folderName: folderTitle,
          writable: false,
          mode: 'compat',
          catalogFile: catInfo.filename,
          hadSharedCatalog: Boolean(catInfo.catalog && catInfo.catalog.ok),
          silent: false,
          syncEpoch: myEpoch
        });
      });
    }

    function disconnectSharedFolder() {
      sharedSyncEpoch += 1;
      var disconnectEpoch = sharedSyncEpoch;
      sharedFolderMeta = { active: false };
      sharedCatalogRecords = {};
      sharedDeletedTombstones = {};
      activeDirHandle = null;
      savedDirHandle = null;
      dirHandlePersisted = false;
      liveFileMap = {};
      liveHandleMap = {};
      dataStore.deleteKv(DATA_SHARED_CATALOG_KEY);
      dataStore.deleteKv(DATA_SHARED_DELETED_KEY);
      saveSharedFolderState();
      state = buildLiveRecords();
      syncSavedFolderUi('Zero-server mode active (catalog loaded from data/lessons_catalog.js). Scan or connect a shared folder to sync _contributions JSON.');
      syncSharedFolderBarUi();
      syncStageFolderUi();
      renderCards();
      showToast('Disconnected Shared Folder — returned to local catalog mode.');
      return handleStore.clear().then(function () {
        if (disconnectEpoch !== sharedSyncEpoch) return;
        syncSharedFolderBarUi();
      });
    }

    function saveOrDownloadSharedCatalog() {
      var payload = buildSharedCatalogJsonPayload(state, {
        folderName: (sharedFolderMeta && sharedFolderMeta.folderName) || (activeDirHandle && activeDirHandle.name) || '',
        baseUncPath: customUncBase,
        tombstones: sharedDeletedTombstones
      });
      var jsonStr = JSON.stringify(payload, null, 2) + '\n';
      if (activeDirHandle && typeof activeDirHandle.getFileHandle === 'function') {
        return writeFileToDirHandle(activeDirHandle, SHARED_CATALOG_FILENAME, jsonStr).then(function (ok) {
          if (ok) {
            if (sharedFolderMeta && sharedFolderMeta.active) {
              sharedFolderMeta.lastSyncedAt = payload.generated_at;
              sharedFolderMeta.writable = true;
              sharedFolderMeta.catalogFile = SHARED_CATALOG_FILENAME;
              sharedFolderMeta.recordCount = payload.stats.total;
              saveSharedFolderState();
              syncSharedFolderBarUi();
              syncStatsAndQueue();
            }
            showToast('Saved ' + SHARED_CATALOG_FILENAME + ' directly into "' + (activeDirHandle.name || 'Shared Folder') + '".');
            return true;
          }
          downloadTextFile(SHARED_CATALOG_FILENAME, jsonStr, 'application/json;charset=utf-8');
          showToast('Folder is read-only — downloaded ' + SHARED_CATALOG_FILENAME + ' to place in your shared folder.');
          return false;
        });
      }
      downloadTextFile(SHARED_CATALOG_FILENAME, jsonStr, 'application/json;charset=utf-8');
      showToast('Downloaded ' + SHARED_CATALOG_FILENAME + ' — copy into your shared folder root.');
      return Promise.resolve(false);
    }

    function mergeSharedArtifactsIntoLocalState(artifacts) {
      if (!artifacts) return false;
      var hasCat = Boolean(artifacts.sharedCatalog && artifacts.sharedCatalog.ok);
      var hasContribs = Boolean(artifacts.contributionFiles && artifacts.contributionFiles.length);
      if (!hasCat && !hasContribs) return false;
      var merged = mergeSharedFolderCatalog({
        sharedCatalog: hasCat ? artifacts.sharedCatalog : null,
        contributionFiles: artifacts.contributionFiles || [],
        uncBase: customUncBase
      });
      var changed = false;
      Object.keys(merged.records || {}).forEach(function (h) {
        var r = merged.records[h];
        if (!r || isRecordSuppressedByTombstone(r, merged.tombstones)) return;
        if (!hasCuratedMetadata(r)) return;
        var existingMatch = findExistingRecordMatch(r, state);
        if (existingMatch && existingMatch.record) {
          var prev = existingMatch.record;
          var nextRec = mergePreservingMetadata(prev, Object.assign({}, r, { file_hash: existingMatch.hash })).record;
          if (recordMetadataFingerprint(nextRec) !== recordMetadataFingerprint(prev)) {
            state[existingMatch.hash] = nextRec;
            localOverlay[existingMatch.hash] = nextRec;
            recordMetadataSnapshot(nextRec);
            changed = true;
          }
        } else {
          state[h] = r;
          localOverlay[h] = r;
          recordMetadataSnapshot(r);
          changed = true;
        }
      });
      if (changed) saveStoredOverlay();
      return changed;
    }

    function handleScanFolderClick() {
      if (!canUseShowDirectoryPicker(window)) {
        openCompatDrivePicker();
        return;
      }
      openWaitingForPickerModal({
        targetMode: 'catalog',
        title: 'Scan Folder Into Catalog',
        heading: 'Step 1/3 · Select folder in Windows dialog…',
        detail: 'Waiting for folder selection. Fast Mode checks filenames, locations & existing metadata without encrypting files.',
        progressLabel: 'Waiting for browser folder dialog…',
        onSwitchManual: function () {
          openCompatDrivePicker();
        }
      });
      var waiterToken = scanSession;
      var pickerPromise;
      try {
        pickerPromise = Promise.resolve(window.showDirectoryPicker({ mode: 'read' }));
      } catch (syncErr) {
        pickerPromise = Promise.reject(syncErr);
      }
      pickerPromise.then(function (handle) {
        if (scanSession !== waiterToken || (scanSession && scanSession.cancelled)) return;
        if (!handle) {
          closeScanStatusModal();
          return;
        }
        hideScanHelpBanner();
        activeDirHandle = handle;
        savedDirHandle = handle;
        if (scanSession) scanSession.phase = 'scanning';
        setScanSwitchManualVisible(false);
        syncSavedFolderUi('Connected folder: "' + handle.name + '" — saving edits writes JSON directly to _contributions/.');
        handleStore.save(handle).then(function (persisted) {
          dirHandlePersisted = persisted;
          if (savedDirHandle === handle && persisted) {
            syncSavedFolderUi('Connected folder: "' + handle.name + '" (saved for 1-click rescan across sessions) — saving edits writes JSON directly to _contributions/.');
          }
        });
        updateScanPhase(
          'Step 2/3 · Scanning "' + handle.name + '"…',
          'Walking folder tree for .pptx, .pdf, and .docx presentations (zero file-content encryption)…',
          'is-running'
        );
        return Promise.all([
          walkDirectoryHandle(handle, '', [], buildWalkHooks(handle.name)),
          readSharedArtifactsFromDirHandle(handle).catch(function () { return null; })
        ]).then(function (res) {
          if (scanSession !== waiterToken) return;
          var items = res[0];
          var artifacts = res[1];
          if (artifacts) mergeSharedArtifactsIntoLocalState(artifacts);
          return ingestDiscoveredFiles(items, {
            folderName: handle.name,
            isFolderScan: true,
            extractText: false,
            keepStatusModalOpen: true
          });
        });
      }).catch(function (err) {
        if (scanSession !== waiterToken) return;
        showScanHelpBanner();
        if (err && err.name === 'AbortError') {
          closeScanStatusModal();
          return;
        }
        var reason = (err && err.message) ? err.message : 'Chrome blocked direct folder access on this drive root.';
        showScanFallbackInModal(reason, 'catalog');
        showToast('Chrome blocked direct folder access (or permission denied). Use "Browse Drive / Share" below or drag & drop files onto the page.');
      });
    }

    function handleRescanSavedFolderClick() {
      if (sharedFolderMeta && sharedFolderMeta.active) {
        return syncSavedSharedFolder();
      }
      if (!savedDirHandle) {
        handleScanFolderClick();
        return Promise.resolve();
      }
      var targetHandle = savedDirHandle;
      var folderTitle = targetHandle.name || 'Saved Folder';
      openWaitingForPickerModal({
        targetMode: 'catalog',
        title: 'Rescan "' + folderTitle + '"',
        heading: 'Step 1/3 · Verifying folder permission for "' + folderTitle + '"…',
        detail: 'Requesting read access and checking files & metadata…',
        progressLabel: 'Checking read permission…',
        onSwitchManual: function () {
          openCompatDrivePicker();
        }
      });
      var waiterToken = scanSession;
      return ensureDirectoryPermission(targetHandle, 'read').then(function (perm) {
        if (scanSession !== waiterToken || (scanSession && scanSession.cancelled)) return;
        if (!perm || !perm.granted) {
          showScanFallbackInModal(
            'Permission to read "' + folderTitle + '" was not granted. Use Compatibility Mode below or scan the folder again.',
            'catalog'
          );
          showToast('Permission to read "' + folderTitle + '" was not granted. Click again to allow or choose another folder.');
          return;
        }
        hideScanHelpBanner();
        activeDirHandle = targetHandle;
        if (scanSession) scanSession.phase = 'scanning';
        setScanSwitchManualVisible(false);
        syncSavedFolderUi(
          'Rescanned folder: "' + folderTitle + '"' +
          (perm.mode === 'readwrite' ? ' — saving edits writes JSON directly to _contributions/.' : ' (read-only access).')
        );
        updateScanPhase(
          'Step 2/3 · Scanning "' + folderTitle + '"…',
          'Checking folder contents against existing catalog metadata…',
          'is-running'
        );
        return Promise.all([
          walkDirectoryHandle(targetHandle, '', [], buildWalkHooks(folderTitle)),
          readSharedArtifactsFromDirHandle(targetHandle).catch(function () { return null; })
        ]).then(function (res) {
          if (scanSession !== waiterToken) return;
          var items = res[0];
          var artifacts = res[1];
          if (artifacts) mergeSharedArtifactsIntoLocalState(artifacts);
          return ingestDiscoveredFiles(items, {
            folderName: folderTitle,
            isFolderScan: true,
            extractText: false,
            keepStatusModalOpen: true
          });
        });
      }).catch(function (err) {
        if (scanSession !== waiterToken) return;
        showScanFallbackInModal(
          'Saved folder "' + folderTitle + '" could not be reached (' + ((err && err.message) || 'check VPN or mapped drive') + ').',
          'catalog'
        );
        showToast('Saved folder "' + folderTitle + '" could not be reached — check VPN/mapped drive or click "Scan Folder for New Files" to pick another folder.');
      });
    }

    function handleForgetSavedFolderClick() {
      savedDirHandle = null;
      activeDirHandle = null;
      dirHandlePersisted = false;
      return handleStore.clear().then(function () {
        syncSavedFolderUi('Zero-server mode active (catalog loaded from data/lessons_catalog.js). Scan a folder to enable direct _contributions JSON writes.');
        syncSharedFolderBarUi();
        showToast('Cleared saved folder from browser storage.');
      });
    }

    function restoreSavedDirHandle() {
      var restoreEpoch = sharedSyncEpoch;
      return handleStore.load().then(function (handle) {
        if (restoreEpoch !== sharedSyncEpoch) return null;
        if (!handle || savedDirHandle) {
          syncSharedFolderBarUi();
          return null;
        }
        savedDirHandle = handle;
        dirHandlePersisted = true;
        syncSavedFolderUi(
          'Saved folder remembered: "' + (handle.name || 'Saved Folder') + '" — click "' +
          formatSavedFolderLabel(handle.name) + '" in the top bar for 1-click rescan & live Open File access.'
        );
        syncSharedFolderBarUi();
        if (sharedFolderMeta && sharedFolderMeta.active && typeof handle.queryPermission === 'function') {
          Promise.resolve(handle.queryPermission({ mode: 'read' })).then(function (permState) {
            if (restoreEpoch !== sharedSyncEpoch || !sharedFolderMeta || !sharedFolderMeta.active) return;
            if (permState !== 'granted') return;
            activeDirHandle = handle;
            return Promise.resolve(handle.queryPermission({ mode: 'readwrite' })).then(function (rwState) {
              if (restoreEpoch !== sharedSyncEpoch || !sharedFolderMeta || !sharedFolderMeta.active) return null;
              return runSharedFolderSyncWithHandle(handle, {
                writable: rwState === 'granted',
                silent: true,
                syncEpoch: restoreEpoch
              });
            }).catch(function () {
              if (restoreEpoch !== sharedSyncEpoch || !sharedFolderMeta || !sharedFolderMeta.active) return null;
              return runSharedFolderSyncWithHandle(handle, {
                writable: false,
                silent: true,
                syncEpoch: restoreEpoch
              });
            });
          }).catch(function () { /* ignore background permission check error */ });
        }
        return handle;
      });
    }

    function handleFallbackDirChange(event) {
      var files = Array.prototype.slice.call((event.target && event.target.files) || []);
      event.target.value = '';
      if (!files.length) {
        if (scanSession && scanSession.phase === 'waiting_picker') closeScanStatusModal();
        return;
      }
      hideScanHelpBanner();
      var hadActiveModal = Boolean(scanSession && scanSession.active && scanSession.targetMode === 'catalog');
      var items = extractRelativePathsFromFileList(files);
      var pickedName = (files[0] && files[0].webkitRelativePath ? files[0].webkitRelativePath.split('/')[0] : '');
      if (!items.length) {
        if (hadActiveModal) {
          finishScanStatusModal(
            'Scan Complete — 0 Presentation Files Found',
            'Checked ' + files.length + ' item(s) in "' + (pickedName || 'selected folder') + '" — no supported .pptx, .pdf, or .docx files found.',
            'is-warn',
            null
          );
        }
        showToast('No .pptx, .pdf, or .docx presentations found in that selection.');
        return;
      }
      ingestDiscoveredFiles(items, {
        isFolderScan: items.length > 5,
        folderName: pickedName,
        keepStatusModalOpen: hadActiveModal
      });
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
        if (entries.length === 1 && entries[0].isDirectory && typeof entries[0].createReader === 'function') {
          var rootReader = entries[0].createReader();
          return readAllDirectoryEntries(rootReader).then(function (children) {
            return children.reduce(function (chain, child) {
              return chain.then(function () {
                return walkWebkitEntry(child, '', outList);
              });
            }, Promise.resolve());
          }).then(function () {
            return outList;
          });
        }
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
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('storage', function (e) {
        if (e && (e.key === THEME_STORAGE_KEY || e.key === null)) {
          applyTheme((e && e.newValue) || 'system');
        }
      });
    }
    document.getElementById('llScanFolderBtn').addEventListener('click', handleScanFolderClick);
    var rescanSavedBtn = document.getElementById('llRescanSavedBtn');
    if (rescanSavedBtn) rescanSavedBtn.addEventListener('click', handleRescanSavedFolderClick);
    document.getElementById('llFallbackDirInput').addEventListener('change', handleFallbackDirChange);

    var baselineLinkBtn = document.getElementById('llBaselineLinkFolderBtn');
    if (baselineLinkBtn) baselineLinkBtn.addEventListener('click', handleScanFolderClick);
    var refreshBaselineBtnEl = document.getElementById('llRefreshSiteBaselineBtn');
    if (refreshBaselineBtnEl) refreshBaselineBtnEl.addEventListener('click', refreshSiteBaseline);
    var saveWebsiteDataBtnEl = document.getElementById('llSaveWebsiteDataBtn');
    if (saveWebsiteDataBtnEl) saveWebsiteDataBtnEl.addEventListener('click', saveToWebsiteDataFolder);

    var sharedCompatIn = document.getElementById('llSharedCompatInput');
    if (sharedCompatIn) sharedCompatIn.addEventListener('change', handleSharedCompatDirChange);
    var menuConnectSharedBtn = document.getElementById('llMenuConnectSharedBtn');
    if (menuConnectSharedBtn) menuConnectSharedBtn.addEventListener('click', connectAndSyncSharedFolder);
    var connectSharedFolderBtn = document.getElementById('llConnectSharedFolderBtn');
    if (connectSharedFolderBtn) connectSharedFolderBtn.addEventListener('click', connectAndSyncSharedFolder);
    var syncSharedFolderBtn = document.getElementById('llSyncSharedFolderBtn');
    if (syncSharedFolderBtn) syncSharedFolderBtn.addEventListener('click', syncSavedSharedFolder);
    var sharedCompatPickerBtn = document.getElementById('llSharedCompatPickerBtn');
    if (sharedCompatPickerBtn) sharedCompatPickerBtn.addEventListener('click', openSharedCompatPicker);
    var saveSharedCatalogBtn = document.getElementById('llSaveSharedCatalogBtn');
    if (saveSharedCatalogBtn) saveSharedCatalogBtn.addEventListener('click', saveOrDownloadSharedCatalog);
    var disconnectSharedFolderBtn = document.getElementById('llDisconnectSharedFolderBtn');
    if (disconnectSharedFolderBtn) disconnectSharedFolderBtn.addEventListener('click', disconnectSharedFolder);
    var cleanDuplicatesBtn = document.getElementById('llCleanDuplicatesBtn');
    if (cleanDuplicatesBtn) cleanDuplicatesBtn.addEventListener('click', runDeduplicateAndReport);

    var compatScanBtn = document.getElementById('llCompatScanBtn');
    if (compatScanBtn) compatScanBtn.addEventListener('click', openCompatDrivePicker);

    var compatScanInlineBtn = document.getElementById('llCompatScanInlineBtn');
    if (compatScanInlineBtn) compatScanInlineBtn.addEventListener('click', openCompatDrivePicker);

    var dismissScanHelpBtn = document.getElementById('llDismissScanHelpBtn');
    if (dismissScanHelpBtn) dismissScanHelpBtn.addEventListener('click', hideScanHelpBanner);

    var importMenuWrap = document.getElementById('llImportMenu');
    var importMenuBtn = document.getElementById('llImportMenuBtn');
    var importMenuDrop = document.getElementById('llImportMenuDropdown');
    function closeImportMenu() {
      if (importMenuDrop) importMenuDrop.hidden = true;
      if (importMenuBtn) importMenuBtn.setAttribute('aria-expanded', 'false');
    }
    if (importMenuBtn && importMenuDrop) {
      importMenuBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        var nextOpen = Boolean(importMenuDrop.hidden);
        importMenuDrop.hidden = !nextOpen;
        importMenuBtn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
      });
      Array.prototype.forEach.call(importMenuDrop.querySelectorAll('.ll-menu-btn'), function (menuBtn) {
        menuBtn.addEventListener('click', function () {
          closeImportMenu();
        });
      });
      document.addEventListener('click', function (e) {
        if (!importMenuDrop.hidden && importMenuWrap && !importMenuWrap.contains(e.target)) {
          closeImportMenu();
        }
      });
    }

    var advSyncMenuWrap = document.getElementById('llAdvancedSyncMenu');
    var advSyncMenuBtn = document.getElementById('llAdvancedSyncMenuBtn');
    var advSyncMenuDrop = document.getElementById('llAdvancedSyncMenuDropdown');
    function closeAdvSyncMenu() {
      if (advSyncMenuDrop) advSyncMenuDrop.hidden = true;
      if (advSyncMenuBtn) advSyncMenuBtn.setAttribute('aria-expanded', 'false');
    }
    if (advSyncMenuBtn && advSyncMenuDrop) {
      advSyncMenuBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        var nextOpen = Boolean(advSyncMenuDrop.hidden);
        advSyncMenuDrop.hidden = !nextOpen;
        advSyncMenuBtn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
      });
      Array.prototype.forEach.call(advSyncMenuDrop.querySelectorAll('.ll-menu-btn'), function (menuBtn) {
        menuBtn.addEventListener('click', function () {
          closeAdvSyncMenu();
        });
      });
      document.addEventListener('click', function (e) {
        if (!advSyncMenuDrop.hidden && advSyncMenuWrap && !advSyncMenuWrap.contains(e.target)) {
          closeAdvSyncMenu();
        }
      });
    }
    var advConnectSharedBtn = document.getElementById('llAdvConnectSharedBtn');
    if (advConnectSharedBtn) advConnectSharedBtn.addEventListener('click', connectAndSyncSharedFolder);
    var advCompatSharedBtn = document.getElementById('llAdvCompatSharedBtn');
    if (advCompatSharedBtn) advCompatSharedBtn.addEventListener('click', openSharedCompatPicker);
    var advSaveDataBtn = document.getElementById('llAdvSaveDataBtn');
    if (advSaveDataBtn) advSaveDataBtn.addEventListener('click', saveToWebsiteDataFolder);

    var applyLiveUpdateBtn = document.getElementById('llApplyLiveUpdateBtn');
    if (applyLiveUpdateBtn) {
      applyLiveUpdateBtn.addEventListener('click', function () {
        refreshSiteBaseline({ reason: 'live' });
      });
    }

    // Pre-Upload Copilot Intake Wizard wiring
    var uploadFilesBtn = document.getElementById('llUploadFilesBtn');
    if (uploadFilesBtn) uploadFilesBtn.addEventListener('click', openUploadStageModal);
    var toolbarUploadBtn = document.getElementById('llToolbarUploadBtn');
    if (toolbarUploadBtn) toolbarUploadBtn.addEventListener('click', openUploadStageModal);
    var topBatchHubBtn = document.getElementById('llTopBatchHubBtn');
    if (topBatchHubBtn) topBatchHubBtn.addEventListener('click', openAiBatchModal);

    var stageSwitchToBatchHubBtn = document.getElementById('llStageSwitchToBatchHubBtn');
    if (stageSwitchToBatchHubBtn) {
      stageSwitchToBatchHubBtn.addEventListener('click', function () {
        closeUploadStageModal();
        openAiBatchModal();
      });
    }
    var batchSwitchToUploadBtn = document.getElementById('llBatchSwitchToUploadBtn');
    if (batchSwitchToUploadBtn) {
      batchSwitchToUploadBtn.addEventListener('click', function () {
        closeAiBatchModal();
        openUploadStageModal();
      });
    }

    var stageLoadUnverifiedBtn = document.getElementById('llStageLoadUnverifiedBtn');
    if (stageLoadUnverifiedBtn) {
      stageLoadUnverifiedBtn.addEventListener('click', loadUnverifiedCatalogIntoStaged);
    }

    var stageCompatFromLink = false;
    var stageUncBaseInput = document.getElementById('llStageUncBaseInput');
    if (stageUncBaseInput) {
      var onStageLocChange = function () {
        var val = stripOuterQuotes(stageUncBaseInput.value);
        Object.keys(stagedFilesMap).forEach(function (h) {
          var rec = stagedFilesMap[h] && stagedFilesMap[h].record;
          if (rec) {
            rec.unc_path = buildUncPath(val, rec.relative_path || rec.filename);
          }
        });
        syncStageFolderUi();
        renderUploadStageUi();
      };
      stageUncBaseInput.addEventListener('input', onStageLocChange);
      stageUncBaseInput.addEventListener('change', onStageLocChange);
    }
    var stageSaveLocBtn = document.getElementById('llStageSaveLocBtn');
    if (stageSaveLocBtn) {
      stageSaveLocBtn.addEventListener('click', function () {
        var val = stageUncBaseInput ? stripOuterQuotes(stageUncBaseInput.value) : '';
        applyBaseUncPath(val);
        renderUploadStageUi();
      });
    }
    var stageCopyLocBtn = document.getElementById('llStageCopyLocBtn');
    if (stageCopyLocBtn) {
      stageCopyLocBtn.addEventListener('click', function () {
        var val = (stageUncBaseInput && stripOuterQuotes(stageUncBaseInput.value)) || customUncBase;
        copyText(val, 'Copied folder / server path "' + val + '" to clipboard.');
      });
    }
    var stageLinkFolderBtn = document.getElementById('llStageLinkFolderBtn');
    if (stageLinkFolderBtn) {
      stageLinkFolderBtn.addEventListener('click', function () {
        stageCompatFromLink = true;
        handleStageLinkFolderClick();
      });
    }
    var stageRescanFolderBtn = document.getElementById('llStageRescanFolderBtn');
    if (stageRescanFolderBtn) {
      stageRescanFolderBtn.addEventListener('click', function () {
        stageCompatFromLink = true;
        handleStageRescanFolderClick();
      });
    }

    var stagePickFilesBtn = document.getElementById('llStagePickFilesBtn');
    var stageFilesInput = document.getElementById('llStageFilesInput');
    if (stagePickFilesBtn && stageFilesInput) {
      stagePickFilesBtn.addEventListener('click', function () {
        triggerInputWithScanModal(stageFilesInput, {
          targetMode: 'stage',
          title: 'Select Presentation Files',
          heading: 'Step 1 · Select presentation files in dialog…',
          detail: 'Waiting for file selection. Fast Mode checks filenames & existing metadata immediately without full-file encryption.',
          progressLabel: 'Waiting for file picker…'
        });
      });
      stageFilesInput.addEventListener('change', function (e) {
        var files = Array.prototype.slice.call((e.target && e.target.files) || []);
        e.target.value = '';
        if (!files.length) {
          if (scanSession && scanSession.phase === 'waiting_picker') closeScanStatusModal();
          return;
        }
        stageDiscoveredFiles(extractRelativePathsFromFileList(files), {
          keepStatusModalOpen: Boolean(scanSession && scanSession.active && scanSession.targetMode === 'stage')
        });
      });
    }

    var stagePickFolderBtn = document.getElementById('llStagePickFolderBtn');
    var stageFolderInput = document.getElementById('llStageFolderInput');
    if (stagePickFolderBtn && stageFolderInput) {
      stagePickFolderBtn.addEventListener('click', function () {
        stageCompatFromLink = false;
        openStageManualFolderPicker();
      });
      stageFolderInput.addEventListener('change', function (e) {
        var files = Array.prototype.slice.call((e.target && e.target.files) || []);
        e.target.value = '';
        stageCompatFromLink = false;
        if (!files.length) {
          if (scanSession && scanSession.phase === 'waiting_picker') closeScanStatusModal();
          return;
        }
        var items = extractRelativePathsFromFileList(files);
        var pickedName = (files[0] && files[0].webkitRelativePath ? files[0].webkitRelativePath.split('/')[0] : '');
        var newOnlyChk = document.getElementById('llStageNewOnlyCheck');
        stageDiscoveredFiles(items, {
          newOnly: !newOnlyChk || Boolean(newOnlyChk.checked),
          isRescan: true,
          isFolderScan: true,
          folderName: pickedName,
          keepStatusModalOpen: Boolean(scanSession && scanSession.active && scanSession.targetMode === 'stage')
        });
      });
    }

    var stageDropZone = document.getElementById('llStageDropZone');
    if (stageDropZone) {
      var stageDragDepth = 0;
      stageDropZone.addEventListener('dragenter', function (e) {
        if (!e.dataTransfer || (e.dataTransfer.types && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') === -1)) return;
        e.preventDefault();
        e.stopPropagation();
        stageDragDepth += 1;
        stageDropZone.classList.add('is-drag-over');
      });
      stageDropZone.addEventListener('dragover', function (e) {
        if (!e.dataTransfer || (e.dataTransfer.types && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') === -1)) return;
        e.preventDefault();
        e.stopPropagation();
        stageDropZone.classList.add('is-drag-over');
      });
      stageDropZone.addEventListener('dragleave', function (e) {
        if (!e.dataTransfer || (e.dataTransfer.types && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') === -1)) return;
        stageDragDepth = Math.max(0, stageDragDepth - 1);
        if (stageDragDepth === 0 || e.target === stageDropZone) {
          stageDropZone.classList.remove('is-drag-over');
        }
      });
      stageDropZone.addEventListener('drop', function (e) {
        stageDragDepth = 0;
        stageDropZone.classList.remove('is-drag-over');
        if (!e.dataTransfer) return;
        var hasFiles = (e.dataTransfer.items && e.dataTransfer.items.length) || (e.dataTransfer.files && e.dataTransfer.files.length);
        if (!hasFiles) return;
        e.preventDefault();
        e.stopPropagation();
        extractDroppedItemsFromDataTransfer(e.dataTransfer).then(function (dropped) {
          return stageDiscoveredFiles(dropped, { isFolderScan: dropped.length > 5 });
        });
      });
    }

    var stageClearBtn = document.getElementById('llStageClearBtn');
    if (stageClearBtn) {
      stageClearBtn.addEventListener('click', function () {
        stagedFilesMap = {};
        excludedStageHashes = {};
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
        if (stageModeSelect.value === 'digest_packet' || stageModeSelect.value === 'embedded_text') {
          ensureStagedTextExtracted();
        }
      });
    }
    var stageExtractTextCheck = document.getElementById('llStageExtractTextCheck');
    if (stageExtractTextCheck) {
      stageExtractTextCheck.addEventListener('change', function () {
        if (stageExtractTextCheck.checked) {
          ensureStagedTextExtracted();
        }
        renderUploadStageUi();
      });
    }
    var stageChunkSelect = document.getElementById('llStageChunkSizeSelect');
    var stageCustomChunkIn = document.getElementById('llStageCustomChunkInput');
    if (stageChunkSelect) {
      stageChunkSelect.addEventListener('change', function () {
        if (stageCustomChunkIn) stageCustomChunkIn.value = '';
        stagedChunkIndex = 0;
        renderUploadStageUi();
      });
    }
    if (stageCustomChunkIn) {
      var onStageCustomChunk = function () {
        stagedChunkIndex = 0;
        renderUploadStageUi();
      };
      stageCustomChunkIn.addEventListener('input', onStageCustomChunk);
      stageCustomChunkIn.addEventListener('change', onStageCustomChunk);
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
    var stageDownloadZipBtn = document.getElementById('llStageDownloadZipBtn');
    if (stageDownloadZipBtn) {
      stageDownloadZipBtn.addEventListener('click', function () {
        var bundle = getStagedBundle();
        if (!bundle.items.length) return;
        downloadBatchAsZip(bundle, excludedStageHashes, stagedFilesMap);
      });
    }
    var stageDownloadIndivBtn = document.getElementById('llStageDownloadIndividualBtn');
    if (stageDownloadIndivBtn) {
      stageDownloadIndivBtn.addEventListener('click', function () {
        var bundle = getStagedBundle();
        if (!bundle.items.length) return;
        downloadBatchIndividually(bundle, excludedStageHashes, stagedFilesMap);
      });
    }
    var stageCopyPromptBtn = document.getElementById('llStageCopyPromptBtn');
    if (stageCopyPromptBtn) {
      stageCopyPromptBtn.addEventListener('click', function () {
        var bundle = getStagedBundle();
        if (!bundle.items.length) return;
        copyText(
          bundle.promptText,
          'Copied Copilot prompt for ' + bundle.firstId + '–' + bundle.lastId + ' — attach files & paste into Windows Copilot!'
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
    var stageApplyNextBtn = document.getElementById('llStageApplyNextBtn');
    if (stageApplyNextBtn) {
      stageApplyNextBtn.addEventListener('click', function () {
        applyReplyToStagedQueue({ copyNextPrompt: true });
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
        extractDroppedItemsFromDataTransfer(e.dataTransfer).then(function (dropped) {
          return stageDiscoveredFiles(dropped, { isFolderScan: dropped.length > 5 });
        });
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
    function openClearConfirmModal(purgeVault) {
      var modal = document.getElementById('llClearConfirmModal');
      var vaultCheck = document.getElementById('llClearAlsoVaultCheck');
      var titleEl = document.getElementById('llClearConfirmTitle');
      var confirmBtn = document.getElementById('llConfirmClearOverlayBtn');
      if (!modal) return;
      var wantVault = Boolean(purgeVault);
      if (vaultCheck) vaultCheck.checked = wantVault;
      if (titleEl) {
        titleEl.textContent = wantVault
          ? 'Permanently purge Safety Vault & scan drafts?'
          : 'Clear browser scan drafts?';
      }
      if (confirmBtn) {
        confirmBtn.textContent = wantVault ? 'Yes, Purge Vault & Drafts' : 'Yes, Clear Drafts';
      }
      modal.hidden = false;
      var cancelBtn = document.getElementById('llCancelClearOverlayBtn');
      if (cancelBtn) cancelBtn.focus();
    }

    function closeClearConfirmModal() {
      var modal = document.getElementById('llClearConfirmModal');
      if (modal) modal.hidden = true;
    }

    function executeConfirmedClearLocalOverlay() {
      var vaultCheck = document.getElementById('llClearAlsoVaultCheck');
      var alsoVault = Boolean(vaultCheck && vaultCheck.checked);
      localOverlay = {};
      deletedHashes = {};
      lastScanMeta = null;
      cachedBlobHashes = {};
      liveFileMap = {};
      liveHandleMap = {};
      saveStoredDeleted();
      saveLastScanMeta(null);
      saveStoredOverlay();
      dataStore.clearOverlay();
      dataStore.clearBlobs();
      if (alsoVault) {
        deletedArchive = {};
        metadataVault = {};
        saveDeletedArchive();
        saveMetadataVault();
        dataStore.deleteKv(DATA_VAULT_KEY);
        dataStore.deleteKv(DATA_DELETED_ARCHIVE_KEY);
      }
      closeClearConfirmModal();
      state = buildLiveRecords();
      syncStageFolderUi();
      renderCards();
      var bkModal = document.getElementById('llBackupModal');
      if (bkModal && !bkModal.hidden) renderBackupModalUi();
      showToast(
        alsoVault
          ? 'Cleared browser-scanned drafts and purged Safety Vault & deleted archive.'
          : 'Cleared browser-scanned drafts & restored catalog items (Safety Vault preserved).'
      );
    }

    document.getElementById('llClearLocalOverlayBtn').addEventListener('click', function () {
      openClearConfirmModal(false);
    });
    var purgeVaultBtn = document.getElementById('llPurgeVaultBtn');
    if (purgeVaultBtn) {
      purgeVaultBtn.addEventListener('click', function () {
        openClearConfirmModal(true);
      });
    }
    var clearAlsoVaultCheck = document.getElementById('llClearAlsoVaultCheck');
    if (clearAlsoVaultCheck) {
      clearAlsoVaultCheck.addEventListener('change', function () {
        var titleEl = document.getElementById('llClearConfirmTitle');
        var confirmBtn = document.getElementById('llConfirmClearOverlayBtn');
        var wantVault = Boolean(clearAlsoVaultCheck.checked);
        if (titleEl) {
          titleEl.textContent = wantVault
            ? 'Permanently purge Safety Vault & scan drafts?'
            : 'Clear browser scan drafts?';
        }
        if (confirmBtn) {
          confirmBtn.textContent = wantVault ? 'Yes, Purge Vault & Drafts' : 'Yes, Clear Drafts';
        }
      });
    }
    var confirmClearOverlayBtn = document.getElementById('llConfirmClearOverlayBtn');
    if (confirmClearOverlayBtn) {
      confirmClearOverlayBtn.addEventListener('click', executeConfirmedClearLocalOverlay);
    }
    var cancelClearOverlayBtn = document.getElementById('llCancelClearOverlayBtn');
    if (cancelClearOverlayBtn) {
      cancelClearOverlayBtn.addEventListener('click', closeClearConfirmModal);
    }
    var closeClearConfirmBtn = document.getElementById('llCloseClearConfirmBtn');
    if (closeClearConfirmBtn) {
      closeClearConfirmBtn.addEventListener('click', closeClearConfirmModal);
    }
    var clearConfirmModalEl = document.getElementById('llClearConfirmModal');
    if (clearConfirmModalEl) {
      clearConfirmModalEl.addEventListener('click', function (e) {
        if (e.target === e.currentTarget) closeClearConfirmModal();
      });
    }
    var restoreDeletedBtn = document.getElementById('llRestoreDeletedBtn');
    if (restoreDeletedBtn) {
      restoreDeletedBtn.addEventListener('click', function () {
        restoreAllDeletedRecords();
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
    var aiBatchInputBox = document.getElementById('llAiBatchInput');
    if (aiBatchInputBox) {
      var aiBatchPreviewTimer = null;
      aiBatchInputBox.addEventListener('input', function () {
        if (aiBatchPreviewTimer) clearTimeout(aiBatchPreviewTimer);
        if (!aiBatchInputBox.value.trim()) {
          pendingAiBatchPlan = null;
          renderAiBatchPreview(null);
          var st = document.getElementById('llAiBatchStatus');
          if (st) { st.textContent = ''; st.classList.remove('is-error'); }
          return;
        }
        aiBatchPreviewTimer = setTimeout(previewAiBatchText, 240);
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
    var copilotCustomChunkIn = document.getElementById('llCopilotCustomChunkInput');
    if (copilotChunkSelect) {
      copilotChunkSelect.addEventListener('change', function () {
        if (copilotCustomChunkIn) copilotCustomChunkIn.value = '';
        copilotChunkIndex = 0;
        getCurrentCopilotBundle();
      });
    }
    if (copilotCustomChunkIn) {
      var onCopilotCustomChunk = function () {
        copilotChunkIndex = 0;
        getCurrentCopilotBundle();
      };
      copilotCustomChunkIn.addEventListener('input', onCopilotCustomChunk);
      copilotCustomChunkIn.addEventListener('change', onCopilotCustomChunk);
    }
    var copilotBatchJumpSel = document.getElementById('llCopilotBatchJumpSelect');
    if (copilotBatchJumpSel) {
      copilotBatchJumpSel.addEventListener('change', function (e) {
        copilotChunkIndex = Math.max(0, parseInt(e.target.value, 10) || 0);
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
    var dlBatchZipBtn = document.getElementById('llDownloadBatchZipBtn');
    if (dlBatchZipBtn) {
      dlBatchZipBtn.addEventListener('click', function () {
        var bundle = getCurrentCopilotBundle();
        if (!bundle.totalUnverified) return;
        downloadBatchAsZip(bundle, excludedBatchHashes);
      });
    }
    var dlBatchIndivBtn = document.getElementById('llDownloadBatchIndividualBtn');
    if (dlBatchIndivBtn) {
      dlBatchIndivBtn.addEventListener('click', function () {
        var bundle = getCurrentCopilotBundle();
        if (!bundle.totalUnverified) return;
        downloadBatchIndividually(bundle, excludedBatchHashes);
      });
    }
    var dlBatchScriptBtn = document.getElementById('llDownloadBatchScriptBtn');
    if (dlBatchScriptBtn) {
      dlBatchScriptBtn.addEventListener('click', function () {
        var bundle = getCurrentCopilotBundle();
        if (!bundle.totalUnverified) return;
        var batName = 'collect_batch_' + (bundle.chunkIndex + 1) + '_' + bundle.firstId + '-' + bundle.lastId + '.bat';
        downloadTextFile(batName, bundle.batchCollectorBat, 'text/plain;charset=utf-8');
        showToast('Downloaded ' + batName + ' — double-click to copy this batch into its own folder.');
      });
    }
    var copyBatchFilenamesBtn = document.getElementById('llCopyBatchFilenamesBtn');
    if (copyBatchFilenamesBtn) {
      copyBatchFilenamesBtn.addEventListener('click', function () {
        var bundle = getCurrentCopilotBundle();
        var selected = (bundle.items || []).filter(function (it) {
          return it && it.record && !excludedBatchHashes[it.record.file_hash];
        });
        if (!selected.length) return;
        var listTxt = selected.map(function (it) {
          return it.id + ': ' + it.record.filename + ' -> ' + it.targetPath;
        }).join('\n');
        copyText(listTxt, 'Copied ' + selected.length + ' filename(s) & locations for this batch.');
      });
    }
    var batchRelinkBtn = document.getElementById('llBatchRelinkFolderBtn');
    if (batchRelinkBtn) {
      batchRelinkBtn.addEventListener('click', function () {
        relinkReturnToBatchModal = true;
        if (savedDirHandle) handleRescanSavedFolderClick();
        else handleScanFolderClick();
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
        visibleCardsLimit = CARDS_PAGE_SIZE;
        renderCards();
      });
    });

    Array.prototype.forEach.call(document.querySelectorAll('.ll-status-pill'), function (pill) {
      pill.addEventListener('click', function () {
        document.getElementById('llStatusFilter').value = pill.getAttribute('data-status-pill') || 'all';
        visibleCardsLimit = CARDS_PAGE_SIZE;
        renderCards();
      });
    });

    var searchInputCtrl = document.getElementById('llSearchInput');
    if (searchInputCtrl) {
      searchInputCtrl.addEventListener('input', function () {
        visibleCardsLimit = CARDS_PAGE_SIZE;
        if (searchDebounceTimer) {
          clearTimeout(searchDebounceTimer);
          searchDebounceTimer = null;
        }
        if (Object.keys(state).length <= 100) {
          renderCards({ searchOnly: true });
        } else {
          searchDebounceTimer = setTimeout(function () {
            searchDebounceTimer = null;
            renderCards({ searchOnly: true });
          }, 120);
        }
      });
    }
    ['llCategoryFilter', 'llProgramFilter', 'llTypeFilter', 'llTagFilter', 'llStatusFilter', 'llSeverityFilter', 'llPhaseFilter'].forEach(function (id) {
      var ctrl = document.getElementById(id);
      if (ctrl) ctrl.addEventListener('change', function () {
        visibleCardsLimit = CARDS_PAGE_SIZE;
        renderCards();
      });
    });
    var sortSelectCtrl = document.getElementById('llSortSelect');
    if (sortSelectCtrl) {
      sortSelectCtrl.addEventListener('change', function () {
        userChangedSort = true;
        visibleCardsLimit = CARDS_PAGE_SIZE;
        renderCards();
      });
    }
    document.getElementById('llResetFiltersBtn').addEventListener('click', function () {
      document.getElementById('llSearchInput').value = '';
      document.getElementById('llCategoryFilter').value = 'all';
      document.getElementById('llProgramFilter').value = 'all';
      document.getElementById('llTypeFilter').value = 'all';
      document.getElementById('llTagFilter').value = 'all';
      document.getElementById('llStatusFilter').value = 'all';
      var sevCtrl = document.getElementById('llSeverityFilter');
      if (sevCtrl) sevCtrl.value = 'all';
      var phaseCtrl = document.getElementById('llPhaseFilter');
      if (phaseCtrl) phaseCtrl.value = 'all';
      activeTopicFilter = 'all';
      userChangedSort = false;
      pinnedOnlyMode = false;
      syncPinnedUi();
      visibleCardsLimit = CARDS_PAGE_SIZE;
      var sortEl = document.getElementById('llSortSelect');
      if (sortEl) sortEl.value = 'needs_first';
      renderCards();
    });

    var pinnedFilterBtn = document.getElementById('llPinnedFilterBtn');
    if (pinnedFilterBtn) {
      pinnedFilterBtn.addEventListener('click', function () {
        pinnedOnlyMode = !pinnedOnlyMode;
        visibleCardsLimit = CARDS_PAGE_SIZE;
        syncPinnedUi();
        renderCards();
      });
    }

    var bulkModeBtn = document.getElementById('llBulkModeBtn');
    if (bulkModeBtn) {
      bulkModeBtn.addEventListener('click', function () {
        setBulkSelectMode(!bulkSelectMode);
      });
    }

    var bulkSelectFilteredBtn = document.getElementById('llBulkSelectFilteredBtn');
    if (bulkSelectFilteredBtn) {
      bulkSelectFilteredBtn.addEventListener('click', function () {
        lastFilteredMatches.forEach(function (r) {
          if (r && r.file_hash) selectedBulkHashes[r.file_hash] = true;
        });
        syncBulkBarUi();
        renderCards({ keepLimit: true, skipUrlSync: true });
      });
    }

    var bulkClearBtn = document.getElementById('llBulkClearBtn');
    if (bulkClearBtn) {
      bulkClearBtn.addEventListener('click', function () {
        selectedBulkHashes = {};
        syncBulkBarUi();
        renderCards({ keepLimit: true, skipUrlSync: true });
      });
    }

    function applyBulkFieldUpdate(transformFn, toastPrefix) {
      var sel = getSelectedBulkHashes();
      if (!sel.length) return;
      var isShared = Boolean(sharedFolderMeta && sharedFolderMeta.active);
      var nowIso = new Date().toISOString();
      var contribRecords = {};
      var updatedMap = {};
      sel.forEach(function (h) {
        var r = state[h];
        if (!r) return;
        var patch = transformFn(r);
        var updated = normalizeRecord(Object.assign({}, r, patch, {
          source_folder: r.source_folder || '',
          updated_at: nowIso
        }), h);
        if (updated.status === 'needs_metadata' && hasCuratedMetadata(updated)) {
          updated.status = 'verified';
        }
        state[h] = updated;
        updatedMap[h] = updated;
        if (isShared) {
          delete sharedDeletedTombstones[h];
          sharedCatalogRecords[h] = updated;
        } else {
          if (baseCatalog && baseCatalog.deleted_tombstones) {
            delete baseCatalog.deleted_tombstones[h];
          }
          if (siteApiActive || siteDataDirHandle) {
            baseCatalog.records[h] = updated;
          }
          localOverlay[h] = updated;
        }
        if (hasCuratedMetadata(updated)) recordMetadataSnapshot(updated);
        contribRecords[h] = buildContributionPayload(updated, updated);
      });
      if (isShared) {
        sharedFolderMeta.recordCount = Object.keys(state).length;
        saveSharedFolderState();
        syncSharedFolderBarUi();
      } else {
        saveStoredOverlay();
        if ((siteApiActive || siteDataDirHandle) && Object.keys(updatedMap).length) {
          syncSiteBaseline({
            action: 'merge',
            records: updatedMap,
            allow_resurrect: true,
            prefer_incoming_fields: true
          }, { syncedHashes: Object.keys(updatedMap) });
        }
      }
      renderCards({ keepLimit: true });
      if (activeDirHandle && Object.keys(contribRecords).length) {
        var stamp = nowIso.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
        var outJson = JSON.stringify({
          schema_version: '1.0',
          submitted_at: nowIso,
          records: contribRecords
        }, null, 2) + '\n';
        writeContributionToFolder('bulk_' + stamp + '.json', outJson).then(function (wroteDirectly) {
          if (wroteDirectly && isShared) {
            syncWriteSharedCatalog();
          }
        });
      }
      showToast(toastPrefix + sel.length + ' lesson(s).');
    }

    var bulkApplyCatBtn = document.getElementById('llBulkApplyCategoryBtn');
    if (bulkApplyCatBtn) {
      bulkApplyCatBtn.addEventListener('click', function () {
        var selEl = document.getElementById('llBulkCategorySelect');
        var val = (selEl && selEl.value) || '';
        if (!val) {
          showToast('Choose a category to apply.');
          return;
        }
        applyBulkFieldUpdate(function () { return { category: val }; }, 'Set category "' + val + '" on ');
      });
    }

    var bulkApplyTagBtn = document.getElementById('llBulkApplyTagBtn');
    if (bulkApplyTagBtn) {
      bulkApplyTagBtn.addEventListener('click', function () {
        var tagIn = document.getElementById('llBulkTagInput');
        var raw = (tagIn && tagIn.value) || '';
        var addTags = normalizeTags(raw);
        if (!addTags.length) {
          showToast('Enter at least one tag to add.');
          return;
        }
        applyBulkFieldUpdate(function (r) {
          return { tags: normalizeTags((r.tags || []).concat(addTags)) };
        }, 'Added #' + addTags.join(', #') + ' to ');
        if (tagIn) tagIn.value = '';
      });
    }

    var bulkApplySevBtn = document.getElementById('llBulkApplySeverityBtn');
    if (bulkApplySevBtn) {
      bulkApplySevBtn.addEventListener('click', function () {
        var sevEl = document.getElementById('llBulkSeveritySelect');
        var val = (sevEl && sevEl.value) || '';
        if (!val) {
          showToast('Choose a severity level to apply.');
          return;
        }
        applyBulkFieldUpdate(function () { return { severity: val }; }, 'Set severity "' + val.toUpperCase() + '" on ');
      });
    }

    var bulkPinBtn = document.getElementById('llBulkPinBtn');
    if (bulkPinBtn) {
      bulkPinBtn.addEventListener('click', function () {
        var sel = getSelectedBulkHashes();
        if (!sel.length) return;
        sel.forEach(function (h) { pinnedHashes[h] = true; });
        saveStoredPinned();
        syncPinnedUi();
        renderCards({ keepLimit: true });
        showToast('Shortlisted / pinned ' + sel.length + ' lesson(s) for PDR/CDR review.');
      });
    }

    var bulkExportPdfBtn = document.getElementById('llBulkExportPdfBtn');
    if (bulkExportPdfBtn) {
      bulkExportPdfBtn.addEventListener('click', function () {
        var sel = getSelectedBulkHashes();
        var recs = sel.map(function (h) { return state[h]; }).filter(Boolean);
        if (!recs.length) return;
        try {
          var day = new Date().toISOString().slice(0, 10);
          var pdfMod = typeof PdfReport !== 'undefined' ? PdfReport : root.PdfReport;
          var bytes = buildLessonsPdfBytes(recs, pdfMod, { exportedAt: day, title: 'Selected Lessons Learned Briefing' });
          downloadBlobFile('lessons_briefing_selected_' + day + '.pdf', new Blob([bytes], { type: 'application/pdf' }));
          showToast('Exported PDF brief for ' + recs.length + ' selected lesson(s).');
        } catch (err) {
          showToast('PDF export error: ' + (err && err.message ? err.message : 'Unable to generate PDF'));
        }
      });
    }

    var bulkDeleteBtn = document.getElementById('llBulkDeleteBtn');
    if (bulkDeleteBtn) {
      bulkDeleteBtn.addEventListener('click', function () {
        var sel = getSelectedBulkHashes();
        if (sel.length) openDeleteConfirmModal(sel);
      });
    }

    var loadMoreCardsBtn = document.getElementById('llLoadMoreBtn');
    if (loadMoreCardsBtn) {
      loadMoreCardsBtn.addEventListener('click', function () {
        visibleCardsLimit += CARDS_PAGE_SIZE;
        renderCards({ keepLimit: true });
      });
    }
    var showAllCardsBtn = document.getElementById('llShowAllBtn');
    if (showAllCardsBtn) {
      showAllCardsBtn.addEventListener('click', function () {
        visibleCardsLimit = Math.max(CARDS_PAGE_SIZE, lastFilteredMatches.length || Object.keys(state).length);
        renderCards({ keepLimit: true });
      });
    }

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

    var exportPdfBtn = document.getElementById('llExportPdfBtn');
    if (exportPdfBtn) {
      exportPdfBtn.addEventListener('click', function () {
        if (!lastFilteredMatches.length) {
          showToast('No matching lessons to export — adjust or reset filters.');
          return;
        }
        try {
          var day = new Date().toISOString().slice(0, 10);
          var activeQ = (document.getElementById('llSearchInput') && document.getElementById('llSearchInput').value.trim()) || '';
          var pdfMod = typeof PdfReport !== 'undefined' ? PdfReport : root.PdfReport;
          var bytes = buildLessonsPdfBytes(lastFilteredMatches, pdfMod, { exportedAt: day, query: activeQ });
          downloadBlobFile('lessons_briefing_' + day + '.pdf', new Blob([bytes], { type: 'application/pdf' }));
          showToast('Exported ' + lastFilteredMatches.length + ' lesson(s) to vector PDF briefing.');
        } catch (err) {
          showToast('PDF export error: ' + (err && err.message ? err.message : 'Unable to generate PDF'));
        }
      });
    }

    var openBackupModalBtn = document.getElementById('llOpenBackupModalBtn');
    if (openBackupModalBtn) openBackupModalBtn.addEventListener('click', openBackupModal);
    var settingsOpenBackupBtn = document.getElementById('llSettingsOpenBackupBtn');
    if (settingsOpenBackupBtn) settingsOpenBackupBtn.addEventListener('click', openBackupModal);
    var closeBackupBtn = document.getElementById('llCloseBackupBtn');
    if (closeBackupBtn) closeBackupBtn.addEventListener('click', closeBackupModal);
    var doneBackupBtn = document.getElementById('llDoneBackupBtn');
    if (doneBackupBtn) doneBackupBtn.addEventListener('click', closeBackupModal);
    var backupModalEl = document.getElementById('llBackupModal');
    if (backupModalEl) {
      backupModalEl.addEventListener('click', function (e) {
        if (e.target === e.currentTarget) closeBackupModal();
      });
    }

    var backupExportJsonBtn = document.getElementById('llBackupExportJsonBtn');
    if (backupExportJsonBtn) {
      backupExportJsonBtn.addEventListener('click', function () {
        var day = new Date().toISOString().slice(0, 10);
        var payload = buildCatalogBackupPayload(state, {
          baseUncPath: customUncBase,
          metadataVault: metadataVault,
          deletedArchive: deletedArchive
        });
        downloadTextFile('lessons_backup_' + day + '.json', JSON.stringify(payload, null, 2) + '\n', 'application/json;charset=utf-8');
        var bkSt = document.getElementById('llBackupStatus');
        if (bkSt) {
          bkSt.classList.remove('is-error');
          bkSt.textContent = '✓ Exported full backup (' + payload.record_count + ' lessons · ' + Object.keys(payload.metadata_vault).length + ' Safety Vault entries).';
        }
        showToast('Exported lessons_backup_' + day + '.json (' + payload.record_count + ' lessons).');
      });
    }

    var backupExportJsBtn = document.getElementById('llBackupExportJsBtn');
    if (backupExportJsBtn) {
      backupExportJsBtn.addEventListener('click', function () {
        var jsStr = buildPortableCatalogJs(state, { baseUncPath: customUncBase });
        downloadTextFile('lessons_catalog.js', jsStr, 'text/javascript;charset=utf-8');
        var bkSt = document.getElementById('llBackupStatus');
        if (bkSt) {
          bkSt.classList.remove('is-error');
          bkSt.textContent = '✓ Exported portable lessons_catalog.js — copy into data/lessons_catalog.js to make all metadata permanent.';
        }
        showToast('Exported portable lessons_catalog.js.');
      });
    }

    var backupExportSharedJsonBtn = document.getElementById('llBackupExportSharedJsonBtn');
    if (backupExportSharedJsonBtn) {
      backupExportSharedJsonBtn.addEventListener('click', function () {
        saveOrDownloadSharedCatalog().then(function (wroteDirectly) {
          var bkSt = document.getElementById('llBackupStatus');
          if (bkSt) {
            bkSt.classList.remove('is-error');
            bkSt.textContent = wroteDirectly
              ? ('✓ Saved ' + SHARED_CATALOG_FILENAME + ' directly into the connected shared folder.')
              : ('✓ Exported ' + SHARED_CATALOG_FILENAME + ' — place inside your shared Windows / OneDrive folder root.');
          }
        });
      });
    }

    var backupImportBtn = document.getElementById('llBackupImportBtn');
    var backupFileInput = document.getElementById('llBackupFileInput');
    if (backupImportBtn && backupFileInput) {
      backupImportBtn.addEventListener('click', function () {
        backupFileInput.click();
      });
      backupFileInput.addEventListener('change', function (e) {
        var f = e.target && e.target.files && e.target.files[0];
        if (!f) return;
        f.text().then(function (txt) {
          var parsedBackup = parseCatalogBackupPayload(txt);
          var modeSel = document.getElementById('llBackupRestoreModeSelect');
          var restoreMode = (modeSel && modeSel.value) || 'merge_preserve';
          var isShared = Boolean(sharedFolderMeta && sharedFolderMeta.active);
          var prevStateRef = state;
          var plan = planCatalogBackupRestore(parsedBackup, state, metadataVault, { mode: restoreMode });

          if (plan.suggestedUncBase && isPlaceholderUncBase(customUncBase) && !isPlaceholderUncBase(plan.suggestedUncBase)) {
            customUncBase = plan.suggestedUncBase;
            storedUncBase = plan.suggestedUncBase;
            copilotLocation = plan.suggestedUncBase;
            saveStoredUnc(customUncBase);
            saveStoredCopilotLocation(copilotLocation);
            var mainUncIn = document.getElementById('llUncBaseInput');
            if (mainUncIn) mainUncIn.value = customUncBase;
            var quickUncIn = document.getElementById('llQuickUncInput');
            if (quickUncIn) quickUncIn.value = customUncBase;
            var stageUncIn = document.getElementById('llStageUncBaseInput');
            if (stageUncIn) stageUncIn.value = customUncBase;
            var batchLocIn = document.getElementById('llCopilotLocationInput');
            if (batchLocIn) batchLocIn.value = customUncBase;
            hidePlaceholderUncBanner();
          }

          metadataVault = plan.nextVault;
          state = plan.nextRecords;
          var nowDate = new Date();
          var nowIso = nowDate.toISOString();
          var delHashChanged = false;
          var delArchChanged = false;
          var restoredForShared = [];

          Object.keys(state).forEach(function (rh) {
            var r = state[rh];
            if (!r) return;
            if (storedUncBase && r.relative_path) {
              if (!(siteApiActive && r.source_folder && r.unc_path && !isPlaceholderUncBase(r.unc_path))) {
                r.unc_path = buildUncPath(storedUncBase, r.relative_path);
              }
            }
            var prevR = prevStateRef[rh];
            var didChange = !prevR || recordMetadataFingerprint(r) !== recordMetadataFingerprint(prevR);
            if (didChange) {
              r.updated_at = nowIso;
              restoredForShared.push(r);
            }
            if (isShared) {
              if (sharedDeletedTombstones[rh]) {
                delete sharedDeletedTombstones[rh];
              }
              sharedCatalogRecords[rh] = r;
            } else {
              if (baseCatalog && baseCatalog.deleted_tombstones && baseCatalog.deleted_tombstones[rh]) {
                delete baseCatalog.deleted_tombstones[rh];
              }
              if (!baseCatalog.records[rh] || hasCuratedMetadata(r) ||
                  recordMetadataFingerprint(r) !== recordMetadataFingerprint(baseCatalog.records[rh])) {
                localOverlay[rh] = r;
              }
            }
            if (deletedHashes[rh]) {
              delete deletedHashes[rh];
              delHashChanged = true;
            }
            if (deletedArchive[rh]) {
              delete deletedArchive[rh];
              delArchChanged = true;
            }
          });

          if (delHashChanged) saveStoredDeleted();
          if (delArchChanged) saveDeletedArchive();
          saveMetadataVault();
          if (isShared) {
            sharedFolderMeta.recordCount = Object.keys(state).length;
            saveSharedFolderState();
            syncSharedFolderBarUi();
          } else {
            saveStoredOverlay();
            if (siteApiActive || siteDataDirHandle) {
              syncSiteBaseline({
                action: 'replace_all',
                records: state,
                base_unc_path: isPlaceholderUncBase(customUncBase) ? (baseCatalog.base_unc_path || '') : customUncBase
              }, { syncedHashes: Object.keys(state || {}) });
            }
          }
          syncStageFolderUi();
          renderCards();
          renderBackupModalUi();

          if ((isShared || activeDirHandle) && restoredForShared.length) {
            var stamp = nowIso.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
            var restoreJson = JSON.stringify(buildRestoreContributionPayload(restoredForShared, nowDate), null, 2) + '\n';
            writeContributionToFolder('restore_' + stamp + '.json', restoreJson).then(function (wroteDirectly) {
              if (wroteDirectly && isShared) {
                syncWriteSharedCatalog();
              }
            });
          }

          var bkSt = document.getElementById('llBackupStatus');
          var msg = '✓ Restored backup (' + (restoreMode === 'restore_overwrite' ? 'Overwrite matching' : 'Merge & retain metadata') + '): ' +
            plan.restoredMissingCount + ' missing/deleted restored · ' +
            plan.metadataRecoveredCount + ' metadata recovered · ' +
            (plan.overwrittenCount ? (plan.overwrittenCount + ' overwritten · ') : '') +
            plan.unchangedCount + ' unchanged.';
          if (bkSt) {
            bkSt.classList.remove('is-error');
            bkSt.textContent = msg;
          }
          showToast(msg);
          e.target.value = '';
        }).catch(function (err) {
          var bkStErr = document.getElementById('llBackupStatus');
          if (bkStErr) {
            bkStErr.classList.add('is-error');
            bkStErr.textContent = 'Error reading backup: ' + (err && err.message ? err.message : 'Invalid file');
          }
          e.target.value = '';
        });
      });
    }

    var backupRestoreAllBtn = document.getElementById('llBackupRestoreAllDeletedBtn');
    if (backupRestoreAllBtn) {
      backupRestoreAllBtn.addEventListener('click', restoreAllDeletedRecords);
    }

    var previewCopyPathBtn = document.getElementById('llPreviewCopyPathBtn');
    if (previewCopyPathBtn) {
      previewCopyPathBtn.addEventListener('click', function () {
        var rec = state[activePreviewHash];
        if (!rec) return;
        copyText(rec.unc_path || rec.relative_path || rec.filename, 'Copied UNC path to clipboard — paste into Windows Explorer or Win+R.');
      });
    }
    var previewCopyLinkBtn = document.getElementById('llPreviewCopyLinkBtn');
    if (previewCopyLinkBtn) {
      previewCopyLinkBtn.addEventListener('click', function () {
        if (!activePreviewHash) return;
        copyText(buildLessonShareUrl(activePreviewHash), 'Copied direct lesson link to clipboard!');
      });
    }
    var previewPinBtnEl = document.getElementById('llPreviewPinBtn');
    if (previewPinBtnEl) {
      previewPinBtnEl.addEventListener('click', function () {
        if (activePreviewHash) togglePinHash(activePreviewHash);
      });
    }
    var previewExtractNowBtn = document.getElementById('llPreviewExtractNowBtn');
    if (previewExtractNowBtn) {
      previewExtractNowBtn.addEventListener('click', function () {
        if (activePreviewHash) extractLiveRecordContentNow(activePreviewHash);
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
    var editorExtractNowBtn = document.getElementById('llEditorExtractNowBtn');
    if (editorExtractNowBtn) {
      editorExtractNowBtn.addEventListener('click', function () {
        if (activeEditingHash) extractLiveRecordContentNow(activeEditingHash);
      });
    }
    var saveAndNextBtn = document.getElementById('llSaveAndNextBtn');
    if (saveAndNextBtn) {
      saveAndNextBtn.addEventListener('click', function () {
        saveActiveEditorMetadata({ openNextUnverified: true });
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

    var openLastScanBtn = document.getElementById('llOpenLastScanStatusBtn');
    if (openLastScanBtn) {
      openLastScanBtn.addEventListener('click', function () {
        reopenLastScanStatusModal();
      });
    }
    var closeScanStatusBtn = document.getElementById('llCloseScanStatusBtn');
    if (closeScanStatusBtn) closeScanStatusBtn.addEventListener('click', closeScanStatusModal);
    var scanDoneBtn = document.getElementById('llScanDoneBtn');
    if (scanDoneBtn) scanDoneBtn.addEventListener('click', closeScanStatusModal);
    var scanStatusModalEl = document.getElementById('llScanStatusModal');
    if (scanStatusModalEl) {
      scanStatusModalEl.addEventListener('click', function (e) {
        if (e.target === e.currentTarget && (!scanSession || !scanSession.active)) {
          closeScanStatusModal();
        }
      });
    }
    var scanSwitchManualBtn = document.getElementById('llScanSwitchManualBtn');
    if (scanSwitchManualBtn) {
      scanSwitchManualBtn.addEventListener('click', function () {
        if (typeof scanManualFallbackFn === 'function') {
          var fn = scanManualFallbackFn;
          scanManualFallbackFn = null;
          fn();
        } else {
          var fallbackTarget = activeScanFallbackTarget;
          closeScanStatusModal();
          if (fallbackTarget === 'stage') {
            stageCompatFromLink = true;
            openStageManualFolderPicker();
          } else if (fallbackTarget === 'shared') {
            openSharedCompatPicker();
          } else {
            openCompatDrivePicker();
          }
        }
      });
    }
    var scanCancelBtn = document.getElementById('llScanCancelBtn');
    if (scanCancelBtn) {
      scanCancelBtn.addEventListener('click', function () {
        if (!scanSession) return;
        scanSession.cancelled = true;
        if (scanSession.phase === 'waiting_picker') {
          closeScanStatusModal();
          return;
        }
        scanCancelBtn.disabled = true;
        updateScanPhase('Stopping folder scan…', 'Finishing the current file and keeping everything already checked.', 'is-warn');
      });
    }
    var scanActionPrimaryBtn = document.getElementById('llScanActionPrimaryBtn');
    if (scanActionPrimaryBtn) {
      scanActionPrimaryBtn.addEventListener('click', function () {
        if (activeScanPrimaryAction && typeof activeScanPrimaryAction.onClick === 'function') {
          activeScanPrimaryAction.onClick();
        } else {
          closeScanStatusModal();
        }
      });
    }
    var scanFallbackCompatBtn = document.getElementById('llScanFallbackCompatBtn');
    if (scanFallbackCompatBtn) {
      scanFallbackCompatBtn.addEventListener('click', function () {
        var target = activeScanFallbackTarget;
        closeScanStatusModal();
        if (target === 'stage') {
          stageCompatFromLink = true;
          openStageManualFolderPicker();
        } else if (target === 'shared') {
          openSharedCompatPicker();
        } else {
          openCompatDrivePicker();
        }
      });
    }
    Array.prototype.forEach.call(document.querySelectorAll('#llScanLogFilters .ll-scan-filter-btn'), function (fBtn) {
      fBtn.addEventListener('click', function () {
        if (!scanSession) return;
        scanSession.activeFilter = fBtn.getAttribute('data-scan-filter') || 'all';
        renderScanStatusLog();
      });
    });

    document.getElementById('llCopyAiPromptBtn').addEventListener('click', handleCopyAiPrompt);
    document.getElementById('llApplyAiJsonBtn').addEventListener('click', handleApplyAiJson);
    document.getElementById('llEditorForm').addEventListener('submit', handleSaveMetadata);
    document.getElementById('llCancelEditorBtn').addEventListener('click', closeEditorModal);
    document.getElementById('llCloseEditorBtn').addEventListener('click', closeEditorModal);
    document.getElementById('llEditorModal').addEventListener('click', function (e) {
      if (e.target === e.currentTarget) closeEditorModal();
    });
    document.addEventListener('keydown', function (e) {
      var activeTag = document.activeElement && document.activeElement.tagName
        ? document.activeElement.tagName.toUpperCase()
        : '';
      var inEditable = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT' ||
        Boolean(document.activeElement && document.activeElement.isContentEditable);

      var scanStModal = document.getElementById('llScanStatusModal');
      var clearModal = document.getElementById('llClearConfirmModal');
      var delModal = document.getElementById('llDeleteConfirmModal');
      var bkModal = document.getElementById('llBackupModal');
      var stageModal = document.getElementById('llUploadStageModal');
      var batchModal = document.getElementById('llAiBatchModal');
      var previewModal = document.getElementById('llPreviewModal');
      var editorModal = document.getElementById('llEditorModal');

      if (e.key === 'Escape') {
        var importDrop = document.getElementById('llImportMenuDropdown');
        var importBtn = document.getElementById('llImportMenuBtn');
        if (importDrop && !importDrop.hidden) {
          importDrop.hidden = true;
          if (importBtn) importBtn.setAttribute('aria-expanded', 'false');
          return;
        }
        var advSyncDropEsc = document.getElementById('llAdvancedSyncMenuDropdown');
        var advSyncBtnEsc = document.getElementById('llAdvancedSyncMenuBtn');
        if (advSyncDropEsc && !advSyncDropEsc.hidden) {
          advSyncDropEsc.hidden = true;
          if (advSyncBtnEsc) advSyncBtnEsc.setAttribute('aria-expanded', 'false');
          return;
        }
        if (scanStModal && !scanStModal.hidden) {
          if (!scanSession || !scanSession.active || scanSession.phase === 'waiting_picker') {
            closeScanStatusModal();
          } else {
            scanSession.cancelled = true;
            updateScanPhase('Stopping folder scan…', 'Finishing the current file and keeping everything already checked.', 'is-warn');
          }
          return;
        }
        if (clearModal && !clearModal.hidden) {
          closeClearConfirmModal();
          return;
        }
        if (delModal && !delModal.hidden) {
          closeDeleteConfirmModal();
          return;
        }
        if (bkModal && !bkModal.hidden) {
          closeBackupModal();
          return;
        }
        if (stageModal && !stageModal.hidden) {
          closeUploadStageModal();
          return;
        }
        if (batchModal && !batchModal.hidden) {
          closeAiBatchModal();
          return;
        }
        if (previewModal && !previewModal.hidden) {
          closePreviewModal();
          return;
        }
        if (editorModal && !editorModal.hidden) {
          closeEditorModal();
        }
        return;
      }

      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !inEditable) {
        var anyModalOpen = [scanStModal, clearModal, delModal, bkModal, stageModal, batchModal, previewModal, editorModal].some(function (m) {
          return Boolean(m && !m.hidden);
        });
        if (!anyModalOpen) {
          var sIn = document.getElementById('llSearchInput');
          if (sIn) {
            e.preventDefault();
            sIn.focus();
            if (typeof sIn.select === 'function') sIn.select();
          }
        }
        return;
      }

      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.ctrlKey && !e.metaKey && !e.altKey && !inEditable) {
        if (previewModal && !previewModal.hidden && activePreviewHash && state[activePreviewHash]) {
          var recPrev = state[activePreviewHash];
          var pages = Array.isArray(recPrev.extracted_text) ? recPrev.extracted_text : [];
          if (pages.length > 1) {
            e.preventDefault();
            previewSlideMode = 'single';
            if (e.key === 'ArrowRight') {
              previewSlideIndex = Math.min(pages.length - 1, previewSlideIndex + 1);
            } else {
              previewSlideIndex = Math.max(0, previewSlideIndex - 1);
            }
            var actQ = (document.getElementById('llSearchInput') && document.getElementById('llSearchInput').value) || '';
            renderPreviewSlides(recPrev, actQ);
          }
        }
      }
    });

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('beforeunload', function () {
        if (siteEventSource && typeof siteEventSource.close === 'function') {
          try { siteEventSource.close(); } catch (_esCloseErr) { /* ignore */ }
          siteEventSource = null;
        }
        Object.keys(activeBlobUrls).forEach(function (h) {
          try { URL.revokeObjectURL(activeBlobUrls[h]); } catch (_e) { /* ignore */ }
        });
      });
    }

    if (typeof window !== 'undefined' && window.location) {
      var initialRawLoc = window.location.search || (window.location.hash && window.location.hash.length > 1 ? window.location.hash : '');
      syncFilterOptions();
      syncStatsAndQueue();
      lastSyncedVersion = catalogVersion;
      if (initialRawLoc) {
        var initParsed = parseLessonsUrlState(initialRawLoc);
        applyUrlState(initParsed, { skipUrlSync: true });
      }
      urlSyncInitialized = true;
      window.addEventListener('popstate', function () {
        var rawLoc = window.location.search || (window.location.hash && window.location.hash.length > 1 ? window.location.hash : '');
        applyUrlState(parseLessonsUrlState(rawLoc), { skipUrlSync: true, closeMissingPreview: true });
        renderCards({ skipUrlSync: true });
      });
      window.addEventListener('hashchange', function () {
        var rawLoc = window.location.search || (window.location.hash && window.location.hash.length > 1 ? window.location.hash : '');
        applyUrlState(parseLessonsUrlState(rawLoc), { skipUrlSync: true, closeMissingPreview: true });
        renderCards({ skipUrlSync: true });
      });
    } else {
      urlSyncInitialized = true;
    }

    renderCards();
    if (pendingUrlLessonHash && state[pendingUrlLessonHash]) {
      var initialLessonOpenHash = pendingUrlLessonHash;
      pendingUrlLessonHash = '';
      openPreviewModal(initialLessonOpenHash);
    }
    syncSharedFolderBarUi();
    initSiteBaselineLiveSync();
    restoreSavedDirHandle();
    hydrateDataStore();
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
    DATA_DB_NAME: DATA_DB_NAME,
    COPILOT_LOCATION_KEY: COPILOT_LOCATION_KEY,
    DELETED_STORAGE_KEY: DELETED_STORAGE_KEY,
    METADATA_VAULT_KEY: METADATA_VAULT_KEY,
    DELETED_ARCHIVE_KEY: DELETED_ARCHIVE_KEY,
    LAST_SCAN_STORAGE_KEY: LAST_SCAN_STORAGE_KEY,
    PINNED_STORAGE_KEY: PINNED_STORAGE_KEY,
    DOSSIER_SNAPSHOT_KEY: DOSSIER_SNAPSHOT_KEY,
    SHARED_CATALOG_FILENAME: SHARED_CATALOG_FILENAME,
    SHARED_FOLDER_META_KEY: SHARED_FOLDER_META_KEY,
    SHARED_CATALOG_STORAGE_KEY: SHARED_CATALOG_STORAGE_KEY,
    DEFAULT_CATEGORIES: DEFAULT_CATEGORIES,
    formatSavedFolderLabel: formatSavedFolderLabel,
    ensureDirectoryPermission: ensureDirectoryPermission,
    canUseShowDirectoryPicker: canUseShowDirectoryPicker,
    createHandleStore: createHandleStore,
    createDataStore: createDataStore,
    isPlaceholderUncBase: isPlaceholderUncBase,
    crc32Bytes: crc32Bytes,
    sanitizeZipEntryName: sanitizeZipEntryName,
    buildZipArchive: buildZipArchive,
    parseZipEntries: parseZipEntries,
    inflateRawBytes: inflateRawBytes,
    inflateZlibBytes: inflateZlibBytes,
    decodeXmlEntities: decodeXmlEntities,
    extractXmlParagraphs: extractXmlParagraphs,
    extractDocxPagesFromXml: extractDocxPagesFromXml,
    parsePdfToUnicodeMap: parsePdfToUnicodeMap,
    decodePdfHexString: decodePdfHexString,
    extractOfficeThumbnailFromBytes: extractOfficeThumbnailFromBytes,
    extractPptxMediaImagesFromBytes: extractPptxMediaImagesFromBytes,
    extractPptxTextFromBytes: extractPptxTextFromBytes,
    extractDocxTextFromBytes: extractDocxTextFromBytes,
    extractPdfTextFromBytes: extractPdfTextFromBytes,
    extractTextFromBrowserFile: extractTextFromBrowserFile,
    prioritizeExtractedText: prioritizeExtractedText,
    normalizeFilenameKey: normalizeFilenameKey,
    normalizeStemKey: normalizeStemKey,
    buildWindowsBatchCollectorScript: buildWindowsBatchCollectorScript,
    buildStagedUploadPromptBundle: buildStagedUploadPromptBundle,
    buildCopilotExportBundle: buildCopilotExportBundle,
    extractJsonObjectsFromText: extractJsonObjectsFromText,
    parseMarkdownTableBatch: parseMarkdownTableBatch,
    parseDelimitedBatch: parseDelimitedBatch,
    fnv128Hex: fnv128Hex,
    computeFastFileId: computeFastFileId,
    shouldAutoExtractText: shouldAutoExtractText,
    cleanTitleFromFilename: cleanTitleFromFilename,
    buildUncPath: buildUncPath,
    getMimeTypeForFileType: getMimeTypeForFileType,
    buildFileUrl: buildFileUrl,
    resolveOpenAction: resolveOpenAction,
    normalizeTags: normalizeTags,
    flattenExtractedText: flattenExtractedText,
    extractSpecReferences: extractSpecReferences,
    buildSpecFinderUrl: buildSpecFinderUrl,
    findRelatedLessons: findRelatedLessons,
    normalizeRecord: normalizeRecord,
    normalizeCatalog: normalizeCatalog,
    parseSearchQuery: parseSearchQuery,
    buildLessonSearchEntry: buildLessonSearchEntry,
    scoreLessonRelevance: scoreLessonRelevance,
    serializeLessonsUrlState: serializeLessonsUrlState,
    parseLessonsUrlState: parseLessonsUrlState,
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
    buildLessonsPdfBytes: buildLessonsPdfBytes,
    buildContributionFilename: buildContributionFilename,
    buildContributionPayload: buildContributionPayload,
    buildAiBatchPayload: buildAiBatchPayload,
    buildDeleteContributionPayload: buildDeleteContributionPayload,
    buildRestoreContributionPayload: buildRestoreContributionPayload,
    buildSharedCatalogJsonPayload: buildSharedCatalogJsonPayload,
    hasCuratedMetadata: hasCuratedMetadata,
    mergePreservingMetadata: mergePreservingMetadata,
    findExistingMetadataMatch: findExistingMetadataMatch,
    findExistingRecordMatch: findExistingRecordMatch,
    deduplicateRecordMap: deduplicateRecordMap,
    isRelativePathSuffix: isRelativePathSuffix,
    stripOuterQuotes: stripOuterQuotes,
    classifyDiscoveredFile: classifyDiscoveredFile,
    buildCatalogBackupPayload: buildCatalogBackupPayload,
    buildPortableCatalogJs: buildPortableCatalogJs,
    parseCatalogBackupPayload: parseCatalogBackupPayload,
    planCatalogBackupRestore: planCatalogBackupRestore,
    extractRelativePathsFromFileList: extractRelativePathsFromFileList,
    extractSharedFolderEntriesFromFileList: extractSharedFolderEntriesFromFileList,
    parseSharedCatalogPayload: parseSharedCatalogPayload,
    parseSharedContributionFile: parseSharedContributionFile,
    isRecordSuppressedByTombstone: isRecordSuppressedByTombstone,
    mergeSharedFolderCatalog: mergeSharedFolderCatalog,
    DEMO_SAMPLE_HASHES: DEMO_SAMPLE_HASHES,
    isDemoSampleHash: isDemoSampleHash,
    hasDistinctFolderOrigin: hasDistinctFolderOrigin,
    normalizeLinkedFolders: normalizeLinkedFolders,
    normalizeTombstonesMap: normalizeTombstonesMap,
    mergeSiteBaselineCatalog: mergeSiteBaselineCatalog
  };
}));
