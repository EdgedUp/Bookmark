'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { findChromeBinary, startStaticServer, launchCdpSession } = require('./helpers/chrome-cdp');

const rootDir = path.resolve(__dirname, '..');
const chromeBin = findChromeBinary();

/**
 * Browser-side WCAG 2.1 contrast ratio helper (walks up ancestor backgrounds
 * to alpha-composite an effective opaque backdrop for translucent fills).
 */
const CONTRAST_HELPER_JS = `
window.__uiSmokeContrast = (el) => {
  const parseRgba = (str) => {
    const m = String(str || '').match(/rgba?\\((\\d+(?:\\.\\d+)?),\\s*(\\d+(?:\\.\\d+)?),\\s*(\\d+(?:\\.\\d+)?)(?:,\\s*(\\d+(?:\\.\\d+)?))?\\)/i);
    if (!m) return null;
    return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
  };
  const blend = (top, bot) => {
    const a = top[3] + bot[3] * (1 - top[3]);
    if (a <= 0) return [0, 0, 0, 0];
    return [
      (top[0] * top[3] + bot[0] * bot[3] * (1 - top[3])) / a,
      (top[1] * top[3] + bot[1] * bot[3] * (1 - top[3])) / a,
      (top[2] * top[3] + bot[2] * bot[3] * (1 - top[3])) / a,
      a,
    ];
  };
  const effectiveBg = (node) => {
    const stack = [];
    let cur = node;
    while (cur && cur.nodeType === 1) {
      const c = parseRgba(getComputedStyle(cur).backgroundColor);
      if (c && c[3] > 0) {
        stack.push(c);
        if (c[3] >= 0.999) break;
      }
      cur = cur.parentElement;
    }
    let out = document.documentElement.dataset.theme === 'light'
      ? [241, 245, 249, 1]
      : [2, 6, 23, 1];
    for (let i = stack.length - 1; i >= 0; i--) {
      out = blend(stack[i], out);
    }
    return out;
  };
  const lin = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const lum = (rgba) => 0.2126 * lin(rgba[0]) + 0.7152 * lin(rgba[1]) + 0.0722 * lin(rgba[2]);
  const fgRaw = parseRgba(getComputedStyle(el).color) || [0, 0, 0, 1];
  const bg = effectiveBg(el);
  const fg = fgRaw[3] < 1 ? blend(fgRaw, bg) : fgRaw;
  const l1 = Math.max(lum(fg), lum(bg));
  const l2 = Math.min(lum(fg), lum(bg));
  return {
    ratio: (l1 + 0.05) / (l2 + 0.05),
    fg: fg.map((n) => Math.round(n * 100) / 100),
    bg: bg.map((n) => Math.round(n * 100) / 100),
    text: (el.textContent || '').trim().slice(0, 60),
  };
};
`;

