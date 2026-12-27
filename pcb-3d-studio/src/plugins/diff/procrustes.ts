/**
 * 2D rigid Procrustes alignment for Rev A / Rev B diffing.
 *
 * Fits optimal rotation + translation from matched reference points (fiducials
 * or common component centroids) so board outline growth does not falsely
 * shift every component, and reports the RMS alignment residual in mm.
 */

export interface PointPair2D {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

export interface ProcrustesResult2D {
  thetaRad: number;
  tx: number;
  ty: number;
  rmsResidualMm: number;
  pointCount: number;
  applyToA(x: number, y: number): { x: number; y: number };
}

export function computeProcrustes2D(pairs: readonly PointPair2D[]): ProcrustesResult2D {
  const n = pairs.length;
  if (n === 0) {
    return {
      thetaRad: 0,
      tx: 0,
      ty: 0,
      rmsResidualMm: 0,
      pointCount: 0,
      applyToA: (x, y) => ({ x, y }),
    };
  }
  let meanAx = 0;
  let meanAy = 0;
  let meanBx = 0;
  let meanBy = 0;
  for (const p of pairs) {
    meanAx += p.ax;
    meanAy += p.ay;
    meanBx += p.bx;
    meanBy += p.by;
  }
  meanAx /= n;
  meanAy /= n;
  meanBx /= n;
  meanBy /= n;

  let dot = 0;
  let cross = 0;
  for (const p of pairs) {
    const dax = p.ax - meanAx;
    const day = p.ay - meanAy;
    const dbx = p.bx - meanBx;
    const dby = p.by - meanBy;
    dot += dax * dbx + day * dby;
    cross += dax * dby - day * dbx;
  }
  const thetaRad = n >= 2 ? Math.atan2(cross, dot) : 0;
  const cosT = Math.cos(thetaRad);
  const sinT = Math.sin(thetaRad);
  const tx = meanBx - (cosT * meanAx - sinT * meanAy);
  const ty = meanBy - (sinT * meanAx + cosT * meanAy);

  const applyToA = (x: number, y: number) => ({
    x: cosT * x - sinT * y + tx,
    y: sinT * x + cosT * y + ty,
  });

  let sumSq = 0;
  for (const p of pairs) {
    const q = applyToA(p.ax, p.ay);
    const dx = q.x - p.bx;
    const dy = q.y - p.by;
    sumSq += dx * dx + dy * dy;
  }
  return {
    thetaRad,
    tx,
    ty,
    rmsResidualMm: Math.sqrt(sumSq / n),
    pointCount: n,
    applyToA,
  };
}

/** Detects likely net renames where identical pin-sets appear under different names. */
export function detectNetRenames(
  revANets: ReadonlyMap<string, readonly string[]>,
  revBNets: ReadonlyMap<string, readonly string[]>,
): Array<{ fromNet: string; toNet: string; sharedPins: number }> {
  const sig = (pins: readonly string[]) => [...new Set(pins)].sort().join('|');
  const bBySig = new Map<string, string>();
  for (const [name, pins] of revBNets.entries()) {
    if (pins.length < 2) continue;
    bBySig.set(sig(pins), name);
  }
  const renames: Array<{ fromNet: string; toNet: string; sharedPins: number }> = [];
  for (const [nameA, pinsA] of revANets.entries()) {
    if (pinsA.length < 2 || revBNets.has(nameA)) continue;
    const matchedB = bBySig.get(sig(pinsA));
    if (matchedB && matchedB !== nameA && !revANets.has(matchedB)) {
      renames.push({ fromNet: nameA, toNet: matchedB, sharedPins: pinsA.length });
    }
  }
  return renames;
}
