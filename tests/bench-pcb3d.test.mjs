import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildBaselinePayload,
  compareMetrics,
  fingerprintMismatches,
  machineFingerprint,
  parseArgs,
  planBaselineWrite,
  validateFixtureIdentity,
} from '../scripts/bench-pcb3d.mjs';

const FP = {
  platform: 'linux',
  arch: 'x64',
  cpuModel: 'Test CPU',
  cpuCount: 4,
  nodeMajor: 22,
  chromeVersion: 'Google Chrome 140.0.0.0',
};
const OTHER_FP = { ...FP, cpuModel: 'Other CPU', cpuCount: 8 };

function metrics(overrides = {}) {
  return {
    parseToGeometryMs: 1000,
    drcWallMs: 500,
    connectivityWallMs: 1200,
    peakNodeJsHeapMb: 150,
    timeToFirstRenderMs: 4000,
    peakBrowserJsHeapMb: 95,
    orbitLongTaskCount: 9,
    orbitLongTaskMaxMs: 200,
    entryJsBytes: 700_000,
    eagerJsBytes: 2_700_000,
    ...overrides,
  };
}

function compare(overrides = {}) {
  return compareMetrics({
    currentMetrics: metrics(),
    referenceMetrics: metrics(),
    currentFingerprint: FP,
    referenceFingerprint: FP,
    ...overrides,
  });
}

const rowFor = (result, key) => result.rows.find((r) => r.key === key);

test('parseArgs accepts the full flag set and rejects unknown/missing values', () => {
  const opts = parseArgs([
    '--runs=5',
    '--build',
    '--compare-to=base.json',
    '--baseline-file=b.json',
    '--results-file=r.json',
    '--allow-cross-machine',
    '--timeout-ms=60000',
  ]);
  assert.deepEqual(opts, {
    runs: 5,
    writeBaseline: false,
    skipBrowser: false,
    build: true,
    allowCrossMachine: true,
    resultsOnly: false,
    compareTo: 'base.json',
    baselineFile: 'b.json',
    resultsFile: 'r.json',
    timeoutMs: 60000,
  });
  assert.throws(() => parseArgs(['--nope']), /Unknown argument/);
  assert.throws(() => parseArgs(['--compare-to=']), /Missing value/);
  assert.throws(() => parseArgs(['--compare-to']), /Unknown argument/);
  assert.throws(() => parseArgs(['--timeout-ms=0']), /Invalid --timeout-ms/);
  assert.throws(() => parseArgs(['--write-baseline', '--compare-to=x.json']), /never self-compares/);
  assert.throws(() => parseArgs(['--write-baseline', '--skip-browser']), /partial baseline/);
});

test('machineFingerprint is injectable and mismatches include unknowns', () => {
  const fp = machineFingerprint({
    platform: 'linux',
    arch: 'arm64',
    cpus: [{ model: '  Pi CPU ' }, { model: 'Pi CPU' }],
    nodeVersion: 'v22.1.0',
    chromeVersion: 'Chromium 140',
  });
  assert.deepEqual(fp, {
    platform: 'linux',
    arch: 'arm64',
    cpuModel: 'Pi CPU',
    cpuCount: 2,
    nodeMajor: 22,
    chromeVersion: 'Chromium 140',
  });
  assert.deepEqual(fingerprintMismatches(FP, FP, { includeChrome: true }), []);
  assert.match(fingerprintMismatches(FP, null).join(' '), /cpuModel: unknown/);
  assert.match(fingerprintMismatches(FP, OTHER_FP).join(' '), /cpuCount: current=4 reference=8/);
});

