#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outPath = path.join(rootDir, 'docs', 'CODE_MAP.md');

function toPosix(rel) {
  return rel.replace(/\\/g, '/');
}

function readLines(relPath) {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf8').replace(/\r\n/g, '\n').split('\n');
}

function listFiles(dirRel, predicate) {
  const abs = path.join(rootDir, dirRel);
  if (!fs.existsSync(abs)) return [];
  return fs
    .readdirSync(abs, { withFileTypes: true })
    .filter((entry) => entry.isFile() && predicate(entry.name))
    .map((entry) => toPosix(path.join(dirRel, entry.name)))
    .sort((a, b) => a.localeCompare(b, 'en'));
}

function listFilesRecursive(dirRel, predicate) {
  const abs = path.join(rootDir, dirRel);
  if (!fs.existsSync(abs)) return [];
  const results = [];
  const walk = (curAbs, curRel) => {
    const entries = fs.readdirSync(curAbs, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'en'));
    for (const entry of entries) {
      const nextAbs = path.join(curAbs, entry.name);
      const nextRel = toPosix(path.join(curRel, entry.name));
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '__tests__') continue;
        walk(nextAbs, nextRel);
      } else if (entry.isFile() && predicate(entry.name, nextRel)) {
        results.push(nextRel);
      }
    }
  };
  walk(abs, dirRel);
  return results;
}

function wrapItems(items, maxPerLine = 8) {
  const out = [];
  for (let i = 0; i < items.length; i += maxPerLine) {
    out.push(items.slice(i, i + maxPerLine).join(', '));
  }
  return out;
}

function truncate(str, maxLen = 86) {
  const clean = str.replace(/\s+/g, ' ').trim();
  return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}…` : clean;
}

function collectHtmlSection() {
  const htmlFiles = listFiles('.', (n) => n.endsWith('.html') && n !== 'index.html');
  const lines = ['## HTML Entry Pages & Key Landmarks', ''];
  for (const rel of htmlFiles) {
    const fileLines = readLines(rel);
    const items = [];
    for (let i = 0; i < fileLines.length; i += 1) {
      const line = fileLines[i];
      if (/<main\b/i.test(line)) {
        const idMatch = /\bid="([^"]+)"/.exec(line);
        items.push(`L${i + 1}:main${idMatch ? '#' + idMatch[1] : ''}`);
        continue;
      }
      const secMatch = /<section\b[^>]*\bid="([^"]+)"/i.exec(line);
      if (secMatch) {
        items.push(`L${i + 1}:#${secMatch[1]}`);
        continue;
      }
      const divMatch = /<div\b[^>]*\bid="([^"]*(?:Modal|Section|Palette|Overlay|MenuDropdown)[^"]*)"/i.exec(line);
      if (divMatch) {
        items.push(`L${i + 1}:#${divMatch[1]}`);
      }
    }
    lines.push(`### ${rel} (${fileLines.length} lines)`);
    if (items.length) {
      const capped = items.slice(0, 40);
      for (const row of wrapItems(capped, 6)) lines.push(`- ${row}`);
      if (items.length > 40) lines.push(`- (+${items.length - 40} more landmarks)`);
    } else {
      lines.push('- (minimal shell)');
    }
    lines.push('');
  }
  return lines;
}

