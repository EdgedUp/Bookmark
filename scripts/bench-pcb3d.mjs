#!/usr/bin/env node
/**
 * Large-board performance + bundle budget gate for pcb-3d-viewer.
 *
 * Timing metrics are only comparable on the same machine: they gate against
 * the committed baseline only when the machine fingerprint matches, and
 * against a --compare-to results file (base generated on the same runner)
 * only when fixture identity and fingerprint match (or --allow-cross-machine
 * is passed explicitly). Bundle bytes always gate: absolute caps from
 * check-pcb3d-assets.mjs plus a >5% entry/eager growth policy vs the
 * reference. See docs/perf-budget-ci.md.
 *
 * Pure helpers (parseArgs, machineFingerprint, compareMetrics,
 * validateFixtureIdentity, planBaselineWrite, buildBaselinePayload) are
 * exported for tests; esbuild and the Chrome CDP helper are required lazily
 * so importing this module needs neither.
 */
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { measurePcb3dAssetBudgets } from './check-pcb3d-assets.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const studioDir = path.join(rootDir, 'pcb-3d-studio');
const fixturePath = path.join(studioDir, 'public', 'samples', 'testcase10-RevC-Full.xml');
const defaultBaselinePath = path.join(rootDir, 'bench-baseline.json');
const defaultResultsPath = path.join(rootDir, 'bench-results', 'latest.json');

export const DEFAULT_MAX_REGRESSION_PCT = 20;
export const BYTE_GROWTH_MAX_PCT = 5;
export const DEFAULT_TIMEOUT_MS = 300_000;

export const METRIC_DEFINITIONS = Object.freeze({
  timeToFirstRenderMs:
    'Wall time from handing the fixture file to #pcbFileInput until the board filename is visible, ' +
    'no "Converting IPC-2581" progress overlay and no "Loading component models" text remain, a sized ' +
    'canvas exists, and a double requestAnimationFrame has painted.',
  peakNodeJsHeapMb:
    'Sampled Node JS heap: maximum heapUsed sampled at phase boundaries (after normalize/sanitize/' +
    'parse/DRC/connectivity) in the isolated driver process. Not a true peak; metric key unchanged.',
  peakBrowserJsHeapMb:
    'Sampled Chrome JS heap: maximum JSHeapUsedSize sampled after first render, after orbit, and ' +
    'after opening the Models tab. Not a true peak; metric key unchanged.',
  orbitLongTaskCount:
    'Long tasks (>50 ms) whose startTime falls inside the orbit-drag window (performance.now in page), ' +
    'after draining load-time tasks via a recreated observer + idle wait.',
  orbitLongTaskMaxMs: 'Duration of the longest long task starting inside the orbit-drag window.',
});

const USAGE =
  'Usage: node scripts/bench-pcb3d.mjs [--runs=N] [--build] [--skip-browser] ' +
  '[--compare-to=<results.json>] [--baseline-file=<path>] [--results-file=<path>] ' +
  '[--write-baseline] [--results-only] [--allow-cross-machine] [--timeout-ms=N]';

export function parseArgs(argv) {
  const opts = {
    runs: 3,
    writeBaseline: false,
    skipBrowser: false,
    build: false,
    allowCrossMachine: false,
    resultsOnly: false,
    compareTo: null,
    baselineFile: null,
    resultsFile: null,
    timeoutMs: DEFAULT_TIMEOUT_MS,
  };
  const valueOf = (arg, flag) => {
    const value = arg.slice(flag.length + 1);
    if (!value) throw new Error(`Missing value for ${flag}. ${USAGE}`);
    return value;
  };
  for (const arg of argv) {
    if (arg === '--write-baseline') opts.writeBaseline = true;
    else if (arg === '--skip-browser') opts.skipBrowser = true;
    else if (arg === '--build') opts.build = true;
    else if (arg === '--allow-cross-machine') opts.allowCrossMachine = true;
    else if (arg === '--results-only') opts.resultsOnly = true;
    else if (arg.startsWith('--runs=')) {
      const n = Number(valueOf(arg, '--runs'));
      if (!Number.isInteger(n) || n < 1 || n > 11) {
        throw new Error(`Invalid --runs value: ${arg} (integer 1-11). ${USAGE}`);
      }
      opts.runs = n;
    } else if (arg.startsWith('--timeout-ms=')) {
      const n = Number(valueOf(arg, '--timeout-ms'));
      if (!Number.isInteger(n) || n < 100 || n > 3_600_000) {
        throw new Error(`Invalid --timeout-ms value: ${arg} (integer 100-3600000). ${USAGE}`);
      }
      opts.timeoutMs = n;
    } else if (arg.startsWith('--compare-to=')) opts.compareTo = valueOf(arg, '--compare-to');
    else if (arg.startsWith('--baseline-file=')) opts.baselineFile = valueOf(arg, '--baseline-file');
    else if (arg.startsWith('--results-file=')) opts.resultsFile = valueOf(arg, '--results-file');
    else throw new Error(`Unknown argument: ${arg}. ${USAGE}`);
  }
  if (opts.writeBaseline && opts.compareTo) {
    throw new Error('--write-baseline cannot be combined with --compare-to (a baseline write never self-compares).');
  }
  if (opts.writeBaseline && opts.resultsOnly) {
    throw new Error('--write-baseline cannot be combined with --results-only.');
  }
  if (opts.compareTo && opts.resultsOnly) {
    throw new Error('--compare-to cannot be combined with --results-only.');
  }
  if (opts.writeBaseline && opts.skipBrowser) {
    throw new Error(
      '--write-baseline requires browser metrics; refusing to write a partial baseline under --skip-browser.',
    );
  }
  return opts;
}

/**
 * Identity of the machine a timing measurement was taken on. Timing gates
 * require an exact match; chromeVersion is included when a browser ran.
 * Overrides are injectable for tests.
 */
