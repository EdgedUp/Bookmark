import type { PluginTabId } from '../../core/pluginTypes';
import { BUNDLED_SAMPLES, type BundledSample } from '../../core/samples';
import { WORKSPACES } from '../../config/workspaces';
import { KEYBOARD_SHORTCUTS, type KeyboardShortcutEntry } from '../../config/shortcuts';
import { SUPER_QUERY_TEMPLATES, type SuperQuerySuggestion } from '../search/commandParser';

export { KEYBOARD_SHORTCUTS, type KeyboardShortcutEntry };

export type TutorialAction =
  | { type: 'load-sample'; sampleId: string; label: string }
  | { type: 'open-tab'; tab: PluginTabId; label: string }
  | { type: 'set-view'; preset: 'top' | 'bottom' | 'iso'; label: string }
  | { type: 'toggle-xray'; on?: boolean; label: string }
  | { type: 'toggle-bare-board'; label: string }
  | { type: 'open-appearance'; label: string }
  | { type: 'open-section'; label: string }
  | { type: 'open-command-palette'; label: string }
  | { type: 'open-warnings'; label: string }
  | { type: 'open-about'; label: string }
  | { type: 'start-tour'; label: string }
  | { type: 'run-command'; command: string; label: string };

export interface TutorialStep {
  id: string;
  title: string;
  summary: string;
  instructions: readonly string[];
  realWorldTip: string;
  shortcut?: string;
  requiresBoard?: boolean;
  sampleId?: string;
  actions: readonly TutorialAction[];
}

export interface TutorialQuizQuestion {
  id: string;
  prompt: string;
  options: readonly string[];
  correctIndex: number;
  explanation: string;
}

export interface TutorialTrack {
  id: string;
  badge: string;
  title: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced';
  estimatedMinutes: number;
  recommendedSampleId: string;
  description: string;
  steps: readonly TutorialStep[];
  quiz: TutorialQuizQuestion;
}

export interface RealWorldExampleStep {
  tool: string;
  actionLabel: string;
  detail: string;
  command?: string;
  action?: TutorialAction;
}

export interface RealWorldExample {
  id: string;
  category: 'Power & SI' | 'Stackup & DFM' | 'Review & ECO' | 'Rework & Lab' | '3D Models' | 'Import Triage';
  title: string;
  scenario: string;
  recommendedSampleId: string;
  outcome: string;
  steps: readonly RealWorldExampleStep[];
  sampleCommands: readonly string[];
  relatedTrackId: string;
}

export interface GlossaryEntry {
  term: string;
  definition: string;
  where: string;
}

export const GLOSSARY_ENTRIES: readonly GlossaryEntry[] = [
  { term: 'IPC-2581', definition: 'XML/CVG manufacturing exchange format carrying stackup, geometry, nets, BOM, drills, and fabrication data in one file.', where: 'Import · File Repair' },
  { term: 'Copper island', definition: 'A connected copper region on one net/layer; multiple islands can mean a split plane, pour gap, or missing via transition.', where: 'Signals · Power & Graph' },
  { term: 'Plane hop / Peek', definition: 'A path transition through a power/ground plane. Peek highlights the native plane and entry/exit vias instead of drawing a fake trace.', where: 'Signals · Path' },
  { term: 'Virtual Depop', definition: 'Session-only what-if removal of a component. Copper and pads remain; component-through connectivity is broken for analysis.', where: 'Explore · Parts (BOM) / dock What-If' },
  { term: 'Lifted lead', definition: 'A rework state where a pin is disconnected from its pad, optionally bonded to a jumper wire while the pad stays on its net.', where: 'Rework · Board Mods' },
  { term: 'Verification itinerary', definition: 'An ordered list of pin/component/net stops whose legs are checked baseline vs what-if, including revisits to the same pin.', where: 'Signals · Power & Graph → Verify' },
  { term: 'Changes diff', definition: 'Before/after connectivity ledger classifying paths and rails as severed, bridged, rerouted, gained, lost, or reparented.', where: 'Signals · Power & Graph → Changes' },
  { term: 'Antipad', definition: 'Clearance cutout in a plane around a foreign-net via or pad; it prevents shorts but can interrupt return paths.', where: 'Explore · Layers / Stackup' },
  { term: 'Annular ring', definition: 'Copper remaining around a drilled hole. Too little ring risks breakout during fabrication and rework.', where: 'Verify · Design Checks' },
  { term: 'Board snapshot', definition: 'Portable ZIP with rendered board, parsed analysis, accessories, and optional workspace state; raw source XML is opt-in.', where: 'Explore · 3D Models' },
  { term: 'Accessory fit (AABB)', definition: 'Fast axis-aligned bounding-box collision and clearance estimate for imported hardware. Useful triage, not a substitute for exact CAD DRC.', where: 'Explore · 3D Models → User Accessories' },
  { term: 'Exact mesh fit (BVH)', definition: 'Triangle-BVH clearance: accessory mesh to component box, or exact mesh-to-mesh when component triangles are supplied. Still verify interference in 3D before sign-off.', where: 'Explore · 3D Models → User Accessories' },
  { term: 'Resolver confidence', definition: 'Why a package model was chosen: IPC pins, outline trust, height/material evidence, pin-1, warnings, and the fallback if the choice is wrong.', where: 'Explore · 3D Models → Package diagnostics' },
  { term: 'ExportGateway / redaction', definition: 'Fail-closed export boundary that scrubs identifiers and blocks opaque/binary payloads when redaction is enabled.', where: 'Top bar · Export' },
  { term: 'Import confidence', definition: 'High/Medium/Low/Unknown rating derived from repairs, dropped features, stackup sanitation, tolerance tier, and diagnostics.', where: 'Verify · File Repair' },
  { term: 'EMC stitching', definition: 'Ground vias placed beside signal layer transitions and along board edges/connectors so return current stays under its signal. The audit flags distance, reference changes, splits, islands, and edge/connector gaps — heuristic, not compliance.', where: 'Verify · Design Checks → EMC Stitching Audit' },
  { term: 'PDN decoupling', definition: 'Capacitors placed at load power pins so transient current loops stay small. The audit flags load-to-decap distance, estimated loop inductance, cap ground-return stubs, and rail bulk/HF coverage — heuristic, not impedance simulation.', where: 'Verify · Design Checks → PDN Decoupling Audit' },
  { term: 'Mounting loop inductance', definition: 'Estimated inductance of the load-pin → decap → ground-via loop (~0.6 nH/mm + via transitions). Relative ranking only; shorter loops decouple better at high frequency.', where: 'Verify · Design Checks → PDN Decoupling Audit' },
  { term: 'Test coverage / probe access', definition: 'Share of nets a fixture probe can reach: dedicated test point beats via beats component-pad-only. The audit flags untestable nets, small targets, clearance/spacing/edge violations, obstruction, and fixture force — heuristic, not a fixture design.', where: 'Verify · Design Checks → Test Coverage / Probe Access Audit' },
  { term: 'Return detour', definition: 'Estimated extra return-path length when the nearest ground stitch is far from a signal via; relative ranking only.', where: 'Verify · Design Checks → EMC Stitching Audit' },
  { term: 'GPU recovery', definition: 'Backend-aware rebuild after WebGPU device loss or WebGL context loss, restoring camera, layers, selection, and hide state.', where: 'Viewport toast · Restore view' },
];

