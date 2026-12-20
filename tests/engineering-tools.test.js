'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const { filesDir, Tools, Utils, Data, loadBrowserScript, sampleIndex } = require('./helpers/eng-tools-fixture');

test('extractStandardCallouts extracts and deduplicates callouts across ecosystems', () => {
  const text = `
    Build PCB per IPC-A-610H and IPC-A-610H.
    Use microcircuit 5962R0421501VXC per MIL-PRF-38535L.
    Bake per J-STD-020E, test per JESD22-A104F.01, workmanship per NASA-STD-8739.1B.
    Also cite ANSI/ESD S20.20-2021 and AEC-Q100.
  `;
  const callouts = Tools.extractStandardCallouts(text);
  const keys = callouts.map((c) => c.key);

  assert.ok(keys.includes('IPC-A-610H'));
  assert.ok(keys.includes('5962R0421501VXC'));
  assert.ok(keys.includes('MIL-PRF-38535L'));
  assert.ok(keys.includes('J-STD-020E'));
  assert.ok(keys.includes('JESD22-A104F.01'));
  assert.ok(keys.includes('NASA-STD-8739.1B'));
  assert.ok(keys.includes('ANSI/ESD S20.20-2021'));
  assert.ok(keys.includes('AEC-Q100'));

  const ipcEntry = callouts.find((c) => c.key === 'IPC-A-610H');
  assert.equal(ipcEntry.count, 2);
});

test('auditCallouts resolves SMD PINs, flags older revisions and rescinded docs, and reports unmatched', () => {
  const callouts = [
    { raw: '5962R0421501VXC', count: 1 },
    { raw: 'J-STD-020E', count: 1 },
    { raw: 'MIL-PRF-38535L', count: 1 },
    { raw: 'JESD22-A104F.01', count: 1 },
    { raw: 'JESD1-OLD', count: 1 },
    { raw: 'MIL-STD-99999', count: 1 }
  ];
  const audit = Tools.auditCallouts(callouts, sampleIndex);

  assert.equal(audit.summary.total, 6);
  const byRaw = new Map(audit.items.map((i) => [i.raw, i]));

  assert.equal(byRaw.get('5962R0421501VXC').status, 'matched');
  assert.equal(byRaw.get('5962R0421501VXC').match.number, '5962-04215');

  assert.equal(byRaw.get('J-STD-020E').status, 'warning');
  assert.match(byRaw.get('J-STD-020E').note, /J-STD-020F/);

  assert.equal(byRaw.get('MIL-PRF-38535L').status, 'warning');
  assert.match(byRaw.get('MIL-PRF-38535L').note, /Rev M/);

  assert.equal(byRaw.get('JESD22-A104F.01').status, 'matched');

  assert.equal(byRaw.get('JESD1-OLD').status, 'warning');
  assert.match(byRaw.get('JESD1-OLD').note, /Rescinded/i);

  assert.equal(byRaw.get('MIL-STD-99999').status, 'unmatched');
});

test('decodePartOrStandardNumber decodes DLA SMD PINs, JAN M38510, Mil-Spec, IPC, JEDEC, and NASA', () => {
  const smd = Tools.decodePartOrStandardNumber('5962R0421501VXC', sampleIndex);
  assert.equal(smd.baseNumber, '5962-04215');
  assert.equal(smd.segments.length, 7);
  assert.match(smd.segments[1].meaning, /100 krad/);
  assert.match(smd.segments[4].meaning, /Class V/);
  assert.equal(smd.catalogMatch.number, '5962-04215');

  const jan = Tools.decodePartOrStandardNumber('M38510/10101BCA', sampleIndex);
  assert.equal(jan.segments.length, 6);
  assert.match(jan.segments[3].meaning, /Class B/);
  assert.equal(jan.catalogMatch.number, 'MIL-PRF-38535');

  const mil = Tools.decodePartOrStandardNumber('MIL-PRF-38535M', sampleIndex);
  assert.equal(mil.baseNumber, 'MIL-PRF-38535');
  assert.equal(mil.segments[mil.segments.length - 1].code, 'M');

  const ipc = Tools.decodePartOrStandardNumber('IPC-A-610H', sampleIndex);
  assert.equal(ipc.baseNumber, 'IPC-A-610');
  assert.equal(ipc.catalogMatch.number, 'IPC-A-610');

  const jedec = Tools.decodePartOrStandardNumber('JESD22-A104F.01', sampleIndex);
  assert.match(jedec.segments[2].meaning, /Environmental/);

  const nasa = Tools.decodePartOrStandardNumber('NASA-STD-8739.1B', sampleIndex);
  assert.equal(nasa.baseNumber, 'NASA-STD-8739.1');
  assert.equal(nasa.catalogMatch.number, 'NASA-STD-8739.1');
});

test('indexLocalPdfFiles and matchLocalPdf index PDFs and match by exact and base standard numbers', () => {
  const vault = Tools.indexLocalPdfFiles([
    { name: 'IPC-A-610H_Acceptability.pdf', path: 'IPC/IPC-A-610H_Acceptability.pdf' },
    { name: '5962-04215.pdf', path: 'DLA/5962-04215.pdf' },
    { name: 'MIL-PRF-38535M.pdf', path: 'DLA/MIL-PRF-38535M.pdf' },
    { name: 'notes.txt', path: 'notes.txt' } // non-PDF must be ignored
  ]);

  assert.equal(vault.count, 3);
  assert.equal(Tools.matchLocalPdf('IPC-A-610', vault).name, 'IPC-A-610H_Acceptability.pdf');
  assert.equal(Tools.matchLocalPdf('IPC-A-610H', vault).name, 'IPC-A-610H_Acceptability.pdf');
  assert.equal(Tools.matchLocalPdf('5962-04215', vault).name, '5962-04215.pdf');
  assert.equal(Tools.matchLocalPdf('MIL-PRF-38535', vault).name, 'MIL-PRF-38535M.pdf');
  assert.equal(Tools.matchLocalPdf('IPC-9999', vault), null);
});

test('filterGlossary prioritizes exact acronym match and supports category + keyword filtering', () => {
  const eldrs = Tools.filterGlossary(Data.ENGINEERING_GLOSSARY, 'ELDRS', 'all');
  assert.ok(eldrs.length >= 1);
  assert.equal(eldrs[0].term, 'ELDRS');

  const pind = Tools.filterGlossary(Data.ENGINEERING_GLOSSARY, 'PIND', 'all');
  assert.equal(pind.length, 1);
  assert.equal(pind[0].term, 'PIND');

  const radOnly = Tools.filterGlossary(Data.ENGINEERING_GLOSSARY, '', 'Space & Radiation');
  assert.ok(radOnly.length >= 4);
  assert.ok(radOnly.every((g) => g.category === 'Space & Radiation'));
});

