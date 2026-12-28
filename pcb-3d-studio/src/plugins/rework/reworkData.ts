import { escapeCsvCell } from '../../utils/activeBomHandoff';
import { readBoardStorageJson, writeBoardStorageJson } from '../../utils/boardStorage';

/**
 * Board Modification & Rework Engine (White Wiring / Deadbugging).
 *
 * Pure TypeScript, zero DOM dependencies.
 * References: IPC-7711/7721 (Procedures 2.1.1 / 2.2.1 Jumper Wires),
 * IPC-A-610 Class 3, NASA-STD-8739.4 (Workmanship for Cables/Harnesses),
 * and MIL-DTL-22759 aerospace wire specifications.
 */

export type ReworkKind = 'white-wire' | 'deadbug' | 'wire-and-deadbug' | 'remove-component';
export type ReworkRouteStyle = 'orthogonal' | 'manhattan' | 'direct';
export type ReworkSide = 'TOP' | 'BOT';
export type ReworkMountMethod = 'inline-sleeve' | 'deadbug' | 'manhattan' | 'piggyback';
export type ReworkPassiveCategory = 'resistor' | 'capacitor' | 'inductor' | 'ferrite' | 'diode' | 'fuse' | 'ic';
export type ReworkTerminationMode =
  | 'pad-with-lead'
  | 'pad-lead-lifted'
  | 'lifted-lead'
  | 'lifted-lead-and-pad';

export const TERMINATION_MODES: ReadonlyArray<{
  id: ReworkTerminationMode;
  label: string;
  shortLabel: string;
  ipcRef: string;
  description: string;
}> = [
  {
    id: 'pad-with-lead',
    label: '1. Solder to termination on pad',
    shortLabel: 'On pad',
    ipcRef: 'IPC-7711/7721 2.2.1',
    description: 'Standard lap/wrap solder joint directly to the component termination seated on its PCB pad.',
  },
  {
    id: 'pad-lead-lifted',
    label: '2. Lift lead → solder wire to pad',
    shortLabel: 'Pad (lead lifted)',
    ipcRef: 'IPC-7711/7721 2.2.1',
    description: 'Lift the component lead off the pad (isolate tip) and solder the white wire directly to the vacated pad.',
  },
  {
    id: 'lifted-lead',
    label: '3a. Lift lead → solder wire to lead',
    shortLabel: 'Lifted lead',
    ipcRef: 'IPC-7711/7721 2.2.1',
    description: 'Lift the lead off the pad, solder the wire to the lifted lead, and insulate the joint with heat-shrink/PTFE sleeve.',
  },
  {
    id: 'lifted-lead-and-pad',
    label: '3b. Lift lead → wire to lead + bridge pad',
    shortLabel: 'Lead + pad bridge',
    ipcRef: 'IPC-7711/7721 2.2.1',
    description: 'Lift the lead, solder wire to the lifted lead with heat-shrink sleeve, and optionally solder/bridge to the pad underneath.',
  },
];

export interface AerospaceWireSpec {
  id: string;
  awg: number;
  label: string;
  spec: string;
  insulation: string;
  conductorOdMm: number;
  insulationOdMm: number;
  ampacityA: number;
  voltageRatingV: number;
  resistanceOhmPerM: number;
  /** Minimum bend radius multiplier against insulation OD (IPC-7711/7721 / NASA-STD-8739.4). */
  minBendRadiusFactor: number;
  /** Recommended max adhesive staking interval in mm (Class 3 aerospace = 25 mm / ~1 in). */
  maxBondSpacingMm: number;
  tempRatingC: number;
  notes: string;
}

/** Common aerospace / hi-rel jumper & rework wire specifications. */
export const AEROSPACE_WIRES: readonly AerospaceWireSpec[] = [
  {
    id: 'm22759-32-30',
    awg: 30,
    label: 'AWG 30 — M22759/32-30 (ETFE)',
    spec: 'M22759/32-30',
    insulation: 'Cross-linked ETFE (Tefzel)',
    conductorOdMm: 0.255,
    insulationOdMm: 0.56,
    ampacityA: 1.4,
    voltageRatingV: 600,
    resistanceOhmPerM: 0.361,
    minBendRadiusFactor: 4,
    maxBondSpacingMm: 25,
    tempRatingC: 150,
    notes: 'Most common hi-rel PCB rework / white-wire gauge. Low profile, abrasion resistant.',
  },
  {
    id: 'ul1423-30',
    awg: 30,
    label: 'AWG 30 — Kynar / PVDF (UL1423)',
    spec: 'UL1423 (PVDF)',
    insulation: 'PVDF (Kynar)',
    conductorOdMm: 0.255,
    insulationOdMm: 0.50,
    ampacityA: 0.86,
    voltageRatingV: 300,
    resistanceOhmPerM: 0.339,
    minBendRadiusFactor: 4,
    maxBondSpacingMm: 25,
    tempRatingC: 105,
    notes: 'Solid silver-plated copper wire-wrap standard; lower temp rating than ETFE/PTFE.',
  },
  {
    id: 'm22759-11-32',
    awg: 32,
    label: 'AWG 32 — M22759/11-32 (PTFE)',
    spec: 'M22759/11-32',
    insulation: 'PTFE (Teflon)',
    conductorOdMm: 0.203,
    insulationOdMm: 0.58,
    ampacityA: 0.9,
    voltageRatingV: 600,
    resistanceOhmPerM: 0.538,
    minBendRadiusFactor: 4,
    maxBondSpacingMm: 25,
    tempRatingC: 200,
    notes: 'Ultra-fine pitch IC pins & high-temperature zones; PTFE requires care to avoid cold-flow.',
  },
  {
    id: 'm22759-32-28',
    awg: 28,
    label: 'AWG 28 — M22759/32-28 (ETFE)',
    spec: 'M22759/32-28',
    insulation: 'Cross-linked ETFE (Tefzel)',
    conductorOdMm: 0.321,
    insulationOdMm: 0.69,
    ampacityA: 2.0,
    voltageRatingV: 600,
    resistanceOhmPerM: 0.228,
    minBendRadiusFactor: 4,
    maxBondSpacingMm: 25,
    tempRatingC: 150,
    notes: 'Great balance of solderability, mechanical strength, and fine-pitch clearance.',
  },
  {
    id: 'm22759-32-26',
    awg: 26,
    label: 'AWG 26 — M22759/32-26 (ETFE)',
    spec: 'M22759/32-26',
    insulation: 'Cross-linked ETFE (Tefzel)',
    conductorOdMm: 0.405,
    insulationOdMm: 0.81,
    ampacityA: 3.1,
    voltageRatingV: 600,
    resistanceOhmPerM: 0.143,
    minBendRadiusFactor: 4,
    maxBondSpacingMm: 25,
    tempRatingC: 150,
    notes: 'General-purpose aerospace digital/analog bus & low-current rail jumper.',
  },
  {
    id: 'm22759-32-24',
    awg: 24,
    label: 'AWG 24 — M22759/32-24 (ETFE)',
    spec: 'M22759/32-24',
    insulation: 'Cross-linked ETFE (Tefzel)',
    conductorOdMm: 0.511,
    insulationOdMm: 0.99,
    ampacityA: 4.5,
    voltageRatingV: 600,
    resistanceOhmPerM: 0.090,
    minBendRadiusFactor: 4,
    maxBondSpacingMm: 25,
    tempRatingC: 150,
    notes: 'Power supply sense/feed jumpers and moderate-current discrete mods.',
  },
  {
    id: 'm22759-34-22',
    awg: 22,
    label: 'AWG 22 — M22759/34-22 (ETFE)',
    spec: 'M22759/34-22',
    insulation: 'Normal-wall ETFE',
    conductorOdMm: 0.644,
    insulationOdMm: 1.27,
    ampacityA: 6.5,
    voltageRatingV: 600,
    resistanceOhmPerM: 0.056,
    minBendRadiusFactor: 5,
    maxBondSpacingMm: 25,
    tempRatingC: 150,
    notes: 'Normal-wall abrasion protection for power rails; verify pad pull strength.',
  },
  {
    id: 'm22759-43-20',
    awg: 20,
    label: 'AWG 20 — M22759/43-20 (ETFE)',
    spec: 'M22759/43-20',
    insulation: 'Cross-linked ETFE (200°C)',
    conductorOdMm: 0.812,
    insulationOdMm: 1.47,
    ampacityA: 9.0,
    voltageRatingV: 600,
    resistanceOhmPerM: 0.036,
    minBendRadiusFactor: 5,
    maxBondSpacingMm: 25,
    tempRatingC: 200,
    notes: 'High-current rail rework; strain relief & mechanical anchor mandatory.',
  },
  {
    id: 'm22759-11-18',
    awg: 18,
    label: 'AWG 18 — M22759/11-18 (PTFE)',
    spec: 'M22759/11-18',
    insulation: 'PTFE (Teflon)',
    conductorOdMm: 1.024,
    insulationOdMm: 1.80,
    ampacityA: 12.5,
    voltageRatingV: 600,
    resistanceOhmPerM: 0.023,
    minBendRadiusFactor: 6,
    maxBondSpacingMm: 25,
    tempRatingC: 200,
    notes: 'Heavy power bus jumper; only land on reinforced pads, turrets, or busbars.',
  },
  {
    id: 'm22759-11-16',
    awg: 16,
    label: 'AWG 16 — M22759/11-16 (PTFE)',
    spec: 'M22759/11-16',
    insulation: 'PTFE (Teflon)',
    conductorOdMm: 1.291,
    insulationOdMm: 2.08,
    ampacityA: 16.0,
    voltageRatingV: 600,
    resistanceOhmPerM: 0.015,
    minBendRadiusFactor: 6,
    maxBondSpacingMm: 25,
    tempRatingC: 200,
    notes: 'Primary power jumper; avoid direct landing on small SMT pads to prevent delamination.',
  },
];

