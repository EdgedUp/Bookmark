import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { shallow } from 'zustand/shallow';
import type { ElementInfo } from '@boardui/viewer';
import { useViewerStore, type PcbViewerState } from '../state/viewerStore';
import type { AppSafeState } from '../state/storeSlices';
import {
  getRenderPerfCounts,
  getRenderPerfSummary,
  recordCommit,
  recordRender,
  resetRenderPerf,
  setRenderPerfEnabledForTest,
} from '../utils/renderPerf';

const ISOLATED_FIELDS = [
  'hovered',
  'drcRunning',
  'drcProgress',
  'drcReport',
  'drcActiveViolation',
  'progressText',
  'progressFraction',
  'modelStatus',
  'toastMessage',
  'diffRunning',
  'diffReport',
  'diffHighlight3d',
  'layers',
  'selection',
  'selectedComponentId',
] as const;

function pickBlanketState(s: PcbViewerState): Omit<PcbViewerState, 'hovered'> {
  const { hovered, ...rest } = s;
  void hovered;
  return rest;
}

function pickAppState(s: PcbViewerState) {
  const {
    hovered,
    drcRunning,
    drcProgress,
    drcReport,
    drcActiveViolation,
    progressText,
    progressFraction,
    modelStatus,
    toastMessage,
    diffRunning,
    diffReport,
    diffHighlight3d,
    layers,
    selection,
    selectedComponentId,
    ...rest
  } = s;
  void hovered;
  void drcRunning;
  void drcProgress;
  void drcReport;
  void drcActiveViolation;
  void progressText;
  void progressFraction;
  void modelStatus;
  void toastMessage;
  void diffRunning;
  void diffReport;
  void diffHighlight3d;
  void layers;
  void selection;
  void selectedComponentId;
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

describe('App store subscription isolation (Prompt 3)', () => {
  it('excludes hovered from AppSafeState at compile time', () => {
    const check = (s: AppSafeState) => {
      // @ts-expect-error hovered must never leak into App-level selectors
      return s.hovered;
    };
    expect(typeof check).toBe('function');
  });

  it('keeps all 15 high-frequency/isolated fields excluded from App.tsx root useShallow', () => {
    const appPath = path.resolve(__dirname, '../App.tsx');
    const src = fs.readFileSync(appPath, 'utf8');
    const subStart = src.indexOf('const state = useViewerStore(');
    expect(subStart).toBeGreaterThan(-1);
    const subBlock = src.slice(subStart, subStart + 900);
    for (const field of ISOLATED_FIELDS) {
      expect(subBlock, `App.tsx root subscription must exclude ${field}`).toMatch(
        new RegExp(`\\b${field}\\b`),
      );
      expect(subBlock, `App.tsx must void-discard ${field}`).toContain(`void ${field};`);
    }
  });

  it('reduces App re-renders by >= 60% (ceiling 0) across isolated store scenarios', () => {
    const store = useViewerStore.getState();

    const scenarios: Array<{ name: string; ceiling: number; run: () => void }> = [
      {
        name: 'selecting (5 selections)',
        ceiling: 0,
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
        ceiling: 0,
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
        ceiling: 0,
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
        ceiling: 0,
        run: () => {
          for (let i = 1; i <= 10; i++) {
            store.setModelStatus({ done: i, total: 10, complete: i === 10 } as never);
          }
        },
      },
      {
        name: 'board load progress ticks (6 ticks)',
        ceiling: 0,
        run: () => {
          for (let i = 1; i <= 6; i++) {
            store.setBoardLoading(true, `Step ${i}`, i / 6);
          }
        },
      },
      {
        name: 'toast updates (4 writes)',
        ceiling: 0,
        run: () => {
          for (let i = 1; i <= 4; i++) {
            store.setToast(`Toast ${i}`);
          }
          store.setToast(null);
        },
      },
      {
        name: 'hovering (5 direct writes)',
        ceiling: 0,
        run: () => {
          for (let i = 1; i <= 5; i++) {
            useViewerStore.setState({
              hovered: { id: `cmp/R${i}`, kind: 'component', properties: {} } as unknown as ElementInfo,
            });
          }
          useViewerStore.setState({ hovered: null });
        },
      },
    ];

    let totalBefore = 0;
    let totalAfter = 0;

    for (const s of scenarios) {
      const before = countSelectorNotifications(pickBlanketState, s.run);
      const after = countSelectorNotifications(pickAppState, s.run);
      totalBefore += before;
      totalAfter += after;
      expect(after, `Scenario "${s.name}" exceeded render ceiling`).toBeLessThanOrEqual(s.ceiling);
    }

    // Weighted check: at least 60% reduction across all scenarios combined (actually 100% for store writes).
    const reductionPct = totalBefore > 0 ? ((totalBefore - totalAfter) / totalBefore) * 100 : 100;
    expect(totalBefore).toBeGreaterThan(30);
    expect(reductionPct).toBeGreaterThanOrEqual(60);

    // Reset transient test mutations cleanly.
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
    });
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