test('filterTestMatcher matches failure symptoms, environments, and domains', () => {
  const blackPad = Tools.filterTestMatcher(Data.FAILURE_TEST_MATCHER, 'black pad', 'all');
  assert.equal(blackPad.length, 1);
  assert.ok(blackPad[0].standards.some((s) => s.number === 'IPC-4552'));

  const popcorn = Tools.filterTestMatcher(Data.FAILURE_TEST_MATCHER, 'popcorn', 'all');
  assert.equal(popcorn.length, 1);
  assert.ok(popcorn[0].standards.some((s) => s.number === 'J-STD-020F'));

  const byDomain = Tools.filterTestMatcher(Data.FAILURE_TEST_MATCHER, '', 'Space & Radiation');
  assert.ok(byDomain.length >= 2);
  assert.ok(byDomain.every((m) => m.category === 'Space & Radiation'));
});

test('buildDlaAuthorityGuide covers all 16 distinct document types in DLA catalog-data.js', () => {
  const dlaWin = loadBrowserScript('catalog-data.js');
  const guide = Tools.buildDlaAuthorityGuide(Data.DLA_DOCUMENT_AUTHORITY, dlaWin.DLA_CATALOG);

  const catalogTypes = new Set(dlaWin.DLA_CATALOG.map((d) => d.type));
  const guideTypes = new Set(guide.map((g) => g.type));

  assert.equal(catalogTypes.size, 16);
  assert.equal(guideTypes.size, 16);
  for (const t of catalogTypes) {
    assert.ok(guideTypes.has(t), `Missing DLA document type in DLA_DOCUMENT_AUTHORITY: ${t}`);
  }

  const totalCounted = guide.reduce((sum, item) => sum + item.count, 0);
  assert.equal(totalCounted, dlaWin.DLA_CATALOG.length);
  assert.ok(guide.every((item) => item.count > 0));
});

test('STATIC_INDUSTRY_REFERENCES covers groups #1-#5 with valid URLs and known categories', () => {
  const validCategories = new Set(Data.INDUSTRY_CATEGORIES);
  assert.ok(Data.STATIC_INDUSTRY_REFERENCES.length >= 123);
  const numbers = new Set();

  for (const ref of Data.STATIC_INDUSTRY_REFERENCES) {
    assert.ok(ref.number && ref.title && ref.summary && ref.publisher, `Incomplete ref: ${JSON.stringify(ref)}`);
    assert.ok(validCategories.has(ref.category), `Unknown category "${ref.category}" on ${ref.number}`);
    assert.ok(Utils.isWebUrl(ref.url), `Invalid or unsafe URL "${ref.url}" on ${ref.number}`);
    assert.ok(!numbers.has(ref.number), `Duplicate industry reference number: ${ref.number}`);
    numbers.add(ref.number);
  }

  for (const required of [
    'MIL-STD-810H', 'MIL-STD-461G', 'MIL-STD-464D', 'MIL-STD-704F', 'MIL-STD-1275F',
    'SAE AS5553', 'SAE AS6171B', 'SAE AS9100D', 'SAE AS9102C', 'SAE GEIA-STD-0005-1B',
    'RTCA DO-160G', 'RTCA DO-254', 'RTCA DO-178C', 'SAE ARP4754B', 'SAE ARP4761A',
    'NASA EEE-INST-002', 'ECSS-Q-ST-60C Rev.4', 'ECSS-Q-ST-60-13C Rev.2', 'ESA ESCC Specifications (ESCIES)',
    'AEC-Q102', 'AEC-Q103', 'AEC-Q104', 'AEC-Q006', 'AEC-Q007',
    'ISO 26262:2018', 'ISO 21448:2022', 'ISO/SAE 21434:2021', 'ISO 16750', 'ISO 7637',
    'SLYT532J', 'SLYT639', 'SPRA953', 'SSZB130', 'SPRABY3', 'SPRAAR7',
    'SNVA020', 'SBOA344', 'ADI AN-202', 'LTC AN70', 'Vishay 53048', 'Infineon SOA', 'ST AN1709', 'NXP AN2321', 'TDK Ferrites AN',
    'IR AN-999', 'AVX Rad-Tol Caps', 'ST AN2984', 'Microchip AC459', 'Frontgrade AN-MEM-004', 'Glenair MIL-Aero Guide'
  ]) {
    assert.ok(numbers.has(required), `Missing expected specification: ${required}`);
  }
});

test('RFP scanner extracts and resolves DoD, SAE, RTCA, ECSS, NASA GSFC, and ISO automotive callouts', () => {
  const industryIndex = Data.STATIC_INDUSTRY_REFERENCES.map((ref) => ({
    source: 'Industry',
    number: ref.number,
    numberCompact: Utils.normalizeUnifiedSearchText(ref.number),
    title: ref.title,
    metadata: `${ref.publisher} · ${ref.category}`,
    url: ref.url
  }));

  const text = `
    Environmental per MIL-STD-810H and DO-160G.
    Counterfeit control per AS5553 and AS6171B; FAIR per AS9102B.
    Space EEE parts per EEE-INST-002 and ECSS-Q-ST-60C.
    Automotive safety per ISO 26262-5:2018, ISO/SAE 21434, and AEC-Q103-002.
  `;
  const callouts = Tools.extractStandardCallouts(text);
  const audit = Tools.auditCallouts(callouts, industryIndex);
  const byRaw = new Map(audit.items.map((i) => [i.raw, i]));

  assert.equal(byRaw.get('MIL-STD-810H').status, 'matched');
  assert.equal(byRaw.get('DO-160G').status, 'matched');
  assert.equal(byRaw.get('DO-160G').match.number, 'RTCA DO-160G');
  assert.equal(byRaw.get('AS5553').status, 'matched');
  assert.equal(byRaw.get('AS5553').match.number, 'SAE AS5553');
  assert.equal(byRaw.get('AS9102B').status, 'warning');
  assert.equal(byRaw.get('AS9102B').match.number, 'SAE AS9102C');
  assert.equal(byRaw.get('EEE-INST-002').status, 'matched');
  assert.equal(byRaw.get('EEE-INST-002').match.number, 'NASA EEE-INST-002');
  assert.equal(byRaw.get('ECSS-Q-ST-60C').status, 'matched');
  assert.equal(byRaw.get('ISO 26262-5:2018').status, 'matched');
  assert.equal(byRaw.get('ISO/SAE 21434').status, 'matched');
  assert.equal(byRaw.get('AEC-Q103-002').status, 'matched');
  assert.equal(byRaw.get('AEC-Q103-002').match.number, 'AEC-Q103');
});

