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

test('Headless Chrome E2E: Live 3D Wire-Bond Pull & Ball-Shear Mechanics Lab', {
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
    const filePath = path.join(rootDir, urlPath === '/' ? 'wirebond-3d-lab.html' : urlPath);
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
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wirebond-3d-e2e-'));

  const chrome = spawn(chromeBin, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    `http://127.0.0.1:${port}/wirebond-3d-lab.html`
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

    const pages = await (await fetch(`http://127.0.0.1:${new URL(wsUrl).port}/json`)).json();
    const pageWsUrl = pages.find((p) => p.type === 'page' && p.url.includes('wirebond-3d-lab.html'))?.webSocketDebuggerUrl;
    assert.ok(pageWsUrl, 'Could not locate wirebond-3d-lab.html page target');

    ws = new WebSocket(pageWsUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });

    let msgId = 0;
    const runtimeErrors = [];
    const pending = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        runtimeErrors.push(msg.params?.exceptionDetails?.text || 'Runtime exception');
      }
    });

    const cdp = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++msgId;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
    const evalJs = async (expression) => {
      const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
      return r.result?.value;
    };

    await cdp('Runtime.enable');
    await cdp('Page.enable');
    await new Promise((r) => setTimeout(r, 250));

    const result = await evalJs(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const canvas = document.getElementById('wb3dCanvas');
      const sampleCanvasStats = () => {
        const g = canvas.getContext('2d');
        const data = g.getImageData(0, 0, canvas.width, canvas.height).data;
        let nonDark = 0;
        let brightAccent = 0;
        for (let i = 0; i < data.length; i += 16) {
          const r = data[i], gr = data[i + 1], b = data[i + 2];
          if (r > 26 || gr > 26 || b > 34) nonDark += 1;
          if (r > 130 || gr > 130 || b > 150) brightAccent += 1;
        }
        return { total: Math.ceil(data.length / 16), nonDark, brightAccent };
      };
      const initialPixels = sampleCanvasStats();
      const initialKpi = document.getElementById('wb3dKpiGrid')?.textContent || '';
      const initialHook = document.getElementById('wb3dHookPosSlider')?.value || '';

      // Change hook position and verify telemetry & canvas pixels update
      const hookSl = document.getElementById('wb3dHookPosSlider');
      hookSl.value = '75';
      hookSl.dispatchEvent(new Event('input'));
      await sleep(30);
      const offSpecKpi = document.getElementById('wb3dKpiGrid')?.textContent || '';
      const movedPixels = sampleCanvasStats();

      // Reset to MIL-STD-883 default apex
      document.getElementById('wb3dMilDefaultBtn').click();
      await sleep(30);
      const resetHook = document.getElementById('wb3dHookPosSlider')?.value || '';

      // Switch configuration to Heavy Al Power
      const cfgSel = document.getElementById('wb3dConfigSelect');
      cfgSel.value = 'heavy_al_power';
      cfgSel.dispatchEvent(new Event('change'));
      await sleep(40);
      const powerKpi = document.getElementById('wb3dKpiGrid')?.textContent || '';

      // Run animated destructive pull test
      document.getElementById('wb3dRunTestBtn').click();
      await sleep(1450);
      const chartText = document.getElementById('wb3dForceChart')?.textContent || '';
      const hasFbdSvg = Boolean(document.querySelector('#wb3dFbdCard svg'));
      const hasForensicSvg = Boolean(document.querySelector('#wb3dForensicCard svg'));

      // Run 10-wire lot pull (animated ~1.0s) & export MD/CSV
      document.getElementById('wb3dLotBtn').click();
      await sleep(1250);
      const lotText = document.getElementById('wb3dLotBox')?.textContent || '';
      const lotBars = document.querySelectorAll('#wb3dLotBarSvg rect').length;
      document.getElementById('wb3dExportMdBtn').click();
      const expMdTxt = document.getElementById('wb3dExportFeedback')?.textContent || '';
      document.getElementById('wb3dExportCsvBtn').click();
      const expCsvTxt = document.getElementById('wb3dExportFeedback')?.textContent || '';

      // Switch to NDPT TM 2023 mode & run elastic proof test
      document.getElementById('wb3dModeNdptBtn').click();
      await sleep(40);
      document.getElementById('wb3dRunTestBtn').click();
      await sleep(1300);
      const ndptVerdict = document.getElementById('wb3dVerdictBox')?.textContent || '';

      // Trigger Bond Formation animation briefly
      document.getElementById('wb3dFormAnimBtn').click();
      await sleep(120);

      // Toggle Mystery Challenge mode & submit a diagnosis
      document.getElementById('wb3dMysteryBtn').click();
      await sleep(40);
      const scenDisabled = Boolean(document.getElementById('wb3dScenarioSelect')?.disabled);
      document.getElementById('wb3dMysterySubmitBtn').click();
      await sleep(30);
      const mystStatus = document.getElementById('wb3dMysteryStatus')?.textContent || '';
      document.getElementById('wb3dMysteryBtn').click();
      await sleep(30);

      // Select Staggered Dual-Row (PdCu), toggle Die Cutaway, SEM-BSE, Thermal Cycles & Process Tuner
      cfgSel.value = 'staggered_dual_row';
      cfgSel.dispatchEvent(new Event('change'));
      await sleep(30);
      document.getElementById('wb3dCutawayBtn').click();
      document.getElementById('wb3dForensicModeBtn').click();
      await sleep(30);
      const forensicSemText = document.getElementById('wb3dForensicCard')?.textContent || '';

      const tcSl = document.getElementById('wb3dThermalCyclesSlider');
      tcSl.value = '1500';
      tcSl.dispatchEvent(new Event('input'));
      await sleep(20);

      document.getElementById('wb3dTunerToggleBtn').click();
      await sleep(20);
      const usSl = document.getElementById('wb3dUsPowerSlider');
      usSl.value = '130';
      usSl.dispatchEvent(new Event('input'));
      await sleep(30);
      const tunerCraterText = document.getElementById('wb3dTunerStatus')?.textContent || '';

      // Verify SEM & EDS Bond-Lift Forensic Panel & switch to Cu-Al Halogen Corrosion
      const semSel = document.getElementById('wb3dSemModeSelect');
      const hasEdsSvg = Boolean(document.getElementById('wb3dEdsSvg'));
      if (semSel) {
        semSel.value = 'cu_halogen_corrosion';
        semSel.dispatchEvent(new Event('change'));
        await sleep(30);
      }
      const semPanelText = document.getElementById('wb3dSemPanel')?.textContent || '';
      const semMatrixRows = document.querySelectorAll('#wb3dSemPanel tbody tr').length;

      // Switch to Ball Shear mode & test low ram height artifact
      document.getElementById('wb3dModeShearBtn').click();
      await sleep(40);
      const ramSl = document.getElementById('wb3dRamHeightSlider');
      ramSl.value = '1.5';
      ramSl.dispatchEvent(new Event('input'));
      await sleep(30);
      const shearVerdict = document.getElementById('wb3dVerdictBox')?.textContent || '';
      const shearPixels = sampleCanvasStats();

      return {
        canvasOk: Boolean(canvas && canvas.width > 0 && canvas.height > 0),
        initialNonDarkRatio: initialPixels.nonDark / Math.max(1, initialPixels.total),
        initialBrightAccent: initialPixels.brightAccent,
        pixelsChangedOnHookMove: movedPixels.nonDark !== initialPixels.nonDark || movedPixels.brightAccent !== initialPixels.brightAccent,
        shearNonDarkRatio: shearPixels.nonDark / Math.max(1, shearPixels.total),
        initialHook,
        resetHook,
        kpiChanged: initialKpi !== offSpecKpi,
        powerChanged: powerKpi !== initialKpi,
        chartHasRupture: /Rupture:/i.test(chartText),
        hasFbdSvg,
        hasForensicSvg,
        lotHasCpk: /Cpk =/i.test(lotText),
        lotBars,
        expMdTxt,
        expCsvTxt,
        ndptVerdict,
        scenDisabled,
        mystStatus,
        forensicSemText,
        tunerCraterText,
        hasEdsSvg,
        semPanelText,
        semMatrixRows,
        shearInvalid: /INVALID_TEST/i.test(shearVerdict)
      };
    })()`);

    assert.deepEqual(runtimeErrors, [], `Unexpected browser errors: ${runtimeErrors.join('; ')}`);
    assert.equal(result.canvasOk, true);
    assert.ok(result.initialNonDarkRatio > 0.10, `Expected non-blank 3D canvas (>10% rendered), got ${result.initialNonDarkRatio}`);
    assert.ok(result.initialBrightAccent > 400, `Expected bright 3D highlights/vectors, got ${result.initialBrightAccent}`);
    assert.equal(result.pixelsChangedOnHookMove, true);
    assert.ok(result.shearNonDarkRatio > 0.10, `Expected non-blank Ball Shear 3D canvas, got ${result.shearNonDarkRatio}`);
    assert.equal(result.resetHook, result.initialHook);
    assert.equal(result.kpiChanged, true);
    assert.equal(result.powerChanged, true);
    assert.equal(result.chartHasRupture, true);
    assert.equal(result.hasFbdSvg, true);
    assert.equal(result.hasForensicSvg, true);
    assert.equal(result.lotHasCpk, true);
    assert.ok(result.lotBars >= 10, `Expected >= 10 bars in lot SVG, got ${result.lotBars}`);
    assert.match(result.expMdTxt, /Exported MD/);
    assert.match(result.expCsvTxt, /Exported CSV/);
    assert.match(result.ndptVerdict, /TM 2023 NDPT/);
    assert.equal(result.scenDisabled, true);
    assert.ok(result.mystStatus.length > 0);
    assert.match(result.forensicSemText, /SEM-BSE/);
    assert.match(result.tunerCraterText, /Cratering/i);
    assert.equal(result.hasEdsSvg, true);
    assert.match(result.semPanelText, /Cu₉Al₄/);
    assert.match(result.semPanelText, /2\.62/);
    assert.equal(result.semMatrixRows, 8);
    assert.equal(result.shearInvalid, true);
  } finally {
    if (ws) ws.close();
    const exited = new Promise((resolve) => {
      if (chrome.exitCode !== null) resolve();
      else chrome.once('exit', resolve);
    });
    chrome.kill('SIGTERM');
    await Promise.race([exited, new Promise((r) => setTimeout(r, 1500))]);
    server.close();
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // Ignore cleanup errors
    }
  }
});