export function machineFingerprint(overrides = {}) {
  const cpus = overrides.cpus ?? os.cpus();
  const nodeVersion = overrides.nodeVersion ?? process.version;
  const nodeMajorMatch = /^v?(\d+)/.exec(String(nodeVersion));
  return {
    platform: overrides.platform ?? os.platform(),
    arch: overrides.arch ?? os.arch(),
    cpuModel: overrides.cpuModel ?? (cpus[0]?.model ? String(cpus[0].model).trim() : null),
    cpuCount: overrides.cpuCount ?? (cpus.length || null),
    nodeMajor: overrides.nodeMajor ?? (nodeMajorMatch ? Number(nodeMajorMatch[1]) : null),
    chromeVersion: overrides.chromeVersion ?? null,
  };
}

const FINGERPRINT_FIELDS = ['platform', 'arch', 'cpuModel', 'cpuCount', 'nodeMajor'];

/**
 * List fingerprint mismatches (including unknown/missing values) between the
 * current machine and a reference fingerprint. Empty array = exact match.
 * Chrome is compared only when includeChrome is set (browser metrics).
 */
export function fingerprintMismatches(current, reference, { includeChrome = false } = {}) {
  const fields = includeChrome ? [...FINGERPRINT_FIELDS, 'chromeVersion'] : FINGERPRINT_FIELDS;
  const mismatches = [];
  for (const field of fields) {
    const cur = current?.[field];
    const ref = reference?.[field];
    if (cur === undefined || cur === null || cur === '' || ref === undefined || ref === null || ref === '') {
      mismatches.push(`${field}: unknown (current=${cur ?? 'unknown'}, reference=${ref ?? 'unknown'})`);
    } else if (String(cur) !== String(ref)) {
      mismatches.push(`${field}: current=${cur} reference=${ref}`);
    }
  }
  return mismatches;
}

