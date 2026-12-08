#!/usr/bin/env node
/**
 * Catalog snapshot compiler & refresh helper for DLA Mil-Spec Finder.
 *
 * Usage:
 *   # Compile a validated DLA, JEDEC, or NASA snapshot JSON into its compact JS catalog:
 *   node scripts/refresh-catalogs.mjs --compile path/to/snapshot.json
 *
 *   # Export current shipped JS catalogs to JSON snapshots for review/editing:
 *   node scripts/refresh-catalogs.mjs --export-json ./snapshots
 *
 *   # Fetch latest NASA All Standards HTML table and rebuild nasa-catalog-data.js:
 *   node scripts/refresh-catalogs.mjs --fetch-nasa
 */

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const filesDir = path.join(rootDir, 'DLA MilSpec Finder_files');
const require = createRequire(import.meta.url);
const Utils = require(path.join(filesDir, 'catalog-utils.js'));

function loadBrowserCatalog(filename) {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(filesDir, filename), 'utf8'), sandbox);
  return sandbox.window;
}

export function sanitizeCatalogText(str) {
  return String(str == null ? '' : str)
    .replace(/\u00e2\u20ac\u009c|\u00e2\u20ac\u0153/g, '“')
    .replace(/\u00e2\u20ac\u009d/g, '”')
    .replace(/\u00e2\u20ac\u2122/g, '’')
    .replace(/\u00e2\u20ac\u201c/g, '–')
    .replace(/\u00e2\u20ac\u201d/g, '—')
    .replace(/\u00e2\u20ac\u00a2/g, '•')
    .replace(/\u00e2\u20ac\u0090/g, '‐')
    .replace(/\u00e2\u2030\u00a4/g, '≤')
    .replace(/\u00e2\u2030\u00a5/g, '≥')
    .replace(/\u00c2\u00b4/g, '´')
    .replace(/\u00c2\u00ae/g, '®')
    .replace(/\u00c2\u00b7/g, '·')
    .replace(/\u00c2\u00b0/g, '°')
    .replace(/\bSingle\u00bfsided\b/g, 'Single-sided')
    .replace(/(\d(?:\.\d+)?)\s*\u00bf\b/g, '$1 Ω')
    .replace(/(\d(?:\.\d+)?)\s*\u00bf(?=[,\s)])/g, '$1 Ω')
    .replace(/PPM\/\u00bfC\b/g, 'PPM/°C');
}

export function compileDlaJs(records) {
  const sanitizedRecords = records.map((d) => ({
    ...d,
    description: sanitizeCatalogText(d.description)
  }));
  const types = [];
  const typeIndex = new Map();
  const rows = sanitizedRecords.map((d) => {
    const key = JSON.stringify([d.type, d.code, d.typeLabel, d.linkType]);
    if (!typeIndex.has(key)) {
      typeIndex.set(key, types.length);
      types.push([d.type, d.code, d.typeLabel, d.linkType]);
    }
    const t = typeIndex.get(key);
    const expectedFile = d.linkType === 'pdf' ? `${d.number}.pdf` : '';
    const fileOverride = d.file === expectedFile ? '' : d.file;
    const row = [t, d.number, d.description, d.fsc, d.revision, d.date, d.size];
    if (fileOverride) row.push(fileOverride);
    while (row.length > 3 && row[row.length - 1] === '') row.pop();
    return row;
  });

  const code = [
    '(function () {',
    `  var TYPES = ${JSON.stringify(types)};`,
    '  var PDF_BASE = "https://weaponssupportapps.dla.mil/Downloads/MilSpec/";',
    '  var DETAIL_BASE = "https://weaponssupportapps.dla.mil/Programs/MilSpec/ListDocs.aspx?BasicDoc=";',
    `  var ROWS = ${JSON.stringify(rows)};`,
    '  window.DLA_CATALOG = ROWS.map(function (r) {',
    '    var t = TYPES[r[0]];',
    '    var number = r[1];',
    '    var file = r[7] || (t[3] === "pdf" ? number + ".pdf" : "");',
    '    return {',
    '      type: t[0],',
    '      code: t[1],',
    '      typeLabel: t[2],',
    '      linkType: t[3],',
    '      number: number,',
    '      description: r[2],',
    '      fsc: r[3] || "",',
    '      revision: r[4] || "",',
    '      date: r[5] || "",',
    '      file: file,',
    '      size: r[6] || "",',
    '      url: t[3] === "pdf" ? PDF_BASE + t[1] + "/" + file : DETAIL_BASE + number',
    '    };',
    '  });',
    '})();',
    ''
  ].join('\n');

  const check = { window: {} };
  vm.runInNewContext(code, check);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(check.window.DLA_CATALOG)), JSON.parse(JSON.stringify(sanitizedRecords)));
  return code;
}

