'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const fs = require('node:fs');
const vm = require('node:vm');

const filesDir = path.resolve(__dirname, '..', 'DLA MilSpec Finder_files');
const Tools = require(path.join(filesDir, 'engineering-tools.js'));
const Utils = require(path.join(filesDir, 'catalog-utils.js'));
const Data = require(path.join(filesDir, 'reference-data.js'));

function loadBrowserScript(filename) {
  const sandbox = { window: {} };
  const code = fs.readFileSync(path.join(filesDir, filename), 'utf8');
  vm.runInNewContext(code, sandbox);
  return sandbox.window;
}

const sampleIndex = [
  {
    source: 'DLA',
    number: '5962-04215',
    numberCompact: Utils.normalizeUnifiedSearchText('5962-04215'),
    revision: 'D',
    title: 'Microcircuit, Radiation Hardened',
    metadata: 'SMD · FSC 5962 · Revision D',
    url: 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/SMD/5962-04215.pdf'
  },
  {
    source: 'DLA',
    number: 'MIL-PRF-38535',
    numberCompact: Utils.normalizeUnifiedSearchText('MIL-PRF-38535'),
    revision: 'M',
    title: 'Integrated Circuits (Microcircuits) Manufacturing',
    metadata: 'Performance Specification · Revision M',
    url: 'https://weaponssupportapps.dla.mil/Programs/MilSpec/ListDocs.aspx?BasicDoc=MIL-PRF-38535'
  },
  {
    source: 'JEDEC',
    number: 'J-STD-020F',
    numberCompact: Utils.normalizeUnifiedSearchText('J-STD-020F'),
    title: 'Moisture/reflow sensitivity classification',
    metadata: 'J-STD · Published Dec 2022',
    url: 'https://www.jedec.org/node/8433'
  },
  {
    source: 'JEDEC',
    number: 'JESD22-A104F.01',
    numberCompact: Utils.normalizeUnifiedSearchText('JESD22-A104F.01'),
    title: 'Temperature cycling',
    metadata: 'JESD · Published Apr 2023',
    url: 'https://www.jedec.org/node/8430'
  },
  {
    source: 'JEDEC',
    number: 'JESD1-OLD',
    numberCompact: Utils.normalizeUnifiedSearchText('JESD1-OLD'),
    title: 'Legacy Standard',
    metadata: 'JESD · Rescinded',
    url: 'https://www.jedec.org/node/1'
  },
  {
    source: 'IPC',
    number: 'IPC-A-610',
    numberCompact: Utils.normalizeUnifiedSearchText('IPC-A-610'),
    title: 'Acceptability of electronic assemblies',
    metadata: 'Inspection & acceptance',
    url: ''
  },
  {
    source: 'Industry',
    number: 'NASA-STD-8739.1',
    numberCompact: Utils.normalizeUnifiedSearchText('NASA-STD-8739.1'),
    title: 'Workmanship Standard for Polymeric Application',
    metadata: 'NASA · Version B',
    url: 'https://standards.nasa.gov/standard/NASA/NASA-STD-87391'
  }
];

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
  assert.equal(P3d.DEFECT_CATALOG.length, 43);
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