function normalizeFixturePath(p) {
  return typeof p === 'string' ? p.replace(/\\/g, '/').replace(/^\.\//, '') : null;
}

/** Extract {path, sha256, xmlBytes} from a baseline/results payload of any schema. */
export function fixtureIdentityOf(payload) {
  if (!payload || typeof payload !== 'object') return { path: null, sha256: null, xmlBytes: null };
  const fixture = payload.fixture;
  return {
    path: normalizeFixturePath(typeof fixture === 'string' ? fixture : fixture?.path),
    sha256: payload.fixtureSha256 ?? fixture?.sha256 ?? payload.profile?.fixtureSha256 ?? null,
    xmlBytes: payload.fixtureXmlBytes ?? fixture?.xmlBytes ?? payload.profile?.xmlBytes ?? null,
  };
}

/**
 * Fail explicitly when the reference was measured on a different fixture.
 * Legacy (schema 1) baselines carry no sha256: path + xmlBytes are still
 * validated. Same-runner --compare-to files must carry the sha256.
 */
export function validateFixtureIdentity(currentFixture, referencePayload, { referenceLabel = 'reference', requireSha256 = false } = {}) {
  const ref = fixtureIdentityOf(referencePayload);
  const problems = [];
  if (!ref.path) problems.push('fixture path missing');
  else if (ref.path !== normalizeFixturePath(currentFixture.path)) {
    problems.push(`fixture path mismatch (current=${currentFixture.path}, ${referenceLabel}=${ref.path})`);
  }
  if (ref.xmlBytes === null || ref.xmlBytes === undefined) problems.push('fixture xmlBytes missing');
  else if (Number(ref.xmlBytes) !== Number(currentFixture.xmlBytes)) {
    problems.push(`fixture xmlBytes mismatch (current=${currentFixture.xmlBytes}, ${referenceLabel}=${ref.xmlBytes})`);
  }
  if (!ref.sha256) {
    if (requireSha256) problems.push('fixture sha256 missing (same-runner results must record it)');
  } else if (ref.sha256 !== currentFixture.sha256) {
    problems.push(`fixture sha256 mismatch (current=${currentFixture.sha256}, ${referenceLabel}=${ref.sha256})`);
  }
  if (problems.length > 0) {
    throw new Error(`Fixture identity check failed vs ${referenceLabel}: ${problems.join('; ')}`);
  }
  return ref;
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function round2(n) {
  return Number(Number(n).toFixed(2));
}

export const GATED_METRICS = [
  { key: 'parseToGeometryMs', label: 'Parse to geometry', unit: 'ms', minDelta: 10, kind: 'timing' },
  { key: 'drcWallMs', label: 'DRC wall time', unit: 'ms', minDelta: 10, kind: 'timing' },
  { key: 'connectivityWallMs', label: 'Connectivity wall time', unit: 'ms', minDelta: 10, kind: 'timing' },
  { key: 'peakNodeJsHeapMb', label: 'Sampled Node JS heap (phase-boundary max)', unit: 'MB', minDelta: 8, kind: 'timing' },
  { key: 'timeToFirstRenderMs', label: 'Time to first render', unit: 'ms', minDelta: 100, kind: 'timing', browser: true },
  { key: 'peakBrowserJsHeapMb', label: 'Sampled Chrome JS heap (phase-boundary max)', unit: 'MB', minDelta: 16, kind: 'timing', browser: true },
  { key: 'orbitLongTaskCount', label: 'Orbit long-task count', unit: '', minDelta: 2, kind: 'timing', browser: true },
  { key: 'orbitLongTaskMaxMs', label: 'Orbit max long-task', unit: 'ms', minDelta: 25, kind: 'timing', browser: true },
  { key: 'entryJsBytes', label: 'Entry JS (index)', unit: 'B', minDelta: 0, kind: 'bytes' },
  { key: 'eagerJsBytes', label: 'Total eager JS', unit: 'B', minDelta: 0, kind: 'bytes' },
];

function formatValue(val, unit) {
  if (val === undefined || val === null || !Number.isFinite(val)) return 'n/a';
  if (unit === 'B') return `${(val / 1000).toFixed(1)} KB`;
  if (unit === '') return String(val);
  return `${val.toFixed(1)} ${unit}`;
}

function formatDelta(deltaPct) {
  if (deltaPct === null) return 'n/a';
  if (!Number.isFinite(deltaPct)) return '+inf';
  return `${deltaPct >= 0 ? '+' : ''}${deltaPct.toFixed(1)}%`;
}

/**
 * Compare current metrics against a reference (committed baseline or
 * same-runner --compare-to results).
 *
 * - mode 'baseline': timing metrics gate only on an exact machine-fingerprint
 *   match (chrome included for browser metrics); mismatch/unknown yields
 *   SKIPPED_MACHINE_MISMATCH rows. Bundle bytes always gate.
 * - mode 'compare': fingerprint mismatch throws (explicit failure) unless
 *   allowCrossMachine, in which case timing gates anyway.
 * - Browser metrics under skipBrowser are SKIPPED_PARTIAL and the summary
 *   marks the gate partial. Any other missing gated metric (current or
 *   reference) is a FAIL row, never silently skipped.
 * - Entry/eager byte growth > byteGrowthMaxPct vs the reference FAILs and
 *   requires a deliberate baseline update; absolute caps arrive via
 *   bundleViolations.
 */
export function compareMetrics({
  currentMetrics,
  referenceMetrics,
  bundleViolations = [],
  mode = 'baseline',
  currentFingerprint = null,
  referenceFingerprint = null,
  allowCrossMachine = false,
  skipBrowser = false,
  maxRegressionPct = DEFAULT_MAX_REGRESSION_PCT,
  byteGrowthMaxPct = BYTE_GROWTH_MAX_PCT,
  referenceLabel = mode === 'compare' ? 'compare-to results' : 'baseline',
}) {
  const baseMismatches = fingerprintMismatches(currentFingerprint, referenceFingerprint);
  const chromeMismatches = fingerprintMismatches(currentFingerprint, referenceFingerprint, { includeChrome: true })
    .filter((m) => m.startsWith('chromeVersion'));
  if (mode === 'compare' && !allowCrossMachine) {
    const all = skipBrowser ? baseMismatches : [...baseMismatches, ...chromeMismatches];
    if (all.length > 0) {
      throw new Error(
        `--compare-to requires the same machine fingerprint (base results must be generated on the same runner); ` +
          `mismatch vs ${referenceLabel}: ${all.join('; ')}. Pass --allow-cross-machine to gate timing anyway.`,
      );
    }
  }

  const rows = [];
  const regressions = [];
  let skippedMachineMismatch = 0;
  let skippedPartial = 0;

  for (const spec of GATED_METRICS) {
    const cur = currentMetrics?.[spec.key];
    const base = referenceMetrics?.[spec.key];
    const curOk = typeof cur === 'number' && Number.isFinite(cur);
    const baseOk = typeof base === 'number' && Number.isFinite(base);
    let deltaPct = null;
    if (curOk && baseOk) {
      deltaPct = base > 0 ? ((cur - base) / base) * 100 : cur > 0 ? Infinity : 0;
    }
    let status = 'OK';

    if (spec.browser && skipBrowser) {
      status = 'SKIPPED_PARTIAL';
      skippedPartial += 1;
    } else if (
      spec.kind === 'timing' &&
      mode === 'baseline' &&
      (baseMismatches.length > 0 || (spec.browser && chromeMismatches.length > 0))
    ) {
      status = 'SKIPPED_MACHINE_MISMATCH';
      skippedMachineMismatch += 1;
    } else if (!curOk || !baseOk) {
      status = 'FAIL';
      regressions.push(
        `Missing gated metric ${spec.key} (${spec.label}): current=${curOk ? cur : 'missing'}, ` +
          `${referenceLabel}=${baseOk ? base : 'missing'}`,
      );
    } else if (spec.kind === 'bytes') {
      if (deltaPct > byteGrowthMaxPct) {
        status = 'FAIL';
        regressions.push(
          `${spec.label}: ${formatValue(cur, spec.unit)} vs ${referenceLabel} ${formatValue(base, spec.unit)} ` +
            `(${formatDelta(deltaPct)} > +${byteGrowthMaxPct}% byte-growth policy; ` +
            'a deliberate baseline update is required)',
        );
      } else if (deltaPct <= -5) {
        status = 'FASTER';
      }
    } else {
      const diff = cur - base;
      const overRatio = cur > base * (1 + maxRegressionPct / 100);
      if (overRatio && diff > spec.minDelta) {
        status = 'FAIL';
        regressions.push(
          `${spec.label}: ${formatValue(cur, spec.unit)} vs ${referenceLabel} ${formatValue(base, spec.unit)} ` +
            `(${formatDelta(deltaPct)}, ceiling +${maxRegressionPct}%)`,
        );
      } else if (diff < 0 && Number.isFinite(deltaPct) && deltaPct <= -5) {
        status = 'FASTER';
      }
    }

    rows.push({
      key: spec.key,
      metric: spec.label,
      baseline: formatValue(baseOk ? base : null, spec.unit),
      current: formatValue(curOk ? cur : null, spec.unit),
      delta: formatDelta(deltaPct),
      status,
    });
  }

  for (const v of bundleViolations) {
    regressions.push(`Bundle budget: ${v}`);
  }

  const summary = [];
  if (skippedMachineMismatch > 0) {
    const detail = [...baseMismatches, ...chromeMismatches].join('; ');
    summary.push(
      `SKIPPED_MACHINE_MISMATCH: ${skippedMachineMismatch} timing metric(s) not gated against the committed ` +
        `baseline because the machine fingerprint does not match (${detail}). Bundle bytes still gated. ` +
        'Use same-runner --compare-to for a timing gate (docs/perf-budget-ci.md).',
    );
  }
  if (skipBrowser) {
    summary.push(
      `Partial gate (--skip-browser): ${skippedPartial} browser metric(s) SKIPPED_PARTIAL; ` +
        'this run does not validate browser performance.',
    );
  }
  if (mode === 'compare' && allowCrossMachine && (baseMismatches.length > 0 || chromeMismatches.length > 0)) {
    summary.push(
      'WARNING: --allow-cross-machine set; timing gated across different machine fingerprints ' +
        `(${[...baseMismatches, ...chromeMismatches].join('; ')}). Results may be meaningless.`,
    );
  }

  return {
    rows,
    regressions,
    summary,
    partial: skipBrowser,
    skippedMachineMismatch,
    skippedPartial,
    machineMismatches: [...baseMismatches, ...chromeMismatches],
  };
}

/** Back-compat name for the comparison entry point. */
export const compareWithBaseline = compareMetrics;

/**
 * A baseline write never compares against itself and never reports a pass:
 * bundle-budget violations prevent the write entirely.
 */
export function planBaselineWrite({ bundleViolations = [] } = {}) {
  return {
    ok: bundleViolations.length === 0,
    regressions: bundleViolations.map((v) => `Bundle budget: ${v}`),
  };
}

export function buildBaselinePayload({
  generatedAt,
  fixture,
  runs,
  maxRegressionPct = DEFAULT_MAX_REGRESSION_PCT,
  nodeVersion,
  chromeVersion,
  fingerprint,
  metrics,
  profile,
}) {
  return {
    schemaVersion: 2,
    recordedAt: generatedAt,
    fixture: fixture.path,
    fixtureSha256: fixture.sha256,
    fixtureXmlBytes: fixture.xmlBytes,
    runs,
    maxRegressionPct,
    nodeVersion,
    chromeVersion: chromeVersion ?? null,
    machineFingerprint: fingerprint,
    definitions: METRIC_DEFINITIONS,
    metrics,
    profile: {
      xmlBytes: profile.xmlBytes,
      counts: profile.counts,
      wasmOnInitialLoad: profile.wasmOnInitialLoad,
      wasmOnModelsTab: profile.wasmOnModelsTab,
    },
  };
}

export function withTimeout(promise, timeoutMs, label) {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out after ${timeoutMs}ms: ${label}`)), timeoutMs);
    if (typeof timer.unref === 'function') timer.unref();
  });
  return Promise.race([Promise.resolve(promise), timeout]).finally(() => clearTimeout(timer));
}

// ---------------------------------------------------------------------------
// Measurement (lazy heavy requires: esbuild + Chrome CDP helper)
// ---------------------------------------------------------------------------

const require = createRequire(import.meta.url);
let chromeHelper = null;
function loadChromeHelper() {
  if (!chromeHelper) {
    chromeHelper = require(path.join(rootDir, 'tests', 'helpers', 'chrome-cdp.js'));
  }
  return chromeHelper;
}

function loadEsbuild() {
  try {
    return require(path.join(studioDir, 'node_modules', 'esbuild'));
  } catch (err) {
    throw new Error(
      `esbuild not found under pcb-3d-studio/node_modules (${err.message}). ` +
        'Run `cd pcb-3d-studio && npm ci` first.',
    );
  }
}

function runBuild(timeoutMs) {
  const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  console.log('Building pcb-3d-viewer (`npm run build:pcb3d`) before measuring...');
  try {
    execFileSync(npmBin, ['run', 'build:pcb3d'], {
      cwd: rootDir,
      stdio: 'inherit',
      timeout: timeoutMs,
      killSignal: 'SIGTERM',
    });
  } catch (err) {
    if (err.code === 'ETIMEDOUT' || err.signal) {
      throw new Error(`Build timed out after ${timeoutMs}ms (npm run build:pcb3d). Raise --timeout-ms if needed.`);
    }
    throw new Error(`Build failed (npm run build:pcb3d): ${err.message}`);
  }
}

/**
 * Bundle a self-contained Node driver for parse -> DRC -> connectivity using
 * the repo's already-installed esbuild (no extra runtime dependencies).
 */
function buildNodeDriverBundle(tmpDir) {
  const esbuild = loadEsbuild();
  const entryTs = path.join(tmpDir, 'driver-entry.ts');
  const outCjs = path.join(tmpDir, 'driver.cjs');
  const compatImport = path.join(studioDir, 'src', 'core', 'ipc2581Compatibility.ts');
  const sanitizerImport = path.join(studioDir, 'src', 'core', 'ipcStackupSanitizer.ts');
  const parserImport = path.join(studioDir, 'src', 'core', 'ipcGeometryParser.ts');
  const drcImport = path.join(studioDir, 'src', 'plugins', 'drc', 'drcEngine.ts');
  const connImport = path.join(studioDir, 'src', 'plugins', 'connectivity', 'connectivity.ts');

  const source = `
import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import { normalizeIpc2581Compatibility } from ${JSON.stringify(compatImport)};
import { sanitizeIpc2581Stackup } from ${JSON.stringify(sanitizerImport)};
import { parseIpc2581Geometry } from ${JSON.stringify(parserImport)};
import { DRC_PRESETS, runDrcChecks } from ${JSON.stringify(drcImport)};
import { buildConnectivityMemo } from ${JSON.stringify(connImport)};

function deriveInputsFromGeometry(geom) {
  const bomRows = geom.components.map((c) => ({
    id: 'cmp/' + c.refDes,
    refDes: c.refDes,
    partNumber: c.part || '',
    packageName: c.packageRef || '',
    side: c.side,
    mount: c.mountType || 'SMT',
    populate: 'YES',
    pinCount: 0,
    nets: [],
    attributes: {},
    extras: {},
    matchedExternal: false,
  }));
  const netNames = new Set();
  for (const t of geom.traces) if (t.net) netNames.add(t.net);
  for (const p of geom.pads) if (p.net) netNames.add(p.net);
  for (const h of geom.holes) if (h.net) netNames.add(h.net);
  for (const k of Object.keys(geom.netPins ?? {})) netNames.add(k);
  const nets = [...netNames].sort().map((name) => ({
    id: 'net/' + name,
    name,
    pinCount: (geom.netPins?.[name] ?? []).length,
  }));
  const pins = [];
  for (const [netName, refList] of Object.entries(geom.netPins ?? {})) {
    for (const entry of refList) {
      pins.push({
        id: 'pin/' + entry.componentRef + '/' + entry.pin,
        refDes: entry.componentRef,
        number: entry.pin,
        name: entry.pin,
        netId: 'net/' + netName,
        netName,
        componentId: 'cmp/' + entry.componentRef,
      });
    }
  }
  return { bomRows, nets, pins };
}

const xmlPath = process.argv[2];
const xml = fs.readFileSync(xmlPath, 'utf8');
// Sampled heap: max heapUsed observed at phase boundaries (not a true peak).
let sampledMaxHeapBytes = process.memoryUsage().heapUsed;
const sampleHeap = () => {
  const used = process.memoryUsage().heapUsed;
  if (used > sampledMaxHeapBytes) sampledMaxHeapBytes = used;
};

const t0 = performance.now();
const compat = normalizeIpc2581Compatibility(xml);
const t1 = performance.now();
sampleHeap();

const sanitized = sanitizeIpc2581Stackup(compat.xml);
const t2 = performance.now();
sampleHeap();

const geom = parseIpc2581Geometry(sanitized.xml);
const t3 = performance.now();
sampleHeap();

const { bomRows, nets, pins } = deriveInputsFromGeometry(geom);
const tDrc0 = performance.now();
const drcReport = runDrcChecks(geom, bomRows, nets, pins, DRC_PRESETS.standard.config);
const tDrc1 = performance.now();
sampleHeap();

const tConn0 = performance.now();
const connGraph = buildConnectivityMemo({
  nets,
  pins,
  bomRows,
  ipcGeometry: geom,
  rawXml: sanitized.xml,
});
const tConn1 = performance.now();
sampleHeap();

process.stdout.write(JSON.stringify({
  xmlBytes: Buffer.byteLength(xml, 'utf8'),
  normalizeMs: t1 - t0,
  sanitizeMs: t2 - t1,
  parseGeometryMs: t3 - t2,
  parseToGeometryMs: t3 - t0,
  drcWallMs: tDrc1 - tDrc0,
  drcIndexTimingsMs: drcReport.indexTimingsMs ?? {},
  drcRuleTimingsMs: drcReport.ruleTimingsMs ?? {},
  connectivityWallMs: tConn1 - tConn0,
  peakNodeJsHeapMb: sampledMaxHeapBytes / (1024 * 1024),
  counts: {
    layers: geom.conductorLayers.length,
    traces: geom.traces.length,
    pads: geom.pads.length,
    holes: geom.holes.length,
    components: geom.components.length,
    drcErrors: drcReport.errorCount,
    drcWarnings: drcReport.warningCount,
    connectivityNets: connGraph.nets.length,
  },
}));
`;

  fs.writeFileSync(entryTs, source, 'utf8');
  esbuild.buildSync({
    entryPoints: [entryTs],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: outCjs,
    target: 'node22',
    logLevel: 'silent',
  });
  return outCjs;
}

function runNodeBenchmark(runs, timeoutMs) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pcb3d-bench-'));
  try {
    const driver = buildNodeDriverBundle(tmpDir);
    const samples = [];
    for (let i = 0; i < runs; i++) {
      let stdout;
      try {
        stdout = execFileSync(process.execPath, [driver, fixturePath], {
          cwd: rootDir,
          encoding: 'utf8',
          maxBuffer: 16 * 1024 * 1024,
          timeout: timeoutMs,
          killSignal: 'SIGTERM',
        });
      } catch (err) {
        if (err.code === 'ETIMEDOUT' || err.signal) {
          throw new Error(`Node benchmark driver timed out after ${timeoutMs}ms (run ${i + 1}/${runs}).`);
        }
        throw err;
      }
      samples.push(JSON.parse(stdout));
    }
    return samples;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function chromeVersionOf(chromeBin, timeoutMs) {
  try {
    const out = execFileSync(chromeBin, ['--version'], {
      encoding: 'utf8',
      timeout: Math.min(timeoutMs, 30_000),
      killSignal: 'SIGTERM',
    });
    return out.trim().split(/\r?\n/)[0].trim() || null;
  } catch {
    return null;
  }
}

async function runSingleBrowserSample(chromeBin, port, timeoutMs) {
  const { launchCdpSession } = loadChromeHelper();
  const cdpTimeoutMs = timeoutMs; // page main thread can be busy >120s on slow runners during load
  let session = null;
  const work = (async () => {
    session = await launchCdpSession({
      chromeBin,
      url: `http://127.0.0.1:${port}/pcb-3d-viewer/index.html?backend=webgl`,
      viewport: { width: 1440, height: 900 },
      readySelector: '#pcbEmptyState',
      readyTimeoutMs: Math.min(timeoutMs, 30_000),
      startupTimeoutMs: Math.min(timeoutMs, 30_000),
      disableGpu: false,
      extraArgs: [
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
      ],
    });
    // Wrap every CDP call in a timeout so a wedged page cannot hang the gate.
    const send = (method, params) =>
      withTimeout(session.send(method, params), cdpTimeoutMs, `CDP ${method}`);
    const evalJs = (expr) => withTimeout(session.evalJs(expr), cdpTimeoutMs, 'CDP Runtime.evaluate');
    const waitFor = (expr, opts = {}) =>
      withTimeout(
        session.waitFor(expr, { ...opts, timeoutMs: Math.min(opts.timeoutMs ?? timeoutMs, timeoutMs) }),
        Math.min(opts.timeoutMs ?? timeoutMs, timeoutMs) + 5_000,
        `waitFor ${opts.label || 'predicate'}`,
      );

    await send('Performance.enable');

    // Check whether occt-import-js.wasm was fetched before any STEP import.
    const wasmOnInitialLoad = await evalJs(`
      performance.getEntriesByType('resource').some((r) => /occt-import-js.*\\.wasm/i.test(r.name))
    `);

    const doc = await send('DOM.getDocument', { depth: -1 });
    const fileInput = await send('DOM.querySelector', {
      nodeId: doc.root.nodeId,
      selector: '#pcbFileInput',
    });
    if (!fileInput.nodeId) {
      throw new Error('#pcbFileInput not found in pcb-3d-viewer');
    }

    const fixtureName = path.basename(fixturePath);
    const fixtureStem = fixtureName.replace(/\.[^.]+$/, '');
    const tStart = performance.now();
    await send('DOM.setFileInputFiles', {
      nodeId: fileInput.nodeId,
      files: [fixturePath],
    });

    // TTFR predicate (see METRIC_DEFINITIONS): the empty state hides as soon
    // as loading starts, so it cannot signal readiness. Wait for the board
    // filename (toolbar shows the board name, derived from the file stem) to
    // be visible, both progress overlays gone, and a sized canvas.
    await waitFor(
      `(() => {
        // Avoid innerText here: polling it forces layout on a huge DOM and
        // starves the load being measured. Title/textContent are cheap.
        const filenameVisible = Boolean(document.querySelector(
          'button[title^="' + ${JSON.stringify(fixtureStem)} + '"]',
        ));
        const text = document.body ? document.body.textContent : '';
        const converting = text.includes('Converting IPC-2581');
        const loadingModels = text.includes('Loading component models');
        const viewer = document.querySelector('board-viewer');
        const canvas = viewer && viewer.shadowRoot ? viewer.shadowRoot.querySelector('canvas') : null;
        const canvasSized = Boolean(canvas) && canvas.width > 0 && canvas.height > 0 &&
          canvas.clientWidth > 0 && canvas.clientHeight > 0;
        return filenameVisible && !converting && !loadingModels && canvasSized &&
          Boolean(viewer) && viewer.loaded === true;
      })()`,
      { timeoutMs, intervalMs: 1000, label: 'testcase10 first render' },
    );

    await evalJs(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
    const timeToFirstRenderMs = performance.now() - tStart;

    const heapMetric = (metrics) => {
      const m = (metrics.metrics || []).find((x) => x.name === 'JSHeapUsedSize');
      return m ? m.value / (1024 * 1024) : 0;
    };
    // Sampled heap: max of phase-boundary samples (not a true peak).
    let sampledBrowserHeapMb = heapMetric(await send('Performance.getMetrics'));

    // Drain load-time long tasks: recreate the observer from scratch, then
    // idle-wait so queued load tasks are delivered before the orbit window.
    await evalJs(`(() => {
      if (window.__benchLongTaskObs) {
        try { window.__benchLongTaskObs.disconnect(); } catch {}
      }
      window.__benchLongTasks = [];
      try {
        const obs = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            window.__benchLongTasks.push({ startTime: entry.startTime, duration: entry.duration });
          }
        });
        obs.observe({ type: 'longtask', buffered: false });
        window.__benchLongTaskObs = obs;
      } catch {
        window.__benchLongTaskObs = null;
      }
    })()`);
    const idleWait = () =>
      evalJs(`new Promise((r) => {
        if (window.requestIdleCallback) requestIdleCallback(() => r(true), { timeout: 2000 });
        else setTimeout(() => r(true), 500);
      })`);
    await idleWait();
    await new Promise((r) => setTimeout(r, 250));

    // Dispatch a realistic multi-step orbit drag over the center of the canvas.
    const box = await evalJs(`(() => {
      const viewer = document.querySelector('board-viewer');
      const c = viewer && viewer.shadowRoot ? viewer.shadowRoot.querySelector('canvas') : viewer;
      if (!c) return null;
      const r = c.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return null;
      return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height };
    })()`);
    const orbitStart = await evalJs(`(() => {
      window.__benchLongTasks = [];
      return performance.now();
    })()`);
    if (box) {
      const steps = 16;
      const startX = box.cx - box.w * 0.12;
      const startY = box.cy;
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: startX, y: startY, button: 'left', clickCount: 1 });
      for (let s = 1; s <= steps; s++) {
        const x = startX + (box.w * 0.24 * s) / steps;
        const y = startY + Math.sin((s / steps) * Math.PI) * 40;
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 });
        await new Promise((r) => setTimeout(r, 50));
      }
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: startX + box.w * 0.24, y: startY, button: 'left', clickCount: 1 });
      await evalJs(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
    }
    const orbitEnd = await evalJs(`performance.now()`);

    // Drain wait so long tasks starting inside the orbit window are delivered.
    await idleWait();
    await new Promise((r) => setTimeout(r, 250));

    sampledBrowserHeapMb = Math.max(sampledBrowserHeapMb, heapMetric(await send('Performance.getMetrics')));

    const orbitTasks = await evalJs(`(() => {
      const tasks = (window.__benchLongTasks || []).filter(
        (t) => t.startTime >= ${JSON.stringify(orbitStart)} && t.startTime <= ${JSON.stringify(orbitEnd)},
      );
      const maxMs = tasks.reduce((acc, t) => Math.max(acc, t.duration || 0), 0);
      return { count: tasks.length, maxMs };
    })()`);

    // Check whether opening the Models tab eagerly fetches occt-import-js.wasm.
    await evalJs(`(() => {
      const btn = document.getElementById('pcbTab-models');
      if (btn) btn.click();
    })()`);
    await new Promise((r) => setTimeout(r, 600));
    const wasmOnModelsTab = await evalJs(`
      performance.getEntriesByType('resource').some((r) => /occt-import-js.*\\.wasm/i.test(r.name))
    `);

    sampledBrowserHeapMb = Math.max(sampledBrowserHeapMb, heapMetric(await send('Performance.getMetrics')));

    return {
      timeToFirstRenderMs,
      peakBrowserJsHeapMb: sampledBrowserHeapMb,
      orbitLongTaskCount: orbitTasks.count,
      orbitLongTaskMaxMs: orbitTasks.maxMs,
      wasmOnInitialLoad,
      wasmOnModelsTab,
    };
  })();
  try {
    return await withTimeout(work, timeoutMs, 'browser benchmark sample');
  } finally {
    if (session) {
      await withTimeout(session.close(), 10_000, 'Chrome session close').catch(() => {});
    }
  }
}

