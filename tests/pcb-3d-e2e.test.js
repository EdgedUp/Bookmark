'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { findChromeBinary, startStaticServer, launchCdpSession } = require('./helpers/chrome-cdp');

const rootDir = path.resolve(__dirname, '..');
const chromeBin = findChromeBinary();

test('Headless Chrome E2E: 3D IPC-2581 PCB Viewer (WASM convert, BOM cross-probe, Stackup, Multi-Net, Measure, Annotations, Ctrl+K, Theme & BOM Handoff)', {
  skip: !chromeBin && 'No Chrome/Chromium binary available'
}, async () => {
  const { server, port } = await startStaticServer(rootDir, { defaultFile: 'pcb-3d-viewer/index.html' });
  let session = null;
  try {
    session = await launchCdpSession({
      chromeBin,
      url: `http://127.0.0.1:${port}/pcb-3d-viewer/index.html?backend=webgl`,
      viewport: { width: 1440, height: 900 },
      readySelector: '#pcbEmptyState',
      readyTimeoutMs: 20000,
      disableGpu: false,
      extraArgs: [
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist'
      ]
    });
    const { evalJs, waitFor, runtimeErrors } = session;

    // 1. Load minimal-2layer.xml via client-side WASM Web Worker
    await evalJs(`document.querySelector('[data-sample-btn="minimal-2layer"]').click()`);
    await waitFor(`document.querySelector('board-viewer')?.loaded === true && document.querySelectorAll('#bomCrossProbeTable tbody tr').length >= 1`, 30000);

    // 2. Load real Altium LDO-PCB.cvg sample
    await evalJs(`(() => {
      const sel = document.getElementById('sampleBoardSelect');
      sel.value = 'altium-ldo-pcb';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await waitFor(`document.querySelectorAll('#bomCrossProbeTable tbody tr').length >= 2 && (document.querySelector('#pcbToast')?.textContent || '').includes('LDO-PCB')`, 45000);

    // 3. BOM cross-probe row click syncs 3D viewer selection & details card
    const selectedCompId = await evalJs(`(() => {
      const row = document.querySelector('#bomCrossProbeTable tbody tr');
      const id = row.getAttribute('data-component-id');
      row.click();
      return id;
    })()`);
    assert.ok(selectedCompId && selectedCompId.startsWith('cmp/'), `Expected cmp/* ID, got ${selectedCompId}`);
    await waitFor(`document.querySelector('board-viewer').selection === ${JSON.stringify(selectedCompId)} && Boolean(document.getElementById('elementDetailsCard'))`, 10000);

    // 4. Send BOM to Active Project BOM handoff key
    await evalJs(`document.getElementById('bomSendToFinderBtn').click()`);
    const activeBom = await evalJs(`JSON.parse(localStorage.getItem('dla-milspec-active-bom-v1') || '{}')`);
    assert.equal(activeBom.source, 'pcb-3d-viewer');
    assert.ok(activeBom.rowCount >= 2 && activeBom.text.includes('RefDes'));

    // 5. 2D Stackup Cross-Section click toggles 3D layer visibility
    await evalJs(`document.getElementById('pcbTab-stackup').click()`);
    await waitFor(`Boolean(document.getElementById('stackupCrossSectionSvg'))`, 10000);
    const layerToggleResult = await evalJs(`(() => {
      const viewer = document.querySelector('board-viewer');
      const g = document.querySelector('#stackupCrossSectionSvg g[data-layer-id]');
      const layerId = g.getAttribute('data-layer-id');
      const before = viewer.layers.find(l => l.id === layerId)?.visible;
      g.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      const after = viewer.layers.find(l => l.id === layerId)?.visible;
      // Restore layer
      g.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      return { layerId, before, after };
    })()`);
    assert.notEqual(layerToggleResult.before, layerToggleResult.after, 'Stackup SVG click should toggle 3D layer visibility');

    // 6. Multi-Net Highlighting with 2 distinct colors simultaneously
    await evalJs(`document.getElementById('pcbTab-nets').click()`);
    await waitFor(`document.querySelectorAll('[data-net-row]').length >= 2`, 10000);
    await evalJs(`document.querySelectorAll('[data-net-row] > button:first-child')[0].click()`);
    await waitFor(`document.querySelectorAll('[data-highlighted-net]').length === 1`, 5000);
    await evalJs(`document.querySelectorAll('[data-net-row] > button:first-child')[1].click()`);
    await waitFor(`document.querySelectorAll('[data-highlighted-net]').length === 2`, 5000);
    const netColors = await evalJs(`Array.from(document.querySelectorAll('[data-highlighted-net] input[type="color"]')).map(i => i.value)`);
    assert.equal(netColors.length, 2, 'Expected 2 simultaneously highlighted nets');
    assert.notEqual(netColors[0], netColors[1], `Expected distinct highlight colors, got ${netColors.join(', ')}`);

    // 7. Measurement mode computes distance and switches mm <-> mil
    await evalJs(`document.getElementById('pcbTab-measure').click()`);
    await waitFor(`Boolean(document.getElementById('measureModeToggleBtn'))`, 10000);
    await evalJs(`document.getElementById('measureModeToggleBtn').click()`);
    await waitFor(`document.getElementById('measureModeToggleBtn').getAttribute('aria-pressed') === 'true'`, 5000);
    await evalJs(`(() => {
      const v = document.querySelector('board-viewer');
      const cmps = v.ids('component');
      v.dispatchEvent(new CustomEvent('bui-select', { detail: v.info(cmps[0]), bubbles: true, composed: true }));
      v.dispatchEvent(new CustomEvent('bui-select', { detail: v.info(cmps[1]), bubbles: true, composed: true }));
    })()`);
    await waitFor(`Boolean(document.getElementById('activeMeasurementCard'))`, 10000);
    const mmText = await evalJs(`document.getElementById('activeMeasurementCard').textContent`);
    assert.match(mmText, /mm/);
    await evalJs(`document.getElementById('measureUnitMilBtn').click()`);
    await waitFor(`document.getElementById('activeMeasurementCard').textContent.includes('mil')`, 5000);

    // Exit measurement mode before creating review annotation pin
    await evalJs(`document.getElementById('measureModeToggleBtn').click()`);
    await waitFor(`document.getElementById('measureModeToggleBtn').getAttribute('aria-pressed') === 'false'`, 5000);

    // 8. Design Review Annotations pin creation renders anchored <Widget> and persists
    await evalJs(`document.getElementById('pcbTab-annotations').click()`);
    await waitFor(`Boolean(document.getElementById('annotationTitleInput'))`, 10000);
    await evalJs(`(() => {
      const v = document.querySelector('board-viewer');
      const cmp = v.ids('component')[0];
      v.dispatchEvent(new CustomEvent('bui-select', { detail: v.info(cmp), bubbles: true, composed: true }));
    })()`);
    await waitFor(`!document.getElementById('addAnnotationBtn').disabled`, 5000);
    await evalJs(`(() => {
      const inp = document.getElementById('annotationTitleInput');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(inp, 'Check fillet');
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await evalJs(`document.getElementById('addAnnotationBtn').click()`);
    await waitFor(`document.querySelectorAll('[data-annotation-widget]').length >= 1`, 10000);
    const storedAnnCount = await evalJs(`(() => {
      const keys = Object.keys(localStorage).filter(k => k.startsWith('dla-pcb3d-annotations-v1:'));
      return keys.length ? JSON.parse(localStorage.getItem(keys[0]) || '[]').length : 0;
    })()`);
    assert.ok(storedAnnCount >= 1, 'Expected annotation persisted in localStorage');

    // 9. Ctrl+K Command Palette opens and searches components/nets
    await evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }))`);
    await waitFor(`Boolean(document.getElementById('pcbCommandPalette'))`, 5000);
    await evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await waitFor(`!document.getElementById('pcbCommandPalette')`, 5000);

    // 10. Theme toggle syncs dla-milspec-theme-v1
    const beforeTheme = await evalJs(`document.documentElement.dataset.theme`);
    await evalJs(`document.getElementById('pcbThemeToggleBtn').click()`);
    const afterTheme = await evalJs(`({ attr: document.documentElement.dataset.theme, stored: localStorage.getItem('dla-milspec-theme-v1') })`);
    assert.notEqual(beforeTheme, afterTheme.attr);
    assert.equal(afterTheme.stored, afterTheme.attr);

    assert.deepEqual(runtimeErrors, [], `Unexpected runtime errors: ${runtimeErrors.join('; ')}`);
  } finally {
    if (session) await session.close();
    server.close();
  }
});
