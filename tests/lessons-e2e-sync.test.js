'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { findChromeBinary, startStaticServer, launchCdpSession } = require('./helpers/chrome-cdp');

const rootDir = path.resolve(__dirname, '..');
const chromeBin = findChromeBinary();


test('Headless Chrome E2E #8: OPFS folder rescan detects only new files, retains metadata across redundant re-upload, recovers deleted lessons, and exports/restores Backup JSON & JS', {
  skip: !chromeBin && 'No Chrome/Chromium binary available'
}, async () => {
  const { server, port } = await startStaticServer(rootDir, { defaultFile: 'lessons-learned.html' });
  let session = null;
  try {
    session = await launchCdpSession({
      chromeBin,
      url: `http://127.0.0.1:${port}/lessons-learned.html`,
      readySelector: '#llCardsGrid .ll-card',
      viewport: { width: 1366, height: 900 }
    });
    const { evalJs, send, waitFor, runtimeErrors } = session;

    const part1 = await evalJs(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      window.confirm = () => true;
      window.alert = () => {};
      window.__capturedBlobs = [];
      const origCreateUrl = URL.createObjectURL.bind(URL);
      URL.createObjectURL = (blob) => {
        if (blob) window.__capturedBlobs.push(blob);
        return origCreateUrl(blob);
      };

      const makePdfBytes = (label) => {
        const body = '%PDF-1.4\\n1 0 obj\\n<<>>\\nstream\\nBT /F1 12 Tf 72 720 Td (' + label + ') Tj ET\\nendstream\\nendobj\\n%%EOF\\n';
        return new TextEncoder().encode(body);
      };

      // Prepare an OPFS directory to simulate a saved network share folder handle
      const opfsRoot = await navigator.storage.getDirectory();
      try { await opfsRoot.removeEntry('Flight_Decks_Share', { recursive: true }); } catch {}
      const opfsDir = await opfsRoot.getDirectoryHandle('Flight_Decks_Share', { create: true });

      const writeOpfsFile = async (dir, name, bytes) => {
        const fh = await dir.getFileHandle(name, { create: true });
        const wr = await fh.createWritable();
        await wr.write(bytes);
        await wr.close();
      };

      await writeOpfsFile(opfsDir, 'Alpha_Thermal_Lesson.pdf', makePdfBytes('Alpha Thermal Rev1 Baseline'));
      window.showDirectoryPicker = async () => opfsDir;

      // 1. Open Upload Studio, configure folder/server location & link OPFS folder
      document.getElementById('llUploadFilesBtn').click();
      await sleep(80);
      const locIn = document.getElementById('llStageUncBaseInput');
      locIn.value = '\\\\\\\\eng-srv\\\\Flight_Decks\\\\2026';
      document.getElementById('llStageSaveLocBtn').click();
      await sleep(40);

      document.getElementById('llStageLinkFolderBtn').click();
      await sleep(280);

      const folderStatusAfterLink = document.getElementById('llStageFolderStatus')?.textContent || '';
      const stagedAfterLink = document.getElementById('llStageFilesList')?.textContent || '';

      // Apply curated metadata & commit Alpha_Thermal_Lesson.pdf
      const stageReply = document.getElementById('llStageReplyInput');
      stageReply.value = JSON.stringify([
        {
          id: 'L001',
          filename: 'Alpha_Thermal_Lesson.pdf',
          title: 'Alpha Thermal Derating Guide',
          category: 'Design',
          key_takeaway: 'Keep FET junction below 110C under worst-case orbit.',
          tags: ['thermal', 'derating', 'mosfet']
        }
      ]);
      document.getElementById('llStageApplyReplyBtn').click();
      await sleep(80);
      document.getElementById('llStageCommitBtn').click();
      await sleep(220);

      // 2. Add a second file into OPFS folder and click Rescan for New Files
      await writeOpfsFile(opfsDir, 'Beta_Wirebond_Lesson.pdf', makePdfBytes('Beta Wirebond Pull Floor'));
      document.getElementById('llUploadFilesBtn').click();
      await sleep(80);
      const newOnlyCheck = document.getElementById('llStageNewOnlyCheck');
      newOnlyCheck.checked = true;
      newOnlyCheck.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(20);

      document.getElementById('llStageRescanFolderBtn').click();
      await sleep(280);

      const folderStatusAfterRescan = document.getElementById('llStageFolderStatus')?.textContent || '';
      const stagedAfterRescan = document.getElementById('llStageFilesList')?.textContent || '';

      // Reset Upload Studio queue and test redundant re-upload of modified-bytes Alpha_Thermal_Lesson.pdf
      newOnlyCheck.checked = false;
      newOnlyCheck.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(20);

      const stageIn = document.getElementById('llStageFilesInput');
      const dtRedundant = new DataTransfer();
      dtRedundant.items.add(new File(
        [makePdfBytes('Alpha Thermal Rev2 Modified Bytes Extra Content')],
        'Alpha_Thermal_Lesson.pdf',
        { type: 'application/pdf', lastModified: Date.now() + 5000 }
      ));
      stageIn.files = dtRedundant.files;
      stageIn.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(260);

      const retainedBadgeCount = document.querySelectorAll('#llStageFilesList .ll-meta-retained-badge').length;
      const stagedRetainedText = document.getElementById('llStageFilesList')?.textContent || '';

      document.getElementById('llStageCommitBtn').click();
      await sleep(220);

      const alphaCardsCount = Array.from(document.querySelectorAll('#llCardsGrid .ll-card'))
        .filter((el) => (el.textContent || '').indexOf('Alpha Thermal Derating Guide') !== -1).length;
      const alphaCardEl = Array.from(document.querySelectorAll('#llCardsGrid .ll-card'))
        .find((el) => (el.textContent || '').indexOf('Alpha Thermal Derating Guide') !== -1);
      const alphaCardText = alphaCardEl?.textContent || '';
      const alphaHash = alphaCardEl?.getAttribute('data-file-hash') || '';

      // 3. Export Full Backup JSON & Portable lessons_catalog.js
      document.getElementById('llOpenBackupModalBtn').click();
      await sleep(60);

      const blobsBeforeJson = window.__capturedBlobs.length;
      document.getElementById('llBackupExportJsonBtn').click();
      await sleep(90);
      const jsonBlob = window.__capturedBlobs.slice(blobsBeforeJson).find((b) => b.type && b.type.indexOf('json') !== -1) || null;
      const backupJsonText = jsonBlob ? await jsonBlob.text() : '';

      const blobsBeforeJs = window.__capturedBlobs.length;
      document.getElementById('llBackupExportJsBtn').click();
      await sleep(90);
      const jsBlob = window.__capturedBlobs.slice(blobsBeforeJs).find((b) => b.type && (b.type.indexOf('javascript') !== -1 || b.type.indexOf('text') !== -1)) || null;
      const backupJsText = jsBlob ? await jsBlob.text() : '';

      document.getElementById('llDoneBackupBtn').click();
      await sleep(40);

      // 4. Delete Alpha Thermal Derating Guide and verify before reload
      const delBtn = alphaCardEl?.querySelector('.ll-delete-btn');
      delBtn?.click();
      await sleep(50);
      document.getElementById('llConfirmDeleteBtn').click();
      await sleep(180);

      const presentRightAfterDelete = document.querySelectorAll('.ll-card[data-file-hash="' + alphaHash + '"]').length;

      return {
        folderStatusAfterLink,
        stagedAfterLink,
        folderStatusAfterRescan,
        stagedAfterRescan,
        retainedBadgeCount,
        stagedRetainedText,
        alphaCardsCount,
        alphaCardText,
        backupJsonText,
        backupJsText,
        presentRightAfterDelete
      };
    })()`);

    assert.match(part1.folderStatusAfterLink, /eng-srv|Flight_Decks_Share/i);
    assert.match(part1.stagedAfterLink, /Alpha_Thermal_Lesson\.pdf/);
    assert.match(part1.stagedAfterRescan, /Beta_Wirebond_Lesson\.pdf/);
    assert.doesNotMatch(part1.stagedAfterRescan, /Alpha_Thermal_Lesson\.pdf/);
    assert.ok(part1.retainedBadgeCount >= 1);
    assert.match(part1.stagedRetainedText, /Metadata Retained|Restored from Vault/);
    assert.match(part1.stagedRetainedText, /Metadata Ready: Alpha Thermal Derating Guide/);
    assert.equal(part1.alphaCardsCount, 1);
    assert.match(part1.alphaCardText, /Keep FET junction below 110C under worst-case orbit\./);
    assert.match(part1.alphaCardText, /Verified/);
    assert.ok(part1.backupJsonText.includes('Alpha Thermal Derating Guide'));
    assert.match(part1.backupJsText, /window\.LESSONS_CATALOG\s*=/);
    assert.ok(part1.backupJsText.includes('Alpha Thermal Derating Guide'));
    assert.equal(part1.presentRightAfterDelete, 0);

    // Reload page and confirm deletion persisted, then recover via Deleted Recovery Archive
    await evalJs('window.__llReloadCheckpoint = true');
    await send('Page.reload', { ignoreCache: false });
    await waitFor(`!window.__llReloadCheckpoint && document.readyState === 'complete' && document.getElementById('llCountAll') !== null`);

    const part2 = await evalJs(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      window.confirm = () => true;
      window.alert = () => {};

      const alphaPresentAfterReloadBeforeRecover = (document.getElementById('llCardsGrid')?.textContent || '')
        .indexOf('Alpha Thermal Derating Guide') !== -1;

      // Open Backup & Recovery modal and recover deleted lesson from Deleted Recovery list
      document.getElementById('llOpenBackupModalBtn').click();
      await sleep(80);
      const deletedListText = document.getElementById('llDeletedRecoveryList')?.textContent || '';
      const restoreBtn = Array.from(document.querySelectorAll('#llDeletedRecoveryList button'))
        .find((b) => (b.closest('.ll-deleted-row')?.textContent || '').indexOf('Alpha Thermal Derating Guide') !== -1)
        || document.querySelector('#llDeletedRecoveryList button');
      restoreBtn?.click();
      await sleep(200);
      document.getElementById('llDoneBackupBtn').click();
      await sleep(60);

      const gridAfterDeletedRecover = document.getElementById('llCardsGrid')?.textContent || '';

      // 5. Clear local overlay drafts via Settings confirmation modal, verify Vault preserved, then restore from Backup JSON file
      document.getElementById('llSettingsBtn').click();
      await sleep(50);
      document.getElementById('llClearLocalOverlayBtn').click();
      await sleep(60);
      const clearConfirmModalOpen = !document.getElementById('llClearConfirmModal').hidden;
      document.getElementById('llConfirmClearOverlayBtn').click();
      await sleep(240);
      const vaultCountAfterClearDrafts = Object.keys(JSON.parse(localStorage.getItem('dla_lessons_metadata_vault_v1') || '{}')).length;

      const gridAfterClearOverlay = document.getElementById('llCardsGrid')?.textContent || '';

      document.getElementById('llOpenBackupModalBtn').click();
      await sleep(60);
      const modeSel = document.getElementById('llBackupRestoreModeSelect');
      if (modeSel) {
        modeSel.value = 'merge_preserve';
        modeSel.dispatchEvent(new Event('change', { bubbles: true }));
      }
      const backupFileIn = document.getElementById('llBackupFileInput');
      const dtBackup = new DataTransfer();
      dtBackup.items.add(new File([${JSON.stringify(part1.backupJsonText)}], 'lessons_backup.json', { type: 'application/json' }));
      backupFileIn.files = dtBackup.files;
      backupFileIn.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(260);

      const backupRestoreStatus = document.getElementById('llBackupStatus')?.textContent || '';
      document.getElementById('llDoneBackupBtn').click();
      await sleep(60);

      const gridAfterBackupRestore = document.getElementById('llCardsGrid')?.textContent || '';

      return {
        alphaPresentAfterReloadBeforeRecover,
        deletedListText,
        gridAfterDeletedRecover,
        clearConfirmModalOpen,
        vaultCountAfterClearDrafts,
        gridAfterClearOverlay,
        backupRestoreStatus,
        gridAfterBackupRestore
      };
    })()`);

    assert.equal(part2.alphaPresentAfterReloadBeforeRecover, false);
    assert.match(part2.deletedListText, /Alpha Thermal Derating Guide/);
    assert.match(part2.gridAfterDeletedRecover, /Alpha Thermal Derating Guide/);
    assert.match(part2.gridAfterDeletedRecover, /Keep FET junction below 110C under worst-case orbit\./);
    assert.equal(part2.clearConfirmModalOpen, true);
    assert.ok(part2.vaultCountAfterClearDrafts >= 1);
    assert.ok(!part2.gridAfterClearOverlay.includes('Alpha Thermal Derating Guide'));
    assert.match(part2.backupRestoreStatus, /restored|merged|imported/i);
    assert.match(part2.gridAfterBackupRestore, /Alpha Thermal Derating Guide/);
    assert.match(part2.gridAfterBackupRestore, /Keep FET junction below 110C under worst-case orbit\./);
    assert.deepEqual(runtimeErrors, [], `Unexpected browser errors: ${runtimeErrors.join('; ')}`);
  } finally {
    if (session) await session.close();
    server.close();
  }
});