export const COMMON_PASSIVE_VALUES: Record<ReworkPassiveCategory, readonly string[]> = {
  resistor: [
    '0 Ω (jumper)', '10 Ω', '22 Ω', '33 Ω', '49.9 Ω', '100 Ω', '220 Ω', '330 Ω',
    '470 Ω', '1 kΩ', '2.2 kΩ', '4.7 kΩ', '10 kΩ', '47 kΩ', '100 kΩ', '1 MΩ',
  ],
  capacitor: ['10 pF', '47 pF', '100 pF', '1 nF', '10 nF', '100 nF (0.1 µF)', '1 µF', '10 µF', '47 µF'],
  inductor: ['100 nH', '470 nH', '1 µH', '2.2 µH', '4.7 µH', '10 µH', '22 µH', '100 µH'],
  ferrite: ['60 Ω@100MHz', '120 Ω@100MHz', '300 Ω@100MHz', '600 Ω@100MHz', '1 kΩ@100MHz'],
  diode: ['1N4148 / switching', 'Schottky (low Vf)', 'TVS clamp', 'Zener 3.3V', 'Zener 5.1V'],
  fuse: ['0.25 A', '0.5 A', '1.0 A', '2.0 A', '3.15 A', '5.0 A'],
  ic: ['Logic gate (1G)', 'Op-amp (SOIC-8)', 'LDO regulator', 'Supervisor / Reset', 'Custom IC'],
};

export const REWORK_PACKAGES = [
  '0402', '0603', '0805', '1206', 'MELF', 'Axial TH', 'SOD-323', 'SOT-23', 'SOIC-8', 'Custom',
] as const;

export const ADHESIVE_SPECS = [
  { id: 'ec2216', label: 'Epoxy EC-2216 / EA9396 (Class 3 flight)', cure: '24h @ 25°C (or heat cure)' },
  { id: 'rtv3145', label: 'Silicone RTV DC 3145 (MIL-A-46146)', cure: '24–72h moisture cure' },
  { id: 'uralane', label: 'Polyurethane staking (Uralane 5750)', cure: '24h + post-cure' },
  { id: 'ca-stake', label: 'Cyanoacrylate tack + Epoxy stake (IPC-7711)', cure: 'Tack instant, stake 24h' },
  { id: 'kapton', label: 'Kapton / polyimide tape (lab/prototype only)', cure: 'Temporary — NOT for flight' },
] as const;

export const WIRE_COLORS = [
  { id: 'white', label: 'White (aerospace standard)', hex: '#f8fafc' },
  { id: 'yellow', label: 'Yellow', hex: '#facc15' },
  { id: 'orange', label: 'Orange', hex: '#fb923c' },
  { id: 'cyan', label: 'Blue / Cyan', hex: '#38bdf8' },
  { id: 'red', label: 'Red (power)', hex: '#f87171' },
  { id: 'green', label: 'Green', hex: '#4ade80' },
  { id: 'black', label: 'Black (return)', hex: '#475569' },
] as const;

export const IPC_REWORK_GUIDELINES: ReadonlyArray<{
  standard: string;
  topic: string;
  requirement: string;
}> = [
  {
    standard: 'IPC-7711/7721 2.2.1',
    topic: 'Minimum Bend Radius',
    requirement: 'Route jumper wires with smooth radii ≥ 3–6× insulation OD (4× typical for AWG 24–30 ETFE/PTFE). Never crease or form sharp < 90° bends.',
  },
  {
    standard: 'IPC-7711/7721 2.1.1',
    topic: 'Adhesive Bonding / Staking',
    requirement: 'Bond wires at intervals ≤ 25 mm (1 in) for Class 3 aerospace, at every direction change, and within ~6 mm of each solder termination for strain relief.',
  },
  {
    standard: 'IPC-A-610 Class 3',
    topic: 'Conductor Routing Clearance',
    requirement: 'Keep wires flat against the board surface (never bridging high-temp parts or sharp heatsink edges). Route clear of mounting holes, test points, and PCB edges.',
  },
  {
    standard: 'NASA-STD-8739.4',
    topic: 'Deadbug / Inverted Part Mounting',
    requirement: 'Bond deadbugged IC/passive bodies securely to clean laminate/mask with qualified epoxy or RTV (non-corrosive). Verify no floating unsupported body.',
  },
  {
    standard: 'IPC-7711/7721 2.2.1',
    topic: 'Inline Series Components',
    requirement: 'Encapsulate inline resistors/diodes and exposed leads in clear or PTFE/Kynar heat-shrink sleeving and stake the body so vibration cannot fatigue the joint.',
  },
  {
    standard: 'NASA-STD-8739.4',
    topic: 'Ampacity Derating',
    requirement: 'Derate wire continuous current to ≤ 80% of rated ampacity (more in vacuum/bundled harness) and verify voltage drop across the routed length.',
  },
  {
    standard: 'IPC-7711/7721 2.4.1',
    topic: 'Cut Trace & Conformal Coat',
    requirement: 'Document cut-trace gap (≥ 0.5 mm recommended) with electrical isolation check. Remove conformal coat locally prior to soldering and re-coat after inspection.',
  },
];

export interface ReworkPoint2D {
  xMm: number;
  yMm: number;
}

export interface ReworkWireSelection {
  useCustom: boolean;
  specId: string;
  customAwg: string;
  customOdMm: number;
  customAmpacityA: number;
  customVoltageV: number;
  customResistanceOhmPerM: number;
  customInsulation: string;
}

export interface ReworkComponent {
  id: string;
  refDes: string;
  category: ReworkPassiveCategory;
  value: string;
  partNumber: string;
  pkg: string;
  mountMethod: ReworkMountMethod;
  sleeved: boolean;
  notes: string;
}

export type ReworkBondKind = 'staking' | 'strain-relief' | 'tie-down';

export interface ReworkBondPoint {
  xMm: number;
  yMm: number;
  kind: ReworkBondKind;
  /**
   * Arc length from A along the wire polyline (mm). Durable stake identity:
   * bend edits reproject x/y at this distance. Optional for legacy/imported
   * points, which migrate (nearest-segment projection) on first bend edit.
   */
  tMm?: number;
}

export interface ReworkMod {
  id: string;
  label: string;
  kind: ReworkKind;
  side: ReworkSide;
  visible: boolean;
  fromTarget: string;
  fromPt: ReworkPoint2D;
  /** False when fromTarget was typed/picked but not matched to board geometry. Undefined = legacy/imported mod. */
  fromTargetResolved?: boolean;
  fromNetName?: string | null;
  toTarget: string;
  toPt: ReworkPoint2D;
  /** False when toTarget was typed/picked but not matched to board geometry. Undefined = legacy/imported mod. */
  toTargetResolved?: boolean;
  toNetName?: string | null;
  routeStyle: ReworkRouteStyle;
  waypoints: ReworkPoint2D[];
  wireColorHex: string;
  wire: ReworkWireSelection;
  adhesiveId: string;
  slackPct: number;
  expectedCurrentA: number;
  expectedVoltageV: number;
  cutTraceRequired: boolean;
  /** Optional board XY coordinate (mm) for the exact trace-cut / isolation location. */
  cutPt?: ReworkPoint2D;
  /** Optional user-placed adhesive staking/tie-down bond points overriding auto-spacing. */
  customBondPoints?: ReworkBondPoint[];
  status?: 'proposed' | 'approved' | 'installed' | 'inspected' | 'signed-off';
  liftHeightMm?: number;
  fromTerminationMode?: ReworkTerminationMode;
  toTerminationMode?: ReworkTerminationMode;
  fromHeatshrink?: boolean;
  toHeatshrink?: boolean;
  /** Operator-readable circuit reference + pin label (e.g. "U12.14", "R593.1"). */
  fromDisplayLabel?: string;
  toDisplayLabel?: string;
  /** Manual override for termination exit axis ('auto' follows component lead normal). */
  fromExitDir?: ReworkExitDir;
  toExitDir?: ReworkExitDir;
  /** Optional target board side for through-board jumpers (defaults to `side`). */
  toSide?: ReworkSide;
  /** Board XY coordinate (mm) where a TOP↔BOT jumper passes through a hole/via. */
  transitionViaPt?: ReworkPoint2D;
  components: ReworkComponent[];
  notes: string;
  createdAt: string;
}

