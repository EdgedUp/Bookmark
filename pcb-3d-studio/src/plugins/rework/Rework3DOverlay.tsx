import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import {
  BoxGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Plane,
  Raycaster,
  Scene,
  SphereGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { WorldBounds } from '@boardui/viewer';
import {
  buildReworkFilletedCenterline,
  buildReworkRoute,
  evaluateReworkCompliance,
  isChipPassivePackage,
  isModPlaced,
  resolveWireSpec,
  type ReworkExitDir,
  type ReworkMod,
  type ReworkPoint2D,
  type ReworkTerminationMode,
} from './reworkData';
import { computeWireStackOffsets } from './reworkRouting';
import { getRealDevicePixelRatio } from '../../utils/pixelRatioCap';
import { VIEWER_CAMERA_FOV_DEG } from '../../core/cameraNavigation';

export interface Rework3DOverlayProps {
  visible: boolean;
  xrayActive?: boolean;
  mods: readonly ReworkMod[];
  activeModId: string | null;
  boardBounds: WorldBounds | null;
  /** Exact PCB substrate thickness in mm (anchors geometry to the true PCB face). */
  boardThicknessMm?: number | null;
  /** Returns the outward unit normal of a component lead in board XY mm. */
  getLeadDirection?: (targetId: string, padPt: ReworkPoint2D) => { x: number; y: number } | null;
  /** Optional callback invoked when dragging an active wire's magenta waypoint bead directly in 3D. */
  onMoveWaypoint?: (modId: string, index: number, pt: ReworkPoint2D) => void;
  /** Optional ref populated with a synchronous render trigger for exact screenshot compositing. */
  renderNowRef?: MutableRefObject<(() => void) | null>;
  getCameraPose: () => { position: [number, number, number]; target: [number, number, number] } | null;
}

const UP = new Vector3(0, 1, 0);

function mmToWorld(xMm: number, yMm: number, side: 'TOP' | 'BOT', halfThicknessM: number, liftMm = 0): Vector3 {
  const wy = side === 'BOT'
    ? -halfThicknessM - liftMm / 1000
    : halfThicknessM + liftMm / 1000;
  return new Vector3(xMm / 1000, wy, -yMm / 1000);
}

/** Resolves a manual exit override or snaps the outward component normal to ±X / ±Y. */
function resolveExitVector(
  override: ReworkExitDir | undefined,
  detected: { x: number; y: number } | null,
  fallbackDx: number,
  fallbackDy: number,
): { x: number; y: number } {
  if (override === '+X') return { x: 1, y: 0 };
  if (override === '-X') return { x: -1, y: 0 };
  if (override === '+Y') return { x: 0, y: 1 };
  if (override === '-Y') return { x: 0, y: -1 };
  const dx = detected ? detected.x : fallbackDx;
  const dy = detected ? detected.y : fallbackDy;
  if (Math.hypot(dx, dy) < 1e-4) return { x: 1, y: 0 };
  if (Math.abs(dx) >= Math.abs(dy)) return { x: dx >= 0 ? 1 : -1, y: 0 };
  return { x: 0, y: dy >= 0 ? 1 : -1 };
}

/** Places a cylinder aligned directly between two 3D world points. */
function makeSegmentCylinder(
  a: Vector3,
  b: Vector3,
  radiusM: number,
  material: MeshStandardMaterial,
  radialSegs = 12,
): Mesh | null {
  const dir = new Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 1e-6) return null;
  const geom = new CylinderGeometry(radiusM, radiusM, len, radialSegs);
  const mesh = new Mesh(geom, material);
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
  return mesh;
}

/** Places a solid circular end-cap on a cut insulation face so tubes never look hollow. */
function makeEndCap(pos: Vector3, tangentOut: Vector3, radiusM: number, material: MeshStandardMaterial): Mesh {
  const geom = new CircleGeometry(radiusM, 14);
  const cap = new Mesh(geom, material);
  cap.position.copy(pos);
  const normal = tangentOut.clone().normalize();
  cap.lookAt(pos.clone().add(normal));
  return cap;
}

function getPackageDimsMm(pkg = ''): [number, number, number] {
  const u = pkg.toUpperCase();
  if (u.includes('SOIC')) return [5.0, 1.5, 4.0];
  if (u.includes('SOT-23') || u.includes('SOT23')) return [2.9, 1.1, 1.6];
  if (u.includes('SOD')) return [2.5, 1.0, 1.3];
  if (u.includes('1206')) return [3.2, 1.0, 1.6];
  if (u.includes('0805')) return [2.0, 0.85, 1.25];
  if (u.includes('0402')) return [1.0, 0.5, 0.5];
  return [1.6, 0.75, 0.8];
}

function disposeGroup(group: Group): void {
  group.traverse((obj) => {
    if (obj instanceof Mesh) {
      obj.geometry.dispose();
      const mat = obj.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat.dispose();
    }
  });
  group.clear();
}

