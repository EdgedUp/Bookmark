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
  Quaternion,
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
function buildFilletedBoardPoints(points: readonly ReworkPoint2D[], radiusMm: number, arcSegs = 5): ReworkPoint2D[] {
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
function makeSegmentCylinder(a: Vector3, b: Vector3, radiusM: number, material: MeshStandardMaterial, radialSegs = 10): Mesh | null {
  const dir = new Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 1e-6) return null;
  const geom = new CylinderGeometry(radiusM, radiusM, len, radialSegs);
  const mesh = new Mesh(geom, material);
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  const quat = new Quaternion().setFromUnitVectors(UP, dir.normalize());
  mesh.quaternion.copy(quat);
  return mesh;
}

function getPackageDimsMm(pkg = ''): [number, number, number] {
  const u = pkg.toUpperCase();
  if (u.includes('SOIC')) return [5.0, 1.5, 4.0];
  if (u.includes('SOT-23') || u.includes('SOT23')) return [2.9, 1.1, 1.6];
  if (u.includes('SOD')) return [2.5, 1.0, 1.3];
  if (u.includes('1206')) return [3.2, 1.0, 1.6];
  if (u.includes('0805')) return [2.0, 0.85, 1.25];
  if (u.includes('0402')) return [1.0, 0.5, 0.5];
  return [1.6, 0.75, 0.8]; // 0603 default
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
): Group {
  const group = new Group();
  const transparent = sideOpacity < 0.99;
  const lift = Math.max(0.3, Math.min(8, mod.liftHeightMm ?? 1.8));
  const resolvedWire = resolveWireSpec(mod.wire);
  // True physically-scaled wire insulation outer radius in meters (AWG 32 = 0.29mm vs AWG 16 = 1.04mm)
  const wireRadiusM = Math.max(0.00018, (resolvedWire.odMm / 2) / 1000);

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

  const addEndpoint = (
    pt: ReworkPoint2D,
    colorHex: string,
    mode: ReworkTerminationMode = 'pad-with-lead',
    heatshrink = false,
    dirSign: 1 | -1 = 1,
  ): Vector3 => {
    const padPos = mmToWorld(pt.xMm, pt.yMm, mod.side, halfThicknessM, 0.04);
    const wireAnchor = mmToWorld(pt.xMm, pt.yMm, mod.side, halfThicknessM, lift);
    const leadTip = mmToWorld(pt.xMm + dirSign * 1.35, pt.yMm + dirSign * 0.4, mod.side, halfThicknessM, Math.max(1.0, lift * 0.9));
    const leadMid = new Vector3().lerpVectors(padPos, leadTip, 0.42);

    const solderMat = new MeshStandardMaterial({
      color: new Color(colorHex),
      metalness: 0.55,
      roughness: 0.28,
      transparent,
      opacity: sideOpacity,
    });
    const silverMat = new MeshStandardMaterial({
      color: new Color('#d4dbe4'),
      metalness: 0.85,
      roughness: 0.22,
      transparent,
      opacity: sideOpacity,
    });
    const jointR = Math.max(0.00032, wireRadiusM * 1.18);

    if (mode === 'pad-lead-lifted') {
      // Wire solders to the vacated pad; lifted lead bends off above the pad
      const dome = new Mesh(new SphereGeometry(jointR, 14, 10), solderMat);
      dome.position.copy(padPos);
      dome.scale.set(1, 0.65, 1);
      group.add(dome);
      const riser = makeSegmentCylinder(padPos, wireAnchor, Math.max(0.00018, wireRadiusM * 0.65), solderMat, 10);
      if (riser) group.add(riser);
      const leadCyl = makeSegmentCylinder(padPos, leadTip, 0.00018, silverMat, 8);
      if (leadCyl) group.add(leadCyl);
      const tipCap = new Mesh(
        new SphereGeometry(0.00028, 10, 8),
        new MeshStandardMaterial({ color: new Color('#fbbf24'), roughness: 0.5, transparent, opacity: sideOpacity }),
      );
      tipCap.position.copy(leadTip);
      group.add(tipCap);
      return wireAnchor;
    }

    if (mode === 'lifted-lead' || mode === 'lifted-lead-and-pad') {
      // Lead is lifted off the pad, wire solders to lifted lead tip (+ coaxial heat-shrink sleeve)
      const leadCyl = makeSegmentCylinder(padPos, leadTip, 0.0002, silverMat, 8);
      if (leadCyl) group.add(leadCyl);
      if (mode === 'lifted-lead-and-pad') {
        const bridge = makeSegmentCylinder(
          padPos,
          leadTip,
          0.00014,
          new MeshStandardMaterial({ color: new Color('#38bdf8'), metalness: 0.6, roughness: 0.3, transparent: true, opacity: 0.78 * sideOpacity }),
          8,
        );
        if (bridge) group.add(bridge);
      }
      if (heatshrink) {
        const sleeveEnd = new Vector3().lerpVectors(leadTip, wireAnchor, 0.45);
        const hsMat = new MeshStandardMaterial({
          color: new Color('#f59e0b'),
          roughness: 0.45,
          metalness: 0.05,
          transparent: true,
          opacity: 0.8 * sideOpacity,
        });
        const sleeve = makeSegmentCylinder(leadMid, sleeveEnd, Math.max(0.00038, wireRadiusM * 1.48), hsMat, 12);
        if (sleeve) group.add(sleeve);
      }
      const joint = new Mesh(new SphereGeometry(jointR * 0.9, 12, 10), silverMat);
      joint.position.copy(leadTip);
      group.add(joint);
      return leadTip;
    }

    // Default 1: Solder directly to termination on pad
    const dome = new Mesh(new SphereGeometry(jointR, 14, 10), solderMat);
    dome.position.copy(padPos);
    dome.scale.set(1, 0.68, 1);
    group.add(dome);
    const riser = makeSegmentCylinder(padPos, wireAnchor, Math.max(0.00018, wireRadiusM * 0.7), solderMat, 10);
    if (riser) group.add(riser);
    return wireAnchor;
  };

  if (mod.kind !== 'deadbug' && route.points.length >= 2) {
    const startAnchor = addEndpoint(mod.fromPt, '#f59e0b', mod.fromTerminationMode, mod.fromHeatshrink, -1);
    const endAnchor = addEndpoint(mod.toPt, '#22d3ee', mod.toTerminationMode, mod.toHeatshrink, 1);

    const filleted = buildFilletedBoardPoints(route.points, Math.max(0.8, compliance.wire.minBendRadiusMm));
    const worldPts: Vector3[] = [startAnchor];
    for (let i = 1; i < filleted.length - 1; i++) {
      worldPts.push(mmToWorld(filleted[i].xMm, filleted[i].yMm, mod.side, halfThicknessM, lift));
    }
    worldPts.push(endAnchor);

    // Deduplicate near-identical consecutive points so CatmullRomCurve3 never degenerates
    const cleanPts: Vector3[] = [];
    for (const p of worldPts) {
      if (cleanPts.length === 0 || cleanPts[cleanPts.length - 1].distanceTo(p) > 0.00005) {
        cleanPts.push(p);
      }
    }

    if (cleanPts.length >= 2) {
      const curve = new CatmullRomCurve3(cleanPts, false, 'centripetal', 0.15);
      const tubularSegs = Math.max(24, Math.min(180, cleanPts.length * 8));
      const tubeGeom = new TubeGeometry(curve, tubularSegs, wireRadiusM, 12, false);
      const wireColor = new Color(mod.wireColorHex || '#f8fafc');
      const wireMat = new MeshStandardMaterial({
        color: wireColor,
        roughness: 0.36,
        metalness: 0.08,
        emissive: isActive ? wireColor.clone().multiplyScalar(0.12) : new Color('#000000'),
        transparent: transparent || !isActive,
        opacity: (isActive ? 1.0 : 0.72) * sideOpacity,
      });
      group.add(new Mesh(tubeGeom, wireMat));

      // Subtle red compliance halo if IPC check failed
      if (compliance.status === 'fail') {
        const haloGeom = new TubeGeometry(curve, tubularSegs, wireRadiusM * 1.38, 10, false);
        const haloMat = new MeshStandardMaterial({
          color: new Color('#f43f5e'),
          emissive: new Color('#be123c'),
          emissiveIntensity: 0.4,
          transparent: true,
          opacity: 0.35 * sideOpacity,
        });
        group.add(new Mesh(haloGeom, haloMat));
      }
    }

    // Adhesive staking / RTV bond blobs resting on the PCB surface
    const bondMat = new MeshStandardMaterial({
      color: new Color('#10b981'),
      roughness: 0.45,
      metalness: 0.05,
      transparent: true,
      opacity: (isActive ? 0.9 : 0.65) * sideOpacity,
    });
    const bondR = Math.max(0.00042, wireRadiusM * 1.55);
    for (const bp of route.bondPoints) {
      const bPos = mmToWorld(bp.xMm, bp.yMm, mod.side, halfThicknessM, 0.08);
      const blob = new Mesh(new SphereGeometry(bondR, 12, 8), bondMat);
      blob.position.copy(bPos);
      blob.scale.set(1.2, 0.42, 1.2);
      group.add(blob);
    }
  }

  // Scaled 3D deadbug / series component body
  if (mod.components.length > 0) {
    const [dxMm, dyMm, dzMm] = getPackageDimsMm(mod.components[0].pkg);
    const bodyPos = mmToWorld(route.midpoint.xMm, route.midpoint.yMm, mod.side, halfThicknessM, lift);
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
 * Renders procedurally generated 3D rework geometry (physically scaled
 * AWG wire tubes, solder fillets, lifted component leads, heat-shrink sleeves,
 * staking epoxy blobs, deadbug IC packages, and DNP markers) in a transparent
 * Three.js WebGL overlay locked frame-for-frame to `<BoardViewer>`'s camera.
 *
 * Updates imperatively inside `requestAnimationFrame` (zero React re-render lag).
 */
export function Rework3DOverlay({
  visible,
  xrayActive = false,
  mods,
  activeModId,
  boardBounds,
  boardThicknessMm,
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
  const getCameraPoseRef = useRef(getCameraPose);
  modsRef.current = mods;
  activeModIdRef.current = activeModId;
  xrayRef.current = xrayActive;
  thicknessRef.current = boardThicknessMm;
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
      root.add(buildModGroup(mod, isActive, halfThicknessM, sideOpacity));
    }
  };

  // Initialize Three.js transparent WebGL overlay once
  useEffect(() => {
    if (!visible || !boardBounds) return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true });
    } catch {
      return; // WebGL unavailable (e.g., headless environment)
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

        // Imperatively position compact HTML micro-labels (zero React re-renders!)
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

  // Rebuild procedural 3D meshes whenever mods, active mod, X-Ray, or board thickness change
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
          const lift = Math.max(0.3, Math.min(8, mod.liftHeightMm ?? 1.8));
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
                data-lift={lift + 0.35}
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
                  data-lift={lift + 0.35}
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