export type ReworkExitDir = 'auto' | '+X' | '-X' | '+Y' | '-Y';

/** Returns true for 2-terminal chip passives (e.g. C216, R544, 0402/0603/0805/1206/tantalum). */
export function isChipPassivePackage(pkgName?: string | null, refDesOrLabel?: string | null): boolean {
  const pkg = (pkgName ?? '').toUpperCase();
  const ref = (refDesOrLabel ?? '').replace(/^(pin|comp|via|hole)\//i, '').split('.')[0].trim().toUpperCase();
  if (/^(01005|0201|0402|0603|0805|1206|1210|1812|2010|2512)\b|\b(0201|0402|0603|0805|1206|1210|CHIP|TANT|SMD_CAP|SMD_RES)\b/.test(pkg)) {
    return true;
  }
  if (/^(C|R|L|FB|D|F|CR)\d+$/.test(ref) && !/SOIC|TSSOP|QFP|TQFP|QFN|BGA|LGA|DIP|SIP|PLCC|SOT|CON|HDR|J\d/.test(pkg)) {
    return true;
  }
  return false;
}

export interface ResolvedWireSpec {
  label: string;
  spec: string;
  insulation: string;
  conductorOdMm: number;
  odMm: number;
  ampacityA: number;
  voltageRatingV: number;
  resistanceOhmPerM: number;
  minBendRadiusMm: number;
  maxBondSpacingMm: number;
}

export function resolveWireSpec(sel: ReworkWireSelection): ResolvedWireSpec {
  if (!sel.useCustom) {
    const found = AEROSPACE_WIRES.find((w) => w.id === sel.specId) ?? AEROSPACE_WIRES[0];
    return {
      label: found.label,
      spec: found.spec,
      insulation: found.insulation,
      conductorOdMm: found.conductorOdMm,
      odMm: found.insulationOdMm,
      ampacityA: found.ampacityA,
      voltageRatingV: found.voltageRatingV,
      resistanceOhmPerM: found.resistanceOhmPerM,
      minBendRadiusMm: found.insulationOdMm * found.minBendRadiusFactor,
      maxBondSpacingMm: found.maxBondSpacingMm,
    };
  }
  const od = Math.max(0.1, Number.isFinite(sel.customOdMm) ? sel.customOdMm : 0.6);
  return {
    label: `Custom ${sel.customAwg || 'wire'}`,
    spec: sel.customAwg || 'Custom',
    insulation: sel.customInsulation || 'Custom',
    conductorOdMm: Math.max(0.08, od * 0.48),
    odMm: od,
    ampacityA: Math.max(0.05, Number.isFinite(sel.customAmpacityA) ? sel.customAmpacityA : 1.0),
    voltageRatingV: Math.max(1, Number.isFinite(sel.customVoltageV) ? sel.customVoltageV : 300),
    resistanceOhmPerM: Math.max(0, Number.isFinite(sel.customResistanceOhmPerM) ? sel.customResistanceOhmPerM : 0.3),
    minBendRadiusMm: od * 4,
    maxBondSpacingMm: 25,
  };
}

export interface ReworkRouteMetrics {
  points: ReworkPoint2D[];
  lengthMm: number;
  totalWithSlackMm: number;
  bendAnglesDeg: number[];
  minBendAngleDeg: number | null;
  bondPoints: ReworkPoint2D[];
  midpoint: ReworkPoint2D;
  maxSegmentMm: number;
  /** Index of the through-board transition via inside `points`, if any. */
  viaIndex: number | null;
  /** Board side for each segment `points[i] -> points[i + 1]`. */
  segmentSides: ReworkSide[];
}

/**
 * Generates routed 2D path points, turn angles, total length (with vertical
 * termination allowance + slack), and IPC-recommended adhesive bond locations.
 */
export function buildReworkRoute(mod: ReworkMod): ReworkRouteMetrics {
  const start = mod.fromPt;
  const end = mod.toPt;
  const pts: ReworkPoint2D[] = [start];

  const isThroughBoard = Boolean(mod.toSide && mod.toSide !== mod.side && mod.transitionViaPt);
  let viaIndex: number | null = null;
  if (mod.waypoints.length > 0) {
    pts.push(...mod.waypoints);
  } else if (isThroughBoard && mod.transitionViaPt) {
    viaIndex = 1;
    pts.push({ xMm: mod.transitionViaPt.xMm, yMm: mod.transitionViaPt.yMm });
  } else if (mod.routeStyle === 'manhattan') {
    if (Math.abs(end.xMm - start.xMm) > 0.2 && Math.abs(end.yMm - start.yMm) > 0.2) {
      pts.push({ xMm: end.xMm, yMm: start.yMm });
    }
  } else if (mod.routeStyle === 'orthogonal') {
    const midX = (start.xMm + end.xMm) / 2;
    if (Math.abs(end.xMm - start.xMm) > 0.4 && Math.abs(end.yMm - start.yMm) > 0.4) {
      pts.push({ xMm: midX, yMm: start.yMm });
      pts.push({ xMm: midX, yMm: end.yMm });
    }
  }
  pts.push(end);

  if (isThroughBoard && mod.transitionViaPt && viaIndex === null) {
    const vp = mod.transitionViaPt;
    const existingIdx = pts.findIndex((p, idx) => idx > 0 && idx < pts.length - 1 && Math.hypot(p.xMm - vp.xMm, p.yMm - vp.yMm) < 0.05);
    if (existingIdx >= 0) {
      viaIndex = existingIdx;
    } else {
      // Insert via on the segment that minimizes extra detour length.
      let bestIdx = 1;
      let bestDelta = Infinity;
      for (let i = 0; i < pts.length - 1; i++) {
        const dPrev = Math.hypot(vp.xMm - pts[i].xMm, vp.yMm - pts[i].yMm);
        const dNext = Math.hypot(pts[i + 1].xMm - vp.xMm, pts[i + 1].yMm - vp.yMm);
        const dBase = Math.hypot(pts[i + 1].xMm - pts[i].xMm, pts[i + 1].yMm - pts[i].yMm);
        const delta = dPrev + dNext - dBase;
        if (delta < bestDelta) {
          bestDelta = delta;
          bestIdx = i + 1;
        }
      }
      pts.splice(bestIdx, 0, { xMm: vp.xMm, yMm: vp.yMm });
      viaIndex = bestIdx;
    }
  }

  const fromSide: ReworkSide = mod.side === 'BOT' ? 'BOT' : 'TOP';
  const toSide: ReworkSide = (mod.toSide ?? mod.side) === 'BOT' ? 'BOT' : 'TOP';
  const segmentSides: ReworkSide[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    segmentSides.push(viaIndex !== null && i >= viaIndex ? toSide : fromSide);
  }

  let lengthMm = 0;
  let maxSegmentMm = 0;
  const segLens: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const d = Math.hypot(pts[i + 1].xMm - pts[i].xMm, pts[i + 1].yMm - pts[i].yMm);
    segLens.push(d);
    lengthMm += d;
    if (d > maxSegmentMm) maxSegmentMm = d;
  }

  // Interior corner bend angles (180° = straight, 90° = right angle, <90° = sharp!)
  const bendAnglesDeg: number[] = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const ax = pts[i - 1].xMm - pts[i].xMm;
    const ay = pts[i - 1].yMm - pts[i].yMm;
    const bx = pts[i + 1].xMm - pts[i].xMm;
    const by = pts[i + 1].yMm - pts[i].yMm;
    const magA = Math.hypot(ax, ay);
    const magB = Math.hypot(bx, by);
    if (magA < 1e-4 || magB < 1e-4) continue;
    const cos = Math.max(-1, Math.min(1, (ax * bx + ay * by) / (magA * magB)));
    bendAnglesDeg.push((Math.acos(cos) * 180) / Math.PI);
  }
  const minBendAngleDeg = bendAnglesDeg.length > 0 ? Math.min(...bendAnglesDeg) : null;

  // Recommended adhesive staking points: every <= maxBondSpacingMm along the wire
  const wire = resolveWireSpec(mod.wire);
  const bondSpacing = Math.max(8, wire.maxBondSpacingMm);
  const bondPoints: ReworkPoint2D[] = [];
  if (mod.customBondPoints && mod.customBondPoints.length > 0) {
    for (const bp of mod.customBondPoints) bondPoints.push({ xMm: bp.xMm, yMm: bp.yMm });
  } else {
    let accum = 0;
    let nextBondDist = Math.min(6, lengthMm * 0.25);
    for (let i = 0; i < pts.length - 1; i++) {
      const d = segLens[i];
      if (d < 1e-4) continue;
      while (nextBondDist <= accum + d && lengthMm > 4) {
        const t = (nextBondDist - accum) / d;
        if (t >= 0 && t <= 1) {
          bondPoints.push({
            xMm: pts[i].xMm + (pts[i + 1].xMm - pts[i].xMm) * t,
            yMm: pts[i].yMm + (pts[i + 1].yMm - pts[i].yMm) * t,
          });
        }
        nextBondDist += bondSpacing;
      }
      accum += d;
    }
  }

  // Midpoint along arc length (where deadbug/series component sits)
  const targetHalf = lengthMm / 2;
  let walked = 0;
  let midpoint: ReworkPoint2D = {
    xMm: (start.xMm + end.xMm) / 2,
    yMm: (start.yMm + end.yMm) / 2,
  };
  for (let i = 0; i < pts.length - 1; i++) {
    const d = segLens[i];
    if (walked + d >= targetHalf && d > 1e-4) {
      const t = (targetHalf - walked) / d;
      midpoint = {
        xMm: pts[i].xMm + (pts[i + 1].xMm - pts[i].xMm) * t,
        yMm: pts[i].yMm + (pts[i + 1].yMm - pts[i].yMm) * t,
      };
      break;
    }
    walked += d;
  }

  const slackFactor = 1 + Math.max(0, Math.min(50, mod.slackPct)) / 100;
  const terminationAllowanceMm = mod.kind === 'deadbug' ? 0 : 4.0;
  const totalWithSlackMm = (lengthMm + terminationAllowanceMm) * slackFactor;

  return {
    points: pts,
    lengthMm,
    totalWithSlackMm,
    bendAnglesDeg,
    minBendAngleDeg,
    bondPoints,
    midpoint,
    maxSegmentMm,
    viaIndex,
    segmentSides,
  };
}

