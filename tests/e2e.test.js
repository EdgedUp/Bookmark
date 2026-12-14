'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { findChromeBinary, startStaticServer, launchCdpSession } = require('./helpers/chrome-cdp');

const rootDir = path.resolve(__dirname, '..');
const chromeBin = findChromeBinary();

test('Headless Chrome E2E: full UI, command palette, filters, fuzzy search, sidebar, and exports', {
  skip: !chromeBin && 'No Chrome/Chromium binary available'
}, async () => {
  const { server, port } = await startStaticServer(rootDir, { defaultFile: 'index.html' });
  let session = null;
  try {
    session = await launchCdpSession({
      chromeBin,
      url: `http://127.0.0.1:${port}/DLA%20MilSpec%20Finder.html`,
      readySelector: '#globalSearchInput'
    });
    const { evalJs, waitFor, runtimeErrors } = session;
    await waitFor(`Boolean(window.MilSpecFinderLoader) && (document.getElementById('globalSearchCount')?.textContent || '').trim().length > 0`);

    const result = await evalJs(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const waitTab = (tabId) => (window.MilSpecFinderLoader && typeof window.MilSpecFinderLoader.whenTabReady === 'function')
        ? window.MilSpecFinderLoader.whenTabReady(tabId)
        : Promise.resolve();
      const waitForEl = async (sel, timeoutMs = 6000) => {
        const start = Date.now();
        while (Date.now() - start < timeoutMs) {
          const el = document.querySelector(sel);
          if (el) return el;
          await sleep(25);
        }
        throw new Error('Timed out waiting for element: ' + sel);
      };
      const out = {};
      out.initialHeadScriptCount = document.querySelectorAll('head script[src]').length;

      // 1. Initial tab (Search all) & IPC cards
      out.initialTab = document.querySelector('.primary-tab[aria-selected="true"]').id;
      document.getElementById('tab-standards').click();
      out.ipcCards = document.querySelectorAll('.ipc-standard-card').length;

      // 2. Dark mode & collapsible sidebar (normalize from OS dark mode if active)
      if (document.documentElement.getAttribute('data-theme') !== 'light') {
        document.getElementById('themeToggle').click();
      }
      document.getElementById('themeToggle').click();
      out.theme = document.documentElement.getAttribute('data-theme');
      document.getElementById('toggleSidebar').click();
      out.sidebarCollapsed = document.getElementById('appLayout').classList.contains('is-sidebar-collapsed');
      document.getElementById('toggleSidebar').click();
      out.sidebarRestored = !document.getElementById('appLayout').classList.contains('is-sidebar-collapsed');

      document.getElementById('openShortcutsHelp').click();
      out.shortcutsOpened = !document.getElementById('shortcutsModal').hidden;
      document.getElementById('closeShortcutsModal').click();
      out.shortcutsClosed = document.getElementById('shortcutsModal').hidden;

      // 3. Command Palette (Ctrl+K)
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
      out.paletteOpened = !document.getElementById('commandPalette').hidden;
      const pInput = document.getElementById('commandPaletteInput');
      pInput.value = 'JESD79-5D';
      pInput.dispatchEvent(new Event('input'));
      await sleep(150);
      out.paletteResultCount = document.querySelectorAll('.command-palette-item').length;
      out.paletteFirstTitle = document.querySelector('.command-palette-item-title')?.textContent;
      pInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      out.paletteClosed = document.getElementById('commandPalette').hidden;

      // 4. Search All: synonym expansion, multi-term ranking, & fuzzy fallback
      document.getElementById('tab-search').click();
      const gInput = document.getElementById('globalSearchInput');
      gInput.value = 'cdm esd';
      gInput.dispatchEvent(new Event('input'));
      await sleep(200);
      out.synonymMatches = document.querySelectorAll('.global-search-card').length;
      out.globalExportEnabled = !document.getElementById('exportGlobalCsv').disabled;

      gInput.value = 'MIL-PRF-3853X'; // 1-char typo -> fuzzy fallback to MIL-PRF-38535
      gInput.dispatchEvent(new Event('input'));
      await sleep(200);
      out.fuzzyBanner = document.getElementById('globalSearchCount').textContent;
      out.fuzzyMatches = document.querySelectorAll('.global-search-card').length;

      // 5. JEDEC tab: status filter, newest sort, & preserved URL
      document.getElementById('tab-jedec').click();
      const jStatus = document.getElementById('jedecStatusFilter');
      jStatus.value = 'Rescinded';
      jStatus.dispatchEvent(new Event('change'));
      out.jedecRescindedText = document.getElementById('jedecResultCount').textContent;
      jStatus.value = 'all';
      jStatus.dispatchEvent(new Event('change'));
      const jSort = document.getElementById('jedecSortFilter');
      jSort.value = 'newest';
      jSort.dispatchEvent(new Event('change'));
      out.jedecNewestFirstMeta = document.querySelector('.jedec-document-meta')?.textContent;

      // 6. Separated domain tabs: NASA & space, Aerospace & DoD, Automotive & ESD
      document.getElementById('tab-nasa').click();
      out.nasaCards = document.querySelectorAll('#nasaReferenceList .industry-reference-card').length;
      document.getElementById('tab-aerospace').click();
      out.aerospaceRelatedChips = document.querySelectorAll('#panel-aerospace .related-standard-link').length;
      document.getElementById('tab-automotive').click();
      out.automotiveCards = document.querySelectorAll('#automotiveReferenceList .industry-reference-card').length;

      // 7. DLA tab: rows, favorite toggle, Markdown export button
      document.getElementById('tab-dla').click();
      out.dlaRows = document.querySelectorAll('#resultsBody tr').length;
      out.dlaMdEnabled = !document.getElementById('copyDlaMarkdown').disabled;
      document.querySelector('#resultsBody .favorite-button').click();
      out.dlaFavCount = document.getElementById('favoriteCount').textContent;

      // 8. Quick links: single-line compact layout, A-Z sorting, no arrow buttons, & Undo toast
      document.getElementById('toggleBookmarkForm').click();
      const addQuick = (name, url) => {
        document.getElementById('quickBookmarkName').value = name;
        document.getElementById('quickBookmarkUrl').value = url;
        document.getElementById('quickBookmarkForm').dispatchEvent(new Event('submit', { cancelable: true }));
      };
      addQuick('Zebra Spec', 'zebra.example.com');
      addQuick('ASSIST Portal', 'assist.dla.mil');
      addQuick('DLA Quick Search', 'quicksearch.dla.mil');
      out.quickSortedNames = Array.from(document.querySelectorAll('.quick-bookmark-item a')).map((a) => a.textContent);
      const firstQuickItem = document.querySelector('.quick-bookmark-item');
      out.quickButtonLabels = Array.from(firstQuickItem.querySelectorAll('button')).map((b) => b.textContent);
      const itemRect = firstQuickItem.getBoundingClientRect();
      const linkRect = firstQuickItem.querySelector('a').getBoundingClientRect();
      const actionsRect = firstQuickItem.querySelector('.quick-bookmark-actions').getBoundingClientRect();
      out.quickItemHeight = Math.round(itemRect.height);
      out.quickInlineSameRow = Math.abs((linkRect.top + linkRect.height / 2) - (actionsRect.top + actionsRect.height / 2)) < 6;

      firstQuickItem.querySelector('.quick-bookmark-remove').click();
      out.undoToastShown = !document.getElementById('appToast').hidden;
      document.getElementById('appToastUndo').click();
      out.quickRestoredNames = Array.from(document.querySelectorAll('.quick-bookmark-item a')).map((a) => a.textContent);

      // 9. Tools & Audit: Part-Number Decoder + RFP Standards Scanner
      document.getElementById('tab-tools').click();
      document.querySelector('.decoder-example-chip[data-decode="5962R0050101VXC"]').click();
      out.decoderSegments = document.querySelectorAll('.decoder-segment').length;
      out.decoderMatchText = document.querySelector('.decoder-match-info strong')?.textContent || '';

      document.getElementById('loadScannerSample').click();
      out.scannerRowCount = document.querySelectorAll('#scannerResultsBody tr').length;
      out.scannerSummaryText = document.getElementById('scannerSummary').textContent;
      out.scannerExportEnabled = !document.getElementById('exportScannerCsv').disabled;

      // 10. Reference & Guides: Command Palette Glossary lookup, Test Matcher, Glossary, & DLA Authority jump
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
      pInput.value = 'ELDRS';
      pInput.dispatchEvent(new Event('input'));
      await sleep(150);
      const glossaryPaletteItems = Array.from(document.querySelectorAll('.command-palette-item'))
        .filter((el) => el.querySelector('.command-palette-item-badge')?.textContent === 'Glossary');
      out.paletteGlossaryCount = glossaryPaletteItems.length;
      out.paletteGlossaryTitle = glossaryPaletteItems[0]?.querySelector('.command-palette-item-title')?.textContent || '';
      pInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

      // 10. Independent Test Methods tab + Reference & Guides sub-tabs
      document.getElementById('tab-methods').click();
      out.tmInitialRows = document.querySelectorAll('#testMethodsTableBody tr').length;
      out.tmCountText = document.getElementById('testMethodsResultCount').textContent;

      const tmInput = document.getElementById('testMethodSearchInput');
      tmInput.value = '2001.4';
      tmInput.dispatchEvent(new Event('input'));
      await sleep(150);
      out.tm2001Rows = document.querySelectorAll('#testMethodsTableBody tr').length;
      out.tm2001Title = document.querySelector('#testMethodsTableBody .tm-title-cell strong')?.textContent || '';
      out.tm2001Conditions = document.querySelector('#testMethodsTableBody .tm-conditions-summary')?.textContent || '';
      out.tm2001Href = document.querySelector('#testMethodsTableBody .open-button')?.href || '';

      tmInput.value = 'CS114';
      tmInput.dispatchEvent(new Event('input'));
      await sleep(150);
      out.tm461Rows = document.querySelectorAll('#testMethodsTableBody tr').length;
      out.tm461Title = document.querySelector('#testMethodsTableBody .tm-title-cell strong')?.textContent || '';
      out.tm461Action = document.querySelector('#testMethodsTableBody .open-button')?.textContent || '';

      tmInput.value = '514.8';
      tmInput.dispatchEvent(new Event('input'));
      await sleep(150);
      out.tm810Title = document.querySelector('#testMethodsTableBody .tm-title-cell strong')?.textContent || '';

      const tmStd = document.getElementById('testMethodStandardFilter');
      tmStd.value = 'MIL-STD-750';
      tmStd.dispatchEvent(new Event('change'));
      tmInput.value = '2052';
      tmInput.dispatchEvent(new Event('input'));
      await sleep(150);
      out.tm750Href = document.querySelector('#testMethodsTableBody .open-button')?.href || '';
      tmStd.value = 'all';
      tmStd.dispatchEvent(new Event('change'));
      tmInput.value = '';
      tmInput.dispatchEvent(new Event('input'));
      await sleep(120);

      // Reference & Guides sub-tabs (only active subpanel visible at a time)
      document.getElementById('tab-guides').click();
      out.guideSubtabsCount = document.querySelectorAll('.guides-subtab').length;
      out.visibleGuidePanelsDefault = document.querySelectorAll('#panel-guides .guide-subpanel:not([hidden])').length;

      out.cheatSheetAssuranceRha = document.querySelectorAll('#cheatSheetBody .rha-card').length;
      document.querySelector('.cheat-sheet-tab[data-sheet="screening"]').click();
      out.cheatSheetScreeningTables = document.querySelectorAll('#cheatSheetBody table').length;
      document.querySelector('.cheat-sheet-tab[data-sheet="msl"]').click();
      out.cheatSheetMslRows = document.querySelectorAll('#cheatSheetBody tbody tr').length;
      out.mslTimelineSvg = Boolean(document.querySelector('#mslSimWrap svg.msl-timeline-svg'));
      out.mslBarSvg = Boolean(document.querySelector('#mslSimWrap svg.msl-bar-svg'));
      out.mslScenarioCards = document.querySelectorAll('#cheatSheetBody .msl-scenario-card').length;
      document.querySelector('.cheat-sheet-tab[data-sheet="finishes"]').click();
      out.cheatSheetFinishesTables = document.querySelectorAll('#cheatSheetBody table').length;

      document.getElementById('subtab-screening').click();
      document.querySelector('.screening-guide-tab[data-spec="prf32535"]').click();
      out.cheatSheet32535Tables = document.querySelectorAll('#screeningGuideBody table').length;
      document.querySelector('.screening-guide-tab[data-spec="prf55342"]').click();
      out.cheatSheet55342Tables = document.querySelectorAll('#screeningGuideBody table').length;
      document.querySelector('.screening-guide-tab[data-spec="prf55365"]').click();
      out.cheatSheet55365Tables = document.querySelectorAll('#screeningGuideBody table').length;
      document.querySelector('.screening-guide-tab[data-spec="prf19500"]').click();
      out.cheatSheet19500Tables = document.querySelectorAll('#screeningGuideBody table').length;
      document.querySelector('.screening-guide-tab[data-spec="prf38534"]').click();
      out.cheatSheet38534Tables = document.querySelectorAll('#screeningGuideBody table').length;
      document.querySelector('.screening-guide-tab[data-spec="prf55310"]').click();
      out.cheatSheet55310Tables = document.querySelectorAll('#screeningGuideBody table').length;
      document.querySelector('.screening-guide-tab[data-spec="dtl83513"]').click();
      out.cheatSheet83513Tables = document.querySelectorAll('#screeningGuideBody table').length;
      document.querySelector('.screening-guide-tab[data-spec="prf27"]').click();
      out.cheatSheet27Tables = document.querySelectorAll('#screeningGuideBody table').length;
      document.querySelector('.screening-guide-tab[data-spec="std981"]').click();
      out.cheatSheet981Tables = document.querySelectorAll('#screeningGuideBody table').length;
      document.querySelector('.screening-guide-tab[data-spec="prf32700"]').click();
      out.cheatSheet32700Tables = document.querySelectorAll('#screeningGuideBody table').length;
      document.querySelector('.screening-guide-tab[data-spec="prf38535"]').click();
      out.cheatSheet38535Tables = document.querySelectorAll('#screeningGuideBody table').length;
      document.querySelector('.screening-guide-tab[data-spec="prf123"]').click();
      out.cheatSheet123Tables = document.querySelectorAll('#screeningGuideBody table').length;
      document.querySelector('.screening-guide-tab[data-spec="prf39016"]').click();
      out.cheatSheet39016Tables = document.querySelectorAll('#screeningGuideBody table').length;
      const scrFilter = document.getElementById('screeningFilterInput');
      scrFilter.value = 'mlcc';
      scrFilter.dispatchEvent(new Event('input'));
      out.screeningMlccVisible = document.querySelectorAll('.screening-guide-tab:not([hidden])').length;
      scrFilter.value = '';
      scrFilter.dispatchEvent(new Event('input'));

      document.getElementById('subtab-equivalency').click();
      out.equivTotalRows = document.querySelectorAll('#equivTableBody tr').length;
      const eqInput = document.getElementById('equivSearchInput');
      eqInput.value = 'DO-160G';
      eqInput.dispatchEvent(new Event('input'));
      await sleep(150);
      out.equivDo160Rows = document.querySelectorAll('#equivTableBody tr').length;

      document.getElementById('subtab-comparator').click();
      out.compInitialRows = document.querySelectorAll('#compTableBody tr').length;
      out.compGraphNodes = document.querySelectorAll('#compRelationshipSvg .comp-svg-node').length;
      const presetBtns = document.querySelectorAll('#compPresetBar .comp-preset-btn');
      if (presetBtns[2]) presetBtns[2].click();
      out.compQmlAutoCritical = document.querySelectorAll('#compTableBody .comp-status-critical-gap').length;

      document.getElementById('subtab-matcher').click();
      out.matcherTotalCards = document.querySelectorAll('#matcherGrid .matcher-card').length;
      const mInput = document.getElementById('matcherSearchInput');
      mInput.value = 'black pad';
      mInput.dispatchEvent(new Event('input'));
      await sleep(150);
      out.matcherBlackPadCards = document.querySelectorAll('#matcherGrid .matcher-card').length;

      document.getElementById('subtab-glossary').click();
      out.glossaryTotalCards = document.querySelectorAll('#glossaryGrid .glossary-card').length;
      const glInput = document.getElementById('glossarySearchInput');
      glInput.value = 'PIND';
      glInput.dispatchEvent(new Event('input'));
      await sleep(150);
      out.glossaryPindCards = document.querySelectorAll('#glossaryGrid .glossary-card').length;

      document.getElementById('subtab-tutorials').click();
      out.tutorialFamilyCards = document.querySelectorAll('#tutorialBody .tutorial-card').length;
      out.tutorialBenchmarks = document.querySelectorAll('#tutorialBody .tutorial-benchmark').length;
      out.tutorialQuizCards = document.querySelectorAll('#tutorialBody .tutorial-quiz-card').length;
      document.querySelector('.tutorial-tab[data-tutorial="prf55342-deep-dive"]').click();
      await waitForEl('#res55342CalcWrap .dpam-calc-card');
      out.tutorial55342Cards = document.querySelectorAll('#tutorialBody .tutorial-card').length;
      out.res55342BodyText = document.getElementById('tutorialBody')?.textContent || '';
      out.res55342HasUndefined = /\bundefined\b/i.test(out.res55342BodyText);
      out.res55342PfCards = document.querySelectorAll('#tutorialBody .tutorial-pf-card').length;
      out.res55342CaseTabs = document.querySelectorAll('#tutorialBody .tutorial-example-tab').length;
      out.res55342CmpRows = document.querySelectorAll('#tutorialBody .tutorial-delta-table tbody tr').length;
      out.res55342EmptyCells = Array.from(document.querySelectorAll('#tutorialBody table tbody td'))
        .filter((td) => td.textContent.trim().length === 0).length;
      out.res55342CalcMounted = Boolean(document.querySelector('#res55342CalcWrap .dpam-calc-card'));
      out.res55342CalcSvg = Boolean(document.querySelector('#res55342CalcWrap svg.dpam-step-svg'));
      const resModeCount = document.querySelectorAll('#res55342CalcWrap .tutorial-delta-pill').length;
      out.res55342ModeCount = resModeCount;
      let resAllModeSvgs = true;
      for (let i = 0; i < resModeCount; i += 1) {
        const pills = document.querySelectorAll('#res55342CalcWrap .tutorial-delta-pill');
        if (pills[i]) pills[i].click();
        await sleep(30);
        const modeTxt = document.querySelector('#res55342CalcWrap')?.textContent || '';
        if (!document.querySelector('#res55342CalcWrap svg.dpam-step-svg') || /\bundefined\b/i.test(modeTxt)) {
          resAllModeSvgs = false;
        }
      }
      out.res55342AllModesHaveSvg = resAllModeSvgs;
      const resImgs = Array.from(document.querySelectorAll('#tutorialBody img'));
      await Promise.all(resImgs.map((im) => im.complete ? Promise.resolve() : new Promise((r) => { im.onload = r; im.onerror = r; setTimeout(r, 1500); })));
      out.res55342ImgsLoaded = resImgs.length >= 4 && resImgs.every((img) => img.complete && img.naturalWidth > 0);
      document.querySelector('.tutorial-tab[data-tutorial="tantalum-capacitors"]').click();
      out.tutorialTantalumCards = document.querySelectorAll('#tutorialBody .tutorial-card').length;
      document.querySelector('.tutorial-tab[data-tutorial="ceramic-mlcc"]').click();
      out.tutorialMlccCards = document.querySelectorAll('#tutorialBody .tutorial-card').length;
      out.mlccPfCards = document.querySelectorAll('#tutorialBody .tutorial-pf-card').length;
      out.mlccCaseTabs = document.querySelectorAll('#tutorialBody .tutorial-example-tab').length;
      out.tutorialTabCount = document.querySelectorAll('#tutorialTabs .tutorial-tab').length;
      const tutFilter = document.getElementById('tutorialFilterInput');
      tutFilter.value = 'tantalum';
      tutFilter.dispatchEvent(new Event('input'));
      out.tutorialFilteredCount = document.querySelectorAll('#tutorialTabs .tutorial-tab').length;
      tutFilter.value = '';
      tutFilter.dispatchEvent(new Event('input'));
      document.querySelector('.tutorial-tab[data-tutorial="test-methods"]').click();
      document.querySelector('#tutorialBody .tutorial-next-btn').click();
      out.tutorialNextId = document.querySelector('#tutorialTabs .tutorial-tab[aria-selected="true"]')?.getAttribute('data-tutorial') || '';
      document.querySelector('.tutorial-tab[data-tutorial="magnetics-981-27"]').click();
      out.magDeltaRowsAll = document.querySelectorAll('#tutorialBody .tutorial-delta-table tbody tr').length;
      out.magXrayRows = document.querySelectorAll('#tutorialBody .tutorial-xray-table tbody tr').length;
      out.magXrayCols = document.querySelectorAll('#tutorialBody .tutorial-xray-table thead th').length;
      out.magCaseStudyRows = document.querySelectorAll('#tutorialBody .tutorial-casestudy-table tbody tr').length;
      const magFilterPill = Array.from(document.querySelectorAll('#tutorialBody .tutorial-delta-pill')).find((b) => b.textContent === 'Design & Wire');
      if (magFilterPill) magFilterPill.click();
      out.magDeltaRowsFiltered = document.querySelectorAll('#tutorialBody .tutorial-delta-table tbody tr').length;
      out.magInspRows = document.querySelectorAll('#tutorialBody .tutorial-inspection-table tbody tr').length;
      out.magExampleTabs = document.querySelectorAll('#tutorialBody .tutorial-example-tab').length;
      const ex2Btn = document.querySelector('#tutorialBody .tutorial-example-tab[data-example-idx="1"]');
      if (ex2Btn) ex2Btn.click();
      out.magEx2Title = document.querySelector('#tutorialBody .tutorial-casestudy-card h4')?.textContent || '';
      out.magEx2Rows = document.querySelectorAll('#tutorialBody .tutorial-casestudy-table tbody tr').length;
      await sleep(150);
      const magImgs = Array.from(document.querySelectorAll('#tutorialBody .tutorial-visual-figure img'));
      out.magImgCount = magImgs.length;
      out.magImgsLoaded = magImgs.length >= 6 && magImgs.every((im) => im.complete && im.naturalWidth > 0);
      document.querySelector('.tutorial-tab[data-tutorial="dpa-thinning-metallization"]').click();
      await waitForEl('#dpaMetalCalcWrap .dpam-calc-card');
      out.dpaCalcMounted = Boolean(document.querySelector('#dpaMetalCalcWrap .dpam-calc-card'));
      out.dpaRationaleText = document.getElementById('dpaMetalRationale')?.textContent || '';
      out.dpaExampleTabs = document.querySelectorAll('#tutorialBody .tutorial-example-tab').length;
      const dpaImgs = Array.from(document.querySelectorAll('#tutorialBody .tutorial-visual-figure img'));
      out.dpaImgsLoaded = dpaImgs.length >= 4 && dpaImgs.every((im) => im.complete && im.naturalWidth > 0);
      out.dpaStepTypes = document.querySelectorAll('#dpaMetalStepTypeSel option').length;
      out.dpaSensItems = document.querySelectorAll('#dpaMetalSensitivity .dpam-sens-item').length;
      out.dpaHasEstimator = Boolean(document.getElementById('dpaCurrentEstimator') && document.getElementById('dpaApplyEstBtn'));
      const addSiteBtn = document.getElementById('dpaAddSiteBtn');
      if (addSiteBtn) addSiteBtn.click();
      out.dpaBatchRows = document.querySelectorAll('#dpaSiteBatchWrap tbody tr').length;
      out.dpaChecklistCount = document.querySelectorAll('#dpaMrbChecklistWrap input[type="checkbox"]').length;
      out.dpaBodyText = document.getElementById('tutorialBody')?.textContent || '';
      out.dpaStepSvg = Boolean(document.querySelector('#dpaMetalCalcWrap svg.dpam-step-svg'));
      out.dpaTopSvg = Boolean(document.querySelector('#dpaMetalCalcWrap svg.dpam-top-svg'));
      out.dpaEmSvg = Boolean(document.querySelector('#dpaMetalCalcWrap svg.dpam-em-svg'));
      out.dpaFormulaSubs = document.querySelectorAll('#dpaMetalFormulas sub').length;
      out.dpaFormulaFracs = document.querySelectorAll('#dpaMetalFormulas .dpam-frac').length;
      out.dpaScenarios = document.querySelectorAll('#dpaMetalScenarioBar button').length;
      const dpaPdfBtn = document.getElementById('dpaMetalExportPdfBtn');
      if (dpaPdfBtn) dpaPdfBtn.click();
      await sleep(40);
      out.dpaPdfFeedback = dpaPdfBtn?.textContent || '';

      document.querySelector('.tutorial-tab[data-tutorial="ipc6012-class3-lot-acceptance"]').click();
      await waitForEl('#ipc6012CalcWrap .dpam-calc-card');
      const ipcImgs = Array.from(document.querySelectorAll('#tutorialBody .tutorial-visual-figure img'));
      await Promise.all(ipcImgs.map((im) => im.complete ? Promise.resolve() : new Promise((r) => { im.onload = r; im.onerror = r; setTimeout(r, 1500); })));
      out.ipcImgsLoaded = ipcImgs.length >= 9 && ipcImgs.every((im) => im.complete && im.naturalWidth > 0);
      out.ipcPfCards = document.querySelectorAll('#tutorialBody .tutorial-pf-card').length;
      out.ipcCaseTabs = document.querySelectorAll('#tutorialBody .tutorial-example-tab').length;
      out.ipcCalcMounted = Boolean(document.querySelector('#ipc6012CalcWrap .dpam-calc-card'));
      out.ipcBodyText = document.getElementById('tutorialBody')?.textContent || '';

      document.querySelector('.tutorial-tab[data-tutorial="jstd001-ipc610-space"]').click();
      await sleep(100);
      out.jstdPfCards = document.querySelectorAll('#tutorialBody .tutorial-pf-card').length;
      out.jstdCaseTabs = document.querySelectorAll('#tutorialBody .tutorial-example-tab').length;

      document.querySelector('.tutorial-tab[data-tutorial="wirebond-dieattach-883"]').click();
      await waitForEl('#wirebondCalcWrap .dpam-calc-card');
      out.wbPfCards = document.querySelectorAll('#tutorialBody .tutorial-pf-card').length;
      out.wbCaseTabs = document.querySelectorAll('#tutorialBody .tutorial-example-tab').length;
      out.wbCalcMounted = Boolean(document.querySelector('#wirebondCalcWrap .dpam-calc-card'));

      document.querySelector('.tutorial-tab[data-tutorial="thermal-resistance-ic"]').click();
      await waitForEl('#thermalCalcWrap .dpam-calc-card');
      out.thermBodyText = document.getElementById('tutorialBody')?.textContent || '';
      out.thermHasUndefined = /\bundefined\b/i.test(out.thermBodyText);
      out.thermFamilyCards = document.querySelectorAll('#tutorialBody .tutorial-card').length;
      out.thermPfCards = document.querySelectorAll('#tutorialBody .tutorial-pf-card').length;
      out.thermCmpRows = document.querySelectorAll('#tutorialBody .tutorial-delta-table tbody tr').length;
      out.thermEmptyCells = Array.from(document.querySelectorAll('#tutorialBody table tbody td'))
        .filter((td) => td.textContent.trim().length === 0).length;
      out.thermInspCols = document.querySelectorAll('#tutorialBody .tutorial-inspection-table thead th').length;
      out.thermCalcMounted = Boolean(document.querySelector('#thermalCalcWrap .dpam-calc-card'));
      out.thermCalcSvg = Boolean(document.querySelector('#thermalCalcWrap svg.dpam-step-svg'));
      const thermImgs = Array.from(document.querySelectorAll('#tutorialBody img'));
      await Promise.all(thermImgs.map((im) => im.complete ? Promise.resolve() : new Promise((r) => { im.onload = r; im.onerror = r; setTimeout(r, 1500); })));
      out.thermImgsLoaded = thermImgs.every((img) => img.complete && img.naturalWidth > 0);

      document.querySelector('.tutorial-tab[data-tutorial="esd-hbm-cdm"]').click();
      await waitForEl('#esdSimWrap .dpam-calc-card');
      out.esdBodyText = document.getElementById('tutorialBody')?.textContent || '';
      out.esdHasUndefined = /\bundefined\b/i.test(out.esdBodyText);
      out.esdPfCards = document.querySelectorAll('#tutorialBody .tutorial-pf-card').length;
      out.esdCaseTabs = document.querySelectorAll('#tutorialBody .tutorial-example-tab').length;
      out.esdEmptyCells = Array.from(document.querySelectorAll('#tutorialBody table tbody td'))
        .filter((td) => td.textContent.trim().length === 0).length;
      out.esdSimMounted = Boolean(document.querySelector('#esdSimWrap .dpam-calc-card'));
      out.esdSimSvg = Boolean(document.querySelector('#esdSimWrap svg.dpam-step-svg'));
      const esdModePills = Array.from(document.querySelectorAll('#esdSimWrap .tutorial-delta-pill'));
      out.esdModeCount = esdModePills.length;
      let allModeSvgs = true;
      for (const pill of esdModePills) {
        pill.click();
        await sleep(30);
        const modeTxt = document.querySelector('#esdSimWrap')?.textContent || '';
        if (!document.querySelector('#esdSimWrap svg.dpam-step-svg') || /\bundefined\b/i.test(modeTxt)) {
          allModeSvgs = false;
        }
      }
      out.esdAllModesHaveSvg = allModeSvgs;
      const esdImgs = Array.from(document.querySelectorAll('#tutorialBody img'));
      await Promise.all(esdImgs.map((im) => im.complete ? Promise.resolve() : new Promise((r) => { im.onload = r; im.onerror = r; setTimeout(r, 1500); })));
      out.esdImgsLoaded = esdImgs.every((img) => img.complete && img.naturalWidth > 0);

      const themeSel = document.getElementById('themeSelect');
      themeSel.value = 'orbital';
      themeSel.dispatchEvent(new Event('change'));
      out.themeOrbital = document.documentElement.getAttribute('data-theme');
      themeSel.value = 'parchment';
      themeSel.dispatchEvent(new Event('change'));
      out.themeParchment = document.documentElement.getAttribute('data-theme');

      document.getElementById('subtab-authority').click();
      out.authorityTotalCards = document.querySelectorAll('#dlaAuthorityGrid .authority-card').length;
      const smdCard = Array.from(document.querySelectorAll('#dlaAuthorityGrid .authority-card'))
        .find((c) => c.querySelector('.authority-code')?.textContent === '5962-xxxxx');
      smdCard.querySelector('.authority-browse').click();
      out.authorityJumpTab = document.querySelector('.primary-tab[aria-selected="true"]').id;
      out.authorityJumpType = document.getElementById('typeFilter').value;

      document.getElementById('openDlaAuthorityGuide').click();
      out.dlaShortcutBackTab = document.querySelector('.primary-tab[aria-selected="true"]').id;
      out.dlaShortcutGuideSubtab = document.querySelector('.guides-subtab[aria-selected="true"]').id;

      // Verify expanded Part-Number Decoder on Tools tab resolves discretes, passives & connectors to live DLA records
      document.getElementById('tab-tools').click();
      document.querySelector('.decoder-example-chip[data-decode="M55342K06B10E0R"]').click();
      await sleep(120);
      out.decoderResistorMatch = document.querySelector('#decoderOutput .decoder-match-info strong')?.textContent || '';
      out.decoderHas3dBtn = !!document.getElementById('decoderPackageBtn');
      document.getElementById('decoderPackageBtn').click();
      out.decoderJumpedToPackages = document.querySelector('.guides-subtab[aria-selected="true"]')?.id || '';
      document.getElementById('tab-tools').click();
      document.querySelector('.decoder-example-chip[data-decode="D38999/26WD35PN"]').click();
      await sleep(120);
      out.decoderConnectorMatch = document.querySelector('#decoderOutput .decoder-match-info strong')?.textContent || '';

      document.getElementById('loadSampleBom').click();
      await sleep(120);
      out.bomSampleRows = document.querySelectorAll('#bomResultsBody tr').length;
      const bomFilter = document.getElementById('bomStatusFilter');
      bomFilter.value = 'flag';
      bomFilter.dispatchEvent(new Event('change'));
      out.bomSpaceFlagRows = document.querySelectorAll('#bomResultsBody tr').length;
      const bomBaseline = document.getElementById('bomBaselineSelect');
      bomBaseline.value = 'military';
      bomBaseline.dispatchEvent(new Event('change'));
      out.bomMilFlagRows = document.querySelectorAll('#bomResultsBody .cheat-badge').length;
      out.bomMilSummary = document.getElementById('bomSummary').textContent;
      bomFilter.value = 'all';
      bomBaseline.value = 'space';
      bomBaseline.dispatchEvent(new Event('change'));
      out.deratingCards = document.querySelectorAll('#deratingResults .derating-stat-card').length;
      out.stressHiddenInitially = document.getElementById('deratingStressResults').hidden;
      const appliedV = document.getElementById('deratingAppliedVoltage');
      appliedV.value = String(Number(document.getElementById('deratingVoltage').value) * 10);
      appliedV.dispatchEvent(new Event('input'));
      out.stressOverall = document.querySelector('#deratingStressResults .derating-stress-head .derating-stress-badge')?.textContent || '';
      out.stressRows = document.querySelectorAll('#deratingStressResults .derating-stress-row').length;
      appliedV.value = '';
      appliedV.dispatchEvent(new Event('input'));

      // Deep tutorial search (matches pitfall / benchmark text, not just titles)
      document.getElementById('tab-guides').click();
      document.getElementById('subtab-tutorials').click();
      const deepFilter = document.getElementById('tutorialFilterInput');
      deepFilter.value = 'surge current';
      deepFilter.dispatchEvent(new Event('input'));
      out.deepSearchTabs = document.querySelectorAll('#tutorialTabs .tutorial-tab').length;
      deepFilter.value = '';
      deepFilter.dispatchEvent(new Event('input'));

      // Interactive Screening Flow Comparison Diagram on MIL-PRF-19500 + MIL-DTL-38999 guide
      document.getElementById('subtab-screening').click();
      out.screeningTabCount = document.querySelectorAll('.screening-guide-tab').length;
      document.querySelector('.screening-guide-tab[data-spec="dtl38999"]').click();
      out.flowNodes38999 = document.querySelectorAll('#screeningGuideBody .screening-flow-node').length;
      document.querySelector('.screening-guide-tab[data-spec="prf19500"]').click();
      out.flowNodesAll = document.querySelectorAll('#screeningGuideBody .screening-flow-node').length;
      out.flowSummary = document.querySelector('#screeningGuideBody .screening-flow-summary')?.textContent || '';
      document.querySelector('#screeningGuideBody .screening-flow-diff-btn').click();
      out.flowNodesDiff = document.querySelectorAll('#screeningGuideBody .screening-flow-node').length;
      const lastDiffNode = document.querySelector('#screeningGuideBody .screening-flow-node:last-of-type');
      if (lastDiffNode) lastDiffNode.click();
      out.flowInspectorTitle = document.querySelector('#screeningGuideBody .screening-flow-inspector-head strong')?.textContent || '';

      document.getElementById('subtab-cheatsheets').click();
      document.querySelector('.cheat-sheet-tab[data-sheet="outgassing"]').click();
      out.outgassingTables = document.querySelectorAll('#cheatSheetBody table').length;

      document.getElementById('subtab-packages').click();
      await sleep(80);
      out.pkgPickChips = document.querySelectorAll('#pkgChipGrid .pkg-pick-chip').length;
      out.pkgCompareRows = document.querySelectorAll('#pkgCompareBody tr').length;
      out.pkgCanvasWidth = document.getElementById('pkg3dCanvas').width;
      document.querySelectorAll('#pkgPresetBar .pkg-preset-btn')[1].click();
      out.pkgPresetRows = document.querySelectorAll('#pkgCompareBody tr').length;

      document.getElementById('tab-mlcc').click();
      await waitTab('tab-mlcc');
      await waitForEl('#mlccResCap');
      out.mlccCapText = document.getElementById('mlccResCap').textContent;
      out.mlcc3dWidth = document.getElementById('mlcc3dCanvas').width;
      document.querySelector('.mlcc-subtab[data-mlcc-tab="datasheet"]').click();
      out.mlccMatrixBtns = document.querySelectorAll('#mlccMatrixWrap .mlcc-cell-btn').length;
      document.querySelector('.mlcc-subtab[data-mlcc-tab="fr"]').click();
      out.mlccFrLevel = document.getElementById('mlccFrLevel').textContent;
      document.querySelector('.mlcc-subtab[data-mlcc-tab="design"]').click();

      document.getElementById('tab-tools').click();
      await waitTab('tab-tools');
      await waitForEl('#mslBakeCalcMount .dpam-calc-card');
      out.mslMounted = Boolean(document.querySelector('#mslBakeCalcMount .dpam-calc-card'));
      out.mslSvg = Boolean(document.querySelector('#mslBakeCalcMount svg.dpam-step-svg'));
      const mslExp = document.getElementById('mslExpInput');
      if (mslExp) {
        mslExp.value = '250';
        mslExp.dispatchEvent(new Event('input', { bubbles: true }));
      }
      out.mslExpiredText = document.querySelector('#mslBakeCalcMount .dpam-rationale-box')?.textContent || '';

      document.getElementById('tab-precap').click();
      await waitTab('tab-precap');
      await waitForEl('#precapCriteriaList .precap-card');
      // Pre-Cap Fundamentals Dual-Mode Studio checks
      out.pfRootPresent = Boolean(document.querySelector('#precapFundamentalsRoot .pf-header'));
      const pfInstBtn = document.querySelector('#precapFundamentalsRoot [data-pf-mode="instructor"]');
      if (pfInstBtn) pfInstBtn.click();
      await sleep(40);
      out.pfInstructorDrawer = Boolean(document.querySelector('#precapFundamentalsRoot .pf-instructor-drawer'));
      const pfSimTab = document.querySelector('#precapFundamentalsRoot [data-pf-tab="simulators"]');
      if (pfSimTab) pfSimTab.click();
      await sleep(40);
      out.pfSimSvg = Boolean(document.getElementById('pfBondSimSvg')) && Boolean(document.getElementById('pfPullLoopSvg'));
      const pfPullAng = document.getElementById('pfPullAngleSlider');
      if (pfPullAng) {
        pfPullAng.value = '30';
        pfPullAng.dispatchEvent(new Event('input', { bubbles: true }));
      }
      await sleep(30);
      out.pfPullText = document.getElementById('pfPullResultOut')?.textContent || '';
      const pfLabTab = document.querySelector('#precapFundamentalsRoot [data-pf-tab="inspector"]');
      if (pfLabTab) pfLabTab.click();
      await sleep(40);
      const pfRejectBtn = document.querySelector('#precapFundamentalsRoot [data-scenario-id="sc_golf_club"] [data-decision="reject"]');
      if (pfRejectBtn) pfRejectBtn.click();
      await sleep(30);
      out.pfLabFeedback = document.querySelector('#precapFundamentalsRoot [data-scenario-id="sc_golf_club"] .pf-scenario-fb')?.textContent || '';

      out.precapCards = document.querySelectorAll('#precapCriteriaList .precap-card').length;
      out.precapSvgs = document.querySelectorAll('#precapCriteriaList .precap-diagram-svg').length;
      out.precapPhotos = document.querySelectorAll('#precapCriteriaList .precap-photo-plate').length;
      document.querySelector('#precapCriteriaList .precap-disp-btn.is-fail').click();
      await sleep(40);
      out.precapDispStatus = document.getElementById('precapKpiDisposition').textContent;

      // Switch to 2017K, filter by epoxy commodity, verify .jpg plates load, and test lightbox
      const precapProfSel = document.getElementById('precapProfileSelect');
      precapProfSel.value = '2017K';
      precapProfSel.dispatchEvent(new Event('change'));
      await sleep(80);
      const epoxyBtn = document.querySelector('#precapCommodityNav [data-commodity="epoxy"]');
      if (epoxyBtn) epoxyBtn.click();
      await sleep(250);
      const epoxyPlates = Array.from(document.querySelectorAll('#precapCriteriaList img.precap-photo-plate'));
      out.precapEpoxyCount = epoxyPlates.length;
      out.precapEpoxyLoaded = epoxyPlates.length > 0 && epoxyPlates.every((img) => img.complete && img.naturalWidth > 0);
      if (epoxyPlates[0]) {
        epoxyPlates[0].click();
        await sleep(80);
        const lb = document.getElementById('precapLightbox');
        out.precapLightboxOpened = Boolean(lb && lb.querySelector('img'));
        if (lb) {
          const closeBtn = lb.querySelector('button');
          if (closeBtn) closeBtn.click();
        }
        await sleep(40);
        out.precapLightboxClosed = !document.getElementById('precapLightbox');
      }
      const allCommBtn = document.querySelector('#precapCommodityNav [data-commodity="all"]');
      if (allCommBtn) allCommBtn.click();

      // Failure Analysis (FA) & MRB Investigation Lab
      document.getElementById('tab-fa').click();
      await waitTab('tab-fa');
      await waitForEl('#faScenarioSelect');
      let faSel = document.getElementById('faScenarioSelect');
      faSel.value = 'mlcc_short';
      faSel.dispatchEvent(new Event('change'));
      await sleep(40);
      out.faLessonsBannerText = document.querySelector('.fa-lessons-banner')?.textContent || '';
      out.faLessonsBannerHref = document.querySelector('.fa-lessons-banner a.fa-lessons-banner-link')?.getAttribute('href') || '';
      faSel = document.getElementById('faScenarioSelect');
      faSel.value = 'wirebond_lift';
      faSel.dispatchEvent(new Event('change'));
      await sleep(40);
      const delidChk = document.querySelector('input[data-fa-step="wb_delid"]');
      delidChk.checked = true;
      delidChk.dispatchEvent(new Event('change'));
      await sleep(40);
      out.faViolationText = document.getElementById('faViolationAlert')?.textContent || '';

      document.querySelector('[data-fa-subtab="techniques"]').click();
      await sleep(40);
      const faTechAll = document.querySelectorAll('#faTechTable tbody tr').length;
      const faTechIn = document.getElementById('faTechSearchInput');
      faTechIn.value = 'SEM';
      faTechIn.dispatchEvent(new Event('input'));
      out.faTechFiltered = document.querySelectorAll('#faTechTable tbody tr').length;
      out.faTechNarrowed = faTechAll === 14 && out.faTechFiltered >= 1 && out.faTechFiltered < 14;

      document.querySelector('[data-fa-subtab="comparator"]').click();
      await sleep(40);
      document.querySelector('[data-fa-comp="blackpad_au"]').click();
      out.faCompText = document.getElementById('faCompTable')?.textContent || '';

      document.querySelector('[data-fa-subtab="mrb"]').click();
      await sleep(40);
      document.getElementById('faExportPdfBtn').click();
      out.faPdfFeedback = document.getElementById('faExportFeedback')?.textContent || '';

      document.querySelector('[data-fa-subtab="curve"]').click();
      await sleep(40);
      out.faHasCurveSlider = Boolean(document.getElementById('faCurveVoltSlider'));
      document.querySelector('[data-fa-subtab="csam"]').click();
      await sleep(40);
      out.faHasCsamSlider = Boolean(document.getElementById('faCsamGateSlider'));
      out.faHasCsamFreq = Boolean(document.getElementById('faCsamFreqSelect'));
      out.faCsamVerdictTxt = document.getElementById('faCsamVerdictBox')?.textContent || '';
      const csamModeSel = document.getElementById('faCsamModeSelect');
      out.faHasCsamMode = Boolean(csamModeSel);
      if (csamModeSel) {
        csamModeSel.value = 'thru_scan';
        csamModeSel.dispatchEvent(new Event('change'));
        await sleep(20);
        csamModeSel.value = 'b_scan';
        csamModeSel.dispatchEvent(new Event('change'));
        await sleep(20);
      }
      document.querySelector('[data-fa-subtab="rga"]').click();
      await sleep(40);
      out.faHasRgaPreset = Boolean(document.getElementById('faRgaPresetSelect'));
      out.faRgaVerdictTxt = document.getElementById('faRgaVerdictBox')?.textContent || '';

      // Verify 3D Package Visualizer -> Pre-Cap jump button
      document.getElementById('tab-guides').click();
      document.getElementById('subtab-packages').click();
      await sleep(80);
      const pkgPrecapBtn = document.querySelector('#pkgDetailGrid .pkg-precap-btn');
      out.pkgHasPrecapBtn = Boolean(pkgPrecapBtn);
      if (pkgPrecapBtn) {
        pkgPrecapBtn.click();
        await waitTab('tab-precap');
        await sleep(40);
        out.pkgPrecapJumpTab = document.querySelector('[role="tab"][aria-selected="true"]')?.id || '';
      }

      // Verify Merged Capacitor Datasheet (#tab-capmatrix)
      document.getElementById('tab-capmatrix').click();
      await waitTab('tab-capmatrix');
      await waitForEl('#capmMatrixWrap .capm-cell-chip');
      out.capmWideBody = document.body.classList.contains('is-capmatrix-wide');
      out.capmFitWidthDefault = Boolean(document.querySelector('#capmMatrixWrap table.is-fit-width'));
      out.capmNoVoltRailButtons = document.querySelectorAll('#capmMatrixToolbar [data-capm-pick-volt]').length === 0;
      out.capmCellsTotal = document.querySelectorAll('#capmMatrixWrap .capm-cell-chip').length;
      out.capmHas55365Initially = document.querySelectorAll('#capmMatrixWrap .capm-cell-chip[data-spec="55365"]').length > 0;

      // AVX 2220 22uF @ 25V must be immediately visible in default Peak Voltage / Case view
      const avx22uChipDefault = document.querySelector('#capmMatrixWrap .capm-cell-chip[data-spec="32535"][data-case="2220"][data-pf="22000000"][data-volt="25"]');
      out.capmHasAvx2220_22u = Boolean(avx22uChipDefault && avx22uChipDefault.querySelector('.capm-v-avx'));

      // Scroll preservation check: clicking a chip or opening its lower-V menu must NOT reset matrix scrollTop
      const scrollEl = document.querySelector('#capmMatrixWrap .capm-matrix-scroll');
      scrollEl.scrollTop = 450;
      const beforeClickScroll = scrollEl.scrollTop;
      if (avx22uChipDefault) avx22uChipDefault.click();
      await sleep(40);
      const afterClickScroll = document.querySelector('#capmMatrixWrap .capm-matrix-scroll').scrollTop;
      out.capmScrollPreservedOnSelect = beforeClickScroll > 100 && Math.abs(afterClickScroll - beforeClickScroll) <= 5;
      out.capmPeekActionButtons = Boolean(
        document.getElementById('capmPeekCopyBtn') &&
        document.getElementById('capmPeekCompareBtn') &&
        document.getElementById('capmPeekJumpBtn')
      );

      // Interactive lower-voltage menu on 2220 22uF 32535 E2 (shows 25V & 16V, selecting 16V updates PIN without scroll reset)
      const voltToggle22u = document.querySelector('#capmMatrixWrap [data-capm-volt-toggle="2220_22000000_32535_E2"]');
      if (voltToggle22u) voltToggle22u.click();
      await sleep(40);
      const afterMenuScroll = document.querySelector('#capmMatrixWrap .capm-matrix-scroll').scrollTop;
      out.capmScrollPreservedOnMenu = beforeClickScroll > 100 && Math.abs(afterMenuScroll - beforeClickScroll) <= 5;
      out.capmVoltMenuOpts = Array.from(document.querySelectorAll('#capmMatrixWrap .capm-volt-menu [data-capm-volt-opt]')).map((b) => b.getAttribute('data-capm-volt-opt'));
      const opt16v = document.querySelector('#capmMatrixWrap .capm-volt-menu [data-capm-volt-opt="16"]');
      if (opt16v) opt16v.click();
      await sleep(50);
      out.capmVoltMenuPin = document.getElementById('capmPinOutput').textContent;

      // Verify all 9 CWR29 case sizes A-X render and can be filtered/searched cleanly
      const cwrCaseSet = new Set(Array.from(document.querySelectorAll('#capmMatrixWrap .capm-cell-chip[data-spec="55365"]')).map((el) => el.getAttribute('data-case')));
      out.capmCwrCasesRendered = ['CWR-A', 'CWR-B', 'CWR-C', 'CWR-D', 'CWR-E', 'CWR-F', 'CWR-G', 'CWR-H', 'CWR-X'].filter((cid) => cwrCaseSet.has(cid)).length;

      const caseFilterSel = document.getElementById('capmFilterCase');
      caseFilterSel.value = 'cwr29';
      caseFilterSel.dispatchEvent(new Event('change'));
      await sleep(60);
      out.capmCwrOnlyCols = document.querySelectorAll('#capmMatrixWrap thead th.capm-th-case').length;
      caseFilterSel.value = 'all';
      caseFilterSel.dispatchEvent(new Event('change'));
      await sleep(50);

      // Smart search bar parses "22uF 2220 AVX" and keeps 2220 22uF AVX visible
      const capSearchInput = document.getElementById('capmSearchCap');
      capSearchInput.value = '22uF 2220 AVX';
      capSearchInput.dispatchEvent(new Event('input'));
      await sleep(60);
      const avx22uSearchChip = document.querySelector('#capmMatrixWrap .capm-cell-chip[data-spec="32535"][data-case="2220"][data-pf="22000000"]');
      out.capmSearch22uFound = Boolean(avx22uSearchChip && avx22uSearchChip.querySelector('.capm-v-avx'));
      out.capmSearchRowCount = document.querySelectorAll('#capmMatrixWrap tbody tr').length;

      // Smart search bar also parses "CWR X" with K/A QPL badges and no Vishay badge
      capSearchInput.value = 'CWR X';
      capSearchInput.dispatchEvent(new Event('input'));
      await sleep(60);
      const cwrXChip = document.querySelector('#capmMatrixWrap .capm-cell-chip[data-spec="55365"][data-case="CWR-X"]');
      out.capmSearchCwrXFound = Boolean(cwrXChip && cwrXChip.querySelector('.capm-v-kemet') && cwrXChip.querySelector('.capm-v-avx') && !cwrXChip.querySelector('.capm-v-vishay'));

      // Verify NASA S-311-P-829 (Presidio) spec toggle, vendor toggle, and search query
      out.capmHasS311Filter = Boolean(document.querySelector('#capmFilterSpecs [data-capm-spec="S311P829"]'));
      out.capmHasPresidioFilter = Boolean(document.querySelector('#capmFilterVendors [data-capm-vendor="presidio"]'));
      capSearchInput.value = 'Presidio 1812 4.7uF';
      capSearchInput.dispatchEvent(new Event('input'));
      await sleep(60);
      const s311Chip = document.querySelector('#capmMatrixWrap .capm-cell-chip[data-spec="S311P829"][data-case="1812"][data-pf="4700000"][data-volt="10"]');
      out.capmSearchPresidio1812Found = Boolean(s311Chip && s311Chip.querySelector('.capm-v-presidio'));

      capSearchInput.value = '';
      capSearchInput.dispatchEvent(new Event('input'));
      await sleep(60);

      // Verify Case Order toggle: default ascending size interleaves Ceramic + CWR29; grouped separates Ceramic | Ta
      const getHeaderIds = () => Array.from(document.querySelectorAll('#capmMatrixWrap thead th[data-case-id]')).map((th) => th.getAttribute('data-case-id'));
      const defaultOrderIds = getHeaderIds();
      out.capmDefaultOrderInterleaved =
        defaultOrderIds.indexOf('0805') < defaultOrderIds.indexOf('CWR-A') &&
        defaultOrderIds.indexOf('CWR-A') < defaultOrderIds.indexOf('1206') &&
        defaultOrderIds.indexOf('CWR-H') < defaultOrderIds.indexOf('2220') &&
        defaultOrderIds.indexOf('2220') < defaultOrderIds.indexOf('CWR-X');
      out.capmDefaultOrderBtnActive = Boolean(document.querySelector('#capmMatrixToolbar [data-capm-case-order="bySize"].is-active'));

      const groupedOrderBtn = document.querySelector('#capmMatrixToolbar [data-capm-case-order="grouped"]');
      if (groupedOrderBtn) groupedOrderBtn.click();
      await sleep(60);
      const groupedOrderIds = getHeaderIds();
      const firstCwrTh = document.querySelector('#capmMatrixWrap thead th[data-case-id="CWR-A"]');
      out.capmGroupedOrderSeparated =
        groupedOrderIds.indexOf('2220') !== -1 &&
        groupedOrderIds.indexOf('2220') < groupedOrderIds.indexOf('CWR-A') &&
        Boolean(firstCwrTh && firstCwrTh.classList.contains('capm-case-group-start'));

      const bySizeOrderBtn = document.querySelector('#capmMatrixToolbar [data-capm-case-order="bySize"]');
      if (bySizeOrderBtn) bySizeOrderBtn.click();
      await sleep(60);
      const restoredOrderIds = getHeaderIds();
      out.capmRestoredBySizeOrder = restoredOrderIds.indexOf('CWR-H') < restoredOrderIds.indexOf('2220');

      const cell55681 = document.querySelector('#capmMatrixWrap .capm-cell-chip[data-spec="55681"]');
      if (cell55681) cell55681.click();
      await sleep(60);
      out.capmPinAfterClick = document.getElementById('capmPinOutput').textContent;

      // Test View Modes (By Case & Pruned Full Grid), Capacitance Decade filter, and Fullscreen overlay
      const byCaseBtn = document.querySelector('#capmMatrixToolbar [data-capm-view="byCase"]');
      if (byCaseBtn) byCaseBtn.click();
      await sleep(60);
      out.capmByCaseFit = Boolean(document.querySelector('#capmMatrixWrap table.is-fit-width'));
      const fullGridBtn = document.querySelector('#capmMatrixToolbar [data-capm-view="fullGrid"]');
      if (fullGridBtn) fullGridBtn.click();
      await sleep(60);
      out.capmFullGridClass = Boolean(document.querySelector('#capmMatrixWrap table.is-full-grid'));
      const maxVoltBtn = document.querySelector('#capmMatrixToolbar [data-capm-view="maxVolt"]');
      if (maxVoltBtn) maxVoltBtn.click();
      await sleep(60);

      const ufDecadeBtn = document.querySelector('#capmMatrixToolbar [data-capm-decade="uf_low"]');
      if (ufDecadeBtn) ufDecadeBtn.click();
      await sleep(60);
      out.capmUfRows = document.querySelectorAll('#capmMatrixWrap tbody tr').length;
      const allDecadeBtn = document.querySelector('#capmMatrixToolbar [data-capm-decade="all"]');
      if (allDecadeBtn) allDecadeBtn.click();
      await sleep(60);

      document.getElementById('capmFullscreenBtn').click();
      await sleep(40);
      var capmSecEl = document.getElementById('capmMatrixSection');
      out.capmFsActive = capmSecEl.classList.contains('is-fullscreen');
      out.capmFsBg = window.getComputedStyle(capmSecEl).backgroundColor;
      out.capmFsBodyLocked = document.body.classList.contains('is-capmatrix-fs-open');
      document.getElementById('capmFsCloseBtn').click();
      await sleep(40);
      out.capmFsClosed = !capmSecEl.classList.contains('is-fullscreen');
      out.capmFsBodyUnlocked = !document.body.classList.contains('is-capmatrix-fs-open');

      const toggle55365 = document.querySelector('#capmFilterSpecs [data-capm-spec="55365"]');
      if (toggle55365) toggle55365.click();
      await sleep(80);
      out.capmHas55365AfterToggle = document.querySelectorAll('#capmMatrixWrap .capm-cell-chip[data-spec="55365"]').length > 0;
      out.capmDisparitySvg = Boolean(document.querySelector('#capmDisparityChartWrap svg.capm-disparity-svg'));
      if (toggle55365) toggle55365.click();
      await sleep(60);

      // Test Quick Scenario, Live Operating-Point Telemetry & DC-Bias SVG, Finder, Compare Tray, Heatmap, Hover Peek & 3D Jump
      const scSpaceBtn = document.querySelector('#capmScenarioBar [data-capm-scenario="space28v"]');
      if (scSpaceBtn) scSpaceBtn.click();
      await sleep(80);
      out.capmScenarioPin = document.getElementById('capmPinOutput').textContent;
      out.capmOpCurveSvg = Boolean(document.querySelector('#capmOpCurveWrap svg.capm-op-curve-svg'));
      const opVoltEl = document.getElementById('capmOpVolt');
      opVoltEl.value = '40';
      opVoltEl.dispatchEvent(new Event('input'));
      await sleep(50);
      out.capmOpFailBadge = document.querySelector('#capmOpTelemetry .capm-op-badge.is-fail')?.textContent || '';
      opVoltEl.value = '28';
      opVoltEl.dispatchEvent(new Event('input'));

      out.capmFinderCards = document.querySelectorAll('#capmFinderResults .capm-finder-card').length;
      const findCapEl = document.getElementById('capmFindCapUf');
      const findModeEl = document.getElementById('capmFindMatchMode');
      if (findCapEl) {
        findCapEl.value = '1';
        findCapEl.dispatchEvent(new Event('input'));
        await sleep(60);
      }
      const finderCardTexts = Array.from(document.querySelectorAll('#capmFinderResults .capm-finder-card')).map((c) => c.textContent);
      out.capmFinderExact1uF = finderCardTexts.some((t) => /Nom 1 µF/.test(t) && /Exact Target|Exact Nominal/.test(t));
      out.capmTradeWinnerPresent = Boolean(document.querySelector('#capmFinderTradeStudy .capm-trade-winner'));
      out.capmTradeBarsCount = document.querySelectorAll('#capmFinderTradeStudy .capm-trade-bar-row').length;
      out.capmTradeRadarPresent = Boolean(document.querySelector('#capmFinderTradeStudy svg.capm-trade-radar-svg'));

      const rfPresetBtn = document.querySelector('#capmTradeControls [data-capm-trade-preset="rf_pdn"]');
      if (rfPresetBtn) rfPresetBtn.click();
      await sleep(50);
      out.capmTradeRfPresetActive = Boolean(document.querySelector('#capmTradeControls [data-capm-trade-preset="rf_pdn"].is-active'));

      if (findCapEl) {
        findCapEl.value = '0.47';
        findCapEl.dispatchEvent(new Event('input'));
        await sleep(50);
      }
      if (findModeEl) {
        findModeEl.value = 'effective';
        findModeEl.dispatchEvent(new Event('change'));
        await sleep(50);
        const effOnlyTexts = Array.from(document.querySelectorAll('#capmFinderResults .capm-finder-fit-badge')).map((b) => b.textContent);
        out.capmFinderEffStrictOk = effOnlyTexts.length >= 2 && effOnlyTexts.every((t) => /C_eff (OK|≥ Target)/.test(t));
        findModeEl.value = 'nominal';
        findModeEl.dispatchEvent(new Event('change'));
        await sleep(40);
      }

      const exportTradePdfBtn = document.getElementById('capmExportTradePdfBtn');
      const livePdfBytes = window.CapDatasheet.buildTradeStudyPdfBytes({ minEffUf: 0.47, railV: 12, maxCaseId: '1206', tier: 'space_l1', maxParallel: 3 });
      const livePdfHead = Array.from(livePdfBytes.slice(0, 8)).map((b) => String.fromCharCode(b)).join('');
      if (exportTradePdfBtn) exportTradePdfBtn.click();
      await sleep(50);
      out.capmTradePdfBtnPresent = Boolean(exportTradePdfBtn && !exportTradePdfBtn.disabled);
      out.capmTradePdfValidHeader = livePdfHead.startsWith('%PDF-1.4') && livePdfBytes.length > 4000;
      out.capmTradePdfBtnFeedback = exportTradePdfBtn ? exportTradePdfBtn.textContent : '';

      // Verify |Z(f)| Bode plot + frequency probe + parallel bank sizing on 4.7 uF
      out.capmTradeBodeSvg = Boolean(document.querySelector('#capmFinderTradeStudy svg.capm-trade-z-svg'));
      const probe10mBtn = document.querySelector('#capmFinderTradeStudy [data-capm-z-probe="10000000"]');
      if (probe10mBtn) probe10mBtn.click();
      await sleep(50);
      out.capmProbe10mActive = Boolean(document.querySelector('#capmFinderTradeStudy [data-capm-z-probe="10000000"].is-active'));
      if (findCapEl) {
        findCapEl.value = '4.7';
        findCapEl.dispatchEvent(new Event('input'));
        await sleep(60);
        out.capmFinderParallelBadge = Boolean(document.querySelector('#capmFinderResults .capm-finder-par-badge'));
        findCapEl.value = '0.47';
        findCapEl.dispatchEvent(new Event('input'));
        await sleep(40);
      }

      // Verify BOM Matrix, Voltage-Dodged Dispersion, Heatmap, Cell Inspector & What-If Simulator
      const bomSampleBtn = document.getElementById('capmBomSampleBtn');
      if (bomSampleBtn) bomSampleBtn.click();
      await sleep(80);
      out.capmBomMatrixPresent = Boolean(document.querySelector('#capmBomCharts table.capm-bom-matrix-table'));
      out.capmBomRedundantCells = document.querySelectorAll('#capmBomCharts .capm-bom-cell.is-redundant-cell').length;
      out.capmBomVoltageChips = document.querySelectorAll('#capmBomCharts .capm-bom-vchip').length;
      out.capmBomScatterSvg = Boolean(document.querySelector('#capmBomCharts svg.capm-bom-scatter-svg'));
      out.capmBomScatterBridges = document.querySelectorAll('#capmBomCharts svg.capm-bom-scatter-svg .capm-bom-bridge').length;
      out.capmBomDistSvg = Boolean(document.querySelector('#capmBomCharts svg.capm-bom-dist-svg'));
      out.capmBomOppCards = document.querySelectorAll('#capmBomOpportunities .capm-bom-opp-card').length;
      out.capmBomTableRows = document.querySelectorAll('#capmBomTableBody tr').length;

      const firstRedCell = document.querySelector('#capmBomCharts .capm-bom-cell.is-redundant-cell');
      if (firstRedCell) firstRedCell.click();
      await sleep(50);
      const bomInsp = document.getElementById('capmBomInspector');
      out.capmBomInspectorOpened = Boolean(bomInsp && !bomInsp.hidden);

      const simAllBtn = document.getElementById('capmBomSimAllBtn');
      if (simAllBtn) simAllBtn.click();
      await sleep(50);
      out.capmBomSimMergedChips = document.querySelectorAll('#capmBomCharts .capm-bom-vchip.is-merged-out').length;
      const simResetBtn = document.getElementById('capmBomSimResetBtn');
      if (simResetBtn) simResetBtn.click();
      await sleep(50);
      out.capmBomSimResetCleared = document.querySelectorAll('#capmBomCharts .capm-bom-vchip.is-merged-out').length === 0;

      const matOnlyBtn = document.querySelector('#capmBomToolbar [data-capm-bom-view="matrix"]');
      if (matOnlyBtn) matOnlyBtn.click();
      await sleep(50);
      out.capmBomMatrixOnlyWorks = Boolean(document.querySelector('#capmBomCharts table.capm-bom-matrix-table')) && !document.querySelector('#capmBomCharts svg.capm-bom-scatter-svg');
      const bothViewBtn = document.querySelector('#capmBomToolbar [data-capm-bom-view="both"]');
      if (bothViewBtn) bothViewBtn.click();
      await sleep(40);
      const seedCmp = document.getElementById('capmSeedCompareBtn');
      if (seedCmp) seedCmp.click();
      await sleep(50);
      out.capmCompareRows = document.querySelectorAll('#capmCompareBody tr').length;

      const heatBtn = document.querySelector('#capmMatrixToolbar [data-capm-color-mode="heatmap"]');
      if (heatBtn) heatBtn.click();
      await sleep(50);
      out.capmHeatmapChips = document.querySelectorAll('#capmMatrixWrap .capm-cell-chip[class*="is-heatmap-"]').length;
      const specColorBtn = document.querySelector('#capmMatrixToolbar [data-capm-color-mode="spec"]');
      if (specColorBtn) specColorBtn.click();

      const firstChip = document.querySelector('#capmMatrixWrap .capm-cell-chip');
      if (firstChip) firstChip.dispatchEvent(new Event('focus'));
      await sleep(40);
      out.capmPeekPin = document.querySelector('#capmHoverPeek .capm-peek-pin')?.textContent || '';

      // Verify PDN Decoupling Solution Analyzer inside Smart Trade Study subtab
      const tradeSubBtn = document.querySelector('#capmSubnav [data-capm-subtab="trade"]');
      if (tradeSubBtn) tradeSubBtn.click();
      await sleep(50);
      out.capmPdnVisibleInTrade = !document.getElementById('capmDecouplingPanel').hidden &&
        !document.getElementById('capmFinderPanel').hidden &&
        document.getElementById('capmMatrixSection').hidden;
      out.capmPdnInitialTarget = document.getElementById('capmPdnTargetZ')?.textContent || '';
      out.capmPdnZSvg = Boolean(document.querySelector('#capmPdnResults svg.capm-pdn-z-svg'));
      out.capmPdnWcaBand = Boolean(document.querySelector('#capmPdnResults polygon.capm-pdn-wca-band'));
      out.capmPdnTranSvg = Boolean(document.querySelector('#capmPdnResults svg.capm-pdn-tran-svg'));
      out.capmPdnStratCards = document.querySelectorAll('#capmPdnResults .capm-pdn-strat-card').length;
      out.capmPdnBomRows = document.querySelectorAll('#capmPdnResults .capm-pdn-bom-table tbody tr').length;

      // Test inline What-If + stepper & Reset Auto Qty
      const firstInc = document.querySelector('#capmPdnResults [data-pdn-qty-inc]');
      if (firstInc) firstInc.click();
      await sleep(40);
      out.capmPdnResetVisible = Boolean(document.getElementById('capmPdnResetTweaksBtn'));
      if (document.getElementById('capmPdnResetTweaksBtn')) document.getElementById('capmPdnResetTweaksBtn').click();
      await sleep(30);

      // Test Stackup ESL Estimator Apply
      const viaSel = document.getElementById('capmPdnViaStyle');
      if (viaSel) {
        viaSel.value = 'vip';
        viaSel.dispatchEvent(new Event('change'));
        const applyBtn = document.getElementById('capmPdnApplyEslBtn');
        if (applyBtn) applyBtn.click();
        await sleep(30);
      }
      out.capmPdnVipEslApplied = Number(document.getElementById('capmPdnMountEsl')?.value || 1) < 0.45;

      const fpgaPresetBtn = document.querySelector('#capmPdnPresetBar [data-pdn-preset="fpga_1v0"]');
      if (fpgaPresetBtn) fpgaPresetBtn.click();
      await sleep(50);
      out.capmPdnFpgaTarget = document.getElementById('capmPdnTargetZ')?.textContent || '';
      const areaWtBtn = document.querySelector('#capmPdnTradeControls [data-pdn-wpreset="min_area"]');
      if (areaWtBtn) areaWtBtn.click();
      await sleep(40);
      out.capmPdnAreaWtActive = Boolean(document.querySelector('#capmPdnTradeControls [data-pdn-wpreset="min_area"].is-active'));
      const socPresetBtn = document.querySelector('#capmPdnPresetBar [data-pdn-preset="soc_3v3"]');
      if (socPresetBtn) socPresetBtn.click();
      await sleep(40);

      const allCerCard = document.querySelector('#capmPdnResults .capm-pdn-strat-card[data-pdn-strategy="all_ceramic"]');
      if (allCerCard) allCerCard.click();
      await sleep(40);
      out.capmPdnAllCerSelected = Boolean(document.querySelector('#capmPdnResults .capm-pdn-strat-card[data-pdn-strategy="all_ceramic"].is-selected'));

      const spiceBtn = document.getElementById('capmPdnExportSpiceBtn');
      if (spiceBtn) spiceBtn.click();
      await sleep(30);
      out.capmPdnSpiceFeedback = spiceBtn?.textContent || '';

      const s1pBtn = document.getElementById('capmPdnExportS1pBtn');
      if (s1pBtn) s1pBtn.click();
      await sleep(30);
      out.capmPdnS1pFeedback = s1pBtn?.textContent || '';

      const loadSampleCca = document.getElementById('capmPdnLoadSampleCcaBtn');
      if (loadSampleCca) loadSampleCca.click();
      await sleep(50);
      out.capmPdnCcaRailRows = document.querySelectorAll('#capmPdnMultiRailBox .capm-pdn-mr-table tbody tr').length;
      out.capmPdnBoardBomRows = document.querySelectorAll('#capmPdnMultiRailBox .capm-pdn-board-bom-table tbody tr').length;
      const expBoardCsvBtn = document.getElementById('capmPdnExportBoardCsvBtn');
      if (expBoardCsvBtn) expBoardCsvBtn.click();
      await sleep(30);
      out.capmPdnBoardCsvFeedback = expBoardCsvBtn?.textContent || '';

      out.capmPdnZProbeText = document.getElementById('capmPdnZProbeReadout')?.textContent || '';
      out.capmPdnTranProbeText = document.getElementById('capmPdnTranProbeReadout')?.textContent || '';
      out.capmPdnFixItems = document.querySelectorAll('#capmPdnResults .capm-pdn-fix-item').length;
      out.capmPdnDeltaRows = document.querySelectorAll('#capmPdnResults .capm-pdn-delta-table tbody tr').length;
      out.capmPdnBannerMeta = document.querySelector('#capmPdnResults .capm-pdn-banner-meta')?.textContent || '';

      const eqDrawer = document.getElementById('capmPdnEquationsDrawer');
      out.capmPdnEqCards = eqDrawer ? eqDrawer.querySelectorAll('.capm-pdn-eq-card').length : 0;
      if (eqDrawer) eqDrawer.open = true;
      out.capmPdnEqOpened = Boolean(eqDrawer && eqDrawer.open);

      const saveJsonBtn = document.getElementById('capmPdnSaveJsonBtn');
      if (saveJsonBtn) saveJsonBtn.click();
      await sleep(30);
      out.capmPdnSaveJsonFeedback = saveJsonBtn?.textContent || '';

      const copyLinkBtn = document.getElementById('capmPdnCopyLinkBtn');
      if (copyLinkBtn) copyLinkBtn.click();
      await sleep(30);
      out.capmPdnCopyLinkFeedback = copyLinkBtn?.textContent || '';
      out.capmPdnCopiedHash = window.location.hash || '';

      const hashApplied = window.CapDatasheet?.applyPdnHashParam('rv:1.8~rp:2~i:12~fk:10~fm:200~esl:0.3');
      await sleep(50);
      out.capmPdnHashApplied = Boolean(hashApplied);
      out.capmPdnHashRailV = document.getElementById('capmPdnRailV')?.value || '';
      out.capmPdnHashTargetZ = document.getElementById('capmPdnTargetZ')?.textContent || '';
      const restoreSocBtn = document.querySelector('#capmPdnPresetBar [data-pdn-preset="soc_3v3"]');
      if (restoreSocBtn) restoreSocBtn.click();
      await sleep(40);

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
      await sleep(80);
      const palInp = document.getElementById('commandPaletteInput');
      if (palInp) {
        palInp.value = 'pdn';
        palInp.dispatchEvent(new Event('input'));
      }
      await sleep(140);
      const pdnPalItem = Array.from(document.querySelectorAll('.command-palette-item'))
        .find((el) => (el.textContent || '').includes('PDN Decoupling Solution Analyzer'));
      out.capmPaletteHasPdn = Boolean(pdnPalItem);
      if (pdnPalItem) pdnPalItem.click();
      await sleep(80);
      out.capmPaletteJumpedTrade = !document.getElementById('capmDecouplingPanel').hidden &&
        document.getElementById('capmMatrixSection').hidden;

      out.capmPdnSweepSvg = Boolean(document.querySelector('#capmPdnSweepBox svg.capm-pdn-sweep-svg'));
      out.capmPdnParetoSvg = Boolean(document.querySelector('#capmPdnSweepBox svg.capm-pdn-pareto-svg'));
      out.capmPdnSweepEslRows = document.querySelectorAll('#capmPdnSweepBox .capm-pdn-sweep-table tbody tr').length;
      const bulkSweepBtn = document.querySelector('#capmPdnSweepBox [data-pdn-sweep-mode="bulk_cap"]');
      if (bulkSweepBtn) bulkSweepBtn.click();
      await sleep(50);
      out.capmPdnSweepBulkActive = Boolean(document.querySelector('#capmPdnSweepBox [data-pdn-sweep-mode="bulk_cap"].is-active'));
      out.capmPdnSweepBulkRows = document.querySelectorAll('#capmPdnSweepBox .capm-pdn-sweep-table tbody tr').length;
      const eslSweepBtn = document.querySelector('#capmPdnSweepBox [data-pdn-sweep-mode="mount_esl"]');
      if (eslSweepBtn) eslSweepBtn.click();
      await sleep(50);
      const applyFirstEslBtn = document.querySelector('#capmPdnSweepBox [data-pdn-sweep-apply="0"]');
      if (applyFirstEslBtn) applyFirstEslBtn.click();
      await sleep(50);
      out.capmPdnSweepAppliedEsl = document.getElementById('capmPdnMountEsl')?.value || '';
      const restoreSocBtn2 = document.querySelector('#capmPdnPresetBar [data-pdn-preset="soc_3v3"]');
      if (restoreSocBtn2) restoreSocBtn2.click();
      await sleep(40);

      // Feature #3 (Monte Carlo PDN) & #5 (MIL-PRF-123 / MIL-PRF-32700)
      out.capmHas123Filter = Boolean(document.querySelector('#capmFilterDock [data-capm-spec="123"]'));
      out.capmHas32700Filter = Boolean(document.querySelector('#capmFilterDock [data-capm-spec="32700"]'));
      out.capmPin123Sample = window.CapDatasheet?.buildMilSpecPin({ specId: '123', caseId: '0805', dielectric: 'BX', voltage: 50, pf: 10000, tolerance: 'K', termination: 'Z' })?.pin || '';
      out.capmPin32700Sample = window.CapDatasheet?.buildMilSpecPin({ specId: '32700', caseId: 'CWR-X', dielectric: 'TP', voltage: 25, pf: 47000000, tolerance: 'K', termination: 'H', level: 'T', surge: 'C' })?.pin || '';
      out.capmPdnMcCard = Boolean(document.getElementById('capmPdnMcCard'));
      out.capmPdnMcHist = Boolean(document.querySelector('#capmPdnMcCard svg.capm-pdn-mc-hist'));
      out.capmPdnMcP99Curve = Boolean(document.querySelector('#capmPdnResults svg.capm-pdn-z-svg polyline.capm-pdn-mc-p99'));
      out.capmPdnMcBand = Boolean(document.querySelector('#capmPdnResults svg.capm-pdn-z-svg polygon.capm-pdn-mc-band'));
      const mc1000Btn = document.querySelector('#capmPdnMcCard [data-pdn-mc-runs="1000"]');
      if (mc1000Btn) mc1000Btn.click();
      await sleep(70);
      out.capmPdnMc1000Active = Boolean(document.querySelector('#capmPdnMcCard [data-pdn-mc-runs="1000"].is-active'));

      // Per-family disable / exclude toggles in both Trade Studies
      const finder32700Btn = document.querySelector('#capmFinderSpecBar [data-capm-finder-spec="32700"]');
      if (finder32700Btn) finder32700Btn.click();
      await sleep(40);
      out.capmFinder32700Excluded = Boolean(document.querySelector('#capmFinderSpecBar [data-capm-finder-spec="32700"].is-excluded'));
      out.capmFinderNo32700Cards = !document.querySelector('#capmFinderResults .capm-spec-32700');
      const finderResetBtn = document.querySelector('#capmFinderSpecBar [data-capm-finder-spec-reset="1"]');
      if (finderResetBtn) finderResetBtn.click();
      await sleep(40);
      out.capmFinder32700Restored = Boolean(document.querySelector('#capmFinderSpecBar [data-capm-finder-spec="32700"].is-active'));

      const pdn32700Btn = document.querySelector('#capmPdnSpecBar [data-capm-pdn-spec="32700"]');
      if (pdn32700Btn) pdn32700Btn.click();
      await sleep(50);
      out.capmPdn32700Excluded = Boolean(document.querySelector('#capmPdnSpecBar [data-capm-pdn-spec="32700"].is-excluded'));
      out.capmPdnNo32700InBom = !Array.from(document.querySelectorAll('#capmPdnResults code')).some((c) => /^M32700/.test(c.textContent || ''));
      const copyExclBtn = document.getElementById('capmPdnCopyLinkBtn');
      if (copyExclBtn) copyExclBtn.click();
      await sleep(30);
      out.capmPdnExclHash = window.location.hash || '';
      const pdnResetBtn = document.querySelector('#capmPdnSpecBar [data-capm-pdn-spec-reset="1"]');
      if (pdnResetBtn) pdnResetBtn.click();
      await sleep(50);
      out.capmPdn32700Restored = Boolean(document.querySelector('#capmPdnSpecBar [data-capm-pdn-spec="32700"].is-active'));

      // #6 MIL-PRF-55342 Resistor Trade Study & PIN Builder + #7 Review Dossier Exporter
      document.getElementById('tab-resmatrix').click();
      await waitTab('tab-resmatrix');
      await waitForEl('#resmMatrixBody tr');
      out.resmMatrixRows = document.querySelectorAll('#resmMatrixBody tr').length;
      const checkNoVendorBadgeOverlap = (rootSel) => {
        const groups = document.querySelectorAll(rootSel + ' .resm-chip-vendors');
        if (!groups.length) return false;
        for (const g of groups) {
          const rects = Array.from(g.querySelectorAll('.resm-v-badge')).map((el) => el.getBoundingClientRect());
          for (let i = 0; i < rects.length; i += 1) {
            if (rects[i].width < 24 || rects[i].height < 12) return false;
            for (let j = i + 1; j < rects.length; j += 1) {
              if (Math.abs(rects[i].top - rects[j].top) < 8) {
                const left = rects[i].left <= rects[j].left ? rects[i] : rects[j];
                const right = rects[i].left <= rects[j].left ? rects[j] : rects[i];
                if (right.left < left.right - 0.5) return false;
              }
            }
          }
        }
        return true;
      };
      out.resmMatrixBadgesOk = checkNoVendorBadgeOverlap('#resmMatrixBody');
      out.resmTradeBadgesOk = checkNoVendorBadgeOverlap('#resmTradeResults');
      out.resmPinCode = document.getElementById('resmPinOutput')?.textContent || '';
      out.resmTradeCards = document.querySelectorAll('#resmTradeResults .capm-finder-card').length;
      out.resmCurveSvg = Boolean(document.querySelector('#resmOpCurveWrap svg.capm-op-svg'));
      out.resmRadarSvg = Boolean(document.querySelector('#resmTradeVisuals svg.resm-radar-svg'));
      out.resmRfSvg = Boolean(document.querySelector('#resmTradeVisuals svg.resm-rf-svg'));
      out.resmPulseSvg = Boolean(document.querySelector('#resmTradeVisuals svg.resm-pulse-svg'));
      out.resmEolRows = document.querySelectorAll('#resmEolBreakdown tbody tr').length;
      const hvBtn = document.querySelector('#resmScenarioBar [data-resm-scenario="hv_bleeder"]');
      if (hvBtn) hvBtn.click();
      await sleep(50);
      out.resmHvHasSeriesArray = Array.from(document.querySelectorAll('#resmTradeResults .capm-finder-par-badge')).some((el) => /Series/.test(el.textContent || ''));
      const pinResBtn = document.querySelector('#resmTradeResults .capm-finder-card button:not(.saved-link-add)');
      if (pinResBtn) pinResBtn.click();
      await sleep(30);
      out.resmCompareRows = document.querySelectorAll('#resmCompareBody tr').length;
      const resPdfBtn = document.getElementById('resmExportPdfBtn');
      if (resPdfBtn) resPdfBtn.click();
      await sleep(40);
      out.resmPdfFeedback = resPdfBtn?.textContent || '';
      const resmNoMBtn = document.querySelector('#resmTcrBar [data-resm-tcr="M"]');
      if (resmNoMBtn) resmNoMBtn.click();
      await sleep(40);
      out.resmMExcluded = Boolean(document.querySelector('#resmTcrBar [data-resm-tcr="M"].is-excluded'));
      const resmResetBtn = document.querySelector('#resmTcrBar [data-resm-tcr-reset="1"]');
      if (resmResetBtn) resmResetBtn.click();
      await sleep(40);
      const resmNo30313xBtn = document.querySelector('#resmFamilyBar [data-resm-family="vpg_30313x"]');
      if (resmNo30313xBtn) resmNo30313xBtn.click();
      await sleep(30);
      out.resmVpgExcluded = Boolean(document.querySelector('#resmFamilyBar [data-resm-family="vpg_30313x"].is-excluded'));
      const resmFamResetBtn = document.querySelector('#resmFamilyBar [data-resm-family-reset="1"]');
      if (resmFamResetBtn) resmFamResetBtn.click();
      await sleep(30);
      const vpgScenBtn = document.querySelector('#resmScenarioBar [data-resm-scenario="vpg_ultra_ref"]');
      if (vpgScenBtn) vpgScenBtn.click();
      await sleep(50);
      out.resmVpgScenarioBadge = Boolean(document.querySelector('#resmTradeResults .capm-finder-card.is-winner .resm-v-vpg'));
      out.resmVpgScenarioPin = document.querySelector('#resmTradeResults .capm-finder-card.is-winner')?.textContent || '';
      const revBtn = document.getElementById('resmReverseDecodeBtn');
      if (revBtn) revBtn.click();
      await sleep(30);
      out.resmRevDecoded = Boolean(document.querySelector('#resmReverseResult .decoder-segment'));
      out.resmRevCrossRefs = document.querySelectorAll('#resmReverseResult .resm-rev-xref-row').length;
      out.resmCritSvg = Boolean(document.querySelector('#resmCritResSection svg.resm-crit-svg'));
      out.resmCritRows = document.querySelectorAll('#resmCritTableBody tr').length;
      out.resmDividerRows = document.querySelectorAll('#resmDividerCompareBody tr').length;
      out.resmMcSvg = Boolean(document.querySelector('#resmMonteCarloSection svg.resm-mc-svg'));

      document.getElementById('tab-bomval').click();
      await waitTab('tab-bomval');
      await waitForEl('#bomValLoadSampleBtn');
      const bomValSampleBtn = document.getElementById('bomValLoadSampleBtn');
      if (bomValSampleBtn) bomValSampleBtn.click();
      await sleep(60);
      out.bomValRows = document.querySelectorAll('#bomValTableBody tr').length;
      out.bomValTraps = document.querySelectorAll('#bomValTraps .bomval-trap-card').length;
      out.bomValHasResDesc = Array.from(document.querySelectorAll('#bomValTableBody .bomval-desc')).some((el) => /RES, CHIP/.test(el.textContent || ''));
      out.bomValHasCapDesc = Array.from(document.querySelectorAll('#bomValTableBody .bomval-desc')).some((el) => /CAP,/.test(el.textContent || ''));
      out.bomValFixBtns = document.querySelectorAll('#bomValTableBody .bomval-fix-btn').length;
      const bomPdfBtn = document.getElementById('bomValExportPdfBtn');
      if (bomPdfBtn) bomPdfBtn.click();
      await sleep(40);
      out.bomValPdfFeedback = bomPdfBtn?.textContent || '';
      const consBtn = document.getElementById('bomValConsolidateBtn');
      if (consBtn) consBtn.click();
      await sleep(40);
      out.bomValRowsAfterCons = document.querySelectorAll('#bomValTableBody tr').length;

      document.getElementById('resmOpenDossierBtn').click();
      await waitTab('tab-tools');
      await sleep(60);
      out.dossierTabActive = document.querySelector('.primary-tab[aria-selected="true"]')?.id || '';
      out.dossierSummary = document.getElementById('dossierPreviewSummary')?.textContent || '';
      const dPdfBtn = document.getElementById('exportDossierPdfBtn');
      if (dPdfBtn) dPdfBtn.click();
      await sleep(40);
      out.dossierPdfFeedback = dPdfBtn?.textContent || '';
      const dCopyBtn = document.getElementById('copyDossierMdBtn');
      if (dCopyBtn) dCopyBtn.click();
      await sleep(30);
      out.dossierCopyFeedback = dCopyBtn?.textContent || '';
      document.getElementById('tab-capmatrix').click();
      await waitTab('tab-capmatrix');
      await sleep(40);

      const pdnPdfBtn = document.getElementById('capmPdnExportPdfBtn');
      if (pdnPdfBtn) pdnPdfBtn.click();
      await sleep(40);
      out.capmPdnPdfFeedback = pdnPdfBtn?.textContent || '';

      const pdnSendBomBtn = document.getElementById('capmPdnSendBomBtn');
      if (pdnSendBomBtn) pdnSendBomBtn.click();
      await sleep(60);
      out.capmPdnBomHandoffRows = document.querySelectorAll('#capmBomTableBody tr').length;
      const bomPdfExportBtn = document.getElementById('capmBomExportPdfBtn');
      out.capmBomPdfEnabled = Boolean(bomPdfExportBtn && !bomPdfExportBtn.disabled);
      if (bomPdfExportBtn) bomPdfExportBtn.click();
      await sleep(30);
      out.capmBomPdfFeedback = bomPdfExportBtn?.textContent || '';

      // Verify sticky Cap Datasheet subtabs & bidirectional MLCC Designer handoff
      out.capmSubtabCount = document.querySelectorAll('#capmSubnav [data-capm-subtab]').length;
      const bomSubBtn = document.querySelector('#capmSubnav [data-capm-subtab="bom"]');
      if (bomSubBtn) bomSubBtn.click();
      await sleep(40);
      out.capmSubtabBomOnly = !document.getElementById('capmBomPanel').hidden &&
        document.getElementById('capmMatrixSection').hidden &&
        document.getElementById('capmFinderPanel').hidden;
      const matSubBtn = document.querySelector('#capmSubnav [data-capm-subtab="matrix"]');
      if (matSubBtn) matSubBtn.click();
      await sleep(40);
      out.capmSubtabMatrixOnly = !document.getElementById('capmMatrixSection').hidden &&
        document.getElementById('capmBomPanel').hidden;
      const allSubBtn = document.querySelector('#capmSubnav [data-capm-subtab="all"]');
      if (allSubBtn) allSubBtn.click();
      await sleep(40);
      out.capmSubtabAllRestored = !document.getElementById('capmMatrixSection').hidden &&
        !document.getElementById('capmBomPanel').hidden &&
        !document.getElementById('capmFinderPanel').hidden;

      document.getElementById('capmBuildCase').value = '1206';
      document.getElementById('capmBuildCase').dispatchEvent(new Event('change'));
      await sleep(40);
      const openMlccBtn = document.getElementById('capmOpenMlccBtn');
      if (openMlccBtn) openMlccBtn.click();
      await waitTab('tab-mlcc');
      await sleep(60);
      out.capmJumpedToMlcc = !document.getElementById('panel-mlcc').hidden &&
        document.getElementById('mlccCaseSize').value === '1206';
      const backToMatBtn = document.getElementById('mlccOpenCapMatrixBtn');
      if (backToMatBtn) backToMatBtn.click();
      await waitTab('tab-capmatrix');
      await sleep(60);
      out.mlccReturnedToCapm1206 = !document.getElementById('panel-capmatrix').hidden &&
        document.getElementById('capmFilterCase').value === '1206';
      const resetCapmBtn = document.getElementById('capmResetFiltersBtn');
      if (resetCapmBtn) resetCapmBtn.click();
      await sleep(40);

      document.getElementById('capmOpen3dPkgBtn').click();
      await sleep(80);
      out.capmJumpedTo3d = document.querySelector('#packagesSection:not([hidden])') ? 'packagesSection' : '';

      // Verify Search All directly surfaces MIL-STD-883 Method 2004.7 with std883-2.pdf link
      document.getElementById('tab-search').click();
      gInput.value = '2004.7';
      gInput.dispatchEvent(new Event('input'));
      await sleep(200);
      out.globalTmFirstNumber = document.querySelector('#globalSearchResults .global-search-card h3')?.textContent || '';
      out.globalTmFirstHref = document.querySelector('#globalSearchResults .global-search-card a.global-search-open')?.href || '';

      return out;
    })()`);

    assert.deepEqual(runtimeErrors, [], `Unexpected browser errors: ${runtimeErrors.join('; ')}`);
    assert.ok(result.initialHeadScriptCount <= 15, `Expected <= 15 initial head scripts, got ${result.initialHeadScriptCount}`);
    assert.equal(result.initialTab, 'tab-search');
    assert.equal(result.ipcCards, 54);
    assert.equal(result.theme, 'dark');
    assert.equal(result.sidebarCollapsed, true);
    assert.equal(result.sidebarRestored, true);
    assert.equal(result.paletteOpened, true);
    assert.ok(result.paletteResultCount >= 1);
    assert.equal(result.paletteFirstTitle, 'JESD79-5D');
    assert.equal(result.paletteClosed, true);
    assert.ok(result.synonymMatches >= 1);
    assert.equal(result.globalExportEnabled, true);
    assert.match(result.fuzzyBanner, /fuzzy matches/i);
    assert.ok(result.fuzzyMatches >= 1);
    assert.match(result.jedecRescindedText, /of 60 matching/);
    assert.match(result.jedecNewestFirstMeta, /2026/);
    assert.equal(result.nasaCards, 96);
    assert.ok(result.aerospaceRelatedChips >= 5);
    assert.equal(result.automotiveCards, 19);
    assert.equal(result.guideSubtabsCount, 9);
    assert.equal(result.compInitialRows, 22);
    assert.ok(result.compGraphNodes >= 8, `Expected >= 8 SVG graph nodes, got ${result.compGraphNodes}`);
    assert.ok(result.compQmlAutoCritical >= 4, `Expected >= 4 critical gaps for QML-V vs AEC-Q100, got ${result.compQmlAutoCritical}`);
    assert.equal(result.visibleGuidePanelsDefault, 1);
    assert.equal(result.dlaShortcutGuideSubtab, 'subtab-authority');
    assert.equal(result.dlaRows, 50);
    assert.equal(result.dlaMdEnabled, true);
    assert.equal(result.dlaFavCount, '1');
    assert.deepEqual(result.quickSortedNames, ['ASSIST Portal', 'DLA Quick Search', 'Zebra Spec']);
    assert.deepEqual(result.quickButtonLabels, ['✎', '×']);
    assert.ok(result.quickItemHeight <= 40, `Expected compact single-line height <= 40px, got ${result.quickItemHeight}px`);
    assert.equal(result.quickInlineSameRow, true);
    assert.equal(result.undoToastShown, true);
    assert.deepEqual(result.quickRestoredNames, ['ASSIST Portal', 'DLA Quick Search', 'Zebra Spec']);
    assert.equal(result.decoderSegments, 7);
    assert.match(result.decoderMatchText, /00501 \(DLA\)/);
    assert.ok(result.scannerRowCount >= 10);
    assert.match(result.scannerSummaryText, /unique callouts/i);
    assert.equal(result.scannerExportEnabled, true);
    assert.ok(result.paletteGlossaryCount >= 1);
    assert.match(result.paletteGlossaryTitle, /^ELDRS/);
    assert.equal(result.tmInitialRows, 75);
    assert.match(result.tmCountText, /426 indexed/);
    assert.equal(result.tm2001Rows, 1);
    assert.match(result.tm2001Title, /Constant acceleration/i);
    assert.match(result.tm2001Conditions, /30,000 g/);
    assert.equal(result.tm2001Href, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-883/std883-2.pdf');
    assert.equal(result.tm461Rows, 1);
    assert.match(result.tm461Title, /bulk cable injection/i);
    assert.match(result.tm461Action, /ASSIST 461G/);
    assert.match(result.tm810Title, /Vibration/i);
    assert.equal(result.tm750Href, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-750/std750part2.pdf');
    assert.equal(result.globalTmFirstNumber, 'MIL-STD-883 Method 2004.7');
    assert.equal(result.globalTmFirstHref, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-883/std883-2.pdf');
    assert.equal(result.equivTotalRows, 12);
    assert.equal(result.equivDo160Rows, 3);
    assert.equal(result.cheatSheetAssuranceRha, 9);
    assert.equal(result.cheatSheetScreeningTables, 8);
    assert.equal(result.cheatSheetMslRows, 8);
    assert.equal(result.mslTimelineSvg, true);
    assert.equal(result.mslBarSvg, true);
    assert.equal(result.mslScenarioCards, 4);
    assert.equal(result.cheatSheetFinishesTables, 2);
    assert.equal(result.cheatSheet32535Tables, 3);
    assert.equal(result.cheatSheet55342Tables, 3);
    assert.equal(result.cheatSheet55365Tables, 4);
    assert.equal(result.cheatSheet19500Tables, 3);
    assert.equal(result.cheatSheet38534Tables, 3);
    assert.equal(result.cheatSheet55310Tables, 3);
    assert.equal(result.pfRootPresent, true);
    assert.equal(result.pfInstructorDrawer, true);
    assert.equal(result.pfSimSvg, true);
    assert.match(result.pfPullText, /1\.50 gf/);
    assert.match(result.pfLabFeedback, /Correct/);
    assert.ok(result.precapCards >= 34, `Expected >= 34 precap criteria cards, got ${result.precapCards}`);
    assert.equal(result.precapSvgs, result.precapCards);
    assert.equal(result.precapPhotos, result.precapCards);
    assert.equal(result.precapDispStatus, 'REJECT / HOLD');
    assert.ok(result.precapEpoxyCount >= 10, `Expected >= 10 epoxy precap cards, got ${result.precapEpoxyCount}`);
    assert.equal(result.precapEpoxyLoaded, true);
    assert.equal(result.precapLightboxOpened, true);
    assert.equal(result.precapLightboxClosed, true);
    assert.equal(result.pkgHasPrecapBtn, true);
    assert.equal(result.pkgPrecapJumpTab, 'tab-precap');
    assert.equal(result.capmWideBody, true);
    assert.equal(result.capmFitWidthDefault, true);
    assert.equal(result.capmNoVoltRailButtons, true);
    assert.ok(result.capmCellsTotal >= 150, `Expected >= 150 merged cap cells, got ${result.capmCellsTotal}`);
    assert.equal(result.capmHas55365Initially, true);
    assert.equal(result.capmHasAvx2220_22u, true);
    assert.equal(result.capmScrollPreservedOnSelect, true);
    assert.equal(result.capmScrollPreservedOnMenu, true);
    assert.equal(result.capmPeekActionButtons, true);
    assert.deepEqual(result.capmVoltMenuOpts, ['25', '16']);
    assert.match(result.capmVoltMenuPin, /^M3253508E2Y226/);
    assert.equal(result.capmSearch22uFound, true);
    assert.equal(result.capmSearchRowCount, 1);
    assert.equal(result.capmCwrCasesRendered, 9);
    assert.equal(result.capmCwrOnlyCols, 9);
    assert.equal(result.capmSearchCwrXFound, true);
    assert.equal(result.capmHasS311Filter, true);
    assert.equal(result.capmHasPresidioFilter, true);
    assert.equal(result.capmSearchPresidio1812Found, true);
    assert.equal(result.capmDefaultOrderInterleaved, true);
    assert.equal(result.capmDefaultOrderBtnActive, true);
    assert.equal(result.capmGroupedOrderSeparated, true);
    assert.equal(result.capmRestoredBySizeOrder, true);
    assert.match(result.capmPinAfterClick, /^CDR3/);
    assert.equal(result.capmByCaseFit, true);
    assert.equal(result.capmFullGridClass, true);
    assert.ok(result.capmUfRows >= 8 && result.capmUfRows <= 16, `Expected 8..16 E12 µF rows, got ${result.capmUfRows}`);
    assert.equal(result.capmFsActive, true);
    assert.ok(result.capmFsBg && result.capmFsBg !== 'rgba(0, 0, 0, 0)' && result.capmFsBg !== 'transparent', 'Fullscreen overlay must have non-transparent background: ' + result.capmFsBg);
    assert.equal(result.capmFsBodyLocked, true);
    assert.equal(result.capmFsClosed, true);
    assert.equal(result.capmFsBodyUnlocked, true);
    assert.equal(result.capmHas55365AfterToggle, false);
    assert.equal(result.capmDisparitySvg, true);
    assert.equal(result.capmScenarioPin, 'M3253505E2A105KRTB');
    assert.equal(result.capmOpCurveSvg, true);
    assert.equal(result.capmOpFailBadge, 'FAIL');
    assert.ok(result.capmFinderCards >= 2, `Expected >= 2 finder cards, got ${result.capmFinderCards}`);
    assert.equal(result.capmFinderExact1uF, true);
    assert.equal(result.capmTradeWinnerPresent, true);
    assert.ok(result.capmTradeBarsCount >= 2, `Expected >= 2 trade study bar rows, got ${result.capmTradeBarsCount}`);
    assert.equal(result.capmTradeRadarPresent, true);
    assert.equal(result.capmTradeRfPresetActive, true);
    assert.equal(result.capmFinderEffStrictOk, true);
    assert.equal(result.capmTradePdfBtnPresent, true);
    assert.equal(result.capmTradePdfValidHeader, true);
    assert.match(result.capmTradePdfBtnFeedback, /Exported PDF/);
    assert.equal(result.capmTradeBodeSvg, true);
    assert.equal(result.capmProbe10mActive, true);
    assert.equal(result.capmFinderParallelBadge, true);
    assert.equal(result.capmBomMatrixPresent, true);
    assert.ok(result.capmBomRedundantCells >= 2, `Expected >= 2 redundant BOM matrix cells, got ${result.capmBomRedundantCells}`);
    assert.ok(result.capmBomVoltageChips >= 6, `Expected >= 6 BOM voltage chips, got ${result.capmBomVoltageChips}`);
    assert.equal(result.capmBomScatterSvg, true);
    assert.ok(result.capmBomScatterBridges >= 2, `Expected >= 2 voltage-dodged bridge lines, got ${result.capmBomScatterBridges}`);
    assert.equal(result.capmBomDistSvg, true);
    assert.ok(result.capmBomOppCards >= 2, `Expected >= 2 BOM consolidation cards, got ${result.capmBomOppCards}`);
    assert.ok(result.capmBomTableRows >= 12, `Expected >= 12 BOM table rows, got ${result.capmBomTableRows}`);
    assert.equal(result.capmBomInspectorOpened, true);
    assert.ok(result.capmBomSimMergedChips >= 2, `Expected >= 2 merged-out chips during What-If sim, got ${result.capmBomSimMergedChips}`);
    assert.equal(result.capmBomSimResetCleared, true);
    assert.equal(result.capmBomMatrixOnlyWorks, true);
    assert.equal(result.capmPdnVisibleInTrade, true);
    assert.match(result.capmPdnInitialTarget, /33\s*mΩ/);
    assert.equal(result.capmPdnZSvg, true);
    assert.equal(result.capmPdnWcaBand, true);
    assert.equal(result.capmPdnTranSvg, true);
    assert.equal(result.capmPdnStratCards, 5);
    assert.ok(result.capmPdnBomRows >= 2);
    assert.equal(result.capmPdnResetVisible, true);
    assert.equal(result.capmPdnVipEslApplied, true);
    assert.match(result.capmPdnFpgaTarget, /3\.8\s*mΩ|3\.75\s*mΩ/);
    assert.equal(result.capmPdnAreaWtActive, true);
    assert.equal(result.capmPdnAllCerSelected, true);
    assert.match(result.capmPdnSpiceFeedback, /Exported \.lib/);
    assert.match(result.capmPdnS1pFeedback, /Exported \.s1p/);
    assert.equal(result.capmPdnCcaRailRows, 4);
    assert.ok(result.capmPdnBoardBomRows >= 2);
    assert.match(result.capmPdnBoardCsvFeedback, /Exported CSV/);
    assert.ok(result.capmPdnZProbeText.length > 10);
    assert.ok(result.capmPdnTranProbeText.length > 10);
    assert.ok(result.capmPdnFixItems >= 1);
    assert.equal(result.capmPdnDeltaRows, 5);
    assert.match(result.capmPdnBannerMeta, /\bg\b/);
    assert.match(result.capmPdnBannerMeta, /Max H .*mm/);
    assert.equal(result.capmPdnEqCards, 4);
    assert.equal(result.capmPdnEqOpened, true);
    assert.match(result.capmPdnSaveJsonFeedback, /Saved JSON/);
    assert.match(result.capmPdnCopyLinkFeedback, /Link Copied/);
    assert.match(result.capmPdnCopiedHash, /^#tab=capmatrix&sub=trade&pdn=/);
    assert.equal(result.capmPdnHashApplied, true);
    assert.equal(result.capmPdnHashRailV, '1.8');
    assert.match(result.capmPdnHashTargetZ, /3(?:\.0+)?\s*mΩ/);
    assert.equal(result.capmPaletteHasPdn, true);
    assert.equal(result.capmPaletteJumpedTrade, true);
    assert.equal(result.capmPdnSweepSvg, true);
    assert.equal(result.capmPdnParetoSvg, true);
    assert.equal(result.capmPdnSweepEslRows, 7);
    assert.equal(result.capmPdnSweepBulkActive, true);
    assert.ok(result.capmPdnSweepBulkRows >= 2);
    assert.equal(result.capmPdnSweepAppliedEsl, '0.15');
    assert.equal(result.capmHas123Filter, true);
    assert.equal(result.capmHas32700Filter, true);
    assert.match(result.capmPin123Sample, /^M123A/);
    assert.match(result.capmPin32700Sample, /^M32700\/01-/);
    assert.equal(result.capmPdnMcCard, true);
    assert.equal(result.capmPdnMcHist, true);
    assert.equal(result.capmPdnMcP99Curve, true);
    assert.equal(result.capmPdnMcBand, true);
    assert.equal(result.capmPdnMc1000Active, true);
    assert.equal(result.capmFinder32700Excluded, true);
    assert.equal(result.capmFinderNo32700Cards, true);
    assert.equal(result.capmFinder32700Restored, true);
    assert.equal(result.capmPdn32700Excluded, true);
    assert.equal(result.capmPdnNo32700InBom, true);
    assert.match(result.capmPdnExclHash, /ex(?:%3A|:)32700/);
    assert.equal(result.capmPdn32700Restored, true);
    assert.equal(result.resmMatrixRows, 24);
    assert.equal(result.resmMatrixBadgesOk, true);
    assert.equal(result.resmTradeBadgesOk, true);
    assert.match(result.resmPinCode, /^M55342/);
    assert.ok(result.resmTradeCards >= 3);
    assert.equal(result.resmCurveSvg, true);
    assert.equal(result.resmRadarSvg, true);
    assert.equal(result.resmRfSvg, true);
    assert.equal(result.resmPulseSvg, true);
    assert.equal(result.resmEolRows, 1);
    assert.equal(result.resmHvHasSeriesArray, true);
    assert.equal(result.resmCompareRows, 1);
    assert.match(result.resmPdfFeedback, /Exported PDF/);
    assert.equal(result.resmMExcluded, true);
    assert.equal(result.resmVpgExcluded, true);
    assert.equal(result.resmVpgScenarioBadge, true);
    assert.match(result.resmVpgScenarioPin, /303\d{3}-/);
    assert.equal(result.resmRevDecoded, true);
    assert.ok(result.resmRevCrossRefs >= 1);
    assert.equal(result.resmCritSvg, true);
    assert.equal(result.resmCritRows, 24);
    assert.equal(result.resmDividerRows, 4);
    assert.equal(result.resmMcSvg, true);
    assert.ok(result.bomValRows >= 8);
    assert.ok(result.bomValTraps >= 4);
    assert.equal(result.bomValHasResDesc, true);
    assert.equal(result.bomValHasCapDesc, true);
    assert.ok(result.bomValFixBtns >= 1);
    assert.match(result.bomValPdfFeedback, /Exported PDF/);
    assert.ok(result.bomValRowsAfterCons > 0 && result.bomValRowsAfterCons < result.bomValRows);
    assert.equal(result.dossierTabActive, 'tab-tools');
    assert.match(result.dossierSummary, /11 section\(s\) captured/);
    assert.match(result.dossierPdfFeedback, /Exported PDF/);
    assert.match(result.dossierCopyFeedback, /Copied MD/);
    assert.match(result.capmPdnPdfFeedback, /Exported PDF/);
    assert.ok(result.capmPdnBomHandoffRows >= 2);
    assert.equal(result.capmBomPdfEnabled, true);
    assert.match(result.capmBomPdfFeedback, /Exported PDF/);
    assert.equal(result.capmCompareRows, 3);
    assert.ok(result.capmHeatmapChips >= 5, `Expected >= 5 heatmap chips, got ${result.capmHeatmapChips}`);
    assert.ok(result.capmPeekPin.length >= 6);
    assert.equal(result.capmSubtabCount, 6);
    assert.equal(result.capmSubtabBomOnly, true);
    assert.equal(result.capmSubtabMatrixOnly, true);
    assert.equal(result.capmSubtabAllRestored, true);
    assert.equal(result.capmJumpedToMlcc, true);
    assert.equal(result.mlccReturnedToCapm1206, true);
    assert.equal(result.capmJumpedTo3d, 'packagesSection');
    assert.equal(result.cheatSheet83513Tables, 3);
    assert.equal(result.cheatSheet27Tables, 3);
    assert.equal(result.cheatSheet981Tables, 3);
    assert.equal(result.cheatSheet32700Tables, 3);
    assert.equal(result.cheatSheet38535Tables, 3);
    assert.equal(result.cheatSheet123Tables, 3);
    assert.equal(result.cheatSheet39016Tables, 3);
    assert.equal(result.screeningMlccVisible, 3);
    assert.match(result.decoderResistorMatch, /MIL-PRF-55342 \(DLA\)/);
    assert.equal(result.decoderHas3dBtn, true);
    assert.equal(result.decoderJumpedToPackages, 'subtab-packages');
    assert.match(result.decoderConnectorMatch, /MIL-DTL-38999 \(DLA\)/);
    assert.equal(result.bomSampleRows, 8);
    assert.ok(result.bomSpaceFlagRows >= 1 && result.bomSpaceFlagRows < 8, `space flag rows: ${result.bomSpaceFlagRows}`);
    assert.equal(result.bomMilFlagRows, 0);
    assert.match(result.bomMilSummary, /hi-rel ready/);
    assert.equal(result.stressHiddenInitially, true);
    assert.equal(result.stressOverall, 'FAIL');
    assert.equal(result.stressRows, 1);
    assert.ok(result.deepSearchTabs >= 1 && result.deepSearchTabs < 20, `deep search tabs: ${result.deepSearchTabs}`);
    assert.equal(result.screeningTabCount, 17);
    assert.equal(result.flowNodes38999, 8);
    assert.equal(result.outgassingTables, 2);
    assert.equal(result.flowNodesAll, 10);
    assert.match(result.flowSummary, /divergences between JAN and JANS/i);
    assert.ok(result.flowNodesDiff >= 1 && result.flowNodesDiff < 10, `flowNodesDiff: ${result.flowNodesDiff}`);
    assert.ok(result.flowInspectorTitle.length > 0);
    assert.ok(result.deratingCards >= 3);
    assert.equal(result.matcherTotalCards, 18);
    assert.equal(result.authorityTotalCards, 16);
    assert.equal(result.glossaryTotalCards, 103);
    assert.equal(result.pkgPickChips, 35);
    assert.equal(result.pkgCompareRows, 2);
    assert.ok(result.pkgCanvasWidth > 0);
    assert.equal(result.pkgPresetRows, 4);
    assert.match(result.mlccCapText, /nF|µF/);
    assert.ok(result.mlcc3dWidth > 0);
    assert.ok(result.mlccMatrixBtns >= 10);
    assert.match(result.mlccFrLevel, /%/);
    assert.equal(result.tutorialFamilyCards, 6);
    assert.equal(result.tutorialBenchmarks, 4);
    assert.equal(result.tutorialQuizCards, 0);
    assert.equal(result.tutorial55342Cards, 6);
    assert.equal(result.res55342HasUndefined, false);
    assert.equal(result.res55342PfCards, 4);
    assert.equal(result.res55342CaseTabs, 4);
    assert.equal(result.res55342CmpRows, 12);
    assert.equal(result.res55342EmptyCells, 0);
    assert.equal(result.res55342CalcMounted, true);
    assert.equal(result.res55342CalcSvg, true);
    assert.equal(result.res55342ModeCount, 4);
    assert.equal(result.res55342AllModesHaveSvg, true);
    assert.equal(result.res55342ImgsLoaded, true);
    assert.match(result.res55342BodyText, /D55342\/07/);
    assert.equal(result.tutorialTantalumCards, 6);
    assert.equal(result.tutorialMlccCards, 6);
    assert.equal(result.mlccPfCards, 2);
    assert.equal(result.mlccCaseTabs, 3);
    assert.equal(result.tutorialTabCount, 25);
    assert.ok(result.tutorialFilteredCount >= 1 && result.tutorialFilteredCount < 20, `tantalum filter: ${result.tutorialFilteredCount}`);
    assert.equal(result.tutorialNextId, 'prf55342-deep-dive');
    assert.ok(result.magDeltaRowsAll >= 15);
    assert.ok(result.magXrayRows >= 8);
    assert.equal(result.magXrayCols, 5);
    assert.ok(result.magCaseStudyRows >= 9);
    assert.ok(result.magDeltaRowsFiltered > 0 && result.magDeltaRowsFiltered < result.magDeltaRowsAll);
    assert.ok(result.magInspRows >= 12);
    assert.equal(result.magExampleTabs, 3);
    assert.match(result.magEx2Title, /Toroidal Buck Inductor/);
    assert.ok(result.magEx2Rows >= 10);
    assert.ok(result.magImgCount >= 6);
    assert.equal(result.magImgsLoaded, true);
    assert.equal(result.dpaCalcMounted, true);
    assert.match(result.dpaRationaleText, /USE-AS-IS JUSTIFIED/);
    assert.equal(result.dpaExampleTabs, 4);
    assert.equal(result.dpaImgsLoaded, true);
    assert.equal(result.dpaStepTypes, 4);
    assert.ok(result.dpaSensItems >= 3);
    assert.equal(result.dpaHasEstimator, true);
    assert.equal(result.dpaBatchRows, 1);
    assert.equal(result.dpaChecklistCount, 5);
    assert.match(result.dpaBodyText, /MIL-PRF-38535/);
    assert.doesNotMatch(result.dpaBodyText, /MIL-PRF-27|MIL-STD-981/i);
    assert.equal(result.dpaStepSvg, true);
    assert.equal(result.dpaTopSvg, true);
    assert.equal(result.dpaEmSvg, true);
    assert.ok(result.dpaFormulaSubs >= 5);
    assert.ok(result.dpaFormulaFracs >= 4);
    assert.equal(result.dpaScenarios, 6);
    assert.match(result.dpaPdfFeedback, /Exported PDF/);
    assert.equal(result.ipcImgsLoaded, true);
    assert.equal(result.ipcPfCards, 6);
    assert.equal(result.ipcCaseTabs, 6);
    assert.equal(result.ipcCalcMounted, true);
    assert.equal(result.jstdPfCards, 4);
    assert.equal(result.jstdCaseTabs, 4);
    assert.equal(result.wbPfCards, 4);
    assert.equal(result.wbCaseTabs, 4);
    assert.equal(result.wbCalcMounted, true);
    assert.equal(result.thermHasUndefined, false);
    assert.equal(result.thermFamilyCards, 6);
    assert.equal(result.thermPfCards, 2);
    assert.equal(result.thermCmpRows, 6);
    assert.equal(result.thermEmptyCells, 0);
    assert.equal(result.thermInspCols, 5);
    assert.equal(result.thermCalcMounted, true);
    assert.equal(result.thermCalcSvg, true);
    assert.equal(result.thermImgsLoaded, true);
    assert.match(result.thermBodyText, /Ψ_JT/);
    assert.equal(result.esdHasUndefined, false);
    assert.equal(result.esdPfCards, 4);
    assert.equal(result.esdCaseTabs, 4);
    assert.equal(result.esdEmptyCells, 0);
    assert.equal(result.esdSimMounted, true);
    assert.equal(result.esdSimSvg, true);
    assert.equal(result.esdModeCount, 4);
    assert.equal(result.esdAllModesHaveSvg, true);
    assert.equal(result.esdImgsLoaded, true);
    assert.match(result.esdBodyText, /IEC 61000-4-2/);
    assert.match(result.ipcBodyText, /IPC-6012/);
    assert.match(result.ipcBodyText, /Space Addendum/);
    assert.equal(result.themeOrbital, 'orbital');
    assert.equal(result.themeParchment, 'parchment');
    assert.equal(result.shortcutsOpened, true);
    assert.equal(result.shortcutsClosed, true);
    assert.equal(result.matcherBlackPadCards, 1);
    assert.equal(result.glossaryPindCards, 1);
    assert.equal(result.authorityJumpTab, 'tab-dla');
    assert.equal(result.authorityJumpType, 'SMD');
    assert.equal(result.dlaShortcutBackTab, 'tab-guides');
    assert.equal(result.mslMounted, true);
    assert.equal(result.mslSvg, true);
    assert.match(result.mslExpiredText, /EXPIRED/);
    assert.match(result.faViolationText, /EVIDENCE-DESTRUCTION SEQUENCE ALERT/);
    assert.match(result.faLessonsBannerText, /MLCC Flex Cracking/);
    assert.match(result.faLessonsBannerHref, /lessons-learned\.html\?lesson=/);
    assert.equal(result.faTechNarrowed, true);
    assert.match(result.faCompText, /ENIG Black Pad/);
    assert.match(result.faPdfFeedback, /Exported PDF/);
    assert.equal(result.faHasCurveSlider, true);
    assert.equal(result.faHasCsamSlider, true);
    assert.equal(result.faHasCsamFreq, true);
    assert.equal(result.faHasCsamMode, true);
    assert.match(result.faCsamVerdictTxt, /FAIL/);
    assert.equal(result.faHasRgaPreset, true);
    assert.match(result.faRgaVerdictTxt, /FAIL/);

    // Verify Section 3, 4, 5 & Navigation Reorganization integrations live in headless Chrome
    await session.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false
    });
    const v2Result = await evalJs(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const waitForEl = async (sel, timeoutMs = 4000) => {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
          const el = document.querySelector(sel);
          if (el) return el;
          await sleep(25);
        }
        return null;
      };
      const out = {};

      // A. Topbar "Labs & Apps ▾" dropdown menu & Esc close
      const labsBtn = document.getElementById('labsMenuBtn');
      const labsMenu = document.getElementById('labsMenuDropdown');
      out.labsInitiallyHidden = Boolean(labsMenu && labsMenu.hidden);
      labsBtn.click();
      out.labsOpened = Boolean(labsMenu && !labsMenu.hidden);
      out.labsLinkCount = labsMenu ? labsMenu.querySelectorAll('a.labs-menu-item').length : 0;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      out.labsClosedOnEsc = Boolean(labsMenu && labsMenu.hidden);

      // B. Complete Ctrl+K command palette coverage
      const paletteBtn = document.getElementById('openCommandPalette');
      const paletteInput = document.getElementById('commandPaletteInput');
      const paletteResults = document.getElementById('commandPaletteResults');
      paletteBtn.click();
      await sleep(30);
      async function searchPalette(q) {
        paletteInput.value = q;
        paletteInput.dispatchEvent(new Event('input', { bubbles: true }));
        await sleep(30);
        return (paletteResults.textContent || '');
      }
      out.palWirebond = await searchPalette('Wire-Bond Inspection');
      out.palXray = await searchPalette('Radiography');
      out.palCsam = await searchPalette('C-SAM');
      out.palEcad = await searchPalette('ECAD Cross-Probe');
      out.palIpc6012 = await searchPalette('IPC-6012 Class 3');
      out.palThermal = await searchPalette('Thermal Resistance');
      out.palDpa = await searchPalette('DPA Thinning');
      out.palPull = await searchPalette('Bond-Pull');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

      // C. Unified Active BOM Handoff: Pedigree -> BOM Validator -> Cap Consolidator
      document.getElementById('tab-tools').click();
      await sleep(80);
      const bomIn = document.getElementById('bomInput');
      bomIn.value = '5962R0421501VXC\\nCWR11MK105KBA';
      document.getElementById('bomSendToValidatorBtn').click();
      await sleep(200);
      out.valReceived = (document.getElementById('bomValInput') || {}).value || '';
      out.activeBomSavedFromPedigree = (JSON.parse(localStorage.getItem('dla-milspec-active-bom-v1') || '{}')).source || '';
      document.getElementById('bomValSendCapBomBtn').click();
      await sleep(220);
      out.activeBomSavedSource = (JSON.parse(localStorage.getItem('dla-milspec-active-bom-v1') || '{}')).source || '';
      out.capReceived = (document.getElementById('capmBomInput') || {}).value || '';

      // D. Stateful workbenches auto-save + Reset Draft
      document.getElementById('tab-bomval').click();
      await sleep(80);
      out.bomValDraftBeforeReset = Boolean(localStorage.getItem('dla_bomval_draft_v1'));
      document.getElementById('bomValResetDraftBtn').click();
      await sleep(40);
      out.bomValDraftAfterReset = localStorage.getItem('dla_bomval_draft_v1');

      document.getElementById('tab-precap').click();
      await sleep(100);
      const lotIn = document.getElementById('precapLotInput');
      if (lotIn) {
        lotIn.value = 'LOT-9988';
        lotIn.dispatchEvent(new Event('input', { bubbles: true }));
      }
      out.precapDraftBeforeReset = (JSON.parse(localStorage.getItem('dla_precap_draft_v1') || '{}')).lotId || '';
      document.getElementById('precapResetBtn').click();
      await sleep(40);
      out.precapDraftAfterReset = localStorage.getItem('dla_precap_draft_v1');

      document.getElementById('tab-fa').click();
      await sleep(120);
      const ncrIn = document.getElementById('faSubtabBar')?.parentElement?.querySelector('[data-fa-subtab="mrb"]');
      if (ncrIn) ncrIn.click();
      await sleep(40);
      const faNcr = document.getElementById('faNcrInput');
      if (faNcr) {
        faNcr.value = 'NCR-2026-AUTOSAVE';
        faNcr.dispatchEvent(new Event('input', { bubbles: true }));
      }
      out.faDraftBeforeReset = (JSON.parse(localStorage.getItem('dla_fa_workbench_draft_v1') || '{}')).mrb?.ncrId || '';
      document.getElementById('faResetDraftBtn').click();
      await sleep(40);
      out.faDraftAfterReset = localStorage.getItem('dla_fa_workbench_draft_v1');

      document.getElementById('tab-mlcc').click();
      await sleep(100);
      const kIn = document.getElementById('mlccK');
      if (kIn) {
        kIn.value = '1850';
        kIn.dispatchEvent(new Event('input', { bubbles: true }));
      }
      out.mlccDraftBeforeReset = (JSON.parse(localStorage.getItem('dla_mlcc_draft_v1') || '{}')).fields?.mlccK || '';
      document.getElementById('mlccResetDraftBtn').click();
      await sleep(40);
      out.mlccDraftAfterReset = localStorage.getItem('dla_mlcc_draft_v1');

      // E. Expanded 12-checkbox Review Dossier
      document.getElementById('tab-tools').click();
      await sleep(80);
      out.dossierCheckboxCount = document.querySelectorAll('.dossier-include-row input[type="checkbox"]').length;
      out.hasNewDossierCheckboxes = Boolean(
        document.getElementById('dossierIncBomVal') &&
        document.getElementById('dossierIncPrecap') &&
        document.getElementById('dossierIncFa') &&
        document.getElementById('dossierIncDpaMetal') &&
        document.getElementById('dossierIncThermal') &&
        document.getElementById('dossierIncMsl') &&
        document.getElementById('dossierIncLessons')
      );

      // G. Section 5 — Batch PSDA, Radiation Tracker, Upscreening Builder & QPL/GIDEP Risk
      await waitForEl('#psdaLoadSampleBtn');
      document.getElementById('psdaLoadSampleBtn').click();
      await sleep(60);
      out.psdaRows = document.querySelectorAll('#psdaTableBody tr').length;
      out.psdaDraftSaved = Boolean(localStorage.getItem('dla_psda_draft_v1'));
      const psdaPdfBtn = document.getElementById('psdaExportPdfBtn');
      psdaPdfBtn.click();
      await sleep(40);
      out.psdaPdfFeedback = psdaPdfBtn.textContent || '';
      document.getElementById('psdaResetDraftBtn').click();
      await sleep(40);
      out.psdaDraftAfterReset = localStorage.getItem('dla_psda_draft_v1');

      await waitForEl('#radLoadSampleBtn');
      document.getElementById('radLoadSampleBtn').click();
      await sleep(60);
      out.radRows = document.querySelectorAll('#radTableBody tr').length;
      const radPdfBtn = document.getElementById('radExportPdfBtn');
      radPdfBtn.click();
      await sleep(40);
      out.radPdfFeedback = radPdfBtn.textContent || '';

      document.getElementById('tab-guides').click();
      await sleep(80);
      document.getElementById('subtab-tutorials').click();
      await sleep(60);
      document.querySelector('.tutorial-tab[data-tutorial="radiation-rha"]').click();
      await waitForEl('#radTutTableBody tr');
      out.radTutRows = document.querySelectorAll('#radTutTableBody tr').length;

      document.getElementById('subtab-screening').click();
      await waitForEl('#upscreenBaselineSelect');
      await waitForEl('#upscreenTableBody tr');
      out.screeningTablesStill3 = document.querySelectorAll('#screeningGuideBody table').length;
      const upBaseSel = document.getElementById('upscreenBaselineSelect');
      upBaseSel.value = 'cots';
      upBaseSel.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(60);
      out.upscreenRows = document.querySelectorAll('#upscreenTableBody tr').length;
      const upCopyBtn = document.getElementById('upscreenCopyScdBtn');
      upCopyBtn.click();
      await sleep(30);
      out.upscreenCopyFeedback = upCopyBtn.textContent || '';
      const upPdfBtn = document.getElementById('upscreenExportPdfBtn');
      upPdfBtn.click();
      await sleep(40);
      out.upscreenPdfFeedback = upPdfBtn.textContent || '';

      document.getElementById('tab-bomval').click();
      await waitForEl('#bomValLoadSampleBtn');
      document.getElementById('bomValLoadSampleBtn').click();
      await waitForEl('#bomValTableBody .qpl-supply-badge.is-single-source');
      out.bomValSingleSourceBadges = document.querySelectorAll('#bomValTableBody .qpl-supply-badge.is-single-source').length;
      const vpgRow = Array.from(document.querySelectorAll('#bomValTableBody tr')).find((tr) => /303135-10K-T-T/.test(tr.textContent || ''));
      if (vpgRow) {
        vpgRow.querySelector('.gidep-toggle-btn').click();
        await sleep(30);
        vpgRow.querySelector('.gidep-ref-input').value = 'GIDEP-E2E-77';
        vpgRow.querySelector('.gidep-note-input').value = 'Lot containment';
        vpgRow.querySelector('.gidep-save-btn').click();
        await sleep(80);
      }
      out.bomValGidepBadgeText = Array.from(document.querySelectorAll('#bomValTableBody .gidep-status-badge')).map((e) => e.textContent).join(' ');

      document.getElementById('tab-tools').click();
      await sleep(80);
      const pedInp = document.getElementById('bomInput');
      if (pedInp) {
        pedInp.value = '303135-10K-T-T\\nM55342H12T10E0T';
        pedInp.dispatchEvent(new Event('input', { bubbles: true }));
      }
      await sleep(220);
      await waitForEl('#bomResultsBody .qpl-supply-badge.is-single-source');
      out.auditorSingleSourceBadges = document.querySelectorAll('#bomResultsBody .qpl-supply-badge.is-single-source').length;
      out.auditorGidepBadgeText = Array.from(document.querySelectorAll('#bomResultsBody .gidep-status-badge')).map((e) => e.textContent).join(' ');

      // F. Global Workspace Backup captures PDN rails, Vault decisions, CE Quiz, 3D Pre-Cap & Obsolescence Notes
      localStorage.setItem('dla_pdn_board_rails_v1', JSON.stringify([{ railName: 'VCC_3V3', railV: 3.3 }]));
      localStorage.setItem('dla_pdf_vault_adjudications_v1', JSON.stringify({ 'MIL-PRF-38535': 'waived' }));
      localStorage.setItem('dla_ce_quiz_v1', JSON.stringify({ xp: 1200, totalCorrect: 42 }));
      localStorage.setItem('dla_precap_3d_v1', JSON.stringify({ xp: 640, rank: 'Lead' }));
      let capturedBackup = null;
      const appStorage = window.MilSpecFinderStorage;
      const origDl = appStorage.downloadFile;
      appStorage.downloadFile = (fn, text) => { capturedBackup = JSON.parse(text); };
      document.getElementById('tab-links').click();
      await sleep(60);
      document.getElementById('exportWorkspaceBackup').click();
      appStorage.downloadFile = origDl;
      out.backupHasPdn = Boolean(capturedBackup && capturedBackup.pdnBoardRails && capturedBackup.pdnBoardRails[0]?.railName === 'VCC_3V3');
      out.backupHasVault = Boolean(capturedBackup && capturedBackup.vaultAdjudications?.['MIL-PRF-38535'] === 'waived');
      out.backupHasQuiz = Boolean(capturedBackup && capturedBackup.ceQuizState?.xp === 1200);
      out.backupHas3dPrecap = Boolean(capturedBackup && capturedBackup.precap3dState?.xp === 640);
      out.backupHasObsolescenceNotes = Boolean(capturedBackup && capturedBackup.obsolescenceNotes?.['303135-10K-T-T']?.refId === 'GIDEP-E2E-77');

      // H. Reorganized 6-item Dynamic Dropdown Navigation & Decluttered Home Search
      if (document.getElementById('appLayout').classList.contains('is-sidebar-collapsed')) {
        document.getElementById('toggleSidebar').click();
      }
      document.getElementById('tab-search').click();
      await sleep(60);
      const topNavEls = Array.from(document.querySelectorAll('.primary-tabs > .nav-top-item, .primary-tabs > .nav-dropdown > .nav-top-item'));
      out.navTopItemCount = topNavEls.length;
      out.navPanelsInitiallyHidden = Array.from(document.querySelectorAll('.nav-dropdown-panel')).every((p) => p.hidden);
      const topCoords = topNavEls.map((el) => Math.round(el.getBoundingClientRect().top));
      out.navSingleRowDesktop = topCoords.length === 6 && (Math.max(...topCoords) - Math.min(...topCoords)) <= 2;

      document.getElementById('navTriggerStandards').click();
      out.stdMenuOpened = !document.getElementById('navMenuStandards').hidden;
      document.getElementById('navTriggerTools').click();
      out.toolsMenuOpened = !document.getElementById('navMenuTools').hidden;
      out.stdMenuAutoClosed = document.getElementById('navMenuStandards').hidden;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      out.toolsMenuClosedOnEsc = document.getElementById('navMenuTools').hidden;

      document.getElementById('navTriggerTools').click();
      document.getElementById('tab-mlcc').click();
      await sleep(80);
      out.toolsTriggerGroupActive = document.getElementById('navTriggerTools').classList.contains('is-group-active');
      out.toolsActiveBadgeText = document.querySelector('#navTriggerTools .nav-group-active-badge')?.textContent || '';
      out.toolsClosedAfterPick = document.getElementById('navMenuTools').hidden;

      document.getElementById('navTriggerGuides').click();
      document.querySelector('[data-nav-guide-section="screeningGuidesSection"]').click();
      await sleep(80);
      out.guidesScreeningVisible = !document.getElementById('panel-guides').hidden && !document.getElementById('screeningGuidesSection').hidden;
      out.guidesActiveBadgeText = document.querySelector('#navTriggerGuides .nav-group-active-badge')?.textContent || '';

      document.getElementById('tab-search').click();
      const gsIn = document.getElementById('globalSearchInput');
      gsIn.value = '';
      gsIn.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(160);
      out.homeSuggestionsInitiallyShown = !document.getElementById('globalSearchSuggestions').hidden;
      document.querySelector('.global-search-chip').click();
      await sleep(160);
      out.homeSearchInputAfterChip = gsIn.value;
      out.homeCardsAfterChip = document.querySelectorAll('#globalSearchResults .global-search-card').length;
      out.homeSuggestionsHiddenAfterSearch = document.getElementById('globalSearchSuggestions').hidden;

      const gsSourceSel = document.getElementById('globalSourceFilter');
      gsSourceSel.value = 'Lessons Learned';
      gsSourceSel.dispatchEvent(new Event('change', { bubbles: true }));
      gsIn.value = 'MLCC flex cracking';
      gsIn.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(160);
      out.lessonsSearchCount = document.querySelectorAll('#globalSearchResults .global-search-card').length;
      out.lessonsSearchFirstHref = document.querySelector('#globalSearchResults .global-search-card a.global-search-open')?.getAttribute('href') || '';
      out.lessonsSearchChipText = document.querySelector('#globalSearchResults .global-search-card .global-source-chip')?.textContent || '';

      return out;
    })()`);

    assert.equal(v2Result.labsInitiallyHidden, true);
    assert.equal(v2Result.labsOpened, true);
    assert.equal(v2Result.labsLinkCount, 7);
    assert.equal(v2Result.labsClosedOnEsc, true);
    assert.match(v2Result.palWirebond, /3D Wire-Bond Inspection Lab/);
    assert.match(v2Result.palXray, /3D X-Ray Radiography Lab/);
    assert.match(v2Result.palCsam, /3D C-SAM Acoustic Microscopy/);
    assert.match(v2Result.palEcad, /ECAD Cross-Probe Studio/);
    assert.match(v2Result.palIpc6012, /IPC-6012 Class 3/);
    assert.match(v2Result.palThermal, /Thermal Resistance/);
    assert.match(v2Result.palDpa, /DPA Thinning Metallization/);
    assert.match(v2Result.palPull, /Bond-Pull/);
    assert.equal(v2Result.valReceived, '5962R0421501VXC\nCWR11MK105KBA');
    assert.equal(v2Result.activeBomSavedFromPedigree, 'pedigree');
    assert.equal(v2Result.activeBomSavedSource, 'bom-validator');
    assert.equal(v2Result.capReceived, '5962R0421501VXC\nCWR11MK105KBA');
    assert.equal(v2Result.bomValDraftBeforeReset, true);
    assert.equal(v2Result.bomValDraftAfterReset, null);
    assert.equal(v2Result.precapDraftBeforeReset, 'LOT-9988');
    assert.equal(v2Result.precapDraftAfterReset, null);
    assert.equal(v2Result.faDraftBeforeReset, 'NCR-2026-AUTOSAVE');
    assert.equal(v2Result.faDraftAfterReset, null);
    assert.equal(v2Result.mlccDraftBeforeReset, '1850');
    assert.equal(v2Result.mlccDraftAfterReset, null);
    assert.equal(v2Result.dossierCheckboxCount, 12);
    assert.equal(v2Result.hasNewDossierCheckboxes, true);
    assert.ok(v2Result.psdaRows >= 4);
    assert.equal(v2Result.psdaDraftSaved, true);
    assert.match(v2Result.psdaPdfFeedback, /Exported PDF/);
    assert.equal(v2Result.psdaDraftAfterReset, null);
    assert.ok(v2Result.radRows >= 5);
    assert.match(v2Result.radPdfFeedback, /Exported PDF/);
    assert.ok(v2Result.radTutRows >= 5);
    assert.equal(v2Result.screeningTablesStill3, 3);
    assert.ok(v2Result.upscreenRows > 5);
    assert.match(v2Result.upscreenCopyFeedback, /Copied SCD MD/);
    assert.match(v2Result.upscreenPdfFeedback, /Exported PDF/);
    assert.ok(v2Result.bomValSingleSourceBadges >= 1);
    assert.match(v2Result.bomValGidepBadgeText, /GIDEP-E2E-77/);
    assert.ok(v2Result.auditorSingleSourceBadges >= 1);
    assert.match(v2Result.auditorGidepBadgeText, /GIDEP-E2E-77/);
    assert.equal(v2Result.backupHasPdn, true);
    assert.equal(v2Result.backupHasVault, true);
    assert.equal(v2Result.backupHasQuiz, true);
    assert.equal(v2Result.backupHas3dPrecap, true);
    assert.equal(v2Result.backupHasObsolescenceNotes, true);
    assert.equal(v2Result.navTopItemCount, 6);
    assert.equal(v2Result.navPanelsInitiallyHidden, true);
    assert.equal(v2Result.navSingleRowDesktop, true);
    assert.equal(v2Result.stdMenuOpened, true);
    assert.equal(v2Result.toolsMenuOpened, true);
    assert.equal(v2Result.stdMenuAutoClosed, true);
    assert.equal(v2Result.toolsMenuClosedOnEsc, true);
    assert.equal(v2Result.toolsTriggerGroupActive, true);
    assert.equal(v2Result.toolsActiveBadgeText, 'MLCC Designer');
    assert.equal(v2Result.toolsClosedAfterPick, true);
    assert.equal(v2Result.guidesScreeningVisible, true);
    assert.equal(v2Result.guidesActiveBadgeText, 'Screening');
    assert.equal(v2Result.homeSuggestionsInitiallyShown, true);
    assert.equal(v2Result.homeSearchInputAfterChip, 'MIL-PRF-38535');
    assert.ok(v2Result.homeCardsAfterChip >= 1);
    assert.equal(v2Result.homeSuggestionsHiddenAfterSearch, true);
    assert.ok(v2Result.lessonsSearchCount >= 1);
    assert.equal(v2Result.lessonsSearchChipText, 'Lessons Learned');
    assert.match(v2Result.lessonsSearchFirstHref, /lessons-learned\.html\?lesson=/);
    assert.deepEqual(runtimeErrors, [], `Unexpected browser errors after v2 assertions: ${runtimeErrors.join('; ')}`);
  } finally {
    if (session) await session.close();
    server.close();
  }
});