export function compileJedecJs(families, records) {
  const sanitizedRecords = records.map((r) => ({
    ...r,
    title: sanitizeCatalogText(r.title),
    comments: r.comments ? sanitizeCatalogText(r.comments) : r.comments
  }));
  const famIdToIdx = new Map(families.map((f, i) => [f.id, i]));
  const statuses = [];
  const statusToIdx = new Map();
  const NODE_PREFIX = 'https://www.jedec.org/node/';
  const LANDING_URL = 'https://www.jedec.org/standards-documents';

  const rows = sanitizedRecords.map((r) => {
    const fams = Array.isArray(r.families) ? r.families : [r.family];
    const famEncoded = fams.length === 1 && fams[0] === r.family
      ? famIdToIdx.get(r.family)
      : [famIdToIdx.get(r.family), ...fams.map((f) => famIdToIdx.get(f))];
    const st = r.status || '';
    if (!statusToIdx.has(st)) { statusToIdx.set(st, statuses.length); statuses.push(st); }
    const stIdx = statusToIdx.get(st);
    let urlEncoded;
    if (r.direct === false && r.url === LANDING_URL) {
      urlEncoded = 0;
    } else if (r.direct !== false && r.url.startsWith(NODE_PREFIX) && /^\d+$/.test(r.url.slice(NODE_PREFIX.length))) {
      urlEncoded = Number(r.url.slice(NODE_PREFIX.length));
    } else {
      urlEncoded = [r.url, r.direct !== false ? 1 : 0];
    }
    const row = [famEncoded, r.number, r.title, urlEncoded, r.date || '', stIdx, r.comments || '', r.catalogOccurrences || 1];
    if (row[7] === 1) {
      row.pop();
      if (row[6] === '') {
        row.pop();
        if (row[5] === 0) {
          row.pop();
          if (row[4] === '') row.pop();
        }
      }
    }
    return row;
  });

  const code = [
    '(function () {',
    `  var FAMILIES = ${JSON.stringify(families)};`,
    `  var STATUSES = ${JSON.stringify(statuses)};`,
    '  var NODE_BASE = "https://www.jedec.org/node/";',
    '  var LANDING_URL = "https://www.jedec.org/standards-documents";',
    `  var ROWS = ${JSON.stringify(rows)};`,
    '  window.JEDEC_FAMILIES = FAMILIES;',
    '  window.JEDEC_CATALOG = ROWS.map(function (r) {',
    '    var famField = r[0];',
    '    var family, families;',
    '    if (Array.isArray(famField)) {',
    '      family = FAMILIES[famField[0]].id;',
    '      families = famField.slice(1).map(function (idx) { return FAMILIES[idx].id; });',
    '    } else {',
    '      family = FAMILIES[famField].id;',
    '      families = [family];',
    '    }',
    '    var urlField = r[3];',
    '    var url, direct;',
    '    if (urlField === 0) {',
    '      url = LANDING_URL;',
    '      direct = false;',
    '    } else if (typeof urlField === "number") {',
    '      url = NODE_BASE + urlField;',
    '      direct = true;',
    '    } else {',
    '      url = urlField[0];',
    '      direct = Boolean(urlField[1]);',
    '    }',
    '    return {',
    '      family: family,',
    '      families: families,',
    '      number: r[1],',
    '      title: r[2],',
    '      date: r[4] || "",',
    '      status: STATUSES[r[5] || 0] || "",',
    '      comments: r[6] || "",',
    '      url: url,',
    '      direct: direct,',
    '      catalogOccurrences: r[7] || 1',
    '    };',
    '  });',
    '})();',
    ''
  ].join('\n');

  const check = { window: {} };
  vm.runInNewContext(code, check);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(check.window.JEDEC_FAMILIES)), JSON.parse(JSON.stringify(families)));
  assert.deepStrictEqual(JSON.parse(JSON.stringify(check.window.JEDEC_CATALOG)), JSON.parse(JSON.stringify(sanitizedRecords)));
  return code;
}

