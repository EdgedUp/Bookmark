/*
 * DLA MilSpec Finder — Reference Guides, Spec Comparator, Cheat Sheets, Screening Flows & Tutorials Controller
 * Extracted from finder.js for modular offline UI architecture.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.FinderGuidesUi = api;
}(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  /**
   * Create the Reference & Guides UI controller.
   */
  function createGuidesController(deps) {
    deps = deps || {};
    var Utils = deps.Utils || (typeof window !== 'undefined' && window.DLAUtils) || {};
    var Tools = deps.Tools || (typeof window !== 'undefined' && window.DLATools) || {};
    var Data = deps.Data || (typeof window !== 'undefined' && window.DLAReferenceData) || {};
    var RELATED_STANDARDS = deps.relatedStandards || Data.RELATED_STANDARDS || [];
    var STATIC_INDUSTRY_REFERENCES = deps.staticIndustryReferences || Data.STATIC_INDUSTRY_REFERENCES || [];
    var ENGINEERING_GLOSSARY = deps.engineeringGlossary || Data.ENGINEERING_GLOSSARY || [];
    var FAILURE_TEST_MATCHER = deps.failureTestMatcher || Data.FAILURE_TEST_MATCHER || [];
    var DLA_DOCUMENT_AUTHORITY = deps.dlaDocumentAuthority || Data.DLA_DOCUMENT_AUTHORITY || [];
    var STANDARD_EQUIVALENCY_MATRIX = deps.standardEquivalencyMatrix || Data.STANDARD_EQUIVALENCY_MATRIX || [];
    var ENGINEERING_CHEAT_SHEETS = deps.engineeringCheatSheets || Data.ENGINEERING_CHEAT_SHEETS || {};
    var EEE_INST_002_OVERLAY = deps.eeeInst002Overlay || Data.EEE_INST_002_OVERLAY || {};
    var TUTORIAL_PLAYBOOKS = deps.tutorialPlaybooks || Data.TUTORIAL_PLAYBOOKS || [];
    var SPEC_COMPARISON_PROFILES = deps.specComparisonProfiles || Data.SPEC_COMPARISON_PROFILES || [];
    var SPEC_COMPARISON_PRESETS = deps.specComparisonPresets || Data.SPEC_COMPARISON_PRESETS || [];

    var baseCollator = deps.baseCollator || new Intl.Collator(undefined, { sensitivity: 'base' });
    var getActiveTabId = deps.getActiveTabId || function () { return ''; };
    var getActiveGuideSection = deps.getActiveGuideSection || function () { return ''; };
    var getActiveCheatSheet = deps.getActiveCheatSheet || function () { return 'assurance'; };
    var setActiveCheatSheet = deps.setActiveCheatSheet || function () {};
    var getActiveScreeningGuide = deps.getActiveScreeningGuide || function () { return 'prf32535'; };
    var setActiveScreeningGuide = deps.setActiveScreeningGuide || function () {};
    var getActiveTutorialId = deps.getActiveTutorialId || function () { return 'test-methods'; };
    var setActiveTutorialId = deps.setActiveTutorialId || function () {};
    var resetTestMethodsLimit = deps.resetTestMethodsLimit || function () {};

    var syncUrlHash = deps.syncUrlHash || function () {};
    var activatePrimaryTab = deps.activatePrimaryTab || function () {};
    var activateGuideSection = deps.activateGuideSection || function () {};
    var appendHighlightedText = deps.appendHighlightedText || function (el, t) { el.textContent = t; };
    var appendRelatedStandards = deps.appendRelatedStandards || function () {};
    var copyTextToClipboard = deps.copyTextToClipboard || function () {};
    var copyTextWithToast = deps.copyTextWithToast || function () {};
    var downloadTextFile = deps.downloadTextFile || function () {};
    var showToast = deps.showToast || function () {};
    var openUnifiedSearch = deps.openUnifiedSearch || function () {};
    var openInGlobalSearch = deps.openInGlobalSearch || function () {};
    var renderDlaTable = deps.renderDlaTable || function () {};
    var populateTestMethodPartFilter = deps.populateTestMethodPartFilter || function () {};
    var renderTestMethods = deps.renderTestMethods || function () {};
    var renderPartDecoder = deps.renderPartDecoder || function () {};
    var renderDeratingCalculator = deps.renderDeratingCalculator || function () {};
    var documents = deps.documents || [];
    var browseDlaByType = deps.browseDlaByType || function () {};
    var loadLazyBundle = deps.loadLazyBundle || function () { return Promise.resolve(); };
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
      if (getActiveTabId() === 'tab-guides') syncUrlHash();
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
            browseDlaByType(item.type);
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
      if (getActiveTabId() === 'tab-guides') syncUrlHash();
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
      setActiveCheatSheet(sheetId || 'assurance');
      var tabs = document.querySelectorAll('.cheat-sheet-tab');
      Array.prototype.forEach.call(tabs, function (btn) {
        var selected = btn.getAttribute('data-sheet') === getActiveCheatSheet();
        btn.setAttribute('aria-selected', selected ? 'true' : 'false');
      });

      var container = document.getElementById('cheatSheetBody');
      container.replaceChildren();

      if (getActiveCheatSheet() === 'assurance') {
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
      } else if (getActiveCheatSheet() === 'ipc') {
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
      } else if (getActiveCheatSheet() === 'msl') {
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

        // Visual MSL Lifecycle Plate
        if (ENGINEERING_CHEAT_SHEETS.mslVisual) {
          var mslVis = ENGINEERING_CHEAT_SHEETS.mslVisual;
          var mslVisWrap = document.createElement('div');
          mslVisWrap.className = 'tutorial-visual-strip';
          var mslFig = document.createElement('figure');
          mslFig.className = 'tutorial-visual-figure';
          var mslImg = document.createElement('img');
          mslImg.src = mslVis.src;
          mslImg.alt = mslVis.alt || mslVis.title || '';
          mslImg.loading = 'lazy';
          mslFig.appendChild(mslImg);
          var mslCap = document.createElement('figcaption');
          var mslCapTitle = document.createElement('strong');
          mslCapTitle.textContent = mslVis.title;
          mslCap.appendChild(mslCapTitle);
          if (mslVis.caption) {
            mslCap.appendChild(document.createTextNode(' \u2014 ' + mslVis.caption));
          }
          mslFig.appendChild(mslCap);
          mslVisWrap.appendChild(mslFig);
          container.appendChild(mslVisWrap);
        }

        // MSL Floor-Life Log-Scale Bar Graph + Interactive Accumulator/Pause/Bake Simulator
        var mslSimWrap = document.createElement('div');
        mslSimWrap.id = 'mslSimWrap';
        mslSimWrap.className = 'dpam-calc-card';
        var simTitle = document.createElement('h4');
        simTitle.textContent = 'MSL Floor-Life Graph & Interactive Accumulator / Pause / Bake-Out Simulator (J-STD-033D)';
        mslSimWrap.appendChild(simTitle);

        // Log-scale floor life bar chart SVG
        var svgNs = 'http://www.w3.org/2000/svg';
        var barSvg = document.createElementNS(svgNs, 'svg');
        barSvg.setAttribute('class', 'msl-bar-svg dpam-step-svg');
        barSvg.setAttribute('viewBox', '0 0 640 135');
        var barBg = document.createElementNS(svgNs, 'rect');
        barBg.setAttribute('x', '0'); barBg.setAttribute('y', '0'); barBg.setAttribute('width', '640'); barBg.setAttribute('height', '135'); barBg.setAttribute('fill', '#0f172a');
        barSvg.appendChild(barBg);
        [
          { lbl: 'MSL 2 (1 yr = 8760h)', hrs: 8760, col: '#10b981' },
          { lbl: 'MSL 2a (4 wk = 672h)', hrs: 672, col: '#34d399' },
          { lbl: 'MSL 3 (168h / 7d)', hrs: 168, col: '#38bdf8' },
          { lbl: 'MSL 4 (72h / 3d)', hrs: 72, col: '#fbbf24' },
          { lbl: 'MSL 5 (48h / 2d)', hrs: 48, col: '#f97316' },
          { lbl: 'MSL 5a (24h / 1d)', hrs: 24, col: '#ef4444' }
        ].forEach(function (b, idx) {
          var y = 14 + idx * 19;
          var w = Math.max(40, (Math.log10(b.hrs) / Math.log10(8760)) * 390);
          var r = document.createElementNS(svgNs, 'rect');
          r.setAttribute('x', '165'); r.setAttribute('y', String(y)); r.setAttribute('width', w.toFixed(1)); r.setAttribute('height', '13'); r.setAttribute('rx', '3'); r.setAttribute('fill', b.col);
          barSvg.appendChild(r);
          var tx = document.createElementNS(svgNs, 'text');
          tx.setAttribute('x', '158'); tx.setAttribute('y', String(y + 10)); tx.setAttribute('text-anchor', 'end'); tx.setAttribute('fill', '#e2e8f0'); tx.setAttribute('font-size', '10');
          tx.textContent = b.lbl;
          barSvg.appendChild(tx);
        });
        mslSimWrap.appendChild(barSvg);

        // Interactive Controls
        var mslState = { level: '168', ambientMult: '1', exp1: 60, action: 'dry5', storeHrs: 320, exp2: 40 };
        var mslCtrl = document.createElement('div');
        mslCtrl.className = 'capm-finder-controls';

        function addMslSel(id, lbl, opts, key) {
          var l = document.createElement('label'); l.className = 'precap-field';
          var sp = document.createElement('span'); sp.textContent = lbl; l.appendChild(sp);
          var s = document.createElement('select'); s.id = id;
          opts.forEach(function (o) {
            var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1];
            if (String(mslState[key]) === String(o[0])) op.selected = true;
            s.appendChild(op);
          });
          s.addEventListener('change', function () { mslState[key] = s.value; renderMslSim(); });
          l.appendChild(s); mslCtrl.appendChild(l);
        }

        function addMslNum(id, lbl, key) {
          var l = document.createElement('label'); l.className = 'precap-field';
          var sp = document.createElement('span'); sp.textContent = lbl; l.appendChild(sp);
          var i = document.createElement('input'); i.id = id; i.type = 'number'; i.min = '0'; i.value = String(mslState[key]);
          i.addEventListener('input', function () { mslState[key] = Math.max(0, Number(i.value) || 0); renderMslSim(); });
          l.appendChild(i); mslCtrl.appendChild(l);
        }

        addMslSel('mslLevelSel', 'MSL Level ▾', [['672', 'MSL 2a (672 hr)'], ['168', 'MSL 3 (168 hr)'], ['72', 'MSL 4 (72 hr)'], ['48', 'MSL 5 (48 hr)'], ['24', 'MSL 5a (24 hr)']], 'level');
        addMslSel('mslAmbSel', 'Factory Ambient ▾', [['1', 'Standard ≤30°C / 60% RH (1×)'], ['2', 'Hot/Humid 30°C / 70% RH (2× Rate)'], ['0.5', 'Cool/Dry 20°C / 40% RH (0.5× Rate)']], 'ambientMult');
        addMslNum('mslExp1Inp', 'Exposure 1 (hr)', 'exp1');
        addMslSel('mslActionSel', 'Between-Run Storage ▾', [
          ['dry5', '≤5% RH Dry Cabinet (Pause + 5× Reset)'],
          ['mbb', '≤10% RH Dry Box / MBB Re-Seal (Pause Only)'],
          ['bake125', '125 °C Tray Bake-Out (Full Reset)'],
          ['open', 'Left Open on Feeder (Keeps Ticking)']
        ], 'action');
        addMslNum('mslStoreInp', 'Storage / Bake Time (hr)', 'storeHrs');
        addMslNum('mslExp2Inp', 'Exposure 2 (hr)', 'exp2');
        mslSimWrap.appendChild(mslCtrl);

        var tlSvg = document.createElementNS(svgNs, 'svg');
        tlSvg.setAttribute('class', 'msl-timeline-svg dpam-step-svg');
        tlSvg.setAttribute('viewBox', '0 0 640 110');
        var mslVerdict = document.createElement('div');
        mslVerdict.className = 'dpam-rationale-box';

        function renderMslSim() {
          var maxHrs = Number(mslState.level);
          var mult = Number(mslState.ambientMult);
          var eff1 = mslState.exp1 * mult;
          var eff2 = mslState.exp2 * mult;
          var resetAchieved = false;
          var usedAfterStore = eff1;

          if (mslState.action === 'bake125' && mslState.storeHrs >= 24) {
            usedAfterStore = 0;
            resetAchieved = true;
          } else if (mslState.action === 'dry5' && mslState.storeHrs >= eff1 * 5 && eff1 <= maxHrs) {
            usedAfterStore = 0;
            resetAchieved = true;
          } else if (mslState.action === 'open') {
            usedAfterStore = eff1 + mslState.storeHrs * mult;
          }
          var totalUsed = usedAfterStore + eff2;
          var remaining = Math.max(0, maxHrs - totalUsed);
          var pass = totalUsed <= maxHrs;

          tlSvg.replaceChildren();
          var bg = document.createElementNS(svgNs, 'rect');
          bg.setAttribute('x', '0'); bg.setAttribute('y', '0'); bg.setAttribute('width', '640'); bg.setAttribute('height', '110'); bg.setAttribute('fill', '#0f172a');
          tlSvg.appendChild(bg);

          // Budget track
          var trk = document.createElementNS(svgNs, 'rect');
          trk.setAttribute('x', '24'); trk.setAttribute('y', '42'); trk.setAttribute('width', '592'); trk.setAttribute('height', '24'); trk.setAttribute('rx', '5'); trk.setAttribute('fill', '#1e293b'); trk.setAttribute('stroke', '#475569');
          tlSvg.appendChild(trk);

          var pctUsed = Math.min(1, totalUsed / Math.max(1, maxHrs));
          var fill = document.createElementNS(svgNs, 'rect');
          fill.setAttribute('x', '24'); fill.setAttribute('y', '42'); fill.setAttribute('width', (pctUsed * 592).toFixed(1)); fill.setAttribute('height', '24'); fill.setAttribute('rx', '5');
          fill.setAttribute('fill', pass ? (pctUsed > 0.75 ? '#f59e0b' : '#10b981') : '#ef4444');
          tlSvg.appendChild(fill);

          var ht = document.createElementNS(svgNs, 'text');
          ht.setAttribute('x', '24'); ht.setAttribute('y', '26'); ht.setAttribute('fill', '#e2e8f0'); ht.setAttribute('font-size', '11'); ht.setAttribute('font-weight', '700');
          ht.textContent = 'Floor-Life Clock: ' + Math.round(totalUsed) + ' hr Effective Used / ' + maxHrs + ' hr Budget' + (resetAchieved ? ' (CLOCK RESET!)' : '');
          tlSvg.appendChild(ht);

          var bt = document.createElementNS(svgNs, 'text');
          bt.setAttribute('x', '24'); bt.setAttribute('y', '90'); bt.setAttribute('fill', pass ? '#10b981' : '#ef4444'); bt.setAttribute('font-size', '10.5'); bt.setAttribute('font-weight', '700');
          bt.textContent = pass ? ('SAFE FOR REFLOW — ' + Math.round(remaining) + ' hr remaining') : ('FLOOR LIFE EXCEEDED BY ' + Math.round(totalUsed - maxHrs) + ' hr — BAKE REQUIRED');
          tlSvg.appendChild(bt);

          mslVerdict.textContent = '';
          mslVerdict.className = 'dpam-rationale-box ' + (pass ? 'is-pass' : 'is-fail');
          var st = document.createElement('strong');
          st.textContent = pass ? 'SAFE TO REFLOW: ' : 'BAKE-OUT REQUIRED (J-STD-033D): ';
          mslVerdict.appendChild(st);
          mslVerdict.appendChild(document.createTextNode(
            'Exp 1 = ' + eff1 + ' hr eff. -> ' +
            (resetAchieved ? 'Clock RESET to 0 hr during storage' : (mslState.action === 'open' ? 'Continued ticking in open air' : 'Clock PAUSED during dry storage')) +
            ' -> Exp 2 = ' + eff2 + ' hr eff. Total = ' + Math.round(totalUsed) + ' / ' + maxHrs + ' hr.'
          ));
        }

        mslSimWrap.appendChild(tlSvg);
        mslSimWrap.appendChild(mslVerdict);
        renderMslSim();
        container.appendChild(mslSimWrap);

        // 4 Real-World MSL Scenario Cards (rendered as divs so tbody tr count stays 8)
        if (ENGINEERING_CHEAT_SHEETS.mslScenarios && ENGINEERING_CHEAT_SHEETS.mslScenarios.length) {
          var scHead = document.createElement('h3');
          scHead.className = 'cheat-sheet-subheading';
          scHead.textContent = 'Real-World MSL Accumulation, Dry-Cabinet Pause & Bake-Out Examples';
          container.appendChild(scHead);
          var scGrid = document.createElement('div');
          scGrid.className = 'tutorial-pf-grid';
          ENGINEERING_CHEAT_SHEETS.mslScenarios.forEach(function (sc) {
            var c = document.createElement('div');
            c.className = 'tutorial-pf-card msl-scenario-card';
            var h = document.createElement('strong'); h.textContent = sc.title + ' [' + sc.level + ']'; c.appendChild(h);
            var tl = document.createElement('div'); tl.className = 'tutorial-pf-origin'; tl.textContent = sc.timeline; c.appendChild(tl);
            var resBox = document.createElement('div');
            resBox.className = sc.outcome.indexOf('PASS') !== -1 ? 'tutorial-pf-pass' : 'tutorial-pf-fail';
            var outB = document.createElement('strong'); outB.textContent = sc.outcome + ': ';
            resBox.appendChild(outB);
            resBox.appendChild(document.createTextNode(sc.detail));
            c.appendChild(resBox);
            scGrid.appendChild(c);
          });
          container.appendChild(scGrid);
        }
      } else if (getActiveCheatSheet() === 'finishes') {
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
      } else if (getActiveCheatSheet() === 'screening') {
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
      setActiveScreeningGuide(catalog[specId] ? specId : 'prf32535');
      var tabs = document.querySelectorAll('.screening-guide-tab');
      Array.prototype.forEach.call(tabs, function (btn) {
        var selected = btn.getAttribute('data-spec') === getActiveScreeningGuide();
        btn.setAttribute('aria-selected', selected ? 'true' : 'false');
      });

      var pedSelect = document.getElementById('screeningPedigreeSelect');
      var cols = (catalog[getActiveScreeningGuide()].data && catalog[getActiveScreeningGuide()].data.pedigreeColumns) || [];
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
          if (id === getActiveScreeningGuide()) return;
          var opt = document.createElement('option');
          opt.value = id;
          opt.textContent = catalog[id].shortLabel;
          cmpSelect.appendChild(opt);
        });
        if (prevCmp && prevCmp !== getActiveScreeningGuide() && catalog[prevCmp]) {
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
        renderScreeningGuidePane(leftPane, getActiveScreeningGuide(), showOverlay);
        var rightPane = document.createElement('div');
        rightPane.className = 'screening-compare-pane';
        renderScreeningGuidePane(rightPane, compareId, showOverlay);
        grid.appendChild(leftPane);
        grid.appendChild(rightPane);
        container.appendChild(grid);
      } else {
        renderScreeningGuidePane(container, getActiveScreeningGuide(), showOverlay);
      }
      if (typeof window !== 'undefined' && window.UpscreeningBuilder && typeof window.UpscreeningBuilder.syncActiveSpec === 'function') {
        window.UpscreeningBuilder.syncActiveSpec(getActiveScreeningGuide());
      }
    }

    function buildScreeningChecklistRows() {
      var catalog = getScreeningGuideCatalog();
      var meta = catalog[getActiveScreeningGuide()];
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
      downloadTextFile('screening-checklist-' + getActiveScreeningGuide() + '.csv', Utils.buildCsv(data.headers, data.rows), 'text/csv');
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
      resetTestMethodsLimit();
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
      (t.comparisonMatrix || []).forEach(function (c) { parts.push(c.category, c.param, c.specB, c.classB, c.classS, c.delta); });
      (t.xrayCriteria || []).forEach(function (x) { parts.push(x.defect, x.reveals, x.levelT, x.criterion, x.mitigation); });
      (t.inspectionMatrix || []).forEach(function (im) { parts.push(im.phase, im.feature, im.physicalDelta, im.insp27, im.insp981, im.why); });
      var allStudies = (t.caseStudies && t.caseStudies.length) ? t.caseStudies : (t.caseStudy ? [t.caseStudy] : []);
      allStudies.forEach(function (st) {
        parts.push(st.tabLabel, st.title, st.baselineSummary, st.targetSummary);
        (st.changes || []).forEach(function (ch) { parts.push(ch.tag, ch.subsystem, ch.from27, ch.to981, ch.impact); });
      });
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
      setActiveTutorialId(selected.id);
      if (getActiveTabId() === 'tab-guides' && getActiveGuideSection() === 'tutorialsSection') syncUrlHash();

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
          renderTutorials(getActiveTutorialId());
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
        btn.setAttribute('aria-selected', tut.id === getActiveTutorialId() ? 'true' : 'false');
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
        } else if (item.action === 'resmatrix') {
          activatePrimaryTab('tab-resmatrix', false);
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

      function openTutorialLightbox(vis) {
        if (!vis || !vis.src) return;
        var existing = document.getElementById('tutorialLightboxBackdrop');
        if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
        var backdrop = document.createElement('div');
        backdrop.id = 'tutorialLightboxBackdrop';
        backdrop.className = 'tutorial-lightbox-backdrop';
        backdrop.setAttribute('role', 'dialog');
        backdrop.setAttribute('aria-modal', 'true');
        backdrop.setAttribute('aria-label', vis.title || 'Engineering Visual Plate');

        var dlg = document.createElement('div');
        dlg.className = 'tutorial-lightbox-dialog';

        var topBar = document.createElement('div');
        topBar.className = 'tutorial-lightbox-head';
        var h4 = document.createElement('h4');
        h4.textContent = vis.title || 'Visual Plate';
        var closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'export-button';
        closeBtn.textContent = 'Close ✕';
        topBar.appendChild(h4);
        topBar.appendChild(closeBtn);

        var bigImg = document.createElement('img');
        bigImg.src = vis.src;
        bigImg.alt = vis.title || 'Engineering visual plate';

        var cap = document.createElement('p');
        cap.textContent = vis.caption || '';

        dlg.appendChild(topBar);
        dlg.appendChild(bigImg);
        if (vis.caption) dlg.appendChild(cap);
        backdrop.appendChild(dlg);
        document.body.appendChild(backdrop);

        function closeBox() {
          if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
          document.removeEventListener('keydown', onKey);
        }
        function onKey(e) {
          if (e.key === 'Escape') closeBox();
        }
        closeBtn.addEventListener('click', closeBox);
        backdrop.addEventListener('click', function (e) {
          if (e.target === backdrop) closeBox();
        });
        document.addEventListener('keydown', onKey);
      }

      function createTutorialFigure(vis) {
        var fig = document.createElement('figure');
        fig.className = 'tutorial-visual-figure';
        var img = document.createElement('img');
        img.src = vis.src;
        img.alt = vis.title || 'Engineering visual plate';
        fig.appendChild(img);

        var cap = document.createElement('figcaption');
        if (vis.tag) {
          var badge = document.createElement('span');
          badge.className = 'tutorial-visual-tag';
          badge.textContent = vis.tag;
          cap.appendChild(badge);
        }
        var st = document.createElement('strong');
        st.textContent = vis.title || '';
        cap.appendChild(st);
        if (vis.caption) {
          var p = document.createElement('span');
          p.className = 'tutorial-visual-cap';
          p.textContent = vis.caption;
          cap.appendChild(p);
        }
        fig.appendChild(cap);
        fig.title = 'Click to enlarge visual plate';
        fig.addEventListener('click', function () {
          openTutorialLightbox(vis);
        });
        return fig;
      }

      // 1a. Representative Engineering Visual Plates
      if (selected.visualGallery && selected.visualGallery.length) {
        var vgTitle = document.createElement('h3');
        vgTitle.className = 'cheat-sheet-subhead';
        vgTitle.textContent = '1a. Physical Construction & Inspection Visual Plates (Click Any Plate to Enlarge)';
        body.appendChild(vgTitle);
        var vgGrid = document.createElement('div');
        vgGrid.className = 'tutorial-visual-grid';
        selected.visualGallery.forEach(function (vis) {
          vgGrid.appendChild(createTutorialFigure(vis));
        });
        body.appendChild(vgGrid);
      }

      // 1a-ii. Visual Pass / Fail Inspection Atlas (Precap-Style Side-by-Side Criteria)
      if (selected.passFailPlates && selected.passFailPlates.length) {
        var pfTitle = document.createElement('h3');
        pfTitle.className = 'cheat-sheet-subhead';
        pfTitle.textContent = selected.passFailTitle || '1a-ii. Visual Pass / Fail Inspection Atlas (Click Any Plate to Enlarge)';
        body.appendChild(pfTitle);

        var pfCats = ['All'];
        selected.passFailPlates.forEach(function (p) {
          if (p.category && pfCats.indexOf(p.category) === -1) pfCats.push(p.category);
        });

        var pfFilterBar = document.createElement('div');
        pfFilterBar.className = 'tutorial-delta-filters';
        var pfGrid = document.createElement('div');
        pfGrid.className = 'tutorial-pf-grid';

        function renderPfCards(activeCat) {
          pfGrid.replaceChildren();
          selected.passFailPlates.forEach(function (p) {
            if (activeCat !== 'All' && p.category !== activeCat) return;
            var card = document.createElement('article');
            card.className = 'tutorial-pf-card';

            card.appendChild(createTutorialFigure({ src: p.src, tag: p.category, title: p.title, caption: '' }));

            var meta = document.createElement('div');
            meta.className = 'tutorial-pf-meta';
            if (p.clause) {
              var cl = document.createElement('span');
              cl.className = 'tutorial-delta-badge is-test';
              cl.textContent = p.clause;
              meta.appendChild(cl);
            }
            if (p.fabOrigin) {
              var fo = document.createElement('span');
              fo.className = 'tutorial-pf-origin';
              fo.textContent = p.fabOrigin;
              meta.appendChild(fo);
            }
            card.appendChild(meta);

            var passBox = document.createElement('div');
            passBox.className = 'tutorial-pf-pass';
            var passLbl = document.createElement('strong');
            passLbl.textContent = 'PASS: ';
            passBox.appendChild(passLbl);
            passBox.appendChild(document.createTextNode(p.passCriteria));
            card.appendChild(passBox);

            var failBox = document.createElement('div');
            failBox.className = 'tutorial-pf-fail';
            var failLbl = document.createElement('strong');
            failLbl.textContent = 'FAIL (REJECT): ';
            failBox.appendChild(failLbl);
            failBox.appendChild(document.createTextNode(p.failCriteria));
            card.appendChild(failBox);

            pfGrid.appendChild(card);
          });
        }

        pfCats.forEach(function (cat, idx) {
          var pill = document.createElement('button');
          pill.type = 'button';
          pill.className = 'tutorial-delta-pill' + (idx === 0 ? ' is-active' : '');
          pill.textContent = cat;
          pill.addEventListener('click', function () {
            pfFilterBar.querySelectorAll('.tutorial-delta-pill').forEach(function (b) { b.classList.remove('is-active'); });
            pill.classList.add('is-active');
            renderPfCards(cat);
          });
          pfFilterBar.appendChild(pill);
        });

        body.appendChild(pfFilterBar);
        renderPfCards('All');
        body.appendChild(pfGrid);
      }

      // 1-to-1 Specification Delta Matrix
      if (selected.comparisonMatrix && selected.comparisonMatrix.length) {
        var cmpTitle = document.createElement('h3');
        cmpTitle.className = 'cheat-sheet-subhead';
        cmpTitle.textContent = selected.comparisonTitle || '1b. 1-to-1 Specification Delta Matrix: MIL-PRF-27 Level T vs. MIL-STD-981 (Class B & Class S)';
        body.appendChild(cmpTitle);

        var cats = ['All'];
        selected.comparisonMatrix.forEach(function (row) {
          if (row.category && cats.indexOf(row.category) === -1) cats.push(row.category);
        });

        var filterBar = document.createElement('div');
        filterBar.className = 'tutorial-delta-filters';
        var cmpWrap = document.createElement('div');
        cmpWrap.className = 'table-wrap';
        var cmpTable = document.createElement('table');
        cmpTable.className = 'cheat-sheet-table tutorial-delta-table';
        var cmpHead = document.createElement('thead');
        var cmpHr = document.createElement('tr');
        (selected.comparisonCols || ['Parameter / Requirement', 'MIL-PRF-27 Level T (Hi-Rel QPL)', 'MIL-STD-981 Class B', 'MIL-STD-981 Class S (Space)', 'Engineering Delta & Impact']).forEach(function (col) {
          var th = document.createElement('th');
          th.scope = 'col';
          th.textContent = col;
          cmpHr.appendChild(th);
        });
        cmpHead.appendChild(cmpHr);
        cmpTable.appendChild(cmpHead);
        var cmpBody = document.createElement('tbody');
        cmpTable.appendChild(cmpBody);
        cmpWrap.appendChild(cmpTable);

        function renderDeltaRows(activeCat) {
          cmpBody.replaceChildren();
          selected.comparisonMatrix.forEach(function (row) {
            if (activeCat !== 'All' && row.category !== activeCat) return;
            var tr = document.createElement('tr');

            var tdParam = document.createElement('td');
            var stParam = document.createElement('strong');
            stParam.textContent = row.param;
            tdParam.appendChild(stParam);
            if (row.category) {
              var catSpan = document.createElement('span');
              catSpan.className = 'tutorial-delta-cat';
              catSpan.textContent = row.category;
              tdParam.appendChild(catSpan);
            }
            tr.appendChild(tdParam);

            [row.spec27, row.classB, row.classS].forEach(function (val) {
              var td = document.createElement('td');
              td.textContent = val;
              tr.appendChild(td);
            });

            var tdDelta = document.createElement('td');
            if (row.severity) {
              var badge = document.createElement('span');
              badge.className = 'tutorial-delta-badge is-' + (row.severityTone || 'design');
              badge.textContent = row.severity;
              tdDelta.appendChild(badge);
            }
            var deltaTxt = document.createElement('div');
            deltaTxt.textContent = row.delta;
            tdDelta.appendChild(deltaTxt);
            tr.appendChild(tdDelta);

            cmpBody.appendChild(tr);
          });
        }

        cats.forEach(function (cat) {
          var pill = document.createElement('button');
          pill.type = 'button';
          pill.className = 'export-button tutorial-delta-pill' + (cat === 'All' ? ' is-active' : '');
          pill.textContent = cat;
          pill.addEventListener('click', function () {
            filterBar.querySelectorAll('.tutorial-delta-pill').forEach(function (p) {
              p.classList.toggle('is-active', p.textContent === cat);
            });
            renderDeltaRows(cat);
          });
          filterBar.appendChild(pill);
        });

        body.appendChild(filterBar);
        renderDeltaRows('All');
        body.appendChild(cmpWrap);
      }

      // Radiographic (X-Ray) Rejection Criteria
      if (selected.xrayCriteria && selected.xrayCriteria.length) {
        var xrTitle = document.createElement('h3');
        xrTitle.className = 'cheat-sheet-subhead';
        xrTitle.textContent = '1c. Radiographic (X-Ray) Criteria Delta: MIL-PRF-27 Level T (App. B) vs. MIL-STD-981 Class S (App. B/C)';
        body.appendChild(xrTitle);
        if (selected.xrayVisual) {
          var xrVisStrip = document.createElement('div');
          xrVisStrip.className = 'tutorial-visual-single';
          xrVisStrip.appendChild(createTutorialFigure(selected.xrayVisual));
          body.appendChild(xrVisStrip);
        }

        var xrHasLevelT = selected.xrayCriteria.some(function (x) { return Boolean(x.levelT); });
        var xrWrap = document.createElement('div');
        xrWrap.className = 'table-wrap';
        var xrTable = document.createElement('table');
        xrTable.className = 'cheat-sheet-table tutorial-xray-table';
        var xrHead = document.createElement('thead');
        var xrHr = document.createElement('tr');
        var xrCols = xrHasLevelT
          ? ['Defect Category', 'What Multi-Axis X-Ray Reveals', 'MIL-PRF-27 Level T (App. B) — Baseline / Lenient', 'MIL-STD-981 Class S (App. B/C) — Space Reject Criterion', 'Root Cause & Prevention']
          : ['Defect Category', 'What 2-Axis X-Ray (0° / 90°) Reveals', 'MIL-STD-981 Class S Rejection Criterion', 'Root Cause & Prevention'];
        xrCols.forEach(function (col) {
          var th = document.createElement('th');
          th.scope = 'col';
          th.textContent = col;
          xrHr.appendChild(th);
        });
        xrHead.appendChild(xrHr);
        xrTable.appendChild(xrHead);
        var xrBody = document.createElement('tbody');
        selected.xrayCriteria.forEach(function (xr) {
          var tr = document.createElement('tr');
          var cells = xrHasLevelT
            ? [xr.defect, xr.reveals, xr.levelT || '—', xr.criterion, xr.mitigation]
            : [xr.defect, xr.reveals, xr.criterion, xr.mitigation];
          cells.forEach(function (val, idx) {
            var td = document.createElement('td');
            if (idx === 0) {
              var st = document.createElement('strong');
              st.textContent = val;
              td.appendChild(st);
            } else {
              td.textContent = val;
            }
            tr.appendChild(td);
          });
          xrBody.appendChild(tr);
        });
        xrTable.appendChild(xrBody);
        xrWrap.appendChild(xrTable);
        body.appendChild(xrWrap);
      }

      // Physical Construction & Inspection Gate Matrix
      if (selected.inspectionMatrix && selected.inspectionMatrix.length) {
        var inspTitle = document.createElement('h3');
        inspTitle.className = 'cheat-sheet-subhead';
        inspTitle.textContent = selected.inspectionTitle || '1d. Physical Construction & Inspection Gate Deltas (Incoming → Pre-Cap → Post-Screen → DPA)';
        body.appendChild(inspTitle);
        if (selected.inspectionVisuals && selected.inspectionVisuals.length) {
          var inspVisStrip = document.createElement('div');
          inspVisStrip.className = 'tutorial-visual-strip';
          selected.inspectionVisuals.forEach(function (vis) {
            inspVisStrip.appendChild(createTutorialFigure(vis));
          });
          body.appendChild(inspVisStrip);
        }

        var phases = ['All Phases'];
        selected.inspectionMatrix.forEach(function (row) {
          if (row.phase && phases.indexOf(row.phase) === -1) phases.push(row.phase);
        });

        var inspFilterBar = document.createElement('div');
        inspFilterBar.className = 'tutorial-delta-filters';
        var inspWrap = document.createElement('div');
        inspWrap.className = 'table-wrap';
        var inspTable = document.createElement('table');
        inspTable.className = 'cheat-sheet-table tutorial-inspection-table';
        var inspHead = document.createElement('thead');
        var inspHr = document.createElement('tr');
        (selected.inspectionCols || ['Build Stage / Feature', 'Physical Requirement Delta', 'MIL-PRF-27 Level T Inspection', 'MIL-STD-981 Class S Inspection', 'Defect Caught / Why It Matters']).forEach(function (col) {
          var th = document.createElement('th');
          th.scope = 'col';
          th.textContent = col;
          inspHr.appendChild(th);
        });
        inspHead.appendChild(inspHr);
        inspTable.appendChild(inspHead);
        var inspBody = document.createElement('tbody');
        inspTable.appendChild(inspBody);
        inspWrap.appendChild(inspTable);

        function renderInspRows(activePhase) {
          inspBody.replaceChildren();
          selected.inspectionMatrix.forEach(function (row) {
            if (activePhase !== 'All Phases' && row.phase !== activePhase) return;
            var tr = document.createElement('tr');

            var tdFeat = document.createElement('td');
            var stFeat = document.createElement('strong');
            stFeat.textContent = row.feature;
            tdFeat.appendChild(stFeat);
            if (row.phase) {
              var phSpan = document.createElement('span');
              phSpan.className = 'tutorial-delta-cat';
              phSpan.textContent = row.phase;
              tdFeat.appendChild(phSpan);
            }
            tr.appendChild(tdFeat);

            [row.physicalDelta, row.insp27, row.insp981, row.why].forEach(function (val) {
              var td = document.createElement('td');
              td.textContent = val;
              tr.appendChild(td);
            });
            inspBody.appendChild(tr);
          });
        }

        phases.forEach(function (ph) {
          var pill = document.createElement('button');
          pill.type = 'button';
          pill.className = 'export-button tutorial-delta-pill tutorial-insp-pill' + (ph === 'All Phases' ? ' is-active' : '');
          pill.textContent = ph;
          pill.addEventListener('click', function () {
            inspFilterBar.querySelectorAll('.tutorial-insp-pill').forEach(function (p) {
              p.classList.toggle('is-active', p.textContent === ph);
            });
            renderInspRows(ph);
          });
          inspFilterBar.appendChild(pill);
        });

        body.appendChild(inspFilterBar);
        renderInspRows('All Phases');
        body.appendChild(inspWrap);
      }

      // Real-World Conversion Case Studies
      var studies = (selected.caseStudies && selected.caseStudies.length)
        ? selected.caseStudies
        : (selected.caseStudy ? [selected.caseStudy] : []);
      if (studies.length) {
        var csTitle = document.createElement('h3');
        csTitle.className = 'cheat-sheet-subhead';
        csTitle.textContent = selected.caseStudiesTitle || '1e. Real-World Conversion Case Studies: MIL-PRF-27 Level T → MIL-STD-981 Class S';
        body.appendChild(csTitle);

        var csCard = document.createElement('div');
        csCard.className = 'tutorial-casestudy-card';

        var csBody = document.createElement('div');

        function renderCaseStudy(cs) {
          csBody.replaceChildren();
          var csH4 = document.createElement('h4');
          csH4.textContent = cs.title;
          csBody.appendChild(csH4);

          var csMeta = document.createElement('div');
          csMeta.className = 'tutorial-casestudy-meta';
          var pFrom = document.createElement('p');
          var bFrom = document.createElement('strong');
          bFrom.textContent = selected.caseStudyFromLabel || 'Baseline (MIL-PRF-27 Level T): ';
          pFrom.appendChild(bFrom);
          pFrom.appendChild(document.createTextNode(cs.baselineSummary));
          var pTo = document.createElement('p');
          var bTo = document.createElement('strong');
          bTo.textContent = selected.caseStudyToLabel || 'Target (MIL-STD-981 Class S): ';
          pTo.appendChild(bTo);
          pTo.appendChild(document.createTextNode(cs.targetSummary));
          csMeta.appendChild(pFrom);
          csMeta.appendChild(pTo);
          csBody.appendChild(csMeta);
          if (cs.visual) {
            var csVis = document.createElement('div');
            csVis.className = 'tutorial-visual-single';
            csVis.appendChild(createTutorialFigure(cs.visual));
            csBody.appendChild(csVis);
          }

          if (cs.impacts && cs.impacts.length) {
            var impWrap = document.createElement('div');
            impWrap.className = 'tutorial-benchmarks';
            cs.impacts.forEach(function (im) {
              var ic = document.createElement('div');
              ic.className = 'tutorial-benchmark';
              var iv = document.createElement('strong');
              iv.textContent = im.value;
              var il = document.createElement('span');
              il.textContent = im.label;
              ic.appendChild(iv);
              ic.appendChild(il);
              impWrap.appendChild(ic);
            });
            csBody.appendChild(impWrap);
          }

          if (cs.changes && cs.changes.length) {
            var chWrap = document.createElement('div');
            chWrap.className = 'table-wrap';
            var chTable = document.createElement('table');
            chTable.className = 'cheat-sheet-table tutorial-casestudy-table';
            var chHead = document.createElement('thead');
            var chHr = document.createElement('tr');
            (selected.caseStudiesCols || ['Subsystem / Requirement', 'Original MIL-PRF-27 Level T Design', 'Required MIL-STD-981 Class S Redesign', 'Why It Changes & Failure Mode Prevented']).forEach(function (col) {
              var th = document.createElement('th');
              th.scope = 'col';
              th.textContent = col;
              chHr.appendChild(th);
            });
            chHead.appendChild(chHr);
            chTable.appendChild(chHead);
            var chBody = document.createElement('tbody');
            cs.changes.forEach(function (ch) {
              var tr = document.createElement('tr');
              var tdSub = document.createElement('td');
              var stSub = document.createElement('strong');
              stSub.textContent = ch.subsystem;
              tdSub.appendChild(stSub);
              if (ch.tag) {
                var tagSpan = document.createElement('span');
                tagSpan.className = 'tutorial-change-tag is-' + ch.tag.toLowerCase();
                tagSpan.textContent = ch.tag;
                tdSub.appendChild(tagSpan);
              }
              tr.appendChild(tdSub);

              [ch.from27, ch.to981, ch.impact].forEach(function (val) {
                var td = document.createElement('td');
                td.textContent = val;
                tr.appendChild(td);
              });
              chBody.appendChild(tr);
            });
            chTable.appendChild(chBody);
            chWrap.appendChild(chTable);
            csBody.appendChild(chWrap);
          }
        }

        if (studies.length > 1) {
          var exTabs = document.createElement('div');
          exTabs.className = 'tutorial-example-tabs';
          studies.forEach(function (st, idx) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'export-button tutorial-example-tab' + (idx === 0 ? ' is-active' : '');
            btn.setAttribute('data-example-idx', String(idx));
            btn.textContent = st.tabLabel || ('Example ' + (idx + 1));
            btn.addEventListener('click', function () {
              exTabs.querySelectorAll('.tutorial-example-tab').forEach(function (b) {
                b.classList.toggle('is-active', b === btn);
              });
              renderCaseStudy(st);
            });
            exTabs.appendChild(btn);
          });
          csCard.appendChild(exTabs);
        }

        renderCaseStudy(studies[0]);
        csCard.appendChild(csBody);
        body.appendChild(csCard);
      }

      function mountLazyTutorialCalc(headingText, wrapId, bundleKey, getMountFn) {
        var h3 = document.createElement('h3');
        h3.className = 'cheat-sheet-subhead';
        h3.textContent = headingText;
        body.appendChild(h3);
        var wrap = document.createElement('div');
        wrap.id = wrapId;
        body.appendChild(wrap);
        var mountFn = getMountFn();
        if (typeof mountFn === 'function') {
          mountFn(wrap);
          return;
        }
        Promise.resolve(loadLazyBundle(bundleKey)).then(function () {
          if (!wrap.isConnected) return;
          var fn = getMountFn();
          if (typeof fn === 'function') fn(wrap);
        }).catch(function () {
          if (!wrap.isConnected) return;
          var errP = document.createElement('p');
          errP.className = 'muted-text';
          errP.textContent = 'Interactive calculator module could not be loaded.';
          wrap.appendChild(errP);
        });
      }

      // Interactive DPA Thinning Metallization Calculator
      if (selected.hasDpaMetalCalc) {
        mountLazyTutorialCalc(
          '1f. Interactive Current Density & Electromigration MRB Calculator',
          'dpaMetalCalcWrap',
          'dpa-metal-calc',
          function () { return window.DpaMetalCalc && window.DpaMetalCalc.mountDpaMetalCalculator; }
        );
      }

      if (selected.hasIpc6012Calc) {
        mountLazyTutorialCalc(
          '1f. Interactive IPC-6012 Class 3 & Space Addendum (3/A) Lot-Acceptance Workbench',
          'ipc6012CalcWrap',
          'ipc6012-calc',
          function () { return window.Ipc6012Calc && window.Ipc6012Calc.mountIpc6012Calculator; }
        );
      }

      if (selected.hasWirebondCalc) {
        mountLazyTutorialCalc(
          '1f. Interactive MIL-STD-883 TM 2011 Bond-Pull & TM 2019 Die-Shear Calculator',
          'wirebondCalcWrap',
          'wirebond-calc',
          function () { return window.WirebondCalc && window.WirebondCalc.mountWirebondCalculator; }
        );
      }

      if (selected.hasThermalCalc) {
        mountLazyTutorialCalc(
          '1f. Interactive Microcircuit Thermal Resistance & Junction Temp Workbench',
          'thermalCalcWrap',
          'thermal-calc',
          function () { return window.ThermalCalc && window.ThermalCalc.mountThermalCalculator; }
        );
      }

      if (selected.hasMslCalc) {
        mountLazyTutorialCalc(
          '1f. Interactive MSL Dry-Pack, Floor-Life & Bake Calculator (J-STD-020 / J-STD-033)',
          'mslTutCalcWrap',
          'msl-bake-calc',
          function () { return window.MslBakeCalc && window.MslBakeCalc.mountMslBakeCalculator; }
        );
      }

      if (selected.hasRadiationCalc) {
        mountLazyTutorialCalc(
          '1f. Interactive Radiation Hardness (TID / ELDRS / SEE) Margin Tracker',
          'radiationCalcWrap',
          'radiation-tracker',
          function () {
            return function (wrap) {
              if (window.RadiationTracker && typeof window.RadiationTracker.mountRadiationTracker === 'function') {
                window.RadiationTracker.mountRadiationTracker(wrap, { idPrefix: 'radTut' });
              }
            };
          }
        );
      }

      if (selected.hasEsdSim) {
        mountLazyTutorialCalc(
          '1f. Interactive ESD Waveform, Vendor Qualification & Compliance Simulator (HBM · CDM · IEC 61000-4-2 · TLP · S20.20)',
          'esdSimWrap',
          'esd-sim',
          function () { return window.EsdSim && window.EsdSim.mountEsdSimulator; }
        );
      }

      if (selected.hasRes55342Calc) {
        mountLazyTutorialCalc(
          '1f. Interactive MIL-PRF-55342 R_crit, PIN Builder, WCCA/RF & Pulse Workbench',
          'res55342CalcWrap',
          'res55342-calc',
          function () { return window.Res55342Calc && window.Res55342Calc.mountRes55342Calculator; }
        );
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


    return {
      populateGuideFilters: populateGuideFilters,
      renderTestMatcher: renderTestMatcher,
      renderDlaAuthorityGuide: renderDlaAuthorityGuide,
      renderGlossary: renderGlossary,
      createStandardChipButton: createStandardChipButton,
      renderEquivalencyMatrix: renderEquivalencyMatrix,
      initSpecComparator: initSpecComparator,
      inspectGraphNode: inspectGraphNode,
      renderSpecRelationshipGraph: renderSpecRelationshipGraph,
      renderSpecComparator: renderSpecComparator,
      copySpecComparatorMarkdown: copySpecComparatorMarkdown,
      exportSpecComparatorCsv: exportSpecComparatorCsv,
      setActiveGraphFocusId: function (id) { activeGraphFocusId = id; },
      setActiveCompPillar: function (pillar) { activeCompPillar = pillar || 'all'; },
      appendCell: appendCell,
      renderCheatSheet: renderCheatSheet,
      getScreeningGuideCatalog: getScreeningGuideCatalog,
      renderScreeningGuide: renderScreeningGuide,
      buildScreeningChecklistRows: buildScreeningChecklistRows,
      exportScreeningChecklistCsv: exportScreeningChecklistCsv,
      copyScreeningChecklistMarkdown: copyScreeningChecklistMarkdown,
      openTestMethodSearch: openTestMethodSearch,
      renderTutorials: renderTutorials
    };
  }

  return {
    createGuidesController: createGuidesController
  };
}));