test('expanded test matcher and glossary cover tin whiskers, counterfeit parts, EMI, ASIL, and DAL', () => {
  assert.equal(Tools.filterTestMatcher(Data.FAILURE_TEST_MATCHER, 'tin whisker', 'all').length, 1);
  assert.equal(Tools.filterTestMatcher(Data.FAILURE_TEST_MATCHER, 'counterfeit', 'all').length, 1);
  assert.equal(Tools.filterTestMatcher(Data.FAILURE_TEST_MATCHER, 'load dump', 'all').length, 1);
  assert.equal(Tools.filterGlossary(Data.ENGINEERING_GLOSSARY, 'ASIL', 'all')[0].term, 'ASIL');
  assert.equal(Tools.filterGlossary(Data.ENGINEERING_GLOSSARY, 'DAL', 'all')[0].term, 'DAL');
});

test('IPC_STAGES includes 54 standards and RFP scanner recognizes Space/Auto addenda & IPC-SM-840/T-50', () => {
  const allIpc = Data.IPC_STAGES.flatMap((s) => s.standards.map((entry) => entry[0]));
  assert.equal(allIpc.length, 54);
  for (const expected of [
    'IPC-4761', 'IPC-2612', 'IPC-T-50', 'IPC-6012ES', 'IPC-6012EA',
    'IPC-4554', 'IPC-SM-840', 'IPC-1752A', 'J-STD-001ES', 'J-STD-002',
    'J-STD-003', 'IPC/WHMA-A-620ES', 'IPC-1782', 'IPC-2611'
  ]) {
    assert.ok(allIpc.includes(expected), `Missing IPC standard: ${expected}`);
  }

  const ipcIndex = allIpc.map((num) => ({
    source: 'IPC',
    number: num,
    numberCompact: Utils.normalizeUnifiedSearchText(num),
    title: num,
    metadata: 'IPC',
    url: ''
  }));
  const text = 'Fabricate per IPC-6012ES, via Type VII per IPC-4761, mask per IPC-SM-840, solder per J-STD-001ES and IPC/WHMA-A-620ES; terms per IPC-T-50.';
  const audit = Tools.auditCallouts(Tools.extractStandardCallouts(text), ipcIndex);
  const byRaw = new Map(audit.items.map((i) => [i.raw, i]));
  for (const k of ['IPC-6012ES', 'IPC-4761', 'IPC-SM-840', 'J-STD-001ES', 'IPC/WHMA-A-620ES', 'IPC-T-50']) {
    assert.equal(byRaw.get(k)?.status, 'matched', `Expected ${k} to match IPC catalog`);
  }
});