async function runBrowserBenchmark(runs, chromeBin, timeoutMs) {
  const { startStaticServer } = loadChromeHelper();
  const { server, port } = await startStaticServer(rootDir, { defaultFile: 'pcb-3d-viewer/index.html' });
  try {
    const samples = [];
    for (let i = 0; i < runs; i++) {
      samples.push(await runSingleBrowserSample(chromeBin, port, timeoutMs));
    }
    return samples;
  } finally {
    await withTimeout(
      new Promise((resolve) => {
        server.close(() => resolve());
        if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      }),
      5_000,
      'static server close',
    ).catch(() => {});
  }
}

function buildMetricsSummary(nodeSamples, browserSamples, bundleMetrics) {
  const lastNode = nodeSamples[nodeSamples.length - 1];
  const metrics = {
    parseToGeometryMs: round2(median(nodeSamples.map((s) => s.parseToGeometryMs))),
    normalizeMs: round2(median(nodeSamples.map((s) => s.normalizeMs))),
    sanitizeMs: round2(median(nodeSamples.map((s) => s.sanitizeMs))),
    parseGeometryMs: round2(median(nodeSamples.map((s) => s.parseGeometryMs))),
    drcWallMs: round2(median(nodeSamples.map((s) => s.drcWallMs))),
    connectivityWallMs: round2(median(nodeSamples.map((s) => s.connectivityWallMs))),
    peakNodeJsHeapMb: round2(median(nodeSamples.map((s) => s.peakNodeJsHeapMb))),
    entryJsBytes: bundleMetrics.entryJsBytes,
    eagerJsBytes: bundleMetrics.eagerJsBytes,
    jsCssBytes: bundleMetrics.jsCssBytes,
    totalBytes: bundleMetrics.totalBytes,
  };
  if (browserSamples && browserSamples.length > 0) {
    metrics.timeToFirstRenderMs = round2(median(browserSamples.map((s) => s.timeToFirstRenderMs)));
    metrics.peakBrowserJsHeapMb = round2(median(browserSamples.map((s) => s.peakBrowserJsHeapMb)));
    metrics.orbitLongTaskCount = Math.round(median(browserSamples.map((s) => s.orbitLongTaskCount)));
    metrics.orbitLongTaskMaxMs = round2(median(browserSamples.map((s) => s.orbitLongTaskMaxMs)));
  }
  return {
    metrics,
    profile: {
      xmlBytes: lastNode.xmlBytes,
      counts: lastNode.counts,
      drcIndexTimingsMs: lastNode.drcIndexTimingsMs,
      drcRuleTimingsMs: lastNode.drcRuleTimingsMs,
      wasmOnInitialLoad: browserSamples ? browserSamples.some((s) => s.wasmOnInitialLoad) : null,
      wasmOnModelsTab: browserSamples ? browserSamples.some((s) => s.wasmOnModelsTab) : null,
      bundleHeadroom: bundleMetrics.headroom ?? null,
      workerAssets: bundleMetrics.workerAssets ?? [],
    },
  };
}