function buildModGroup(
  mod: ReworkMod,
  isActive: boolean,
  halfThicknessM: number,
  sideOpacity: number,
  stackTier: number,
  getLeadDirection?: (targetId: string, padPt: ReworkPoint2D) => { x: number; y: number } | null,
): Group {
  const group = new Group();
  const transparent = sideOpacity < 0.99;
  const resolvedWire = resolveWireSpec(mod.wire);
  // True physically-scaled wire insulation & bare tinned-copper conductor radii (m)
  const wireRadiusMm = Math.max(0.14, resolvedWire.odMm / 2);
  const wireRadiusM = wireRadiusMm / 1000;
  const conductorRadiusMm = Math.max(0.08, resolvedWire.conductorOdMm / 2);
  const conductorRadiusM = conductorRadiusMm / 1000;
  const archMm = Math.max(0, Math.min(8, mod.liftHeightMm ?? 0));
  // Auto-stagger vertical clearance when wires cross or share a pin so tubes never clip
  const stackLiftMm = stackTier * (resolvedWire.odMm * 1.15);
  const flushLiftMm = wireRadiusMm + archMm + stackLiftMm;

  if (mod.kind === 'remove-component') {
    const center = mmToWorld(mod.fromPt.xMm, mod.fromPt.yMm, mod.side, halfThicknessM, 0.55);
    const mat = new MeshStandardMaterial({
      color: new Color('#f43f5e'),
      emissive: new Color('#881337'),
      emissiveIntensity: 0.45,
      roughness: 0.35,
      transparent: true,
      opacity: (isActive ? 0.92 : 0.7) * sideOpacity,
    });
    const arm = 0.0018;
    const bar1 = makeSegmentCylinder(
      new Vector3(center.x - arm, center.y, center.z - arm),
      new Vector3(center.x + arm, center.y, center.z + arm),
      0.00028,
      mat,
      8,
    );
    const bar2 = makeSegmentCylinder(
      new Vector3(center.x - arm, center.y, center.z + arm),
      new Vector3(center.x + arm, center.y, center.z - arm),
      0.00028,
      mat,
      8,
    );
    if (bar1) group.add(bar1);
    if (bar2) group.add(bar2);
    return group;
  }

  const route = buildReworkRoute(mod);
  const compliance = evaluateReworkCompliance(mod);

  // Bright, realistic tinned-copper & solder materials (low metalness avoids black renders without IBL)
  const tinCopperMat = new MeshStandardMaterial({
    color: new Color('#d7dee8'),
    emissive: new Color('#334155'),
    emissiveIntensity: 0.25,
    metalness: 0.36,
    roughness: 0.28,
    transparent,
    opacity: sideOpacity,
  });
  const solderFilletMat = new MeshStandardMaterial({
    color: new Color('#cbd5e1'),
    emissive: new Color('#334155'),
    emissiveIntensity: 0.2,
    metalness: 0.4,
    roughness: 0.24,
    transparent,
    opacity: sideOpacity,
  });
  const goldLeadMat = new MeshStandardMaterial({
    color: new Color('#e5be5c'),
    emissive: new Color('#714d12'),
    emissiveIntensity: 0.18,
    metalness: 0.38,
    roughness: 0.3,
    transparent,
    opacity: sideOpacity,
  });

  if (mod.kind !== 'deadbug' && route.points.length >= 2) {
    const startPt = mod.fromPt;
    const endPt = mod.toPt;
    const firstNext = route.points[1] ?? endPt;
    const lastPrev = route.points[route.points.length - 2] ?? startPt;

    // Resolve outward termination directions for lifted-lead / solder-fillet hardware
    const dirA = resolveExitVector(
      mod.fromExitDir,
      getLeadDirection?.(mod.fromTarget, startPt) ?? null,
      firstNext.xMm - startPt.xMm,
      firstNext.yMm - startPt.yMm,
    );
    const dirB = resolveExitVector(
      mod.toExitDir,
      getLeadDirection?.(mod.toTarget, endPt) ?? null,
      lastPrev.xMm - endPt.xMm,
      lastPrev.yMm - endPt.yMm,
    );

    const aMode: ReworkTerminationMode = mod.fromTerminationMode ?? 'pad-with-lead';
    const bMode: ReworkTerminationMode = mod.toTerminationMode ?? 'pad-with-lead';
    const aLifted = aMode === 'lifted-lead' || aMode === 'lifted-lead-and-pad';
    const bLifted = bMode === 'lifted-lead' || bMode === 'lifted-lead-and-pad';

    // Halved exposed tinned-copper strip length (~0.6–1.3 mm) per user request
    const spanMm = Math.hypot(endPt.xMm - startPt.xMm, endPt.yMm - startPt.yMm);
    const stripLenMm = Math.max(0.6, Math.min(1.3, spanMm * 0.12));

    const aLiftMm = aLifted ? Math.max(0.95, wireRadiusMm + 0.55) + stackLiftMm : Math.max(0.14, conductorRadiusMm + 0.06) + stackLiftMm;
    const bLiftMm = bLifted ? Math.max(0.95, wireRadiusMm + 0.55) + stackLiftMm : Math.max(0.14, conductorRadiusMm + 0.06) + stackLiftMm;

    const renderTermHardware = (
      pt: ReworkPoint2D,
      dir: { x: number; y: number },
      mode: ReworkTerminationMode,
      heatshrink: boolean,
      accentHex: string,
      termLiftMm: number,
      targetLabel: string,
    ) => {
      const isChip = isChipPassivePackage('', targetLabel);
      const padWorld = mmToWorld(pt.xMm, pt.yMm, mod.side, halfThicknessM, 0.03);
      // Thin flush pad identification ring (A = amber, B = cyan)
      const ringMat = new MeshStandardMaterial({
        color: new Color(accentHex),
        emissive: new Color(accentHex).multiplyScalar(0.3),
        roughness: 0.4,
        transparent: true,
        opacity: (isActive ? 0.85 : 0.5) * sideOpacity,
      });
      const padRing = new Mesh(
        new CylinderGeometry(Math.max(0.00038, wireRadiusM * 1.18), Math.max(0.00042, wireRadiusM * 1.24), 0.00005, 16),
        ringMat,
      );
      padRing.position.copy(padWorld);
      group.add(padRing);

      if (mode === 'lifted-lead' || mode === 'lifted-lead-and-pad') {
        // Distinct chip-passive lifted end-cap vs. bent gull-wing lead
        const shoulder = mmToWorld(pt.xMm - dir.x * 0.65, pt.yMm - dir.y * 0.65, mod.side, halfThicknessM, 0.72);
        const knee = mmToWorld(pt.xMm - dir.x * 0.15, pt.yMm - dir.y * 0.15, mod.side, halfThicknessM, termLiftMm * 0.82);
        const tip = mmToWorld(pt.xMm + dir.x * (isChip ? 0.85 : 1.45), pt.yMm + dir.y * (isChip ? 0.85 : 1.45), mod.side, halfThicknessM, termLiftMm);
        if (isChip) {
          const capBlock = new Mesh(new BoxGeometry(0.0006, 0.00035, 0.0008), goldLeadMat);
          capBlock.position.copy(tip);
          capBlock.userData = { rwTooltip: `${mod.label} · ${targetLabel || 'chip'} lifted end` };
          group.add(capBlock);
        } else {
          const leadCurve = new CatmullRomCurve3([shoulder, knee, tip], false, 'centripetal', 0.1);
          group.add(new Mesh(new TubeGeometry(leadCurve, 18, 0.00018, 8, false), goldLeadMat));
        }

        // Wetted solder fillet along the lead/copper overlap
        const fillet = makeSegmentCylinder(
          mmToWorld(pt.xMm + dir.x * 0.25, pt.yMm + dir.y * 0.25, mod.side, halfThicknessM, termLiftMm + 0.03),
          mmToWorld(pt.xMm + dir.x * 1.2, pt.yMm + dir.y * 1.2, mod.side, halfThicknessM, termLiftMm + 0.03),
          Math.max(0.00024, conductorRadiusM * 1.38),
          solderFilletMat,
          10,
        );
        if (fillet) group.add(fillet);

        // Coaxial heat-shrink / PTFE sleeve wrapping the lifted lead + wire overlap strictly along `dir`
        if (heatshrink) {
          const hsStart = mmToWorld(pt.xMm + dir.x * 0.05, pt.yMm + dir.y * 0.05, mod.side, halfThicknessM, termLiftMm + 0.03);
          const hsEnd = mmToWorld(pt.xMm + dir.x * (stripLenMm + 0.9), pt.yMm + dir.y * (stripLenMm + 0.9), mod.side, halfThicknessM, termLiftMm + 0.03);
          const hsMat = new MeshStandardMaterial({
            color: new Color('#d97706'),
            roughness: 0.48,
            metalness: 0.04,
            transparent: true,
            opacity: 0.78 * sideOpacity,
          });
          const sleeve = makeSegmentCylinder(hsStart, hsEnd, Math.max(0.00038, wireRadiusM * 1.38), hsMat, 14);
          if (sleeve) {
            sleeve.userData = { rwTooltip: `${mod.label} · Heat-shrink / PTFE sleeve (${targetLabel})` };
            group.add(sleeve);
          }
        }

        // Optional jumper bridge down to vacated pad underneath
        if (mode === 'lifted-lead-and-pad') {
          const bCurve = new CatmullRomCurve3([
            padWorld,
            mmToWorld(pt.xMm + dir.x * 0.25, pt.yMm + dir.y * 0.25, mod.side, halfThicknessM, termLiftMm * 0.48),
            mmToWorld(pt.xMm + dir.x * 0.55, pt.yMm + dir.y * 0.55, mod.side, halfThicknessM, termLiftMm),
          ]);
          group.add(new Mesh(new TubeGeometry(bCurve, 12, Math.max(0.00011, conductorRadiusM * 0.72), 8, false), tinCopperMat));
        }
      } else {
        // Low-profile gleaming solder fillet seated directly on the pad
        const fillet = new Mesh(new SphereGeometry(Math.max(0.0003, conductorRadiusM * 1.8), 14, 10), solderFilletMat);
        fillet.position.set(padWorld.x, padWorld.y + (mod.side === 'BOT' ? -0.00004 : 0.00004), padWorld.z);
        fillet.scale.set(1.25, 0.45, 1.25);
        group.add(fillet);

        if (mode === 'pad-lead-lifted') {
          if (isChip) {
            // Distinct tilted tombstone / lifted chip-end block
            const liftedPos = mmToWorld(pt.xMm + dir.x * 0.5, pt.yMm + dir.y * 0.5, mod.side, halfThicknessM, 1.05);
            const chipStub = new Mesh(new BoxGeometry(0.00065, 0.0004, 0.00085), goldLeadMat);
            chipStub.position.copy(liftedPos);
            chipStub.userData = { rwTooltip: `${mod.label} · ${targetLabel || 'chip'} lifted end (isolated)` };
            group.add(chipStub);
          } else {
            // Isolated upward-bent component lead above the vacated pad
            const shoulder = mmToWorld(pt.xMm - dir.x * 0.65, pt.yMm - dir.y * 0.65, mod.side, halfThicknessM, 0.72);
            const liftedTip = mmToWorld(pt.xMm + dir.x * 0.9, pt.yMm + dir.y * 0.9, mod.side, halfThicknessM, 1.25);
            const liftCurve = new CatmullRomCurve3([shoulder, liftedTip]);
            group.add(new Mesh(new TubeGeometry(liftCurve, 12, 0.00017, 8, false), goldLeadMat));
            const cap = new Mesh(
              new SphereGeometry(0.00024, 10, 8),
              new MeshStandardMaterial({ color: new Color(accentHex), roughness: 0.5, transparent, opacity: sideOpacity }),
            );
            cap.position.copy(liftedTip);
            group.add(cap);
          }
        }
      }
    };

    renderTermHardware(startPt, dirA, aMode, Boolean(mod.fromHeatshrink), '#f59e0b', aLiftMm, mod.fromDisplayLabel || mod.fromTarget);
    renderTermHardware(endPt, dirB, bMode, Boolean(mod.toHeatshrink), '#22d3ee', bLiftMm, mod.toDisplayLabel || mod.toTarget);

    // SINGLE SOURCE OF TRUTH: drive 3D wire from the exact same filleted centerline as the 2D Manual Router!
    const filleted2D = buildReworkFilletedCenterline(route.points, Math.max(0.8, compliance.wire.minBendRadiusMm), 8);
    const total2D = filleted2D.length;
    const worldPts: Vector3[] = [];
    for (let i = 0; i < total2D; i++) {
      const p = filleted2D[i];
      let liftMm = flushLiftMm;
      // Smoothly ramp height only at lifted-lead ends (no arbitrary waypoint dropping!)
      const dA = Math.hypot(p.xMm - startPt.xMm, p.yMm - startPt.yMm);
      const dB = Math.hypot(p.xMm - endPt.xMm, p.yMm - endPt.yMm);
      if (aLifted && dA < 3.0) {
        const t = Math.max(0, Math.min(1, dA / 3.0));
        liftMm = aLiftMm + (flushLiftMm - aLiftMm) * t;
      } else if (bLifted && dB < 3.0) {
        const t = Math.max(0, Math.min(1, dB / 3.0));
        liftMm = bLiftMm + (flushLiftMm - bLiftMm) * t;
      } else if (i === 0 && !aLifted) {
        liftMm = aLiftMm;
      } else if (i === total2D - 1 && !bLifted) {
        liftMm = bLiftMm;
      }
      const wPt = mmToWorld(p.xMm, p.yMm, mod.side, halfThicknessM, liftMm);
      if (worldPts.length === 0 || worldPts[worldPts.length - 1].distanceTo(wPt) > 0.00004) {
        worldPts.push(wPt);
      }
    }

    if (worldPts.length >= 2) {
      const fullCurve = new CatmullRomCurve3(worldPts, false, 'centripetal', 0.1);
      const totalLenM = fullCurve.getLength();
      const stripFrac = Math.min(0.22, (stripLenMm / 1000) / Math.max(0.001, totalLenM));

      const numSamples = Math.max(40, Math.min(200, Math.round(totalLenM * 6000)));
      const samplePts = fullCurve.getSpacedPoints(numSamples);

      const iStart = Math.max(1, Math.round(stripFrac * numSamples));
      const iEnd = Math.min(numSamples - 1, Math.round((1 - stripFrac) * numSamples));

      // Stripped tinned-copper conductor at Start (A) — halved length
      if (iStart >= 1) {
        const cA = new CatmullRomCurve3(samplePts.slice(0, iStart + 1));
        group.add(new Mesh(new TubeGeometry(cA, Math.max(8, iStart * 2), conductorRadiusM, 10, false), tinCopperMat));
      }
      // Stripped tinned-copper conductor at End (B) — halved length
      if (numSamples - iEnd >= 1) {
        const cB = new CatmullRomCurve3(samplePts.slice(iEnd));
        group.add(new Mesh(new TubeGeometry(cB, Math.max(8, (numSamples - iEnd) * 2), conductorRadiusM, 10, false), tinCopperMat));
      }

      // Main white/colored insulated wire jacket + chamfered strip collars & end-caps
      const insulPts = samplePts.slice(iStart, iEnd + 1);
      if (insulPts.length >= 2) {
        const insulCurve = new CatmullRomCurve3(insulPts);
        const wireColor = new Color(mod.wireColorHex || '#f8fafc');
        const wireMat = new MeshStandardMaterial({
          color: wireColor,
          roughness: 0.36,
          metalness: 0.05,
          emissive: isActive ? wireColor.clone().multiplyScalar(0.08) : new Color('#000000'),
          transparent: transparent || !isActive,
          opacity: (isActive ? 1.0 : 0.72) * sideOpacity,
        });
        const capMat = new MeshStandardMaterial({
          color: wireColor.clone().multiplyScalar(0.84),
          roughness: 0.52,
          metalness: 0.05,
          transparent: transparent || !isActive,
          opacity: (isActive ? 1.0 : 0.72) * sideOpacity,
        });
        const insulSegs = Math.max(24, Math.min(200, insulPts.length));
        const wireMesh = new Mesh(new TubeGeometry(insulCurve, insulSegs, wireRadiusM, 14, false), wireMat);
        wireMesh.userData = {
          rwTooltip: `${mod.label} · ${resolvedWire.label} · ${compliance.route.totalWithSlackMm.toFixed(1)} mm · ${compliance.status.toUpperCase()}`,
        };
        group.add(wireMesh);

        // Solid end-face caps + subtle tapered bevel collars where insulation meets bare copper
        const tanA = new Vector3().subVectors(insulPts[0], insulPts[1]).normalize();
        const tanB = new Vector3().subVectors(insulPts[insulPts.length - 1], insulPts[insulPts.length - 2]).normalize();
        group.add(makeEndCap(insulPts[0], tanA, wireRadiusM, capMat));
        group.add(makeEndCap(insulPts[insulPts.length - 1], tanB, wireRadiusM, capMat));

        const makeCollar = (pos: Vector3, outDir: Vector3) => {
          const collarGeom = new CylinderGeometry(conductorRadiusM * 1.12, wireRadiusM, 0.00024, 14);
          const collar = new Mesh(collarGeom, capMat);
          collar.position.copy(pos).addScaledVector(outDir, 0.00012);
          collar.quaternion.setFromUnitVectors(UP, outDir);
          return collar;
        };
        group.add(makeCollar(insulPts[0], tanA));
        group.add(makeCollar(insulPts[insulPts.length - 1], tanB));

        if (compliance.status === 'fail') {
          const haloMat = new MeshStandardMaterial({
            color: new Color('#f43f5e'),
            emissive: new Color('#be123c'),
            emissiveIntensity: 0.35,
            transparent: true,
            opacity: 0.3 * sideOpacity,
          });
          group.add(new Mesh(new TubeGeometry(insulCurve, insulSegs, wireRadiusM * 1.35, 10, false), haloMat));
        }
      }

      // Conformal staking epoxy / RTV dots (or custom user-placed bond points with kind colors!)
      const bondColorFor = (kind: string) =>
        kind === 'strain-relief' ? '#14b8a6' : kind === 'tie-down' ? '#38bdf8' : '#10b981';
      const bondR = Math.max(0.00046, wireRadiusM * 1.52);
      const bondEntries = mod.customBondPoints && mod.customBondPoints.length > 0
        ? mod.customBondPoints
        : route.bondPoints.map((bp) => ({ ...bp, kind: 'staking' as const }));
      for (const bp of bondEntries) {
        const bPos = mmToWorld(bp.xMm, bp.yMm, mod.side, halfThicknessM, Math.max(0.18, flushLiftMm * 0.5));
        const bMat = new MeshStandardMaterial({
          color: new Color(bondColorFor(bp.kind ?? 'staking')),
          roughness: 0.42,
          metalness: 0.04,
          transparent: true,
          opacity: (isActive ? 0.9 : 0.65) * sideOpacity,
        });
        const blob = new Mesh(new SphereGeometry(bondR, 14, 10), bMat);
        blob.position.copy(bPos);
        blob.scale.set(1.25, 0.58, 1.25);
        blob.userData = { rwTooltip: `${mod.label} · ${bp.kind ?? 'staking'} bond (${bp.xMm.toFixed(1)}, ${bp.yMm.toFixed(1)} mm)` };
        group.add(blob);
      }

      // Red cut-trace X / gap marker when mod.cutTraceRequired && mod.cutPt
      if (mod.cutTraceRequired && mod.cutPt) {
        const cPos = mmToWorld(mod.cutPt.xMm, mod.cutPt.yMm, mod.side, halfThicknessM, 0.25);
        const cutMat = new MeshStandardMaterial({
          color: new Color('#f43f5e'),
          emissive: new Color('#be123c'),
          emissiveIntensity: 0.5,
          roughness: 0.35,
          transparent: true,
          opacity: 0.95 * sideOpacity,
        });
        const arm = 0.00095;
        const bar1 = makeSegmentCylinder(
          new Vector3(cPos.x - arm, cPos.y, cPos.z - arm),
          new Vector3(cPos.x + arm, cPos.y, cPos.z + arm),
          0.00018,
          cutMat,
          8,
        );
        const bar2 = makeSegmentCylinder(
          new Vector3(cPos.x - arm, cPos.y, cPos.z + arm),
          new Vector3(cPos.x + arm, cPos.y, cPos.z - arm),
          0.00018,
          cutMat,
          8,
        );
        if (bar1) {
          bar1.userData = { rwTooltip: `${mod.label} · Cut trace (${mod.cutPt.xMm.toFixed(1)}, ${mod.cutPt.yMm.toFixed(1)} mm)` };
          group.add(bar1);
        }
        if (bar2) {
          bar2.userData = { rwTooltip: `${mod.label} · Cut trace (${mod.cutPt.xMm.toFixed(1)}, ${mod.cutPt.yMm.toFixed(1)} mm)` };
          group.add(bar2);
        }
      }

      // Active-mod translucent magenta waypoint beads matching the 2D router's drag handles!
      if (isActive && mod.waypoints.length > 0) {
        const wpMat = new MeshStandardMaterial({
          color: new Color('#e879f9'),
          emissive: new Color('#a21caf'),
          emissiveIntensity: 0.45,
          roughness: 0.35,
          transparent: true,
          opacity: 0.88 * sideOpacity,
        });
        const wpR = Math.max(0.00036, wireRadiusM * 1.02);
        mod.waypoints.forEach((wp, wpIdx) => {
          const wpPos = mmToWorld(wp.xMm, wp.yMm, mod.side, halfThicknessM, flushLiftMm + wireRadiusMm * 0.15);
          const bead = new Mesh(new SphereGeometry(wpR, 12, 10), wpMat);
          bead.position.copy(wpPos);
          bead.userData = {
            rwWaypoint: true,
            rwTooltip: `${mod.label} · Waypoint #${wpIdx + 1} (drag in 3D)`,
            modId: mod.id,
            wpIndex: wpIdx,
            side: mod.side,
            liftMm: flushLiftMm,
          };
          group.add(bead);
        });
      }

      // Through-board TOP↔BOT feedthrough sleeve + RTV chafe-protection collars
      if (mod.toSide && mod.toSide !== mod.side && mod.transitionViaPt) {
        const vp = mod.transitionViaPt;
        const topPt = mmToWorld(vp.xMm, vp.yMm, mod.side, halfThicknessM, flushLiftMm);
        const botPt = mmToWorld(vp.xMm, vp.yMm, mod.toSide, halfThicknessM, flushLiftMm);
        const sleeveMat = new MeshStandardMaterial({
          color: new Color('#d97706'),
          roughness: 0.5,
          metalness: 0.05,
          transparent: true,
          opacity: 0.88,
        });
        const thruCyl = makeSegmentCylinder(topPt, botPt, Math.max(0.00032, wireRadiusM * 1.25), sleeveMat, 12);
        if (thruCyl) {
          thruCyl.userData = { rwTooltip: `${mod.label} · Via ${mod.side}→${mod.toSide} (${vp.xMm.toFixed(1)}, ${vp.yMm.toFixed(1)} mm)` };
          group.add(thruCyl);
        }
        for (const collarPt of [
          mmToWorld(vp.xMm, vp.yMm, mod.side, halfThicknessM, 0.12),
          mmToWorld(vp.xMm, vp.yMm, mod.toSide, halfThicknessM, 0.12),
        ]) {
          const collar = new Mesh(new SphereGeometry(Math.max(0.00048, wireRadiusM * 1.65), 12, 10), sleeveMat);
          collar.position.copy(collarPt);
          collar.scale.set(1.2, 0.45, 1.2);
          group.add(collar);
        }
      }
    }
  }

  // Scaled 3D deadbug / series component body
  if (mod.components.length > 0) {
    const [dxMm, dyMm, dzMm] = getPackageDimsMm(mod.components[0].pkg);
    const bodyPos = mmToWorld(route.midpoint.xMm, route.midpoint.yMm, mod.side, halfThicknessM, Math.max(dyMm * 0.5, flushLiftMm));
    const bodyGeom = new BoxGeometry(dxMm / 1000, dyMm / 1000, dzMm / 1000);
    const bodyMat = new MeshStandardMaterial({
      color: new Color('#1e293b'),
      emissive: new Color('#b45309'),
      emissiveIntensity: 0.25,
      roughness: 0.55,
      metalness: 0.1,
      transparent,
      opacity: (isActive ? 0.95 : 0.72) * sideOpacity,
    });
    const bodyMesh = new Mesh(bodyGeom, bodyMat);
    bodyMesh.position.copy(bodyPos);
    group.add(bodyMesh);
  }

  return group;
}

