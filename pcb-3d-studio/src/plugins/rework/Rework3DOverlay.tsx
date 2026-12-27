import { useEffect, useRef } from 'react';
import {
  BoxGeometry,
  CatmullRomCurve3,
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
  /** Optional helper returning the outward unit normal of a component lead in board XY mm. */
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

/**
 * Generates corner-filleted points in board mm before building the 3D tube curve
 * so straight runs stay taut and bends obey IPC minimum bend radius.
 */
function buildFilletedBoardPoints(points: readonly ReworkPoint2D[], radiusMm: number, arcSegs = 6): ReworkPoint2D[] {
  if (points.length < 3 || radiusMm <= 0.05) return [...points];
  const out: ReworkPoint2D[] = [points[0]];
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
      out.push(curr);
      continue;
    }
    const r = Math.min(radiusMm, len1 * 0.42, len2 * 0.42);
    const pStart: ReworkPoint2D = { xMm: curr.xMm + (v1x / len1) * r, yMm: curr.yMm + (v1y / len1) * r };
    const pEnd: ReworkPoint2D = { xMm: curr.xMm + (v2x / len2) * r, yMm: curr.yMm + (v2y / len2) * r };
    for (let s = 0; s <= arcSegs; s++) {
      const t = s / arcSegs;
      const omt = 1 - t;
      out.push({
        xMm: omt * omt * pStart.xMm + 2 * omt * t * curr.xMm + t * t * pEnd.xMm,
        yMm: omt * omt * pStart.yMm + 2 * omt * t * curr.yMm + t * t * pEnd.yMm,
      });
    }
  }
  out.push(points[points.length - 1]);
  return out;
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

