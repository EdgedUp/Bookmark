'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { findChromeBinary, startStaticServer, launchCdpSession } = require('./helpers/chrome-cdp');

const rootDir = path.resolve(__dirname, '..');
const chromeBin = findChromeBinary();

test('Headless Chrome E2E: CE Quiz Arena (120 Qs, Lifelines, Right/Wrong Teaching Context, High Scores & Theme)', {
  skip: !chromeBin && 'No Chrome/Chromium binary available'
}, async () => {
  const { server, port } = await startStaticServer(rootDir, { defaultFile: 'ce-quiz.html' });
  let session = null;
  try {
    session = await launchCdpSession({
      chromeBin,
      url: `http://127.0.0.1:${port}/ce-quiz.html`,
      viewport: { width: 1366, height: 900 },
      readySelector: '#ceQuizRoot button'
    });
    const { evalJs, waitFor, runtimeErrors } = session;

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

    await evalJs(`window.__beforeReload = true; location.reload();`);
    await waitFor(`!window.__beforeReload && Boolean(document.getElementById('ceqDailyCard') && document.getElementById('ceqTopBest')) && document.getElementById('ceqTopBest').textContent.includes('High Score:')`);
    const persisted = await evalJs(`({
      topBest: document.getElementById('ceqTopBest').textContent,
      theme: document.documentElement.getAttribute('data-theme')
    })`);
    assert.match(persisted.topBest, /[1-9]\d*/);
    assert.equal(persisted.theme, 'light');

    assert.deepEqual(runtimeErrors, [], 'Unexpected browser console/runtime errors: ' + runtimeErrors.join(' | '));
  } finally {
    if (session) await session.close();
    server.close();
  }
});
