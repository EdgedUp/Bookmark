'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const { filesDir, Tools, Utils, Data, loadBrowserScript, sampleIndex } = require('./helpers/eng-tools-fixture');

test('TUTORIAL_PLAYBOOKS magnetics-981-27 includes 1-to-1 delta matrix, X-ray App. B criteria & real-world conversion', () => {
  const Ref = require(path.join(filesDir, 'reference-data.js'));
  const mag = Ref.TUTORIAL_PLAYBOOKS.find((t) => t.id === 'magnetics-981-27');
  assert.ok(mag);
  assert.ok(Array.isArray(mag.comparisonMatrix) && mag.comparisonMatrix.length >= 15);
  assert.ok(Array.isArray(mag.xrayCriteria) && mag.xrayCriteria.length >= 8);
  assert.ok(mag.xrayCriteria.every((x) => typeof x.levelT === 'string' && x.levelT.length > 10));
  assert.ok(Array.isArray(mag.inspectionMatrix) && mag.inspectionMatrix.length >= 12);
  assert.ok(Array.isArray(mag.caseStudies) && mag.caseStudies.length === 3);
  mag.caseStudies.forEach((cs) => {
    assert.match(cs.baselineSummary, /Level T/);
    assert.ok(Array.isArray(cs.changes) && cs.changes.length >= 10);
    assert.ok(cs.changes.some((c) => c.tag === 'Physical'));
    assert.ok(cs.changes.some((c) => c.tag === 'Inspection'));
    assert.ok(cs.changes.some((c) => c.tag === 'Testing'));
  });
  assert.ok(mag.caseStudy && Array.isArray(mag.caseStudy.changes) && mag.caseStudy.changes.length >= 9);
  const fullText = JSON.stringify(mag);
  assert.match(fullText, /ASTM E595/);
  assert.match(fullText, /AWG 40/);
  assert.match(fullText, /DWV/);
  assert.match(fullText, /Appendix B/);

  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  assert.ok(Array.isArray(mag.visualGallery) && mag.visualGallery.length === 6);
  assert.ok(mag.xrayVisual && mag.xrayVisual.src);
  assert.ok(Array.isArray(mag.inspectionVisuals) && mag.inspectionVisuals.length === 2);
  mag.visualGallery.forEach((v) => {
    const rel = v.src.replace(/^\.\//, '');
    assert.ok(fs.existsSync(path.join(__dirname, '..', rel)), `Missing asset ${rel}`);
    assert.ok(swSrc.includes(v.src), `Expected ${v.src} in sw.js`);
  });
  mag.caseStudies.forEach((cs) => {
    assert.ok(cs.visual && cs.visual.src);
    const rel = cs.visual.src.replace(/^\.\//, '');
    assert.ok(fs.existsSync(path.join(__dirname, '..', rel)), `Missing caseStudy asset ${rel}`);
  });
});

test('DpaMetalCalc models thinning metallization current density, Black\'s MTF & MRB dispositions', () => {
  const Ref = require(path.join(filesDir, 'reference-data.js'));
  const Calc = require(path.join(filesDir, 'dpa-metal-calc.js'));

  const dpaTut = Ref.TUTORIAL_PLAYBOOKS.find((t) => t.id === 'dpa-thinning-metallization');
  assert.ok(dpaTut && dpaTut.hasDpaMetalCalc);
  assert.equal(dpaTut.caseStudies.length, 4);

  // Ex 1: Low-current bias trace -> USE_AS_IS
  const r1 = Calc.computeThinningMetalMetrics(Calc.DPA_SCENARIOS[0].cfg);
  assert.equal(r1.stepCoveragePct, 22);
  assert.equal(r1.tm2018VisualPass, false);
  assert.equal(r1.disposition, 'USE_AS_IS');
  assert.ok(r1.jAvgACm2 < 2e5);

  // Ex 2: High-current driver -> REJECT
  const r2 = Calc.computeThinningMetalMetrics(Calc.DPA_SCENARIOS[1].cfg);
  assert.equal(r2.disposition, 'REJECT');
  assert.ok(r2.jAvgACm2 > 2e5);

  // Ex 3: Pulsed driver + TiW shunt -> jAvg < jRms, not REJECT
  const r3 = Calc.computeThinningMetalMetrics(Calc.DPA_SCENARIOS[2].cfg);
  assert.ok(r3.jAvgACm2 < r3.jRmsACm2);
  assert.notEqual(r3.disposition, 'REJECT');

  // Ex 4: Structural crack -> REJECT even at 50 uA
  const r4 = Calc.computeThinningMetalMetrics(Calc.DPA_SCENARIOS[3].cfg);
  assert.equal(r4.disposition, 'REJECT');

  const md = Calc.buildMrbRationaleMarkdown(Calc.DPA_SCENARIOS[0].cfg, r1);
  assert.match(md, /USE-AS-IS JUSTIFIED/);

  assert.equal(Calc.DPA_SCENARIOS.length, 6);
  assert.equal(Calc.STEP_TYPES.length, 4);
  assert.equal(Calc.MRB_LOT_CHECKLIST.length, 5);
  assert.ok(dpaTut.visualGallery.length >= 4);
  const rCross = Calc.computeThinningMetalMetrics({ ...Calc.DPA_SCENARIOS[0].cfg, stepType: 'crossover' });
  assert.equal(rCross.tm2018LimitPct, 30);

  // Current-bounding estimator (3 modes)
  const estPin = Calc.estimateCurrentBound({ mode: 'output_pin', iOhMa: 24, iOlMa: 16, nFingers: 4 });
  assert.equal(estPin.currentMa, 6);
  const estBus = Calc.estimateCurrentBound({ mode: 'power_bus', iCcMa: 120, nRails: 4 });
  assert.equal(estBus.currentMa, 30);
  const estCmos = Calc.estimateCurrentBound({ mode: 'cmos_switch', cLoadPf: 15, vddV: 3.3, freqMhz: 20, rOnOhm: 50 });
  assert.equal(estCmos.currentMode, 'pulsed');
  assert.ok(estCmos.iAvgMa > 0);

  // Blech length, margin-to-pass sensitivity & oblique cut warning
  const rBlech = Calc.computeThinningMetalMetrics({ ...Calc.DPA_SCENARIOS[0].cfg, traceLengthUm: 15, cutAngleDeg: 60 });
  assert.equal(rBlech.blechImmortal, true);
  assert.equal(rBlech.obliqueWarning, true);
  assert.ok(rBlech.maxAllowableIMa > 0);
  assert.ok(rBlech.maxAllowableTjC > 110);

  assert.ok(Array.isArray(Calc.VAR_CONTEXT_GUIDE) && Calc.VAR_CONTEXT_GUIDE.length >= 6);
  assert.ok(Array.isArray(r1.emCurve) && r1.emCurve.length >= 20);

  // Tilt correction (52 deg -> t_true = t_app / sin(52))
  const rTilt = Calc.computeThinningMetalMetrics({ ...Calc.DPA_SCENARIOS[0].cfg, tiltDeg: 52 });
  assert.ok(rTilt.tMinTrueUm > r1.tMinTrueUm * 1.2);
  assert.ok(rTilt.jAvgACm2 < r1.jAvgACm2);

  // Vector PDF export (with multi-site batch + checklist)
  const PdfReportMod = require(path.join(filesDir, 'pdf-report.js'));
  const dpaPdf = Calc.buildDpaMetalPdfBytes(Calc.DPA_SCENARIOS[0].cfg, r1, PdfReportMod, {
    sites: [{ siteName: 'Site 1: Bias', res: r1 }],
    checklist: { sample_incidence: true, barrier_eds: true }
  });
  assert.ok(dpaPdf instanceof Uint8Array && dpaPdf.length > 2500);
  const dpaPdfAscii = Buffer.from(dpaPdf).toString('latin1');
  assert.ok(dpaPdfAscii.startsWith('%PDF-1.4\n'));
  assert.ok(dpaPdfAscii.includes('2D Oxide-Step Cross-Section'));
  assert.ok(dpaPdfAscii.includes('Top-Down Plan View'));
  assert.ok(dpaPdfAscii.includes('Multi-Site DPA Batch'));
  assert.ok(dpaPdfAscii.includes('Lot-Disposition Checklist'));
  assert.ok(dpaPdfAscii.trimEnd().endsWith('%%EOF'));
  const dpaSx = /startxref\s+(\d+)\s+%%EOF/.exec(dpaPdfAscii);
  assert.ok(dpaSx);
  assert.equal(dpaPdfAscii.slice(Number(dpaSx[1]), Number(dpaSx[1]) + 4), 'xref');

  const htmlSrc = fs.readFileSync(path.join(__dirname, '..', 'DLA MilSpec Finder.html'), 'utf8');
  const finderSrc = fs.readFileSync(path.join(__dirname, '..', 'DLA MilSpec Finder_files', 'finder.js'), 'utf8');
  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  assert.ok(!htmlSrc.includes('dpa-metal-calc.js'), 'dpa-metal-calc.js should be lazy-loaded');
  assert.ok(finderSrc.includes("'dpa-metal-calc.js'"), 'dpa-metal-calc.js must be registered in finder.js');
  assert.ok(swSrc.includes('dpa-metal-calc.js'));
  dpaTut.visualGallery.forEach((v) => {
    const rel = v.src.replace(/^\.\//, '');
    assert.ok(fs.existsSync(path.join(__dirname, '..', rel)), `Missing DPA asset ${rel}`);
    assert.ok(swSrc.includes(v.src), `Expected ${v.src} in sw.js`);
  });
});

test('TUTORIAL_PLAYBOOKS ipc6012-class3-lot-acceptance covers Class 3/A coupons, IST, fab defects & plates', () => {
  const Ref = require(path.join(filesDir, 'reference-data.js'));
  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  const ipc = Ref.TUTORIAL_PLAYBOOKS.find((t) => t.id === 'ipc6012-class3-lot-acceptance');
  assert.ok(ipc);
  assert.equal(ipc.keyNumbers.length, 4);
  assert.ok(ipc.comparisonMatrix.length >= 20);
  assert.ok(ipc.inspectionMatrix.length >= 8);
  assert.equal(ipc.caseStudies.length, 6);
  assert.equal(ipc.visualGallery.length, 3);
  assert.equal(ipc.passFailPlates.length, 6);
  [...ipc.visualGallery, ...ipc.passFailPlates].forEach((v) => {
    const rel = v.src.replace(/^\.\//, '');
    assert.ok(fs.existsSync(path.join(__dirname, '..', rel)), `Missing IPC-6012 asset ${rel}`);
    assert.ok(swSrc.includes(v.src), `Expected ${v.src} in sw.js`);
  });
});

test('Ipc6012Calc, J-STD-001ES & WirebondCalc modules + plates are complete and valid', () => {
  const Ref = require(path.join(filesDir, 'reference-data.js'));
  const IpcCalc = require(path.join(filesDir, 'ipc6012-calc.js'));
  const WbCalc = require(path.join(filesDir, 'wirebond-calc.js'));
  const PdfReportMod = require(path.join(filesDir, 'pdf-report.js'));
  const htmlSrc = fs.readFileSync(path.join(__dirname, '..', 'DLA MilSpec Finder.html'), 'utf8');
  const finderSrc = fs.readFileSync(path.join(__dirname, '..', 'DLA MilSpec Finder_files', 'finder.js'), 'utf8');
  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');

  assert.ok(!htmlSrc.includes('ipc6012-calc.js') && !htmlSrc.includes('wirebond-calc.js'), 'ipc6012-calc.js and wirebond-calc.js should be lazy-loaded');
  assert.ok(finderSrc.includes("'ipc6012-calc.js'") && finderSrc.includes("'wirebond-calc.js'"), 'finder.js must register ipc6012-calc.js and wirebond-calc.js');
  assert.ok(swSrc.includes('ipc6012-calc.js') && swSrc.includes('wirebond-calc.js'));

  const rPass = IpcCalc.computeIpc6012Metrics(IpcCalc.IPC6012_SCENARIOS[0].cfg);
  assert.equal(rPass.disposition, 'PASS');
  assert.ok(rPass.samplingPlan.couponAB.includes('24 coupons'));
  const rVoid3A = IpcCalc.computeIpc6012Metrics(IpcCalc.IPC6012_SCENARIOS[1].cfg);
  assert.equal(rVoid3A.disposition, 'REJECT');
  const ipcPdf = IpcCalc.buildIpc6012PdfBytes(IpcCalc.IPC6012_SCENARIOS[0].cfg, rPass, PdfReportMod);
  assert.ok(Buffer.from(ipcPdf).toString('latin1').startsWith('%PDF-1.4\n'));

  const wbPass = WbCalc.computeWirebondMetrics({ wireId: 'au_10', stage: 'postseal', measuredPullGf: 5.0, failureModeCode: '2', dieAreaMm2: 2.0, attachType: 'epoxy', measuredShearKgf: 3.0 });
  assert.equal(wbPass.disposition, 'PASS');
  const wbLift = WbCalc.computeWirebondMetrics({ wireId: 'au_10', stage: 'postseal', measuredPullGf: 5.0, failureModeCode: '4', dieAreaMm2: 2.0, attachType: 'epoxy', measuredShearKgf: 3.0 });
  assert.equal(wbLift.disposition, 'REJECT');

  ['jstd001-ipc610-space', 'wirebond-dieattach-883'].forEach((id) => {
    const tut = Ref.TUTORIAL_PLAYBOOKS.find((t) => t.id === id);
    assert.ok(tut, `Missing playbook ${id}`);
    assert.equal(tut.keyNumbers.length, 4);
    assert.equal(tut.passFailPlates.length, 4);
    assert.equal(tut.caseStudies.length, 4);
    tut.passFailPlates.forEach((v) => {
      const rel = v.src.replace(/^\.\//, '');
      assert.ok(fs.existsSync(path.join(__dirname, '..', rel)), `Missing asset ${rel}`);
      assert.ok(swSrc.includes(v.src), `Expected ${v.src} in sw.js`);
    });
  });

  ['tantalum-capacitors', 'ceramic-mlcc', 'prf38535-38534', 'oscillators-55310'].forEach((id) => {
    const tut = Ref.TUTORIAL_PLAYBOOKS.find((t) => t.id === id);
    assert.ok(tut && tut.visualGallery.length === 2 && tut.passFailPlates.length === 2);
    assert.ok(tut.comparisonMatrix.length >= 5 && tut.inspectionMatrix.length >= 3 && tut.caseStudies.length === 3);
    [...tut.visualGallery, ...tut.passFailPlates].forEach((v) => {
      const rel = v.src.replace(/^\.\//, '');
      assert.ok(fs.existsSync(path.join(__dirname, '..', rel)), `Missing upgraded tutorial asset ${rel}`);
      assert.ok(swSrc.includes(v.src), `Expected ${v.src} in sw.js`);
    });
  });
  assert.equal(Ref.ENGINEERING_CHEAT_SHEETS.mslScenarios.length, 4);
  const mslRel = Ref.ENGINEERING_CHEAT_SHEETS.mslVisual.src.replace(/^\.\//, '');
  assert.ok(fs.existsSync(path.join(__dirname, '..', mslRel)));
  assert.ok(swSrc.includes(Ref.ENGINEERING_CHEAT_SHEETS.mslVisual.src));
});

test('ThermalCalc and thermal-resistance-ic tutorial module are complete, accurate, and wired into sw.js', () => {
  const Ref = require(path.join(filesDir, 'reference-data.js'));
  const Thermal = require(path.join(filesDir, 'thermal-calc.js'));
  const htmlSrc = fs.readFileSync(path.join(__dirname, '..', 'DLA MilSpec Finder.html'), 'utf8');
  const finderSrc = fs.readFileSync(path.join(__dirname, '..', 'DLA MilSpec Finder_files', 'finder.js'), 'utf8');
  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');

  assert.equal(Thermal.THERMAL_PRESETS.length, 6);
  assert.ok(!htmlSrc.includes('thermal-calc.js'), 'thermal-calc.js should be lazy-loaded');
  assert.ok(finderSrc.includes("'thermal-calc.js'"), 'finder.js must register thermal-calc.js');
  assert.ok(swSrc.includes('thermal-calc.js'));

  const viaRes = Thermal.computeThermalViaArrayR(9, 0.3, 25, 1.6);
  assert.ok(viaRes.singleViaR > viaRes.arrayR && viaRes.arrayR > 0);

  // Mode 1: Psi_JT vs Theta_JC(top) blunder
  const psiJt = Thermal.computeThermalMetrics({
    mode: 'psi_jt', powerW: 1.8, tTopC: 84, psiJt: 0.4, thetaJcTop: 28, tMaxC: 150, tierId: 'l1'
  });
  assert.equal(psiJt.tjC, 84.7);
  assert.equal(psiJt.disposition, 'PASS');
  assert.ok(psiJt.errorDeltaC > 40, 'Expected large positive blunder delta when comparing Theta_JC(top) vs Psi_JT');

  // Mode 2: Psi_JB vs Theta_JA
  const psiJb = Thermal.computeThermalMetrics({
    mode: 'psi_jb', powerW: 2.2, tBoardC: 88, psiJb: 18.5, tAmbC: 55, thetaJa: 38, tMaxC: 150, tierId: 'l1'
  });
  assert.equal(psiJb.tjC, 128.7);
  assert.equal(psiJb.disposition, 'FAIL');

  // Mode 3: Vacuum conduction stackup (solder void penalty increases T_J)
  const lowVoid = Thermal.computeThermalMetrics({ mode: 'bottom_conduction', powerW: 3.0, tSinkC: 65, voidPct: 5, viaCount: 16 });
  const highVoid = Thermal.computeThermalMetrics({ mode: 'bottom_conduction', powerW: 3.0, tSinkC: 65, voidPct: 50, viaCount: 16 });
  assert.ok(highVoid.tjC > lowVoid.tjC);

  // Mode 4: Parallel 2-R network heat split sums to 100%
  const par2r = Thermal.computeThermalMetrics({ mode: 'parallel_2r', powerW: 6.5, tSinkC: 60, thetaJcTop: 1.2, rTopHeatsink: 3.0, thetaJb: 5.4, rBoardToSink: 6.0 });
  assert.ok(Math.abs(par2r.topHeatPct + par2r.boardHeatPct - 100) < 0.2);
  assert.match(Thermal.buildThermalSummaryMarkdown({ presetName: 'Test' }, psiJt), /Estimated Junction Temp/);

  const tut = Ref.TUTORIAL_PLAYBOOKS.find((t) => t.id === 'thermal-resistance-ic');
  assert.ok(tut, 'Missing thermal-resistance-ic playbook');
  assert.equal(tut.keyNumbers.length, 4);
  assert.equal(tut.families.length, 6);
  assert.equal(tut.caseStudies.length, 4);
  assert.equal(tut.hasThermalCalc, true);
  [...tut.visualGallery, ...tut.passFailPlates].forEach((v) => {
    const rel = v.src.replace(/^\.\//, '');
    assert.ok(fs.existsSync(path.join(__dirname, '..', rel)), `Missing thermal asset ${rel}`);
    assert.ok(swSrc.includes(v.src), `Expected ${v.src} in sw.js`);
  });
});

test('CeQuizData (120 Qs / 12 topics) and CeQuizEngine scoring, mastery & leaderboard work and are wired into sw.js', () => {
  const QuizData = require(path.join(filesDir, 'ce-quiz-data.js'));
  const QuizEngine = require(path.join(filesDir, 'ce-quiz-engine.js'));

  assert.equal(QuizData.TOPICS.length, 12);
  assert.equal(QuizData.QUESTIONS.length, 120);

  const topicIds = new Set(QuizData.TOPICS.map((t) => t.id));
  const countsByTopic = {};
  const seenIds = new Set();

  QuizData.QUESTIONS.forEach((q) => {
    assert.ok(q.id && !seenIds.has(q.id), `Duplicate or missing quiz ID: ${q.id}`);
    seenIds.add(q.id);
    assert.ok(topicIds.has(q.topic), `Unknown topic ${q.topic} on ${q.id}`);
    countsByTopic[q.topic] = (countsByTopic[q.topic] || 0) + 1;
    assert.ok(['Core', 'Senior', 'Expert'].includes(q.difficulty), `Invalid difficulty on ${q.id}`);
    assert.ok(q.q && q.q.length >= 15, `Short question on ${q.id}`);
    assert.equal(q.choices.length, 4, `Expected 4 choices on ${q.id}`);
    assert.equal(new Set(q.choices).size, 4, `Duplicate choices on ${q.id}`);
    assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer <= 3, `Invalid answer index on ${q.id}`);
    assert.ok(q.explanation && q.explanation.length >= 40, `Missing/short explanation on ${q.id}`);
    assert.ok(q.ref && q.ref.length >= 3, `Missing ref on ${q.id}`);
    assert.ok(q.tip && q.tip.length >= 10, `Missing tip on ${q.id}`);
  });

  QuizData.TOPICS.forEach((t) => {
    assert.equal(countsByTopic[t.id], 10, `Expected 10 questions for topic ${t.id}`);
  });

  // Verify choice shuffle remaps answer text accurately
  const sample = QuizData.QUESTIONS[0];
  const expectedText = sample.choices[sample.answer];
  const prepared = QuizEngine.prepareQuestionForRun(sample, () => 0.37);
  assert.equal(prepared.choices[prepared.answer], expectedText);

  // Verify selection & scoring
  const picked = QuizEngine.selectQuestions(QuizData.QUESTIONS, { topicIds: ['thermal', 'dpa'], difficulty: 'All', count: 8 });
  assert.equal(picked.length, 8);
  assert.ok(picked.every((q) => q.topic === 'thermal' || q.topic === 'dpa'));

  const s1 = QuizEngine.scoreAnswer({ difficulty: 'Expert' }, true, 5, 'sprint', 0, false);
  assert.equal(s1.points, 300); // 200 * 1.5x streak
  const sWrong = QuizEngine.scoreAnswer({ difficulty: 'Expert' }, false, 0, 'sprint', 0, false);
  assert.equal(sWrong.points, 0);

  // Verify leaderboard sorting & top-15 trim
  let lb = [];
  let r1 = QuizEngine.recordHighScore(lb, { callsign: 'ALPHA', score: 900, accuracy: 80, maxStreak: 4 });
  let r2 = QuizEngine.recordHighScore(r1.leaderboard, { callsign: 'BRAVO', score: 1500, accuracy: 92, maxStreak: 7 });
  assert.equal(r2.isNewBest, true);
  assert.equal(r2.placement, 1);
  assert.equal(r2.leaderboard[0].callsign, 'BRAVO');

  // Verify mastery & missedIds tracking
  const m1 = QuizEngine.updateTopicMastery({}, [], sample, false);
  assert.equal(m1.mastery[sample.topic].seen, 1);
  assert.equal(m1.mastery[sample.topic].correct, 0);
  assert.ok(m1.missedIds.includes(sample.id));
  const m2 = QuizEngine.updateTopicMastery(m1.mastery, m1.missedIds, sample, true);
  assert.equal(m2.mastery[sample.topic].correct, 1);
  assert.equal(m2.missedIds.includes(sample.id), false);

  // Verify localStorage persistence helpers
  const memStore = { _d: {}, getItem(k) { return this._d[k] || null; }, setItem(k, v) { this._d[k] = String(v); } };
  const st = QuizEngine.createDefaultState();
  st.leaderboard = r2.leaderboard;
  QuizEngine.saveQuizState(memStore, st);
  const loaded = QuizEngine.loadQuizState(memStore);
  assert.equal(loaded.leaderboard[0].callsign, 'BRAVO');

  // Verify sw.js precache & index link
  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  ['ce-quiz.html', 'ce-quiz.css', 'ce-quiz-data.js', 'ce-quiz-engine.js'].forEach((asset) => {
    assert.ok(swSrc.includes(asset), `Expected ${asset} in sw.js`);
  });

  // Verify 20 Visual Plate Questions exist on disk and in sw.js
  assert.equal(QuizData.VISUAL_QUESTIONS.length, 20);
  QuizData.VISUAL_QUESTIONS.forEach((vq) => {
    assert.equal(vq.isVisual, true);
    assert.ok(vq.imageSrc && vq.imageSrc.startsWith('./assets/'), `Invalid imageSrc on ${vq.id}`);
    const rel = vq.imageSrc.replace(/^\.\//, '');
    assert.ok(fs.existsSync(path.join(__dirname, '..', rel)), `Missing visual quiz plate on disk: ${rel}`);
    assert.ok(swSrc.includes(rel), `Visual plate missing from sw.js: ${rel}`);
    assert.equal(vq.choices.length, 4);
    assert.equal(new Set(vq.choices).size, 4, `Duplicate choices on ${vq.id}`);
    assert.ok(Number.isInteger(vq.answer) && vq.answer >= 0 && vq.answer <= 3);
    assert.ok(vq.explanation.length >= 40 && vq.ref && vq.tip);
  });

  // Verify Procedural Math Generator (8 unique templates, 4 unique choices each)
  const mathRng = QuizEngine.createSeededRng('math-test-seed');
  const mathSet = QuizEngine.generateMathQuestions(8, mathRng);
  assert.equal(mathSet.length, 8);
  mathSet.forEach((mq) => {
    assert.equal(mq.isMath, true);
    assert.equal(mq.choices.length, 4);
    assert.equal(new Set(mq.choices).size, 4, `Duplicate math choices on ${mq.id}`);
    assert.ok(Number.isInteger(mq.answer) && mq.answer >= 0 && mq.answer <= 3);
    assert.ok(mq.explanation.length >= 30 && mq.ref && mq.tip);
  });

  // Verify Deterministic Daily Challenge & Streak Increment
  const d1 = QuizEngine.getDailyChallengeQuestions('2026-12-04');
  const d2 = QuizEngine.getDailyChallengeQuestions('2026-12-04');
  assert.equal(d1.length, 5);
  assert.deepEqual(d1.map((q) => q.id), d2.map((q) => q.id));
  assert.equal(d1.filter((q) => q.isVisual).length, 1);
  assert.equal(d1.filter((q) => q.isMath).length, 1);

  let dState = QuizEngine.recordDailyCompletion({}, '2026-12-03', 500, 4, 5);
  assert.equal(dState.dailyStreak, 1);
  dState = QuizEngine.recordDailyCompletion(dState, '2026-12-04', 650, 5, 5);
  assert.equal(dState.dailyStreak, 2);
  assert.match(QuizEngine.buildDailyShareText('2026-12-04', [{ isCorrect: true }, { isCorrect: false }], 650, 2), /CE Quiz Daily 2026-12-04: 🟩🟥/);

  // Verify Finder Deep-Link Routing
  const tmLink = QuizEngine.buildFinderDeepLink({ ref: 'MIL-STD-883 TM 2011', topic: 'dpa' });
  assert.equal(tmLink.url, './DLA%20MilSpec%20Finder.html#tab=methods&std=MIL-STD-883&q=2011');
  const thmLink = QuizEngine.buildFinderDeepLink({ ref: 'TI SPRA953 / JESD51-2A', topic: 'thermal' });
  assert.equal(thmLink.url, './DLA%20MilSpec%20Finder.html#tab=guides&guide=tutorials&tutorial=thermal-resistance-ic');
});

test('MslBakeCalc computes J-STD-020/033 floor life, ambient derating, bake hours & oxidation alert', () => {
  const Msl = require(path.join(filesDir, 'msl-bake-calc.js'));
  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  assert.ok(swSrc.includes('msl-bake-calc.js'));

  const base3 = Msl.computeMslStatus({ msl: '3', thickness: 'mid', ambientTempC: 30, ambientRhPct: 60, exposureHr: 100, carrierType: 'tray', hicStatus: 'blue' });
  assert.equal(base3.effectiveFloorHr, 168);
  assert.equal(base3.remainingHr, 68);
  assert.equal(base3.status, 'SAFE');
  assert.equal(base3.bakeHours, 19);

  // Cool dry lab stretches MSL 3 floor life; warm humid shrinks it
  const coolDry = Msl.computeMslStatus({ msl: '3', ambientTempC: 20, ambientRhPct: 40, exposureHr: 100 });
  const hotWet = Msl.computeMslStatus({ msl: '3', ambientTempC: 35, ambientRhPct: 80, exposureHr: 100 });
  assert.ok(coolDry.effectiveFloorHr > 168);
  assert.ok(hotWet.effectiveFloorHr < 168);
  assert.equal(hotWet.status, 'EXPIRED');

  // Thick reel-safe 40C bake & HIC breach
  const thickReel = Msl.computeMslStatus({ msl: '4', thickness: 'thick', carrierType: 'reel', hicStatus: 'pink', exposureHr: 0 });
  assert.equal(thickReel.status, 'HIC_BREACH');
  assert.equal(thickReel.popcorningRisk, 'CRITICAL');
  assert.equal(thickReel.bakeHours, 1008);

  // Cumulative >96h 125C air bake triggers oxidation alert
  const ox = Msl.computeMslStatus({ msl: '5a', thickness: 'thick', carrierType: 'tray', priorAirBakeHr: 10 });
  assert.match(ox.oxidationWarning, /96 hr/);
  assert.match(Msl.buildMslTravelerMarkdown({ msl: '3' }, base3), /J-STD-020 \/ J-STD-033/);
});

test('FaWorkbench models 14 FA scenarios, sequence guardrails, 6 battles, 8D MRB & valid PDF dossier', () => {
  const Fa = require(path.join(filesDir, 'fa-workbench.js'));
  const PdfReport = require(path.join(filesDir, 'pdf-report.js'));
  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  assert.ok(swSrc.includes('fa-workbench.js'));

  assert.equal(Fa.FA_SCENARIOS.length, 14);
  assert.equal(Fa.FA_TECHNIQUES.length, 14);
  assert.equal(Fa.FORENSIC_COMPARISONS.length, 6);
  Fa.FA_SCENARIOS.forEach((sc) => {
    assert.ok(!/counterfeit|blacktop/i.test(sc.title), `Unexpected counterfeit focus in FA scenario: ${sc.id}`);
    assert.ok(sc.steps.length >= 3);
  });

  // Sequence violation: checking Delid before RGA/PIND/X-Ray must warn
  const wbSc = Fa.getScenarioById('wirebond_lift');
  const badSeq = Fa.checkSequenceViolations(wbSc, ['wb_delid']);
  assert.ok(badSeq.length >= 1);
  assert.match(badSeq[0].warning, /RGA|X-Ray/i);

  const cleanSeq = Fa.checkSequenceViolations(wbSc, ['wb_xray', 'wb_pind', 'wb_rga', 'wb_delid']);
  assert.equal(cleanSeq.length, 0);

  // Technique filter
  const semTools = Fa.filterFaTechniques('SEM', 'ALL');
  assert.ok(semTools.length >= 1 && semTools.length < 14);

  // MRB disposition & PDF generation
  const disp = Fa.computeFaDisposition({
    scenarioId: 'wirebond_lift',
    missionLevel: 'l1',
    affectedQty: 3,
    lotQty: 20,
    siblingDpa: 'anomalous',
    containment: 'flight',
    rootCauseCategory: 'supplier_lot'
  });
  assert.equal(disp.disposition, 'REJECT LOT & PURGE');
  assert.ok(disp.riskScore >= 80);
  assert.ok(disp.eightD.length >= 5);

  const md = Fa.buildFaDossierMarkdown({ ncrId: 'NCR-99' }, wbSc, ['wb_xray'], [], disp);
  assert.match(md, /NCR-99/);
  const pdfBytes = Fa.buildFaDossierPdfBytes({ ncrId: 'NCR-99' }, wbSc, ['wb_xray'], [], disp, PdfReport);
  assert.ok(pdfBytes instanceof Uint8Array && pdfBytes.length > 1500);
  assert.equal(String.fromCharCode(pdfBytes[0], pdfBytes[1], pdfBytes[2], pdfBytes[3]), '%PDF');
});

test('Precap3dData covers 4 commodities, 22 defects, procedural generation & disposition scoring in sw.js', () => {
  const P3d = require(path.join(filesDir, 'precap-3d-data.js'));
  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  ['precap-3d-sim.html', 'precap-3d-sim.css', 'precap-3d-data.js', 'precap-3d-engine.js'].forEach((a) => {
    assert.ok(swSrc.includes(a), `Missing ${a} from sw.js`);
  });

  assert.equal(P3d.COMMODITIES.length, 4);
  assert.equal(P3d.DEFECT_CATALOG.length, 53);
  assert.equal(P3d.COSMETIC_ANOMALIES.length, 8);
  assert.equal(P3d.EXCURSION_SCENARIOS.length, 12);
  const expectedBondCounts = { monolithic: 16, hybrid: 14, oscillator: 8, discrete: 7 };
  P3d.COMMODITIES.forEach((c) => {
    const specCtx = P3d.getCommoditySpecContext(c.id, 'space');
    assert.ok(specCtx && specCtx.perfSpec && specCtx.visualTm && specCtx.screeningAndQual);
    const list = P3d.getDefectsForCommodity(c.id);
    assert.ok(list.length >= 10, `Expected >=10 defects for ${c.id}, got ${list.length}`);
    assert.ok(P3d.getCommodityAnatomy(c.id).length >= 4, `Expected >=4 anatomy labels for ${c.id}`);
    assert.ok(P3d.getCommodityZones(c.id).length >= 4, `Expected >=4 focus zones for ${c.id}`);
    const pairs = P3d.getCommodityBondPairs(c.id);
    assert.equal(pairs.length, expectedBondCounts[c.id], `Bond pair count mismatch for ${c.id}`);
    const padSet = new Set();
    const postSet = new Set();
    pairs.forEach((p) => {
      assert.ok(Number.isFinite(p.pad.x) && Number.isFinite(p.post.x));
      padSet.add(`${p.pad.x},${p.pad.y}`);
      postSet.add(`${p.post.x},${p.post.y}`);
    });
    assert.equal(padSet.size, pairs.length, `Duplicate pad coords in ${c.id}`);
    assert.equal(postSet.size, pairs.length, `Duplicate post coords in ${c.id}`);
  });
  P3d.HYBRID_CONFIGS.forEach((hc) => {
    const hPairs = P3d.getCommodityBondPairs('hybrid', hc.id);
    const hPadSet = new Set(hPairs.map((p) => `${p.pad.x},${p.pad.y}`));
    const hPostSet = new Set(hPairs.map((p) => `${p.post.x},${p.post.y}`));
    assert.equal(hPadSet.size, hPairs.length, `Duplicate pad coords in hybrid/${hc.id}`);
    assert.equal(hPostSet.size, hPairs.length, `Duplicate post coords in hybrid/${hc.id}`);
  });

  // Verify every single defect has visualCue/icon and generates a valid 3D worldPos on its first applicable commodity
  P3d.DEFECT_CATALOG.forEach((d) => {
    assert.ok(d.visualCue && d.visualCue.length >= 10, `Missing visualCue on ${d.id}`);
    assert.ok(d.icon, `Missing icon on ${d.id}`);
    const unit = P3d.generateUnitInstance({
      commodityId: d.commodities[0],
      forceState: 'defective',
      forcedDefectId: d.id
    });
    assert.equal(unit.isPristine, false);
    assert.equal(unit.defects.length, 1);
    assert.equal(unit.defects[0].id, d.id);
    assert.ok(Number.isFinite(unit.defects[0].worldPos.x));
    assert.ok(Number.isFinite(unit.defects[0].worldPos.y));
    assert.ok(Number.isFinite(unit.defects[0].worldPos.z));
  });

  // Verify Pristine & Defective disposition scoring
  const pristineUnit = P3d.generateUnitInstance({ commodityId: 'oscillator', forceState: 'pristine' });
  assert.equal(pristineUnit.isPristine, true);
  assert.equal(P3d.evaluateDisposition(pristineUnit, { decision: 'pass' }).outcome, 'PERFECT_PASS');
  assert.equal(P3d.evaluateDisposition(pristineUnit, { decision: 'fail', selectedDefectIds: ['crystal_blank_chip'] }).outcome, 'FALSE_REJECT');

  const defUnit = P3d.generateUnitInstance({ commodityId: 'hybrid', forceState: 'defective', forcedDefectId: 'substrate_crack' });
  const wp = defUnit.defects[0].worldPos;
  const perfectRej = P3d.evaluateDisposition(defUnit, { decision: 'fail', selectedDefectIds: ['substrate_crack'], pins: [{ x: wp.x + 2, y: wp.y - 2, z: wp.z }] });
  assert.equal(perfectRej.outcome, 'PERFECT_REJECT');
  assert.equal(perfectRej.points, 300); // 250 + 50 pin bonus
  assert.equal(P3d.evaluateDisposition(defUnit, { decision: 'pass' }).outcome, 'FALSE_ACCEPT_ESCAPE');

  // Verify ranks, mentor hints, thorough scan bonus, and XP/sound persistence
  assert.ok(Array.isArray(P3d.INSPECTOR_RANKS) && P3d.INSPECTOR_RANKS.length >= 6);
  assert.equal(P3d.getInspectorRank(0).id, 'trainee');
  assert.equal(P3d.getInspectorRank(6000).id, 'chief');
  assert.equal(P3d.getMentorHint(pristineUnit).isPristineHint, true);
  assert.equal(P3d.getMentorHint(defUnit).isPristineHint, false);

  const scanRes = P3d.evaluateDisposition(pristineUnit, { decision: 'pass', thoroughScan: true });
  assert.equal(scanRes.scanBonus, 25);
  assert.equal(scanRes.points, 225);

  // Verify streak multiplier
  assert.equal(P3d.getStreakMultiplier(0).mult, 1.0);
  assert.equal(P3d.getStreakMultiplier(3).mult, 1.5);
  assert.equal(P3d.getStreakMultiplier(5).mult, 2.0);
  assert.equal(P3d.getStreakMultiplier(8).mult, 2.5);
  const streakRes = P3d.evaluateDisposition(pristineUnit, { decision: 'pass', streak: 5 });
  assert.equal(streakRes.streakMult, 2.0);

  // Verify 3-tier Subtlety & Procedural Visual Variability Profile
  assert.equal(P3d.SUBTLETY_TIERS.length, 3);
  assert.equal(P3d.getSubtletyTier('marginal').id, 'marginal');
  const vUnitA = P3d.generateUnitInstance({ commodityId: 'monolithic', subtlety: 'marginal' });
  const vUnitB = P3d.generateUnitInstance({ commodityId: 'monolithic', subtlety: 'training' });
  assert.equal(vUnitA.subtlety, 'marginal');
  assert.equal(vUnitA.visualProfile.bondVariations.length, 16);
  assert.ok(vUnitA.visualProfile.diePalette && vUnitA.visualProfile.ceramicStyle);
  assert.notEqual(vUnitA.visualProfile.bondVariations[0].ballOffX, vUnitB.visualProfile.bondVariations[0].ballOffX);
  assert.equal(streakRes.points, 400);

  // Verify leaderboard & XP/SFX persistence
  const mem = { _d: {}, getItem(k) { return this._d[k] || null; }, setItem(k, v) { this._d[k] = String(v); } };
  const st = P3d.createDefaultSimState();
  st.xp = 450;
  st.soundEnabled = false;
  st.leaderboard = P3d.recordSimScore([], { callsign: 'ACE', score: 1200, catchRate: 90 }).leaderboard;
  P3d.saveSimState(mem, st);
  const loadedSt = P3d.loadSimState(mem);
  assert.equal(loadedSt.leaderboard[0].callsign, 'ACE');
  assert.equal(loadedSt.xp, 450);
  assert.equal(loadedSt.soundEnabled, false);

  // Verify Cond A/B delta note, category analytics, weakest category, and Lot Traveler Markdown
  assert.match(P3d.getTierDeltaNote(defUnit.defects[0], 'space'), /Space/i);
  assert.match(P3d.getTierDeltaNote(defUnit.defects[0], 'mil'), /Mil/i);
  let cats = P3d.updateCategoryStats({}, defUnit, { isSuccess: false });
  cats = P3d.updateCategoryStats(cats, defUnit, { isSuccess: true });
  const weak = P3d.getWeakestCategory(cats);
  assert.ok(weak && weak.seen === 2 && weak.caught === 1 && weak.rate === 50);
  const md = P3d.buildLotTravelerMarkdown([{ serial: 'SN-1', commodity: 'Hybrid', isPristine: false, outcome: 'PERFECT_REJECT', points: 300, cited: ['substrate_crack'] }], { callsign: 'ACE', score: 300 });
  assert.match(md, /MIL-STD Pre-Cap Inspection Lot Traveler/);
  assert.match(md, /SN-1/);

  // Verify all 4 Hybrid configurations
  assert.equal(P3d.HYBRID_CONFIGS.length, 4);
  P3d.HYBRID_CONFIGS.forEach((cfg) => {
    assert.equal(P3d.getCommodityBondPairs('hybrid', cfg.id).length, 14);
    assert.ok(P3d.getCommodityAnatomy('hybrid', cfg.id).length >= 4);
    const hu = P3d.generateUnitInstance({ commodityId: 'hybrid', hybridConfigId: cfg.id, forceState: 'pristine' });
    assert.equal(hu.hybridConfigId, cfg.id);
    assert.equal(hu.hybridConfig.name, cfg.name);
  });

  // Verify Cosmetic Anomalies (#1), Excursion Stories (#7), and Scenario Hash (#10)
  assert.equal(P3d.COSMETIC_ANOMALIES.length, 8);
  const cosTrap = P3d.generateUnitInstance({ commodityId: 'monolithic', forceState: 'cosmetic_trap', forcedCosmeticId: 'benign_probe_marks' });
  assert.equal(cosTrap.isPristine, true);
  assert.equal(cosTrap.cosmeticAnomalies.length, 1);
  const cosPass = P3d.evaluateDisposition(cosTrap, { decision: 'pass' });
  assert.equal(cosPass.cosmeticBonus, 40);
  assert.equal(cosPass.points, 240);
  const cosFail = P3d.evaluateDisposition(cosTrap, { decision: 'fail', selectedDefectIds: ['metal_scratch'] });
  assert.match(cosFail.summary, /Benign Wafer Probe Marks/);

  assert.equal(P3d.EXCURSION_SCENARIOS.length, 12);
  const stUnit = P3d.generateStoryUnit('reflow_flux_contamination', 'space');
  assert.equal(stUnit.defects.length, 3);
  const stEval = P3d.evaluateDisposition(stUnit, {
    decision: 'fail',
    selectedDefectIds: ['dewetted_solder_fillet', 'solder_bridge_splash', 'seal_ring_contamination'],
    rootCauseId: 'reflow_flux'
  });
  assert.equal(stEval.rcaMatched, true);
  assert.equal(stEval.rcaBonus, 150);

  const hash = P3d.encodeScenarioHash({ commodityId: 'hybrid', hybridConfigId: 'power_dc_dc', tier: 'mil', defectIds: ['dewetted_solder_fillet', 'toroid_staking_crack'] });
  const dec = P3d.decodeScenarioHash(hash);
  assert.equal(dec.commodityId, 'hybrid');
  assert.equal(dec.hybridConfigId, 'power_dc_dc');
  assert.equal(dec.tier, 'mil');
  assert.deepEqual(dec.defectIds, ['dewetted_solder_fillet', 'toroid_staking_crack']);
});

test('FaDiagnostics models Curve Tracer I-V, C-SAM Phase Inversion, and 12 RGA Failure Scenarios in sw.js', () => {
  const FaDiag = require(path.join(filesDir, 'fa-diagnostics.js'));
  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  assert.ok(swSrc.includes('fa-diagnostics.js'), 'Missing fa-diagnostics.js from sw.js');

  assert.equal(FaDiag.CURVE_SIGNATURES.length, 8);
  assert.equal(FaDiag.sampleIvCurve('open_wirebond', 2.0).currentMa, 0);
  assert.ok(FaDiag.sampleIvCurve('dead_short_eos', 2.0).currentMa > 10);
  assert.ok(FaDiag.sampleIvCurve('healthy_esd', 2.0).currentMa < 0.05);

  assert.ok(FaDiag.CSAM_MATERIALS.length >= 10);
  assert.equal(FaDiag.CSAM_SCENARIOS.length, 8);
  assert.equal(FaDiag.CSAM_SCAN_MODES.length, 5);
  assert.equal(FaDiag.CSAM_CRITERIA_MATRIX.length, 7);

  const solidRef = FaDiag.computeAcousticReflection(7.2, 19.7);
  assert.equal(solidRef.phaseInverted, false);
  assert.ok(solidRef.r > 0.4);
  assert.ok(solidRef.transmittedIntensityPct > 70);
  const airRef = FaDiag.computeAcousticReflection(7.2, 0.0004);
  assert.equal(airRef.phaseInverted, true);
  assert.ok(airRef.r < -0.99);
  assert.ok(airRef.reflectedIntensityPct > 99);
  assert.ok(airRef.transmittedIntensityPct < 1);

  const res15 = FaDiag.computeTransducerResolution(15);
  const res100 = FaDiag.computeTransducerResolution(100);
  assert.ok(res15.maxPenetrationMm > res100.maxPenetrationMm);
  assert.ok(res100.axialResUm < res15.axialResUm);

  // MIL-STD-883 TM 2030 & JEDEC J-STD-020 / J-STD-035 criteria evaluator
  const healthyJedec = FaDiag.evaluateCsamCriteria({ specTier: 'jedec_pem', dieTopDelamPct: 0, dieAttachVoidPct: 5, maxSingleVoidPct: 3, leadfingerDelamPct: 0, paddleDelamPct: 0, hasBodyCrack: false, touchesWireBond: false });
  assert.equal(healthyJedec.verdict, 'PASS');
  const healthyMil = FaDiag.evaluateCsamCriteria({ specTier: 'mil_space', dieTopDelamPct: 0, dieAttachVoidPct: 5, maxSingleVoidPct: 3, leadfingerDelamPct: 0, paddleDelamPct: 0, hasBodyCrack: false, touchesWireBond: false });
  assert.equal(healthyMil.verdict, 'PASS');

  // 35% total die-attach void (12% single) -> WARNING in JEDEC, FAIL in MIL/Space
  const da35Jedec = FaDiag.evaluateCsamCriteria({ specTier: 'jedec_pem', dieTopDelamPct: 0, dieAttachVoidPct: 35, maxSingleVoidPct: 12, leadfingerDelamPct: 0, paddleDelamPct: 0, hasBodyCrack: false, touchesWireBond: false });
  assert.equal(da35Jedec.verdict, 'WARNING');
  const da35Mil = FaDiag.evaluateCsamCriteria({ specTier: 'mil_space', dieTopDelamPct: 0, dieAttachVoidPct: 35, maxSingleVoidPct: 12, leadfingerDelamPct: 0, paddleDelamPct: 0, hasBodyCrack: false, touchesWireBond: false });
  assert.equal(da35Mil.verdict, 'FAIL');

  // 40% leadfinger delam -> WARNING in JEDEC, FAIL in MIL/Space (>25%); 60% -> FAIL in both
  assert.equal(FaDiag.evaluateCsamCriteria({ specTier: 'jedec_pem', leadfingerDelamPct: 40 }).verdict, 'WARNING');
  assert.equal(FaDiag.evaluateCsamCriteria({ specTier: 'mil_space', leadfingerDelamPct: 40 }).verdict, 'FAIL');
  assert.equal(FaDiag.evaluateCsamCriteria({ specTier: 'jedec_pem', leadfingerDelamPct: 60 }).verdict, 'FAIL');

  // Active die-top >0% and body crack -> FAIL in both tiers
  assert.equal(FaDiag.evaluateCsamCriteria({ specTier: 'jedec_pem', dieTopDelamPct: 5 }).verdict, 'FAIL');
  assert.equal(FaDiag.evaluateCsamCriteria({ specTier: 'mil_space', dieTopDelamPct: 5 }).verdict, 'FAIL');
  assert.equal(FaDiag.evaluateCsamCriteria({ specTier: 'jedec_pem', hasBodyCrack: true }).verdict, 'FAIL');
  assert.equal(FaDiag.evaluateCsamCriteria({ specTier: 'mil_space', hasBodyCrack: true }).verdict, 'FAIL');

  assert.equal(FaDiag.RGA_FAILURE_SCENARIOS.length, 13);
  const cleanRes = FaDiag.evaluateRgaSample(FaDiag.RGA_FAILURE_SCENARIOS[0]);
  assert.equal(cleanRes.verdict, 'PASS');
  assert.ok(cleanRes.dewPointC < -15);

  FaDiag.RGA_FAILURE_SCENARIOS.slice(1).forEach((sc) => {
    const r = FaDiag.evaluateRgaSample(sc);
    assert.ok(r.verdict === 'FAIL' || r.verdict === 'WARNING', `Expected failure/warning for ${sc.id}`);
    assert.ok(r.diagnoses.length >= 1, `Expected diagnosis for ${sc.id}`);
    assert.ok(Number.isFinite(r.dewPointC));
  });

  const gaasRes = FaDiag.evaluateRgaSample(FaDiag.RGA_FAILURE_SCENARIOS.find((x) => x.id === 'gaas_h2_poisoning'));
  assert.match(gaasRes.diagnoses[0].cause, /Hydrogen Poisoning/i);
  const getRes = FaDiag.evaluateRgaSample(FaDiag.RGA_FAILURE_SCENARIOS.find((x) => x.id === 'getter_depleted_leak'));
  assert.match(getRes.diagnoses[0].cause, /Getter-Depleted/i);
  const fcRes = FaDiag.evaluateRgaSample(FaDiag.RGA_FAILURE_SCENARIOS.find((x) => x.id === 'fc40_gross_leak'));
  assert.match(fcRes.diagnoses[0].cause, /Gross Leak/i);
});

test('Wirebond3dData solves dynamic equilibrium vectors, MIL-STD apex hook, loop/step height & ball shear', () => {
  const Wb = require(path.join(filesDir, 'wirebond-3d-data.js'));
  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  assert.ok(swSrc.includes('wirebond-3d-lab.html'), 'Missing wirebond-3d-lab.html from sw.js');
  assert.ok(swSrc.includes('wirebond-3d-data.js'), 'Missing wirebond-3d-data.js from sw.js');
  assert.ok(swSrc.includes('wirebond-3d-engine.js'), 'Missing wirebond-3d-engine.js from sw.js');

  assert.equal(Wb.BOND_CONFIGS.length, 7);
  assert.equal(Wb.WIRE_DIAMETERS.length, 12);
  assert.equal(Wb.PROCESS_SCENARIOS.length, 8);
  assert.equal(Wb.SEM_FORENSIC_GUIDES.length, 8);

  Wb.PROCESS_SCENARIOS.forEach((sc) => {
    const g = Wb.getSemForensicGuide(sc.id);
    assert.equal(g.scenarioId, sc.id);
    assert.ok(g.semSetup.length > 10);
    assert.ok(g.padMorphology.length > 20);
    assert.ok(g.liftedUnderside.length > 10);
    assert.ok(g.edsSummary.length > 20);
    assert.ok(g.quantMetrics.length > 10);
    assert.ok(g.rootCauseFix.length > 20);
    assert.ok(g.edsPeaks.length >= 2);
  });
  assert.ok(Wb.getSemForensicGuide('contaminated_pad_lift').edsPeaks.some((p) => p.sym === 'F' && p.isContaminant));
  assert.ok(Wb.getSemForensicGuide('cu_halogen_corrosion').edsPeaks.some((p) => p.sym === 'Cl' && p.isContaminant));
  assert.match(Wb.getSemForensicGuide('kirkendall_voiding').edsSummary, /Br Lα/i);

  // Cu / PdCu higher UTS and Halogen corrosion scenario
  const cuWire = Wb.WIRE_DIAMETERS.find((w) => w.id === 'cu_10');
  const auWire = Wb.WIRE_DIAMETERS.find((w) => w.id === 'au_10');
  assert.ok(cuWire.utsGf > auWire.utsGf);
  assert.equal(Wb.solveWirePullVectors({ wireId: 'pdcu_10', scenarioId: 'cu_halogen_corrosion' }).verdict, 'REJECT_PROCESS_DEFECT');

  // Process Window Tuner (Cu cratering sensitivity & under-bonded lift)
  assert.equal(Wb.evaluateBonderProcessWindow({ bondForceGf: 32, usPowerMw: 65, stageTempC: 180, efoCurrentMa: 34 }, auWire).derivedScenarioId, 'healthy');
  assert.equal(Wb.evaluateBonderProcessWindow({ bondForceGf: 32, usPowerMw: 24, stageTempC: 180, efoCurrentMa: 34 }, auWire).derivedScenarioId, 'contaminated_pad_lift');
  assert.equal(Wb.evaluateBonderProcessWindow({ bondForceGf: 32, usPowerMw: 65, stageTempC: 180, efoCurrentMa: 58 }, auWire).derivedScenarioId, 'weak_haz_neck');
  assert.equal(Wb.evaluateBonderProcessWindow({ bondForceGf: 32, usPowerMw: 90, stageTempC: 180, efoCurrentMa: 34 }, auWire).craterRisk, false);
  assert.equal(Wb.evaluateBonderProcessWindow({ bondForceGf: 32, usPowerMw: 90, stageTempC: 180, efoCurrentMa: 34 }, cuWire).craterRisk, true);

  // Coffin-Manson Thermal-Cycling Heel Fatigue
  assert.equal(Wb.computeThermalFatigue({ thermalCycles: 0 }).heelRetentionFactor, 1.0);
  const fat1500 = Wb.computeThermalFatigue({ thermalCycles: 1500, spanUm: 2400, loopHeightUm: 180, diaMil: 5.0 });
  assert.ok(fat1500.heelRetentionFactor < 0.70, `Expected < 0.70 retention, got ${fat1500.heelRetentionFactor}`);
  const noFatPull = Wb.solveWirePullVectors({ configId: 'heavy_al_power', loopHeightUm: 180, thermalCycles: 0 });
  const hiFatPull = Wb.solveWirePullVectors({ configId: 'heavy_al_power', loopHeightUm: 180, thermalCycles: 1500 });
  assert.ok(hiFatPull.breakHookGf < noFatPull.breakHookGf);

  // Symmetric coplanar parabolic -> 50% MIL-STD default apex
  assert.equal(Wb.getMilSpecDefaultHookPct({ configId: 'al_wedge_wedge', profileId: 'parabolic', spanUm: 1500, loopHeightUm: 380, stepHeightUm: 0 }), 50);

  // Stepped tier -> apex shifts toward higher Bond 1 (< 50%)
  const steppedApex = Wb.getMilSpecDefaultHookPct({ configId: 'stepped_dual_tier', profileId: 'trapezoidal', spanUm: 1400, loopHeightUm: 280, stepHeightUm: 480 });
  assert.ok(steppedApex < 50, `Expected stepped apex < 50%, got ${steppedApex}`);

  // Static equilibrium check: F1*sin(t1) + F2*sin(t2) == F_hook*cos(phi), F1*cos(t1) - F2*cos(t2) == F_hook*sin(phi)
  const eqCheck = Wb.solveWirePullVectors({
    configId: 'au_ball_wedge',
    wireId: 'au_10',
    profileId: 'standard_kink',
    spanUm: 1250,
    loopHeightUm: 320,
    stepHeightUm: 220,
    hookPosPct: 38,
    pullAngleDeg: 10,
    scenarioId: 'healthy'
  });
  const t1 = (eqCheck.theta1Deg * Math.PI) / 180;
  const t2 = (eqCheck.theta2Deg * Math.PI) / 180;
  const phi = (eqCheck.pullAngleDeg * Math.PI) / 180;
  const sumY = eqCheck.k1 * Math.sin(t1) + eqCheck.k2 * Math.sin(t2);
  const sumX = eqCheck.k1 * Math.cos(t1) - eqCheck.k2 * Math.cos(t2);
  assert.ok(Math.abs(sumY - Math.cos(phi)) < 0.03, `Vertical equilibrium mismatch: ${sumY} vs ${Math.cos(phi)}`);
  assert.ok(Math.abs(sumX - Math.sin(phi)) < 0.03, `Horizontal equilibrium mismatch: ${sumX} vs ${Math.sin(phi)}`);

  // Low loop height increases geometric tension multiplier and reduces breakHookGf
  const lowLoop = Wb.solveWirePullVectors({ configId: 'al_wedge_wedge', wireId: 'al_125', profileId: 'parabolic', spanUm: 1500, loopHeightUm: 110, stepHeightUm: 0, hookPosPct: 50, scenarioId: 'healthy' });
  const tallLoop = Wb.solveWirePullVectors({ configId: 'al_wedge_wedge', wireId: 'al_125', profileId: 'parabolic', spanUm: 1500, loopHeightUm: 460, stepHeightUm: 0, hookPosPct: 50, scenarioId: 'healthy' });
  assert.ok(lowLoop.k1 > tallLoop.k1);
  assert.ok(lowLoop.breakHookGf < tallLoop.breakHookGf);

  // Hook near Bond 1 (20%) loads Leg 1 more than Leg 2; near Bond 2 (80%) loads Leg 2 more
  const near1 = Wb.solveWirePullVectors({ configId: 'al_wedge_wedge', wireId: 'al_125', profileId: 'parabolic', spanUm: 1500, loopHeightUm: 350, stepHeightUm: 0, hookPosPct: 20, scenarioId: 'healthy' });
  const near2 = Wb.solveWirePullVectors({ configId: 'al_wedge_wedge', wireId: 'al_125', profileId: 'parabolic', spanUm: 1500, loopHeightUm: 350, stepHeightUm: 0, hookPosPct: 80, scenarioId: 'healthy' });
  assert.ok(near1.k1 > near1.k2);
  assert.ok(near2.k2 > near2.k1);

  // Process defect check: contaminated_pad_lift -> Code 1 REJECT
  const liftRes = Wb.solveWirePullVectors({ configId: 'au_ball_wedge', wireId: 'au_10', scenarioId: 'contaminated_pad_lift' });
  assert.equal(liftRes.failureCode, 1);
  assert.equal(liftRes.isProcessDefect, true);
  assert.equal(liftRes.verdict, 'REJECT_PROCESS_DEFECT');

  // Ball Shear ram-height checks
  assert.equal(Wb.solveBallShear({ wireId: 'au_10', ballHeightUm: 20, ramHeightUm: 1.5, scenarioId: 'healthy' }).ramStatus, 'PAD_SCRAPE');
  assert.equal(Wb.solveBallShear({ wireId: 'au_10', ballHeightUm: 20, ramHeightUm: 12.0, scenarioId: 'healthy' }).ramStatus, 'TOOL_RIDE_OVER');
  const goodShear = Wb.solveBallShear({ wireId: 'au_10', ballHeightUm: 20, ramHeightUm: 5.0, scenarioId: 'healthy' });
  assert.equal(goodShear.verdict, 'PASS');
  assert.ok(goodShear.breakShearGf > goodShear.minShearGf);

  // 10-Wire Lot Simulation (deterministic vs seeded)
  const lot = Wb.runLotPullSimulation({ configId: 'au_ball_wedge', wireId: 'au_10', scenarioId: 'healthy' }, 10);
  assert.equal(lot.samples.length, 10);
  assert.ok(Number.isFinite(lot.cpk));
  assert.ok(lot.meanGf > lot.minPullLimitGf);
  const lotSeeded = Wb.runLotPullSimulation({ configId: 'au_ball_wedge', wireId: 'au_10', scenarioId: 'healthy' }, 10, 99123);
  assert.notEqual(lotSeeded.samples[0].breakHookGf, lot.samples[0].breakHookGf);

  // TM 2023 NDPT Screening
  const ndptOk = Wb.solveNdptScreen({ configId: 'au_ball_wedge', wireId: 'au_10', scenarioId: 'healthy' });
  assert.equal(ndptOk.proofLoadGf, 2.4);
  assert.equal(ndptOk.survived, true);
  assert.equal(ndptOk.verdict, 'PASS_INTACT');

  const ndptFail = Wb.solveNdptScreen({ configId: 'au_ball_wedge', wireId: 'au_10', spanUm: 2000, loopHeightUm: 80, stepHeightUm: 0, hookPosPct: 50, scenarioId: 'kirkendall_voiding' });
  assert.equal(ndptFail.survived, false);
  assert.equal(ndptFail.verdict, 'FAIL_SCREENED_OUT');

  // Lot Report Markdown & CSV
  const md = Wb.buildLotReportMarkdown(lot, eqCheck, goodShear);
  assert.match(md, /MIL-STD-883 TM 2011/);
  assert.match(md, /Cpk/);
  const csv = Wb.buildLotReportCsv(lot, eqCheck);
  assert.match(csv, /Wire,HookPct,BreakGf,MinLimitGf,FailureCode,ProcessDefect,Result/);
});

test('Xray3dData covers 7 commodities, 35 modes, Beer-Lambert attenuation & oblique tilt rules in sw.js', () => {
  const Xr = require(path.join(filesDir, 'xray-3d-data.js'));
  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  assert.ok(swSrc.includes('xray-3d-lab.html'), 'Missing xray-3d-lab.html from sw.js');
  assert.ok(swSrc.includes('xray-3d-data.js'), 'Missing xray-3d-data.js from sw.js');
  assert.ok(swSrc.includes('xray-3d-engine.js'), 'Missing xray-3d-engine.js from sw.js');

  assert.equal(Xr.XRAY_COMMODITIES.length, 10);
  let totalModes = 0;
  Xr.XRAY_COMMODITIES.forEach((c) => {
    assert.equal(c.modes.length, 5, `Expected 5 modes for ${c.id}`);
    assert.equal(c.modes[0].isHealthy, true);
    totalModes += c.modes.length;
  });
  assert.equal(totalModes, 50);

  // Beer-Lambert kV & material Z attenuation physics
  assert.ok(Xr.computeAttenuation('solder', 0.6, 150) > Xr.computeAttenuation('solder', 0.6, 60));
  assert.ok(Xr.computeAttenuation('gold', 0.5, 90) < Xr.computeAttenuation('emc', 0.5, 90));

  // Oblique tilt traps: BGA HiP & PCB PTH fill at 0 deg nadir vs 55 deg oblique
  const hipNadir = Xr.evaluateXrayInspection({ commodityId: 'bga', modeId: 'bga_head_in_pillow', kv: 105, tiltDeg: 0 });
  assert.equal(hipNadir.visibilityStatus, 'HIDDEN_NEED_OBLIQUE');
  const hipOblique = Xr.evaluateXrayInspection({ commodityId: 'bga', modeId: 'bga_head_in_pillow', kv: 105, tiltDeg: 55 });
  assert.equal(hipOblique.visibilityStatus, 'OPTIMAL');
  assert.equal(hipOblique.verdict, 'FAIL');

  const pthNadir = Xr.evaluateXrayInspection({ commodityId: 'pcb_pth', modeId: 'pcb_pth_insufficient_fill', kv: 95, tiltDeg: 0 });
  assert.equal(pthNadir.visibilityStatus, 'HIDDEN_NEED_OBLIQUE');

  const bgaOk = Xr.evaluateXrayInspection({ commodityId: 'bga', modeId: 'bga_healthy', kv: 105, tiltDeg: 0 });
  assert.equal(bgaOk.verdict, 'PASS');

  // Report Exporters (Markdown & CSV + Blind Audit masking + CSV injection safety)
  const md = Xr.buildXrayReportMarkdown(hipOblique, { ua: 120, contrast: 122, brightness: 0, palette: 'standard' });
  assert.match(md, /Real-Time X-Ray & CT Laminography Inspection Report/);
  assert.match(md, /Disposition Verdict:\*\* FAIL/);

  const csv = Xr.buildXrayReportCsv(hipOblique, { ua: 120, contrast: 122, brightness: 0, palette: '=INJECT' });
  assert.match(csv, /Commodity,Mode,RealismTier,GoverningSpec/);
  assert.match(csv, /'=INJECT/);

  // 4 Quantitative Radiographic Calculators
  const vPass = Xr.computeVoidMetrics(450, [100, 80], 'ipc_class3');
  assert.equal(vPass.verdict, 'PASS');
  const vFail = Xr.computeVoidMetrics(450, [240], 'mil_space');
  assert.equal(vFail.verdict, 'FAIL');

  const mag = Xr.computeGeometricMagnification(600, 45, 2.0, 127);
  assert.ok(mag.magnification > 13 && mag.penumbraUm > 20);

  const stack = Xr.computeStackTransmission([{ materialId: 'fr4', thicknessMm: 1.6 }, { materialId: 'solder', thicknessMm: 0.45 }], 105);
  assert.ok(stack.totalTrans > 0 && stack.totalTrans < 1 && stack.curve.length >= 6);

  const tidRaw = Xr.computeXrayTidDose(120, 120, 45, 180, 0);
  const tidFilt = Xr.computeXrayTidDose(120, 120, 45, 180, 0.5);
  assert.ok(tidRaw.totalDoseRad > tidFilt.totalDoseRad * 5);

  // Structured Tutorials, Spec Matrix & Artifacts Guide
  assert.equal(Xr.XRAY_TUTORIALS.length, 6);
  assert.ok(Xr.XRAY_SPEC_MATRIX.length >= 16);
  assert.equal(Xr.XRAY_ARTIFACTS_GUIDE.length, 8);

  // 3-Tier Defect Realism Engine & Borderline Space vs Class 3 Alert
  assert.equal(Xr.XRAY_REALISM_TIERS.length, 3);
  assert.equal(Xr.getRealismTier('expert').id, 'expert');
  const bgaObv = Xr.evaluateXrayInspection({ commodityId: 'bga', modeId: 'bga_macro_voiding', defectIntensity: 'obvious', specTier: 'ipc_class3' });
  const bgaExp = Xr.evaluateXrayInspection({ commodityId: 'bga', modeId: 'bga_macro_voiding', defectIntensity: 'expert', specTier: 'ipc_class3' });
  assert.ok(bgaObv.effVoidTotalPct > bgaExp.effVoidTotalPct);
  assert.match(bgaExp.borderlineAlert, /BORDERLINE SPACE vs\. CLASS 3/);
  assert.match(bgaExp.expertTip, /Emboss/);
});

test('PrecapFundamentalsData covers Perry specs, Levels I-V, squash/compound/wedge geometry, V1=V2*sin(theta), and 12 scenarios', () => {
  const Pf = require('../DLA MilSpec Finder_files/precap-fundamentals-data.js');

  assert.equal(Pf.PACKAGING_HIERARCHY.length, 5);
  assert.equal(Pf.PROCESS_FLOW_STAGES.length, 8);
  assert.equal(Pf.SCREENING_TABLE_CIX.length, 11);
  assert.equal(Pf.SPEC_COMPARISON_MATRIX.length, 7);
  assert.equal(Pf.INSPECTOR_SCENARIOS.length, 12);

  // Au Ball (TM 2017 §3.1.5.1)
  assert.equal(Pf.evaluateBondGeometry({ bondType: 'ball_2017', wireDiaMil: 1.0, measuredRatio: 1.8 }).status, 'reject');
  assert.equal(Pf.evaluateBondGeometry({ bondType: 'ball_2017', wireDiaMil: 1.0, measuredRatio: 2.6, wireExitOffsetPct: 10, disturbedPct: 10 }).status, 'accept');
  assert.equal(Pf.evaluateBondGeometry({ bondType: 'ball_2017', wireDiaMil: 1.0, measuredRatio: 5.1 }).status, 'reject');
  assert.equal(Pf.evaluateBondGeometry({ bondType: 'ball_2017', wireDiaMil: 1.0, measuredRatio: 2.6, wireExitOffsetPct: 60 }).status, 'reject');
  assert.equal(Pf.evaluateBondGeometry({ bondType: 'ball_2017', wireDiaMil: 1.0, measuredRatio: 2.6, disturbedPct: 55 }).status, 'reject');

  // Crescent & Compound
  assert.equal(Pf.evaluateBondGeometry({ bondType: 'crescent_2017', wireDiaMil: 1.0, measuredRatio: 2.2, axis: 'y' }).status, 'accept');
  assert.equal(Pf.evaluateBondGeometry({ bondType: 'crescent_2017', wireDiaMil: 1.0, measuredRatio: 2.2, axis: 'x' }).status, 'marginal');
  assert.equal(Pf.evaluateBondGeometry({ bondType: 'compound_2017', overlapPct: 85, isMonometallic: true }).status, 'accept');
  assert.equal(Pf.evaluateBondGeometry({ bondType: 'compound_2017', overlapPct: 70, isMonometallic: true }).status, 'reject');
  assert.equal(Pf.evaluateBondGeometry({ bondType: 'compound_2017', overlapPct: 90, isMonometallic: false }).status, 'reject');

  // Fine & Heavy Wedge + Probe Marks
  assert.equal(Pf.evaluateBondGeometry({ bondType: 'fine_wedge', wireDiaMil: 1.0, measuredRatio: 1.4, specMode: '2017' }).status, 'accept');
  assert.equal(Pf.evaluateBondGeometry({ bondType: 'fine_wedge', wireDiaMil: 1.0, measuredRatio: 2.4, specMode: '2017' }).status, 'reject');
  assert.equal(Pf.evaluateBondGeometry({ bondType: 'fine_wedge', wireDiaMil: 1.0, measuredRatio: 2.4, specMode: '2010_us' }).status, 'accept');
  assert.equal(Pf.evaluateBondGeometry({ bondType: 'heavy_wedge', wireDiaMil: 8.0, measuredRatio: 1.4 }).status, 'accept');
  assert.equal(Pf.evaluateBondGeometry({ bondType: 'heavy_wedge', wireDiaMil: 8.0, measuredRatio: 2.2 }).status, 'reject');
  assert.equal(Pf.evaluateBondGeometry({ bondType: 'probe_disturbed', disturbedPct: 30, specMode: '2010_probe' }).status, 'reject');

  // Flat-Loop Pull Force Calculator (V1 = V2 * sin(theta)) + TM 2011 Table I
  const pullAu10 = Pf.computeFlatLoopPull({ wireKey: 'au_10', condition: 'preseal', angleDeg: 30 });
  assert.equal(pullAu10.v2Gf, 3.0);
  assert.equal(pullAu10.sinTheta, 0.5);
  assert.equal(pullAu10.v1Gf, 1.5);

  const pullAl07Post = Pf.computeFlatLoopPull({ wireKey: 'al_07', condition: 'postseal', angleDeg: 90 });
  assert.equal(pullAl07Post.v2Gf, 1.0);
  assert.equal(pullAl07Post.v1Gf, 1.0);
});

test('Batch PSDA parses CSV stress rows, evaluates EEE-INST-002 / ECSS derating, and exports CSV/MD/PDF safely', () => {
  const PdfReport = require(path.join(filesDir, 'pdf-report.js'));
  const parsed = Tools.parsePsdaTable(Tools.SAMPLE_PSDA_CSV, Data.DERATING_RULES);
  assert.ok(parsed.length >= 6);
  assert.ok(parsed.every((item) => item.rule && item.rule.id));

  const l1Report = Tools.evaluateBatchPsda(Tools.SAMPLE_PSDA_CSV, Data.DERATING_RULES, 'l1');
  assert.equal(l1Report.rows.length, parsed.length);
  assert.equal(l1Report.summary.total, parsed.length);
  assert.ok(l1Report.summary.passCount >= 1);
  assert.ok(l1Report.summary.failCount >= 1);
  assert.ok(l1Report.summary.compliancePct >= 0 && l1Report.summary.compliancePct <= 100);

  const ecssReport = Tools.evaluateBatchPsda(Tools.SAMPLE_PSDA_CSV, Data.DERATING_RULES, 'ecss');
  assert.equal(ecssReport.rows.length, parsed.length);
  assert.match(ecssReport.missionLabel, /ECSS/);

  const formulaReport = Tools.evaluateBatchPsda('=C99,M3253505E2A105KRTB,mlcc,50V,20V,65', Data.DERATING_RULES, 'l1');
  const csv = Tools.buildPsdaCsv(formulaReport);
  assert.ok(csv.includes("'=C99"), 'CSV must neutralize leading = formula injection');

  const md = Tools.buildPsdaMarkdown(l1Report);
  assert.match(md, /Part Stress & Derating Analysis/);
  assert.match(md, /RefDes/);

  const pdfBytes = Tools.buildPsdaPdfBytes(l1Report, PdfReport);
  assert.ok(pdfBytes.length > 1500);
  assert.ok(Buffer.from(pdfBytes.slice(0, 8)).toString('ascii').startsWith('%PDF-1.'));
});

test('RadiationTracker extracts RHA codes, flags ELDRS/TID/SEE/DD risks, and exports CSV/MD/PDF', () => {
  const RadiationTracker = require(path.join(filesDir, 'radiation-tracker.js'));
  const PdfReport = require(path.join(filesDir, 'pdf-report.js'));

  const icRha = RadiationTracker.extractRhaFromPin('5962R0421501VXC');
  assert.equal(icRha.rhaCode, 'R');
  assert.equal(icRha.ratedTidKrad, 100);
  assert.equal(icRha.isPassive, false);

  const passiveRha = RadiationTracker.extractRhaFromPin('M55342H12T10E0T');
  assert.equal(passiveRha.rhaCode, 'IMMUNE');
  assert.equal(passiveRha.isPassive, true);

  const report = RadiationTracker.evaluateRadiationTracker(
    RadiationTracker.ORBIT_PRESETS.leo_sso,
    RadiationTracker.SAMPLE_RADIATION_BOM
  );
  assert.equal(report.summary.requiredTidKrad, 30);
  assert.ok(report.summary.eldrsActionCount >= 1);
  assert.ok(report.summary.passiveCount >= 1);

  const u102 = report.rows.find((r) => r.refDes === 'U102');
  assert.ok(u102);
  assert.equal(u102.eldrsFlag, 'fail');
  assert.match(u102.findings, /TM 1019/);

  const u104 = report.rows.find((r) => r.refDes === 'U104');
  assert.ok(u104);
  assert.equal(u104.tidStatus, 'fail');
  assert.equal(u104.seeFlag, 'fail');

  const iso1 = report.rows.find((r) => r.refDes === 'ISO1');
  assert.ok(iso1);
  assert.equal(iso1.ddFlag, 'review');

  const r104 = report.rows.find((r) => r.refDes === 'R104');
  assert.ok(r104);
  assert.equal(r104.overall, 'passive');

  const csv = RadiationTracker.buildRadiationCsv(report);
  assert.match(csv, /5962R0421501VXC/);
  const md = RadiationTracker.buildRadiationMarkdown(report);
  assert.match(md, /Radiation Hardness/);

  const pdfBytes = RadiationTracker.buildRadiationPdfBytes(report, PdfReport);
  assert.ok(pdfBytes.length > 1500);
  assert.ok(Buffer.from(pdfBytes.slice(0, 8)).toString('ascii').startsWith('%PDF-1.'));
});

test('UpscreeningBuilder covers all 17 MIL-PRF specs, computes DPA/RGA/CSAM deltas, and exports SCD/CSV/PDF', () => {
  const UpscreeningBuilder = require(path.join(filesDir, 'upscreening-builder.js'));
  const PdfReport = require(path.join(filesDir, 'pdf-report.js'));

  const specIds = Object.keys(UpscreeningBuilder.SPEC_META);
  assert.equal(specIds.length, 17);
  for (const id of specIds) {
    const meta = UpscreeningBuilder.SPEC_META[id];
    assert.ok(Data.ENGINEERING_CHEAT_SHEETS[meta.guideKey], `Missing cheat sheet for ${id} (${meta.guideKey})`);
  }

  const hermPlan = UpscreeningBuilder.buildUpscreeningPlan(
    'prf38535',
    Data.ENGINEERING_CHEAT_SHEETS.prf38535,
    Data.EEE_INST_002_OVERLAY.prf38535,
    { baseline: 'cots', target: 'nasa_l1', packageType: 'hermetic', lotSize: 50, includeRlat: true }
  );
  assert.ok(hermPlan.deltaCount > 0);
  assert.ok(hermPlan.dpaSamples > 0);
  assert.ok(hermPlan.rgaSamples > 0);
  assert.equal(hermPlan.recommendedOrderQty, 50 + hermPlan.totalDestructiveSamples);

  const pemPlan = UpscreeningBuilder.buildUpscreeningPlan(
    'prf38535',
    Data.ENGINEERING_CHEAT_SHEETS.prf38535,
    Data.EEE_INST_002_OVERLAY.prf38535,
    { baseline: 'cots', target: 'nasa_l1', packageType: 'pem', lotSize: 50, includeRlat: false }
  );
  assert.equal(pemPlan.rgaSamples, 0);
  assert.ok(pemPlan.allSteps.some((s) => /CSAM|2030/i.test(`${s.step} ${s.method} ${s.requirement}`)));

  const scdMd = UpscreeningBuilder.exportUpscreeningScdMarkdown(hermPlan);
  assert.match(scdMd, /SOURCE CONTROL DRAWING \/ SOW APPENDIX/);
  assert.match(scdMd, /Total Order Quantity/);

  const csv = UpscreeningBuilder.exportUpscreeningCsv(hermPlan);
  assert.match(csv, /Seq,Phase,Action/);

  const pdfBytes = UpscreeningBuilder.buildUpscreeningPdfBytes(hermPlan, PdfReport);
  assert.ok(pdfBytes.length > 1500);
  assert.ok(Buffer.from(pdfBytes.slice(0, 8)).toString('ascii').startsWith('%PDF-1.'));
});

test('upgraded tutorials (AS5553, MSL/Reflow, ESD) meet comprehensive schema & asset checks', () => {
  const repoRoot = path.resolve(__dirname, '..');
  const swText = fs.readFileSync(path.join(repoRoot, 'sw.js'), 'utf8');
  const targetIds = ['counterfeit-as5553', 'msl-reflow-soldering', 'esd-hbm-cdm'];

  for (const id of targetIds) {
    const mod = Data.TUTORIAL_PLAYBOOKS.find((m) => m.id === id);
    assert.ok(mod, `Expected tutorial module ${id}`);
    assert.ok(Array.isArray(mod.principles) && mod.principles.length >= 6, `${id} principles >= 6`);
    assert.equal(mod.keyNumbers.length, 4, `${id} keyNumbers === 4`);
    assert.ok(Array.isArray(mod.families) && mod.families.length >= 6, `${id} families >= 6`);
    assert.ok(Array.isArray(mod.visualGallery) && mod.visualGallery.length >= 3, `${id} visualGallery >= 3`);
    assert.ok(Array.isArray(mod.passFailPlates) && mod.passFailPlates.length >= 3, `${id} passFailPlates >= 3`);
    assert.equal(mod.comparisonCols.length, 5, `${id} comparisonCols === 5`);
    assert.ok(Array.isArray(mod.comparisonMatrix) && mod.comparisonMatrix.length >= 6, `${id} comparisonMatrix >= 6`);
    assert.equal(mod.inspectionCols.length, 5, `${id} inspectionCols === 5`);
    assert.ok(Array.isArray(mod.inspectionMatrix) && mod.inspectionMatrix.length >= 4, `${id} inspectionMatrix >= 4`);
    assert.equal(mod.caseStudiesCols.length, 4, `${id} caseStudiesCols === 4`);
    assert.ok(Array.isArray(mod.caseStudies) && mod.caseStudies.length >= 3, `${id} caseStudies >= 3`);
    assert.ok(Array.isArray(mod.decisionRows) && mod.decisionRows.length >= 4, `${id} decisionRows >= 4`);
    assert.ok(Array.isArray(mod.pitfalls) && mod.pitfalls.length >= 6, `${id} pitfalls >= 6`);

    const assetSrcs = [
      ...mod.visualGallery.map((v) => v.src),
      ...mod.passFailPlates.map((p) => p.src),
      ...mod.caseStudies.filter((c) => c.visual && c.visual.src).map((c) => c.visual.src)
    ];
    for (const src of assetSrcs) {
      assert.ok(src.startsWith('./assets/'), `${id} unexpected asset path: ${src}`);
      const rel = src.slice(2);
      const diskPath = path.join(repoRoot, rel);
      assert.ok(fs.existsSync(diskPath), `${id} missing asset on disk: ${diskPath}`);
      assert.ok(swText.includes(src) || swText.includes(`/${rel}`), `${id} asset missing from sw.js: ${src}`);
    }
  }

  const mslMod = Data.TUTORIAL_PLAYBOOKS.find((m) => m.id === 'msl-reflow-soldering');
  assert.equal(mslMod.hasMslCalc, true);
});

test('EsdSim and deepened esd-hbm-cdm tutorial module cover waveforms, vendor qual, TLP window, S20.20 audit & sw.js wiring', () => {
  const EsdSim = require(path.join(filesDir, 'esd-sim.js'));
  const htmlSrc = fs.readFileSync(path.join(__dirname, '..', 'DLA MilSpec Finder.html'), 'utf8');
  const finderSrc = fs.readFileSync(path.join(filesDir, 'finder.js'), 'utf8');
  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');

  assert.ok(EsdSim.ESD_PRESETS.length >= 6);
  assert.ok(!htmlSrc.includes('esd-sim.js'), 'esd-sim.js should be lazy-loaded');
  assert.ok(finderSrc.includes("'esd-sim.js'"), 'finder.js must register esd-sim.js');
  assert.ok(swSrc.includes('esd-sim.js'), 'sw.js must precache esd-sim.js');

  // HBM 2,000 V short vs 500 ohm load
  const hbmShort = EsdSim.computeWaveformSim({ model: 'hbm', voltageV: 2000, loadOhm: 0, scopeGhz: 4 });
  assert.ok(hbmShort.iPeakA >= 1.20 && hbmShort.iPeakA <= 1.48);
  assert.ok(hbmShort.tRiseNs >= 2.0 && hbmShort.tRiseNs <= 10.0);
  assert.ok(hbmShort.tWidthNs >= 130 && hbmShort.tWidthNs <= 170);
  assert.equal(hbmShort.compliant, true);

  const hbm500 = EsdSim.computeWaveformSim({ model: 'hbm', voltageV: 2000, loadOhm: 500, scopeGhz: 4 });
  assert.ok(hbm500.iPeakA < 1.15);
  assert.equal(hbm500.compliant, true);

  // CDM 500 V coins, scope bandwidth attenuation, and humidity chamber rule
  const cdmSmall = EsdSim.computeWaveformSim({ model: 'cdm', voltageV: 500, cdmModule: 'small_6p8', scopeGhz: 4, rhPct: 25 });
  assert.ok(cdmSmall.iPeakA >= 3.8 && cdmSmall.iPeakA <= 5.2);
  assert.equal(cdmSmall.compliant, true);

  const cdmLarge = EsdSim.computeWaveformSim({ model: 'cdm', voltageV: 500, cdmModule: 'large_55', scopeGhz: 4, rhPct: 25 });
  assert.ok(cdmLarge.iPeakA >= 15.3 && cdmLarge.iPeakA <= 20.7);
  assert.equal(cdmLarge.compliant, true);

  const cdm1Ghz = EsdSim.computeWaveformSim({ model: 'cdm', voltageV: 500, cdmModule: 'small_6p8', scopeGhz: 1, rhPct: 25 });
  assert.ok(cdm1Ghz.iPeakA < cdmSmall.iPeakA);
  assert.ok(cdm1Ghz.tRiseNs > cdmSmall.tRiseNs);
  assert.equal(cdm1Ghz.compliant, false);

  const cdmHumid = EsdSim.computeWaveformSim({ model: 'cdm', voltageV: 500, cdmModule: 'small_6p8', scopeGhz: 4, rhPct: 45 });
  assert.equal(cdmHumid.compliant, false);

  // IEC 61000-4-2 8,000 V contact
  const iec8k = EsdSim.computeWaveformSim({ model: 'iec', voltageV: 8000, scopeGhz: 4 });
  assert.ok(iec8k.iPeakA >= 25.5 && iec8k.iPeakA <= 34.5);
  assert.ok(iec8k.tRiseNs >= 0.6 && iec8k.tRiseNs <= 1.0);
  assert.ok(iec8k.i30nsA >= 14.5 && iec8k.i30nsA <= 17.5);
  assert.ok(iec8k.i60nsA >= 7.0 && iec8k.i60nsA <= 9.0);
  assert.ok(iec8k.energyUj > hbmShort.energyUj);

  // Vendor Qualification across presets & zap reduction
  const fpgaQual = EsdSim.runVendorQualification({
    presetId: 'fpga_ccga624', standard: 'js001_js002', hbmTargetV: 2000, cdmTargetV: 500, sampleMode: 'fresh'
  });
  assert.equal(fpgaQual.hbmClassification.js001Class, 'Class 2');
  assert.equal(fpgaQual.cdmClassification.js002Class, 'Class C1');
  assert.ok(fpgaQual.js001HbmZaps < fpgaQual.legacyTm3015Zaps);
  assert.equal(fpgaQual.hbmUnitsUsed, fpgaQual.hbmLadder.length * 3);
  assert.equal(fpgaQual.overallVerdict, 'FAIL_TARGET');

  const opampQual = EsdSim.runVendorQualification({
    presetId: 'opamp_cdfp16', standard: 'js001_js002', hbmTargetV: 250, cdmTargetV: 1000, sampleMode: 'fresh'
  });
  assert.equal(opampQual.hbmClassification.js001Class, 'Class 1A');
  assert.equal(opampQual.cdmClassification.js002Class, 'Class C3');
  assert.equal(opampQual.overallVerdict, 'QUALIFIED');

  // TLP Latch-Up & Gate Oxide Design Window
  const tlpPass = EsdSim.computeTlpWindow({ vddV: 3.3, vOxBdV: 9.5, vt1V: 5.8, vhV: 4.3, ronOhm: 0.45, iStressA: 8.0, it2A: 11.0 });
  assert.equal(tlpPass.verdict, 'PASS');
  const tlpLatch = EsdSim.computeTlpWindow({ vddV: 15.0, vOxBdV: 28.0, vt1V: 21.0, vhV: 12.0, ronOhm: 2.2, iStressA: 5.0, it2A: 8.5 });
  assert.equal(tlpLatch.verdict, 'LATCHUP_HAZARD');
  const tlpOx = EsdSim.computeTlpWindow({ vddV: 3.3, vOxBdV: 6.8, vt1V: 4.5, vhV: 4.0, ronOhm: 0.9, iStressA: 8.0, it2A: 11.0 });
  assert.equal(tlpOx.verdict, 'OXIDE_RUPTURE');

  // S20.20 EPA Audit
  const epaFail = EsdSim.computeEpaAudit({
    hbmClassV: 90, cdmClassV: 150, wristMohm: 1.5, matLogOhm: 7.5, ionizerOffsetV: 85, insulatorV: 5000, insulatorDistIn: 4, packaging: 'pink_poly', nozzleType: 'bare_metal', cPkgPf: 28
  });
  assert.equal(epaFail.overallPass, false);
  const epaPass = EsdSim.computeEpaAudit({
    hbmClassV: 90, cdmClassV: 150, wristMohm: 1.5, matLogOhm: 7.5, ionizerOffsetV: 15, insulatorV: 3000, insulatorDistIn: 14, packaging: 's541_shield', nozzleType: 'dissipative', cPkgPf: 28
  });
  assert.equal(epaPass.overallPass, true);

  assert.match(EsdSim.buildEsdReportMarkdown({ presetName: 'FPGA', simMode: 'waveform' }, hbmShort), /Compliance Status/);

  // Deepened Module 19 checks
  const mod19 = Data.TUTORIAL_PLAYBOOKS.find((m) => m.id === 'esd-hbm-cdm');
  assert.equal(mod19.hasEsdSim, true);
  assert.ok(mod19.principles.length >= 8);
  assert.ok(mod19.families.length >= 8);
  assert.ok(mod19.visualGallery.length >= 4);
  assert.ok(mod19.passFailPlates.length >= 4);
  assert.ok(mod19.comparisonMatrix.length >= 9);
  assert.ok(mod19.inspectionMatrix.length >= 7);
  assert.ok(mod19.caseStudies.length >= 4);
  assert.ok(mod19.decisionRows.length >= 7);
  assert.ok(mod19.pitfalls.length >= 9);
  [...mod19.visualGallery, ...mod19.passFailPlates].forEach((v) => {
    const rel = v.src.replace(/^\.\//, '');
    assert.ok(fs.existsSync(path.join(__dirname, '..', rel)), `Missing ESD asset ${rel}`);
    assert.ok(swSrc.includes(v.src), `Expected ${v.src} in sw.js`);
  });
});

test('Res55342Calc and deepened prf55342-deep-dive tutorial cover all 12 slash sheets, D55342/07, R_crit, WCCA, pulse & sw.js wiring', () => {
  const calcPath = path.join(filesDir, 'res55342-calc.js');
  const Res55342Calc = require(calcPath);
  const calcSrc = fs.readFileSync(calcPath, 'utf8');
  const htmlSrc = fs.readFileSync(path.join(__dirname, '..', 'DLA MilSpec Finder.html'), 'utf8');
  const finderSrc = fs.readFileSync(path.join(filesDir, 'finder.js'), 'utf8');
  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');

  // Security & lazy-loading contract
  assert.doesNotMatch(calcSrc, /\.\s*(?:innerHTML|outerHTML)\b|\binsertAdjacentHTML\s*\(/);
  assert.ok(!htmlSrc.includes('res55342-calc.js'), 'res55342-calc.js must be lazy-loaded');
  assert.ok(finderSrc.includes("'res55342-calc': ['res55342-calc.js']"), 'finder.js must register res55342-calc lazy bundle');
  assert.ok(swSrc.includes('./DLA%20MilSpec%20Finder_files/res55342-calc.js'), 'sw.js must precache ./DLA%20MilSpec%20Finder_files/res55342-calc.js');

  // All 12 QPL slash sheets & D55342/07 metric exception
  assert.equal(Res55342Calc.SLASH_SHEETS.length, 12);
  Res55342Calc.SLASH_SHEETS.forEach((s) => {
    if (s.slash === '07') assert.equal(s.prefix, 'D55342');
    else assert.equal(s.prefix, 'M55342');
  });

  // R_crit & dual power/voltage derating
  const vLimFail = Res55342Calc.computeDeratingAndRcrit({
    slash: '12', ohms: 1e6, appliedV: 45, padTempC: 70, tier: 'nasa_l1'
  });
  assert.equal(vLimFail.rCritOhms, 25000);
  assert.equal(vLimFail.regime, 'VOLTAGE_LIMITED');
  assert.equal(vLimFail.voltagePass, false);
  assert.equal(vLimFail.overallPass, false);
  assert.equal(vLimFail.seriesCountMin, 2);

  const pLimPass = Res55342Calc.computeDeratingAndRcrit({
    slash: '12', ohms: 1000, appliedV: 5, padTempC: 70, tier: 'nasa_l1'
  });
  assert.equal(pLimPass.regime, 'POWER_LIMITED');
  assert.equal(pLimPass.powerPass, true);
  assert.equal(pLimPass.voltagePass, true);
  assert.equal(pLimPass.overallPass, true);

  // PIN Builder & Audit (D55342/07, M55342/06, AuSn4 degold blocker, Space Level T blocker)
  const pin07E = Res55342Calc.buildAndAudit55342Pin({
    slash: '07', charCode: 'E', termCode: 'B', ohms: 9090, tolPct: 0.1, levelCode: 'R', missionTier: 'mil_er'
  });
  assert.equal(pin07E.pin, 'D55342E07B9B09R');
  assert.equal(pin07E.prefix, 'D55342');
  assert.equal(pin07E.compliant, true);

  const pin07T = Res55342Calc.buildAndAudit55342Pin({
    slash: '07', charCode: 'H', termCode: 'B', ohms: 10000, tolPct: 1, levelCode: 'T', missionTier: 'space_l1'
  });
  assert.equal(pin07T.pin, 'D55342H07B10E0T');
  assert.equal(pin07T.compliant, true);

  const pin06Ok = Res55342Calc.buildAndAudit55342Pin({
    slash: '06', charCode: 'H', termCode: 'B', ohms: 10000, tolPct: 1, levelCode: 'T', missionTier: 'space_l1'
  });
  assert.equal(pin06Ok.prefix, 'M55342');
  assert.equal(pin06Ok.compliant, true);

  const pin06AuSn = Res55342Calc.buildAndAudit55342Pin({
    slash: '06', charCode: 'H', termCode: 'G', ohms: 10000, tolPct: 1, levelCode: 'T', intendedMount: 'smt_snpb', missionTier: 'space_l1'
  });
  assert.equal(pin06AuSn.compliant, false);
  assert.ok(pin06AuSn.warnings.some((w) => w.msg.includes('AuSn₄')));

  const pin06LevelS = Res55342Calc.buildAndAudit55342Pin({
    slash: '06', charCode: 'H', termCode: 'B', ohms: 10000, tolPct: 1, levelCode: 'S', intendedMount: 'smt_snpb', missionTier: 'space_l1'
  });
  assert.equal(pin06LevelS.compliant, false);
  assert.ok(pin06LevelS.warnings.some((w) => w.msg.includes('Space Level T')));

  // EOL WCCA & RF parasitical impedance regimes
  const wccaThin = Res55342Calc.computeWccaAndRf({
    slash: '12', charCode: 'E', ohms: 10000, tolPct: 0.1, tMinC: -55, tMaxC: 125, appliedV: 15, lifeHr: 2000, freqMhz: 5000
  });
  const wccaThick = Res55342Calc.computeWccaAndRf({
    slash: '12', charCode: 'M', ohms: 10000, tolPct: 0.1, tMinC: -55, tMaxC: 125, appliedV: 15, lifeHr: 2000, freqMhz: 5000
  });
  assert.ok(wccaThin.wccaExtremePct < wccaThick.wccaExtremePct);
  assert.equal(wccaThin.rfRegime, 'CAPACITIVE');

  const rfInd = Res55342Calc.computeWccaAndRf({
    slash: '12', charCode: 'H', ohms: 10, tolPct: 0.1, freqMhz: 5000
  });
  assert.equal(rfInd.rfRegime, 'INDUCTIVE');

  // Pulse overload SOA & CTE fatigue risk
  const pulseK = Res55342Calc.computePulseAndCte({ slash: '12', charCode: 'K', pulsePowerW: 4, pulseDurationMs: 10, pulsePeakV: 40, pcbSubstrate: 'fr4' });
  const pulseH = Res55342Calc.computePulseAndCte({ slash: '12', charCode: 'H', pulsePowerW: 4, pulseDurationMs: 10, pulsePeakV: 40, pcbSubstrate: 'fr4' });
  assert.ok(pulseK.pAllowPulseW > pulseH.pAllowPulseW);

  const cte2512 = Res55342Calc.computePulseAndCte({ slash: '09', charCode: 'H', pcbSubstrate: 'fr4' });
  const cte0603 = Res55342Calc.computePulseAndCte({ slash: '12', charCode: 'H', pcbSubstrate: 'fr4' });
  assert.equal(cte2512.cteRisk, 'HIGH');
  assert.equal(cte0603.cteRisk, 'LOW');

  const mdReport = Res55342Calc.buildRes55342ReportMarkdown({ mode: 'rcrit' }, vLimFail);
  assert.match(mdReport, /MIL-PRF-55342/);
  assert.match(mdReport, /RM0603/);

  // Deepened Module 02 checks
  const mod02 = Data.TUTORIAL_PLAYBOOKS.find((m) => m.id === 'prf55342-deep-dive');
  assert.ok(mod02);
  assert.equal(mod02.hasRes55342Calc, true);
  assert.equal(mod02.keyNumbers.length, 4);
  assert.ok(mod02.principles.length >= 8);
  assert.equal(mod02.families.length, 6);
  assert.equal(mod02.visualGallery.length, 4);
  assert.equal(mod02.passFailPlates.length, 4);
  assert.equal(mod02.comparisonMatrix.length, 12);
  assert.ok(mod02.inspectionMatrix.length >= 7);
  assert.equal(mod02.caseStudies.length, 4);
  assert.ok(mod02.decisionRows.length >= 7);
  assert.ok(mod02.pitfalls.length >= 9);
  [...mod02.visualGallery, ...mod02.passFailPlates].forEach((v) => {
    const rel = v.src.replace(/^\.\//, '');
    assert.ok(fs.existsSync(path.join(__dirname, '..', rel)), `Missing MIL-PRF-55342 asset ${rel}`);
    assert.ok(swSrc.includes(v.src), `Expected ${v.src} in sw.js`);
  });
});

test('Csam3dData covers 7 commodities, 35 modes, acoustic phase inversion, TM 2030/J-STD-020 rules, dye penetrant & sw.js wiring', () => {
  const csDataPath = path.join(filesDir, 'csam-3d-data.js');
  const csEngPath = path.join(filesDir, 'csam-3d-engine.js');
  const Cs = require(csDataPath);
  const dataSrc = fs.readFileSync(csDataPath, 'utf8');
  const engSrc = fs.readFileSync(csEngPath, 'utf8');
  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');

  // Security & SW wiring
  assert.doesNotMatch(dataSrc, /\.\s*(?:innerHTML|outerHTML)\b|\binsertAdjacentHTML\s*\(/);
  assert.doesNotMatch(engSrc, /\.\s*(?:innerHTML|outerHTML)\b|\binsertAdjacentHTML\s*\(/);
  ['csam-3d-lab.html', 'csam-3d-lab.css', 'csam-3d-data.js', 'csam-3d-engine.js'].forEach((asset) => {
    assert.ok(swSrc.includes(asset), `Expected ${asset} in sw.js`);
  });

  // 7 commodities x 5 modes = 35 scenarios
  assert.equal(Cs.CSAM_COMMODITIES.length, 7);
  const totalModes = Cs.CSAM_COMMODITIES.reduce((acc, c) => acc + c.modes.length, 0);
  assert.equal(totalModes, 35);

  // Reflection & 180-degree phase inversion physics
  const emcAir = Cs.computeReflection('emc', 'air');
  assert.ok(emcAir.r < -0.99);
  assert.equal(emcAir.phaseInverted, true);
  assert.equal(emcAir.isAirLike, true);

  const emcSi = Cs.computeReflection('emc', 'silicon');
  assert.ok(emcSi.r > 0.45);
  assert.equal(emcSi.phaseInverted, false);

  const emcPi = Cs.computeReflection('emc', 'polyimide');
  assert.ok(emcPi.r < 0);
  assert.equal(emcPi.phaseInverted, true);
  assert.equal(emcPi.isAirLike, false);
  assert.equal(emcPi.isLowZWarning, true);

  const emcWater = Cs.computeReflection('emc', 'water');
  assert.ok(emcWater.r < 0 && Math.abs(emcWater.r) < 0.70);
  assert.equal(emcWater.isLowZWarning, true);

  // Transducer spot resolution vs attenuation scaling
  const tx150 = Cs.computeTransducerMetrics(150, 12.7, 6.35, 'silicon', 0.5);
  const tx15 = Cs.computeTransducerMetrics(15, 12.7, 6.35, 'silicon', 0.5);
  assert.ok(tx150.spotSizeUm < tx15.spotSizeUm);
  assert.ok(tx150.tofNs > 0 && tx150.attenDb > 0);

  // A-Scan waveform polarity synthesis
  const ascDefect = Cs.synthesizeAScanWaveform({ commodityId: 'qfp_soic', modeId: 'qfp_active_die_delam', scanSide: 'top', probeRegion: 'defect', freqMhz: 50, gateStartPct: 42, gateWidthPct: 14 });
  assert.equal(ascDefect.phaseInverted, true);
  assert.equal(ascDefect.samples.length, 240);

  const ascBonded = Cs.synthesizeAScanWaveform({ commodityId: 'qfp_soic', modeId: 'qfp_active_die_delam', scanSide: 'top', probeRegion: 'bonded', freqMhz: 50, gateStartPct: 42, gateWidthPct: 14 });
  assert.equal(ascBonded.phaseInverted, false);

  // MIL-STD-883 TM 2030 §3.7a/b/c criteria
  assert.equal(Cs.evaluateTm2030Criteria({ totalVoidPct: 20, singleVoidPct: 8, cornerVoidPct: 5, maxQuadrantVoidPct: 30 }).pass, true);
  assert.equal(Cs.evaluateTm2030Criteria({ totalVoidPct: 55, singleVoidPct: 8, cornerVoidPct: 5, maxQuadrantVoidPct: 30 }).pass, false);
  assert.equal(Cs.evaluateTm2030Criteria({ totalVoidPct: 20, singleVoidPct: 12, cornerVoidPct: 5, maxQuadrantVoidPct: 30 }).pass, false);
  assert.equal(Cs.evaluateTm2030Criteria({ totalVoidPct: 20, singleVoidPct: 8, cornerVoidPct: 12, maxQuadrantVoidPct: 30 }).pass, false);
  assert.equal(Cs.evaluateTm2030Criteria({ totalVoidPct: 30, singleVoidPct: 8, cornerVoidPct: 5, maxQuadrantVoidPct: 72 }).pass, false);

  // IPC/JEDEC J-STD-020F §6.2.1 criteria
  assert.equal(Cs.evaluateJstd020Criteria({ packageType: 'leadframe', activeDieDelamPct: 0, wireBondAreaChangePct: 5, fullLengthSurfaceBreaking: false }).pass, true);
  assert.equal(Cs.evaluateJstd020Criteria({ packageType: 'leadframe', activeDieDelamPct: 2, wireBondAreaChangePct: 0, fullLengthSurfaceBreaking: false }).pass, false);
  assert.equal(Cs.evaluateJstd020Criteria({ packageType: 'substrate', activeDieDelamPct: 0, wireBondAreaChangePct: 14, fullLengthSurfaceBreaking: false }).pass, false);
  assert.equal(Cs.evaluateJstd020Criteria({ packageType: 'leadframe', activeDieDelamPct: 0, wireBondAreaChangePct: 0, fullLengthSurfaceBreaking: true }).pass, false);

  // Dye Penetrant 2x2 Outcomes & Process Guardrails
  assert.equal(Cs.evaluateDyePenetrantPlan({ method: 'pem_vac_epoxy', csamPhaseInverted: true, surfaceBreaking: true, dyeObserved: true }).outcomeCode, 'CONFIRMED_SURFACE_BREAKING_REJECT');
  assert.equal(Cs.evaluateDyePenetrantPlan({ method: 'pem_vac_epoxy', csamPhaseInverted: true, surfaceBreaking: false, dyeObserved: false }).outcomeCode, 'CONFIRMED_INTERNAL_CLOSED_DELAM_REJECT');
  assert.equal(Cs.evaluateDyePenetrantPlan({ method: 'pem_vac_epoxy', csamPhaseInverted: false, surfaceBreaking: true, dyeObserved: true }).outcomeCode, 'WATER_FILLED_FALSE_ADHESION_REJECT');
  assert.equal(Cs.evaluateDyePenetrantPlan({ method: 'pem_vac_epoxy', csamPhaseInverted: false, surfaceBreaking: false, dyeObserved: false }).outcomeCode, 'CONFIRMED_BONDED_PASS');
  const bgaVacBoil = Cs.evaluateDyePenetrantPlan({ method: 'bga_dye_pull', csamPhaseInverted: true, surfaceBreaking: true, dyeObserved: true, vacuumInHg: 26 });
  assert.equal(bgaVacBoil.processValid, false);
  const unbakedPem = Cs.evaluateDyePenetrantPlan({ method: 'pem_vac_epoxy', csamPhaseInverted: true, surfaceBreaking: true, dyeObserved: false, bakedBeforeDye: false });
  assert.equal(unbakedPem.processValid, false);

  // Hyper-realistic physics helpers: Realism tiers, Snell refraction, Water ingress decay, RF spectrum & Golden/Rectified A-scan
  assert.ok(Array.isArray(Cs.CSAM_REALISM_TIERS) && Cs.CSAM_REALISM_TIERS.length === 3);
  assert.equal(Cs.getRealismTier('expert').id, 'expert');

  const snellSi = Cs.computeSnellFocusShift(1.5, 'silicon', 12.7, 6.35);
  assert.ok(snellSi.velocityRatio > 5.0 && snellSi.criticalAngleDeg < 12 && snellSi.aberrationRisk === 'HIGH_MODE_CONVERSION');

  const soakDecay = Cs.computeWaterIngressDecay(45, 2, 'emc');
  assert.ok(soakDecay.fillFraction > 0.8 && soakDecay.contrastDropDb > 1.5 && soakDecay.status === 'FALSE_ADHESION_MASKED');
  assert.equal(soakDecay.recommendedBakeHr, 24);

  const spec100 = Cs.computeRfSpectrum(100, 'emc', 1.2);
  assert.equal(spec100.bins.length, 48);
  assert.ok(spec100.rxCenterMhz < spec100.txCenterMhz && spec100.downshiftMhz > 10);

  const buriedSoaked = Cs.synthesizeAScanWaveform({
    commodityId: 'qfp_soic', modeId: 'qfp_die_surface', scanSide: 'top', probeRegion: 'defect', freqMhz: 50, gateStartPct: 42, gateWidthPct: 14, gainDb: 20, soakMinutes: 40
  });
  const surfaceSoaked = Cs.synthesizeAScanWaveform({
    commodityId: 'qfp_soic', modeId: 'qfp_leadframe_surface', scanSide: 'top', probeRegion: 'defect', freqMhz: 50, gateStartPct: 42, gateWidthPct: 14, gainDb: 20, soakMinutes: 40
  });
  assert.equal(buriedSoaked.goldenSamples.length, 240);
  assert.equal(buriedSoaked.rectifiedSamples.length, 240);
  assert.equal(buriedSoaked.waterDecay.fillFraction, 0);
  assert.ok(surfaceSoaked.waterDecay && surfaceSoaked.waterDecay.fillFraction > 0.5);

  // Multi-Depth VRM, Detection Modes, Focus/Defocus SAW, ROI Flood-Fill, Reflow Delta, BGA Dye & Polish Scrubber (#1, #2, #3)
  assert.equal(Cs.VRM_DEPTH_PLANES.length, 5);
  assert.equal(Cs.getVrmDepthPlane(30).id, 'wire_sweep');
  assert.equal(Cs.getVrmDepthPlane(84).id, 'backwall_bga');
  assert.equal(Cs.CSAM_DETECTION_MODES.length, 4);

  const fOpt = Cs.computeFocusDefocusMetrics(0, 50, 'emc');
  assert.equal(fOpt.status, 'OPTIMAL_WAIST');
  const fDef = Cs.computeFocusDefocusMetrics(0.8, 50, 'emc');
  assert.ok(fDef.psfBlurScale > 1.3 && fDef.ampFactor < 1.0 && fDef.status === 'DEFOCUSED_BLUR');
  const fSaw = Cs.computeFocusDefocusMetrics(0.6, 150, 'silicon');
  assert.equal(fSaw.status, 'SAW_FRINGE_REGIME');
  assert.ok(fSaw.sawFringeStrength > 0.15);

  const syntheticGrid = new Uint8Array(400);
  for (let gy = 0; gy < 4; gy += 1) {
    for (let gx = 0; gx < 4; gx += 1) syntheticGrid[gy * 20 + gx] = 1;
  }
  syntheticGrid[19 * 20 + 18] = 1;
  syntheticGrid[19 * 20 + 19] = 1;
  const roiStats = Cs.quantifyRoiVoidMetrics(syntheticGrid, 20, 20, false);
  assert.equal(roiStats.totalVoidPct, 4.5);
  assert.equal(roiStats.singleVoidPct, 4);
  assert.equal(roiStats.cornerVoidPct, 4);
  assert.equal(roiStats.clusterCount, 2);
  assert.deepEqual(roiStats.quadrants, [16, 0, 0, 2]);
  assert.equal(roiStats.tm2030.pass, true);

  const deltaPass = Cs.computeJstd020ReflowDelta(Cs.getModeById('qfp_soic', 'qfp_healthy'), 'jstd020_qual');
  const deltaFail = Cs.computeJstd020ReflowDelta(Cs.getModeById('qfp_soic', 'qfp_active_die_delam'), 'jstd020_qual');
  assert.equal(deltaPass.pass, true);
  assert.equal(deltaFail.pass, false);
  assert.ok(deltaFail.deltaGrowthPct > 10);

  assert.equal(Cs.BGA_DYE_FRACTURE_TYPES.length, 5);
  const defBgaGrid = Cs.createDefaultBgaDyeGrid();
  assert.equal(defBgaGrid.length, 25);
  const defBgaEval = Cs.evaluateBgaDyePullGrid(defBgaGrid);
  assert.equal(defBgaEval.pass, false);
  assert.ok(defBgaEval.craterCount >= 2 && defBgaEval.dyedBallsCount === 5);
  const cleanBgaGrid = defBgaGrid.map((b) => ({ ...b, fractureType: 3, dyePct: 0 }));
  assert.equal(Cs.evaluateBgaDyePullGrid(cleanBgaGrid).pass, true);

  assert.equal(Cs.getPolishPlaneStage(10).zoneId, 'outer_emc');
  assert.equal(Cs.getPolishPlaneStage(50).buriedVoidVisible, true);
  assert.equal(Cs.getPolishPlaneStage(92).overGroundWarning, true);

  // Slider Tooltips, Live Physics Impact Advisor & FA Case Study Presets
  const tipKeys = ['freqMhz', 'focusOffsetMm', 'gateStartPct', 'gateWidthPct', 'gainDb', 'scanlineY', 'soakMinutes', 'roiThreshPct', 'polishPlanePct', 'compareSplitPct'];
  assert.ok(Cs.CSAM_CONTROL_TOOLTIPS);
  tipKeys.forEach((k) => {
    const t = Cs.CSAM_CONTROL_TOOLTIPS[k];
    assert.ok(t && t.title && t.impact && Array.isArray(t.pros) && t.pros.length >= 2 && Array.isArray(t.cons) && t.cons.length >= 2);
  });
  const tip20 = Cs.getControlTooltip('freqMhz', { commodityId: 'qfp_soic', modeId: 'qfp_active_die_delam', freqMhz: 20 });
  const tip50 = Cs.getControlTooltip('freqMhz', { commodityId: 'qfp_soic', modeId: 'qfp_active_die_delam', freqMhz: 50 });
  const tip220 = Cs.getControlTooltip('freqMhz', { commodityId: 'qfp_soic', modeId: 'qfp_active_die_delam', freqMhz: 220 });
  assert.equal(tip20.liveStatus, 'caution');
  assert.equal(tip50.liveStatus, 'optimal');
  assert.equal(tip220.liveStatus, 'critical');
  assert.notEqual(tip20.liveSummary, tip220.liveSummary);
  assert.doesNotMatch(tip220.liveSummary, /\bundefined\b/i);

  assert.ok(Array.isArray(Cs.CSAM_LAB_PRESETS) && Cs.CSAM_LAB_PRESETS.length >= 7);
  Cs.CSAM_LAB_PRESETS.forEach((pr) => {
    const cm = Cs.getCommodityById(pr.commodityId);
    const md = Cs.getModeById(cm.id, pr.modeId);
    assert.equal(cm.id, pr.commodityId);
    assert.equal(md.id, pr.modeId);
  });

  // Markdown & CSV report sanitization
  const md = Cs.buildCsamReportMarkdown(null, { commodityId: 'qfp_soic', modeId: 'qfp_leadframe_surface', scanSide: 'top', freqMhz: 50, surfaceFollower: true });
  assert.match(md, /180° PHASE INVERSION/);
  assert.match(md, /Surface Follower/);
  const csv = Cs.buildCsamReportCsv(null, { commodityId: 'qfp_soic', modeId: 'qfp_leadframe_surface', scanSide: 'top', freqMhz: 50 });
  assert.match(csv, /Disposition/);
  assert.match(csv, /SnellFocusRatio/);
  assert.match(csv, /RxCenterFreq_MHz/);
  assert.match(csv, /DetectionMode/);
  assert.match(csv, /SurfaceFollower/);
  assert.match(csv, /VrmPlane/);
});

test('Lab3dCommon resolves all 7 Finder theme presets and exports shared toggle helpers', () => {
  const Lab3dCommon = require(path.join(filesDir, 'lab-3d-common.js'));
  assert.equal(Lab3dCommon.THEME_STORAGE_KEY, 'dla-milspec-theme-v1');
  assert.equal(Lab3dCommon.resolveLabTheme('light', true), 'light');
  assert.equal(Lab3dCommon.resolveLabTheme('parchment', true), 'light');
  assert.equal(Lab3dCommon.resolveLabTheme('dark', false), 'dark');
  assert.equal(Lab3dCommon.resolveLabTheme('orbital', false), 'dark');
  assert.equal(Lab3dCommon.resolveLabTheme('console', false), 'dark');
  assert.equal(Lab3dCommon.resolveLabTheme('contrast', false), 'dark');
  assert.equal(Lab3dCommon.resolveLabTheme('system', true), 'dark');
  assert.equal(Lab3dCommon.resolveLabTheme('system', false), 'light');
  assert.equal(Lab3dCommon.resolveLabTheme('unknown'), null);
  assert.equal(typeof Lab3dCommon.bindLabThemeToggle, 'function');
  assert.equal(typeof Lab3dCommon.bindLabSoundToggle, 'function');
});

test('Pre-Cap 3D geometry clearance audit across all 7 layouts (no wire crossings, off-die pads, or out-of-cavity posts)', () => {
  const P3d = require(path.join(filesDir, 'precap-3d-data.js'));
  const segCross = (a, b, c, d) => {
    const ccw = (p, q, r) => (r.y - p.y) * (q.x - p.x) > (q.y - p.y) * (r.x - p.x);
    return ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
  };
  const layouts = [
    ['monolithic', null, { hw: 112, hh: 112 }, [{ cx: 0, cy: 0, hw: 48, hh: 48 }]],
    ['hybrid', 'dual_asic_mcm', { hw: 130, hh: 106 }, [{ cx: -56, cy: -18, hw: 28, hh: 26 }, { cx: 52, cy: -18, hw: 29, hh: 26 }]],
    ['hybrid', 'power_dc_dc', { hw: 130, hh: 106 }, [{ cx: -66, cy: -24, hw: 28, hh: 26 }, { cx: 44, cy: -22, hw: 34, hh: 26 }]],
    ['hybrid', 'rf_microwave_ltcc', { hw: 130, hh: 106 }, [{ cx: -58, cy: 0, hw: 26, hh: 24 }, { cx: 54, cy: 0, hw: 26, hh: 24 }]],
    ['hybrid', 'quad_sensor_afe', { hw: 130, hh: 106 }, [{ cx: -72, cy: -48, hw: 20, hh: 18 }, { cx: 0, cy: -48, hw: 20, hh: 18 }, { cx: -72, cy: 46, hw: 20, hh: 18 }, { cx: 0, cy: 46, hw: 20, hh: 18 }]],
    ['oscillator', null, { hw: 118, hh: 92 }, [{ cx: -58, cy: 0, hw: 26, hh: 32 }]],
    ['discrete', null, { hw: 96, hh: 86 }, [{ cx: 0, cy: 2, hw: 52, hh: 42 }]]
  ];
  for (const [comm, hc, cav, dies] of layouts) {
    const pairs = P3d.getCommodityBondPairs(comm, hc);
    const label = hc ? `${comm}/${hc}` : comm;
    for (let i = 0; i < pairs.length; i++) {
      const p = pairs[i];
      assert.ok(dies.some(d => Math.abs(p.pad.x - d.cx) <= d.hw - 2 && Math.abs(p.pad.y - d.cy) <= d.hh - 2), `${label} pad #${p.idx} off die`);
      assert.ok(Math.abs(p.post.x) <= cav.hw - 2 && Math.abs(p.post.y) <= cav.hh - 2, `${label} post #${p.idx} outside cavity`);
      for (let j = i + 1; j < pairs.length; j++) {
        const q = pairs[j];
        assert.equal(segCross(p.pad, p.post, q.pad, q.post), false, `${label} wires #${p.idx} and #${q.idx} cross`);
        assert.ok(Math.hypot(p.post.x - q.post.x, p.post.y - q.post.y) >= 8, `${label} posts #${p.idx} and #${q.idx} too close`);
      }
    }
  }
});

test('CurrentDensity3dData physics, step coverage, Black Eq MTTF, adjacent-layer share & sw.js integration', () => {
  const Cd = require(path.join(filesDir, 'current-density-3d-data.js'));
  assert.equal(Cd.EXAMPLES.length, 5);
  assert.equal(Cd.STACK_LAYERS.length, 10);
  assert.equal(Cd.TUTORIALS.length, 5);
  const nom = Cd.computeMetrics({ metalId: 'al_si', currentMa: 28, widthUm: 4, thickUm: 0.9, stepCovPct: 100, voidPct: 0, tempC: 110, viaCount: 3 });
  const thin = Cd.computeMetrics({ metalId: 'al_si', currentMa: 28, widthUm: 4, thickUm: 0.9, stepCovPct: 30, voidPct: 20, tempC: 110, viaCount: 3 });
  assert.ok(thin.jPeakMA > nom.jNomMA * 3);
  assert.ok(thin.mttfEffHrs < nom.mttfEffHrs);
  assert.ok(thin.shareM2 < nom.shareM2);
  assert.ok(Math.abs((thin.shareM1 + thin.shareM2 + thin.shareM3) - 100) < 0.01);
  assert.equal(thin.overallStatus, 'REJECT');
  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  ['current-density-3d-lab.html', 'current-density-3d-solver.js', 'current-density-3d-worker.js', 'current-density-3d-data.js', 'current-density-3d-webgl.js', 'current-density-3d-engine.js'].forEach((a) => {
    assert.ok(swSrc.includes(a), `Missing ${a} from sw.js`);
  });
});

test('CurrentDensity3dSolver v3: connectivity, convergence, mesh refinement, KCL, Korhonen, regressions, MC, inverse & calibration', () => {
  const S = require(path.join(filesDir, 'current-density-3d-solver.js'));
  const D = require(path.join(filesDir, 'current-density-3d-data.js'));

  // 1. Connectivity across full step-coverage x angle range (with 40% void!)
  for (const cov of [1, 5, 10, 25, 50, 75, 100]) {
    for (const ang of [40, 55, 70, 82, 88]) {
      const r = S.solve2DElectroThermal({ nx: 48, ny: 20, stepCovPct: cov, stepAngleDeg: ang, voidSpanFrac: 0.4, jRmsMA: 0.8 });
      assert.equal(r.connected, true, `Disconnected at cov=${cov}%, ang=${ang}°`);
    }
  }

  // 2. Residual-tolerance convergence & area-averaged peak window <= raw max
  const pdeCoarse = S.solve2DElectroThermal({ nx: 32, ny: 16, stepCovPct: 36, stepAngleDeg: 78, voidSpanFrac: 0.2, jRmsMA: 1.0 });
  const pdeFine = S.solve2DElectroThermal({ nx: 64, ny: 24, stepCovPct: 36, stepAngleDeg: 78, voidSpanFrac: 0.2, jRmsMA: 1.0 });
  assert.equal(pdeFine.converged, true);
  assert.ok(pdeFine.vResidual <= 1e-4);
  assert.ok(pdeFine.tResidual <= 1e-3);
  assert.ok(pdeFine.jWindowAvgMA <= pdeFine.jRawMaxMA + 1e-9);
  assert.ok(pdeCoarse.jPeakMA > 0 && pdeFine.jPeakMA > 0 && Number.isFinite(pdeFine.jPeakMA));

  // 3. Zero-value fallback regression (currentMa = 0 stays 0)
  const zeroI = D.computeMetrics({ metalId: 'al_si', currentMa: 0, widthUm: 4, thickUm: 0.9, stepCovPct: 100, voidPct: 0, tempC: 100 });
  assert.equal(zeroI.jNomMA, 0);
  assert.equal(zeroI.jPeakMA, 0);

  // 4. Pulsed duty scaling regression (exact J_avg = D*J_pk, J_rms = sqrt(D)*J_pk)
  const wf = S.computeWaveform('pulsed', 25, 5000, 2.0);
  assert.ok(Math.abs(wf.jAvgMA - 0.5) < 1e-9);
  assert.ok(Math.abs(wf.jRmsMA - 1.0) < 1e-9);
  const wfAc = S.computeWaveform('ac', 50, 5000, 2.0);
  assert.equal(wfAc.jAvgMA, 0);

  // 5. No double-counting regression: bamboo grain mode multiplies MTTF by EXACTLY 2.4x
  const basePoly = D.computeMetrics({ metalId: 'al_si', currentMa: 28, widthUm: 4, thickUm: 0.9, lineLengthUm: 40, stepCovPct: 100, voidPct: 0, tempC: 110, grainMode: 'poly', skipPDE: true });
  const baseBam = D.computeMetrics({ metalId: 'al_si', currentMa: 28, widthUm: 4, thickUm: 0.9, lineLengthUm: 40, stepCovPct: 100, voidPct: 0, tempC: 110, grainMode: 'bamboo', skipPDE: true });
  assert.ok(Math.abs((baseBam.mttfEffHrs / basePoly.mttfEffHrs) - 2.4) < 0.01);

  // 6. Blech uses true line-average DC current density (strictly less than thinned corner peak)
  const thin = D.computeMetrics({ metalId: 'al_si', currentMa: 28, widthUm: 4, thickUm: 0.9, lineLengthUm: 40, stepCovPct: 30, voidPct: 20, tempC: 110 });
  assert.ok(thin.blech.jLineAvgMA < thin.jPeakMA);
  assert.ok(thin.network.kclErrPct < 1e-8);

  // 7. Separate verdicts + empirical tags
  ['step', 'j', 'thermal', 'em'].forEach((k) => {
    assert.ok(thin.verdicts[k] && thin.verdicts[k].source && Number.isFinite(thin.verdicts[k].marginPct));
  });
  assert.ok(Array.isArray(thin.empiricalTags) && thin.empiricalTags.length >= 3);

  // 8. 1D Korhonen time-dependent PDE
  const kor = S.solveKorhonen1D({ lineLengthUm: 60, tempC: 150, jAvgMA: 1.5, emAgePct: 80, targetHrs: 87600 });
  assert.equal(kor.profile.length, 24);
  assert.ok(kor.cathodeTensileMPa > 0 && kor.anodeCompMPa > 0);

  // 9. Per-sample physics Monte Carlo with Weibull/LN fits & 95% CIs
  const mc = S.runMonteCarlo({ samples: 120, seed: 42, stepCovPct: 36, covSigmaPct: 7.5, voidPct: 12, tempC: 110, widthUm: 4 },
    (ov) => D.computeMetrics(Object.assign({ metalId: 'al_si', currentMa: 28, widthUm: 4, thickUm: 0.9, lineLengthUm: 40, stepCovPct: 36, voidPct: 12, tempC: 110 }, ov)));
  assert.ok(mc.t50CiLoHrs <= mc.t50Hrs && mc.t50Hrs <= mc.t50CiHiHrs);
  assert.ok(mc.weibullBeta > 0 && Number.isFinite(mc.lnMu) && mc.lnSigma > 0);

  // 10. Inverse design & OLS Black calibration
  const inv = S.solveInverseDesign({ metalId: 'al_si', currentMa: 28, widthUm: 4, thickUm: 0.9, lineLengthUm: 40, stepCovPct: 36, voidPct: 12, tempC: 110 }, 87600, (ov) => D.computeMetrics(ov));
  assert.ok(inv.iMaxMa > 0 && inv.wMinUm > 0 && inv.viaMin >= 1 && inv.soa.length === 7);

  const cal = S.calibrateBlack([
    { tempC: 150, jMA: 1.0, mttfHrs: 12000 },
    { tempC: 175, jMA: 1.0, mttfHrs: 4200 },
    { tempC: 150, jMA: 2.0, mttfHrs: 3000 },
    { tempC: 200, jMA: 2.0, mttfHrs: 480 }
  ]);
  assert.equal(cal.ok, true);
  assert.ok(cal.rSquared > 0.99);

  // 11. Full-Die End-to-End Metallization Model
  assert.equal(D.THINNING_SITES.length, 6);
  const fdBase = D.computeFullDieModel({ metalId: 'al_si', currentMa: 28, stepCovPct: 30, voidPct: 10, tempC: 110, fullDieThinSite: 'none', skipPDE: true });
  const fdNeck = D.computeFullDieModel({ metalId: 'al_si', currentMa: 28, stepCovPct: 30, voidPct: 10, tempC: 110, fullDieThinSite: 'pad_neck', skipPDE: true });
  const fdLogic = D.computeFullDieModel({ metalId: 'al_si', currentMa: 28, stepCovPct: 30, voidPct: 10, tempC: 110, fullDieThinSite: 'logic_m2', skipPDE: true });
  assert.equal(fdBase.stages.length, 8);
  assert.ok(fdNeck.totalIrDropMv > fdBase.totalIrDropMv);
  assert.equal(fdNeck.worstStage.id, 'pad_neck');
  const baseLogicI = fdBase.stages.find((s) => s.id === 'logic_m2').iMa;
  const thinLogicI = fdLogic.stages.find((s) => s.id === 'logic_m2').iMa;
  assert.ok(thinLogicI < baseLogicI, 'Thinning Logic M2 should shift parallel current away from Logic branch');
});