export const TUTORIAL_TRACKS: readonly TutorialTrack[] = [
  {
    id: 'getting-started',
    badge: '01',
    title: 'Getting Started & 3D Navigation',
    level: 'Beginner',
    estimatedMinutes: 5,
    recommendedSampleId: 'altium-ldo-pcb',
    description: 'Load your first IPC-2581 board, master camera presets, X-Ray and Bare Board modes, Finish/Section popovers, and Ctrl+K super-commands.',
    steps: [
      {
        id: 'gs-load',
        title: 'Load a bundled sample or local board',
        summary: 'Everything parses 100% locally in WebAssembly — your design files never leave your browser.',
        instructions: [
          'Click Open Local File (or drag-and-drop an .xml, .cvg, .glb, or reusable snapshot .zip anywhere on the canvas).',
          'For this walkthrough, launch the real Altium Designer LDO-PCB (.cvg) sample with one click below.',
          'While 3D component models stream in, the board is already interactive for orbiting and BOM cross-probing.',
        ],
        realWorldTip: 'When running from file://, browsers block Web Workers and WASM fetches — serve locally with `npm run serve` for full speed.',
        sampleId: 'altium-ldo-pcb',
        actions: [
          { type: 'load-sample', sampleId: 'altium-ldo-pcb', label: 'Load Altium LDO-PCB' },
          { type: 'load-sample', sampleId: 'minimal-2layer', label: 'Load minimal-2layer' },
        ],
      },
      {
        id: 'gs-views',
        title: 'Snap camera presets & focus selections',
        summary: 'Use single-key camera presets instead of fighting manual orbiting on tight layouts.',
        instructions: [
          'Press T (Top), B (Bottom), or I (Isometric) to snap cleanly to standard inspection angles.',
          'Click any component, pin, or trace on the 3D canvas (or pick a row in Parts/BOM), then press F to zoom tightly onto it.',
          'Right-click a component on the canvas to open its Context Menu for quick inspect, focus, isolate, or coordinate copy.',
        ],
        realWorldTip: 'Double-checking bottom-side decoupling caps? Hit B, select the IC on the BOM, then press F to line up bypass caps directly underneath.',
        shortcut: 'T / B / I / F',
        requiresBoard: true,
        actions: [
          { type: 'set-view', preset: 'top', label: 'Top view (T)' },
          { type: 'set-view', preset: 'bottom', label: 'Bottom view (B)' },
          { type: 'set-view', preset: 'iso', label: 'Iso view (I)' },
        ],
      },
      {
        id: 'gs-modes',
        title: 'Switch X-Ray & Bare Board modes',
        summary: 'Peel back packages and soldermask to inspect buried routing and inner copper planes.',
        instructions: [
          'Toggle X-Ray (X) to make the dielectric translucent so internal traces, planes, and via barrels stand out.',
          'Toggle Bare Board (Shift+B) to temporarily hide 3D component bodies so every pad, silkscreen mark, and micro-via is unobstructed.',
          'Try the Cinematic Board Tour from the More menu (⋯) when presenting a board live on a call.',
        ],
        realWorldTip: 'Combine Bare Board + Top view to verify fiducials, test points, and silkscreen polarity marks before releasing fab drawings.',
        shortcut: 'X / Shift+B',
        requiresBoard: true,
        actions: [
          { type: 'toggle-xray', label: 'Toggle X-Ray (X)' },
          { type: 'toggle-bare-board', label: 'Toggle Bare Board (Shift+B)' },
          { type: 'start-tour', label: 'Cinematic Board Tour' },
        ],
      },
      {
        id: 'gs-popovers',
        title: 'Tune Finish, Realism, Section & Explode',
        summary: 'Inspect Z-axis layer spacing or cross-section directly through a BGA or connector.',
        instructions: [
          'Open Appearance (Finish & Realism) from the bottom dock to test ENIG/HASL/OSP pad finishes, solder mask colors, and silkscreen contrast.',
          'Open Section & Explode to pull copper layers apart vertically (0–100%) or slide an X/Y/Z clipping plane through the board.',
          'Use the Share button in the top toolbar to copy a link preserving camera angle, highlighted nets, layers, and finish (never embedding your board file).',
        ],
        realWorldTip: 'Slicing at >slice x 50% in X-Ray mode reveals blind/buried via transitions and antipad clearances inside power planes.',
        requiresBoard: true,
        actions: [
          { type: 'open-appearance', label: 'Open Appearance' },
          { type: 'open-section', label: 'Open Section & Explode' },
          { type: 'run-command', command: '>explode 45%', label: 'Run >explode 45%' },
        ],
      },
      {
        id: 'gs-palette',
        title: 'Master the Ctrl+K Search & Super-Command bar',
        summary: 'Jump to any part, net, pin, layer, tool, or run scripted > commands in two keystrokes.',
        instructions: [
          'Press Ctrl+K (or Cmd+K on macOS) and type a RefDes, net name, layer, or tool name to jump directly.',
          'Prefix with > to execute power commands like >net GND #ffd400, >mask matte-black matte, >isolate TOP, or >export png-transparent.',
          'Type >clear nets or >layers reset anytime to return to a clean inspection state.',
        ],
        realWorldTip: 'The Feature Reference & Commands tab in this guide lists every verified > command with one-click copy and live run buttons.',
        shortcut: 'Ctrl+K',
        requiresBoard: true,
        actions: [
          { type: 'open-command-palette', label: 'Open Ctrl+K Palette' },
          { type: 'run-command', command: '>mask matte-black matte', label: 'Try Matte Black Mask' },
          { type: 'run-command', command: '>layers reset', label: 'Reset Layers' },
        ],
      },
    ],
    quiz: {
      id: 'q-gs',
      prompt: 'Which action copies a shareable view URL (camera, nets, layers) without uploading or embedding your IPC-2581 board file?',
      options: [
        'Save Snapshot (.zip)',
        'Share button / >copy link',
        'Export GLB',
      ],
      correctIndex: 1,
      explanation: 'Share (>copy link) encodes only camera, highlighted net names, layer IDs, selection, and finish in the URL hash (identifiers are omitted when redaction is active). Your board file never leaves your browser.',
    },
  },
  {
    id: 'explore-workspace',
    badge: '02',
    title: 'Explore Workspace: BOM, Layers, Stackup & 3D Models',
    level: 'Beginner',
    estimatedMinutes: 7,
    recommendedSampleId: 'miao',
    description: 'Cross-probe BOM tables, merge external CSV/XLSX & Teamcenter BOMs, run Virtual Depop what-if scenarios, inspect the 2D stackup, and manage 3D STEP/glTF models.',
    steps: [
      {
        id: 'ex-bom',
        title: 'Cross-probe Parts (BOM) & external BOM merges',
        summary: 'Click any row in the BOM table to immediately highlight and zoom to the part in 3D.',
        instructions: [
          'Open Explore → Parts (BOM) (digit 1) and filter by RefDes, MPN, side (TOP/BOTTOM), or search text.',
          'Use the Import menu to merge external CSV/XLSX BOM columns, compare an official Teamcenter BOM (deltas: PN changed, missing, extra, qty mismatch), or Pull Active BOM shared from DLA Finder / ECAD Studio.',
          'Use Send BOM to publish this board back to the shared Active Project BOM (dla-milspec-active-bom-v1).',
        ],
        realWorldTip: 'Always preview the match count before confirming a Teamcenter merge — the in-app dialog guards against board changes while you review.',
        shortcut: '1',
        requiresBoard: true,
        sampleId: 'miao',
        actions: [
          { type: 'load-sample', sampleId: 'miao', label: 'Load KiCad Miao PCB' },
          { type: 'open-tab', tab: 'bom', label: 'Open Parts (BOM)' },
        ],
      },
      {
        id: 'ex-depop',
        title: 'Run Virtual Depop & What-If Scenarios',
        summary: 'Temporarily remove parts (DNP) or save reproducible scenarios to inspect connectivity and BOM impact.',
        instructions: [
          'In Parts (BOM), virtually remove components to see ghost footprints in 3D and track removal badges on the rail.',
          'Use the More menu (⋯) → Load What-If Scenario… to reload saved JSON scenarios (including zero-removal jumper or itinerary scenarios).',
          'Rework DNP/Jumper sync integrates directly with Connectivity → Changes so you can verify affected nets before touching hardware.',
        ],
        realWorldTip: 'Save named What-If scenarios for lab debug (e.g., "Isolate U2 rail") so coworkers see the exact same DNP parts and verification stops.',
        requiresBoard: true,
        actions: [
          { type: 'open-tab', tab: 'bom', label: 'Open Parts (BOM)' },
          { type: 'open-tab', tab: 'connectivity', label: 'Check Connectivity' },
        ],
      },
      {
        id: 'ex-layers-stackup',
        title: 'Control Layers & click the 2D Stackup cross-section',
        summary: 'Isolate copper planes, mask, silkscreen, and drill layers — or click directly inside the 2D stackup drawing.',
        instructions: [
          'Open Explore → Layers to toggle individual layers, isolate a single layer, or apply quick presets.',
          'Open Explore → Stackup to inspect dielectric thickness, copper weights, and auto-repair sanitization status.',
          'Click any layer band directly inside the 2D Stackup SVG to toggle its 3D visibility instantaneously.',
        ],
        realWorldTip: 'If a board looks flat or missing internal planes, toggle auto-repair stackup in the Stackup tab to compare raw vs. sanitized layer order.',
        requiresBoard: true,
        actions: [
          { type: 'open-tab', tab: 'layers', label: 'Open Layers' },
          { type: 'open-tab', tab: 'stackup', label: 'Open Stackup' },
        ],
      },
      {
        id: 'ex-models',
        title: 'Manage 3D Models, Package Verifier & Board Snapshots',
        summary: 'Pair offline STEP/glTF models, inspect procedural packages, place mechanical accessories, and save reusable .zip snapshots.',
        instructions: [
          'Open Explore → 3D Models to load local STEP/glTF/GLB assets into the browser model vault and export mapping bundles.',
          'Use Package Verifier exports (CSV/JSON/Markdown) to audit footprint-to-3D body fit and record waivers.',
          'Expand a package group to export its generated multi-material assembly as STEP AP242/AP214, a CadQuery .py script, or a manifest — terminals are placed from the parsed IPC-2581 <Pin> coordinates (depopulated grids and thermal pads included), and the body uses the <Package> outline polygon when it is not a courtyard.',
          'Add User Accessories (enclosures, heatsinks, brackets) and save a Reusable Board Snapshot (.zip) — raw source XML stays omitted unless you explicitly check it.',
        ],
        realWorldTip: 'The 7.6 MB OpenCascade STEP WASM kernel loads lazily only when you import your first STEP file — keeping initial startup fast.',
        requiresBoard: true,
        sampleId: 'user-models',
        actions: [
          { type: 'load-sample', sampleId: 'user-models', label: 'Load user-models (glTF)' },
          { type: 'open-tab', tab: 'models', label: 'Open 3D Models' },
        ],
      },
    ],
    quiz: {
      id: 'q-explore',
      prompt: 'When exporting a Reusable Board Snapshot (.zip) from Explore → 3D Models, what happens to the raw source IPC-2581 XML by default?',
      options: [
        'It is always embedded unencrypted',
        'It is omitted unless you explicitly check "Include raw source IPC-2581 XML"',
        'It is uploaded to an external server',
      ],
      correctIndex: 1,
      explanation: 'Snapshot bundles keep raw source XML off by default and also block optional workspace state when redaction is enabled, minimizing sensitive IP exposure.',
    },
  },
  {
    id: 'signals-workspace',
    badge: '03',
    title: 'Signals Workspace: Power Trees, Paths & Impedance',
    level: 'Intermediate',
    estimatedMinutes: 7,
    recommendedSampleId: 'altium-ldo-pcb',
    description: 'Trace power rails, inspect copper islands and plane-split crossings, color-code multiple nets at once, and estimate trace length, delay, and diff-pair skew.',
    steps: [
      {
        id: 'sig-graph',
        title: 'Explore Power & Graph sub-tabs',
        summary: 'A dedicated Web Worker builds the full connectivity graph without freezing the 3D view.',
        instructions: [
          'Open Signals → Power & Graph (digit 2) and inspect the 8 sub-tabs: Nets, Graph, Path, Changes, Verify, Checks, Saved, and Power.',
          'Use Power to trace voltage rails through series passives/beads/regulators down to loads.',
          'Use Checks to catch single-pin nets, floating copper islands, and disconnected pours — then click any finding to zoom to it in 3D.',
        ],
        realWorldTip: 'Run Connectivity → Changes right after applying a Rework jumper or DNP removal to prove a net actually opened or bridged as intended.',
        shortcut: '2',
        requiresBoard: true,
        actions: [
          { type: 'open-tab', tab: 'connectivity', label: 'Open Power & Graph' },
        ],
      },
      {
        id: 'sig-multinet',
        title: 'Color-code multiple nets simultaneously',
        summary: 'Overlay critical clocks, power rails, and return grounds in distinct colors directly on the 3D board.',
        instructions: [
          'Open Signals → Highlight Nets to add multiple nets with custom colors and toggle/remove them independently.',
          'Or use Ctrl+K → >net GND #ffd400 to pin a net color immediately from the keyboard.',
          'Click Clear All (or run >clear nets) when switching focus to a new signal group.',
        ],
        realWorldTip: 'Highlight a differential pair in cyan/magenta and its reference ground plane in amber to visually verify continuous return paths.',
        requiresBoard: true,
        actions: [
          { type: 'open-tab', tab: 'nets', label: 'Open Highlight Nets' },
          { type: 'run-command', command: '>xray on', label: 'Enable X-Ray' },
        ],
      },
      {
        id: 'sig-impedance',
        title: 'Check Trace Length, Resistance, Delay & Skew',
        summary: 'Inspect estimated electrical path length, propagation delay, resistance, and plane-split crossings.',
        instructions: [
          'Open Signals → Impedance & Length to inspect per-net trace segments and compare paired signals for skew.',
          'Watch for split-plane crossing pins surfaced in the 3D viewport when signals traverse a gap in their reference plane.',
          'Use Plane Peek from Connectivity to spotlight the exact reference copper pour underneath a trace.',
        ],
        realWorldTip: 'For high-speed signals crossing a ground moat, combine Signals → Impedance with X-Ray mode to capture an instant screenshot for the layout review.',
        requiresBoard: true,
        actions: [
          { type: 'open-tab', tab: 'signals', label: 'Open Impedance & Length' },
        ],
      },
    ],
    quiz: {
      id: 'q-signals',
      prompt: 'Which Connectivity sub-tab lets you compare net-level deltas caused by Virtual Depop removals and Rework jumper mods?',
      options: [
        'Saved',
        'Changes',
        'Path',
      ],
      correctIndex: 1,
      explanation: 'Connectivity → Changes computes the before/after delta of What-If removals and synced rework jumpers, helping verify electrical intent.',
    },
  },
  {
    id: 'verify-workspace',
    badge: '04',
    title: 'Verify Workspace: Design Checks, Measure, Diff & Repair',
    level: 'Intermediate',
    estimatedMinutes: 8,
    recommendedSampleId: 'blind-buried-vias',
    description: 'Run modular DRC/ERC checks with per-rule timings, measure 3D distances & Z-heights, compare copper/BOM revisions, and triage IPC-2581 import quality.',
    steps: [
      {
        id: 'ver-drc',
        title: 'Run Design Checks (DRC) & inspect rule timings',
        summary: 'The modular DRC worker evaluates clearance, annular ring, trace width, edge clearance, thermal relief, overlap, and unrouted nets.',
        instructions: [
          'Open Verify → Design Checks (digit 3) or press Ctrl+K and run >drc.',
          'Enable/disable individual rule modules, inspect per-rule runtime timings (ruleTimingsMs), and cancel long checks cleanly anytime.',
          'Click any violation to snap the 3D view directly to it, add waivers where approved, and export CSV or JSON reports.',
        ],
        realWorldTip: 'The shared spatial R-tree index lets even 20+ MB boards (38,000+ pads, 27,000+ traces) complete full DRC in ~0.35 seconds.',
        shortcut: '3',
        requiresBoard: true,
        sampleId: 'blind-buried-vias',
        actions: [
          { type: 'load-sample', sampleId: 'blind-buried-vias', label: 'Load Blind & Buried Vias' },
          { type: 'open-tab', tab: 'drc', label: 'Open Design Checks' },
        ],
      },
      {
        id: 'ver-measure',
        title: 'Measure distances, Z-heights & clearances',
        summary: 'Snap accurately to pads, vias, pins, or board edges in mm or mils.',
        instructions: [
          'Press M (or open Verify → Measure) to enter Measure mode with a crisp snap filter.',
          'Click two points on the 3D board to read ΔX, ΔY, ΔZ, and Euclidean distance — save key measurements for snapshot bundles.',
          'Press Esc to exit Measure mode without losing your saved measurements list.',
        ],
        realWorldTip: 'Verify tall electrolytic cap or heatsink clearances against enclosure Max Z using ΔZ measurements right inside Measure mode.',
        shortcut: 'M',
        requiresBoard: true,
        actions: [
          { type: 'open-tab', tab: 'measure', label: 'Open Measure' },
        ],
      },
      {
        id: 'ver-diff',
        title: 'Compare revisions with Rev Diff',
        summary: 'Catch every copper pour change, moved trace, and BOM delta before approving an ECO spin.',
        instructions: [
          'Open Verify → Rev Diff and supply a baseline/comparison board revision (Rev B vs. Rev A).',
          'Review both copper raster deltas and component/BOM changes side-by-side.',
          'Export ECO diff summaries as CSV or JSON for change-control records.',
        ],
        realWorldTip: 'Before releasing a fab spin, run Rev Diff even on "documentation-only" changes to confirm zero unintended copper edits slipped in.',
        requiresBoard: true,
        actions: [
          { type: 'open-tab', tab: 'diff', label: 'Open Rev Diff' },
        ],
      },
      {
        id: 'ver-conformance',
        title: 'Triage File Repair, Import Quality & Warning Debugger',
        summary: 'Verify how vendor-specific IPC-2581 dialects were interpreted and safely export redacted diagnostics.',
        instructions: [
          'Click the Import Quality chip in the top toolbar (e.g., High / Medium / Low confidence) to open Verify → File Repair with full repair counts.',
          'Click the Amber Warning counter in the toolbar to open the Warning Debugger with exact XML source lines and line-number snippets.',
          'Always toggle Redact before exporting a debug bundle (JSON / Markdown / CSV) when sharing vendor issues externally.',
        ],
        realWorldTip: 'Failed replacement imports never wipe your currently loaded board — the error banner shows the exact classification (truncated XML, unsupported revision, worker crash, size cap) with a Retry button.',
        requiresBoard: true,
        actions: [
          { type: 'open-tab', tab: 'conformance', label: 'Open File Repair' },
          { type: 'open-warnings', label: 'Open Warning Debugger' },
        ],
      },
    ],
    quiz: {
      id: 'q-verify',
      prompt: 'What happens if you try to load a corrupted/truncated IPC-2581 file while a valid board is already open?',
      options: [
        'The current board is cleared immediately before parsing starts',
        'Your previous board is preserved and a specific classified error banner appears',
        'The browser reloads the page automatically',
      ],
      correctIndex: 1,
      explanation: 'Import errors are isolated in an error banner with Retry and Diagnostics options while keeping your previously loaded board intact.',
    },
  },
  {
    id: 'review-workspace',
    badge: '05',
    title: 'Review Workspace: ECO Sign-Off, 3D Pins, Assembly & Decks',
    level: 'Intermediate',
    estimatedMinutes: 6,
    recommendedSampleId: 'miao',
    description: 'Run structured design reviews with checklists and waivers, drop persistent 3D callout pins, walk through assembly, and generate redacted PPTX/PDF/HTML decks.',
    steps: [
      {
        id: 'rev-eco',
        title: 'Manage Design Review checklists & findings',
        summary: 'Track approvals, severity levels, evidence links, and ECO waivers directly tied to the board SHA-256.',
        instructions: [
          'Open Review → Design Review (digit 4) to work through checklist items and record findings.',
          'Use bulk transitions with an in-app waiver-reason prompt when signing off repeated items cleanly.',
          'Rework mods can be pushed straight into Review with IPC compliance status and pin evidence attached.',
        ],
        realWorldTip: 'Because findings key off the board SHA-256, importing JSON annotations onto a different revision safely warns you about the SHA mismatch first.',
        shortcut: '4',
        requiresBoard: true,
        actions: [
          { type: 'open-tab', tab: 'review', label: 'Open Design Review' },
        ],
      },
      {
        id: 'rev-pins',
        title: 'Drop persistent 3D callout Pins (Annotations)',
        summary: 'Attach review comments directly to X/Y/Z board coordinates so reviewers see the exact spot.',
        instructions: [
          'Open Review → 3D Pins and enable pin placement mode to click directly onto the PCB.',
          'Filter, focus, or import/export annotation sets as JSON (SHA-checked against the active board).',
          'Press Esc anytime to leave pin placement mode.',
        ],
        realWorldTip: 'Pin placement and Measure mode are mutually exclusive so you never accidentally drop a note while trying to pull a clearance measurement.',
        requiresBoard: true,
        actions: [
          { type: 'open-tab', tab: 'annotations', label: 'Open 3D Pins' },
        ],
      },
      {
        id: 'rev-assembly-deck',
        title: 'Walk Assembly steps & export Slide Decks',
        summary: 'Guide bench soldering with placement progress, then export full executive or customer review packages.',
        instructions: [
          'Open Review → Assembly (or run >assembly) for a step-by-step placement & soldering checklist synced to the 3D view.',
          'Open Review → Slide Deck to generate PPTX, PDF, HTML, or Markdown review decks including board metadata, DRC summary, stackup, and rework travelers.',
          'Turn on Global Redaction in the top Export menu before generating external decks — the amber marking pill reminds you whenever redaction is active.',
        ],
        realWorldTip: 'Exporting with global redaction strips identifiers consistently through the ExportGateway and blocks raw workspace leaks.',
        requiresBoard: true,
        actions: [
          { type: 'open-tab', tab: 'assembly', label: 'Open Assembly' },
          { type: 'open-tab', tab: 'present', label: 'Open Slide Deck' },
        ],
      },
    ],
    quiz: {
      id: 'q-review',
      prompt: 'How does the viewer prevent accidental leaks when preparing an external Slide Deck or diagnostic export?',
      options: [
        'It only exports black-and-white images',
        'Global Redaction shows a top-bar pill and routes serialized exports through ExportGateway',
        'It disables all exports offline',
      ],
      correctIndex: 1,
      explanation: 'Enabling redaction displays the amber pill in the top bar and scrubs identifiers consistently via ExportGateway across decks, reports, and snapshots.',
    },
  },
  {
    id: 'rework-info-privacy',
    badge: '06',
    title: 'Rework (IPC-7711/7721), Info, Performance & Privacy',
    level: 'Advanced',
    estimatedMinutes: 7,
    recommendedSampleId: 'miao',
    description: 'Plan white-wire and deadbug mods with A* routing, inspect GPU/FPS telemetry, understand browser storage caps, and clear app-owned data safely.',
    steps: [
      {
        id: 'rw-editor',
        title: 'Route White Wires, Jumpers & Deadbug Mods',
        summary: 'Design bench rework visually in 3D with IPC-7711/7721 compliance checks before picking up a soldering iron.',
        instructions: [
          'Open Rework → Board Mod / Rework (digit 5) with 3 sub-tabs: Editor, Reference, and Export.',
          'Create a wire/jumper/component-removal mod, pick exact start/end pads in 3D, add staking/tie-down bond points, and inspect A* obstacle-avoidance routing, cut length with slack, and min bend radius.',
          'Enable DNP Sync or Jumper Sync so Connectivity → Changes immediately reflects your rework plan.',
        ],
        realWorldTip: 'TOP↔BOT flywires automatically plan both side views when generating traveler snapshots so technicians never miss a feedthrough.',
        shortcut: '5',
        requiresBoard: true,
        actions: [
          { type: 'open-tab', tab: 'rework', label: 'Open Board Mods' },
        ],
      },
      {
        id: 'rw-traveler',
        title: 'Auto-capture Traveler PNGs & push to ECO Review',
        summary: 'Generate bench-ready documentation directly from the 3D viewport.',
        instructions: [
          'In Rework → Export, use Auto-Capture to frame every visible placed mod from its optimal camera angle with the rework overlay composited cleanly.',
          'Click Push to Review on any mod to create a pre-filled Design Review / ECO finding with wire spec, cut length, bend radius, and pin evidence.',
          'Export/import rework JSON with SHA-256 verification and safe preview dialogs.',
        ],
        realWorldTip: 'Use the Rework Reference sub-tab right next to the editor to double-check AWG wire ratings and staking rules offline.',
        requiresBoard: true,
        actions: [
          { type: 'open-tab', tab: 'rework', label: 'Open Rework' },
          { type: 'open-tab', tab: 'stats', label: 'Open Summary' },
        ],
      },
      {
        id: 'info-perf',
        title: 'Audit Board Summary & Performance Telemetry',
        summary: 'Inspect exact element counts, drill rewrites, FPS, GPU memory, and quality presets.',
        instructions: [
          'Open Info → Summary (digit 6) to inspect board dimensions, layer/trace/pad/hole/arc counts, exported-by metadata, and board SHA-256.',
          'Open Info → Performance to monitor live FPS, GPU memory, and tune LOD quality presets on huge (20+ MB) boards.',
          'Tip: append ?backend=webgl to the URL if you ever want to compare WebGL2 against WebGPU on a specific driver.',
        ],
        realWorldTip: 'If a GPU driver ever resets the context, the built-in recovery manager rebuilds GPU resources and restores camera, layers, selection, and section state automatically.',
        shortcut: '6',
        requiresBoard: true,
        actions: [
          { type: 'open-tab', tab: 'stats', label: 'Open Summary' },
          { type: 'open-tab', tab: 'performance', label: 'Open Performance' },
        ],
      },
      {
        id: 'info-privacy',
        title: 'Review Data & Privacy controls',
        summary: 'Inspect exactly what stays in your browser (local storage, IndexedDB analysis cache, model vault) and clear it selectively.',
        instructions: [
          'Open About & Open-Source Licenses from the More menu (⋯) or click below.',
          'Review the Data & Privacy section showing exact byte counts for local storage and the LRU-capped IndexedDB analysis cache (32 MiB cap).',
          'Use Clear all saved data to wipe only this viewer’s owned keys/databases while keeping shared cross-app keys (Theme, Active BOM, Cross-Probe) untouched unless you opt in.',
        ],
        realWorldTip: 'All versioned viewer preferences live under dla-pcb3d-* keys validated through appStorage.ts, including your progress in this tutorial module.',
        actions: [
          { type: 'open-about', label: 'Open About & Privacy' },
        ],
      },
    ],
    quiz: {
      id: 'q-rework',
      prompt: 'Which keys are preserved by default when you click "Clear all saved data" in About → Data & Privacy?',
      options: [
        'Every key in the entire browser origin',
        'Shared cross-app keys (Theme, Active BOM, Cross-Probe) unless you explicitly opt in',
        'Only IndexedDB caches are preserved',
      ],
      correctIndex: 1,
      explanation: 'Scoped clearing removes only keys/databases/caches owned exclusively by the 3D PCB Viewer, preserving shared suite keys unless you check the opt-in box.',
    },
  },
  {
    id: 'advanced-verification',
    badge: '07',
    title: 'Advanced Verification: Itineraries, Changes & Lifted Leads',
    level: 'Advanced',
    estimatedMinutes: 9,
    recommendedSampleId: 'miao',
    description: 'Prove a rework or what-if change electrically: ordered verification legs, before/after change ledger, lifted-lead states, coverage, and sign-off export.',
    steps: [
      {
        id: 'av-itinerary',
        title: 'Build an ordered verification itinerary',
        summary: 'Check a signal as a sequence of stops, not isolated pin-to-pin queries.',
        instructions: [
          'Open Signals → Power & Graph → Verify and add pin, component, or net stops in the exact order the signal should travel; revisiting the same pin is allowed.',
          'Set each leg expectation to connected or severed, then compare Diff, As-Built, and What-If views with numbered 3D stop badges.',
          'Use the step player and row focus to inspect one leg at a time before signing the checklist.',
        ],
        realWorldTip: 'Import stops from the active route, Changes rows, or rework mod endpoints so the itinerary proves the actual planned modification rather than a hand-typed approximation.',
        requiresBoard: true,
        actions: [{ type: 'open-tab', tab: 'connectivity', label: 'Open Power & Graph → Verify' }],
      },
      {
        id: 'av-changes',
        title: 'Read the Changes ledger like an ECO',
        summary: 'Severed, bridged, rerouted, rail-lost, rail-gained, and reparented rows explain what changed and why.',
        instructions: [
          'Apply Virtual Depop, DNP Sync, jumpers, or lifted leads, then open Signals → Power & Graph → Changes.',
          'Filter the ledger, inspect estimated causes, and check the mod ledger for anything explicitly not modeled, such as trace cuts.',
          'Treat unknown or truncated rows as review items, not passes.',
        ],
        realWorldTip: 'A bridged row is only good news when the bridge was intentional; unexpected bridges are often the fastest way to find a wrong jumper endpoint.',
        requiresBoard: true,
        actions: [{ type: 'open-tab', tab: 'connectivity', label: 'Open Changes' }],
      },
      {
        id: 'av-lifted',
        title: 'Model lifted leads without lying to connectivity',
        summary: 'Pad, lead, and wire are separate electrical nodes in the what-if model.',
        instructions: [
          'In Rework, choose pad-lead-lifted, lifted-lead, or lifted-and-pad bonded according to the physical bench operation.',
          'Enable Jumper Sync and confirm the pad net, component pin, and wire endpoint each land where the technician will actually solder.',
          'Re-run Verify and Changes; both-ends-lifted power feeds need a rail-fed anchor before downstream claims are trusted.',
        ],
        realWorldTip: 'If the itinerary passes only because a lifted pin still touches its pad in the model, the bench result will not match the screen.',
        requiresBoard: true,
        actions: [
          { type: 'open-tab', tab: 'rework', label: 'Open Board Mods' },
          { type: 'open-tab', tab: 'connectivity', label: 'Verify Connectivity' },
        ],
      },
      {
        id: 'av-signoff',
        title: 'Export a defensible sign-off packet',
        summary: 'Scenario, itinerary, checklist, and redacted exports travel together.',
        instructions: [
          'Save the What-If scenario JSON so removals, sync toggles, and itinerary stops reload as one unit.',
          'Export the itinerary/checklist packet and confirm stale-signature warnings are absent after the final mod edit.',
          'Enable Global Redaction before external sharing; binary/opaque payloads fail closed instead of leaking identifiers.',
        ],
        realWorldTip: 'Sign off the exported packet, not a screenshot: the packet preserves expected state, causes, coverage, and unverified mods.',
        requiresBoard: true,
        actions: [{ type: 'open-tab', tab: 'connectivity', label: 'Open Verify Export' }],
      },
    ],
    quiz: {
      id: 'q-advanced-verification',
      prompt: 'Why use a verification itinerary instead of one pin-to-pin path query?',
      options: [
        'It only makes the 3D arrows larger',
        'It checks ordered legs, expected connected/severed state, mod coverage, and sign-off in sequence',
        'It edits the IPC-2581 file automatically',
      ],
      correctIndex: 1,
      explanation: 'An itinerary proves the whole intended route leg by leg, including revisits, severed expectations, unverified mods, and exportable checklist evidence.',
    },
  },
  {
    id: 'accessories-enclosure',
    badge: '08',
    title: 'Accessories, Enclosure Fit & Portable Snapshots',
    level: 'Intermediate',
    estimatedMinutes: 8,
    recommendedSampleId: 'user-models',
    description: 'Import STEP hardware, seat and snap it accurately, check collisions and height envelope, then package a reviewable board snapshot.',
    steps: [
      {
        id: 'acc-import-seat',
        title: 'Import, anchor, and seat hardware',
        summary: 'A .stp accessory should start on a real surface, not buried at an arbitrary CAD origin.',
        instructions: [
          'Open Explore → 3D Models → User Accessories and upload one or more .stp/.step files; multi-file uploads accumulate as separate accessories.',
          'Anchor to a RefDes or snap to pin, pad, component, or board edge, then use Seat on Surface and Flip Z if the CAD origin is inverted.',
          'Use nudge steps for final placement and Reset transform when an experiment goes sideways.',
        ],
        realWorldTip: 'Right-click a connector and choose Add Accessory anchored to it so the next uploaded spacer lands at the right component immediately.',
        sampleId: 'user-models',
        requiresBoard: true,
        actions: [
          { type: 'load-sample', sampleId: 'user-models', label: 'Load user-models' },
          { type: 'open-tab', tab: 'models', label: 'Open 3D Models' },
        ],
      },
      {
        id: 'acc-fit',
        title: 'Check fit, collisions, and height envelope',
        summary: 'AABB clearance is fast triage for spacers, shields, brackets, and enclosure ceilings.',
        instructions: [
          'Read accessory-vs-component, accessory-vs-accessory, board-edge, and cutout clearance; inspect every collision highlight in 3D.',
          'Set the max-Z enclosure envelope and confirm total assembled stack height, not just the tallest single part.',
          'Remember rotated/concave hardware can over-report interference because the check uses bounding boxes, not exact CAD solids.',
        ],
        realWorldTip: 'A corner inside a board cutout is an overhang even when the accessory center is safely over copper; check signed edge clearance.',
        requiresBoard: true,
        actions: [{ type: 'open-tab', tab: 'models', label: 'Open Accessory Fit' }],
      },
      {
        id: 'acc-groups-materials',
        title: 'Group, mirror, lock, and finish assemblies',
        summary: 'Repeated hardware should move and read as one assembly.',
        instructions: [
          'Duplicate, mirror, or array standoffs; group linked pairs so hide, lock, delete, model swap, and Z changes stay synchronized.',
          'Apply brass, stainless, black-anodized, nylon, or custom tint presets for legibility without modifying source CAD.',
          'Lock finished placements before measuring or capturing presentation views.',
        ],
        realWorldTip: 'Accessories composite into PNG, Review, and Presentation captures when visible; hide or isolate deliberately before export.',
        requiresBoard: true,
        actions: [{ type: 'open-tab', tab: 'models', label: 'Open Accessories' }],
      },
      {
        id: 'acc-snapshot',
        title: 'Save and reopen a portable snapshot',
        summary: 'Snapshot ZIPs preserve board, accessories, transforms, hashes, and optional workspace state.',
        instructions: [
          'Use top-bar Export → Save Snapshot (.zip) or Explore → 3D Models; leave raw source XML off unless the recipient truly needs it.',
          'Choose workspace opt-ins deliberately and heed board/model hash compatibility warnings on reopen.',
          'A snapshot opened without source.xml is labelled in the dock/toolbar so nobody mistakes it for a full CAD import.',
        ],
        realWorldTip: 'Model hashes are verified on import, so a same-length swapped STEP file inside a repacked ZIP is detected.',
        requiresBoard: true,
        actions: [{ type: 'open-tab', tab: 'models', label: 'Open Snapshot Tools' }],
      },
    ],
    quiz: {
      id: 'q-accessories-enclosure',
      prompt: 'What is the correct interpretation of an accessory AABB collision?',
      options: [
        'Exact CAD interference is proven',
        'Fast bounding-box triage that needs visual/CAD confirmation for rotated or concave parts',
        'The board must be respun immediately',
      ],
      correctIndex: 1,
      explanation: 'AABB fit is intentionally conservative and fast; it flags candidates for inspection but is not exact solid-model DRC.',
    },
  },

  {
    id: 'model-fidelity',
    badge: '09',
    title: '3D Model Fidelity, Overrides & STEP Export',
    level: 'Advanced',
    estimatedMinutes: 7,
    recommendedSampleId: 'testcase10-revc-full',
    description: 'Judge whether a generated package model can be trusted, fix it with a saved per-package override, and export a validated multi-material STEP assembly.',
    steps: [
      {
        id: 'mf-confidence',
        title: 'Read resolver confidence before trusting a model',
        summary: 'IPC pins and a trusted outline are evidence; generated pins and inferred height are warnings.',
        instructions: [
          'Open Explore → 3D Models → Package diagnostics and expand a package group.',
          'Read Resolver score, reasons, warnings, and fallback: depopulated/thermal terminals should come from parsed IPC pin coordinates, not a hardcoded grid.',
          'Check outline verdict — a courtyard outline is rejected and a chamfered rectangular body is used instead.',
        ],
        realWorldTip: 'A high score with generated pins is still an estimate; assign a vault or KiCad model when exact body/lead geometry matters.',
        requiresBoard: true,
        actions: [{ type: 'open-tab', tab: 'models', label: 'Open Package Diagnostics' }],
      },
      {
        id: 'mf-alignment-override',
        title: 'Preview alignment and save a package override',
        summary: 'Pin-1, rotation, and bottom-side mirror are visible before you commit to a model.',
        instructions: [
          'Use the alignment preview rotation and Bottom-side mirror controls; confirm the pink pin-1 ring lands on the correct corner and terminals match pads.',
          'If family, material, or height is wrong, set template/material/height/chamfer/marking in the override editor and Save override — it persists per package spec.',
          'Clear override to return to automatic resolution; exports use the active override.',
        ],
        realWorldTip: 'Overrides are keyed by package spec, so fixing one CCGA does not silently change every ceramic package on the board.',
        requiresBoard: true,
        actions: [{ type: 'open-tab', tab: 'models', label: 'Open Overrides' }],
      },
      {
        id: 'mf-step-export',
        title: 'Export and validate the STEP assembly',
        summary: 'Body, seal ring, stepped lid, pin-1 marking, and terminals export as distinct colored solids.',
        instructions: [
          'Export STEP AP242 (or AP214), CadQuery .py, and Manifest from the package group.',
          'Manifest records template, spec hash, outline provenance, fidelity, evidence, confidence, and any override applied.',
          'Open one exported CGA/CFP/QFP file in OCC, CadQuery, or FreeCAD downstream — in-repo validation is structural, not a CAD kernel acceptance test.',
        ],
        realWorldTip: 'Columns and balls are analytic cylindrical/spherical surfaces; perimeter leads are formed foot/riser/shoulder solids, unformed flatpacks a single foot.',
        requiresBoard: true,
        actions: [{ type: 'open-tab', tab: 'models', label: 'Open STEP Export' }],
      },
      {
        id: 'mf-exact-fit-lod',
        title: 'Exact fit, LOD plan, and visual checks',
        summary: 'Mesh BVH clearance and the instancing plan keep large boards honest and fast.',
        instructions: [
          'Accessory fit upgrades from AABB estimate to exact mesh BVH clearance when parsed triangles are available; mesh-to-mesh when component triangles are supplied.',
          'Read the LOD plan in Package diagnostics: repeated packages instance one template, distant packages drop quality, template memory is budgeted.',
          'Compare top/bottom/xray/accessory captures against deterministic baselines with tolerance, not eyeballs alone.',
        ],
        realWorldTip: 'Exact clearance is still not DRC sign-off — inspect collisions in 3D and confirm in CAD for enclosure decisions.',
        requiresBoard: true,
        actions: [{ type: 'open-tab', tab: 'models', label: 'Open Accessory Fit' }],
      },
    ],
    quiz: {
      id: 'q-model-fidelity',
      prompt: 'A package shows generated pins and an inferred height. What is the right conclusion?',
      options: [
        'The model is exact because it renders in 3D',
        'Treat it as an estimate: check warnings, preview pin-1, and assign a vault/KiCad model or saved override if exactness matters',
        'Delete the component from the board',
      ],
      correctIndex: 1,
      explanation: 'Resolver confidence separates parsed evidence from inference so generated geometry is never mistaken for measured CAD.',
    },
  },

  {
    id: 'emc-stitching',
    badge: '10',
    title: 'EMC Stitching Audit',
    level: 'Advanced',
    estimatedMinutes: 6,
    recommendedSampleId: 'testcase10-revc-full',
    description: 'Find return-current discontinuities — stitch vias in the wrong return domain, reference transitions, plane splits/perforation, ground islands/density, edge/cutout/connector/chassis gaps, diff-pair asymmetry — and export an honest heuristic report.',
    steps: [
      {
        id: 'emc-run',
        title: 'Run the audit and read the score',
        summary: 'Score is relative triage, never an EMC compliance verdict.',
        instructions: [
          'Open Verify → Design Checks → EMC Stitching Audit and Run audit.',
          'Tag high-speed nets that naming missed (wildcards like USB_* work); ground/power/force-signal overrides fix misclassification.',
          'Read caveats: name-based classes, spatial reference resolution, suggested stitches are search areas (keepouts unmodelled). Large boards run in a worker with Cancel.',
        ],
        realWorldTip: 'Fix severe high-speed via-stitch and reference-transition findings first; edge gaps matter most near cables/connectors.',
        requiresBoard: true,
        actions: [{ type: 'open-tab', tab: 'drc', label: 'Open EMC Audit' }],
      },
      {
        id: 'emc-inspect',
        title: 'Inspect findings on the heatmap and in 3D',
        summary: 'Filter by category/severity, focus the camera, Peek the plane.',
        instructions: [
          'Click a heatmap hotspot (cyan × = suggested stitch) or a grouped finding to focus it in 3D with marker pins.',
          'Peek plane isolates the finding reference plane (not the signal layer) with drill/outer layers.',
          'Check evidence, measured distance vs limit, estimated detour, risk, and confidence before acting.',
        ],
        realWorldTip: 'A reference transition GND→power needs decoupling between references, not just another ground via.',
        requiresBoard: true,
        actions: [{ type: 'open-tab', tab: 'drc', label: 'Open EMC Audit' }],
      },
      {
        id: 'emc-act-export',
        title: 'Turn findings into review, itinerary, and export',
        summary: 'Draft a Review finding, add an itinerary stop, export MD/PDF/PNG ZIP.',
        instructions: [
          'From a finding, create a Review finding or add its net to the Verification Itinerary.',
          'Export ZIP contains Markdown, PDF, and heatmap PNG through ExportGateway; redaction withholds binaries and scrubs identifiers.',
          'What-if removals are applied and labelled — re-run after depop/jumper changes.',
        ],
        realWorldTip: 'Attach the export to the layout review with thresholds recorded; changing thresholds changes the score.',
        requiresBoard: true,
        actions: [{ type: 'open-tab', tab: 'drc', label: 'Open EMC Audit' }],
      },
    ],
    quiz: {
      id: 'q-emc-stitching',
      prompt: 'The EMC audit score is 92/100. What does that prove?',
      options: [
        'The board passes EMC compliance',
        'Relative heuristic triage at the recorded thresholds — still verify classes, keepouts, and real emissions',
        'No stitch vias are needed anywhere',
      ],
      correctIndex: 1,
      explanation: 'The audit ranks return-path discontinuities from parsed geometry; it is not a field simulation or compliance test.',
    },
  },
  {
    id: 'pdn-decoupling',
    badge: '11',
    title: 'PDN Decoupling Audit',
    level: 'Advanced',
    estimatedMinutes: 6,
    recommendedSampleId: 'testcase10-revc-full',
    description: 'Audit decoupling per rail — load-to-decap distance, estimated mounting-loop inductance, cap ground-return stubs, bulk/HF coverage, misconnected caps, plane-pair reference, and what-if depop impact — and export an honest heuristic report.',
    steps: [
      {
        id: 'pdn-run',
        title: 'Run the audit and read the rail table',
        summary: 'Score is relative triage, never a PDN impedance verdict.',
        instructions: [
          'Open Verify → Design Checks → PDN Decoupling Audit and Run audit.',
          'Read the rail table first: loads, decaps, bulk/HF mix, median/worst load distance per rail.',
          'Tag ground/power/force-signal nets that naming missed (wildcards work); capacitance is parsed from part strings when present.',
        ],
        realWorldTip: 'A rail with caps but a far worst-load distance usually needs one ceramic moved, not more bulk.',
        requiresBoard: true,
        actions: [{ type: 'open-tab', tab: 'drc', label: 'Open PDN Audit' }],
      },
      {
        id: 'pdn-inspect',
        title: 'Inspect findings on the heatmap and in 3D',
        summary: 'Distance, loop, and return-stub findings point at different fixes.',
        instructions: [
          'Click a heatmap hotspot or grouped finding to focus it in 3D with marker pins.',
          'Load-distance: move/add a decap at the pins. Loop-inductance/cap-return: shorten the cap ground return (via beside the ground pad).',
          'Check evidence, measured distance vs limit, estimated loop nH, risk, and confidence before acting.',
        ],
        realWorldTip: 'A close cap with a long ground stub decouples poorly — the loop, not the distance, is the problem.',
        requiresBoard: true,
        actions: [{ type: 'open-tab', tab: 'drc', label: 'Open PDN Audit' }],
      },
      {
        id: 'pdn-act-export',
        title: 'What-if depop, review, itinerary, and export',
        summary: 'Depop impact shows which removals a rail cannot afford.',
        instructions: [
          'Virtually remove caps and re-run: depop-impact flags rails left with no decap or loads pushed beyond severe distance.',
          'From a finding, create a Review finding or add its rail to the Verification Itinerary.',
          'Export ZIP contains Markdown (with rail table), PDF, and heatmap PNG through ExportGateway; redaction withholds binaries and scrubs identifiers.',
        ],
        realWorldTip: 'Attach the export to the layout review with thresholds recorded; changing thresholds changes the score.',
        requiresBoard: true,
        actions: [{ type: 'open-tab', tab: 'drc', label: 'Open PDN Audit' }],
      },
    ],
    quiz: {
      id: 'q-pdn-decoupling',
      prompt: 'A decap sits 2 mm from the load pins but its ground pad is 8 mm from the nearest ground via. The audit flags loop-inductance. Why?',
      options: [
        'The capacitor value is wrong',
        'The mounting loop (load → cap → ground return) is long, so high-frequency decoupling is weak despite the close placement',
        'The rail needs a plane split',
      ],
      correctIndex: 1,
      explanation: 'Decoupling effectiveness follows total loop inductance; a long ground-return stub dominates even when the cap body is close.',
    },
  },
  {
    id: 'test-coverage',
    badge: '12',
    title: 'Test Coverage / Probe Access Audit',
    level: 'Advanced',
    estimatedMinutes: 6,
    recommendedSampleId: 'testcase10-revc-full',
    description: 'Audit ICT/flying-probe testability per net — dedicated test point, via, pad-only, or untestable — plus target size, clearance, probe spacing, edge distance, obstruction, coverage by net class, and estimated fixture force.',
    steps: [
      {
        id: 'testcov-run',
        title: 'Run the audit and read coverage by class',
        summary: 'Critical-net coverage matters more than the headline percentage.',
        instructions: [
          'Open Verify → Design Checks → Test Coverage / Probe Access Audit and Run audit.',
          'Read the class table first: ground/power/high-speed/signal/critical nets, testable, dedicated, pad-only, untestable.',
          'Tag ground/power/force-signal/critical nets that naming missed (wildcards work).',
        ],
        realWorldTip: 'A board at 92% overall but 60% critical coverage will still miss power/clock faults at ICT.',
        requiresBoard: true,
        actions: [{ type: 'open-tab', tab: 'drc', label: 'Open Test Coverage Audit' }],
      },
      {
        id: 'testcov-inspect',
        title: 'Inspect access findings on the heatmap and in 3D',
        summary: 'Untestable, pad-only, and obstructed access need different fixes.',
        instructions: [
          'Click a heatmap hotspot or grouped finding to focus it in 3D with marker pins.',
          'Untestable/pad-only: add a bottom-side test point. Target-size/clearance/spacing/edge: move or enlarge the target.',
          'Obstruction means even the best access sits under a component body — relocate it to open area.',
        ],
        realWorldTip: 'Via probing assumes untented vias; confirm tenting with the fabricator before counting via access.',
        requiresBoard: true,
        actions: [{ type: 'open-tab', tab: 'drc', label: 'Open Test Coverage Audit' }],
      },
      {
        id: 'testcov-act-export',
        title: 'What-if depop, review, itinerary, and export',
        summary: 'Depop impact shows which test points a net cannot afford to lose.',
        instructions: [
          'Virtually remove test points and re-run: depop-impact flags nets dropping to pad-only or untestable.',
          'From a finding, create a Review finding or add its net to the Verification Itinerary.',
          'Export ZIP contains Markdown (with class table), PDF, and heatmap PNG through ExportGateway; redaction withholds binaries and scrubs identifiers.',
        ],
        realWorldTip: 'Attach the export to the DFT review with thresholds recorded; fixture vendors apply their own probe rules.',
        requiresBoard: true,
        actions: [{ type: 'open-tab', tab: 'drc', label: 'Open Test Coverage Audit' }],
      },
    ],
    quiz: {
      id: 'q-test-coverage',
      prompt: 'A critical clock net is only reachable on a QFN component pad. How does the audit tier it?',
      options: [
        'Dedicated access — any outer pad counts equally',
        'Pad-only marginal access — flagged, because solder-joint probing is unreliable',
        'Untestable — pads never count at all',
      ],
      correctIndex: 1,
      explanation: 'Only dedicated test points and vias count as testable; component-pad probing is reported as marginal pad-only access.',
    },
  },
];