async function realClickSelector(session, selector) {
  const target = await session.evalJs(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return { ok: false, reason: 'missing' };
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return { ok: false, reason: 'zero-size' };
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    const hitOk = Boolean(hit && (el === hit || el.contains(hit)));
    return {
      ok: hitOk,
      x,
      y,
      pointerEvents: getComputedStyle(el).pointerEvents,
      hitTag: hit ? hit.tagName + (hit.id ? '#' + hit.id : '') : 'null',
    };
  })()`);
  assert.equal(
    target.ok,
    true,
    `Real pointer hit-test failed for ${selector}: ${JSON.stringify(target)}`,
  );
  await session.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved', x: target.x, y: target.y,
  });
  await session.send('Input.dispatchMouseEvent', {
    type: 'mousePressed', x: target.x, y: target.y, button: 'left', clickCount: 1,
  });
  await session.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased', x: target.x, y: target.y, button: 'left', clickCount: 1,
  });
}

async function pressKey(session, key, code = key, windowsVirtualKeyCode = 0) {
  await session.send('Input.dispatchKeyEvent', {
    type: 'keyDown', key, code, windowsVirtualKeyCode,
  });
  await session.send('Input.dispatchKeyEvent', {
    type: 'keyUp', key, code, windowsVirtualKeyCode,
  });
}

test('Headless Chrome UI Smoke: Batch 3A popovers/All Tools/toast history, Change Diff, light-theme contrast', {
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
      readyTimeoutMs: 25000,
      disableGpu: false,
      extraArgs: [
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
      ],
    });
    const { evalJs, waitFor, runtimeErrors } = session;
    await evalJs(CONTRAST_HELPER_JS);

    // Load altium-ldo-pcb sample board
    await evalJs(`(() => {
      const sel = document.getElementById('sampleBoardSelect');
      sel.value = 'altium-ldo-pcb';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await waitFor(
      `document.querySelector('board-viewer')?.loaded === true && document.querySelectorAll('#bomCrossProbeTable tbody tr').length >= 2`,
      45000,
    );

    // Workflow Home auto-opens on board load: search + task deep link.
    await waitFor(`Boolean(document.querySelector('[data-testid="workflow-home"]'))`, 8000);
    // Focus moves into Home; underlying panel is inert beneath it.
    await waitFor(`document.activeElement?.dataset?.testid === 'workflow-home-search'`, 3000);
    await waitFor(`document.querySelector('#pcbInspectorTabPanel')?.closest('[inert]') !== null`, 3000);
    await evalJs(`(() => {
      const input = document.querySelector('[data-testid="workflow-home-search"]');
      input.focus();
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, 'verify itinerary');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await waitFor(`Boolean(document.querySelector('[data-testid="workflow-task-verify-rework"]')) && !document.querySelector('[data-testid="workflow-task-drc-review"]')`, 3000);
    await pressKey(session, 'Escape', 'Escape', 27);
    await waitFor(`document.querySelector('[data-testid="workflow-home-search"]')?.value === ''`, 3000);
    await realClickSelector(session, '[data-testid="workflow-task-explore-parts"]');
    await waitFor(`!document.querySelector('[data-testid="workflow-home"]')`, 3000);
    // Rail reopens Home; Escape (empty search) closes it again.
    await realClickSelector(session, '[data-testid="rail-workflow-home-btn"]');
    await waitFor(`Boolean(document.querySelector('[data-testid="workflow-home"]'))`, 3000);
    await pressKey(session, 'Escape', 'Escape', 27);
    await waitFor(`!document.querySelector('[data-testid="workflow-home"]')`, 3000);

    // Selection Inspector: related chips + collapse from a BOM pick.
    await evalJs(`document.querySelector('#bomCrossProbeTable tbody tr')?.click()`);
    await waitFor(`Boolean(document.querySelector('[data-testid="selection-inspector"]'))`, 5000);
    await realClickSelector(session, '[data-testid="selection-inspector-collapse"]');
    await waitFor(`document.querySelector('[data-testid="selection-inspector-collapse"]')?.getAttribute('aria-expanded') === 'false'`, 3000);
    await realClickSelector(session, '[data-testid="selection-inspector-collapse"]');

    // Tutorials hub: toolbar discoverability, multi-term search, docked coach.
    await realClickSelector(session, '[data-testid="toolbar-tutorials-btn"]');
    await waitFor(`Boolean(document.querySelector('[data-testid="tutorials-modal"]'))`, 5000);
    await evalJs(`(() => {
      const input = document.querySelector('input[aria-label="Search tutorials and reference"]');
      input.focus();
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, 'verify itinerary');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await waitFor(`Boolean(document.querySelector('[data-testid="tutorial-track-advanced-verification"]'))`, 3000);
    await realClickSelector(session, '[data-testid="tutorial-track-advanced-verification"]');
    await realClickSelector(session, '[data-testid="tutorials-dock-btn"]');
    await waitFor(`Boolean(document.querySelector('[data-testid="tutorial-step-coach"]'))`, 3000);
    await evalJs(`document.querySelector('[data-testid="tutorial-step-coach"] button[aria-label="Close tutorials"]')?.click()`);
    await waitFor(`!document.querySelector('[data-testid="tutorial-step-coach"]')`, 3000);

    // 1. All Tools popover: role="dialog", filter, Esc clears filter first, Esc closes second, pin works
    await realClickSelector(session, '#allToolsMenuBtn');
    await waitFor(`Boolean(document.getElementById('allToolsPopover'))`, 5000);
    const allToolsRole = await evalJs(`document.getElementById('allToolsPopover')?.getAttribute('role')`);
    assert.equal(allToolsRole, 'dialog', 'All Tools popover should use role="dialog"');

    await evalJs(`(() => {
      const input = document.querySelector('[data-testid="all-tools-filter"]');
      input.focus();
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, 'rework');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await waitFor(`document.querySelectorAll('#allToolsPopover [data-all-tools-item]').length === 1`, 3000);
    await pressKey(session, 'Escape', 'Escape', 27);
    await waitFor(`document.querySelector('[data-testid="all-tools-filter"]')?.value === '' && Boolean(document.getElementById('allToolsPopover'))`, 3000);
    await realClickSelector(session, '[data-testid="all-tools-pin-rework"]');
    await waitFor(`Boolean(document.querySelector('[data-testid="all-tools-pinned"]'))`, 3000);
    await pressKey(session, 'Escape', 'Escape', 27);
    await waitFor(`!document.getElementById('allToolsPopover')`, 3000);

    // 2. Dock Help popover: real pointer-events + hit-test close button
    await realClickSelector(session, '#viewportHelpBtn');
    await waitFor(`Boolean(document.getElementById('viewportHelpPopover'))`, 5000);
    const helpPe = await evalJs(`getComputedStyle(document.getElementById('viewportHelpPopover')).pointerEvents`);
    assert.equal(helpPe, 'auto', '#viewportHelpPopover must accept pointer events');
    await realClickSelector(session, '#viewportHelpPopover button[aria-label="Close controls help"]');
    await waitFor(`!document.getElementById('viewportHelpPopover')`, 3000);

    // 3. Virtually remove first BOM component -> triggers What-If dock badge & popover + toast history
    await realClickSelector(session, '#bomCrossProbeTable tbody tr [data-testid="bom-whatif-toggle"]');
    await waitFor(`Boolean(document.getElementById('virtualDepopBadgeBtn'))`, 5000);

    // What-If dock popover: real pointer-events + hit-test Undo/Close
    await realClickSelector(session, '#virtualDepopBadgeBtn');
    await waitFor(`Boolean(document.getElementById('virtualDepopPopover'))`, 5000);
    const depopPe = await evalJs(`getComputedStyle(document.getElementById('virtualDepopPopover')).pointerEvents`);
    assert.equal(depopPe, 'auto', '#virtualDepopPopover must accept pointer events');
    await realClickSelector(session, '#virtualDepopPopover button[aria-label="Close what-if popover"]');
    await waitFor(`!document.getElementById('virtualDepopPopover')`, 3000);

    // Toast history bell opens cleanly via real pointer click
    await realClickSelector(session, '[data-testid="toast-history-btn"]');
    await waitFor(`Boolean(document.querySelector('[data-testid="toast-history-popover"]'))`, 5000);
    await pressKey(session, 'Escape', 'Escape', 27);
    await waitFor(`!document.querySelector('[data-testid="toast-history-popover"]')`, 3000);

    // 4. Rework -> Changes link opens What-If Change Diff tab
    await realClickSelector(session, '#pcbWorkspace-rework');
    await waitFor(`Boolean(document.querySelector('[data-testid="rework-open-changes-btn"]'))`, 8000);
    await realClickSelector(session, '[data-testid="rework-open-changes-btn"]');
    await waitFor(`Boolean(document.querySelector('[data-testid="whatif-diff-tab"]'))`, 8000);
    await waitFor(`document.querySelector('[data-testid="inspector-breadcrumb-subtab"]')?.textContent?.trim() === 'Changes'`, 3000);
    const navHash = await evalJs(`window.location.hash`);
    assert.match(navHash, /tab=connectivity/, `Expected tab=connectivity in URL hash, got ${navHash}`);
    assert.match(navHash, /sub=changes/, `Expected sub=changes in URL hash, got ${navHash}`);
    // Verify ArrowRight roving focus moves from Changes -> Verify tab
    await evalJs(`document.querySelector('[data-testid="connectivity-tab-changes"]')?.focus()`);
    await pressKey(session, 'ArrowRight', 'ArrowRight', 39);
    await waitFor(`document.querySelector('[data-testid="connectivity-tab-verify"]')?.getAttribute('aria-selected') === 'true'`, 3000);
    await waitFor(`Boolean(document.querySelector('[data-testid="verification-itinerary-tab"]'))`, 3000);
    await realClickSelector(session, '[data-testid="connectivity-tab-changes"]');
    await waitFor(`Boolean(document.querySelector('[data-testid="whatif-diff-tab"]'))`, 3000);
    await realClickSelector(session, '[data-testid="whatif-diff-view-as-built"]');
    await realClickSelector(session, '[data-testid="whatif-diff-view-diff"]');

    // Open collapsible mod ledger & verify cut-trace note
    await realClickSelector(session, '[data-testid="whatif-diff-ledger"] summary');
    const ledgerText = await evalJs(`document.querySelector('[data-testid="whatif-diff-ledger"]')?.textContent || ''`);
    assert.match(ledgerText, /NOT modeled/i, 'Mod ledger should document trace cuts are not modeled');

    // Select a diff row if one exists
    const rowCount = await evalJs(`document.querySelectorAll('[data-testid="whatif-diff-row"]').length`);
    if (rowCount > 0) {
      await realClickSelector(session, '[data-testid="whatif-diff-row"]');
      await waitFor(`document.querySelector('[data-testid="whatif-diff-row"]')?.getAttribute('aria-pressed') === 'true'`, 3000);
    }

    // 5. Verify computed WCAG AA contrast (>= 4.5:1) in BOTH light and dark themes
    const checkContrastForCurrentTheme = async (themeLabel) => {
      await new Promise((r) => setTimeout(r, 150));
      const failures = await evalJs(`(() => {
        const checks = [];
        const selectors = [
          '[data-testid="whatif-diff-tab"] button',
          '[data-testid="whatif-diff-row"] [data-status]',
          '[data-testid="whatif-diff-row"] span',
          '[data-testid="toast-history-unread"]',
          '[data-testid="rail-explore-removals-badge"]',
          '[data-testid="rail-rework-badge"]',
        ];
        for (const sel of selectors) {
          for (const el of document.querySelectorAll(sel)) {
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) continue;
            const text = (el.textContent || '').trim();
            if (!text) continue;
            const hasBlockChild = Array.from(el.children).some((c) => c.getBoundingClientRect().width > 0 && c.tagName !== 'svg' && c.tagName !== 'SVG');
            if (hasBlockChild && el.tagName !== 'BUTTON') continue;
            if (el.disabled) continue;
            const res = window.__uiSmokeContrast(el);
            if (res.ratio < 4.5) {
              checks.push({ sel, ...res });
            }
          }
        }
        return checks;
      })()`);
      assert.deepEqual(
        failures,
        [],
        `${themeLabel}-theme WCAG AA contrast failures (< 4.5:1): ${JSON.stringify(failures, null, 2)}`,
      );
    };
    const initialTheme = await evalJs(`document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'`);
    const oppositeTheme = initialTheme === 'light' ? 'dark' : 'light';
    await checkContrastForCurrentTheme(initialTheme);
    await realClickSelector(session, '#pcbThemeToggleBtn');
    await waitFor(
      oppositeTheme === 'light'
        ? `document.documentElement.dataset.theme === 'light'`
        : `document.documentElement.dataset.theme !== 'light'`,
      3000,
    );
    await checkContrastForCurrentTheme(oppositeTheme);

    assert.deepEqual(runtimeErrors, [], `Unexpected runtime errors: ${runtimeErrors.join('; ')}`);
  } finally {
    await session?.close();
    server.close();
  }
});

test('Headless Chrome UI Smoke (Mobile 390x844): no header overflow & grouped dock menus click cleanly', {
  skip: !chromeBin && 'No Chrome/Chromium binary available',
}, async () => {
  const { server, port } = await startStaticServer(rootDir, { defaultFile: 'pcb-3d-viewer/index.html' });
  let session = null;
  try {
    session = await launchCdpSession({
      chromeBin,
      url: `http://127.0.0.1:${port}/pcb-3d-viewer/index.html?backend=webgl`,
      viewport: { width: 390, height: 844, mobile: true, deviceScaleFactor: 2 },
      readySelector: '#pcbEmptyState',
      readyTimeoutMs: 25000,
      disableGpu: false,
      extraArgs: [
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
      ],
    });
    const { evalJs, waitFor, runtimeErrors } = session;

    // Header must not overflow horizontally on welcome screen
    const welcomeOverflow = await evalJs(`(() => {
      const h = document.querySelector('header');
      return h ? { scrollW: h.scrollWidth, clientW: h.clientWidth } : null;
    })()`);
    assert.ok(welcomeOverflow && welcomeOverflow.scrollW <= welcomeOverflow.clientW + 2,
      `Mobile header overflow on welcome: ${JSON.stringify(welcomeOverflow)}`);

    // Load minimal sample
    await evalJs(`document.querySelector('[data-sample-btn="minimal-2layer"]').click()`);
    await waitFor(`document.querySelector('board-viewer')?.loaded === true`, 35000);

    // Header still fits post-load
    const loadedOverflow = await evalJs(`(() => {
      const h = document.querySelector('header');
      return h ? { scrollW: h.scrollWidth, clientW: h.clientWidth } : null;
    })()`);
    assert.ok(loadedOverflow && loadedOverflow.scrollW <= loadedOverflow.clientW + 2,
      `Mobile header overflow after load: ${JSON.stringify(loadedOverflow)}`);

    // Open mobile Display menu and click X-Ray via real pointer hit-test
    await realClickSelector(session, '[data-testid="dock-mobile-display-btn"]');
    await waitFor(`Boolean(document.querySelector('[data-testid="dock-mobile-display-menu"]'))`, 5000);
    const menuPe = await evalJs(`getComputedStyle(document.querySelector('[data-testid="dock-mobile-display-menu"]')).pointerEvents`);
    assert.equal(menuPe, 'auto', 'Mobile dock display menu must accept pointer events');

    const xrayItemSelector = '[data-testid="dock-mobile-display-menu"] [role="menuitemcheckbox"]';
    await realClickSelector(session, xrayItemSelector);
    await waitFor(`!document.querySelector('[data-testid="dock-mobile-display-menu"]')`, 3000);
    await waitFor(`Boolean(document.querySelector('[data-mode-chip="xray"]'))`, 3000);

    // Open mobile Tools menu -> Controls & Shortcuts opens help popover cleanly
    await realClickSelector(session, '[data-testid="dock-mobile-tools-btn"]');
    await waitFor(`Boolean(document.querySelector('[data-testid="dock-mobile-tools-menu"]'))`, 5000);
    await realClickSelector(session, '[data-testid="dock-mobile-tools-menu"] button:last-of-type');
    await waitFor(`Boolean(document.getElementById('viewportHelpPopover'))`, 3000);
    await realClickSelector(session, '#viewportHelpPopover button[aria-label="Close controls help"]');
    await waitFor(`!document.getElementById('viewportHelpPopover')`, 3000);

    assert.deepEqual(runtimeErrors, [], `Unexpected mobile runtime errors: ${runtimeErrors.join('; ')}`);
  } finally {
    await session?.close();
    server.close();
  }
});

test('Headless Chrome UI Smoke: confirm dialog is modal (danger focus, shortcuts/drop blocked)', {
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
      readyTimeoutMs: 25000,
      disableGpu: false,
      extraArgs: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    });
    const { evalJs, waitFor, runtimeErrors } = session;
    await evalJs(`document.querySelector('[data-sample-btn="minimal-2layer"]').click()`);
    await waitFor(`document.querySelector('board-viewer')?.loaded === true`, 35000);

    // Review workspace -> 3D Pins (annotations)
    await evalJs(`document.getElementById('pcbWorkspace-review').click()`);
    await waitFor(`Boolean(document.getElementById('pcbTab-annotations'))`, 5000);
    await evalJs(`document.getElementById('pcbTab-annotations').click()`);
    await waitFor(`Boolean(document.getElementById('annotationsImportInput'))`, 15000);

    // Import a bundle for a DIFFERENT board SHA -> danger confirm dialog.
    await evalJs(`(() => {
      const bundle = JSON.stringify({
        version: 1,
        boardSha256: '0'.repeat(64),
        annotations: [{ id: 'e2e-ann-1', targetId: 'U1', title: 'Mismatch pin', note: 'x' }],
      });
      const input = document.getElementById('annotationsImportInput');
      const dt = new DataTransfer();
      dt.items.add(new File([bundle], 'annotations.json', { type: 'application/json' }));
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await waitFor(`Boolean(document.querySelector('[data-testid="confirm-dialog"]'))`, 5000);
    const dialogText = await evalJs(`document.querySelector('[data-testid="confirm-dialog"]').textContent`);
    assert.match(dialogText, /Board mismatch/);

    // Danger dialog autofocuses Cancel, not the destructive confirm.
    await waitFor(
      `document.activeElement?.dataset?.testid === 'confirm-dialog-cancel'`,
      3000,
    );

    // Ctrl+K must not open the command palette behind the modal.
    await evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }))`);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await evalJs(`Boolean(document.getElementById('pcbCommandPalette'))`), false,
      'Ctrl+K opened palette behind modal dialog');

    // X (x-ray shortcut) must not toggle behind the modal.
    await evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true, cancelable: true }))`);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await evalJs(`Boolean(document.querySelector('[data-mode-chip="xray"]'))`), false,
      'X shortcut toggled x-ray behind modal dialog');

    // File drop must not load a board behind the modal (board stays loaded, dialog stays).
    await evalJs(`(() => {
      const dt = new DataTransfer();
      dt.items.add(new File(['<IPC-2581/>'], 'evil.xml', { type: 'text/xml' }));
      window.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    })()`);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await evalJs(`Boolean(document.querySelector('[data-testid="confirm-dialog"]'))`), true,
      'Dialog vanished after drop behind modal');
    assert.equal(await evalJs(`document.querySelector('board-viewer')?.loaded === true`), true);

    // Escape cancels; annotation was not imported.
    await pressKey(session, 'Escape', 'Escape', 27);
    await waitFor(`!document.querySelector('[data-testid="confirm-dialog"]')`, 3000);
    assert.equal(await evalJs(`document.querySelectorAll('[data-annotation-widget]').length`), 0,
      'Mismatch annotation imported despite cancel');

    assert.deepEqual(runtimeErrors, [], `Unexpected dialog E2E runtime errors: ${runtimeErrors.join('; ')}`);
  } finally {
    await session?.close();
    server.close();
  }
});