/**
 * Generates the single canonical filleted centerline polyline (in board mm)
 * shared by the 2D Manual Router, 3D Three.js renderer, obstacle checks, and
 * wire-to-wire crossing detection so 2D and 3D match 1-to-1.
 * Never drops user-placed waypoints.
 */
export function buildReworkFilletedCenterline(
  points: readonly ReworkPoint2D[],
  radiusMm: number,
  arcSegs = 8,
): ReworkPoint2D[] {
  if (points.length < 3 || radiusMm <= 0.05) return points.map((p) => ({ xMm: p.xMm, yMm: p.yMm }));
  const out: ReworkPoint2D[] = [{ xMm: points[0].xMm, yMm: points[0].yMm }];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];
    const v1x = prev.xMm - curr.xMm;
    const v1y = prev.yMm - curr.yMm;
    const v2x = next.xMm - curr.xMm;
    const v2y = next.yMm - curr.yMm;
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);
    if (len1 < 0.05 || len2 < 0.05) {
      out.push({ xMm: curr.xMm, yMm: curr.yMm });
      continue;
    }
    const r = Math.min(radiusMm, len1 * 0.45, len2 * 0.45);
    const sx = curr.xMm + (v1x / len1) * r;
    const sy = curr.yMm + (v1y / len1) * r;
    const ex = curr.xMm + (v2x / len2) * r;
    const ey = curr.yMm + (v2y / len2) * r;
    for (let s = 0; s <= arcSegs; s++) {
      const t = s / arcSegs;
      const omt = 1 - t;
      out.push({
        xMm: omt * omt * sx + 2 * omt * t * curr.xMm + t * t * ex,
        yMm: omt * omt * sy + 2 * omt * t * curr.yMm + t * t * ey,
      });
    }
  }
  const last = points[points.length - 1];
  out.push({ xMm: last.xMm, yMm: last.yMm });
  return out;
}

export interface ReworkCheckItem {
  id: string;
  severity: 'pass' | 'warn' | 'fail';
  standard: string;
  title: string;
  detail: string;
}

export interface ReworkParasitics {
  /** Estimated series inductance (~0.95 nH/mm over return plane). */
  inductanceNh: number;
  /** Estimated parasitic capacitance to plane (~0.04 pF/mm). */
  capacitancePf: number;
  /** Rough lumped rise-time / propagation impact (ps). */
  propDelayPs: number;
  /** Approximate -3 dB / ringing concern frequency (MHz) assuming 50 Ω load. */
  maxSafeFreqMhz: number;
}

export interface ReworkComplianceResult {
  status: 'pass' | 'warn' | 'fail';
  checks: ReworkCheckItem[];
  wireResistanceOhm: number;
  voltageDropMv: number;
  deratedAmpacityA: number;
  minEffectiveBendRadiusMm: number | null;
  parasitics: ReworkParasitics;
  route: ReworkRouteMetrics;
  wire: ResolvedWireSpec;
}

/** Computes real achievable fillet radius (mm) at each interior corner. */
export function computeEffectiveBendRadii(points: readonly ReworkPoint2D[], targetRadiusMm: number): number[] {
  const out: number[] = [];
  for (let i = 1; i < points.length - 1; i++) {
    const len1 = Math.hypot(points[i - 1].xMm - points[i].xMm, points[i - 1].yMm - points[i].yMm);
    const len2 = Math.hypot(points[i + 1].xMm - points[i].xMm, points[i + 1].yMm - points[i].yMm);
    if (len1 < 0.05 || len2 < 0.05) continue;
    out.push(Math.min(targetRadiusMm, len1 * 0.45, len2 * 0.45));
  }
  return out;
}

/** One-click auto-fix: drops overly tight intermediate zig-zag waypoints to widen bend radii. */
export function autoFixModBendRadius(mod: ReworkMod): ReworkPoint2D[] {
  if (mod.waypoints.length === 0) return [];
  const wire = resolveWireSpec(mod.wire);
  const minLeg = Math.max(1.8, wire.minBendRadiusMm * 2.1);
  const kept: ReworkPoint2D[] = [];
  let prev = mod.fromPt;
  for (let i = 0; i < mod.waypoints.length; i++) {
    const wp = mod.waypoints[i];
    const next = i === mod.waypoints.length - 1 ? mod.toPt : mod.waypoints[i + 1];
    const d1 = Math.hypot(wp.xMm - prev.xMm, wp.yMm - prev.yMm);
    const d2 = Math.hypot(next.xMm - wp.xMm, next.yMm - wp.yMm);
    if (d1 >= minLeg && d2 >= minLeg) {
      kept.push(wp);
      prev = wp;
    }
  }
  return kept;
}

export interface ReworkNetContext {
  fromNetName?: string | null;
  toNetName?: string | null;
}

export interface NetBridgeWarning {
  severity: 'ok' | 'warn' | 'fail';
  message: string;
}

/** Net-bridge safety check shared by compliance, traveler export, and the panel. */
export function checkNetBridgeWarning(
  fromNet: string | null | undefined,
  toNet: string | null | undefined,
  cutTraceRequired: boolean,
): NetBridgeWarning | null {
  const a = (fromNet ?? '').trim();
  const b = (toNet ?? '').trim();
  if (!a || !b) return null;
  if (a.toLowerCase() === b.toLowerCase()) {
    return { severity: 'ok', message: `Both pads belong to the same net (${a}) — parallel/repair jumper.` };
  }
  const isRail = (n: string) => /^(?:GND|DGND|AGND|PGND|VSS|[+-]?\d+(?:\.\d+)?V|\d+V\d*|VCC|VDD|VBAT)/i.test(n);
  if (isRail(a) && isRail(b)) {
    return {
      severity: cutTraceRequired ? 'warn' : 'fail',
      message: cutTraceRequired
        ? `Bridging two power/ground rails (${a} → ${b}). Confirm cut-trace isolation before powering board!`
        : `SHORT RISK: Bridging power/ground rails ${a} and ${b} without Cut Trace checked!`,
    };
  }
  return {
    severity: 'warn',
    message: `Cross-net rework (${a} → ${b}). ${cutTraceRequired ? 'Cut trace enabled.' : 'Verify whether existing copper trace must be cut.'}`,
  };
}

/** Ends explicitly known not to match board geometry (never invent coordinates for these). */
export function unresolvedReworkTargets(mod: ReworkMod): string[] {
  const out: string[] = [];
  if (mod.fromTarget.trim() && mod.fromTargetResolved === false) out.push(`Start (A) "${mod.fromTarget || '(empty)'}"`);
  if (mod.kind !== 'remove-component' && mod.toTarget.trim() && mod.toTargetResolved === false) out.push(`End (B) "${mod.toTarget || '(empty)'}"`);
  return out;
}

