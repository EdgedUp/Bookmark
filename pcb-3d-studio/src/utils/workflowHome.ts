/**
 * Workflow Home task model (pure): task cards, status lines, and
 * multi-term filtering. Navigation targets are (tab, subTab) deep
 * links; subTab ids match ConnectivityPanel/ReworkPanel allowlists.
 */
import type { PluginTabId } from '../core/pluginTypes';
import type { SubToolId } from '../config/workspaces';

export interface WorkflowStatus {
  hasBoard: boolean;
  boardLabel: string;
  partCount: number;
  netCount: number;
  layerCount: number;
  reworkMods: number;
  removals: number;
  accessories: number;
  itineraryStops: number;
  drcErrors: number;
  drcWarnings: number;
  drcRun: boolean;
  highlightedNets: number;
  openPins: number;
  diffChanges: number | null;
  snapshot: boolean;
  redacted: boolean;
  /** Last-run status per audit sub-tool, e.g. 'Not run yet'. */
  auditStatus?: Partial<Record<SubToolId, string>>;
}

export interface WorkflowTask {
  id: string;
  title: string;
  description: string;
  keywords: string;
  tab: PluginTabId;
  subTab?: string;
  status: (s: WorkflowStatus) => string;
  tone: 'cyan' | 'amber' | 'rose' | 'emerald' | 'slate';
}

export const WORKFLOW_TASKS: WorkflowTask[] = [
  {
    id: 'verify-rework',
    title: 'Verify Rework',
    description: 'Prove ordered signal routes after DNP, white-wire and lifted-lead mods.',
    keywords: 'verify itinerary rework dnp jumper lifted lead sign off checklist',
    tab: 'connectivity',
    subTab: 'verify',
    tone: 'amber',
    status: (s) => `${s.reworkMods} mod(s) · ${s.removals} removed · ${s.itineraryStops} itinerary stop(s)`,
  },
  {
    id: 'trace-power',
    title: 'Trace Power / Signal',
    description: 'Power trees, pin-to-pin paths, copper islands and plane hops.',
    keywords: 'trace power signal net path route connectivity rail',
    tab: 'connectivity',
    subTab: 'power',
    tone: 'cyan',
    status: (s) => `${s.netCount} net(s) · ${s.highlightedNets} highlighted`,
  },
  {
    id: 'drc-review',
    title: 'Design Checks',
    description: 'Clearance, annular ring, width and overlap findings with waivers.',
    keywords: 'drc dfm erc clearance checks violations waiver',
    tab: 'drc',
    tone: 'rose',
    status: (s) => (s.drcRun
      ? `${s.drcErrors} error(s) · ${s.drcWarnings} warning(s)`
      : 'Not run yet on this board'),
  },
  {
    id: 'fit-accessory',
    title: 'Fit Accessory',
    description: 'Import STEP hardware, seat/snap it, and check enclosure clearance.',
    keywords: 'accessory step stp enclosure fit clearance snap standoff shield',
    tab: 'models',
    tone: 'emerald',
    status: (s) => `${s.accessories} accessor${s.accessories === 1 ? 'y' : 'ies'} placed`,
  },
  {
    id: 'explore-parts',
    title: 'Explore Parts',
    description: 'BOM, RefDes/MPN search, package models and cross-probe.',
    keywords: 'bom parts refdes mpn package explore components',
    tab: 'bom',
    tone: 'cyan',
    status: (s) => `${s.partCount} part(s) · ${s.layerCount} layer(s)`,
  },
  {
    id: 'compare-boards',
    title: 'Compare Boards',
    description: 'Rev-to-rev copper, BOM, net and stackup differences.',
    keywords: 'diff compare revision rev delta eco',
    tab: 'diff',
    tone: 'slate',
    status: (s) => (s.diffChanges === null
      ? 'Load a second revision to compare'
      : `${s.diffChanges} BOM/net/stackup change(s)`),
  },
  {
    id: 'review-findings',
    title: 'Review Findings',
    description: 'Checklists, 3D pins, findings and sign-off approvals.',
    keywords: 'review findings checklist pins annotations sign off eco',
    tab: 'review',
    tone: 'emerald',
    status: (s) => `${s.openPins} open pin(s)`,
  },
  {
    id: 'export-packet',
    title: 'Export Packet',
    description: 'Review deck, snapshot bundle and redaction-safe exports.',
    keywords: 'export packet deck presentation snapshot pdf pptx share',
    tab: 'present',
    tone: 'slate',
    status: (s) => (s.snapshot
      ? 'Viewing a snapshot bundle'
      : s.redacted
        ? 'Redaction on — exports scrubbed'
        : 'Deck, snapshot and report exports'),
  },
];

export function filterWorkflowTasks(
  tasks: readonly WorkflowTask[],
  query: string,
): WorkflowTask[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  if (!terms.length) return [...tasks];
  return tasks.filter((task) => {
    const haystack = [task.id, task.title, task.description, task.keywords, task.tab]
      .join(' ')
      .toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

/** Board label for Home: never leak the raw name while redacted. */
export function workflowBoardLabel(boardName: string, redacted: boolean): string {
  if (!boardName) return 'No board loaded';
  return redacted ? 'Board loaded (name redacted)' : boardName;
}
