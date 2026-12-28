/**
 * Advanced rework routing, obstacle clearance, IPC filleting, wire auto-sizing,
 * net-conflict checks, technician checklists, cut-list aggregation, and
 * self-contained HTML/SVG traveler export.
 *
 * Pure TypeScript, zero DOM dependencies, 100% file:// safe.
 */
import type { IpcHoleFeature } from '../../core/ipcGeometryParser';
import {
  ADHESIVE_SPECS,
  AEROSPACE_WIRES,
  TERMINATION_MODES,
  buildReworkFilletedCenterline,
  buildReworkRoute,
  evaluateReworkCompliance,
  checkNetBridgeWarning,
  isModPlaced,
  reworkTravelerBlockers,
  unresolvedReworkTargets,
  visibleReworkMods,
  resolveWireSpec,
  type AerospaceWireSpec,
  type NetBridgeWarning,
  type ReworkMod,
  type ReworkPoint2D,
  type ReworkTerminationMode,
} from './reworkData';

/* --------------------------------------------------- lifecycle & checklist */

export type ReworkStatus = 'proposed' | 'approved' | 'installed' | 'inspected' | 'signed-off';

export const REWORK_STATUSES: ReadonlyArray<{ id: ReworkStatus; label: string; cls: string }> = [
  { id: 'proposed', label: 'Proposed', cls: 'border-slate-600 bg-slate-800 text-slate-200' },
  { id: 'approved', label: 'Approved', cls: 'border-cyan-600/70 bg-cyan-950/70 text-cyan-200' },
  { id: 'installed', label: 'Installed', cls: 'border-amber-600/70 bg-amber-950/70 text-amber-200' },
  { id: 'inspected', label: 'Inspected', cls: 'border-indigo-600/70 bg-indigo-950/70 text-indigo-200' },
  { id: 'signed-off', label: 'QA Signed Off', cls: 'border-emerald-600/70 bg-emerald-950/70 text-emerald-200' },
];

export interface TechnicianStep {
  num: number;
  phase: string;
  instruction: string;
  standard: string;
}

