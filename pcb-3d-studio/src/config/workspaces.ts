import type { PluginTabId } from '../core/pluginTypes';

export type WorkspaceId = 'explore' | 'signals' | 'verify' | 'review' | 'rework' | 'info';

export interface WorkspaceTool {
  id: PluginTabId;
  label: string;
  shortLabel: string;
  description: string;
  keywords: string;
  workspaceId: WorkspaceId;
}

export interface WorkspaceDef {
  id: WorkspaceId;
  label: string;
  subtitle: string;
  defaultTab: PluginTabId;
  position: 'top' | 'bottom';
  shortcutDigit: '1' | '2' | '3' | '4' | '5' | '6';
  tools: WorkspaceTool[];
}

export const WORKSPACES: WorkspaceDef[] = [
  {
    id: 'explore',
    label: 'Explore',
    subtitle: 'Parts, layers, stackup & 3D packages',
    defaultTab: 'bom',
    position: 'top',
    shortcutDigit: '1',
    tools: [
      {
        id: 'bom',
        label: 'Parts (BOM)',
        shortLabel: 'Parts',
        description: 'Search RefDes, MPN, and cross-probe parts in 3D',
        keywords: 'bom parts components refdes mpn bill of materials cross probe',
        workspaceId: 'explore',
      },
      {
        id: 'layers',
        label: 'Layers',
        shortLabel: 'Layers',
        description: 'Show, hide, or isolate copper, mask, silkscreen & drills',
        keywords: 'layers visibility copper mask silkscreen drill isolate',
        workspaceId: 'explore',
      },
      {
        id: 'stackup',
        label: 'Stackup',
        shortLabel: 'Stackup',
        description: '2D board cross-section, dielectric thickness & layer order',
        keywords: 'stackup cross section dielectric thickness layer order',
        workspaceId: 'explore',
      },
      {
        id: 'models',
        label: '3D Models',
        shortLabel: '3D Models',
        description: 'Procedural packages, STEP vault & silkscreen labels',
        keywords: 'models step 3d vault packages kicad silkscreen labels',
        workspaceId: 'explore',
      },
    ],
  },
  {
    id: 'signals',
    label: 'Signals',
    subtitle: 'Power trees, net tracing & impedance',
    defaultTab: 'connectivity',
    position: 'top',
    shortcutDigit: '2',
    tools: [
      {
        id: 'connectivity',
        label: 'Power & Graph',
        shortLabel: 'Power & Graph',
        description: 'Trace power-rail trees, signal paths, copper islands & integrity',
        keywords: 'connectivity graph power tree rail path copper islands trace',
        workspaceId: 'signals',
      },
      {
        id: 'nets',
        label: 'Highlight Nets',
        shortLabel: 'Highlight',
        description: 'Color-code multiple nets simultaneously in 3D',
        keywords: 'nets highlight multi net color isolate',
        workspaceId: 'signals',
      },
      {
        id: 'signals',
        label: 'Impedance & Length',
        shortLabel: 'Impedance',
        description: 'Trace length, resistance, propagation delay & diff-pair skew',
        keywords: 'signals impedance length resistance delay skew diff pair',
        workspaceId: 'signals',
      },
    ],
  },
  {
    id: 'verify',
    label: 'Verify',
    subtitle: 'Design rules, measurements & rev diff',
    defaultTab: 'drc',
    position: 'top',
    shortcutDigit: '3',
    tools: [
      {
        id: 'drc',
        label: 'Design Checks',
        shortLabel: 'Design Checks',
        description: 'DFM/ERC engine: clearance, annular ring, trace width & component overlap',
        keywords: 'drc dfm erc clearance annular ring trace width overlap checks',
        workspaceId: 'verify',
      },
      {
        id: 'measure',
        label: 'Measure',
        shortLabel: 'Measure',
        description: 'Point-to-point distance, Z-height & net-to-net min clearance',
        keywords: 'measure distance clearance gap ruler z-height mils mm',
        workspaceId: 'verify',
      },
      {
        id: 'diff',
        label: 'Rev Diff',
        shortLabel: 'Rev Diff',
        description: 'Compare copper rasters & BOM deltas against Rev B',
        keywords: 'diff compare revision rev b delta copper bom',
        workspaceId: 'verify',
      },
      {
        id: 'conformance',
        label: 'File Repair',
        shortLabel: 'File Repair',
        description: 'Inspect IPC-2581 vendor compatibility & geometry repair',
        keywords: 'conformance repair ipc2581 compatibility lint warnings',
        workspaceId: 'verify',
      },
    ],
  },
  {
    id: 'review',
    label: 'Review',
    subtitle: 'Sign-off checklists, 3D pins & decks',
    defaultTab: 'review',
    position: 'top',
    shortcutDigit: '4',
    tools: [
      {
        id: 'review',
        label: 'Design Review',
        shortLabel: 'Review',
        description: 'Checklists, findings, approvals & ECO review packages',
        keywords: 'review eco findings checklist approvals sign off',
        workspaceId: 'review',
      },
      {
        id: 'annotations',
        label: '3D Pins',
        shortLabel: '3D Pins',
        description: 'Pin persistent callout notes directly onto the 3D board',
        keywords: 'annotations pins notes callouts markup',
        workspaceId: 'review',
      },
      {
        id: 'assembly',
        label: 'Assembly',
        shortLabel: 'Assembly',
        description: 'Step-by-step placement & soldering walkthrough',
        keywords: 'assembly soldering placement checklist guide',
        workspaceId: 'review',
      },
      {
        id: 'present',
        label: 'Slide Deck',
        shortLabel: 'Slide Deck',
        description: 'Generate PPTX, PDF, HTML or Markdown review decks',
        keywords: 'present presentation slides deck pptx pdf export',
        workspaceId: 'review',
      },
    ],
  },
  {
    id: 'rework',
    label: 'Rework',
    subtitle: 'White wiring, deadbugging & IPC-7711/7721 mods',
    defaultTab: 'rework',
    position: 'top',
    shortcutDigit: '5',
    tools: [
      {
        id: 'rework',
        label: 'Board Mod / Rework',
        shortLabel: 'Board Mods',
        description: 'White wiring, deadbugging, lifted leads, A* routing & traveler export',
        keywords: 'rework mod white wire jumper deadbug flywire ipc 7711 7721 awg gauge staking lifted lead',
        workspaceId: 'rework',
      },
    ],
  },
  {
    id: 'info',
    label: 'Info',
    subtitle: 'Board overview & rendering telemetry',
    defaultTab: 'stats',
    position: 'bottom',
    shortcutDigit: '6',
    tools: [
      {
        id: 'stats',
        label: 'Summary',
        shortLabel: 'Summary',
        description: 'Dimensions, part/net/layer counts & board metadata',
        keywords: 'stats summary dimensions metadata counts board info',
        workspaceId: 'info',
      },
      {
        id: 'performance',
        label: 'Performance',
        shortLabel: 'Performance',
        description: 'FPS, GPU memory, LOD quality presets & benchmarks',
        keywords: 'performance fps gpu lod quality benchmark memory',
        workspaceId: 'info',
      },
    ],
  },
];

export const ALL_WORKSPACE_TOOLS: WorkspaceTool[] = WORKSPACES.flatMap((ws) => ws.tools);

const WORKSPACE_BY_TAB = new Map<PluginTabId, WorkspaceDef>();
const TOOL_BY_TAB = new Map<PluginTabId, WorkspaceTool>();

for (const ws of WORKSPACES) {
  for (const tool of ws.tools) {
    WORKSPACE_BY_TAB.set(tool.id, ws);
    TOOL_BY_TAB.set(tool.id, tool);
  }
}

export function getWorkspaceForTab(tabId: PluginTabId): WorkspaceDef {
  return WORKSPACE_BY_TAB.get(tabId) ?? WORKSPACES[0];
}

export function getToolMeta(tabId: PluginTabId): WorkspaceTool {
  return TOOL_BY_TAB.get(tabId) ?? WORKSPACES[0].tools[0];
}