test('baseline mode: fingerprint mismatch skips timing but bundle bytes still gate', () => {
  const result = compare({
    currentMetrics: metrics({ parseToGeometryMs: 5000, entryJsBytes: 760_000 }),
    referenceFingerprint: OTHER_FP,
  });
  assert.equal(rowFor(result, 'parseToGeometryMs').status, 'SKIPPED_MACHINE_MISMATCH');
  assert.equal(rowFor(result, 'timeToFirstRenderMs').status, 'SKIPPED_MACHINE_MISMATCH');
  // +8.6% entry growth exceeds the 5% byte policy even cross-machine.
  assert.equal(rowFor(result, 'entryJsBytes').status, 'FAIL');
  assert.equal(result.regressions.length, 1);
  assert.match(result.summary.join(' '), /SKIPPED_MACHINE_MISMATCH.*Bundle bytes still gated/);
});

test('baseline mode: unknown (legacy) fingerprint skips timing, bytes within policy pass', () => {
  const result = compare({ referenceFingerprint: null });
  assert.equal(result.skippedMachineMismatch, 8);
  assert.deepEqual(result.regressions, []);
});

test('baseline mode: chrome mismatch skips only browser timing', () => {
  const result = compare({
    currentMetrics: metrics({ parseToGeometryMs: 2000, timeToFirstRenderMs: 9000 }),
    referenceFingerprint: { ...FP, chromeVersion: 'Google Chrome 139.0.0.0' },
  });
  assert.equal(rowFor(result, 'parseToGeometryMs').status, 'FAIL');
  assert.equal(rowFor(result, 'timeToFirstRenderMs').status, 'SKIPPED_MACHINE_MISMATCH');
});

test('timing gate uses baseline maxRegressionPct and the min-delta floor', () => {
  const slower = metrics({ drcWallMs: 650 }); // +30%
  assert.equal(rowFor(compare({ currentMetrics: slower }), 'drcWallMs').status, 'FAIL');
  assert.equal(
    rowFor(compare({ currentMetrics: slower, maxRegressionPct: 50 }), 'drcWallMs').status,
    'OK',
  );
  // +30% but only +6ms: below the 10ms floor for parse.
  const tiny = compare({
    currentMetrics: metrics({ parseToGeometryMs: 26 }),
    referenceMetrics: metrics({ parseToGeometryMs: 20 }),
  });
  assert.equal(rowFor(tiny, 'parseToGeometryMs').status, 'OK');
});

test('compare-to mode: fingerprint mismatch fails explicitly unless allowed', () => {
  assert.throws(
    () => compare({ mode: 'compare', referenceFingerprint: OTHER_FP }),
    /same machine fingerprint.*--allow-cross-machine/,
  );
  const allowed = compare({
    mode: 'compare',
    referenceFingerprint: OTHER_FP,
    allowCrossMachine: true,
    currentMetrics: metrics({ drcWallMs: 900 }),
  });
  assert.equal(rowFor(allowed, 'drcWallMs').status, 'FAIL');
  assert.match(allowed.summary.join(' '), /--allow-cross-machine/);
});

test('missing gated metrics fail explicitly (current or reference)', () => {
  const refMissing = metrics();
  delete refMissing.drcWallMs;
  const a = compare({ referenceMetrics: refMissing });
  assert.equal(rowFor(a, 'drcWallMs').status, 'FAIL');
  assert.match(a.regressions.join(' '), /Missing gated metric drcWallMs/);

  const curMissing = metrics();
  delete curMissing.timeToFirstRenderMs;
  const b = compare({ currentMetrics: curMissing });
  assert.equal(rowFor(b, 'timeToFirstRenderMs').status, 'FAIL');
  assert.match(b.regressions.join(' '), /Missing gated metric timeToFirstRenderMs/);
});

test('skip-browser: browser metrics are SKIPPED_PARTIAL and gate is partial', () => {
  const cur = metrics();
  delete cur.timeToFirstRenderMs;
  delete cur.peakBrowserJsHeapMb;
  delete cur.orbitLongTaskCount;
  delete cur.orbitLongTaskMaxMs;
  const result = compare({ currentMetrics: cur, skipBrowser: true });
  assert.equal(result.partial, true);
  assert.equal(result.skippedPartial, 4);
  assert.equal(rowFor(result, 'timeToFirstRenderMs').status, 'SKIPPED_PARTIAL');
  assert.deepEqual(result.regressions, []);
  assert.match(result.summary.join(' '), /Partial gate \(--skip-browser\)/);
});

