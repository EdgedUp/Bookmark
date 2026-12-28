'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { findChromeBinary, startStaticServer, launchCdpSession } = require('./helpers/chrome-cdp');

const rootDir = path.resolve(__dirname, '..');
const chromeBin = findChromeBinary();

test('Headless Chrome E2E: navigation menus, Active BOM handoff, PSDA, Radiation, Upscreening, QPL/GIDEP & Lessons Search', {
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

    // Verify Section 3, 4, 5 & Navigation Reorganization integrations live in headless Chrome
    await session.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false
    });
    const v2Result = await evalJs(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const waitForEl = async (sel, timeoutMs = 15000) => {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
          const el = document.querySelector(sel);
          if (el) return el;
          await sleep(25);
        }
        return null;
      };
      const waitForDraft = async (read, timeoutMs = 15000) => {
        const deadline = Date.now() + timeoutMs;
        let value = read();
        while (!value && Date.now() < deadline) { await sleep(25); value = read(); }
        return value;
      };
      const out = {};

      // A. Topbar "Labs & Apps ▾" dropdown menu & Esc close
      const labsBtn = await waitForEl('#labsMenuBtn', 30000);
      const labsMenu = document.getElementById('labsMenuDropdown');
      out.labsInitiallyHidden = Boolean(labsMenu && labsMenu.hidden);
      labsBtn.click();
      out.labsOpened = Boolean(labsMenu && !labsMenu.hidden);
      out.labsLinkCount = labsMenu ? labsMenu.querySelectorAll('a.labs-menu-item').length : 0;
      out.labsHrefs = labsMenu ? Array.from(labsMenu.querySelectorAll('a.labs-menu-item'), (link) => link.getAttribute('href')) : [];
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      out.labsClosedOnEsc = Boolean(labsMenu && labsMenu.hidden);

      // B. Complete Ctrl+K command palette coverage
      const paletteBtn = await waitForEl('#openCommandPalette', 30000);
      const paletteInput = await waitForEl('#commandPaletteInput', 10000);
      const paletteResults = await waitForEl('#commandPaletteResults', 10000);
      paletteBtn.click();
      await sleep(30);
      async function searchPalette(q) {
        paletteInput.value = q;
        paletteInput.dispatchEvent(new Event('input', { bubbles: true }));
        return await waitForDraft(() => (paletteResults.textContent || '').trim() ? paletteResults.textContent : '');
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
      out.valReceived = await waitForDraft(() => {
        document.getElementById('bomSendToValidatorBtn')?.click();
        return (document.getElementById('bomValInput') || {}).value || '';
      });
      out.activeBomSavedFromPedigree = (JSON.parse(localStorage.getItem('dla-milspec-active-bom-v1') || '{}')).source || '';
      out.capReceived = await waitForDraft(() => {
        document.getElementById('bomValSendCapBomBtn')?.click();
        return (document.getElementById('capmBomInput') || {}).value || '';
      });
      out.activeBomSavedSource = (JSON.parse(localStorage.getItem('dla-milspec-active-bom-v1') || '{}')).source || '';

      // D. Stateful workbenches auto-save + Reset Draft
      document.getElementById('tab-bomval').click();
      await sleep(80);
      out.bomValDraftBeforeReset = Boolean(localStorage.getItem('dla_bomval_draft_v1'));
      document.getElementById('bomValResetDraftBtn').click();
      await sleep(40);
      out.bomValDraftAfterReset = localStorage.getItem('dla_bomval_draft_v1');

      document.getElementById('tab-precap').click();
      await sleep(100);
      const lotIn = await waitForEl('#precapLotInput', 4000);
      // Tab module lazy-loads; re-dispatch until its input handler is live.
      out.precapDraftBeforeReset = await waitForDraft(() => {
        const el = document.getElementById('precapLotInput'); if (el && el.value !== 'LOT-9988') el.value = 'LOT-9988';
        if (el) el.dispatchEvent(new Event('input', { bubbles: true }));
        const v = (JSON.parse(localStorage.getItem('dla_precap_draft_v1') || '{}')).lotId || ''; return v === 'LOT-9988' ? v : '';
      });
      document.getElementById('precapResetBtn').click();
      await sleep(40);
      out.precapDraftAfterReset = localStorage.getItem('dla_precap_draft_v1');

      document.getElementById('tab-fa').click();
      await sleep(120);
      const ncrIn = document.getElementById('faSubtabBar')?.parentElement?.querySelector('[data-fa-subtab="mrb"]');
      if (ncrIn) ncrIn.click();
      await sleep(40);
      const faNcr = await waitForEl('#faNcrInput', 4000);
      out.faDraftBeforeReset = await waitForDraft(() => {
        const el = document.getElementById('faNcrInput'); if (el && el.value !== 'NCR-2026-AUTOSAVE') el.value = 'NCR-2026-AUTOSAVE';
        if (el) el.dispatchEvent(new Event('input', { bubbles: true }));
        const v = (JSON.parse(localStorage.getItem('dla_fa_workbench_draft_v1') || '{}')).mrb?.ncrId || '';
        return v === 'NCR-2026-AUTOSAVE' ? v : '';
      });
      document.getElementById('faResetDraftBtn').click();
      await sleep(40);
      out.faDraftAfterReset = localStorage.getItem('dla_fa_workbench_draft_v1');

      document.getElementById('tab-mlcc').click();
      await sleep(100);
      const kIn = await waitForEl('#mlccK', 4000);
      out.mlccDraftBeforeReset = await waitForDraft(() => {
        const el = document.getElementById('mlccK'); if (el && el.value !== '1850') el.value = '1850';
        if (el) el.dispatchEvent(new Event('input', { bubbles: true }));
        const v = (JSON.parse(localStorage.getItem('dla_mlcc_draft_v1') || '{}')).fields?.mlccK || '';
        return v === '1850' ? v : '';
      });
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
    assert.equal(v2Result.labsLinkCount, 9);
    assert.deepEqual(v2Result.labsHrefs, [
      './precap-3d-sim.html',
      './wirebond-3d-lab.html',
      './xray-3d-lab.html',
      './csam-3d-lab.html',
      './current-density-3d-lab.html',
      './pcb-3d-viewer/index.html',
      './ce-quiz.html',
      './ecad-cross-probe/index.html',
      './lessons-learned.html'
    ]);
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
    assert.deepEqual(runtimeErrors, [], `Unexpected browser errors after workflow assertions: ${runtimeErrors.join('; ')}`);
  } finally {
    if (session) await session.close();
    server.close();
  }
});