/**
 * Mods that belong in a released traveler: hidden mods
 * (`visible: false`) are excluded from traveler exports and from
 * traveler blocking alike, so a hidden unresolved mod can neither
 * block release nor leak unverified instructions into the traveler.
 * Save-JSON round-trips still carry every mod, hidden included.
 */
export function visibleReworkMods(mods: readonly ReworkMod[]): ReworkMod[] {
  return mods.filter((m) => m.visible);
}

export function reworkTravelerBlockers(mods: readonly ReworkMod[]): string[] {
  return visibleReworkMods(mods).flatMap((m) => unresolvedReworkTargets(m).map((t) => `${m.label}: ${t} is unresolved`));
}

export interface BusReworkPairInput {
  fromTarget: string;
  toTarget: string;
  fromPt: ReworkPoint2D | null;
  toPt: ReworkPoint2D | null;
  fromNetName?: string | null;
  toNetName?: string | null;
}

/** Validates a bus-wizard batch atomically: any unresolved end rejects the whole batch. */
export function validateBusReworkPairs(pairs: readonly BusReworkPairInput[]): string[] {
  const errors: string[] = [];
  pairs.forEach((pair, i) => {
    if (!pair.fromPt) errors.push(`pair ${i + 1} Start (A) "${pair.fromTarget}"`);
    if (!pair.toPt) errors.push(`pair ${i + 1} End (B) "${pair.toTarget}"`);
    if (pair.fromPt && pair.toPt && pair.fromTarget.trim().toLowerCase() === pair.toTarget.trim().toLowerCase()) {
      errors.push(`pair ${i + 1} connects "${pair.fromTarget}" to itself`);
    }
  });
  return errors;
}