export function compileNasaJs(snapshotDate, records) {
  const rows = records.map((r) => [
    r.number, r.version || '', r.title, r.documentDate || '',
    r.changeNumber || '', r.changeDate || '', r.revalidationDate || ''
  ]);
  const code = [
    `window.NASA_STANDARDS_CATALOG_SNAPSHOT_DATE = ${JSON.stringify(snapshotDate)};`,
    'window.NASA_STANDARDS_CATALOG_SNAPSHOT = {',
    "  format: 'nasa-all-standards-snapshot',",
    '  version: 1,',
    "  source: 'NASA',",
    "  sourceUrl: 'https://standards.nasa.gov/all-standards',",
    `  snapshotDate: ${JSON.stringify(snapshotDate)},`,
    `  recordCount: ${records.length}`,
    '};',
    'window.NASA_STANDARDS_CATALOG = [',
    rows.map((row) => `  ${JSON.stringify(row)}`).join(',\n'),
    '].map(function (row) {',
    '  return {',
    '    number: row[0],',
    '    version: row[1],',
    '    title: row[2],',
    '    documentDate: row[3],',
    '    changeNumber: row[4],',
    '    changeDate: row[5],',
    '    revalidationDate: row[6],',
    "    url: 'https://standards.nasa.gov/standard/NASA/' + row[0].replace(/\\./g, '')",
    '  };',
    '});',
    ''
  ].join('\n');
  return code;
}

function updateHtmlSnapshotDate(source, snapshotDate) {
  const htmlPath = path.join(rootDir, 'DLA MilSpec Finder.html');
  let html = fs.readFileSync(htmlPath, 'utf8');
  const attr = source === 'DLA' ? 'id="dlaSnapshotNote"' : 'id="jedecSnapshotNote"';
  html = html.replace(
    new RegExp(`(${attr}[^>]*data-snapshot-date=")[^"]+(")`),
    `$1${snapshotDate}$2`
  );
  fs.writeFileSync(htmlPath, html, 'utf8');
}

