import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { shallow } from 'zustand/shallow';
import type { ElementInfo } from '@boardui/viewer';
import { useViewerStore, type PcbViewerState } from '../state/viewerStore';
import {
  pickAppRootState,
  type AppSafeState,
} from '../state/storeSlices';
import { resolveCrossProbeTarget } from '../utils/crossProbeOutbound';
import {
  getRenderPerfCounts,
  getRenderPerfSummary,
  recordCommit,
  recordRender,
  resetRenderPerf,
  setRenderPerfEnabledForTest,
} from '../utils/renderPerf';

/**
 * Selector-notification isolation checks. These count how often the
 * production App root selector (pickAppRootState, the exact function
 * App subscribes with) produces a shallow-different result — i.e. how
 * often App would re-render from store writes alone. They do NOT
 * render App and do not prove an end-to-end render reduction; that is
 * covered by the browser render-count E2E in tests/pcb-3d-e2e.test.js
 * (debug build, ?perf=1, real UI actions).
 */

const APP_ISOLATED_FIELDS = ['hovered', 'drcRunning', 'drcProgress', 'drcReport', 'drcActiveViolation', 'progressText', 'progressFraction', 'modelStatus', 'toastMessage', 'diffRunning', 'diffReport', 'diffHighlight3d', 'layers', 'selection', 'selectedComponentId', 'appearance', 'explodeFactor', 'explodeAnimated', 'clippingPlane', 'highlightedNets', 'annotations', 'pinMode', 'showAnnotationWidgets', 'measureMode', 'measureUnit', 'measureSnapFilter', 'measureStartId', 'measureEndId', 'activeMeasurement', 'savedMeasurements', 'assemblyMode', 'assemblyDimNonActive', 'assemblyActiveGroupKey', 'assemblyPlaced'] as const;

function pickBlanketState(s: PcbViewerState): Omit<PcbViewerState, 'hovered'> {
  const { hovered, ...rest } = s;
  void hovered;
  return rest;
}

function countSelectorNotifications<T>(
  selector: (s: PcbViewerState) => T,
  runScenario: () => void,
): number {
  let prev = selector(useViewerStore.getState());
  let renders = 0;
  const unsub = useViewerStore.subscribe((next) => {
    const cur = selector(next);
    if (!shallow(prev, cur)) {
      prev = cur;
      renders += 1;
    }
  });
  try {
    runScenario();
  } finally {
    unsub();
  }
  return renders;
}

function resetTransientState(): void {
  useViewerStore.setState({
    selection: null,
    selectedComponentId: null,
    layers: [],
    drcRunning: false,
    drcProgress: null,
    modelStatus: null,
    loading: false,
    progressText: '',
    progressFraction: 0,
    toastMessage: null,
    hovered: null,
    explodeFactor: 0,
    clippingPlane: null,
    highlightedNets: [],
    annotations: [],
    measureStartId: null,
    measureEndId: null,
    activeMeasurement: null,
    savedMeasurements: [],
    assemblyPlaced: {},
  });
}

