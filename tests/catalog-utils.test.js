'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const rootDir = path.resolve(__dirname, '..');
const filesDir = path.join(rootDir, 'DLA MilSpec Finder_files');

const Utils = require(path.join(filesDir, 'catalog-utils.js'));
const Data = require(path.join(filesDir, 'reference-data.js'));

function loadBrowserScript(filename) {
  const sandbox = { window: {} };
  const code = fs.readFileSync(path.join(filesDir, filename), 'utf8');
  vm.runInNewContext(code, sandbox);
  return sandbox.window;
}

test('reorderArray fixes downward drag-and-drop by 1 and to last position', () => {
  const items = ['A', 'B', 'C', 'D'];
  // Moving A (0) onto B (1) moves A after B
  assert.deepEqual(Utils.reorderArray(items, 0, 1), ['B', 'A', 'C', 'D']);
  // Moving A (0) onto D (3) moves A to the very end
  assert.deepEqual(Utils.reorderArray(items, 0, 3), ['B', 'C', 'D', 'A']);
  // Moving D (3) onto A (0) moves D to the start
  assert.deepEqual(Utils.reorderArray(items, 3, 0), ['D', 'A', 'B', 'C']);
  // Same index returns shallow copy unchanged
  assert.deepEqual(Utils.reorderArray(items, 2, 2), ['A', 'B', 'C', 'D']);
});

test('buildJedecDocuments preserves direct catalog URLs and only fills fallback URLs', () => {
  const jedecWin = loadBrowserScript('jedec-catalog-data.js');
  const merged = Utils.buildJedecDocuments(jedecWin.JEDEC_CATALOG, Data.JEDEC_QUICK_REFERENCES);

  const byNumber = new Map(merged.map((d) => [d.number, d]));
  // JESD79-5D had direct: false in catalog, so quick reference supplies direct URL
  assert.equal(byNumber.get('JESD79-5D').direct, true);
  assert.equal(byNumber.get('JESD79-5D').url, 'https://www.jedec.org/standards-documents/docs/jesd79-5d');
  assert.ok(byNumber.get('JESD79-5D').use.includes('DDR5'));

  // JS-002-2025 already has direct: true pointing to /node/8601 — must NOT be downgraded to 2014 URL
  assert.equal(byNumber.get('JS-002-2025').url, 'https://www.jedec.org/node/8601');
  assert.ok(byNumber.get('JS-002-2025').use.includes('CDM'));

  // JESD22-A108G keeps /node/8314 instead of old Rev C link
  assert.equal(byNumber.get('JESD22-A108G').url, 'https://www.jedec.org/node/8314');
});

test('csvValue escapes quotes and neutralizes spreadsheet formula injection', () => {
  assert.equal(Utils.csvValue('MIL-PRF-38535'), '"MIL-PRF-38535"');
  assert.equal(Utils.csvValue('1/2" Bolt'), '"1/2"" Bolt"');
  assert.equal(Utils.csvValue('-'), '"\'-"');
  assert.equal(Utils.csvValue('=HYPERLINK("http://evil")'), '"\'=HYPERLINK(""http://evil"")"');
  assert.equal(Utils.csvValue('+1234'), '"\'+1234"');
  assert.equal(Utils.csvValue('@SUM(A1:A2)'), '"\'@SUM(A1:A2)"');
});

test('URL validation enforces http/https, blocks credentials, and validates catalog hosts', () => {
  assert.equal(Utils.isWebUrl('https://example.com/path'), true);
  assert.equal(Utils.isWebUrl('http://localhost:8080/test'), true);
  assert.equal(Utils.isWebUrl('javascript:alert(1)'), false);
  assert.equal(Utils.isWebUrl('https://user:pass@example.com/'), false);

  assert.equal(Utils.isCatalogUrl('https://weaponssupportapps.dla.mil/Downloads/MilSpec/SMD/5962.pdf', 'DLA'), true);
  assert.equal(Utils.isCatalogUrl('https://evil.example/5962.pdf', 'DLA'), false);
  assert.equal(Utils.isCatalogUrl('https://www.jedec.org/node/8601', 'JEDEC'), true);
  assert.equal(Utils.isCatalogUrl('https://standards.nasa.gov/standard/NASA/NASA-STD-87391', 'NASA'), true);
  assert.equal(Utils.isCatalogUrl('http://standards.nasa.gov/standard/NASA/NASA-STD-87391', 'NASA'), false);
});

