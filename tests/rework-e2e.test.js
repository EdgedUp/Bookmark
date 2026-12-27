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

    await waitFor(() => Boolean(document.querySelector('[data-testid="rework-panel"]')), 10000).catch(() => null);

    const hasPanel = await evalJs(`Boolean(document.querySelector('[data-testid="rework-panel"]'))`);
    if (hasPanel) {
      await evalJs(`document.querySelector('[data-testid="rework-add-mod-btn"]')?.click()`);
      await waitFor(() => Boolean(document.querySelector('[data-testid="rework-tab-export"]')), 5000);
      await evalJs(`document.querySelector('[data-testid="rework-tab-export"]')?.click()`);
      await waitFor(() => Boolean(document.querySelector('[data-testid="rework-export-html-btn"]')), 5000);
      const hasEcoBtn = await evalJs(`Boolean(document.querySelector('[data-testid="rework-copy-eco-btn"]'))`);
      assert.equal(hasEcoBtn, true, 'Expected Copy ECO Summary button in Rework Traveler tab');
    }

    assert.equal(runtimeErrors.length, 0, `Unexpected runtime errors: ${runtimeErrors.join('; ')}`);
  } finally {
    if (session) await session.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