/**
 * Renders procedurally generated 3D rework geometry with continuous smooth
 * concentric splines (stripped tinned-copper conductor + capped insulated
 * jacket), realistic collinear lifted gull-wing leads + heat-shrink sleeves,
 * and conformal staking epoxy dots locked frame-for-frame to `<BoardViewer>`.
 */
export function Rework3DOverlay({
  visible,
  xrayActive = false,
  mods,
  activeModId,
  boardBounds,
  boardThicknessMm,
  getLeadDirection,
  onMoveWaypoint,
  renderNowRef,
  getCameraPose,
}: Rework3DOverlayProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const labelLayerRef = useRef<HTMLDivElement | null>(null);

  const sceneRef = useRef<Scene | null>(null);
  const rootGroupRef = useRef<Group | null>(null);
  const rendererRef = useRef<WebGLRenderer | null>(null);
  const cameraRef = useRef<PerspectiveCamera | null>(null);
  const viewingTopRef = useRef<boolean>(true);

  const modsRef = useRef(mods);
  const activeModIdRef = useRef(activeModId);
  const xrayRef = useRef(xrayActive);
  const thicknessRef = useRef(boardThicknessMm);
  const getLeadDirRef = useRef(getLeadDirection);
  const onMoveWaypointRef = useRef(onMoveWaypoint);
  const getCameraPoseRef = useRef(getCameraPose);
  modsRef.current = mods;
  activeModIdRef.current = activeModId;
  xrayRef.current = xrayActive;
  thicknessRef.current = boardThicknessMm;
  getLeadDirRef.current = getLeadDirection;
  onMoveWaypointRef.current = onMoveWaypoint;
  getCameraPoseRef.current = getCameraPose;

  const [hoverTip, setHoverTip] = useState<{ text: string; x: number; y: number } | null>(null);

  // Interactive raycast dragging on active wire's magenta 3D waypoint beads + hover tooltips
  useEffect(() => {
    if (!visible) { setHoverTip(null); return; }
    const raycaster = new Raycaster();
    const ndc = new Vector2();
    const hitPlane = new Plane(new Vector3(0, 1, 0), 0);
    const hitPt = new Vector3();
    let dragging: { modId: string; wpIndex: number; planeY: number } | null = null;
    let lastHoverTs = 0;

    const toNdc = (clientX: number, clientY: number): boolean => {
      const container = containerRef.current;
      if (!container) return false;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) return false;
      if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return false;
      ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
      return true;
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || !onMoveWaypointRef.current) return;
      const cam = cameraRef.current;
      const root = rootGroupRef.current;
      if (!cam || !root || !toNdc(e.clientX, e.clientY)) return;
      const beads: Mesh[] = [];
      root.traverse((obj) => {
        if (obj instanceof Mesh && obj.userData?.rwWaypoint) beads.push(obj);
      });
      if (beads.length === 0) return;
      raycaster.setFromCamera(ndc, cam);
      const hits = raycaster.intersectObjects(beads, false);
      if (hits.length === 0) return;
      const meta = hits[0].object.userData as { modId: string; wpIndex: number; side: 'TOP' | 'BOT'; liftMm: number };
      const halfT = Math.max(0.2, thicknessRef.current ?? 1.6) / 2000;
      const planeY = meta.side === 'BOT' ? -halfT - meta.liftMm / 1000 : halfT + meta.liftMm / 1000;
      dragging = { modId: meta.modId, wpIndex: meta.wpIndex, planeY };
      e.stopPropagation();
      e.preventDefault();
    };

    const onMove = (e: PointerEvent) => {
      const cam = cameraRef.current;
      if (dragging && onMoveWaypointRef.current) {
        if (!cam || !toNdc(e.clientX, e.clientY)) return;
        hitPlane.set(new Vector3(0, 1, 0), -dragging.planeY);
        raycaster.setFromCamera(ndc, cam);
        if (raycaster.ray.intersectPlane(hitPlane, hitPt)) {
          onMoveWaypointRef.current(dragging.modId, dragging.wpIndex, {
            xMm: Number((hitPt.x * 1000).toFixed(2)),
            yMm: Number((-hitPt.z * 1000).toFixed(2)),
          });
        }
        e.stopPropagation();
        return;
      }
      const now = performance.now();
      if (now - lastHoverTs < 45) return;
      lastHoverTs = now;
      const root = rootGroupRef.current;
      const container = containerRef.current;
      if (
        e.target instanceof Element &&
        e.target.closest('[data-camera-nav-ignore], aside, [role="dialog"], [role="menu"]')
      ) {
        setHoverTip((prev) => (prev ? null : prev));
        return;
      }
      if (!cam || !root || !container || !toNdc(e.clientX, e.clientY)) {
        setHoverTip((prev) => (prev ? null : prev));
        return;
      }
      const targets: Mesh[] = [];
      root.traverse((obj) => {
        if (obj instanceof Mesh && obj.userData?.rwTooltip) targets.push(obj);
      });
      if (targets.length === 0) {
        setHoverTip((prev) => (prev ? null : prev));
        return;
      }
      raycaster.setFromCamera(ndc, cam);
      const hits = raycaster.intersectObjects(targets, false);
      if (hits.length === 0) {
        setHoverTip((prev) => (prev ? null : prev));
        return;
      }
      const rect = container.getBoundingClientRect();
      const text = String(hits[0].object.userData.rwTooltip);
      setHoverTip({ text, x: e.clientX - rect.left + 12, y: e.clientY - rect.top - 10 });
    };

    const onUp = () => { dragging = null; };

    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
    };
  }, [visible, Boolean(onMoveWaypoint)]);

  const rebuildSceneGeometry = (viewingTop: boolean) => {
    const root = rootGroupRef.current;
    if (!root) return;
    disposeGroup(root);
    const halfThicknessM = Math.max(0.2, thicknessRef.current ?? 1.6) / 2000;
    const shown = modsRef.current.filter((m) => m.visible && isModPlaced(m));
    const { stackTiers } = computeWireStackOffsets(modsRef.current);
    for (const mod of shown) {
      const onOpposite = (mod.side === 'TOP' && !viewingTop) || (mod.side === 'BOT' && viewingTop);
      const sideOpacity = onOpposite && !xrayRef.current ? 0.24 : 1.0;
      const isActive = mod.id === activeModIdRef.current;
      const tier = stackTiers.get(mod.id) ?? 0;
      root.add(buildModGroup(mod, isActive, halfThicknessM, sideOpacity, tier, getLeadDirRef.current));
    }
  };

  useEffect(() => {
    if (!visible || !boardBounds) return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        premultipliedAlpha: true,
        preserveDrawingBuffer: true, // enables composited 3D traveler screenshots
      });
    } catch {
      return;
    }
    // Real DPR (capped at 2 as authored), not the app-wide 1.5 render
    // cap: this canvas is composited into traveler screenshots, so its
    // resolution is export fidelity, not just on-screen fill cost.
    renderer.setPixelRatio(Math.min(getRealDevicePixelRatio(), 2));
    renderer.setClearColor(0x000000, 0);

    const scene = new Scene();
    const hemi = new HemisphereLight(0xffffff, 0x475569, 1.5);
    const key = new DirectionalLight(0xffffff, 1.25);
    key.position.set(0.3, 0.85, 0.55);
    const under = new DirectionalLight(0xe2e8f0, 0.75);
    under.position.set(-0.3, -0.85, -0.4);
    scene.add(hemi, key, under);

    const root = new Group();
    scene.add(root);

    const camera = new PerspectiveCamera(VIEWER_CAMERA_FOV_DEG, 1, 1e-4, 10);
    camera.up.set(0, 1, 0);

    rendererRef.current = renderer;
    sceneRef.current = scene;
    rootGroupRef.current = root;
    cameraRef.current = camera;

    rebuildSceneGeometry(viewingTopRef.current);

    let lastSizeKey = '';
    let rafId = 0;

    const renderOnce = () => {
      const pose = getCameraPoseRef.current();
      const rect = container.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      if (pose && w > 1 && h > 1) {
        const sizeKey = `${w}x${h}`;
        if (sizeKey !== lastSizeKey) {
          lastSizeKey = sizeKey;
          renderer.setSize(w, h, false);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
        }
        const nowTop = pose.position[1] >= pose.target[1];
        if (nowTop !== viewingTopRef.current) {
          viewingTopRef.current = nowTop;
          rebuildSceneGeometry(nowTop);
        }
        camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
        camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
        camera.updateMatrixWorld(true);
        renderer.render(scene, camera);

        const layer = labelLayerRef.current;
        if (layer) {
          const halfT = Math.max(0.2, thicknessRef.current ?? 1.6) / 2000;
          const nodes = layer.querySelectorAll<HTMLElement>('[data-rw-label]');
          for (const node of nodes) {
            const xm = Number(node.dataset.x);
            const ym = Number(node.dataset.y);
            const lm = Number(node.dataset.lift);
            const side = node.dataset.side === 'BOT' ? 'BOT' : 'TOP';
            const v = mmToWorld(xm, ym, side, halfT, lm).project(camera);
            if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || v.z < -1 || v.z > 1) {
              node.style.display = 'none';
            } else {
              node.style.display = 'block';
              node.style.transform = `translate(${((v.x * 0.5 + 0.5) * w + 7).toFixed(1)}px, ${((-v.y * 0.5 + 0.5) * h - 10).toFixed(1)}px)`;
            }
          }
        }
      }
    };

    if (renderNowRef) renderNowRef.current = renderOnce;

    const tick = () => {
      renderOnce();
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      if (renderNowRef) renderNowRef.current = null;
      disposeGroup(root);
      renderer.dispose();
      rendererRef.current = null;
      sceneRef.current = null;
      rootGroupRef.current = null;
      cameraRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, Boolean(boardBounds)]);

  useEffect(() => {
    if (!visible || !rootGroupRef.current) return;
    rebuildSceneGeometry(viewingTopRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, mods, activeModId, xrayActive, boardThicknessMm]);

  if (!visible || !boardBounds) return null;
  const shown = mods.filter((m) => m.visible && isModPlaced(m));

  return (
    <div
      ref={containerRef}
      data-testid="rework-3d-overlay"
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
    >
      <canvas ref={canvasRef} data-testid="rework-3d-canvas" className="block h-full w-full" />
      <div ref={labelLayerRef} className="pointer-events-none absolute inset-0 overflow-hidden">
        {shown.map((mod) => {
          const isActive = mod.id === activeModId;
          if (!isActive) return null;
          const wireOd = resolveWireSpec(mod.wire).odMm;
          const wireR = Math.max(0.25, wireOd / 2);
          const { stackTiers } = computeWireStackOffsets(mods);
          const tierLift = (stackTiers.get(mod.id) ?? 0) * (wireOd * 1.15);
          const baseLblLift = Math.max(0.85, wireR + (mod.liftHeightMm ?? 0) + tierLift + 0.65);
          const aIsLifted = mod.fromTerminationMode === 'lifted-lead' || mod.fromTerminationMode === 'lifted-lead-and-pad';
          const bIsLifted = mod.toTerminationMode === 'lifted-lead' || mod.toTerminationMode === 'lifted-lead-and-pad';
          const lblLiftA = aIsLifted ? baseLblLift + 1.05 : baseLblLift;
          const lblLiftB = bIsLifted ? baseLblLift + 1.05 : baseLblLift;
          if (mod.kind === 'remove-component') {
            return (
              <span
                key={`${mod.id}-lbl-dnp`}
                data-rw-label
                data-x={mod.fromPt.xMm}
                data-y={mod.fromPt.yMm}
                data-lift={0.9}
                data-side={mod.side}
                className="absolute left-0 top-0 whitespace-nowrap rounded border border-rose-400/80 bg-rose-950/90 px-1 py-0.5 font-mono text-[9px] font-bold text-rose-100 shadow"
                style={{ display: 'none' }}
              >
                {mod.label} DNP
              </span>
            );
          }
          const hsA = mod.fromHeatshrink && aIsLifted ? ' · HS' : '';
          const hsB = mod.toHeatshrink && bIsLifted ? ' · HS' : '';
          return (
            <div key={`${mod.id}-lbls`}>
              <span
                data-rw-label
                data-x={mod.fromPt.xMm}
                data-y={mod.fromPt.yMm}
                data-lift={lblLiftA}
                data-side={mod.side}
                className="absolute left-0 top-0 whitespace-nowrap rounded border border-amber-400/90 bg-slate-950/90 px-1 py-0.5 font-mono text-[9px] font-bold text-amber-300 shadow"
                style={{ display: 'none' }}
              >
                {mod.label}·A{hsA}
              </span>
              {mod.kind !== 'deadbug' && (
                <span
                  data-rw-label
                  data-x={mod.toPt.xMm}
                  data-y={mod.toPt.yMm}
                  data-lift={lblLiftB}
                  data-side={mod.side}
                  className="absolute left-0 top-0 whitespace-nowrap rounded border border-cyan-400/90 bg-slate-950/90 px-1 py-0.5 font-mono text-[9px] font-bold text-cyan-300 shadow"
                  style={{ display: 'none' }}
                >
                  {mod.label}·B{hsB}
                </span>
              )}
            </div>
          );
        })}
      </div>
      {hoverTip && (
        <div
          data-testid="rework-3d-tooltip"
          className="pointer-events-none absolute z-20 whitespace-nowrap rounded border border-cyan-500/70 bg-slate-950/92 px-2 py-1 font-mono text-[10px] font-medium text-cyan-100 shadow-lg"
          style={{ left: hoverTip.x, top: hoverTip.y }}
        >
          {hoverTip.text}
        </div>
      )}
    </div>
  );
}