test('filterEquivalencyMatrix and ENGINEERING_CHEAT_SHEETS contain complete structured reference data', () => {
  assert.equal(Data.STANDARD_EQUIVALENCY_MATRIX.length, 12);
  assert.equal(Tools.filterEquivalencyMatrix(Data.STANDARD_EQUIVALENCY_MATRIX, '').length, 12);
  const harnessRows = Tools.filterEquivalencyMatrix(Data.STANDARD_EQUIVALENCY_MATRIX, 'harness');
  assert.equal(harnessRows.length, 1);
  assert.ok(harnessRows[0].nasa.includes('IPC/WHMA-A-620ES'));

  const do160Rows = Tools.filterEquivalencyMatrix(Data.STANDARD_EQUIVALENCY_MATRIX, 'DO-160G');
  assert.equal(do160Rows.length, 3);

  const sheets = Data.ENGINEERING_CHEAT_SHEETS;
  assert.equal(sheets.assuranceTiers.length, 8);
  assert.equal(sheets.rhaLevels.length, 9);
  assert.equal(sheets.ipcClasses.length, 7);
  assert.equal(sheets.mslTable.length, 8);
  assert.equal(sheets.surfaceFinishes.length, 8);
  assert.equal(sheets.viaTypes.length, 7);
  assert.equal(sheets.screeningFlow883.length, 13);
  assert.equal(sheets.qciGroups883.length, 5);
  assert.equal(sheets.screeningTiers19500.length, 4);
  assert.equal(sheets.stressConditions883.constantAccel2001.length, 9);
  assert.equal(sheets.stressConditions883.mechShock2002.length, 7);
  assert.equal(sheets.stressConditions883.tempThermal1010.length, 9);
  assert.equal(sheets.stressConditions883.seal1014.length, 6);
  assert.equal(sheets.stressConditions883.esdClasses.length, 7);
  assert.equal(sheets.guide32535.levels.length, 2);
  assert.equal(sheets.guide32535.pedigreeColumns.length, 2);
  assert.equal(sheets.guide32535.matrix.length, 10);
  assert.equal(sheets.guide32535.qciMatrix.length, 15);
  assert.equal(sheets.guide55342.levels.length, 3);
  assert.equal(sheets.guide55342.pedigreeColumns.length, 3);
  assert.equal(sheets.guide55342.matrix.length, 8);
  assert.equal(sheets.guide55342.qciMatrix.length, 10);
  assert.equal(sheets.guide55365.levels.length, 4);
  assert.equal(sheets.guide55365.pedigreeColumns.length, 4);
  assert.equal(sheets.guide55365.matrix.length, 8);
  assert.equal(sheets.guide55365.surgeOptions.length, 4);
  assert.equal(sheets.guide55365.qciMatrix.length, 11);
  assert.equal(sheets.guide19500.levels.length, 5);
  assert.equal(sheets.guide19500.pedigreeColumns.length, 4);
  assert.equal(sheets.guide19500.matrix.length, 10);
  assert.equal(sheets.guide19500.qciMatrix.length, 12);
  assert.equal(sheets.guide38534.levels.length, 2);
  assert.equal(sheets.guide38534.pedigreeColumns.length, 2);
  assert.equal(sheets.guide38534.matrix.length, 10);
  assert.equal(sheets.guide38534.qciMatrix.length, 9);
  assert.equal(sheets.guide55310.levels.length, 2);
  assert.equal(sheets.guide55310.pedigreeColumns.length, 2);
  assert.equal(sheets.guide55310.matrix.length, 10);
  assert.equal(sheets.guide55310.qciMatrix.length, 8);
  assert.equal(sheets.guide83513.levels.length, 2);
  assert.equal(sheets.guide83513.pedigreeColumns.length, 2);
  assert.equal(sheets.guide83513.matrix.length, 8);
  assert.equal(sheets.guide83513.qciMatrix.length, 7);
  assert.equal(sheets.guide27.levels.length, 2);
  assert.equal(sheets.guide27.pedigreeColumns.length, 2);
  assert.equal(sheets.guide27.matrix.length, 8);
  assert.equal(sheets.guide27.qciMatrix.length, 9);
  assert.equal(sheets.guide981.levels.length, 2);
  assert.equal(sheets.guide981.pedigreeColumns.length, 2);
  assert.equal(sheets.guide981.matrix.length, 8);
  assert.equal(sheets.guide981.qciMatrix.length, 8);
  assert.equal(sheets.guide32700.levels.length, 2);
  assert.equal(sheets.guide32700.pedigreeColumns.length, 2);
  assert.equal(sheets.guide32700.matrix.length, 7);
  assert.equal(sheets.guide32700.qciMatrix.length, 10);
  assert.equal(sheets.guide38535.levels.length, 4);
  assert.equal(sheets.guide38535.pedigreeColumns.length, 4);
  assert.equal(sheets.guide38535.matrix.length, 10);
  assert.equal(sheets.guide38535.qciMatrix.length, 6);
  assert.equal(sheets.guide123.levels.length, 3);
  assert.equal(sheets.guide123.pedigreeColumns.length, 3);
  assert.equal(sheets.guide123.matrix.length, 8);
  assert.equal(sheets.guide123.qciMatrix.length, 6);
  assert.equal(sheets.guide39016.levels.length, 3);
  assert.equal(sheets.guide39016.pedigreeColumns.length, 3);
  assert.equal(sheets.guide39016.matrix.length, 8);
  assert.equal(sheets.guide39016.qciMatrix.length, 7);

  ['guide38999', 'guide49470', 'guide39006', 'guide83401'].forEach((k) => {
    assert.ok(sheets[k]);
    assert.ok(sheets[k].levels.length >= 2);
    assert.equal(sheets[k].matrix.length, 8);
    assert.equal(sheets[k].qciMatrix.length, 6);
  });
  assert.equal(sheets.outgassingThresholds.length, 3);
  assert.equal(sheets.prohibitedMaterials.length, 6);

  assert.equal(Object.keys(Data.EEE_INST_002_OVERLAY).length, 17);
  assert.equal(Data.ENGINEERING_GLOSSARY.length, 103);
  assert.equal(Data.DERATING_RULES.length, 6);
  assert.equal(Data.DLA_PACKAGE_MODELS.length, 35);
  assert.equal(Data.DLA_PACKAGE_PRESETS.length, 6);
  Data.DLA_PACKAGE_MODELS.forEach((p) => {
    assert.ok(p.id && p.code && p.shape);
    assert.ok(p.L > 0 && p.W > 0 && p.H > 0);
    assert.ok(Array.isArray(p.specs) && p.specs.length >= 1);
  });

  const Mlcc = require(path.join(filesDir, 'mlcc-designer.js'));
  const mlccRes = Mlcc.calcMlccDesign({ caseSize: '0805', thick: 10, layers: 50, K: 3000, grain: 0.7, grade: 'Automotive' });
  assert.ok(mlccRes.cap > 0);
  assert.match(mlccRes.capFormatted, /nF|µF/);
  assert.ok(mlccRes.ratedV > 0);
  const frRes = Mlcc.calcMil690FailureRate({ vMult: 2.0, tempC: 125, timeH: 1000, n: 40, r: 0, cl: '60', targetPct: 0.01 });
  assert.equal(Math.round(frRes.AF), 8);
  assert.ok(frRes.reqN > 0);
  assert.ok(Mlcc.calcMicroReliability(5.0, 0.8, 200) > 0.99);

  const decodedDiscrete = Tools.decodePartOrStandardNumber('JANTXV2N2222A', []);
  assert.equal(decodedDiscrete?.guideSpecId, 'prf19500');
  assert.equal(decodedDiscrete?.packageModelId, 'to257');
  assert.equal(Tools.decodePartOrStandardNumber('D38999/26WD35PN', [])?.guideSpecId, 'dtl38999');
  assert.equal(Tools.decodePartOrStandardNumber('D38999/26WD35PN', [])?.packageModelId, 'd38999_15');
  assert.equal(Tools.decodePartOrStandardNumber('M55342K06B10E0R', [])?.packageModelId, 'rm0603');
  assert.equal(Tools.decodePartOrStandardNumber('CDR01BP101BKZM', [])?.packageModelId, 'mlcc0805');

  const bomAudit = Tools.auditBomPartNumbers('JANTXV2N2222A\nJANS1N4148-1\nD38999/26WD35PN', [], 'space');
  assert.equal(bomAudit.length, 3);
  assert.equal(bomAudit[0].status, 'flag');
  assert.equal(bomAudit[1].status, 'pass');
  assert.equal(bomAudit[2].status, 'flag');

  const derateResult = Tools.calculateDerating(Data.DERATING_RULES[1], 'l1', 50, 0, 125);
  assert.equal(derateResult.maxAllowedVoltage, 25);
  assert.equal(derateResult.minSeriesResistanceOhm, 7.5);

  // Hi-rel military baseline: JANTXV and Cd connectors are acceptable / review rather than flagged
  const milAudit = Tools.auditBomPartNumbers('JANTXV2N2222A\nJAN2N2222A\nD38999/26WD35PN', [], 'military');
  assert.equal(milAudit[0].status, 'pass');
  assert.equal(milAudit[1].status, 'review');
  assert.equal(milAudit[2].status, 'review');
  assert.match(milAudit[2].findings, /REACH|DFARS/);
  // Default (no baseline) remains the spaceflight baseline
  assert.equal(Tools.auditBomPartNumbers('JANTXV2N2222A', [])[0].status, 'flag');

  // Applied-stress margin check: 20 V vs 25 V limit = 80% PASS; 24 V = 96% MARGINAL; 30 V = FAIL
  const passStress = Tools.evaluateDeratingStress(derateResult, { voltage: 20, power: '', temp: '' });
  assert.equal(passStress.checks.length, 1);
  assert.equal(passStress.checks[0].pctOfLimit, 80);
  assert.equal(passStress.overall, 'pass');
  assert.equal(Tools.evaluateDeratingStress(derateResult, { voltage: 24 }).overall, 'marginal');
  assert.equal(Tools.evaluateDeratingStress(derateResult, { voltage: 30 }).overall, 'fail');
  // Temperature judged by absolute headroom (limit - applied), not a Celsius ratio
  const tLimit = derateResult.maxAllowedTempC;
  const tempMarg = Tools.evaluateDeratingStress(derateResult, { temp: tLimit - 5 });
  assert.equal(tempMarg.checks[0].pctOfLimit, null);
  assert.equal(tempMarg.overall, 'marginal');
  assert.equal(Tools.evaluateDeratingStress(derateResult, { temp: tLimit - 30 }).overall, 'pass');
  assert.equal(Tools.evaluateDeratingStress(derateResult, { voltage: 20, temp: tLimit + 1 }).overall, 'fail');
  assert.deepEqual(Tools.evaluateDeratingStress(derateResult, {}).checks, []);

  assert.ok(Array.isArray(Data.TUTORIAL_PLAYBOOKS));
  const tmTut = Data.TUTORIAL_PLAYBOOKS.find((t) => t.id === 'test-methods');
  assert.ok(tmTut);
  assert.equal(tmTut.families.length, 6);
  assert.equal(tmTut.decisionRows.length, 6);

  const rTut = Data.TUTORIAL_PLAYBOOKS.find((t) => t.id === 'prf55342-deep-dive');
  assert.ok(rTut);
  assert.equal(rTut.families.length, 6);
  assert.ok(rTut.decisionRows.length >= 7);

  const taTut = Data.TUTORIAL_PLAYBOOKS.find((t) => t.id === 'tantalum-capacitors');
  assert.ok(taTut);
  assert.equal(taTut.families.length, 6);
  assert.equal(taTut.decisionRows.length, 4);

  const mlccTut = Data.TUTORIAL_PLAYBOOKS.find((t) => t.id === 'ceramic-mlcc');
  assert.ok(mlccTut);
  assert.equal(mlccTut.families.length, 6);
  assert.equal(mlccTut.decisionRows.length, 5);
  assert.equal(Data.TUTORIAL_PLAYBOOKS.length, 25);
  const thermTut = Data.TUTORIAL_PLAYBOOKS.find((t) => t.id === 'thermal-resistance-ic');
  assert.ok(thermTut && thermTut.eyebrow && thermTut.headline && thermTut.intro, 'Missing hero fields on thermal-resistance-ic');
  Data.TUTORIAL_PLAYBOOKS.forEach((tut) => {
    assert.ok(tut.id && tut.title);
    assert.equal(tut.keyNumbers.length, 4);
    assert.ok(tut.families.length >= 4);
    tut.families.forEach((fam, idx) => {
      assert.ok(fam.title && fam.stress && fam.catches && fam.whenToUse, `Missing family fields on ${tut.id}[${idx}]`);
    });
    if (Array.isArray(tut.passFailPlates)) {
      tut.passFailPlates.forEach((p, idx) => {
        assert.ok(p.src && p.title && p.passCriteria && p.failCriteria, `Missing passFailPlate fields on ${tut.id}[${idx}]`);
      });
    }
    if (Array.isArray(tut.comparisonMatrix)) {
      tut.comparisonMatrix.forEach((row, idx) => {
        assert.ok(row.param && row.spec27 && row.classB && row.classS && row.delta, `Missing comparisonMatrix fields on ${tut.id}[${idx}]`);
      });
    }
    if (Array.isArray(tut.inspectionMatrix)) {
      if (Array.isArray(tut.inspectionCols)) {
        assert.equal(tut.inspectionCols.length, 5, `Expected 5 inspectionCols on ${tut.id}`);
      }
      tut.inspectionMatrix.forEach((row, idx) => {
        assert.ok(row.feature && row.physicalDelta && row.insp27 && row.insp981 && row.why, `Missing inspectionMatrix fields on ${tut.id}[${idx}]`);
      });
    }
    assert.ok(tut.decisionRows.length >= 2);
    assert.equal(tut.quiz, undefined);
  });
});

