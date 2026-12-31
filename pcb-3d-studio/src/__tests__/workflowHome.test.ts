import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  WORKFLOW_TASKS,
  filterWorkflowTasks,
  workflowBoardLabel,
  type WorkflowStatus,
} from '../utils/workflowHome';

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

const STATUS: WorkflowStatus = {
  hasBoard: true,
  boardLabel: 'Board',
  partCount: 10,
  netCount: 20,
  layerCount: 4,
  reworkMods: 2,
  removals: 1,
  accessories: 1,
  itineraryStops: 3,
  drcErrors: 1,
  drcWarnings: 2,
  drcRun: true,
  highlightedNets: 1,
  openPins: 2,
  diffChanges: null,
  snapshot: false,
  redacted: false,
};

describe('Workflow Home tasks', () => {
  it('deep-links verify/trace to connectivity sub-tabs', () => {
    const verify = WORKFLOW_TASKS.find((t) => t.id === 'verify-rework');
    const trace = WORKFLOW_TASKS.find((t) => t.id === 'trace-power');
    expect(verify).toMatchObject({ tab: 'connectivity', subTab: 'verify' });
    expect(trace).toMatchObject({ tab: 'connectivity', subTab: 'power' });
    expect(verify?.status(STATUS)).toContain('3 itinerary stop(s)');
  });

  it('filters multi-term and reports DRC not-run honestly', () => {
    expect(filterWorkflowTasks(WORKFLOW_TASKS, 'verify itinerary').map((t) => t.id))
      .toEqual(['verify-rework']);
    expect(filterWorkflowTasks(WORKFLOW_TASKS, 'zzzz')).toEqual([]);
    const drc = WORKFLOW_TASKS.find((t) => t.id === 'drc-review');
    expect(drc?.status({ ...STATUS, drcRun: false })).toContain('Not run yet');
    expect(drc?.status(STATUS)).toContain('1 error(s)');
    const compare = WORKFLOW_TASKS.find((t) => t.id === 'compare-boards');
    expect(compare?.status(STATUS)).toContain('second revision');
    expect(compare?.status({ ...STATUS, diffChanges: 7 })).toContain('7 BOM/net/stackup');
  });

  it('redacts board label', () => {
    expect(workflowBoardLabel('SECRET-BOARD', true)).not.toContain('SECRET');
    expect(workflowBoardLabel('Board A', false)).toBe('Board A');
    expect(workflowBoardLabel('', false)).toBe('No board loaded');
  });

  it('wires home into inspector, store exclusivity, and Ctrl+K', () => {
    const inspector = src('../components/WorkspaceInspector.tsx');
    expect(inspector).toContain('data-testid="rail-workflow-home-btn"');
    expect(inspector).toContain('st.workflowHomeOpen');
    const store = src('../state/viewerStore.ts');
    expect(store).toContain('setWorkflowHomeOpen');
    expect(store).toContain('workflowHomeOpen: openHome');
    const slices = src('../state/storeSlices.ts');
    expect(slices).toContain('void workflowHomeOpen');
    const app = src('../App.tsx');
    expect(app).toContain("id: 'action-workflow-home'");
    expect(app).toContain('onWorkflowNavigate');
  });

  it('selection inspector: related, collapse, accessory, redaction', () => {
    const card = src('../components/ElementDetailsCard.tsx');
    expect(card).toContain('data-testid="selection-inspector"');
    expect(card).toContain('selection-inspector-collapse');
    expect(card).toContain('selection-inspector-related');
    expect(card).toContain('Redacted selection');
    const hover = src('../components/HoverIsolatedViews.tsx');
    expect(hover).toContain('data-testid="accessory-inspector"');
    expect(hover).toContain('itinerary-stop');
    expect(hover).toContain('add-accessory');
    // Mobile sheet: full-width bottom card on small screens.
    expect(hover).toContain('left-3 right-3');
  });
});

describe('Workflow Home review fixes', () => {
  it('auto-opens only first desktop load; swap preserves, failure closes', () => {
    const store = src('../state/viewerStore.ts');
    expect(store).toContain('workflowHomeOnBoardLoad');
    expect(store).toContain('drawerOpenOnLoad() && !initialHashHasTab()');
    expect(store).toContain('if (!firstBoardLoadPending) return currentOpen');
    expect(store.match(/workflowHomeOpen: false,/g)?.length).toBeGreaterThanOrEqual(3);
  });
  it('escape closes home, underlying panel inert, focus moves in', () => {
    expect(src('../hooks/useBoardKeyboardShortcuts.ts')).toContain('s.workflowHomeOpen && s.sidebarOpen');
    expect(src('../components/WorkspaceInspector.tsx')).toContain('inert: true');
    const home = src('../components/WorkflowHome.tsx');
    expect(home).toContain('searchRef.current?.focus');
    expect(home).toContain('toolPrefs.recent[0] ?? activeTab');
    expect(home).toContain('disabled={!status.hasBoard}');
  });
  it('inspector: collapse resets per selection, accessory stacks, itinerary gated', () => {
    const hover = src('../components/HoverIsolatedViews.tsx');
    expect(hover).toContain("key={`${selection ? 'sel' : 'hov'}");
    expect(hover).toContain('accessoryCard');
    expect(hover).toContain("selection.kind === 'component' || selection.kind === 'pin'");
    expect(hover).toContain('selection && !redacted ? tracePowerLabel : null');
    const app = src('../App.tsx');
    expect(app).toContain('Itinerary is full');
    expect(src('../components/WorkspaceInspector.tsx')).toContain('const diffChanges = useViewerStore');
  });
});
