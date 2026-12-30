#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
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
const baselinePath = path.join(rootDir, 'bench-baseline.json');
const resultsDir = path.join(rootDir, 'bench-results');
const resultsPath = path.join(resultsDir, 'latest.json');

const require = createRequire(import.meta.url);
const esbuild = require(path.join(studioDir, 'node_modules', 'esbuild'));
const { findChromeBinary, startStaticServer, launchCdpSession } = require(
  path.join(rootDir, 'tests', 'helpers', 'chrome-cdp.js'),
);

const MAX_REGRESSION_RATIO = 1.2; // 20% regression ceiling

function parseArgs(argv) {
  let runs = 3;
  let writeBaseline = false;
  let skipBrowser = false;
  for (const arg of argv) {
    if (arg === '--write-baseline') writeBaseline = true;
    else if (arg === '--skip-browser') skipBrowser = true;
    else if (arg.startsWith('--runs=')) {
      const n = Number(arg.slice('--runs='.length));
      if (!Number.isInteger(n) || n < 1 || n > 11) {
        throw new Error(`Invalid --runs value: ${arg}`);
      }
      runs = n;
    }
  }
  return { runs, writeBaseline, skipBrowser };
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

/**
 * Bundle a self-contained Node driver for parse -> DRC -> connectivity using
 * the repo's already-installed esbuild (no extra runtime dependencies).
 */
function buildNodeDriverBundle(tmpDir) {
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
let peakHeapBytes = process.memoryUsage().heapUsed;
const trackHeap = () => {
  const used = process.memoryUsage().heapUsed;
  if (used > peakHeapBytes) peakHeapBytes = used;
};

const t0 = performance.now();
const compat = normalizeIpc2581Compatibility(xml);
const t1 = performance.now();
trackHeap();

const sanitized = sanitizeIpc2581Stackup(compat.xml);
const t2 = performance.now();
trackHeap();

const geom = parseIpc2581Geometry(sanitized.xml);
const t3 = performance.now();
trackHeap();

const { bomRows, nets, pins } = deriveInputsFromGeometry(geom);
const tDrc0 = performance.now();
const drcReport = runDrcChecks(geom, bomRows, nets, pins, DRC_PRESETS.standard.config);
const tDrc1 = performance.now();
trackHeap();

const tConn0 = performance.now();
const connGraph = buildConnectivityMemo({
  nets,
  pins,
  bomRows,
  ipcGeometry: geom,
  rawXml: sanitized.xml,
});
const tConn1 = performance.now();
trackHeap();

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
  peakNodeJsHeapMb: peakHeapBytes / (1024 * 1024),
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

function runNodeBenchmark(runs) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pcb3d-bench-'));
  try {
    const driver = buildNodeDriverBundle(tmpDir);
    const samples = [];
    for (let i = 0; i < runs; i++) {
      const stdout = execFileSync(process.execPath, [driver, fixturePath], {
        cwd: rootDir,
        encoding: 'utf8',
        maxBuffer: 16 * 1024 * 1024,
      });
      samples.push(JSON.parse(stdout));
    }
    return samples;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function runSingleBrowserSample(chromeBin, port) {
  let session = null;
  try {
    session = await launchCdpSession({
      chromeBin,
      url: `http://127.0.0.1:${port}/pcb-3d-viewer/index.html?backend=webgl`,
      viewport: { width: 1440, height: 900 },
      readySelector: '#pcbEmptyState',
      readyTimeoutMs: 30000,
      disableGpu: false,
      extraArgs: [
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
      ],
    });
    const { send, evalJs, waitFor } = session;
    await send('Performance.enable');

    // Check whether occt-import-js.wasm was fetched before any STEP import.
    const wasmOnInitialLoad = await evalJs(`
      performance.getEntriesByType('resource').some((r) => /occt-import-js.*\\.wasm/i.test(r.name))
    `);

    // Inject long-task observer before loading the 20+ MB board.
    await evalJs(`(() => {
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

    const doc = await send('DOM.getDocument', { depth: -1 });
    const fileInput = await send('DOM.querySelector', {
      nodeId: doc.root.nodeId,
      selector: '#pcbFileInput',
    });
    if (!fileInput.nodeId) {
      throw new Error('#pcbFileInput not found in pcb-3d-viewer');
    }

    const tStart = performance.now();
    await send('DOM.setFileInputFiles', {
      nodeId: fileInput.nodeId,
      files: [fixturePath],
    });

    // Wait for empty state to disappear, loading state to settle, and a canvas frame to paint.
    await waitFor(
      `(() => {
        const empty = document.querySelector('#pcbEmptyState');
        const canvas = document.querySelector('canvas');
        const loading = document.querySelector('[role="progressbar"], #pcbLoadingOverlay');
        return !empty && Boolean(canvas) && canvas.width > 0 && canvas.height > 0 && !loading;
      })()`,
      { timeoutMs: 120000, intervalMs: 100, label: 'testcase10 first render' },
    );

    await evalJs(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
    const timeToFirstRenderMs = performance.now() - tStart;

    const perfAfterLoad = await send('Performance.getMetrics');
    const heapMetric = (metrics) => {
      const m = (metrics.metrics || []).find((x) => x.name === 'JSHeapUsedSize');
      return m ? m.value / (1024 * 1024) : 0;
    };
    let peakBrowserJsHeapMb = heapMetric(perfAfterLoad);

    // Clear long tasks collected during initial load so we measure orbiting specifically.
    await evalJs(`window.__benchLongTasks = []`);

    // Dispatch a realistic multi-step orbit drag over the center of the canvas.
    const box = await evalJs(`(() => {
      const c = document.querySelector('canvas');
      if (!c) return null;
      const r = c.getBoundingClientRect();
      return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height };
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

    const perfAfterOrbit = await send('Performance.getMetrics');
    peakBrowserJsHeapMb = Math.max(peakBrowserJsHeapMb, heapMetric(perfAfterOrbit));

    const orbitTasks = await evalJs(`(() => {
      const tasks = window.__benchLongTasks || [];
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

    const perfFinal = await send('Performance.getMetrics');
    peakBrowserJsHeapMb = Math.max(peakBrowserJsHeapMb, heapMetric(perfFinal));

    return {
      timeToFirstRenderMs,
      peakBrowserJsHeapMb,
      orbitLongTaskCount: orbitTasks.count,
      orbitLongTaskMaxMs: orbitTasks.maxMs,
      wasmOnInitialLoad,
      wasmOnModelsTab,
    };
  } finally {
    if (session) await session.close();
  }
}

async function runBrowserBenchmark(runs) {
  const chromeBin = findChromeBinary();
  if (!chromeBin) {
    throw new Error('No Chrome/Chromium binary found (pass --skip-browser to run Node + bundle metrics only).');
  }
  const { server, port } = await startStaticServer(rootDir, { defaultFile: 'pcb-3d-viewer/index.html' });
  try {
    const samples = [];
    for (let i = 0; i < runs; i++) {
      samples.push(await runSingleBrowserSample(chromeBin, port));
    }
    return samples;
  } finally {
    await new Promise((resolve) => server.close(resolve));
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
    },
  };
}

const GATED_METRICS = [
  { key: 'parseToGeometryMs', label: 'Parse to geometry', unit: 'ms', minDelta: 10 },
  { key: 'drcWallMs', label: 'DRC wall time', unit: 'ms', minDelta: 10 },
  { key: 'connectivityWallMs', label: 'Connectivity wall time', unit: 'ms', minDelta: 10 },
  { key: 'peakNodeJsHeapMb', label: 'Peak Node JS heap', unit: 'MB', minDelta: 8 },
  { key: 'timeToFirstRenderMs', label: 'Time to first render', unit: 'ms', minDelta: 100 },
  { key: 'peakBrowserJsHeapMb', label: 'Peak Chrome JS heap', unit: 'MB', minDelta: 16 },
  { key: 'orbitLongTaskCount', label: 'Orbit long-task count', unit: '', minDelta: 2 },
  { key: 'orbitLongTaskMaxMs', label: 'Orbit max long-task', unit: 'ms', minDelta: 25 },
  { key: 'entryJsBytes', label: 'Entry JS (index)', unit: 'B', minDelta: 0 },
  { key: 'eagerJsBytes', label: 'Total eager JS', unit: 'B', minDelta: 0 },
];

function formatValue(val, unit) {
  if (val === undefined || val === null) return 'n/a';
  if (unit === 'B') return `${(val / 1000).toFixed(1)} KB`;
  if (unit === '') return String(val);
  return `${val.toFixed(1)} ${unit}`;
}

function compareWithBaseline(currentMetrics, baselineMetrics, bundleViolations) {
  const rows = [];
  const regressions = [];

  for (const spec of GATED_METRICS) {
    const cur = currentMetrics[spec.key];
    const base = baselineMetrics?.[spec.key];
    if (cur === undefined || cur === null) continue;
    let deltaPct = null;
    let status = 'OK';
    if (typeof base === 'number') {
      const diff = cur - base;
      if (base > 0) {
        deltaPct = (diff / base) * 100;
      } else if (cur > 0) {
        deltaPct = Infinity;
      } else {
        deltaPct = 0;
      }
      const overRatio = cur > base * MAX_REGRESSION_RATIO;
      const overFloor = diff > spec.minDelta;
      if (spec.unit === 'B' ? overRatio : overRatio && overFloor) {
        status = 'FAIL';
        regressions.push(
          `${spec.label}: ${formatValue(cur, spec.unit)} vs baseline ${formatValue(base, spec.unit)} (${Number.isFinite(deltaPct) ? `+${deltaPct.toFixed(1)}%` : '+inf'})`,
        );
      } else if (diff < 0 && Number.isFinite(deltaPct) && deltaPct <= -5) {
        status = 'FASTER';
      }
    } else {
      status = 'NEW';
    }
    rows.push({
      metric: spec.label,
      baseline: formatValue(base, spec.unit),
      current: formatValue(cur, spec.unit),
      delta: deltaPct === null ? 'n/a' : Number.isFinite(deltaPct) ? `${deltaPct >= 0 ? '+' : ''}${deltaPct.toFixed(1)}%` : '+inf',
      status,
    });
  }

  for (const v of bundleViolations) {
    regressions.push(`Bundle budget: ${v}`);
  }

  return { rows, regressions };
}

function renderMarkdownTable(rows, regressions, meta) {
  const lines = [
    `### PCB 3D Viewer Performance Budget (\`${meta.fixture}\`, median of ${meta.runs} runs)`,
    '',
    '| Metric | Baseline | Current | Delta | Status |',
    '|---|---:|---:|---:|---|',
    ...rows.map((r) => `| ${r.metric} | ${r.baseline} | ${r.current} | ${r.delta} | ${r.status} |`),
    '',
  ];
  if (meta.wasmOnInitialLoad !== null) {
    lines.push(
      `OCCT WASM main-thread resource check: initial load = \`${meta.wasmOnInitialLoad}\`, Models tab open = \`${meta.wasmOnModelsTab}\` (worker-scoped fetches are not visible in \`window.performance\`).`,
      '',
    );
  }
  if (regressions.length > 0) {
    lines.push('**Regressions / budget violations (>20%):**');
    for (const r of regressions) lines.push(`- ${r}`);
  } else {
    lines.push('All performance and bundle budgets passed.');
  }
  return lines.join('\n') + '\n';
}

async function main() {
  const { runs, writeBaseline, skipBrowser } = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(fixturePath)) {
    throw new Error(`Benchmark fixture missing: ${fixturePath}`);
  }
  if (!fs.existsSync(path.join(rootDir, 'pcb-3d-viewer', 'index.html'))) {
    throw new Error('pcb-3d-viewer/index.html missing. Run `npm run build:pcb3d` first.');
  }

  console.log(`Running Node benchmark (${runs} isolated run(s)) on ${path.relative(rootDir, fixturePath)}...`);
  const nodeSamples = runNodeBenchmark(runs);

  let browserSamples = null;
  if (!skipBrowser) {
    console.log(`Running headless Chrome benchmark (${runs} run(s)) on ${path.relative(rootDir, fixturePath)}...`);
    browserSamples = await runBrowserBenchmark(runs);
  }

  const bundleMetrics = measurePcb3dAssetBudgets(rootDir);
  const { metrics, profile } = buildMetricsSummary(nodeSamples, browserSamples, bundleMetrics);

  fs.mkdirSync(resultsDir, { recursive: true });
  const payload = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    fixture: path.relative(rootDir, fixturePath),
    runs,
    nodeVersion: process.version,
    metrics,
    profile,
    samples: {
      node: nodeSamples,
      browser: browserSamples,
    },
    bundleViolations: bundleMetrics.violations,
  };
  fs.writeFileSync(resultsPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(`Wrote benchmark results to ${path.relative(rootDir, resultsPath)}`);

  if (writeBaseline) {
    const baseline = {
      schemaVersion: 1,
      recordedAt: payload.generatedAt,
      fixture: payload.fixture,
      runs: payload.runs,
      maxRegressionPct: 20,
      nodeVersion: payload.nodeVersion,
      metrics,
      profile: {
        xmlBytes: profile.xmlBytes,
        counts: profile.counts,
        wasmOnInitialLoad: profile.wasmOnInitialLoad,
        wasmOnModelsTab: profile.wasmOnModelsTab,
      },
    };
    fs.writeFileSync(baselinePath, JSON.stringify(baseline, null, 2) + '\n', 'utf8');
    console.log(`Updated baseline at ${path.relative(rootDir, baselinePath)}`);
  }

  let baselineMetrics = null;
  if (fs.existsSync(baselinePath)) {
    baselineMetrics = JSON.parse(fs.readFileSync(baselinePath, 'utf8')).metrics;
  }
  const { rows, regressions } = compareWithBaseline(metrics, baselineMetrics, bundleMetrics.violations);
  const md = renderMarkdownTable(rows, regressions, {
    fixture: payload.fixture,
    runs,
    wasmOnInitialLoad: profile.wasmOnInitialLoad,
    wasmOnModelsTab: profile.wasmOnModelsTab,
  });
  console.log('\n' + md);

  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md, 'utf8');
  }

  if (regressions.length > 0 && !writeBaseline) {
    console.error(`FAILED: ${regressions.length} performance/bundle regression(s) detected.`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack || err.message : String(err));
  process.exit(1);
});