export function generateTechnicianSteps(mod: ReworkMod): TechnicianStep[] {
  const unresolved = unresolvedReworkTargets(mod);
  if (unresolved.length > 0) {
    return [{
      num: 1,
      phase: '⛔ BLOCKED — unresolved target',
      instruction: `Do not solder. ${unresolved.join(', ')} does not match a pin/pad/via on this board and its coordinates are unverified. Resolve the exact target in the viewer, verify its net, then regenerate the traveler.`,
      standard: 'ECO / Traveler',
    }];
  }
  const evalRes = evaluateReworkCompliance(mod);
  const adhesive = ADHESIVE_SPECS.find((a) => a.id === mod.adhesiveId);
  const fromLbl = mod.fromDisplayLabel || (mod.fromTarget ? mod.fromTarget.replace(/^(pin|comp|via|hole)\//i, '') : 'Start (A)');
  const toLbl = mod.toDisplayLabel || (mod.toTarget ? mod.toTarget.replace(/^(pin|comp|via|hole)\//i, '') : 'End (B)');
  const steps: TechnicianStep[] = [];
  let n = 1;
  steps.push({
    num: n++,
    phase: 'Prep',
    instruction: `Verify ESD workstation, inspect ${mod.side} side, and remove conformal coating locally at ${fromLbl}${mod.kind === 'remove-component' ? '' : ` and ${toLbl}`}.`,
    standard: 'IPC-7711/7721 2.4.1',
  });
  if (mod.kind === 'remove-component') {
    steps.push({
      num: n++,
      phase: 'Desolder / Lift',
      instruction: `Apply flux and remove ${fromLbl} using controlled heat (hot air or twin-iron). Do not pry or lift pads.`,
      standard: 'IPC-7711/7721 2.3.1',
    });
    steps.push({
      num: n++,
      phase: 'Dress Pads',
      instruction: 'Wick excess solder flat, clean flux residue, inspect for lifted pads or bridged lands under 10× magnification, and mark DNP on traveler.',
      standard: 'IPC-7711/7721 2.3.1',
    });
    steps.push({
      num: n++,
      phase: 'Finish',
      instruction: 'Verify no short/open defects on adjacent nets, re-apply conformal coat over stripped laminate/lands, and obtain QA sign-off.',
      standard: 'IPC-A-610 Class 3',
    });
    return steps;
  }
  if (mod.cutTraceRequired) {
    steps.push({
      num: n++,
      phase: 'Isolate',
      instruction: mod.cutPt
        ? `Cut target copper trace at (${mod.cutPt.xMm.toFixed(2)}, ${mod.cutPt.yMm.toFixed(2)} mm) (≥ 0.5 mm gap), seal exposed laminate if needed, and verify open-circuit isolation (> 10 MΩ) with DMM before wiring.`
        : 'Cut target copper trace (≥ 0.5 mm gap), seal exposed laminate if needed, and verify open-circuit isolation (> 10 MΩ) with DMM before wiring.',
      standard: 'IPC-7711/7721 2.4.1',
    });
  }
  if (mod.components.length > 0) {
    const desc = mod.components.map((c) => `${c.refDes || c.category} (${c.value}, ${c.partNumber || 'MPN TBD'})`).join(', ');
    steps.push({
      num: n++,
      phase: 'Install Part',
      instruction: `Prepare and mount ${desc}. Apply qualified adhesive under deadbug body and/or insulate inline leads with heat-shrink sleeving.`,
      standard: 'NASA-STD-8739.4',
    });
  }
  if (mod.kind !== 'deadbug') {
    steps.push({
      num: n++,
      phase: 'Cut & Strip',
      instruction: `Cut ${evalRes.wire.spec} wire to ${evalRes.route.totalWithSlackMm.toFixed(1)} mm (includes ${mod.slackPct}% slack). Strip ends neatly (~2.5 mm bare tinned copper, zero nicked strands) and pre-tin.`,
      standard: 'IPC-7711/7721 2.2.1',
    });
    const describeEndTerm = (label: string, target: string, mode?: ReworkTerminationMode, hs?: boolean) => {
      if (!mode || mode === 'pad-with-lead') {
        return `At ${label} (${target}): solder wire straight along pad termination plane with proper fillet wetting and 0.5–1× OD insulation clearance.`;
      }
      if (mode === 'pad-lead-lifted') {
        return `At ${label} (${target}): wick solder, gently lift component lead ~30–45° off pad (no heel fracture), isolate tip with polyimide/PTFE tape, and solder wire to vacated pad.`;
      }
      if (mode === 'lifted-lead') {
        return `At ${label} (${target}): wick solder, lift lead straight along its plane ~30–45° off pad, ${hs ? 'pre-slide heat-shrink/PTFE sleeve onto wire, ' : ''}solder wire collinearly to lifted lead${hs ? ', recover heat-shrink over joint' : ''}, and verify clearance from pad.`;
      }
      return `At ${label} (${target}): lift lead straight along its plane ~30–45°, ${hs ? 'pre-slide heat-shrink/PTFE sleeve onto wire, ' : ''}solder wire collinearly to lifted lead${hs ? ', recover sleeve' : ''}, and bridge/solder secondary tail down to the pad underneath as specified.`;
    };
    const anyLifted =
      (mod.fromTerminationMode && mod.fromTerminationMode !== 'pad-with-lead') ||
      (mod.toTerminationMode && mod.toTerminationMode !== 'pad-with-lead');
    if (anyLifted) {
      steps.push({
        num: n++,
        phase: 'Lift & Terminate (A)',
        instruction: describeEndTerm('Start A', fromLbl, mod.fromTerminationMode, mod.fromHeatshrink),
        standard: 'IPC-7711/7721 2.2.1',
      });
      steps.push({
        num: n++,
        phase: 'Lift & Terminate (B)',
        instruction: describeEndTerm('End B', toLbl, mod.toTerminationMode, mod.toHeatshrink),
        standard: 'IPC-7711/7721 2.2.1',
      });
    } else {
      steps.push({
        num: n++,
        phase: 'Terminate',
        instruction: `Solder wire flush along termination plane to ${fromLbl} and ${toLbl} with proper fillet wetting and stress-relief loop.`,
        standard: 'IPC-A-610 Class 3',
      });
    }
    steps.push({
      num: n++,
      phase: 'Route & Form',
      instruction: `Dress wire flat against laminate along ${mod.routeStyle} path with corner bend radius ≥ ${evalRes.wire.minBendRadiusMm.toFixed(1)} mm. Clear sharp edges, holes, and hot parts.`,
      standard: 'IPC-7711/7721 2.2.1',
    });
    steps.push({
      num: n++,
      phase: 'Stake / Bond',
      instruction: `Apply ${evalRes.route.bondPoints.length} bond dot(s) of ${adhesive?.label ?? mod.adhesiveId} (≤ ${evalRes.wire.maxBondSpacingMm} mm spacing). Cure: ${adhesive?.cure ?? 'per datasheet'}.`,
      standard: 'IPC-7711/7721 2.1.1',
    });
    if (mod.toSide && mod.toSide !== mod.side) {
      const vpTxt = mod.transitionViaPt
        ? `(${mod.transitionViaPt.xMm.toFixed(2)}, ${mod.transitionViaPt.yMm.toFixed(2)} mm)`
        : 'designated feedthrough hole';
      steps.push({
        num: n++,
        phase: `Feed Through (${mod.side}→${mod.toSide})`,
        instruction: `Verify feedthrough hole at ${vpTxt} is non-plated (or isolated/same-net!) before passing wire from ${mod.side} to ${mod.toSide}. Install PTFE chafe sleeve and RTV collars on both board faces.`,
        standard: 'NASA-STD-8739.4',
      });
    }
  }
  steps.push({
    num: n++,
    phase: 'Verify',
    instruction: mod.toSide && mod.toSide !== mod.side
      ? `Clean flux residue, verify continuity (and isolation to adjacent nets/planes), perform 10× visual inspection of joints, staking, AND chafe sleeve on BOTH ${mod.side} and ${mod.toSide} faces.`
      : 'Clean flux residue, verify continuity (and isolation to adjacent nets/planes), perform 10× visual inspection of joints and staking.',
    standard: 'IPC-A-610 Class 3',
  });
  steps.push({
    num: n++,
    phase: 'Finish',
    instruction: 'Re-apply conformal coat over stripped pads/mod area and update ECO/traveler record with QA sign-off.',
    standard: 'IPC-7711/7721 2.4.1',
  });
  return steps;
}

/* ----------------------------------------------------- wire gauge auto-size */

export interface WireRecommendationOptions {
  expectedCurrentA: number;
  expectedVoltageV: number;
  lengthMm: number;
  maxVoltageDropMv?: number;
  deratingMode?: 'air' | 'vacuum';
}

export interface WireRecommendationResult {
  wire: AerospaceWireSpec | null;
  deratingFactor: number;
  estimatedDropMv: number;
  note: string;
}

/**
 * Selects the lightest aerospace wire gauge meeting continuous current
 * (with free-air 80% or vacuum/bundled 60% derating), working voltage, and
 * optional max voltage drop (mV).
 */
export function recommendWireSpec(opts: WireRecommendationOptions): WireRecommendationResult {
  const deratingFactor = opts.deratingMode === 'vacuum' ? 0.6 : 0.8;
  const maxDrop = opts.maxVoltageDropMv ?? 250;
  // Sort lightest (highest AWG) first
  const candidates = [...AEROSPACE_WIRES].sort((a, b) => b.awg - a.awg || a.insulationOdMm - b.insulationOdMm);
  for (const w of candidates) {
    const deratedA = w.ampacityA * deratingFactor;
    const dropMv = opts.expectedCurrentA * (opts.lengthMm / 1000) * w.resistanceOhmPerM * 1000;
    if (deratedA >= opts.expectedCurrentA && w.voltageRatingV >= opts.expectedVoltageV && dropMv <= maxDrop) {
      return {
        wire: w,
        deratingFactor,
        estimatedDropMv: dropMv,
        note: `Recommended ${w.spec} (${w.ampacityA} A rated → ${deratedA.toFixed(2)} A derated, est. ${dropMv.toFixed(1)} mV drop).`,
      };
    }
  }
  const heaviest = candidates[candidates.length - 1];
  const dropMv = opts.expectedCurrentA * (opts.lengthMm / 1000) * heaviest.resistanceOhmPerM * 1000;
  return {
    wire: heaviest,
    deratingFactor,
    estimatedDropMv: dropMv,
    note: `No single standard jumper meets all limits; heaviest option ${heaviest.spec} gives ${dropMv.toFixed(1)} mV drop. Consider parallel conductors or busbar.`,
  };
}

/* ----------------------------------------------------- obstacles & routing */

export interface ReworkObstacle {
  id: string;
  label: string;
  kind: 'component' | 'hole';
  side?: 'TOP' | 'BOT';
  minXMm: number;
  minYMm: number;
  maxXMm: number;
  maxYMm: number;
  heightMm?: number;
}

export interface ObstacleHit {
  obstacle: ReworkObstacle;
  segmentIndex: number;
}

function segmentIntersectsRect(
  a: ReworkPoint2D,
  b: ReworkPoint2D,
  r: { minX: number; minY: number; maxX: number; maxY: number },
): boolean {
  // Exact Liang-Barsky slab intersection (cannot miss narrow parts or corner-cuts)
  const dx = b.xMm - a.xMm;
  const dy = b.yMm - a.yMm;
  let t0 = 0;
  let t1 = 1;
  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-12) return q >= 0;
    const t = q / p;
    if (p < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
    return true;
  };
  if (
    !clip(-dx, a.xMm - r.minX) ||
    !clip(dx, r.maxX - a.xMm) ||
    !clip(-dy, a.yMm - r.minY) ||
    !clip(dy, r.maxY - a.yMm)
  ) {
    return false;
  }
  return t1 >= t0;
}

function isPointInsideRect(pt: ReworkPoint2D, r: { minX: number; minY: number; maxX: number; maxY: number }, margin = 0): boolean {
  return (
    pt.xMm >= r.minX - margin &&
    pt.xMm <= r.maxX + margin &&
    pt.yMm >= r.minY - margin &&
    pt.yMm <= r.maxY + margin
  );
}

/**
 * Checks whether a routed polyline collides with board obstacles.
 * Filters by `side` when provided (holes always block both sides).
 * Only the immediate pad-escape sample at `start`/`end` is exempt so a wire
 * anchored to one connector pin cannot plow sideways through the rest of the
 * connector body or adjacent leads.
 */
export function checkRouteObstacles(
  points: readonly ReworkPoint2D[],
  obstacles: readonly ReworkObstacle[],
  side?: 'TOP' | 'BOT',
): ObstacleHit[] {
  if (points.length < 2 || obstacles.length === 0) return [];
  const start = points[0];
  const end = points[points.length - 1];
  const escapeRadiusMm = 0.75;
  const hits: ObstacleHit[] = [];
  const seenIds = new Set<string>();
  for (const obs of obstacles) {
    if (side && obs.kind === 'component' && obs.side && obs.side !== side) continue;
    const r = { minX: obs.minXMm, minY: obs.minYMm, maxX: obs.maxXMm, maxY: obs.maxYMm };
    const startInside = obs.kind === 'component' && isPointInsideRect(start, r, 0.35);
    const endInside = obs.kind === 'component' && isPointInsideRect(end, r, 0.35);
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      if (!startInside && !endInside) {
        if (segmentIntersectsRect(a, b, r)) {
          if (!seenIds.has(obs.id)) {
            seenIds.add(obs.id);
            hits.push({ obstacle: obs, segmentIndex: i });
          }
          break;
        }
      } else {
        // Sample segment: only penalize points that linger inside the body beyond the pad escape radius
        const steps = 14;
        let hitBody = false;
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          const x = a.xMm + (b.xMm - a.xMm) * t;
          const y = a.yMm + (b.yMm - a.yMm) * t;
          const nearStart = Math.hypot(x - start.xMm, y - start.yMm) <= escapeRadiusMm;
          const nearEnd = Math.hypot(x - end.xMm, y - end.yMm) <= escapeRadiusMm;
          if (!nearStart && !nearEnd && x > r.minX && x < r.maxX && y > r.minY && y < r.maxY) {
            hitBody = true;
            break;
          }
        }
        if (hitBody) {
          if (!seenIds.has(obs.id)) {
            seenIds.add(obs.id);
            hits.push({ obstacle: obs, segmentIndex: i });
          }
          break;
        }
      }
    }
  }
  return hits;
}

function simplifyCollinearPoints(pts: ReworkPoint2D[]): ReworkPoint2D[] {
  if (pts.length <= 2) return pts;
  const out: ReworkPoint2D[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = out[out.length - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    const v1x = curr.xMm - prev.xMm;
    const v1y = curr.yMm - prev.yMm;
    const v2x = next.xMm - curr.xMm;
    const v2y = next.yMm - curr.yMm;
    const cross = Math.abs(v1x * v2y - v1y * v2x);
    if (cross > 0.04) {
      out.push(curr);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/**
 * Generates an obstacle-avoiding waypoint path using a fast bounded 2D A*
 * router (orthogonal + 45° diagonals with bend-cost preference for IPC-clean
 * routing), falling back to orthogonal bypass corridors if the grid is blocked.
 */
export function autoRouteAvoidingObstacles(
  mod: ReworkMod,
  obstacles: readonly ReworkObstacle[],
  marginMm = 1.0,
): ReworkPoint2D[] {
  const s = mod.fromPt;
  const e = mod.toPt;
  const sideObs = obstacles.filter((o) => o.kind === 'hole' || !o.side || o.side === mod.side);
  const directCheck = checkRouteObstacles([s, e], sideObs, mod.side);
  if (directCheck.length === 0) return [];

  const spanDist = Math.hypot(e.xMm - s.xMm, e.yMm - s.yMm);
  const pad = Math.max(8, Math.min(20, spanDist * 0.45 + 6));
  const minX = Math.min(s.xMm, e.xMm) - pad;
  const maxX = Math.max(s.xMm, e.xMm) + pad;
  const minY = Math.min(s.yMm, e.yMm) - pad;
  const maxY = Math.max(s.yMm, e.yMm) + pad;
  const wMm = Math.max(4, maxX - minX);
  const hMm = Math.max(4, maxY - minY);

  const maxDim = 68;
  const stepMm = Math.max(0.5, Math.max(wMm, hMm) / maxDim);
  const cols = Math.min(maxDim + 1, Math.ceil(wMm / stepMm) + 1);
  const rows = Math.min(maxDim + 1, Math.ceil(hMm / stepMm) + 1);

  const toGrid = (p: ReworkPoint2D) => ({
    gx: Math.max(0, Math.min(cols - 1, Math.round((p.xMm - minX) / stepMm))),
    gy: Math.max(0, Math.min(rows - 1, Math.round((p.yMm - minY) / stepMm))),
  });
  const toWorld = (gx: number, gy: number): ReworkPoint2D => ({
    xMm: Number((minX + gx * stepMm).toFixed(2)),
    yMm: Number((minY + gy * stepMm).toFixed(2)),
  });

  const startG = toGrid(s);
  const endG = toGrid(e);

  const localObs = sideObs.filter(
    (o) =>
      o.maxXMm + marginMm >= minX &&
      o.minXMm - marginMm <= maxX &&
      o.maxYMm + marginMm >= minY &&
      o.minYMm - marginMm <= maxY,
  );

  const blocked = new Uint8Array(cols * rows);
  for (const obs of localObs) {
    const m = obs.kind === 'hole' ? Math.max(0.6, marginMm * 0.75) : marginMm * 0.65;
    const gx0 = Math.max(0, Math.floor((obs.minXMm - m - minX) / stepMm));
    const gx1 = Math.min(cols - 1, Math.ceil((obs.maxXMm + m - minX) / stepMm));
    const gy0 = Math.max(0, Math.floor((obs.minYMm - m - minY) / stepMm));
    const gy1 = Math.min(rows - 1, Math.ceil((obs.maxYMm + m - minY) / stepMm));
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        blocked[gy * cols + gx] = obs.kind === 'hole' ? 2 : 1;
      }
    }
  }
  blocked[startG.gy * cols + startG.gx] = 0;
  blocked[endG.gy * cols + endG.gx] = 0;

  const total = cols * rows;
  const gScore = new Float32Array(total).fill(Infinity);
  const parent = new Int32Array(total).fill(-1);
  const parentDir = new Int8Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const dirs: ReadonlyArray<[number, number, number]> = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414],
  ];

  const startIdx = startG.gy * cols + startG.gx;
  const endIdx = endG.gy * cols + endG.gx;
  gScore[startIdx] = 0;

  const open: Array<{ idx: number; f: number }> = [
    { idx: startIdx, f: Math.hypot(endG.gx - startG.gx, endG.gy - startG.gy) },
  ];

  let found = false;
  let expanded = 0;
  const maxExpand = 6000;

  while (open.length > 0 && expanded < maxExpand) {
    let bestPos = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestPos].f) bestPos = i;
    }
    const curr = open.splice(bestPos, 1)[0];
    const cIdx = curr.idx;
    if (closed[cIdx]) continue;
    closed[cIdx] = 1;
    expanded++;
    if (cIdx === endIdx) {
      found = true;
      break;
    }
    const cx = cIdx % cols;
    const cy = Math.floor(cIdx / cols);
    const pDir = parentDir[cIdx];

    for (let d = 0; d < dirs.length; d++) {
      const [dx, dy, cost] = dirs[d];
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      const nIdx = ny * cols + nx;
      if (closed[nIdx]) continue;
      // Hard-block occupied obstacle/hole cells (except exact target endpoint)
      if (blocked[nIdx] !== 0 && nIdx !== endIdx) continue;
      // Prevent diagonal corner-cutting through adjacent blocked cells
      if (dx !== 0 && dy !== 0) {
        if (blocked[cy * cols + (cx + dx)] !== 0 || blocked[(cy + dy) * cols + cx] !== 0) {
          continue;
        }
      }
      const bendPenalty = pDir >= 0 && pDir !== d ? 0.35 : 0;
      const tentativeG = gScore[cIdx] + cost + bendPenalty;
      if (tentativeG < gScore[nIdx]) {
        gScore[nIdx] = tentativeG;
        parent[nIdx] = cIdx;
        parentDir[nIdx] = d;
        const h = Math.hypot(endG.gx - nx, endG.gy - ny);
        open.push({ idx: nIdx, f: tentativeG + h });
      }
    }
  }

  if (found) {
    const rawPts: ReworkPoint2D[] = [];
    let cur = endIdx;
    while (cur !== -1 && cur !== startIdx) {
      rawPts.push(toWorld(cur % cols, Math.floor(cur / cols)));
      cur = parent[cur];
    }
    rawPts.reverse();
    const full = simplifyCollinearPoints([s, ...rawPts, e]);
    const wps = full.slice(1, -1);
    const verified = checkRouteObstacles([s, ...wps, e], sideObs, mod.side);
    if (verified.length === 0) return wps;
  }

  const orthoMidX = (s.xMm + e.xMm) / 2;
  let bMinY = Math.min(s.yMm, e.yMm);
  let bMaxY = Math.max(s.yMm, e.yMm);
  let bMinX = Math.min(s.xMm, e.xMm);
  let bMaxX = Math.max(s.xMm, e.xMm);
  for (const h of directCheck) {
    bMinY = Math.min(bMinY, h.obstacle.minYMm - marginMm);
    bMaxY = Math.max(bMaxY, h.obstacle.maxYMm + marginMm);
    bMinX = Math.min(bMinX, h.obstacle.minXMm - marginMm);
    bMaxX = Math.max(bMaxX, h.obstacle.maxXMm + marginMm);
  }
  const candidates: ReworkPoint2D[][] = [
    [{ xMm: e.xMm, yMm: s.yMm }],
    [{ xMm: s.xMm, yMm: e.yMm }],
    [{ xMm: orthoMidX, yMm: s.yMm }, { xMm: orthoMidX, yMm: e.yMm }],
    [{ xMm: s.xMm, yMm: bMaxY }, { xMm: e.xMm, yMm: bMaxY }],
    [{ xMm: s.xMm, yMm: bMinY }, { xMm: e.xMm, yMm: bMinY }],
    [{ xMm: bMinX, yMm: s.yMm }, { xMm: bMinX, yMm: e.yMm }],
    [{ xMm: bMaxX, yMm: s.yMm }, { xMm: bMaxX, yMm: e.yMm }],
  ];
  const pathLen = (wps: ReworkPoint2D[]) => {
    const full = [s, ...wps, e];
    let len = 0;
    for (let i = 0; i < full.length - 1; i++) len += Math.hypot(full[i + 1].xMm - full[i].xMm, full[i + 1].yMm - full[i].yMm);
    return len;
  };
  let best: { wps: ReworkPoint2D[]; hits: number; len: number } | null = null;
  for (const wps of candidates) {
    const hits = checkRouteObstacles([s, ...wps, e], sideObs, mod.side).length;
    const len = pathLen(wps);
    if (!best || hits < best.hits || (hits === best.hits && len < best.len)) {
      best = { wps, hits, len };
    }
  }
  return best?.wps ?? [];
}

