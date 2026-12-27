import { useEffect, useRef } from 'react';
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
  Scene,
  SphereGeometry,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { WorldBounds } from '@boardui/viewer';
import {
  buildReworkRoute,
  evaluateReworkCompliance,
  isModPlaced,
  resolveWireSpec,
  type ReworkExitDir,
  type ReworkMod,
  type ReworkPoint2D,
  type ReworkTerminationMode,
} from './reworkData';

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
  const flushLiftMm = wireRadiusMm + archMm;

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

  // Bright, realistic tinned-copper & solder materials (low metalness avoids black renders without IBL!)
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

    // Resolve true outward termination directions (collinear with component leads — NO 90° twists!)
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

    // IPC-A-610 / NASA-STD-8739.4 realistic stripped tinned-copper exposure length (~2.6 mm)
    const spanMm = Math.hypot(endPt.xMm - startPt.xMm, endPt.yMm - startPt.yMm);
    const stripLenMm = Math.max(1.2, Math.min(2.6, spanMm * 0.24));
    const exitStraightMm = stripLenMm + 1.4;

    const aLiftMm = aLifted ? Math.max(0.95, wireRadiusMm + 0.55) : Math.max(0.14, conductorRadiusMm + 0.06);
    const bLiftMm = bLifted ? Math.max(0.95, wireRadiusMm + 0.55) : Math.max(0.14, conductorRadiusMm + 0.06);

    const renderTermHardware = (
      pt: ReworkPoint2D,
      dir: { x: number; y: number },
      mode: ReworkTerminationMode,
      heatshrink: boolean,
      accentHex: string,
      termLiftMm: number,
    ) => {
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
        // Bent gold gull-wing lead emerging smoothly along the exact lead plane (`dir`)
        const shoulder = mmToWorld(pt.xMm - dir.x * 0.65, pt.yMm - dir.y * 0.65, mod.side, halfThicknessM, 0.72);
        const knee = mmToWorld(pt.xMm - dir.x * 0.15, pt.yMm - dir.y * 0.15, mod.side, halfThicknessM, termLiftMm * 0.82);
        const tip = mmToWorld(pt.xMm + dir.x * 1.55, pt.yMm + dir.y * 1.55, mod.side, halfThicknessM, termLiftMm);
        const leadCurve = new CatmullRomCurve3([shoulder, knee, tip], false, 'centripetal', 0.1);
        group.add(new Mesh(new TubeGeometry(leadCurve, 18, 0.00018, 8, false), goldLeadMat));

        // Wetted solder fillet along the lead/copper overlap
        const fillet = makeSegmentCylinder(
          mmToWorld(pt.xMm + dir.x * 0.3, pt.yMm + dir.y * 0.3, mod.side, halfThicknessM, termLiftMm + 0.03),
          mmToWorld(pt.xMm + dir.x * 1.45, pt.yMm + dir.y * 1.45, mod.side, halfThicknessM, termLiftMm + 0.03),
          Math.max(0.00024, conductorRadiusM * 1.38),
          solderFilletMat,
          10,
        );
        if (fillet) group.add(fillet);

        // Coaxial heat-shrink / PTFE sleeve wrapping the lifted lead + wire overlap strictly along `dir`
        if (heatshrink) {
          const hsStart = mmToWorld(pt.xMm + dir.x * 0.05, pt.yMm + dir.y * 0.05, mod.side, halfThicknessM, termLiftMm + 0.03);
          const hsEnd = mmToWorld(pt.xMm + dir.x * (stripLenMm + 0.5), pt.yMm + dir.y * (stripLenMm + 0.5), mod.side, halfThicknessM, termLiftMm + 0.03);
          const hsMat = new MeshStandardMaterial({
            color: new Color('#d97706'),
            roughness: 0.48,
            metalness: 0.04,
            transparent: true,
            opacity: 0.78 * sideOpacity,
          });
          const sleeve = makeSegmentCylinder(hsStart, hsEnd, Math.max(0.00038, wireRadiusM * 1.38), hsMat, 14);
          if (sleeve) group.add(sleeve);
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
          // Isolated upward-bent component lead above the vacated pad
          const shoulder = mmToWorld(pt.xMm - dir.x * 0.65, pt.yMm - dir.y * 0.65, mod.side, halfThicknessM, 0.72);
          const liftedTip = mmToWorld(pt.xMm + dir.x * 0.9, pt.yMm + dir.y * 0.9, mod.side, halfThicknessM, 1.25);
          const liftCurve = new CatmullRomCurve3([shoulder, liftedTip]);
          group.add(new Mesh(new TubeGeometry(liftCurve, 12, 0.00017, 8, false), goldLeadMat));
          const cap = new Mesh(
            new SphereGeometry(0.00024, 10, 8),
            new MeshStandardMaterial({ color: new Color('#f59e0b'), roughness: 0.5, transparent, opacity: sideOpacity }),
          );
          cap.position.copy(liftedTip);
          group.add(cap);
        }
      }
    };

    renderTermHardware(startPt, dirA, aMode, Boolean(mod.fromHeatshrink), '#f59e0b', aLiftMm);
    renderTermHardware(endPt, dirB, bMode, Boolean(mod.toHeatshrink), '#22d3ee', bLiftMm);

    // Build ONE continuous smooth 3D centerline spline exiting straight along dirA and entering straight along dirB!
    const aStart = mmToWorld(startPt.xMm, startPt.yMm, mod.side, halfThicknessM, aLiftMm);
    const aExit = mmToWorld(startPt.xMm + dirA.x * exitStraightMm, startPt.yMm + dirA.y * exitStraightMm, mod.side, halfThicknessM, aLifted ? aLiftMm : flushLiftMm);
    const bExit = mmToWorld(endPt.xMm + dirB.x * exitStraightMm, endPt.yMm + dirB.y * exitStraightMm, mod.side, halfThicknessM, bLifted ? bLiftMm : flushLiftMm);
    const bEnd = mmToWorld(endPt.xMm, endPt.yMm, mod.side, halfThicknessM, bLiftMm);

    const splinePts: Vector3[] = [aStart, aExit];
    // Include user-placed custom waypoints (skip points too close to the straight lead-out segment)
    for (const wp of mod.waypoints) {
      if (Math.hypot(wp.xMm - startPt.xMm, wp.yMm - startPt.yMm) < exitStraightMm * 0.75) continue;
      if (Math.hypot(wp.xMm - endPt.xMm, wp.yMm - endPt.yMm) < exitStraightMm * 0.75) continue;
      splinePts.push(mmToWorld(wp.xMm, wp.yMm, mod.side, halfThicknessM, flushLiftMm));
    }
    splinePts.push(bExit, bEnd);

    const cleanPts: Vector3[] = [];
    for (const p of splinePts) {
      if (cleanPts.length === 0 || cleanPts[cleanPts.length - 1].distanceTo(p) > 0.00008) {
        cleanPts.push(p);
      }
    }

    if (cleanPts.length >= 2) {
      const fullCurve = new CatmullRomCurve3(cleanPts, false, 'centripetal', 0.2);
      const totalLenM = fullCurve.getLength();
      const stripFrac = Math.min(0.28, (stripLenMm / 1000) / Math.max(0.001, totalLenM));

      // 1. Sample full smooth curve points
      const numSamples = Math.max(40, Math.min(180, Math.round(totalLenM * 6000)));
      const samplePts = fullCurve.getSpacedPoints(numSamples);

      // Helper to build a sub-tube strictly along the SAME spline (concentric, ZERO kinks!)
      const iStart = Math.max(1, Math.round(stripFrac * numSamples));
      const iEnd = Math.min(numSamples - 1, Math.round((1 - stripFrac) * numSamples));

      // Stripped tinned-copper conductor at Start (A)
      if (iStart >= 1) {
        const cA = new CatmullRomCurve3(samplePts.slice(0, iStart + 1));
        group.add(new Mesh(new TubeGeometry(cA, Math.max(8, iStart * 2), conductorRadiusM, 10, false), tinCopperMat));
      }
      // Stripped tinned-copper conductor at End (B)
      if (numSamples - iEnd >= 1) {
        const cB = new CatmullRomCurve3(samplePts.slice(iEnd));
        group.add(new Mesh(new TubeGeometry(cB, Math.max(8, (numSamples - iEnd) * 2), conductorRadiusM, 10, false), tinCopperMat));
      }

      // Main white/colored insulated wire jacket + SOLID end-face caps!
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
          color: wireColor.clone().multiplyScalar(0.86),
          roughness: 0.55,
          metalness: 0.05,
          transparent: transparent || !isActive,
          opacity: (isActive ? 1.0 : 0.72) * sideOpacity,
        });
        const insulSegs = Math.max(24, Math.min(180, insulPts.length));
        group.add(new Mesh(new TubeGeometry(insulCurve, insulSegs, wireRadiusM, 14, false), wireMat));

        // Solid end-face discs so the cut insulation reads like real PTFE/ETFE jacket
        const tanA = new Vector3().subVectors(insulPts[0], insulPts[1]);
        const tanB = new Vector3().subVectors(insulPts[insulPts.length - 1], insulPts[insulPts.length - 2]);
        group.add(makeEndCap(insulPts[0], tanA, wireRadiusM, capMat));
        group.add(makeEndCap(insulPts[insulPts.length - 1], tanB, wireRadiusM, capMat));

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

      // Conformal staking epoxy / RTV dots hugging the wire along the ACTUAL smooth curve
      const bondMat = new MeshStandardMaterial({
        color: new Color('#10b981'),
        roughness: 0.42,
        metalness: 0.04,
        transparent: true,
        opacity: (isActive ? 0.88 : 0.62) * sideOpacity,
      });
      const bondCount = Math.max(0, route.bondPoints.length);
      const bondR = Math.max(0.00046, wireRadiusM * 1.52);
      for (let bi = 0; bi < bondCount; bi++) {
        const t = (bi + 1) / (bondCount + 1);
        const pt = fullCurve.getPoint(0.15 + t * 0.7);
        const blob = new Mesh(new SphereGeometry(bondR, 14, 10), bondMat);
        blob.position.set(pt.x, mmToWorld(0, 0, mod.side, halfThicknessM, flushLiftMm * 0.5).y, pt.z);
        blob.scale.set(1.25, 0.58, 1.25);
        group.add(blob);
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
  const getCameraPoseRef = useRef(getCameraPose);
  modsRef.current = mods;
  activeModIdRef.current = activeModId;
  xrayRef.current = xrayActive;
  thicknessRef.current = boardThicknessMm;
  getLeadDirRef.current = getLeadDirection;
  getCameraPoseRef.current = getCameraPose;

  const rebuildSceneGeometry = (viewingTop: boolean) => {
    const root = rootGroupRef.current;
    if (!root) return;
    disposeGroup(root);
    const halfThicknessM = Math.max(0.2, thicknessRef.current ?? 1.6) / 2000;
    const shown = modsRef.current.filter((m) => m.visible && isModPlaced(m));
    for (const mod of shown) {
      const onOpposite = (mod.side === 'TOP' && !viewingTop) || (mod.side === 'BOT' && viewingTop);
      const sideOpacity = onOpposite && !xrayRef.current ? 0.24 : 1.0;
      const isActive = mod.id === activeModIdRef.current;
      root.add(buildModGroup(mod, isActive, halfThicknessM, sideOpacity, getLeadDirRef.current));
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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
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

    const camera = new PerspectiveCamera(35, 1, 1e-4, 10);
    camera.up.set(0, 1, 0);

    rendererRef.current = renderer;
    sceneRef.current = scene;
    rootGroupRef.current = root;
    cameraRef.current = camera;

    rebuildSceneGeometry(viewingTopRef.current);

    let lastSizeKey = '';
    let rafId = 0;

    const tick = () => {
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
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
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
          const wireR = Math.max(0.25, resolveWireSpec(mod.wire).odMm / 2);
          const lblLift = Math.max(0.65, wireR + (mod.liftHeightMm ?? 0) + 0.45);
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
          const hsA = mod.fromHeatshrink && (mod.fromTerminationMode === 'lifted-lead' || mod.fromTerminationMode === 'lifted-lead-and-pad') ? ' · HS' : '';
          const hsB = mod.toHeatshrink && (mod.toTerminationMode === 'lifted-lead' || mod.toTerminationMode === 'lifted-lead-and-pad') ? ' · HS' : '';
          return (
            <div key={`${mod.id}-lbls`}>
              <span
                data-rw-label
                data-x={mod.fromPt.xMm}
                data-y={mod.fromPt.yMm}
                data-lift={lblLift}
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
                  data-lift={lblLift}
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
    </div>
  );
}