async function runCli() {
  const args = process.argv.slice(2);
  if (args[0] === '--compile' && args[1]) {
    const raw = JSON.parse(fs.readFileSync(args[1], 'utf8'));
    const snapshot = Utils.validateCatalogSnapshot(raw);
    if (snapshot.source === 'DLA') {
      const js = compileDlaJs(snapshot.records);
      fs.writeFileSync(path.join(filesDir, 'catalog-data.js'), js, 'utf8');
      updateHtmlSnapshotDate('DLA', snapshot.snapshotDate);
      console.log(`Compiled DLA catalog (${snapshot.records.length} records, ${js.length} bytes).`);
    } else if (snapshot.source === 'JEDEC') {
      const js = compileJedecJs(snapshot.families, snapshot.records);
      fs.writeFileSync(path.join(filesDir, 'jedec-catalog-data.js'), js, 'utf8');
      updateHtmlSnapshotDate('JEDEC', snapshot.snapshotDate);
      console.log(`Compiled JEDEC catalog (${snapshot.records.length} records, ${js.length} bytes).`);
    } else if (snapshot.source === 'NASA') {
      const js = compileNasaJs(snapshot.snapshotDate, snapshot.records);
      fs.writeFileSync(path.join(filesDir, 'nasa-catalog-data.js'), js, 'utf8');
      console.log(`Compiled NASA catalog (${snapshot.records.length} records, ${js.length} bytes).`);
    }
    return;
  }

  if (args[0] === '--export-json') {
    const outDir = path.resolve(args[1] || path.join(rootDir, 'snapshots'));
    fs.mkdirSync(outDir, { recursive: true });
    const dlaWin = loadBrowserCatalog('catalog-data.js');
    const jedecWin = loadBrowserCatalog('jedec-catalog-data.js');
    const nasaWin = loadBrowserCatalog('nasa-catalog-data.js');
    const today = new Date().toISOString().slice(0, 10);

    fs.writeFileSync(path.join(outDir, 'dla-snapshot.json'), JSON.stringify({
      format: 'dla-milspec-catalog-snapshot',
      version: 1,
      source: 'DLA',
      snapshotDate: today,
      records: dlaWin.DLA_CATALOG
    }, null, 2));
    fs.writeFileSync(path.join(outDir, 'jedec-snapshot.json'), JSON.stringify({
      format: 'dla-milspec-catalog-snapshot',
      version: 1,
      source: 'JEDEC',
      snapshotDate: today,
      families: jedecWin.JEDEC_FAMILIES,
      records: jedecWin.JEDEC_CATALOG
    }, null, 2));
    fs.writeFileSync(path.join(outDir, 'nasa-snapshot.json'), JSON.stringify({
      ...nasaWin.NASA_STANDARDS_CATALOG_SNAPSHOT,
      records: nasaWin.NASA_STANDARDS_CATALOG
    }, null, 2));
    console.log(`Exported DLA, JEDEC, and NASA JSON snapshots to ${outDir}`);
    return;
  }

  if (args[0] === '--fetch-nasa') {
    const res = await fetch('https://standards.nasa.gov/all-standards');
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching NASA standards`);
    const html = await res.text();
    const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    const cellRegex = /<td[^>]*>([\s\S]*?)<\/td>/gi;
    const stripTags = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
    const records = [];
    let match;
    while ((match = rowRegex.exec(html)) !== null) {
      const cells = [];
      let cm;
      while ((cm = cellRegex.exec(match[1])) !== null) cells.push(stripTags(cm[1]));
      if (cells.length >= 4 && /^NASA-/i.test(cells[0])) {
        records.push({
          number: cells[0],
          version: cells[1] || '',
          title: cells[2] || '',
          documentDate: cells[3] || '',
          changeNumber: cells[4] || '',
          changeDate: cells[5] || '',
          revalidationDate: cells[6] || '',
          url: `https://standards.nasa.gov/standard/NASA/${cells[0].replace(/\./g, '')}`
        });
      }
    }
    const today = new Date().toISOString().slice(0, 10);
    const validated = Utils.validateCatalogSnapshot({
      format: 'nasa-all-standards-snapshot',
      version: 1,
      source: 'NASA',
      snapshotDate: today,
      records
    });
    const js = compileNasaJs(today, validated.records);
    fs.writeFileSync(path.join(filesDir, 'nasa-catalog-data.js'), js, 'utf8');
    console.log(`Fetched and compiled ${validated.records.length} NASA standards (${today}).`);
    return;
  }

  if (args[0] === '--diff-stats' && args[1] && args[2]) {
    const beforeDir = path.resolve(args[1]);
    const afterDir = path.resolve(args[2]);
    const mdIdx = args.indexOf('--markdown');
    const mdOut = mdIdx !== -1 && args[mdIdx + 1] ? path.resolve(args[mdIdx + 1]) : null;
    const summary = compareSnapshotDirs(beforeDir, afterDir);
    if (mdOut) {
      fs.writeFileSync(mdOut, formatCatalogDiffMarkdown(summary), 'utf8');
    }
    console.log(JSON.stringify(summary, null, 2));
    return;
  }

  if (args[0] === '--snapshot-summary') {
    const dlaWin = loadBrowserCatalog('catalog-data.js');
    const jedecWin = loadBrowserCatalog('jedec-catalog-data.js');
    const nasaWin = loadBrowserCatalog('nasa-catalog-data.js');
    console.log(JSON.stringify({
      dla: { count: (dlaWin.DLA_CATALOG || []).length },
      jedec: { count: (jedecWin.JEDEC_CATALOG || []).length },
      nasa: {
        count: (nasaWin.NASA_STANDARDS_CATALOG || []).length,
        snapshotDate: nasaWin.NASA_STANDARDS_CATALOG_SNAPSHOT_DATE || ''
      }
    }, null, 2));
    return;
  }

  console.log([
    'Usage:',
    '  node scripts/refresh-catalogs.mjs --compile <snapshot.json>',
    '  node scripts/refresh-catalogs.mjs --export-json [outDir]',
    '  node scripts/refresh-catalogs.mjs --fetch-nasa',
    '  node scripts/refresh-catalogs.mjs --diff-stats <beforeDir> <afterDir> [--markdown out.md]',
    '  node scripts/refresh-catalogs.mjs --snapshot-summary'
  ].join('\n'));
}

