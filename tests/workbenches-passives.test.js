'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const { filesDir, Tools, Utils, Data, loadBrowserScript, sampleIndex } = require('./helpers/eng-tools-fixture');

test('PrecapInspector covers 12 stages, 120 singular criteria across MIL-STD-883/750/38534, and exports', () => {
  const Precap = require(path.join(filesDir, 'precap-inspector.js'));
  assert.equal(Precap.PRECAP_PROFILES.length, 6);
  assert.equal(Precap.PRECAP_STAGES.length, 12);
  assert.equal(Precap.PRECAP_CRITERIA.length, 120);
  assert.equal(Precap.PRECAP_RULEBOOK.length, 3);

  const wire = Precap.computeWireThresholds(1.0);
  assert.equal(wire.wireUm, 25.4);
  assert.match(wire.ballCondA, /2\.00 mil.*5\.00 mil/);

  const condA = Precap.getCriteriaForProfile('2010A', 'all', 'all', '', {});
  assert.ok(condA.length >= 45);
  const hybridK = Precap.getCriteriaForProfile('2017K', 'all', 'all', '', {});
  assert.ok(hybridK.some((c) => c.id === 'PC-36') && hybridK.some((c) => c.id === 'PC-106') && hybridK.some((c) => c.id === 'PC-120'));
  const epoxyOnly = Precap.getCriteriaForProfile('2017K', 'all', 'all', '', {}, 'epoxy');
  assert.ok(epoxyOnly.some((c) => c.id === 'PC-106') && epoxyOnly.some((c) => c.id === 'PC-107'));
  assert.match(Precap.getPhotoForCriterion(hybridK[0]).src, /precap_.*\.jpg$/);
  const discrete = Precap.getCriteriaForProfile('750', 'all', 'all', '', {});
  assert.ok(discrete.some((c) => c.id === 'PC-96') && discrete.some((c) => c.id === 'PC-102'));

  const disp = { 'PC-01': 'pass', 'PC-04': 'fail' };
  const summary = Precap.computeChecklistSummary('2010A', disp);
  assert.equal(summary.counts.pass, 1);
  assert.equal(summary.counts.fail, 1);
  assert.equal(summary.lotStatus, 'REJECT / HOLD');

  const md = Precap.exportPrecapReportMarkdown('2010A', disp, { 'PC-04': 'Scratch >25%' }, { lotId: 'L-100', inspector: 'QC-1' });
  assert.match(md, /Pre-Cap Internal Visual Inspection Report/);
  assert.match(md, /REJECT \/ HOLD/);
  assert.match(md, /Scratch >25%/);

  const csv = Precap.exportPrecapCsv('2010A', disp, { 'PC-04': '=SUM(1,2)' });
  assert.match(csv, /"'=SUM\(1,2\)"/);
});

test('PrecapInspector maps all 120 criteria 1:1 to unique .jpg plates on disk and in sw.js', () => {
  const fs = require('node:fs');
  const Precap = require(path.join(filesDir, 'precap-inspector.js'));
  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  const seen = new Set();

  for (const c of Precap.PRECAP_CRITERIA) {
    const meta = Precap.getPhotoForCriterion(c);
    assert.equal(meta.usePhoto, true, `Expected usePhoto=true for ${c.id}`);
    const fname = path.basename(meta.src);
    assert.match(fname, /^precap_.*\.jpg$/, `Expected .jpg plate for ${c.id}, got ${fname}`);
    assert.ok(!seen.has(fname), `Duplicate plate ${fname} used for ${c.id}`);
    seen.add(fname);

    const diskPath = path.join(filesDir, 'precap-images', fname);
    assert.ok(fs.existsSync(diskPath), `Missing plate on disk: ${diskPath}`);
    assert.ok(swSrc.includes(fname), `Plate missing from sw.js ASSETS: ${fname}`);
  }

  assert.equal(seen.size, Precap.PRECAP_CRITERIA.length);
});

