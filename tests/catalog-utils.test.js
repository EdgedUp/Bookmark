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

test('shipped DLA and JEDEC catalogs contain zero mojibake encoding artifacts', () => {
  const mojibakeRe = /â€|â‰|Â´|Â®|Â·|Â°|¿/;
  for (const name of ['catalog-data.js', 'jedec-catalog-data.js']) {
    const src = fs.readFileSync(path.join(filesDir, name), 'utf8');
    assert.equal(mojibakeRe.test(src), false, `Found mojibake in ${name}`);
  }
});

test('validateWorkspaceBackup supports all 7 theme presets and extended global state keys', () => {
  for (const theme of ['light', 'parchment', 'dark', 'orbital', 'console', 'contrast', 'system']) {
    const parsed = Utils.validateWorkspaceBackup({
      format: 'dla-milspec-workspace-backup',
      version: 1,
      theme,
      quickBookmarks: [],
      savedLinks: [],
      favorites: [],
      pdnBoardRails: [{ railName: 'VCCINT', railV: 1.0 }],
      vaultAdjudications: { 'MIL-PRF-38535': 'accept' },
      ceQuizState: { xp: 450, mastery: {} },
      precap3dState: { xp: 900, customScenarios: [] },
      workbenchDrafts: { precap: { lotId: 'L1' } },
      activeProjectBom: { version: 1, text: 'C1,CWR11HC105KBA,1' }
    });
    assert.equal(parsed.theme, theme);
    assert.deepEqual(parsed.pdnBoardRails, [{ railName: 'VCCINT', railV: 1.0 }]);
    assert.deepEqual(parsed.vaultAdjudications, { 'MIL-PRF-38535': 'accept' });
    assert.equal(parsed.ceQuizState.xp, 450);
    assert.equal(parsed.precap3dState.xp, 900);
    assert.equal(parsed.workbenchDrafts.precap.lotId, 'L1');
    assert.equal(parsed.activeProjectBom.version, 1);
  }

  assert.throws(() => {
    Utils.validateWorkspaceBackup({
      format: 'dla-milspec-workspace-backup',
      version: 1,
      theme: 'orbital',
      pdnBoardRails: 'corrupted-primitive'
    });
  }, /malformed module state/i);
});

test('validateWorkspaceBackup preserves obsolescenceNotes and Section 5 drafts and rejects malformed notes', () => {
  const parsed = Utils.validateWorkspaceBackup({
    format: 'dla-milspec-workspace-backup',
    version: 1,
    theme: 'dark',
    quickBookmarks: [],
    savedLinks: [],
    favorites: [],
    obsolescenceNotes: {
      '303135-10K-T-T': { status: 'gidep', refId: 'GIDEP-2026-01', note: 'Screen lot' }
    },
    workbenchDrafts: {
      psda: { text: 'C1,M3253505E2A105KRTB,mlcc,50V,22V,65' },
      radiation: { orbit: 'leo_sso', missionTidKrad: 15 },
      upscreening: { specId: 'prf38535', baseline: 'cots', target: 'nasa_l1' }
    }
  });
  assert.equal(parsed.obsolescenceNotes['303135-10K-T-T'].status, 'gidep');
  assert.equal(parsed.obsolescenceNotes['303135-10K-T-T'].refId, 'GIDEP-2026-01');
  assert.equal(parsed.workbenchDrafts.radiation.orbit, 'leo_sso');
  assert.equal(parsed.workbenchDrafts.upscreening.specId, 'prf38535');

  assert.throws(() => {
    Utils.validateWorkspaceBackup({
      format: 'dla-milspec-workspace-backup',
      version: 1,
      theme: 'dark',
      obsolescenceNotes: 'corrupted'
    });
  }, /malformed module state/i);
});