test('normalizeQuickBookmark adds https:// for bare domains and rejects dangerous schemes', () => {
  assert.deepEqual(Utils.normalizeQuickBookmark({ name: 'DLA', url: 'quicksearch.dla.mil' }), {
    name: 'DLA',
    url: 'https://quicksearch.dla.mil/'
  });
  assert.equal(Utils.normalizeQuickBookmark({ name: 'Bad', url: 'javascript:alert(1)' }), null);
  assert.equal(Utils.normalizeQuickBookmark({ name: 'Bad', url: 'data:text/html,hi' }), null);
  assert.equal(Utils.normalizeQuickBookmark({ name: '', url: 'example.com' }), null);
});

test('validateCatalogSnapshot supports DLA, JEDEC, and NASA snapshots', () => {
  const nasaWin = loadBrowserScript('nasa-catalog-data.js');
  const nasaPayload = Object.assign({}, nasaWin.NASA_STANDARDS_CATALOG_SNAPSHOT, {
    records: nasaWin.NASA_STANDARDS_CATALOG
  });
  const validatedNasa = Utils.validateCatalogSnapshot(nasaPayload);
  assert.equal(validatedNasa.source, 'NASA');
  assert.equal(validatedNasa.records.length, 86);

  assert.throws(() => Utils.validateCatalogSnapshot({
    format: 'nasa-all-standards-snapshot',
    version: 1,
    source: 'NASA',
    snapshotDate: '2026-11-19',
    records: [{ number: 'NASA-STD-1', title: 'Bad Host', url: 'https://evil.example/doc' }]
  }), /Record 1/);
});

test('compareCatalogRecords distinguishes duplicate JEDEC numbers by URL', () => {
  const current = [
    { family: 'JESD', families: ['JESD'], number: 'JESD308-U0-RCA', title: 'Old', url: 'https://www.jedec.org/node/9197' },
    { family: 'JESD', families: ['JESD'], number: 'JESD308-U0-RCA', title: 'New', url: 'https://www.jedec.org/node/9196' }
  ];
  const incoming = [
    { family: 'JESD', families: ['JESD'], number: 'JESD308-U0-RCA', title: 'Old', url: 'https://www.jedec.org/node/9197' },
    { family: 'JESD', families: ['JESD'], number: 'JESD308-U0-RCA', title: 'Updated', url: 'https://www.jedec.org/node/9196' }
  ];
  const diff = Utils.compareCatalogRecords('JEDEC', current, incoming);
  assert.deepEqual(diff, { added: 0, changed: 1, removed: 0 });
});

test('scoreSearchMatch ranks exact and multi-term matches accurately', () => {
  const exact = { number: 'MIL-PRF-38535', title: 'Integrated Circuits (Microcircuits) Manufacturing' };
  const partial = { number: 'MIL-STD-883', title: 'Test Method Standard Microcircuits MIL-PRF-38535 reference' };
  const terms = ['mil-prf-38535', 'microcircuits'];
  const compactTerms = terms.map(Utils.normalizeUnifiedSearchText);
  const compactQuery = Utils.normalizeUnifiedSearchText(terms.join(' '));

  const scoreExact = Utils.scoreSearchMatch(exact, terms, compactTerms, compactQuery);
  const scorePartial = Utils.scoreSearchMatch(partial, terms, compactTerms, compactQuery);
  assert.ok(scoreExact > scorePartial, `Expected ${scoreExact} > ${scorePartial}`);
});

test('getHighlightRanges merges overlapping ranges safely', () => {
  const ranges = Utils.getHighlightRanges('MIL-PRF-38535 Microcircuit', ['mil', 'prf', 'micro']);
  assert.deepEqual(ranges, [[0, 3], [4, 7], [14, 19]]);
});

test('validateWorkspaceBackup validates full backup structure', () => {
  const result = Utils.validateWorkspaceBackup({
    format: 'dla-milspec-workspace-backup',
    version: 1,
    quickBookmarks: [{ name: 'DLA', url: 'https://quicksearch.dla.mil/' }],
    savedLinks: [{ standard: 'IPC-A-610', title: 'IPC-A-610', url: 'https://shop.electronics.org/' }],
    favorites: ['SMD:5962-00501', 'JEDEC:JESD79-5D'],
    theme: 'dark'
  });
  assert.equal(result.quickBookmarks.length, 1);
  assert.equal(result.savedLinks.length, 1);
  assert.equal(result.favorites.length, 2);
  assert.equal(result.theme, 'dark');
});