export function evaluateReworkCompliance(
  mod: ReworkMod,
  targetPackages: readonly string[] = [],
  netContext: ReworkNetContext = {},
): ReworkComplianceResult {
  const wire = resolveWireSpec(mod.wire);
  const route = buildReworkRoute(mod);
  const checks: ReworkCheckItem[] = [];

  const unresolved = unresolvedReworkTargets(mod);
  if (unresolved.length > 0) {
    checks.push({
      id: 'unresolved-target',
      severity: 'fail',
      standard: 'ECO / Traveler',
      title: `Unresolved rework target: ${unresolved.join(', ')}`,
      detail: 'Target does not match a pin/pad/via on this board. Coordinates are not verified — do not release the traveler or solder until the exact target is picked from the board.',
    });
  }
  if (mod.kind !== 'remove-component' && mod.kind !== 'deadbug') {
    const fromNet = netContext.fromNetName ?? mod.fromNetName ?? null;
    const toNet = netContext.toNetName ?? mod.toNetName ?? null;
    const bridge = unresolved.length === 0 ? checkNetBridgeWarning(fromNet, toNet, mod.cutTraceRequired) : null;
    if (bridge && bridge.severity !== 'ok') {
      checks.push({
        id: 'net-bridge',
        severity: bridge.severity,
        standard: 'ECO / Traveler',
        title: bridge.severity === 'fail' ? 'Net bridge short risk' : 'Cross-net rework — verify isolation',
        detail: bridge.message,
      });
    } else if (unresolved.length === 0 && mod.fromTarget.trim() && mod.toTarget.trim() && (!fromNet?.trim() || !toNet?.trim())) {
      checks.push({
        id: 'net-unverified',
        severity: 'warn',
        standard: 'ECO / Traveler',
        title: 'Target net unverified',
        detail: `Net lookup missing for ${!fromNet?.trim() ? 'Start (A)' : 'End (B)'}; verify both nets against the schematic before releasing the traveler.`,
      });
    }
    if (mod.fromTarget.trim() && mod.fromTarget.trim().toLowerCase() === mod.toTarget.trim().toLowerCase()) {
      checks.push({
        id: 'same-target',
        severity: 'fail',
        standard: 'ECO / Traveler',
        title: 'Start and End are the same target',
        detail: 'A jumper cannot terminate on the same pad at both ends; pick the intended destination.',
      });
    }
  }

  const deratedAmpacityA = wire.ampacityA * 0.8;
  const wireResistanceOhm = (route.totalWithSlackMm / 1000) * wire.resistanceOhmPerM;
  const voltageDropMv = mod.expectedCurrentA * wireResistanceOhm * 1000;

  // Approximate electrical parasitics for a flywire dressed close to a PCB plane
  const lenMm = mod.kind === 'remove-component' || mod.kind === 'deadbug' ? 0 : route.totalWithSlackMm;
  const inductanceNh = Number((lenMm * 0.95).toFixed(1));
  const capacitancePf = Number((lenMm * 0.04).toFixed(2));
  const propDelayPs = Number((lenMm * 5.2).toFixed(0));
  const maxSafeFreqMhz = inductanceNh > 0.1
    ? Number((50 / (2 * Math.PI * (inductanceNh * 1e-9)) / 1e6).toFixed(0))
    : 9999;
  const parasitics: ReworkParasitics = { inductanceNh, capacitancePf, propDelayPs, maxSafeFreqMhz };

  const effRadii = mod.kind !== 'deadbug' && mod.kind !== 'remove-component'
    ? computeEffectiveBendRadii(route.points, wire.minBendRadiusMm)
    : [];
  const minEffectiveBendRadiusMm = effRadii.length > 0 ? Math.min(...effRadii) : null;

  // 0. Component removal / depopulation checks (IPC-7711/7721 2.3.1)
  if (mod.kind === 'remove-component') {
    checks.push({
      id: 'remove-pad-prep',
      severity: mod.fromTarget.trim() ? 'pass' : 'warn',
      standard: 'IPC-7711/7721 2.3.1',
      title: mod.fromTarget.trim()
        ? `Target set for removal: ${mod.fromDisplayLabel || mod.fromTarget}`
        : 'No target component selected yet',
      detail: 'Desolder carefully without lifting pads; dress pads flat with solder wick, clean flux, and inspect under 10× magnification.',
    });
    checks.push({
      id: 'remove-dnp-doc',
      severity: 'pass',
      standard: 'IPC-A-610 Class 3',
      title: 'Mark DNP / Removed on ECO & Traveler',
      detail: 'Verify bare pads meet electrical clearance and re-apply conformal coat over stripped laminate/lands.',
    });
  }

  // 1. Bend radius / corner angle check (real achievable arc radius + interior angle)
  if (mod.kind !== 'deadbug' && mod.kind !== 'remove-component') {
    if (route.minBendAngleDeg !== null && route.minBendAngleDeg < 85) {
      checks.push({
        id: 'bend-sharp',
        severity: 'fail',
        standard: 'IPC-7711/7721 2.2.1',
        title: `Sharp wire bend (${route.minBendAngleDeg.toFixed(0)}°)`,
        detail: `Turn angle < 90° risks conductor fatigue/nicking. Add waypoints or widen turn radius to ≥ ${wire.minBendRadiusMm.toFixed(1)} mm.`,
      });
    } else if (minEffectiveBendRadiusMm !== null && minEffectiveBendRadiusMm < wire.minBendRadiusMm * 0.92) {
      checks.push({
        id: 'bend-radius-tight',
        severity: 'warn',
        standard: 'IPC-7711/7721 2.2.1',
        title: `Tight bend radius (${minEffectiveBendRadiusMm.toFixed(2)} mm < ${wire.minBendRadiusMm.toFixed(1)} mm req)`,
        detail: 'Short segment between bends limits the achievable arc radius. Click Auto-Fix Bends or widen waypoint spacing.',
      });
    } else if (route.minBendAngleDeg !== null) {
      checks.push({
        id: 'bend-ok',
        severity: 'pass',
        standard: 'IPC-7711/7721 2.2.1',
        title: `Bend angle & radius OK (min ${route.minBendAngleDeg.toFixed(0)}°)`,
        detail: `Achievable corner radius ≥ ${(minEffectiveBendRadiusMm ?? wire.minBendRadiusMm).toFixed(1)} mm (req ≥ ${wire.minBendRadiusMm.toFixed(1)} mm).`,
      });
    }

    // 1b. Through-board TOP↔BOT chafe protection check
    if (mod.toSide && mod.toSide !== mod.side) {
      checks.push({
        id: 'via-chafe-protection',
        severity: mod.transitionViaPt ? 'warn' : 'fail',
        standard: 'NASA-STD-8739.4',
        title: mod.transitionViaPt
          ? `Through-board feedthrough (${mod.side} → ${mod.toSide})`
          : `Through-board (${mod.side} → ${mod.toSide}) missing transition hole coordinate`,
        detail: mod.transitionViaPt
          ? `Feed wire through plated hole at (${mod.transitionViaPt.xMm.toFixed(1)}, ${mod.transitionViaPt.yMm.toFixed(1)} mm) with PTFE chafe sleeve and RTV/epoxy strain-relief collars on both sides.`
          : 'Specify a mounting hole / open via coordinate (X, Y mm) for the wire to pass through the PCB.',
      });
    }

    // 1c. High-speed signal integrity heads-up for long flywires
    if (lenMm >= 35) {
      checks.push({
        id: 'si-long-flywire',
        severity: 'warn',
        standard: 'SI / Parasitics',
        title: `Long flywire (${inductanceNh.toFixed(0)} nH, ~${maxSafeFreqMhz} MHz knee)`,
        detail: `Est. ${capacitancePf.toFixed(1)} pF & ${propDelayPs} ps delay. Avoid routing high-speed clocks/diff-pairs over long unshielded jumpers.`,
      });
    }

    // 2. Staking / adhesive bonding
    if (mod.adhesiveId === 'kapton') {
      checks.push({
        id: 'adhesive-temp',
        severity: 'warn',
        standard: 'IPC-7711/7721 2.1.1',
        title: 'Temporary adhesive selected (Kapton)',
        detail: 'Kapton tape is acceptable for lab debug only; use EC-2216 epoxy, RTV 3145, or Uralane staking for Class 3 / flight hardware.',
      });
    } else {
      checks.push({
        id: 'adhesive-ok',
        severity: 'pass',
        standard: 'IPC-7711/7721 2.1.1',
        title: `${route.bondPoints.length} adhesive bond point(s) planned`,
        detail: `Staking every ≤ ${wire.maxBondSpacingMm} mm and within ~6 mm of bends/terminations.`,
      });
    }

    // 3. Long unsupported span reminder
    if (route.maxSegmentMm > wire.maxBondSpacingMm) {
      checks.push({
        id: 'span-stake',
        severity: 'warn',
        standard: 'IPC-A-610 Class 3',
        title: `Long straight span (${route.maxSegmentMm.toFixed(1)} mm)`,
        detail: `Place intermediate adhesive bond points every ≤ ${wire.maxBondSpacingMm} mm along this span.`,
      });
    }

    // 4. Current ampacity (80% aerospace derating)
    if (mod.expectedCurrentA > wire.ampacityA) {
      checks.push({
        id: 'ampacity-fail',
        severity: 'fail',
        standard: 'NASA-STD-8739.4',
        title: `Over current rating (${mod.expectedCurrentA.toFixed(2)} A > ${wire.ampacityA.toFixed(2)} A)`,
        detail: `Increase wire gauge to reduce heating and voltage drop (${voltageDropMv.toFixed(1)} mV).`,
      });
    } else if (mod.expectedCurrentA > deratedAmpacityA) {
      checks.push({
        id: 'ampacity-warn',
        severity: 'warn',
        standard: 'NASA-STD-8739.4',
        title: `Exceeds 80% aerospace derating (${deratedAmpacityA.toFixed(2)} A)`,
        detail: `Wire rated ${wire.ampacityA.toFixed(2)} A continuous. Consider one gauge heavier for thermal margin.`,
      });
    } else {
      checks.push({
        id: 'ampacity-ok',
        severity: 'pass',
        standard: 'NASA-STD-8739.4',
        title: `Ampacity margin OK (${mod.expectedCurrentA.toFixed(2)} / ${deratedAmpacityA.toFixed(2)} A derated)`,
        detail: `Est. resistance ${(wireResistanceOhm * 1000).toFixed(1)} mΩ · drop ${voltageDropMv.toFixed(1)} mV.`,
      });
    }

    // 5. Voltage rating
    if (mod.expectedVoltageV > wire.voltageRatingV) {
      checks.push({
        id: 'voltage-fail',
        severity: 'fail',
        standard: 'MIL-DTL-22759',
        title: `Voltage exceeds insulation rating (${mod.expectedVoltageV} V > ${wire.voltageRatingV} V)`,
        detail: `Select higher-voltage insulation (e.g. M22759/11 or /32 600V) and verify creepage/clearance.`,
      });
    } else {
      checks.push({
        id: 'voltage-ok',
        severity: 'pass',
        standard: 'MIL-DTL-22759',
        title: `Voltage rating OK (${mod.expectedVoltageV} V / ${wire.voltageRatingV} V)`,
        detail: `${wire.insulation} insulation covers working voltage.`,
      });
    }

    // 5b. Wire gauge vs. target pad/package pull-strength check
    const smallSmtRe = /\b(0201|0402|0603|0805|SOT[-_]?\d+|SOD[-_]?\d+|SC[-_]?70|QFN|DFN|LQFP|TQFP|TSSOP|MSOP|BGA)\b/i;
    const smallTargets = targetPackages.filter((pkg) => smallSmtRe.test(pkg));
    if (smallTargets.length > 0 && wire.odMm >= 1.2) {
      checks.push({
        id: 'pad-pull-strength',
        severity: 'warn',
        standard: 'IPC-7711/7721 2.2.1',
        title: `Heavy wire (${wire.spec}, OD ${wire.odMm.toFixed(2)} mm) on small SMT pad`,
        detail: `Landing on ${smallTargets.slice(0, 3).join(', ')} risks pad delamination/lifting. Use AWG 26–30 pigtail or reinforce with epoxy staking.`,
      });
    }
  }

  // 6. Deadbug & inline series component checks
  for (const comp of mod.components) {
    if (comp.mountMethod === 'inline-sleeve' && !comp.sleeved) {
      checks.push({
        id: `sleeve-${comp.id}`,
        severity: 'warn',
        standard: 'IPC-7711/7721 2.2.1',
        title: `${comp.refDes || comp.value}: heat-shrink sleeve recommended`,
        detail: 'Inline series parts should be insulated in PTFE/Kynar sleeving and bonded to the board.',
      });
    }
    if (!comp.partNumber.trim()) {
      checks.push({
        id: `mpn-${comp.id}`,
        severity: 'warn',
        standard: 'ECO / Traveler',
        title: `${comp.refDes || comp.value}: exact MPN not entered`,
        detail: 'Enter the approved exact part number before releasing the rework traveler.',
      });
    }
  }

  if (mod.components.length > 0 && mod.adhesiveId === 'kapton') {
    checks.push({
      id: 'deadbug-bond',
      severity: 'warn',
      standard: 'NASA-STD-8739.4',
      title: 'Deadbug part requires permanent adhesive',
      detail: 'Bond deadbugged package body with qualified epoxy (EC-2216) or non-corrosive RTV (DC 3145).',
    });
  }

  // 7. Lifted-lead termination & heat-shrink insulation checks (IPC-7711/7721 2.2.1)
  if (mod.kind !== 'remove-component') {
    const ends: Array<[string, ReworkTerminationMode | undefined, boolean | undefined, string, string]> = [
      ['End A', mod.fromTerminationMode, mod.fromHeatshrink, targetPackages[0] ?? '', mod.fromDisplayLabel || mod.fromTarget],
      ['End B', mod.toTerminationMode, mod.toHeatshrink, targetPackages[1] ?? '', mod.toDisplayLabel || mod.toTarget],
    ];
    for (const [endLabel, mode, heatshrink, pkgName, targetLbl] of ends) {
      if (!mode || mode === 'pad-with-lead') continue;
      if (isChipPassivePackage(pkgName, targetLbl)) {
        checks.push({
          id: `term-chip-passive-${endLabel}`,
          severity: 'warn',
          standard: 'IPC-7711/7721 2.2.1',
          title: `${endLabel}: lifted-lead mode on 2-terminal chip passive`,
          detail: `${targetLbl || 'This part'} appears to be a chip passive (${pkgName || '2-term'}). Prefer soldering flush to the pad, removing/DNP, or tombstoning rather than lifting a gull-wing lead.`,
        });
      }
      if (mode === 'pad-lead-lifted') {
        checks.push({
          id: `term-lift-pad-${endLabel}`,
          severity: 'warn',
          standard: 'IPC-7711/7721 2.2.1',
          title: `${endLabel}: isolate lifted lead from pad`,
          detail: 'After soldering wire to the vacated pad, slip polyimide/PTFE tape under the lifted lead and stake to prevent shorts.',
        });
      } else if (mode === 'lifted-lead' || mode === 'lifted-lead-and-pad') {
        if (!heatshrink) {
          checks.push({
            id: `term-heatshrink-${endLabel}`,
            severity: 'warn',
            standard: 'IPC-7711/7721 2.2.1',
            title: `${endLabel}: heat-shrink sleeve missing on lifted lead`,
            detail: 'Slide dual-wall heat-shrink or PTFE tubing over the wire before soldering to the lifted lead, then recover & stake for strain relief.',
          });
        } else {
          checks.push({
            id: `term-lifted-ok-${endLabel}`,
            severity: 'pass',
            standard: 'IPC-7711/7721 2.2.1',
            title: `${endLabel}: lifted lead insulated with heat-shrink`,
            detail: mode === 'lifted-lead-and-pad'
              ? 'Wire soldered to lifted lead (sleeved) with secondary solder/bridge down to the vacated pad underneath.'
              : 'Wire soldered to lifted lead with heat-shrink/PTFE sleeve for isolation and strain relief.',
          });
        }
      }
    }
    if (mod.cutTraceRequired && !mod.cutPt) {
      checks.push({
        id: 'cut-trace-unplaced',
        severity: 'warn',
        standard: 'IPC-7711/7721 4.1.1',
        title: 'Cut-trace location not marked',
        detail: 'Specify exact Cut X/Y coordinates so operators see the red gap marker and isolation check in 2D/3D and the traveler.',
      });
    }
  }

  const hasFail = checks.some((c) => c.severity === 'fail');
  const hasWarn = checks.some((c) => c.severity === 'warn');
  return {
    status: hasFail ? 'fail' : hasWarn ? 'warn' : 'pass',
    checks,
    wireResistanceOhm,
    voltageDropMv,
    deratedAmpacityA,
    minEffectiveBendRadiusMm,
    parasitics,
    route,
    wire,
  };
}

