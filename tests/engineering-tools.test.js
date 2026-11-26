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
  assert.ok(Data.STATIC_INDUSTRY_REFERENCES.length >= 50);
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
    'ISO 26262:2018', 'ISO 21448:2022', 'ISO/SAE 21434:2021', 'ISO 16750', 'ISO 7637'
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
});

test('MilSpecTestMethods covers complete MIL-STD-883, MIL-STD-750, and MIL-STD-202 listings with valid DLA URLs', () => {
  const TestMethods = require(path.join(filesDir, 'test-methods-data.js'));
  assert.equal(TestMethods.STANDARDS.length, 3);
  assert.equal(TestMethods.METHODS.length, 355);

  const byStd = { 'MIL-STD-883': 0, 'MIL-STD-750': 0, 'MIL-STD-202': 0 };
  const uniqueKeys = new Set();
  for (const tm of TestMethods.METHODS) {
    assert.ok(tm.standard && tm.part && tm.method && tm.baseMethod && tm.title && tm.url, `Incomplete method: ${JSON.stringify(tm)}`);
    assert.ok(Utils.isWebUrl(tm.url), `Invalid URL on ${tm.citation}: ${tm.url}`);
    assert.ok(tm.url.startsWith('https://weaponssupportapps.dla.mil/'), `Non-DLA URL on ${tm.citation}: ${tm.url}`);
    const key = `${tm.standard}:${tm.baseMethod}`;
    assert.ok(!uniqueKeys.has(key), `Duplicate test method key: ${key}`);
    uniqueKeys.add(key);
    byStd[tm.standard]++;
  }
  assert.equal(byStd['MIL-STD-883'], 108);
  assert.equal(byStd['MIL-STD-750'], 206);
  assert.equal(byStd['MIL-STD-202'], 41);

  // Verify specific user-requested methods and exact DLA part PDF links
  const findMethod = (std, base) => TestMethods.METHODS.find((m) => m.standard === std && m.baseMethod === base);
  const m2001 = findMethod('MIL-STD-883', '2001');
  assert.equal(m2001.method, '2001.4');
  assert.match(m2001.title, /Constant acceleration/i);
  assert.equal(m2001.url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-883/std883-2.pdf');

  const m2004 = findMethod('MIL-STD-883', '2004');
  assert.equal(m2004.method, '2004.7');
  assert.match(m2004.title, /Lead integrity/i);
  assert.equal(m2004.url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-883/std883-2.pdf');

  assert.equal(findMethod('MIL-STD-883', '1019').url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-883/std883-1.pdf');
  assert.equal(findMethod('MIL-STD-883', '3015').url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-883/std883-3.pdf');
  assert.equal(findMethod('MIL-STD-883', '4003').url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-883/std883-4.pdf');
  assert.equal(findMethod('MIL-STD-883', '5004').url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-883/std883-5.pdf');

  assert.equal(findMethod('MIL-STD-750', '1051').url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-750/std750-1.pdf');
  assert.equal(findMethod('MIL-STD-750', '2052').url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-750/std750-2.pdf');
  assert.equal(findMethod('MIL-STD-750', '3470').url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-750/std750-3.pdf');
  assert.equal(findMethod('MIL-STD-750', '4016').url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-750/std750-4.pdf');
  assert.equal(findMethod('MIL-STD-750', '5002').url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-750/std750-5.pdf');
});

test('filterTestMethods and RFP scanner resolve MIL-STD-883/750/202 method numbers and citations', () => {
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

  const tmIndex = TestMethods.METHODS.map((tm) => ({
    source: 'Test Method',
    number: tm.citation,
    numberCompact: Utils.normalizeUnifiedSearchText(tm.citation),
    title: tm.title,
    subtitle: [tm.partLabel, tm.subGroup, tm.note].filter(Boolean).join(' · '),
    metadata: `${tm.standard} · ${tm.pdfFile}`,
    url: tm.url
  }));
  const text = 'Screen per MIL-STD-883 Method 2001.4 and MIL-STD-883 TM 2004. Discrete PIND per MIL-STD-750 Method 2052. Passive shock per MIL-STD-202-107 and legacy MIL-STD-202-102.';
  const callouts = Tools.extractStandardCallouts(text);
  const audit = Tools.auditCallouts(callouts, tmIndex);
  const byRaw = new Map(audit.items.map((i) => [i.raw, i]));

  assert.equal(byRaw.get('MIL-STD-883 Method 2001.4')?.status, 'matched');
  assert.equal(byRaw.get('MIL-STD-883 Method 2001.4')?.match.url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-883/std883-2.pdf');
  assert.equal(byRaw.get('MIL-STD-883 TM 2004')?.status, 'matched');
  assert.equal(byRaw.get('MIL-STD-883 TM 2004')?.match.number, 'MIL-STD-883 Method 2004.7');
  assert.equal(byRaw.get('MIL-STD-750 Method 2052')?.status, 'matched');
  assert.equal(byRaw.get('MIL-STD-750 Method 2052')?.match.url, 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/MIL-STD-750/std750-2.pdf');
  assert.equal(byRaw.get('MIL-STD-202-107')?.status, 'matched');
  assert.equal(byRaw.get('MIL-STD-202-102')?.status, 'warning');
});