test('Headless Chrome E2E #9: Live Scan Status Popup reports blocked picker fallback, fault-tolerant folder crawl, ledger filtering & zero full-file hashing', {
  skip: !chromeBin && 'No Chrome/Chromium binary available'
}, async () => {
  const { server, port } = await startStaticServer(rootDir, { defaultFile: 'lessons-learned.html' });
  let session = null;
  try {
    session = await launchCdpSession({
      chromeBin,
      url: `http://127.0.0.1:${port}/lessons-learned.html`,
      readySelector: '#llCardsGrid .ll-card',
      viewport: { width: 1366, height: 900 }
    });
    const { evalJs, runtimeErrors } = session;

    const out = await evalJs(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      window.__byteReadAttempts = [];

      // Open Upload Studio and configure folder path
      document.getElementById('llUploadFilesBtn').click();
      await sleep(60);
      const locIn = document.getElementById('llStageUncBaseInput');
      locIn.value = '\\\\\\\\eng-share\\\\Reliability\\\\Decks';
      document.getElementById('llStageSaveLocBtn').click();
      await sleep(30);

      // 1. Trigger SecurityError (blocked drive root) -> must open Live Scan Status Popup with Compatibility Fallback
      window.showDirectoryPicker = async () => {
        throw new DOMException("Can't open this folder because it contains system files.", 'SecurityError');
      };
      document.getElementById('llStageLinkFolderBtn').click();
      await sleep(80);

      const fallbackModalOpen = !document.getElementById('llScanStatusModal')?.hidden;
      const fallbackBoxVisible = !document.getElementById('llScanFallbackBox')?.hidden;
      const fallbackReason = document.getElementById('llScanFallbackReason')?.textContent || '';
      const hasCompatFallbackBtn = Boolean(document.getElementById('llScanFallbackCompatBtn'));

      document.getElementById('llCloseScanStatusBtn').click();
      await sleep(30);

      // 2. Build mocked corporate share tree:
      //    - Existing verified catalog file (arrayBuffer/slice poisoned to throw if read!)
      //    - Brand new 15 MB presentation file (arrayBuffer/slice poisoned to throw if read!)
      //    - Locked subfolder whose values() throws NotAllowedError (must be skipped gracefully)
      const verRec = Object.values(window.LESSONS_CATALOG.records || {}).find((r) => r && r.status === 'verified');
      const relParts = String((verRec && verRec.relative_path) || (verRec && verRec.filename) || 'Existing.pptx').split('/').filter(Boolean);

      function makePoisonFile(name, size, lastModified) {
        return {
          name,
          size,
          lastModified,
          arrayBuffer() {
            window.__byteReadAttempts.push(name + ':arrayBuffer');
            throw new Error('FORBIDDEN_BYTE_READ:' + name);
          },
          slice() {
            window.__byteReadAttempts.push(name + ':slice');
            throw new Error('FORBIDDEN_SLICE_READ:' + name);
          }
        };
      }

      function makeFileEntry(name, fileObj) {
        return {
          kind: 'file',
          name,
          async getFile() {
            return fileObj;
          }
        };
      }

      const existingEntry = makeFileEntry(
        relParts[relParts.length - 1],
        makePoisonFile(relParts[relParts.length - 1], 4200000, Date.UTC(2026, 6, 1))
      );

      // Nest existing file to match verRec.relative_path exactly if inside subfolder(s)
      let nestedNode = existingEntry;
      for (let i = relParts.length - 2; i >= 0; i -= 1) {
        const childNode = nestedNode;
        const dirName = relParts[i];
        nestedNode = {
          kind: 'directory',
          name: dirName,
          async *values() {
            yield childNode;
          }
        };
      }

      const newBigEntry = makeFileEntry(
        'New_Large_Flight_Review.pptx',
        makePoisonFile('New_Large_Flight_Review.pptx', 15000000, Date.UTC(2026, 11, 10))
      );

      const lockedDirEntry = {
        kind: 'directory',
        name: 'Locked_IT_Restricted_Share',
        values() {
          throw new DOMException('Corporate ACL denied subfolder read', 'NotAllowedError');
        }
      };

      const corpShareRoot = {
        kind: 'directory',
        name: 'Reliability_Share',
        async *values() {
          yield nestedNode;
          yield lockedDirEntry;
          yield newBigEntry;
        }
      };

      window.showDirectoryPicker = async () => corpShareRoot;
      const newOnlyCheck = document.getElementById('llStageNewOnlyCheck');
      if (newOnlyCheck) newOnlyCheck.checked = true;
      document.getElementById('llStageLinkFolderBtn').click();
      await sleep(280);

      const scanModalOpen = !document.getElementById('llScanStatusModal')?.hidden;
      const scanFallbackHiddenAfterSuccess = Boolean(document.getElementById('llScanFallbackBox')?.hidden);
      const phaseHeading = document.getElementById('llScanPhaseHeading')?.textContent || '';
      const statVerified = document.getElementById('llScanStatVerified')?.textContent || '';
      const statNew = document.getElementById('llScanStatNew')?.textContent || '';
      const statIssues = document.getElementById('llScanStatIssues')?.textContent || '';
      const logAllText = document.getElementById('llScanStatusLog')?.textContent || '';

      // Test ledger filter buttons
      document.querySelector('#llScanLogFilters [data-scan-filter="new"]').click();
      await sleep(20);
      const logNewOnlyText = document.getElementById('llScanStatusLog')?.textContent || '';

      document.querySelector('#llScanLogFilters [data-scan-filter="accounted"]').click();
      await sleep(20);
      const logAccountedText = document.getElementById('llScanStatusLog')?.textContent || '';

      document.querySelector('#llScanLogFilters [data-scan-filter="issues"]').click();
      await sleep(20);
      const logIssuesText = document.getElementById('llScanStatusLog')?.textContent || '';

      document.querySelector('#llScanLogFilters [data-scan-filter="all"]').click();
      await sleep(20);

      // Close via Done, verify Upload Studio staged list & View Last Scan Report button
      document.getElementById('llScanDoneBtn').click();
      await sleep(30);
      const closedAfterDone = Boolean(document.getElementById('llScanStatusModal')?.hidden);
      const stagedSummary = document.getElementById('llStageQueueSummary')?.textContent || '';
      const stagedListText = document.getElementById('llStageFilesList')?.textContent || '';
      const viewReportBtnVisible = !document.getElementById('llOpenLastScanStatusBtn')?.hidden;

      // Reopen last scan report cleanly
      document.getElementById('llOpenLastScanStatusBtn').click();
      await sleep(30);
      const reopenedModalOpen = !document.getElementById('llScanStatusModal')?.hidden;
      const reopenedStatNew = document.getElementById('llScanStatNew')?.textContent || '';

      return {
        existingFilename: relParts[relParts.length - 1],
        byteReadAttempts: window.__byteReadAttempts,
        fallbackModalOpen,
        fallbackBoxVisible,
        fallbackReason,
        hasCompatFallbackBtn,
        scanModalOpen,
        scanFallbackHiddenAfterSuccess,
        phaseHeading,
        statVerified,
        statNew,
        statIssues,
        logAllText,
        logNewOnlyText,
        logAccountedText,
        logIssuesText,
        closedAfterDone,
        stagedSummary,
        stagedListText,
        viewReportBtnVisible,
        reopenedModalOpen,
        reopenedStatNew
      };
    })()`);

    assert.deepEqual(out.byteReadAttempts, []);
    assert.equal(out.fallbackModalOpen, true);
    assert.equal(out.fallbackBoxVisible, true);
    assert.match(out.fallbackReason, /system files/i);
    assert.equal(out.hasCompatFallbackBtn, true);

    assert.equal(out.scanModalOpen, true);
    assert.equal(out.scanFallbackHiddenAfterSuccess, true);
    assert.match(out.phaseHeading, /Complete|Rescan/);
    assert.equal(out.statVerified, '1');
    assert.equal(out.statNew, '1');
    assert.equal(out.statIssues, '1');
    assert.match(out.logAllText, new RegExp(out.existingFilename.replace(/\./g, '\\.')));
    assert.match(out.logAllText, /New_Large_Flight_Review\.pptx/);
    assert.match(out.logAllText, /Locked_IT_Restricted_Share/);

    assert.match(out.logNewOnlyText, /New_Large_Flight_Review\.pptx/);
    assert.doesNotMatch(out.logNewOnlyText, /Locked_IT_Restricted_Share/);
    assert.match(out.logAccountedText, new RegExp(out.existingFilename.replace(/\./g, '\\.')));
    assert.doesNotMatch(out.logAccountedText, /New_Large_Flight_Review\.pptx/);
    assert.match(out.logIssuesText, /Locked_IT_Restricted_Share/);
    assert.doesNotMatch(out.logIssuesText, /New_Large_Flight_Review\.pptx/);

    assert.equal(out.closedAfterDone, true);
    assert.match(out.stagedSummary, /1 file staged/);
    assert.match(out.stagedListText, /New_Large_Flight_Review\.pptx/);
    assert.match(out.stagedListText, /Fast-indexed/);
    assert.doesNotMatch(out.stagedListText, new RegExp(out.existingFilename.replace(/\./g, '\\.')));
    assert.equal(out.viewReportBtnVisible, true);
    assert.equal(out.reopenedModalOpen, true);
    assert.equal(out.reopenedStatNew, '1');
    assert.deepEqual(runtimeErrors, [], `Unexpected browser errors: ${runtimeErrors.join('; ')}`);
  } finally {
    if (session) await session.close();
    server.close();
  }
});

test('Headless Chrome E2E #10: Auto-deduplication, immediate manual scan modal, zero-duplicate folder re-uploads, single-window PDF open & manual fallback switch', {
  skip: !chromeBin && 'No Chrome/Chromium binary available'
}, async () => {
  const { server, port } = await startStaticServer(rootDir, { defaultFile: 'lessons-learned.html' });
  let session = null;
  try {
    session = await launchCdpSession({
      chromeBin,
      url: `http://127.0.0.1:${port}/lessons-learned.html`,
      readySelector: '#llCardsGrid .ll-card',
      viewport: { width: 1366, height: 900 }
    });
    const { evalJs, send, waitFor, runtimeErrors } = session;

    // Seed pre-existing duplicate overlay entries with same relative_path before reload
    await evalJs(`(() => {
      const h1 = '1'.repeat(64);
      const h2 = '2'.repeat(64);
      localStorage.setItem('dla_lessons_local_overlay_v1', JSON.stringify({
        [h1]: {
          file_hash: h1,
          filename: 'Legacy_Dup_Test.pptx',
          relative_path: 'Subfolders/Legacy_Dup_Test.pptx',
          unc_path: '\\\\\\\\eng-share\\\\Presentations\\\\Subfolders\\\\Legacy_Dup_Test.pptx',
          file_type: 'pptx',
          modified_date: '2025-01-01T00:00:00Z',
          status: 'needs_metadata',
          extracted_text: [{ slide_or_page: 1, text: 'Fallback unverified slide copy' }]
        },
        [h2]: {
          file_hash: h2,
          filename: 'Legacy_Dup_Test.pptx',
          relative_path: 'Subfolders\\\\Legacy_Dup_Test.pptx',
          unc_path: '\\\\\\\\eng-share\\\\Presentations\\\\Subfolders\\\\Legacy_Dup_Test.pptx',
          file_type: 'pptx',
          modified_date: '2025-02-01T00:00:00Z',
          title: 'Legacy Dedup Keeper Title',
          category: 'Reliability',
          key_takeaway: 'Retain verified duplicate metadata cleanly on startup.',
          status: 'verified'
        }
      }));
      window.__llReloadDedup = true;
    })()`);

    await send('Page.reload', { ignoreCache: false });
    await waitFor(`!window.__llReloadDedup && document.readyState === 'complete' && document.querySelectorAll('#llCardsGrid .ll-card').length > 0`);

    const part1 = await evalJs(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const allCardsAfterReload = Array.from(document.querySelectorAll('#llCardsGrid .ll-card'));
      const legacyDupMatches = allCardsAfterReload.filter((c) => /Legacy Dedup Keeper Title|Legacy_Dup_Test/i.test(c.textContent || ''));
      const cleanedOverlay = JSON.parse(localStorage.getItem('dla_lessons_local_overlay_v1') || '{}');
      const cleanedOverlayCount = Object.values(cleanedOverlay).filter((r) => r && /Legacy_Dup_Test/i.test(r.filename || '')).length;
      const baseCardCount = allCardsAfterReload.length;

      // Helper to fabricate files with simulated webkitRelativePath for folder upload
      function makeFolderFile(contentStr, name, relWithRoot, mime, mtime) {
        const bytes = new TextEncoder().encode(contentStr);
        const f = new File([bytes], name, { type: mime, lastModified: mtime });
        Object.defineProperty(f, 'webkitRelativePath', { value: relWithRoot, configurable: true });
        return f;
      }

      // Open Upload Studio and click Pick Folder -> #llScanStatusModal must appear immediately BEFORE change fires
      document.getElementById('llUploadFilesBtn').click();
      await sleep(40);
      const stageFolderIn = document.getElementById('llStageFolderInput');
      let folderInputClickCount = 0;
      stageFolderIn.click = () => { folderInputClickCount += 1; };

      document.getElementById('llStagePickFolderBtn').click();
      await sleep(20);
      const modalImmediateOpen = !document.getElementById('llScanStatusModal')?.hidden;
      const immediateHeading = document.getElementById('llScanPhaseHeading')?.textContent || '';
      const immediateCancelLabel = document.getElementById('llScanCancelBtn')?.textContent || '';

      // Deliver initial folder batch containing 1 already-cataloged file (new timestamp) + 2 genuinely new files
      const dtFolder1 = new DataTransfer();
      dtFolder1.items.add(makeFolderFile('Dup copy bytes', 'Legacy_Dup_Test.pptx', 'ShareRoot/Subfolders/Legacy_Dup_Test.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 1760000111000));
      dtFolder1.items.add(makeFolderFile('%PDF-1.4\\n%Thermal brief rev A\\n%%EOF\\n', 'RevA_Thermal_Brief.pdf', 'ShareRoot/2026/Thermal/RevA_Thermal_Brief.pdf', 'application/pdf', 1760000222000));
      dtFolder1.items.add(makeFolderFile('PK\\x03\\x04mockpptx', 'Gold_Ball_Audit.pptx', 'ShareRoot/2026/Wirebond/Gold_Ball_Audit.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 1760000333000));
      stageFolderIn.files = dtFolder1.files;
      stageFolderIn.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(200);

      const scanStatNew1 = document.getElementById('llScanStatNew')?.textContent || '';
      const scanStatVerified1 = document.getElementById('llScanStatVerified')?.textContent || '';
      document.getElementById('llScanDoneBtn').click();
      await sleep(30);

      const stagedAfterFirstFolder = document.querySelectorAll('#llStageFilesList .ll-stage-file-row').length;
      const stagedText1 = document.getElementById('llStageFilesList')?.textContent || '';

      // Commit the 2 staged files to catalog
      const verOnlyChk = document.getElementById('llStageVerifiedOnlyCheck');
      if (verOnlyChk) verOnlyChk.checked = false;
      document.getElementById('llStageCommitBtn').click();
      await sleep(200);

      const cardsAfterCommit = document.querySelectorAll('#llCardsGrid .ll-card').length;

      // Re-upload the EXACT SAME folder manually via Pick Folder -> 0 duplicates, 0 newly staged
      document.getElementById('llUploadFilesBtn').click();
      await sleep(40);
      document.getElementById('llStagePickFolderBtn').click();
      await sleep(20);

      const dtFolderRepeat = new DataTransfer();
      dtFolderRepeat.items.add(makeFolderFile('Dup copy bytes', 'Legacy_Dup_Test.pptx', 'ShareRoot/Subfolders/Legacy_Dup_Test.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 1760000999000));
      dtFolderRepeat.items.add(makeFolderFile('%PDF-1.4\\n%Thermal brief rev A\\n%%EOF\\n', 'RevA_Thermal_Brief.pdf', 'ShareRoot/2026/Thermal/RevA_Thermal_Brief.pdf', 'application/pdf', 1760000888000));
      dtFolderRepeat.items.add(makeFolderFile('PK\\x03\\x04mockpptx', 'Gold_Ball_Audit.pptx', 'ShareRoot/2026/Wirebond/Gold_Ball_Audit.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 1760000777000));
      stageFolderIn.files = dtFolderRepeat.files;
      stageFolderIn.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(200);

      const repeatStatNew = document.getElementById('llScanStatNew')?.textContent || '';
      const repeatStatVerified = document.getElementById('llScanStatVerified')?.textContent || '';
      const repeatStatTracked = document.getElementById('llScanStatTrackedNeeds')?.textContent || '';
      const catalogPillBtn = document.querySelector('#llScanLogFilters [data-scan-filter="catalog"]');
      const catalogPillLabel = catalogPillBtn?.textContent || '';
      catalogPillBtn?.click();
      await sleep(40);
      const catalogTabText = document.getElementById('llScanStatusLog')?.textContent || '';

      document.getElementById('llScanDoneBtn').click();
      await sleep(30);
      document.getElementById('llCloseUploadStageBtn').click();
      await sleep(30);

      const cardsAfterRepeatFolder = document.querySelectorAll('#llCardsGrid .ll-card').length;
      const stagedAfterRepeatFolder = document.querySelectorAll('#llStageFilesList .ll-stage-file-row').length;

      // Re-upload same folder + 1 new PDF via Browse Drive / Share compat input -> +1 card only
      const compatIn = document.getElementById('llFallbackDirInput');
      const dtCompat = new DataTransfer();
      dtCompat.items.add(makeFolderFile('%PDF-1.4\\n%Thermal brief rev A\\n%%EOF\\n', 'RevA_Thermal_Brief.pdf', 'ShareRoot/2026/Thermal/RevA_Thermal_Brief.pdf', 'application/pdf', 1760000555000));
      dtCompat.items.add(makeFolderFile('%PDF-1.4\\n%Brand New Addon\\n%%EOF\\n', 'New_Add_On.pdf', 'ShareRoot/2026/New_Add_On.pdf', 'application/pdf', 1760000666000));
      compatIn.files = dtCompat.files;
      compatIn.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(200);

      const compatStatNew = document.getElementById('llScanStatNew')?.textContent || '';
      document.getElementById('llScanDoneBtn').click();
      await sleep(40);

      const cardsAfterCompat = document.querySelectorAll('#llCardsGrid .ll-card').length;

      // Click Open PDF on RevA_Thermal_Brief.pdf -> verify STRICTLY ONE window opened + valid %PDF blob
      const pdfCard = Array.from(document.querySelectorAll('#llCardsGrid .ll-card')).find((c) => /RevA Thermal Brief|RevA_Thermal_Brief/i.test(c.textContent || ''));
      const openCalls = [];
      let anchorClicks = 0;
      const origWinOpen = window.open;
      const origAnchorClick = HTMLAnchorElement.prototype.click;
      window.open = function (u, target, features) {
        openCalls.push({ url: String(u), target, features });
        return { opener: window };
      };
      HTMLAnchorElement.prototype.click = function () {
        anchorClicks += 1;
        return origAnchorClick.apply(this, arguments);
      };
      pdfCard?.querySelector('.ll-open-file-btn')?.click();
      await sleep(100);
      window.open = origWinOpen;
      HTMLAnchorElement.prototype.click = origAnchorClick;

      let fetchedPdfHead = '';
      let fetchedPdfMime = '';
      if (openCalls[0]?.url) {
        const res = await fetch(openCalls[0].url);
        const blob = await res.blob();
        fetchedPdfMime = blob.type;
        fetchedPdfHead = await blob.slice(0, 8).text();
      }

      // Test pending showDirectoryPicker -> manual fallback switch button
      let fallbackClicks = 0;
      compatIn.click = () => { fallbackClicks += 1; };
      window.showDirectoryPicker = () => new Promise(() => {});
      document.getElementById('llScanFolderBtn').click();
      await sleep(60);
      const pendingModalOpen = !document.getElementById('llScanStatusModal')?.hidden;
      const switchManualBtn = document.getElementById('llScanSwitchManualBtn');
      const switchManualVisible = Boolean(switchManualBtn && !switchManualBtn.hidden);
      switchManualBtn?.click();
      await sleep(40);
      const modalStillOpenAfterSwitch = !document.getElementById('llScanStatusModal')?.hidden;
      document.getElementById('llScanCancelBtn')?.click();
      await sleep(30);

      // Upload a small single PDF via #llStageFilesInput so IndexedDB caches its blob for next reload preview check
      document.getElementById('llUploadFilesBtn').click();
      await sleep(40);
      const stFilesIn = document.getElementById('llStageFilesInput');
      const dtSmall = new DataTransfer();
      dtSmall.items.add(new File([new TextEncoder().encode('%PDF-1.4\\n%Cached IDB Preview\\n%%EOF\\n')], 'IDB_Cached_Preview.pdf', { type: 'application/pdf' }));
      stFilesIn.files = dtSmall.files;
      stFilesIn.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(180);
      document.getElementById('llScanDoneBtn')?.click();
      await sleep(30);
      document.getElementById('llStageCommitBtn').click();
      await sleep(280);

      window.__llReloadPdfPreview = true;
      return {
        legacyDupCount: legacyDupMatches.length,
        legacyDupText: legacyDupMatches[0]?.textContent || '',
        cleanedOverlayCount,
        baseCardCount,
        folderInputClickCount,
        modalImmediateOpen,
        immediateHeading,
        immediateCancelLabel,
        scanStatNew1,
        scanStatVerified1,
        stagedAfterFirstFolder,
        stagedHasLegacyDup: /Legacy_Dup_Test/i.test(stagedText1),
        cardsAfterCommit,
        repeatStatNew,
        repeatStatVerified,
        repeatStatTracked,
        catalogPillLabel,
        catalogTabText,
        cardsAfterRepeatFolder,
        stagedAfterRepeatFolder,
        compatStatNew,
        cardsAfterCompat,
        openCallsCount: openCalls.length,
        openCallFeatures: openCalls[0]?.features,
        anchorClicks,
        fetchedPdfMime,
        fetchedPdfHead,
        pendingModalOpen,
        switchManualVisible,
        fallbackClicks,
        modalStillOpenAfterSwitch
      };
    })()`);

    // Reload cleanly to clear in-memory liveFileMap and confirm IDB-cached PDF previews cleanly
    await send('Page.reload', { ignoreCache: false });
    await waitFor(`!window.__llReloadPdfPreview && document.readyState === 'complete' && document.querySelectorAll('#llCardsGrid .ll-card').length > 0`);

    const part2 = await evalJs(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      await sleep(220);
      const cachedCard = Array.from(document.querySelectorAll('#llCardsGrid .ll-card')).find((c) => /IDB Cached Preview|IDB_Cached_Preview/i.test(c.textContent || ''));
      const openBtnLabelAfterReload = cachedCard?.querySelector('.ll-open-file-btn')?.textContent || '';
      cachedCard?.querySelector('.ll-preview-btn')?.click();
      await sleep(150);
      const idbPdfFrameSrc = document.querySelector('#llPreviewContent iframe.ll-pdf-frame')?.getAttribute('src') || '';
      return { openBtnLabelAfterReload, idbPdfFrameSrc };
    })()`);

    assert.equal(part1.legacyDupCount, 1);
    assert.match(part1.legacyDupText, /Legacy Dedup Keeper Title/);
    assert.equal(part1.cleanedOverlayCount, 1);
    assert.equal(part1.folderInputClickCount, 2);
    assert.equal(part1.modalImmediateOpen, true);
    assert.match(part1.immediateHeading, /Select folder|Step 1/i);
    assert.equal(part1.immediateCancelLabel, 'Cancel');
    assert.equal(part1.scanStatNew1, '2');
    assert.equal(part1.scanStatVerified1, '1');
    assert.equal(part1.stagedAfterFirstFolder, 2);
    assert.equal(part1.stagedHasLegacyDup, false);
    assert.equal(part1.cardsAfterCommit, part1.baseCardCount + 2);

    assert.equal(part1.repeatStatNew, '0');
    assert.equal(part1.repeatStatVerified, '1');
    assert.equal(part1.repeatStatTracked, '2');
    assert.match(part1.catalogPillLabel, /^Current Catalog \(\d+\)$/);
    assert.match(part1.catalogTabText, /RevA_Thermal_Brief\.pdf/);
    assert.match(part1.catalogTabText, /Unchanged/i);
    assert.equal(part1.cardsAfterRepeatFolder, part1.cardsAfterCommit);
    assert.equal(part1.stagedAfterRepeatFolder, 0);

    assert.equal(part1.compatStatNew, '1');
    assert.equal(part1.cardsAfterCompat, part1.cardsAfterCommit + 1);

    assert.equal(part1.openCallsCount, 1);
    assert.equal(part1.openCallFeatures, undefined);
    assert.equal(part1.anchorClicks, 0);
    assert.equal(part1.fetchedPdfMime, 'application/pdf');
    assert.match(part1.fetchedPdfHead, /^%PDF-1\.4/);

    assert.equal(part1.pendingModalOpen, true);
    assert.equal(part1.switchManualVisible, true);
    assert.equal(part1.fallbackClicks, 1);
    assert.equal(part1.modalStillOpenAfterSwitch, true);

    assert.match(part2.openBtnLabelAfterReload, /Open PDF/);
    assert.match(part2.idbPdfFrameSrc, /^blob:/);
    assert.deepEqual(runtimeErrors, [], `Unexpected browser errors: ${runtimeErrors.join('; ')}`);
  } finally {
    if (session) await session.close();
    server.close();
  }
});

test('Headless Chrome E2E #11: Import menu, multi-term/exclude search, URL deep-link, shortlist dossier sync, bulk bar, Save & Next Unverified, slide nav & PDF brief export', {
  skip: !chromeBin && 'No Chrome/Chromium binary available'
}, async () => {
  const LessonsNode = require(path.join(rootDir, 'DLA MilSpec Finder_files', 'lessons-learned.js'));
  const fakePng = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89
  ]);
  const livePptxBytes = Array.from(LessonsNode.buildZipArchive([
    { name: 'docProps/thumbnail.png', data: fakePng },
    {
      name: 'ppt/slides/slide1.xml',
      data: '<?xml version="1.0"?><p:sld xmlns:p="a" xmlns:a="b"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Wirebond Pull Test Audit MIL-STD-883 TM 2011</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>'
    },
    {
      name: 'ppt/slides/slide2.xml',
      data: '<?xml version="1.0"?><p:sld xmlns:p="a" xmlns:a="b"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Slide 2 Corrective Action: calibrate bond hook height.</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>'
    }
  ]));

  const { server, port } = await startStaticServer(rootDir, { defaultFile: 'lessons-learned.html' });
  let deepSession = null;
  let session = null;
  try {
    // 1. Deep-link URL ?lesson=... opens Preview directly with slide nav, related lessons, and clickable Finder spec links
    const mlccHash = 'a14e8d9c0b724f31e25a9c6d48f13a72b90c5e61d34f8290a7c1e5b249f03d11';
    deepSession = await launchCdpSession({
      chromeBin,
      url: `http://127.0.0.1:${port}/lessons-learned.html?lesson=${mlccHash}&q=flex+crack`,
      readySelector: '#llPreviewModal:not([hidden])',
      viewport: { width: 1366, height: 900 }
    });
    const deepOut = await deepSession.evalJs(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const out = {
        previewOpen: !document.getElementById('llPreviewModal').hidden,
        previewTitle: document.getElementById('llPreviewTitle')?.textContent || '',
        searchValueFromUrl: document.getElementById('llSearchInput')?.value || '',
        slideNavVisible: !document.getElementById('llPreviewSlideNav').hidden,
        slideChipsCount: document.querySelectorAll('#llPreviewSlideNav .ll-slide-chip').length,
        hitChipsCount: document.querySelectorAll('#llPreviewSlideNav .ll-slide-chip.has-hit').length,
        specLinksHrefs: Array.from(document.querySelectorAll('#llPreviewSummaryBox .ll-spec-link')).map((a) => a.getAttribute('href') || ''),
        relatedHiddenWhenEmpty: document.getElementById('llPreviewRelatedBox').hidden
      };
      // Switch to Single Slide and step via ArrowRight
      const singleBtn = Array.from(document.querySelectorAll('#llPreviewSlideNav .ll-slide-nav-btn')).find((b) => /Single Slide/i.test(b.textContent || ''));
      if (singleBtn) singleBtn.click();
      await sleep(30);
      out.singlePosBefore = document.querySelector('#llPreviewSlideNav .ll-slide-pos-label')?.textContent || '';
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      await sleep(30);
      out.singlePosAfterArrow = document.querySelector('#llPreviewSlideNav .ll-slide-pos-label')?.textContent || '';
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await sleep(30);
      out.previewClosedOnEsc = document.getElementById('llPreviewModal').hidden;
      return out;
    })()`);

    assert.equal(deepOut.previewOpen, true);
    assert.match(deepOut.previewTitle, /MLCC Flex Cracking/);
    assert.equal(deepOut.searchValueFromUrl, 'flex crack');
    assert.equal(deepOut.slideNavVisible, true);
    assert.equal(deepOut.slideChipsCount, 4);
    assert.ok(deepOut.hitChipsCount >= 1);
    assert.ok(deepOut.specLinksHrefs.some((h) => h.includes('DLA MilSpec Finder.html#tab=')));
    assert.equal(deepOut.relatedHiddenWhenEmpty, true);
    assert.equal(deepOut.singlePosBefore, 'Slide 1 / 4');
    assert.equal(deepOut.singlePosAfterArrow, 'Slide 2 / 4');
    assert.equal(deepOut.previewClosedOnEsc, true);
    assert.deepEqual(deepSession.runtimeErrors, [], `Unexpected deep-link errors: ${deepSession.runtimeErrors.join('; ')}`);
    await deepSession.close();
    deepSession = null;

    // 2. Main workflow session: Import menu, / shortcut, multi-term search highlight, shortlist snapshot sync, bulk bar, Save & Next Unverified & PDF export
    session = await launchCdpSession({
      chromeBin,
      url: `http://127.0.0.1:${port}/lessons-learned.html`,
      readySelector: '#llCardsGrid .ll-card',
      viewport: { width: 1366, height: 900 }
    });

    const workflowOut = await session.evalJs(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const out = {};

      // Intercept Blob URLs to capture PDF exports without breaking blob creation
      window.__capturedPdfHead = '';
      const origCreateObjUrl = URL.createObjectURL.bind(URL);
      URL.createObjectURL = (blob) => {
        if (blob && blob.type === 'application/pdf') {
          blob.slice(0, 16).text().then((txt) => { window.__capturedPdfHead = txt; });
        }
        return origCreateObjUrl(blob);
      };

      // A. Import dropdown toggle & Escape close
      const importBtn = document.getElementById('llImportMenuBtn');
      const importDrop = document.getElementById('llImportMenuDropdown');
      out.importInitiallyHidden = importDrop.hidden;
      importBtn.click();
      await sleep(30);
      out.importOpened = !importDrop.hidden && importBtn.getAttribute('aria-expanded') === 'true';
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await sleep(30);
      out.importClosedOnEsc = importDrop.hidden && importBtn.getAttribute('aria-expanded') === 'false';

      // B. '/' keyboard shortcut focuses #llSearchInput
      document.body.focus();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }));
      out.slashFocusedSearch = document.activeElement === document.getElementById('llSearchInput');

      // C. Multi-term quoted + exclude search with <mark class="ll-mark ll-highlight">
      const sIn = document.getElementById('llSearchInput');
      sIn.value = '"flex crack" -bipolar';
      sIn.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(60);
      out.searchMatchCount = document.querySelectorAll('#llCardsGrid .ll-card').length;
      out.markCount = document.querySelectorAll('#llCardsGrid mark.ll-mark.ll-highlight').length;
      document.getElementById('llResetFiltersBtn').click();
      await sleep(40);

      // D. Shortlist Pin on verified MLCC card -> syncs dla_lessons_dossier_snapshot_v1 -> Unpin removes snapshot -> Re-pin for bulk/filter checks
      const mlccPinSelector = '#llCardsGrid .ll-card[data-file-hash="' + ${JSON.stringify(mlccHash)} + '"] .ll-pin-btn';
      document.querySelector(mlccPinSelector).click();
      await sleep(40);
      out.pinnedCountAfterPin = document.getElementById('llPinnedCount')?.textContent || '';
      const snapAfterPin = JSON.parse(localStorage.getItem('dla_lessons_dossier_snapshot_v1') || 'null');
      out.snapPinnedCount = snapAfterPin ? snapAfterPin.pinnedCount : 0;

      // Unpin clears snapshot cleanly
      document.querySelector(mlccPinSelector).click();
      await sleep(40);
      out.snapAfterUnpin = localStorage.getItem('dla_lessons_dossier_snapshot_v1');

      // Re-pin 1 item and toggle Shortlist Only filter
      document.querySelector(mlccPinSelector).click();
      await sleep(40);
      document.getElementById('llPinnedFilterBtn').click();
      await sleep(40);
      out.shortlistFilteredCards = document.querySelectorAll('#llCardsGrid .ll-card').length;

      // E. Bulk Select bar: Select filtered -> apply category & critical severity -> snapshot reflects criticalCount === 1
      document.getElementById('llBulkModeBtn').click();
      await sleep(40);
      out.bulkBarVisible = !document.getElementById('llBulkBar').hidden;
      document.getElementById('llBulkSelectFilteredBtn').click();
      await sleep(30);
      out.bulkSelectedBadge = document.getElementById('llBulkCountBadge')?.textContent || '';
      const bulkSev = document.getElementById('llBulkSeveritySelect');
      bulkSev.value = 'critical';
      document.getElementById('llBulkApplySeverityBtn').click();
      await sleep(60);
      const snapCritical = JSON.parse(localStorage.getItem('dla_lessons_dossier_snapshot_v1') || 'null');
      out.snapCriticalAfterBulk = snapCritical ? snapCritical.criticalCount : 0;
      out.cardHasCriticalBadge = Boolean(document.querySelector('#llCardsGrid .ll-sev-badge.is-critical'));

      // Exit bulk mode & reset filters before PDF briefing export and PPTX ingestion
      document.getElementById('llBulkModeBtn').click();
      document.getElementById('llResetFiltersBtn').click();
      await sleep(40);

      // F. Export Vector PDF Briefing
      document.getElementById('llExportPdfBtn').click();
      await sleep(80);
      out.exportedPdfHead = window.__capturedPdfHead;

      // G. Ingest a real live PPTX (with docProps/thumbnail.png) via compatibility input so 2 unverified items exist
      const pptxBytes = new Uint8Array(${JSON.stringify(livePptxBytes)});
      const pptxFile = new File([pptxBytes], 'Wirebond_Audit_Rev1.pptx', {
        type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        lastModified: Date.UTC(2026, 11, 10, 12, 0, 0)
      });
      Object.defineProperty(pptxFile, 'webkitRelativePath', { value: 'Audit/Wirebond_Audit_Rev1.pptx' });
      const fbIn = document.getElementById('llFallbackDirInput');
      const dt = new DataTransfer();
      dt.items.add(pptxFile);
      fbIn.files = dt.files;
      fbIn.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(350);
      const doneScanBtn = document.getElementById('llScanDoneBtn');
      if (doneScanBtn && !doneScanBtn.hidden) doneScanBtn.click();
      await sleep(60);

      const wirebondCard = Array.from(document.querySelectorAll('#llCardsGrid .ll-card')).find((c) => /Wirebond/i.test(c.textContent || ''));
      out.wirebondCardHasThumb = Boolean(wirebondCard && wirebondCard.querySelector('img.ll-card-thumb'));
      out.wirebondNeedsBadge = Boolean(wirebondCard && wirebondCard.classList.contains('is-needs-metadata'));

      // H. Editor: domain fields + Save & Next Unverified advances directly to remaining unverified item (PIND)
      wirebondCard.querySelector('.ll-edit-btn').click();
      await sleep(60);
      out.editorQueueTextBefore = document.getElementById('llEditorQueueCounter')?.textContent || '';
      out.saveNextVisible = !document.getElementById('llSaveAndNextBtn').hidden;
      document.getElementById('llEditCategory').value = 'Failure Analysis';
      document.getElementById('llEditSeverity').value = 'high';
      document.getElementById('llEditPhase').value = 'Qualification';
      document.getElementById('llEditSpecs').value = 'MIL-STD-883 TM 2011';
      document.getElementById('llEditIncidentDate').value = '2026-12-10';
      document.getElementById('llEditReviewCheck').value = 'Verify bond pull logs per TM 2011.';
      document.getElementById('llSaveAndNextBtn').click();
      await sleep(80);

      out.editorStillOpenOnNext = !document.getElementById('llEditorModal').hidden;
      out.editorNextFileName = document.getElementById('llEditorFileName')?.textContent || '';
      document.getElementById('llCloseEditorBtn').click();
      await sleep(40);

      // I. Open Preview on MLCC card -> verify Related Lessons surfaces Wirebond & navigates on click
      const mlccCard = Array.from(document.querySelectorAll('#llCardsGrid .ll-card')).find((c) => /MLCC Flex Cracking/i.test(c.textContent || ''));
      mlccCard.querySelector('.ll-preview-btn').click();
      await sleep(60);
      const relatedBox = document.getElementById('llPreviewRelatedBox');
      const relItems = Array.from(document.querySelectorAll('#llPreviewRelatedBox .ll-related-item'));
      out.relatedVisibleAfterMatch = Boolean(relatedBox && !relatedBox.hidden);
      out.relatedTitlesText = relItems.map((b) => b.textContent || '').join(' | ');
      const wirebondRelBtn = relItems.find((b) => /Wirebond/i.test(b.textContent || ''));
      if (wirebondRelBtn) wirebondRelBtn.click();
      await sleep(60);
      out.previewTitleAfterRelatedClick = document.getElementById('llPreviewTitle')?.textContent || '';
      document.getElementById('llClosePreviewBtn').click();

      return out;
    })()`);

    assert.equal(workflowOut.importInitiallyHidden, true);
    assert.equal(workflowOut.importOpened, true);
    assert.equal(workflowOut.importClosedOnEsc, true);
    assert.equal(workflowOut.slashFocusedSearch, true);
    assert.equal(workflowOut.searchMatchCount, 1);
    assert.ok(workflowOut.markCount >= 1);
    assert.equal(workflowOut.pinnedCountAfterPin, '1');
    assert.equal(workflowOut.snapPinnedCount, 1);
    assert.equal(workflowOut.snapAfterUnpin, null);
    assert.equal(workflowOut.shortlistFilteredCards, 1);
    assert.equal(workflowOut.bulkBarVisible, true);
    assert.equal(workflowOut.bulkSelectedBadge, '1 selected');
    assert.equal(workflowOut.snapCriticalAfterBulk, 1);
    assert.equal(workflowOut.cardHasCriticalBadge, true);
    assert.match(workflowOut.exportedPdfHead, /^%PDF-1\.4/);
    assert.equal(workflowOut.wirebondCardHasThumb, true);
    assert.equal(workflowOut.wirebondNeedsBadge, true);
    assert.match(workflowOut.editorQueueTextBefore, /Unverified \d+ of 2/);
    assert.equal(workflowOut.saveNextVisible, true);
    assert.equal(workflowOut.editorStillOpenOnNext, true);
    assert.match(workflowOut.editorNextFileName, /PIND_Loose_Particle_Screening_Note_RevB\.docx/);
    assert.equal(workflowOut.relatedVisibleAfterMatch, true);
    assert.match(workflowOut.relatedTitlesText, /Wirebond/i);
    assert.match(workflowOut.previewTitleAfterRelatedClick, /Wirebond/i);
    assert.deepEqual(session.runtimeErrors, [], `Unexpected E2E #11 browser errors: ${session.runtimeErrors.join('; ')}`);
  } finally {
    if (deepSession) await deepSession.close();
    if (session) await session.close();
    server.close();
  }
});

