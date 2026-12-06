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

test('Headless Chrome E2E: Live 3D Real-Time X-Ray & CT Laminography Inspection Lab', {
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
    const filePath = path.join(rootDir, urlPath === '/' ? 'xray-3d-lab.html' : urlPath);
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
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xray-3d-e2e-'));

  const chrome = spawn(chromeBin, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    `http://127.0.0.1:${port}/xray-3d-lab.html`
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
    const pageWsUrl = pages.find((p) => p.type === 'page' && p.url.includes('xray-3d-lab.html'))?.webSocketDebuggerUrl;
    assert.ok(pageWsUrl, 'Could not locate xray-3d-lab.html page target');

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
      const canvas = document.getElementById('xr3dCanvas');
      const getPixelSig = () => {
        const g = canvas.getContext('2d');
        const d = g.getImageData(0, 0, canvas.width, canvas.height).data;
        let sum = 0;
        let nonUniform = 0;
        for (let i = 0; i < d.length; i += 24) {
          sum += d[i] + d[i + 1] + d[i + 2];
          if (Math.abs(d[i] - 212) > 25 || Math.abs(d[i + 2] - 232) > 25) nonUniform += 1;
        }
        return { sum, nonUniform };
      };

      const bgaSig = getPixelSig();

      // Test BGA Head-in-Pillow oblique tilt trap (0 deg warning -> 55 deg optimal)
      const modeSel = document.getElementById('xr3dModeSelect');
      modeSel.value = 'bga_head_in_pillow';
      modeSel.dispatchEvent(new Event('change'));
      await sleep(30);
      const hipNadirText = document.getElementById('xr3dVerdictBox')?.textContent || '';

      const tiltSl = document.getElementById('xr3dTiltSlider');
      tiltSl.value = '55';
      tiltSl.dispatchEvent(new Event('input'));
      await sleep(30);
      const hipObliqueText = document.getElementById('xr3dVerdictBox')?.textContent || '';
      const hipObliqueSig = getPixelSig();

      // Switch through remaining 9 commodities & verify non-blank rendering
      const commSel = document.getElementById('xr3dCommoditySelect');
      const commIds = ['pem', 'hermetic', 'magnetics', 'power', 'capacitors', 'pcb_pth', 'connectors', 'relays', 'flipchip'];
      const commSigs = {};
      for (const cid of commIds) {
        commSel.value = cid;
        commSel.dispatchEvent(new Event('change'));
        await sleep(30);
        commSigs[cid] = getPixelSig().nonUniform;
      }

      // Toggle 3D-CT Z-Slice, Palette, and Blind Audit
      document.getElementById('xr3dCtToggleBtn').click();
      const palSel = document.getElementById('xr3dPaletteSelect');
      palSel.value = 'thermal';
      palSel.dispatchEvent(new Event('change'));
      await sleep(30);
      const thermalSig = getPixelSig();
      palSel.value = 'emboss';
      palSel.dispatchEvent(new Event('change'));
      await sleep(30);
      const embossSig = getPixelSig();

      // Verify Live Line-Profile Densitometer SVG, Window/Level Contrast slider & Auto-Optimize
      const profPoints = document.querySelector('#xr3dProfileSvg polyline')?.getAttribute('points') || '';
      const conSl = document.getElementById('xr3dContrastSlider');
      conSl.value = '172';
      conSl.dispatchEvent(new Event('input'));
      await sleep(30);
      const contrastSig = getPixelSig();

      document.getElementById('xr3dAutoTuneBtn').click();
      await sleep(30);
      const autoTuneTilt = document.getElementById('xr3dTiltSlider').value;

      const expMdOk = Boolean(document.getElementById('xr3dExportMdBtn'));
      const expCsvOk = Boolean(document.getElementById('xr3dExportCsvBtn'));
      document.getElementById('xr3dExportMdBtn').click();
      document.getElementById('xr3dExportCsvBtn').click();

      // Toggle IQI Phantom & Caliper
      document.getElementById('xr3dIqiBtn').click();
      await sleep(25);
      const iqiSig = getPixelSig();
      document.getElementById('xr3dCaliperBtn').click();
      const caliperActive = /ON/i.test(document.getElementById('xr3dCaliperBtn').textContent || '');

      // Exercise all 5 Engineering Hub tabs
      document.getElementById('xr3dTabBtnCalc').click();
      await sleep(20);
      const calcCards = document.querySelectorAll('#xr3dGuidePanel .xr3d-calc-card').length;

      document.getElementById('xr3dTabBtnTutorials').click();
      await sleep(20);
      const tutCards = document.querySelectorAll('#xr3dGuidePanel .xr3d-tut-card').length;

      document.getElementById('xr3dTabBtnSpecs').click();
      await sleep(20);
      const specInp = document.getElementById('xr3dSpecSearch');
      specInp.value = 'MLCC';
      specInp.dispatchEvent(new Event('input'));
      await sleep(20);
      const filteredSpecRows = document.querySelectorAll('#xr3dGuidePanel tbody tr').length;

      document.getElementById('xr3dTabBtnArtifacts').click();
      await sleep(20);
      const artCards = document.querySelectorAll('#xr3dGuidePanel .xr3d-tut-card').length;

      document.getElementById('xr3dTabBtnAtlas').click();
      await sleep(20);

      // Test 3-Tier Realism & Live Obvious vs. Subtle Split-Screen Comparator on an active failure mode
      modeSel.value = 'fc_underfill_void_extrusion';
      modeSel.dispatchEvent(new Event('change'));
      await sleep(25);
      document.getElementById('xr3dRealismObvious').click();
      await sleep(25);
      const obviousSig = getPixelSig();
      document.getElementById('xr3dRealismExpert').click();
      await sleep(25);
      const expertSig = getPixelSig();
      const overlayHiddenInExpert = /OFF/i.test(document.getElementById('xr3dVoidOverlayBtn').textContent || '');

      document.getElementById('xr3dCompareBtn').click();
      await sleep(30);
      const cmpSlider = document.getElementById('xr3dCompareSlider');
      cmpSlider.value = '65';
      cmpSlider.dispatchEvent(new Event('input'));
      await sleep(25);
      const compareSig = getPixelSig();

      document.getElementById('xr3dBlindBtn').click();
      await sleep(30);
      const modeDisabledInBlind = Boolean(modeSel.disabled);
      const autoTuneDisabledInBlind = Boolean(document.getElementById('xr3dAutoTuneBtn').disabled);
      document.getElementById('xr3dBlindSubmitBtn').click();
      await sleep(20);
      const blindStatus = document.getElementById('xr3dBlindStatus')?.textContent || '';

      const guideRows = document.querySelectorAll('#xr3dGuidePanel tbody tr').length;

      return {
        canvasOk: Boolean(canvas && canvas.width > 0 && canvas.height > 0),
        bgaNonUniform: bgaSig.nonUniform,
        hipNadirHasTrap: /BLIND SPOT/i.test(hipNadirText),
        hipObliqueOptimal: /Optimal/i.test(hipObliqueText),
        pixelsChangedOnTilt: hipObliqueSig.sum !== bgaSig.sum,
        commSigs,
        thermalChanged: thermalSig.sum !== hipObliqueSig.sum,
        embossChanged: embossSig.sum !== thermalSig.sum,
        profPointsLen: profPoints.length,
        contrastChanged: contrastSig.sum !== embossSig.sum,
        autoTuneTiltOk: Number(autoTuneTilt) >= 45,
        expMdOk,
        expCsvOk,
        iqiChanged: iqiSig.sum !== contrastSig.sum,
        caliperActive,
        calcCards,
        tutCards,
        filteredSpecRows,
        artCards,
        realismChanged: obviousSig.sum !== expertSig.sum,
        overlayHiddenInExpert,
        compareChanged: compareSig.sum !== expertSig.sum,
        modeDisabledInBlind,
        autoTuneDisabledInBlind,
        blindStatusLen: blindStatus.length,
        guideRows
      };
    })()`);

    assert.deepEqual(runtimeErrors, [], `Unexpected browser errors: ${runtimeErrors.join('; ')}`);
    assert.equal(result.canvasOk, true);
    assert.ok(result.bgaNonUniform > 500, `Expected non-blank BGA X-Ray canvas, got ${result.bgaNonUniform}`);
    assert.equal(result.hipNadirHasTrap, true);
    assert.equal(result.hipObliqueOptimal, true);
    assert.equal(result.pixelsChangedOnTilt, true);
    Object.entries(result.commSigs).forEach(([cid, cnt]) => {
      assert.ok(cnt > 200, `Expected non-blank X-Ray canvas for ${cid}, got ${cnt}`);
    });
    assert.equal(result.thermalChanged, true);
    assert.equal(result.embossChanged, true);
    assert.ok(result.profPointsLen > 30, 'Expected live densitometer SVG polyline points');
    assert.equal(result.contrastChanged, true);
    assert.equal(result.autoTuneTiltOk, true);
    assert.equal(result.expMdOk, true);
    assert.equal(result.expCsvOk, true);
    assert.equal(result.iqiChanged, true);
    assert.equal(result.caliperActive, true);
    assert.equal(result.calcCards, 4);
    assert.equal(result.tutCards, 6);
    assert.ok(result.filteredSpecRows >= 1 && result.filteredSpecRows < 16);
    assert.equal(result.artCards, 8);
    assert.equal(result.realismChanged, true);
    assert.equal(result.overlayHiddenInExpert, true);
    assert.equal(result.compareChanged, true);
    assert.equal(result.modeDisabledInBlind, true);
    assert.equal(result.autoTuneDisabledInBlind, true);
    assert.ok(result.blindStatusLen > 0);
    assert.equal(result.guideRows, 5);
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