export interface AutoRouteResult {
  status: 'clear' | 'detour' | 'blocked';
  waypoints: ReworkPoint2D[];
  remainingHits: number;
}

/**
 * Runs obstacle-avoiding routing and post-validates the final polyline so
 * callers can distinguish a direct clear path, a verified detour, and an
 * enclosed/blocked route instead of silently passing through bodies.
 */
export function autoRouteWithStatus(
  mod: ReworkMod,
  obstacles: readonly ReworkObstacle[],
  marginMm = 1.0,
): AutoRouteResult {
  const isThrough = Boolean(mod.toSide && mod.toSide !== mod.side && mod.transitionViaPt);
  if (isThrough && mod.transitionViaPt && mod.toSide) {
    const vp = mod.transitionViaPt;
    const leg1Hits = checkRouteObstacles([mod.fromPt, vp], obstacles, mod.side).length;
    const leg2Hits = checkRouteObstacles([vp, mod.toPt], obstacles, mod.toSide).length;
    if (leg1Hits + leg2Hits === 0) {
      return { status: 'clear', waypoints: [vp], remainingHits: 0 };
    }
    const leg1Wps = autoRouteAvoidingObstacles({ ...mod, toPt: vp, toSide: undefined, transitionViaPt: undefined }, obstacles, marginMm);
    const leg2Wps = autoRouteAvoidingObstacles({ ...mod, fromPt: vp, side: mod.toSide, toSide: undefined, transitionViaPt: undefined }, obstacles, marginMm);
    const combined = [...leg1Wps, vp, ...leg2Wps];
    const rem1 = checkRouteObstacles([mod.fromPt, ...leg1Wps, vp], obstacles, mod.side).length;
    const rem2 = checkRouteObstacles([vp, ...leg2Wps, mod.toPt], obstacles, mod.toSide).length;
    return {
      status: rem1 + rem2 === 0 ? 'detour' : 'blocked',
      waypoints: combined,
      remainingHits: rem1 + rem2,
    };
  }
  const sideObs = obstacles.filter((o) => o.kind === 'hole' || !o.side || o.side === mod.side);
  const directHits = checkRouteObstacles([mod.fromPt, mod.toPt], sideObs, mod.side).length;
  if (directHits === 0) {
    return { status: 'clear', waypoints: [], remainingHits: 0 };
  }
  const waypoints = autoRouteAvoidingObstacles(mod, obstacles, marginMm);
  const remainingHits = checkRouteObstacles([mod.fromPt, ...waypoints, mod.toPt], sideObs, mod.side).length;
  return {
    status: remainingHits === 0 ? 'detour' : 'blocked',
    waypoints,
    remainingHits,
  };
}

/* ------------------------------------------------- rounded fillets & badges */

export interface RouteCornerInfo {
  point: ReworkPoint2D;
  angleDeg: number;
  sharp: boolean;
}

export function computeRouteCorners(points: readonly ReworkPoint2D[]): RouteCornerInfo[] {
  const out: RouteCornerInfo[] = [];
  for (let i = 1; i < points.length - 1; i++) {
    const ax = points[i - 1].xMm - points[i].xMm;
    const ay = points[i - 1].yMm - points[i].yMm;
    const bx = points[i + 1].xMm - points[i].xMm;
    const by = points[i + 1].yMm - points[i].yMm;
    const magA = Math.hypot(ax, ay);
    const magB = Math.hypot(bx, by);
    if (magA < 1e-4 || magB < 1e-4) continue;
    const cos = Math.max(-1, Math.min(1, (ax * bx + ay * by) / (magA * magB)));
    const angleDeg = (Math.acos(cos) * 180) / Math.PI;
    out.push({ point: points[i], angleDeg, sharp: angleDeg < 85 });
  }
  return out;
}

/**
 * Generates an SVG path `d` string with smooth quadratic corner fillets
 * representing IPC-7711/7721 minimum bend radius dressing.
 */
export function buildFilletedSvgPath(
  svgPoints: ReadonlyArray<{ x: number; y: number }>,
  radiusPx: number,
): string {
  if (svgPoints.length === 0) return '';
  if (svgPoints.length === 1) return `M ${svgPoints[0].x.toFixed(1)} ${svgPoints[0].y.toFixed(1)}`;
  if (svgPoints.length === 2 || radiusPx <= 0.1) {
    return svgPoints
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
  }
  const cmds: string[] = [`M ${svgPoints[0].x.toFixed(1)} ${svgPoints[0].y.toFixed(1)}`];
  for (let i = 1; i < svgPoints.length - 1; i++) {
    const prev = svgPoints[i - 1];
    const curr = svgPoints[i];
    const next = svgPoints[i + 1];
    const dx1 = prev.x - curr.x;
    const dy1 = prev.y - curr.y;
    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    const len1 = Math.hypot(dx1, dy1);
    const len2 = Math.hypot(dx2, dy2);
    if (len1 < 1e-3 || len2 < 1e-3) continue;
    const r = Math.min(radiusPx, len1 * 0.45, len2 * 0.45);
    const p1x = curr.x + (dx1 / len1) * r;
    const p1y = curr.y + (dy1 / len1) * r;
    const p2x = curr.x + (dx2 / len2) * r;
    const p2y = curr.y + (dy2 / len2) * r;
    cmds.push(`L ${p1x.toFixed(1)} ${p1y.toFixed(1)}`);
    cmds.push(`Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${p2x.toFixed(1)} ${p2y.toFixed(1)}`);
  }
  const last = svgPoints[svgPoints.length - 1];
  cmds.push(`L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`);
  return cmds.join(' ');
}