test('Headless Chrome E2E (#12): Shared Folder sync delivers identical catalog across users/Incognito, Finder Unified Search & Compatibility Mode via OPFS', {
  skip: !chromeBin && 'No Chrome/Chromium binary available'
}, async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const { execFileSync } = require('node:child_process');

  const tmpDocDir = fs.mkdtempSync(path.join(os.tmpdir(), 'll-shared-e2e-'));
  const doc1Path = path.join(tmpDocDir, 'Shared_Lesson_One.docx');
  const doc2Path = path.join(tmpDocDir, 'Shared_Lesson_Two_DeleteMe.docx');
  const doc3Path = path.join(tmpDocDir, 'Shared_Lesson_Three_Team.docx');
  let doc1Bytes = [];
  let doc2Bytes = [];
  let doc3Bytes = [];
  try {
    const pyScript = `
import sys, zipfile
from pathlib import Path
for idx, p_str in enumerate(sys.argv[1:]):
    p = Path(p_str)
    with zipfile.ZipFile(p, "w") as z:
        z.writestr("word/document.xml", f'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Shared engineering lesson body {p.name}</w:t></w:r></w:p></w:body></w:document>')
`;
    execFileSync('python3', ['-c', pyScript, doc1Path, doc2Path, doc3Path], { stdio: 'pipe' });
    doc1Bytes = Array.from(fs.readFileSync(doc1Path));
    doc2Bytes = Array.from(fs.readFileSync(doc2Path));
    doc3Bytes = Array.from(fs.readFileSync(doc3Path));
  } finally {
    fs.rmSync(tmpDocDir, { recursive: true, force: true });
  }

  const { server, port } = await startStaticServer(rootDir, { defaultFile: 'lessons-learned.html' });
  const baseUrl = `http://127.0.0.1:${port}`;
  let session = null;

  try {
    session = await launchCdpSession({
      chromeBin,
      url: `${baseUrl}/lessons-learned.html`,
      readySelector: '#llCardsGrid .ll-card',
      viewport: { width: 1440, height: 920 }
    });
    const { evalJs, send, waitFor, waitForSelector } = session;

    // 1. Seed OPFS Shared Folder ('ll_shared_e2e_test') + dirty local overlay with duplicate & unrelated draft
    await evalJs(`(async () => {
      const opfsRoot = await navigator.storage.getDirectory();
      try { await opfsRoot.removeEntry('ll_shared_e2e_test', { recursive: true }); } catch (_e) {}
      const sharedDir = await opfsRoot.getDirectoryHandle('ll_shared_e2e_test', { create: true });
      const subDir = await sharedDir.getDirectoryHandle('SubA', { create: true });

      async function writeOpfsFile(dir, name, bytes) {
        const fh = await dir.getFileHandle(name, { create: true });
        const wr = await fh.createWritable();
        await wr.write(new Uint8Array(bytes));
        await wr.close();
      }
      await writeOpfsFile(subDir, 'Shared_Lesson_One.docx', ${JSON.stringify(doc1Bytes)});
      await writeOpfsFile(sharedDir, 'Shared_Lesson_Two_DeleteMe.docx', ${JSON.stringify(doc2Bytes)});
      await writeOpfsFile(sharedDir, 'Shared_Lesson_Three_Team.docx', ${JSON.stringify(doc3Bytes)});

      localStorage.setItem('dla_lessons_local_overlay_v1', JSON.stringify({
        ['a'.repeat(32)]: {
          file_hash: 'a'.repeat(32),
          filename: 'Shared_Lesson_One.docx',
          relative_path: 'Shared_Lesson_One.docx',
          title: 'Shared Lesson One',
          status: 'needs_metadata'
        },
        ['c'.repeat(32)]: {
          file_hash: 'c'.repeat(32),
          filename: 'Shared_Lesson_One.docx',
          relative_path: 'SubA/Shared_Lesson_One.docx',
          title: 'Shared Lesson One',
          status: 'needs_metadata'
        },
        ['b'.repeat(32)]: {
          file_hash: 'b'.repeat(32),
          filename: 'Unrelated_Local_Draft.pptx',
          relative_path: 'Drafts/Unrelated_Local_Draft.pptx',
          title: 'Unrelated Stale Local Draft',
          status: 'verified'
        }
      }));
      window.__llBeforeReload = true;
    })()`);

    await send('Page.reload', {});
    await waitFor(
      `!window.__llBeforeReload && document.readyState === 'complete' && Boolean(document.getElementById('llSharedFolderBar')) && document.querySelectorAll('#llCardsGrid .ll-card').length >= 4`,
      { timeoutMs: 12000, label: 'post-reload preConnect ready' }
    );

    const preConnect = await evalJs(`(() => ({
      isLocalBar: document.getElementById('llSharedFolderBar')?.classList.contains('is-local'),
      titles: Array.from(document.querySelectorAll('#llCardsGrid .ll-card .ll-card-title')).map((el) => el.textContent || '')
    }))()`);
    assert.equal(preConnect.isLocalBar, true);
    assert.ok(preConnect.titles.length >= 4);
    assert.ok(preConnect.titles.some((t) => /Unrelated Stale Local Draft/i.test(t)));

    // 2. User A connects Shared OPFS Folder -> excludes demo samples & unrelated local drafts, writes lessons_catalog.json
    await evalJs(`(async () => {
      const opfsRoot = await navigator.storage.getDirectory();
      const sharedDir = await opfsRoot.getDirectoryHandle('ll_shared_e2e_test');
      window.showDirectoryPicker = async () => sharedDir;
      document.getElementById('llConnectSharedFolderBtn').click();
    })()`);

    await waitFor(`
      document.getElementById('llSharedFolderBar')?.classList.contains('is-synced') &&
      document.querySelectorAll('#llCardsGrid .ll-card').length === 3
    `, { timeoutMs: 12000, label: 'User A shared folder sync' });

    await waitFor(`(async () => {
      try {
        const opfsRoot = await navigator.storage.getDirectory();
        const sharedDir = await opfsRoot.getDirectoryHandle('ll_shared_e2e_test');
        const fh = await sharedDir.getFileHandle('lessons_catalog.json');
        const txt = await (await fh.getFile()).text();
        return txt.includes('dla_shared_folder_catalog');
      } catch (_e) {
        return false;
      }
    })()`, { timeoutMs: 12000, label: 'User A OPFS lessons_catalog.json write' });

    const userAConnect = await evalJs(`(() => {
      const doneBtn = document.getElementById('llScanDoneBtn');
      if (doneBtn && !doneBtn.hidden) doneBtn.click();
      return {
        isSyncedBar: document.getElementById('llSharedFolderBar')?.classList.contains('is-synced'),
        titles: Array.from(document.querySelectorAll('#llCardsGrid .ll-card .ll-card-title')).map((el) => el.textContent || '')
      };
    })()`);
    assert.equal(userAConnect.isSyncedBar, true);
    assert.equal(userAConnect.titles.length, 3);
    assert.ok(!userAConnect.titles.some((t) => /MLCC|Unrelated Stale Local Draft/i.test(t)));
    assert.ok(userAConnect.titles.some((t) => /Shared Lesson One/i.test(t)));
    assert.ok(userAConnect.titles.some((t) => /Shared Lesson Two DeleteMe/i.test(t)));
    assert.ok(userAConnect.titles.some((t) => /Shared Lesson Three Team/i.test(t)));

    // 3. User A edits Lesson 1 and deletes Lesson 2
    await evalJs(`(() => {
      const card1 = Array.from(document.querySelectorAll('#llCardsGrid .ll-card')).find((c) => /Shared Lesson One/i.test(c.textContent || ''));
      card1.querySelector('.ll-edit-btn').click();
    })()`);
    await waitFor(`!document.getElementById('llEditorModal')?.hidden`);
    await evalJs(`(() => {
      document.getElementById('llEditTitle').value = 'Shared Lesson One Verified';
      document.getElementById('llEditCategory').value = 'Reliability';
      document.getElementById('llEditKeyTakeaway').value = 'User A verified takeaway';
      document.getElementById('llEditStatus').value = 'verified';
      document.getElementById('llSaveMetadataBtn').click();
    })()`);
    await waitFor(`document.getElementById('llEditorModal')?.hidden`);
    await waitFor(`(async () => {
      const opfsRoot = await navigator.storage.getDirectory();
      const sharedDir = await opfsRoot.getDirectoryHandle('ll_shared_e2e_test');
      const txt = await (await (await sharedDir.getFileHandle('lessons_catalog.json')).getFile()).text();
      return txt.includes('Shared Lesson One Verified');
    })()`, { timeoutMs: 12000, label: 'OPFS catalog updated with User A edit' });

    await evalJs(`(() => {
      const card2 = Array.from(document.querySelectorAll('#llCardsGrid .ll-card')).find((c) => /Shared Lesson Two DeleteMe/i.test(c.textContent || ''));
      card2.querySelector('.ll-preview-btn').click();
    })()`);
    await waitFor(`!document.getElementById('llPreviewModal')?.hidden`);
    await evalJs(`document.getElementById('llPreviewDeleteBtn').click()`);
    await waitFor(`!document.getElementById('llDeleteConfirmModal')?.hidden`);
    await evalJs(`document.getElementById('llConfirmDeleteBtn').click()`);

    await waitFor(`document.querySelectorAll('#llCardsGrid .ll-card').length === 2`, { timeoutMs: 10000 });
    await waitFor(`(async () => {
      const opfsRoot = await navigator.storage.getDirectory();
      const sharedDir = await opfsRoot.getDirectoryHandle('ll_shared_e2e_test');
      const cat = JSON.parse(await (await (await sharedDir.getFileHandle('lessons_catalog.json')).getFile()).text());
      const contribDir = await sharedDir.getDirectoryHandle('_contributions');
      let hasDeleteJson = false;
      for await (const ent of contribDir.values()) {
        if (ent.kind === 'file' && ent.name.startsWith('delete_') && ent.name.endsWith('.json')) hasDeleteJson = true;
      }
      return Object.keys(cat.records || {}).length === 2 &&
        Object.keys(cat.deleted_tombstones || {}).length === 1 &&
        hasDeleteJson;
    })()`, { timeoutMs: 12000, label: 'OPFS catalog & delete contribution persisted' });

    // 4. Simulate User B / Incognito: navigate off page to release IDB locks, wipe localStorage + IndexedDB, reload lessons-learned.html
    await send('Page.navigate', { url: `${baseUrl}/DLA%20MilSpec%20Finder.html` });
    await waitFor(
      `location.pathname.includes('Finder.html') && document.readyState === 'complete'`,
      { timeoutMs: 10000, label: 'navigate away to release IDB' }
    );
    await evalJs(`(async () => {
      localStorage.clear();
      sessionStorage.clear();
      function delDb(name) {
        return new Promise((resolve) => {
          const req = indexedDB.deleteDatabase(name);
          req.onsuccess = () => resolve(true);
          req.onerror = () => resolve(false);
          req.onblocked = () => resolve(false);
        });
      }
      await Promise.all([delDb('dla_lessons_data_v1'), delDb('dla_lessons_dir_handles_v1')]);
    })()`);

    await send('Page.navigate', { url: `${baseUrl}/lessons-learned.html` });
    await waitFor(
      `location.pathname.endsWith('lessons-learned.html') && document.readyState === 'complete' && Boolean(document.getElementById('llSharedFolderBar')) && document.querySelectorAll('#llCardsGrid .ll-card').length === 3`,
      { timeoutMs: 12000, label: 'User B fresh lessons-learned.html load' }
    );

    const userBFresh = await evalJs(`(() => ({
      isLocalBar: document.getElementById('llSharedFolderBar')?.classList.contains('is-local'),
      titles: Array.from(document.querySelectorAll('#llCardsGrid .ll-card .ll-card-title')).map((el) => el.textContent || '')
    }))()`);
    assert.equal(userBFresh.isLocalBar, true);
    assert.equal(userBFresh.titles.length, 3);

    // User B connects the SAME shared OPFS folder -> gets exact User A state (2 items, User A edit present, deleted item absent, 0 samples)
    await evalJs(`(async () => {
      const opfsRoot = await navigator.storage.getDirectory();
      const sharedDir = await opfsRoot.getDirectoryHandle('ll_shared_e2e_test');
      window.showDirectoryPicker = async () => sharedDir;
      document.getElementById('llConnectSharedFolderBtn').click();
    })()`);

    await waitFor(`
      document.getElementById('llSharedFolderBar')?.classList.contains('is-synced') &&
      document.querySelectorAll('#llCardsGrid .ll-card').length === 2
    `, { timeoutMs: 12000, label: 'User B shared folder sync' });

    const userBSynced = await evalJs(`(() => {
      const doneBtn = document.getElementById('llScanDoneBtn');
      if (doneBtn && !doneBtn.hidden) doneBtn.click();
      return {
        titles: Array.from(document.querySelectorAll('#llCardsGrid .ll-card .ll-card-title')).map((el) => el.textContent || '').sort()
      };
    })()`);
    assert.deepEqual(userBSynced.titles, ['Shared Lesson One Verified', 'Shared Lesson Three Team']);

    // 5. User B edits Lesson 3 -> both User A & User B edits persist together in lessons_catalog.json
    await evalJs(`(() => {
      const card3 = Array.from(document.querySelectorAll('#llCardsGrid .ll-card')).find((c) => /Shared Lesson Three Team/i.test(c.textContent || ''));
      card3.querySelector('.ll-edit-btn').click();
    })()`);
    await waitFor(`!document.getElementById('llEditorModal')?.hidden`);
    await evalJs(`(() => {
      document.getElementById('llEditTitle').value = 'Shared Lesson Three Confirmed';
      document.getElementById('llEditCategory').value = 'Design';
      document.getElementById('llEditKeyTakeaway').value = 'User B design rule';
      document.getElementById('llEditStatus').value = 'verified';
      document.getElementById('llSaveMetadataBtn').click();
    })()`);
    await waitFor(`document.getElementById('llEditorModal')?.hidden`);
    await waitFor(`(async () => {
      const opfsRoot = await navigator.storage.getDirectory();
      const sharedDir = await opfsRoot.getDirectoryHandle('ll_shared_e2e_test');
      const txt = await (await (await sharedDir.getFileHandle('lessons_catalog.json')).getFile()).text();
      return txt.includes('Shared Lesson One Verified') && txt.includes('Shared Lesson Three Confirmed');
    })()`, { timeoutMs: 12000, label: 'Both User A & User B edits present in OPFS catalog' });

    // 6. Verify DLA MilSpec Finder.html Unified Search reflects shared catalog only (no demo samples)
    await send('Page.navigate', { url: `${baseUrl}/DLA%20MilSpec%20Finder.html` });
    await waitFor(
      `location.pathname.includes('Finder.html') && document.readyState === 'complete' && Boolean(document.getElementById('globalSearchInput'))`,
      { timeoutMs: 12000, label: 'DLA MilSpec Finder.html Unified Search ready' }
    );
    const finderOut = await evalJs(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const srcSel = document.getElementById('globalSourceFilter');
      const inp = document.getElementById('globalSearchInput');
      srcSel.value = 'Lessons Learned';
      srcSel.dispatchEvent(new Event('change', { bubbles: true }));
      inp.value = 'Shared Lesson';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(160);
      const sharedCards = Array.from(document.querySelectorAll('#globalSearchResults .global-search-card')).map((el) => el.textContent || '');

      inp.value = 'MLCC flex cracking';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(160);
      const sampleCards = document.querySelectorAll('#globalSearchResults .global-search-card').length;
      return { sharedCards, sampleCards };
    })()`);
    assert.equal(finderOut.sharedCards.length, 2);
    assert.ok(finderOut.sharedCards.some((t) => /Shared Lesson One Verified/.test(t)));
    assert.ok(finderOut.sharedCards.some((t) => /Shared Lesson Three Confirmed/.test(t)));
    assert.equal(finderOut.sampleCards, 0);

    // 7. Return to lessons-learned.html, Disconnect, then verify Compatibility Mode (#llSharedCompatInput) loads .is-readonly list identically
    await send('Page.navigate', { url: `${baseUrl}/lessons-learned.html` });
    await waitFor(
      `location.pathname.endsWith('lessons-learned.html') && document.readyState === 'complete' && Boolean(document.getElementById('llDisconnectSharedFolderBtn')) && !document.getElementById('llDisconnectSharedFolderBtn').hidden`,
      { timeoutMs: 12000, label: 'lessons-learned.html ready before Disconnect' }
    );
    await evalJs(`document.getElementById('llDisconnectSharedFolderBtn').click()`);
    await waitFor(`document.getElementById('llSharedFolderBar')?.classList.contains('is-local')`);

    await evalJs(`(async () => {
      const opfsRoot = await navigator.storage.getDirectory();
      const sharedDir = await opfsRoot.getDirectoryHandle('ll_shared_e2e_test');
      const dt = new DataTransfer();
      async function collectDir(dirHandle, prefix) {
        for await (const ent of dirHandle.values()) {
          if (ent.kind === 'directory') {
            await collectDir(ent, prefix + '/' + ent.name);
          } else {
            const raw = await ent.getFile();
            const f = new File([raw], ent.name, { type: raw.type, lastModified: raw.lastModified });
            Object.defineProperty(f, 'webkitRelativePath', { value: prefix + '/' + ent.name });
            dt.items.add(f);
          }
        }
      }
      await collectDir(sharedDir, 'Team_Shared_Repo');
      const compatIn = document.getElementById('llSharedCompatInput');
      compatIn.files = dt.files;
      compatIn.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);

    await waitFor(`
      document.getElementById('llSharedFolderBar')?.classList.contains('is-readonly') &&
      document.querySelectorAll('#llCardsGrid .ll-card').length === 2
    `, { timeoutMs: 12000, label: 'Compatibility Mode shared folder load' });

    const compatOut = await evalJs(`(() => ({
      isReadOnlyBar: document.getElementById('llSharedFolderBar')?.classList.contains('is-readonly'),
      badgeText: document.getElementById('llSharedFolderBadge')?.textContent || '',
      titles: Array.from(document.querySelectorAll('#llCardsGrid .ll-card .ll-card-title')).map((el) => el.textContent || '').sort()
    }))()`);
    assert.equal(compatOut.isReadOnlyBar, true);
    assert.match(compatOut.badgeText, /Compatibility Mode/i);
    assert.deepEqual(compatOut.titles, ['Shared Lesson One Verified', 'Shared Lesson Three Confirmed']);

    assert.deepEqual(session.runtimeErrors, [], `Unexpected E2E #12 browser errors: ${session.runtimeErrors.join('; ')}`);
  } finally {
    if (session) {
      try {
        await session.evalJs(`(async () => {
          const opfsRoot = await navigator.storage.getDirectory();
          await opfsRoot.removeEntry('ll_shared_e2e_test', { recursive: true });
        })()`);
      } catch {
        // Ignore OPFS cleanup failure on teardown.
      }
      await session.close();
    }
    server.close();
  }
});