function renderMarkdownTable(rows, regressions, summary, meta) {
  const lines = [
    `### PCB 3D Viewer Performance Budget (\`${meta.fixture}\`, median of ${meta.runs} runs, vs ${meta.referenceLabel})`,
    '',
    `Timing ceiling +${meta.maxRegressionPct}%; entry/eager byte growth ceiling +${BYTE_GROWTH_MAX_PCT}% ` +
      '(deliberate baseline update required beyond that); absolute bundle caps always apply.',
    '',
    `| Metric | ${meta.referenceColumn} | Current | Delta | Status |`,
    '|---|---:|---:|---:|---|',
    ...rows.map((r) => `| ${r.metric} | ${r.baseline} | ${r.current} | ${r.delta} | ${r.status} |`),
    '',
  ];
  for (const line of summary) lines.push(`> ${line}`, '');
  if (meta.wasmOnInitialLoad !== null) {
    lines.push(
      `OCCT WASM main-thread resource check: initial load = \`${meta.wasmOnInitialLoad}\`, Models tab open = \`${meta.wasmOnModelsTab}\` (worker-scoped fetches are not visible in \`window.performance\`).`,
      '',
    );
  }
  if (regressions.length > 0) {
    lines.push('**Regressions / budget violations:**');
    for (const r of regressions) lines.push(`- ${r}`);
  } else if (meta.partial) {
    lines.push('Partial gate passed (browser metrics skipped; see SKIPPED_PARTIAL rows).');
  } else if (meta.skippedMachineMismatch > 0) {
    lines.push('Bundle budgets passed; timing not gated on this machine (see SKIPPED_MACHINE_MISMATCH rows).');
  } else {
    lines.push('All performance and bundle budgets passed.');
  }
  return lines.join('\n') + '\n';
}

