/*
 * DLA MilSpec Finder — Engineering Tools, Decoder, Scanner, BOM Auditor, Derating & Test Methods UI Controller
 * Extracted from finder.js for modular offline UI architecture.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.FinderToolsUi = api;
}(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  function defaultAppendCell(tr, text, bold) {
    var td = document.createElement('td');
    if (bold) {
      var s = document.createElement('strong');
      s.textContent = text;
      td.appendChild(s);
    } else {
      td.textContent = text;
    }
    tr.appendChild(td);
    return td;
  }

  /**
   * Create the Engineering Tools UI controller.
   */
  function createToolsController(deps) {
    deps = deps || {};
    var Utils = deps.Utils || (typeof window !== 'undefined' && window.DLAUtils) || {};
    var Tools = deps.Tools || (typeof window !== 'undefined' && window.DLATools) || {};
    var Storage = deps.Storage || (typeof window !== 'undefined' && window.DLAStorage) || {};
    var Data = deps.Data || (typeof window !== 'undefined' && window.DLAReferenceData) || {};
    var DERATING_RULES = deps.deratingRules || Data.DERATING_RULES || [];
    var getTestMethodStandards = function () {
      return deps.milTestMethodStandards || (typeof window !== 'undefined' && window.MIL_TEST_METHOD_STANDARDS) || [];
    };
    var getTestMethods = function () {
      return deps.milTestMethods || (typeof window !== 'undefined' && window.MIL_TEST_METHODS) || [];
    };

    var getActiveTabId = deps.getActiveTabId || function () { return ''; };
    var syncUrlHash = deps.syncUrlHash || function () {};
    var ensureGlobalSearchIndex = deps.ensureGlobalSearchIndex || function () { return []; };
    var activatePrimaryTab = deps.activatePrimaryTab || function () {};
    var activateGuideSection = deps.activateGuideSection || function () {};
    var renderScreeningGuide = deps.renderScreeningGuide || function () {};
    var setPackage3dIds = deps.setPackage3dIds || function () {};
    var renderPackageVisualizer = deps.renderPackageVisualizer || function () {};
    var createLocalPdfButton = deps.createLocalPdfButton || function () { return null; };
    var bindRecentTracking = deps.bindRecentTracking || function () {};
    var openUnifiedSearch = deps.openUnifiedSearch || function () {};
    var openSavedLinkEditor = deps.openSavedLinkEditor || function () {};
    var showToast = deps.showToast || function () {};
    var copyTextToClipboard = deps.copyTextToClipboard || function () {};
    var downloadTextFile = deps.downloadTextFile || function () {};
    var appendCell = deps.appendCell || defaultAppendCell;
    var appendHighlightedText = deps.appendHighlightedText || function (el, t) { el.textContent = t; };
    var createFavoriteButton = deps.createFavoriteButton || function () { return document.createElement('button'); };
    var createCopyCitationButton = deps.createCopyCitationButton || function () { return document.createElement('button'); };
    var isTabInitialized = deps.isTabInitialized || function () { return false; };
    var renderGlobalSearch = deps.renderGlobalSearch || function () {};
    var refreshInitializedTabsAfterVault = deps.refreshInitializedTabsAfterVault || function () {};

    var getLocalPdfVault = deps.getLocalPdfVault || function () { return null; };
    var setLocalPdfVault = deps.setLocalPdfVault || function () {};
    var getLocalVaultFolderName = deps.getLocalVaultFolderName || function () { return ''; };
    var setLocalVaultFolderName = deps.setLocalVaultFolderName || function () {};
    var getVisibleTestMethodsLimit = deps.getVisibleTestMethodsLimit || function () { return 80; };
    var getLastTestMethodMatches = deps.getLastTestMethodMatches || function () { return []; };
    var setLastTestMethodMatches = deps.setLastTestMethodMatches || function () {};

    var lastScannerAudit = null;
    var lastBomRows = [];
    var lastDerating = null;

    function renderPartDecoder() {
      var input = document.getElementById('decoderInput');
      var output = document.getElementById('decoderOutput');
      if (!input || !output) return;
      var raw = input.value.trim();
      output.replaceChildren();

      if (!raw) {
        var placeholder = document.createElement('p');
        placeholder.className = 'tools-placeholder';
        placeholder.textContent = 'Enter a part number or click an example above to inspect its anatomy.';
        output.appendChild(placeholder);
        if (getActiveTabId() === 'tab-tools') syncUrlHash();
        return;
      }

      var decoded = Tools.decodePartOrStandardNumber(raw, ensureGlobalSearchIndex());
      if (!decoded) {
        var none = document.createElement('p');
        none.className = 'tools-placeholder';
        none.textContent = 'Could not recognize "' + raw + '" as a DLA SMD, JAN/JANTX/JANS discrete, M55342 resistor, CDR/M39003/M39014 capacitor, D38999 connector, Mil-Spec, IPC/J-STD, JEDEC, or NASA identifier. Try Search all instead.';
        output.appendChild(none);
        if (getActiveTabId() === 'tab-tools') syncUrlHash();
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
            setPackage3dIds(nextIds);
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

      if (getActiveTabId() === 'tab-tools') syncUrlHash();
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
      var vault = getLocalPdfVault();
      var folderName = getLocalVaultFolderName();

      if (!vault || !vault.count) {
        browser.hidden = true;
        unlinkBtn.hidden = true;
        topbarPill.hidden = true;
        status.classList.add('is-empty');
        status.textContent = 'No local PDF folder linked in this session.';
        return;
      }

      status.classList.remove('is-empty');
      status.textContent = 'Linked "' + folderName + '" — ' + vault.count.toLocaleString() +
        ' local PDF' + (vault.count === 1 ? '' : 's') + ' indexed in browser memory. Matching cards now display Local PDF ↗.';
      unlinkBtn.hidden = false;
      browser.hidden = false;
      topbarPill.textContent = 'PDF Vault: ' + vault.count.toLocaleString();
      topbarPill.hidden = false;

      var query = document.getElementById('localVaultSearch').value.trim().toLocaleLowerCase();
      var filtered = vault.files.filter(function (entry) {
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
      refreshInitializedTabsAfterVault();
      if (lastScannerAudit) runStandardsScanner();
      var decEl = document.getElementById('decoderInput');
      if (decEl && decEl.value.trim()) renderPartDecoder();
    }

    function applyLocalPdfVault(folderName, entries) {
      var resolvedName = folderName || 'Selected folder';
      var vault = Tools.indexLocalPdfFiles(entries);
      setLocalVaultFolderName(resolvedName);
      setLocalPdfVault(vault);
      refreshTabsForVaultChange();
      if (vault.count > 0) {
        showToast('Indexed ' + vault.count.toLocaleString() + ' local PDFs from "' + resolvedName + '".');
      } else {
        showToast('No .pdf files were found in "' + resolvedName + '".');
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
      setLocalPdfVault(null);
      setLocalVaultFolderName('');
      document.getElementById('localPdfFolderInput').value = '';
      document.getElementById('localVaultSearch').value = '';
      refreshTabsForVaultChange();
      showToast('Disconnected local PDF folder.');
    }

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

      var stressOut = document.getElementById('deratingStressResults');
      var applied = {
        voltage: (document.getElementById('deratingAppliedVoltage') || {}).value,
        power: (document.getElementById('deratingAppliedPower') || {}).value,
        temp: (document.getElementById('deratingAppliedTemp') || {}).value
      };
      var stress = Tools.evaluateDeratingStress(res, applied);
      lastDerating = {
        result: res,
        stress: stress,
        levelLabel: lvlEl.options[lvlEl.selectedIndex] ? lvlEl.options[lvlEl.selectedIndex].textContent : lvlEl.value,
        rated: { v: vEl ? vEl.value : '', p: pEl ? pEl.value : '', t: tEl ? tEl.value : '' }
      };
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

    function renderTestMethodPartLinks() {
      var container = document.getElementById('testMethodPartLinks');
      if (!container) return;
      container.replaceChildren();
      var stds = getTestMethodStandards();

      stds.forEach(function (std) {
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

      var stds = getTestMethodStandards();
      var methods = getTestMethods();
      var parts = [];
      var seen = new Set();
      stds.forEach(function (std) {
        if (selectedStandard && selectedStandard !== 'all' && std.id !== selectedStandard) return;
        (std.parts || []).forEach(function (part) {
          if (seen.has(part.id)) return;
          seen.add(part.id);
          var count = methods.filter(function (m) {
            return (!selectedStandard || selectedStandard === 'all' || m.standard === selectedStandard) && m.part === part.id;
          }).length;
          parts.push({ id: part.id, label: (selectedStandard && selectedStandard !== 'all' ? part.label : part.id) + ' (' + count + ')' });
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
      var stds = getTestMethodStandards();
      var methods = getTestMethods();
      stdSelect.replaceChildren();

      var allOpt = document.createElement('option');
      allOpt.value = 'all';
      allOpt.textContent = 'All standards (' + methods.length.toLocaleString() + ')';
      stdSelect.appendChild(allOpt);

      stds.forEach(function (std) {
        var count = methods.filter(function (m) { return m.standard === std.id; }).length;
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
      var methods = getTestMethods();
      var query = document.getElementById('testMethodSearchInput').value;
      var stdFilter = document.getElementById('testMethodStandardFilter').value || 'all';
      var partFilter = document.getElementById('testMethodPartFilter').value || 'all';
      var terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);

      var matches = Tools.filterTestMethods(methods, query, stdFilter, partFilter);
      setLastTestMethodMatches(matches);

      var shown = matches.slice(0, getVisibleTestMethodsLimit());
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
          if (isTabInitialized('tab-search')) renderGlobalSearch();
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
        openLink.textContent = tm.actionLabel || (tm.pdfFile + ' ↗');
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
        ' (' + methods.length.toLocaleString() + ' indexed across MIL-STD-883, 750, 202, 810H, 461G & RTCA DO-160G)';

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
      var matches = getLastTestMethodMatches();
      if (!matches.length) return;
      var headers = ['Standard', 'Method', 'Base Method', 'Title', 'Conditions / Range', 'Part', 'Sub-Group', 'Source File', 'URL', 'Notes'];
      var rows = matches.map(function (tm) {
        return [tm.standard, tm.method, tm.baseMethod, tm.title, tm.conditions || '', tm.partLabel, tm.subGroup, tm.pdfFile, tm.url, tm.note];
      });
      Storage.downloadFile('mil-std-test-methods.csv', Utils.buildCsv(headers, rows), 'text/csv;charset=utf-8');
      showToast('Exported ' + matches.length.toLocaleString() + ' test methods to CSV.');
    }

    function copyTestMethodsMarkdown() {
      var matches = getLastTestMethodMatches();
      if (!matches.length) return;
      var subset = matches.slice(0, 200);
      var headers = ['Citation', 'Title', 'Part', 'Official Source'];
      var rows = subset.map(function (tm) {
        return [tm.citation, tm.title, tm.partLabel, tm.url];
      });
      Storage.copyToClipboard(Utils.buildMarkdownTable(headers, rows)).then(function () {
        showToast('Copied Markdown table (' + subset.length.toLocaleString() + ' test methods).');
      }).catch(function () { showToast('Could not copy Markdown table.'); });
    }

    function getBomAuditSnapshot() {
      var baselineEl = document.getElementById('bomBaselineSelect');
      var baseline = baselineEl ? baselineEl.value : 'space';
      var rows = lastBomRows.slice();
      return {
        baseline: baseline,
        total: rows.length,
        pass: rows.filter(function (r) { return r.status === 'pass'; }).length,
        review: rows.filter(function (r) { return r.status === 'review'; }).length,
        flag: rows.filter(function (r) { return r.status === 'flag'; }).length,
        rows: rows
      };
    }

    function getDeratingSnapshot() {
      if (!lastDerating) renderDeratingCalculator();
      return lastDerating ? Object.assign({}, lastDerating) : null;
    }

    return {
      renderPartDecoder: renderPartDecoder,
      runStandardsScanner: runStandardsScanner,
      handleScannerFile: handleScannerFile,
      exportScannerCsv: exportScannerCsv,
      copyScannerMarkdown: copyScannerMarkdown,
      renderLocalVaultBrowser: renderLocalVaultBrowser,
      refreshTabsForVaultChange: refreshTabsForVaultChange,
      applyLocalPdfVault: applyLocalPdfVault,
      linkLocalPdfFolder: linkLocalPdfFolder,
      unlinkLocalPdfFolder: unlinkLocalPdfFolder,
      renderBomAuditor: renderBomAuditor,
      exportBomCsv: exportBomCsv,
      copyBomMarkdown: copyBomMarkdown,
      populateDeratingCommodities: populateDeratingCommodities,
      renderDeratingCalculator: renderDeratingCalculator,
      copyDeratingMarkdown: copyDeratingMarkdown,
      renderTestMethodPartLinks: renderTestMethodPartLinks,
      populateTestMethodPartFilter: populateTestMethodPartFilter,
      populateTestMethodFilters: populateTestMethodFilters,
      renderTestMethods: renderTestMethods,
      exportTestMethodsCsv: exportTestMethodsCsv,
      copyTestMethodsMarkdown: copyTestMethodsMarkdown,
      getBomAuditSnapshot: getBomAuditSnapshot,
      getDeratingSnapshot: getDeratingSnapshot
    };
  }

  return {
    createToolsController: createToolsController
  };
}));