/* ----------------------------------------------------- persistence & export */

const STORAGE_PREFIX = 'dla-pcb3d-rework-v1::';

const VALID_KINDS = new Set<ReworkKind>(['white-wire', 'deadbug', 'wire-and-deadbug', 'remove-component']);
const VALID_SIDES = new Set<ReworkSide>(['TOP', 'BOT']);

function isFinitePoint2D(v: unknown): v is ReworkPoint2D {
  if (!v || typeof v !== 'object') return false;
  const p = v as Record<string, unknown>;
  return typeof p.xMm === 'number' && Number.isFinite(p.xMm) && typeof p.yMm === 'number' && Number.isFinite(p.yMm);
}

const VALID_BOND_KINDS = new Set<ReworkBondKind>(['staking', 'strain-relief', 'tie-down']);

/** Bond point: finite x/y, known kind, and tMm (when present) finite >= 0. */
function isValidBondPoint(v: unknown): v is ReworkBondPoint {
  if (!isFinitePoint2D(v)) return false;
  const p = v as unknown as Record<string, unknown>;
  if (p.kind !== undefined && !VALID_BOND_KINDS.has(p.kind as ReworkBondKind)) return false; // legacy points may omit kind
  if (p.tMm !== undefined && (typeof p.tMm !== 'number' || !Number.isFinite(p.tMm) || p.tMm < 0)) return false;
  return true;
}

/**
 * Schema-validates an imported JSON payload before it can replace or mutate
 * rework state. Returns only structurally valid mods plus rejection details.
 */
export function validateReworkModsArray(input: unknown): {
  mods: ReworkMod[];
  rejected: number;
  errors: string[];
} {
  if (!Array.isArray(input)) {
    return { mods: [], rejected: 1, errors: ['Expected a JSON array of rework modifications'] };
  }
  const mods: ReworkMod[] = [];
  const errors: string[] = [];
  let rejected = 0;
  for (let i = 0; i < input.length; i += 1) {
    const raw = input[i];
    if (!raw || typeof raw !== 'object') {
      rejected += 1;
      errors.push(`Entry #${i + 1}: expected object`);
      continue;
    }
    const m = raw as Record<string, unknown>;
    if (typeof m.id !== 'string' || !m.id.trim()) {
      rejected += 1;
      errors.push(`Entry #${i + 1}: missing id`);
      continue;
    }
    if (typeof m.label !== 'string' || !m.label.trim()) {
      rejected += 1;
      errors.push(`Entry #${i + 1} (${m.id}): missing label`);
      continue;
    }
    if (!VALID_KINDS.has(m.kind as ReworkKind)) {
      rejected += 1;
      errors.push(`Entry #${i + 1} (${m.label}): invalid kind "${String(m.kind)}"`);
      continue;
    }
    if (!VALID_SIDES.has(m.side as ReworkSide)) {
      rejected += 1;
      errors.push(`Entry #${i + 1} (${m.label}): invalid side "${String(m.side)}"`);
      continue;
    }
    if (!isFinitePoint2D(m.fromPt) || !isFinitePoint2D(m.toPt)) {
      rejected += 1;
      errors.push(`Entry #${i + 1} (${m.label}): invalid fromPt/toPt coordinates`);
      continue;
    }
    if (m.waypoints !== undefined && (!Array.isArray(m.waypoints) || !m.waypoints.every(isFinitePoint2D))) {
      rejected += 1;
      errors.push(`Entry #${i + 1} (${m.label}): invalid waypoints array`);
      continue;
    }
    if (m.customBondPoints !== undefined && (!Array.isArray(m.customBondPoints) || !m.customBondPoints.every(isValidBondPoint))) {
      rejected += 1;
      errors.push(`Entry #${i + 1} (${m.label}): invalid customBondPoints array`);
      continue;
    }
    if (m.cutPt !== undefined && m.cutPt !== null && !isFinitePoint2D(m.cutPt)) {
      rejected += 1;
      errors.push(`Entry #${i + 1} (${m.label}): invalid cutPt`);
      continue;
    }
    if ((m.fromTargetResolved !== undefined && typeof m.fromTargetResolved !== 'boolean')
      || (m.toTargetResolved !== undefined && typeof m.toTargetResolved !== 'boolean')
      || (m.fromNetName !== undefined && m.fromNetName !== null && typeof m.fromNetName !== 'string')
      || (m.toNetName !== undefined && m.toNetName !== null && typeof m.toNetName !== 'string')) {
      rejected += 1;
      errors.push(`Entry #${i + 1} (${m.label}): invalid target resolution/net fields`);
      continue;
    }
    if (m.transitionViaPt !== undefined && m.transitionViaPt !== null && !isFinitePoint2D(m.transitionViaPt)) {
      rejected += 1;
      errors.push(`Entry #${i + 1} (${m.label}): invalid transitionViaPt`);
      continue;
    }
    // Legacy bond points may omit kind; normalize to 'staking' at the import
    // boundary so every display/export path can rely on kind being present.
    if (Array.isArray(m.customBondPoints)) {
      mods.push({
        ...(raw as ReworkMod),
        customBondPoints: (m.customBondPoints as ReworkBondPoint[]).map((bp) => ({
          ...bp,
          kind: bp.kind ?? 'staking',
        })),
      });
    } else {
      mods.push(raw as ReworkMod);
    }
  }
  return { mods, rejected, errors };
}

function isPersistableBoardKey(boardKey: string): boolean {
  const k = (boardKey || '').trim().toLowerCase();
  return k !== '' && k !== 'default' && k !== 'unknown';
}

export function loadReworkMods(boardKey: string): ReworkMod[] {
  if (!isPersistableBoardKey(boardKey)) return [];
  const parsed = readBoardStorageJson<unknown>('rework', boardKey, {
    legacyKey: STORAGE_PREFIX + boardKey,
  });
  return parsed ? validateReworkModsArray(parsed).mods : [];
}

export function saveReworkMods(boardKey: string, mods: readonly ReworkMod[]): void {
  if (!isPersistableBoardKey(boardKey)) return;
  writeBoardStorageJson('rework', boardKey, mods);
}

