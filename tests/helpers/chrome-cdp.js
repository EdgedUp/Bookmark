'use strict';

const { spawn, execSync } = require('node:child_process');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const DEFAULT_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.wasm': 'application/wasm',
  '.xml': 'application/xml; charset=utf-8',
  '.cvg': 'application/xml; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json'
};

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
      // Try next binary candidate.
    }
  }
  return null;
}

async function startStaticServer(rootDir, { defaultFile = 'index.html', mimeOverrides = {} } = {}) {
  const mime = { ...DEFAULT_MIME, ...mimeOverrides };
  const resolvedRoot = path.resolve(rootDir);

  const server = http.createServer((req, res) => {
    const rawPath = decodeURIComponent((req.url || '/').split('?')[0]);
    const relPath = rawPath === '/' ? defaultFile : rawPath.replace(/^\/+/, '');
    const filePath = path.resolve(resolvedRoot, relPath);
    if (!filePath.startsWith(resolvedRoot + path.sep) && filePath !== resolvedRoot) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': mime[path.extname(filePath).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return { server, port };
}

async function launchCdpSession({
  chromeBin,
  url,
  viewport = null,
  extraArgs = [],
  enableConsole = true,
  enablePage = true,
  targetPredicate = null,
  readySelector = null,
  readyTimeoutMs = 12000,
  startupTimeoutMs = 12000,
  disableGpu = true
} = {}) {
  if (!chromeBin) {
    throw new Error('chromeBin is required for launchCdpSession');
  }
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'milspec-cdp-'));
  const chromeArgs = [
    '--headless=new',
    '--no-sandbox',
    ...(disableGpu ? ['--disable-gpu'] : []),
    '--disable-dev-shm-usage',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    ...extraArgs,
    url
  ];

  const chrome = spawn(chromeBin, chromeArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
  let wsUrl = '';
  let stderrTail = '';
  let exitedEarly = false;

  chrome.stderr.on('data', (chunk) => {
    const text = chunk.toString();
    stderrTail = (stderrTail + text).slice(-2000);
    const match = text.match(/DevTools listening on (ws:\/\/[^\s]+)/);
    if (match && !wsUrl) wsUrl = match[1];
  });
  chrome.once('exit', () => {
    exitedEarly = true;
  });

  let ws = null;
  let closed = false;

  async function close() {
    if (closed) return;
    closed = true;
    try {
      if (ws && ws.readyState !== WebSocket.CLOSED) ws.close();
    } catch {
      // Ignore close errors.
    }
    const exited = new Promise((resolve) => {
      if (chrome.exitCode !== null) resolve();
      else chrome.once('exit', resolve);
    });
    try {
      chrome.kill('SIGTERM');
    } catch {
      // Ignore if already terminated.
    }
    await Promise.race([exited, new Promise((r) => setTimeout(r, 1500))]);
    if (chrome.exitCode === null) {
      try {
        chrome.kill('SIGKILL');
      } catch {
        // Ignore.
      }
    }
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // Ignore transient temp profile cleanup locks.
    }
  }

  try {
    const startWait = Date.now();
    while (!wsUrl && !exitedEarly && Date.now() - startWait < startupTimeoutMs) {
      await new Promise((r) => setTimeout(r, 50));
    }
    if (!wsUrl) {
      throw new Error(`Chrome DevTools endpoint failed to start (${stderrTail.trim() || 'no stderr'})`);
    }

    const debugOrigin = `http://127.0.0.1:${new URL(wsUrl).port}`;
    let pageTarget = null;
    while (!pageTarget && Date.now() - startWait < startupTimeoutMs) {
      try {
        const targets = await (await fetch(`${debugOrigin}/json/list`)).json();
        pageTarget = targetPredicate
          ? targets.find(targetPredicate)
          : targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      } catch {
        // Retry while DevTools target list warms up.
      }
      if (!pageTarget) await new Promise((r) => setTimeout(r, 50));
    }
    if (!pageTarget || !pageTarget.webSocketDebuggerUrl) {
      throw new Error('Could not locate Chrome page DevTools target');
    }

    ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    let msgId = 1;
    const pending = new Map();
    const runtimeErrors = [];

    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        runtimeErrors.push('EXCEPTION: ' + JSON.stringify(msg.params?.exceptionDetails || msg.params));
      } else if (msg.method === 'Console.messageAdded' && msg.params?.message?.level === 'error') {
        runtimeErrors.push('CONSOLE ERROR: ' + msg.params.message.text);
      }
    });

    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', (err) => reject(err?.error || new Error('CDP WebSocket error')), { once: true });
    });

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
        throw new Error('Evaluation exception: ' + JSON.stringify(res.exceptionDetails));
      }
      return res.result ? res.result.value : undefined;
    }

    async function waitFor(predicateExpr, optsOrTimeout = {}) {
      const opts = typeof optsOrTimeout === 'number' ? { timeoutMs: optsOrTimeout } : (optsOrTimeout || {});
      const timeoutMs = opts.timeoutMs || 12000;
      const intervalMs = opts.intervalMs || 75;
      const label = opts.label || predicateExpr;
      const start = Date.now();
      let lastErr = null;
      while (Date.now() - start < timeoutMs) {
        try {
          const ok = await evalJs(predicateExpr);
          if (ok) return ok;
          lastErr = null;
        } catch (err) {
          lastErr = err;
        }
        await new Promise((r) => setTimeout(r, intervalMs));
      }
      const extra = lastErr ? ` (last error: ${lastErr.message})` : '';
      throw new Error(`Timed out after ${timeoutMs}ms waiting for: ${label}${extra}`);
    }

    async function waitForSelector(selector, { timeoutMs = 12000 } = {}) {
      return waitFor(`Boolean(document.querySelector(${JSON.stringify(selector)}))`, {
        timeoutMs,
        label: `selector ${selector}`
      });
    }

    await send('Runtime.enable');
    if (enableConsole) await send('Console.enable');
    if (enablePage) await send('Page.enable');
    await send('DOM.enable');
    if (viewport) {
      await send('Emulation.setDeviceMetricsOverride', {
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: viewport.deviceScaleFactor ?? 1,
        mobile: viewport.mobile ?? false
      });
    }

    if (readySelector) {
      await waitForSelector(readySelector, { timeoutMs: readyTimeoutMs });
    }

    return {
      chrome,
      ws,
      runtimeErrors,
      send,
      evalJs,
      waitFor,
      waitForSelector,
      close
    };
  } catch (err) {
    await close();
    throw err;
  }
}

module.exports = {
  findChromeBinary,
  startStaticServer,
  launchCdpSession
};