test('CapDatasheet overlays KEMET, AVX, and Vishay across 32535, 55681, and 55365 with PIN decoding & disparity metrics', () => {
  const Cap = require(path.join(filesDir, 'cap-datasheet.js'));
  assert.equal(Cap.CAP_CASE_COLUMNS.length, 16);
  assert.ok(Cap.CAP_VALUES_PF.length >= 45);

  // Disparity check: 32535 BME X7R at 50V vs 55681 PME BX in 0805 (470 nF vs 18 nF = 26.1x)
  const disp = Cap.computeDensityComparison(50, 'X7R');
  const row0805 = disp.find((r) => r.caseId === '0805');
  assert.ok(row0805.ratio32535vs55681 >= 25, `Expected >=25x BME gain in 0805, got ${row0805.ratio32535vs55681}`);

  // Filtering out 55365 excludes Ta CWR entries
  const withTa = Cap.getCellAvailability('CWR-E', 20, 10000000, { specs: { '32535': true, '55681': true, '55365': true } });
  const withoutTa = Cap.getCellAvailability('CWR-E', 20, 10000000, { specs: { '32535': true, '55681': true, '55365': false } });
  assert.ok(withTa.some((a) => a.specId === '55365'));
  assert.ok(!withoutTa.some((a) => a.specId === '55365'));

  // All 9 CWR29 case sizes A-X present with KEMET T429 & AVX TAZ QPL (and Vishay non-QPL on /11)
  const cwrSamples = [
    ['CWR-A', 10, 1000000], ['CWR-B', 15, 2200000], ['CWR-C', 10, 4700000],
    ['CWR-D', 15, 10000000], ['CWR-E', 20, 10000000], ['CWR-F', 15, 33000000],
    ['CWR-G', 25, 22000000], ['CWR-H', 15, 100000000], ['CWR-X', 35, 15000000]
  ];
  cwrSamples.forEach(([cid, v, pf]) => {
    const xr = Object.fromEntries(Cap.getVendorCrossRefs({ specId: '55365', caseId: cid, dielectric: 'TA', voltage: v, pf }).map((x) => [x.vendorId, x]));
    assert.equal(xr.kemet.qualified, true, `${cid} @ ${v}V should be KEMET QPL`);
    assert.equal(xr.avx.qualified, true, `${cid} @ ${v}V should be AVX QPL`);
    assert.equal(xr.vishay.qualified, false, `${cid} CWR29 /11 should NOT list Vishay QPL`);
  });

  // Case X extended AVX rating check (25V 47uF AVX-only vs KEMET 33uF max)
  const cwrX47u25 = Object.fromEntries(Cap.getVendorCrossRefs({ specId: '55365', caseId: 'CWR-X', dielectric: 'TA', voltage: 25, pf: 47000000 }).map((x) => [x.vendorId, x]));
  assert.equal(cwrX47u25.avx.qualified, true);
  assert.equal(cwrX47u25.kemet.qualified, false);
  const cwrXPin = Cap.buildMilSpecPin({ specId: '55365', caseId: 'CWR-X', cwrStyle: 'CWR29', voltage: 35, pf: 15000000, termination: 'H', level: 'C', surge: 'B' });
  assert.equal(cwrXPin.pin, 'CWR29MH156KCXB');
  const decCwrX = Tools.decodePartOrStandardNumber(cwrXPin.pin, []);
  assert.equal(decCwrX.governingSpec, 'MIL-PRF-55365');
  assert.match(decCwrX.segments[6].meaning, /Case X/);

  const qCwrX = Cap.parseCapSearchQuery('CWR29 Case X 15uF');
  assert.deepEqual(qCwrX.cases, ['CWR-X']);
  assert.deepEqual(qCwrX.capTargetsPf, [15000000]);

  // NASA S-311-P-829 Rev K Presidio (typical case sizes only: 0402, 0603, 0805, 1206, 1812)
  assert.equal(Cap.CAP_CASE_COLUMNS.length, 16);
  const s311Checks = [
    ['0402', 'X', 10, 100000, true], ['0402', 'X', 10, 220000, false],
    ['0402', 'N', 25, 120, true], ['0402', 'N', 25, 150, false],
    ['0603', 'X', 10, 220000, true], ['0603', 'X', 16, 100000, true], ['0603', 'X', 50, 22000, true],
    ['0603', 'N', 25, 680, true],
    ['0805', 'X', 10, 1000000, true], ['0805', 'X', 50, 100000, true], ['0805', 'X', 100, 22000, true],
    ['0805', 'N', 25, 2700, true],
    ['1206', 'X', 10, 1800000, true], ['1206', 'X', 16, 390000, true], ['1206', 'X', 50, 220000, true], ['1206', 'X', 100, 100000, true],
    ['1206', 'N', 25, 6800, true],
    ['1812', 'X', 10, 4700000, true], ['1812', 'X', 16, 1000000, false], ['1812', 'N', 25, 10000, false],
    ['1210', 'X', 10, 1000000, false], ['2220', 'X', 10, 1000000, false]
  ];
  s311Checks.forEach(([cid, diel, v, pf, expectOk]) => {
    const xr = Object.fromEntries(Cap.getVendorCrossRefs({ specId: 'S311P829', caseId: cid, dielectric: diel, voltage: v, pf }).map((x) => [x.vendorId, x]));
    assert.equal(xr.presidio.qualified, expectOk, `S311P829 ${cid} ${diel} ${v}V ${pf}pF expected ${expectOk}`);
  });

  const pinS311 = Cap.buildMilSpecPin({ specId: 'S311P829', caseId: '0805', dielectric: 'X', voltage: 10, pf: 1000000, tolerance: 'K', termination: 'N', level: '1' });
  assert.equal(pinS311.pin, 'G311P829AEX105K5N1');
  const decS311 = Tools.decodePartOrStandardNumber(pinS311.pin, []);
  assert.equal(decS311.governingSpec, 'NASA S-311-P-829');
  assert.equal(decS311.packageModelId, 'mlcc0805');

  const qPresidio = Cap.parseCapSearchQuery('Presidio 1812 4.7uF');
  assert.deepEqual(qPresidio.vendors, ['presidio']);
  assert.deepEqual(qPresidio.cases, ['1812']);
  assert.deepEqual(qPresidio.capTargetsPf, [4700000]);

  const bySizeOrder = Cap.getOrderedCaseColumns('bySize');
  assert.deepEqual(
    bySizeOrder.map((c) => c.id),
    ['0402', '0603', '0805', 'CWR-A', 'CWR-B', '1206', 'CWR-C', 'CWR-D', 'CWR-E', '1210', 'CWR-F', '1812', 'CWR-G', 'CWR-H', '2220', 'CWR-X']
  );
  for (let idx = 1; idx < bySizeOrder.length; idx += 1) {
    assert.ok(bySizeOrder[idx].volMm3 >= bySizeOrder[idx - 1].volMm3, 'Case volumes must be non-decreasing');
  }
  const groupedOrder = Cap.getOrderedCaseColumns('grouped');
  assert.deepEqual(
    groupedOrder.map((c) => c.id),
    ['0402', '0603', '0805', '1206', '1210', '1812', '2220', 'CWR-A', 'CWR-B', 'CWR-C', 'CWR-D', 'CWR-E', 'CWR-F', 'CWR-G', 'CWR-H', 'CWR-X']
  );

  // PIN generation & round-trip decoding for 32535 (official R flex term + 1R5 <10 pF), 55681, and 55365
  const pin32535 = Cap.buildMilSpecPin({ specId: '32535', caseId: '0805', dielectric: 'E2', voltage: 50, pf: 470000, tolerance: 'K', termination: 'R', level: 'T' });
  assert.equal(pin32535.pin, 'M3253504E2A474KRTB');
  const dec32535 = Tools.decodePartOrStandardNumber(pin32535.pin, []);
  assert.equal(dec32535.governingSpec, 'MIL-PRF-32535');
  assert.equal(dec32535.packageModelId, 'mlcc0805');
  assert.match(dec32535.segments[6].meaning, /Flexible termination/i);

  const pinC0gLow = Cap.buildMilSpecPin({ specId: '32535', caseId: '0603', dielectric: 'E1', voltage: 100, pf: 1.5, tolerance: 'C', termination: 'R', level: 'T' });
  assert.equal(pinC0gLow.pin, 'M3253503E1B1R5CRTB');
  assert.equal(Tools.decodePartOrStandardNumber(pinC0gLow.pin, []).segments[4].meaning, '1.5 pF');

  const pin55681 = Cap.buildMilSpecPin({ specId: '55681', caseId: '0805', dielectric: 'BX', voltage: 50, pf: 10000, tolerance: 'K', termination: 'Z', level: 'S' });
  assert.equal(pin55681.pin, 'CDR31BX103AKZS');
  assert.equal(Tools.decodePartOrStandardNumber(pin55681.pin, []).governingSpec, 'MIL-PRF-55681');

  const pin55365 = Cap.buildMilSpecPin({ specId: '55365', caseId: '1812', cwrStyle: 'CWR29', voltage: 25, pf: 10000000, tolerance: 'K', termination: 'H', level: 'C', surge: 'B' });
  assert.equal(pin55365.pin, 'CWR29KH106KCCB');
  const dec55365 = Tools.decodePartOrStandardNumber(pin55365.pin, []);
  assert.equal(dec55365.governingSpec, 'MIL-PRF-55365');
  assert.equal(dec55365.packageModelId, 'cwr_c');

  // Official PDF cross-refs:
  // 1) AVX leads 2220 25V & 16V 22 uF X7R (KEMET max 3.9/4.7 uF, Vishay non-QPL on 32535)
  const avx22u25 = Object.fromEntries(Cap.getVendorCrossRefs({ specId: '32535', caseId: '2220', dielectric: 'E2', voltage: 25, pf: 22000000 }).map((x) => [x.vendorId, x]));
  assert.equal(avx22u25.avx.qualified, true);
  assert.equal(avx22u25.kemet.qualified, false);
  assert.equal(avx22u25.vishay.qualified, false);

  // 2) KEMET leads 2220 4V 10 uF X7R & 2220 200V 27 nF C0G
  const kem10u4 = Object.fromEntries(Cap.getVendorCrossRefs({ specId: '32535', caseId: '2220', dielectric: 'E2', voltage: 4, pf: 10000000 }).map((x) => [x.vendorId, x]));
  assert.equal(kem10u4.kemet.qualified, true);
  assert.equal(kem10u4.avx.qualified, false);
  const kem200vC0g = Object.fromEntries(Cap.getVendorCrossRefs({ specId: '32535', caseId: '2220', dielectric: 'E1', voltage: 200, pf: 27000 }).map((x) => [x.vendorId, x]));
  assert.equal(kem200vC0g.kemet.qualified, true);
  assert.equal(kem200vC0g.avx.qualified, false);

  // 3) Dual-source 1206 50V 330 nF E2 = KEMET + AVX only (Vishay not QPL on 32535)
  const dual330n = Object.fromEntries(Cap.getVendorCrossRefs({ specId: '32535', caseId: '1206', dielectric: 'E2', voltage: 50, pf: 330000 }).map((x) => [x.vendorId, x]));
  assert.equal(dual330n.kemet.qualified, true);
  assert.equal(dual330n.avx.qualified, true);
  assert.equal(dual330n.vishay.qualified, false);

  // 4) AVX 0402 50V 8.2 nF omitted gap check
  const avxGap = Object.fromEntries(Cap.getVendorCrossRefs({ specId: '32535', caseId: '0402', dielectric: 'E2', voltage: 50, pf: 8200 }).map((x) => [x.vendorId, x]));
  assert.equal(avxGap.avx.qualified, false);

  // 5) 55681 exact ceilings: CDR31 BP max 680 pF, CDR35 BX 100V max 100 nF (50V = 470 nF)
  assert.equal(Cap.getCellAvailability('0805', 50, 680, { specs: { '32535': false, '55681': true, '55365': false }, dielectric: 'C0G' }).length, 1);
  assert.equal(Cap.getCellAvailability('0805', 50, 1000, { specs: { '32535': false, '55681': true, '55365': false }, dielectric: 'C0G' }).length, 0);
  assert.equal(Cap.getCellAvailability('2220', 100, 100000, { specs: { '32535': false, '55681': true, '55365': false } }).length, 1);
  assert.equal(Cap.getCellAvailability('2220', 100, 470000, { specs: { '32535': false, '55681': true, '55365': false } }).length, 0);

  // Smart search parser & Peak Voltage summary tests
  const q22 = Cap.parseCapSearchQuery('22uF 2220 AVX');
  assert.deepEqual(q22.cases, ['2220']);
  assert.deepEqual(q22.vendors, ['avx']);
  assert.deepEqual(q22.capTargetsPf, [22000000]);

  const qSubUf = Cap.parseCapSearchQuery('0.47 uF');
  assert.deepEqual(qSubUf.capTargetsPf, [470000]);

  const peak2220_22u = Cap.getCellPeakVoltageSummary('2220', 22000000, [4, 6.3, 10, 16, 25, 50, 100, 200], {
    specs: { '32535': true, '55681': false, '55365': false },
    vendors: { kemet: true, avx: true, vishay: true }
  });
  assert.equal(peak2220_22u.length, 1);
  assert.equal(peak2220_22u[0].dielectric, 'E2');
  assert.equal(peak2220_22u[0].maxVoltage, 25);
  assert.deepEqual(peak2220_22u[0].voltageOptions.map((o) => o.voltage), [25, 16]);
  assert.equal(peak2220_22u[0].vendorMaxVoltages.length, 1);
  assert.equal(peak2220_22u[0].vendorMaxVoltages[0].vendorId, 'avx');
  assert.equal(peak2220_22u[0].vendorMaxVoltages[0].maxVoltage, 25);

  const peak2220_10u = Cap.getCellPeakVoltageSummary('2220', 10000000, [4, 6.3, 10, 16, 25, 50, 100, 200], {
    specs: { '32535': true, '55681': false, '55365': false },
    vendors: { kemet: true, avx: true, vishay: true }
  });
  assert.equal(peak2220_10u.length, 1);
  assert.equal(peak2220_10u[0].maxVoltage, 50);
  assert.equal(peak2220_10u[0].samePeakForAllVendors, false);
  const peakMap10u = Object.fromEntries(peak2220_10u[0].vendorMaxVoltages.map((vm) => [vm.vendorId, vm.maxVoltage]));
  assert.equal(peakMap10u.avx, 50);
  assert.equal(peakMap10u.kemet, 6.3);

  // CSV export check
  const csv = Cap.exportMatrixCsv({ specs: { '32535': true, '55681': false, '55365': false } });
  assert.match(csv, /M3253504E2A474KRTB/);

  // Live operating-point metrics (derating, DC-bias C_eff, Ta surge series R_s, curve)
  const op32535Pass = Cap.computeOperatingMetrics(
    { specId: '32535', caseId: '0805', dielectric: 'E2', voltage: 50, pf: 470000, termination: 'Z' },
    { appliedV: 18, tempC: 85, tier: 'space_l1' }
  );
  assert.equal(op32535Pass.deratingStatus, 'PASS');
  assert.equal(op32535Pass.deratingPct, 36);
  assert.ok(op32535Pass.dcBiasRetPct < 95 && op32535Pass.effectiveCapPf < 470000);
  assert.ok(op32535Pass.srfMhz > 0 && op32535Pass.esrMohm > 0);
  assert.equal(op32535Pass.biasCurve.length, 11);

  const op32535Marginal = Cap.computeOperatingMetrics(
    { specId: '32535', caseId: '0805', dielectric: 'E2', voltage: 50, pf: 470000, termination: 'Z' },
    { appliedV: 25, tempC: 85, tier: 'space_l1' }
  );
  assert.equal(op32535Marginal.deratingStatus, 'MARGINAL');

  const op32535Fail = Cap.computeOperatingMetrics(
    { specId: '32535', caseId: '0805', dielectric: 'E2', voltage: 50, pf: 470000 },
    { appliedV: 40, tempC: 85, tier: 'space_l1' }
  );
  assert.equal(op32535Fail.deratingStatus, 'FAIL');

  const opTa = Cap.computeOperatingMetrics(
    { specId: '55365', caseId: '1812', dielectric: 'TA', voltage: 25, pf: 10000000, cwrStyle: 'CWR29' },
    { appliedV: 9, tempC: 85, tier: 'space_l1' }
  );
  assert.equal(opTa.dcBiasRetPct, 100);
  assert.equal(opTa.deratingStatus, 'PASS');
  assert.ok(opTa.minSeriesOhm >= 2.5);

  // Smart Requirement Matcher (exact nominal match by default, strict effective option, and weighted trade study)
  const exactOneUfMatches = Cap.findMatchingCapacitors({ minEffUf: 1, railV: 12, maxCaseId: '1812', tier: 'space_l1', allowTantalum: true, requireC0g: false });
  assert.ok(exactOneUfMatches.length >= 2);
  assert.ok(exactOneUfMatches.some((m) => m.pf === 1000000 && m.exactNominalMatch && m.specId !== '55365'), 'Expected exact 1uF ceramic match');
  assert.ok(exactOneUfMatches.some((m) => m.pf === 1000000 && m.exactNominalMatch && m.specId === '55365'), 'Expected exact 1uF tantalum match');
  for (let i = 0; i < exactOneUfMatches.length; i += 1) {
    const t = exactOneUfMatches[i].trade;
    assert.ok(t && t.totalScore >= 0 && t.totalScore <= 100);
    assert.ok(t.scores.derating >= 0 && t.scores.density >= 0 && t.scores.performance >= 0 && t.scores.cost >= 0 && t.scores.supply >= 0);
    if (i > 0) assert.ok(exactOneUfMatches[i - 1].trade.totalScore >= t.totalScore);
  }

  const effMatches = Cap.findMatchingCapacitors({ minEffUf: 0.47, capMatchMode: 'effective', railV: 12, maxCaseId: '1206', tier: 'space_l1', multiSourceOnly: true, allowTantalum: true, requireC0g: false });
  assert.ok(effMatches.length >= 2);
  assert.ok(effMatches.every((m) => m.multiSource && m.metrics.deratingStatus !== 'FAIL' && m.metrics.effectiveCapPf >= 470000));

  const rfPreset = Cap.TRADE_PRESETS.find((p) => p.id === 'rf_pdn');
  const smallPreset = Cap.TRADE_PRESETS.find((p) => p.id === 'smallest');
  const rfRanked = Cap.findMatchingCapacitors({ minEffUf: 1, railV: 12, maxCaseId: '1812', tier: 'space_l1', allowTantalum: true, weights: rfPreset.weights });
  const smallRanked = Cap.findMatchingCapacitors({ minEffUf: 1, railV: 12, maxCaseId: '1812', tier: 'space_l1', allowTantalum: true, weights: smallPreset.weights });
  assert.ok(rfRanked[0].specId !== '55365', 'Lowest ESR/ESL weight preset should favor MLCC over Solid Ta');
  assert.notEqual(rfRanked[0].trade.totalScore, smallRanked[0].trade.totalScore);

  const noTaMatches = Cap.findMatchingCapacitors({ minEffUf: 0.47, railV: 12, maxCaseId: '1206', tier: 'space_l1', allowTantalum: false });
  assert.ok(noTaMatches.every((m) => m.specId !== '55365'));
  const c0gMatches = Cap.findMatchingCapacitors({ minEffUf: 0.01, railV: 12, maxCaseId: '1210', tier: 'space_l1', requireC0g: true });
  assert.ok(c0gMatches.length >= 1 && c0gMatches.every((m) => m.dielectric === 'E1' || m.dielectric === 'BP'));

  // Dynamic Trade Study report data & vector PDF export validation
  const tradeReq = { minEffUf: 1, railV: 12, maxCaseId: '1812', tier: 'space_l1', allowTantalum: true, tradePreset: 'balanced', weights: Cap.TRADE_PRESETS[0].weights };
  const tradeData = Cap.buildTradeStudyReportData(tradeReq, exactOneUfMatches);
  assert.ok(tradeData.winner && tradeData.winner.pin === exactOneUfMatches[0].pin);
  assert.equal(tradeData.axisLeaders.length, 5);
  assert.ok(tradeData.headToHead.length >= 2);
  assert.equal(tradeData.methodology.length, 5);
  assert.ok(tradeData.riskAdvisories.length >= 1);

  const pdfBytes = Cap.buildTradeStudyPdfBytes(tradeReq, exactOneUfMatches);
  assert.ok(pdfBytes instanceof Uint8Array && pdfBytes.length > 4000, 'Expected substantial multi-page vector PDF output');
  const pdfAscii = Buffer.from(pdfBytes).toString('latin1');
  assert.ok(pdfAscii.startsWith('%PDF-1.4\n'), 'PDF must begin with %PDF-1.4');
  assert.ok(pdfAscii.trimEnd().endsWith('%%EOF'), 'PDF must end with %%EOF');
  assert.match(pdfAscii, /\/Count\s+[2-9]/, 'PDF should span >= 2 pages');
  assert.ok(pdfAscii.includes(tradeData.winner.pin));
  assert.ok(pdfAscii.includes('Engineering Thought Process'));
  assert.ok(pdfAscii.includes('Scoring Methodology'));
  assert.ok(pdfAscii.includes('Impedance vs. Frequency'));

  const startXrefMatch = /startxref\s+(\d+)\s+%%EOF/.exec(pdfAscii);
  assert.ok(startXrefMatch, 'PDF must contain startxref pointer');
  const xrefPos = Number(startXrefMatch[1]);
  assert.equal(pdfAscii.slice(xrefPos, xrefPos + 4), 'xref', 'startxref must point directly to xref keyword');
  const xrefSection = pdfAscii.slice(xrefPos, startXrefMatch.index);
  const entryRegex = /^(\d{10}) (\d{5}) ([nf]) /gm;
  const entries = [];
  let em;
  while ((em = entryRegex.exec(xrefSection)) !== null) {
    entries.push({ off: Number(em[1]), gen: em[2], flag: em[3] });
  }
  assert.ok(entries.length >= 13, 'Expected full catalog + font + gs + multi-page xref entries');
  for (let ei = 1; ei < entries.length; ei += 1) {
    assert.equal(entries[ei].flag, 'n');
    const objHeader = pdfAscii.slice(entries[ei].off, entries[ei].off + 12);
    assert.ok(objHeader.startsWith(`${ei} 0 obj`), `xref object ${ei} offset mismatch: saw ${JSON.stringify(objHeader)}`);
  }

  // Parallel MLCC bank sizing (1x vs 2x-4x) & |Z(f)| Bode model
  const parMatches = Cap.findMatchingCapacitors({ minEffUf: 4.7, railV: 12, maxCaseId: '1206', tier: 'space_l1', allowTantalum: true, maxParallel: 3 });
  const parMlcc = parMatches.find((m) => m.qty >= 2 && m.specId !== '55365');
  assert.ok(parMlcc, 'Expected parallel MLCC bank candidate for 4.7uF inside <= 1206');
  assert.ok(parMlcc.displayPin.startsWith(`${parMlcc.qty}× `));
  assert.equal(parMlcc.volMm3, +(parMlcc.unitVolMm3 * parMlcc.qty).toFixed(2));
  const zAtSrf = Cap.computeImpedanceAtFreq(parMlcc.metrics, parMlcc.metrics.srfMhz * 1e6);
  assert.ok(Math.abs(zAtSrf.zMohm - parMlcc.metrics.esrMohm) < 0.5, 'At SRF |Z| must equal ESR');
  const zCurve = Cap.computeImpedanceCurve(parMlcc.metrics);
  assert.ok(zCurve.length >= 60 && zCurve[0].freqHz === 1e3 && zCurve[zCurve.length - 1].freqHz === 1e9);

  // Tolerant Wildcard Capacitor BOM Importer & Consolidation Analyzer
  const e325 = Cap.parseCapacitorBomEntry('C10, M3253505E2A105KRTB, 3');
  assert.equal(e325.caseId, '1206');
  assert.equal(e325.pf, 1000000);
  assert.equal(e325.voltage, 50);
  assert.equal(e325.confidence, 'exact');

  const eWild325 = Cap.parseCapacitorBomEntry('M3253504E2*474*');
  assert.equal(eWild325.spec, '32535');
  assert.equal(eWild325.caseId, '0805');
  assert.equal(eWild325.pf, 470000);
  assert.equal(eWild325.confidence, 'wildcard');

  const eWildCwr = Cap.parseCapacitorBomEntry('CWR29KH106*');
  assert.equal(eWildCwr.spec, '55365');
  assert.equal(eWildCwr.voltage, 25);
  assert.equal(eWildCwr.pf, 10000000);
  assert.equal(eWildCwr.confidence, 'wildcard');

  const eComm = Cap.parseCapacitorBomEntry('C0805C104K5RAC');
  assert.equal(eComm.caseId, '0805');
  assert.equal(eComm.pf, 100000);
  assert.equal(eComm.voltage, 50);

  const eCustom = Cap.parseCapacitorBomEntry('ACME-FLT-0805-104-50V-REV2', 'ACME-*-<CASE>-<CAP>-<VOLT>*');
  assert.equal(eCustom.caseId, '0805');
  assert.equal(eCustom.pf, 100000);
  assert.equal(eCustom.voltage, 50);

  const sampleBomAn = Cap.analyzeCapacitorBom(Cap.SAMPLE_CAP_BOM);
  assert.ok(sampleBomAn.totalLines >= 14);
  assert.ok(sampleBomAn.wildcardCount >= 2);
  assert.ok(sampleBomAn.opportunities.length >= 2);
  assert.ok(sampleBomAn.uniquePnsSaved >= 3);
  assert.ok(sampleBomAn.matrix && sampleBomAn.matrix.capRows.length >= 4 && sampleBomAn.matrix.cases.length >= 3);
  assert.ok(sampleBomAn.caseVoltGrid && sampleBomAn.caseVoltGrid.voltages.length >= 3);

  const voltSplitAn = Cap.analyzeCapacitorBom('C1, 0805 100nF 16V X7R, 4\nC2, 0805 100nF 10V X7R, 3');
  const splitCell = voltSplitAn.matrix.cells['0805_100000'];
  assert.ok(splitCell && splitCell.hasVoltageSpread === true);
  assert.deepEqual(splitCell.distinctVoltages, [10, 16]);
  const vOpp = voltSplitAn.opportunities.find((o) => o.ruleType === 'voltage_spec');
  assert.ok(vOpp && vOpp.targetVoltage === 16 && vOpp.pnsSaved === 1);
  assert.match(Cap.exportBomConsolidationCsv(voltSplitAn, { [vOpp.id]: true }), /Merged ->/);
  assert.match(Cap.exportBomConsolidationCsv(sampleBomAn), /ConsolidationRule/);

  // Markdown summary & compare export
  const mdOut = Cap.exportEngineeringSummaryMarkdown(
    { specId: '32535', caseId: '0805', dielectric: 'E2', voltage: 50, pf: 470000 },
    { appliedV: 25, tempC: 85, tier: 'space_l1' },
    [{ specId: '55681', caseId: '1206', dielectric: 'BX', voltage: 50, pf: 39000 }]
  );
  assert.match(mdOut, /M3253504E2A474/);
  assert.match(mdOut, /Side-by-Side Candidate Comparison/);
});

