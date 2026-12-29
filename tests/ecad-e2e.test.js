'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { findChromeBinary, startStaticServer, launchCdpSession } = require('./helpers/chrome-cdp');

const rootDir = path.resolve(__dirname, '..');
const chromeBin = findChromeBinary();

test('Headless Chrome E2E: ECAD Cross-Probe Studio (Demo Package, BOM Compare, DNP Verify, QA Audit, Text Search & Rotation)', {
  skip: !chromeBin && 'No Chrome/Chromium binary available'
}, async () => {
  const { server, port } = await startStaticServer(rootDir, { defaultFile: 'ecad-cross-probe/index.html' });
  let session = null;
  try {
    session = await launchCdpSession({
      chromeBin,
      url: `http://127.0.0.1:${port}/ecad-cross-probe/index.html`,
      viewport: { width: 1440, height: 900 },
      readySelector: '#loadDemoPackageBtn'
    });
    const { evalJs, waitFor, runtimeErrors } = session;

    // 1. Load Sample Package
    await evalJs(`document.getElementById('loadDemoPackageBtn').click()`);
    await waitFor(`document.querySelectorAll('svg').length >= 2 && document.body.innerText.includes('Loaded Sample Package:') && document.body.innerText.includes('5962-8957201EA')`);

    // 2. Open BOM Compare modal -> Demo Rev B vs C -> Part Number Qty Rollup tab -> Close
    await evalJs(`document.getElementById('ecoDiffBtn').click()`);
    await waitFor(`Boolean(document.getElementById('loadDemoBomCompareBtn'))`);
    await evalJs(`document.getElementById('loadDemoBomCompareBtn').click()`);
    await waitFor(`document.body.innerText.includes('+1') && document.body.innerText.includes('R104')`);
    await evalJs(`
      Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('By Part Number Qty Rollup'))?.click();
    `);
    await waitFor(`document.body.innerText.includes('CDR32BP472BKUS')`);
    await evalJs(`
      Array.from(document.querySelectorAll('button')).find(b => b.querySelector('svg.lucide-x'))?.click();
    `);

    // 3. Open DNP Verify modal -> Sample DNP List -> verify conflicts + matched DNP -> Close
    await evalJs(`document.getElementById('openDnpModalBtn').click()`);
    await waitFor(`Boolean(document.getElementById('loadSampleDnpBtn'))`);
    await evalJs(`document.getElementById('loadSampleDnpBtn').click()`);
    await waitFor(`document.body.innerText.includes('BOM Stuff Conflict!') && document.body.innerText.includes('Matched DNP')`);
    await evalJs(`
      Array.from(document.querySelectorAll('button')).find(b => b.querySelector('svg.lucide-x'))?.click();
    `);

    // 4. Open QA Audit modal -> verify orphan R999 -> run diagnostics -> switch to Reconciliation tab -> Close
    await evalJs(`document.getElementById('openAuditModalBtn').click()`);
    await waitFor(`Boolean(document.getElementById('auditReconciliationTabBtn'))`);
    const hasOrphan = await evalJs(`document.body.innerText.includes('R999')`);
    assert.ok(hasOrphan, 'Expected orphan R999 in QA Audit modal');
    await evalJs(`
      document.getElementById('diagRefInput').value = 'R999';
      document.getElementById('diagRefInput').dispatchEvent(new Event('input', { bubbles: true }));
    `);
    await evalJs(`document.getElementById('auditReconciliationTabBtn').click()`);
    await waitFor(`document.body.innerText.includes('BOM Qty vs. RefDes Count Mismatches')`);
    await evalJs(`
      Array.from(document.querySelectorAll('button')).find(b => b.querySelector('svg.lucide-x'))?.click();
    `);

    // 5. DrawingViewer: Full-Text PDF Search, Clean/RefDes/All filter, and Rotate 90° SVG transform
    await evalJs(`
      const inp = document.querySelector('input[placeholder="Find text..."]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(inp, 'R104');
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    `);
    await waitFor(`document.body.innerText.includes('1/')`);

    await evalJs(`
      Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'All')?.click();
      Array.from(document.querySelectorAll('button[title="Rotate 90°"]'))[0]?.click();
    `);
    await waitFor(`
      Array.from(document.querySelectorAll('svg g')).some(g => (g.getAttribute('transform') || '').includes('rotate(90)'))
    `);

    // 6. Select BOM row -> verify PIN decode deep-link in #milSpecInspectorCard
    await evalJs(`
      Array.from(document.querySelectorAll('div')).find(d => d.textContent && d.textContent.includes('5962-8957201EA') && d.className.includes('cursor-pointer'))?.click();
    `);
    await waitFor(`Boolean(document.getElementById('inspectorDecodePinLink'))`);
    const inspectorHref = await evalJs(`document.getElementById('inspectorDecodePinLink').getAttribute('href')`);
    assert.ok(inspectorHref.includes('#tab=tools&decode='), 'Expected #tab=tools&decode= deep-link, got ' + inspectorHref);

    // 7. Send BOM to Pedigree -> verify dla-milspec-active-bom-v1 written
    await evalJs(`
      window.open = (u) => { window._lastOpened = u; return null; };
      document.getElementById('ecadSendToPedigreeBtn').click();
    `);
    const handedOffBom = await evalJs(`JSON.parse(localStorage.getItem('dla-milspec-active-bom-v1') || '{}')`);
    assert.equal(handedOffBom.source, 'ecad-studio');
    assert.ok(handedOffBom.rowCount >= 4 && handedOffBom.text.includes('5962-8957201EA'));

    // 8. Save, list, load, and delete Named Project Session via #projectsMenuBtn
    await evalJs(`document.getElementById('projectsMenuBtn').click()`);
    await waitFor(`Boolean(document.getElementById('saveNamedSessionInput'))`);
    await evalJs(`(() => {
      const inp = document.getElementById('saveNamedSessionInput');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(inp, 'Flight PSU Rev C');
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('saveNamedSessionBtn').click();
    })()`);
    await waitFor(`document.getElementById('projectsMenuDropdown').innerText.includes('Flight PSU Rev C')`);
    await evalJs(`(() => {
      const delBtn = document.querySelector('button[aria-label="Delete Flight PSU Rev C"]');
      if (delBtn) delBtn.click();
    })()`);
    await waitFor(`!document.getElementById('projectsMenuDropdown').innerText.includes('Flight PSU Rev C')`);

    // 9. Ctrl+F is prevented in tri-view, NOT prevented when BomTable is hidden in side-by-side mode
    const ctrlFTriPrevented = await evalJs(`(() => {
      const ev = new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, cancelable: true });
      window.dispatchEvent(ev);
      return ev.defaultPrevented;
    })()`);
    assert.equal(ctrlFTriPrevented, true);

    await evalJs(`
      Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Side-by-Side'))?.click();
    `);
    await waitFor(`!document.getElementById('ecadSendToPedigreeBtn')`);
    const ctrlFSidePrevented = await evalJs(`(() => {
      const ev = new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, cancelable: true });
      window.dispatchEvent(ev);
      return ev.defaultPrevented;
    })()`);
    assert.equal(ctrlFSidePrevented, false);

    // 10. Explicit BOM/Schematic/PBA drop overlay opens cleanly and closes on Escape
    await evalJs(`(() => {
      const rootDiv = document.querySelector('div.h-screen');
      const ev = new DragEvent('dragenter', { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'dataTransfer', { value: { types: ['Files'] } });
      rootDiv.dispatchEvent(ev);
    })()`);
    await waitFor(`Boolean(document.getElementById('dropZoneBom') && document.getElementById('dropZoneSchematic') && document.getElementById('dropZonePba'))`);
    await evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
    await waitFor(`!document.getElementById('dropZoneBom')`);

    // 10b. ExportGateway redaction policy blocks PDF-bearing workspace JSON fail-closed
    await evalJs(`document.getElementById('ecadRedactionToggleBtn').click()`);
    await waitFor(`document.getElementById('ecadRedactionToggleBtn').getAttribute('aria-pressed') === 'true'`);
    await evalJs(`(() => {
      const sel = document.getElementById('ecadClassificationSelect');
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
      setter.call(sel, 'ITAR');
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await waitFor(`document.getElementById('ecadClassificationSelect').value === 'ITAR'`);
    await evalJs(`document.getElementById('ecadExportWorkspaceBtn').click()`);
    await waitFor(`(document.getElementById('ecadExportNotice')?.textContent || '').includes('blocked in fail-closed mode')`);
    await evalJs(`document.getElementById('ecadRedactionToggleBtn').click()`);
    await waitFor(`document.getElementById('ecadRedactionToggleBtn').getAttribute('aria-pressed') === 'false'`);

    // 11. #importBom=1 hash handoff imports Active Project BOM on launch
    await evalJs(`
      localStorage.setItem('dla-milspec-active-bom-v1', JSON.stringify({
        version: 1,
        source: 'pedigree',
        fileName: 'handoff.csv',
        text: 'RefDes,Part Number,Qty\\nC99,M3253506E2Z105KRTB,2',
        rowCount: 1,
        updatedAt: new Date().toISOString()
      }));
    `);
    await session.send('Page.navigate', {
      url: `http://127.0.0.1:${port}/ecad-cross-probe/index.html?handoff=1#importBom=1`
    });
    await waitFor(`Boolean(document.getElementById('loadDemoPackageBtn')) && document.body.innerText.includes('M3253506E2Z105KRTB')`);

    assert.deepEqual(runtimeErrors, [], 'Unexpected browser console/runtime errors: ' + runtimeErrors.join(' | '));
  } finally {
    if (session) await session.close();
    server.close();
  }
});