export const REAL_WORLD_EXAMPLES: readonly RealWorldExample[] = [
  {
    id: 'ex-power-rail',
    category: 'Power & SI',
    title: 'Debug a Noisy 3.3 V Power Rail & Return Path',
    scenario: 'A lab prototype shows excess ripple on the regulated output rail under load. You need to verify regulator-to-load copper routing, decoupling placement, and reference-plane continuity.',
    recommendedSampleId: 'altium-ldo-pcb',
    outcome: 'Confirmed continuous return ground beneath the LDO output, pinpointed decoupling loop distance, and copied a share link for the layout engineer.',
    relatedTrackId: 'signals-workspace',
    sampleCommands: ['>xray on', '>net GND #ffd400', '>view bottom'],
    steps: [
      {
        tool: 'Sample Board',
        actionLabel: 'Load LDO-PCB',
        detail: 'Open the real Altium Designer LDO regulator board (.cvg).',
        action: { type: 'load-sample', sampleId: 'altium-ldo-pcb', label: 'Load Altium LDO-PCB' },
      },
      {
        tool: 'Power & Graph',
        actionLabel: 'Open Power & Graph',
        detail: 'Switch to Power sub-tab to map the regulator output tree down to every load pin.',
        action: { type: 'open-tab', tab: 'connectivity', label: 'Open Power & Graph' },
      },
      {
        tool: 'Highlight Nets',
        actionLabel: 'Highlight GND',
        detail: 'Color-code GND in amber and enable X-Ray to inspect the return plane through inner layers.',
        command: '>net GND #ffd400',
        action: { type: 'run-command', command: '>net GND #ffd400', label: 'Highlight GND' },
      },
      {
        tool: 'Impedance & Length',
        actionLabel: 'Open Impedance',
        detail: 'Inspect trace lengths, resistance drop, and any split-plane crossing pins.',
        action: { type: 'open-tab', tab: 'signals', label: 'Open Impedance' },
      },
      {
        tool: 'Measure',
        actionLabel: 'Measure Decoupling Loop',
        detail: 'Press M and measure distance from regulator output pin to the nearest bypass capacitor.',
        action: { type: 'open-tab', tab: 'measure', label: 'Open Measure' },
      },
    ],
  },
  {
    id: 'ex-blind-vias',
    category: 'Stackup & DFM',
    title: 'Inspect Blind & Buried Via Transitions Before Fab',
    scenario: 'A high-density multi-layer design uses staggered blind and buried vias. You want to confirm layer-to-layer connectivity, dielectric build-up, and drill clearances before releasing Gerbers/IPC-2581.',
    recommendedSampleId: 'blind-buried-vias',
    outcome: 'Visually verified via span alignment in 3D exploded + X-Ray view and exported a clean DRC clearance report.',
    relatedTrackId: 'verify-workspace',
    sampleCommands: ['>explode 60%', '>xray on', '>drc'],
    steps: [
      {
        tool: 'Sample Board',
        actionLabel: 'Load Blind & Buried Vias',
        detail: 'Load the multi-layer KiCad blind/buried via sample.',
        action: { type: 'load-sample', sampleId: 'blind-buried-vias', label: 'Load Blind & Buried Vias' },
      },
      {
        tool: 'Stackup',
        actionLabel: 'Inspect 2D Stackup',
        detail: 'Verify dielectric thickness, copper weights, and click inner layers in the SVG to toggle visibility.',
        action: { type: 'open-tab', tab: 'stackup', label: 'Open Stackup' },
      },
      {
        tool: 'Section & Explode',
        actionLabel: 'Explode 60%',
        detail: 'Separate copper planes vertically so every blind, buried, and through-via barrel is unmistakable.',
        command: '>explode 60%',
        action: { type: 'run-command', command: '>explode 60%', label: 'Explode 60%' },
      },
      {
        tool: 'Design Checks',
        actionLabel: 'Run DRC',
        detail: 'Run annular-ring, drill-clearance, and hole-clearance rules and export CSV/JSON.',
        command: '>drc',
        action: { type: 'open-tab', tab: 'drc', label: 'Open Design Checks' },
      },
    ],
  },
  {
    id: 'ex-eco-review',
    category: 'Review & ECO',
    title: 'Run a Customer-Safe Redacted ECO Review & Deck',
    scenario: 'An external CM needs a pre-spin design review package showing open findings, pin locations, and assembly notes — without leaking proprietary part numbers or internal filenames.',
    recommendedSampleId: 'miao',
    outcome: 'Completed checklist sign-off, dropped 3D review pins on critical parts, turned on Global Redaction, and exported a redacted HTML/PPTX/PDF deck.',
    relatedTrackId: 'review-workspace',
    sampleCommands: ['>labels on', '>view iso', '>export png-transparent'],
    steps: [
      {
        tool: 'Sample Board',
        actionLabel: 'Load KiCad Miao PCB',
        detail: 'Load the multi-component assembly sample.',
        action: { type: 'load-sample', sampleId: 'miao', label: 'Load KiCad Miao PCB' },
      },
      {
        tool: 'Parts (BOM)',
        actionLabel: 'Cross-Probe BOM',
        detail: 'Merge your external/Teamcenter BOM to surface PN changes and qty mismatches.',
        action: { type: 'open-tab', tab: 'bom', label: 'Open Parts (BOM)' },
      },
      {
        tool: '3D Pins',
        actionLabel: 'Place Review Pins',
        detail: 'Drop persistent callouts directly onto flagged components and nets.',
        action: { type: 'open-tab', tab: 'annotations', label: 'Open 3D Pins' },
      },
      {
        tool: 'Design Review',
        actionLabel: 'Log Findings',
        detail: 'Record severity, waivers, and approvals in the ECO checklist.',
        action: { type: 'open-tab', tab: 'review', label: 'Open Design Review' },
      },
      {
        tool: 'Slide Deck',
        actionLabel: 'Export Redacted Deck',
        detail: 'Enable Global Redaction in the Export menu, confirm the amber pill appears, then export PPTX/PDF/HTML/Markdown.',
        action: { type: 'open-tab', tab: 'present', label: 'Open Slide Deck' },
      },
    ],
  },
  {
    id: 'ex-blue-wire',
    category: 'Rework & Lab',
    title: 'Plan an IPC-7711/7721 Blue-Wire Mod & Bench Traveler',
    scenario: 'Bring-up found two swapped signals on a populated rev-A board. You need an approved jumper route, cut length with slack, bend-radius compliance, connectivity verification, and printable bench photos.',
    recommendedSampleId: 'miao',
    outcome: 'Planned collision-free A* wire routing with bond points, verified net delta in Connectivity → Changes, and auto-captured labeled traveler PNGs.',
    relatedTrackId: 'rework-info-privacy',
    sampleCommands: ['>view top', '>xray off', '>layers reset'],
    steps: [
      {
        tool: 'Board Mods',
        actionLabel: 'Open Rework Editor',
        detail: 'Create a white-wire mod, pick exact start/end pads in 3D, and add staking/tie-down bond points.',
        action: { type: 'open-tab', tab: 'rework', label: 'Open Board Mods' },
      },
      {
        tool: 'Connectivity',
        actionLabel: 'Verify Changes',
        detail: 'Enable DNP/Jumper Sync and inspect Connectivity → Changes to confirm the intended net connectivity.',
        action: { type: 'open-tab', tab: 'connectivity', label: 'Open Power & Graph' },
      },
      {
        tool: 'Rework Export',
        actionLabel: 'Auto-Capture Traveler',
        detail: 'Generate labeled top/bottom PNGs with the rework overlay composited cleanly, and push compliance notes to Review.',
        action: { type: 'open-tab', tab: 'rework', label: 'Open Rework' },
      },
    ],
  },
  {
    id: 'ex-gltf-vault',
    category: '3D Models',
    title: 'Pair Offline 3D Models & Save a Portable Snapshot (.zip)',
    scenario: 'You need accurate mechanical clearance checks using custom glTF/STEP bodies and want to hand a single fast-loading file to a teammate who should not receive the raw IPC-2581 XML.',
    recommendedSampleId: 'user-models',
    outcome: 'Verified custom 3D body placement, exported Package Verifier CSV, and saved a reusable Snapshot (.zip) without raw source XML.',
    relatedTrackId: 'explore-workspace',
    sampleCommands: ['>procedural on', '>labels on', '>finish enig'],
    steps: [
      {
        tool: 'Sample Board',
        actionLabel: 'Load user-models (glTF)',
        detail: 'Load the sample paired with an offline glTF R0603 component body.',
        action: { type: 'load-sample', sampleId: 'user-models', label: 'Load user-models (glTF)' },
      },
      {
        tool: '3D Models',
        actionLabel: 'Open 3D Models Vault',
        detail: 'Inspect model provenance, attach local STEP/glTF files, add User Accessories, and run Package Verifier exports.',
        action: { type: 'open-tab', tab: 'models', label: 'Open 3D Models' },
      },
      {
        tool: 'Appearance',
        actionLabel: 'Check ENIG Finish',
        detail: 'Set pad finish to ENIG for clean mechanical/review renders.',
        command: '>finish enig',
        action: { type: 'run-command', command: '>finish enig', label: 'Set ENIG Finish' },
      },
      {
        tool: 'Snapshot (.zip)',
        actionLabel: 'Save Snapshot Bundle',
        detail: 'Use Reusable Board Snapshot (.zip) inside 3D Models with "Include raw source XML" left unchecked.',
        action: { type: 'open-tab', tab: 'models', label: 'Go to Snapshot Section' },
      },
    ],
  },
  {
    id: 'ex-import-triage',
    category: 'Import Triage',
    title: 'Triage Vendor IPC-2581 Warnings & Share a Safe Report',
    scenario: 'A vendor CAD export loads with stackup sanitization notices or amber warning counts. You need to confirm whether geometry was repaired cleanly and send a redacted diagnostic bundle back to CAD support.',
    recommendedSampleId: 'minimal-2layer',
    outcome: 'Verified repair confidence in File Repair, located exact XML warning line snippets, and exported a redacted JSON/Markdown diagnostic report.',
    relatedTrackId: 'verify-workspace',
    sampleCommands: ['>layers reset', '>view top'],
    steps: [
      {
        tool: 'Sample Board',
        actionLabel: 'Load minimal-2layer',
        detail: 'Start from a clean baseline board (or drop your vendor IPC-2581 .xml/.cvg).',
        action: { type: 'load-sample', sampleId: 'minimal-2layer', label: 'Load minimal-2layer' },
      },
      {
        tool: 'File Repair',
        actionLabel: 'Open Import Report',
        detail: 'Review repair counts by category, stackup sanitization actions, tolerance tier, and confidence rating.',
        action: { type: 'open-tab', tab: 'conformance', label: 'Open File Repair' },
      },
      {
        tool: 'Warning Debugger',
        actionLabel: 'Open Warnings',
        detail: 'Inspect deduplicated warnings with exact XML source lines, toggle Redact, and export JSON / Markdown / CSV.',
        action: { type: 'open-warnings', label: 'Open Warning Debugger' },
      },
      {
        tool: 'Summary',
        actionLabel: 'Verify Counts',
        detail: 'Confirm layer, pad, trace, hole, arc, and step counts match the CAD tool report.',
        action: { type: 'open-tab', tab: 'stats', label: 'Open Summary' },
      },
    ],
  },
  {
    id: 'ex-verification-itinerary',
    category: 'Rework & Lab',
    title: 'Prove a Blue-Wire Route Stop by Stop',
    scenario: 'A signal must travel U20.2 → U21.3 → U20.2 → U21.4 after a jumper and lifted lead. One path query cannot prove the sequence or the severed original leg.',
    recommendedSampleId: 'miao',
    outcome: 'Every leg passed or failed explicitly, unverified mods were listed, and the checklist packet was exported for bench sign-off.',
    relatedTrackId: 'advanced-verification',
    sampleCommands: ['>view top', '>xray on', '>layers reset'],
    steps: [
      { tool: 'Rework', actionLabel: 'Plan Mods', detail: 'Create the jumper/lifted-lead mods and enable DNP/Jumper Sync.', action: { type: 'open-tab', tab: 'rework', label: 'Open Board Mods' } },
      { tool: 'Changes', actionLabel: 'Inspect Delta', detail: 'Confirm severed and bridged rows match intent; investigate unexpected bridges first.', action: { type: 'open-tab', tab: 'connectivity', label: 'Open Changes' } },
      { tool: 'Verify', actionLabel: 'Build Itinerary', detail: 'Add ordered stops, set connected/severed expectations, and step through numbered 3D badges.', action: { type: 'open-tab', tab: 'connectivity', label: 'Open Verify' } },
      { tool: 'Export', actionLabel: 'Sign Off', detail: 'Save scenario JSON and export the checklist packet after the final edit.', action: { type: 'open-tab', tab: 'connectivity', label: 'Open Verify Export' } },
    ],
  },
  {
    id: 'ex-accessory-enclosure',
    category: '3D Models',
    title: 'Fit a Shield and Standoffs Under an Enclosure Lid',
    scenario: 'Imported STEP hardware looks plausible in CAD, but the assembled stack may collide with tall parts, span a cutout, or exceed the enclosure ceiling.',
    recommendedSampleId: 'user-models',
    outcome: 'Hardware was seated, snapped, grouped, collision-checked, height-checked, and captured in a portable snapshot.',
    relatedTrackId: 'accessories-enclosure',
    sampleCommands: ['>view iso', '>labels on', '>finish enig'],
    steps: [
      { tool: '3D Models', actionLabel: 'Import Hardware', detail: 'Upload STEP accessories and anchor them to the mating connector or mounting holes.', action: { type: 'open-tab', tab: 'models', label: 'Open 3D Models' } },
      { tool: 'Seat / Snap', actionLabel: 'Seat on Surface', detail: 'Seat bottoms on board/anchor tops, flip Z if needed, then snap exact XY.', action: { type: 'open-tab', tab: 'models', label: 'Open Accessories' } },
      { tool: 'Fit', actionLabel: 'Check Envelope', detail: 'Review component/accessory/edge/cutout clearance and max-Z stack height.', action: { type: 'open-tab', tab: 'models', label: 'Open Accessory Fit' } },
      { tool: 'Snapshot', actionLabel: 'Package Review', detail: 'Save a snapshot ZIP without raw source XML unless explicitly required.', action: { type: 'open-tab', tab: 'models', label: 'Open Snapshot Tools' } },
    ],
  },
  {
    id: 'ex-drc-waiver-triage',
    category: 'Stackup & DFM',
    title: 'Triage DRC Findings Without Waiving Real Defects',
    scenario: 'A dense board produces thousands of warnings. The team needs stored findings, rule timings, repeat-run caching, and defensible waivers.',
    recommendedSampleId: 'blind-buried-vias',
    outcome: 'Real clearance/annular-ring defects stayed open, approved exceptions carried waiver reasons, and the report exported cleanly.',
    relatedTrackId: 'verify-workspace',
    sampleCommands: ['>drc', '>xray on', '>explode 40%'],
    steps: [
      { tool: 'Design Checks', actionLabel: 'Run DRC', detail: 'Run the worker checks and read per-rule/index/shared timings before blaming one rule.', command: '>drc', action: { type: 'open-tab', tab: 'drc', label: 'Open Design Checks' } },
      { tool: '3D Focus', actionLabel: 'Inspect Findings', detail: 'Click findings to focus geometry; cancel long runs without leaving a stale report.', action: { type: 'open-tab', tab: 'drc', label: 'Inspect DRC' } },
      { tool: 'Waivers', actionLabel: 'Waive Deliberately', detail: 'Waive only approved exceptions with a reason tied to the board revision.', action: { type: 'open-tab', tab: 'drc', label: 'Open DRC Waivers' } },
      { tool: 'Export', actionLabel: 'Export Report', detail: 'Export CSV/JSON after redaction review for external fab discussion.', action: { type: 'open-tab', tab: 'drc', label: 'Open DRC Export' } },
    ],
  },
  {
    id: 'ex-recovery-privacy',
    category: 'Import Triage',
    title: 'Recover From GPU Loss and Audit Local Data',
    scenario: 'A driver reset blanks the viewport during review, and IT asks exactly what board data remains in the browser afterward.',
    recommendedSampleId: 'minimal-2layer',
    outcome: 'The view restored with camera/layers/selection/hide state, and local storage was inventoried or cleared without touching shared suite keys.',
    relatedTrackId: 'rework-info-privacy',
    sampleCommands: ['>view iso', '>layers reset'],
    steps: [
      { tool: 'GPU Recovery', actionLabel: 'Restore View', detail: 'Use the Restore view toast; WebGPU device loss and WebGL context loss rebuild through backend-aware paths.', action: { type: 'open-tab', tab: 'performance', label: 'Open Performance' } },
      { tool: 'Performance', actionLabel: 'Check Telemetry', detail: 'Confirm FPS/GPU state and compare ?backend=webgl only when diagnosing a driver-specific issue.', action: { type: 'open-tab', tab: 'performance', label: 'Open Performance' } },
      { tool: 'About', actionLabel: 'Audit Privacy', detail: 'Review Data & Privacy counts, KiCad lookup disclosure, and scoped clear-all behavior.', action: { type: 'open-about', label: 'Open About & Privacy' } },
    ],
  },

];

export interface FeatureReferenceCatalog {
  workspaces: typeof WORKSPACES;
  samples: readonly BundledSample[];
  superCommands: readonly SuperQuerySuggestion[];
  shortcuts: readonly KeyboardShortcutEntry[];
  glossary: readonly GlossaryEntry[];
}

export const FEATURE_REFERENCE: FeatureReferenceCatalog = {
  workspaces: WORKSPACES,
  samples: BUNDLED_SAMPLES,
  superCommands: SUPER_QUERY_TEMPLATES,
  shortcuts: KEYBOARD_SHORTCUTS,
  glossary: GLOSSARY_ENTRIES,
};

export function findSampleById(id: string): BundledSample | undefined {
  return BUNDLED_SAMPLES.find((s) => s.id === id);
}
