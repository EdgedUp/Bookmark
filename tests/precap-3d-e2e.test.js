'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execSync } = require('node:child_process');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const rootDir = path.resolve(__dirname, '..');

function findChromeBinary() {
  const winPaths = process.platform === 'win32' ? [
    path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe')
  ] : [];
  const candidates = [
    process.env.CHROME_BIN,
    ...winPaths,
    'google-chrome',
    'google-chrome-stable',
    'chromium',
    'chromium-browser'
  ].filter(Boolean);
  for (const bin of candidates) {
    if (path.isAbsolute(bin) || bin.includes('\\') || bin.includes('/')) {
      if (fs.existsSync(bin)) return bin;
      continue;
    }
    try {
      const cmd = process.platform === 'win32' ? `where ${bin}` : `command -v ${bin}`;
      const resolved = execSync(cmd, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().split(/\r?\n/)[0].trim();
      if (resolved) return resolved;
    } catch {
      // try next
    }
  }
  return null;
}

const chromeBin = findChromeBinary();

test('Headless Chrome E2E: Live 3D Pre-Cap Microscope Lab (4 Commodities, 22 Defects, Zoom/Tilt & Disposition)', {
  skip: !chromeBin && 'No Chrome/Chromium binary available'
}, async () => {
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml'
  };

  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent(req.url.split('?')[0]);
    const filePath = path.join(rootDir, urlPath === '/' ? 'precap-3d-sim.html' : urlPath);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': mime[path.extname(filePath)] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'precap-3d-e2e-'));

  const chrome = spawn(chromeBin, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    `http://127.0.0.1:${port}/precap-3d-sim.html`
  ], { stdio: ['ignore', 'pipe', 'pipe'] });

  let wsUrl = '';
  chrome.stderr.on('data', (chunk) => {
    const match = chunk.toString().match(/DevTools listening on (ws:\/\/[^\s]+)/);
    if (match) wsUrl = match[1];
  });

  let ws = null;
  try {
    for (let i = 0; i < 80 && !wsUrl; i++) {
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.ok(wsUrl, 'Chrome DevTools endpoint failed to start');

    const targetsUrl = wsUrl.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*/, '/json/list');
    const targets = await (await fetch(targetsUrl)).json();
    const pageTarget = targets.find((t) => t.type === 'page');
    assert.ok(pageTarget, 'No page target found in Chrome');

    ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    let msgId = 1;
    const pending = new Map();
    const runtimeErrors = [];

    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        runtimeErrors.push('EXCEPTION: ' + JSON.stringify(msg.params.exceptionDetails));
      } else if (msg.method === 'Console.messageAdded' && msg.params.message.level === 'error') {
        runtimeErrors.push('CONSOLE ERROR: ' + msg.params.message.text);
      }
    };

    await new Promise((resolve) => { ws.onopen = resolve; });

    function send(method, params = {}) {
      const id = msgId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });
    }

    async function evalJs(expression) {
      const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (res.exceptionDetails) {
        throw new Error('Eval error: ' + JSON.stringify(res.exceptionDetails));
      }
      return res.result ? res.result.value : undefined;
    }

    async function waitFor(predicateExpr, timeoutMs = 10000) {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        const ok = await evalJs(predicateExpr);
        if (ok) return;
        await new Promise((r) => setTimeout(r, 100));
      }
      throw new Error('Timed out waiting for: ' + predicateExpr);
    }

    await send('Runtime.enable');
    await send('Console.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });

    await waitFor(`Boolean(document.getElementById('p3dCanvas')) && Boolean(document.getElementById('p3dAcceptBtn'))`);

    // 1. Verify all 4 commodities render non-blank 3D canvas frames
    for (const comm of ['monolithic', 'hybrid', 'oscillator', 'discrete']) {
      await evalJs(`(() => {
        const sel = document.getElementById('p3dCommoditySelect');
        sel.value = '${comm}';
        sel.dispatchEvent(new Event('change'));
      })()`);
      const pxCheck = await evalJs(`(() => {
        const c = document.getElementById('p3dCanvas');
        const d = c.getContext('2d').getImageData(c.width / 2 - 40, c.height / 2 - 40, 80, 80).data;
        let bright = 0;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i] > 25 || d[i+1] > 25 || d[i+2] > 35) bright++;
        }
        return bright;
      })()`);
      assert.ok(pxCheck > 50, `Expected non-blank 3D rendering for ${comm}, got ${pxCheck}`);
    }

    // 2. Test Microscope Controls: 100x zoom, 65deg oblique tilt, Darkfield light, Ring Azimuth slider
    await evalJs(`(() => {
      document.querySelector('[data-mag="100"]').click();
      document.querySelector('[data-tilt-preset="65"]').click();
      document.querySelector('[data-light="darkfield"]').click();
      const sl = document.getElementById('p3dLightAngleSlider');
      sl.value = '145';
      sl.dispatchEvent(new Event('input'));
    })()`);
    const hudText = await evalJs(`document.getElementById('p3dHudBar').textContent`);
    assert.match(hudText, /100×/);
    assert.match(hudText, /Tilt 65°/);
    const scanDoneCount = await evalJs(`document.querySelectorAll('#p3dScanSteps .p3d-scan-step.is-done').length`);
    assert.equal(scanDoneCount, 3, 'Expected all 3 scan discipline steps marked done after 100x + 65deg tilt');

    // 3. Force Pristine Oscillator -> Accept -> PERFECT PASS
    await evalJs(`(() => {
      const cSel = document.getElementById('p3dCommoditySelect');
      cSel.value = 'oscillator';
      cSel.dispatchEvent(new Event('change'));
      const iSel = document.getElementById('p3dInjectSelect');
      iSel.value = 'pristine';
      iSel.dispatchEvent(new Event('change'));
      document.getElementById('p3dAcceptBtn').click();
    })()`);
    await waitFor(`Boolean(document.getElementById('p3dDebriefCard'))`);
    const passDebrief = await evalJs(`document.getElementById('p3dDebriefCard').textContent`);
    assert.match(passDebrief, /PERFECT PASS/);

    // 4. Advance -> Inject Defective Monolithic (sagging_loop) -> Test Category Pill & Tactile Card -> PERFECT REJECT + Focus Defect
    await evalJs(`document.getElementById('p3dNextUnitBtn').click()`);
    await evalJs(`(() => {
      const cSel = document.getElementById('p3dCommoditySelect');
      cSel.value = 'monolithic';
      cSel.dispatchEvent(new Event('change'));
      const iSel = document.getElementById('p3dInjectSelect');
      iSel.value = 'def:sagging_loop';
      iSel.dispatchEvent(new Event('change'));
    })()`);
    // Verify Caliper Measure toggle, Labels toggle, Zone Focus & Mentor Hint banner
    const interactiveCheck = await evalJs(`(() => {
      const mBtn = document.getElementById('p3dMeasureModeBtn');
      mBtn.click();
      const calOn = mBtn.classList.contains('is-active');
      mBtn.click();
      const lBtn = document.getElementById('p3dLabelsBtn');
      const labelsInitial = lBtn.classList.contains('is-active');
      lBtn.click();
      const labelsToggled = lBtn.classList.contains('is-active');
      lBtn.click();
      const zBtn = document.querySelector('#p3dZoneRow .p3d-zone-btn');
      if (zBtn) zBtn.click();
      document.getElementById('p3dHintBtn').click();
      const hintTxt = document.getElementById('p3dHintBanner')?.textContent || '';
      const hasSpecContext = Boolean(document.getElementById('p3dSpecContext'));
      return { calOn, labelsInitial, labelsToggled, hasZone: Boolean(zBtn), hintTxt, hasSpecContext };
    })()`);
    assert.equal(interactiveCheck.calOn, true);
    assert.equal(interactiveCheck.labelsInitial, false);
    assert.equal(interactiveCheck.labelsToggled, true);
    assert.equal(interactiveCheck.hasZone, true);
    assert.equal(interactiveCheck.hasSpecContext, true);
    assert.match(interactiveCheck.hintTxt, /Mentor Hint/);
    const cardCheck = await evalJs(`(() => {
      const allCount = document.querySelectorAll('.p3d-def-card').length;
      document.querySelector('[data-def-cat="Wire Routing"]').click();
      const filteredCount = document.querySelectorAll('.p3d-def-card').length;
      const chk = document.querySelector('input[data-defect-id="sagging_loop"]');
      chk.checked = true;
      chk.dispatchEvent(new Event('change'));
      const isSelected = chk.closest('.p3d-def-card').classList.contains('is-selected');
      const rejectTxt = document.getElementById('p3dRejectBtn').textContent;
      document.getElementById('p3dRejectBtn').click();
      return { allCount, filteredCount, isSelected, rejectTxt };
    })()`);
    assert.ok(cardCheck.allCount >= 10 && cardCheck.filteredCount >= 2, `Expected >=2 Wire Routing cards, got ${cardCheck.filteredCount}`);
    assert.equal(cardCheck.isSelected, true);
    assert.match(cardCheck.rejectTxt, /1 Cited/);
    await waitFor(`Boolean(document.getElementById('p3dDebriefCard'))`);
    const rejDebrief = await evalJs(`document.getElementById('p3dDebriefCard').textContent`);
    assert.match(rejDebrief, /PERFECT REJECT/);
    assert.match(rejDebrief, /TM 2010/);

    await evalJs(`document.querySelector('[data-focus-defect="0"]').click()`);
    await new Promise((r) => setTimeout(r, 150));

    // 5. Endless Gauntlet Hearts + Leaderboard + Theme Toggle
    await evalJs(`document.querySelector('[data-sim-mode="endless"]').click()`);
    const endText = await evalJs(`document.getElementById('p3dConsoleCol').textContent`);
    assert.match(endText, /❤️❤️❤️/);

    await evalJs(`document.getElementById('p3dThemeToggle').click()`);
    const themeVal = await evalJs(`document.documentElement.getAttribute('data-theme')`);
    assert.equal(themeVal, 'light');

    // Verify XP Rank badge, SFX toggle, Loupe, Split Compare, Auto Sweep & 22-Defect Codex
    const topChecks = await evalJs(`(() => {
      const rankTxt = document.getElementById('p3dRankBadge').textContent;
      const sfxBtn = document.getElementById('p3dSoundToggle');
      sfxBtn.click();
      const lBtn = document.getElementById('p3dLoupeBtn');
      lBtn.click();
      const loupeOn = lBtn.classList.contains('is-active');
      lBtn.click();
      const cBtn = document.getElementById('p3dCompareBtn');
      cBtn.click();
      const cmpOn = cBtn.classList.contains('is-active');
      cBtn.click();
      const swBtn = document.getElementById('p3dSweepBtn');
      swBtn.click();
      const swOn = swBtn.classList.contains('is-active');
      swBtn.click();
      document.getElementById('p3dCodexBtn').click();
      const codexCount = document.querySelectorAll('#p3dCodexPanel [data-codex-launch]').length;
      const launch = document.querySelector('[data-codex-launch="crystal_blank_chip"]');
      if (launch) launch.click();
      const afterUnitComm = document.getElementById('p3dCommoditySelect').value;
      return { rankTxt, sfxAfter: sfxBtn.textContent, loupeOn, cmpOn, swOn, codexCount, afterUnitComm };
    })()`);
    assert.match(topChecks.rankTxt, /XP/);
    assert.match(topChecks.sfxAfter, /SFX Off/);
    assert.equal(topChecks.loupeOn, true);
    assert.equal(topChecks.cmpOn, true);
    assert.equal(topChecks.swOn, true);
    assert.equal(topChecks.codexCount, 43);
    assert.equal(topChecks.afterUnitComm, 'oscillator');

    // Verify optical graticule select, Z-focus slider/AF, Snapshot & Lot Log buttons, and Leaderboard category analytics
    const optChecks = await evalJs(`(() => {
      const rSel = document.getElementById('p3dReticleSelect');
      rSel.value = 'ball_gauge';
      rSel.dispatchEvent(new Event('change'));
      const fSl = document.getElementById('p3dFocusSlider');
      fSl.value = '22';
      fSl.dispatchEvent(new Event('input'));
      const afBtn = document.getElementById('p3dAutoFocusBtn');
      const afOff = !afBtn.classList.contains('is-active');
      afBtn.click();
      const hasSnap = Boolean(document.getElementById('p3dSnapBtn'));
      const hasLog = Boolean(document.getElementById('p3dExportLogBtn'));
      document.getElementById('p3dTopBoardBtn').click();
      const hasCatAna = Boolean(document.getElementById('p3dCatAnalytics'));
      return { rVal: rSel.value, afOff, afBackOn: afBtn.classList.contains('is-active'), hasSnap, hasLog, hasCatAna };
    })()`);
    assert.equal(optChecks.rVal, 'ball_gauge');
    assert.equal(optChecks.afOff, true);
    assert.equal(optChecks.afBackOn, true);
    assert.equal(optChecks.hasSnap, true);
    assert.equal(optChecks.hasLog, true);
    assert.equal(optChecks.hasCatAna, true);

    // Verify all 4 Hybrid configurations render cleanly via #p3dHybridConfigSelect
    await evalJs(`document.getElementById('p3dTopBoardBtn').click()`);
    await evalJs(`(() => {
      const c = document.getElementById('p3dCommoditySelect');
      c.value = 'hybrid';
      c.dispatchEvent(new Event('change'));
    })()`);
    for (const hCfg of ['dual_asic_mcm', 'power_dc_dc', 'rf_microwave_ltcc', 'quad_sensor_afe']) {
      const hCheck = await evalJs(`(() => {
        const hs = document.getElementById('p3dHybridConfigSelect');
        hs.value = '${hCfg}';
        hs.dispatchEvent(new Event('change'));
        const c = document.getElementById('p3dCanvas');
        const d = c.getContext('2d').getImageData(c.width / 2 - 40, c.height / 2 - 40, 80, 80).data;
        let bright = 0;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i] > 25 || d[i+1] > 25 || d[i+2] > 35) bright++;
        }
        return { bright, hud: document.getElementById('p3dHudBar').textContent };
      })()`);
      assert.ok(hCheck.bright > 50, `Expected non-blank render for hybrid ${hCfg}`);
      assert.match(hCheck.hud, /Hybrid/);
    }

    // Verify Cosmetic Trap (#1), Story Mode (#7), and Scenario Builder (#10)
    const expChecks = await evalJs(`(() => {
      const iSel = document.getElementById('p3dInjectSelect');
      iSel.value = 'cosmetic_trap';
      iSel.dispatchEvent(new Event('change'));
      document.getElementById('p3dAcceptBtn').click();
      const cosTxt = document.getElementById('p3dDebriefCard').textContent;

      document.querySelector('[data-sim-mode="story"]').click();
      const hasStory = Boolean(document.getElementById('p3dStoryBanner'));
      const hasRca = Boolean(document.getElementById('p3dRootCauseSelect'));

      document.getElementById('p3dBuilderBtn').click();
      const hasBuilder = Boolean(document.getElementById('p3dBuilderPanel'));
      const shareVal = document.getElementById('p3dShareUrlInput').value;
      document.getElementById('p3dLaunchCustomBtn').click();
      const afterLaunch = !document.getElementById('p3dBuilderPanel');

      // Verify Defect Subtlety selector & Vary Appearance button
      const subSel = document.getElementById('p3dSubtletySelect');
      subSel.value = 'marginal';
      subSel.dispatchEvent(new Event('change'));
      const subVal = subSel.value;
      const beforeVary = document.getElementById('p3dCanvas').toDataURL('image/png');
      document.getElementById('p3dVaryLookBtn').click();
      const afterVary = document.getElementById('p3dCanvas').toDataURL('image/png');
      return { cosTxt, hasStory, hasRca, hasBuilder, shareVal, afterLaunch, subVal, varyChanged: beforeVary !== afterVary };
    })()`);
    assert.match(expChecks.cosTxt, /GUARDRAIL PASS/);
    assert.equal(expChecks.hasStory, true);
    assert.equal(expChecks.hasRca, true);
    assert.equal(expChecks.hasBuilder, true);
    assert.match(expChecks.shareVal, /#scenario=/);
    assert.equal(expChecks.afterLaunch, true);
    assert.equal(expChecks.subVal, 'marginal');
    assert.equal(expChecks.varyChanged, true);

    assert.deepEqual(runtimeErrors, [], 'Unexpected browser console/runtime errors: ' + runtimeErrors.join(' | '));
  } finally {
    if (ws) ws.close();
    chrome.kill();
    server.close();
    await new Promise((r) => setTimeout(r, 250));
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // Ignore transient Windows temp lock
    }
  }
});
