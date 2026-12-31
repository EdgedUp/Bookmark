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
