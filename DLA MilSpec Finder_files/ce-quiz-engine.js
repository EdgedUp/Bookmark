/*
 * DLA MilSpec Finder — Component Engineering Quiz Arena Engine & High Score Tracker
 * Pure scoring/selection/storage helpers + zero-innerHTML interactive DOM Arena.
 */
(function (factory) {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var dataApi = root.CeQuizData || (typeof require === 'function' ? require('./ce-quiz-data.js') : null);
  var api = factory(dataApi, root);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.CeQuizEngine = api;
  }
}(function (CeQuizData, root) {
  'use strict';

  var STORAGE_KEY = 'dla_ce_quiz_v1';
  var OPTION_LETTERS = ['A', 'B', 'C', 'D'];
  var OPTION_CLASSES = ['ceq-opt-a', 'ceq-opt-b', 'ceq-opt-c', 'ceq-opt-d'];

  var PLAY_MODES = [
    { id: 'sprint', label: 'Quick Sprint', icon: '⚡', count: 10, desc: '10 mixed questions with streaks & lifelines.' },
    { id: 'exam', label: 'CE Mastery Exam', icon: '🎯', count: 25, desc: '25-question comprehensive engineering gauntlet.' },
    { id: 'visual', label: 'Visual Spot-the-Defect', icon: '📸', count: 10, desc: 'Inspect real DPA, Pre-Cap, PCB & Thermal plates — PASS or REJECT!' },
    { id: 'math', label: 'CE Math Lab', icon: '🧮', count: 10, desc: 'Randomized live CE calculations: R_c, Ψ_JT, 2-R parallel, EM, RDM & derating.' },
    { id: 'survival', label: 'Survival Streak', icon: '❤️', count: 0, hearts: 3, desc: '3 hearts — keep going until 3 misses!' },
    { id: 'blitz', label: '90-Sec Blitz', icon: '⏱️', count: 0, timeSec: 90, desc: '+5s per right answer, -3s wrong. Pauses while reading!' },
    { id: 'study', label: 'Untimed Study', icon: '📚', count: 15, desc: 'Relaxed practice & missed-question drill.' }
  ];

  function getModeMeta(modeId) {
    if (modeId === 'daily') {
      return { id: 'daily', label: 'Daily CE Challenge', icon: '📅', count: 5, desc: 'Today’s seeded 5-question gauntlet (3 Core + 1 Visual + 1 Math).' };
    }
    for (var i = 0; i < PLAY_MODES.length; i += 1) {
      if (PLAY_MODES[i].id === modeId) return PLAY_MODES[i];
    }
    return PLAY_MODES[0];
  }

  function shuffleArray(arr, rng) {
    var copy = Array.isArray(arr) ? arr.slice() : [];
    var rand = typeof rng === 'function' ? rng : Math.random;
    for (var i = copy.length - 1; i > 0; i -= 1) {
      var j = Math.floor(rand() * (i + 1));
      var tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function prepareQuestionForRun(q, rng) {
    if (!q || !Array.isArray(q.choices)) return q;
    var indexed = q.choices.map(function (text, idx) {
      return { text: text, isCorrect: idx === q.answer };
    });
    var shuffled = shuffleArray(indexed, rng);
    var newAns = 0;
    for (var i = 0; i < shuffled.length; i += 1) {
      if (shuffled[i].isCorrect) {
        newAns = i;
        break;
      }
    }
    return {
      id: q.id,
      topic: q.topic,
      difficulty: q.difficulty,
      isVisual: Boolean(q.isVisual),
      imageSrc: q.imageSrc || '',
      imageCaption: q.imageCaption || '',
      isMath: Boolean(q.isMath),
      q: q.q,
      choices: shuffled.map(function (c) { return c.text; }),
      answer: newAns,
      explanation: q.explanation,
      ref: q.ref,
      tip: q.tip
    };
  }

  function selectQuestions(allQuestions, opts) {
    var list = Array.isArray(allQuestions) ? allQuestions : [];
    var cfg = opts || {};
    var topicSet = null;
    if (Array.isArray(cfg.topicIds) && cfg.topicIds.length > 0) {
      topicSet = Object.create(null);
      cfg.topicIds.forEach(function (id) { topicSet[id] = true; });
    }
    var diff = cfg.difficulty && cfg.difficulty !== 'All' ? cfg.difficulty : null;
    var missedSet = null;
    if (cfg.missedOnly && Array.isArray(cfg.missedIds) && cfg.missedIds.length > 0) {
      missedSet = Object.create(null);
      cfg.missedIds.forEach(function (id) { missedSet[id] = true; });
    }

    var filtered = list.filter(function (q) {
      if (topicSet && !topicSet[q.topic]) return false;
      if (diff && q.difficulty !== diff) return false;
      if (missedSet && !missedSet[q.id]) return false;
      return true;
    });

    if (filtered.length === 0 && missedSet) {
      filtered = list.filter(function (q) {
        if (topicSet && !topicSet[q.topic]) return false;
        if (diff && q.difficulty !== diff) return false;
        return true;
      });
    }

    var shuffled = shuffleArray(filtered, cfg.rng);
    var limit = typeof cfg.count === 'number' && cfg.count > 0 ? Math.min(cfg.count, shuffled.length) : shuffled.length;
    return shuffled.slice(0, limit).map(function (q) {
      return prepareQuestionForRun(q, cfg.rng);
    });
  }

  function getStreakMultiplier(streak) {
    if (streak >= 12) return 2.5;
    if (streak >= 8) return 2.0;
    if (streak >= 5) return 1.5;
    if (streak >= 3) return 1.25;
    return 1.0;
  }

  function scoreAnswer(question, isCorrect, newStreak, mode, timeLeftSec, usedHint) {
    if (!isCorrect) {
      return { points: 0, multiplier: 1.0, basePoints: 0 };
    }
    var diff = question && question.difficulty ? question.difficulty : 'Core';
    var base = diff === 'Expert' ? 200 : (diff === 'Senior' ? 150 : 100);
    var mult = getStreakMultiplier(newStreak || 1);
    var speedBonus = (mode === 'blitz' && Number(timeLeftSec) > 30) ? 25 : 0;
    var hintFactor = usedHint ? 0.75 : 1.0;
    var pts = Math.round((base * mult + speedBonus) * hintFactor);
    return { points: pts, multiplier: mult, basePoints: base };
  }

  function getRankForRun(accuracyPct, score) {
    var ranks = (CeQuizData && CeQuizData.RANKS) ? CeQuizData.RANKS : [];
    var chosen = ranks[0] || { id: 'cadet', title: 'Parts Cadet', icon: '🛰️', color: '#94a3b8' };
    for (var i = 0; i < ranks.length; i += 1) {
      if (accuracyPct >= ranks[i].minAccuracy && score >= ranks[i].minScore) {
        chosen = ranks[i];
      }
    }
    return chosen;
  }

  function createDefaultState() {
    return {
      leaderboard: [],
      bestByMode: {},
      mastery: {},
      missedIds: [],
      lastCallsign: 'CE-ACE',
      totalAnswered: 0,
      totalCorrect: 0,
      dailyStreak: 0,
      lastDailyDate: '',
      dailyResults: {},
      soundEnabled: true,
      theme: 'dark'
    };
  }

  function loadQuizState(storage) {
    var def = createDefaultState();
    try {
      var st = storage || (root && root.localStorage);
      if (!st || typeof st.getItem !== 'function') return def;
      var raw = st.getItem(STORAGE_KEY);
      if (!raw) return def;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return def;
      return {
        leaderboard: Array.isArray(parsed.leaderboard) ? parsed.leaderboard.slice(0, 15) : [],
        bestByMode: (parsed.bestByMode && typeof parsed.bestByMode === 'object') ? parsed.bestByMode : {},
        mastery: (parsed.mastery && typeof parsed.mastery === 'object') ? parsed.mastery : {},
        missedIds: Array.isArray(parsed.missedIds) ? parsed.missedIds.slice(0, 200) : [],
        lastCallsign: typeof parsed.lastCallsign === 'string' && parsed.lastCallsign.trim() ? parsed.lastCallsign.trim().slice(0, 20) : 'CE-ACE',
        totalAnswered: Math.max(0, Number(parsed.totalAnswered) || 0),
        totalCorrect: Math.max(0, Number(parsed.totalCorrect) || 0),
        dailyStreak: Math.max(0, Number(parsed.dailyStreak) || 0),
        lastDailyDate: typeof parsed.lastDailyDate === 'string' ? parsed.lastDailyDate : '',
        dailyResults: (parsed.dailyResults && typeof parsed.dailyResults === 'object') ? parsed.dailyResults : {},
        soundEnabled: parsed.soundEnabled !== false,
        theme: parsed.theme === 'light' ? 'light' : 'dark'
      };
    } catch (e) {
      return def;
    }
  }

  function saveQuizState(storage, state) {
    try {
      var st = storage || (root && root.localStorage);
      if (!st || typeof st.setItem !== 'function') return false;
      st.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      return false;
    }
  }

  function recordHighScore(leaderboard, entry) {
    var list = Array.isArray(leaderboard) ? leaderboard.slice() : [];
    var prevBest = list.length ? (Number(list[0].score) || 0) : 0;
    var cleanCallsign = String((entry && entry.callsign) || 'CE-ACE').trim().slice(0, 20) || 'CE-ACE';
    var rec = {
      id: (entry && entry.id) || ('run-' + Date.now() + '-' + Math.floor(Math.random() * 1000)),
      callsign: cleanCallsign,
      score: Math.max(0, Number(entry && entry.score) || 0),
      accuracy: Math.max(0, Math.min(100, Math.round(Number(entry && entry.accuracy) || 0))),
      correct: Math.max(0, Number(entry && entry.correct) || 0),
      total: Math.max(1, Number(entry && entry.total) || 1),
      maxStreak: Math.max(0, Number(entry && entry.maxStreak) || 0),
      mode: (entry && entry.mode) || 'sprint',
      modeLabel: (entry && entry.modeLabel) || 'Quick Sprint',
      topicLabel: (entry && entry.topicLabel) || 'All Topics',
      difficulty: (entry && entry.difficulty) || 'All',
      rankTitle: (entry && entry.rankTitle) || 'Parts Cadet',
      dateIso: (entry && entry.dateIso) || new Date().toISOString()
    };
    list.push(rec);
    list.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if (b.accuracy !== a.accuracy) return b.accuracy - a.accuracy;
      return b.maxStreak - a.maxStreak;
    });
    var trimmed = list.slice(0, 15);
    var placement = -1;
    for (var i = 0; i < trimmed.length; i += 1) {
      if (trimmed[i].id === rec.id) {
        placement = i + 1;
        break;
      }
    }
    return {
      leaderboard: trimmed,
      entry: rec,
      isNewBest: rec.score > prevBest && rec.score > 0,
      placement: placement
    };
  }

  function updateTopicMastery(mastery, missedIds, question, isCorrect) {
    var nextMastery = Object.assign({}, mastery || {});
    var topicId = question && question.topic ? question.topic : 'general';
    var cur = nextMastery[topicId] ? { seen: Number(nextMastery[topicId].seen) || 0, correct: Number(nextMastery[topicId].correct) || 0 } : { seen: 0, correct: 0 };
    cur.seen += 1;
    if (isCorrect) cur.correct += 1;
    nextMastery[topicId] = cur;

    var nextMissed = Array.isArray(missedIds) ? missedIds.slice() : [];
    var qId = question && question.id;
    if (qId) {
      var idx = nextMissed.indexOf(qId);
      if (isCorrect && idx !== -1) {
        nextMissed.splice(idx, 1);
      } else if (!isCorrect && idx === -1) {
        nextMissed.push(qId);
      }
    }
    return { mastery: nextMastery, missedIds: nextMissed };
  }

  function createSeededRng(seedStr) {
    var str = String(seedStr || 'ce-quiz');
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i += 1) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    var state = h >>> 0;
    return function () {
      state = (state + 0x6D2B79F5) >>> 0;
      var t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function getLocalDateKey(dateObj) {
    var d = dateObj instanceof Date ? dateObj : new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1);
    var day = String(d.getDate());
    return y + '-' + (m.length < 2 ? '0' + m : m) + '-' + (day.length < 2 ? '0' + day : day);
  }

  function getPrevDateKey(dateStr) {
    var parts = String(dateStr || '').split('-');
    if (parts.length !== 3) return '';
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    d.setDate(d.getDate() - 1);
    return getLocalDateKey(d);
  }

  function recordDailyCompletion(stateObj, dateStr, score, correct, total) {
    var next = Object.assign({}, stateObj || {});
    var results = Object.assign({}, next.dailyResults || {});
    var alreadyDone = Boolean(results[dateStr]);
    if (!alreadyDone) {
      var prevKey = getPrevDateKey(dateStr);
      next.dailyStreak = (next.lastDailyDate === prevKey) ? ((Number(next.dailyStreak) || 0) + 1) : 1;
      next.lastDailyDate = dateStr;
    }
    var prevScore = results[dateStr] ? (Number(results[dateStr].score) || 0) : -1;
    if (score > prevScore) {
      results[dateStr] = { score: score, correct: correct, total: total };
    }
    next.dailyResults = results;
    return next;
  }

  function buildDailyShareText(dateStr, history, score, streak) {
    var squares = (history || []).map(function (h) { return h.isCorrect ? '🟩' : '🟥'; }).join('');
    var correct = (history || []).filter(function (h) { return h.isCorrect; }).length;
    var total = (history || []).length || 5;
    return 'CE Quiz Daily ' + dateStr + ': ' + squares + ' (' + correct + '/' + total + ' · ' + score + ' pts · 🔥 ' + (streak || 1) + '-Day Streak)';
  }

  function ensureUniqueChoices(correctStr, candidates, suffix) {
    var seen = Object.create(null);
    seen[correctStr] = true;
    var out = [correctStr];
    for (var i = 0; i < candidates.length && out.length < 4; i += 1) {
      var c = String(candidates[i]);
      if (!seen[c]) {
        seen[c] = true;
        out.push(c);
      }
    }
    var step = 1;
    while (out.length < 4) {
      var fallback = (step * 7) + (suffix ? ' ' + suffix : '');
      if (!seen[fallback]) {
        seen[fallback] = true;
        out.push(fallback);
      }
      step += 1;
    }
    return out;
  }

  function generateMathQuestions(count, rng) {
    var rand = typeof rng === 'function' ? rng : Math.random;
    var pick = function (arr) { return arr[Math.floor(rand() * arr.length)]; };
    var templates = [
      function (idx) {
        var vMax = pick([50, 75, 100, 150, 200]);
        var pMw = pick([62.5, 100, 125, 250]);
        var pW = pMw / 1000;
        var rcK = (vMax * vMax) / pW / 1000;
        var ans = rcK.toFixed(rcK % 1 === 0 ? 0 : 1) + ' kΩ';
        var d1 = (rcK * 0.1).toFixed(1) + ' kΩ';
        var d2 = (rcK * 2).toFixed(0) + ' kΩ';
        var d3 = (vMax / pW / 1000).toFixed(1) + ' kΩ';
        return {
          id: 'math-rc-' + idx, topic: 'passives', difficulty: 'Senior', isMath: true,
          q: 'A MIL-PRF-55342 chip resistor is rated for V_max = ' + vMax + ' V and P_max = ' + pMw + ' mW. What is its Critical Resistance R_c = V_max² / P_max?',
          choices: ensureUniqueChoices(ans, [d1, d2, d3], 'kΩ'),
          answer: 0,
          explanation: 'Critical Resistance is R_c = V_max² / P_max = (' + vMax + ' V)² / ' + pW + ' W = ' + ans + '. Above R_c, the resistor hits its voltage limit before reaching rated power.',
          ref: 'MIL-PRF-55342 / NASA EEE-INST-002',
          tip: 'High-value resistors above R_c in voltage dividers violate voltage derating at milliwatts of dissipation.'
        };
      },
      function (idx) {
        var tTop = pick([74, 80, 84, 88, 92]);
        var p = pick([1.5, 1.8, 2.0, 2.4, 2.5]);
        var psiJt = pick([0.4, 0.5, 0.8, 1.2]);
        var thetaJcTop = pick([18, 24, 28, 32]);
        var tj = (tTop + p * psiJt).toFixed(1);
        var wrongTheta = (tTop + p * thetaJcTop).toFixed(1);
        var wrongSub = (tTop - p * psiJt).toFixed(1);
        var wrongSum = (tTop + p * (psiJt + 4)).toFixed(1);
        return {
          id: 'math-psijt-' + idx, topic: 'thermal', difficulty: 'Core', isMath: true,
          q: 'An un-heatsunk QFN dissipating P = ' + p.toFixed(1) + ' W measures T_T = ' + tTop + ' °C at top center (Ψ_JT = ' + psiJt + ' °C/W, θ_JC(top) = ' + thetaJcTop + ' °C/W). What is the realistic junction temperature T_J?',
          choices: ensureUniqueChoices(tj + ' °C', [wrongTheta + ' °C', wrongSub + ' °C', wrongSum + ' °C'], '°C'),
          answer: 0,
          explanation: 'Per TI SPRA953, use T_J = T_T + P × Ψ_JT = ' + tTop + ' + (' + p.toFixed(1) + ' × ' + psiJt + ') = ' + tj + ' °C. Using θ_JC(top) without a top heatsink falsely predicts ' + wrongTheta + ' °C!',
          ref: 'TI SPRA953 / JEDEC JESD51-2A',
          tip: 'Without a top heatsink, 70–90% of heat exits downward into the PCB—never multiply total P by θ_JC(top).'
        };
      },
      function (idx) {
        var pairs = [[4, 12, 3.0], [6, 12, 4.0], [6, 18, 4.5], [8, 24, 6.0], [10, 15, 6.0]];
        var chosen = pick(pairs);
        var rTop = chosen[0];
        var rBot = chosen[1];
        var rEff = chosen[2];
        var p = pick([4.0, 5.0, 6.0]);
        var tSink = pick([55, 60, 65]);
        var tj = (tSink + p * rEff).toFixed(1);
        var ans = rEff.toFixed(1) + ' °C/W (' + tj + ' °C)';
        var d1 = (rTop + rBot).toFixed(1) + ' °C/W (' + (tSink + p * (rTop + rBot)).toFixed(1) + ' °C)';
        var d2 = ((rTop + rBot) / 2).toFixed(1) + ' °C/W (' + (tSink + p * ((rTop + rBot) / 2)).toFixed(1) + ' °C)';
        var d3 = rTop.toFixed(1) + ' °C/W (' + (tSink + p * rTop).toFixed(1) + ' °C)';
        return {
          id: 'math-2r-' + idx, topic: 'thermal', difficulty: 'Senior', isMath: true,
          q: 'A ' + p.toFixed(1) + ' W FPGA has a 2-R parallel thermal network to a ' + tSink + ' °C chassis: R_top = ' + rTop + ' °C/W and R_bot = ' + rBot + ' °C/W. What is R_eff and resulting T_J?',
          choices: ensureUniqueChoices(ans, [d1, d2, d3], '°C/W'),
          answer: 0,
          explanation: 'Parallel thermal paths combine as R_eff = (R_top × R_bot) / (R_top + R_bot) = (' + rTop + '×' + rBot + ')/(' + rTop + '+' + rBot + ') = ' + rEff.toFixed(1) + ' °C/W, yielding T_J = ' + tSink + ' + ' + p.toFixed(1) + '×' + rEff.toFixed(1) + ' = ' + tj + ' °C.',
          ref: 'JEDEC JESD51-8 & JESD51-14',
          tip: 'Whenever a top heatsink or thermal strap is added, Ψ_JT is invalid—solve the 2-R parallel network.'
        };
      },
      function (idx) {
        var tMax = pick([125, 135, 150, 175]);
        var limit = Math.min(110, tMax - 40);
        var d1 = tMax - 40 === limit ? 110 : (tMax - 40);
        var d2 = tMax - 20;
        var d3 = tMax;
        return {
          id: 'math-l1tj-' + idx, topic: 'reliability', difficulty: 'Core', isMath: true,
          q: 'A silicon microcircuit has a datasheet T_J(max) = ' + tMax + ' °C. Under NASA EEE-INST-002 Level 1 (≤110 °C or T_J(max) − 40 °C, whichever is lower), what is the maximum allowed T_J?',
          choices: ensureUniqueChoices(limit + ' °C', [d1 + ' °C', d2 + ' °C', d3 + ' °C'], '°C'),
          answer: 0,
          explanation: 'Applying min(110 °C, ' + tMax + ' − 40 °C) gives min(110 °C, ' + (tMax - 40) + ' °C) = ' + limit + ' °C. Never exceed 110 °C even on 175 °C-rated silicon.',
          ref: 'NASA EEE-INST-002 Section M4',
          tip: 'Parts rated at 125 °C must be derated to 85 °C under Level 1—not 110 °C!'
        };
      },
      function (idx) {
        var vRail = pick([12, 15, 24, 28, 36]);
        var minSeries = (vRail * 0.3).toFixed(1);
        var d1 = (vRail * 0.1).toFixed(1);
        var d2 = (vRail * 0.5).toFixed(1);
        var d3 = (vRail * 1.0).toFixed(1);
        return {
          id: 'math-tant-' + idx, topic: 'caps', difficulty: 'Senior', isMath: true,
          q: 'A MIL-PRF-55365 solid MnO₂ tantalum capacitor sits on a ' + vRail + ' V spaceflight Level 1 bus. Per NASA EEE-INST-002 (≥0.3 Ω/V, min 1 Ω), what minimum series circuit impedance is required?',
          choices: ensureUniqueChoices(minSeries + ' Ω', [d1 + ' Ω', d2 + ' Ω', d3 + ' Ω'], 'Ω'),
          answer: 0,
          explanation: 'NASA EEE-INST-002 Level 1 requires ≥0.3 Ω/V series impedance (min 1 Ω) on MnO₂ tantalums: ' + vRail + ' V × 0.3 Ω/V = ' + minSeries + ' Ω (plus Surge Option C and ≥50% voltage derating).',
          ref: 'NASA EEE-INST-002 / MIL-PRF-55365',
          tip: 'If you cannot afford ' + minSeries + ' Ω series impedance on a low-ESR rail, switch to MLCCs or MIL-PRF-32700 conductive polymer!'
        };
      },
      function (idx) {
        var thinPct = pick([50, 60, 75]);
        var jRatio = thinPct === 50 ? 2 : (thinPct === 60 ? 2.5 : 4);
        var factor = jRatio * jRatio;
        var pctRemain = (100 / factor).toFixed(1).replace(/\.0$/, '') + '%';
        var ans = factor + '× faster (' + pctRemain + ' MTTF left)';
        var d1 = jRatio + '× faster (' + (100 / jRatio).toFixed(0) + '% MTTF left)';
        var d2 = (factor * 2) + '× faster (' + (100 / (factor * 2)).toFixed(1) + '% MTTF left)';
        var d3 = 'Unchanged (100% MTTF)';
        return {
          id: 'math-em-' + idx, topic: 'reliability', difficulty: 'Expert', isMath: true,
          q: 'During DPA, Al interconnect cross-section is thinned by ' + thinPct + '% (leaving ' + (100 - thinPct) + '% area). Using Black’s Equation with n = 2 (MTTF ∝ J⁻²), how does electromigration lifetime change?',
          choices: ensureUniqueChoices(ans, [d1, d2, d3], '×'),
          answer: 0,
          explanation: 'Reducing area to ' + (100 - thinPct) + '% multiplies current density J by ' + jRatio + '×. With n = 2, MTTF scales by (' + jRatio + ')⁻² = 1/' + factor + ' (' + pctRemain + ' remaining), before even counting extra I²R self-heating.',
          ref: 'JEDEC JEP122H / Black’s Equation',
          tip: 'Always evaluate BOTH peak current density J (MA/cm²) and Black’s MTTF scaling when dispositioning thinned-metal MRBs.'
        };
      },
      function (idx) {
        var partKrad = pick([100, 300, 500]);
        var envKrad = pick([20, 25, 40, 50]);
        var rdm = (partKrad / envKrad).toFixed(1).replace(/\.0$/, '');
        var ans = rdm + '× (' + (Number(rdm) >= 2 ? 'Meets ≥2× L1 RDM' : 'Fails <2× L1 RDM') + ')';
        var d1 = (envKrad / partKrad).toFixed(2) + '×';
        var d2 = (partKrad - envKrad) + '×';
        var d3 = ((partKrad / envKrad) * 2).toFixed(1) + '×';
        return {
          id: 'math-rdm-' + idx, topic: 'radiation', difficulty: 'Core', isMath: true,
          q: 'A QML-V IC is RHA-certified to ' + partKrad + ' krad(Si) behind a spacecraft shield predicting ' + envKrad + ' krad(Si) mission TID. What is the Radiation Design Margin (RDM)?',
          choices: ensureUniqueChoices(ans, [d1, d2, d3], '×'),
          answer: 0,
          explanation: 'RDM = Part Capability / Mission Environment Dose = ' + partKrad + ' / ' + envKrad + ' = ' + rdm + '×. NASA/DoD Level 1 programs typically require RDM ≥ 2× (plus ELDRS verification on bipolar parts).',
          ref: 'NASA EEE-INST-002 / MIL-STD-883 TM 1019',
          tip: 'Always verify whether the part’s RHA lot data used high-dose-rate or ELDRS low-dose-rate irradiation.'
        };
      },
      function (idx) {
        var tSink = pick([55, 60, 65, 70]);
        var p = pick([2.0, 2.5, 3.0, 4.0]);
        var rJcBot = pick([1.2, 1.5, 2.0]);
        var rRest = pick([1.8, 2.3, 2.5, 3.0]);
        var rTotal = rJcBot + rRest;
        var tj = (tSink + p * rTotal).toFixed(1);
        var d1 = (tSink + p * rJcBot).toFixed(1);
        var d2 = (tSink + p * rRest).toFixed(1);
        var d3 = (tSink + p * (rTotal + 5)).toFixed(1);
        return {
          id: 'math-vac-' + idx, topic: 'thermal', difficulty: 'Senior', isMath: true,
          q: 'In vacuum, a ' + p.toFixed(1) + ' W PowerPAD IC conducts to a ' + tSink + ' °C coldplate through θ_JC(bot) = ' + rJcBot + ' °C/W plus R_solder+vias+TIM = ' + rRest + ' °C/W. What is T_J?',
          choices: ensureUniqueChoices(tj + ' °C', [d1 + ' °C', d2 + ' °C', d3 + ' °C'], '°C'),
          answer: 0,
          explanation: 'In vacuum, air convection vanishes so all power flows through the series stackup: R_total = ' + rJcBot + ' + ' + rRest + ' = ' + rTotal.toFixed(1) + ' °C/W → T_J = ' + tSink + ' + (' + p.toFixed(1) + ' × ' + rTotal.toFixed(1) + ') = ' + tj + ' °C.',
          ref: 'MIL-STD-883 TM 1012 / TI SLMA002',
          tip: 'A 40% solder void under the exposed pad can easily double R_solder+vias—verify <15% voiding via X-ray.'
        };
      }
    ];

    var out = [];
    var order = shuffleArray(templates.map(function (_, i) { return i; }), rand);
    for (var i = 0; i < count; i += 1) {
      var tmpl = templates[order[i % order.length]];
      out.push(prepareQuestionForRun(tmpl(i + 1), rand));
    }
    return out;
  }

  function getDailyChallengeQuestions(dateStr) {
    var key = dateStr || getLocalDateKey();
    var rng = createSeededRng('CE-DAILY-' + key);
    var coreAll = (CeQuizData && CeQuizData.QUESTIONS) ? CeQuizData.QUESTIONS : [];
    var visAll = (CeQuizData && CeQuizData.VISUAL_QUESTIONS) ? CeQuizData.VISUAL_QUESTIONS : [];
    var corePick = selectQuestions(coreAll, { count: 3, rng: rng });
    var visPick = selectQuestions(visAll, { count: 1, rng: rng });
    var mathPick = generateMathQuestions(1, rng);
    return corePick.concat(visPick).concat(mathPick);
  }

  function buildFinderDeepLink(question) {
    var q = question || {};
    var ref = String(q.ref || '');
    var m883 = ref.match(/MIL-STD-883\s+TM\s+(\d+)/i);
    if (m883) {
      return { url: './DLA%20MilSpec%20Finder.html#tab=methods&std=MIL-STD-883&q=' + m883[1], label: 'Inspect 883 TM ' + m883[1] + ' in Finder ↗' };
    }
    var m750 = ref.match(/MIL-STD-750\s+TM\s+(\d+)/i);
    if (m750) {
      return { url: './DLA%20MilSpec%20Finder.html#tab=methods&std=MIL-STD-750&q=' + m750[1], label: 'Inspect 750 TM ' + m750[1] + ' in Finder ↗' };
    }
    var m202 = ref.match(/MIL-STD-202\s+TM\s+(\d+)/i);
    if (m202) {
      return { url: './DLA%20MilSpec%20Finder.html#tab=methods&std=MIL-STD-202&q=' + m202[1], label: 'Inspect 202 TM ' + m202[1] + ' in Finder ↗' };
    }
    var topicTutMap = {
      thermal: { tut: 'thermal-resistance-ic', label: 'Open Thermal Resistance Guide ↗' },
      dpa: { tut: 'wirebond-dieattach-883', label: 'Open Wire-Bond & DPA Guide ↗' },
      esd: { tut: 'esd-hbm-cdm', label: 'Open ESD Physics Guide ↗' }
    };
    if (topicTutMap[q.topic]) {
      return {
        url: './DLA%20MilSpec%20Finder.html#tab=guides&guide=tutorials&tutorial=' + topicTutMap[q.topic].tut,
        label: topicTutMap[q.topic].label
      };
    }
    if (q.topic === 'caps') {
      var capTut = /55365|39006|32700/i.test(ref) ? 'tantalum-capacitors' : 'ceramic-mlcc';
      return { url: './DLA%20MilSpec%20Finder.html#tab=guides&guide=tutorials&tutorial=' + capTut, label: 'Open Capacitor Playbook ↗' };
    }
    if (q.topic === 'passives') {
      var pasTut = /981|27|E595/i.test(ref) ? 'magnetics-981-27' : 'prf55342-deep-dive';
      return { url: './DLA%20MilSpec%20Finder.html#tab=guides&guide=tutorials&tutorial=' + pasTut, label: 'Open Passives Playbook ↗' };
    }
    if (q.topic === 'pcb') {
      var pcbTut = /J-STD-001|002|020/i.test(ref) ? 'jstd001-ipc610-space' : 'ipc6012-class3-lot-acceptance';
      return { url: './DLA%20MilSpec%20Finder.html#tab=guides&guide=tutorials&tutorial=' + pcbTut, label: 'Open PCB & Solder Playbook ↗' };
    }
    if (q.topic === 'reliability') {
      return { url: './DLA%20MilSpec%20Finder.html#tab=tools', label: 'Open Derating & Tools Workbench ↗' };
    }
    var primaryTerm = ref.split('/')[0].trim() || q.topic || 'MIL-PRF-38535';
    return { url: './DLA%20MilSpec%20Finder.html#tab=search&q=' + encodeURIComponent(primaryTerm), label: 'Search "' + primaryTerm + '" in Finder ↗' };
  }

  function playSfx(type, enabled) {
    if (!enabled) return;
    try {
      var AudioCtx = root && (root.AudioContext || root.webkitAudioContext);
      if (!AudioCtx) return;
      var ctx = new AudioCtx();
      var now = ctx.currentTime;
      var notes = type === 'highscore'
        ? [523.25, 659.25, 783.99, 1046.5]
        : type === 'streak'
          ? [587.33, 739.99, 880]
          : type === 'correct'
            ? [523.25, 659.25]
            : [240, 185];
      notes.forEach(function (freq, idx) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = type === 'wrong' ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.065);
        gain.gain.setValueAtTime(0.001, now + idx * 0.065);
        gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.065 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.065 + 0.2);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.065);
        osc.stop(now + idx * 0.065 + 0.22);
      });
      if (root.setTimeout) {
        root.setTimeout(function () {
          if (ctx && typeof ctx.close === 'function') ctx.close().catch(function () {});
        }, 700);
      }
    } catch (e) {
      // Ignore audio restriction errors in headless/locked browsers
    }
  }

  function launchConfetti(container) {
    if (!container || typeof document === 'undefined') return;
    var layer = document.createElement('div');
    layer.className = 'ceq-confetti-layer';
    var palette = ['#38bdf8', '#a855f7', '#f59e0b', '#10b981', '#fb7185', '#eab308'];
    for (var i = 0; i < 36; i += 1) {
      var piece = document.createElement('span');
      piece.className = 'ceq-confetti-piece';
      piece.style.left = ((i * 2.8 + (i % 5) * 1.9) % 98) + '%';
      piece.style.backgroundColor = palette[i % palette.length];
      piece.style.animationDelay = ((i % 9) * 0.045) + 's';
      piece.style.animationDuration = (1.5 + (i % 4) * 0.25) + 's';
      layer.appendChild(piece);
    }
    container.appendChild(layer);
    if (root && root.setTimeout) {
      root.setTimeout(function () {
        if (layer.parentNode) layer.parentNode.removeChild(layer);
      }, 2800);
    }
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function getTopicById(id) {
    var topics = (CeQuizData && CeQuizData.TOPICS) ? CeQuizData.TOPICS : [];
    for (var i = 0; i < topics.length; i += 1) {
      if (topics[i].id === id) return topics[i];
    }
    return { id: id, name: id, shortName: id, icon: '📘', color: '#38bdf8' };
  }

  function mountCeQuiz(container) {
    if (!container || typeof document === 'undefined' || !CeQuizData) return null;
    var state = loadQuizState();
    var GLOBAL_THEME_KEY = 'dla-milspec-theme-v1';
    function resolveGlobalThemePref() {
      try {
        var pref = root.localStorage && root.localStorage.getItem(GLOBAL_THEME_KEY);
        if (pref === 'light' || pref === 'parchment') return 'light';
        if (pref === 'dark' || pref === 'orbital' || pref === 'console' || pref === 'contrast') return 'dark';
        if (pref === 'system' && root.matchMedia) {
          return root.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        }
      } catch (e) { /* ignore */ }
      return null;
    }
    var initialGlobalTheme = resolveGlobalThemePref();
    if (initialGlobalTheme) {
      state.theme = initialGlobalTheme;
    }
    var allQuestions = CeQuizData.QUESTIONS || [];
    var allTopics = CeQuizData.TOPICS || [];

    var cfg = {
      mode: 'sprint',
      difficulty: 'All',
      selectedTopics: allTopics.map(function (t) { return t.id; }),
      missedOnly: false,
      view: 'lobby', // lobby | arena | results | board
      boardModeFilter: 'all'
    };

    var run = null;
    var timerId = null;

    function applyTheme() {
      document.documentElement.setAttribute('data-theme', state.theme === 'light' ? 'light' : 'dark');
      var themeBtn = document.getElementById('ceqThemeToggle');
      if (themeBtn) {
        themeBtn.textContent = state.theme === 'light' ? '🌙 Midnight' : '☀️ Daylight';
      }
      var soundBtn = document.getElementById('ceqSoundToggle');
      if (soundBtn) {
        soundBtn.textContent = state.soundEnabled ? '🔊 SFX On' : '🔇 Muted';
      }
      var topBest = document.getElementById('ceqTopBest');
      if (topBest) {
        var best = state.leaderboard.length ? state.leaderboard[0].score : 0;
        topBest.textContent = '🏆 High Score: ' + best.toLocaleString();
      }
    }

    function stopTimer() {
      if (timerId !== null && root && root.clearInterval) {
        root.clearInterval(timerId);
        timerId = null;
      }
    }

    function bindTopbar() {
      var themeBtn = document.getElementById('ceqThemeToggle');
      if (themeBtn && !themeBtn._ceqBound) {
        themeBtn._ceqBound = true;
        themeBtn.addEventListener('click', function () {
          state.theme = state.theme === 'light' ? 'dark' : 'light';
          saveQuizState(null, state);
          try { if (root.localStorage) root.localStorage.setItem(GLOBAL_THEME_KEY, state.theme); } catch (e) { /* ignore */ }
          applyTheme();
        });
      }
      if (!root._ceqThemeStorageBound && root.addEventListener) {
        root._ceqThemeStorageBound = true;
        root.addEventListener('storage', function (e) {
          if (e && e.key === GLOBAL_THEME_KEY) {
            var synced = resolveGlobalThemePref();
            if (synced) {
              state.theme = synced;
              saveQuizState(null, state);
              applyTheme();
            }
          }
        });
      }
      var soundBtn = document.getElementById('ceqSoundToggle');
      if (soundBtn && !soundBtn._ceqBound) {
        soundBtn._ceqBound = true;
        soundBtn.addEventListener('click', function () {
          state.soundEnabled = !state.soundEnabled;
          saveQuizState(null, state);
          applyTheme();
          if (state.soundEnabled) playSfx('correct', true);
        });
      }
      var boardBtn = document.getElementById('ceqTopBoardBtn');
      if (boardBtn && !boardBtn._ceqBound) {
        boardBtn._ceqBound = true;
        boardBtn.addEventListener('click', function () {
          stopTimer();
          cfg.view = cfg.view === 'board' ? 'lobby' : 'board';
          render();
        });
      }
    }

    function getMatchingCount() {
      if (cfg.mode === 'visual') {
        var visList = (CeQuizData && CeQuizData.VISUAL_QUESTIONS) ? CeQuizData.VISUAL_QUESTIONS : [];
        return selectQuestions(visList, {
          topicIds: cfg.selectedTopics,
          difficulty: cfg.difficulty,
          missedOnly: cfg.missedOnly,
          missedIds: state.missedIds,
          count: 0
        }).length;
      }
      if (cfg.mode === 'math') return 10;
      return selectQuestions(allQuestions, {
        topicIds: cfg.selectedTopics,
        difficulty: cfg.difficulty,
        missedOnly: cfg.missedOnly,
        missedIds: state.missedIds,
        count: 0
      }).length;
    }

    function openImageLightbox(src, caption) {
      if (!src) return;
      var old = document.getElementById('ceqLightbox');
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var backdrop = el('div', 'ceq-lightbox-backdrop');
      backdrop.id = 'ceqLightbox';
      var dlg = el('div', 'ceq-lightbox-dialog');
      var top = el('div', 'ceq-lightbox-head');
      top.appendChild(el('strong', null, caption || 'Engineering Visual Inspection Plate'));
      var closeBtn = el('button', 'ceq-mini-btn', '✕ Close');
      closeBtn.type = 'button';
      top.appendChild(closeBtn);
      dlg.appendChild(top);
      var big = document.createElement('img');
      big.src = src;
      big.alt = caption || 'Inspection plate';
      dlg.appendChild(big);
      backdrop.appendChild(dlg);
      document.body.appendChild(backdrop);
      function close() {
        if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      }
      closeBtn.addEventListener('click', close);
      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) close();
      });
    }

    function startRun(overrideOpts) {
      stopTimer();
      var o = overrideOpts || {};
      var modeId = o.mode || cfg.mode;
      var modeMeta = getModeMeta(modeId);
      var topicIds = o.topicIds || cfg.selectedTopics;
      var diff = o.difficulty || cfg.difficulty;
      var missedOnly = o.missedOnly !== undefined ? o.missedOnly : cfg.missedOnly;
      var count = modeMeta.count || 0;
      var dailyKey = modeId === 'daily' ? getLocalDateKey() : '';

      var qs;
      if (modeId === 'daily') {
        qs = getDailyChallengeQuestions(dailyKey);
        topicIds = allTopics.map(function (t) { return t.id; });
        diff = 'All';
      } else if (modeId === 'visual') {
        var visPool = (CeQuizData && CeQuizData.VISUAL_QUESTIONS) ? CeQuizData.VISUAL_QUESTIONS : [];
        qs = selectQuestions(visPool, {
          topicIds: topicIds,
          difficulty: diff,
          missedOnly: missedOnly,
          missedIds: state.missedIds,
          count: count
        });
        if (!qs.length) {
          qs = selectQuestions(visPool, { count: count });
        }
      } else if (modeId === 'math') {
        qs = generateMathQuestions(count || 10);
      } else {
        qs = selectQuestions(allQuestions, {
          topicIds: topicIds,
          difficulty: diff,
          missedOnly: missedOnly,
          missedIds: state.missedIds,
          count: count
        });
      }

      if (!qs.length) return;

      var topicLabel = modeId === 'daily'
        ? ('Daily ' + dailyKey)
        : modeId === 'math'
          ? 'Dynamic Math Lab'
          : topicIds.length === allTopics.length
            ? 'All 12 CE Domains'
            : topicIds.length === 1
              ? getTopicById(topicIds[0]).shortName
              : topicIds.length + ' CE Domains';

      run = {
        mode: modeId,
        dailyKey: dailyKey,
        modeMeta: modeMeta,
        difficulty: diff,
        topicIds: topicIds.slice(),
        topicLabel: topicLabel,
        missedOnly: missedOnly,
        questions: qs,
        idx: 0,
        score: 0,
        correctCount: 0,
        streak: 0,
        maxStreak: 0,
        hearts: modeMeta.hearts || 0,
        timeLeftSec: modeMeta.timeSec || 0,
        paused: false,
        answered: false,
        selectedIdx: -1,
        eliminated: [],
        usedHintThisQ: false,
        lifeline5050Left: modeId === 'blitz' ? 2 : 3,
        lifelineHintLeft: 3,
        lastPointsDelta: 0,
        lastMultiplier: 1.0,
        startMs: Date.now(),
        history: [],
        savedToBoard: false,
        saveStatus: null
      };

      cfg.view = 'arena';
      render();

      if (modeId === 'blitz' && root && root.setInterval) {
        timerId = root.setInterval(function () {
          if (!run || cfg.view !== 'arena' || run.paused || run.answered) return;
          run.timeLeftSec = Math.max(0, run.timeLeftSec - 1);
          var timerPill = document.getElementById('ceqBlitzTimer');
          if (timerPill) {
            timerPill.textContent = '⏱ ' + run.timeLeftSec + 's';
            timerPill.classList.toggle('is-urgent', run.timeLeftSec <= 15);
          }
          if (run.timeLeftSec <= 0) {
            finishRun();
          }
        }, 1000);
      }
    }

    function finishRun() {
      stopTimer();
      if (!run) return;
      run.endMs = Date.now();
      var total = run.history.length || 1;
      var accuracy = Math.round((run.correctCount / total) * 100);
      var prevModeBest = Number(state.bestByMode[run.mode]) || 0;
      if (run.score > prevModeBest) {
        state.bestByMode[run.mode] = run.score;
      }
      if (run.mode === 'daily' && run.dailyKey) {
        state = recordDailyCompletion(state, run.dailyKey, run.score, run.correctCount, total);
      }
      saveQuizState(null, state);
      var allTimeBest = state.leaderboard.length ? Number(state.leaderboard[0].score) || 0 : 0;
      run.beatsAllTime = run.score > allTimeBest && run.score > 0;
      run.accuracy = accuracy;
      run.rank = getRankForRun(accuracy, run.score);
      cfg.view = 'results';
      render();
      if (accuracy >= 80 || run.beatsAllTime) {
        playSfx('highscore', state.soundEnabled);
        launchConfetti(container);
      }
    }

    function handleAnswer(choiceIdx) {
      if (!run || run.answered) return;
      if (run.eliminated.indexOf(choiceIdx) !== -1) return;
      var q = run.questions[run.idx];
      if (!q) return;

      run.answered = true;
      run.paused = true;
      run.selectedIdx = choiceIdx;
      var isCorrect = choiceIdx === q.answer;

      if (isCorrect) {
        run.correctCount += 1;
        run.streak += 1;
        if (run.streak > run.maxStreak) run.maxStreak = run.streak;
        if (run.mode === 'blitz') run.timeLeftSec += 5;
      } else {
        run.streak = 0;
        if (run.mode === 'survival') run.hearts = Math.max(0, run.hearts - 1);
        if (run.mode === 'blitz') run.timeLeftSec = Math.max(0, run.timeLeftSec - 3);
      }

      var scored = scoreAnswer(q, isCorrect, run.streak, run.mode, run.timeLeftSec, run.usedHintThisQ);
      run.score += scored.points;
      run.lastPointsDelta = scored.points;
      run.lastMultiplier = scored.multiplier;

      run.history.push({
        question: q,
        selectedIdx: choiceIdx,
        isCorrect: isCorrect,
        points: scored.points
      });

      state.totalAnswered += 1;
      if (isCorrect) state.totalCorrect += 1;
      var updated = updateTopicMastery(state.mastery, state.missedIds, q, isCorrect);
      state.mastery = updated.mastery;
      state.missedIds = updated.missedIds;
      saveQuizState(null, state);
      applyTheme();

      if (isCorrect) {
        playSfx(run.streak >= 3 ? 'streak' : 'correct', state.soundEnabled);
      } else {
        playSfx('wrong', state.soundEnabled);
      }

      render();
    }

    function advanceQuestion() {
      if (!run) return;
      var survivalDead = run.mode === 'survival' && run.hearts <= 0;
      var blitzOut = run.mode === 'blitz' && run.timeLeftSec <= 0;
      var atEnd = run.idx + 1 >= run.questions.length;

      if (survivalDead || blitzOut || atEnd) {
        finishRun();
        return;
      }
      run.idx += 1;
      run.answered = false;
      run.paused = false;
      run.selectedIdx = -1;
      run.eliminated = [];
      run.usedHintThisQ = false;
      run.lastPointsDelta = 0;
      render();
    }

    function useFiftyFifty() {
      if (!run || run.answered || run.lifeline5050Left <= 0 || run.eliminated.length > 0) return;
      var q = run.questions[run.idx];
      var wrongIdxs = [];
      for (var i = 0; i < q.choices.length; i += 1) {
        if (i !== q.answer) wrongIdxs.push(i);
      }
      var picked = shuffleArray(wrongIdxs).slice(0, 2);
      run.eliminated = picked;
      run.lifeline5050Left -= 1;
      render();
    }

    function useHint() {
      if (!run || run.answered || run.usedHintThisQ || run.lifelineHintLeft <= 0) return;
      run.usedHintThisQ = true;
      run.lifelineHintLeft -= 1;
      render();
    }

    function renderLobby() {
      var wrap = el('section', 'ceq-lobby');
      wrap.id = 'ceqLobby';

      // Hero Banner
      var hero = el('div', 'ceq-hero');
      var heroText = el('div', 'ceq-hero-copy');
      heroText.appendChild(el('span', 'ceq-eyebrow', 'INTERACTIVE COMPONENT ENGINEERING CHALLENGE'));
      heroText.appendChild(el('h1', null, 'Component Engineering Quiz Arena'));
      var totalBankCount = allQuestions.length + ((CeQuizData && CeQuizData.VISUAL_QUESTIONS) ? CeQuizData.VISUAL_QUESTIONS.length : 0);
      heroText.appendChild(el('p', null, 'Test your mastery across ' + totalBankCount + '+ curated engineering & visual-plate questions plus procedural CE math across 12 core domains. Every right or wrong answer reveals deep spec context and direct DLA Finder links.'));
      hero.appendChild(heroText);

      var kpiStrip = el('div', 'ceq-kpi-strip');
      var bestScore = state.leaderboard.length ? state.leaderboard[0].score : 0;
      var overallAcc = state.totalAnswered > 0 ? Math.round((state.totalCorrect / state.totalAnswered) * 100) + '%' : '—';
      [
        { lbl: 'All-Time High Score', val: bestScore.toLocaleString(), cls: 'is-gold' },
        { lbl: 'Question Bank', val: totalBankCount + '+ Qs / 12 Topics', cls: 'is-cyan' },
        { lbl: 'Lifetime Accuracy', val: overallAcc, cls: 'is-emerald' },
        { lbl: 'Missed to Review', val: String(state.missedIds.length), cls: state.missedIds.length ? 'is-coral' : '' }
      ].forEach(function (k) {
        var card = el('div', 'ceq-kpi-card ' + k.cls);
        card.appendChild(el('span', 'ceq-kpi-label', k.lbl));
        card.appendChild(el('strong', 'ceq-kpi-val', k.val));
        kpiStrip.appendChild(card);
      });
      hero.appendChild(kpiStrip);
      wrap.appendChild(hero);

      // Daily CE Challenge Card
      var todayKey = getLocalDateKey();
      var todayDone = state.dailyResults && state.dailyResults[todayKey];
      var dailyCard = el('div', 'ceq-daily-banner');
      dailyCard.id = 'ceqDailyCard';
      var dLeft = el('div', 'ceq-daily-copy');
      var dHead = el('div', 'ceq-daily-head');
      dHead.appendChild(el('strong', null, '📅 Daily CE Challenge (' + todayKey + ')'));
      dHead.appendChild(el('span', 'ceq-hud-pill is-streak' + (state.dailyStreak > 0 ? ' is-hot' : ''), '🔥 ' + (state.dailyStreak || 0) + '-Day Streak'));
      dLeft.appendChild(dHead);
      dLeft.appendChild(el('p', null, todayDone
        ? ('✓ Completed today: ' + todayDone.correct + '/' + todayDone.total + ' · ' + todayDone.score + ' pts — replay anytime or protect your streak tomorrow!')
        : 'Same 5 seeded questions for the whole team today: 3 Core CE + 1 Visual Inspection Plate + 1 Live Math Calc.'));
      dailyCard.appendChild(dLeft);
      var dailyBtn = el('button', 'ceq-start-btn', todayDone ? '🔄 Replay Today’s Daily 5' : '📅 Play Today’s Daily 5 →');
      dailyBtn.id = 'ceqDailyBtn';
      dailyBtn.type = 'button';
      dailyBtn.addEventListener('click', function () {
        startRun({ mode: 'daily' });
      });
      dailyCard.appendChild(dailyBtn);
      wrap.appendChild(dailyCard);

      // Mode Selector
      var modeSec = el('div', 'ceq-panel');
      modeSec.appendChild(el('h2', 'ceq-section-title', '1. Choose Game Mode'));
      var modeGrid = el('div', 'ceq-mode-grid');
      PLAY_MODES.forEach(function (m) {
        var btn = el('button', 'ceq-mode-card' + (cfg.mode === m.id ? ' is-active' : ''));
        btn.type = 'button';
        btn.setAttribute('data-mode', m.id);
        var top = el('div', 'ceq-mode-top');
        top.appendChild(el('span', 'ceq-mode-icon', m.icon));
        top.appendChild(el('strong', null, m.label));
        btn.appendChild(top);
        btn.appendChild(el('p', null, m.desc));
        var best = Number(state.bestByMode[m.id]) || 0;
        if (best > 0) {
          btn.appendChild(el('span', 'ceq-mode-best', 'Best: ' + best.toLocaleString()));
        }
        btn.addEventListener('click', function () {
          cfg.mode = m.id;
          render();
        });
        modeGrid.appendChild(btn);
      });
      modeSec.appendChild(modeGrid);
      wrap.appendChild(modeSec);

      // Difficulty & Topic Filter
      var topicSec = el('div', 'ceq-panel');
      var topicHead = el('div', 'ceq-topic-head');
      topicHead.appendChild(el('h2', 'ceq-section-title', '2. Filter Difficulty & CE Topics'));
      var diffBar = el('div', 'ceq-pill-group');
      ['All', 'Core', 'Senior', 'Expert'].forEach(function (d) {
        var p = el('button', 'ceq-pill' + (cfg.difficulty === d ? ' is-active' : ''), d === 'All' ? 'All Levels' : d);
        p.type = 'button';
        p.setAttribute('data-diff', d);
        p.addEventListener('click', function () {
          cfg.difficulty = d;
          render();
        });
        diffBar.appendChild(p);
      });
      topicHead.appendChild(diffBar);
      topicSec.appendChild(topicHead);

      var quickRow = el('div', 'ceq-quick-actions');
      var selAllBtn = el('button', 'ceq-mini-btn', 'Select All (12)');
      selAllBtn.type = 'button';
      selAllBtn.addEventListener('click', function () {
        cfg.selectedTopics = allTopics.map(function (t) { return t.id; });
        cfg.missedOnly = false;
        render();
      });
      var clrBtn = el('button', 'ceq-mini-btn', 'Clear Topics');
      clrBtn.type = 'button';
      clrBtn.addEventListener('click', function () {
        cfg.selectedTopics = [];
        render();
      });
      var weakBtn = el('button', 'ceq-mini-btn', '🎯 Drill Weakest 3');
      weakBtn.type = 'button';
      weakBtn.addEventListener('click', function () {
        var ranked = allTopics.slice().sort(function (a, b) {
          var ma = state.mastery[a.id] || { seen: 0, correct: 0 };
          var mb = state.mastery[b.id] || { seen: 0, correct: 0 };
          var pa = ma.seen > 0 ? ma.correct / ma.seen : -1;
          var pb = mb.seen > 0 ? mb.correct / mb.seen : -1;
          return pa - pb;
        });
        cfg.selectedTopics = ranked.slice(0, 3).map(function (t) { return t.id; });
        cfg.missedOnly = false;
        render();
      });
      var missedBtn = el('button', 'ceq-mini-btn' + (cfg.missedOnly ? ' is-active' : ''), '🔁 Missed Only (' + state.missedIds.length + ')');
      missedBtn.type = 'button';
      missedBtn.disabled = state.missedIds.length === 0;
      missedBtn.addEventListener('click', function () {
        cfg.missedOnly = !cfg.missedOnly;
        render();
      });
      quickRow.appendChild(selAllBtn);
      quickRow.appendChild(clrBtn);
      quickRow.appendChild(weakBtn);
      quickRow.appendChild(missedBtn);
      topicSec.appendChild(quickRow);

      var topicGrid = el('div', 'ceq-topic-grid');
      allTopics.forEach(function (t) {
        var isSel = cfg.selectedTopics.indexOf(t.id) !== -1;
        var chip = el('button', 'ceq-topic-chip' + (isSel ? ' is-selected' : ''));
        chip.type = 'button';
        chip.setAttribute('data-topic', t.id);
        chip.style.setProperty('--topic-color', t.color);
        var topRow = el('div', 'ceq-topic-top');
        topRow.appendChild(el('span', 'ceq-topic-icon', t.icon));
        topRow.appendChild(el('strong', null, t.shortName));
        var mStat = state.mastery[t.id];
        var mPct = (mStat && mStat.seen > 0) ? Math.round((mStat.correct / mStat.seen) * 100) + '%' : 'New';
        topRow.appendChild(el('span', 'ceq-topic-mastery', mPct));
        chip.appendChild(topRow);
        chip.appendChild(el('small', null, t.desc));
        chip.addEventListener('click', function () {
          var idx = cfg.selectedTopics.indexOf(t.id);
          if (idx === -1) cfg.selectedTopics.push(t.id);
          else cfg.selectedTopics.splice(idx, 1);
          render();
        });
        topicGrid.appendChild(chip);
      });
      topicSec.appendChild(topicGrid);
      wrap.appendChild(topicSec);

      // Launch CTA
      var matchCount = getMatchingCount();
      var ctaBar = el('div', 'ceq-launch-bar');
      var startBtn = el('button', 'ceq-start-btn');
      startBtn.id = 'ceqStartBtn';
      startBtn.type = 'button';
      var isMathMode = cfg.mode === 'math';
      var isVisMode = cfg.mode === 'visual';
      startBtn.disabled = !isMathMode && !isVisMode && (matchCount === 0 || cfg.selectedTopics.length === 0);
      var modeMeta = getModeMeta(cfg.mode);
      var runTotal = modeMeta.count > 0 ? Math.min(modeMeta.count, Math.max(matchCount, isVisMode ? 10 : 0)) : matchCount;
      startBtn.textContent = (!isMathMode && !isVisMode && (cfg.selectedTopics.length === 0 || matchCount === 0))
        ? 'Select at least 1 topic to play'
        : isMathMode
          ? '🚀 Launch CE Math Lab (10 Dynamic Qs)'
          : isVisMode
            ? '🚀 Launch Visual Spot-the-Defect (' + runTotal + ' Plates)'
            : ('🚀 Launch ' + modeMeta.label + ' (' + runTotal + ' Qs Available)');
      startBtn.addEventListener('click', function () {
        startRun();
      });

      var boardCta = el('button', 'ceq-secondary-btn', '🏆 High Scores & Mastery');
      boardCta.id = 'ceqOpenBoardBtn';
      boardCta.type = 'button';
      boardCta.addEventListener('click', function () {
        cfg.view = 'board';
        render();
      });

      ctaBar.appendChild(startBtn);
      ctaBar.appendChild(boardCta);
      wrap.appendChild(ctaBar);

      return wrap;
    }

    function renderArena() {
      if (!run) return renderLobby();
      var q = run.questions[run.idx];
      var topic = getTopicById(q.topic);
      var totalPlanned = run.questions.length;
      var pct = Math.round(((run.idx + (run.answered ? 1 : 0)) / totalPlanned) * 100);

      var wrap = el('section', 'ceq-arena');
      wrap.id = 'ceqArena';

      // HUD Bar
      var hud = el('div', 'ceq-hud');
      var progWrap = el('div', 'ceq-hud-progress');
      progWrap.appendChild(el('span', 'ceq-hud-count', 'Question ' + (run.idx + 1) + ' of ' + totalPlanned));
      var track = el('div', 'ceq-progress-track');
      var fill = el('div', 'ceq-progress-fill');
      fill.style.width = pct + '%';
      track.appendChild(fill);
      progWrap.appendChild(track);
      hud.appendChild(progWrap);

      var stats = el('div', 'ceq-hud-stats');
      var scorePill = el('div', 'ceq-hud-pill is-score');
      scorePill.id = 'ceqScorePill';
      scorePill.textContent = '★ ' + run.score.toLocaleString() + ' pts';
      if (run.answered && run.lastPointsDelta > 0) {
        scorePill.appendChild(el('span', 'ceq-delta-badge', '+' + run.lastPointsDelta));
      }
      stats.appendChild(scorePill);

      var mult = getStreakMultiplier(run.streak);
      var streakPill = el('div', 'ceq-hud-pill is-streak' + (run.streak >= 3 ? ' is-hot' : ''));
      streakPill.id = 'ceqStreakPill';
      streakPill.textContent = '🔥 ' + run.streak + (mult > 1 ? ' (' + mult + '×)' : '');
      stats.appendChild(streakPill);

      if (run.mode === 'survival') {
        var hearts = '';
        for (var h = 0; h < 3; h += 1) {
          hearts += h < run.hearts ? '❤️' : '🖤';
        }
        var hPill = el('div', 'ceq-hud-pill is-hearts', hearts);
        hPill.id = 'ceqHeartsPill';
        stats.appendChild(hPill);
      } else if (run.mode === 'blitz') {
        var tPill = el('div', 'ceq-hud-pill is-timer' + (run.timeLeftSec <= 15 ? ' is-urgent' : ''), '⏱ ' + run.timeLeftSec + 's');
        tPill.id = 'ceqBlitzTimer';
        stats.appendChild(tPill);
      }

      var b50 = el('button', 'ceq-lifeline-btn', '⚡ 50/50 (' + run.lifeline5050Left + ')');
      b50.id = 'ceqLifeline5050';
      b50.type = 'button';
      b50.disabled = run.answered || run.lifeline5050Left <= 0 || run.eliminated.length > 0;
      b50.addEventListener('click', useFiftyFifty);
      stats.appendChild(b50);

      var bHint = el('button', 'ceq-lifeline-btn', '💡 Hint (' + run.lifelineHintLeft + ')');
      bHint.id = 'ceqLifelineHint';
      bHint.type = 'button';
      bHint.disabled = run.answered || run.usedHintThisQ || run.lifelineHintLeft <= 0;
      bHint.addEventListener('click', useHint);
      stats.appendChild(bHint);

      var exitBtn = el('button', 'ceq-exit-btn', '✕ Exit');
      exitBtn.type = 'button';
      exitBtn.addEventListener('click', function () {
        stopTimer();
        cfg.view = 'lobby';
        render();
      });
      stats.appendChild(exitBtn);

      hud.appendChild(stats);
      wrap.appendChild(hud);

      // Question Card
      var qCard = el('div', 'ceq-question-card');
      var metaRow = el('div', 'ceq-q-meta');
      var topicBadge = el('span', 'ceq-topic-badge', topic.icon + ' ' + topic.name);
      topicBadge.style.setProperty('--topic-color', topic.color);
      metaRow.appendChild(topicBadge);
      metaRow.appendChild(el('span', 'ceq-diff-badge is-' + q.difficulty.toLowerCase(), q.difficulty));
      metaRow.appendChild(el('span', 'ceq-mode-badge', run.modeMeta.icon + ' ' + run.modeMeta.label));
      if (q.isMath) {
        metaRow.appendChild(el('span', 'ceq-math-badge', '🧮 Dynamic Calc'));
      }
      qCard.appendChild(metaRow);

      var qText = el('h2', 'ceq-question-text', q.q);
      qText.id = 'ceqQuestionText';
      qCard.appendChild(qText);

      if (q.imageSrc) {
        var vFrame = el('div', 'ceq-visual-frame');
        var vImg = document.createElement('img');
        vImg.id = 'ceqVisualImg';
        vImg.className = 'ceq-visual-img';
        vImg.src = q.imageSrc;
        vImg.alt = q.imageCaption || 'Engineering inspection plate';
        vImg.addEventListener('click', function () {
          openImageLightbox(q.imageSrc, q.imageCaption);
        });
        vFrame.appendChild(vImg);
        var vBar = el('div', 'ceq-visual-bar');
        vBar.appendChild(el('span', null, q.imageCaption || 'Inspection Plate'));
        var zoomBtn = el('button', 'ceq-mini-btn', '🔍 Zoom Plate');
        zoomBtn.id = 'ceqZoomPlateBtn';
        zoomBtn.type = 'button';
        zoomBtn.addEventListener('click', function () {
          openImageLightbox(q.imageSrc, q.imageCaption);
        });
        vBar.appendChild(zoomBtn);
        vFrame.appendChild(vBar);
        qCard.appendChild(vFrame);
      }

      if (run.usedHintThisQ && !run.answered) {
        var hintBox = el('div', 'ceq-hint-box');
        hintBox.id = 'ceqHintBox';
        hintBox.appendChild(el('strong', null, '💡 Spec Hint: '));
        hintBox.appendChild(document.createTextNode('Check ' + q.ref + ' — ' + q.tip));
        qCard.appendChild(hintBox);
      }

      // 4 Color-Coded Tactile Choices
      var optGrid = el('div', 'ceq-options-grid');
      q.choices.forEach(function (choiceText, idx) {
        var isElim = run.eliminated.indexOf(idx) !== -1;
        var cls = 'ceq-option-btn ' + OPTION_CLASSES[idx];
        if (isElim) cls += ' is-eliminated';
        if (run.answered) {
          if (idx === q.answer) cls += ' is-correct';
          else if (idx === run.selectedIdx) cls += ' is-wrong';
          else cls += ' is-dimmed';
        }
        var btn = el('button', cls);
        btn.type = 'button';
        btn.setAttribute('data-choice-idx', String(idx));
        btn.disabled = run.answered || isElim;

        var keycap = el('span', 'ceq-keycap', OPTION_LETTERS[idx]);
        var txt = el('span', 'ceq-option-text', choiceText);
        btn.appendChild(keycap);
        btn.appendChild(txt);
        if (run.answered && idx === q.answer) {
          btn.appendChild(el('span', 'ceq-opt-status', '✓'));
        } else if (run.answered && idx === run.selectedIdx && idx !== q.answer) {
          btn.appendChild(el('span', 'ceq-opt-status', '✕'));
        }
        btn.addEventListener('click', function () {
          handleAnswer(idx);
        });
        optGrid.appendChild(btn);
      });
      qCard.appendChild(optGrid);

      // Post-Answer Informational Context Card (ALWAYS shown on right OR wrong!)
      if (run.answered) {
        var last = run.history[run.history.length - 1];
        var expCard = el('div', 'ceq-explain-card ' + (last.isCorrect ? 'is-correct' : 'is-wrong'));
        expCard.id = 'ceqExplainCard';

        var expHead = el('div', 'ceq-explain-head');
        var verdict = last.isCorrect
          ? ('✓ Correct! +' + last.points + ' pts' + (run.lastMultiplier > 1 ? ' (' + run.lastMultiplier + '× Streak!)' : ''))
          : ('✕ Incorrect — Correct Answer: ' + OPTION_LETTERS[q.answer] + ') ' + q.choices[q.answer]);
        expHead.appendChild(el('strong', 'ceq-explain-verdict', verdict));
        expHead.appendChild(el('span', 'ceq-ref-pill', '📘 ' + q.ref));
        expCard.appendChild(expHead);

        expCard.appendChild(el('p', 'ceq-explain-body', q.explanation));

        var tipBox = el('div', 'ceq-tip-box');
        tipBox.appendChild(el('strong', null, '🛠️ CE Field Watch-Out: '));
        tipBox.appendChild(document.createTextNode(q.tip));
        expCard.appendChild(tipBox);

        var foot = el('div', 'ceq-explain-foot');
        var footLeft = el('div', 'ceq-explain-links');
        var deep = buildFinderDeepLink(q);
        var finderA = el('a', 'ceq-finder-link', deep.label);
        finderA.href = deep.url;
        finderA.target = '_blank';
        finderA.rel = 'noopener noreferrer';
        footLeft.appendChild(finderA);
        footLeft.appendChild(el('span', 'ceq-kbd-hint', 'Enter/Space: Next'));
        foot.appendChild(footLeft);
        var isLast = (run.mode === 'survival' && run.hearts <= 0)
          || (run.mode === 'blitz' && run.timeLeftSec <= 0)
          || (run.idx + 1 >= run.questions.length);
        var nextBtn = el('button', 'ceq-next-btn', isLast ? '🏆 View Final Results →' : 'Next Question →');
        nextBtn.id = 'ceqNextBtn';
        nextBtn.type = 'button';
        nextBtn.addEventListener('click', advanceQuestion);
        foot.appendChild(nextBtn);
        expCard.appendChild(foot);

        qCard.appendChild(expCard);
      } else {
        qCard.appendChild(el('p', 'ceq-kbd-hint', 'Shortcuts: 1–4 or A–D to answer · 5 for 50/50 · H for Spec Hint'));
      }

      wrap.appendChild(qCard);
      return wrap;
    }

    function renderResults() {
      if (!run) return renderLobby();
      var wrap = el('section', 'ceq-results');
      wrap.id = 'ceqResults';

      var total = run.history.length || 1;
      var elapsedSec = Math.max(1, Math.round(((run.endMs || Date.now()) - run.startMs) / 1000));
      var avgSec = (elapsedSec / total).toFixed(1);

      var banner = el('div', 'ceq-rank-banner');
      banner.style.setProperty('--rank-color', run.rank.color);
      banner.appendChild(el('div', 'ceq-rank-icon', run.rank.icon));
      var rankCopy = el('div', 'ceq-rank-copy');
      if (run.beatsAllTime) {
        rankCopy.appendChild(el('span', 'ceq-new-best-badge', '🏆 NEW ALL-TIME HIGH SCORE!'));
      }
      rankCopy.appendChild(el('h1', null, run.rank.title));
      rankCopy.appendChild(el('p', null, run.modeMeta.label + ' · ' + run.topicLabel + ' (' + run.difficulty + ')'));
      banner.appendChild(rankCopy);
      wrap.appendChild(banner);

      var kpiGrid = el('div', 'ceq-kpi-strip');
      [
        { lbl: 'Final Score', val: run.score.toLocaleString(), cls: 'is-gold' },
        { lbl: 'Accuracy', val: run.accuracy + '% (' + run.correctCount + '/' + total + ')', cls: run.accuracy >= 70 ? 'is-emerald' : 'is-coral' },
        { lbl: 'Best Streak', val: '🔥 ' + run.maxStreak, cls: 'is-cyan' },
        { lbl: 'Avg Pace', val: avgSec + ' s / Q', cls: '' }
      ].forEach(function (k) {
        var c = el('div', 'ceq-kpi-card ' + k.cls);
        c.appendChild(el('span', 'ceq-kpi-label', k.lbl));
        c.appendChild(el('strong', 'ceq-kpi-val', k.val));
        kpiGrid.appendChild(c);
      });
      wrap.appendChild(kpiGrid);

      // Save High Score Form
      var saveBox = el('div', 'ceq-save-score-card');
      if (!run.savedToBoard) {
        var lbl = el('label', 'ceq-callsign-field');
        lbl.appendChild(el('span', null, 'Your Engineering Callsign'));
        var inp = document.createElement('input');
        inp.id = 'ceqCallsignInput';
        inp.type = 'text';
        inp.maxLength = 20;
        inp.value = state.lastCallsign || 'CE-ACE';
        inp.placeholder = 'e.g. TIM-CE';
        lbl.appendChild(inp);
        saveBox.appendChild(lbl);

        var saveBtn = el('button', 'ceq-start-btn', '🏆 Save High Score');
        saveBtn.id = 'ceqSaveScoreBtn';
        saveBtn.type = 'button';
        saveBtn.addEventListener('click', function () {
          var cs = inp.value.trim() || 'CE-ACE';
          state.lastCallsign = cs;
          var res = recordHighScore(state.leaderboard, {
            callsign: cs,
            score: run.score,
            accuracy: run.accuracy,
            correct: run.correctCount,
            total: total,
            maxStreak: run.maxStreak,
            mode: run.mode,
            modeLabel: run.modeMeta.label,
            topicLabel: run.topicLabel,
            difficulty: run.difficulty,
            rankTitle: run.rank.title
          });
          state.leaderboard = res.leaderboard;
          saveQuizState(null, state);
          applyTheme();
          run.savedToBoard = true;
          run.saveStatus = res.placement > 0
            ? ('Saved "' + res.entry.callsign + '" at #' + res.placement + ' on the Leaderboard!')
            : ('Score recorded for "' + res.entry.callsign + '"!');
          render();
        });
        saveBox.appendChild(saveBtn);
      } else {
        var savedMsg = el('div', 'ceq-saved-confirm', '✓ ' + run.saveStatus);
        savedMsg.id = 'ceqSavedConfirm';
        saveBox.appendChild(savedMsg);
      }
      wrap.appendChild(saveBox);

      // Action Buttons
      var actRow = el('div', 'ceq-launch-bar');
      var againBtn = el('button', 'ceq-start-btn', '🔄 Play Again');
      againBtn.type = 'button';
      againBtn.addEventListener('click', function () { startRun(); });
      actRow.appendChild(againBtn);

      var missedInRun = run.history.filter(function (h) { return !h.isCorrect; });
      if (missedInRun.length > 0) {
        var drillBtn = el('button', 'ceq-secondary-btn', '🎯 Drill Missed (' + missedInRun.length + ')');
        drillBtn.type = 'button';
        drillBtn.addEventListener('click', function () {
          startRun({ mode: 'study', missedOnly: true, topicIds: allTopics.map(function (t) { return t.id; }), difficulty: 'All' });
        });
        actRow.appendChild(drillBtn);
      }

      var lbBtn = el('button', 'ceq-secondary-btn', '🏆 View Leaderboard');
      lbBtn.id = 'ceqResultsBoardBtn';
      lbBtn.type = 'button';
      lbBtn.addEventListener('click', function () {
        cfg.view = 'board';
        render();
      });
      actRow.appendChild(lbBtn);

      if (run.mode === 'daily') {
        var shareBtn = el('button', 'ceq-secondary-btn', '📋 Copy Daily Result');
        shareBtn.id = 'ceqCopyDailyBtn';
        shareBtn.type = 'button';
        shareBtn.addEventListener('click', function () {
          var txt = buildDailyShareText(run.dailyKey, run.history, run.score, state.dailyStreak);
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(txt);
          }
          shareBtn.textContent = '✓ Copied Daily!';
        });
        actRow.appendChild(shareBtn);
      }

      var lobbyBtn = el('button', 'ceq-secondary-btn', '🏠 Back to Lobby');
      lobbyBtn.type = 'button';
      lobbyBtn.addEventListener('click', function () {
        cfg.view = 'lobby';
        render();
      });
      actRow.appendChild(lobbyBtn);
      wrap.appendChild(actRow);

      // Review List
      var revPanel = el('div', 'ceq-panel');
      revPanel.appendChild(el('h2', 'ceq-section-title', 'Answer Review & Teaching Notes'));
      var revList = el('div', 'ceq-review-list');
      run.history.forEach(function (item, i) {
        var card = el('article', 'ceq-review-item ' + (item.isCorrect ? 'is-correct' : 'is-wrong'));
        var t = getTopicById(item.question.topic);
        var head = el('div', 'ceq-review-head');
        head.appendChild(el('strong', null, (i + 1) + '. [' + t.shortName + '] ' + (item.isCorrect ? '✓ +' + item.points + ' pts' : '✕ Missed')));
        head.appendChild(el('span', 'ceq-ref-pill', item.question.ref));
        card.appendChild(head);
        card.appendChild(el('p', 'ceq-review-q', item.question.q));
        if (!item.isCorrect) {
          card.appendChild(el('p', 'ceq-review-pick', 'Your answer: ' + item.question.choices[item.selectedIdx]));
        }
        card.appendChild(el('p', 'ceq-review-ans', 'Correct answer: ' + item.question.choices[item.question.answer]));
        card.appendChild(el('p', 'ceq-review-exp', item.question.explanation));
        var revDeep = buildFinderDeepLink(item.question);
        var revA = el('a', 'ceq-finder-link', revDeep.label);
        revA.href = revDeep.url;
        revA.target = '_blank';
        revA.rel = 'noopener noreferrer';
        card.appendChild(revA);
        revList.appendChild(card);
      });
      revPanel.appendChild(revList);
      wrap.appendChild(revPanel);

      return wrap;
    }

    function renderBoard() {
      var wrap = el('section', 'ceq-board');
      wrap.id = 'ceqBoard';

      var headBar = el('div', 'ceq-board-head');
      headBar.appendChild(el('h1', null, '🏆 High Scores & CE Topic Mastery'));
      var backBtn = el('button', 'ceq-secondary-btn', '← Back to Lobby');
      backBtn.type = 'button';
      backBtn.addEventListener('click', function () {
        cfg.view = 'lobby';
        render();
      });
      headBar.appendChild(backBtn);
      wrap.appendChild(headBar);

      // Leaderboard Table
      var lbPanel = el('div', 'ceq-panel');
      var lbHead = el('div', 'ceq-topic-head');
      lbHead.appendChild(el('h2', 'ceq-section-title', 'Top 15 High Scores'));
      var modeFilter = el('div', 'ceq-pill-group');
      [{ id: 'all', label: 'All Modes' }].concat(PLAY_MODES).forEach(function (m) {
        var p = el('button', 'ceq-pill' + (cfg.boardModeFilter === m.id ? ' is-active' : ''), m.label);
        p.type = 'button';
        p.addEventListener('click', function () {
          cfg.boardModeFilter = m.id;
          render();
        });
        modeFilter.appendChild(p);
      });
      lbHead.appendChild(modeFilter);
      lbPanel.appendChild(lbHead);

      var rows = state.leaderboard.filter(function (r) {
        return cfg.boardModeFilter === 'all' || r.mode === cfg.boardModeFilter;
      });

      if (!rows.length) {
        lbPanel.appendChild(el('p', 'ceq-empty-note', 'No high scores saved yet for this filter. Complete a quiz run and save your callsign!'));
      } else {
        var tblWrap = el('div', 'ceq-table-wrap');
        var tbl = el('table', 'ceq-lb-table');
        var thead = document.createElement('thead');
        var hr = document.createElement('tr');
        ['#', 'Callsign', 'Score', 'Accuracy', 'Streak', 'Mode & Scope', 'Rank'].forEach(function (col) {
          hr.appendChild(el('th', null, col));
        });
        thead.appendChild(hr);
        tbl.appendChild(thead);
        var tbody = document.createElement('tbody');
        rows.forEach(function (r, idx) {
          var tr = document.createElement('tr');
          var medal = idx === 0 ? '🥇 1' : idx === 1 ? '🥈 2' : idx === 2 ? '🥉 3' : String(idx + 1);
          tr.appendChild(el('td', null, medal));
          tr.appendChild(el('td', 'is-callsign', r.callsign));
          tr.appendChild(el('td', 'is-score', r.score.toLocaleString()));
          tr.appendChild(el('td', null, r.accuracy + '% (' + r.correct + '/' + r.total + ')'));
          tr.appendChild(el('td', null, '🔥 ' + r.maxStreak));
          tr.appendChild(el('td', null, r.modeLabel + ' · ' + r.topicLabel));
          tr.appendChild(el('td', null, r.rankTitle));
          tbody.appendChild(tr);
        });
        tbl.appendChild(tbody);
        tblWrap.appendChild(tbl);
        lbPanel.appendChild(tblWrap);
      }
      wrap.appendChild(lbPanel);

      // 12-Topic Mastery Dashboard
      var mastPanel = el('div', 'ceq-panel');
      mastPanel.appendChild(el('h2', 'ceq-section-title', '12-Domain Lifetime Mastery'));
      var mastGrid = el('div', 'ceq-mastery-grid');
      allTopics.forEach(function (t) {
        var m = state.mastery[t.id] || { seen: 0, correct: 0 };
        var pct = m.seen > 0 ? Math.round((m.correct / m.seen) * 100) : 0;
        var card = el('div', 'ceq-mastery-card');
        card.style.setProperty('--topic-color', t.color);
        var top = el('div', 'ceq-mastery-top');
        top.appendChild(el('strong', null, t.icon + ' ' + t.name));
        top.appendChild(el('span', null, m.seen > 0 ? (pct + '% (' + m.correct + '/' + m.seen + ')') : 'Not tried'));
        card.appendChild(top);

        var bar = el('div', 'ceq-progress-track');
        var fill = el('div', 'ceq-progress-fill');
        fill.style.width = pct + '%';
        fill.style.backgroundColor = t.color;
        bar.appendChild(fill);
        card.appendChild(bar);

        var drillBtn = el('button', 'ceq-mini-btn', 'Drill Topic →');
        drillBtn.type = 'button';
        drillBtn.addEventListener('click', function () {
          startRun({ mode: 'sprint', topicIds: [t.id], difficulty: 'All', missedOnly: false });
        });
        card.appendChild(drillBtn);
        mastGrid.appendChild(card);
      });
      mastPanel.appendChild(mastGrid);
      wrap.appendChild(mastPanel);

      // Export / Reset Controls
      var utilRow = el('div', 'ceq-quick-actions');
      var expBtn = el('button', 'ceq-mini-btn', '⬇ Export Scores JSON');
      expBtn.type = 'button';
      expBtn.addEventListener('click', function () {
        var blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'ce-quiz-scores.json';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      });

      var resetArm = false;
      var resetBtn = el('button', 'ceq-mini-btn', '🗑 Reset Scores & Mastery');
      resetBtn.type = 'button';
      resetBtn.addEventListener('click', function () {
        if (!resetArm) {
          resetArm = true;
          resetBtn.textContent = '⚠ Click Again to Confirm Reset';
          return;
        }
        var keepTheme = state.theme;
        var keepSound = state.soundEnabled;
        state = createDefaultState();
        state.theme = keepTheme;
        state.soundEnabled = keepSound;
        saveQuizState(null, state);
        applyTheme();
        render();
      });
      utilRow.appendChild(expBtn);
      utilRow.appendChild(resetBtn);
      wrap.appendChild(utilRow);

      return wrap;
    }

    function render() {
      applyTheme();
      container.replaceChildren();
      if (cfg.view === 'arena') container.appendChild(renderArena());
      else if (cfg.view === 'results') container.appendChild(renderResults());
      else if (cfg.view === 'board') container.appendChild(renderBoard());
      else container.appendChild(renderLobby());
    }

    // Global keyboard shortcuts inside Arena
    if (!document._ceqKeyBound) {
      document._ceqKeyBound = true;
      document.addEventListener('keydown', function (e) {
        if (cfg.view !== 'arena' || !run) return;
        var tag = e.target && e.target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        var key = String(e.key || '').toLowerCase();
        if (!run.answered) {
          var map = { '1': 0, 'a': 0, '2': 1, 'b': 1, '3': 2, 'c': 2, '4': 3, 'd': 3 };
          if (map[key] !== undefined) {
            e.preventDefault();
            handleAnswer(map[key]);
          } else if (key === '5') {
            e.preventDefault();
            useFiftyFifty();
          } else if (key === 'h') {
            e.preventDefault();
            useHint();
          }
        } else if (key === 'enter' || key === ' ') {
          e.preventDefault();
          advanceQuestion();
        }
      });
    }

    bindTopbar();
    render();
    return { render: render };
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', function () {
      var mountEl = document.getElementById('ceQuizRoot');
      if (mountEl) mountCeQuiz(mountEl);
    });
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    PLAY_MODES: PLAY_MODES,
    shuffleArray: shuffleArray,
    prepareQuestionForRun: prepareQuestionForRun,
    selectQuestions: selectQuestions,
    getStreakMultiplier: getStreakMultiplier,
    scoreAnswer: scoreAnswer,
    getRankForRun: getRankForRun,
    createDefaultState: createDefaultState,
    loadQuizState: loadQuizState,
    saveQuizState: saveQuizState,
    recordHighScore: recordHighScore,
    updateTopicMastery: updateTopicMastery,
    createSeededRng: createSeededRng,
    getLocalDateKey: getLocalDateKey,
    recordDailyCompletion: recordDailyCompletion,
    buildDailyShareText: buildDailyShareText,
    generateMathQuestions: generateMathQuestions,
    getDailyChallengeQuestions: getDailyChallengeQuestions,
    buildFinderDeepLink: buildFinderDeepLink,
    mountCeQuiz: mountCeQuiz
  };
}));
