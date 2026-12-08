'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { findChromeBinary, startStaticServer, launchCdpSession } = require('./helpers/chrome-cdp');

const rootDir = path.resolve(__dirname, '..');
const chromeBin = findChromeBinary();

test('Headless Chrome E2E: Lessons Learned subpage works offline over file:// and HTTP with search, AI curation & folder scan', {
  skip: !chromeBin && 'No Chrome/Chromium binary available'
}, async () => {
  // 1. Verify direct file:// opening works with zero CORS errors or network backend
  const fileUrl = 'file://' + encodeURI(path.join(rootDir, 'lessons-learned.html'));
  let fileSession = null;
  try {
    fileSession = await launchCdpSession({
      chromeBin,
      url: fileUrl,
      readySelector: '#llCardsGrid .ll-card',
      viewport: { width: 1366, height: 900 }
    });
    const fileOut = await fileSession.evalJs(`(() => {
      const openEl = document.querySelector('#llCardsGrid .ll-card .ll-open-file-btn');
      return {
        cardCount: document.querySelectorAll('#llCardsGrid .ll-card').length,
        needsBannerText: document.getElementById('llNeedsQueueCount')?.textContent || '',
        hasGlobalCatalog: Boolean(window.LESSONS_CATALOG && Object.keys(window.LESSONS_CATALOG.records || {}).length === 3),
        firstOpenTag: openEl ? openEl.tagName : '',
        firstOpenHref: openEl ? (openEl.getAttribute('href') || '') : ''
      };
    })()`);
    assert.equal(fileOut.hasGlobalCatalog, true);
    assert.equal(fileOut.cardCount, 3);
    assert.match(fileOut.needsBannerText, /1 file needs metadata/);
    assert.equal(fileOut.firstOpenTag, 'A');
    assert.match(fileOut.firstOpenHref, /^file:\/\/fileserver\/Engineering\/Presentations\//);
    assert.deepEqual(fileSession.runtimeErrors, [], `Unexpected file:// errors: ${fileSession.runtimeErrors.join('; ')}`);
  } finally {
    if (fileSession) await fileSession.close();
  }

  // 2. Verify full interactive workflows over HTTP (Search, Filters, AI Paste-In, Save Contribution, Folder Scan, Theme, Open & Preview)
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

    const result = await evalJs(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const out = {};

      // Mock clipboard to capture UNC copy & AI prompt deterministically
      window.__copiedTexts = [];
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (text) => {
            window.__copiedTexts.push(String(text));
          }
        }
      });

      // A. Search inside extracted_text ("solder balls")
      const searchIn = document.getElementById('llSearchInput');
      searchIn.value = 'solder balls';
      searchIn.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(30);
      out.searchMatchCount = document.querySelectorAll('#llCardsGrid .ll-card').length;
      out.snippetText = document.querySelector('.ll-card-snippet')?.textContent || '';

      // Reset filters
      document.getElementById('llResetFiltersBtn').click();
      await sleep(30);
      out.afterResetCount = document.querySelectorAll('#llCardsGrid .ll-card').length;

      // B. Copy UNC Path
      document.querySelector('.ll-copy-unc-btn').click();
      await sleep(30);
      out.uncToast = document.getElementById('llToastMessage')?.textContent || '';
      out.uncCopiedValue = window.__copiedTexts[0] || '';

      // C. Mock writable showDirectoryPicker before editing & scanning
      window.__writtenContributions = {};
      const fakeNewPptxBytes = new TextEncoder().encode('fake pptx stream for sha256 verification');
      const fakeRootHandle = {
        name: 'Presentations_Share',
        async *values() {
          yield {
            kind: 'file',
            name: 'New_Board_Stain_Lesson.pptx',
            async getFile() {
              return {
                name: 'New_Board_Stain_Lesson.pptx',
                lastModified: Date.UTC(2026, 11, 7, 12, 0, 0),
                async arrayBuffer() {
                  return fakeNewPptxBytes.buffer;
                }
              };
            }
          };
          yield {
            kind: 'file',
            name: '~$IgnoreTempLock.pptx',
            async getFile() {
              throw new Error('Should not read lock files');
            }
          };
        },
        async getDirectoryHandle(name) {
          return {
            async getFileHandle(fname) {
              return {
                async createWritable() {
                  return {
                    async write(data) {
                      window.__writtenContributions[name + '/' + fname] = String(data);
                    },
                    async close() {}
                  };
                }
              };
            }
          };
        }
      };
      window.showDirectoryPicker = async () => fakeRootHandle;

      // Run Scan Folder for New Files
      document.getElementById('llScanFolderBtn').click();
      await sleep(180);
      out.cardsAfterScan = document.querySelectorAll('#llCardsGrid .ll-card').length;
      out.needsCountAfterScan = document.getElementById('llCountNeeds')?.textContent || '';
      out.scanToast = document.getElementById('llToastMessage')?.textContent || '';

      // D. Filter to Needs Metadata queue, open Editor on scanned file, Copy AI Prompt & Paste AI JSON
      document.getElementById('llOpenNeedsQueueBtn').click();
      await sleep(40);
      out.queueFilteredCount = document.querySelectorAll('#llCardsGrid .ll-card').length;

      const scannedCard = Array.from(document.querySelectorAll('#llCardsGrid .ll-card')).find((c) => /New Board Stain Lesson/i.test(c.textContent || ''));
      if (scannedCard) {
        scannedCard.querySelector('.ll-edit-btn').click();
        await sleep(40);
      }
      out.modalOpen = !document.getElementById('llEditorModal').hidden;
      document.getElementById('llCopyAiPromptBtn').click();
      await sleep(30);
      out.aiPromptCopied = window.__copiedTexts.some((t) => /JSON/.test(t) && /New_Board_Stain_Lesson\.pptx/.test(t));

      document.getElementById('llAiJsonInput').value = [
        '\`\`\`json',
        '{',
        '  "title": "Clean Flux Residue Prevention Under QFNs",',
        '  "category": "Manufacturing",',
        '  "program_or_system": "Avionics Controller",',
        '  "topic_or_component": "QFN No-Clean Flux SIR",',
        '  "root_cause": "Inadequate wash clearance under low-standoff QFN pads.",',
        '  "key_takeaway": "Run Ion Chromatography & SIR coupon verification per J-STD-001ES.",',
        '  "ai_summary": "Verified manufacturing cleaning protocol.",',
        '  "tags": ["qfn", "flux-residue", "j-std-001"]',
        '}',
        '\`\`\`'
      ].join('\\n');
      document.getElementById('llApplyAiJsonBtn').click();
      await sleep(30);
      out.appliedTitle = document.getElementById('llEditTitle').value;
      out.appliedCategory = document.getElementById('llEditCategory').value;

      document.getElementById('llSaveMetadataBtn').click();
      await sleep(100);
      out.modalClosedAfterSave = document.getElementById('llEditorModal').hidden;
      out.needsCountAfterSave = document.getElementById('llCountNeeds')?.textContent || '';
      out.writtenContribKeys = Object.keys(window.__writtenContributions);

      // E. Theme switch persists globally to dla-milspec-theme-v1
      const tSel = document.getElementById('llThemeSelect');
      tSel.value = 'console';
      tSel.dispatchEvent(new Event('change', { bubbles: true }));
      out.themeAttr = document.documentElement.getAttribute('data-theme');
      out.storedTheme = localStorage.getItem('dla-milspec-theme-v1');

      // F. Compatibility drive picker button & Scan Help banner recovery when showDirectoryPicker fails/aborts
      out.hasCompatBtn = Boolean(document.getElementById('llCompatScanBtn'));
      out.helpBannerInitiallyHidden = Boolean(document.getElementById('llScanHelpBanner')?.hidden);

      window.showDirectoryPicker = async () => {
        throw new DOMException('Abort', 'AbortError');
      };
      document.getElementById('llScanFolderBtn').click();
      await sleep(60);
      out.helpBannerAfterAbort = Boolean(document.getElementById('llScanHelpBanner')?.hidden);
      out.hasCompatInlineBtn = Boolean(document.getElementById('llCompatScanInlineBtn'));

      document.getElementById('llDismissScanHelpBtn').click();
      await sleep(20);
      out.helpBannerAfterDismiss = Boolean(document.getElementById('llScanHelpBanner')?.hidden);

      window.showDirectoryPicker = async () => {
        throw new DOMException("Can't open this folder because it contains system files.", 'SecurityError');
      };
      document.getElementById('llScanFolderBtn').click();
      await sleep(60);
      out.helpBannerAfterSecurityErr = Boolean(document.getElementById('llScanHelpBanner')?.hidden);
      out.securityErrToast = document.getElementById('llToastMessage')?.textContent || '';

      const compatInput = document.getElementById('llFallbackDirInput');
      const dt = new DataTransfer();
      const compatFile = new File(['Drive root PPTX notes'], 'DriveRoot_SystemCheck.pptx', {
        type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
      });
      dt.items.add(compatFile);
      compatInput.files = dt.files;
      compatInput.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(140);
      out.needsCardsAfterCompatScan = document.querySelectorAll('#llCardsGrid .ll-card').length;
      out.needsCountAfterCompatScan = document.getElementById('llCountNeeds')?.textContent || '';
      out.helpBannerAfterCompatScan = Boolean(document.getElementById('llScanHelpBanner')?.hidden);
      document.getElementById('llResetFiltersBtn').click();
      await sleep(40);
      out.cardsAfterCompatScan = document.querySelectorAll('#llCardsGrid .ll-card').length;

      // G. Open File guidance over HTTP, Preview Modal slide inspection, Live PDF Blob Open/Preview, and Base UNC update
      const catalogCard = Array.from(document.querySelectorAll('#llCardsGrid .ll-card')).find((c) => /MLCC Flex Cracking/i.test(c.textContent || ''));
      if (catalogCard) {
        catalogCard.querySelector('.ll-open-file-btn').click();
        await sleep(30);
      }
      out.openHelpVisibleAfterClick = !document.getElementById('llOpenHelpBanner')?.hidden;
      out.openHelpPath = document.getElementById('llOpenHelpPath')?.textContent || '';
      document.getElementById('llDismissOpenHelpBtn').click();
      await sleep(20);
      out.openHelpHiddenAfterDismiss = Boolean(document.getElementById('llOpenHelpBanner')?.hidden);

      if (catalogCard) {
        catalogCard.querySelector('.ll-preview-btn').click();
        await sleep(40);
      }
      out.previewModalOpen = !document.getElementById('llPreviewModal')?.hidden;
      out.previewSlidesCount = document.querySelectorAll('#llPreviewContent .ll-extract-page').length;
      document.getElementById('llClosePreviewBtn').click();
      await sleep(20);
      out.previewModalClosed = Boolean(document.getElementById('llPreviewModal')?.hidden);

      // Scan a live .pdf via compat input, open PDF blob, and preview live PDF iframe
      const dtPdf = new DataTransfer();
      dtPdf.items.add(new File(['%PDF-1.4\\n%test-pdf'], 'Live_DPA_Report.pdf', { type: 'application/pdf' }));
      compatInput.files = dtPdf.files;
      compatInput.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(140);

      const livePdfCard = Array.from(document.querySelectorAll('#llCardsGrid .ll-card')).find((c) => /Live DPA Report/i.test(c.textContent || ''));
      out.livePdfButtonLabel = livePdfCard?.querySelector('.ll-open-file-btn')?.textContent || '';
      window.__openedBlobUrls = [];
      const origWindowOpen = window.open;
      window.open = (u) => { window.__openedBlobUrls.push(String(u)); return {}; };
      if (livePdfCard) {
        livePdfCard.querySelector('.ll-open-file-btn').click();
        await sleep(50);
      }
      window.open = origWindowOpen;
      out.openedPdfBlobUrl = window.__openedBlobUrls[0] || '';

      if (livePdfCard) {
        livePdfCard.querySelector('.ll-preview-btn').click();
        await sleep(80);
      }
      out.pdfFrameSrc = document.querySelector('#llPreviewContent iframe.ll-pdf-frame')?.getAttribute('src') || '';
      document.getElementById('llClosePreviewBtn').click();
      await sleep(20);

      // Update Base Folder / UNC to F:\Presentations and verify live cards reflect it
      document.getElementById('llUncBaseInput').value = 'F:\\\\Presentations';
      document.getElementById('llSaveUncBtn').click();
      await sleep(40);
      out.updatedFirstUnc = document.querySelector('#llCardsGrid .ll-card .ll-unc-row')?.textContent || '';

      return out;
    })()`);

    assert.equal(result.searchMatchCount, 1);
    assert.match(result.snippetText, /solder balls/i);
    assert.equal(result.afterResetCount, 3);
    assert.match(result.uncToast, /Copied UNC path/);
    assert.match(result.uncCopiedValue, /^\\\\/);
    assert.equal(result.cardsAfterScan, 4);
    assert.equal(result.needsCountAfterScan, '2');
    assert.match(result.scanToast, /1 new Need Metadata/);
    assert.equal(result.queueFilteredCount, 2);
    assert.equal(result.modalOpen, true);
    assert.equal(result.aiPromptCopied, true);
    assert.equal(result.appliedTitle, 'Clean Flux Residue Prevention Under QFNs');
    assert.equal(result.appliedCategory, 'Manufacturing');
    assert.equal(result.modalClosedAfterSave, true);
    assert.equal(result.needsCountAfterSave, '1');
    assert.equal(result.writtenContribKeys.length, 1);
    assert.match(result.writtenContribKeys[0], /^_contributions\/[0-9a-f]{64}_\d{8}T\d{6}Z\.json$/);
    assert.equal(result.themeAttr, 'console');
    assert.equal(result.storedTheme, 'console');
    assert.equal(result.hasCompatBtn, true);
    assert.equal(result.helpBannerInitiallyHidden, true);
    assert.equal(result.helpBannerAfterAbort, false);
    assert.equal(result.hasCompatInlineBtn, true);
    assert.equal(result.helpBannerAfterDismiss, true);
    assert.equal(result.helpBannerAfterSecurityErr, false);
    assert.match(result.securityErrToast, /Browse Drive \/ Share/);
    assert.equal(result.needsCardsAfterCompatScan, 2);
    assert.equal(result.needsCountAfterCompatScan, '2');
    assert.equal(result.cardsAfterCompatScan, 5);
    assert.equal(result.helpBannerAfterCompatScan, true);
    assert.equal(result.openHelpVisibleAfterClick, true);
    assert.match(result.openHelpPath, /^\\\\fileserver\\/);
    assert.equal(result.openHelpHiddenAfterDismiss, true);
    assert.equal(result.previewModalOpen, true);
    assert.equal(result.previewSlidesCount, 4);
    assert.equal(result.previewModalClosed, true);
    assert.equal(result.livePdfButtonLabel, 'Open PDF ↗');
    assert.match(result.openedPdfBlobUrl, /^blob:/);
    assert.match(result.pdfFrameSrc, /^blob:/);
    assert.match(result.updatedFirstUnc, /^F:\\Presentations\\/);
    assert.deepEqual(runtimeErrors, [], `Unexpected browser errors: ${runtimeErrors.join('; ')}`);
  } finally {
    if (session) await session.close();
    server.close();
  }
});
