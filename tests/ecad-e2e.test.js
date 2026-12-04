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

test('Headless Chrome E2E: ECAD Cross-Probe Studio (Demo Package, BOM Compare, DNP Verify, QA Audit, Text Search & Rotation)', {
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
    const filePath = path.join(rootDir, urlPath === '/' ? 'ecad-cross-probe/index.html' : urlPath);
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
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ecad-e2e-'));

  const chrome = spawn(chromeBin, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    `http://127.0.0.1:${port}/ecad-cross-probe/index.html`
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

    async function waitFor(predicateExpr, timeoutMs = 12000) {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        const ok = await evalJs(predicateExpr);
        if (ok) return;
        await new Promise((r) => setTimeout(r, 120));
      }
      throw new Error('Timed out waiting for: ' + predicateExpr);
    }

    await send('Runtime.enable');
    await send('Console.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

    await waitFor(`Boolean(document.getElementById('loadDemoPackageBtn'))`);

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

    assert.deepEqual(runtimeErrors, [], 'Unexpected browser console/runtime errors: ' + runtimeErrors.join(' | '));
  } finally {
    if (ws) ws.close();
    chrome.kill();
    server.close();
    await new Promise((r) => setTimeout(r, 250));
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // Ignore transient Windows temp directory lock after Chrome exit
    }
  }
});