test('MilSpecTestMethods covers complete 883, 750, 202, 810H, 461G, and RTCA DO-160G listings with valid official URLs', () => {
  const TestMethods = require(path.join(filesDir, 'test-methods-data.js'));
  assert.equal(TestMethods.STANDARDS.length, 6);
  assert.equal(TestMethods.METHODS.length, 426);

  const byStd = {
    'MIL-STD-883': 0,
    'MIL-STD-750': 0,
    'MIL-STD-202': 0,
    'MIL-STD-810H': 0,
    'MIL-STD-461G': 0,
    'RTCA DO-160G': 0
  };
  const uniqueKeys = new Set();
  for (const tm of TestMethods.METHODS) {
    assert.ok(tm.standard && tm.part && tm.method && tm.baseMethod && tm.title && tm.url && tm.actionLabel, `Incomplete method: ${JSON.stringify(tm)}`);
    assert.ok(Utils.isWebUrl(tm.url), `Invalid URL on ${tm.citation}: ${tm.url}`);
    if (['MIL-STD-883', 'MIL-STD-750', 'MIL-STD-202'].includes(tm.standard)) {
      assert.ok(tm.url.startsWith('https://weaponssupportapps.dla.mil/'), `Non-DLA URL on ${tm.citation}: ${tm.url}`);
    } else if (['MIL-STD-810H', 'MIL-STD-461G'].includes(tm.standard)) {
      assert.ok(tm.url.startsWith('https://quicksearch.dla.mil/'), `Non-ASSIST URL on ${tm.citation}: ${tm.url}`);
    } else if (tm.standard === 'RTCA DO-160G') {
      assert.equal(tm.url, 'https://www.rtca.org/do-160/');
    }
    const key = `${tm.standard}:${tm.baseMethod}`;
    assert.ok(!uniqueKeys.has(key), `Duplicate test method key: ${key}`);
    uniqueKeys.add(key);
    byStd[tm.standard]++;
  }
  assert.equal(byStd['MIL-STD-883'], 108);
  assert.equal(byStd['MIL-STD-750'], 206);
  assert.equal(byStd['MIL-STD-202'], 41);
  assert.equal(byStd['MIL-STD-810H'], 29);
  assert.equal(byStd['MIL-STD-461G'], 19);
  assert.equal(byStd['RTCA DO-160G'], 23);

  // Verify specific user-requested methods, inline conditions, and exact official URLs
  const findMethod = (std, base) => TestMethods.METHODS.find((m) => m.standard === std && m.baseMethod === base);
  const m2001 = findMethod('MIL-STD-883', '2001');
  assert.equal(m2001.method, '2001.4');
  assert.match(m2001.title, /Constant acceleration/i);
  assert.match(m2001.conditions, /30,000 g/);
  assert.equal(m2001.url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-883/std883-2.pdf');

  const m2004 = findMethod('MIL-STD-883', '2004');
  assert.equal(m2004.method, '2004.7');
  assert.match(m2004.title, /Lead integrity/i);
  assert.equal(m2004.url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-883/std883-2.pdf');

  assert.equal(findMethod('MIL-STD-883', '1019').url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-883/std883-1.pdf');
  assert.equal(findMethod('MIL-STD-883', '3015').url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-883/std883-3.pdf');
  assert.equal(findMethod('MIL-STD-883', '4003').url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-883/std883-4.pdf');
  assert.equal(findMethod('MIL-STD-883', '5004').url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-883/std883-5.pdf');

  assert.equal(findMethod('MIL-STD-750', '1051').url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-750/std750part1.pdf');
  assert.equal(findMethod('MIL-STD-750', '2052').url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-750/std750part2.pdf');
  assert.equal(findMethod('MIL-STD-750', '3470').url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-750/std750part3.pdf');
  assert.equal(findMethod('MIL-STD-750', '4016').url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-750/std750part4.pdf');
  assert.equal(findMethod('MIL-STD-750', '5002').url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-750/std750part5.pdf');

  // Verify MIL-STD-810H w/Change 1, MIL-STD-461G, and RTCA DO-160G specifics
  assert.equal(findMethod('MIL-STD-810H', '509').method, '509.8');
  assert.equal(findMethod('MIL-STD-810H', '514').method, '514.8');
  assert.equal(findMethod('MIL-STD-810H', '525').method, '525.2');
  assert.match(findMethod('MIL-STD-461G', 'CS114').conditions, /10 kHz to 200 MHz/);
  assert.match(findMethod('MIL-STD-461G', 'RE102').conditions, /10 kHz to 18 GHz/);
  assert.match(findMethod('RTCA DO-160G', 'Section 22').title, /Lightning Induced Transient/i);
  assert.match(findMethod('RTCA DO-160G', 'Section 20').conditions, /HIRF/i);
});

test('filterTestMethods and RFP scanner resolve 883/750/202/810H/461G/DO-160G method callouts', () => {
  const TestMethods = require(path.join(filesDir, 'test-methods-data.js'));

  const byExact = Tools.filterTestMethods(TestMethods.METHODS, '2001.4', 'all', 'all');
  assert.equal(byExact.length, 1);
  assert.equal(byExact[0].citation, 'MIL-STD-883 Method 2001.4');

  const byBase = Tools.filterTestMethods(TestMethods.METHODS, '2004', 'all', 'all');
  assert.ok(byBase.length >= 1);
  assert.equal(byBase[0].method, '2004.7');

  const byKeyword = Tools.filterTestMethods(TestMethods.METHODS, 'lead integrity', 'MIL-STD-883', 'Part 2');
  assert.equal(byKeyword.length, 1);
  assert.equal(byKeyword[0].method, '2004.7');

  const byEmi = Tools.filterTestMethods(TestMethods.METHODS, 'CS114', 'all', 'all');
  assert.equal(byEmi.length, 1);
  assert.equal(byEmi[0].citation, 'MIL-STD-461G CS114');

  const by810 = Tools.filterTestMethods(TestMethods.METHODS, '514.8', 'all', 'all');
  assert.equal(by810.length, 1);
  assert.equal(by810[0].citation, 'MIL-STD-810H Method 514.8');

  const byDo160 = Tools.filterTestMethods(TestMethods.METHODS, 'Section 22', 'RTCA DO-160G', 'all');
  assert.equal(byDo160.length, 1);
  assert.equal(byDo160[0].citation, 'RTCA DO-160G Section 22');

  const tmIndex = TestMethods.METHODS.map((tm) => ({
    source: 'Test Method',
    number: tm.citation,
    numberCompact: Utils.normalizeUnifiedSearchText(tm.citation),
    title: tm.title,
    subtitle: [tm.partLabel, tm.subGroup, tm.conditions, tm.note].filter(Boolean).join(' · '),
    metadata: `${tm.standard} · ${tm.pdfFile}`,
    url: tm.url
  }));
  const text = [
    'Screen per MIL-STD-883 Method 2001.4 and MIL-STD-883 TM 2004.',
    'Discrete PIND per MIL-STD-750 Method 2052. Passive shock per MIL-STD-202-107 and legacy MIL-STD-202-102.',
    'Vibe per MIL-STD-810H Method 514.8. EMI per MIL-STD-461G CS114 and MIL-STD-461 RE102. Lightning per DO-160G Section 22.'
  ].join(' ');
  const callouts = Tools.extractStandardCallouts(text);
  const audit = Tools.auditCallouts(callouts, tmIndex);
  const byRaw = new Map(audit.items.map((i) => [i.raw, i]));

  assert.equal(byRaw.get('MIL-STD-883 Method 2001.4')?.status, 'matched');
  assert.equal(byRaw.get('MIL-STD-883 Method 2001.4')?.match.url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-883/std883-2.pdf');
  assert.equal(byRaw.get('MIL-STD-883 TM 2004')?.status, 'matched');
  assert.equal(byRaw.get('MIL-STD-883 TM 2004')?.match.number, 'MIL-STD-883 Method 2004.7');
  assert.equal(byRaw.get('MIL-STD-750 Method 2052')?.status, 'matched');
  assert.equal(byRaw.get('MIL-STD-750 Method 2052')?.match.url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-750/std750part2.pdf');
  assert.equal(byRaw.get('MIL-STD-202-107')?.status, 'matched');
  assert.equal(byRaw.get('MIL-STD-202-102')?.status, 'warning');
  assert.equal(byRaw.get('MIL-STD-810H Method 514.8')?.status, 'matched');
  assert.equal(byRaw.get('MIL-STD-810H Method 514.8')?.match.number, 'MIL-STD-810H Method 514.8');
  assert.equal(byRaw.get('MIL-STD-461G CS114')?.status, 'matched');
  assert.equal(byRaw.get('MIL-STD-461 RE102')?.status, 'matched');
  assert.equal(byRaw.get('DO-160G Section 22')?.status, 'matched');
});

test('decodePartOrStandardNumber decodes MIL-PRF-19500 discretes, M55342 resistors, CDR/M39003/M39014 capacitors, and D38999 connectors', () => {
  const mockIndex = [
    { source: 'DLA', number: 'MIL-PRF-19500', numberCompact: 'milprf19500', title: 'Semiconductor Devices', url: 'https://weaponssupportapps.dla.mil/' },
    { source: 'DLA', number: 'MIL-PRF-55342', numberCompact: 'milprf55342', title: 'Resistors, Chip, Fixed, Film', url: 'https://weaponssupportapps.dla.mil/' },
    { source: 'DLA', number: 'MIL-PRF-55681', numberCompact: 'milprf55681', title: 'Capacitors, Chip, Ceramic', url: 'https://weaponssupportapps.dla.mil/' },
    { source: 'DLA', number: 'MIL-PRF-39003', numberCompact: 'milprf39003', title: 'Capacitors, Solid Tantalum', url: 'https://weaponssupportapps.dla.mil/' },
    { source: 'DLA', number: 'MIL-PRF-39014', numberCompact: 'milprf39014', title: 'Capacitors, Fixed, Ceramic', url: 'https://weaponssupportapps.dla.mil/' },
    { source: 'DLA', number: 'MIL-DTL-38999', numberCompact: 'mildtl38999', title: 'Connectors, Electrical, Circular', url: 'https://weaponssupportapps.dla.mil/' }
  ];

  // MIL-PRF-19500 discretes
  const jan1 = Tools.decodePartOrStandardNumber('JANTXV2N2222A', mockIndex);
  assert.equal(jan1.baseNumber, 'MIL-PRF-19500');
  assert.equal(jan1.catalogMatch?.number, 'MIL-PRF-19500');
  assert.equal(jan1.segments[0].code, 'JANTXV');
  assert.equal(jan1.segments[1].code, '2N2222A');

  const janRha = Tools.decodePartOrStandardNumber('JANTXVR2N3904UB', mockIndex);
  assert.equal(janRha.segments[1].code, 'R');
  assert.match(janRha.segments[1].meaning, /100 krad/);
  assert.equal(janRha.segments[3].code, 'UB');

  const janDiode = Tools.decodePartOrStandardNumber('JANS1N4148-1', mockIndex);
  assert.equal(janDiode.segments[0].code, 'JANS');
  assert.equal(janDiode.segments[2].code, '-1');

  // MIL-PRF-55342 chip resistors
  const res1 = Tools.decodePartOrStandardNumber('M55342K06B10E0R', mockIndex);
  assert.equal(res1.baseNumber, 'MIL-PRF-55342');
  assert.equal(res1.catalogMatch?.number, 'MIL-PRF-55342');
  assert.match(res1.segments[1].meaning, /±100 ppm/);
  assert.match(res1.segments[2].meaning, /RM0705/);
  assert.match(res1.segments[4].meaning, /10\.0 kΩ ±1%/);
  assert.match(res1.segments[5].meaning, /0\.01%/);

  const res2 = Tools.decodePartOrStandardNumber('M55342H12B100DRT1', mockIndex);
  assert.match(res2.segments[4].meaning, /100 Ω ±1%/);
  assert.equal(res2.segments[6].code, 'T1');

  // MIL-PRF-55681 CDR ceramic capacitors
  const cdr1 = Tools.decodePartOrStandardNumber('CDR01BP101BKZM', mockIndex);
  assert.equal(cdr1.baseNumber, 'MIL-PRF-55681');
  assert.equal(cdr1.catalogMatch?.number, 'MIL-PRF-55681');
  assert.match(cdr1.segments[1].meaning, /C0G\/NP0/);
  assert.match(cdr1.segments[2].meaning, /^100 pF$/);
  assert.match(cdr1.segments[3].meaning, /100 VDC/);

  const cdr2 = Tools.decodePartOrStandardNumber('CDR31BX103AKZMAT', mockIndex);
  assert.match(cdr2.segments[2].meaning, /10 nF/);
  assert.equal(cdr2.segments[7].code, 'AT');

  // MIL-PRF-39003 / MIL-PRF-39014 capacitors
  const tant = Tools.decodePartOrStandardNumber('M39003/01-6007H', mockIndex);
  assert.equal(tant.baseNumber, 'MIL-PRF-39003');
  assert.equal(tant.catalogMatch?.number, 'MIL-PRF-39003');
  assert.match(tant.segments[1].meaning, /CSR13/);

  const cer = Tools.decodePartOrStandardNumber('M39014/01-1593', mockIndex);
  assert.equal(cer.baseNumber, 'MIL-PRF-39014');
  assert.equal(cer.catalogMatch?.number, 'MIL-PRF-39014');

  // MIL-DTL-38999 circular connectors
  const conn = Tools.decodePartOrStandardNumber('D38999/26WD35PN', mockIndex);
  assert.equal(conn.baseNumber, 'MIL-DTL-38999');
  assert.equal(conn.catalogMatch?.number, 'MIL-DTL-38999');
  assert.match(conn.segments[1].meaning, /Straight Plug/i);
  assert.match(conn.segments[2].meaning, /Olive Drab Cadmium/i);
  assert.match(conn.segments[3].meaning, /Shell Size 15/);
  assert.match(conn.segments[5].meaning, /Pin contacts/i);
  assert.match(conn.segments[6].meaning, /Normal \(N\)/i);

  // Also verify RFP scanner extracts & resolves all of these PIN families to DLA specs
  const bomText = 'BOM: JANTXV2N2222A, M55342K06B10E0R, CDR01BP101BKZM, M39003/01-6007, D38999/26WD35PN.';
  const audit = Tools.auditCallouts(Tools.extractStandardCallouts(bomText), mockIndex);
  assert.equal(audit.summary.matched, 5);
  assert.equal(audit.summary.unmatched, 0);
});

test('compareSpecs, buildSpecRelationshipGraph, and export helpers evaluate deltas, critical gaps, and graph links', () => {
  assert.ok(Data.SPEC_COMPARISON_PROFILES.length >= 42);
  assert.ok(Data.SPEC_COMPARISON_PRESETS.length >= 13);

  const cmp = Tools.compareSpecs(Data.SPEC_COMPARISON_PROFILES, 'MIL-PRF-38535 (QML-V)', 'AEC-Q100');
  assert.ok(cmp);
  assert.equal(cmp.specA.id, 'MIL-PRF-38535 (QML-V)');
  assert.equal(cmp.specB.id, 'AEC-Q100');
  assert.equal(cmp.rows.length, 22);
  assert.ok(cmp.scoresA.screening === 5 && cmp.scoresB.screening === 1);
  assert.ok(cmp.upscreeningChecklist.length >= 3);
  assert.ok(cmp.counts.criticalGap >= 4, `Expected >= 4 critical gaps between QML-V and AEC-Q100, got ${cmp.counts.criticalGap}`);
  assert.match(cmp.summary, /critical engineering gap/i);

  const md = Tools.exportSpecComparisonMarkdown(cmp);
  assert.match(md, /MIL-PRF-38535 \(QML-V\) vs\. AEC-Q100/);
  assert.match(md, /Upscreening \/ Gap-Closure Action Plan/);
  assert.match(md, /CRITICAL-GAP/);

  const csv = Tools.exportSpecComparisonCsv(cmp);
  assert.match(csv, /"Pillar","Engineering Dimension","MIL-PRF-38535 \(QML-V\)","AEC-Q100","Status","Impact"/);

  const graph = Tools.buildSpecRelationshipGraph(
    'MIL-PRF-55681',
    Data.SPEC_COMPARISON_PROFILES,
    Data.RELATED_STANDARDS,
    Data.STATIC_INDUSTRY_REFERENCES,
    { includeCounterparts: true, includeTestMethods: true, includeAppNotes: true, depth: 2 }
  );
  assert.ok(graph.center && graph.center.id === 'MIL-PRF-55681');
  assert.ok(graph.nodes.some((n) => n.group === 'spec' && n.id === 'MIL-PRF-123'));
  assert.ok(graph.nodes.some((n) => n.group === 'method'));
  assert.ok(graph.nodes.some((n) => n.group === 'appnote' && n.url.includes('ti.com')));
  assert.equal(graph.edges.length, graph.nodes.length - 1);
});

test('adjudicateLocalPdfFiles proposes specs by confidence and requires confirmation before linking into byKey', () => {
  const catalog = [
    { number: 'MIL-PRF-38535', title: 'Integrated Circuits (Microcircuits) Manufacturing', source: 'DLA' },
    { number: 'IPC-6012D', title: 'Qualification and Performance Specification for Rigid Printed Boards', source: 'IPC' },
    { number: 'MIL-PRF-55342', title: 'Resistors, Fixed, Film, Chip', source: 'DLA' }
  ];
  const entries = [
    { name: 'MIL-PRF-38535.pdf', path: 'Vault/MIL-PRF-38535.pdf' },
    { name: 'IPC-6012E_Class3.pdf', path: 'Vault/IPC-6012E_Class3.pdf' },
    { name: 'random_notes.pdf', path: 'Vault/random_notes.pdf' }
  ];

  const vault = Tools.adjudicateLocalPdfFiles(entries, catalog, {});
  assert.equal(vault.count, 3);
  assert.equal(vault.confirmedCount, 0);
  assert.equal(vault.pendingCount, 2);
  assert.equal(vault.unmatchedCount, 1);

  const mil = vault.files.find((f) => f.name === 'MIL-PRF-38535.pdf');
  const ipc = vault.files.find((f) => f.name === 'IPC-6012E_Class3.pdf');
  const unk = vault.files.find((f) => f.name === 'random_notes.pdf');
  assert.equal(mil.confidence, 'high');
  assert.equal(mil.suggestedSpec?.number, 'MIL-PRF-38535');
  assert.equal(ipc.confidence, 'medium');
  assert.equal(ipc.suggestedSpec?.number, 'IPC-6012D');
  assert.equal(unk.status, 'unmatched');

  // Pending matches are NOT active in byKey until user confirms
  assert.equal(Tools.matchLocalPdf('MIL-PRF-38535', vault), null);

  // Confirm MIL-PRF-38535 and reject random_notes
  mil.status = 'confirmed';
  mil.assignedSpec = mil.suggestedSpec;
  unk.status = 'rejected';
  Tools.rebuildVaultKeyIndex(vault);
  assert.equal(vault.confirmedCount, 1);
  assert.equal(vault.rejectedCount, 1);
  assert.equal(Tools.matchLocalPdf('MIL-PRF-38535', vault)?.name, 'MIL-PRF-38535.pdf');

  // Saved decisions auto-restore on re-upload
  const restored = Tools.adjudicateLocalPdfFiles(entries, catalog, {
    'IPC-6012E_Class3.pdf': 'MIL-PRF-55342',
    'random_notes.pdf': '__REJECTED__'
  });
  assert.equal(restored.confirmedCount, 1);
  assert.equal(restored.rejectedCount, 1);
  assert.equal(Tools.matchLocalPdf('MIL-PRF-55342', restored)?.name, 'IPC-6012E_Class3.pdf');
});

test('FinderSearchUi, FinderSavedUi, and sw.js manifest stay modular and in sync', () => {
  const { execFileSync } = require('node:child_process');
  const SearchUi = require(path.join(filesDir, 'finder-search-ui.js'));
  const SavedUi = require(path.join(filesDir, 'finder-saved-ui.js'));
  assert.equal(typeof SearchUi.createSearchController, 'function');
  assert.equal(typeof SavedUi.createSavedController, 'function');

  const htmlSrc = fs.readFileSync(path.join(__dirname, '..', 'DLA MilSpec Finder.html'), 'utf8');
  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  assert.ok(htmlSrc.includes('finder-search-ui.js') && htmlSrc.includes('finder-saved-ui.js'));
  assert.ok(swSrc.includes('finder-search-ui.js') && swSrc.includes('finder-saved-ui.js'));

  const out = execFileSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'sync-sw.mjs'), '--check'], {
    encoding: 'utf8'
  });
  assert.match(out, /sw\.js is in sync/);
});

test('Shared PinDecoder decodes RHA SMDs, 2-char SMDs, MIL-PRF-32535, CWR, M123, M39014, M83513 in lockstep with Tools', () => {
  const PinDecoder = require(path.join(filesDir, 'pin-decoder.js'));

  const rha = PinDecoder.summarizeDecodedPin('5962R0421501VXC');
  assert.equal(rha.spec, 'MIL-PRF-38535');
  assert.match(rha.summary, /100 krad|RHA Level R/);
  assert.match(rha.screening, /Class V|QML-V/);

  const smd2 = PinDecoder.summarizeDecodedPin('5962-8957201EA');
  assert.equal(smd2.spec, 'MIL-PRF-38535');

  const p32535 = PinDecoder.summarizeDecodedPin('M3253506E2Z105KRTB');
  assert.equal(p32535.spec, 'MIL-PRF-32535');

  const cwr = PinDecoder.summarizeDecodedPin('CWR11MK105KBA');
  assert.equal(cwr.spec, 'MIL-PRF-55365');

  const m123 = PinDecoder.summarizeDecodedPin('M123A10BPC102KZ');
  assert.equal(m123.spec, 'MIL-PRF-123');

  const m39014 = PinDecoder.summarizeDecodedPin('M39014/01-1593');
  assert.equal(m39014.spec, 'MIL-PRF-39014');

  const m83513 = PinDecoder.summarizeDecodedPin('M83513/03-B01N');
  assert.equal(m83513.spec, 'MIL-DTL-83513');

  assert.deepEqual(
    Tools.decodePartOrStandardNumber('M83513/03-B01N'),
    PinDecoder.decodePartOrStandardNumber('M83513/03-B01N')
  );
});