test('parseHashState and serializeHashState round-trip cleanly', () => {
  const hash = Utils.serializeHashState({ tab: 'search', q: 'IPC-A-610', source: 'all', fav: '1' });
  assert.equal(hash, '#tab=search&q=IPC-A-610&fav=1');
  assert.deepEqual(Utils.parseHashState(hash), { tab: 'search', q: 'IPC-A-610', fav: '1' });
});

test('compact catalog-data.js expands to valid DLA records', () => {
  const dlaWin = loadBrowserScript('catalog-data.js');
  assert.equal(dlaWin.DLA_CATALOG.length, 7445);
  for (let i = 0; i < dlaWin.DLA_CATALOG.length; i++) {
    const normalized = Utils.normalizeDlaCatalogRecord(dlaWin.DLA_CATALOG[i]);
    assert.ok(normalized, `DLA record at index ${i} failed validation`);
  }
});

test('compact jedec-catalog-data.js expands to valid JEDEC records', () => {
  const jedecWin = loadBrowserScript('jedec-catalog-data.js');
  assert.equal(jedecWin.JEDEC_FAMILIES.length, 46);
  assert.equal(jedecWin.JEDEC_CATALOG.length, 1518);
  for (let i = 0; i < jedecWin.JEDEC_CATALOG.length; i++) {
    const normalized = Utils.normalizeJedecCatalogRecord(jedecWin.JEDEC_CATALOG[i]);
    assert.ok(normalized, `JEDEC record at index ${i} failed validation`);
  }
});

test('expandQueryTerms and matchesExpandedTerms support domain synonyms', () => {
  const groups = Utils.expandQueryTerms(['cdm', 'esd'], Data.SEARCH_SYNONYMS);
  assert.equal(
    Utils.matchesExpandedTerms('charged device model electrostatic discharge test', 'chargeddevicemodelelectrostaticdischargetest', groups),
    true
  );
  assert.equal(
    Utils.matchesExpandedTerms('resistor wirewound trimmer', 'resistorwirewoundtrimmer', groups),
    false
  );
});

test('fuzzyMatchScore recovers from small typos in standard numbers and titles', () => {
  const rec = {
    number: 'JESD22-A104F.01',
    numberCompact: Utils.normalizeUnifiedSearchText('JESD22-A104F.01'),
    titleLower: 'temperature cycling'
  };
  assert.ok(Utils.fuzzyMatchScore(rec, 'jesd22a105', ['jesd22-a105']) > 0);
  assert.ok(Utils.fuzzyMatchScore(rec, 'temprature', ['temprature']) > 0);
  assert.equal(Utils.fuzzyMatchScore(rec, 'zzzzzz', ['zzzzzz']), 0);
});

test('parseJedecDate and matchesJedecStatus handle dates and status buckets', () => {
  assert.ok(Utils.parseJedecDate('May 2026') > Utils.parseJedecDate('Jan 2020'));
  assert.equal(Utils.parseJedecDate(''), 0);
  assert.equal(Utils.matchesJedecStatus('', 'active'), true);
  assert.equal(Utils.matchesJedecStatus('Reaffirmed', 'active'), true);
  assert.equal(Utils.matchesJedecStatus('Rescinded', 'active'), false);
  assert.equal(Utils.matchesJedecStatus('Superseded', 'active'), false);
  assert.equal(Utils.matchesJedecStatus('Rescinded', 'Rescinded'), true);
  assert.equal(Utils.matchesJedecStatus('Under Revision', 'other'), true);
});

test('buildCsv and buildMarkdownTable format and escape tabular data safely', () => {
  const csv = Utils.buildCsv(['Doc', 'Rev'], [['MIL-PRF-38535', '-']]);
  assert.ok(csv.startsWith('\uFEFF"Doc","Rev"\r\n'));
  assert.ok(csv.includes('"\'-"'));

  const md = Utils.buildMarkdownTable(['Doc', 'Title'], [['IPC-A-610', 'Acceptability | Class 3\nAssemblies']]);
  assert.equal(
    md,
    '| Doc | Title |\n| --- | --- |\n| IPC-A-610 | Acceptability \\| Class 3 Assemblies |'
  );
});

