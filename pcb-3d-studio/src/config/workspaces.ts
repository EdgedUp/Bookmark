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

/** First-class sub-tools: panels/sections/actions living inside a
 *  parent tab. One registry drives All Tools, Ctrl+K, Home, and
 *  recent/pinned prefs so no feature ships buried in a section. */
export type SubToolId =
  | 'emc-stitching'
  | 'pdn-decoupling'
  | 'test-coverage'
  | 'power-tree'
  | 'net-graph'
  | 'net-path'
  | 'return-path'
  | 'accessory-fit'
  | 'what-if'
  | 'polarity-audit';

export type ToolEntryId = PluginTabId | SubToolId;

export interface ToolEntry {
  id: ToolEntryId;
  kind: 'tool' | 'subtool';
  label: string;
  shortLabel: string;
  description: string;
  keywords: string;
  workspaceId: WorkspaceId;
  /** Tab that hosts this entry (itself for top-level tools). */
  parentTab: PluginTabId;
  /** Inner sub-tab to select on navigation, when the host has one. */
  subTab?: string;
  /** DOM id of the section to scroll to after navigation. */
  sectionId?: string;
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
        keywords: 'drc dfm erc clearance annular ring trace width overlap checks emc pdn test coverage probe audits',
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

export const SUB_TOOLS: ToolEntry[] = [
  {
    id: 'emc-stitching', kind: 'subtool', label: 'EMC Stitching Audit', shortLabel: 'EMC Audit',
    description: 'Return-path stitching, plane splits, edge/connector bonding',
    keywords: 'emc stitching audit return path ground via plane split shielding bonding',
    workspaceId: 'verify', parentTab: 'drc', sectionId: 'design-check-emc',
  },
  {
    id: 'pdn-decoupling', kind: 'subtool', label: 'PDN Decoupling Audit', shortLabel: 'PDN Audit',
    description: 'Decap distance, mounting loop inductance & rail coverage',
    keywords: 'pdn decoupling audit capacitor decap rail power integrity loop inductance',
    workspaceId: 'verify', parentTab: 'drc', sectionId: 'design-check-pdn',
  },
  {
    id: 'test-coverage', kind: 'subtool', label: 'Test Coverage / Probe Access Audit', shortLabel: 'Test Coverage',
    description: 'Probe access, untestable nets, fixture clearance & coverage',
    keywords: 'test coverage probe access audit ict fixture testpoint untestable',
    workspaceId: 'verify', parentTab: 'drc', sectionId: 'design-check-testcov',
  },
  {
    id: 'power-tree', kind: 'subtool', label: 'Power Tree', shortLabel: 'Power Tree',
    description: 'Trace a power rail through regulators, loads & decaps',
    keywords: 'power tree rail regulator trace supply domain',
    workspaceId: 'signals', parentTab: 'connectivity', subTab: 'power',
  },
  {
    id: 'net-graph', kind: 'subtool', label: 'Net Graph', shortLabel: 'Net Graph',
    description: 'Component/net connectivity graph and copper islands',
    keywords: 'net graph connectivity copper islands topology',
    workspaceId: 'signals', parentTab: 'connectivity', subTab: 'graph',
  },
  {
    id: 'net-path', kind: 'subtool', label: 'Net Path', shortLabel: 'Net Path',
    description: 'Pin-to-pin logical path through nets and components',
    keywords: 'net path pin to pin route logical trace',
    workspaceId: 'signals', parentTab: 'connectivity', subTab: 'path',
  },
  {
    id: 'return-path', kind: 'subtool', label: 'Return Path', shortLabel: 'Return Path',
    description: 'Reference-plane coverage, gaps & split crossings per hop',
    keywords: 'return path reference plane coverage gap split crossing signal integrity',
    workspaceId: 'signals', parentTab: 'signals', sectionId: 'signal-pin-card',
  },
  {
    id: 'accessory-fit', kind: 'subtool', label: 'Accessory Fit', shortLabel: 'Accessory Fit',
    description: 'Import STEP hardware, seat/snap & check enclosure clearance',
    keywords: 'accessory fit step stp enclosure clearance snap standoff shield user accessories',
    workspaceId: 'explore', parentTab: 'models', sectionId: 'user-accessories-section',
  },
  {
    id: 'what-if', kind: 'subtool', label: 'What-If Changes', shortLabel: 'What-If',
    description: 'Depop, jumper & lifted-lead change diff vs baseline',
    keywords: 'what if changes depop dnp jumper lifted lead scenario virtual removal diff',
    workspaceId: 'signals', parentTab: 'connectivity', subTab: 'changes',
  },
  {
    id: 'polarity-audit', kind: 'subtool', label: 'Polarity Audit', shortLabel: 'Polarity',
    description: 'Pulse polarized parts; pin-1 & flipped-override summary',
    keywords: 'polarity audit pin 1 diode cathode flip override',
    workspaceId: 'explore', parentTab: 'models',
  },
];

/** Every findable feature: 18 top-level tools + sub-tools. */
export const ALL_TOOL_ENTRIES: ToolEntry[] = WORKSPACES.flatMap((ws) =>
  ws.tools.flatMap((tool): ToolEntry[] => [
    { ...tool, kind: 'tool', parentTab: tool.id },
    // Sub-tools sit directly under their parent, not at list bottom.
    ...SUB_TOOLS.filter(
      (entry) => entry.parentTab === tool.id && entry.workspaceId === ws.id,
    ),
  ]));

const ENTRY_BY_ID = new Map<ToolEntryId, ToolEntry>(
  ALL_TOOL_ENTRIES.map((entry) => [entry.id, entry]),
);

export function getToolEntry(id: ToolEntryId): ToolEntry {
  return ENTRY_BY_ID.get(id) ?? ALL_TOOL_ENTRIES[0];
}

export function isToolEntryId(id: string): id is ToolEntryId {
  return ENTRY_BY_ID.has(id as ToolEntryId);
}

export function toolEntriesForWorkspace(workspaceId: WorkspaceId): ToolEntry[] {
  return ALL_TOOL_ENTRIES.filter((entry) => entry.workspaceId === workspaceId);
}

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