test('refresh-catalogs diff stats helpers, root package.json scripts, and scheduled workflow stay valid', async () => {
  const mod = await import('../scripts/refresh-catalogs.mjs');
  const before = [
    { number: 'MIL-PRF-38535', revision: 'M', title: 'ICs' },
    { number: 'MIL-PRF-55342', revision: 'H', title: 'Resistors' },
    { number: 'MIL-STD-883', revision: 'L', title: 'Old Spec' }
  ];
  const after = [
    { number: 'MIL-PRF-38535', revision: 'N', title: 'ICs' },
    { number: 'MIL-PRF-55342', revision: 'H', title: 'Resistors' },
    { number: 'MIL-PRF-32535', revision: 'A', title: 'BME MLCC' }
  ];
  const stats = mod.computeCatalogDiffStats(before, after);
  assert.equal(stats.beforeCount, 3);
  assert.equal(stats.afterCount, 3);
  assert.equal(stats.netDelta, 0);
  assert.equal(stats.added, 1);
  assert.equal(stats.removed, 1);
  assert.equal(stats.changed, 1);
  assert.deepEqual(stats.sampleAdded, ['MIL-PRF-32535']);
  assert.deepEqual(stats.sampleRemoved, ['MIL-STD-883']);

  const md = mod.formatCatalogDiffMarkdown({
    DLA: { ...stats, beforeDate: '2026-10-01', afterDate: '2026-11-01' }
  });
  assert.match(md, /### Catalog Refresh Diff Summary/);
  assert.match(md, /\| \*\*DLA\*\* \| 3 \| 3 \| 0 \| 1 \| 1 \| 1 \|/);

  const rootDir = path.resolve(__dirname, '..');
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  for (const scriptName of [
    'test', 'test:unit', 'test:ecad', 'test:e2e',
    'build', 'sw:sync', 'sw:check',
    'catalog:export', 'catalog:fetch-nasa', 'catalog:diff', 'verify'
  ]) {
    assert.ok(typeof pkg.scripts?.[scriptName] === 'string' && pkg.scripts[scriptName].length > 0, `Missing root script: ${scriptName}`);
  }

  const wfPath = path.join(rootDir, '.github', 'workflows', 'catalog-refresh.yml');
  assert.equal(fs.existsSync(wfPath), true);
  const wfText = fs.readFileSync(wfPath, 'utf8');
  assert.match(wfText, /schedule:/);
  assert.match(wfText, /refresh-catalogs\.mjs/);
  assert.match(wfText, /sync-sw\.mjs/);
  assert.match(wfText, /gh pr create/);
});

test('sw.js uses tiered precaching with lean CORE_ASSETS (<4.5 MB) and site-shell.js exposes unified app navigation', () => {
  const rootDir = path.resolve(__dirname, '..');
  const swText = fs.readFileSync(path.join(rootDir, 'sw.js'), 'utf8');
  const extract = (name) => {
    const m = new RegExp(`const ${name} = \\[([\\s\\S]*?)\\];`).exec(swText);
    assert.ok(m, `Missing ${name} in sw.js`);
    return Array.from(m[1].matchAll(/'([^']+)'/g), (x) => x[1]);
  };

  const coreUrls = extract('CORE_ASSETS');
  const optUrls = extract('OPTIONAL_APP_ASSETS');
  const imgUrls = extract('IMAGE_ASSETS');
  assert.ok(coreUrls.length > 5 && coreUrls.length < 40, `Unexpected CORE_ASSETS count: ${coreUrls.length}`);
  assert.ok(optUrls.length > 20, `Unexpected OPTIONAL_APP_ASSETS count: ${optUrls.length}`);
  assert.ok(imgUrls.length > 100, `Unexpected IMAGE_ASSETS count: ${imgUrls.length}`);

  const coreBytes = coreUrls.reduce((sum, u) => {
    if (u === './') return sum;
    const rel = decodeURIComponent(u.replace(/^\.\//, ''));
    return sum + fs.statSync(path.join(rootDir, rel)).size;
  }, 0);
  assert.ok(coreBytes < 4.5 * 1024 * 1024, `CORE_ASSETS exceeded 4.5 MB budget: ${coreBytes}`);

  for (const needle of [
    'ecad-studio.js',
    'pcb-3d-viewer/index.html',
    'boardui_wasm_bg',
    'lessons-learned.js',
    'lessons-sync.js',
    'lessons-extractors.js',
    'lessons-export.js',
    'finder-workbenches.css',
    'precap-fundamentals.css',
    'precap-3d-engine.js'
  ]) {
    assert.ok(optUrls.some((u) => u.includes(needle)), `Expected ${needle} in OPTIONAL_APP_ASSETS`);
  }
  assert.match(swText, /sanitizeLessonsCatalogForCache/);
  // Large sample fixtures (>5 MiB) stay out of the optional offline
  // pack (lazy-loaded on demand) but remain served from disk.
  assert.ok(!optUrls.some((u) => u.includes('testcase10-RevC-Full.xml')),
    'testcase10 sample must not be precached in OPTIONAL_APP_ASSETS');
  for (const u of optUrls.filter((x) => x.includes('/samples/'))) {
    const rel = decodeURIComponent(u.replace(/^\.\//, ''));
    assert.ok(fs.statSync(path.join(rootDir, rel)).size <= 5 * 1024 * 1024,
      `precached sample exceeds 5 MiB: ${u}`);
  }
  assert.ok(fs.statSync(path.join(rootDir, 'pcb-3d-viewer/samples/testcase10-RevC-Full.xml')).size > 5 * 1024 * 1024);

  const pagesYml = fs.readFileSync(path.join(rootDir, '.github', 'workflows', 'pages.yml'), 'utf8');
  assert.match(pagesYml, /OPTIONAL_APP_ASSETS/);

  const SiteShell = require(path.join(rootDir, 'DLA MilSpec Finder_files', 'site-shell.js'));
  assert.equal(SiteShell.SITE_APPS.length, 10);
  assert.equal(SiteShell.resolveHref('./', 'DLA MilSpec Finder.html#tab=tools'), './DLA%20MilSpec%20Finder.html#tab=tools');
  assert.equal(SiteShell.resolveHref('..', 'lessons-learned.html'), '../lessons-learned.html');
  const hits = SiteShell.filterQuickJumpItems('wire-bond', './');
  assert.ok(hits.some((h) => h.id === 'wirebond-3d'));
  const cdHits = SiteShell.filterQuickJumpItems('current density', './');
  assert.ok(cdHits.some((h) => h.id === 'current-density-3d'));
  const pcbHits = SiteShell.filterQuickJumpItems('ipc-2581', './');
  assert.ok(pcbHits.some((h) => h.id === 'pcb-3d-viewer'));
  const tabHits = SiteShell.filterQuickJumpItems('bom validator', './');
  assert.ok(tabHits.some((h) => h.id === 'tab-bomval'));
});

test('token-efficiency config (.rgignore, quiet/index scripts, compact AGENTS.md, synced CODE_MAP.md) is valid', async () => {
  const { pathToFileURL } = require('node:url');
  const rootDir = path.resolve(__dirname, '..');

  const rgignore = fs.readFileSync(path.join(rootDir, '.rgignore'), 'utf8');
  assert.match(rgignore, /ecad-cross-probe\/assets\//);
  assert.match(rgignore, /\*-data\.js/);

  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  for (const s of ['test:quiet', 'test:unit:quiet', 'test:e2e:quiet', 'index:gen', 'index:check']) {
    assert.ok(typeof pkg.scripts?.[s] === 'string' && pkg.scripts[s].length > 0, `Missing script: ${s}`);
  }

  const agents = fs.readFileSync(path.join(rootDir, 'AGENTS.md'), 'utf8');
  assert.ok(agents.split(/\r?\n/).length <= 110, 'AGENTS.md should stay compact');
  assert.match(agents, /test:quiet/);
  assert.match(agents, /CODE_MAP\.md/);
  assert.match(agents, /innerHTML/);

  const codeMapPath = path.join(rootDir, 'docs', 'CODE_MAP.md');
  assert.equal(fs.existsSync(codeMapPath), true);
  const { buildCodeMap } = await import(pathToFileURL(path.join(rootDir, 'scripts', 'gen-index.mjs')).href);
  const current = fs.readFileSync(codeMapPath, 'utf8').replace(/\r\n/g, '\n');
  assert.equal(current, buildCodeMap(), 'docs/CODE_MAP.md is out of sync; run npm run index:gen');
});

test('ci.yml enforces index:check, zero innerHTML, ECAD diff check, and site-shell exposes initSwUpdatePrompt', () => {
  const rootDir = path.resolve(__dirname, '..');
  const ci = fs.readFileSync(path.join(rootDir, '.github', 'workflows', 'ci.yml'), 'utf8');
  assert.match(ci, /cache:\s*'npm'/);
  assert.match(ci, /npm run index:check/);
  assert.match(ci, /innerHTML/);
  assert.match(ci, /git diff --exit-code ecad-cross-probe\//);

  const SiteShell = require(path.join(rootDir, 'DLA MilSpec Finder_files', 'site-shell.js'));
  assert.equal(typeof SiteShell.initSwUpdatePrompt, 'function');
});