/* ----------------------------------------------------- net bridge conflict */

export { checkNetBridgeWarning };
export type { NetBridgeWarning };

/* ------------------------------------------------------ cut-list & duplicate */

export interface CutListGroup {
  spec: string;
  colorHex: string;
  count: number;
  totalMm: number;
}

export interface ReworkCutListSummary {
  totalMods: number;
  totalComponents: number;
  passCount: number;
  warnCount: number;
  failCount: number;
  wireGroups: CutListGroup[];
}

export function summarizeReworkCutList(mods: readonly ReworkMod[]): ReworkCutListSummary {
  const groups = new Map<string, CutListGroup>();
  let totalComponents = 0;
  let passCount = 0;
  let warnCount = 0;
  let failCount = 0;

  for (const mod of mods) {
    totalComponents += mod.components.length;
    const res = evaluateReworkCompliance(mod);
    if (res.status === 'pass') passCount++;
    else if (res.status === 'warn') warnCount++;
    else failCount++;

    if (mod.kind !== 'deadbug' && mod.kind !== 'remove-component') {
      const key = `${res.wire.spec}|${mod.wireColorHex}`;
      const existing = groups.get(key) ?? {
        spec: res.wire.spec,
        colorHex: mod.wireColorHex,
        count: 0,
        totalMm: 0,
      };
      existing.count += 1;
      existing.totalMm += res.route.totalWithSlackMm;
      groups.set(key, existing);
    }
  }

  return {
    totalMods: mods.length,
    totalComponents,
    passCount,
    warnCount,
    failCount,
    wireGroups: [...groups.values()].sort((a, b) => b.totalMm - a.totalMm),
  };
}