function readJsonFile(filePath, label) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    throw new Error(`Could not read ${label} at ${filePath}: ${err.message}`);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const baselinePath = opts.baselineFile ? path.resolve(opts.baselineFile) : defaultBaselinePath;
  const resultsPath = opts.resultsFile ? path.resolve(opts.resultsFile) : defaultResultsPath;
  const comparePath = opts.compareTo ? path.resolve(opts.compareTo) : null;

  if (!fs.existsSync(fixturePath)) {
    throw new Error(`Benchmark fixture missing: ${fixturePath}`);
  }
  const fixtureBytes = fs.readFileSync(fixturePath);
  const fixture = {
    path: path.relative(rootDir, fixturePath).replace(/\\/g, '/'),
    sha256: crypto.createHash('sha256').update(fixtureBytes).digest('hex'),
    xmlBytes: fixtureBytes.length,
  };

  // Resolve the reference up front so identity/fingerprint problems fail
  // before spending minutes measuring.
  let reference = null;
  let referenceLabel = 'committed baseline';
  if (comparePath) {
    if (!fs.existsSync(comparePath)) {
      throw new Error(`--compare-to results file not found: ${comparePath} (generate base results on this same runner first).`);
    }
    reference = readJsonFile(comparePath, '--compare-to results');
    referenceLabel = `compare-to ${path.relative(rootDir, comparePath) || comparePath}`;
    validateFixtureIdentity(fixture, reference, { referenceLabel, requireSha256: true });
  } else if (!opts.writeBaseline && !opts.resultsOnly) {
    if (!fs.existsSync(baselinePath)) {
      throw new Error(
        `Baseline file not found: ${baselinePath}. Generate one with --write-baseline on the reference ` +
          'machine, or point --baseline-file at an existing baseline.',
      );
    }
    reference = readJsonFile(baselinePath, 'baseline');
    validateFixtureIdentity(fixture, reference, { referenceLabel });
  } else if (opts.writeBaseline && fs.existsSync(baselinePath)) {
    // Only to preserve an existing maxRegressionPct policy; never compared.
    reference = readJsonFile(baselinePath, 'existing baseline');
  }
  const maxRegressionPct =
    typeof reference?.maxRegressionPct === 'number' ? reference.maxRegressionPct : DEFAULT_MAX_REGRESSION_PCT;

  if (opts.build) runBuild(opts.timeoutMs);
  if (!fs.existsSync(path.join(rootDir, 'pcb-3d-viewer', 'index.html'))) {
    throw new Error('pcb-3d-viewer/index.html missing. Run `npm run build:pcb3d` first, or pass --build.');
  }

  // Chrome is assumed present for browser metrics; fail early and clearly.
  let chromeBin = null;
  let chromeVersion = null;
  if (!opts.skipBrowser) {
    chromeBin = loadChromeHelper().findChromeBinary();
    if (!chromeBin) {
      throw new Error(
        'No Chrome/Chromium binary found (checked CHROME_BIN, google-chrome, chromium). ' +
          'Install Chrome/Chromium or set CHROME_BIN (see docs/perf-budget-ci.md), ' +
          'or pass --skip-browser for a partial Node + bundle gate.',
      );
    }
    chromeVersion = chromeVersionOf(chromeBin, opts.timeoutMs);
  }
  const fingerprint = machineFingerprint({ chromeVersion });

  if (comparePath && !opts.allowCrossMachine) {
    // Fail fast on fingerprint mismatch; compareMetrics re-checks at gate time.
    const mismatches = fingerprintMismatches(fingerprint, reference.machineFingerprint, {
      includeChrome: !opts.skipBrowser,
    });
    if (mismatches.length > 0) {
      throw new Error(
        `--compare-to requires the same machine fingerprint (base results must be generated on the same runner); ` +
          `mismatch vs ${referenceLabel}: ${mismatches.join('; ')}. Pass --allow-cross-machine to gate timing anyway.`,
      );
    }
  }

  console.log(`Running Node benchmark (${opts.runs} isolated run(s)) on ${fixture.path}...`);
  const nodeSamples = runNodeBenchmark(opts.runs, opts.timeoutMs);

  let browserSamples = null;
  if (!opts.skipBrowser) {
    console.log(`Running headless Chrome benchmark (${opts.runs} run(s)) on ${fixture.path}...`);
    browserSamples = await runBrowserBenchmark(opts.runs, chromeBin, opts.timeoutMs);
  }

  const bundleMetrics = measurePcb3dAssetBudgets(rootDir);
  const { metrics, profile } = buildMetricsSummary(nodeSamples, browserSamples, bundleMetrics);
  const generatedAt = new Date().toISOString();

  const payload = {
    schemaVersion: 2,
    generatedAt,
    fixture: fixture.path,
    fixtureSha256: fixture.sha256,
    fixtureXmlBytes: fixture.xmlBytes,
    runs: opts.runs,
    maxRegressionPct,
    nodeVersion: process.version,
    chromeVersion,
    machineFingerprint: fingerprint,
    definitions: METRIC_DEFINITIONS,
    metrics,
    profile,
    samples: {
      node: nodeSamples,
      browser: browserSamples,
    },
    bundleViolations: bundleMetrics.violations,
  };
  fs.mkdirSync(path.dirname(resultsPath), { recursive: true });
  fs.writeFileSync(resultsPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(`Wrote benchmark results to ${path.relative(rootDir, resultsPath) || resultsPath}`);

  if (opts.writeBaseline) {
    const plan = planBaselineWrite({ bundleViolations: bundleMetrics.violations });
    if (!plan.ok) {
      console.error('BASELINE_NOT_WRITTEN: bundle budget violations must be fixed before recording a baseline:');
      for (const r of plan.regressions) console.error(`- ${r}`);
      process.exit(1);
    }
    const baseline = buildBaselinePayload({
      generatedAt,
      fixture,
      runs: opts.runs,
      maxRegressionPct,
      nodeVersion: process.version,
      chromeVersion,
      fingerprint,
      metrics,
      profile,
    });
    fs.mkdirSync(path.dirname(baselinePath), { recursive: true });
    fs.writeFileSync(baselinePath, JSON.stringify(baseline, null, 2) + '\n', 'utf8');
    console.log(
      `BASELINE_WRITTEN ${path.relative(rootDir, baselinePath) || baselinePath} ` +
        '(schemaVersion 2; no comparison performed — a baseline write never self-passes).',
    );
    return;
  }

  if (opts.resultsOnly) {
    if (bundleMetrics.violations.length > 0) {
      console.log('Bundle budget violations in these results (not gated in --results-only mode):');
      for (const v of bundleMetrics.violations) console.log(`- ${v}`);
    }
    console.log('RESULTS_ONLY: results written; no comparison performed.');
    return;
  }

  const { rows, regressions, summary, partial, skippedMachineMismatch } = compareMetrics({
    currentMetrics: metrics,
    referenceMetrics: reference?.metrics,
    bundleViolations: bundleMetrics.violations,
    mode: comparePath ? 'compare' : 'baseline',
    currentFingerprint: fingerprint,
    referenceFingerprint: reference?.machineFingerprint ?? null,
    allowCrossMachine: opts.allowCrossMachine,
    skipBrowser: opts.skipBrowser,
    maxRegressionPct,
    referenceLabel,
  });
  const md = renderMarkdownTable(rows, regressions, summary, {
    fixture: fixture.path,
    runs: opts.runs,
    referenceLabel,
    referenceColumn: comparePath ? 'Base (same runner)' : 'Baseline',
    maxRegressionPct,
    partial,
    skippedMachineMismatch,
    wasmOnInitialLoad: profile.wasmOnInitialLoad,
    wasmOnModelsTab: profile.wasmOnModelsTab,
  });
  console.log('\n' + md);

  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md, 'utf8');
  }

  if (regressions.length > 0) {
    console.error(`FAILED: ${regressions.length} performance/bundle regression(s) detected.`);
    process.exit(1);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.stack || err.message : String(err));
    process.exit(1);
  });
}
