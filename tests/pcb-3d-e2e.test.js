'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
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
    const TAB_TO_WORKSPACE = {
      bom: 'explore', layers: 'explore', stackup: 'explore', models: 'explore',
      connectivity: 'signals', nets: 'signals', signals: 'signals',
      drc: 'verify', measure: 'verify', diff: 'verify', conformance: 'verify',
      review: 'review', annotations: 'review', assembly: 'review', present: 'review',
      stats: 'info', performance: 'info',
    };
    const openTab = async (tabId) => {
      const wsId = TAB_TO_WORKSPACE[tabId];
      await evalJs(`(() => {
        if (!document.getElementById('pcbTab-${tabId}')) {
          document.getElementById('pcbWorkspace-${wsId}').click();
        }
      })()`);
      await waitFor(`Boolean(document.getElementById('pcbTab-${tabId}'))`, 5000);
      await evalJs(`document.getElementById('pcbTab-${tabId}').click()`);
    };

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

    // 2b. Warning Debugger opens from toolbar, expands XML source, and exports uncapped diagnostics
    await waitFor(`Boolean(document.getElementById('warningsMenuBtn'))`, 10000);
    await evalJs(`document.getElementById('warningsMenuBtn').click()`);
    await waitFor(`Boolean(document.querySelector('#warningsDrawer [data-warning-row]'))`, 10000);
    const warningCounts = await evalJs(`(() => {
      const panel = document.getElementById('warningsDrawer');
      return {
        unique: Number(panel.getAttribute('data-unique-warnings')),
        total: Number(panel.getAttribute('data-total-occurrences')),
        text: document.getElementById('warningsDrawerCounts')?.textContent || '',
      };
    })()`);
    assert.ok(warningCounts.unique > 0, `Expected LDO sample warnings, got ${JSON.stringify(warningCounts)}`);
    assert.ok(warningCounts.total >= warningCounts.unique);
    assert.match(warningCounts.text, /unique warnings/);
    await evalJs(`document.querySelector('#warningsDrawer [data-warning-expand]').click()`);
    await waitFor(`Boolean(document.querySelector('#warningsDrawer [data-warning-snippet]'))`, 5000);
    const snippetText = await evalJs(`document.querySelector('#warningsDrawer [data-warning-snippet]').textContent`);
    assert.match(snippetText, /\d+/);
    const diagnosticExports = await evalJs(`(async () => {
      const blobs = [];
      const originalCreate = URL.createObjectURL;
      const originalClick = HTMLAnchorElement.prototype.click;
      URL.createObjectURL = (blob) => { blobs.push(blob); return 'blob:diagnostic-test'; };
      HTMLAnchorElement.prototype.click = function () {};
      try {
        for (const kind of ['json', 'markdown', 'csv']) {
          document.querySelector('#warningsDrawer [data-diagnostic-export="' + kind + '"]').click();
        }
        return await Promise.all(blobs.map((blob) => blob.text()));
      } finally {
        URL.createObjectURL = originalCreate;
        HTMLAnchorElement.prototype.click = originalClick;
      }
    })()`);
    assert.equal(JSON.parse(diagnosticExports[0]).uniqueWarningCount, warningCounts.unique);
    assert.match(diagnosticExports[1], /PCB Conversion Debug Report/);
    assert.match(diagnosticExports[2], /^occurrences,line,offset,source,resolution,message,source_line/);
    await evalJs(`document.querySelector('#warningsDrawer button[aria-label="Close Warning Debugger"]').click()`);
    await waitFor(`!document.getElementById('warningsDrawer')`, 5000);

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
    await waitFor(`Boolean(document.querySelector('[data-testid="bom-import-sync-menu-btn"]'))`, 10000);
    await evalJs(`document.querySelector('[data-testid="bom-import-sync-menu-btn"]').click()`);
    await waitFor(`Boolean(document.getElementById('bomSendToFinderBtn'))`, 10000);
    await evalJs(`document.getElementById('bomSendToFinderBtn').click()`);
    const activeBom = await evalJs(`JSON.parse(localStorage.getItem('dla-milspec-active-bom-v1') || '{}')`);
    assert.equal(activeBom.source, 'pcb-3d-viewer');
    assert.ok(activeBom.rowCount >= 2 && activeBom.text.includes('RefDes'));

    // 5. 2D Stackup Cross-Section click toggles 3D layer visibility
    await openTab('stackup');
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
    await openTab('nets');
    await waitFor(`document.querySelectorAll('[data-net-row]').length >= 2`, 10000);
    await evalJs(`document.querySelectorAll('[data-net-row] > button:first-child')[0].click()`);
    await waitFor(`document.querySelectorAll('[data-highlighted-net]').length === 1`, 5000);
    await evalJs(`document.querySelectorAll('[data-net-row] > button:first-child')[1].click()`);
    await waitFor(`document.querySelectorAll('[data-highlighted-net]').length === 2`, 5000);
    const netColors = await evalJs(`Array.from(document.querySelectorAll('[data-highlighted-net] input[type="color"]')).map(i => i.value)`);
    assert.equal(netColors.length, 2, 'Expected 2 simultaneously highlighted nets');
    assert.notEqual(netColors[0], netColors[1], `Expected distinct highlight colors, got ${netColors.join(', ')}`);

    // 7. Measurement mode computes distance and switches mm <-> mil
    await openTab('measure');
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
    await openTab('annotations');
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
      const keys = Object.keys(localStorage).filter(k => /^dla-pcb3d::v1::annotations::[0-9a-f]{64}$/i.test(k));
      if (!keys.length) return 0;
      const parsed = JSON.parse(localStorage.getItem(keys[0]) || '{}');
      const list = parsed && parsed.v === 1 && Array.isArray(parsed.data) ? parsed.data : [];
      return list.length;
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

    // 11. Finish & Realism appearance panel updates PBR presets on <board-viewer>
    await evalJs(`document.getElementById('finishPanelBtn').click()`);
    await waitFor(`Boolean(document.getElementById('appearancePanel'))`, 5000);
    await evalJs(`document.querySelector('[data-pad-finish="enig"]').click()`);
    await evalJs(`document.querySelector('[data-mask-preset="matte-black"]').click()`);
    await evalJs(`document.getElementById('fiberglassWeaveToggle').click()`);
    const appearance = await evalJs(`document.querySelector('board-viewer').appearance`);
    assert.equal(appearance.padFinish, 'enig');
    assert.equal(appearance.solderMaskPreset, 'matte-black');
    assert.equal(appearance.fiberglassWeave, false);
    await evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await waitFor(`!document.getElementById('appearancePanel')`, 5000);

    // 12. Ctrl+K > super-queries execute explode and pad finish commands
    const runSuperQuery = async (cmd) => {
      await evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }))`);
      await waitFor(`Boolean(document.getElementById('pcbCommandPaletteInput'))`, 5000);
      await evalJs(`(() => {
        const inp = document.getElementById('pcbCommandPaletteInput');
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(inp, ${JSON.stringify(cmd)});
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      await waitFor(`(document.querySelector('#pcbCommandPalette ul li button')?.textContent || '').includes(${JSON.stringify(cmd)})`, 5000);
      await evalJs(`document.getElementById('pcbCommandPaletteInput').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`);
      await waitFor(`!document.getElementById('pcbCommandPalette')`, 5000);
    };
    await runSuperQuery('>explode 50%');
    assert.equal(await evalJs(`document.querySelector('board-viewer').explode`), 0.5);
    await runSuperQuery('>finish hasl');
    assert.equal(await evalJs(`document.querySelector('board-viewer').appearance.padFinish`), 'hasl');

    // 13. Shareable URL hash serializes sample, camera, nets, explode, and finish
    await evalJs(`document.getElementById('shareViewBtn').click()`);
    await waitFor(`window.location.hash.includes('exp=50')`, 5000);
    const shareHash = await evalJs(`window.location.hash`);
    assert.match(shareHash, /sample=/);
    assert.match(shareHash, /cam=/);
    assert.match(shareHash, /exp=50/);
    assert.match(shareHash, /fin=hasl/);
    assert.match(shareHash, /nets=/);

    // 14. Expanded export pipeline: transparent PNG capture, menu items, and element coords copy
    const pngUrl = await evalJs(`document.querySelector('board-viewer').capturePng({ transparent: true, scale: 1 })`);
    assert.ok(typeof pngUrl === 'string' && pngUrl.startsWith('data:image/png;base64,') && pngUrl.length > 500, 'Expected valid PNG data URL');
    await evalJs(`document.getElementById('exportMenuBtn').click()`);
    await waitFor(`Boolean(document.getElementById('exportMenuDropdown'))`, 5000);
    const exportKinds = await evalJs(`Array.from(document.querySelectorAll('#exportMenuDropdown [data-export-kind]')).map(b => b.getAttribute('data-export-kind'))`);
    for (const kind of ['png-transparent', 'png', 'glb', 'bom-csv', 'bom-xls', 'netlist-json', 'netlist-csv', 'coords-csv']) {
      assert.ok(exportKinds.includes(kind), `Expected export menu item ${kind}`);
    }
    const cardState = await evalJs(`({
      text: document.getElementById('elementDetailsCard')?.textContent || '',
      hasCopyBtn: Boolean(document.getElementById('copyElementCoordsBtn')),
    })`);
    assert.match(cardState.text, /Center X, Y, Z/);
    assert.equal(cardState.hasCopyBtn, true);

    // 15. (#3) Section & Explode popover + cross-section clipping plane + >slice off
    await evalJs(`document.getElementById('sectionPanelBtn').click()`);
    await waitFor(`Boolean(document.getElementById('sectionPanel'))`, 5000);
    assert.equal(await evalJs(`Boolean(document.getElementById('inspectorResizeHandle'))`), true, 'missing #inspectorResizeHandle');
    assert.equal(await evalJs(`Boolean(document.getElementById('sliceAtSelectedBtn'))`), true, 'missing #sliceAtSelectedBtn');
    await evalJs(`document.getElementById('clipPlaneToggle').click()`);
    await evalJs(`document.querySelector('[data-clip-axis="x"]').click()`);
    await evalJs(`(() => {
      const sl = document.getElementById('clipPlaneSlider');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(sl, '40');
      sl.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await waitFor(`document.querySelector('board-viewer').clippingPlane?.axis === 'x'`, 5000);
    await runSuperQuery('>slice off');
    assert.equal(await evalJs(`document.querySelector('board-viewer').clippingPlane`), null);
    await evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await waitFor(`!document.getElementById('sectionPanel')`, 5000);

    // 16. (#2) Signal-Path & Trace-Length Inspector shows real trace length, resistance, and delay
    await openTab('signals');
    await waitFor(`Boolean(document.getElementById('signalPathPanel')) && document.querySelectorAll('[data-signal-net]').length >= 1`, 10000);
    const signalText = await evalJs(`document.getElementById('signalPathPanel').textContent`);
    assert.match(signalText, /\d+\.\d+\s*mm/);
    assert.match(signalText, /(?:mΩ|Ω)/);
    assert.match(signalText, /ps/);

    // 16b. (Milestone 3) Pin-to-pin copper path card: searchable net/pin
    // selects from pad geometry, live worker query, separate length
    // confidence vs electrical-estimated badges, timing, hop list.
    await waitFor(`Boolean(document.querySelector('[data-testid="signal-pin-card"]'))`, 10000);
    await waitFor(
      `Boolean(document.querySelector('[data-testid="signal-pin-result"]') || document.querySelector('[data-testid="signal-pin-empty"]') || document.querySelector('[data-testid="signal-pin-error"]'))`,
      20000,
    );
    const pinCard = await evalJs(`(() => {
      const q = (id) => document.querySelector('[data-testid="' + id + '"]');
      return {
        hasNetSearch: Boolean(q('signal-pin-net-search')),
        hasFromSearch: Boolean(q('signal-pin-from-search')),
        hasToSearch: Boolean(q('signal-pin-to-search')),
        netOptions: q('signal-pin-net') ? q('signal-pin-net').options.length : 0,
        fromOptions: q('signal-pin-from') ? q('signal-pin-from').options.length : 0,
        toOptions: q('signal-pin-to') ? q('signal-pin-to').options.length : 0,
        metric: q('signal-pin-metric') ? q('signal-pin-metric').value : null,
        hasSwap: Boolean(q('signal-pin-swap')),
        resultText: q('signal-pin-result') ? q('signal-pin-result').textContent : '',
        confidence: q('signal-pin-confidence') ? q('signal-pin-confidence').textContent : '',
        electrical: q('signal-pin-electrical') ? q('signal-pin-electrical').textContent : '',
        timing: q('signal-pin-timing') ? q('signal-pin-timing').textContent : '',
        empty: Boolean(q('signal-pin-empty')),
        error: q('signal-pin-error') ? q('signal-pin-error').textContent : '',
        hasJsonExport: Boolean(document.getElementById('signalExportJsonBtn')),
        hasCsvExport: Boolean(document.getElementById('signalExportCsvBtn')),
      };
    })()`);
    assert.equal(pinCard.hasJsonExport, true, 'missing signal JSON export button');
    assert.equal(pinCard.hasCsvExport, true, 'missing signal CSV export button');
    if (!pinCard.empty) {
      assert.equal(pinCard.error, '', `pin-to-pin query errored: ${pinCard.error}`);
      assert.equal(pinCard.hasNetSearch && pinCard.hasFromSearch && pinCard.hasToSearch, true,
        'pin card searchable selects missing');
      assert.ok(pinCard.netOptions >= 2, `expected pin net options, got ${pinCard.netOptions}`);
      assert.ok(pinCard.fromOptions >= 3 && pinCard.toOptions >= 3,
        `expected pin options, got from=${pinCard.fromOptions} to=${pinCard.toOptions}`);
      assert.equal(pinCard.metric, 'length');
      assert.equal(pinCard.hasSwap, true);
      assert.match(pinCard.resultText, /Path length/);
      assert.match(pinCard.resultText, /Stub \/ branch/);
      assert.match(pinCard.confidence, /Length: (exact copper path|pour hop|disconnected)/);
      assert.match(pinCard.electrical, /Electrical: (estimated|stackup-derived)/);
      assert.match(pinCard.timing, /(small|medium|dense) tier · \d+ seg · build [\d.]+ ms · query [\d.]+ ms/);
      // Metric switch + swap re-query through the worker without error.
      await evalJs(`(() => {
        const sel = document.querySelector('[data-testid="signal-pin-metric"]');
        const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
        setter.call(sel, 'delay');
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      await waitFor(
        `document.querySelector('[data-testid="signal-pin-metric"]').value === 'delay' && Boolean(document.querySelector('[data-testid="signal-pin-result"]')) && !document.querySelector('[data-testid="signal-pin-error"]')`,
        20000,
      );
      await evalJs(`document.querySelector('[data-testid="signal-pin-swap"]').click()`);
      await waitFor(
        `Boolean(document.querySelector('[data-testid="signal-pin-result"]')) && !document.querySelector('[data-testid="signal-pin-loading"]') && !document.querySelector('[data-testid="signal-pin-error"]')`,
        20000,
      );
    }

    // 16c. (Milestone 3) Diff-pair card: shown pairs analyzed via worker
    // with pin-to-pin vs total-upper-bound badge (or explicit empty state).
    await waitFor(`Boolean(document.querySelector('[data-testid="signal-diff-card"]'))`, 10000);
    await waitFor(
      `Boolean(document.querySelector('[data-testid="signal-diff-empty"]')) || (document.querySelectorAll('[data-testid="signal-diff-pair"]').length >= 1 && !document.querySelector('[data-testid="signal-diff-loading"]'))`,
      30000,
    );
    const diffCard = await evalJs(`(() => {
      const pairs = Array.from(document.querySelectorAll('[data-testid="signal-diff-pair"]'));
      return {
        empty: Boolean(document.querySelector('[data-testid="signal-diff-empty"]')),
        pairCount: pairs.length,
        badges: pairs.map((p) => {
          const b = p.querySelector('[data-testid="signal-diff-badge"]');
          return b ? b.textContent.trim() : '';
        }),
        metrics: pairs.map((p) => {
          const m = p.querySelector('[data-testid="signal-diff-metrics"]');
          return m ? m.textContent : '';
        }),
      };
    })()`);
    if (!diffCard.empty) {
      assert.ok(diffCard.pairCount >= 1 && diffCard.pairCount <= 6,
        `expected 1-6 shown diff pairs, got ${diffCard.pairCount}`);
      for (const badge of diffCard.badges) {
        assert.match(badge, /^(Pin-to-pin|Total upper bound)$/);
      }
      for (const metrics of diffCard.metrics) {
        assert.match(metrics, /ΔL/);
        assert.match(metrics, /Δt/);
        assert.match(metrics, /Δvia/);
        assert.match(metrics, /stub/);
      }
    }

    // 16d. (Milestone 4) Copper-path 3D hop overlay on LDO: pin path
    // on by default with layer legend + colored canvas pixels, hop-row
    // hover highlights, toggle off disposes; diff P/N overlay when a
    // pair is present. Then miao sample pin overlay, back to LDO.
    if (!pinCard.empty) {
      await waitFor(`Boolean(document.querySelector('[data-testid="copper-path-overlay"]'))`, 10000);
      const pathOverlay = await evalJs(`(() => {
        const el = document.querySelector('[data-testid="copper-path-overlay"]');
        return {
          legs: el.getAttribute('data-legs'),
          hops: Number(el.getAttribute('data-rendered-hops')),
          checked: document.querySelector('[data-testid="signal-pin-overlay"]').checked,
          legend: document.querySelector('[data-testid="signal-pin-overlay-legend"]')?.textContent || '',
        };
      })()`);
      assert.equal(pathOverlay.legs, 'pin');
      assert.ok(pathOverlay.hops >= 1, `expected rendered hops, got ${pathOverlay.hops}`);
      assert.equal(pathOverlay.checked, true);
      assert.match(pathOverlay.legend, /hover a hop/);
      await evalJs(`(() => {
        const v = document.querySelector('board-viewer');
        const b = v.getBoardBounds();
        const cx = (b.min[0] + b.max[0]) / 2;
        const cz = (b.min[2] + b.max[2]) / 2;
        const span = Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2]);
        v.setCameraState({ target: [cx, 0, cz], position: [cx, span * 1.4, cz + span * 0.7] }, true);
      })()`);
      await waitFor(`(() => {
        const el = document.querySelector('[data-testid="copper-path-overlay"]');
        if (!el || el.getAttribute('data-render-mode') !== 'scene') return false;
        if (document.querySelector('[data-testid="copper-path-canvas"]')) return false;
        const v = document.querySelector('board-viewer');
        return Boolean(v && v.loaded && typeof v.capturePng === 'function');
      })()`, 10000);
      const overlayDiff = await evalJs(`new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => {
          const v = document.querySelector('board-viewer');
          const withOv = v.capturePng({ includeOverlays: true });
          const withoutOv = v.capturePng({ includeOverlays: false });
          resolve(Boolean(withOv && withoutOv && withOv !== withoutOv));
        }));
      })`);
      assert.equal(overlayDiff, true, 'expected scene overlay to alter capturePng({ includeOverlays: true }) vs false');
      // Hop hover -> overlay data-hovered pin:0, leave clears.
      await evalJs(`(() => {
        const details = document.querySelector('[data-testid="signal-pin-hops"]')?.closest('details');
        if (details) details.open = true;
        const row = document.querySelector('[data-testid="signal-pin-hop"]');
        row.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      })()`);
      await waitFor(`document.querySelector('[data-testid="copper-path-overlay"]')?.getAttribute('data-hovered') === 'pin:0'`, 5000);
      await evalJs(`document.querySelector('[data-testid="signal-pin-hop"]').dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))`);
      await waitFor(`document.querySelector('[data-testid="copper-path-overlay"]')?.getAttribute('data-hovered') === ''`, 5000);
      // Depth toggle: X-ray by default, Occluded flips overlay mode.
      const depthDefault = await evalJs(`(() => ({
        mode: document.querySelector('[data-testid="copper-path-overlay"]').getAttribute('data-depth-mode'),
        xray: document.querySelector('[data-testid="signal-overlay-depth-xray"]').getAttribute('aria-pressed'),
        occluded: document.querySelector('[data-testid="signal-overlay-depth-occluded"]').getAttribute('aria-pressed'),
      }))()`);
      assert.equal(depthDefault.mode, 'xray');
      assert.equal(depthDefault.xray, 'true');
      assert.equal(depthDefault.occluded, 'false');
      await evalJs(`document.querySelector('[data-testid="signal-overlay-depth-occluded"]').click()`);
      await waitFor(`document.querySelector('[data-testid="copper-path-overlay"]')?.getAttribute('data-depth-mode') === 'occluded'`, 5000);
      await evalJs(`document.querySelector('[data-testid="signal-overlay-depth-xray"]').click()`);
      await waitFor(`document.querySelector('[data-testid="copper-path-overlay"]')?.getAttribute('data-depth-mode') === 'xray'`, 5000);
      // Diff P/N overlay if a pair toggle exists.
      const hasDiffToggle = await evalJs(`Boolean(document.querySelector('[data-testid="signal-diff-0-overlay"]'))`);
      if (hasDiffToggle) {
        await evalJs(`document.querySelector('[data-testid="signal-diff-0-overlay"]').click()`);
        await waitFor(`['P,N','P','N'].includes(document.querySelector('[data-testid="copper-path-overlay"]')?.getAttribute('data-legs'))`, 10000);
        await evalJs(`document.querySelector('[data-testid="signal-diff-0-overlay"]').click()`);
        await waitFor(`document.querySelector('[data-testid="copper-path-overlay"]')?.getAttribute('data-legs') === 'pin'`, 10000);
      }
      // Toggle off disposes, back on restores.
      await evalJs(`document.querySelector('[data-testid="signal-pin-overlay"]').click()`);
      await waitFor(`!document.querySelector('[data-testid="copper-path-overlay"]')`, 5000);
      await evalJs(`document.querySelector('[data-testid="signal-pin-overlay"]').click()`);
      await waitFor(`Boolean(document.querySelector('[data-testid="copper-path-overlay"]'))`, 5000);
    }

    // 17. (#7) Assembly & Soldering Guide mode persists progress in localStorage
    await openTab('assembly');
    await waitFor(`Boolean(document.getElementById('assemblyGuidePanel'))`, 10000);
    await evalJs(`document.getElementById('assemblyModeToggle').click()`);
    await waitFor(`document.getElementById('assemblyModeToggle').checked === true`, 5000);
    await evalJs(`document.querySelector('#assemblyGuidePanel [data-assembly-group] input[type="checkbox"]').click()`);
    await waitFor(`Object.keys(localStorage).some(k => /^dla-pcb3d::v1::assembly::[0-9a-f]{64}$/i.test(k))`, 5000);
    const asmStored = await evalJs(`(() => {
      const k = Object.keys(localStorage).find(x => /^dla-pcb3d::v1::assembly::[0-9a-f]{64}$/i.test(x));
      if (!k) return 0;
      const parsed = JSON.parse(localStorage.getItem(k) || '{}');
      const obj = parsed && parsed.v === 1 && parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data) ? parsed.data : {};
      return Object.keys(obj || {}).length;
    })()`);
    assert.ok(asmStored >= 1, 'Expected assembly progress persisted in localStorage');
    await evalJs(`document.getElementById('assemblyModeToggle').click()`);

    // 18. (#6) Enhanced 3D Measurement panel shows Z-Height Clearance & nearest clearances
    await openTab('measure');
    await waitFor(`Boolean(document.getElementById('minClearancePanel'))`, 10000);
    const measText = await evalJs(`document.getElementById('activeMeasurementCard')?.textContent || ''`);
    assert.match(measText, /Z-Height Clearance/);
    const neighborCount = await evalJs(`document.querySelectorAll('#minClearancePanel button').length`);
    assert.ok(neighborCount >= 1, 'Expected nearest neighbor clearance rows in #minClearancePanel');

    // 19. (#1) Procedural 3D Component Packages & 3D Silkscreen RefDes Projection
    await openTab('models');
    await waitFor(`Boolean(document.getElementById('proceduralModelsToggle'))`, 10000);
    assert.equal(await evalJs(`document.getElementById('proceduralModelsToggle').checked`), true);
    await waitFor(`(document.querySelector('board-viewer').modelStatus?.loaded || 0) >= 1`, 15000);
    await evalJs(`document.getElementById('silkscreenLabelsToggle').click()`);
    await waitFor(`document.querySelector('board-viewer').silkscreenLabelsVisible === true`, 5000);
    assert.equal(await evalJs(`document.getElementById('kicadOnlineToggle').checked`), true);
    assert.equal(await evalJs(`document.getElementById('kicadProxyToggle').checked`), false);
    assert.equal(await evalJs(`document.getElementById('kicadProxyToggle').disabled`), false);
    await waitFor(`Boolean(document.getElementById('modelSourceDiagnostics')) && document.querySelectorAll('[data-model-diagnostic-package]').length >= 1`, 10000);
    const modelDiagText = await evalJs(`document.getElementById('modelSourceDiagnostics').textContent`);
    assert.match(modelDiagText, /Model-Source Diagnostics/);
    assert.match(modelDiagText, /KiCad utility:/);
    assert.match(modelDiagText, /(procedural|generic|local)=[1-9]/);
    assert.equal(await evalJs(`Boolean(document.getElementById('copyModelDiagnosticsBtn'))`), true);
    assert.equal(await evalJs(`Boolean(document.getElementById('modelVaultPanel'))`), true);
    assert.match(await evalJs(`document.getElementById('modelVaultPanel').textContent`), /Local STEP Model Vault/);
    assert.match(modelDiagText, /Verifier conflicts:/);
    assert.match(modelDiagText, /Active conflicts:/);
    for (const id of ['vaultSearch', 'vaultSort', 'vaultHealth', 'vaultExportEmbeddedBtn', 'vaultCleanupBtn', 'vaultQueueSearch', 'verifierConflictsOnly', 'verifierExportCsvBtn', 'verifierExportJsonBtn', 'verifierExportMdBtn']) {
      assert.equal(await evalJs(`Boolean(document.getElementById('${id}'))`), true, `missing #${id}`);
    }
    await evalJs(`document.getElementById('verifierConflictsOnly').click()`);
    await waitFor(`document.getElementById('verifierConflictsOnly').checked === true`, 5000);
    await evalJs(`document.getElementById('verifierConflictsOnly').click()`);
    assert.equal(await evalJs(`Boolean(document.getElementById('stepDetailPreset'))`), true, 'missing #stepDetailPreset');
    assert.equal(await evalJs(`document.getElementById('stepDetailPreset').value`), 'balanced');
    const fastModelProbe = await evalJs(`(async () => {
      const viewer = document.querySelector('board-viewer');
      const ids = viewer.ids('component');
      let targetId = null;
      let before = null;
      let after = null;
      let transformMs = -1;
      for (const id of ids) {
        const b0 = viewer.getElementBounds(id);
        if (!b0) continue;
        const t0 = performance.now();
        const ok = viewer.updateComponentModelTransform([id], { offsetMm: [1.5, 0, -2.5], rotationDeg: [0, 90, 0], scale: 1 });
        if (ok) {
          transformMs = performance.now() - t0;
          targetId = id;
          before = b0;
          after = viewer.getElementBounds(id);
          viewer.updateComponentModelTransform([id], { offsetMm: [0, 0, 0], rotationDeg: [0, 0, 0], scale: 1 });
          break;
        }
      }
      if (!targetId) return { targetId: null };
      const refresh = await viewer.refreshComponentModels([targetId]);
      return { targetId, before, after, transformMs, refresh };
    })()`);
    assert.ok(fastModelProbe.targetId, 'Expected at least one mounted runtime model for fast transform probe');
    assert.ok(fastModelProbe.transformMs >= 0 && fastModelProbe.transformMs < 250, `Expected in-place transform < 250ms, got ${fastModelProbe.transformMs}`);
    assert.ok(fastModelProbe.before && fastModelProbe.after, 'Expected element bounds before and after transform');
    const minDelta = Math.hypot(
      fastModelProbe.after.min[0] - fastModelProbe.before.min[0],
      fastModelProbe.after.min[1] - fastModelProbe.before.min[1],
      fastModelProbe.after.min[2] - fastModelProbe.before.min[2],
    );
    const maxDelta = Math.hypot(
      fastModelProbe.after.max[0] - fastModelProbe.before.max[0],
      fastModelProbe.after.max[1] - fastModelProbe.before.max[1],
      fastModelProbe.after.max[2] - fastModelProbe.before.max[2],
    );
    assert.ok(Math.max(minDelta, maxDelta) > 0.0005, `Expected bounds to shift after transform, deltas min=${minDelta} max=${maxDelta}`);
    assert.equal(fastModelProbe.refresh.updated, 1);
    // KiCad-online source may be unreachable headless; refresh must still
    // update via fallback and surface any source failure, not hide it.
    assert.ok(fastModelProbe.refresh.failed === 0 || fastModelProbe.refresh.errors.length >= 1,
      `Expected refresh failures to be surfaced, got ${JSON.stringify(fastModelProbe.refresh)}`);
    assert.ok(fastModelProbe.refresh.loaded >= 1, `Expected refresh loaded >= 1, got ${JSON.stringify(fastModelProbe.refresh)}`);
    await openTab('conformance');
    await waitFor(`Boolean(document.getElementById('conformancePanel'))`, 10000);
    const conformanceText = await evalJs(`document.getElementById('conformancePanel').textContent`);
    assert.match(conformanceText, /Conformance & Repair Center/);
    assert.match(conformanceText, /(KiCad|Altium|Cadence|Mentor|Generic|vendor)/i);
    await openTab('performance');
    await waitFor(`Boolean(document.getElementById('performancePanel'))`, 10000);
    assert.equal(await evalJs(`document.getElementById('modelQualityPreset').value`), 'auto');
    await evalJs(`document.querySelector('[data-benchmark-count="801"]').click()`);
    await waitFor(`document.getElementById('benchmarkResults').textContent.includes('801 comps')`, 20000);
    const perfText = await evalJs(`document.getElementById('performancePanel').textContent`);
    assert.match(perfText, /(Adaptive|cache|GPU|waterfall|p95)/i);
    // 19b. (#8) Connectivity graph workspace: net list, detail, graph, path
    await openTab('connectivity');
    await waitFor(`Boolean(document.querySelector('[data-testid="connectivity-panel"]'))`, 10000);
    await waitFor(`document.querySelectorAll('[data-testid="connectivity-net-row"]').length >= 1`, 10000);
    await evalJs(`document.querySelector('[data-testid="connectivity-net-row"]').click()`);
    await waitFor(`Boolean(document.querySelector('[data-testid="connectivity-net-detail"]'))`, 10000);
    // 19b2. Copper-island color overlay: LDO 'No Net' has 5 physical
    // islands. Toggle on -> legend + 3D overlay canvas with colored
    // pixels; toggle off -> overlay disposed.
    await evalJs(`(() => {
      const input = document.querySelector('[data-testid="connectivity-net-search"]');
      input.focus();
      document.execCommand('selectAll', false, null);
      document.execCommand('insertText', false, 'No Net');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await waitFor(`[...document.querySelectorAll('[data-testid="connectivity-net-row"]')].some((r) => r.textContent.includes('No Net'))`, 10000);
    await evalJs(`[...document.querySelectorAll('[data-testid="connectivity-net-row"]')].find((r) => r.textContent.includes('No Net')).click()`);
    await waitFor(`Boolean(document.querySelector('[data-testid="connectivity-copper-island-overlay-toggle"]'))`, 10000);
    const islandRows = await evalJs(`document.querySelectorAll('[data-testid="connectivity-copper-island"]').length`);
    assert.equal(islandRows, 5, `Expected 5 copper island rows for No Net, got ${islandRows}`);
    await evalJs(`document.querySelector('[data-testid="connectivity-copper-island-overlay-toggle"]').click()`);
    await waitFor(`Boolean(document.querySelector('[data-testid="copper-island-overlay"]')) && Boolean(document.querySelector('[data-testid="connectivity-copper-island-legend"]'))`, 10000);
    const overlayState = await evalJs(`({
      checked: document.querySelector('[data-testid="connectivity-copper-island-overlay-toggle"]').checked,
      legend: document.querySelector('[data-testid="connectivity-copper-island-legend"]').textContent,
      netName: document.querySelector('[data-testid="copper-island-overlay"]').getAttribute('data-net-name'),
      renderedIslands: Number(document.querySelector('[data-testid="copper-island-overlay"]').getAttribute('data-rendered-islands')),
      renderedFeatures: Number(document.querySelector('[data-testid="copper-island-overlay"]').getAttribute('data-rendered-features')),
    })`);
    assert.equal(overlayState.checked, true, 'Island overlay toggle should be checked');
    assert.equal(overlayState.netName, 'No Net');
    assert.equal(overlayState.renderedIslands, 5);
    assert.ok(overlayState.renderedFeatures >= 5, `Expected overlay features, got ${overlayState.renderedFeatures}`);
    assert.match(overlayState.legend, /Island 1/);
    assert.match(overlayState.legend, /Island 5/);
    // Screenshot/pixel assertion: overlay canvas must contain colored
    // (non-transparent, saturated) pixels, not just exist in the DOM.
    await waitFor(`(() => {
      const shared = document.querySelector('[data-testid="shared-overlay-canvas"]');
      const canvas = shared && (shared.dataset.overlayLayers || '').split(',').includes('copper-island')
        ? shared
        : document.querySelector('[data-testid="copper-island-canvas"]');
      if (!canvas || canvas.width === 0 || canvas.height === 0) return false;
      const probe = document.createElement('canvas');
      probe.width = canvas.width;
      probe.height = canvas.height;
      const ctx = probe.getContext('2d');
      ctx.drawImage(canvas, 0, 0);
      const px = ctx.getImageData(0, 0, probe.width, probe.height).data;
      let colored = 0;
      for (let i = 0; i < px.length; i += 16) {
        if (px[i + 3] > 40 && Math.max(px[i], px[i + 1], px[i + 2]) - Math.min(px[i], px[i + 1], px[i + 2]) > 60) colored += 1;
      }
      return colored > 20;
    })()`, 10000);
    await evalJs(`document.querySelector('[data-testid="connectivity-copper-island-overlay-toggle"]').click()`);
    await waitFor(`!document.querySelector('[data-testid="copper-island-overlay"]')`, 10000);
    assert.equal(
      await evalJs(`document.querySelector('[data-testid="connectivity-copper-island-overlay-toggle"]').checked`),
      false,
      'Island overlay toggle should be unchecked after toggling off',
    );
    await evalJs(`(() => {
      const input = document.querySelector('[data-testid="connectivity-net-search"]');
      input.focus();
      document.execCommand('selectAll', false, null);
      document.execCommand('delete', false, null);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await evalJs(`document.querySelector('[data-testid="connectivity-tab-graph"]').click()`);
    await waitFor(`Boolean(document.querySelector('[data-testid="connectivity-graph"] svg, [data-testid="connectivity-graph"]'))`, 10000);
    assert.equal(await evalJs(`Boolean(document.querySelector('[data-testid="connectivity-tab-power"]'))`), true, 'missing connectivity-tab-power');
    await evalJs(`document.querySelector('[data-testid="connectivity-tab-path"]').click()`);
    await waitFor(`Boolean(document.querySelector('[data-testid="connectivity-path-from"]'))`, 10000);
    const pathResult = await evalJs(`(() => {
      const from = document.querySelector('[data-testid="connectivity-path-from"]');
      const to = document.querySelector('[data-testid="connectivity-path-to"]');
      const opts = [...document.querySelectorAll('#connectivity-path-options option')].map((o) => o.value).filter(Boolean);
      if (opts.length < 2) return 'no-options';
      const set = (el, v) => { el.focus(); document.execCommand('selectAll', false, null); document.execCommand('insertText', false, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
      set(from, opts[0]); set(to, opts[opts.length - 1]);
      document.querySelector('[data-testid="connectivity-path-find"]').click();
      return 'clicked';
    })()`);
    assert.equal(pathResult, 'clicked');
    await waitFor(`Boolean(document.querySelector('[data-testid="connectivity-path-result"]'))`, 10000);

    // 19b3. (Route M3) LDO logical 3D route: +5V -> J2 through U1.
    // Worker-resolved copper legs + legend + step player + hover sync
    // + Esc guard (input owns Esc) + island mutual exclusion.
    await evalJs(`(() => {
      const set = (sel, v) => {
        const el = document.querySelector(sel);
        el.focus();
        document.execCommand('selectAll', false, null);
        document.execCommand('insertText', false, v);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      };
      set('[data-testid="connectivity-path-from"]', '+5V');
      set('[data-testid="connectivity-path-to"]', 'J2');
      document.querySelector('[data-testid="connectivity-path-find"]').click();
    })()`);
    await waitFor(`Boolean(document.querySelector('[data-testid="connectivity-logical-route-toggle"]'))`, 10000);
    assert.equal(
      await evalJs(`Boolean(document.querySelector('[data-testid="connectivity-path-highlight-nets"]'))`),
      true, 'Highlight nets option must remain alongside 3D Route',
    );
    await evalJs(`document.querySelector('[data-testid="connectivity-logical-route-toggle"]').click()`);
    await waitFor(`document.querySelector('[data-testid="copper-path-overlay"]')?.getAttribute('data-overlay-kind') === 'route'`, 20000);
    await waitFor(`Boolean(document.querySelector('[data-testid="route-overlay-legend"]')) && document.querySelectorAll('[data-testid="route-step-chip"]').length >= 3 && Number(document.querySelector('[data-testid="copper-path-overlay"]')?.getAttribute('data-route-legs')) >= 3`, 20000);
    const ldoRoute = await evalJs(`(() => {
      const el = document.querySelector('[data-testid="copper-path-overlay"]');
      return {
        legs: Number(el.getAttribute('data-route-legs')),
        hops: Number(el.getAttribute('data-rendered-hops')),
        legend: document.querySelector('[data-testid="route-overlay-legend"]').textContent,
        status: document.querySelector('[data-testid="route-overlay-status"]')?.textContent || '',
        label: document.querySelector('[data-testid="route-step-label"]').textContent,
        chips: [...document.querySelectorAll('[data-testid="route-step-chip"]')].map((c) => c.textContent.trim()),
      };
    })()`);
    assert.ok(ldoRoute.legs >= 3, `expected >=3 route legs, got ${ldoRoute.legs}`);
    assert.ok(ldoRoute.hops >= 3, `expected rendered hops, got ${ldoRoute.hops}`);
    assert.match(ldoRoute.legend, /estimated chord/);
    assert.match(ldoRoute.legend, /component hop/);
    assert.match(ldoRoute.label, /Step 1\//);
    assert.ok(ldoRoute.chips.some((c) => c.includes('U1')), `expected U1 step chip, got ${ldoRoute.chips}`);
    // Hover step chip syncs overlay hover (color-only leg highlight).
    await evalJs(`document.querySelector('[data-testid="route-step-chip"][data-step-index="1"]').dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))`);
    await waitFor(`(document.querySelector('[data-testid="copper-path-overlay"]')?.getAttribute('data-hovered') || '').includes(':leg')`, 5000);
    await evalJs(`document.querySelector('[data-testid="route-step-chip"][data-step-index="1"]').dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))`);
    // Route depth toggle: X-ray default, Occluded flips overlay mode.
    assert.equal(
      await evalJs(`document.querySelector('[data-testid="copper-path-overlay"]').getAttribute('data-depth-mode')`),
      'xray',
    );
    assert.equal(
      await evalJs(`document.querySelector('[data-testid="route-overlay-depth-xray"]').getAttribute('aria-pressed')`),
      'true',
    );
    await evalJs(`document.querySelector('[data-testid="route-overlay-depth-occluded"]').click()`);
    await waitFor(`document.querySelector('[data-testid="copper-path-overlay"]')?.getAttribute('data-depth-mode') === 'occluded'`, 5000);
    await evalJs(`document.querySelector('[data-testid="route-overlay-depth-xray"]').click()`);
    await waitFor(`document.querySelector('[data-testid="copper-path-overlay"]')?.getAttribute('data-depth-mode') === 'xray'`, 5000);
    // Player Next advances and focuses camera.
    const poseBefore = await evalJs(`JSON.stringify(document.querySelector('board-viewer').getCameraState())`);
    await evalJs(`document.querySelector('[data-testid="route-step-next"]').click()`);
    await waitFor(`document.querySelector('[data-testid="route-step-label"]')?.textContent.includes('Step 2/')`, 5000);
    await waitFor(`JSON.stringify(document.querySelector('board-viewer').getCameraState()) !== ${JSON.stringify(poseBefore)}`, 5000);
    await evalJs(`document.querySelector('[data-testid="route-step-prev"]').click()`);
    await waitFor(`document.querySelector('[data-testid="route-step-label"]')?.textContent.includes('Step 1/')`, 5000);
    // Explode guard: step 12 left explode at 50%; overlay picking must be paused with notice.
    assert.equal(
      await evalJs(`document.querySelector('[data-testid="copper-path-overlay"]')?.getAttribute('data-explode-disabled')`),
      'true', 'expected picking disabled while explode > 0',
    );
    assert.ok(
      await evalJs(`Boolean(document.querySelector('[data-testid="copper-path-explode-note"]'))`),
      'expected explode notice badge while explode > 0',
    );
    await runSuperQuery('>explode 0%');
    await waitFor(`!document.querySelector('[data-testid="copper-path-overlay"]')?.hasAttribute('data-explode-disabled')`, 5000);
    // Reverse 3D picking: click the projected centre of leg 3's
    // longest segment -> active step jumps to 3, chip aria-current,
    // and the following stationary click still works (no dangled
    // pointer capture / dead click after suppression).
    await waitFor(`Boolean(document.querySelector('[data-testid="copper-path-overlay"]')?.getAttribute('data-pick-targets'))`, 10000);
    // Frame the whole board (Prev framed step 1's leg bbox, which can
    // push leg 3 off-screen) so every leg centre projects in-viewport.
    await evalJs(`(() => {
      const v = document.querySelector('board-viewer');
      const b = v.getBoardBounds();
      const cx = (b.min[0] + b.max[0]) / 2;
      const cz = (b.min[2] + b.max[2]) / 2;
      const span = Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2]);
      v.setCameraState({ target: [cx, 0, cz], position: [cx, span * 1.4, cz + span * 0.7] }, false);
    })()`);
    const pickPointForLeg = async (legIndex) => evalJs(`(() => {
      const overlay = document.querySelector('[data-testid="copper-path-overlay"]');
      const targets = JSON.parse(overlay.getAttribute('data-pick-targets'));
      const chips = [...document.querySelectorAll('[data-testid="route-step-chip"]')];
      // Targets are per legId in leg order; chips are in step order.
      const target = targets[${legIndex}];
      if (!target || !chips[${legIndex}]) return null;
      const viewer = document.querySelector('board-viewer');
      const pose = viewer.getCameraState();
      const rect = overlay.getBoundingClientRect();
      const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
      const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
      const fwd = norm(sub(pose.target, pose.position));
      const right = norm(cross(fwd, [0, 1, 0]));
      const up = cross(right, fwd);
      const d = sub(target.point, pose.position);
      const z = d[0] * fwd[0] + d[1] * fwd[1] + d[2] * fwd[2];
      if (z <= 0) return null;
      const t = Math.tan((35 * Math.PI / 180) / 2);
      const aspect = rect.width / rect.height;
      const ndcX = ((d[0] * right[0] + d[1] * right[1] + d[2] * right[2]) / (z * t * aspect));
      const ndcY = ((d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) / (z * t));
      return {
        x: rect.left + ((ndcX + 1) / 2) * rect.width,
        y: rect.top + ((1 - ndcY) / 2) * rect.height,
        legId: target.legId,
      };
    })()`);
    const dispatchViewportPointer = async (type, x, y, buttons) => evalJs(`(() => {
      const viewer = document.querySelector('board-viewer');
      viewer.dispatchEvent(new PointerEvent('${type}', {
        bubbles: true, composed: true, cancelable: true,
        pointerId: 7, pointerType: 'mouse', isPrimary: true,
        button: 0, buttons: ${buttons}, clientX: ${x}, clientY: ${y},
      }));
    })()`);
    const leg3Point = await pickPointForLeg(2);
    assert.ok(leg3Point, 'expected a projectable pick target for route leg 3');
    await dispatchViewportPointer('pointerdown', leg3Point.x, leg3Point.y, 1);
    await dispatchViewportPointer('pointerup', leg3Point.x, leg3Point.y, 0);
    await waitFor(`document.querySelector('[data-testid="route-step-label"]')?.textContent.includes('Step 3/')`, 5000);
    assert.equal(
      await evalJs(`document.querySelector('[data-testid="route-step-chip"][data-step-index="2"]')?.getAttribute('aria-current')`),
      'step', 'picked leg chip should become aria-current',
    );
    // Orbit drag starting on the leg must not pick (step stays 3) and
    // the next stationary click must still pick (capture not dangled).
    await dispatchViewportPointer('pointerdown', leg3Point.x, leg3Point.y, 1);
    await dispatchViewportPointer('pointermove', leg3Point.x + 60, leg3Point.y + 20, 1);
    await dispatchViewportPointer('pointerup', leg3Point.x + 60, leg3Point.y + 20, 0);
    assert.match(
      await evalJs(`document.querySelector('[data-testid="route-step-label"]').textContent`),
      /Step 3\//, 'orbit drag must not change the active step',
    );
    // Reframe instantly (the orbit drag moved the pose; leg centres
    // cluster within a few px at board scale from some angles).
    await evalJs(`(() => {
      const v = document.querySelector('board-viewer');
      const b = v.getBoardBounds();
      const cx = (b.min[0] + b.max[0]) / 2;
      const cz = (b.min[2] + b.max[2]) / 2;
      const span = Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2]);
      v.setCameraState({ target: [cx, 0, cz], position: [cx, span * 1.4, cz + span * 0.7] }, false);
    })()`);
    // Leg 2 is the U1 component arch (leg 1's centre sits under it at
    // this pose, so the arch is the unambiguous second pick).
    const leg2Point = await pickPointForLeg(1);
    assert.ok(leg2Point, 'expected a projectable pick target for route leg 2');
    await dispatchViewportPointer('pointerdown', leg2Point.x, leg2Point.y, 1);
    await dispatchViewportPointer('pointerup', leg2Point.x, leg2Point.y, 0);
    await waitFor(`document.querySelector('[data-testid="route-step-label"]')?.textContent.includes('Step 2/')`, 5000);
    // Esc while typing in the path input must NOT exit the route.
    await evalJs(`(() => {
      const input = document.querySelector('[data-testid="connectivity-path-from"]');
      input.focus();
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    })()`);
    assert.equal(
      await evalJs(`document.querySelector('[data-testid="copper-path-overlay"]')?.getAttribute('data-overlay-kind')`),
      'route', 'Esc in input should not clear route overlay',
    );
    // Mutual exclusion: copper-island overlay replaces the route.
    await evalJs(`document.querySelector('[data-testid="connectivity-tab-nets"]').click()`);
    await evalJs(`(() => {
      const input = document.querySelector('[data-testid="connectivity-net-search"]');
      input.focus();
      document.execCommand('selectAll', false, null);
      document.execCommand('insertText', false, 'No Net');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await waitFor(`[...document.querySelectorAll('[data-testid="connectivity-net-row"]')].some((r) => r.textContent.includes('No Net'))`, 10000);
    await evalJs(`[...document.querySelectorAll('[data-testid="connectivity-net-row"]')].find((r) => r.textContent.includes('No Net')).click()`);
    await waitFor(`Boolean(document.querySelector('[data-testid="connectivity-copper-island-overlay-toggle"]'))`, 10000);
    await evalJs(`document.querySelector('[data-testid="connectivity-copper-island-overlay-toggle"]').click()`);
    await waitFor(`Boolean(document.querySelector('[data-testid="copper-island-overlay"]')) && !document.querySelector('[data-testid="copper-path-overlay"]')`, 10000);
    await evalJs(`document.querySelector('[data-testid="connectivity-copper-island-overlay-toggle"]').click()`);
    await waitFor(`!document.querySelector('[data-testid="copper-island-overlay"]')`, 10000);
    // Back to Path: route toggle was cleared by island, re-enable, Esc exits.
    await evalJs(`document.querySelector('[data-testid="connectivity-tab-path"]').click()`);
    await waitFor(`Boolean(document.querySelector('[data-testid="connectivity-logical-route-toggle"]'))`, 10000);
    assert.equal(
      await evalJs(`document.querySelector('[data-testid="connectivity-logical-route-toggle"]').getAttribute('aria-pressed')`),
      'false',
    );
    await evalJs(`document.querySelector('[data-testid="connectivity-logical-route-toggle"]').click()`);
    await waitFor(`document.querySelector('[data-testid="copper-path-overlay"]')?.getAttribute('data-overlay-kind') === 'route'`, 20000);
    await evalJs(`(() => {
      document.activeElement?.blur();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    })()`);
    await waitFor(`!document.querySelector('[data-testid="copper-path-overlay"]') && !document.querySelector('[data-testid="route-overlay-controls"]')`, 10000);

    await evalJs(`document.querySelector('[data-testid="connectivity-tab-checks"]').click()`);
    await waitFor(`Boolean(document.querySelector('[data-testid="connectivity-checks"]'))`, 10000);

    // 19c. (#9) Design review & ECO workspace: dashboard, checklist, findings, approvals, export
    await openTab('review');
    await waitFor(`Boolean(document.querySelector('[data-testid="review-dashboard"]'))`, 10000);
    const reviewText = await evalJs(`document.querySelector('[data-testid="review-dashboard"]').textContent`);
    assert.match(reviewText, /(readiness|gate)/i);
    await evalJs(`document.querySelector('[data-testid="review-tab-checklist"]').click()`);
    await waitFor(`document.querySelectorAll('[data-testid="review-checklist-item"]').length >= 1`, 10000);
    await evalJs(`document.querySelector('[data-testid="review-tab-findings"]').click()`);
    await waitFor(`Boolean(document.querySelector('[data-testid="review-create-finding"]'))`, 10000);
    await evalJs(`document.querySelector('[data-testid="review-tab-approvals"]').click()`);
    await waitFor(`Boolean(document.querySelector('[data-testid="review-approvals"]'))`, 10000);
    await evalJs(`document.querySelector('[data-testid="review-tab-export"]').click()`);
    await waitFor(`Boolean(document.querySelector('[data-testid="review-export-markdown"]')) && Boolean(document.querySelector('[data-testid="review-export-html"]'))`, 10000);
    await openTab('models');

    // 19d. Presentation generator: auto-preview, generate with 3D captures,
    // slide navigation, and HTML + PPTX export via captured download blobs
    await openTab('present');
    await waitFor(`Boolean(document.querySelector('[data-testid="presentation-panel"]')) && Boolean(document.getElementById('presentationGenerateBtn'))`, 10000);
    // Auto-generated preview (no captures) populates slide count + preview
    await waitFor(`Number(document.getElementById('presentationSlideCount')?.getAttribute('data-slide-count') || '0') >= 5 && Boolean(document.querySelector('[data-testid="presentation-slide"]'))`, 30000);
    const presInfo = await evalJs(`({
      slideCount: Number(document.getElementById('presentationSlideCount').getAttribute('data-slide-count')),
      slideTitle: document.querySelector('[data-testid="presentation-slide"] h3')?.textContent || '',
      thumbCount: document.querySelectorAll('[data-presentation-thumb]').length,
      exportKinds: Array.from(document.querySelectorAll('[data-presentation-export]')).map((b) => b.getAttribute('data-presentation-export')),
      captureChecked: document.getElementById('presentationCaptureToggle').checked,
    })`);
    assert.ok(presInfo.slideCount >= 5, `Expected a multi-slide deck, got ${presInfo.slideCount}`);
    assert.ok(presInfo.slideTitle.length > 0, 'Preview slide should render a title');
    assert.equal(presInfo.thumbCount, presInfo.slideCount, 'Thumbnail strip should list every slide');
    for (const kind of ['pptx', 'pdf', 'html', 'md', 'json', 'csv']) {
      assert.ok(presInfo.exportKinds.includes(kind), `Expected presentation export button ${kind}`);
    }
    assert.equal(presInfo.captureChecked, true);
    assert.equal(await evalJs(`(() => { const d = document.getElementById('presentationCustomizeDetails'); return Boolean(d) && d.open === false; })()`), true, 'expected #presentationCustomizeDetails collapsed by default');
    // Explicit Generate refreshes the preview (with 3D captures enabled)
    await evalJs(`document.getElementById('presentationGenerateBtn').click()`);
    await waitFor(`!document.getElementById('presentationGenerateBtn').disabled && Boolean(document.querySelector('[data-testid="presentation-slide"]'))`, 180000);
    const presAfterGenerate = await evalJs(`({
      slideCount: Number(document.getElementById('presentationSlideCount').getAttribute('data-slide-count')),
      firstSlideId: document.querySelector('[data-testid="presentation-slide"]').getAttribute('data-slide-id'),
    })`);
    assert.ok(presAfterGenerate.slideCount >= 5);
    // Next-slide navigation advances the preview
    await evalJs(`document.querySelector('button[aria-label="Next slide"]').click()`);
    await waitFor(`document.querySelector('[data-testid="presentation-slide"]')?.getAttribute('data-slide-id') !== ${JSON.stringify('__FIRST__')}`.replace('__FIRST__', presAfterGenerate.firstSlideId), 5000);
    // Capture download blobs (keeping real blob URLs so SVG rasterization works)
    await evalJs(`(() => {
      window.__presBlobs = [];
      const originalCreate = URL.createObjectURL.bind(URL);
      window.__presRestoreCreate = () => { URL.createObjectURL = originalCreate; };
      URL.createObjectURL = (blob) => { window.__presBlobs.push(blob); return originalCreate(blob); };
      window.__presOriginalClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {};
    })()`);
    try {
      await evalJs(`document.querySelector('[data-presentation-export="html"]').click()`);
      await waitFor(`window.__presBlobs.some((b) => b.type.includes('text/html'))`, 90000);
      const htmlExport = await evalJs(`(async () => {
        const blob = window.__presBlobs.find((b) => b.type.includes('text/html'));
        const text = await blob.text();
        return { size: blob.size, head: text.slice(0, 200), hasSlideTitle: text.includes(${JSON.stringify(presInfo.slideTitle)}) };
      })()`);
      assert.ok(htmlExport.size > 1000, `HTML deck export too small: ${htmlExport.size} bytes`);
      assert.match(htmlExport.head, /<!doctype html>|<html/i);
      assert.equal(htmlExport.hasSlideTitle, true, 'HTML export should contain the preview slide title');

      await evalJs(`document.querySelector('[data-presentation-export="pptx"]').click()`);
      await waitFor(`window.__presBlobs.some((b) => b.type.includes('presentationml'))`, 90000);
      const pptxExport = await evalJs(`(async () => {
        const blob = window.__presBlobs.find((b) => b.type.includes('presentationml'));
        const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
        return { size: blob.size, magic: String.fromCharCode(head[0], head[1]) };
      })()`);
      assert.ok(pptxExport.size > 1000, `PPTX export too small: ${pptxExport.size} bytes`);
      assert.equal(pptxExport.magic, 'PK', 'PPTX should be a ZIP (PK) container');
    } finally {
      await evalJs(`(() => {
        if (window.__presRestoreCreate) window.__presRestoreCreate();
        if (window.__presOriginalClick) HTMLAnchorElement.prototype.click = window.__presOriginalClick;
        delete window.__presBlobs;
      })()`);
    }
    await openTab('models');

    // 20. (#4) Client-Side DFM/ERC Lite Web Worker executes and reports checked geometry
    await openTab('drc');
    await waitFor(`Boolean(document.getElementById('runDrcBtn')) && !document.getElementById('runDrcBtn').disabled`, 10000);
    await evalJs(`document.getElementById('runDrcBtn').click()`);
    await waitFor(`Boolean(document.getElementById('drcSummary'))`, 20000);
    const drcText = await evalJs(`document.getElementById('drcSummary').textContent`);
    assert.match(drcText, /Checked\s+[1-9]\d*\s+traces/);
    assert.match(drcText, /[1-9]\d*\s+holes/);
    assert.equal(await evalJs(`Boolean(document.getElementById('drcAutoIsolateToggle'))`), true, 'missing #drcAutoIsolateToggle');

    // 20b. EMC stitching audit: run, score, finding focus, settings persist across tab switch
    await waitFor(`Boolean(document.querySelector('[data-testid="emc-run"]'))`, 10000);
    await evalJs(`document.querySelector('[data-testid="emc-run"]').click()`);
    await waitFor(`(document.querySelector('[aria-label="EMC stitching audit"]')?.textContent || '').includes('Score')`, 15000);
    const emcText = await evalJs(`document.querySelector('[aria-label="EMC stitching audit"]').textContent`);
    assert.match(emcText, /Score \d+\/100/);
    assert.match(emcText, /signal vias/);
    const emcFindingCount = await evalJs(`document.querySelectorAll('[data-emc-finding]').length`);
    if (emcFindingCount > 0) {
      await evalJs(`document.querySelector('[data-emc-finding]').click()`);
      await waitFor(`(document.querySelector('[aria-label="EMC stitching audit"]')?.textContent || '').includes('Detour est.')`, 5000);
    }
    // Settings survive leaving and returning to the tab (App-owned state).
    await evalJs(`(() => {
      const input = document.querySelector('input[aria-label="Ground net overrides"]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, 'MYREF_GND');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await openTab('diff');
    await openTab('drc');
    await waitFor(`document.querySelector('input[aria-label="Ground net overrides"]')?.value === 'MYREF_GND'`, 10000);

    // 20c. PDN decoupling audit: run, score, rail summary, finding focus
    await waitFor(`Boolean(document.querySelector('[data-testid="pdn-run"]'))`, 10000);
    await evalJs(`document.querySelector('[data-testid="pdn-run"]').click()`);
    await waitFor(`(document.querySelector('[aria-label="PDN decoupling audit"]')?.textContent || '').includes('Score')`, 15000);
    const pdnText = await evalJs(`document.querySelector('[aria-label="PDN decoupling audit"]').textContent`);
    assert.match(pdnText, /Score \d+\/100/);
    assert.match(pdnText, /rails/);
    assert.match(pdnText, /decaps/);
    const pdnFindingCount = await evalJs(`document.querySelectorAll('[data-pdn-finding]').length`);
    if (pdnFindingCount > 0) {
      await evalJs(`document.querySelector('[data-pdn-finding]').click()`);
      await waitFor(`(document.querySelector('[aria-label="PDN decoupling audit"]')?.textContent || '').includes('confidence')`, 5000);
    }

    // 20d. Test coverage audit: run, score, class summary, finding focus
    await waitFor(`Boolean(document.querySelector('[data-testid="testcov-run"]'))`, 10000);
    await evalJs(`document.querySelector('[data-testid="testcov-run"]').click()`);
    await waitFor(`(document.querySelector('[aria-label="Test coverage audit"]')?.textContent || '').includes('Score')`, 15000);
    const testcovText = await evalJs(`document.querySelector('[aria-label="Test coverage audit"]').textContent`);
    assert.match(testcovText, /Score \d+\/100/);
    assert.match(testcovText, /nets testable/);
    assert.match(testcovText, /probes/);
    const testcovFindingCount = await evalJs(`document.querySelectorAll('[data-testcov-finding]').length`);
    if (testcovFindingCount > 0) {
      await evalJs(`document.querySelector('[data-testcov-finding]').click()`);
      await waitFor(`(document.querySelector('[aria-label="Test coverage audit"]')?.textContent || '').includes('confidence')`, 5000);
    }

    // 21. (#5) Dual-Board Visual Diff Web Worker computes Rev A vs Rev B canvas & deltas
    await openTab('diff');
    await waitFor(`Boolean(document.getElementById('diffSimulateRevBBtn')) && !document.getElementById('diffSimulateRevBBtn').disabled`, 10000);
    await evalJs(`document.getElementById('diffSimulateRevBBtn').click()`);
    await waitFor(`Boolean(document.getElementById('boardDiffCanvas'))`, 20000);
    const diffInfo = await evalJs(`(() => {
      const c = document.getElementById('boardDiffCanvas');
      return {
        added: Number(c.getAttribute('data-added-pixels') || '0'),
        removed: Number(c.getAttribute('data-removed-pixels') || '0'),
        text: document.getElementById('boardDiffPanel').textContent || '',
      };
    })()`);
    assert.ok(diffInfo.added > 0 && diffInfo.removed > 0, `Expected non-zero added/removed diff pixels, got ${JSON.stringify(diffInfo)}`);
    assert.match(diffInfo.text, /TP_REVB/);
    assert.equal(await evalJs(`Boolean(document.getElementById('diffRasterOpacity')) && Boolean(document.getElementById('diffBlinkBtn')) && Boolean(document.getElementById('diffSendToReviewBtn'))`), true, 'missing diff overlay/review controls');
    await evalJs(`document.getElementById('diffHighlight3dBtn').click()`);
    await waitFor(`document.getElementById('diffHighlight3dBtn').getAttribute('aria-pressed') === 'true'`, 5000);
    await evalJs(`document.getElementById('diffHighlight3dBtn').click()`);

    // 22. Broken stackup auto-repair banner, raw/repaired reload, Inner Cu, diagnostics copy
    await evalJs(`(async () => {
      const response = await fetch('./samples/hand-written/minimal-2layer/minimal-2layer.xml');
      let xml = await response.text();
      xml = xml.replace(
        '<Layer name="BOTTOM"',
        '<Layer name="D1" layerFunction="PREPREG" side="INTERNAL"></Layer>' +
        '<Layer name="IN1" layerFunction="CONDUCTOR" side="INTERNAL"></Layer>' +
        '<Layer name="D2" layerFunction="CORE" side="INTERNAL"></Layer>' +
        '<Layer name="IN2" layerFunction="CONDUCTOR" side="INTERNAL"></Layer>' +
        '<Layer name="D3" layerFunction="DIELBONDPLY" side="INTERNAL"></Layer>' +
        '<Layer name="BOTTOM"',
      );
      xml = xml.replace(
        '<Step name="board">',
        '<Stackup overallThickness="1.34"><StackupGroup name="G">' +
        '<StackupLayer layerOrGroupRef="TOP" thickness="35"/>' +
        '<StackupLayer layerOrGroupRef="D1" thickness="400"/>' +
        '<StackupLayer layerOrGroupRef="IN1" thickness="35"/>' +
        '<StackupLayer layerOrGroupRef="D2" thickness="400"/>' +
        '<StackupLayer layerOrGroupRef="IN2" thickness="35"/>' +
        '<StackupLayer layerOrGroupRef="D3" thickness="400"/>' +
        '<StackupLayer layerOrGroupRef="BOTTOM" thickness="35"/>' +
        '</StackupGroup></Stackup><Step name="board">',
      );
      xml = xml.replace(
        '</Step>',
        '<LayerFeature layerRef="IN1"><Set net="N2"><Pad><Location x="7" y="3"/><StandardPrimitiveRef id="VIA"/></Pad></Set></LayerFeature>' +
        '<LayerFeature layerRef="IN2"><Set net="N2"><Pad><Location x="7" y="3"/><StandardPrimitiveRef id="VIA"/></Pad></Set></LayerFeature></Step>',
      );
      const file = new File([xml], 'broken-stackup.xml', { type: 'application/xml' });
      const transfer = new DataTransfer();
      transfer.items.add(file);
      const root = document.querySelector('#root > div');
      root.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));
    })()`);
    await waitFor(`(document.querySelector('#pcbToast')?.textContent || '').includes('broken-stackup')`, 30000);
    await openTab('stackup');
    await waitFor(`Boolean(document.getElementById('stackupDiagnosticsBanner'))`, 10000);
    const stackupBannerText = await evalJs(`document.getElementById('stackupDiagnosticsBanner').textContent`);
    assert.match(stackupBannerText, /Stackup anomalies detected/);
    assert.match(stackupBannerText, /1340\.0000 mm/);
    assert.match(stackupBannerText, /1\.3400 mm/);
    assert.equal(await evalJs(`document.getElementById('stackupAutoRepairBtn').getAttribute('aria-pressed')`), 'true');
    await waitFor(`Boolean(document.getElementById('innerCopperToggleBtn'))`, 10000);
    const innerCuBefore = await evalJs(`document.querySelector('board-viewer').layers.filter(l => l.role === 'COPPER' && l.side === 'INTERNAL').map(l => l.visible)`);
    assert.ok(innerCuBefore.length >= 2, `Expected internal copper layers, got ${JSON.stringify(innerCuBefore)}`);
    await evalJs(`document.getElementById('innerCopperToggleBtn').click()`);
    const innerCuAfter = await evalJs(`document.querySelector('board-viewer').layers.filter(l => l.role === 'COPPER' && l.side === 'INTERNAL').map(l => l.visible)`);
    assert.notDeepEqual(innerCuAfter, innerCuBefore);
    const copiedDiagnostics = await evalJs(`(async () => {
      let copied = '';
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async (text) => { copied = text; } },
      });
      document.getElementById('stackupCopyDiagnosticsBtn').click();
      await new Promise((resolve) => setTimeout(resolve, 50));
      return copied;
    })()`);
    assert.match(copiedDiagnostics, /non-proprietary summary/);
    assert.match(copiedDiagnostics, /Stackup entries: 7 \(7 unique layer refs/);
    assert.match(copiedDiagnostics, /Scale candidates/);
    assert.match(copiedDiagnostics, /Stackup entries \(layer names redacted\)/);
    assert.doesNotMatch(copiedDiagnostics, /broken-stackup/);
    await evalJs(`document.getElementById('stackupViewRawBtn').click()`);
    await waitFor(`document.getElementById('stackupViewRawBtn')?.getAttribute('aria-pressed') === 'true'`, 30000);
    await evalJs(`document.getElementById('stackupAutoRepairBtn').click()`);
    await waitFor(`document.getElementById('stackupAutoRepairBtn')?.getAttribute('aria-pressed') === 'true'`, 30000);


    // Camera navigation: quaternion trackball through both poles (no
    // clamp/flip/forced upright), full turns, touch, pan/zoom, reset.
    const camera = await evalJs(`(async () => {
      const viewer = document.querySelector('board-viewer');
      const section = viewer.closest('section');
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      viewer.frame();
      await sleep(900);
      const upOf = () => { const u = viewer.getOverlayCamera().up; return [u.x, u.y, u.z]; };
      const start = { ...viewer.getCameraState(), up: upOf() };
      const rect = section.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const fire = (type, x, y, button = 0, shiftKey = false, pointerType = 'mouse') => {
        section.dispatchEvent(new PointerEvent(type, {
          bubbles: true, cancelable: true, pointerId: 7, pointerType,
          button, buttons: type === 'pointerup' ? 0 : (button === 2 ? 2 : 1),
          clientX: x, clientY: y, shiftKey,
        }));
      };
      // Drag up far enough to rotate from top view down underneath.
      fire('pointerdown', cx, cy);
      const midDrag = [];
      for (let i = 1; i <= 10; i++) {
        fire('pointermove', cx + i * 20, cy - i * 55);
        midDrag.push({ position: viewer.getCameraState().position, up: upOf() });
      }
      fire('pointerup', cx + 200, cy - 550);
      const atRelease = { ...viewer.getCameraState(), up: upOf() };
      // No drift/inertia: hover moves after release must not rotate.
      for (let i = 1; i <= 5; i++) fire('pointermove', cx + i * 60, cy - i * 30);
      await sleep(600);
      const afterRelease = { ...viewer.getCameraState(), up: upOf() };
      const under = afterRelease;
      // Keep rotating: pose must keep changing (no lock).
      fire('pointerdown', cx, cy);
      for (let i = 1; i <= 10; i++) fire('pointermove', cx + i * 25, cy + i * 40);
      fire('pointerup', cx + 250, cy + 400);
      await sleep(350);
      const further = { ...viewer.getCameraState(), up: upOf() };
      // One full vertical turn (drag = viewport height) returns to the
      // same position/up: no pole stop in either direction.
      fire('pointerdown', cx, cy);
      for (let i = 1; i <= 10; i++) fire('pointermove', cx, cy - i * rect.height / 10);
      fire('pointerup', cx, cy - rect.height);
      await sleep(100);
      const fullTurn = { ...viewer.getCameraState(), up: upOf() };
      // One-finger touch trackball: half-turn to the opposite side.
      fire('pointerdown', cx, cy, 0, false, 'touch');
      for (let i = 1; i <= 10; i++) fire('pointermove', cx, cy - i * rect.height / 20, 0, false, 'touch');
      fire('pointerup', cx, cy - rect.height / 2, 0, false, 'touch');
      await sleep(100);
      const touchHalfTurn = { ...viewer.getCameraState(), up: upOf() };
      // Right-drag pan: target moves but stays near the board.
      const beforePan = { ...viewer.getCameraState(), up: upOf() };
      fire('pointerdown', cx, cy, 2);
      for (let i = 1; i <= 10; i++) fire('pointermove', cx + i * 30, cy + i * 10, 2);
      fire('pointerup', cx + 300, cy + 100, 2);
      const panAtRelease = viewer.getCameraState();
      await sleep(600);
      const panAfterRelease = viewer.getCameraState();
      const panned = { ...viewer.getCameraState(), up: upOf() };
      // Wheel zoom: immediate, and stops when the wheel stops.
      const distOf = (p) => Math.hypot(p.position[0] - p.target[0], p.position[1] - p.target[1], p.position[2] - p.target[2]);
      const distBeforeWheel = distOf(viewer.getCameraState());
      section.dispatchEvent(new WheelEvent('wheel', {
        bubbles: true, cancelable: true, deltaY: -240, clientX: cx, clientY: cy,
      }));
      const wheelAtRelease = { ...viewer.getCameraState(), up: upOf() };
      await sleep(600);
      const wheelAfterRelease = { ...viewer.getCameraState(), up: upOf() };
      const distAfterWheel = distOf(wheelAfterRelease);
      // Plain click still picks (bui-select fires) without moving the camera.
      let selectEvents = 0;
      const onSelect = () => { selectEvents++; };
      viewer.addEventListener('bui-select', onSelect);
      const beforeClick = viewer.getCameraState();
      fire('pointerdown', cx, cy);
      fire('pointerup', cx + 1, cy + 1);
      await sleep(100);
      viewer.removeEventListener('bui-select', onSelect);
      const afterClick = viewer.getCameraState();
      const bounds = viewer.getBoardBounds();
      // Keyboard orbit after focusing the viewport.
      section.focus();
      const beforeKey = viewer.getCameraState();
      section.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
      await sleep(350);
      const afterKey = viewer.getCameraState();
      // Reset button recovers a framed top-side view.
      document.getElementById('cameraResetBtn').click();
      await sleep(600);
      const reset = { ...viewer.getCameraState(), up: upOf() };
      return { start, under, further, fullTurn, touchHalfTurn, beforePan, panned, bounds, beforeKey, afterKey, reset, midDrag, atRelease, afterRelease, panAtRelease, panAfterRelease, wheelAtRelease, wheelAfterRelease, distBeforeWheel, distAfterWheel, selectEvents, beforeClick, afterClick,
        resetBtn: Boolean(document.getElementById('cameraResetBtn')) };
    })()`);
    assert.ok(camera.resetBtn, 'camera reset button present');
    assert.ok(camera.start.position[1] > camera.start.target[1], 'starts above board');
    assert.ok(camera.under.position[1] < camera.under.target[1],
      `drag rotated past top pole underneath, got ${JSON.stringify(camera.under)}`);
    assert.notDeepEqual(camera.further.position, camera.under.position, 'rotation continues, no lock');
    for (let axis = 0; axis < 3; axis++) {
      assert.ok(Math.abs(camera.fullTurn.position[axis] - camera.further.position[axis]) < 1e-6,
        `full vertical turn returns position axis ${axis}`);
      assert.ok(Math.abs(camera.fullTurn.up[axis] - camera.further.up[axis]) < 1e-6,
        `full vertical turn returns up axis ${axis}`);
    }
    assert.ok(Math.sign(camera.touchHalfTurn.position[1] - camera.touchHalfTurn.target[1]) !==
      Math.sign(camera.fullTurn.position[1] - camera.fullTurn.target[1]),
      'touch half-turn reaches opposite side');
    assert.notDeepEqual(camera.touchHalfTurn.up, camera.fullTurn.up, 'touch rotates screen-up');
    assert.notDeepEqual(camera.panned.target, camera.beforePan.target, 'right-drag pans target');
    const diag = Math.hypot(
      camera.bounds.max[0] - camera.bounds.min[0],
      camera.bounds.max[1] - camera.bounds.min[1],
      camera.bounds.max[2] - camera.bounds.min[2],
    );
    assert.ok(Math.abs(camera.panned.target[0]) <= Math.abs(camera.bounds.max[0]) + diag,
      'pan target clamped near board');
    assert.notDeepEqual(camera.afterKey.position, camera.beforeKey.position, 'keyboard orbits');
    assert.ok(camera.reset.position[1] > camera.reset.target[1], 'reset recovers above-board view');
    assert.deepEqual(camera.reset.up, [0, 1, 0], 'reset restores canonical up');
    for (let axis = 0; axis < 3; axis++) {
      assert.ok(Math.abs(camera.panned.up[axis] - camera.beforePan.up[axis]) < 1e-9, 'pan preserves screen-up');
      assert.ok(Math.abs(camera.wheelAfterRelease.up[axis] - camera.panned.up[axis]) < 1e-9, 'zoom preserves screen-up');
    }
    // Continuous motion through the drag, zero motion after release.
    const basisOf = (pose) => {
      const f = pose.target.map((v, i) => v - pose.position[i]);
      const fl = Math.hypot(...f); const forward = f.map((v) => v / fl);
      const r0 = [forward[1] * pose.up[2] - forward[2] * pose.up[1],
        forward[2] * pose.up[0] - forward[0] * pose.up[2],
        forward[0] * pose.up[1] - forward[1] * pose.up[0]];
      const rl = Math.hypot(...r0); const right = r0.map((v) => v / rl);
      const up = [right[1] * forward[2] - right[2] * forward[1],
        right[2] * forward[0] - right[0] * forward[2],
        right[0] * forward[1] - right[1] * forward[0]];
      return { forward, right, up };
    };
    let prevBasis = basisOf(camera.start);
    for (let i = 0; i < camera.midDrag.length; i++) {
      const pose = { ...camera.midDrag[i], target: camera.start.target };
      if (i > 0) assert.notDeepEqual(pose.position, camera.midDrag[i - 1].position, `drag step ${i} moved camera`);
      const basis = basisOf(pose);
      for (const axis of ['forward', 'right', 'up']) {
        const dot = basis[axis].reduce((sum, v, j) => sum + v * prevBasis[axis][j], 0);
        assert.ok(dot > 0.9, `no flip at drag step ${i}: ${axis} dot ${dot}`);
      }
      prevBasis = basis;
    }
    const assertCameraStill = (after, at, msg) => {
      for (const key of ['position', 'target', 'up']) {
        if (!after[key] || !at[key]) continue;
        for (let axis = 0; axis < 3; axis++) {
          assert.ok(Math.abs(after[key][axis] - at[key][axis]) <= 1e-9,
            `${msg}: ${key}[${axis}] drifted ${after[key][axis] - at[key][axis]}`);
        }
      }
    };
    assertCameraStill(camera.afterRelease, camera.atRelease, 'no rotate drift 600ms after release + hover');
    assertCameraStill(camera.panAfterRelease, camera.panAtRelease, 'no pan drift 600ms after release');
    assertCameraStill(camera.wheelAfterRelease, camera.wheelAtRelease, 'no zoom drift 600ms after wheel');
    assert.ok(camera.distAfterWheel < camera.distBeforeWheel, 'wheel zooms in');
    assert.ok(camera.selectEvents >= 1, 'plain click still picks (bui-select fired)');
    assertCameraStill(camera.afterClick, camera.beforeClick, 'click does not move camera');

    // Bare Board view toggle + preset bar
    await evalJs(`document.getElementById('bareBoardToggleBtn').click()`);
    await waitFor(`document.getElementById('bareBoardToggleBtn').getAttribute('aria-pressed') === 'true' && Boolean(document.getElementById('bareBoardPresetBar'))`, 5000);
    await evalJs(`document.querySelector('#bareBoardPresetBar [data-bare-preset="top"]').click()`);
    await evalJs(`document.querySelector('#bareBoardPresetBar [data-bare-preset="bottom"]').click()`);
    await evalJs(`document.querySelector('#bareBoardPresetBar [data-bare-preset="copper"]').click()`);
    await evalJs(`document.querySelector('#bareBoardPresetBar [data-bare-preset="exit"]').click()`);
    await waitFor(`document.getElementById('bareBoardToggleBtn').getAttribute('aria-pressed') === 'false' && !document.getElementById('bareBoardPresetBar')`, 5000);

    // Lighting & Glare controls inside Finish & Realism popover persist to localStorage
    await evalJs(`document.getElementById('finishPanelBtn').click()`);
    await waitFor(`Boolean(document.getElementById('lightingControls'))`, 5000);
    await evalJs(`document.querySelector('#lightingControls [data-lighting-preset="matte-inspection"]').click()`);
    const persistedLighting = await evalJs(`JSON.parse(localStorage.getItem('dla-milspec-pcb3d-lighting-v1') || '{}')`);
    assert.equal(persistedLighting.preset, 'matte-inspection');
    assert.equal(persistedLighting.ambientIntensity, 1.35);
    await evalJs(`document.getElementById('appearanceResetBtn').click()`);
    const resetLighting = await evalJs(`JSON.parse(localStorage.getItem('dla-milspec-pcb3d-lighting-v1') || '{}')`);
    assert.equal(resetLighting.preset, 'studio-soft');
    await evalJs(`document.getElementById('finishPanelBtn').click()`);

    // UI overhaul checks: 5-workspace rail, <=4 sub-tabs, collapse/reopen, All Tools popover, and mutually exclusive popovers
    const navCheck = await evalJs(`({
      workspaces: ['explore', 'signals', 'verify', 'review', 'info'].every((id) => Boolean(document.getElementById('pcbWorkspace-' + id))),
      subTabCount: document.querySelectorAll('[role="tablist"] [role="tab"]').length,
      dockContainsAll: ['finishPanelBtn', 'sectionPanelBtn', 'bareBoardToggleBtn', 'cameraResetBtn', 'clearVisualsBtn'].every((id) => Boolean(document.querySelector('#viewportDock #' + id))),
    })`);
    assert.equal(navCheck.workspaces, true, 'Expected all 5 workspace rail buttons');
    assert.ok(navCheck.subTabCount >= 2 && navCheck.subTabCount <= 4, `Expected 2-4 sub-tabs, got ${navCheck.subTabCount}`);
    assert.equal(navCheck.dockContainsAll, true, 'Expected ViewportDock to host Finish, Section, Bare, Fit, and Clear controls');

    // Clear Visuals button resets active visual states (verify via X-Ray toggle)
    await evalJs(`document.getElementById('xrayToggleBtn').click()`);
    await waitFor(`Number(document.getElementById('clearVisualsBtn').getAttribute('data-clear-count') || '0') >= 1`, 5000);
    await evalJs(`document.getElementById('clearVisualsBtn').click()`);
    await waitFor(`document.getElementById('xrayToggleBtn').getAttribute('aria-pressed') === 'false'`, 5000);

    // Collapse & reopen active workspace drawer via rail button
    await evalJs(`document.querySelector('[data-workspace][aria-pressed="true"]').click()`);
    await waitFor(`!document.getElementById('allToolsMenuBtn')`, 5000);
    await evalJs(`document.getElementById('pcbWorkspace-explore').click()`);
    await waitFor(`Boolean(document.getElementById('allToolsMenuBtn'))`, 5000);

    // All Tools popover lists all 18 tools and closes on Escape
    await evalJs(`document.getElementById('allToolsMenuBtn').click()`);
    await waitFor(`document.querySelectorAll('#allToolsPopover [data-all-tools-item]').length === 18`, 5000);
    await evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await waitFor(`!document.getElementById('allToolsPopover')`, 5000);

    // Finish & Section popovers are mutually exclusive
    await evalJs(`document.getElementById('sectionPanelBtn').click()`);
    await waitFor(`Boolean(document.getElementById('sectionPanel'))`, 5000);
    await evalJs(`document.getElementById('finishPanelBtn').click()`);
    await waitFor(`Boolean(document.getElementById('appearancePanel')) && !document.getElementById('sectionPanel')`, 5000);
    await evalJs(`document.getElementById('finishPanelBtn').click()`);

    // Milestone 4 miao pin overlay (last: board switch is terminal here).
      // Miao sample: pin overlay renders there too, then restore LDO.
      await evalJs(`(() => {
        const sel = document.getElementById('sampleBoardSelect');
        sel.value = 'miao';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      await waitFor(`(document.querySelector('#pcbToast')?.textContent || '').toLowerCase().includes('miao')`, 45000);
      await openTab('signals');
      await waitFor(`Boolean(document.querySelector('[data-testid="signal-pin-result"]')) && Boolean(document.querySelector('[data-testid="copper-path-overlay"]'))`, 30000);
      const miaoHops = await evalJs(`Number(document.querySelector('[data-testid="copper-path-overlay"]').getAttribute('data-rendered-hops'))`);
      assert.ok(miaoHops >= 1, `expected miao overlay hops, got ${miaoHops}`);

      // (Route M3) Miao power tree: per-edge F1->D2 3D route, then
      // whole-tree route, then Esc disposal. Board switch disposed
      // the LDO route; pin overlay above proves slot reuse.
      await openTab('connectivity');
      await waitFor(`document.querySelectorAll('[data-testid="connectivity-net-row"]').length >= 1`, 30000);
      await evalJs(`document.querySelector('[data-testid="connectivity-tab-power"]').click()`);
      await waitFor(`Boolean(document.querySelector('[data-testid="connectivity-path-from"]'))`, 10000);
      await evalJs(`(() => {
        const rail = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'VBUS');
        if (rail) { rail.click(); return; }
        document.querySelector('[data-testid="connectivity-power-auto-input"]').click();
      })()`);
      await waitFor(`Boolean(document.querySelector('[data-testid="connectivity-power-tree-result"]'))`, 20000);
      await waitFor(`Boolean(document.querySelector('[data-testid="connectivity-power-edge-route-toggle"][data-edge-chain="F1->D2"]'))`, 20000);
      await evalJs(`document.querySelector('[data-testid="connectivity-power-edge-route-toggle"][data-edge-chain="F1->D2"]').click()`);
      await waitFor(`document.querySelector('[data-testid="copper-path-overlay"]')?.getAttribute('data-overlay-kind') === 'route'`, 30000);
      // Chips render with the outcome; overlay legs publish in the
      // following effect, so wait for both before reading legs.
      await waitFor(`document.querySelectorAll('[data-testid="route-step-chip"]').length >= 5 && Number(document.querySelector('[data-testid="copper-path-overlay"]')?.getAttribute('data-route-legs')) >= 5`, 30000);
      const miaoEdge = await evalJs(`(() => ({
        legs: Number(document.querySelector('[data-testid="copper-path-overlay"]').getAttribute('data-route-legs')),
        chips: [...document.querySelectorAll('[data-testid="route-step-chip"]')].map((c) => c.textContent.trim()),
        legend: document.querySelector('[data-testid="route-overlay-legend"]')?.textContent || '',
        pressed: document.querySelector('[data-testid="connectivity-power-edge-route-toggle"][data-edge-chain="F1->D2"]').getAttribute('aria-pressed'),
      }))()`);
      assert.equal(miaoEdge.pressed, 'true');
      assert.ok(miaoEdge.legs >= 5, `expected >=5 F1->D2 route legs, got ${miaoEdge.legs}`);
      assert.ok(miaoEdge.chips.some((c) => c.includes('F1')), `expected F1 chip, got ${miaoEdge.chips}`);
      assert.ok(miaoEdge.chips.some((c) => c.includes('D2')), `expected D2 chip, got ${miaoEdge.chips}`);
      assert.match(miaoEdge.legend, /3D Route/);
      await evalJs(`document.querySelector('[data-testid="route-step-next"]').click()`);
      await waitFor(`document.querySelector('[data-testid="route-step-label"]')?.textContent.includes('Step 2/')`, 5000);
      // Whole-tree route replaces the per-edge selection in the slot.
      await evalJs(`document.querySelector('[data-testid="connectivity-power-tree-route-toggle"]').click()`);
      await waitFor(`document.querySelector('[data-testid="connectivity-power-tree-route-toggle"]')?.getAttribute('aria-pressed') === 'true'`, 10000);
      await waitFor(`document.querySelector('[data-testid="copper-path-overlay"]')?.getAttribute('data-overlay-kind') === 'route' && Number(document.querySelector('[data-testid="copper-path-overlay"]').getAttribute('data-route-legs')) >= 5`, 30000);
      assert.equal(
        await evalJs(`document.querySelector('[data-testid="connectivity-power-edge-route-toggle"][data-edge-chain="F1->D2"]').getAttribute('aria-pressed')`),
        'false',
      );
      assert.equal(
        await evalJs(`Boolean(document.querySelector('[data-testid="connectivity-power-tree-highlight-nets"]'))`),
        true, 'Power tree Highlight nets option must remain',
      );
      await evalJs(`(() => {
        document.activeElement?.blur();
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      })()`);
      await waitFor(`!document.querySelector('[data-testid="copper-path-overlay"]')`, 10000);

    assert.deepEqual(runtimeErrors, [], `Unexpected runtime errors: ${runtimeErrors.join('; ')}`);
  } finally {
    if (session) await session.close();
    server.close();
  }
});

// The GPU debug hook is dev/E2E-build only: the shipped production
// build must NOT expose window.__pcb3dDebug (not even with ?debug=1).
// GPU E2E therefore runs a throwaway build produced here with the
// explicit VITE_PCB3D_E2E_DEBUG=1 flag into a temp directory; the
// shipped pcb-3d-viewer/ assets are never rebuilt with the flag.
let e2eViewerDir = null;
function buildE2eViewer() {
  if (e2eViewerDir) return e2eViewerDir;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pcb3d-e2e-viewer-'));
  const viteBin = path.join(rootDir, 'pcb-3d-studio', 'node_modules', 'vite', 'bin', 'vite.js');
  execFileSync(process.execPath, [viteBin, 'build', '--outDir', dir, '--emptyOutDir'], {
    cwd: path.join(rootDir, 'pcb-3d-studio'),
    env: { ...process.env, VITE_PCB3D_E2E_DEBUG: '1' },
    stdio: 'pipe',
    timeout: 240000,
  });
  e2eViewerDir = dir;
  return dir;
}

async function runGpuContextLossE2E(queryString, { expectBackend }) {
  const viewerDir = buildE2eViewer();
  const { server, port } = await startStaticServer(viewerDir, { defaultFile: 'index.html' });
  let session = null;
  try {
    session = await launchCdpSession({
      chromeBin,
      url: `http://127.0.0.1:${port}/index.html${queryString}`,
      viewport: { width: 1280, height: 800 },
      readySelector: '#pcbEmptyState',
      readyTimeoutMs: 20000,
      disableGpu: false,
      extraArgs: [
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
        '--enable-unsafe-webgpu'
      ]
    });
    const { evalJs, waitFor, runtimeErrors } = session;

    // Honest backend gate: the default-backend run must actually use
    // WebGPU when an adapter exists; if headless Chrome has no
    // WebGPU adapter, skip/annotate instead of false-passing on the
    // WebGL2 fallback.
    if (expectBackend === 'WebGPU') {
      // Adapter presence alone is not enough: headless SwiftShader
      // can expose an adapter whose device immediately dies /
      // rejects createBuffer(mappedAtCreation). Probe a real device
      // + buffer; only a functional WebGPU counts as available.
      const webgpuProbe = await evalJs(`(async () => {
        try {
          if (!navigator.gpu) return 'no navigator.gpu';
          const adapter = await navigator.gpu.requestAdapter();
          if (!adapter) return 'requestAdapter() returned null';
          const device = await adapter.requestDevice();
          const buffer = device.createBuffer({
            size: 256,
            usage: GPUBufferUsage.MAP_WRITE | GPUBufferUsage.COPY_SRC,
            mappedAtCreation: true,
          });
          buffer.unmap();
          buffer.destroy();
          device.destroy();
          return 'ok';
        } catch (err) {
          return String(err && err.message || err);
        }
      })()`);
      if (webgpuProbe !== 'ok') {
        return { skipped: 'headless Chrome WebGPU not functional (' + webgpuProbe + '); default-backend WebGPU loss not exercised' };
      }
    }

    await waitFor(`Boolean(window.__pcb3dDebug)`, 10000);
    await evalJs(`document.querySelector('[data-sample-btn="minimal-2layer"]').click()`);
    await waitFor(`document.querySelector('board-viewer')?.loaded === true && document.querySelectorAll('#bomCrossProbeTable tbody tr').length >= 1`, 30000);

    const selectedCompId = await evalJs(`(() => {
      const row = document.querySelector('#bomCrossProbeTable tbody tr');
      const id = row.getAttribute('data-component-id');
      row.click();
      return id;
    })()`);
    assert.ok(selectedCompId && selectedCompId.startsWith('cmp/'), `Expected cmp/* ID, got ${selectedCompId}`);
    await waitFor(`document.querySelector('board-viewer').selection === ${JSON.stringify(selectedCompId)}`, 10000);

    // Virtually depopulate a part: creates the depop-ghost overlay
    // layer (so the overlay WebGL renderer exists) and a viewer-bound
    // hide disposer that must survive main-viewer recovery remounts.
    const depopCompId = await evalJs(`(() => {
      const toggles = document.querySelectorAll('#bomCrossProbeTable tbody tr [data-testid="bom-whatif-toggle"]');
      const toggle = toggles.length > 1 ? toggles[1] : toggles[0];
      const row = toggle.closest('tr');
      toggle.click();
      return row.getAttribute('data-component-id');
    })()`);
    await waitFor(`(document.querySelector('[data-testid="shared-overlay-canvas"]')?.dataset.overlayLayers || '').includes('depop-ghosts')`, 15000);
    await waitFor(`window.__pcb3dDebug.getMemoryBaseline().overlay !== null`, 15000);

    const initial = await evalJs(`window.__pcb3dDebug.getGpuState()`);
    assert.equal(initial.state, 'active');
    assert.equal(initial.backend, expectBackend,
      `Expected ${expectBackend} backend for ${queryString}, got ${JSON.stringify(initial)}`);
    if (expectBackend === 'WebGPU') {
      assert.ok(initial.activeWebGpuDevices > 0, `Expected tracked WebGPU device, got ${JSON.stringify(initial)}`);
    }

    // Memory baseline: main renderer stats + overlay renderer info.
    const baseline = await evalJs(`window.__pcb3dDebug.getMemoryBaseline()`);
    assert.ok(baseline.mainStats, `Expected main renderer stats baseline, got ${JSON.stringify(baseline)}`);
    assert.equal(baseline.mainBackend, expectBackend === 'WebGPU' ? 'WebGPU' : 'WebGL2');
    assert.ok(baseline.overlay, `Expected overlay memory baseline, got ${JSON.stringify(baseline)}`);
    assert.equal(typeof baseline.overlay.geometries, 'number');
    assert.equal(typeof baseline.overlay.textures, 'number');

    const loseRes = await evalJs(`window.__pcb3dDebug.loseContext('main')`);
    assert.equal(loseRes.ok, true, `Expected loseContext('main') to succeed on ${queryString}, got ${JSON.stringify(loseRes)}`);
    assert.equal(loseRes.api, expectBackend, `Expected ${expectBackend} loss, got ${JSON.stringify(loseRes)}`);

    await waitFor(`window.__pcb3dDebug.getGpuState().state === 'lost'`, 10000);
    await waitFor(`Array.from(document.querySelectorAll('[data-toast-kind="warn"] [data-testid="toast-action-btn"]')).some((b) => b.textContent.trim() === 'Restore view')`, 10000);

    // Restore via the toast action button and verify canvas + selection survive.
    await evalJs(`(() => {
      const btn = Array.from(document.querySelectorAll('[data-toast-kind="warn"] [data-testid="toast-action-btn"]')).find((b) => b.textContent.trim() === 'Restore view');
      btn.click();
    })()`);
    await waitFor(`window.__pcb3dDebug.getGpuState().state === 'active' && window.__pcb3dDebug.getGpuState().restoreCount >= 1`, 20000);
    await waitFor(`document.querySelector('board-viewer')?.loaded === true && document.querySelector('board-viewer').selection === ${JSON.stringify(selectedCompId)}`, 15000);
    // Depop hide + ghost overlay survive the remount (not resurrected).
    const depopAfterRestore = await evalJs(`(() => {
      const row = document.querySelector('#bomCrossProbeTable tbody tr[data-component-id="' + ${JSON.stringify(depopCompId)} + '"]');
      return {
        pressed: row?.querySelector('[data-testid="bom-whatif-toggle"]')?.getAttribute('aria-pressed'),
        overlayLayers: document.querySelector('[data-testid="shared-overlay-canvas"]')?.dataset.overlayLayers || '',
      };
    })()`);
    assert.equal(depopAfterRestore.pressed, 'true', 'Virtual depop removal must survive GPU recovery');
    assert.ok(depopAfterRestore.overlayLayers.includes('depop-ghosts'),
      `Depop ghost overlay must survive GPU recovery, layers=${depopAfterRestore.overlayLayers}`);

    const baselineAfterFirst = await evalJs(`(() => {
      const canvas = document.querySelector('board-viewer')?.shadowRoot?.querySelector('canvas');
      const rect = canvas?.getBoundingClientRect();
      return {
        hasRect: Boolean(rect && rect.width > 0 && rect.height > 0),
        memory: window.__pcb3dDebug.getMemoryBaseline(),
      };
    })()`);
    assert.equal(baselineAfterFirst.hasRect, true, 'Main viewer canvas must have non-zero size after restore');
    assert.ok(baselineAfterFirst.memory.mainStats, 'Main stats must exist after restore');
    assert.ok(baselineAfterFirst.memory.overlay, 'Overlay memory must exist after restore');

    // Overlay-only loss/restore: main viewer must stay up throughout.
    const overlayLose = await evalJs(`window.__pcb3dDebug.loseContext('overlay')`);
    assert.equal(overlayLose.ok, true, `Expected overlay loseContext to succeed, got ${JSON.stringify(overlayLose)}`);
    await waitFor(`window.__pcb3dDebug.getGpuState().state === 'lost' && window.__pcb3dDebug.getGpuState().overlayLost === true`, 10000);
    const overlayLostState = await evalJs(`window.__pcb3dDebug.getGpuState()`);
    assert.deepEqual(overlayLostState.lostSurfaces, ['overlay'],
      `Overlay-only loss must not mark main lost, got ${JSON.stringify(overlayLostState.lostSurfaces)}`);
    const overlayRestore = await evalJs(`window.__pcb3dDebug.restoreContext()`);
    assert.equal(overlayRestore.ok, true, `Overlay restore must await webglcontextrestored, got ${JSON.stringify(overlayRestore)}`);
    assert.equal(overlayRestore.restoredOverlay, true);
    await waitFor(`window.__pcb3dDebug.getGpuState().state === 'active' && window.__pcb3dDebug.getGpuState().overlayLost === false`, 20000);
    await waitFor(`document.querySelector('board-viewer')?.loaded === true && document.querySelector('board-viewer').selection === ${JSON.stringify(selectedCompId)}`, 15000);
    await waitFor(`(document.querySelector('[data-testid="shared-overlay-canvas"]')?.dataset.overlayLayers || '').includes('depop-ghosts')`, 15000);

    // Run 5 consecutive main loss/restore cycles to verify stability.
    for (let cycle = 1; cycle <= 5; cycle += 1) {
      const res = await evalJs(`window.__pcb3dDebug.loseContext('main')`);
      assert.equal(res.ok, true, `Cycle ${cycle} loseContext failed: ${JSON.stringify(res)}`);
      assert.equal(res.api, expectBackend, `Cycle ${cycle} expected ${expectBackend} loss, got ${JSON.stringify(res)}`);
      await waitFor(`window.__pcb3dDebug.getGpuState().state === 'lost'`, 10000);
      await evalJs(`window.__pcb3dDebug.restoreContext()`);
      await waitFor(`window.__pcb3dDebug.getGpuState().state === 'active' && window.__pcb3dDebug.getGpuState().restoreCount >= ${cycle + 2}`, 20000);
      await waitFor(`document.querySelector('board-viewer')?.loaded === true && document.querySelector('board-viewer').selection === ${JSON.stringify(selectedCompId)}`, 15000);
    }

    const finalState = await evalJs(`window.__pcb3dDebug.getGpuState()`);
    assert.equal(finalState.state, 'active');
    assert.equal(finalState.backend, expectBackend);
    // 1 initial main + 1 overlay + 5 main cycles.
    assert.equal(finalState.lossCount, 7, `lossCount ${JSON.stringify(finalState)}`);
    assert.equal(finalState.restoreCount, 7, `restoreCount ${JSON.stringify(finalState)}`);
    assert.equal(finalState.overlayLost, false);
    const finalMemory = await evalJs(`window.__pcb3dDebug.getMemoryBaseline()`);
    assert.ok(finalMemory.mainStats && finalMemory.mainStats.triangles > 0,
      `Main renderer must report geometry after cycles, got ${JSON.stringify(finalMemory)}`);
    if (baselineAfterFirst.memory.overlay && finalMemory.overlay) {
      assert.equal(finalMemory.overlay.geometries, baselineAfterFirst.memory.overlay.geometries,
        'Overlay geometry count must return to baseline (no leak across loss/restore)');
      assert.equal(finalMemory.overlay.textures, baselineAfterFirst.memory.overlay.textures,
        'Overlay texture count must return to baseline (no leak across loss/restore)');
    }

    const unexpectedErrors = runtimeErrors.filter(
      (msg) => !/THREE(\.THREE)?\.WebGPURenderer:\s*(WebGL|WebGPU)\s*Device Lost/i.test(msg)
        && !/WebGL:\s*CONTEXT_LOST_WEBGL/i.test(msg)
        && !/Failed to create WebGL/i.test(msg),
    );
    assert.deepEqual(unexpectedErrors, [], `Unexpected runtime errors on ${queryString}: ${unexpectedErrors.join('; ')}`);
    return { backend: finalState.backend, lossCount: finalState.lossCount, restoreCount: finalState.restoreCount };
  } finally {
    if (session) await session.close();
    server.close();
  }
}

test('Headless Chrome E2E: GPU context loss & restore (E2E-flag build, backend=webgl)', {
  skip: !chromeBin && 'No Chrome/Chromium binary available'
}, async () => {
  const result = await runGpuContextLossE2E('?backend=webgl', { expectBackend: 'WebGL' });
  assert.equal(result.backend, 'WebGL');
});

test('Headless Chrome E2E: GPU device loss & restore (E2E-flag build, default backend must be WebGPU when available)', {
  skip: !chromeBin && 'No Chrome/Chromium binary available'
}, async (t) => {
  const result = await runGpuContextLossE2E('', { expectBackend: 'WebGPU' });
  if (result.skipped) {
    t.skip(result.skipped);
    return;
  }
  assert.equal(result.backend, 'WebGPU');
});

test('Headless Chrome E2E: shipped production viewer exposes no GPU debug hook, even with ?debug=1', {
  skip: !chromeBin && 'No Chrome/Chromium binary available'
}, async () => {
  const { server, port } = await startStaticServer(rootDir, { defaultFile: 'pcb-3d-viewer/index.html' });
  let session = null;
  try {
    session = await launchCdpSession({
      chromeBin,
      url: `http://127.0.0.1:${port}/pcb-3d-viewer/index.html?debug=1&backend=webgl`,
      viewport: { width: 1280, height: 800 },
      readySelector: '#pcbEmptyState',
      readyTimeoutMs: 20000,
      disableGpu: false,
      extraArgs: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
    });
    const { evalJs, waitFor } = session;
    await evalJs(`document.querySelector('[data-sample-btn="minimal-2layer"]').click()`);
    await waitFor(`document.querySelector('board-viewer')?.loaded === true`, 30000);
    // Give any (incorrect) debug-hook effect a chance to install.
    await new Promise((r) => setTimeout(r, 1000));
    assert.equal(await evalJs(`typeof window.__pcb3dDebug`), 'undefined',
      'Production build must not expose __pcb3dDebug via ?debug=1');
    assert.equal(await evalJs(`typeof window.__pcb3dPerf`), 'undefined',
      'Production build must not expose __pcb3dPerf');
  } finally {
    if (session) await session.close();
    server.close();
  }
});


// Real App render counts (not selector math): debug build + ?perf=1,
// drive actual UI actions and assert the App root stays cold while
// slices update. Ceilings have headroom for incidental App renders
// (focus/toast), far below one-render-per-write fan-out.
test('Headless Chrome E2E: App render isolation on selection + explode slider (E2E-flag build, ?perf=1)', {
  skip: !chromeBin && 'No Chrome/Chromium binary available'
}, async () => {
  const viewerDir = buildE2eViewer();
  const { server, port } = await startStaticServer(viewerDir, { defaultFile: 'index.html' });
  let session = null;
  try {
    session = await launchCdpSession({
      chromeBin,
      url: `http://127.0.0.1:${port}/index.html?backend=webgl&perf=1`,
      viewport: { width: 1280, height: 800 },
      readySelector: '#pcbEmptyState',
      readyTimeoutMs: 20000,
      disableGpu: false,
      extraArgs: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
    });
    const { evalJs, waitFor, runtimeErrors } = session;
    await waitFor(`Boolean(window.__pcb3dPerf)`, 10000);
    await evalJs(`(() => {
      const sel = document.getElementById('sampleBoardSelect');
      sel.value = 'altium-ldo-pcb';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await waitFor(`document.querySelector('board-viewer')?.loaded === true && document.querySelectorAll('#bomCrossProbeTable tbody tr').length >= 2`, 30000);
    await new Promise((r) => setTimeout(r, 1500));

    // Selection scenario: click BOM rows; cross-probe toolbar entry
    // must appear with the selected refdes (selection-only target).
    await evalJs(`window.__pcb3dPerf.reset()`);
    const refDes = await evalJs(`(() => {
      const rows = document.querySelectorAll('#bomCrossProbeTable tbody tr');
      rows[0].click();
      return rows[0].querySelector('td')?.textContent?.trim() || '';
    })()`);
    await waitFor(`Array.from(document.querySelectorAll('button')).some((b) => b.textContent.includes('ECAD'))`, 10000);
    await evalJs(`(() => {
      const rows = document.querySelectorAll('#bomCrossProbeTable tbody tr');
      rows[1].click();
      rows[0].click();
      rows[1].click();
      rows[0].click();
    })()`);
    await new Promise((r) => setTimeout(r, 800));
    const afterSelect = await evalJs(`window.__pcb3dPerf.getCounts()`);
    assert.ok((afterSelect.App ?? 0) <= 6,
      `5 selections re-rendered App ${afterSelect.App} times (ceiling 6): ${JSON.stringify(afterSelect)}`);
    const ecadLabel = await evalJs(`Array.from(document.querySelectorAll('button')).map((b) => b.textContent.trim()).find((t) => t.startsWith('ECAD')) || ''`);
    assert.ok(ecadLabel.includes(refDes) || ecadLabel.length > 4,
      `Selection-only cross-probe entry missing label, got "${ecadLabel}" refDes="${refDes}"`);

    // Explode slider scenario: 10 slider ticks must not fan out to App.
    await evalJs(`document.getElementById('finishPanelBtn').click()`);
    await waitFor(`Boolean(document.getElementById('explodeFactorSlider'))`, 10000);
    await new Promise((r) => setTimeout(r, 500));
    await evalJs(`window.__pcb3dPerf.reset()`);
    await evalJs(`(() => {
      const slider = document.getElementById('explodeFactorSlider');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      for (let v = 10; v <= 100; v += 10) {
        setter.call(slider, String(v));
        slider.dispatchEvent(new Event('input', { bubbles: true }));
        slider.dispatchEvent(new Event('change', { bubbles: true }));
      }
    })()`);
    await new Promise((r) => setTimeout(r, 800));
    const afterSlider = await evalJs(`window.__pcb3dPerf.getCounts()`);
    assert.ok((afterSlider.App ?? 0) <= 4,
      `10 explode slider ticks re-rendered App ${afterSlider.App} times (ceiling 4): ${JSON.stringify(afterSlider)}`);

    assert.deepEqual(runtimeErrors, [], `Unexpected runtime errors: ${runtimeErrors.join('; ')}`);
  } finally {
    if (session) await session.close();
    server.close();
  }
});