test('byte growth policy: >5% entry/eager growth fails, <=5% passes', () => {
  const grown = compare({
    currentMetrics: metrics({ entryJsBytes: 742_000, eagerJsBytes: 2_862_000 }), // +6% each
  });
  assert.equal(rowFor(grown, 'entryJsBytes').status, 'FAIL');
  assert.equal(rowFor(grown, 'eagerJsBytes').status, 'FAIL');
  assert.match(grown.regressions.join(' '), /deliberate baseline update/);

  const within = compare({
    currentMetrics: metrics({ entryJsBytes: 735_000, eagerJsBytes: 2_835_000 }), // +5% exactly
  });
  assert.equal(rowFor(within, 'entryJsBytes').status, 'OK');
  assert.deepEqual(within.regressions, []);
});

test('bundle violations always regress, even on fingerprint mismatch', () => {
  const result = compare({
    referenceFingerprint: OTHER_FP,
    bundleViolations: ['unknown worker chunk mystery.worker-AAA.js'],
  });
  assert.deepEqual(result.regressions, ['Bundle budget: unknown worker chunk mystery.worker-AAA.js']);
});

test('fixture identity: path/sha/xmlBytes mismatches fail; legacy baseline without sha validates path+size', () => {
  const current = { path: 'pcb-3d-studio/public/samples/testcase10-RevC-Full.xml', sha256: 'abc', xmlBytes: 123 };
  const good = { fixture: current.path, fixtureSha256: 'abc', fixtureXmlBytes: 123 };
  assert.doesNotThrow(() => validateFixtureIdentity(current, good, { requireSha256: true }));
  assert.throws(
    () => validateFixtureIdentity(current, { ...good, fixtureSha256: 'def' }),
    /sha256 mismatch/,
  );
  assert.throws(
    () => validateFixtureIdentity(current, { ...good, fixtureXmlBytes: 124 }),
    /xmlBytes mismatch/,
  );
  assert.throws(
    () => validateFixtureIdentity(current, { ...good, fixture: 'other.xml' }),
    /fixture path mismatch/,
  );
  const legacy = { fixture: current.path, profile: { xmlBytes: 123 } };
  assert.doesNotThrow(() => validateFixtureIdentity(current, legacy));
  assert.throws(
    () => validateFixtureIdentity(current, legacy, { requireSha256: true }),
    /sha256 missing/,
  );
});

test('write-baseline planning: bundle violations prevent writing; payload is schema 2 with fingerprint', () => {
  assert.deepEqual(planBaselineWrite({ bundleViolations: [] }), { ok: true, regressions: [] });
  const blocked = planBaselineWrite({ bundleViolations: ['entry JS too big'] });
  assert.equal(blocked.ok, false);
  assert.match(blocked.regressions.join(' '), /Bundle budget: entry JS too big/);

  const payload = buildBaselinePayload({
    generatedAt: '2026-12-30T00:00:00.000Z',
    fixture: { path: 'pcb-3d-studio/public/samples/testcase10-RevC-Full.xml', sha256: 'abc', xmlBytes: 123 },
    runs: 3,
    maxRegressionPct: 20,
    nodeVersion: 'v22.0.0',
    chromeVersion: FP.chromeVersion,
    fingerprint: FP,
    metrics: metrics(),
    profile: { xmlBytes: 123, counts: { traces: 1 }, wasmOnInitialLoad: false, wasmOnModelsTab: false },
  });
  assert.equal(payload.schemaVersion, 2);
  assert.equal(payload.fixtureSha256, 'abc');
  assert.equal(payload.fixtureXmlBytes, 123);
  assert.deepEqual(payload.machineFingerprint, FP);
  assert.match(payload.definitions.timeToFirstRenderMs, /board filename is visible/);
  assert.match(payload.definitions.peakNodeJsHeapMb, /Sampled Node JS heap/);
});