export function computeCatalogDiffStats(beforeRecords, afterRecords) {
  const toMap = (list) => {
    const map = new Map();
    (Array.isArray(list) ? list : []).forEach((rec) => {
      if (!rec || !rec.number) return;
      map.set(String(rec.number).trim(), rec);
    });
    return map;
  };
  const bMap = toMap(beforeRecords);
  const aMap = toMap(afterRecords);
  let added = 0;
  let removed = 0;
  let changed = 0;
  const sampleAdded = [];
  const sampleRemoved = [];

  for (const [k, rec] of aMap.entries()) {
    if (!bMap.has(k)) {
      added += 1;
      if (sampleAdded.length < 10) sampleAdded.push(k);
    } else if (JSON.stringify(bMap.get(k)) !== JSON.stringify(rec)) {
      changed += 1;
    }
  }
  for (const k of bMap.keys()) {
    if (!aMap.has(k)) {
      removed += 1;
      if (sampleRemoved.length < 10) sampleRemoved.push(k);
    }
  }
  return {
    beforeCount: bMap.size,
    afterCount: aMap.size,
    netDelta: aMap.size - bMap.size,
    added,
    removed,
    changed,
    sampleAdded,
    sampleRemoved
  };
}

export function compareSnapshotDirs(beforeDir, afterDir) {
  const files = [
    { key: 'DLA', file: 'dla-snapshot.json' },
    { key: 'JEDEC', file: 'jedec-snapshot.json' },
    { key: 'NASA', file: 'nasa-snapshot.json' }
  ];
  const results = {};
  for (const entry of files) {
    const bPath = path.join(beforeDir, entry.file);
    const aPath = path.join(afterDir, entry.file);
    const bJson = fs.existsSync(bPath) ? JSON.parse(fs.readFileSync(bPath, 'utf8')) : { records: [] };
    const aJson = fs.existsSync(aPath) ? JSON.parse(fs.readFileSync(aPath, 'utf8')) : { records: [] };
    results[entry.key] = {
      ...computeCatalogDiffStats(bJson.records, aJson.records),
      beforeDate: bJson.snapshotDate || '',
      afterDate: aJson.snapshotDate || ''
    };
  }
  return results;
}

export function formatCatalogDiffMarkdown(summary) {
  const lines = [
    '### Catalog Refresh Diff Summary',
    '',
    '| Catalog | Before | After | Net Δ | Added | Removed | Modified | Snapshot Date |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |'
  ];
  for (const key of Object.keys(summary || {})) {
    const s = summary[key];
    const deltaStr = s.netDelta > 0 ? `+${s.netDelta}` : String(s.netDelta);
    lines.push(`| **${key}** | ${s.beforeCount} | ${s.afterCount} | ${deltaStr} | ${s.added} | ${s.removed} | ${s.changed} | ${s.beforeDate || '—'} → ${s.afterDate || '—'} |`);
  }
  return lines.join('\n') + '\n';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