export function duplicateReworkMod(source: ReworkMod, nextIndex: number, preserveLiftedLeads = false): ReworkMod {
  const offset = 3.0;
  return {
    ...source,
    id: `mod-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    label: `W${nextIndex}`,
    fromPt: { xMm: Number((source.fromPt.xMm + offset).toFixed(2)), yMm: Number((source.fromPt.yMm + offset).toFixed(2)) },
    toPt: { xMm: Number((source.toPt.xMm + offset).toFixed(2)), yMm: Number((source.toPt.yMm + offset).toFixed(2)) },
    fromTerminationMode: preserveLiftedLeads ? source.fromTerminationMode : 'pad-with-lead',
    toTerminationMode: preserveLiftedLeads ? source.toTerminationMode : 'pad-with-lead',
    fromHeatshrink: preserveLiftedLeads ? source.fromHeatshrink : false,
    toHeatshrink: preserveLiftedLeads ? source.toHeatshrink : false,
    cutPt: undefined,
    customBondPoints: undefined,
    waypoints: source.waypoints.map((wp) => ({ xMm: wp.xMm + offset, yMm: wp.yMm + offset })),
    components: source.components.map((c, i) => ({
      ...c,
      id: `rc-${Date.now()}-${i}-${Math.floor(Math.random() * 1000)}`,
      refDes: `${c.refDes}_COPY`,
    })),
    createdAt: new Date().toISOString(),
  };
}

/** Computes minimum arch height (liftHeightMm) needed to clear the tallest obstacle crossed by a route. */
export function computeAutoClearLiftMm(
  points: readonly ReworkPoint2D[],
  obstacles: readonly ReworkObstacle[],
  side: 'TOP' | 'BOT',
  wireOdMm = 0.56,
  clearanceMm = 0.35,
): { liftHeightMm: number; maxObstacleHeightMm: number; clearedCount: number } {
  const hits = checkRouteObstacles(points, obstacles, side);
  let maxH = 0;
  for (const h of hits) {
    const obsH = h.obstacle.heightMm ?? 0;
    if (obsH > maxH) maxH = obsH;
  }
  if (maxH <= 0) return { liftHeightMm: 0, maxObstacleHeightMm: 0, clearedCount: hits.length };
  const recommended = Math.min(8, Number((maxH + clearanceMm + wireOdMm * 0.5).toFixed(2)));
  return { liftHeightMm: recommended, maxObstacleHeightMm: maxH, clearedCount: hits.length };
}

export interface ContinuityCheckRow {
  modLabel: string;
  checkType: 'Continuity' | 'Isolation' | 'Series Part';
  probeA: string;
  probeB: string;
  expected: string;
  notes: string;
}

/** Builds a pre-power DMM buzz-out / continuity & isolation matrix for visible rework mods. */
export function buildContinuityMatrix(allMods: readonly ReworkMod[]): ContinuityCheckRow[] {
  const rows: ContinuityCheckRow[] = [];
  for (const m of visibleReworkMods(allMods)) {
    if (unresolvedReworkTargets(m).length > 0) continue;
    const fromLbl = m.fromDisplayLabel || m.fromTarget.replace(/^(pin|comp|via|hole)\//i, '') || 'A';
    const toLbl = m.toDisplayLabel || m.toTarget.replace(/^(pin|comp|via|hole)\//i, '') || 'B';
    if (m.kind === 'remove-component') {
      rows.push({
        modLabel: m.label,
        checkType: 'Isolation',
        probeA: `${fromLbl} pad 1`,
        probeB: `${fromLbl} pad 2`,
        expected: 'Verify OPEN (check parallel paths)',
        notes: 'Confirm DNP part removed & zero bridges; parallel caps/ICs/planes may read finite Ω',
      });
      continue;
    }
    const res = evaluateReworkCompliance(m);
    if (m.cutTraceRequired) {
      rows.push({
        modLabel: m.label,
        checkType: 'Isolation',
        probeA: `Cut side 1 (${fromLbl})`,
        probeB: 'Cut side 2 (orig net)',
        expected: 'Verify OPEN (> 10 MΩ)',
        notes: m.cutPt ? `At (${m.cutPt.xMm.toFixed(1)}, ${m.cutPt.yMm.toFixed(1)} mm) — confirm copper trace severed & ≥0.5 mm gap` : 'Verify trace cut cleanly before wiring',
      });
    }
    if (m.fromTerminationMode === 'lifted-lead' || m.fromTerminationMode === 'pad-lead-lifted') {
      rows.push({
        modLabel: m.label,
        checkType: 'Isolation',
        probeA: `${fromLbl} lifted lead`,
        probeB: `${fromLbl} vacated pad`,
        expected: 'OPEN (> 10 MΩ)',
        notes: 'Confirm lifted lead is electrically isolated from vacated pad',
      });
    }
    if (m.toTerminationMode === 'lifted-lead' || m.toTerminationMode === 'pad-lead-lifted') {
      rows.push({
        modLabel: m.label,
        checkType: 'Isolation',
        probeA: `${toLbl} lifted lead`,
        probeB: `${toLbl} vacated pad`,
        expected: 'OPEN (> 10 MΩ)',
        notes: 'Confirm lifted lead is electrically isolated from vacated pad',
      });
    }
    if (m.kind !== 'deadbug') {
      const rOhm = res.wireResistanceOhm;
      rows.push({
        modLabel: m.label,
        checkType: m.components.length > 0 ? 'Series Part' : 'Continuity',
        probeA: fromLbl,
        probeB: toLbl,
        expected: m.components.length > 0
          ? `≈ ${m.components.map((c) => c.value).join(' + ')}`
          : `< 1 Ω (typ. ${(rOhm * 1000).toFixed(0)} mΩ)`,
        notes: `${res.wire.spec}, ${res.route.totalWithSlackMm.toFixed(1)} mm${m.toSide && m.toSide !== m.side ? ` (${m.side}→${m.toSide} via)` : ''}`,
      });
    }
  }
  return rows;
}

/* ------------------------------------------- embedded SVG & HTML traveler */

function escXml(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface RouteSvgOptions {
  /** 'board' fits the whole PCB outline with a rework callout box; 'zone' zooms tightly onto placed mods with a mm grid. */
  mode?: 'board' | 'zone';
  /** Draw a dashed cyan callout box around the rework region when mode === 'board'. */
  showCallout?: boolean;
}

export function buildRouteSvgMarkup(
  mods: readonly ReworkMod[],
  outlinePts: ReadonlyArray<{ x: number; y: number }> = [],
  width = 560,
  height = 280,
  options: RouteSvgOptions = {},
): string {
  const mode = options.mode ?? 'board';
  const pad = mode === 'zone' ? 30 : 22;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const expand = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };

  let rwMinX = Infinity;
  let rwMinY = Infinity;
  let rwMaxX = -Infinity;
  let rwMaxY = -Infinity;
  const expandRw = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    rwMinX = Math.min(rwMinX, x);
    rwMinY = Math.min(rwMinY, y);
    rwMaxX = Math.max(rwMaxX, x);
    rwMaxY = Math.max(rwMaxY, y);
  };

  const placedMods = mods.filter((m) => m.visible && isModPlaced(m));
  for (const m of placedMods) {
    expandRw(m.fromPt.xMm, m.fromPt.yMm);
    if (m.kind !== 'remove-component') expandRw(m.toPt.xMm, m.toPt.yMm);
    for (const wp of m.waypoints) expandRw(wp.xMm, wp.yMm);
    if (m.transitionViaPt) expandRw(m.transitionViaPt.xMm, m.transitionViaPt.yMm);
  }

  if (mode === 'zone' && Number.isFinite(rwMinX)) {
    const rawSpan = Math.max(rwMaxX - rwMinX, rwMaxY - rwMinY, 4);
    const margin = Math.max(2.5, rawSpan * 0.24);
    minX = rwMinX - margin;
    maxX = rwMaxX + margin;
    minY = rwMinY - margin;
    maxY = rwMaxY + margin;
  } else {
    for (const p of outlinePts) expand(p.x, p.y);
    if (Number.isFinite(rwMinX)) {
      expand(rwMinX, rwMinY);
      expand(rwMaxX, rwMaxY);
    }
  }

  if (!Number.isFinite(minX)) {
    minX = 0; minY = 0; maxX = 60; maxY = 40;
  }
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
  const offX = (width - spanX * scale) / 2;
  const offY = (height - spanY * scale) / 2;
  const toSvg = (x: number, y: number) => ({ x: offX + (x - minX) * scale, y: height - (offY + (y - minY) * scale) });

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" style="display:block;max-width:100%;height:auto">`,
    `<rect width="${width}" height="${height}" fill="#0f172a" rx="6"/>`,
  ];

  // Subtle mm grid for zoomed rework zone view
  if (mode === 'zone') {
    const maxSpan = Math.max(spanX, spanY);
    const step = maxSpan <= 18 ? 1 : maxSpan <= 40 ? 2 : maxSpan <= 90 ? 5 : 10;
    const gx0 = Math.floor(minX / step) * step;
    const gy0 = Math.floor(minY / step) * step;
    for (let x = gx0; x <= maxX; x += step) {
      const s1 = toSvg(x, minY);
      const s2 = toSvg(x, maxY);
      parts.push(`<line x1="${s1.x.toFixed(1)}" y1="${s1.y.toFixed(1)}" x2="${s2.x.toFixed(1)}" y2="${s2.y.toFixed(1)}" stroke="#1e293b" stroke-width="1"/>`);
    }
    for (let y = gy0; y <= maxY; y += step) {
      const s1 = toSvg(minX, y);
      const s2 = toSvg(maxX, y);
      parts.push(`<line x1="${s1.x.toFixed(1)}" y1="${s1.y.toFixed(1)}" x2="${s2.x.toFixed(1)}" y2="${s2.y.toFixed(1)}" stroke="#1e293b" stroke-width="1"/>`);
    }
    parts.push(`<text x="${width - 10}" y="${height - 8}" text-anchor="end" fill="#64748b" font-family="monospace" font-size="8.5">grid ${step} mm · span ${spanX.toFixed(1)}×${spanY.toFixed(1)} mm</text>`);
  }

  if (outlinePts.length >= 3) {
    const poly = outlinePts.map((p) => { const s = toSvg(p.x, p.y); return `${s.x.toFixed(1)},${s.y.toFixed(1)}`; }).join(' ');
    parts.push(`<polygon points="${poly}" fill="#1e293b" stroke="#475569" stroke-width="1.4"/>`);
  }

  if (mode === 'board' && options.showCallout && Number.isFinite(rwMinX)) {
    const p1 = toSvg(rwMinX - 2, rwMaxY + 2);
    const p2 = toSvg(rwMaxX + 2, rwMinY - 2);
    const cw = Math.max(14, p2.x - p1.x);
    const ch = Math.max(14, p2.y - p1.y);
    const cx = p1.x - (cw - (p2.x - p1.x)) / 2;
    const cy = p1.y - (ch - (p2.y - p1.y)) / 2;
    parts.push(`<rect x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" width="${cw.toFixed(1)}" height="${ch.toFixed(1)}" rx="3" fill="#22d3ee" fill-opacity="0.12" stroke="#22d3ee" stroke-width="1.5" stroke-dasharray="4 2"/>`);
  }

  const showLabels = mode === 'zone' || !options.showCallout;

  for (const m of placedMods) {
    if (m.kind === 'remove-component') {
      const p = toSvg(m.fromPt.xMm, m.fromPt.yMm);
      parts.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="7" fill="#881337" fill-opacity="0.75" stroke="#fb7185" stroke-width="1.4"/>`);
      parts.push(`<line x1="${(p.x - 3.5).toFixed(1)}" y1="${(p.y - 3.5).toFixed(1)}" x2="${(p.x + 3.5).toFixed(1)}" y2="${(p.y + 3.5).toFixed(1)}" stroke="#ffe4e6" stroke-width="1.6"/>`);
      parts.push(`<line x1="${(p.x + 3.5).toFixed(1)}" y1="${(p.y - 3.5).toFixed(1)}" x2="${(p.x - 3.5).toFixed(1)}" y2="${(p.y + 3.5).toFixed(1)}" stroke="#ffe4e6" stroke-width="1.6"/>`);
      if (showLabels) parts.push(`<text x="${(p.x + 9).toFixed(1)}" y="${(p.y + 3).toFixed(1)}" fill="#fecdd3" font-family="monospace" font-size="9.5" font-weight="700">${escXml(m.label)} DNP</text>`);
      continue;
    }
    const route = buildReworkRoute(m);
    const wire = resolveWireSpec(m.wire);
    if (m.kind !== 'deadbug') {
      const filletedMm = buildReworkFilletedCenterline(route.points, Math.max(0.8, wire.minBendRadiusMm), 8);
      const d = filletedMm
        .map((p, i) => {
          const s = toSvg(p.xMm, p.yMm);
          return `${i === 0 ? 'M' : 'L'}${s.x.toFixed(1)},${s.y.toFixed(1)}`;
        })
        .join(' ');
      parts.push(`<path d="${d}" fill="none" stroke="#020617" stroke-width="${mode === 'zone' ? 6.5 : 5}" stroke-linecap="round" stroke-linejoin="round"/>`);
      parts.push(`<path d="${d}" fill="none" stroke="${escXml(m.wireColorHex || '#f8fafc')}" stroke-width="${mode === 'zone' ? 3.2 : 2.4}" stroke-linecap="round" stroke-linejoin="round"/>`);
      if (m.customBondPoints && m.customBondPoints.length > 0) {
        for (const bp of m.customBondPoints) {
          const s = toSvg(bp.xMm, bp.yMm);
          const r = mode === 'zone' ? 4.2 : 3.2;
          if (bp.kind === 'strain-relief') {
            parts.push(`<polygon points="${s.x.toFixed(1)},${(s.y - r).toFixed(1)} ${(s.x + r).toFixed(1)},${s.y.toFixed(1)} ${s.x.toFixed(1)},${(s.y + r).toFixed(1)} ${(s.x - r).toFixed(1)},${s.y.toFixed(1)}" fill="#14b8a6" stroke="#020617" stroke-width="1"/>`);
          } else if (bp.kind === 'tie-down') {
            parts.push(`<rect x="${(s.x - r * 0.85).toFixed(1)}" y="${(s.y - r * 0.85).toFixed(1)}" width="${(r * 1.7).toFixed(1)}" height="${(r * 1.7).toFixed(1)}" fill="#38bdf8" stroke="#020617" stroke-width="1"/>`);
          } else {
            parts.push(`<circle cx="${s.x.toFixed(1)}" cy="${s.y.toFixed(1)}" r="${r}" fill="#10b981" stroke="#020617" stroke-width="1"/>`);
          }
        }
      } else {
        for (const bp of route.bondPoints) {
          const s = toSvg(bp.xMm, bp.yMm);
          parts.push(`<circle cx="${s.x.toFixed(1)}" cy="${s.y.toFixed(1)}" r="${mode === 'zone' ? 4 : 3}" fill="#10b981" stroke="#020617" stroke-width="1"/>`);
        }
      }
      if (m.cutTraceRequired && m.cutPt) {
        const cp = toSvg(m.cutPt.xMm, m.cutPt.yMm);
        parts.push(`<circle cx="${cp.x.toFixed(1)}" cy="${cp.y.toFixed(1)}" r="6" fill="#450a0a" stroke="#f43f5e" stroke-width="1.6"/>`);
        parts.push(`<line x1="${(cp.x - 3.5).toFixed(1)}" y1="${(cp.y - 3.5).toFixed(1)}" x2="${(cp.x + 3.5).toFixed(1)}" y2="${(cp.y + 3.5).toFixed(1)}" stroke="#fecdd3" stroke-width="1.8"/>`);
        parts.push(`<line x1="${(cp.x + 3.5).toFixed(1)}" y1="${(cp.y - 3.5).toFixed(1)}" x2="${(cp.x - 3.5).toFixed(1)}" y2="${(cp.y + 3.5).toFixed(1)}" stroke="#fecdd3" stroke-width="1.8"/>`);
        if (showLabels) parts.push(`<text x="${(cp.x + 8).toFixed(1)}" y="${(cp.y + 3).toFixed(1)}" fill="#fda4af" font-family="monospace" font-size="8.5" font-weight="700">CUT</text>`);
      }
      if (m.toSide && m.toSide !== m.side && m.transitionViaPt) {
        const vp = toSvg(m.transitionViaPt.xMm, m.transitionViaPt.yMm);
        parts.push(`<circle cx="${vp.x.toFixed(1)}" cy="${vp.y.toFixed(1)}" r="6" fill="#0f172a" stroke="#e879f9" stroke-width="1.6" stroke-dasharray="2 1.5"/>`);
        if (showLabels) parts.push(`<text x="${(vp.x + 8).toFixed(1)}" y="${(vp.y + 3).toFixed(1)}" fill="#f0abfc" font-family="monospace" font-size="8.5" font-weight="700">VIA ${escXml(m.side)}→${escXml(m.toSide)}</text>`);
      }
    }
    const st = toSvg(m.fromPt.xMm, m.fromPt.yMm);
    const en = toSvg(m.toPt.xMm, m.toPt.yMm);
    const fromShort = m.fromDisplayLabel || m.fromTarget.replace(/^(pin|comp|via|hole)\//i, '') || 'A';
    const toShort = m.toDisplayLabel || m.toTarget.replace(/^(pin|comp|via|hole)\//i, '') || 'B';
    const aLifted = m.fromTerminationMode === 'lifted-lead' || m.fromTerminationMode === 'lifted-lead-and-pad';
    const bLifted = m.toTerminationMode === 'lifted-lead' || m.toTerminationMode === 'lifted-lead-and-pad';
    const aLeadLiftOnly = m.fromTerminationMode === 'pad-lead-lifted';
    const bLeadLiftOnly = m.toTerminationMode === 'pad-lead-lifted';
    const aHs = aLifted && m.fromHeatshrink ? ' HS' : aLeadLiftOnly ? ' (lift)' : '';
    const bHs = bLifted && m.toHeatshrink ? ' HS' : bLeadLiftOnly ? ' (lift)' : '';
    if (aLifted || aLeadLiftOnly) parts.push(`<line x1="${st.x.toFixed(1)}" y1="${st.y.toFixed(1)}" x2="${(st.x - 8).toFixed(1)}" y2="${(st.y - 6).toFixed(1)}" stroke="${aHs === ' HS' ? '#f59e0b' : '#cbd5e1'}" stroke-width="${aHs === ' HS' ? 3 : 1.6}" stroke-linecap="round"/>`);
    if (bLifted || bLeadLiftOnly) parts.push(`<line x1="${en.x.toFixed(1)}" y1="${en.y.toFixed(1)}" x2="${(en.x + 8).toFixed(1)}" y2="${(en.y - 6).toFixed(1)}" stroke="${bHs === ' HS' ? '#f59e0b' : '#cbd5e1'}" stroke-width="${bHs === ' HS' ? 3 : 1.6}" stroke-linecap="round"/>`);
    parts.push(`<circle cx="${st.x.toFixed(1)}" cy="${st.y.toFixed(1)}" r="${mode === 'zone' ? 5 : 4}" fill="${aLifted ? '#0f172a' : '#f59e0b'}" stroke="#f59e0b" stroke-width="1.5"/>`);
    parts.push(`<circle cx="${en.x.toFixed(1)}" cy="${en.y.toFixed(1)}" r="${mode === 'zone' ? 5 : 4}" fill="${bLifted ? '#0f172a' : '#22d3ee'}" stroke="#22d3ee" stroke-width="1.5"/>`);
    if (showLabels) {
      parts.push(`<text x="${(st.x + 7).toFixed(1)}" y="${(st.y - 6).toFixed(1)}" fill="#fde68a" font-family="monospace" font-size="${mode === 'zone' ? 10.5 : 9.5}" font-weight="700">${escXml(m.label)}·${escXml(fromShort)}${aHs}</text>`);
      parts.push(`<text x="${(en.x + 7).toFixed(1)}" y="${(en.y - 6).toFixed(1)}" fill="#67e8f9" font-family="monospace" font-size="${mode === 'zone' ? 10.5 : 9.5}" font-weight="700">${escXml(m.label)}·${escXml(toShort)}${bHs}</text>`);
    }
    if (m.components.length > 0) {
      const mid = toSvg(route.midpoint.xMm, route.midpoint.yMm);
      parts.push(`<rect x="${(mid.x - 18).toFixed(1)}" y="${(mid.y - 8).toFixed(1)}" width="36" height="16" rx="2" fill="#451a03" stroke="#f59e0b" stroke-width="1.2"/>`);
      parts.push(`<text x="${mid.x.toFixed(1)}" y="${(mid.y + 3).toFixed(1)}" text-anchor="middle" fill="#fde68a" font-family="monospace" font-size="8.5" font-weight="700">${escXml(m.components[0].refDes || 'MOD')}</text>`);
    }
  }
  parts.push('</svg>');
  return parts.join('');
}

export interface ReworkTravelerSnapshot {
  label: string;
  caption?: string;
  dataUrl: string;
}

export function exportReworkHtml(
  boardName: string,
  allMods: readonly ReworkMod[],
  outlinePts: ReadonlyArray<{ x: number; y: number }> = [],
  snapshots: readonly ReworkTravelerSnapshot[] = [],
): string {
  const mods = visibleReworkMods(allMods);
  const summary = summarizeReworkCutList(mods);
  const dmmRows = buildContinuityMatrix(mods);
  const locatorSvg = buildRouteSvgMarkup(mods, outlinePts, 240, 260, { mode: 'board', showCallout: true });
  const zoneSvg = buildRouteSvgMarkup(mods, outlinePts, 660, 260, { mode: 'zone' });
  const snapshotHtml = snapshots.length > 0
    ? `<section class="card"><h2>3D Reference Views</h2><div class="snaps">${snapshots
        .map((s) => `<figure><img src="${s.dataUrl}" alt="${escXml(s.label)}"/><figcaption><strong>${escXml(s.label)}</strong>${s.caption ? ` — ${escXml(s.caption)}` : ''}</figcaption></figure>`)
        .join('')}</div></section>`
    : '';
  const dmmHtml = dmmRows.length > 0
    ? `<section class="card"><h2>Pre-Power DMM Continuity / Isolation Matrix</h2><table><thead><tr><th>Check</th><th>Mod</th><th>Type</th><th>Probe A</th><th>Probe B</th><th>Expected</th><th>Notes</th></tr></thead><tbody>${dmmRows
        .map((r) => `<tr><td>&#9744;</td><td><strong>${escXml(r.modLabel)}</strong></td><td>${escXml(r.checkType)}</td><td><code>${escXml(r.probeA)}</code></td><td><code>${escXml(r.probeB)}</code></td><td><strong>${escXml(r.expected)}</strong></td><td>${escXml(r.notes)}</td></tr>`)
        .join('')}</tbody></table></section>`
    : '';
  const modSections = mods.map((m, idx) => {
    const res = evaluateReworkCompliance(m);
    const steps = generateTechnicianSteps(m);
    const fromLbl = m.fromDisplayLabel || (m.fromTarget ? m.fromTarget.replace(/^(pin|comp|via|hole)\//i, '') : `${m.fromPt.xMm}, ${m.fromPt.yMm} mm`);
    const toLbl = m.toDisplayLabel || (m.toTarget ? m.toTarget.replace(/^(pin|comp|via|hole)\//i, '') : `${m.toPt.xMm}, ${m.toPt.yMm} mm`);
    const modZoneSvg = buildRouteSvgMarkup([m], outlinePts, 420, 220, { mode: 'zone' });
    const modSnap = snapshots.find((s) => s.label === m.label || s.label.startsWith(`${m.label} (`));
    const modVisuals = modSnap
      ? `<div class="pair"><figure>${modZoneSvg}<figcaption>2D close-up — ${escXml(m.label)}</figcaption></figure><figure><img src="${modSnap.dataUrl}" alt="${escXml(modSnap.label)}"/><figcaption>${escXml(modSnap.label)}${modSnap.caption ? ` — ${escXml(modSnap.caption)}` : ''}</figcaption></figure></div>`
      : `<div class="pair-single"><figure>${modZoneSvg}<figcaption>2D close-up — ${escXml(m.label)}</figcaption></figure></div>`;
    const stepRows = steps
      .map((s) => `<tr><td>&#9744; ${s.num}</td><td><strong>${escXml(s.phase)}</strong></td><td>${escXml(s.instruction)}</td><td>${escXml(s.standard)}</td></tr>`)
      .join('');
    const checkRows = res.checks
      .map((c) => `<li><strong>[${c.severity.toUpperCase()}]</strong> ${escXml(c.title)} <em>(${escXml(c.standard)})</em> — ${escXml(c.detail)}</li>`)
      .join('');
    const detailLine = m.kind === 'remove-component'
      ? `<p><strong>Remove / Depopulate (DNP):</strong> <code>${escXml(fromLbl)}</code></p>`
      : (() => {
          const termTag = (tm?: ReworkTerminationMode, hs?: boolean) => {
            const meta = TERMINATION_MODES.find((t) => t.id === (tm ?? 'pad-with-lead')) ?? TERMINATION_MODES[0];
            return `${meta.shortLabel}${hs && (tm === 'lifted-lead' || tm === 'lifted-lead-and-pad') ? ' + HS' : ''}`;
          };
          return `<p><strong>From:</strong> <code>${escXml(fromLbl)}</code> <em>(${escXml(termTag(m.fromTerminationMode, m.fromHeatshrink))})</em> &rarr; <strong>To:</strong> <code>${escXml(toLbl)}</code> <em>(${escXml(termTag(m.toTerminationMode, m.toHeatshrink))})</em></p>`;
        })() +
        (m.kind !== 'deadbug'
          ? `<p><strong>Wire:</strong> ${escXml(res.wire.spec)} · <strong>Cut length (incl. ${m.slackPct}% slack):</strong> ${res.route.totalWithSlackMm.toFixed(1)} mm · <strong>Min bend radius:</strong> &ge; ${res.wire.minBendRadiusMm.toFixed(1)} mm · <strong>Bond points:</strong> ${res.route.bondPoints.length}</p>`
          : '');
    return `
      <section class="card">
        <h2>${idx + 1}. ${escXml(m.label)} — ${escXml(m.kind)} (${escXml(m.side)}${m.toSide && m.toSide !== m.side ? `→${escXml(m.toSide)}` : ''}) <span class="badge ${res.status}">${res.status.toUpperCase()}</span></h2>
        ${detailLine}
        ${m.components.length ? `<p><strong>Added Parts:</strong> ${m.components.map((c) => `<code>${escXml(c.refDes)}</code> ${escXml(c.value)} (${escXml(c.pkg)}, ${escXml(c.mountMethod)}, MPN: ${escXml(c.partNumber || 'TBD')})`).join('; ')}</p>` : ''}
        ${modVisuals}
        <h3>IPC Compliance</h3>
        <ul>${checkRows}</ul>
        <h3>Technician Sign-Off Checklist</h3>
        <table><thead><tr><th>Step</th><th>Phase</th><th>Action</th><th>Standard</th></tr></thead><tbody>${stepRows}</tbody></table>
      </section>`;
  }).join('');

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"/><title>Rework Traveler — ${escXml(boardName)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 24px; line-height: 1.45; }
  h1 { margin: 0 0 4px; font-size: 20px; }
  .meta { color: #475569; font-size: 12px; margin-bottom: 16px; }
  .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px; margin: 14px 0; page-break-inside: avoid; }
  .badge { font-size: 10px; padding: 2px 6px; border-radius: 4px; vertical-align: middle; margin-left: 6px; color: #fff; }
  .badge.pass { background: #059669; } .badge.warn { background: #d97706; } .badge.fail { background: #e11d48; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 6px; }
  th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; }
  th { background: #f1f5f9; }
  code { background: #f1f5f9; padding: 1px 4px; border-radius: 3px; font-size: 11px; }
  .cutlist { font-size: 12px; margin: 10px 0 18px; }
  .maps2d { display: grid; grid-template-columns: 240px 1fr; gap: 12px; align-items: start; margin-top: 8px; }
  .maps2d figure, .pair figure, .pair-single figure { margin: 0; }
  .maps2d figcaption, .pair figcaption, .pair-single figcaption { font-size: 11px; color: #475569; margin-top: 4px; }
  .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; align-items: start; margin: 10px 0; }
  .pair img { display: block; width: 100%; height: auto; border-radius: 6px; border: 1px solid #cbd5e1; background: #0f172a; }
  .snaps { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 12px; margin-top: 8px; }
  .snaps figure { margin: 0; border: 1px solid #cbd5e1; border-radius: 6px; overflow: hidden; background: #0f172a; color: #f8fafc; }
  .snaps img { display: block; width: 100%; height: auto; }
  .snaps figcaption { padding: 6px 8px; font-size: 11px; }
  .signoff { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin-top: 12px; font-size: 11px; color: #334155; }
  .signoff div { border-top: 1px solid #475569; padding-top: 4px; margin-top: 22px; }
  @media (max-width: 720px) { .maps2d, .pair, .signoff { grid-template-columns: 1fr; } }
  @media print { body { margin: 12px; } }
</style></head><body>
  <h1>Board Modification / Rework Traveler — ${escXml(boardName)}</h1>
  <div class="meta">Generated ${new Date().toISOString().slice(0, 10)} · Standards: IPC-7711/7721, IPC-A-610 Class 3, NASA-STD-8739.4 · ${summary.totalMods} mod(s) · ${summary.totalComponents} added part(s) (${summary.passCount} pass / ${summary.warnCount} warn / ${summary.failCount} fail)</div>
  ${reworkTravelerBlockers(mods).length ? `<section class="card" style="border-color:#e11d48;background:#fff1f2"><h2>⛔ DO NOT RELEASE — unresolved rework target(s)</h2><p>${reworkTravelerBlockers(mods).map(escXml).join('; ')}. Coordinates are unverified placeholders; resolve every target on the board and verify nets before soldering.</p></section>` : ''}
  ${snapshotHtml}
  <section class="card">
    <h2>2D Rework Layout (Locator + Zoomed Detail)</h2>
    <div class="maps2d">
      <figure>${locatorSvg}<figcaption>Full board locator (dashed box = rework region)</figcaption></figure>
      <figure>${zoneSvg}<figcaption>Zoomed rework zone detail (amber = A, cyan = B, green = bond, red X = cut)</figcaption></figure>
    </div>
  </section>
  ${summary.wireGroups.length ? `<div class="cutlist"><strong>Total Wire Cut-List:</strong> ${summary.wireGroups.map((g) => `${escXml(g.spec)} (${g.count}x, ${g.totalMm.toFixed(1)} mm total)`).join(' · ')}</div>` : ''}
  ${dmmHtml}
  ${modSections || '<p>No rework modifications defined.</p>'}
  <section class="card">
    <h2>Traveler Sign-Off &amp; Traceability</h2>
    <div class="signoff">
      <div>Board S/N / Rev</div>
      <div>Rework Technician / Date</div>
      <div>QA Inspector (IPC-A-610) / Date</div>
      <div>Engineering ECO Approval / Date</div>
    </div>
  </section>
</body></html>`;
}

/**
 * Exports a complete Markdown rework traveler including total wire cut-list,
 * compliance checks, DMM continuity matrix, and numbered IPC-7711/7721 sign-off steps.
 */
export function exportReworkMarkdownWithSteps(
  _boardName: string,
  allMods: readonly ReworkMod[],
  baseMarkdown: string,
): string {
  const mods = visibleReworkMods(allMods);
  if (mods.length === 0) return baseMarkdown;
  const summary = summarizeReworkCutList(mods);
  const dmmRows = buildContinuityMatrix(mods);
  const lines: string[] = [baseMarkdown.trimEnd(), ''];
  if (summary.wireGroups.length > 0) {
    lines.push('---', '', '## Total Wire Cut-List');
    for (const g of summary.wireGroups) {
      lines.push(`- **${g.spec}** (${g.colorHex}): ${g.count}× — **${g.totalMm.toFixed(1)} mm** total`);
    }
    lines.push('');
  }
  if (dmmRows.length > 0) {
    lines.push('---', '', '## Pre-Power DMM Continuity / Isolation Matrix');
    lines.push('| Mod | Type | Probe A | Probe B | Expected | Notes |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    for (const r of dmmRows) {
      lines.push(`| ${r.modLabel} | ${r.checkType} | \`${r.probeA}\` | \`${r.probeB}\` | ${r.expected} | ${r.notes} |`);
    }
    lines.push('');
  }
  lines.push('---', '', '## Technician Step-by-Step Procedure & Sign-Off');
  for (const mod of mods) {
    const steps = generateTechnicianSteps(mod);
    lines.push('', `### ${mod.label} (${mod.kind}, ${mod.side})`);
    for (const s of steps) {
      lines.push(`- [ ] **${s.num}. ${s.phase}** _(${s.standard})_ — ${s.instruction}`);
    }
  }
  lines.push('');
  return lines.join('\n');
}

export interface WireStackAnalysis {
  /** Per-mod vertical stack tier (0 = flush on board, 1+ = lifted cleanly over crossing wires). */
  stackTiers: Map<string, number>;
  /** Pairs of mods sharing the same start/end pin or crossing paths on the same board side. */
  overlaps: Array<{ aLabel: string; bLabel: string; kind: 'shared-pin' | 'crossing'; modIds: [string, string] }>;
}

function segmentsCross2D(
  a1: ReworkPoint2D,
  a2: ReworkPoint2D,
  b1: ReworkPoint2D,
  b2: ReworkPoint2D,
): boolean {
  const ccw = (p1: ReworkPoint2D, p2: ReworkPoint2D, p3: ReworkPoint2D) =>
    (p3.yMm - p1.yMm) * (p2.xMm - p1.xMm) > (p2.yMm - p1.yMm) * (p3.xMm - p1.xMm);
  return (
    ccw(a1, b1, b2) !== ccw(a2, b1, b2) &&
    ccw(a1, a2, b1) !== ccw(a1, a2, b2)
  );
}

/**
 * Analyzes visible wire mods on each board side to detect shared pins and
 * crossing paths, assigning deterministic vertical stack tiers so crossing
 * 3D wire tubes clear each other instead of clipping.
 */
export function computeWireStackOffsets(mods: readonly ReworkMod[]): WireStackAnalysis {
  const stackTiers = new Map<string, number>();
  const overlaps: WireStackAnalysis['overlaps'] = [];
  const wireMods = mods.filter((m) => m.visible && isModPlaced(m) && m.kind !== 'deadbug' && m.kind !== 'remove-component');

  const routes = wireMods.map((m) => ({
    mod: m,
    pts: buildReworkRoute(m).points,
  }));

  for (let i = 0; i < routes.length; i++) {
    const a = routes[i];
    if (!stackTiers.has(a.mod.id)) stackTiers.set(a.mod.id, 0);
    for (let j = i + 1; j < routes.length; j++) {
      const b = routes[j];
      if (a.mod.side !== b.mod.side) continue;

      const samePin =
        (a.mod.fromTarget && (a.mod.fromTarget === b.mod.fromTarget || a.mod.fromTarget === b.mod.toTarget)) ||
        (a.mod.toTarget && (a.mod.toTarget === b.mod.fromTarget || a.mod.toTarget === b.mod.toTarget)) ||
        Math.hypot(a.mod.fromPt.xMm - b.mod.fromPt.xMm, a.mod.fromPt.yMm - b.mod.fromPt.yMm) < 0.35 ||
        Math.hypot(a.mod.fromPt.xMm - b.mod.toPt.xMm, a.mod.fromPt.yMm - b.mod.toPt.yMm) < 0.35 ||
        Math.hypot(a.mod.toPt.xMm - b.mod.fromPt.xMm, a.mod.toPt.yMm - b.mod.fromPt.yMm) < 0.35 ||
        Math.hypot(a.mod.toPt.xMm - b.mod.toPt.xMm, a.mod.toPt.yMm - b.mod.toPt.yMm) < 0.35;

      let crosses = false;
      if (!samePin) {
        for (let ia = 0; ia < a.pts.length - 1 && !crosses; ia++) {
          for (let ib = 0; ib < b.pts.length - 1; ib++) {
            if (segmentsCross2D(a.pts[ia], a.pts[ia + 1], b.pts[ib], b.pts[ib + 1])) {
              crosses = true;
              break;
            }
          }
        }
      }

      if (samePin || crosses) {
        const tierA = stackTiers.get(a.mod.id) ?? 0;
        const tierB = stackTiers.get(b.mod.id) ?? 0;
        if (tierB <= tierA) stackTiers.set(b.mod.id, tierA + 1);
        overlaps.push({
          aLabel: a.mod.label,
          bLabel: b.mod.label,
          kind: samePin ? 'shared-pin' : 'crossing',
          modIds: [a.mod.id, b.mod.id],
        });
      }
    }
  }

  return { stackTiers, overlaps };
}

/**
 * Generates a concise ECO / rework patch diff summary suitable for change orders,
 * email sign-off, or design review tickets.
 */
export function exportReworkEcoSummary(boardName: string, allMods: readonly ReworkMod[]): string {
  const mods = visibleReworkMods(allMods);
  const wires = mods.filter((m) => m.kind === 'white-wire' || m.kind === 'wire-and-deadbug');
  const dnps = mods.filter((m) => m.kind === 'remove-component');
  const deadbugs = mods.filter((m) => m.kind === 'deadbug' || m.kind === 'wire-and-deadbug');
  const cutTraces = mods.filter((m) => m.cutTraceRequired && m.kind !== 'remove-component');
  const thruBoard = mods.filter((m) => m.toSide && m.toSide !== m.side);

  const lines: string[] = [
    `ECO Rework Summary — ${boardName || 'PCB'} (${mods.length} mod(s))`,
    `Status: ${mods.filter((m) => m.status === 'signed-off').length} signed-off · ${mods.filter((m) => m.status === 'installed' || m.status === 'inspected').length} in-progress · ${mods.filter((m) => !m.status || m.status === 'proposed' || m.status === 'approved').length} pending`,
    '',
    ...(reworkTravelerBlockers(mods).length ? [`⛔ DO NOT RELEASE — unresolved target(s): ${reworkTravelerBlockers(mods).join('; ')}`, ''] : []),
  ];
  if (dnps.length > 0) {
    lines.push(`Removed / DNP (${dnps.length}):`);
    for (const d of dnps) lines.push(`  - ${d.label}: ${d.fromDisplayLabel || d.fromTarget} (${d.side})`);
  }
  if (wires.length > 0) {
    lines.push(`Added Jumper Wires (${wires.length}):`);
    for (const w of wires) {
      const f = w.fromDisplayLabel || w.fromTarget.replace(/^(pin|comp|via|hole)\//i, '');
      const t = w.toDisplayLabel || w.toTarget.replace(/^(pin|comp|via|hole)\//i, '');
      const sideTag = w.toSide && w.toSide !== w.side ? `${w.side}→${w.toSide}` : w.side;
      lines.push(`  + ${w.label}: ${f} → ${t} [${sideTag}, ${resolveWireSpec(w.wire).spec}, ${w.status ?? 'proposed'}]`);
    }
  }
  if (deadbugs.length > 0) {
    lines.push(`Added / Deadbug Parts (${deadbugs.reduce((a, m) => a + m.components.length, 0)}):`);
    for (const m of deadbugs) {
      for (const c of m.components) lines.push(`  + ${c.refDes || c.category}: ${c.value} (${c.pkg}, MPN: ${c.partNumber || 'TBD'})`);
    }
  }
  if (cutTraces.length > 0) {
    lines.push(`Cut Traces (${cutTraces.length}): ${cutTraces.map((m) => m.label).join(', ')}`);
  }
  if (thruBoard.length > 0) {
    lines.push(`Through-Board Feedthroughs (${thruBoard.length}): ${thruBoard.map((m) => `${m.label} (${m.side}→${m.toSide})`).join(', ')}`);
  }
  return lines.join('\n');
}

export interface AffectedNetsReport {
  fromNet: string | null;
  toNet: string | null;
  fromPinCount: number;
  toPinCount: number;
  samplePeers: string[];
  summary: string;
}

/**
 * Computes which other board pins share the start/end nets of a rework mod so
 * engineers immediately see downstream fanout affected by a jumper or cut trace.
 */
export function analyzeAffectedNets(
  mod: ReworkMod,
  pins: ReadonlyArray<{ id: string; refDes: string; number: string; netName: string | null }>,
): AffectedNetsReport | null {
  if (pins.length === 0) return null;
  const fromPin = pins.find((p) => p.id === mod.fromTarget);
  const toPin = pins.find((p) => p.id === mod.toTarget);
  const fromNet = fromPin?.netName?.trim() || null;
  const toNet = toPin?.netName?.trim() || null;
  if (!fromNet && !toNet) return null;

  const fromPeers = fromNet
    ? pins.filter((p) => p.netName === fromNet && p.id !== mod.fromTarget)
    : [];
  const toPeers = toNet && toNet !== fromNet
    ? pins.filter((p) => p.netName === toNet && p.id !== mod.toTarget)
    : [];
  const combined = [...fromPeers, ...toPeers];
  const samplePeers = combined.slice(0, 6).map((p) => `${p.refDes}.${p.number}`);
  const parts: string[] = [];
  if (fromNet) parts.push(`${fromNet} (${fromPeers.length} other pin${fromPeers.length === 1 ? '' : 's'})`);
  if (toNet && toNet !== fromNet) parts.push(`${toNet} (${toPeers.length} other pin${toPeers.length === 1 ? '' : 's'})`);
  return {
    fromNet,
    toNet,
    fromPinCount: fromPeers.length,
    toPinCount: toPeers.length,
    samplePeers,
    summary: `Affected fanout: ${parts.join(' ↔ ')}${samplePeers.length ? ` — e.g. ${samplePeers.join(', ')}${combined.length > 6 ? '…' : ''}` : ''}`,
  };
}

export interface ReworkHoleSpanContext {
  topLayerName?: string | null;
  botLayerName?: string | null;
}

export interface ClearViaCandidate {
  index: number;
  name: string;
  xMm: number;
  yMm: number;
  diameterMm: number;
  distanceMm: number;
  net: string;
  plating: 'NPTH' | 'PTH' | 'unknown';
  spanKind: 'through' | 'partial' | 'unknown';
  spanLabel: string;
  clearsWire: boolean;
  safetyStatus: 'safe' | 'verify' | 'unsafe';
  warning?: string;
}

export function classifyHolePlating(platingStatus?: string | null): 'NPTH' | 'PTH' | 'unknown' {
  const s = (platingStatus ?? '').trim().toUpperCase();
  if (!s) return 'unknown';
  if (/NON[-_ ]?PLATED|NPTH/.test(s)) return 'NPTH';
  if (s === 'VIA' || s === 'PTH' || s === 'PLATED' || s.includes('PLATED')) return 'PTH';
  return 'unknown';
}

export function classifyHoleSpan(
  hole: Pick<IpcHoleFeature, 'fromLayer' | 'toLayer'>,
  ctx?: ReworkHoleSpanContext,
): { spanKind: 'through' | 'partial' | 'unknown'; spanLabel: string } {
  const from = (hole.fromLayer ?? '').trim();
  const to = (hole.toLayer ?? '').trim();
  if (!from && !to) return { spanKind: 'unknown', spanLabel: 'span?' };
  const label = `${from || '?'}→${to || '?'}`;
  if (!from || !to) return { spanKind: 'unknown', spanLabel: label };
  const topName = (ctx?.topLayerName ?? '').trim().toLowerCase();
  const botName = (ctx?.botLayerName ?? '').trim().toLowerCase();
  const fLow = from.toLowerCase();
  const tLow = to.toLowerCase();
  if (topName && botName) {
    const isThru = (fLow === topName && tLow === botName) || (fLow === botName && tLow === topName);
    return { spanKind: isThru ? 'through' : 'partial', spanLabel: isThru ? `THRU (${label})` : `PARTIAL (${label})` };
  }
  const looksTop = (s: string) => /(?:^|[_-])(?:top|l0?1|primary|front)(?:$|[_-])/i.test(s);
  const looksBot = (s: string) => /(?:^|[_-])(?:bot|bottom|secondary|back)(?:$|[_-])/i.test(s);
  if ((looksTop(fLow) && looksBot(tLow)) || (looksBot(fLow) && looksTop(tLow))) {
    return { spanKind: 'through', spanLabel: `THRU (${label})` };
  }
  return { spanKind: 'unknown', spanLabel: label };
}

/**
 * Finds the nearest existing hole/via to a target point using the real
 * `IpcHoleFeature` shape (`net`, `platingStatus`, `fromLayer`/`toLayer`,
 * `diameterMm`). Treats `'VIA'` as plated, flags occupied PTH, requires
 * through-span, and never silently reports an unsafe hole as safe.
 */
export function findNearestClearVia(
  targetPt: ReworkPoint2D,
  holes: ReadonlyArray<Pick<IpcHoleFeature, 'name' | 'net' | 'x' | 'y' | 'diameterMm' | 'platingStatus' | 'fromLayer' | 'toLayer'>>,
  wireOdMm = 0.56,
  clearanceMm = 0.15,
  preferredNet?: string | null,
  spanCtx?: ReworkHoleSpanContext,
): ClearViaCandidate | null {
  if (holes.length === 0) return null;
  const minDia = wireOdMm + clearanceMm;
  const normNet = (n?: string | null) => (n ?? '').trim().toLowerCase();
  const wantNet = normNet(preferredNet);

  let bestSafe: ClearViaCandidate | null = null;
  let bestVerify: ClearViaCandidate | null = null;
  let bestAny: ClearViaCandidate | null = null;

  for (let i = 0; i < holes.length; i++) {
    const h = holes[i];
    const dia = h.diameterMm ?? 0;
    const dist = Math.hypot(h.x - targetPt.xMm, h.y - targetPt.yMm);
    const rawNet = (h.net ?? '').trim();
    const holeNet = normNet(rawNet);
    const plating = classifyHolePlating(h.platingStatus);
    const { spanKind, spanLabel } = classifyHoleSpan(h, spanCtx);
    const sameNet = Boolean(wantNet && holeNet && holeNet === wantNet);
    const conflictingNet = Boolean(holeNet && (!wantNet || holeNet !== wantNet) && plating !== 'NPTH');
    const clearsWire = dia >= minDia;

    let safetyStatus: ClearViaCandidate['safetyStatus'] = 'verify';
    let warning: string | undefined;
    if (!clearsWire) {
      safetyStatus = 'unsafe';
      warning = `Hole Ø${dia.toFixed(2)}mm < wire+clearance ${minDia.toFixed(2)}mm`;
    } else if (spanKind === 'partial') {
      safetyStatus = 'unsafe';
      warning = `Blind/buried span ${spanLabel} does not pass through board`;
    } else if (conflictingNet) {
      safetyStatus = 'unsafe';
      warning = `Occupied PTH on net "${rawNet}" — feeding through risks a short!`;
    } else if (plating === 'NPTH' && spanKind === 'through') {
      safetyStatus = 'safe';
    } else if (plating === 'NPTH') {
      safetyStatus = 'verify';
      warning = `NPTH span unknown (${spanLabel}) — verify through-board drill before feeding`;
    } else if (plating === 'PTH' && sameNet) {
      safetyStatus = 'verify';
      warning = `Occupied same-net PTH (${rawNet}) — verify barrel/pin clearance`;
    } else if (plating === 'PTH' && !holeNet) {
      safetyStatus = 'verify';
      warning = 'Plated hole (VIA/PTH) with unknown net — verify isolation before feeding through';
    } else {
      safetyStatus = 'verify';
      warning = 'Plating/net/span unknown — verify on schematic & Gerber before feeding';
    }

    const cand: ClearViaCandidate = {
      index: i,
      name: h.name || `Hole ${i + 1}`,
      xMm: Number(h.x.toFixed(2)),
      yMm: Number(h.y.toFixed(2)),
      diameterMm: dia,
      distanceMm: Number(dist.toFixed(2)),
      net: rawNet,
      plating,
      spanKind,
      spanLabel,
      clearsWire,
      safetyStatus,
      ...(warning ? { warning } : {}),
    };
    if (safetyStatus === 'safe' && (!bestSafe || cand.distanceMm < bestSafe.distanceMm)) bestSafe = cand;
    if (safetyStatus === 'verify' && (!bestVerify || cand.distanceMm < bestVerify.distanceMm)) bestVerify = cand;
    if (!bestAny || cand.distanceMm < bestAny.distanceMm) bestAny = cand;
  }
  return bestSafe ?? bestVerify ?? bestAny;
}