test('Modular CapData, CapBom, and PdfReport work standalone and match sw.js precache', () => {
  const PdfReport = require(path.join(filesDir, 'pdf-report.js'));
  const CapData = require(path.join(filesDir, 'cap-data.js'));
  const CapBom = require(path.join(filesDir, 'cap-bom.js'));
  const Cap = require(path.join(filesDir, 'cap-datasheet.js'));

  const doc = PdfReport.createPdfDoc({ continuationTitle: 'T', continuationSub: 'S' });
  doc.pushPage();
  doc.fillRect(0, 0, 100, 20, '#0f172a');
  doc.drawText('Hello (PDF) \u00b5F \u03a9', 40, 40, 10, 'F1', '#000000', 'left');
  doc.curY = 740;
  doc.ensureSpace(60);
  doc.stampFooters('Footer');
  const bytes = doc.buildBytes();
  const ascii = Buffer.from(bytes).toString('latin1');
  assert.ok(ascii.startsWith('%PDF-1.4\n'));
  assert.ok(ascii.trimEnd().endsWith('%%EOF'));
  assert.match(ascii, /\/Count 2/);
  const sx = /startxref\s+(\d+)\s+%%EOF/.exec(ascii);
  assert.equal(ascii.slice(Number(sx[1]), Number(sx[1]) + 4), 'xref');

  assert.ok(CapData.CAP_SPECS && CapData.CAP_CASE_COLUMNS.length === 16 && CapData.VENDOR_RANGES);
  assert.ok(CapData.TRADE_FACTORS.length === 5 && CapData.TRADE_PRESETS.length === 5);
  assert.ok(typeof CapData.SAMPLE_CAP_BOM === 'string' && CapData.SAMPLE_CAP_BOM.length > 100);
  assert.equal(Cap.CAP_SPECS, CapData.CAP_SPECS);
  assert.equal(Cap.CAP_CASE_COLUMNS, CapData.CAP_CASE_COLUMNS);
  assert.equal(typeof Cap.setCapmSubtab, 'function');
  assert.equal(typeof Cap.focusFilterFromExternal, 'function');

  const Mlcc = require(path.join(filesDir, 'mlcc-designer.js'));
  assert.equal(typeof Mlcc.loadFromCapSpec, 'function');

  assert.equal(CapBom.parseEiaCapCodeToPf('104'), 100000);
  assert.equal(CapBom.parseCapValueTextToPf('4.7uF'), 4700000);
  assert.equal(typeof CapBom.createBomEngine, 'function');

  // Memoized availability must stay consistent across repeated + filtered calls
  const all = Cap.getCellAvailability('2220', 25, 22000000);
  const again = Cap.getCellAvailability('2220', 25, 22000000);
  assert.deepEqual(all, again);
  assert.ok(all.some((a) => a.vendors.includes('avx')));
  const kemetOnly = Cap.getCellAvailability('2220', 25, 22000000, { vendors: { kemet: true, avx: false, vishay: false, presidio: false } });
  assert.ok(kemetOnly.every((a) => a.vendors.every((v) => v === 'kemet')));

  const CapBomUi = require(path.join(filesDir, 'cap-bom-ui.js'));
  const CapPdnUi = require(path.join(filesDir, 'cap-pdn-ui.js'));
  assert.equal(typeof CapBomUi.createBomUiController, 'function');
  assert.equal(typeof CapPdnUi.createPdnUiController, 'function');

  const swText = fs.readFileSync(path.resolve(__dirname, '..', 'sw.js'), 'utf8');
  const htmlText = fs.readFileSync(path.resolve(__dirname, '..', 'DLA MilSpec Finder.html'), 'utf8');
  const finderText = fs.readFileSync(path.resolve(__dirname, '..', 'DLA MilSpec Finder_files', 'finder.js'), 'utf8');
  ['pdf-report.js', 'cap-data.js', 'cap-bom.js', 'cap-decoupling.js', 'cap-bom-ui.js', 'cap-pdn-ui.js', 'cap-datasheet.js'].forEach((f) => {
    assert.ok(swText.includes('DLA%20MilSpec%20Finder_files/' + f), 'sw.js must precache ' + f);
    assert.ok(!htmlText.includes('DLA MilSpec Finder_files/' + f), 'HTML must lazy-load ' + f);
    assert.ok(finderText.includes("'" + f + "'"), 'finder.js LAZY_MODULE_BUNDLES must register ' + f);
  });
});