describe('App store subscription isolation', () => {
  it('excludes hovered from AppSafeState at compile time', () => {
    const check = (s: AppSafeState) => {
      // @ts-expect-error hovered must never leak into App-level selectors
      return s.hovered;
    };
    expect(typeof check).toBe('function');
  });

  it('App.tsx subscribes with the production pickAppRootState selector', () => {
    const appPath = path.resolve(__dirname, '../App.tsx');
    const src = fs.readFileSync(appPath, 'utf8');
    expect(src).toContain('useViewerStore(useShallow(pickAppRootState))');
    // No state.<isolated> reads remain in App (setters are fine).
    for (const field of APP_ISOLATED_FIELDS) {
      expect(src, `App.tsx must not read state.${field}`).not.toMatch(
        new RegExp(`state\\.${field}\\b`),
      );
    }
  });

  it('isolated store writes never notify the App root selector', () => {
    const store = useViewerStore.getState();

    const scenarios: Array<{ name: string; run: () => void }> = [
      {
        name: 'selecting (5 selections)',
        run: () => {
          for (let i = 0; i < 5; i++) {
            const info: ElementInfo | null =
              i % 2 === 0
                ? ({ id: `cmp/U${i + 1}`, kind: 'component', properties: { refDes: `U${i + 1}` } } as unknown as ElementInfo)
                : null;
            store.setSelection(info, info ? info.id : null);
          }
        },
      },
      {
        name: 'layer toggling (4 toggles)',
        run: () => {
          for (let i = 0; i < 4; i++) {
            store.setLayers([
              { id: 'L1', name: 'Top', kind: 'layer', role: 'COPPER', side: 'TOP', visible: i % 2 === 0 } as never,
            ]);
          }
        },
      },
      {
        name: 'DRC run with progress updates (13 writes)',
        run: () => {
          store.setDrcRunning(true);
          for (let i = 1; i <= 11; i++) {
            store.setDrcProgress({
              completedRules: i,
              totalRules: 11,
              currentRule: `rule-${i}`,
              violationsFound: i,
              elapsedMs: i * 10,
            });
          }
          store.setDrcRunning(false);
        },
      },
      {
        name: 'model streaming status ticks (10 ticks)',
        run: () => {
          for (let i = 1; i <= 10; i++) {
            store.setModelStatus({ done: i, total: 10, complete: i === 10 } as never);
          }
        },
      },
      {
        name: 'board load progress ticks (6 ticks, loading flips both ways)',
        run: () => {
          for (let i = 1; i <= 6; i++) {
            store.setBoardLoading(true, `Step ${i}`, i / 6);
          }
          store.setBoardLoading(false, '', 0);
        },
      },
      {
        name: 'toast updates (5 writes)',
        run: () => {
          for (let i = 1; i <= 4; i++) {
            store.setToast(`Toast ${i}`);
          }
          store.setToast(null);
        },
      },
      {
        name: 'hovering (6 direct writes)',
        run: () => {
          for (let i = 1; i <= 5; i++) {
            useViewerStore.setState({
              hovered: { id: `cmp/R${i}`, kind: 'component', properties: {} } as unknown as ElementInfo,
            });
          }
          useViewerStore.setState({ hovered: null });
        },
      },
      {
        name: 'appearance/explode/clipping slider ticks (15 writes)',
        run: () => {
          for (let i = 1; i <= 5; i++) {
            store.setAppearance({ solderMaskOpacity: i / 10 });
            store.setExplodeFactor(i / 10);
            store.setClippingPlane({ axis: 'x', position: i / 10, flip: false } as never);
          }
        },
      },
      {
        name: 'highlight/annotation/measure/assembly writes (12 writes)',
        run: () => {
          for (let i = 1; i <= 3; i++) {
            store.setHighlightedNets([{ netId: `net${i}`, netName: `N${i}`, color: '#fff' } as never]);
            store.setAnnotations([{ id: `a${i}`, status: 'open' } as never]);
            store.setMeasurePoints(`cmp/U${i}`, null, null);
            store.setAssemblyPlaced({ [`cmp/U${i}`]: true } as never);
          }
        },
      },
    ];

    let totalBefore = 0;
    let totalAfter = 0;

    for (const s of scenarios) {
      // Reset between runs so before/after start from identical state
      // (the previous version let the after-run inherit end state,
      // hiding e.g. `loading` flips).
      resetTransientState();
      const before = countSelectorNotifications(pickBlanketState, s.run);
      resetTransientState();
      const after = countSelectorNotifications(pickAppRootState, s.run);
      totalBefore += before;
      totalAfter += after;
      // Honest ceiling: `loading` still lives in the root (toolbar
      // spinner), so the load scenario notifies twice (on/off).
      const ceiling = s.name.startsWith('board load') ? 2 : 0;
      expect(after, `Scenario "${s.name}" exceeded notification ceiling`).toBeLessThanOrEqual(ceiling);
    }

    // Selector-notification reduction only — not an App render claim.
    const reductionPct = totalBefore > 0 ? ((totalBefore - totalAfter) / totalBefore) * 100 : 100;
    expect(totalBefore).toBeGreaterThan(40);
    expect(reductionPct).toBeGreaterThanOrEqual(90);

    resetTransientState();
  });

  it('cross-probe target: selection-only resolves to refdes (toolbar regression)', () => {
    const bomRows = [{ id: 'cmp/U20', refDes: 'U20' }];
    expect(resolveCrossProbeTarget({
      routeNetNames: [],
      highlightedNetNames: [],
      selectedComponentId: 'cmp/U20',
      selectionRefDes: null,
      bomRows,
    })).toEqual({ input: { kind: 'refdes', refDes: 'U20' }, label: 'U20' });
    // Route beats highlight beats selection.
    expect(resolveCrossProbeTarget({
      routeNetNames: ['A', 'B'],
      highlightedNetNames: ['C'],
      selectedComponentId: 'cmp/U20',
      selectionRefDes: null,
      bomRows,
    })?.label).toBe('route (2 nets)');
    expect(resolveCrossProbeTarget({
      routeNetNames: [],
      highlightedNetNames: ['C'],
      selectedComponentId: 'cmp/U20',
      selectionRefDes: null,
      bomRows,
    })?.label).toBe('C');
    expect(resolveCrossProbeTarget({
      routeNetNames: [],
      highlightedNetNames: [],
      selectedComponentId: null,
      selectionRefDes: null,
      bomRows,
    })).toBeNull();
  });

  it('renderPerf is dev/E2E-gated with cached query parsing', () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, '../utils/renderPerf.ts'),
      'utf8',
    );
    expect(src).toContain('import.meta.env.DEV || __PCB3D_E2E_DEBUG__');
    expect(src).toContain('cachedQueryEnabled');
    // Recorders collapse to no-ops when the compile-time gate is off.
    expect(src).toContain('RENDER_PERF_ENABLED\n  ? recordRenderImpl\n  : noop');
  });

  it('storeSlices exports only hooks with production consumers', () => {
    const slicesSrc = fs.readFileSync(
      path.resolve(__dirname, '../state/storeSlices.ts'),
      'utf8',
    );
    const hooks = [...slicesSrc.matchAll(/export function (use\w+)/g)].map((m) => m[1]);
    const consumerSrc = [
      '../components/AppStoreSlices.tsx',
      '../App.tsx',
    ].map((rel) => fs.readFileSync(path.resolve(__dirname, rel), 'utf8')).join('\n');
    for (const hook of hooks) {
      expect(consumerSrc, `${hook} must have a production consumer`).toContain(hook);
    }
  });

  it('tracks renders and commit durations cleanly in renderPerf when enabled', () => {
    resetRenderPerf();
    setRenderPerfEnabledForTest(false);
    recordRender('App');
    expect(getRenderPerfCounts()).toEqual({});

    setRenderPerfEnabledForTest(true);
    recordRender('App');
    recordRender('App');
    recordCommit('App', 4.5);
    recordCommit('App', 1.5);
    expect(getRenderPerfCounts().App).toBe(2);
    expect(getRenderPerfSummary().App).toEqual({
      renders: 2,
      commits: 2,
      totalDurationMs: 6,
      maxDurationMs: 4.5,
    });
    setRenderPerfEnabledForTest(null);
    resetRenderPerf();
  });
});