export function exportReworkMarkdown(boardName: string, allMods: readonly ReworkMod[]): string {
  const mods = visibleReworkMods(allMods);
  const lines: string[] = [
    `# Board Modification / Rework Traveler — ${boardName || 'PCB'}`,
    '',
    `Generated: ${new Date().toISOString().slice(0, 10)} · Standards: IPC-7711/7721, IPC-A-610 Class 3, NASA-STD-8739.4`,
    '',
  ];
  if (mods.length === 0) {
    lines.push(allMods.length === 0 ? '_No rework modifications defined._' : '_No visible rework modifications defined._');
    return lines.join('\n');
  }
  const blockers = reworkTravelerBlockers(mods);
  if (blockers.length > 0) {
    lines.push('> **⛔ DO NOT RELEASE — unresolved rework target(s):** ' + blockers.join('; ') + '. Coordinates below are unverified placeholders; resolve every target on the board before soldering.', '');
  }
  mods.forEach((mod, idx) => {
    const res = evaluateReworkCompliance(mod);
    const adhesive = ADHESIVE_SPECS.find((a) => a.id === mod.adhesiveId)?.label ?? mod.adhesiveId;
    lines.push(`## ${idx + 1}. ${mod.label} [${res.status.toUpperCase()}]`);
    lines.push(`- **Type:** ${mod.kind} · **Side:** ${mod.side}${mod.kind !== 'deadbug' && mod.kind !== 'remove-component' ? ` · **Route:** ${mod.routeStyle}` : ''}`);
    const fromLbl = mod.fromDisplayLabel || formatReworkTarget(mod.fromTarget) || `${mod.fromPt.xMm.toFixed(2)}, ${mod.fromPt.yMm.toFixed(2)} mm`;
    const toLbl = mod.toDisplayLabel || formatReworkTarget(mod.toTarget) || `${mod.toPt.xMm.toFixed(2)}, ${mod.toPt.yMm.toFixed(2)} mm`;
    if (mod.kind === 'remove-component') {
      lines.push(`- **Remove / Depopulate (DNP):** \`${fromLbl}\``);
    } else {
      const termShort = (m?: ReworkTerminationMode, hs?: boolean) => {
        const meta = TERMINATION_MODES.find((t) => t.id === (m ?? 'pad-with-lead')) ?? TERMINATION_MODES[0];
        return `${meta.shortLabel}${hs && (m === 'lifted-lead' || m === 'lifted-lead-and-pad') ? ' + heat-shrink' : ''}`;
      };
      lines.push(`- **From:** \`${fromLbl}\` _(${termShort(mod.fromTerminationMode, mod.fromHeatshrink)})_ → **To:** \`${toLbl}\` _(${termShort(mod.toTerminationMode, mod.toHeatshrink)})_`);
    }
    if (mod.kind !== 'deadbug' && mod.kind !== 'remove-component' && unresolvedReworkTargets(mod).length === 0) {
      lines.push(`- **Wire:** ${res.wire.spec} (${res.wire.insulation}, OD ${res.wire.odMm.toFixed(2)} mm, conductor ${res.wire.conductorOdMm.toFixed(2)} mm, ${res.wire.ampacityA} A / ${res.wire.voltageRatingV} V)`);
      lines.push(`- **Cut length (incl. ${mod.slackPct}% slack):** ${res.route.totalWithSlackMm.toFixed(1)} mm · **Min bend radius:** ≥ ${res.wire.minBendRadiusMm.toFixed(1)} mm · **Est. R:** ${(res.wireResistanceOhm * 1000).toFixed(1)} mΩ`);
      lines.push(`- **Bond points:** ${res.route.bondPoints.length} (${adhesive})`);
      if (mod.customBondPoints && mod.customBondPoints.length > 0) {
        const detail = [...mod.customBondPoints]
          .sort((a, b) => (a.tMm ?? Infinity) - (b.tMm ?? Infinity))
          .map((bp) => `${bp.kind ?? 'staking'} @ ${bp.tMm !== undefined ? `${bp.tMm.toFixed(1)} mm along wire` : 'legacy XY'} (${bp.xMm.toFixed(1)}, ${bp.yMm.toFixed(1)})`)
          .join('; ');
        lines.push(`- **Custom stakes (from A):** ${detail}`);
      }
    }
    if (mod.cutTraceRequired && mod.kind !== 'remove-component') {
      lines.push(`- **Cut Trace Required:** Isolate existing copper track (≥ 0.5 mm gap) and verify continuity before wiring.`);
    }
    if (mod.components.length > 0) {
      lines.push(`- **Added / Deadbug Components:**`);
      for (const c of mod.components) {
        lines.push(`  - \`${c.refDes || c.category}\` — ${c.value} (${c.pkg}, ${c.mountMethod}${c.sleeved ? ', sleeved' : ''}) · MPN: \`${c.partNumber || 'TBD'}\``);
      }
    }
    if (mod.notes.trim()) lines.push(`- **Instructions:** ${mod.notes.trim()}`);
    lines.push('');
    lines.push('### Compliance Checks');
    for (const chk of res.checks) {
      lines.push(`- [${chk.severity.toUpperCase()}] **${chk.title}** (${chk.standard}): ${chk.detail}`);
    }
    lines.push('');
  });
  return lines.join('\n');
}

export function exportReworkCsv(allMods: readonly ReworkMod[]): string {
  const mods = visibleReworkMods(allMods);
  const esc = escapeCsvCell;
  const header = [
    'Label', 'Kind', 'Side', 'Status', 'From (RefDes.Pin)', 'From Termination', 'To (RefDes.Pin)', 'To Termination', 'Wire Spec', 'Cut Length (mm)',
    'Min Bend Radius (mm)', 'Bond Points', 'Adhesive', 'Cut Trace', 'Components (RefDes:Value:MPN)', 'Notes',
  ];
  const rows = mods.map((m) => {
    const res = evaluateReworkCompliance(m);
    const hasWire = m.kind !== 'deadbug' && m.kind !== 'remove-component';
    const termLabel = (tm?: ReworkTerminationMode, hs?: boolean) => {
      if (m.kind === 'remove-component') return '';
      const meta = TERMINATION_MODES.find((t) => t.id === (tm ?? 'pad-with-lead')) ?? TERMINATION_MODES[0];
      return `${meta.shortLabel}${hs && (tm === 'lifted-lead' || tm === 'lifted-lead-and-pad') ? ' + heat-shrink' : ''}`;
    };
    const comps = m.components.map((c) => `${c.refDes}:${c.value}:${c.partNumber || 'TBD'}`).join('; ');
    return [
      m.label, m.kind, m.side, res.status,
      m.fromDisplayLabel || formatReworkTarget(m.fromTarget),
      termLabel(m.fromTerminationMode, m.fromHeatshrink),
      m.kind === 'remove-component' ? '' : (m.toDisplayLabel || formatReworkTarget(m.toTarget)),
      termLabel(m.toTerminationMode, m.toHeatshrink),
      hasWire ? res.wire.spec : '',
      hasWire ? res.route.totalWithSlackMm.toFixed(1) : '',
      hasWire ? res.wire.minBendRadiusMm.toFixed(1) : '',
      hasWire ? res.route.bondPoints.length : '',
      m.kind === 'remove-component' ? '' : m.adhesiveId,
      hasWire && m.cutTraceRequired ? 'YES' : 'NO', comps, m.notes,
    ].map(esc).join(',');
  });
  return [header.map(esc).join(','), ...rows].join('\n');
}

/**
 * Returns true once the user has actually anchored the modification on the
 * board (instead of showing an arbitrary placeholder wire on creation).
 */
export function isModPlaced(mod: ReworkMod): boolean {
  if (unresolvedReworkTargets(mod).length > 0) return false;
  if (mod.kind === 'remove-component' || mod.kind === 'deadbug') {
    return Boolean(mod.fromTarget.trim());
  }
  return Boolean(mod.fromTarget.trim() && mod.toTarget.trim());
}

/**
 * Returns true when a picked 3D element represents an exact pad/pin/via/hole
 * (rather than a whole component body whose box center is the package center).
 */
export function isExactPadOrViaTarget(
  target: { id: string; kind: string } | null | undefined,
): boolean {
  if (!target) return false;
  return (
    target.kind === 'pin' ||
    target.kind === 'feature' ||
    target.id.startsWith('pin/') ||
    target.id.startsWith('via/') ||
    target.id.startsWith('hole/')
  );
}

/**
 * Formats an internal target ID (e.g. `pin/U1.4`, `comp/R5`) into a concise,
 * engineer-friendly label (e.g. `U1.4`, `R5`).
 */
export function formatReworkTarget(
  targetId: string,
  pins?: readonly { id: string; refDes: string; number: string; netName?: string | null }[],
): string {
  const trimmed = targetId.trim();
  if (!trimmed) return '—';
  if (pins) {
    const match = pins.find((p) => p.id === trimmed || p.id.toLowerCase() === trimmed.toLowerCase());
    if (match) return `${match.refDes}.${match.number}`;
  }
  return trimmed.replace(/^(pin|comp|via|hole)\//i, '');
}

export function createDefaultReworkMod(index = 1, kind: ReworkKind = 'white-wire'): ReworkMod {
  const prefix = kind === 'remove-component' ? 'REM' : kind === 'deadbug' ? 'DB' : 'W';
  return {
    id: `mod-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    label: `${prefix}${index}`,
    kind,
    side: 'TOP',
    visible: true,
    fromTarget: '',
    fromPt: { xMm: 0, yMm: 0 },
    fromNetName: null,
    toTarget: '',
    toPt: { xMm: 0, yMm: 0 },
    toNetName: null,
    routeStyle: 'orthogonal',
    waypoints: [],
    wireColorHex: '#f8fafc',
    wire: {
      useCustom: false,
      specId: AEROSPACE_WIRES[0].id,
      customAwg: 'AWG 30',
      customOdMm: 0.56,
      customAmpacityA: 1.4,
      customVoltageV: 600,
      customResistanceOhmPerM: 0.361,
      customInsulation: 'ETFE',
    },
    adhesiveId: 'ec2216',
    slackPct: 10,
    expectedCurrentA: 0.25,
    expectedVoltageV: 3.3,
    cutTraceRequired: false,
    status: 'proposed',
    liftHeightMm: 0,
    components: [],
    notes: '',
    createdAt: new Date().toISOString(),
  };
}