function extractSymbolsFromModule(rel, fileLines) {
  const isTsOrMjs = rel.endsWith('.ts') || rel.endsWith('.tsx') || rel.endsWith('.mjs');
  const syms = [];
  for (let i = 0; i < fileLines.length; i += 1) {
    const line = fileLines[i];
    if (isTsOrMjs) {
      let m = /^export\s+(?:default\s+)?(?:async\s+)?(?:function|const|class)\s+([A-Za-z0-9_]+)/.exec(line);
      if (m) {
        syms.push(`L${i + 1}:${m[1]}`);
        continue;
      }
      if (rel.endsWith('.mjs')) {
        m = /^(?:async\s+)?function\s+([A-Za-z0-9_]+)\s*\(/.exec(line);
        if (m) syms.push(`L${i + 1}:${m[1]}`);
      }
    } else {
      // UMD pure-JS files: 2-space top-level helpers and 4-space controller entry points
      const m = /^( {2}| {4})function\s+([A-Za-z0-9_]+)\s*\(/.exec(line);
      if (m) syms.push({ line: i + 1, name: m[2], depth: m[1].length });
    }
  }
  if (isTsOrMjs) {
    return syms.slice(0, 40);
  }
  const top = syms.filter((s) => s.depth === 2);
  const inner = syms.filter((s) => s.depth === 4);
  const chosen = top.length >= 25 ? top.slice(0, 40) : [...top, ...inner].slice(0, 40);
  chosen.sort((a, b) => a.line - b.line);
  const totalCount = syms.length;
  const formatted = chosen.map((s) => `L${s.line}:${s.name}`);
  if (totalCount > chosen.length) {
    formatted.push(`(+${totalCount - chosen.length} more)`);
  }
  return formatted;
}

function collectModulesSection() {
  const jsFiles = listFiles('DLA MilSpec Finder_files', (n) => n.endsWith('.js') && !n.endsWith('-data.js'));
  const scriptFiles = listFiles('scripts', (n) => n.endsWith('.mjs'));
  const ecadFiles = listFilesRecursive('ecad-studio/src', (n) => /\.(ts|tsx)$/.test(n) && !n.endsWith('.test.ts') && !n.endsWith('.d.ts'));
  const pcb3dFiles = listFilesRecursive('pcb-3d-studio/src', (n) => /\.(ts|tsx)$/.test(n) && !n.endsWith('.test.ts') && !n.endsWith('.d.ts'));

  const groups = [
    ['JS Modules (DLA MilSpec Finder_files/, excluding *-data.js)', jsFiles],
    ['Scripts (scripts/)', scriptFiles],
    ['ECAD Studio (ecad-studio/src/)', ecadFiles],
    ['3D PCB Viewer Studio (pcb-3d-studio/src/)', pcb3dFiles],
  ];

  const lines = [];
  for (const [heading, files] of groups) {
    lines.push(`## ${heading}`, '');
    for (const rel of files) {
      const fileLines = readLines(rel);
      const syms = extractSymbolsFromModule(rel, fileLines);
      lines.push(`### ${rel} (${fileLines.length} lines)`);
      if (syms.length) {
        for (const row of wrapItems(syms, 7)) lines.push(`- ${row}`);
      } else {
        lines.push('- (no top-level named functions/exports)');
      }
    }
    lines.push('');
  }
  return lines;
}

function collectCssSection() {
  const cssFiles = [
    'DLA MilSpec Finder_files/finder.css',
    'DLA MilSpec Finder_files/finder-workbenches.css',
    'DLA MilSpec Finder_files/lessons-learned.css',
    'DLA MilSpec Finder_files/site-shell.css',
    'ecad-studio/src/index.css',
    'pcb-3d-studio/src/index.css',
  ].filter((rel) => fs.existsSync(path.join(rootDir, rel)));

  const lines = ['## CSS Section Map', ''];
  for (const rel of cssFiles) {
    const fileLines = readLines(rel);
    const items = [];
    for (let i = 0; i < fileLines.length; i += 1) {
      const line = fileLines[i].trim();
      if (line.startsWith('/*') && line.endsWith('*/') && !fileLines[i].startsWith(' ')) {
        const label = truncate(line.replace(/^\/\*+|\*+\/$/g, '').trim(), 54);
        if (label) items.push(`L${i + 1}:"${label}"`);
      } else if (/^@media\s+print\b/.test(line)) {
        items.push(`L${i + 1}:@media print`);
      }
    }
    lines.push(`### ${rel} (${fileLines.length} lines)`);
    const capped = items.slice(0, 32);
    if (capped.length) {
      for (const row of wrapItems(capped, 4)) lines.push(`- ${row}`);
      if (items.length > 32) lines.push(`- (+${items.length - 32} more sections)`);
    } else {
      lines.push('- (compact stylesheet)');
    }
  }
  lines.push('');
  return lines;
}

function collectTestsSection() {
  const nodeTests = listFiles('tests', (n) => n.endsWith('.test.js'));
  const ecadTests = [];
  const walkTests = (curAbs, curRel) => {
    if (!fs.existsSync(curAbs)) return;
    for (const entry of fs.readdirSync(curAbs, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
      const nextAbs = path.join(curAbs, entry.name);
      const nextRel = toPosix(path.join(curRel, entry.name));
      if (entry.isDirectory() && entry.name !== 'node_modules') walkTests(nextAbs, nextRel);
      else if (entry.isFile() && /\.test\.(ts|tsx)$/.test(entry.name)) ecadTests.push(nextRel);
    }
  };
  walkTests(path.join(rootDir, 'ecad-studio/src'), 'ecad-studio/src');
  walkTests(path.join(rootDir, 'pcb-3d-studio/src'), 'pcb-3d-studio/src');

  const lines = ['## Test Suites Map', ''];
  for (const rel of [...nodeTests, ...ecadTests]) {
    const fileLines = readLines(rel);
    const items = [];
    for (let i = 0; i < fileLines.length; i += 1) {
      const m = /^\s*(?:test|it|describe)\(\s*(['"`])((?:\\.|(?!\1).)+)\1/.exec(fileLines[i]);
      if (m) items.push(`L${i + 1}: ${truncate(m[2], 78)}`);
    }
    lines.push(`### ${rel} (${fileLines.length} lines, ${items.length} cases)`);
    const capped = items.slice(0, 35);
    for (const row of capped) lines.push(`- ${row}`);
    if (items.length > 35) lines.push(`- (+${items.length - 35} more)`);
  }
  lines.push('');
  return lines;
}

export function buildCodeMap() {
  const sections = [
    '# CODE_MAP.md',
    '',
    '<!-- Auto-generated by scripts/gen-index.mjs — do not edit manually. Run: npm run index:gen -->',
    '',
    'Search with `rg <term> docs/CODE_MAP.md` before opening large files, then read narrow `StartLine`/`EndLine` slices.',
    '',
    ...collectHtmlSection(),
    ...collectModulesSection(),
    ...collectCssSection(),
    ...collectTestsSection(),
  ];
  return `${sections.join('\n').trimEnd()}\n`;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const checkOnly = process.argv.includes('--check');
  const next = buildCodeMap();
  const current = fs.existsSync(outPath) ? fs.readFileSync(outPath, 'utf8').replace(/\r\n/g, '\n') : '';
  const lineCount = next.trimEnd().split('\n').length;

  if (checkOnly) {
    if (current !== next) {
      console.error(`docs/CODE_MAP.md is out of sync (expected ${lineCount} lines). Run: npm run index:gen`);
      process.exit(1);
    }
    console.log(`docs/CODE_MAP.md is in sync (${lineCount} lines).`);
  } else {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, next, 'utf8');
    console.log(`Generated docs/CODE_MAP.md (${lineCount} lines).`);
  }
}
