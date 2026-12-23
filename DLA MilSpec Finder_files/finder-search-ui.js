/*
 * DLA MilSpec Finder — Unified Search & Command Palette UI Controller
 * Extracted from finder.js for modular offline UI architecture.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.FinderSearchUi = api;
}(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  function createSearchController(deps) {
    deps = deps || {};
    var Utils = deps.Utils || (typeof window !== 'undefined' && window.DLAUtils) || {};
    var Tools = deps.Tools || (typeof window !== 'undefined' && window.DLATools) || {};
    var Storage = deps.Storage || (typeof window !== 'undefined' && window.DLAStorage) || {};
    var Data = deps.Data || (typeof window !== 'undefined' && window.DLAReferenceData) || {};

    var PAGE_SIZE = deps.PAGE_SIZE || 80;
    var SEARCH_SYNONYMS = deps.SEARCH_SYNONYMS || {};
    var RELATED_STANDARDS = deps.RELATED_STANDARDS || Data.RELATED_STANDARDS || {};
    var IPC_STAGES = deps.IPC_STAGES || Data.IPC_STAGES || [];
    var ENGINEERING_GLOSSARY = deps.ENGINEERING_GLOSSARY || Data.ENGINEERING_GLOSSARY || [];
    var MIL_TEST_METHODS = deps.MIL_TEST_METHODS || [];
    var DOMAIN_TAB_CONFIG = deps.DOMAIN_TAB_CONFIG || {};

    var getDocuments = deps.getDocuments || function () { return []; };
    var getJedecDocuments = deps.getJedecDocuments || function () { return []; };
    var getNasaCatalog = deps.getNasaCatalog || function () { return []; };
    var getIndustryReferences = deps.getIndustryReferences || function () { return []; };
    var getSavedLinks = deps.getSavedLinks || function () { return []; };
    var getQuickBookmarks = deps.getQuickBookmarks || function () { return []; };
    var getRecentDocs = deps.getRecentDocs || function () { return []; };
    var getFavorites = deps.getFavorites || function () { return new Set(); };
    var getSnapshotDates = deps.getSnapshotDates || function () { return { dla: '', jedec: '', nasa: '' }; };

    var getGlobalSearchIndex = deps.getGlobalSearchIndex || function () { return null; };
    var setGlobalSearchIndex = deps.setGlobalSearchIndex || function () {};
    var isGlobalSearchIndexDirty = deps.isGlobalSearchIndexDirty || function () { return true; };
    var setGlobalSearchIndexDirty = deps.setGlobalSearchIndexDirty || function () {};
    var getLastGlobalMatches = deps.getLastGlobalMatches || function () { return []; };
    var setLastGlobalMatches = deps.setLastGlobalMatches || function () {};
    var getShowGlobalFavorites = deps.getShowGlobalFavorites || function () { return false; };
    var setShowGlobalFavorites = deps.setShowGlobalFavorites || function () {};
    var getGlobalVisibleLimit = deps.getGlobalVisibleLimit || function () { return PAGE_SIZE; };
    var setGlobalVisibleLimit = deps.setGlobalVisibleLimit || function () {};

    var getPaletteItems = deps.getPaletteItems || function () { return []; };
    var setPaletteItems = deps.setPaletteItems || function () {};
    var getPaletteSelectedIndex = deps.getPaletteSelectedIndex || function () { return 0; };
    var setPaletteSelectedIndex = deps.setPaletteSelectedIndex || function () {};
    var getPaletteReturnFocus = deps.getPaletteReturnFocus || function () { return null; };
    var setPaletteReturnFocus = deps.setPaletteReturnFocus || function () {};

    var findSavedStandardLink = deps.findSavedStandardLink || function () { return null; };
    var activatePrimaryTab = deps.activatePrimaryTab || function () {};
    var activateGuideSection = deps.activateGuideSection || function () {};
    var renderScreeningGuide = deps.renderScreeningGuide || function () {};
    var renderCheatSheet = deps.renderCheatSheet || function () {};
    var renderGlossary = deps.renderGlossary || function () {};
    var renderTutorials = deps.renderTutorials || function () {};
    var refreshDossierPreview = deps.refreshDossierPreview || function () {};
    var openSavedLinkEditor = deps.openSavedLinkEditor || function () {};
    var createFavoriteButton = deps.createFavoriteButton || function () { return document.createElement('button'); };
    var createCopyCitationButton = deps.createCopyCitationButton || function () { return document.createElement('button'); };
    var createLocalPdfButton = deps.createLocalPdfButton || function () { return null; };
    var bindRecentTracking = deps.bindRecentTracking || function () {};
    var recordRecentDoc = deps.recordRecentDoc || function () {};
    var appendHighlightedText = deps.appendHighlightedText || function (el, t) { el.textContent = t; };
    var appendRelatedStandards = deps.appendRelatedStandards || function () {};
    var showToast = deps.showToast || function () {};
    var syncUrlHash = deps.syncUrlHash || function () {};
    var linkLocalPdfFolder = deps.linkLocalPdfFolder || function () {};
    var toggleTheme = deps.toggleTheme || function () {};
    var setTheme = deps.setTheme || function () {};
    var toggleSidebar = deps.toggleSidebar || function () {};
    var exportWorkspaceBackup = deps.exportWorkspaceBackup || function () {};
    var numericCollator = deps.numericCollator || new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    var baseCollator = deps.baseCollator || new Intl.Collator(undefined, { sensitivity: 'base' });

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

      getDocuments().forEach(function (doc) {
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

      getJedecDocuments().forEach(function (doc) {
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

      getIndustryReferences().forEach(function (ref) {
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
          actionLabel: 'Open ' + tm.pdfFile + ' ↗',
          related: [tm.standard]
        });
      });

      getSavedLinks().forEach(function (link) {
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

      function loadMergedLessonsForFinder() {
        try {
          if (typeof window !== 'undefined' && window.localStorage) {
            var shMetaRaw = window.localStorage.getItem('dla_lessons_shared_folder_v1');
            var shMeta = shMetaRaw ? JSON.parse(shMetaRaw) : null;
            if (shMeta && typeof shMeta === 'object' && shMeta.active) {
              var shCatRaw = window.localStorage.getItem('dla_lessons_shared_catalog_v1');
              var shCat = shCatRaw ? JSON.parse(shCatRaw) : null;
              var shRecs = (shCat && typeof shCat === 'object' && shCat.records && typeof shCat.records === 'object' && !Array.isArray(shCat.records))
                ? shCat.records
                : shCat;
              if (shRecs && typeof shRecs === 'object' && !Array.isArray(shRecs)) {
                return Object.keys(shRecs)
                  .map(function (k) { return shRecs[k]; })
                  .filter(function (r) { return r && typeof r === 'object'; });
              }
            }
          }
        } catch (_e0) { /* ignore storage errors */ }

        var baseMap = (typeof window !== 'undefined' && window.LESSONS_CATALOG && window.LESSONS_CATALOG.records)
          ? window.LESSONS_CATALOG.records
          : {};
        var merged = {};
        Object.keys(baseMap).forEach(function (k) {
          if (baseMap[k] && typeof baseMap[k] === 'object') merged[k] = baseMap[k];
        });
        try {
          var ovRaw = typeof window !== 'undefined' && window.localStorage && window.localStorage.getItem('dla_lessons_local_overlay_v1');
          var ovMap = ovRaw ? JSON.parse(ovRaw) : null;
          if (ovMap && typeof ovMap === 'object' && !Array.isArray(ovMap)) {
            Object.keys(ovMap).forEach(function (k) {
              if (ovMap[k] && typeof ovMap[k] === 'object') {
                merged[k] = Object.assign({}, merged[k] || {}, ovMap[k]);
              }
            });
          }
        } catch (_e) { /* ignore storage errors */ }
        var deletedMap = {};
        try {
          var delRaw = typeof window !== 'undefined' && window.localStorage && window.localStorage.getItem('dla_lessons_deleted_v1');
          var delParsed = delRaw ? JSON.parse(delRaw) : null;
          if (delParsed && typeof delParsed === 'object' && !Array.isArray(delParsed)) {
            deletedMap = delParsed;
          }
        } catch (_e2) { /* ignore storage errors */ }
        return Object.keys(merged)
          .filter(function (k) { return !deletedMap[k] && merged[k]; })
          .map(function (k) { return merged[k]; });
      }

      loadMergedLessonsForFinder().forEach(function (rec) {
        var extText = Array.isArray(rec.extracted_text)
          ? rec.extracted_text.map(function (pg) { return (pg && pg.text) || ''; }).join(' ').slice(0, 2000)
          : '';
        var hashVal = String(rec.file_hash || '').trim();
        pushEntry({
          source: 'Lessons Learned',
          favId: '',
          number: rec.category || 'Lesson Learned',
          title: rec.title || rec.filename || 'Lesson Learned',
          subtitle: [rec.key_takeaway, rec.root_cause, rec.program_or_system].filter(Boolean).join(' · '),
          metadata: [
            rec.severity ? String(rec.severity).toUpperCase() : '',
            rec.lifecycle_phase,
            rec.topic_or_component,
            Array.isArray(rec.affected_specs) ? rec.affected_specs.join(', ') : ''
          ].filter(Boolean).join(' · ') || 'Lessons Learned',
          searchText: [
            rec.title,
            rec.filename,
            rec.category,
            rec.program_or_system,
            rec.topic_or_component,
            Array.isArray(rec.tags) ? rec.tags.join(' ') : '',
            Array.isArray(rec.affected_specs) ? rec.affected_specs.join(' ') : '',
            rec.key_takeaway,
            rec.root_cause,
            rec.ai_summary,
            rec.review_check,
            extText,
            'lessons learned'
          ].filter(Boolean).join(' '),
          url: './lessons-learned.html?lesson=' + encodeURIComponent(hashVal),
          actionLabel: 'Open Lesson ↗'
        });
      });

      setGlobalSearchIndexDirty(false);
      return index;
    }

    function ensureGlobalSearchIndex() {
      var idx = getGlobalSearchIndex();
      if (!idx || isGlobalSearchIndexDirty()) {
        idx = buildUnifiedSearchIndex();
        setGlobalSearchIndex(idx);
      }
      return idx;
    }

    function searchUnifiedRecords(query, source, favoritesOnly) {
      var index = ensureGlobalSearchIndex();
      var favorites = getFavorites();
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
      var dates = getSnapshotDates();
      var dla = checkDate(dates.dla);
      var jedec = checkDate(dates.jedec);
      var nasa = checkDate(dates.nasa);
      var status = document.getElementById('globalSearchFreshness');
      status.textContent = 'Catalog snapshots: DLA ' + dla.label + (dla.stale ? ' (refresh recommended)' : '') +
        ' · JEDEC ' + jedec.label + (jedec.stale ? ' (refresh recommended)' : '') +
        ' · NASA All Standards: ' + getNasaCatalog().length.toLocaleString() + ' entries, ' + nasa.label +
        (nasa.stale ? ' (refresh recommended)' : '') +
        ' · IPC and other industry links are curated; verify publisher status and revisions.';
      status.classList.toggle('is-stale', dla.stale || jedec.stale || nasa.stale);
    }

    function renderGlobalSearch() {
      var globalSearchInput = document.getElementById('globalSearchInput');
      var globalSourceFilter = document.getElementById('globalSourceFilter');
      var query = globalSearchInput.value.trim();
      var results = document.getElementById('globalSearchResults');
      var count = document.getElementById('globalSearchCount');
      var empty = document.getElementById('globalSearchEmpty');
      var loadMoreButton = document.getElementById('globalSearchLoadMore');
      var showGlobalFavorites = getShowGlobalFavorites();
      var globalVisibleLimit = getGlobalVisibleLimit();
      document.getElementById('globalFavoritesToggle').setAttribute('aria-pressed', showGlobalFavorites ? 'true' : 'false');
      var sug = document.getElementById('globalSearchSuggestions');
      if (sug) sug.hidden = Boolean(query || showGlobalFavorites);
      results.replaceChildren();

      if (!query && !showGlobalFavorites) {
        setLastGlobalMatches([]);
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
      setLastGlobalMatches(matches.map(function (m) { return m.record; }));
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
            if (getShowGlobalFavorites()) renderGlobalSearch();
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
      var globalSearchInput = document.getElementById('globalSearchInput');
      var globalSourceFilter = document.getElementById('globalSourceFilter');
      activatePrimaryTab('tab-search', false);
      globalSearchInput.value = query;
      globalSourceFilter.value = 'all';
      setShowGlobalFavorites(false);
      setGlobalVisibleLimit(PAGE_SIZE);
      renderGlobalSearch();
      globalSearchInput.focus();
    }

    function exportGlobalCsv() {
      var lastGlobalMatches = getLastGlobalMatches();
      if (!lastGlobalMatches.length) return;
      var headers = ['Source', 'Number', 'Title', 'Metadata', 'URL'];
      var rows = lastGlobalMatches.map(function (r) {
        return [r.source, r.number || '', r.title || '', r.metadata || '', r.url || ''];
      });
      Storage.downloadFile('standards-search-results.csv', Utils.buildCsv(headers, rows), 'text/csv;charset=utf-8');
      showToast('Exported ' + lastGlobalMatches.length.toLocaleString() + ' Search All matches to CSV.');
    }

    function copyGlobalMarkdown() {
      var lastGlobalMatches = getLastGlobalMatches();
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

    function getPaletteCommands() {
      var globalSearchInput = document.getElementById('globalSearchInput');
      var searchInput = document.getElementById('searchInput');
      var jedecSearchInput = document.getElementById('jedecSearchInput');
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
        { type: 'Tool', title: 'PDN Decoupling Solution Analyzer & WCA Plots', sub: 'Target impedance, 5-strategy trade study, step-load droop ΔV(t) & Multi-Rail CCA consolidator', run: function () { Promise.resolve(activatePrimaryTab('tab-capmatrix', false)).then(function () { if (window.CapDatasheet && window.CapDatasheet.setCapmSubtab) window.CapDatasheet.setCapmSubtab('trade'); }); } },
        { type: 'Tool', title: 'Capacitor BOM Dispersion & Consolidation Analyzer', sub: 'Cluster QPL/commercial BOMs by case × capacitance, detect voltage spread & merge PNs', run: function () { Promise.resolve(activatePrimaryTab('tab-capmatrix', false)).then(function () { if (window.CapDatasheet && window.CapDatasheet.setCapmSubtab) window.CapDatasheet.setCapmSubtab('bom'); }); } },
        { type: 'Tool', title: 'MIL-Spec Capacitor PIN Builder & Compare Tray', sub: 'Build 32535 / 55681 / 55365 PINs, check DC-bias & EEE-INST-002 derating, compare QPLs', run: function () { Promise.resolve(activatePrimaryTab('tab-capmatrix', false)).then(function () { if (window.CapDatasheet && window.CapDatasheet.setCapmSubtab) window.CapDatasheet.setCapmSubtab('builder'); }); } },
        { type: 'Tool', title: 'Capacitor CV Disparity & Vendor Leadership Insights', sub: 'Compare KEMET vs KYOCERA AVX vs Vishay max capacitance & MIL-Spec rules', run: function () { Promise.resolve(activatePrimaryTab('tab-capmatrix', false)).then(function () { if (window.CapDatasheet && window.CapDatasheet.setCapmSubtab) window.CapDatasheet.setCapmSubtab('insights'); }); } },
        { type: 'Tool', title: 'MIL-PRF-55342 Chip Resistor Trade Study & PIN Builder', sub: '12 slash sheets (RM0402–RM2512), TCR E/H/K/M, 70→150 °C derating & pulse overload', run: function () { activatePrimaryTab('tab-resmatrix', false); } },
        { type: 'Tool', title: 'BOM Validator & Engineering Part Decoder (Caps & Resistors)', sub: 'Decode pasted BOM PINs + RefDes, catch configuration errors, and flag redundant values or traps', run: function () { activatePrimaryTab('tab-bomval', false); } },
        { type: 'Tool', title: 'PDR / CDR Review Dossier Exporter (PDF & Markdown)', sub: 'Aggregate Cap Trade, PDN WCA/MC, 55342 Resistors, BOM Audit & Derating into one package', run: function () { Promise.resolve(activatePrimaryTab('tab-tools', false)).then(function () { refreshDossierPreview(); var el = document.getElementById('reviewDossierSection'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }); } },
        { type: 'Tool', title: 'Pre-Cap Internal Visual Inspection Module (2010 / 2017 / 750 / 2032)', sub: '120-point commodity & pre-seal checklist (883-2010/2017/2032, 750-2069/2070/2072/2073 & epoxy spacing)', run: function () { activatePrimaryTab('tab-precap', false); } },
        { type: 'Guide', title: 'Tutorials & Playbooks: Understanding Test Methods', sub: '883 / 750 / 202 / 810H / 461G / DO-160G explained with interactive citation table & pitfalls', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('test-methods'); } },
        { type: 'Guide', title: 'Tutorials & Playbooks: MIL-PRF-55342 Chip Resistors', sub: 'Thin/thick film construction, D55342/07, Table II metallurgy, R_crit derating, WCCA, Level T & workbench', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('prf55342-deep-dive'); } },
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
        { type: 'Guide', title: 'Tutorials & Playbooks: ESD Physics & Controls (HBM, CDM & S20.20)', sub: 'TM 3015 / JS-001 HBM vs JS-002 CDM vs IEC 61000-4-2 waveforms, vendor qual, TLP window & interactive simulator', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('esd-hbm-cdm'); } },
        { type: 'Guide', title: 'Tutorials & Playbooks: Cross-Ecosystem Translation (DoD ↔ NASA ↔ ECSS ↔ Auto)', sub: 'Mapping DLA, NASA, ESA ECSS, IPC Space Addenda & AEC-Q100/Q200 gaps', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('cross-ecosystem'); } },
        { type: 'Guide', title: 'Tutorials & Playbooks: Microcircuit Thermal Resistances (θ_JA, Ψ_JT, Ψ_JB & θ_JC)', sub: 'JEDEC JESD51, TI SPRA953/SLVA462, why θ_JA is benchmark-only & T_J estimation workbench', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('thermal-resistance-ic'); } },
        { type: 'Action', title: 'CE Quiz Arena — 120-Question Component Engineering Quiz & High Scores', sub: 'Interactive color-coded quiz across 12 CE domains with teaching explanations & leaderboard', run: function () { window.location.href = './ce-quiz.html'; } },
        { type: 'Action', title: 'Live 3D Pre-Cap Microscope Simulator (Monolithic, Hybrid, Oscillator & Discrete)', sub: 'Interactive 3D inspection with oblique tilt, 10x-200x zoom, 22 randomized defects & scoring', run: function () { window.location.href = './precap-3d-sim.html'; } },
        { type: 'Action', title: '3D Wire-Bond Inspection Lab (MIL-STD-883 TM 2010 / 2011)', sub: 'Interactive 3D ball-stitch geometry, loop height, purple plague & wire-pull/shear mechanics lab', run: function () { window.location.href = './wirebond-3d-lab.html'; } },
        { type: 'Action', title: '3D X-Ray Radiography Lab (MIL-STD-883 TM 2012 / IPC-A-610)', sub: 'Interactive 3D CT laminography, BGA solder voiding, die-attach voids & FOD inspection lab', run: function () { window.location.href = './xray-3d-lab.html'; } },
        { type: 'Action', title: '3D C-SAM Acoustic Microscopy & Dye-Penetrant Lab (J-STD-035 / TM 2030)', sub: 'Interactive 3D tank, A-scan phase inversion, B/C/T-scans, UV fluorescent dye & J-STD-020 criteria', run: function () { window.location.href = './csam-3d-lab.html'; } },
        { type: 'Action', title: '3D Current Density & Die Stack-Up Lab (MIL-STD-883 TM 2018 / JEDEC JEP122)', sub: 'Interactive 3D nodal solver, PVD step coverage, SE SEM/BSE/OBIRCH, Blech & DPA cross-section lab', run: function () { window.location.href = './current-density-3d-lab.html'; } },
        { type: 'Action', title: 'ECAD Cross-Probe Studio (Schematic ↔ PBA ↔ BOM)', sub: 'Interactive air-gapped BOM, Schematic PDF & PBA cross-probing, DNP verifier & ECO diff', run: function () { window.location.href = './ecad-cross-probe/index.html'; } },
        { type: 'Action', title: 'Lessons Learned & Presentations Knowledge Base', sub: 'Search .pptx/.pdf/.docx engineering lessons, copy UNC paths, scan folders & curate metadata with AI', run: function () { window.location.href = './lessons-learned.html'; } },
        { type: 'Calculator', title: 'Calculator: IPC-6012 Class 3 & Space Addendum (3/A) Lot Acceptance', sub: 'Plating thickness, annular ring, etchback & microvia accept/reject workbench', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('ipc6012-class3-lot-acceptance'); } },
        { type: 'Calculator', title: 'Calculator: Microcircuit Thermal Resistance & T_J Workbench', sub: 'Psi_JT vs Theta_JC, Psi_JB vs Theta_JA, vacuum conduction stackup & 2-R parallel T_J calculator', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('thermal-resistance-ic'); } },
        { type: 'Calculator', title: 'Calculator: DPA Thinning Metallization Step-Coverage & J-Calc', sub: 'FIB/SEM tilt correction, TM 2018 visual limit, J_avg/J_RMS & Black electromigration MTF MRB', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('dpa-thinning-metallization'); } },
        { type: 'Calculator', title: 'Calculator: MIL-STD-883 TM 2011 Bond-Pull & TM 2019 Die-Shear', sub: 'Wire alloy minimum pull force & die attach shear strength qualification calculator', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('wirebond-dieattach-883'); } },
        { type: 'Calculator', title: 'Calculator: MIL-PRF-55342 R_crit, PIN Builder, EOL WCCA & Pulse Workbench', sub: 'Dual power/voltage derating (/01–/12), D55342/07 PIN auditor, RF impedance & FR-4 CTE pulse SOA', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('prf55342-deep-dive'); } },
        { type: 'Calculator', title: 'Simulator: ESD Waveforms, Vendor Qualification & TLP / S20.20 Compliance', sub: 'Interactive HBM/CDM/IEC 61000-4-2 oscilloscope, JS-001/JS-002 qual runner, TLP latch-up window & S20.20 audit', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('tutorialsSection', false); renderTutorials('esd-hbm-cdm'); } },
        { type: 'Tool', title: 'MSL Dry-Pack, Floor-Life & Bake Calculator (J-STD-020 / J-STD-033)', sub: 'Ambient floor-life derating, popcorning risk & 125 °C / 40 °C reel bake schedule', run: function () { activatePrimaryTab('tab-tools', false); var mSec = document.getElementById('mslBakeSection'); if (mSec && mSec.scrollIntoView) mSec.scrollIntoView({ behavior: 'smooth', block: 'start' }); } },
        { type: 'Tool', title: 'Batch PSDA Stress & Derating Matrix (EEE-INST-002 / ECSS)', sub: 'Paste/CSV multi-part derating audit with Vector PDF PSDA compliance matrix export', run: function () { activatePrimaryTab('tab-tools', false); var pSec = document.getElementById('psdaBatchSection'); if (pSec && pSec.scrollIntoView) pSec.scrollIntoView({ behavior: 'smooth', block: 'start' }); } },
        { type: 'Tool', title: 'Radiation Hardness (TID / ELDRS / SEE) Margin Tracker', sub: 'Mission TID x RDF margin, TM 1019 Cond. D bipolar ELDRS flags & LET_th threshold checks', run: function () { activatePrimaryTab('tab-tools', false); var rSec = document.getElementById('radiationTrackerSection'); if (rSec && rSec.scrollIntoView) rSec.scrollIntoView({ behavior: 'smooth', block: 'start' }); } },
        { type: 'Guide', title: 'Upscreening & Qualification Delta Flow Builder (COTS/QML-Q -> Space SCD)', sub: 'Generate 883/750/202 test sequence, DPA/RGA sample quantities & SOW appendix across 17 specs', run: function () { activatePrimaryTab('tab-guides', false); activateGuideSection('screeningGuidesSection', false); var uEl = document.getElementById('upscreeningBuilderMount'); if (uEl && uEl.scrollIntoView) uEl.scrollIntoView({ behavior: 'smooth', block: 'start' }); } },
        { type: 'Workbench', title: 'Failure Analysis (FA) & MRB Investigation Lab (MIL-STD-1580 / 883 TM 5003)', sub: '14 FA scenarios, sequence guardrails, 14 lab tools, 6 forensic battles & 8D MRB PDF export', run: function () { activatePrimaryTab('tab-fa', false); } },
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
      var paletteItems = getPaletteItems();
      if (!paletteItems.length) {
        setPaletteSelectedIndex(0);
        return;
      }
      var selectedIdx = (nextIndex + paletteItems.length) % paletteItems.length;
      setPaletteSelectedIndex(selectedIdx);
      var list = document.getElementById('commandPaletteResults');
      Array.prototype.forEach.call(list.children, function (li, idx) {
        var btn = li.firstChild;
        var isSelected = idx === selectedIdx;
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
      var paletteItems = [];
      var quickBookmarks = getQuickBookmarks();
      var recentDocs = getRecentDocs();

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

      setPaletteItems(paletteItems);
      setPaletteSelectedIndex(0);
      list.replaceChildren();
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
      setPaletteReturnFocus(document.activeElement);
      backdrop.hidden = false;
      input.value = '';
      renderCommandPalette();
      input.focus();
    }

    function closeCommandPalette(restoreFocus) {
      var backdrop = document.getElementById('commandPalette');
      if (backdrop.hidden) return;
      backdrop.hidden = true;
      var returnEl = getPaletteReturnFocus();
      if (restoreFocus !== false && returnEl && typeof returnEl.focus === 'function') {
        returnEl.focus();
      }
      setPaletteReturnFocus(null);
    }

    return {
      buildUnifiedSearchIndex: buildUnifiedSearchIndex,
      ensureGlobalSearchIndex: ensureGlobalSearchIndex,
      searchUnifiedRecords: searchUnifiedRecords,
      renderGlobalSearchFreshness: renderGlobalSearchFreshness,
      renderGlobalSearch: renderGlobalSearch,
      openUnifiedSearch: openUnifiedSearch,
      exportGlobalCsv: exportGlobalCsv,
      copyGlobalMarkdown: copyGlobalMarkdown,
      updatePaletteSelection: updatePaletteSelection,
      executePaletteItem: executePaletteItem,
      renderCommandPalette: renderCommandPalette,
      openCommandPalette: openCommandPalette,
      closeCommandPalette: closeCommandPalette
    };
  }

  return {
    createSearchController: createSearchController
  };
}));