test('Headless Chrome E2E #13: Zero-setup Team Baseline persists cumulatively across 3 fresh browser profiles without manual folder selection', {
  skip: !chromeBin && 'No Chrome/Chromium binary available'
}, async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const { pathToFileURL } = require('node:url');
  const { createLessonsServer } = await import(pathToFileURL(path.join(rootDir, 'scripts', 'lessons-server.mjs')).href);

  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'll-site-e2e-'));
  fs.copyFileSync(path.join(rootDir, 'data', 'lessons_catalog.js'), path.join(tmpDataDir, 'lessons_catalog.js'));
  fs.copyFileSync(path.join(rootDir, 'data', 'lessons_catalog_ai.json'), path.join(tmpDataDir, 'lessons_catalog_ai.json'));

  const srv = createLessonsServer({ rootDir, dataDir: tmpDataDir, host: '127.0.0.1', port: 0 });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  let sessionA = null;
  let sessionB = null;
  let sessionC = null;

  try {
    // 1. User A opens fresh session, sees Site Baseline Mode active, links OPFS folder Thermal_Decks
    sessionA = await launchCdpSession({
      chromeBin,
      url: `${baseUrl}/lessons-learned.html`,
      readySelector: '#llCardsGrid .ll-card',
      viewport: { width: 1366, height: 900 }
    });
    const initA = await sessionA.evalJs(`(() => ({
      isSyncedBar: document.getElementById('llSharedFolderBar')?.classList.contains('is-synced'),
      badgeText: document.getElementById('llSharedFolderBadge')?.textContent || '',
      initialCount: document.querySelectorAll('#llCardsGrid .ll-card').length,
      advMenuVisible: Boolean(document.getElementById('llAdvancedSyncMenu') && !document.getElementById('llAdvancedSyncMenu').hidden),
      legacyConnectHidden: Boolean(document.getElementById('llConnectSharedFolderBtn') && document.getElementById('llConnectSharedFolderBtn').hidden)
    }))()`);
    assert.equal(initA.isSyncedBar, true);
    assert.match(initA.badgeText, /Site Baseline/i);
    assert.equal(initA.initialCount, 3);
    assert.equal(initA.advMenuVisible, true);
    assert.equal(initA.legacyConnectHidden, true);

    await sessionA.evalJs(`(async () => {
      const opfsRoot = await navigator.storage.getDirectory();
      try { await opfsRoot.removeEntry('Thermal_Decks', { recursive: true }); } catch {}
      const thermalDir = await opfsRoot.getDirectoryHandle('Thermal_Decks', { create: true });
      const writeFile = async (dir, name, text) => {
        const fh = await dir.getFileHandle(name, { create: true });
        const wr = await fh.createWritable();
        await wr.write(new TextEncoder().encode(text));
        await wr.close();
      };
      await writeFile(thermalDir, 'Thermal_Guide.docx', 'Thermal design derating guide content');
      await writeFile(thermalDir, 'Summary.docx', 'Thermal Decks executive summary content');
      window.showDirectoryPicker = async () => thermalDir;
      document.getElementById('llBaselineLinkFolderBtn').click();
    })()`);

    await sessionA.waitFor(`
      document.querySelectorAll('#llCardsGrid .ll-card').length === 2 &&
      document.querySelectorAll('#llLinkedFoldersList .ll-linked-folder-chip').length === 1 &&
      !document.getElementById('llScanStatusModal')?.hidden &&
      document.getElementById('llScanPhaseBanner')?.classList.contains('is-done')
    `, { timeoutMs: 15000, label: 'User A baseline link of Thermal_Decks' });

    const statusAfterA = await (await fetch(`${baseUrl}/api/lessons/status`)).json();
    assert.equal(statusAfterA.stats.total, 2);
    assert.equal(statusAfterA.linked_folders.length, 1);
    assert.equal(statusAfterA.linked_folders[0].folder_name, 'Thermal_Decks');
    assert.deepEqual(sessionA.runtimeErrors, [], `Session A errors: ${sessionA.runtimeErrors.join('; ')}`);
    await sessionA.close();
    sessionA = null;

    // 2. User B opens brand-new browser profile with ZERO clicks -> immediately sees User A's 2 lessons
    sessionB = await launchCdpSession({
      chromeBin,
      url: `${baseUrl}/lessons-learned.html`,
      readySelector: '#llCardsGrid .ll-card',
      viewport: { width: 1366, height: 900 }
    });
    const initB = await sessionB.evalJs(`(() => ({
      isSyncedBar: document.getElementById('llSharedFolderBar')?.classList.contains('is-synced'),
      titles: Array.from(document.querySelectorAll('#llCardsGrid .ll-card .ll-card-title')).map((el) => el.textContent || '').sort(),
      chips: Array.from(document.querySelectorAll('#llLinkedFoldersList .ll-linked-folder-chip')).map((el) => el.textContent || '')
    }))()`);
    assert.equal(initB.isSyncedBar, true);
    assert.deepEqual(initB.titles, ['Summary', 'Thermal Guide']);
    assert.equal(initB.chips.length, 1);
    assert.match(initB.chips[0], /Thermal_Decks/);

    // User B links second folder Reliability_Decks (including colliding Summary.docx)
    await sessionB.evalJs(`(async () => {
      const opfsRoot = await navigator.storage.getDirectory();
      try { await opfsRoot.removeEntry('Reliability_Decks', { recursive: true }); } catch {}
      const relDir = await opfsRoot.getDirectoryHandle('Reliability_Decks', { create: true });
      const writeFile = async (dir, name, text) => {
        const fh = await dir.getFileHandle(name, { create: true });
        const wr = await fh.createWritable();
        await wr.write(new TextEncoder().encode(text));
        await wr.close();
      };
      await writeFile(relDir, 'Vibration_Note.pdf', '%PDF-1.4\\n%Vibration isolation margin test note\\n%%EOF\\n');
      await writeFile(relDir, 'Summary.docx', 'Reliability Decks quarterly summary unique bytes');
      window.showDirectoryPicker = async () => relDir;
      document.getElementById('llBaselineLinkFolderBtn').click();
    })()`);

    await sessionB.waitFor(`
      document.querySelectorAll('#llCardsGrid .ll-card').length === 4 &&
      document.querySelectorAll('#llLinkedFoldersList .ll-linked-folder-chip').length === 2 &&
      document.getElementById('llScanPhaseBanner')?.classList.contains('is-done')
    `, { timeoutMs: 15000, label: 'User B cumulative link of Reliability_Decks' });

    // Close scan modal & verify zero fallback download when editing Vibration_Note.pdf
    await sessionB.evalJs(`(() => {
      document.getElementById('llScanDoneBtn').click();
      window.__capturedDownloadBlobs = [];
      const origCreateUrl = URL.createObjectURL.bind(URL);
      URL.createObjectURL = (blob) => {
        if (blob) window.__capturedDownloadBlobs.push(blob.type || 'unknown');
        return origCreateUrl(blob);
      };
      const cards = Array.from(document.querySelectorAll('#llCardsGrid .ll-card'));
      const vibCard = cards.find((el) => /Vibration Note/i.test(el.textContent || ''));
      if (!vibCard) throw new Error('Could not find Vibration Note card');
      vibCard.querySelector('.ll-edit-btn').click();
    })()`);

    await sessionB.waitFor(`!document.getElementById('llEditorModal')?.hidden`, { timeoutMs: 8000, label: 'Editor modal open' });

    await sessionB.evalJs(`(() => {
      document.getElementById('llEditTitle').value = 'Vibration Isolation Note';
      document.getElementById('llEditCategory').value = 'Reliability';
      document.getElementById('llEditKeyTakeaway').value = 'Verify isolator natural frequency margin.';
      document.getElementById('llEditorForm').requestSubmit();
    })()`);

    await sessionB.waitFor(`
      Array.from(document.querySelectorAll('#llCardsGrid .ll-card')).some((el) =>
        /Vibration Isolation Note/.test(el.textContent || '') &&
        Boolean(el.querySelector('.ll-badge-status.is-verified'))
      )
    `, { timeoutMs: 12000, label: 'Vibration Isolation Note verified card' });

    // Wait briefly to confirm baseline POST settled on disk with zero fallback JSON downloads
    for (let i = 0; i < 40; i += 1) {
      const catJson = await (await fetch(`${baseUrl}/api/lessons/catalog`)).json();
      const vib = Object.values(catJson.catalog.records || {}).find((r) => r.title === 'Vibration Isolation Note');
      if (vib && vib.status === 'verified') break;
      await new Promise((r) => setTimeout(r, 75));
    }
    const downloadsB = await sessionB.evalJs(`window.__capturedDownloadBlobs`);
    assert.deepEqual(downloadsB, []);

    // 3. Keep User B open while User C opens fresh browser profile -> sees all 4 lessons + User B's edits
    sessionC = await launchCdpSession({
      chromeBin,
      url: `${baseUrl}/lessons-learned.html`,
      readySelector: '#llCardsGrid .ll-card',
      viewport: { width: 1366, height: 900 }
    });
    const initC = await sessionC.evalJs(`(() => ({
      count: document.querySelectorAll('#llCardsGrid .ll-card').length,
      chips: Array.from(document.querySelectorAll('#llLinkedFoldersList .ll-linked-folder-chip')).map((el) => el.textContent || ''),
      hasEditedVerified: Array.from(document.querySelectorAll('#llCardsGrid .ll-card')).some((el) =>
        /Vibration Isolation Note/.test(el.textContent || '') &&
        Boolean(el.querySelector('.ll-badge-status.is-verified'))
      ),
      summaryCount: Array.from(document.querySelectorAll('#llCardsGrid .ll-card .ll-card-title')).filter((el) => (el.textContent || '') === 'Summary').length
    }))()`);
    assert.equal(initC.count, 4);
    assert.equal(initC.chips.length, 2);
    assert.equal(initC.hasEditedVerified, true);
    assert.equal(initC.summaryCount, 2);

    // Wait a moment for Session C's EventSource to connect, then edit Thermal Guide in Session B -> auto-updates Session C via SSE
    await new Promise((r) => setTimeout(r, 250));
    await sessionB.evalJs(`(() => {
      const cards = Array.from(document.querySelectorAll('#llCardsGrid .ll-card'));
      const tg = cards.find((el) => /Thermal Guide/.test(el.textContent || ''));
      if (!tg) throw new Error('Thermal Guide card missing in Session B');
      tg.querySelector('.ll-edit-btn').click();
    })()`);
    await sessionB.waitFor(`!document.getElementById('llEditorModal')?.hidden`, { timeoutMs: 6000, label: 'Session B editor for Thermal Guide' });
    await sessionB.evalJs(`(() => {
      document.getElementById('llEditTitle').value = 'Thermal Guide Live Update';
      document.getElementById('llEditorForm').requestSubmit();
    })()`);

    await sessionC.waitFor(
      `Array.from(document.querySelectorAll('#llCardsGrid .ll-card')).some((el) => /Thermal Guide Live Update/.test(el.textContent || ''))`,
      { timeoutMs: 10000, label: 'Session C live SSE auto-update' }
    );

    // Open Editor modal in Session C while Session B saves another edit -> verify deferral banner protects active modal
    await sessionC.evalJs(`(() => {
      const summaryCard = Array.from(document.querySelectorAll('#llCardsGrid .ll-card')).find((el) => /Summary/.test(el.textContent || ''));
      summaryCard.querySelector('.ll-edit-btn').click();
    })()`);
    await sessionC.waitFor(`!document.getElementById('llEditorModal')?.hidden`, { timeoutMs: 6000, label: 'Session C blocking editor open' });

    await new Promise((r) => setTimeout(r, 50));
    await sessionB.evalJs(`(() => {
      const vibCard = Array.from(document.querySelectorAll('#llCardsGrid .ll-card')).find((el) => /Vibration Isolation Note/.test(el.textContent || ''));
      vibCard.querySelector('.ll-edit-btn').click();
    })()`);
    await sessionB.waitFor(`!document.getElementById('llEditorModal')?.hidden`, { timeoutMs: 6000, label: 'Session B editor for Vibration note' });
    await sessionB.evalJs(`(() => {
      document.getElementById('llEditTitle').value = 'Vibration Isolation Live Deferred';
      document.getElementById('llEditorForm').requestSubmit();
    })()`);

    await sessionC.waitFor(
      `!document.getElementById('llLiveUpdateNotice')?.hidden`,
      { timeoutMs: 10000, label: 'Session C live update deferral banner' }
    );
    const stillEditingInC = await sessionC.evalJs(`!document.getElementById('llEditorModal')?.hidden`);
    assert.equal(stillEditingInC, true);

    await sessionC.evalJs(`(() => {
      document.getElementById('llCancelEditorBtn').click();
      document.getElementById('llApplyLiveUpdateBtn').click();
    })()`);
    await sessionC.waitFor(`
      document.getElementById('llLiveUpdateNotice')?.hidden &&
      Array.from(document.querySelectorAll('#llCardsGrid .ll-card')).some((el) => /Vibration Isolation Live Deferred/.test(el.textContent || ''))
    `, { timeoutMs: 10000, label: 'Session C applied deferred live update' });

    assert.deepEqual(sessionB.runtimeErrors, [], `Session B errors: ${sessionB.runtimeErrors.join('; ')}`);
    await sessionB.close();
    sessionB = null;

    // Check Finder Unified Search sees the baselined lessons with zero clicks
    await sessionC.send('Page.navigate', { url: `${baseUrl}/DLA%20MilSpec%20Finder.html` });
    await sessionC.waitFor(
      `document.readyState === 'complete' && Boolean(document.getElementById('globalSearchInput'))`,
      { timeoutMs: 12000, label: 'DLA MilSpec Finder ready' }
    );
    await sessionC.evalJs(`(() => {
      const inp = document.getElementById('globalSearchInput');
      inp.value = 'Vibration Isolation Live Deferred';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sessionC.waitFor(
      `Array.from(document.querySelectorAll('#globalSearchResults .global-search-card')).some((el) => /Vibration Isolation Live Deferred/.test(el.textContent || ''))`,
      { timeoutMs: 10000, label: 'Finder unified search matches baselined lesson' }
    );

    // Navigate back to lessons-learned.html, delete Thermal Guide Live Update, and re-link Thermal_Decks -> stays 3
    await sessionC.send('Page.navigate', { url: `${baseUrl}/lessons-learned.html` });
    await sessionC.waitFor(
      `location.pathname.endsWith('lessons-learned.html') && document.querySelectorAll('#llCardsGrid .ll-card').length === 4`,
      { timeoutMs: 12000, label: 'lessons-learned.html back with 4 cards' }
    );
    await sessionC.evalJs(`(() => {
      const cards = Array.from(document.querySelectorAll('#llCardsGrid .ll-card'));
      const tg = cards.find((el) => /Thermal Guide Live Update/.test(el.textContent || ''));
      if (!tg) throw new Error('Thermal Guide Live Update card missing before delete');
      tg.querySelector('.ll-delete-btn').click();
    })()`);
    await sessionC.waitFor(`!document.getElementById('llDeleteConfirmModal')?.hidden`, { timeoutMs: 6000, label: 'Delete confirm modal' });
    await sessionC.evalJs(`document.getElementById('llConfirmDeleteBtn').click()`);
    await sessionC.waitFor(`document.querySelectorAll('#llCardsGrid .ll-card').length === 3`, { timeoutMs: 10000, label: 'Card count reduced to 3' });

    for (let i = 0; i < 40; i += 1) {
      const st = await (await fetch(`${baseUrl}/api/lessons/status`)).json();
      if (st.stats.total === 3) break;
      await new Promise((r) => setTimeout(r, 75));
    }

    // Re-link Thermal_Decks (contains both Thermal_Guide.docx & Summary.docx) -> still 3 cards (tombstone enforced, zero duplicates)
    await sessionC.evalJs(`(async () => {
      const opfsRoot = await navigator.storage.getDirectory();
      try { await opfsRoot.removeEntry('Thermal_Decks', { recursive: true }); } catch {}
      const thermalDir = await opfsRoot.getDirectoryHandle('Thermal_Decks', { create: true });
      const writeFile = async (dir, name, text) => {
        const fh = await dir.getFileHandle(name, { create: true });
        const wr = await fh.createWritable();
        await wr.write(new TextEncoder().encode(text));
        await wr.close();
      };
      await writeFile(thermalDir, 'Thermal_Guide.docx', 'Thermal design derating guide content');
      await writeFile(thermalDir, 'Summary.docx', 'Thermal Decks executive summary content');
      window.showDirectoryPicker = async () => thermalDir;
      document.getElementById('llBaselineLinkFolderBtn').click();
    })()`);

    await sessionC.waitFor(`
      !document.getElementById('llScanStatusModal')?.hidden &&
      document.getElementById('llScanPhaseBanner')?.classList.contains('is-done')
    `, { timeoutMs: 15000, label: 'User C re-link scan completion' });

    const finalC = await sessionC.evalJs(`(() => ({
      count: document.querySelectorAll('#llCardsGrid .ll-card').length,
      titles: Array.from(document.querySelectorAll('#llCardsGrid .ll-card .ll-card-title')).map((el) => el.textContent || '').sort()
    }))()`);
    assert.equal(finalC.count, 3);
    assert.deepEqual(finalC.titles, ['Summary', 'Summary', 'Vibration Isolation Live Deferred']);

    // Verify #5b: 1-click Server Snapshot Rollback inside #llBackupModal
    const snapBefore = await (await fetch(`${baseUrl}/api/lessons/backups`)).json();
    assert.ok(snapBefore.backups.length >= 1, 'Expected rolling snapshots before rollback test');
    await sessionC.evalJs(`document.getElementById('llOpenBackupModalBtn')?.click() || (document.getElementById('llImportMenuBtn').click(), document.getElementById('llOpenBackupModalBtn').click())`);
    await sessionC.waitFor(`!document.getElementById('llBackupModal')?.hidden && !document.getElementById('llServerBackupsSection')?.hidden && document.querySelectorAll('#llServerBackupsList .ll-deleted-row').length >= 1`, { timeoutMs: 8000, label: 'Server backups listed in modal' });
    const latestSnapBtnOk = await sessionC.evalJs(`(() => {
      const rows = Array.from(document.querySelectorAll('#llServerBackupsList .ll-deleted-row'));
      const fourRow = rows.find((r) => /4 lessons/.test(r.textContent || ''));
      const btn = fourRow ? fourRow.querySelector('button') : null;
      if (!btn) return false;
      btn.click();
      return true;
    })()`);
    assert.equal(latestSnapBtnOk, true);
    await sessionC.waitFor(`/Rolled back server baseline/.test(document.getElementById('llBackupStatus')?.textContent || '')`, { timeoutMs: 8000, label: 'Snapshot rollback confirmation' });
    await sessionC.evalJs(`document.getElementById('llCloseBackupBtn').click()`);
    await sessionC.waitFor(`document.querySelectorAll('#llCardsGrid .ll-card').length === 4`, { timeoutMs: 8000, label: 'Rolled back to 4 cards' });
    const afterRollbackStatus = await (await fetch(`${baseUrl}/api/lessons/status`)).json();
    assert.equal(afterRollbackStatus.stats.total, 4);

    const finalServerStatus = await (await fetch(`${baseUrl}/api/lessons/status`)).json();
    assert.equal(finalServerStatus.stats.total, 4);
    assert.deepEqual(sessionC.runtimeErrors, [], `Session C errors: ${sessionC.runtimeErrors.join('; ')}`);
  } finally {
    if (sessionA) await sessionA.close();
    if (sessionB) await sessionB.close();
    if (sessionC) await sessionC.close();
    await srv.close();
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  }
});