/** Computes a snapped outward unit vector along the dominant axis of the lead plane. */
function snapToLeadAxis(dx: number, dy: number): { x: number; y: number } {
  if (Math.hypot(dx, dy) < 1e-4) return { x: 1, y: 0 };
  if (Math.abs(dx) >= Math.abs(dy)) return { x: dx >= 0 ? 1 : -1, y: 0 };
  return { x: 0, y: dy >= 0 ? 1 : -1 };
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
  const wireRadiusMm = Math.max(0.12, resolvedWire.odMm / 2);
  const wireRadiusM = wireRadiusMm / 1000;
  const conductorRadiusMm = Math.max(0.06, resolvedWire.conductorOdMm / 2);
  const conductorRadiusM = conductorRadiusMm / 1000;
  // Base route sits FLUSH on the PCB laminate (bottom of insulation kisses soldermask)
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

  const tinMat = new MeshStandardMaterial({
    color: new Color('#dde3eb'),
    metalness: 0.88,
    roughness: 0.22,
    transparent,
    opacity: sideOpacity,
  });
  const solderFilletMat = new MeshStandardMaterial({
    color: new Color('#c5ccd6'),
    metalness: 0.9,
    roughness: 0.18,
    transparent,
    opacity: sideOpacity,
  });
  const goldLeadMat = new MeshStandardMaterial({
    color: new Color('#d9b04c'),
    metalness: 0.82,
    roughness: 0.28,
    transparent,
    opacity: sideOpacity,
  });

  const buildEndTermination = (
    targetId: string,
    pt: ReworkPoint2D,
    neighborPt: ReworkPoint2D,
    mode: ReworkTerminationMode = 'pad-with-lead',
    heatshrink = false,
    accentHex: string,
  ): { stripStartWorld: Vector3; stripEndWorld: Vector3; exitWorld: Vector3; leadDir: { x: number; y: number } } => {
    const rawLeadDir = getLeadDirection?.(targetId, pt) ?? {
      x: neighborPt.xMm - pt.xMm,
      y: neighborPt.yMm - pt.yMm,
    };
    const leadDir = snapToLeadAxis(rawLeadDir.x, rawLeadDir.y);
    const padPos = mmToWorld(pt.xMm, pt.yMm, mod.side, halfThicknessM, 0.04);

    // Subtle colored ring flush on the pad to distinguish A (amber) vs B (cyan)
    const accentMat = new MeshStandardMaterial({
      color: new Color(accentHex),
      emissive: new Color(accentHex).multiplyScalar(0.25),
      roughness: 0.4,
      transparent: true,
      opacity: (isActive ? 0.85 : 0.55) * sideOpacity,
    });
    const padMarker = new Mesh(new CylinderGeometry(Math.max(0.00038, wireRadiusM * 1.15), Math.max(0.00042, wireRadiusM * 1.25), 0.00008, 16), accentMat);
    padMarker.position.copy(padPos);
    group.add(padMarker);

    if (mode === 'lifted-lead' || mode === 'lifted-lead-and-pad') {
      // Realistic bent gull-wing lead rising off the pad along the lead's true axis
      const shoulder = mmToWorld(pt.xMm - leadDir.x * 0.48, pt.yMm - leadDir.y * 0.48, mod.side, halfThicknessM, 0.72);
      const knee = mmToWorld(pt.xMm - leadDir.x * 0.14, pt.yMm - leadDir.y * 0.14, mod.side, halfThicknessM, 0.58);
      const liftTipMm = Math.max(0.95, wireRadiusMm + 0.62);
      const leadEnd = mmToWorld(pt.xMm + leadDir.x * 1.25, pt.yMm + leadDir.y * 1.25, mod.side, halfThicknessM, liftTipMm);
      const leadCurve = new CatmullRomCurve3([shoulder, knee, leadEnd], false, 'centripetal', 0.12);
      group.add(new Mesh(new TubeGeometry(leadCurve, 18, 0.00017, 8, false), goldLeadMat));

      // Stripped tinned-copper wire runs STRICTLY IN PARALLEL (collinear) with lifted lead tip
      const stripStart = mmToWorld(pt.xMm + leadDir.x * 0.35, pt.yMm + leadDir.y * 0.35, mod.side, halfThicknessM, liftTipMm + conductorRadiusMm * 0.55);
      const stripEnd = mmToWorld(pt.xMm + leadDir.x * 2.15, pt.yMm + leadDir.y * 2.15, mod.side, halfThicknessM, liftTipMm + conductorRadiusMm * 0.55);
      const stripCyl = makeSegmentCylinder(stripStart, stripEnd, conductorRadiusM, tinMat, 10);
      if (stripCyl) group.add(stripCyl);

      // Wetted solder fillet along the lead/copper overlap
      const fillet = makeSegmentCylinder(
        mmToWorld(pt.xMm + leadDir.x * 0.48, pt.yMm + leadDir.y * 0.48, mod.side, halfThicknessM, liftTipMm + conductorRadiusMm * 0.2),
        mmToWorld(pt.xMm + leadDir.x * 1.22, pt.yMm + leadDir.y * 1.22, mod.side, halfThicknessM, liftTipMm + conductorRadiusMm * 0.2),
        Math.max(0.00024, conductorRadiusM * 1.45),
        solderFilletMat,
        10,
      );
      if (fillet) group.add(fillet);

      // Coaxial heat-shrink / PTFE sleeve wrapping the lifted lead + wire joint
      if (heatshrink) {
        const hsStart = mmToWorld(pt.xMm + leadDir.x * 0.22, pt.yMm + leadDir.y * 0.22, mod.side, halfThicknessM, liftTipMm + conductorRadiusMm * 0.25);
        const hsEnd = mmToWorld(pt.xMm + leadDir.x * 2.55, pt.yMm + leadDir.y * 2.55, mod.side, halfThicknessM, liftTipMm + conductorRadiusMm * 0.25);
        const hsMat = new MeshStandardMaterial({
          color: new Color('#d97706'),
          roughness: 0.52,
          metalness: 0.04,
          transparent: true,
          opacity: 0.78 * sideOpacity,
        });
        const sleeve = makeSegmentCylinder(hsStart, hsEnd, Math.max(0.00038, wireRadiusM * 1.42), hsMat, 14);
        if (sleeve) group.add(sleeve);
      }

      // Optional secondary bridge down to vacated pad underneath
      if (mode === 'lifted-lead-and-pad') {
        const bridgeTop = mmToWorld(pt.xMm + leadDir.x * 0.55, pt.yMm + leadDir.y * 0.55, mod.side, halfThicknessM, liftTipMm);
        const bridgeMid = mmToWorld(pt.xMm + leadDir.x * 0.22, pt.yMm + leadDir.y * 0.22, mod.side, halfThicknessM, liftTipMm * 0.45);
        const bridgeCurve = new CatmullRomCurve3([padPos, bridgeMid, bridgeTop], false, 'centripetal', 0.15);
        group.add(new Mesh(new TubeGeometry(bridgeCurve, 12, Math.max(0.00011, conductorRadiusM * 0.72), 8, false), tinMat));
      }

      // Insulation continues straight out along the lead plane before sloping smoothly down to PCB
      const exitWorld = mmToWorld(pt.xMm + leadDir.x * 3.15, pt.yMm + leadDir.y * 3.15, mod.side, halfThicknessM, flushLiftMm);
      return { stripStartWorld: stripStart, stripEndWorld: stripEnd, exitWorld, leadDir };
    }

    // Pad-seated modes (1. Solder to termination on pad, or 2. Lift lead → solder wire to vacated pad)
    const dome = new Mesh(new SphereGeometry(Math.max(0.00028, conductorRadiusM * 1.85), 14, 10), solderFilletMat);
    dome.position.set(padPos.x, padPos.y + (mod.side === 'BOT' ? -0.00004 : 0.00004), padPos.z);
    dome.scale.set(1.25, 0.52, 1.25);
    group.add(dome);

    if (mode === 'pad-lead-lifted') {
      // Show the component lead bent cleanly upward & isolated away from the vacated pad
      const shoulder = mmToWorld(pt.xMm - leadDir.x * 0.48, pt.yMm - leadDir.y * 0.48, mod.side, halfThicknessM, 0.72);
      const liftEnd = mmToWorld(pt.xMm + leadDir.x * 0.85, pt.yMm + leadDir.y * 0.85, mod.side, halfThicknessM, 1.25);
      const liftCurve = new CatmullRomCurve3([shoulder, liftEnd], false, 'centripetal', 0.1);
      group.add(new Mesh(new TubeGeometry(liftCurve, 12, 0.00017, 8, false), goldLeadMat));
      const isoCap = new Mesh(
        new SphereGeometry(0.00024, 10, 8),
        new MeshStandardMaterial({ color: new Color('#f59e0b'), roughness: 0.55, transparent, opacity: sideOpacity }),
      );
      isoCap.position.copy(liftEnd);
      group.add(isoCap);
    }

    // Stripped tinned-copper conductor exits FLUSH along the route direction (no vertical column!)
    const routeDx = neighborPt.xMm - pt.xMm;
    const routeDy = neighborPt.yMm - pt.yMm;
    const routeLen = Math.hypot(routeDx, routeDy) || 1;
    const rx = routeDx / routeLen;
    const ry = routeDy / routeLen;
    const stripLenMm = Math.min(1.35, Math.max(0.5, routeLen * 0.22));
    const stripStart = mmToWorld(pt.xMm, pt.yMm, mod.side, halfThicknessM, Math.max(0.1, conductorRadiusMm + 0.03));
    const stripEnd = mmToWorld(
      pt.xMm + rx * stripLenMm,
      pt.yMm + ry * stripLenMm,
      mod.side,
      halfThicknessM,
      Math.max(wireRadiusMm, conductorRadiusMm + 0.05) + archMm,
    );
    const bareCyl = makeSegmentCylinder(stripStart, stripEnd, conductorRadiusM, tinMat, 10);
    if (bareCyl) group.add(bareCyl);

    return { stripStartWorld: stripStart, stripEndWorld: stripEnd, exitWorld: stripEnd, leadDir };
  };

  if (mod.kind !== 'deadbug' && route.points.length >= 2) {
    const filleted = buildFilletedBoardPoints(route.points, Math.max(0.8, compliance.wire.minBendRadiusMm));
    const firstNeighbor = filleted[1] ?? mod.toPt;
    const lastNeighbor = filleted[filleted.length - 2] ?? mod.fromPt;

    const termA = buildEndTermination(mod.fromTarget, mod.fromPt, firstNeighbor, mod.fromTerminationMode, mod.fromHeatshrink, '#f59e0b');
    const termB = buildEndTermination(mod.toTarget, mod.toPt, lastNeighbor, mod.toTerminationMode, mod.toHeatshrink, '#22d3ee');

    // Insulated wire body spans cleanly between the two stripped tinned-copper ends (resting FLUSH on board!)
    const worldPts: Vector3[] = [termA.stripEndWorld];
    const aLifted = mod.fromTerminationMode === 'lifted-lead' || mod.fromTerminationMode === 'lifted-lead-and-pad';
    const bLifted = mod.toTerminationMode === 'lifted-lead' || mod.toTerminationMode === 'lifted-lead-and-pad';
    if (aLifted) worldPts.push(termA.exitWorld);

    for (let i = 1; i < filleted.length - 1; i++) {
      const p = filleted[i];
      if (Math.hypot(p.xMm - mod.fromPt.xMm, p.yMm - mod.fromPt.yMm) < 1.35) continue;
      if (Math.hypot(p.xMm - mod.toPt.xMm, p.yMm - mod.toPt.yMm) < 1.35) continue;
      worldPts.push(mmToWorld(p.xMm, p.yMm, mod.side, halfThicknessM, flushLiftMm));
    }

    if (bLifted) worldPts.push(termB.exitWorld);
    worldPts.push(termB.stripEndWorld);

    const cleanPts: Vector3[] = [];
    for (const p of worldPts) {
      if (cleanPts.length === 0 || cleanPts[cleanPts.length - 1].distanceTo(p) > 0.00005) {
        cleanPts.push(p);
      }
    }

    if (cleanPts.length >= 2) {
      const curve = new CatmullRomCurve3(cleanPts, false, 'centripetal', 0.15);
      const tubularSegs = Math.max(24, Math.min(200, cleanPts.length * 8));
      const tubeGeom = new TubeGeometry(curve, tubularSegs, wireRadiusM, 12, false);
      const wireColor = new Color(mod.wireColorHex || '#f8fafc');
      const wireMat = new MeshStandardMaterial({
        color: wireColor,
        roughness: 0.36,
        metalness: 0.06,
        emissive: isActive ? wireColor.clone().multiplyScalar(0.1) : new Color('#000000'),
        transparent: transparent || !isActive,
        opacity: (isActive ? 1.0 : 0.72) * sideOpacity,
      });
      group.add(new Mesh(tubeGeom, wireMat));

      // Subtle red compliance halo if IPC check failed
      if (compliance.status === 'fail') {
        const haloGeom = new TubeGeometry(curve, tubularSegs, wireRadiusM * 1.36, 10, false);
        const haloMat = new MeshStandardMaterial({
          color: new Color('#f43f5e'),
          emissive: new Color('#be123c'),
          emissiveIntensity: 0.35,
          transparent: true,
          opacity: 0.32 * sideOpacity,
        });
        group.add(new Mesh(haloGeom, haloMat));
      }
    }

    // Conformal staking epoxy / RTV dots hugging the wire directly on the PCB laminate
    const bondMat = new MeshStandardMaterial({
      color: new Color('#10b981'),
      roughness: 0.42,
      metalness: 0.04,
      transparent: true,
      opacity: (isActive ? 0.88 : 0.62) * sideOpacity,
    });
    const bondR = Math.max(0.00046, wireRadiusM * 1.55);
    for (const bp of route.bondPoints) {
      const bPos = mmToWorld(bp.xMm, bp.yMm, mod.side, halfThicknessM, flushLiftMm * 0.52);
      const blob = new Mesh(new SphereGeometry(bondR, 14, 10), bondMat);
      blob.position.copy(bPos);
      blob.scale.set(1.25, 0.58, 1.25);
      group.add(blob);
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
 * Renders procedurally generated 3D rework geometry (flush board-hugging AWG
 * wire tubes, stripped tinned-copper conductor ends, realistic bent lifted
 * gull-wing leads with parallel wire departure & coaxial heat-shrink sleeves,
 * conformal staking epoxy dots, deadbug IC packages, and DNP markers) in a
 * transparent Three.js WebGL overlay locked frame-for-frame to `<BoardViewer>`.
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
      renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);

    const scene = new Scene();
    const hemi = new HemisphereLight(0xffffff, 0x334155, 1.35);
    const key = new DirectionalLight(0xffffff, 1.15);
    key.position.set(0.3, 0.8, 0.5);
    const under = new DirectionalLight(0xcbd5e1, 0.65);
    under.position.set(-0.3, -0.8, -0.4);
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
      <canvas ref={canvasRef} className="block h-full w-full" />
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