test('CapDecoupling synthesizes QPL PDN networks, models anti-resonance, and exports vector PDF', () => {
  const CapDecoupling = require(path.join(filesDir, 'cap-decoupling.js'));
  const Cap = require(path.join(filesDir, 'cap-datasheet.js'));

  assert.equal(typeof Cap.synthesizeDecouplingSolutions, 'function');
  assert.equal(CapDecoupling.PDN_RAIL_PRESETS.length, 4);
  assert.equal(CapDecoupling.PDN_FACTORS.length, 5);
  assert.equal(CapDecoupling.PDN_WEIGHT_PRESETS.length, 5);

  // Target impedance formula: Z_target = (V_rail * ripplePct/100) / deltaI
  assert.ok(Math.abs(CapDecoupling.computeTargetImpedanceOhm(3.3, 3, 3) - 0.033) < 1e-6);
  assert.ok(Math.abs(CapDecoupling.computeTargetImpedanceOhm(1.0, 3, 8) - 0.00375) < 1e-6);

  // True parallel complex admittance anti-resonance verification:
  // Parallel 0402 100nF (low ESR, high SRF) + 1206 10uF (higher ESL, lower SRF) must exhibit
  // an anti-resonance peak between their SRFs exceeding either individual SRF minimum.
  const bankTest = [
    { qty: 1, effCapF: 100e-9, esrOhm: 0.015, eslH: 0.4e-9 },
    { qty: 1, effCapF: 10e-6, esrOhm: 0.005, eslH: 1.0e-9 }
  ];
  const srfLow = 1 / (2 * Math.PI * Math.sqrt(1.5e-9 * 10e-6));
  const srfHigh = 1 / (2 * Math.PI * Math.sqrt(0.9e-9 * 100e-9));
  const fBetween = Math.sqrt(srfLow * srfHigh);
  const zLow = Cap.computeBankImpedanceAtFreq(bankTest, srfLow, 0.5);
  const zMid = Cap.computeBankImpedanceAtFreq(bankTest, fBetween, 0.5);
  const zHigh = Cap.computeBankImpedanceAtFreq(bankTest, srfHigh, 0.5);
  assert.ok(zMid > zLow && zMid > zHigh, `Expected anti-resonance spike between SRFs (${zLow.toFixed(4)} < ${zMid.toFixed(4)} > ${zHigh.toFixed(4)})`);

  // Synthesize full 5-strategy PDN trade study for 3.3V / 3% / 3A (with WCA, Transient & Ripple/Surge)
  const socRes = Cap.synthesizeDecouplingSolutions({
    railV: 3.3,
    ripplePct: 3,
    deltaIA: 3,
    fMinKhz: 20,
    fMaxMhz: 100,
    mountEslNh: 0.5,
    tier: 'space_l1',
    allowTantalum: true,
    pathOpts: { includeVrm: true, includePlanePkg: true }
  });
  assert.equal(socRes.strategies.length, 5);
  const byId = Object.fromEntries(socRes.strategies.map((s) => [s.id, s]));
  assert.ok(byId.ascending_bulk && byId.all_ceramic && byId.min_bom && byId.min_area && byId.big_v_array);
  assert.ok(byId.ascending_bulk.curve.passFractionPct >= 85, 'Expected ascending_bulk high band coverage on 3.3V 3A');
  assert.ok(byId.all_ceramic.bom.every((b) => b.specId !== '55365'), 'all_ceramic must contain zero Tantalum parts');
  socRes.strategies.forEach((st) => {
    assert.ok(st.totalQty >= 1 && st.uniquePins >= 1 && st.totalAreaMm2 > 0);
    assert.ok(st.trade.totalScore >= 0 && st.trade.totalScore <= 100);
    assert.ok(st.wca && st.wca.corners.length === 4 && st.wca.envelopePoints.length >= 60);
    assert.ok(st.transient && st.transient.fastPoints.length >= 20 && st.transient.maxDroopMv > 0);
    assert.ok(st.rippleAudit && st.rippleAudit.tiers.length >= 1);
    st.bom.forEach((item) => {
      assert.notEqual(item.deratingStatus, 'FAIL');
      assert.ok(item.pin.length >= 6 && item.effCapPf > 0);
    });
  });

  // Bulk limitation check: ascending_bulk & big_v_array standardize bulk to <= 2 variants
  const bulkItems = byId.ascending_bulk.bom.filter((b) => b.role === 'Bulk');
  assert.ok(bulkItems.length <= 2, 'Ascending baseline should standardize bulk to <= 2 unique variants');
  assert.ok(byId.big_v_array.uniquePins <= 2, 'Big-V array should keep 1 MLCC workhorse + <= 1 bulk');

  // Suggestion #1: Full-path VRM + Plane/Pkg lowers DC/LF impedance and HF wall vs isolated cap bank
  const zBankLf = Cap.computeBankImpedanceAtFreq(byId.ascending_bulk.bom, 100, 0.5);
  const zFullLf = Cap.computeBankImpedanceAtFreq(byId.ascending_bulk.bom, 100, 0.5, { includeVrm: true, vrmR0Mohm: 3.0, vrmLoutNh: 180 });
  assert.ok(zFullLf < 0.02 && zBankLf > 1.0, `VRM must bound LF impedance (${zFullLf} < ${zBankLf})`);

  // Suggestion #2 & #3: Transient finite & WCA monotonic (zMax >= zNom >= zMin)
  byId.ascending_bulk.wca.envelopePoints.forEach((ep) => {
    assert.ok(ep.zMax + 1e-12 >= ep.zNom && ep.zNom + 1e-12 >= ep.zMin);
  });
  const coldCorner = byId.ascending_bulk.wca.corners.find((c) => c.id === 'cold_bol');
  assert.ok(coldCorner && coldCorner.maxInBandZOhm >= byId.ascending_bulk.curve.maxInBandZOhm * 0.95);

  // Suggestion #5: Ripple shares sum to ~100%
  const shareSum = byId.ascending_bulk.rippleAudit.tiers.reduce((acc, t) => acc + t.sharePct, 0);
  assert.ok(shareSum >= 98.5 && shareSum <= 101.5, `Expected ripple share ~100%, got ${shareSum}`);
  assert.ok(byId.ascending_bulk.rippleAudit.maxBodyTempC >= 85);

  // Suggestion #6: PCB Stackup Mount ESL ordering
  const vipEsl = Cap.estimateMountingEslNh({ planeDistMil: 4, viaStyle: 'vip', stubMm: 0.1, viaPitchMm: 1.0 }).mountEslNh;
  const dualEsl = Cap.estimateMountingEslNh({ planeDistMil: 5, viaStyle: 'dual_side', stubMm: 0.4, viaPitchMm: 1.6 }).mountEslNh;
  const singleEsl = Cap.estimateMountingEslNh({ planeDistMil: 5, viaStyle: 'single_side', stubMm: 0.4, viaPitchMm: 1.6 }).mountEslNh;
  const dogEsl = Cap.estimateMountingEslNh({ planeDistMil: 8, viaStyle: 'dogbone', stubMm: 1.5, viaPitchMm: 2.0 }).mountEslNh;
  assert.ok(vipEsl < dualEsl && dualEsl < singleEsl && singleEsl < dogEsl);

  // Suggestion #7: Multi-rail CCA consolidator reduces or preserves unique PINs & emits parseable BOM
  const ccaRes = Cap.consolidateMultiRailPdn(Cap.SAMPLE_CCA_RAILS);
  assert.equal(ccaRes.railCount, 4);
  assert.ok(ccaRes.consolidatedUniquePins <= ccaRes.independentUniquePins);
  const parsedCcaBom = Cap.analyzeCapacitorBom(ccaRes.bomText);
  assert.equal(parsedCcaBom.parsedCount, ccaRes.consolidatedUniquePins);

  // Suggestion #8: SPICE .subckt & Touchstone .s1p exports
  const spiceTxt = Cap.exportPdnSpiceSubckt(socRes.winner, socRes.spec, socRes.spec.pathOpts);
  assert.match(spiceTxt, /\.SUBCKT PDN_DECOUPLE_BANK VDD GND/);
  assert.match(spiceTxt, /R_T1/);
  assert.match(spiceTxt, /\.ENDS PDN_DECOUPLE_BANK/);
  const s1pTxt = Cap.exportPdnTouchstoneS1p(socRes.winner, socRes.spec, socRes.spec.pathOpts);
  assert.match(s1pTxt, /^# HZ S RI R 50/m);
  const s1pDataLines = s1pTxt.split('\n').filter((l) => /^\d/.test(l));
  assert.ok(s1pDataLines.length >= 60);
  s1pDataLines.slice(0, 10).forEach((ln) => {
    const p = ln.trim().split(/\s+/).map(Number);
    assert.ok(Math.hypot(p[1], p[2]) <= 1.0005, 'Passive |S11| must be <= 1');
  });

  // Verify weight sensitivity (min_area vs min_parts)
  const minAreaWt = CapDecoupling.PDN_WEIGHT_PRESETS.find((w) => w.id === 'min_area').weights;
  const minPartsWt = CapDecoupling.PDN_WEIGHT_PRESETS.find((w) => w.id === 'min_parts').weights;
  const areaRes = Cap.synthesizeDecouplingSolutions({ railV: 3.3, ripplePct: 3, deltaIA: 3, fMinKhz: 20, fMaxMhz: 100, mountEslNh: 0.5, weights: minAreaWt });
  const partsRes = Cap.synthesizeDecouplingSolutions({ railV: 3.3, ripplePct: 3, deltaIA: 3, fMinKhz: 20, fMaxMhz: 100, mountEslNh: 0.5, weights: minPartsWt });
  assert.notEqual(
    areaRes.strategies.find((s) => s.id === 'min_area').trade.totalScore,
    partsRes.strategies.find((s) => s.id === 'min_area').trade.totalScore
  );

  // Verify BOM handoff formatter parses cleanly in CapBom
  const handoffTxt = Cap.formatPdnBomText(socRes.winner);
  assert.ok(handoffTxt.length > 10);
  const parsedHandoff = Cap.analyzeCapacitorBom(handoffTxt);
  assert.equal(parsedHandoff.parsedCount, socRes.winner.uniquePins);

  // Verify FPGA 1.0V/8A preset & Space 28V fallback (where 50V Ta fails 50% derating)
  const fpgaRes = Cap.synthesizeDecouplingSolutions(CapDecoupling.PDN_RAIL_PRESETS[0]);
  assert.ok(Math.abs(fpgaRes.zTargetOhm - 0.00375) < 1e-6);
  const bus28Res = Cap.synthesizeDecouplingSolutions(CapDecoupling.PDN_RAIL_PRESETS[3]);
  assert.ok(bus28Res.strategies[0].bom.every((b) => b.voltage >= 56 || b.deratingStatus !== 'FAIL'));

  // Verify upgraded PDN vector PDF (with WCA + Transient chart) & exact xref byte offsets
  const pdnPdf = Cap.buildPdnTradePdfBytes(socRes);
  assert.ok(pdnPdf instanceof Uint8Array && pdnPdf.length > 4500);
  const ascii = Buffer.from(pdnPdf).toString('latin1');
  assert.ok(ascii.startsWith('%PDF-1.4\n'));
  assert.ok(ascii.trimEnd().endsWith('%%EOF'));
  assert.ok(ascii.includes('PDN DECOUPLING SOLUTION ANALYZER'));
  assert.ok(ascii.includes('Step-Load Transient Response'));
  const sx = /startxref\s+(\d+)\s+%%EOF/.exec(ascii);
  assert.ok(sx);
  assert.equal(ascii.slice(Number(sx[1]), Number(sx[1]) + 4), 'xref');

  // Aerospace mass, max height & CSV / PDF propagation
  const CapData = require(path.join(filesDir, 'cap-data.js'));
  CapData.CAP_CASE_COLUMNS.forEach((col) => {
    assert.ok(typeof CapData.CASE_MASS_MG[col.id] === 'number' && CapData.CASE_MASS_MG[col.id] > 0, 'CASE_MASS_MG missing case ' + col.id);
  });
  assert.equal(Cap.CASE_MASS_MG, CapData.CASE_MASS_MG);
  assert.ok(socRes.winner.totalMassG > 0);
  assert.ok(socRes.winner.maxHeightMm > 0);
  assert.ok(ccaRes.boardTotalMassG > 0);
  assert.ok(ccaRes.boardMaxHeightMm > 0);
  assert.ok(ascii.includes('Mass:'));
  assert.ok(ascii.includes('Max H:'));

  // PDN Remediations + Multi-Rail Board CSV export
  const remList = Cap.buildPdnRemediations(socRes, socRes.winner);
  assert.ok(Array.isArray(remList) && remList.length >= 1);
  assert.ok(['warn', 'info', 'pass'].includes(remList[0].severity));
  const boardCsv = Cap.exportMultiRailBoardCsv(ccaRes);
  assert.match(boardCsv, /MIL-SpecPIN,Spec,Case/);
  assert.match(boardCsv, /TotalMass_g,MaxHeight_mm/);
  assert.match(boardCsv, /RailName,Rail_V,Z_target_mOhm/);
  assert.match(boardCsv, /Mass_g/);

  // PDN Workspace JSON export/import round-trip & validation + hash codec round-trip
  const samplePdnState = {
    railV: 1.8,
    ripplePct: 2,
    deltaIA: 12,
    fMinKhz: 10,
    fMaxMhz: 200,
    mountEslNh: 0.35,
    tier: 'space_l1',
    allowTantalum: false,
    multiSourceOnly: true,
    weightPreset: 'min_area',
    boardRails: Cap.SAMPLE_CCA_RAILS.slice(0, 2)
  };
  const pdnJson = Cap.serializePdnWorkspaceJson(samplePdnState);
  const parsedPdn = Cap.parsePdnWorkspaceJson(pdnJson);
  assert.equal(parsedPdn.ok, true);
  assert.equal(parsedPdn.state.railV, 1.8);
  assert.equal(parsedPdn.state.ripplePct, 2);
  assert.equal(parsedPdn.state.deltaIA, 12);
  assert.equal(parsedPdn.state.fMinKhz, 10);
  assert.equal(parsedPdn.state.fMaxMhz, 200);
  assert.equal(parsedPdn.state.mountEslNh, 0.35);
  assert.equal(parsedPdn.state.tier, 'space_l1');
  assert.equal(parsedPdn.state.allowTantalum, false);
  assert.equal(parsedPdn.state.multiSourceOnly, true);
  assert.equal(parsedPdn.state.boardRails.length, 2);

  assert.equal(Cap.parsePdnWorkspaceJson('{not-json').ok, false);
  assert.equal(Cap.parsePdnWorkspaceJson(JSON.stringify({ schema: 'wrong', railV: 3.3, ripplePct: 3, deltaIA: 3 })).ok, false);
  assert.equal(Cap.parsePdnWorkspaceJson(JSON.stringify({ schema: 'dla-milspec-pdn-v1', railV: 'bad' })).ok, false);

  const hashToken = Cap.encodePdnHashParams(samplePdnState);
  assert.ok(hashToken.length > 10 && !hashToken.includes('&') && !hashToken.includes('='));
  const decodedHash = Cap.decodePdnHashParams(hashToken);
  assert.equal(decodedHash.railV, 1.8);
  assert.equal(decodedHash.ripplePct, 2);
  assert.equal(decodedHash.deltaIA, 12);
  assert.equal(decodedHash.fMinKhz, 10);
  assert.equal(decodedHash.fMaxMhz, 200);
  assert.equal(decodedHash.mountEslNh, 0.35);
  assert.equal(decodedHash.allowTantalum, false);
  assert.equal(decodedHash.multiSourceOnly, true);
  assert.equal(Cap.decodePdnHashParams(''), null);
  assert.equal(Cap.decodePdnHashParams('invalid_token'), null);

  // Suggestion #2: Layout Sensitivity & Multi-Objective Pareto Sweep (Mount ESL + Bulk Cap Variant)
  assert.equal(Cap.DEFAULT_ESL_SWEEP_NH.length, 7);
  const eslSweep = Cap.computePdnSensitivitySweep(CapDecoupling.PDN_RAIL_PRESETS[1], {
    mode: 'mount_esl',
    strategyId: 'ascending_bulk'
  });
  assert.equal(eslSweep.mode, 'mount_esl');
  assert.equal(eslSweep.points.length, 7);
  eslSweep.points.forEach((pt) => {
    assert.ok(pt.totalQty > 0);
    assert.ok(pt.totalAreaMm2 > 0);
    assert.ok(pt.totalMassG > 0);
    assert.ok(pt.maxHeightMm > 0);
    assert.ok(Number.isFinite(pt.maxInBandZOhm) && pt.maxInBandZOhm > 0);
  });
  assert.ok(eslSweep.paretoFrontier.length >= 1);
  assert.ok(eslSweep.kneePoint && Number.isFinite(eslSweep.kneePoint.xVal));
  assert.ok(typeof eslSweep.summaryNote === 'string' && eslSweep.summaryNote.length > 10);

  const bulkSweep33 = Cap.computePdnSensitivitySweep(CapDecoupling.PDN_RAIL_PRESETS[1], {
    mode: 'bulk_cap',
    strategyId: 'ascending_bulk'
  });
  assert.equal(bulkSweep33.mode, 'bulk_cap');
  assert.ok(bulkSweep33.points.length >= 2);
  assert.ok(bulkSweep33.kneePoint);

  const bulkSweep28 = Cap.computePdnSensitivitySweep(CapDecoupling.PDN_RAIL_PRESETS[3], {
    mode: 'bulk_cap',
    strategyId: 'all_ceramic'
  });
  assert.equal(bulkSweep28.mode, 'bulk_cap');
  assert.ok(bulkSweep28.points.length >= 2);
  assert.ok(bulkSweep28.points.every((pt) => Number.isFinite(pt.maxInBandZOhm)));

  // BOM Consolidation PDF report & exact xref byte offsets
  const sampleAnForPdf = Cap.analyzeCapacitorBom(Cap.SAMPLE_CAP_BOM);
  const bomPdfBytes = Cap.buildBomConsolidationPdfBytes(sampleAnForPdf);
  assert.ok(bomPdfBytes instanceof Uint8Array && bomPdfBytes.length > 2500);
  const bomPdfAscii = Buffer.from(bomPdfBytes).toString('latin1');
  assert.ok(bomPdfAscii.startsWith('%PDF-1.4\n'));
  assert.ok(bomPdfAscii.trimEnd().endsWith('%%EOF'));
  assert.ok(bomPdfAscii.includes('CAPACITOR BOM DISPERSION'));
  const bomSx = /startxref\s+(\d+)\s+%%EOF/.exec(bomPdfAscii);
  assert.ok(bomSx);
  assert.equal(bomPdfAscii.slice(Number(bomSx[1]), Number(bomSx[1]) + 4), 'xref');

  // Feature #5: MIL-PRF-123 (Space PME MLCC) & MIL-PRF-32700 (Space Polymer Tantalum)
  assert.equal(Cap.CAP_SPECS['123'].shortLabel, '123 PME Space');
  assert.equal(Cap.CAP_SPECS['32700'].shortLabel, '32700 Poly Ta');
  const pin123 = Cap.buildMilSpecPin({ specId: '123', caseId: '0805', dielectric: 'BX', voltage: 50, pf: 10000, tolerance: 'K', termination: 'Z' });
  assert.match(pin123.pin, /^M123A/);
  const pin32700 = Cap.buildMilSpecPin({ specId: '32700', caseId: 'CWR-X', dielectric: 'TP', voltage: 25, pf: 47000000, tolerance: 'K', termination: 'H', level: 'T', surge: 'C' });
  assert.match(pin32700.pin, /^M32700\/01-/);

  const metrics55365 = Cap.computeOperatingMetrics(
    { specId: '55365', caseId: 'CWR-X', dielectric: 'TA', voltage: 25, pf: 22000000, cwrStyle: 'CWR29' },
    { appliedV: 10, tempC: 85, tier: 'space_l1' }
  );
  const metrics32700 = Cap.computeOperatingMetrics(
    { specId: '32700', caseId: 'CWR-X', dielectric: 'TP', voltage: 25, pf: 22000000 },
    { appliedV: 10, tempC: 85, tier: 'space_l1' }
  );
  assert.equal(metrics32700.minSeriesOhm, 0);
  assert.ok(metrics32700.esrMohm < metrics55365.esrMohm, `Expected 32700 ESR (${metrics32700.esrMohm}) < 55365 ESR (${metrics55365.esrMohm})`);

  const parsed123Bom = Cap.parseCapacitorBomEntry('C10, ' + pin123.pin + ', 2');
  assert.equal(parsed123Bom.spec, '123');
  assert.equal(parsed123Bom.caseId, '0805');
  assert.equal(parsed123Bom.pf, 10000);
  const parsed32700Bom = Cap.parseCapacitorBomEntry('C11, ' + pin32700.pin + ', 1');
  assert.equal(parsed32700Bom.spec, '32700');
  assert.equal(parsed32700Bom.caseId, 'CWR-X');
  assert.equal(parsed32700Bom.pf, 47000000);
  assert.ok(Cap.getCellAvailability('0805', 50, 10000).some((e) => e.specId === '123' && e.vendors.length >= 1));
  assert.ok(Cap.getCellAvailability('CWR-G', 15, 47000000).some((e) => e.specId === '32700' && e.vendors.length >= 1));

  // Feature #3: Statistical Monte Carlo PDN Yield Simulator
  const pdnMcSim = Cap.synthesizeDecouplingSolutions(CapDecoupling.PDN_RAIL_PRESETS[1]);
  const mcA = Cap.computeMonteCarloPdnYield(pdnMcSim.strategies[0].bom, {
    runs: 500,
    seed: 1337,
    zTargetOhm: pdnMcSim.targetZOhm,
    fMinHz: pdnMcSim.fMinHz,
    fMaxHz: pdnMcSim.fMaxHz,
    mountEslNh: 0.45,
    tier: 'space_l1',
    ambientC: 85
  });
  const mcB = Cap.computeMonteCarloPdnYield(pdnMcSim.strategies[0].bom, {
    runs: 500,
    seed: 1337,
    zTargetOhm: pdnMcSim.targetZOhm,
    fMinHz: pdnMcSim.fMinHz,
    fMaxHz: pdnMcSim.fMaxHz,
    mountEslNh: 0.45,
    tier: 'space_l1',
    ambientC: 85
  });
  assert.equal(mcA.runs, 500);
  assert.equal(mcA.p50MaxZOhm, mcB.p50MaxZOhm);
  assert.equal(mcA.p99MaxZOhm, mcB.p99MaxZOhm);
  assert.ok(mcA.p50MaxZOhm <= mcA.p95MaxZOhm && mcA.p95MaxZOhm <= mcA.p99MaxZOhm);
  assert.ok(mcA.passYieldPct >= 0 && mcA.passYieldPct <= 100);
  assert.equal(mcA.histogram.length, 10);
  assert.equal(mcA.histogram.reduce((s, b) => s + b.count, 0), 500);

  // Feature #9: Modular UI controllers & cache manifest wiring
  const pkg3dMod = require(path.join(__dirname, '..', 'DLA MilSpec Finder_files', 'finder-packages-3d.js'));
  const toolsUiMod = require(path.join(__dirname, '..', 'DLA MilSpec Finder_files', 'finder-tools-ui.js'));
  const guidesUiMod = require(path.join(__dirname, '..', 'DLA MilSpec Finder_files', 'finder-guides-ui.js'));
  assert.equal(typeof pkg3dMod.createPackages3dController, 'function');
  assert.equal(typeof toolsUiMod.createToolsController, 'function');
  assert.equal(typeof guidesUiMod.createGuidesController, 'function');
  const htmlSrc = fs.readFileSync(path.join(__dirname, '..', 'DLA MilSpec Finder.html'), 'utf8');
  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  ['finder-packages-3d.js', 'finder-tools-ui.js', 'finder-guides-ui.js'].forEach((modName) => {
    assert.ok(htmlSrc.includes(modName), `Expected ${modName} script tag in DLA MilSpec Finder.html`);
    assert.ok(swSrc.includes(modName), `Expected ${modName} asset in sw.js`);
  });

  // Per-Family Disable / Exclusion Filtering in Component & PDN Trade Studies
  const finderAll = Cap.findMatchingCapacitors({ minEffUf: 22, railV: 10, maxCaseId: 'CWR-X', allowTantalum: true });
  assert.ok(finderAll.some((m) => m.specId === '32700'), 'Expected MIL-PRF-32700 in unfiltered 22uF 10V trade study');
  const finderNo32700 = Cap.findMatchingCapacitors({
    minEffUf: 22,
    railV: 10,
    maxCaseId: 'CWR-X',
    allowedSpecs: { '32535': true, '123': true, '55681': true, S311P829: true, '55365': true, '32700': false }
  });
  assert.ok(finderNo32700.every((m) => m.specId !== '32700'), 'Disabling 32700 must exclude all MIL-PRF-32700 matches');
  assert.ok(finderNo32700.some((m) => m.specId === '55365'), 'Disabling 32700 must keep MIL-PRF-55365 matches');

  const pdnNo32700 = Cap.synthesizeDecouplingSolutions({
    railV: 3.3,
    ripplePct: 3,
    deltaIA: 3,
    fMinKhz: 20,
    fMaxMhz: 100,
    mountEslNh: 0.5,
    tier: 'space_l1',
    allowedSpecs: { '32535': true, '123': true, '55681': true, S311P829: true, '55365': true, '32700': false }
  });
  pdnNo32700.strategies.forEach((st) => {
    assert.ok(st.bom.every((b) => b.specId !== '32700'), `Expected no 32700 in ${st.id} BOM`);
  });
  assert.ok(pdnNo32700.availableBulks.every((b) => b.specId !== '32700'));
  assert.ok(pdnNo32700.availableBulks.some((b) => b.specId === '55365'));

  const bulkSweepNo32700 = Cap.computePdnSensitivitySweep(
    { railV: 3.3, ripplePct: 3, deltaIA: 3, fMinKhz: 20, fMaxMhz: 100, allowedSpecs: { '32700': false } },
    { mode: 'bulk_cap', strategyId: 'ascending_bulk' }
  );
  assert.ok(bulkSweepNo32700.points.every((pt) => !String(pt.bulkPin || '').startsWith('M32700')));

  const ccaNo32700 = Cap.consolidateMultiRailPdn(null, { allowedSpecs: { '32700': false } });
  assert.ok(ccaNo32700.boardBom.every((b) => b.specId !== '32700'));

  const exclState = {
    railV: 3.3,
    ripplePct: 3,
    deltaIA: 3,
    allowedSpecs: { '32535': true, '123': true, '55681': true, S311P829: false, '55365': true, '32700': false }
  };
  const jsonExcl = Cap.serializePdnWorkspaceJson(exclState);
  const parsedExcl = Cap.parsePdnWorkspaceJson(jsonExcl);
  assert.equal(parsedExcl.ok, true);
  assert.equal(parsedExcl.state.allowedSpecs['32700'], false);
  assert.equal(parsedExcl.state.allowedSpecs.S311P829, false);
  assert.equal(parsedExcl.state.allowedSpecs['55365'], true);
  const hashExcl = Cap.encodePdnHashParams(exclState);
  assert.match(hashExcl, /ex:S311P829,32700/);
  const decodedExcl = Cap.decodePdnHashParams(hashExcl);
  assert.equal(decodedExcl.allowedSpecs['32700'], false);
  assert.equal(decodedExcl.allowedSpecs.S311P829, false);
  assert.equal(decodedExcl.allowedSpecs['55365'], true);
});

test('ResDatasheet models MIL-PRF-55342 QPL resistors, 70->150C derating, pulse & PIN encoding (#6)', () => {
  const Res = require(path.join(filesDir, 'res-datasheet.js'));
  assert.equal(Res.RES_CASES.length, 24);
  assert.ok(Array.isArray(Res.RES_FAMILIES) && ['55342', 'vpg_30313x', 'vpg_frsm'].every((id) => Res.RES_FAMILIES.some((f) => f.id === id)));
  assert.equal(Res.encodeRes55342Code(10000, 1), '10E0');
  assert.equal(Res.encodeRes55342Code(49.9, 1), '49D9');
  assert.equal(Res.encodeRes55342Code(100, 0.1), '100A');
  assert.equal(Res.encodeRes55342Code(1e6, 1), '1F00');

  const built = Res.buildRes55342Pin({ caseId: 'RM0603', tcr: 'H', term: 'T', ohms: 10000, tolPct: 1, level: 'T' });
  assert.equal(built.pin, 'M55342H12T10E0T');
  const decoded = Tools.decodePartOrStandardNumber(built.pin, []);
  assert.ok(decoded && /MIL-PRF-55342/.test(decoded.kind));

  const opPass = Res.computeResistorOperatingMetrics(
    { caseId: 'RM0603', tcr: 'H', ohms: 10000, tolPct: 1 },
    { appliedMw: 20, ambC: 85, tier: 'space_l1', pulseMw: 80, pulseMs: 10 }
  );
  assert.equal(opPass.deratingStatus, 'PASS');
  assert.equal(opPass.pulseStatus, 'PASS');
  assert.ok(opPass.eolDriftPct > 1);

  const opFail = Res.computeResistorOperatingMetrics(
    { caseId: 'RM0402', tcr: 'M', ohms: 1000, tolPct: 5 },
    { appliedMw: 45, ambC: 120, tier: 'space_l1', pulseMw: 2000, pulseMs: 100 }
  );
  assert.equal(opFail.deratingStatus, 'FAIL');
  assert.equal(opFail.pulseStatus, 'FAIL');

  const noThick = Res.findMatchingResistors({
    ohms: 10000,
    tolPct: 1,
    appliedMw: 25,
    ambC: 85,
    allowedTcrs: { E: true, H: true, K: true, M: false }
  });
  assert.ok(noThick.length >= 4);
  assert.ok(noThick.every((c) => c.tcrObj.code !== 'M'));

  // Aerospace thermal (vacuum vs air), Voltage/Current input modes, 2s/2p arrays, EOL RSS, Noise, RF & PDF
  const opVac = Res.computeResistorOperatingMetrics(
    { caseId: 'RM0603', tcr: 'E', ohms: 2490, tolPct: 0.1 },
    { inputMode: 'voltage', appliedV: 10, ambC: 85, environment: 'vacuum', tier: 'space_l1' }
  );
  const opAir = Res.computeResistorOperatingMetrics(
    { caseId: 'RM0603', tcr: 'E', ohms: 2490, tolPct: 0.1 },
    { inputMode: 'voltage', appliedV: 10, ambC: 85, environment: 'air', tier: 'space_l1' }
  );
  assert.ok(opVac.hotSpotC > opAir.hotSpotC, `Expected vacuum T_hot (${opVac.hotSpotC}) > air (${opAir.hotSpotC})`);
  assert.ok(opVac.eolRssPct > 0 && opVac.eolRssPct <= opVac.eolWorstCasePct);
  assert.ok(opVac.noise.johnsonNvRtHz > 0 && opVac.noise.excessNoiseDb <= -30);
  assert.ok(opVac.rf.rfBandwidthMhz > 0 && opVac.rf.curve.length >= 20);

  const opCurr = Res.computeResistorOperatingMetrics(
    { caseId: 'RM1206', tcr: 'K', ohms: 10, tolPct: 1 },
    { inputMode: 'current', appliedMa: 100, ambC: 85, environment: 'vacuum', tier: 'space_l1' }
  );
  assert.ok(Math.abs(opCurr.appliedMw - 100) < 0.2);

  // 2s series array for 120V HV bleeder where single RM1206 (V_max=100V, L1=80V) fails
  const hvMatches = Res.findMatchingResistors({
    ohms: 499000,
    tolPct: 1,
    inputMode: 'voltage',
    appliedV: 120,
    ambC: 85,
    environment: 'vacuum',
    allowArray: true,
    maxCaseId: 'RM1206',
    tier: 'space_l1'
  });
  assert.ok(hvMatches.some((m) => m.topology === '2s' && m.qty === 2));

  // VPG Bulk Metal Z-Foil (30313x) and Z1-Foil (FRSM)
  const vpgPin = Res.buildRes55342Pin({
    caseId: '303135',
    tcr: 'Z',
    ohms: 10000,
    tolPct: 0.01,
    term: 'T',
    level: 'T'
  });
  assert.equal(vpgPin.pin, '303135-10K-T-T');
  assert.equal(vpgPin.family, 'vpg_30313x');
  const frsmPin = Res.buildRes55342Pin({
    caseId: 'FRSM1206',
    tcr: 'Z',
    ohms: 10000,
    tolPct: 0.01,
    term: 'T',
    level: 'T'
  });
  assert.equal(frsmPin.pin, '303263-10K-T-T');
  assert.equal(frsmPin.family, 'vpg_frsm');

  const vpgMatches = Res.findMatchingResistors({
    ohms: 10000,
    tolPct: 0.01,
    inputMode: 'voltage',
    appliedV: 5,
    ambC: 70,
    environment: 'vacuum',
    tier: 'space_l1'
  });
  assert.ok(vpgMatches.length >= 2);
  assert.ok(vpgMatches.every((m) => m.cfg.tcr === 'Z' && (m.caseObj.family === 'vpg_30313x' || m.caseObj.family === 'vpg_frsm')));

  const opVpg = Res.computeResistorOperatingMetrics(
    { caseId: 'FRSM1206', tcr: 'Z', ohms: 10000, tolPct: 0.01 },
    { inputMode: 'voltage', appliedV: 5, ambC: 70, environment: 'vacuum', tier: 'space_l1' }
  );
  assert.ok(opVpg.eolRssPct > 0 && opVpg.eolRssPct < 0.05);
  assert.ok(opVpg.noise.excessNoiseDb <= -40);

  const only55342 = Res.findMatchingResistors({
    ohms: 10000,
    tolPct: 0.1,
    inputMode: 'voltage',
    appliedV: 5,
    ambC: 70,
    allowedFamilies: { '55342': true, vpg_30313x: false, vpg_frsm: false }
  });
  assert.ok(only55342.length > 0 && only55342.every((m) => m.caseObj.family === '55342'));

  const PdfReportMod = require(path.join(filesDir, 'pdf-report.js'));
  const resPdf = Res.buildResistorTradeStudyPdfBytes({ ohms: 10000, tolPct: 1, ambC: 85 }, noThick, PdfReportMod);
  assert.ok(resPdf instanceof Uint8Array && resPdf.length > 1500);
  const resPdfAscii = Buffer.from(resPdf).toString('latin1');
  assert.ok(resPdfAscii.startsWith('%PDF-1.4\n'));
  assert.ok(resPdfAscii.trimEnd().endsWith('%%EOF'));
  const resSx = /startxref\s+(\d+)\s+%%EOF/.exec(resPdfAscii);
  assert.ok(resSx);
  assert.equal(resPdfAscii.slice(Number(resSx[1]), Number(resSx[1]) + 4), 'xref');
});

test('ReviewDossier compiles Markdown and valid vector PDF review packages (#7)', () => {
  const Cap = require(path.join(filesDir, 'cap-datasheet.js'));
  const Res = require(path.join(filesDir, 'res-datasheet.js'));
  const PdfReport = require(path.join(filesDir, 'pdf-report.js'));
  const Dossier = require(path.join(filesDir, 'review-dossier.js'));

  const capReport = Cap.buildTradeStudyReportData({ minEffUf: 0.47, railV: 12, maxCaseId: '1206' });
  const pdnResult = Cap.synthesizeDecouplingSolutions({ railV: 3.3, ripplePct: 3, deltaIA: 3, fMinKhz: 20, fMaxMhz: 100 });
  const pdnMc = Cap.computeMonteCarloPdnYield(pdnResult.winner.bom, {
    runs: 200,
    zTargetOhm: pdnResult.zTargetOhm,
    fMinHz: pdnResult.spec.fMinHz,
    fMaxHz: pdnResult.spec.fMaxHz
  });
  const resSnap = Res.getDossierSnapshot();

  const payload = Dossier.collectDossierPayload({
    meta: { program: 'Orion Power CCA', gate: 'CDR', author: 'Test Engineer' },
    include: { capTrade: true, pdn: true, resTrade: true, bomAudit: true, derating: true },
    capSnapshot: { tradeReport: capReport, pdnResult: pdnResult, pdnMc: pdnMc },
    resSnapshot: resSnap,
    bomSnapshot: { baseline: 'space', total: 4, pass: 3, review: 1, flag: 0, rows: [{ partNumber: 'M3253504E2A104KRTB', status: 'pass', governingSpec: 'MIL-PRF-32535', findings: 'QPL Level T' }] },
    deratingSnapshot: { result: { commodity: 'MLCC Ceramic', vRatioPct: 50, pRatioPct: 100, maxAllowedTempC: 110, maxAllowedVoltage: 25, maxAllowedPower: null }, levelLabel: 'Space L1', stress: { overall: 'pass', checks: [{ label: 'Voltage' }] } }
  });
  assert.equal(payload.includedSections.length, 5);

  const md = Dossier.buildReviewDossierMarkdown(payload);
  assert.match(md, /CDR EEE Parts & PDN Review Dossier — Orion Power CCA/);
  assert.match(md, /## 1\. Capacitor Requirement Matcher/);
  assert.match(md, /## 2\. PDN Decoupling Solution/);
  assert.match(md, /## 3\. MIL-PRF-55342 Chip Resistor Trade Study/);
  assert.match(md, /## 4\. BOM Pedigree Audit Summary/);
  assert.match(md, /## 5\. Spaceflight Derating Worksheet/);

  const pdfBytes = Dossier.buildReviewDossierPdfBytes(payload, PdfReport);
  assert.ok(pdfBytes instanceof Uint8Array && pdfBytes.length > 3000);
  const ascii = Buffer.from(pdfBytes).toString('latin1');
  assert.ok(ascii.startsWith('%PDF-1.4\n'));
  assert.ok(ascii.trimEnd().endsWith('%%EOF'));
  const sx = /startxref\s+(\d+)\s+%%EOF/.exec(ascii);
  assert.ok(sx);
  assert.equal(ascii.slice(Number(sx[1]), Number(sx[1]) + 4), 'xref');

  const htmlSrc = fs.readFileSync(path.join(__dirname, '..', 'DLA MilSpec Finder.html'), 'utf8');
  const finderSrc = fs.readFileSync(path.join(__dirname, '..', 'DLA MilSpec Finder_files', 'finder.js'), 'utf8');
  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  ['res-datasheet.js', 'res-advanced.js', 'bom-validator.js', 'review-dossier.js'].forEach((f) => {
    assert.ok(!htmlSrc.includes(f), `Expected ${f} to be lazy-loaded, not eager in DLA MilSpec Finder.html`);
    assert.ok(finderSrc.includes("'" + f + "'"), `Expected ${f} in finder.js LAZY_MODULE_BUNDLES`);
    assert.ok(swSrc.includes(f), `Expected ${f} in sw.js`);
  });
});

test('ResAdvanced models Reverse PIN decoding, Critical Resistance, Voltage Divider self-heating & Monte Carlo WCCA', () => {
  const Res = require(path.join(filesDir, 'res-datasheet.js'));
  const Adv = require(path.join(filesDir, 'res-advanced.js'));

  // 1. Reverse PIN Decoder & Cross-References
  const d1 = Adv.decodeResistorPin('M55342H12T10E0T', Res);
  assert.equal(d1.ok, true);
  assert.equal(d1.caseObj.id, 'RM0603');
  assert.equal(d1.tcr, 'H');
  assert.equal(d1.ohms, 10000);
  assert.equal(d1.tolPct, 1);
  assert.equal(d1.inQplRange, true);

  const d2 = Adv.decodeResistorPin('M55342K07B499ET', Res);
  assert.equal(d2.ok, true);
  assert.equal(d2.caseObj.id, 'RM1206');
  assert.equal(d2.ohms, 499000);
  assert.ok(d2.crossRefs.length >= 1);

  const d3 = Adv.decodeResistorPin('303135-10K-T-T', Res);
  assert.equal(d3.ok, true);
  assert.equal(d3.family, 'vpg_30313x');
  assert.equal(d3.ohms, 10000);
  assert.equal(d3.tolPct, 0.01);
  assert.ok(d3.crossRefs.some((x) => x.family === 'vpg_frsm' || x.family === '55342'));

  const d4 = Adv.decodeResistorPin('FRSM1206-10K-T', Res);
  assert.equal(d4.ok, true);
  assert.equal(d4.family, 'vpg_frsm');
  assert.equal(d4.caseObj.id, 'FRSM1206');

  const dBad = Adv.decodeResistorPin('INVALID-PIN-999', Res);
  assert.equal(dBad.ok, false);

  // 2. Critical Resistance Analysis (RM1206: P70=250mW, Vmax=100V -> R_crit_nom = 40k Ohm)
  const critLow = Adv.computeCriticalResistanceAnalysis(
    { caseId: 'RM1206', tcr: 'E', ohms: 1000, tolPct: 0.1 },
    { inputMode: 'power', appliedMw: 50, ambC: 70, environment: 'vacuum', tier: 'space_l1' },
    Res
  );
  assert.equal(critLow.rCritNomOhm, 40000);
  assert.equal(critLow.regime, 'power_limited');
  assert.equal(critLow.caseTable.length, 24);
  assert.equal(critLow.curve.length, 41);

  const critHigh = Adv.computeCriticalResistanceAnalysis(
    { caseId: 'RM1206', tcr: 'E', ohms: 1000000, tolPct: 0.1 },
    { inputMode: 'voltage', appliedV: 50, ambC: 70, environment: 'vacuum', tier: 'space_l1' },
    Res
  );
  assert.equal(critHigh.regime, 'voltage_limited');
  assert.ok(critHigh.pUtilizationCapPct < 10);

  // 3. Precision Voltage Divider & Differential Self-Heating
  const div = Adv.synthesizeVoltageDivider(
    { vIn: 28, vOutTarget: 3.3, targetCurrentMa: 1.0, ambC: 70, tempSwingC: 55, environment: 'vacuum', caseId: 'RM0603', tcr: 'E', tolPct: 0.1 },
    Res
  );
  assert.ok(Math.abs(div.active.vOutActual - 3.3) / 3.3 < 0.005);
  assert.ok(div.active.diffSelfHeatC > 0);
  assert.equal(div.comparisons.length, 4);
  const thickCmp = div.comparisons[0];
  const foilCmp = div.comparisons[2];
  assert.ok(foilCmp.ratioEolRssPct < thickCmp.ratioEolRssPct);

  // 4. Monte Carlo EOL & WCCA Simulator
  const mcA = Adv.runResistorMonteCarlo(
    { caseId: 'RM0603', tcr: 'E', ohms: 10000, tolPct: 0.1 },
    { inputMode: 'power', appliedMw: 25, ambC: 85, environment: 'vacuum', tier: 'space_l1' },
    { trials: 2000, seed: 55342, tMinC: -40, tMaxC: 85, budgetPct: 0.5 },
    Res
  );
  const mcB = Adv.runResistorMonteCarlo(
    { caseId: 'RM0603', tcr: 'E', ohms: 10000, tolPct: 0.1 },
    { inputMode: 'power', appliedMw: 25, ambC: 85, environment: 'vacuum', tier: 'space_l1' },
    { trials: 2000, seed: 55342, tMinC: -40, tMaxC: 85, budgetPct: 0.5 },
    Res
  );
  assert.equal(mcA.meanPct, mcB.meanPct);
  assert.equal(mcA.stdPct, mcB.stdPct);
  assert.equal(mcA.bins.reduce((s, b) => s + b.count, 0), 2000);
  assert.ok(mcA.evaHiPct >= mcA.sigma3HiPct);

  const mcFoil = Adv.runResistorMonteCarlo(
    { caseId: 'FRSM1206', tcr: 'Z', ohms: 10000, tolPct: 0.01 },
    { inputMode: 'power', appliedMw: 25, ambC: 85, environment: 'vacuum', tier: 'space_l1' },
    { trials: 2000, seed: 55342, tMinC: -40, tMaxC: 85, budgetPct: 0.05 },
    Res
  );
  assert.ok(mcFoil.stdPct < mcA.stdPct);
});

test('BomValidator decodes Capacitor/Resistor PINs, catches config errors, and flags board-level BOM traps', () => {
  const BomVal = require(path.join(filesDir, 'bom-validator.js'));

  // 1. Valid Resistor & Capacitor decoding
  const rOk = BomVal.validatePartNumber('M55342H12T10E0T', { baseline: 'space' });
  assert.equal(rOk.ok, true);
  assert.equal(rOk.commodity, 'resistor');
  assert.equal(rOk.valueNum, 10000);
  assert.match(rOk.description, /RES, CHIP, 10 kΩ/);

  const vpgOk = BomVal.validatePartNumber('303135-10K-T-T', { baseline: 'space' });
  assert.equal(vpgOk.ok, true);
  assert.equal(vpgOk.commodity, 'resistor');
  assert.match(vpgOk.description, /BULK METAL® FOIL/);

  const cdrOk = BomVal.validatePartNumber('CDR31BX103AKSS', { baseline: 'space' });
  assert.equal(cdrOk.ok, true);
  assert.equal(cdrOk.commodity, 'capacitor');
  assert.equal(cdrOk.valueNum, 10000);
  assert.match(cdrOk.description, /CAP, CERAMIC MLCC, 10 nF/);

  const m32Ok = BomVal.validatePartNumber('M3253504E2A104KRTB', { baseline: 'space' });
  assert.equal(m32Ok.ok, true);
  assert.equal(m32Ok.commodity, 'capacitor');
  assert.equal(m32Ok.valueNum, 100000);

  const cwrOk = BomVal.validatePartNumber('CWR11HK106KBA', { baseline: 'space' });
  assert.equal(cwrOk.ok, true);
  assert.equal(cwrOk.commodity, 'capacitor');
  assert.match(cwrOk.description, /TANTALUM/);

  // 2. Configuration error checks
  const badTolThick = BomVal.validatePartNumber('M55342K12B10B0T', { baseline: 'space' });
  assert.equal(badTolThick.ok, false);
  assert.ok(badTolThick.errors.some((e) => /Thick Film/i.test(e)));

  const badRange = BomVal.validatePartNumber('M55342H12T99F0T', { baseline: 'space' });
  assert.equal(badRange.ok, false);
  assert.ok(badRange.errors.some((e) => /Out of QPL range/i.test(e)));

  const badTcr = BomVal.validatePartNumber('M55342X12T10E0T', { baseline: 'space' });
  assert.equal(badTcr.ok, false);
  assert.ok(badTcr.errors.some((e) => /Invalid TCR/i.test(e)));

  const badCdrCap = BomVal.validatePartNumber('CDR31BP104AKSS', { baseline: 'space' });
  assert.equal(badCdrCap.ok, false);

  const cotsCap = BomVal.validatePartNumber('GRM188R71H104KA93D', { baseline: 'space' });
  assert.equal(cotsCap.ok, true);
  assert.ok(cotsCap.warnings.some((w) => /Commercial COTS/i.test(w)));

  // 3. Board-level traps (duplicate RefDes, commodity mismatch, qty mismatch, duplicate PIN, redundant values, near-value, mixed pedigree/term)
  const trapBom = [
    'RefDes,Part Number,Qty',
    '"R1-R3",M55342H12T10E0T,3',
    'R3,M55342H12T10E0T,2',
    'R4,303135-10K-T-T,1',
    'R5,M55342H12T9E76T,1',
    'R6,M55342H12W10E0M,1',
    'C1,M55342E07T49D9T,1',
    'C2,CDR31BX103AKSS,1'
  ].join('\n');

  const rpt = BomVal.validateBom(trapBom, { baseline: 'space' });
  const trapIds = rpt.traps.map((t) => t.id);
  [
    'duplicate_refdes',
    'refdes_commodity_mismatch',
    'qty_refdes_mismatch',
    'duplicate_pin_row',
    'redundant_value',
    'near_value_proliferation',
    'mixed_pedigree',
    'mixed_termination'
  ].forEach((expectedId) => {
    assert.ok(trapIds.includes(expectedId), `Expected trap ${expectedId} in ${trapIds.join(', ')}`);
  });

  const csvOut = BomVal.exportBomValidationCsv(rpt);
  const mdOut = BomVal.exportBomValidationMarkdown(rpt);
  assert.match(csvOut, /M55342H12T10E0T/);
  assert.match(mdOut, /# BOM Validation & Verification Report/);

  // 4. Auto-fix suggestions, Axial/Power MIL, Deep COTS, Health Score, Consolidation & PDF
  assert.equal(badTolThick.suggestedFix?.pin, 'M55342E12B10B0T');
  assert.equal(cwrOk.suggestedFix?.pin, 'CWR11HK106KTA');
  assert.equal(cotsCap.valueNum, 100000);
  assert.equal(cotsCap.voltage, 50);
  assert.match(cotsCap.suggestedFix?.pin || '', /^M32535/);

  const rnc = BomVal.validatePartNumber('RNC55H1002FS', { baseline: 'space' });
  assert.equal(rnc.ok, true);
  assert.equal(rnc.valueNum, 10000);
  assert.match(rnc.description, /AXIAL HERMETIC METAL FILM/);

  const crcw = BomVal.validatePartNumber('CRCW060310K0FKEA', { baseline: 'space' });
  assert.equal(crcw.ok, true);
  assert.equal(crcw.valueNum, 10000);
  assert.match(crcw.suggestedFix?.pin || '', /^M55342H12T10E0T/);

  const divBom = [
    'RefDes,Part Number,Qty',
    'C1,M3253504E2A104KRTB,1',
    'C2,M3253506B1B104KZTB,1',
    'R1,M55342K12T100ET,1'
  ].join('\n');
  const divRpt = BomVal.validateBom(divBom, { baseline: 'space' });
  const divIds = divRpt.traps.map((t) => t.id);
  assert.ok(divIds.includes('voltage_diversity'));
  assert.ok(divIds.includes('critical_resistance_notice'));
  assert.ok(divRpt.summary.healthScore >= 0 && divRpt.summary.healthScore <= 100);
  assert.match(divRpt.summary.grade, /^[ABCDF]$/);

  const consolidatedCsv = BomVal.buildConsolidatedBomCsv(rpt, { applyFixes: true });
  assert.match(consolidatedCsv, /^RefDes,Part Number,Qty/m);
  const bomPdf = BomVal.buildBomValidationPdfBytes(rpt);
  assert.ok(bomPdf instanceof Uint8Array && bomPdf.length > 1500);
  const bomPdfAscii = Buffer.from(bomPdf).toString('latin1');
  assert.ok(bomPdfAscii.startsWith('%PDF-1.4\n'));
  assert.ok(bomPdfAscii.trimEnd().endsWith('%%EOF'));
  const bomSx = /startxref\s+(\d+)\s+%%EOF/.exec(bomPdfAscii);
  assert.ok(bomSx);
  assert.equal(bomPdfAscii.slice(Number(bomSx[1]), Number(bomSx[1]) + 4), 'xref');
});

test('ReviewDossier aggregates and exports all 11 EEE Parts Control Board sections (Markdown + PDF)', () => {
  const ReviewDossier = require(path.join(filesDir, 'review-dossier.js'));
  const PdfReport = require(path.join(filesDir, 'pdf-report.js'));

  const payload = ReviewDossier.collectDossierPayload({
    meta: { program: 'Orion PSU', gate: 'CDR', author: 'Parts Eng' },
    include: {
      bomValidator: true,
      precapLot: true,
      faMrb: true,
      dpaMetal: true,
      thermal: true,
      mslBake: true
    },
    bomValSnapshot: {
      hasData: true,
      baseline: 'space',
      summary: { totalLines: 10, totalParts: 20, validCount: 8, warningCount: 1, errorCount: 1, healthScore: 82, grade: 'B' },
      topFindings: [{ refDes: 'U1', partNumber: 'BADPIN', status: 'error', message: 'Invalid class' }]
    },
    precapSnapshot: {
      hasData: true,
      profileId: 'hybrid_38534',
      profileLabel: 'MIL-PRF-38534 Class K',
      lotId: 'LOT-2409',
      inspector: 'J. Doe',
      summary: { total: 40, pass: 38, fail: 1, na: 1 },
      failedItems: [{ id: 'DIE-01', method: 'TM 2017', title: 'Die Crack', note: 'Edge chip' }]
    },
    faSnapshot: {
      hasData: true,
      scenarioId: 'mlcc-flex-crack',
      scenarioTitle: 'MLCC Flex Cracking',
      completedCount: 4,
      totalSteps: 7,
      violationsCount: 1,
      mrb: { ncrId: 'NCR-99', partLot: 'C1210' },
      disposition: { disposition: 'HOLD / LOT SCREEN', riskScore: 78, severityTone: 'blocker', affectedPct: 8 }
    },
    dpaMetalSnapshot: {
      hasData: true,
      alloy: 'Al-1%Si',
      stepCoveragePct: 38,
      tm2018LimitPct: 50,
      tm2018VisualPass: false,
      jAvgACm2: 120000,
      jRmsACm2: 140000,
      mtfThinYears: 85,
      disposition: 'CONDITIONAL',
      dispositionLabel: 'MRB CONDITIONAL'
    },
    thermalSnapshot: {
      hasData: true,
      presetName: '20-LD Ceramic QFP',
      mode: 'psi_jt',
      powerW: 3.5,
      tAmbientC: 70,
      tjC: 118,
      marginC: -8,
      deratingLimitC: 110,
      disposition: 'FAIL',
      rEffective: 13.7
    },
    mslSnapshot: {
      hasData: true,
      msl: '3',
      thickness: 'mid',
      carrierType: 'tray',
      hicStatus: 'pink',
      exposureHr: 220,
      remainingHr: 0,
      bakeHours: 48,
      status: 'BAKE REQUIRED',
      popcorningRisk: 'HIGH',
      bakeScheduleAll: { t125: 48, t90: 96, t40: 600 }
    }
  });

  assert.equal(payload.includedSections.length, 6);
  assert.ok(payload.openRisks.length >= 6);
  assert.match(payload.overallReadiness, /ACTION ITEMS OPEN/);

  const md = ReviewDossier.buildReviewDossierMarkdown(payload);
  assert.match(md, /## 6\. BOM Validator & Part Decoder Summary/);
  assert.match(md, /## 7\. Pre-Cap Visual Inspection Lot Disposition/);
  assert.match(md, /## 8\. Failure Analysis \(FA\) \/ 8D MRB Summary/);
  assert.match(md, /## 9\. DPA Thinning Metal Step-Coverage/);
  assert.match(md, /## 10\. Microcircuit Thermal Junction \(T_J\) Analysis/);
  assert.match(md, /## 11\. MSL Floor-Life & J-STD-033 Bake Schedule/);

  const pdfBytes = ReviewDossier.buildReviewDossierPdfBytes(payload, PdfReport);
  assert.ok(pdfBytes.length > 1500);
  const header = Buffer.from(pdfBytes.slice(0, 8)).toString('ascii');
  assert.ok(header.startsWith('%PDF-1.'));
});

test('QplSupplyRisk and BomValidator flag single-source QPL parts and persisted/injected GIDEP alerts', () => {
  const QplSupplyRisk = require(path.join(filesDir, 'qpl-supply-risk.js'));
  const CapData = require(path.join(filesDir, 'cap-data.js'));
  const ResDatasheet = require(path.join(filesDir, 'res-datasheet.js'));
  const BomValidator = require(path.join(filesDir, 'bom-validator.js'));

  const vpg = QplSupplyRisk.assessQplSupplyRisk('303135-10K-T-T', null, { CapData, ResDatasheet });
  assert.equal(vpg.isSingleSource, true);
  assert.equal(vpg.supplierCount, 1);

  const presidio = QplSupplyRisk.assessQplSupplyRisk('G311P829AFX105K5N1', null, { CapData, ResDatasheet });
  assert.equal(presidio.isSingleSource, true);
  assert.equal(presidio.supplierCount, 1);

  const m55342 = QplSupplyRisk.assessQplSupplyRisk('M55342H12T10E0T', null, { CapData, ResDatasheet });
  assert.equal(m55342.isSingleSource, false);
  assert.ok(m55342.supplierCount > 1);

  const cdr = QplSupplyRisk.assessQplSupplyRisk('CDR31BX103AKSS', null, { CapData, ResDatasheet });
  assert.equal(cdr.isSingleSource, false);
  assert.ok(cdr.supplierCount > 1);

  const bomReport = BomValidator.validateBom(
    'RefDes,Part Number,Qty\nR1,303135-10K-T-T,1\nR2,M55342H12T10E0T,1',
    {
      baseline: 'space',
      obsolescenceNotes: {
        '303135-10K-T-T': { status: 'gidep', refId: 'GIDEP-2026-77', note: 'Hold lot pending disposition' }
      }
    },
    { QplSupplyRisk, CapData, ResDatasheet }
  );
  assert.equal(bomReport.rows.length, 2);
  assert.equal(bomReport.rows[0].qplSupply.isSingleSource, true);
  assert.equal(bomReport.rows[0].obsolescenceNote.refId, 'GIDEP-2026-77');
  assert.equal(bomReport.rows[1].qplSupply.isSingleSource, false);
  assert.ok(bomReport.traps.some((t) => t.id === 'single_source_qpl'));
  assert.ok(bomReport.traps.some((t) => t.id === 'obsolescence_gidep_alert'));
});

test('ReviewDossier conditionally includes Section 12 Lessons Learned Checklist only when pinned lessons exist', () => {
  const ReviewDossier = require(path.join(filesDir, 'review-dossier.js'));
  const PdfReport = require(path.join(filesDir, 'pdf-report.js'));

  const baseInput = {
    meta: { program: 'Lunar Relay', gate: 'CDR', author: 'EEE Lead' },
    include: { bomAudit: true, lessonsLearned: true },
    bomSnapshot: { baseline: 'space', total: 2, pass: 2, review: 0, flag: 0 }
  };

  const withoutLessons = ReviewDossier.collectDossierPayload(Object.assign({}, baseInput, { lessonsSnapshot: null }));
  assert.deepEqual(withoutLessons.includedSections, ['BOM Pedigree Audit']);
  assert.equal(withoutLessons.openRisks.length, 0);
  const mdAbsent = ReviewDossier.buildReviewDossierMarkdown(withoutLessons);
  assert.doesNotMatch(mdAbsent, /## 12\. Lessons Learned/);

  const withLessons = ReviewDossier.collectDossierPayload(Object.assign({}, baseInput, {
    lessonsSnapshot: {
      hasData: true,
      pinnedCount: 2,
      criticalCount: 1,
      highCount: 1,
      updatedAt: '2026-12-14T12:00:00Z',
      items: [
        {
          file_hash: 'aa'.repeat(16),
          title: 'MLCC Flex Cracking During Depaneling',
          severity: 'critical',
          lifecycle_phase: 'PDR',
          affected_specs: ['MIL-PRF-32535'],
          review_check: 'Enforce 5mm keep-out and router depaneling'
        },
        {
          file_hash: 'bb'.repeat(16),
          title: 'TM 1019 ELDRS Bipolar Screening',
          severity: 'high',
          lifecycle_phase: 'PDR',
          affected_specs: ['MIL-STD-883 TM 1019'],
          review_check: 'Confirm 10 mrad/s RLAT lot data'
        }
      ]
    }
  }));

  assert.deepEqual(withLessons.includedSections, ['BOM Pedigree Audit', 'Lessons Learned Checklist']);
  assert.equal(withLessons.openRisks.length, 1);
  assert.match(withLessons.openRisks[0], /CRITICAL lesson\(s\)/);
  assert.match(withLessons.overallReadiness, /ACTION ITEMS OPEN/);

  const mdPresent = ReviewDossier.buildReviewDossierMarkdown(withLessons);
  assert.match(mdPresent, /## 12\. Lessons Learned Design Review Checklist/);
  assert.match(mdPresent, /MLCC Flex Cracking During Depaneling/);
  assert.match(mdPresent, /MIL-PRF-32535/);

  const pdfBytes = ReviewDossier.buildReviewDossierPdfBytes(withLessons, PdfReport);
  assert.ok(pdfBytes instanceof Uint8Array && pdfBytes.length > 1500);
  const ascii = Buffer.from(pdfBytes).toString('latin1');
  assert.ok(ascii.startsWith('%PDF-1.4\n'));
  assert.ok(ascii.trimEnd().endsWith('%%EOF'));
  assert.match(ascii, /12\. Lessons Learned Design Review Checklist/);
});
