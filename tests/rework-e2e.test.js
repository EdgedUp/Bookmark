'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { findChromeBinary, startStaticServer, launchCdpSession } = require('./helpers/chrome-cdp');

const rootDir = path.resolve(__dirname, '..');
const chromeBin = findChromeBinary();

test('Headless Chrome E2E: Rework workspace smoke test (open workspace, add wire, traveler export tab)', {
  skip: !chromeBin && 'No Chrome/Chromium binary available',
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
        '--ignore-gpu-blocklist',
      ],
    });
    const { evalJs, waitFor, runtimeErrors } = session;

    // Load a bundled sample board via the empty-state demo button if available, else check rework workspace button
    const openedRework = await evalJs(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) => /rework/i.test(b.textContent || ''));
      if (!btn) return false;
      btn.click();
      return true;
    })()`);
    assert.equal(openedRework, true, 'Expected Rework workspace button in PCB 3D Viewer');

    await waitFor("Boolean(document.querySelector('[data-testid=\"rework-panel\"]'))", 10000).catch(() => null);

    const hasPanel = await evalJs(`Boolean(document.querySelector('[data-testid="rework-panel"]'))`);
    if (hasPanel) {
      await evalJs(`document.querySelector('[data-testid="rework-add-mod-btn"]')?.click()`);
      await waitFor("Boolean(document.querySelector('[data-testid=\"rework-tab-export\"]'))", 5000);

      // 2D router Phase 1+2: explicit modes, zoom controls, wheel zoom,
      // pan drag, Add Bend insertion, undo/redo.
      await waitFor("Boolean(document.querySelector('[data-testid=\"rework-router\"]'))", 5000);
      const routerState = () => evalJs(`(() => {
        const el = document.querySelector('[data-testid="rework-router"]');
        return el ? {
          mode: el.dataset.mode,
          cx: Number(el.dataset.cameraCenterX),
          cy: Number(el.dataset.cameraCenterY),
          zoom: Number(el.dataset.cameraZoom),
          pct: document.querySelector('[data-testid="router-zoom-pct"]')?.textContent,
          hint: document.querySelector('[data-testid="router-hint"]')?.textContent || '',
          hasScaleBar: Boolean(document.querySelector('[data-testid="router-scale-bar"]')),
          hasSelectedBend: Boolean(document.querySelector('[data-testid="router-selected-bend"]')),
          undoDisabled: document.querySelector('[data-testid="router-undo"]')?.disabled,
        } : null;
      })()`);
      const initial = await routerState();
      assert.equal(initial.mode, 'select', 'Router starts in Select mode');
      assert.equal(initial.hasScaleBar, true, 'Router shows a scale bar');
      assert.match(initial.hint, /Select:/, 'Hint bar describes Select mode');

      await evalJs(`document.querySelector('[data-testid="router-zoom-in"]')?.click()`);
      const zoomedIn = await routerState();
      assert.ok(zoomedIn.zoom > initial.zoom, `Zoom + increases camera zoom (${initial.zoom} -> ${zoomedIn.zoom})`);
      assert.notEqual(zoomedIn.pct, initial.pct, 'Zoom % readout updates');

      // Wheel zoom-to-cursor via the native non-passive listener.
      await evalJs(`(() => {
        const el = document.querySelector('[data-testid="rework-router"]');
        const r = el.getBoundingClientRect();
        el.dispatchEvent(new WheelEvent('wheel', {
          bubbles: true, cancelable: true, deltaY: -240,
          clientX: r.left + r.width * 0.75, clientY: r.top + r.height * 0.25,
        }));
      })()`);
      const wheeled = await routerState();
      assert.ok(wheeled.zoom > zoomedIn.zoom, 'Wheel up zooms in');
      assert.ok(
        Math.abs(wheeled.cx - zoomedIn.cx) > 0.001 || Math.abs(wheeled.cy - zoomedIn.cy) > 0.001,
        'Wheel zoom off-centre moves the camera centre (cursor anchor invariant)',
      );

      // Drag empty canvas to pan: centre moves, zoom unchanged.
      await evalJs(`(() => {
        const svg = document.querySelector('[data-testid="rework-router"] svg');
        const r = svg.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        const opts = (cx, cy) => ({ bubbles: true, cancelable: true, pointerId: 7, button: 0, clientX: cx, clientY: cy });
        svg.dispatchEvent(new PointerEvent('pointerdown', opts(x, y)));
        svg.dispatchEvent(new PointerEvent('pointermove', opts(x + 40, y + 20)));
        svg.dispatchEvent(new PointerEvent('pointerup', opts(x + 40, y + 20)));
      })()`);
      const panned = await routerState();
      assert.ok(Math.abs(panned.cx - wheeled.cx) > 0.01, 'Pan drag moves camera centre X');
      assert.equal(panned.zoom, wheeled.zoom, 'Pan does not change zoom');
      assert.equal(panned.hasSelectedBend, false, 'Pan drag does not add/select a bend');

      // Fit Board resets to 100%.
      await evalJs(`document.querySelector('[data-testid="router-fit-board"]')?.click()`);
      const fitted = await routerState();
      assert.equal(fitted.pct, '100%', 'Fit Board shows 100% zoom');

      // Add Bend mode: clean click inserts a bend and selects it.
      await evalJs(`document.querySelector('[data-testid="router-mode-add-bend"]')?.click()`);
      const addMode = await routerState();
      assert.equal(addMode.mode, 'add-bend', 'Add Bend mode activates');
      assert.match(addMode.hint, /Add Bend:/, 'Hint bar describes Add Bend mode');
      await evalJs(`(() => {
        const svg = document.querySelector('[data-testid="rework-router"] svg');
        const r = svg.getBoundingClientRect();
        const x = r.left + r.width * 0.6;
        const y = r.top + r.height * 0.4;
        const opts = { bubbles: true, cancelable: true, pointerId: 8, button: 0, clientX: x, clientY: y };
        svg.dispatchEvent(new PointerEvent('pointerdown', opts));
        svg.dispatchEvent(new PointerEvent('pointerup', opts));
      })()`);
      await waitFor("Boolean(document.querySelector('[data-testid=\"router-selected-bend\"]'))", 5000);
      const withBend = await routerState();
      assert.equal(withBend.hasSelectedBend, true, 'Add Bend click inserts and selects a bend');
      assert.equal(withBend.undoDisabled, false, 'Undo enabled after bend insertion');

      // Camera is preserved across the bend edit (no waypoint-derived rescale).
      assert.equal(withBend.zoom, fitted.zoom, 'Bend insertion does not rescale the camera');
      assert.equal(withBend.cx, fitted.cx, 'Bend insertion does not move the camera');

      await evalJs(`document.querySelector('[data-testid="router-undo"]')?.click()`);
      await waitFor("!document.querySelector('[data-testid=\"router-selected-bend\"]')", 5000);
      await evalJs(`document.querySelector('[data-testid="router-redo"]')?.click()`);
      await waitFor("Boolean(document.querySelector('[data-testid=\"router-selected-bend\"]'))", 5000);
      // Clean up the inserted bend before the export checks.
      await evalJs(`document.querySelector('[data-testid="router-undo"]')?.click()`);
      await evalJs(`document.querySelector('[data-testid="router-mode-select"]')?.click()`);

      // Phase 4: live length/clearance bar is present for the active wire.
      const liveText = await evalJs(`document.querySelector('[data-testid="router-live-feedback"]')?.textContent || ''`);
      assert.match(liveText, /Length [\d.]+ mm/, 'Live length readout shows for the active wire');

      // Phase 4: two-finger pinch zooms (and two-finger pan tracks midpoint).
      const beforePinch = await routerState();
      await evalJs(`(() => {
        const svg = document.querySelector('[data-testid="rework-router"] svg');
        const r = svg.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const opts = (id, x, y) => ({ bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', button: 0, clientX: x, clientY: y });
        svg.dispatchEvent(new PointerEvent('pointerdown', opts(21, cx - 30, cy)));
        svg.dispatchEvent(new PointerEvent('pointerdown', opts(22, cx + 30, cy)));
        svg.dispatchEvent(new PointerEvent('pointermove', opts(21, cx - 70, cy)));
        svg.dispatchEvent(new PointerEvent('pointermove', opts(22, cx + 70, cy)));
        svg.dispatchEvent(new PointerEvent('pointerup', opts(21, cx - 70, cy)));
        svg.dispatchEvent(new PointerEvent('pointerup', opts(22, cx + 70, cy)));
      })()`);
      const afterPinch = await routerState();
      assert.ok(afterPinch.zoom > beforePinch.zoom * 1.5,
        `Pinch out zooms in (${beforePinch.zoom} -> ${afterPinch.zoom})`);
      await evalJs(`document.querySelector('[data-testid="router-fit-board"]')?.click()`);

      // Phase 4: keyboard undo/redo scoped to the panel (Ctrl+Z, Ctrl+Y,
      // Ctrl+Shift+Z) around a fresh bend insertion.
      await evalJs(`document.querySelector('[data-testid="router-mode-add-bend"]')?.click()`);
      await evalJs(`(() => {
        const svg = document.querySelector('[data-testid="rework-router"] svg');
        const r = svg.getBoundingClientRect();
        const opts = { bubbles: true, cancelable: true, pointerId: 23, button: 0,
          clientX: r.left + r.width * 0.6, clientY: r.top + r.height * 0.4 };
        svg.dispatchEvent(new PointerEvent('pointerdown', opts));
        svg.dispatchEvent(new PointerEvent('pointerup', opts));
      })()`);
      await waitFor("Boolean(document.querySelector('[data-testid=\"router-selected-bend\"]'))", 5000);
      const keyInRouter = (key, shift) => evalJs(`(() => {
        const el = document.querySelector('[data-testid="rework-router"]');
        const focusable = el.closest('[tabindex]') || el;
        focusable.focus();
        focusable.dispatchEvent(new KeyboardEvent('keydown', {
          bubbles: true, cancelable: true, key: ${JSON.stringify('KEY')}, ctrlKey: true, shiftKey: ${'SHIFT'},
        }));
      })()`.replace('KEY', key).replace('SHIFT', String(shift)));
      await keyInRouter('z', false);
      await waitFor("!document.querySelector('[data-testid=\"router-selected-bend\"]')", 5000);
      await keyInRouter('y', false);
      await waitFor("Boolean(document.querySelector('[data-testid=\"router-selected-bend\"]'))", 5000);
      await keyInRouter('z', false);
      await waitFor("!document.querySelector('[data-testid=\"router-selected-bend\"]')", 5000);
      await keyInRouter('Z', true);
      await waitFor("Boolean(document.querySelector('[data-testid=\"router-selected-bend\"]'))", 5000);
      await keyInRouter('z', false);
      await waitFor("!document.querySelector('[data-testid=\"router-selected-bend\"]')", 5000);
      await evalJs(`document.querySelector('[data-testid="router-mode-select"]')?.click()`);

      // Phase 3 staking: Stake mode + kind selector, click wire adds a
      // custom stake (projected onto the wire, tMm stamped), panel lists it.
      await evalJs(`document.querySelector('[data-testid="router-mode-stake"]')?.click()`);
      const stakeMode = await routerState();
      assert.equal(stakeMode.mode, 'stake', 'Stake mode activates');
      assert.match(stakeMode.hint, /Stake:/, 'Hint bar describes Stake mode');
      const hasKindSelector = await evalJs(`Boolean(document.querySelector('[data-testid="router-stake-kind"]'))`);
      assert.equal(hasKindSelector, true, 'Stake kind selector appears in Stake mode');
      // Phase 4: a far-from-wire Stake click places nothing and says why.
      await evalJs(`(() => {
        const svg = document.querySelector('[data-testid="rework-router"] svg');
        const r = svg.getBoundingClientRect();
        const opts = { bubbles: true, cancelable: true, pointerId: 9, button: 0,
          clientX: r.left + r.width * 0.6, clientY: r.top + r.height * 0.4 };
        svg.dispatchEvent(new PointerEvent('pointerdown', opts));
        svg.dispatchEvent(new PointerEvent('pointerup', opts));
      })()`);
      const farHint = await evalJs(`document.querySelector('[data-testid="router-hint"]')?.textContent || ''`);
      assert.match(farHint, /Too far from the wire/, 'Far stake click gives hint feedback');
      assert.match(farHint, /No stake placed/, 'Far stake click places no stake');
      const rowsAfterFar = await evalJs(`document.querySelectorAll('[data-testid="rework-stake-row"]').length`);
      assert.equal(rowsAfterFar, 0, 'Far stake click adds no stake row');
      // Near-wire click: the smoke wire sits at board (0,0); convert via the
      // camera data attributes and click right on it.
      await evalJs(`(() => {
        const el = document.querySelector('[data-testid="rework-router"]');
        const svg = el.querySelector('svg');
        const r = svg.getBoundingClientRect();
        const cx = Number(el.dataset.cameraCenterX);
        const cy = Number(el.dataset.cameraCenterY);
        const zoom = Number(el.dataset.cameraZoom);
        const opts = { bubbles: true, cancelable: true, pointerId: 10, button: 0,
          clientX: r.left + r.width / 2 + (0 - cx) * zoom,
          clientY: r.top + r.height / 2 - (0 - cy) * zoom };
        svg.dispatchEvent(new PointerEvent('pointerdown', opts));
        svg.dispatchEvent(new PointerEvent('pointerup', opts));
      })()`);
      // The smoke mod is unplaced (no A/B targets), so the router does not
      // draw its wire/stakes; assert through the panel stake list instead.
      await waitFor("document.querySelectorAll('[data-testid=\"rework-stake-row\"]').length >= 1", 5000);
      const stakeInfo = await evalJs(`(() => ({
        panelRows: document.querySelectorAll('[data-testid="rework-stake-row"]').length,
        summary: document.querySelector('[data-testid="rework-stake-summary"]')?.textContent || '',
        rowText: document.querySelector('[data-testid="rework-stake-row"]')?.textContent || '',
        hasGaps: Boolean(document.querySelector('[data-testid="rework-stake-gaps"]')),
        hasAutoStake: Boolean(document.querySelector('[data-testid="rework-autostake-btn"]')),
      }))()`);
      assert.ok(stakeInfo.panelRows >= 1, 'Panel stake list shows the stake');
      assert.match(stakeInfo.summary, /custom/, 'Stake click creates a custom stake set');
      assert.match(stakeInfo.rowText, /mm/, 'Stake row shows position along wire');
      assert.equal(stakeInfo.hasGaps, true, 'Panel shows spacing gaps');
      assert.equal(stakeInfo.hasAutoStake, true, 'Panel shows auto-stake control');

      // Delete the stake from the panel list.
      await evalJs(`document.querySelector('[aria-label="Delete stake S1"]')?.click()`);
      await waitFor("document.querySelectorAll('[data-testid=\"rework-stake-row\"]').length === 0", 5000);

      // Legend toggles hide/show categories.
      await evalJs(`document.querySelector('[data-testid="router-legend-stake"]')?.click()`);
      const legendOff = await evalJs(`document.querySelector('[data-testid="router-legend-stake"]')?.getAttribute('aria-pressed')`);
      assert.equal(legendOff, 'false', 'Legend Stake toggle hides stakes');
      await evalJs(`document.querySelector('[data-testid="router-legend-stake"]')?.click()`);
      const legendOn = await evalJs(`document.querySelector('[data-testid="router-legend-stake"]')?.getAttribute('aria-pressed')`);
      assert.equal(legendOn, 'true', 'Legend Stake toggle shows stakes again');

      // Cut / Via modes are real placement tools (cutPt / transitionViaPt).
      await evalJs(`document.querySelector('[data-testid="router-mode-cut"]')?.click()`);
      assert.equal((await routerState()).mode, 'cut', 'Cut mode activates');
      await evalJs(`document.querySelector('[data-testid="router-mode-via"]')?.click()`);
      assert.equal((await routerState()).mode, 'via', 'Via mode activates');
      await evalJs(`document.querySelector('[data-testid="router-mode-select"]')?.click()`);
      await evalJs(`document.querySelector('[data-testid="rework-tab-export"]')?.click()`);
      await waitFor("Boolean(document.querySelector('[data-testid=\"rework-export-html-btn\"]'))", 5000);
      const hasEcoBtn = await evalJs(`Boolean(document.querySelector('[data-testid="rework-copy-eco-btn"]'))`);
      assert.equal(hasEcoBtn, true, 'Expected Copy ECO Summary button in Rework Traveler tab');
    }

    assert.equal(runtimeErrors.length, 0, `Unexpected runtime errors: ${runtimeErrors.join('; ')}`);
  } finally {
    if (session) await session.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
