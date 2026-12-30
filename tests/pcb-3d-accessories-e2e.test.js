'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { findChromeBinary, startStaticServer, launchCdpSession } = require('./helpers/chrome-cdp');

const rootDir = path.resolve(__dirname, '..');
const chromeBin = findChromeBinary();

// 4mm cube OBJ (metres) standing in for an uploaded spacer model.
const CUBE_OBJ = [
  'v -0.002 0 -0.002', 'v 0.002 0 -0.002', 'v 0.002 0.004 -0.002', 'v -0.002 0.004 -0.002',
  'v -0.002 0 0.002', 'v 0.002 0 0.002', 'v 0.002 0.004 0.002', 'v -0.002 0.004 0.002',
  'f 1 2 3 4', 'f 5 8 7 6', 'f 1 5 6 2', 'f 2 6 7 3', 'f 3 7 8 4', 'f 4 8 5 1',
].join('\n');

test('Headless Chrome E2E: accessory upload -> BOM badge -> snapshot export/reopen restored', {
  skip: !chromeBin && 'No Chrome/Chromium binary available (set CHROME_BIN)',
}, async () => {
  const { server, port } = await startStaticServer(rootDir, { defaultFile: 'pcb-3d-viewer/index.html' });
  let session = null;
  try {
    session = await launchCdpSession({
      chromeBin,
      url: `http://127.0.0.1:${port}/pcb-3d-viewer/index.html?backend=webgl`,
      viewport: { width: 1440, height: 900 },
      readySelector: '#pcbEmptyState',
      readyTimeoutMs: 25000,
      disableGpu: false,
      extraArgs: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    });
    const { evalJs, waitFor, runtimeErrors } = session;
    const openTab = async (tabId, wsId) => {
      await evalJs(`(() => {
        if (!document.getElementById('pcbTab-${tabId}')) {
          document.getElementById('pcbWorkspace-${wsId}')?.click();
        }
      })()`);
      await waitFor(`Boolean(document.getElementById('pcbTab-${tabId}'))`, 8000);
      await evalJs(`document.getElementById('pcbTab-${tabId}').click()`);
    };

    // Load minimal sample board
    await evalJs(`document.querySelector('[data-sample-btn="minimal-2layer"]').click()`);
    await waitFor(
      `document.querySelector('board-viewer')?.loaded === true && document.querySelectorAll('#bomCrossProbeTable tbody tr').length >= 1`,
      45000,
    );

    // Explore > 3D Models: upload accessory model file
    await openTab('models', 'explore');
    await waitFor(`Boolean(document.querySelector('[data-testid="user-accessories-section"]'))`, 15000);
    await evalJs(`(() => {
      const input = document.querySelector('[data-testid="accessory-upload-input"]');
      const file = new File([${JSON.stringify(CUBE_OBJ)}], 'spacer-cube.obj', { type: 'text/plain' });
      const dt = new DataTransfer();
      dt.items.add(file);
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await waitFor(`document.querySelectorAll('[data-testid="user-accessory-row"]').length === 1`, 20000);

    // Include in BOM -> badge on accessory row
    await waitFor(`Boolean(document.querySelector('[data-testid="accessory-include-bom-toggle"]'))`, 8000);
    await evalJs(`document.querySelector('[data-testid="accessory-include-bom-toggle"]').click()`);
    await waitFor(
      `Array.from(document.querySelectorAll('[data-testid="user-accessory-row"]')).some((r) => /BOM:\\s*SP\\d+/.test(r.textContent || ''))`,
      8000,
    );

    // Regression: clicking off the accessory (unrelated App render) must
    // not tear down the overlay scene — canvas keeps drawn pixels without
    // a hide/unhide cycle. (Inline getCameraPose identity used to be an
    // effect dep, disposing instances + proto cache on every render.)
    const accessoryPixelCount = `(() => {
      const shared = document.querySelector('[data-testid="shared-overlay-canvas"]');
      const src = shared && (shared.dataset.overlayLayers || '').split(',').includes('accessories')
        ? shared
        : document.querySelector('[data-testid="user-accessories-canvas"]');
      if (!src || !src.width || !src.height) return -1;
      const c = document.createElement('canvas');
      c.width = src.width; c.height = src.height;
      const ctx = c.getContext('2d');
      ctx.drawImage(src, 0, 0);
      const data = ctx.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < data.length; i += 16) if (data[i] > 10) n += 1;
      return n;
    })()`;
    await waitFor(`(${accessoryPixelCount}) > 0`, 15000);
    await evalJs(`(() => {
      const el = document.elementFromPoint(360, 300) || document.body;
      for (const type of ['pointerdown', 'pointerup', 'click']) {
        el.dispatchEvent(new PointerEvent(type, {
          bubbles: true, cancelable: true, button: 0, clientX: 360, clientY: 300,
        }));
      }
    })()`);
    await new Promise((r) => setTimeout(r, 900));
    const pixelsAfterClickOff = await evalJs(accessoryPixelCount);
    assert.ok(pixelsAfterClickOff > 0,
      `accessory canvas blank after click-off (${pixelsAfterClickOff} px) — overlay scene was torn down`);

    // BOM tab shows the non-PCB accessory row
    await openTab('bom', 'explore');
    await waitFor(
      `Array.from(document.querySelectorAll('#bomCrossProbeTable tbody tr')).some((r) => /SP\\d+/.test(r.textContent || ''))`,
      10000,
    );

    // Capture downloads, then Save Snapshot from the TOP Export menu
    await evalJs(`(() => {
      window.__accBlobs = [];
      const origCreate = URL.createObjectURL.bind(URL);
      window.__accRestoreCreate = () => { URL.createObjectURL = origCreate; };
      URL.createObjectURL = (blob) => { window.__accBlobs.push(blob); return origCreate(blob); };
      window.__accOrigClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {};
    })()`);
    await evalJs(`document.getElementById('exportMenuBtn').click()`);
    await waitFor(`Boolean(document.querySelector('[data-testid="toolbar-save-snapshot-btn"]'))`, 8000);
    await evalJs(`document.querySelector('[data-testid="toolbar-save-snapshot-btn"]').click()`);
    await waitFor(`window.__accBlobs.some((b) => b.type.includes('zip'))`, 30000);
    const zipInfo = await evalJs(`(async () => {
      const blob = window.__accBlobs.find((b) => b.type.includes('zip'));
      const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
      window.__accSnapshotBlob = blob;
      return { size: blob.size, magic: String.fromCharCode(head[0], head[1]) };
    })()`);
    assert.equal(zipInfo.magic, 'PK', 'snapshot export should be a ZIP');
    assert.ok(zipInfo.size > 1000, `snapshot zip too small: ${zipInfo.size}`);

    // Reopen the snapshot through Explore > 3D Models snapshot input
    await openTab('models', 'explore');
    await waitFor(`Boolean(document.querySelector('[data-testid="snapshot-open-btn"]'))`, 10000);
    await evalJs(`(async () => {
      const section = document.querySelector('[data-testid="board-snapshot-bundle-section"]');
      const input = section.querySelector('input[type="file"]');
      const buf = await window.__accSnapshotBlob.arrayBuffer();
      const file = new File([buf], 'roundtrip-board-snapshot.zip', { type: 'application/zip' });
      const dt = new DataTransfer();
      dt.items.add(file);
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    // Indicator (no source.xml) + accessory restored with BOM badge
    await waitFor(
      `Boolean(document.querySelector('[data-testid="snapshot-source-indicator"], [data-testid="snapshot-source-indicator-explore"]'))`,
      30000,
    );
    const indicatorText = await evalJs(
      `document.querySelector('[data-testid="snapshot-source-indicator"], [data-testid="snapshot-source-indicator-explore"]')?.textContent || ''`,
    );
    assert.match(indicatorText, /no source\.xml/i, `indicator should flag missing source.xml: ${indicatorText}`);
    await waitFor(
      `document.querySelectorAll('[data-testid="user-accessory-row"]').length === 1
        && /BOM:\\s*SP\\d+/.test(document.querySelector('[data-testid="user-accessory-row"]')?.textContent || '')`,
      20000,
    );
    // Board still loaded after snapshot commit (session ready)
    await waitFor(`document.querySelector('board-viewer')?.loaded === true`, 15000);

    await evalJs(`(() => {
      if (window.__accRestoreCreate) window.__accRestoreCreate();
      if (window.__accOrigClick) HTMLAnchorElement.prototype.click = window.__accOrigClick;
    })()`);
    assert.deepEqual(runtimeErrors, [], `Unexpected runtime errors: ${runtimeErrors.join('; ')}`);
  } finally {
    await session?.close();
    server.close();
  }
});
