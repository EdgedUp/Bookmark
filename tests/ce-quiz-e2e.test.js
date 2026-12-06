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

test('Headless Chrome E2E: CE Quiz Arena (120 Qs, Lifelines, Right/Wrong Teaching Context, High Scores & Theme)', {
  skip: !chromeBin && 'No Chrome/Chromium binary available'
}, async () => {
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml'
  };

  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent(req.url.split('?')[0]);
    const filePath = path.join(rootDir, urlPath === '/' ? 'ce-quiz.html' : urlPath);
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
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ce-quiz-e2e-'));

  const chrome = spawn(chromeBin, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    `http://127.0.0.1:${port}/ce-quiz.html`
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
    await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });

    await waitFor(`Boolean(document.getElementById('ceqLobby'))`);

    // 1. Verify Lobby: 12 topics, 7 modes, 140+ question bank, and Daily Challenge card
    const lobbyCheck = await evalJs(`({
      topics: document.querySelectorAll('.ceq-topic-chip').length,
      modes: document.querySelectorAll('.ceq-mode-card').length,
      hasDailyCard: Boolean(document.getElementById('ceqDailyCard')),
      heroText: document.querySelector('.ceq-hero')?.textContent || ''
    })`);
    assert.equal(lobbyCheck.topics, 12);
    assert.equal(lobbyCheck.modes, 7);
    assert.equal(lobbyCheck.hasDailyCard, true);
    assert.match(lobbyCheck.heroText, /140\+/);

    // 1b. Play Today's Daily 5 Challenge (3 Core + 1 Visual Plate with Zoom + 1 Math + Deep-Links)
    await evalJs(`document.getElementById('ceqDailyBtn').click()`);
    await waitFor(`Boolean(document.getElementById('ceqArena'))`);
    let sawVisual = false;
    let sawMath = false;
    for (let di = 0; di < 5; di++) {
      await waitFor(`Boolean(document.getElementById('ceqQuestionText')) && !document.getElementById('ceqExplainCard')`);
      const qState = await evalJs(`(() => {
        const img = document.getElementById('ceqVisualImg');
        const mathBadge = document.querySelector('.ceq-math-badge');
        return {
          hasImg: Boolean(img),
          imgLoaded: img ? (img.complete && img.naturalWidth > 0) : false,
          hasMath: Boolean(mathBadge)
        };
      })()`);
      if (qState.hasImg) {
        await waitFor(`(() => { const i = document.getElementById('ceqVisualImg'); return Boolean(i && i.complete && i.naturalWidth > 0); })()`);
        sawVisual = true;
        await evalJs(`document.getElementById('ceqZoomPlateBtn').click()`);
        await waitFor(`Boolean(document.getElementById('ceqLightbox'))`);
        await evalJs(`document.querySelector('#ceqLightbox button').click()`);
      }
      if (qState.hasMath) sawMath = true;

      // Pick choice 0 (works for both right or wrong; verify teaching card & Finder deep-link appear)
      const ansState = await evalJs(`(() => {
        document.querySelector('.ceq-option-btn[data-choice-idx="0"]').click();
        const link = document.querySelector('#ceqExplainCard .ceq-finder-link');
        return {
          hasExplain: Boolean(document.getElementById('ceqExplainCard')),
          hasDeepLink: Boolean(link),
          deepHref: link ? link.getAttribute('href') : ''
        };
      })()`);
      assert.equal(ansState.hasExplain, true);
      assert.equal(ansState.hasDeepLink, true);
      assert.match(ansState.deepHref, /^(\.\/)?DLA%20MilSpec%20Finder\.html#tab=/);

      await evalJs(`document.getElementById('ceqNextBtn').click()`);
    }
    assert.equal(sawVisual, true, 'Daily 5 should include 1 visual plate question');
    assert.equal(sawMath, true, 'Daily 5 should include 1 dynamic math question');
    await waitFor(`Boolean(document.getElementById('ceqResults'))`);
    const hasDailyCopy = await evalJs(`Boolean(document.getElementById('ceqCopyDailyBtn'))`);
    assert.equal(hasDailyCopy, true);
    await evalJs(`Array.from(document.querySelectorAll('#ceqResults button')).find(b => b.textContent.includes('Back to Lobby')).click()`);
    await waitFor(`Boolean(document.getElementById('ceqLobby'))`);
    const dailyBannerAfter = await evalJs(`document.getElementById('ceqDailyCard').textContent`);
    assert.match(dailyBannerAfter, /1-Day Streak/);

    // 2. Select Survival mode and launch
    await evalJs(`document.querySelector('.ceq-mode-card[data-mode="survival"]').click()`);
    await evalJs(`document.getElementById('ceqStartBtn').click()`);
    await waitFor(`Boolean(document.getElementById('ceqArena'))`);

    // 3. Test 50/50 and Spec Hint lifelines
    await evalJs(`document.getElementById('ceqLifeline5050').click()`);
    await evalJs(`document.getElementById('ceqLifelineHint').click()`);
    const lifelineCheck = await evalJs(`({
      eliminated: document.querySelectorAll('.ceq-option-btn.is-eliminated').length,
      hasHint: Boolean(document.getElementById('ceqHintBox'))
    })`);
    assert.equal(lifelineCheck.eliminated, 2);
    assert.equal(lifelineCheck.hasHint, true);

    // 4. Answer Question 1 CORRECTLY by matching visible question against CeQuizData
    const q1Res = await evalJs(`(() => {
      const qText = document.getElementById('ceqQuestionText').textContent.trim();
      const orig = window.CeQuizData.QUESTIONS.find(q => q.q === qText);
      const correctText = orig.choices[orig.answer];
      const btns = Array.from(document.querySelectorAll('.ceq-option-btn'));
      const rightBtn = btns.find(b => b.querySelector('.ceq-option-text').textContent.trim() === correctText);
      rightBtn.click();
      return {
        hasExplain: Boolean(document.getElementById('ceqExplainCard')),
        explainIsCorrect: document.getElementById('ceqExplainCard')?.classList.contains('is-correct'),
        explainLen: (document.querySelector('#ceqExplainCard .ceq-explain-body')?.textContent || '').length,
        hasRef: Boolean(document.querySelector('#ceqExplainCard .ceq-ref-pill')?.textContent),
        hasTip: Boolean(document.querySelector('#ceqExplainCard .ceq-tip-box')?.textContent),
        scoreText: document.getElementById('ceqScorePill')?.textContent || '',
        streakText: document.getElementById('ceqStreakPill')?.textContent || ''
      };
    })()`);
    assert.equal(q1Res.hasExplain, true);
    assert.equal(q1Res.explainIsCorrect, true);
    assert.ok(q1Res.explainLen >= 40);
    assert.equal(q1Res.hasRef, true);
    assert.equal(q1Res.hasTip, true);
    assert.match(q1Res.scoreText, /[1-9]\d*/);
    assert.match(q1Res.streakText, /1/);

    // 5. Advance and intentionally answer 3 questions WRONG to verify wrong-answer teaching context & Survival end
    for (let miss = 0; miss < 3; miss++) {
      await evalJs(`document.getElementById('ceqNextBtn').click()`);
      await waitFor(`Boolean(document.getElementById('ceqQuestionText')) && !document.getElementById('ceqExplainCard')`);
      const wrongRes = await evalJs(`(() => {
        const qText = document.getElementById('ceqQuestionText').textContent.trim();
        const orig = window.CeQuizData.QUESTIONS.find(q => q.q === qText);
        const correctText = orig.choices[orig.answer];
        const btns = Array.from(document.querySelectorAll('.ceq-option-btn'));
        const wrongBtn = btns.find(b => b.querySelector('.ceq-option-text').textContent.trim() !== correctText);
        wrongBtn.click();
        return {
          hasExplain: Boolean(document.getElementById('ceqExplainCard')),
          explainIsWrong: document.getElementById('ceqExplainCard')?.classList.contains('is-wrong'),
          correctHighlighted: document.querySelectorAll('.ceq-option-btn.is-correct').length,
          wrongHighlighted: document.querySelectorAll('.ceq-option-btn.is-wrong').length,
          explainLen: (document.querySelector('#ceqExplainCard .ceq-explain-body')?.textContent || '').length
        };
      })()`);
      assert.equal(wrongRes.hasExplain, true);
      assert.equal(wrongRes.explainIsWrong, true);
      assert.equal(wrongRes.correctHighlighted, 1);
      assert.equal(wrongRes.wrongHighlighted, 1);
      assert.ok(wrongRes.explainLen >= 40);
    }

    // 6. Finish Survival run -> Results -> Save High Score -> Leaderboard
    await evalJs(`document.getElementById('ceqNextBtn').click()`);
    await waitFor(`Boolean(document.getElementById('ceqResults'))`);

    await evalJs(`
      const inp = document.getElementById('ceqCallsignInput');
      inp.value = 'TIM-CE';
      document.getElementById('ceqSaveScoreBtn').click();
    `);
    await waitFor(`Boolean(document.getElementById('ceqSavedConfirm'))`);
    const savedMsg = await evalJs(`document.getElementById('ceqSavedConfirm').textContent`);
    assert.match(savedMsg, /TIM-CE/);

    await evalJs(`document.getElementById('ceqResultsBoardBtn').click()`);
    await waitFor(`Boolean(document.getElementById('ceqBoard'))`);
    const boardText = await evalJs(`document.getElementById('ceqBoard').textContent`);
    assert.match(boardText, /TIM-CE/);

    // 7. Toggle Light/Dark theme and reload to verify localStorage persistence
    await evalJs(`document.getElementById('ceqThemeToggle').click()`);
    const themeAfterToggle = await evalJs(`document.documentElement.getAttribute('data-theme')`);
    assert.equal(themeAfterToggle, 'light');

    await evalJs(`location.reload()`);
    await new Promise((r) => setTimeout(r, 250));
    await waitFor(`Boolean(document.getElementById('ceqTopBest')) && document.getElementById('ceqTopBest').textContent.includes('High Score:')`);
    const persisted = await evalJs(`({
      topBest: document.getElementById('ceqTopBest').textContent,
      theme: document.documentElement.getAttribute('data-theme')
    })`);
    assert.match(persisted.topBest, /[1-9]\d*/);
    assert.equal(persisted.theme, 'light');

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
