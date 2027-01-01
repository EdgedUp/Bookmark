import { parseIpcUnit as parseUnit, unitToMm, type IpcUnit } from './ipcUnits';
import { isCopperLayerFunction } from './layerFunction';
import {
  findFirstTag,
  forEachXmlTokenSlim,
  parseXmlAttrs as parseAttrs,
  type XmlTokenStream,
} from './ipcXmlScanner';
import {
  selectPrimaryStepIndex,
  type IpcStepInfo,
} from './ipcStepSelection';

export type { XmlTokenStream };

export interface IpcPoint2D {
  x: number;
  y: number;
}

export interface IpcTraceSegment {
  layerName: string;
  net: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  widthMm: number;
  lengthMm: number;
  isArc: boolean;
  centerX?: number;
  centerY?: number;
  clockwise?: boolean;
  /** StepRepeat instance path (e.g. "board[1,0]") when expanded. */
  stepInstance?: string;
}

export interface IpcPolygonFeature {
  layerName: string;
  net: string;
  points: IpcPoint2D[];
  isHole?: boolean;
  stepInstance?: string;
}

export interface IpcStepSummary {
  name: string;
  /** Step type attribute (BOARD, PANEL, ...), when declared. */
  type?: string;
  /** Components declared in this Step itself (not repeat-expanded). */
  componentCount: number;
  /** True on the Step selected as the board/panel being viewed. */
  selected?: boolean;
}

export type IpcPadShapeKind = 'round' | 'rect' | 'oval' | 'polygon' | 'annulus';

export interface IpcPadFeature {
  layerName: string;
  net: string;
  x: number;
  y: number;
  widthMm: number;
  heightMm: number;
  diameterMm: number;
  rotationDeg?: number;
  /** True when the pad's total transform mirrors (det < 0); rotationDeg is
   * then the top-view axis angle and chirality needs this flag. */
  mirror?: boolean;
  fromLayer?: string;
  toLayer?: string;
  componentRef?: string;
  pin?: string;
  padUsage?: string;
  shapeKind?: IpcPadShapeKind;
  padStackDefRef?: string;
  stepInstance?: string;
}

export interface IpcHoleFeature {
  name: string;
  net: string;
  x: number;
  y: number;
  diameterMm: number;
  padDiameterMm: number | null;
  platingStatus: string;
  fromLayer?: string;
  toLayer?: string;
  stepInstance?: string;
  /** Representative hole emitted for a SlotCavity; never dedupe-merged
   * with a coincident round hole (distinct physical features). */
  isSlot?: boolean;
}

/** A <SlotCavity>: plated/non-plated slot (obround, routed cutout...).
 * A representative hole (center, diameter = min bbox dimension) is also
 * emitted into `holes` so connectivity/DRC/measure see the slot. */
export interface IpcSlotFeature {
  name: string;
  net: string;
  layerName?: string;
  x: number;
  y: number;
  widthMm: number;
  heightMm: number;
  /** Representative drill diameter: min(widthMm, heightMm). */
  diameterMm: number;
  /** Outline points in board coordinates. */
  points: IpcPoint2D[];
  platingStatus: string;
  fromLayer?: string;
  toLayer?: string;
  rotationDeg?: number;
  mirror?: boolean;
  stepInstance?: string;
}

export interface IpcPackagePin {
  number: string;
  name?: string;
  type?: string;
  x: number;
  y: number;
  widthMm?: number;
  heightMm?: number;
}

export interface IpcPackageDefinition {
  name: string;
  type?: string;
  heightMm: number | null;
  pinOne?: string;
  pinOneOrientation?: string;
  outlineBoundsMm: { minX: number; minY: number; maxX: number; maxY: number } | null;
  assemblyBoundsMm: { minX: number; minY: number; maxX: number; maxY: number } | null;
  /** Package-local <Outline> polygon rings in mm (arcs tessellated).
   * May be a body outline or a courtyard — consumers must sanity-check
   * against body dimensions before extruding. */
  outlinePolygonsMm?: IpcPoint2D[][];
  /** Package-local AssemblyDrawing outline rings in mm. */
  assemblyPolygonsMm?: IpcPoint2D[][];
  pins: IpcPackagePin[];
}

export interface IpcComponentPlacement {
  refDes: string;
  part: string;
  packageRef: string;
  layerRef: string;
  side: 'TOP' | 'BOTTOM' | 'OTHER';
  mountType: string;
  heightMm: number | null;
  x: number;
  y: number;
  /** IPC-2581 rotation: CCW viewed from board TOP, even for bottom parts.
   * Local package point p maps to R(rotationDeg) * M * p, where M negates
   * x when mirror is true (bottom-side placement). */
  rotationDeg: number;
  mirror?: boolean;
  stepInstance?: string;
}

export interface IpcMaskOpening {
  x: number; y: number; diameterMm: number;
  side: 'TOP' | 'BOTTOM'; stepInstance?: string;
}

export interface IpcBoardGeometry {
  unit: IpcUnit;
  conductorLayers: string[];
  layerSides: Record<string, string>;
  profileOutline: IpcPoint2D[];
  /** Every profile outline (selected Step's own first, then repeat
   * instances'); profileOutline is the first of these. */
  profileOutlines?: IpcPoint2D[][];
  /** Profile <Cutout> rings (board material removed inside an outline). */
  profileCutouts?: IpcPoint2D[][];
  boardBoundsMm: { minX: number; minY: number; maxX: number; maxY: number } | null;
  traces: IpcTraceSegment[];
  polygons?: IpcPolygonFeature[];
  steps?: IpcStepSummary[];
  pads: IpcPadFeature[];
  holes: IpcHoleFeature[];
  slots?: IpcSlotFeature[];
  maskOpenings?: IpcMaskOpening[];
  /** Sides with a declared solder-mask layer (even if no openings). */
  maskSides?: Array<'TOP' | 'BOTTOM'>;
  maskSidesByInstance?: Record<string, Array<'TOP' | 'BOTTOM'>>;
  components: IpcComponentPlacement[];
  packages: IpcPackageDefinition[];
  netPins: Record<string, string[]>;
}

import {
  num,
  prim,
  unionPrims,
  IDENTITY_AFFINE,
  isIdentityAffine,
  affineFromLocRotMirror,
  composeAffine,
  applyAffine,
  applyAffineLinear,
  affineDet,
  normalizeDeg,
  parseMirrorAttr,
  arcLengthMm,
  appendArcPoints,
  layerPreScan,
  orderConductorsByStackup,
  type Affine,
  type PrimitiveSize,
} from './ipcGeometryHelpers';

/**
 * Pure string-scanning IPC-2581 geometry extractor (no DOMParser).
 * Safe inside Main Thread, Web Workers, and Vitest Node environments.
 *
 * Accepts either the raw XML string (scanned here, as before) or a shared
 * {@link XmlTokenStream} the caller already built for other parsers, in
 * which case the CadHeader lookup, layer pre-scan, and main
 * token walk all reuse its tokens with no full-document re-scan. Both
 * forms return identical results; a stream must be bound to the exact
 * (post-compatibility/sanitization) string being parsed.
 */
export function parseIpc2581Geometry(input: string | XmlTokenStream): IpcBoardGeometry {
  // Determine global CadHeader units (comment-, CDATA-, quote-, and namespace-safe)
  let globalUnit: IpcUnit = 'MILLIMETER';
  const cadHeaderTag = findFirstTag(input, 'CadHeader');
  if (cadHeaderTag) {
    const attrs = parseAttrs(cadHeaderTag.rawAttrs);
    globalUnit = parseUnit(attrs.units, 'MILLIMETER');
  }

  // Extract DictionaryLineDesc & DictionaryStandard
  const lineWidths = new Map<string, number>();
  const stdPrims = new Map<string, PrimitiveSize>();

  // Pre-scan for misclassified dielectric layers (see dielectricVetoLayers):
  // some exporters (Altium) label a dielectric layerFunction="CONDUCTOR"
  // while its StackupLayer material is FR-4, but real copper layers with
  // features or a TOP/BOTTOM side keep their conductor status.
  const preScan = layerPreScan(input);
  const dielectricMaterialLayers = preScan.vetoed;
  const keepoutLayers = preScan.keepoutLayers;
  const isKeepoutLayer = (name: string | null | undefined): boolean =>
    Boolean(name && keepoutLayers.has(name));

  // Parse blocks linearly using a lightweight tag tokenizer for open/close nesting
  const conductorLayers: string[] = [];
  const conductorSet = new Set<string>();
  const layerSides: Record<string, string> = {};
  // Seed from the pre-scan so layers declared after their Step still
  // classify features correctly; the Layer handler below is idempotent.
  for (const [layerName, decl] of preScan.layerDecls) {
    layerSides[layerName] = decl.side || 'INTERNAL';
    if (isCopperLayerFunction(decl.fn) && !dielectricMaterialLayers.has(layerName) &&
        !keepoutLayers.has(layerName) && !conductorSet.has(layerName)) {
      conductorSet.add(layerName);
      conductorLayers.push(layerName);
    }
  }
  const maskLayerSet = new Set<string>();
  const maskFeatureLayers = new Set<string>();
  for (const [layerName, decl] of preScan.layerDecls) {
    const fnUp = (decl.fn || '').toUpperCase();
    if (/PASTE|KEEPOUT|CONDUCTOR|SIGNAL|PLANE|DRILL|DOCUMENT|SILK|LEGEND|ASSEMBLY/.test(fnUp)) continue;
    if (fnUp === 'SOLDERMASK' || fnUp === 'SOLDER_MASK' || fnUp === 'MASK'
      || (/(^|[_\-.\s])(sm|soldermask|mask)([_\-.\s]|$)/i.test(layerName)
        && !/paste|keepout/i.test(layerName))
      || (/solder/i.test(layerName) && !/paste/i.test(layerName))
      || /topmask|botmask|bottommask|mask[_-]?[tb]$|^[tb][_-]mask|sm[_-][tb]$/i
        .test(layerName)) {
      maskLayerSet.add(layerName);
    }
  }
  const packages: IpcPackageDefinition[] = [];

  // Per-Step geometry buckets: features land in the bucket of the Step
  // that declares them (or the implicit bucket outside any Step), so an
  // unrelated Step never merges into the selected board. The selected
  // Step is assembled (with StepRepeat expansion) after the scan.
  interface StepRepeatSpec {
    ref: string;
    x: number;
    y: number;
    nx: number;
    ny: number;
    dx: number;
    dy: number;
    angleDeg: number;
    mirror: boolean;
    parentAffine: Affine;
  }
  interface DeferredPad { entry: IpcPadFeature; primRef: string; padStackRef: string; baseX: number; baseY: number; linear: Affine; negative?: boolean }
  interface DeferredSlot { slot: IpcSlotFeature; hole: IpcHoleFeature; primRef: string; affine: Affine }
  interface StepBucket {
    summary: IpcStepSummary | null;
    hasProfile: boolean;
    featureCount: number;
    traces: IpcTraceSegment[];
    polygons: IpcPolygonFeature[];
    pads: IpcPadFeature[];
    holes: IpcHoleFeature[];
    slots: IpcSlotFeature[];
    maskOpenings: IpcMaskOpening[];
    maskFeatureLayers: Set<string>;
    components: IpcComponentPlacement[];
    profileOutlines: IpcPoint2D[][];
    profileCutouts: IpcPoint2D[][];
    netPinsMap: Map<string, Set<string>>;
    deferredPads: DeferredPad[];
    deferredSlots: DeferredSlot[];
    repeats: StepRepeatSpec[];
  }
  const newBucket = (summary: IpcStepSummary | null): StepBucket => ({
    summary, hasProfile: false, featureCount: 0,
    traces: [], polygons: [], pads: [], holes: [], slots: [], maskOpenings: [], maskFeatureLayers: new Set(), components: [],
    profileOutlines: [], profileCutouts: [], netPinsMap: new Map(),
    deferredPads: [], deferredSlots: [], repeats: [],
  });
  const implicitBucket = newBucket(null);
  const stepBuckets: StepBucket[] = [];
  const bucketStack: StepBucket[] = [];
  let curBucket: StepBucket = implicitBucket;
  // Live views into the current bucket; swapped on Step enter/exit so
  // the feature handlers below keep pushing into plain arrays.
  let traces = curBucket.traces;
  let polygons = curBucket.polygons;
  let pads = curBucket.pads;
  let holes = curBucket.holes;
  let components = curBucket.components;
  let netPinsMap = curBucket.netPinsMap;
  let deferredPads = curBucket.deferredPads;
  const setBucket = (bucket: StepBucket) => {
    curBucket = bucket;
    traces = bucket.traces;
    polygons = bucket.polygons;
    pads = bucket.pads;
    holes = bucket.holes;
    components = bucket.components;
    netPinsMap = bucket.netPinsMap;
    deferredPads = bucket.deferredPads;
  };
  const contentStepRefs: string[] = [];
  let contentDepth = 0;

  const addNetPin = (net: string, refDes: string, pin: string) => {
    if (!net || !refDes) return;
    const label = pin ? `${refDes}.${pin}` : refDes;
    let set = netPinsMap.get(net);
    if (!set) {
      set = new Set<string>();
      netPinsMap.set(net, set);
    }
    set.add(label);
  };

  // Context stack tracking minimal state without building a full DOM tree
  interface Ctx {
    dictLineUnit: IpcUnit | null;
    dictStdUnit: IpcUnit | null;
    entryLineId: string | null;
    entryStdId: string | null;
    inProfile: boolean;
    inLayerFeature: string | null;
    setNet: string;
    setPadUsage: string;
    inFeatures: boolean;
    inPad: boolean;
    inPadStackNet: string | null;
    padStackHoles: IpcHoleFeature[];
    padStackPadDia: number | null;
    padX: number;
    padY: number;
    padHasLoc: boolean;
    padPrimRef: string | null;
    padLayerRef: string | null;
    padCompRef: string | null;
    padPin: string | null;
    padRotDeg: number;
    pendingHole: IpcHoleFeature | null;
    inPolyline: boolean;
    polyPts: Array<{ x: number; y: number; cx?: number; cy?: number; cw?: boolean; isArc: boolean }>;
    polyWidthMm: number;
    pendingLine: { x1: number; y1: number; x2: number; y2: number; widthMm: number; isArc: boolean; lengthMm: number } | null;
    inComponent: boolean;
    comp: Partial<IpcComponentPlacement> | null;
  }

  const stack: string[] = [];
  let dictLineUnit: IpcUnit = globalUnit;
  const dictLineUnitStack: IpcUnit[] = [];
  let dictStdUnit: IpcUnit = globalUnit;
  const dictStdUnitStack: Array<{ std: IpcUnit; prim: IpcUnit }> = [];
  let entryLineId: string | null = null;
  let entryStdId: string | null = null;
  let dictPrimUnit: IpcUnit = globalUnit;
  let dictDepth = 0;
  const dictEntryStack: Array<{id:string;unit:IpcUnit;shapes:PrimitiveSize[]}> = [];
  const suppressPrimStack: string[] = [];
  let contourPts: IpcPoint2D[] | null = null;
  let contourCutoutDepth = 0;
  const padStackDefs = new Map<string,{byLayer:Map<string,string>;firstRef:string;holeDiaMm:number}>();
  let curPadStackDef: {name:string;byLayer:Map<string,string>;firstRef:string;holeDiaMm:number}|null=null;
  let curPadStackPadLayer = '';
  let curPadStackPadUse = '';

  // Profile collection: a stack of point collectors so outline and
  // cutout rings (Polygon / Cutout / Contour nestings, direct
  // PolyBegin variants, multiple polygons) each land in the right list.
  let inProfile = false;
  let profileCutoutDepth = 0;
  let profileLocalAffine: Affine = IDENTITY_AFFINE;
  interface ProfileCollector { kind: 'outline' | 'cutout'; via: string; pts: IpcPoint2D[] }
  let profileCollectors: ProfileCollector[] = [];
  const emitProfileCollector = (collector: ProfileCollector) => {
    if (collector.pts.length < 3) return;
    if (collector.kind === 'cutout') curBucket.profileCutouts.push(collector.pts);
    else curBucket.profileOutlines.push(collector.pts);
    curBucket.hasProfile = true;
  };
  const profileAffine = (): Affine => composeAffine(curAffine(), profileLocalAffine);

  let activeLayerFeature: string | null = null;
  const layerFeatureStack: Array<{ name: string | null; negative: boolean }> = [];
  // Drill layers declare their span once: <Layer name="d_1_28"
  // layerFunction="DRILL"><Span fromLayer="top_pads_1" toLayer="bot_pads_28"/>
  const drillLayerSpans = new Map<string, { fromLayer: string; toLayer: string }>(preScan.drillSpans);
  let currentDrillLayer: string | null = null;
  let activeSetNet = '';
  let activeSetPadUsage = '';
  const setStack: Array<{ net: string; padUsage: string; negative: boolean }> = [];
  let layerFeatureNegative = false;
  let activeSetNegative = false;
  let featuresNegative = false;
  // Transform frames for <Features> and <Group>: each frame's Location /
  // Xform (or x/y/rotation/mirror attributes) compose onto the parent
  // frame, so nested frames accumulate and closing one restores the
  // parent transform exactly. Geometry inside a frame is in that frame's
  // local coordinates.
  interface XformFrame {
    kind: string;
    parent: Affine;
    parentNegative: boolean;
    locX: number;
    locY: number;
    rotDeg: number;
    mirror: boolean;
    negativeOwn: boolean;
    affine: Affine;
  }
  const xformStack: XformFrame[] = [];
  const curAffine = (): Affine => (xformStack.length ? xformStack[xformStack.length - 1].affine : IDENTITY_AFFINE);
  const syncXformState = () => {
    const top = xformStack[xformStack.length - 1];
    inFeatures = xformStack.length > 0;
    featuresNegative = top ? top.parentNegative || top.negativeOwn : false;
  };
  const recomputeFrame = (frame: XformFrame) => {
    frame.affine = composeAffine(
      frame.parent,
      affineFromLocRotMirror(frame.locX, frame.locY, frame.rotDeg, frame.mirror),
    );
    syncXformState();
  };
  const isNegativePolarity = () => layerFeatureNegative || activeSetNegative || featuresNegative;
  let inFeatures = false;

  let inPadStackNet: string | null = null;
  let padStackHoles: IpcHoleFeature[] = [];
  let padStackLayerPads: IpcPadFeature[] = [];

  let inPad = false;
  let padLayerRef = '';
  let padX = 0;
  let padY = 0;
  let padHasLoc = false;
  let padPrimRef = '';
  let padCompRef = '';
  let padPin = '';
  let padRotDeg = 0;
  let padMirror = false;
  let padParentAffine: Affine = IDENTITY_AFFINE;
  let padInlineWidth = 0;
  let padInlineHeight = 0;
  let padInlineDia = 0;
  let padInlineShape: PrimitiveSize | null = null;
  let padStackDefRef = '';

  let curHole: IpcHoleFeature | null = null;

  let inPolyline = false;
  let polySteps: Array<{ x: number; y: number; isArc: boolean; cx: number; cy: number; cw: boolean }> = [];
  let polyWidthMm = 0;

  let inCopperPolygon = false;
  let copperPolyPts: IpcPoint2D[] = [];
  let inCutout = false;
  let cutoutPts: IpcPoint2D[] = [];
  // SlotCavity + StepRepeat collection state.
  interface SlotState {
    name: string; net: string; layerName: string; platingStatus: string;
    fromLayer?: string; toLayer?: string;
    parentAffine: Affine; locX: number; locY: number; rotDeg: number; mirror: boolean;
    outlinePts: IpcPoint2D[] | null; primRef: string; inlineShape: PrimitiveSize | null;
    attrWidthMm: number; attrHeightMm: number;
  }
  let curSlot: SlotState | null = null;
  let slotOutlineDepth = 0;
  let curRepeat: (StepRepeatSpec & { locSeen: boolean }) | null = null;

  let pendingTrace: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    isArc: boolean;
    lengthMm: number;
    widthMm: number;
    centerX?: number;
    centerY?: number;
    clockwise?: boolean;
  } | null = null;

  let inComponent = false;
  let curComp: IpcComponentPlacement | null = null;
  let compLocX = 0;
  let compLocY = 0;
  let compRotDeg = 0;
  let compMirror = false;
  let compParentAffine: Affine = IDENTITY_AFFINE;
  let inPackage = false;
  let curPackage: IpcPackageDefinition | null = null;
  let packageDepth = 0;
  let inAssemblyDrawing = false;
  let packageOutlineDepth = 0;
  let packageOutlineTarget: 'outline' | 'assembly' | null = null;
  let curPackagePin: IpcPackagePin | null = null;
  let curPackagePinPrimRef = '';
  let curPackageOutlineRing: IpcPoint2D[] | null = null;

  // Unused interface guard removed cleanly via void reference pattern not needed; skip Ctx type.
  void (0 as unknown as Ctx);

  const flushTrace = () => {
    if (!pendingTrace) return;
    if (activeLayerFeature && conductorSet.has(activeLayerFeature) && !isNegativePolarity()) {
      const seg: IpcTraceSegment = {
        layerName: activeLayerFeature,
        net: activeSetNet,
        x1: pendingTrace.x1,
        y1: pendingTrace.y1,
        x2: pendingTrace.x2,
        y2: pendingTrace.y2,
        widthMm: pendingTrace.widthMm > 0 ? pendingTrace.widthMm : 0.2,
        lengthMm: pendingTrace.lengthMm,
        isArc: pendingTrace.isArc,
      };
      if (pendingTrace.isArc && pendingTrace.centerX !== undefined && pendingTrace.centerY !== undefined) {
        seg.centerX = pendingTrace.centerX;
        seg.centerY = pendingTrace.centerY;
        seg.clockwise = Boolean(pendingTrace.clockwise);
      }
      traces.push(seg);
    }
    pendingTrace = null;
  };

  const flushPolyline = () => {
    if (!inPolyline) return;
    if (activeLayerFeature && conductorSet.has(activeLayerFeature) && !isNegativePolarity() && polySteps.length >= 2) {
      const w = polyWidthMm > 0 ? polyWidthMm : 0.2;
      for (let i = 1; i < polySteps.length; i++) {
        const a = polySteps[i - 1];
        const b = polySteps[i];
        const len = b.isArc
          ? arcLengthMm(a.x, a.y, b.x, b.y, b.cx, b.cy, b.cw)
          : Math.hypot(b.x - a.x, b.y - a.y);
        if (len <= 1e-6) continue;
        const seg: IpcTraceSegment = {
          layerName: activeLayerFeature,
          net: activeSetNet,
          x1: a.x,
          y1: a.y,
          x2: b.x,
          y2: b.y,
          widthMm: w,
          lengthMm: len,
          isArc: b.isArc,
        };
        if (b.isArc) {
          seg.centerX = b.cx;
          seg.centerY = b.cy;
          seg.clockwise = b.cw;
        }
        traces.push(seg);
      }
    }
    inPolyline = false;
    polySteps = [];
    polyWidthMm = 0;
  };

  const flushPad = () => {
    if (!inPad) return;
    if (padHasLoc) {
      let shape = (padPrimRef ? stdPrims.get(padPrimRef) : undefined) ?? padInlineShape ?? undefined;
      if (!shape && padStackDefRef) { const def=padStackDefs.get(padStackDefRef); const ref=def?.byLayer.get(padLayerRef||activeLayerFeature||'')||def?.firstRef||''; shape=ref?stdPrims.get(ref):undefined; }
      const baseW = shape?.widthMm ?? (padInlineWidth || padInlineDia || 0.4);
      const baseH = shape?.heightMm ?? (padInlineHeight || padInlineDia || 0.4);
      const dia = shape?.diameterMm ?? (padInlineDia || Math.max(baseW, baseH));
      // Pad Location is in the enclosing Features/Group frame; its own
      // Xform orients the primitive. Total linear = frame * R(rot) * M.
      const center = applyAffine(padParentAffine, padX, padY);
      const totalLinear = composeAffine(
        padParentAffine,
        affineFromLocRotMirror(0, 0, padRotDeg, padMirror),
      );
      const off = shape ? applyAffineLinear(totalLinear, shape.offsetXMm, shape.offsetYMm) : {x:0,y:0};
      const padMirrored = affineDet(totalLinear) < 0;
      // Untransformed pads keep their raw rotation (e.g. 360) verbatim;
      // transformed/mirrored pads report the top-view axis angle.
      const padRotOut = isIdentityAffine(padParentAffine) && !padMirror
        ? padRotDeg
        : normalizeDeg((Math.atan2(totalLinear.b, totalLinear.a) * 180) / Math.PI);
      const targetLayer = padLayerRef || activeLayerFeature || '';
      const net = inPadStackNet !== null ? inPadStackNet : activeSetNet;
      const span = targetLayer ? drillLayerSpans.get(targetLayer) : undefined;
      const entry: IpcPadFeature = {
        layerName: targetLayer,
        net,
        x: center.x + off.x,
        y: center.y + off.y,
        widthMm: baseW,
        heightMm: baseH,
        diameterMm: dia,
        ...(padRotOut ? { rotationDeg: padRotOut } : {}),
        ...(padMirrored ? { mirror: true } : {}),
        ...(span ? { fromLayer: span.fromLayer, toLayer: span.toLayer } : {}),
        ...(padCompRef ? { componentRef: padCompRef } : {}),
        ...(padPin ? { pin: padPin } : {}),
        ...(activeSetPadUsage ? { padUsage: activeSetPadUsage } : {}),
        ...(shape ? { shapeKind: shape.shapeKind } : {}),
        ...(padStackDefRef ? { padStackDefRef } : {}),
      };
      if (!shape && (padPrimRef || padStackDefRef)) deferredPads.push({entry,primRef:padPrimRef,padStackRef:padStackDefRef,baseX:center.x,baseY:center.y,linear:totalLinear,negative:isNegativePolarity()});
      if (inPadStackNet !== null) {
        padStackLayerPads.push(entry);
      }
      // Some exporters (e.g. Cadence) emit vias as Pad features with
      // padUsage="VIA" on dedicated pad layers (top_pads_i, ...) with no
      // Hole/PadStack at all — keep those pads even off conductor layers
      // so via-to-net attribution survives.
      if (!isNegativePolarity() && !isKeepoutLayer(targetLayer) && !isKeepoutLayer(activeLayerFeature) &&
          (!targetLayer || conductorSet.has(targetLayer) || activeSetPadUsage.toUpperCase() === 'VIA')) {
        pads.push(entry);
      }
      if (targetLayer && maskLayerSet.has(targetLayer) && !isNegativePolarity()
        && (shape || !(padPrimRef || padStackDefRef))) {
        const sideRaw = (layerSides[targetLayer] || '').toUpperCase();
        const side = sideRaw === 'TOP' || sideRaw === 'BOTTOM' ? sideRaw
          : /bot|^b\.|[_-]b$/i.test(targetLayer) ? 'BOTTOM'
          : /top|^f\.|[_-]t$/i.test(targetLayer) ? 'TOP' : null;
        const d = Math.min(baseW || dia, baseH || dia) || dia;
        if (side && d > 0) {
          curBucket.maskOpenings.push({
            x: center.x + off.x, y: center.y + off.y, diameterMm: Math.min(d, 6), side,
          });
        }
      }
      // Drill layers whose features are Pad elements (no Hole): each pad
      // is a drill hit with the layer's declared span.
      if (!isNegativePolarity() && !isKeepoutLayer(targetLayer) && !isKeepoutLayer(activeLayerFeature) &&
          targetLayer && drillLayerSpans.has(targetLayer)) {
        holes.push({
          name: '', net, x: center.x, y: center.y, diameterMm: dia, padDiameterMm: null,
          platingStatus: 'VIA', ...drillLayerSpans.get(targetLayer),
        });
      }
      if (!isNegativePolarity() && !isKeepoutLayer(targetLayer) && !isKeepoutLayer(activeLayerFeature) &&
          net && padCompRef) {
        addNetPin(net, padCompRef, padPin);
      }
    }
    inPad = false;
    padLayerRef = '';
    padHasLoc = false;
    padPrimRef = '';
    padCompRef = '';
    padPin = '';
    padRotDeg = 0;
    padMirror = false;
    padParentAffine = IDENTITY_AFFINE;
    padInlineWidth = 0;
    padInlineHeight = 0;
    padInlineDia = 0;
    padInlineShape = null;
    padStackDefRef = '';
  };

  const flushPadStack = () => {
    if (inPadStackNet === null) return;
    for (const h of padStackHoles) {
      // Find largest matching conductor pad diameter at same hole XY
      let bestPadDia: number | null = null;
      for (const p of padStackLayerPads) {
        if (p.layerName && !conductorSet.has(p.layerName)) continue;
        if (Math.hypot(p.x - h.x, p.y - h.y) <= 0.05) {
          if (bestPadDia === null || p.diameterMm > bestPadDia) {
            bestPadDia = p.diameterMm;
          }
        }
      }
      h.padDiameterMm = bestPadDia;
      holes.push(h);
    }
    inPadStackNet = null;
    padStackHoles = [];
    padStackLayerPads = [];
  };

  // Outline points for a standard primitive in its local frame.
  const primOutlinePts = (shape: PrimitiveSize): IpcPoint2D[] => {
    const pts: IpcPoint2D[] = [];
    if (shape.shapeKind === 'round' || shape.shapeKind === 'oval' || shape.shapeKind === 'annulus') {
      const n = 24;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        pts.push({
          x: shape.offsetXMm + (shape.widthMm / 2) * Math.cos(a),
          y: shape.offsetYMm + (shape.heightMm / 2) * Math.sin(a),
        });
      }
    } else {
      const hw = shape.widthMm / 2;
      const hh = shape.heightMm / 2;
      pts.push(
        { x: shape.offsetXMm - hw, y: shape.offsetYMm - hh },
        { x: shape.offsetXMm + hw, y: shape.offsetYMm - hh },
        { x: shape.offsetXMm + hw, y: shape.offsetYMm + hh },
        { x: shape.offsetXMm - hw, y: shape.offsetYMm + hh },
      );
    }
    return pts;
  };

  const applySlotShape = (slot: IpcSlotFeature, hole: IpcHoleFeature, shape: PrimitiveSize, affine: Affine) => {
    const center = applyAffine(affine, shape.offsetXMm, shape.offsetYMm);
    slot.x = center.x;
    slot.y = center.y;
    slot.widthMm = shape.widthMm;
    slot.heightMm = shape.heightMm;
    slot.diameterMm = Math.min(shape.widthMm, shape.heightMm);
    slot.points = primOutlinePts(shape).map((pt) => applyAffine(affine, pt.x, pt.y));
    hole.x = center.x;
    hole.y = center.y;
    hole.diameterMm = slot.diameterMm;
  };

  const flushSlot = () => {
    if (!curSlot) return;
    const st = curSlot;
    curSlot = null;
    slotOutlineDepth = 0;
    if (isNegativePolarity()) return;
    if (isKeepoutLayer(st.layerName) || isKeepoutLayer(activeLayerFeature)) return;
    const affine = composeAffine(
      st.parentAffine,
      affineFromLocRotMirror(st.locX, st.locY, st.rotDeg, st.mirror),
    );
    const mirrored = affineDet(affine) < 0;
    const rotationDeg = normalizeDeg((Math.atan2(affine.b, affine.a) * 180) / Math.PI);
    const slot: IpcSlotFeature = {
      name: st.name,
      net: st.net,
      ...(st.layerName ? { layerName: st.layerName } : {}),
      x: 0, y: 0, widthMm: 0, heightMm: 0, diameterMm: 0,
      points: [],
      platingStatus: st.platingStatus,
      ...(st.fromLayer ? { fromLayer: st.fromLayer } : {}),
      ...(st.toLayer ? { toLayer: st.toLayer } : {}),
      ...(rotationDeg ? { rotationDeg } : {}),
      ...(mirrored ? { mirror: true } : {}),
    };
    const hole: IpcHoleFeature = {
      name: st.name,
      net: st.net,
      x: 0, y: 0, diameterMm: 0, padDiameterMm: null,
      platingStatus: st.platingStatus,
      isSlot: true,
      ...(st.fromLayer ? { fromLayer: st.fromLayer } : {}),
      ...(st.toLayer ? { toLayer: st.toLayer } : {}),
    };
    if (st.outlinePts && st.outlinePts.length >= 3) {
      slot.points = st.outlinePts.map((pt) => applyAffine(affine, pt.x, pt.y));
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const pt of slot.points) {
        minX = Math.min(minX, pt.x); maxX = Math.max(maxX, pt.x);
        minY = Math.min(minY, pt.y); maxY = Math.max(maxY, pt.y);
      }
      slot.x = (minX + maxX) / 2;
      slot.y = (minY + maxY) / 2;
      slot.widthMm = maxX - minX;
      slot.heightMm = maxY - minY;
      slot.diameterMm = Math.min(slot.widthMm, slot.heightMm);
      hole.x = slot.x;
      hole.y = slot.y;
      hole.diameterMm = slot.diameterMm;
    } else {
      const shape = (st.primRef ? stdPrims.get(st.primRef) : undefined) ?? st.inlineShape ?? undefined;
      if (shape) {
        applySlotShape(slot, hole, shape, affine);
      } else if (st.attrWidthMm > 0 || st.attrHeightMm > 0) {
        const w = st.attrWidthMm || st.attrHeightMm;
        const h = st.attrHeightMm || st.attrWidthMm;
        applySlotShape(slot, hole, prim(w, h, w === h ? 'round' : 'oval'), affine);
      } else if (st.primRef) {
        // Dictionary entry may follow the Step; resolve after the scan
        // with a placeholder diameter so the slot is never dropped.
        slot.diameterMm = 0.4;
        slot.widthMm = 0.4;
        slot.heightMm = 0.4;
        const center = applyAffine(affine, 0, 0);
        slot.x = center.x; slot.y = center.y;
        hole.x = center.x; hole.y = center.y; hole.diameterMm = 0.4;
        curBucket.deferredSlots.push({ slot, hole, primRef: st.primRef, affine });
      } else {
        return;
      }
    }
    if (!(slot.diameterMm > 0)) return;
    curBucket.slots.push(slot);
    holes.push(hole);
    curBucket.featureCount++;
  };

  const expandPackageBounds = (x: number, y: number) => {
    if (!curPackage || !packageOutlineTarget || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const key = packageOutlineTarget === 'assembly' ? 'assemblyBoundsMm' : 'outlineBoundsMm';
    const bounds = curPackage[key];
    if (!bounds) {
      curPackage[key] = { minX: x, minY: y, maxX: x, maxY: y };
    } else {
      bounds.minX = Math.min(bounds.minX, x);
      bounds.minY = Math.min(bounds.minY, y);
      bounds.maxX = Math.max(bounds.maxX, x);
      bounds.maxY = Math.max(bounds.maxY, y);
    }
  };

  const packageOutlineRing = (begin: boolean): IpcPoint2D[] | null => {
    if (!curPackage || !packageOutlineTarget) return null;
    const key = packageOutlineTarget === 'assembly' ? 'assemblyPolygonsMm' : 'outlinePolygonsMm';
    if (!begin && curPackageOutlineRing && curPackageOutlineRing.length > 8192) return null;
    if (begin || !curPackageOutlineRing) {
      curPackageOutlineRing = [];
      (curPackage[key] ??= []).push(curPackageOutlineRing);
    }
    return curPackageOutlineRing;
  };

  const finalizeOpenTag = (rawName: string, attrText: string, selfClosing: boolean) => {
    const name = rawName.toLowerCase();
    const attrs = attrText.length > 0 ? parseAttrs(attrText) : {};
    const addPrimShape = (shape: PrimitiveSize) => {
      if (dictEntryStack.length) {
        const shapes=dictEntryStack[dictEntryStack.length-1].shapes;
        if (shapes.length===1 && shapes[0].provisional && !shape.provisional) shapes[0]=shape; else shapes.push(shape);
      }
      else if (inPad && (!padInlineShape || (padInlineShape.provisional && !shape.provisional))) { padInlineShape = shape; padInlineWidth=shape.widthMm; padInlineHeight=shape.heightMm; padInlineDia=shape.diameterMm; }
      else if (curSlot && (!curSlot.inlineShape || (curSlot.inlineShape.provisional && !shape.provisional))) curSlot.inlineShape = shape;
    };
    const primUnit = dictEntryStack.length ? dictEntryStack[dictEntryStack.length-1].unit : globalUnit;

    if (name === 'dictionarylinedesc') {
      if (!selfClosing) {
        dictLineUnitStack.push(dictLineUnit);
        dictLineUnit = parseUnit(attrs.units, globalUnit);
      }
    } else if (name === 'dictionarystandard' || name === 'dictionaryuser') {
      if (!selfClosing) {
        dictStdUnitStack.push({ std: dictStdUnit, prim: dictPrimUnit });
        dictStdUnit = parseUnit(attrs.units, globalUnit);
        dictPrimUnit = dictStdUnit;
        dictDepth++;
      }
    } else if (name === 'entrylinedesc') {
      entryLineId = attrs.id || null;
    } else if (name === 'entrystandard' || name === 'entryuser') {
      entryStdId = attrs.id || null;
      if (entryStdId) dictEntryStack.push({id:entryStdId,unit:dictDepth>0?dictPrimUnit:globalUnit,shapes:[]});
    } else if (name === 'linedesc') {
      const w = unitToMm(num(attrs.lineWidth, 0), entryLineId ? dictLineUnit : globalUnit);
      if (Number.isFinite(w) && w > 0) {
        if (entryLineId) lineWidths.set(entryLineId, w);
        if (pendingTrace) pendingTrace.widthMm = w;
        if (inPolyline) polyWidthMm = w;
      }
    } else if (name === 'linedescrefs' || name === 'linedescref') {
      const w = attrs.id ? lineWidths.get(attrs.id) : undefined;
      if (w && w > 0) {
        if (pendingTrace) pendingTrace.widthMm = w;
        if (inPolyline) polyWidthMm = w;
      }
    } else if (name === 'thermal' || name === 'donut') {
      const outer = unitToMm(num(attrs.outerDiameter, 0), primUnit);
      const hasPrimary = dictEntryStack.length ? dictEntryStack[dictEntryStack.length-1].shapes.length>0 : Boolean(padInlineShape);
      // Thermal relief / donut hole geometry must never overwrite the pad
      // primitive; only use outer diameter when it is the sole shape.
      if (outer > 0 && !hasPrimary && suppressPrimStack.length===0) addPrimShape({...prim(outer, outer, name==='donut' ? 'annulus' : 'round'),provisional:true});
      if (!selfClosing) suppressPrimStack.push(name);
    } else if (suppressPrimStack.length > 0 && ['circle','rectcenter','rectround','rectcham','oval','contour','hexagon','triangle','diamond','butterfly','moire'].includes(name)) {
      // nested relief/hole shape: ignore
    } else if (name === 'circle') {
      const d = unitToMm(num(attrs.diameter, 0), primUnit);
      if (d > 0) addPrimShape(prim(d, d, 'round'));
    } else if (name === 'rect' && (curSlot || dictEntryStack.length > 0)) {
      const w = unitToMm(num(attrs.width, 0), primUnit);
      const h = unitToMm(num(attrs.height, 0), primUnit);
      if (w > 0 && h > 0) addPrimShape(prim(w, h, 'rect'));
    } else if (name === 'rectcenter' || name === 'rectround' || name === 'rectcham' || name === 'oval') {
      const w = unitToMm(num(attrs.width, 0), primUnit);
      const h = unitToMm(num(attrs.height, 0), primUnit);
      if (w > 0 && h > 0) addPrimShape(prim(w, h, name==='oval' ? 'oval' : 'rect'));
    } else if (name === 'contour') {
      if (dictEntryStack.length || inPad) { contourPts = []; contourCutoutDepth = 0; }
    } else if (name === 'cutout' && contourPts) {
      contourCutoutDepth++;
    } else if (['hexagon','triangle','diamond','butterfly','moire','butterfly','moire'].includes(name)) {
      const w = unitToMm(num(attrs.width, num(attrs.outerDiameter, num(attrs.diameter, 0))), primUnit);
      const h = unitToMm(num(attrs.height, num(attrs.outerDiameter, num(attrs.diameter, 0))), primUnit);
      if (w > 0 && h > 0) addPrimShape(prim(w, h, 'polygon'));
    } else if (name === 'layer') {
      const layerName = attrs.name || '';
      const fn = (attrs.layerFunction || '').toUpperCase();
      const side = (attrs.side || '').toUpperCase();
      if (layerName) {
        layerSides[layerName] = side || 'INTERNAL';
        currentDrillLayer = fn === 'DRILL' ? layerName : null;
        if (
          isCopperLayerFunction(fn) &&
          !dielectricMaterialLayers.has(layerName)
        ) {
          if (!conductorSet.has(layerName)) {
            conductorSet.add(layerName);
            conductorLayers.push(layerName);
          }
        }
      }
    } else if (name === 'content') {
      contentDepth++;
    } else if (name === 'stepref') {
      const ref = attrs.name || attrs.stepRef || attrs.ref || '';
      if (ref && contentDepth > 0) contentStepRefs.push(ref);
      if (ref && curRepeat && !curRepeat.ref) curRepeat.ref = ref;
    } else if (name === 'step') {
      const summary: IpcStepSummary = {
        name: attrs.name || `step-${stepBuckets.length + 1}`,
        ...(attrs.type ? { type: attrs.type } : {}),
        componentCount: 0,
      };
      const bucket = newBucket(summary);
      stepBuckets.push(bucket);
      bucketStack.push(bucket);
      setBucket(bucket);
    } else if (name === 'profile') {
      inProfile = true;
      profileCutoutDepth = 0;
      profileCollectors = [];
      profileLocalAffine = IDENTITY_AFFINE;
      curBucket.hasProfile = true;
      curBucket.featureCount++;
    } else if (name === 'steprepeat') {
      const intAttr = (...keys: string[]): number => {
        for (const key of keys) {
          const v = num(attrs[key], NaN);
          if (Number.isFinite(v)) return Math.trunc(v);
        }
        return NaN;
      };
      const lenAttr = (...keys: string[]): number => {
        for (const key of keys) {
          const v = num(attrs[key], NaN);
          if (Number.isFinite(v)) return unitToMm(v, globalUnit);
        }
        return NaN;
      };
      const nx = intAttr('nx', 'xCount', 'numX', 'countX', 'repeatX', 'columns');
      const ny = intAttr('ny', 'yCount', 'numY', 'countY', 'repeatY', 'rows');
      curRepeat = {
        ref: attrs.stepRef || attrs.name || attrs.ref || attrs.stepName || '',
        x: lenAttr('x') || 0,
        y: lenAttr('y') || 0,
        nx: Number.isFinite(nx) && nx > 0 ? nx : 1,
        ny: Number.isFinite(ny) && ny > 0 ? ny : 1,
        dx: lenAttr('dx', 'xStep', 'stepX', 'pitchX', 'xPitch') || 0,
        dy: lenAttr('dy', 'yStep', 'stepY', 'pitchY', 'yPitch') || 0,
        angleDeg: num(attrs.angle, num(attrs.rotation, 0)),
        mirror: parseMirrorAttr(attrs.mirror),
        parentAffine: curAffine(),
        locSeen: attrs.x !== undefined || attrs.y !== undefined,
      };
      curBucket.featureCount++;
    } else if (name === 'slotcavity' || name === 'slot') {
      const span = activeLayerFeature ? drillLayerSpans.get(activeLayerFeature) : undefined;
      curSlot = {
        name: attrs.name || '',
        net: attrs.net || activeSetNet,
        layerName: attrs.layerRef || activeLayerFeature || '',
        platingStatus: (attrs.platingStatus || 'PLATED').toUpperCase(),
        fromLayer: attrs.fromLayer || span?.fromLayer,
        toLayer: attrs.toLayer || span?.toLayer,
        parentAffine: curAffine(),
        locX: unitToMm(num(attrs.x, 0), globalUnit),
        locY: unitToMm(num(attrs.y, 0), globalUnit),
        rotDeg: num(attrs.rotation, num(attrs.angle, 0)),
        mirror: parseMirrorAttr(attrs.mirror),
        outlinePts: null,
        primRef: '',
        inlineShape: null,
        attrWidthMm: unitToMm(num(attrs.width, num(attrs.diameter, 0)), globalUnit),
        attrHeightMm: unitToMm(num(attrs.height, num(attrs.diameter, 0)), globalUnit),
      };
      slotOutlineDepth = 0;
    } else if (name === 'package') {
      inPackage = true;
      packageDepth++;
      if (packageDepth === 1) {
        const hRaw = num(attrs.height, NaN);
        curPackage = {
          name: attrs.name || '',
          type: attrs.type || undefined,
          heightMm: Number.isFinite(hRaw) ? unitToMm(hRaw, globalUnit) : null,
          pinOne: attrs.pinOne || undefined,
          pinOneOrientation: attrs.pinOneOrientation || undefined,
          outlineBoundsMm: null,
          assemblyBoundsMm: null,
          pins: [],
        };
        inAssemblyDrawing = false;
        packageOutlineDepth = 0;
        packageOutlineTarget = null;
        curPackagePin = null;
        curPackagePinPrimRef = '';
        curPackageOutlineRing = null;
      }
    } else if (inPackage && name === 'assemblydrawing') {
      inAssemblyDrawing = true;
    } else if (inPackage && name === 'outline') {
      packageOutlineDepth++;
      if (packageOutlineDepth === 1) {
        packageOutlineTarget = inAssemblyDrawing ? 'assembly' : 'outline';
      }
    } else if (inPackage && name === 'pin') {
      curPackagePin = {
        number: attrs.number || attrs.name || '',
        name: attrs.name || undefined,
        type: attrs.type || undefined,
        x: 0,
        y: 0,
      };
      curPackagePinPrimRef = '';
    } else if (name === 'outline' && curSlot) {
      slotOutlineDepth++;
    } else if (name === 'component') {
      inComponent = true;
      const layerRef = attrs.layerRef || '';
      const sideRaw = (layerSides[layerRef] || layerRef).toUpperCase();
      const side: 'TOP' | 'BOTTOM' | 'OTHER' = sideRaw.includes('TOP') || sideRaw.includes('F.')
        ? 'TOP'
        : sideRaw.includes('BOT') || sideRaw.includes('B.')
          ? 'BOTTOM'
          : 'OTHER';
      const hRaw = num(attrs.height, NaN);
      compParentAffine = curAffine();
      compLocX = unitToMm(num(attrs.x, 0), globalUnit);
      compLocY = unitToMm(num(attrs.y, 0), globalUnit);
      compRotDeg = num(attrs.rotation, 0);
      compMirror = parseMirrorAttr(attrs.mirror);
      curComp = {
        refDes: attrs.refDes || '',
        part: attrs.part || '',
        packageRef: attrs.packageRef || '',
        layerRef,
        side,
        mountType: (attrs.mountType || 'SMT').toUpperCase(),
        heightMm: Number.isFinite(hRaw) ? unitToMm(hRaw, globalUnit) : null,
        x: 0,
        y: 0,
        rotationDeg: 0,
      };
    } else if (name === 'padstackdef') {
      curPadStackDef = {name:attrs.name||'',byLayer:new Map(),firstRef:'',holeDiaMm:0};
    } else if (name === 'padstackpaddef') {
      curPadStackPadLayer = attrs.layerRef || '';
      curPadStackPadUse = (attrs.padUse || 'REGULAR').toUpperCase();
    } else if (name === 'padstackholedef') {
      if (curPadStackDef) curPadStackDef.holeDiaMm = unitToMm(num(attrs.diameter,0), globalUnit);
    } else if (name === 'padstack') {
      inPadStackNet = attrs.net ?? '';
      padStackHoles = [];
      padStackLayerPads = [];
    } else if (name === 'layerfeature') {
      curBucket.featureCount++;
      if (curSlot && attrs.layerRef) {
        curSlot.layerName = attrs.layerRef;
        const span = drillLayerSpans.get(attrs.layerRef);
        if (span) { curSlot.fromLayer = span.fromLayer; curSlot.toLayer = span.toLayer; }
      }
      layerFeatureStack.push({ name: activeLayerFeature, negative: layerFeatureNegative });
      activeLayerFeature = attrs.layerRef || null;
      if (activeLayerFeature && maskLayerSet.has(activeLayerFeature)
        && String(attrs.polarity || '').trim().toUpperCase() !== 'NEGATIVE') {
        maskFeatureLayers.add(activeLayerFeature);
        curBucket.maskFeatureLayers.add(activeLayerFeature);
      }
      activeSetNet = '';
      activeSetPadUsage = '';
      layerFeatureNegative = String(attrs.polarity || '').trim().toUpperCase() === 'NEGATIVE';
      activeSetNegative = false;
    } else if (name === 'set') {
      setStack.push({ net: activeSetNet, padUsage: activeSetPadUsage, negative: activeSetNegative });
      // Nested Sets inherit unspecified attributes from the enclosing
      // Set; negative polarity is cumulative and cannot be undone by a
      // nested positive Set.
      activeSetNet = attrs.net ?? activeSetNet;
      if (curSlot && attrs.net) curSlot.net = attrs.net;
      activeSetPadUsage = attrs.padUsage ?? activeSetPadUsage;
      activeSetNegative = activeSetNegative ||
        String(attrs.polarity || '').trim().toUpperCase() === 'NEGATIVE';
    } else if (name === 'features' || name === 'group') {
      // Child <Location>/<Xform> refine this frame before its geometry;
      // x/y/rotation/mirror attributes are accepted as the same fields.
      const frame: XformFrame = {
        kind: name,
        parent: curAffine(),
        parentNegative: featuresNegative,
        locX: unitToMm(num(attrs.x, 0), globalUnit),
        locY: unitToMm(num(attrs.y, 0), globalUnit),
        rotDeg: num(attrs.rotation, 0),
        mirror: parseMirrorAttr(attrs.mirror),
        negativeOwn: String(attrs.polarity || '').trim().toUpperCase() === 'NEGATIVE',
        affine: IDENTITY_AFFINE,
      };
      xformStack.push(frame);
      recomputeFrame(frame);
    } else if (name === 'pad' || name === 'layerpad') {
      inPad = true;
      padLayerRef = attrs.layerRef || '';
      padX = 0;
      padY = 0;
      padHasLoc = false;
      padPrimRef = '';
      padCompRef = '';
      padPin = '';
      padRotDeg = num(attrs.rotation, 0);
      padMirror = parseMirrorAttr(attrs.mirror);
      padParentAffine = curAffine();
      if (attrs.x !== undefined || attrs.y !== undefined) {
        padX = unitToMm(num(attrs.x, 0), globalUnit);
        padY = unitToMm(num(attrs.y, 0), globalUnit);
        padHasLoc = true;
      }
      padInlineWidth = 0;
      padInlineHeight = 0;
      padInlineDia = 0;
      padInlineShape = null;
      padStackDefRef = attrs.padstackDefRef || attrs.padStackDefRef || '';
    } else if (name === 'hole' || name === 'layerhole') {
      const x = unitToMm(num(attrs.x, NaN), globalUnit);
      const y = unitToMm(num(attrs.y, NaN), globalUnit);
      const d = unitToMm(num(attrs.diameter, 0), globalUnit);
      if (Number.isFinite(d) && d > 0) {
        // x/y may arrive via a child <Location> instead of attributes.
        const holePt = Number.isFinite(x) && Number.isFinite(y)
          ? applyAffine(curAffine(), x, y)
          : { x: NaN, y: NaN };
        curHole = {
          name: attrs.name || '',
          net: inPadStackNet !== null ? inPadStackNet : activeSetNet,
          x: holePt.x,
          y: holePt.y,
          diameterMm: d,
          padDiameterMm: null,
          platingStatus: (attrs.platingStatus || 'VIA').toUpperCase(),
          ...(activeLayerFeature && drillLayerSpans.has(activeLayerFeature)
            ? drillLayerSpans.get(activeLayerFeature)
            : {}),
        };
      } else {
        curHole = null;
      }
    } else if (name === 'span') {
      if (curSlot) {
        curSlot.fromLayer = attrs.fromLayer || curSlot.fromLayer;
        curSlot.toLayer = attrs.toLayer || curSlot.toLayer;
      } else if (curHole) {
        curHole.fromLayer = attrs.fromLayer || undefined;
        curHole.toLayer = attrs.toLayer || undefined;
      } else if (currentDrillLayer && attrs.fromLayer && attrs.toLayer) {
        drillLayerSpans.set(currentDrillLayer, { fromLayer: attrs.fromLayer, toLayer: attrs.toLayer });
      }
    } else if (name === 'standardprimitiveref' || name === 'userprimitiveref') {
      if (curPadStackDef && attrs.id && curPadStackPadUse==='REGULAR') {
        if (curPadStackPadLayer) curPadStackDef.byLayer.set(curPadStackPadLayer, attrs.id);
        if (!curPadStackDef.firstRef) curPadStackDef.firstRef = attrs.id;
      }
      if (inPad && attrs.id) padPrimRef = attrs.id;
      if (curSlot && attrs.id) curSlot.primRef = attrs.id;
      if (curPackagePin && attrs.id) curPackagePinPrimRef = attrs.id;
    } else if (name === 'pinref') {
      if (inPad) {
        padCompRef = attrs.componentRef || '';
        padPin = attrs.pin || '';
      }
    } else if (name === 'xform') {
      // Only a direct child Xform places its parent: Xforms nested in
      // dictionary polygons, package outlines, holes, etc. must not leak
      // into the enclosing Features/Group frame.
      const parent = stack[stack.length - 1];
      const hasRot = attrs.rotation !== undefined;
      const hasMirror = attrs.mirror !== undefined;
      const hasLoc = attrs.x !== undefined || attrs.y !== undefined;
      if (curSlot && (parent === 'slotcavity' || parent === 'slot')) {
        if (hasRot) curSlot.rotDeg = num(attrs.rotation, 0);
        if (hasMirror) curSlot.mirror = parseMirrorAttr(attrs.mirror);
        if (hasLoc) {
          curSlot.locX = unitToMm(num(attrs.x, 0), globalUnit);
          curSlot.locY = unitToMm(num(attrs.y, 0), globalUnit);
        }
      } else if (curRepeat && parent === 'steprepeat') {
        if (hasRot) curRepeat.angleDeg = num(attrs.rotation, 0);
        if (hasMirror) curRepeat.mirror = parseMirrorAttr(attrs.mirror);
        if (hasLoc) {
          curRepeat.x = unitToMm(num(attrs.x, 0), globalUnit);
          curRepeat.y = unitToMm(num(attrs.y, 0), globalUnit);
          curRepeat.locSeen = true;
        }
      } else if (inProfile && parent === 'profile') {
        const locX = hasLoc ? unitToMm(num(attrs.x, 0), globalUnit) : profileLocalAffine.e;
        const locY = hasLoc ? unitToMm(num(attrs.y, 0), globalUnit) : profileLocalAffine.f;
        const rot = hasRot ? num(attrs.rotation, 0) : 0;
        const mir = hasMirror ? parseMirrorAttr(attrs.mirror) : affineDet(profileLocalAffine) < 0;
        profileLocalAffine = affineFromLocRotMirror(locX, locY, rot, mir);
      } else if (inComponent && curComp && parent === 'component') {
        if (hasRot) compRotDeg = num(attrs.rotation, 0);
        if (hasMirror) compMirror = parseMirrorAttr(attrs.mirror);
        if (hasLoc) {
          compLocX = unitToMm(num(attrs.x, 0), globalUnit);
          compLocY = unitToMm(num(attrs.y, 0), globalUnit);
        }
      } else if (inPad && (parent === 'pad' || parent === 'layerpad')) {
        if (hasRot) padRotDeg = num(attrs.rotation, 0);
        if (hasMirror) padMirror = parseMirrorAttr(attrs.mirror);
        if (hasLoc) {
          padX = unitToMm(num(attrs.x, 0), globalUnit);
          padY = unitToMm(num(attrs.y, 0), globalUnit);
          padHasLoc = true;
        }
      } else if ((parent === 'features' || parent === 'group') && xformStack.length > 0) {
        const frame = xformStack[xformStack.length - 1];
        if (hasRot) frame.rotDeg = num(attrs.rotation, 0);
        if (hasMirror) frame.mirror = parseMirrorAttr(attrs.mirror);
        if (hasLoc) {
          frame.locX = unitToMm(num(attrs.x, 0), globalUnit);
          frame.locY = unitToMm(num(attrs.y, 0), globalUnit);
        }
        recomputeFrame(frame);
      }
    } else if (name === 'location') {
      const x = unitToMm(num(attrs.x, 0), globalUnit);
      const y = unitToMm(num(attrs.y, 0), globalUnit);
      const locParent = stack[stack.length - 1];
      if (curSlot && (locParent === 'slotcavity' || locParent === 'slot')) {
        curSlot.locX = x;
        curSlot.locY = y;
      } else if (curRepeat && locParent === 'steprepeat') {
        curRepeat.x = x;
        curRepeat.y = y;
        curRepeat.locSeen = true;
      } else if (inProfile && locParent === 'profile') {
        profileLocalAffine = { ...profileLocalAffine, e: x, f: y };
      } else if (curPackagePin) {
        curPackagePin.x = x;
        curPackagePin.y = y;
      } else if (inComponent && curComp) {
        compLocX = x;
        compLocY = y;
      } else if (inPad) {
        padX = x;
        padY = y;
        padHasLoc = true;
      } else if (curHole) {
        const holePt = applyAffine(curAffine(), x, y);
        curHole.x = holePt.x;
        curHole.y = holePt.y;
      } else if (
        (stack[stack.length - 1] === 'features' || stack[stack.length - 1] === 'group') &&
        xformStack.length > 0
      ) {
        const frame = xformStack[xformStack.length - 1];
        frame.locX = x;
        frame.locY = y;
        recomputeFrame(frame);
      }
    } else if (name === 'line') {
      if (inFeatures && !inPackage && activeLayerFeature
        && maskLayerSet.has(activeLayerFeature) && !isNegativePolarity()) {
        const t = curAffine();
        const sp = applyAffine(t, unitToMm(num(attrs.startX, NaN), globalUnit), unitToMm(num(attrs.startY, NaN), globalUnit));
        const ep = applyAffine(t, unitToMm(num(attrs.endX, NaN), globalUnit), unitToMm(num(attrs.endY, NaN), globalUnit));
        const declared = (layerSides[activeLayerFeature] || '').toUpperCase();
        const side = declared === 'TOP' || declared === 'BOTTOM' ? declared
          : /bot|^b\.|[_-]b$/i.test(activeLayerFeature) ? 'BOTTOM'
          : /top|^f\.|[_-]t$/i.test(activeLayerFeature) ? 'TOP' : null;
        if (side && [sp.x, sp.y, ep.x, ep.y].every(Number.isFinite)) {
          const len = Math.hypot(ep.x - sp.x, ep.y - sp.y);
          const steps = Math.min(200, Math.max(1, Math.ceil(len / 1)));
          for (let i = 0; i <= steps; i++) {
            curBucket.maskOpenings.push({
              x: sp.x + ((ep.x - sp.x) * i) / steps,
              y: sp.y + ((ep.y - sp.y) * i) / steps,
              diameterMm: 0.6, side,
            });
          }
        }
      } else if (inFeatures && !inPackage && activeLayerFeature && conductorSet.has(activeLayerFeature)) {
        const t = curAffine();
        const sp = applyAffine(t, unitToMm(num(attrs.startX, NaN), globalUnit), unitToMm(num(attrs.startY, NaN), globalUnit));
        const ep = applyAffine(t, unitToMm(num(attrs.endX, NaN), globalUnit), unitToMm(num(attrs.endY, NaN), globalUnit));
        const sx = sp.x; const sy = sp.y; const ex = ep.x; const ey = ep.y;
        if ([sx, sy, ex, ey].every(Number.isFinite)) {
          const len = Math.hypot(ex - sx, ey - sy);
          if (len > 1e-6) {
            pendingTrace = { x1: sx, y1: sy, x2: ex, y2: ey, isArc: false, lengthMm: len, widthMm: 0 };
          }
        }
      }
    } else if (name === 'arc') {
      if (inFeatures && !inPackage && activeLayerFeature && conductorSet.has(activeLayerFeature)) {
        const t = curAffine();
        const sp = applyAffine(t, unitToMm(num(attrs.startX, NaN), globalUnit), unitToMm(num(attrs.startY, NaN), globalUnit));
        const ep = applyAffine(t, unitToMm(num(attrs.endX, NaN), globalUnit), unitToMm(num(attrs.endY, NaN), globalUnit));
        const cp = applyAffine(t, unitToMm(num(attrs.centerX, NaN), globalUnit), unitToMm(num(attrs.centerY, NaN), globalUnit));
        const sx = sp.x; const sy = sp.y; const ex = ep.x; const ey = ep.y;
        const cx = cp.x; const cy = cp.y;
        // Mirroring reverses arc handedness.
        const cw = (String(attrs.clockwise || '').toLowerCase() === 'true') !== (affineDet(t) < 0);
        if ([sx, sy, ex, ey, cx, cy].every(Number.isFinite)) {
          const len = arcLengthMm(sx, sy, ex, ey, cx, cy, cw);
          if (len > 1e-6) {
            pendingTrace = {
              x1: sx,
              y1: sy,
              x2: ex,
              y2: ey,
              isArc: true,
              lengthMm: len,
              widthMm: 0,
              centerX: cx,
              centerY: cy,
              clockwise: cw,
            };
          }
        }
      }
    } else if (name === 'polyline') {
      if (inFeatures && !inPackage && activeLayerFeature && conductorSet.has(activeLayerFeature)) {
        inPolyline = true;
        polySteps = [];
        polyWidthMm = 0;
      }
    } else if (name === 'polygon') {
      if (curSlot) {
        if (!curSlot.outlinePts) curSlot.outlinePts = [];
      } else if (inProfile) {
        profileCollectors.push({
          kind: profileCutoutDepth > 0 ? 'cutout' : 'outline',
          via: 'polygon',
          pts: [],
        });
      } else if (inFeatures && !inPackage && activeLayerFeature
        && (conductorSet.has(activeLayerFeature)
          || maskLayerSet.has(activeLayerFeature))) {
        inCopperPolygon = true;
        copperPolyPts = [];
      }
    } else if (name === 'cutout') {
      if (inProfile) {
        profileCutoutDepth++;
        // Direct PolyBegin... ring under Cutout collects here; a nested
        // <Polygon> pushes its own collector and this one stays empty.
        profileCollectors.push({ kind: 'cutout', via: 'cutout', pts: [] });
      } else if (inFeatures && !inPackage && activeLayerFeature && conductorSet.has(activeLayerFeature)) {
        inCutout = true;
        cutoutPts = [];
      }
    } else if (name === 'polybegin') {
      const x = unitToMm(num(attrs.x, NaN), globalUnit);
      const y = unitToMm(num(attrs.y, NaN), globalUnit);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        expandPackageBounds(x, y);
        packageOutlineRing(true)?.push({ x, y });
        if (curSlot) {
          if (!curSlot.outlinePts) curSlot.outlinePts = [];
          curSlot.outlinePts.push({ x, y });
        } else if (inProfile) {
          const pt = applyAffine(profileAffine(), x, y);
          const top = profileCollectors[profileCollectors.length - 1];
          if (top && top.via === 'implicit' && top.pts.length > 0) {
            emitProfileCollector(profileCollectors.pop()!);
            profileCollectors.push({
              kind: profileCutoutDepth > 0 ? 'cutout' : 'outline', via: 'implicit', pts: [pt],
            });
          } else if (top) {
            top.pts = [pt];
          } else {
            profileCollectors.push({
              kind: profileCutoutDepth > 0 ? 'cutout' : 'outline', via: 'implicit', pts: [pt],
            });
          }
        } else if (contourPts && contourCutoutDepth===0) {
          const u = dictEntryStack.length ? dictEntryStack[dictEntryStack.length-1].unit : globalUnit;
          contourPts.push({x:unitToMm(num(attrs.x,0),u),y:unitToMm(num(attrs.y,0),u)});
        } else if (inPolyline) {
          const pt = applyAffine(curAffine(), x, y);
          polySteps = [{ x: pt.x, y: pt.y, isArc: false, cx: 0, cy: 0, cw: false }];
        } else if (inCopperPolygon) {
          copperPolyPts = [applyAffine(curAffine(), x, y)];
        } else if (inCutout) {
          cutoutPts = [applyAffine(curAffine(), x, y)];
        }
      }
    } else if (name === 'polystepsegment') {
      const x = unitToMm(num(attrs.x, NaN), globalUnit);
      const y = unitToMm(num(attrs.y, NaN), globalUnit);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        expandPackageBounds(x, y);
        packageOutlineRing(false)?.push({ x, y });
        if (curSlot) {
          if (!curSlot.outlinePts) curSlot.outlinePts = [];
          curSlot.outlinePts.push({ x, y });
        } else if (inProfile) {
          const top = profileCollectors[profileCollectors.length - 1];
          if (top) top.pts.push(applyAffine(profileAffine(), x, y));
        } else if (contourPts && contourCutoutDepth===0) {
          const u = dictEntryStack.length ? dictEntryStack[dictEntryStack.length-1].unit : globalUnit;
          contourPts.push({x:unitToMm(num(attrs.x,0),u),y:unitToMm(num(attrs.y,0),u)});
        } else if (inPolyline) {
          const pt = applyAffine(curAffine(), x, y);
          polySteps.push({ x: pt.x, y: pt.y, isArc: false, cx: 0, cy: 0, cw: false });
        } else if (inCopperPolygon) {
          copperPolyPts.push(applyAffine(curAffine(), x, y));
        } else if (inCutout) {
          cutoutPts.push(applyAffine(curAffine(), x, y));
        }
      }
    } else if (name === 'polystepcurve') {
      const x = unitToMm(num(attrs.x, NaN), globalUnit);
      const y = unitToMm(num(attrs.y, NaN), globalUnit);
      const cx = unitToMm(num(attrs.centerX, x), globalUnit);
      const cy = unitToMm(num(attrs.centerY, y), globalUnit);
      const cw = String(attrs.clockwise || '').toLowerCase() === 'true';
      if (Number.isFinite(x) && Number.isFinite(y)) {
        expandPackageBounds(x, y);
        { const ring = packageOutlineRing(false); if (ring) appendArcPoints(ring, x, y, cx, cy, cw); }
        if (curSlot) {
          if (!curSlot.outlinePts) curSlot.outlinePts = [];
          // Local-space tessellation; the slot affine (incl. mirror)
          // transforms the points at flush, flipping handedness.
          appendArcPoints(curSlot.outlinePts, x, y, cx, cy, cw);
        } else if (inProfile) {
          const top = profileCollectors[profileCollectors.length - 1];
          if (top) {
            const t = profileAffine();
            const pt = applyAffine(t, x, y);
            const cp = applyAffine(t, cx, cy);
            appendArcPoints(top.pts, pt.x, pt.y, cp.x, cp.y, cw !== (affineDet(t) < 0));
          }
        } else if (contourPts && contourCutoutDepth===0) {
          const u = dictEntryStack.length ? dictEntryStack[dictEntryStack.length-1].unit : globalUnit;
          appendArcPoints(contourPts, unitToMm(num(attrs.x,0),u), unitToMm(num(attrs.y,0),u), unitToMm(num(attrs.centerX,0),u), unitToMm(num(attrs.centerY,0),u), cw);
        } else if (inPolyline || inCopperPolygon || inCutout) {
          const t = curAffine();
          const pt = applyAffine(t, x, y);
          const cp = applyAffine(t, cx, cy);
          const cwOut = cw !== (affineDet(t) < 0);
          if (inPolyline) {
            polySteps.push({ x: pt.x, y: pt.y, isArc: true, cx: cp.x, cy: cp.y, cw: cwOut });
          } else if (inCopperPolygon) {
            appendArcPoints(copperPolyPts, pt.x, pt.y, cp.x, cp.y, cwOut);
          } else {
            appendArcPoints(cutoutPts, pt.x, pt.y, cp.x, cp.y, cwOut);
          }
        }
      }
    }

    if (selfClosing) {
      finalizeCloseTag(name);
    } else {
      stack.push(name);
    }
  };

  const finalizeCloseTag = (rawName: string) => {
    const name = rawName.toLowerCase();
    if (name === 'dictionarylinedesc') {
      // Restore the enclosing dictionary's unit; a stray EntryLineDesc
      // after the dictionary must not inherit its unit.
      dictLineUnit = dictLineUnitStack.pop() ?? globalUnit;
      entryLineId = null;
    } else if (name === 'entrylinedesc') {
      entryLineId = null;
    } else if (name === 'thermal' || name === 'donut') {
      if (suppressPrimStack[suppressPrimStack.length-1]===name) suppressPrimStack.pop();
    } else if (name === 'cutout' && contourPts && contourCutoutDepth>0) {
      contourCutoutDepth--;
    } else if (name === 'contour' && contourPts) {
      const pts=contourPts; contourPts=null; contourCutoutDepth=0;
      if (pts.length>=2) {
        let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
        for(const q of pts){minX=Math.min(minX,q.x);maxX=Math.max(maxX,q.x);minY=Math.min(minY,q.y);maxY=Math.max(maxY,q.y);}
        if (maxX>minX && maxY>minY) {
          const shape=prim(maxX-minX,maxY-minY,'polygon',(minX+maxX)/2,(minY+maxY)/2);
          if (dictEntryStack.length) dictEntryStack[dictEntryStack.length-1].shapes.push(shape);
          else if (inPad && !padInlineShape) {padInlineShape=shape;padInlineWidth=shape.widthMm;padInlineHeight=shape.heightMm;padInlineDia=shape.diameterMm;}
        }
      }
    } else if (name === 'dictionarystandard' || name === 'dictionaryuser') {
      if (dictDepth>0) dictDepth--;
      const prev = dictStdUnitStack.pop();
      dictStdUnit = prev ? prev.std : globalUnit;
      dictPrimUnit = prev ? prev.prim : globalUnit;
    } else if (name === 'padstackdef') {
      if (curPadStackDef?.name) padStackDefs.set(curPadStackDef.name,curPadStackDef);
      curPadStackDef=null; curPadStackPadLayer='';
    } else if (name === 'padstackpaddef') {
      curPadStackPadLayer='';
    } else if (name === 'entrystandard' || name === 'entryuser') {
      const entry=dictEntryStack.pop();
      const shape=entry?unionPrims(entry.shapes):undefined;
      if (entry && shape) stdPrims.set(entry.id,shape);
      entryStdId = dictEntryStack.length?dictEntryStack[dictEntryStack.length-1].id:null;
    } else if (name === 'polygon' && inProfile) {
      const top = profileCollectors[profileCollectors.length - 1];
      if (top && top.via === 'polygon') emitProfileCollector(profileCollectors.pop()!);
    } else if (name === 'cutout' && inProfile) {
      const top = profileCollectors[profileCollectors.length - 1];
      if (top && top.via === 'cutout') emitProfileCollector(profileCollectors.pop()!);
      profileCutoutDepth = Math.max(0, profileCutoutDepth - 1);
    } else if (name === 'polygon' && inCopperPolygon) {
      if (activeLayerFeature && maskLayerSet.has(activeLayerFeature)
        && copperPolyPts.length >= 3 && !isNegativePolarity()) {
        let minX = Infinity; let maxX = -Infinity;
        let minY = Infinity; let maxY = -Infinity;
        for (const pt of copperPolyPts) {
          minX = Math.min(minX, pt.x); maxX = Math.max(maxX, pt.x);
          minY = Math.min(minY, pt.y); maxY = Math.max(maxY, pt.y);
        }
        const sideRaw = (layerSides[activeLayerFeature] || '').toUpperCase();
        const side = sideRaw === 'TOP' || sideRaw === 'BOTTOM' ? sideRaw
          : /bot|^b\.|[_-]b$/i.test(activeLayerFeature) ? 'BOTTOM'
          : /top|^f\.|[_-]t$/i.test(activeLayerFeature) ? 'TOP' : null;
        const d = Math.min(maxX - minX, maxY - minY);
        if (side && d > 0) {
          const nx = Math.min(200, Math.max(1, Math.ceil((maxX - minX) / 1)));
          const ny = Math.min(200, Math.max(1, Math.ceil((maxY - minY) / 1)));
          const inPoly = (x: number, y: number) => {
            let inside = false;
            const pts = copperPolyPts;
            for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
              const xi = pts[i].x; const yi = pts[i].y;
              const xj = pts[j].x; const yj = pts[j].y;
              if ((yi > y) !== (yj > y)
                && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
                inside = !inside;
              }
            }
            return inside;
          };
          for (let ix = 0; ix < nx; ix++) {
            for (let iy = 0; iy < ny; iy++) {
              const x = minX + ((maxX - minX) * (ix + 0.5)) / nx;
              const y = minY + ((maxY - minY) * (iy + 0.5)) / ny;
              if (!inPoly(x, y)) continue;
              curBucket.maskOpenings.push({
                x, y, diameterMm: Math.min(Math.max(d, 0.6), 1.4), side,
              });
            }
          }
        }
      } else if (activeLayerFeature && conductorSet.has(activeLayerFeature) && copperPolyPts.length >= 3) {
        polygons.push({
          layerName: activeLayerFeature,
          net: activeSetNet,
          points: copperPolyPts,
          ...(inCutout || isNegativePolarity() ? { isHole: true } : {}),
        });
      }
      inCopperPolygon = false;
      copperPolyPts = [];
    } else if (name === 'cutout' && inCutout) {
      if (activeLayerFeature && conductorSet.has(activeLayerFeature) && cutoutPts.length >= 3) {
        polygons.push({
          layerName: activeLayerFeature,
          net: activeSetNet,
          points: cutoutPts,
          isHole: true,
        });
      }
      inCutout = false;
      cutoutPts = [];
    } else if (name === 'content') {
      contentDepth = Math.max(0, contentDepth - 1);
    } else if (name === 'step') {
      bucketStack.pop();
      setBucket(bucketStack[bucketStack.length - 1] ?? implicitBucket);
    } else if (name === 'steprepeat') {
      if (curRepeat) {
        const { locSeen: _locSeen, ...spec } = curRepeat;
        if (spec.ref) curBucket.repeats.push(spec);
        curRepeat = null;
      }
    } else if (name === 'slotcavity' || name === 'slot') {
      flushSlot();
    } else if (name === 'outline' && curSlot) {
      slotOutlineDepth = Math.max(0, slotOutlineDepth - 1);
    } else if (name === 'profile') {
      for (const collector of profileCollectors) emitProfileCollector(collector);
      profileCollectors = [];
      profileCutoutDepth = 0;
      inProfile = false;
    } else if (name === 'assemblydrawing') {
      inAssemblyDrawing = false;
    } else if (name === 'outline' && inPackage) {
      packageOutlineDepth = Math.max(0, packageOutlineDepth - 1);
      if (packageOutlineDepth === 0) { packageOutlineTarget = null; curPackageOutlineRing = null; }
    } else if (name === 'pin' && curPackage && curPackagePin) {
      const prim = curPackagePinPrimRef ? stdPrims.get(curPackagePinPrimRef) : undefined;
      if (prim) {
        curPackagePin.widthMm = prim.widthMm;
        curPackagePin.heightMm = prim.heightMm;
      }
      curPackage.pins.push(curPackagePin);
      curPackagePin = null;
      curPackagePinPrimRef = '';
    } else if (name === 'package') {
      packageDepth = Math.max(0, packageDepth - 1);
      if (packageDepth === 0) {
        if (curPackage?.name) packages.push(curPackage);
        curPackage = null;
        inPackage = false;
        inAssemblyDrawing = false;
        packageOutlineDepth = 0;
        packageOutlineTarget = null;
        curPackagePin = null;
        curPackagePinPrimRef = '';
        curPackageOutlineRing = null;
      }
    } else if (name === 'component') {
      if (inComponent && curComp && curComp.refDes) {
        const pt = applyAffine(compParentAffine, compLocX, compLocY);
        curComp.x = pt.x;
        curComp.y = pt.y;
        // Total linear = frame * R(rot) * M. Decompose back to the IPC
        // convention R(rotationDeg) * M(mirror): an outer rotation adds
        // to rotationDeg, an outer mirror flips its sign and toggles
        // mirror. A component's own mirror (bottom side) keeps its raw
        // rotation, matching downstream side/mirror handling.
        const total = composeAffine(
          compParentAffine,
          affineFromLocRotMirror(0, 0, compRotDeg, compMirror),
        );
        const mirrored = affineDet(total) < 0;
        curComp.rotationDeg = isIdentityAffine(compParentAffine)
          ? compRotDeg
          : normalizeDeg(
              (Math.atan2(mirrored ? -total.b : total.b, mirrored ? -total.a : total.a) * 180) /
                Math.PI,
            );
        if (mirrored) {
          curComp.mirror = true;
          if (curComp.side === 'OTHER') curComp.side = 'BOTTOM';
        }
        components.push(curComp);
        if (curBucket.summary) curBucket.summary.componentCount++;
      }
      inComponent = false;
      curComp = null;
      compLocX = 0;
      compLocY = 0;
      compRotDeg = 0;
      compMirror = false;
      compParentAffine = IDENTITY_AFFINE;
    } else if (name === 'pad' || name === 'layerpad') {
      flushPad();
    } else if (name === 'hole' || name === 'layerhole') {
      if (curHole && !isNegativePolarity() && !isKeepoutLayer(activeLayerFeature) &&
          Number.isFinite(curHole.x) && Number.isFinite(curHole.y)) {
        if (inPadStackNet !== null) padStackHoles.push(curHole);
        else holes.push(curHole);
      }
      curHole = null;
    } else if (name === 'padstack') {
      flushPadStack();
    } else if (name === 'line' || name === 'arc') {
      flushTrace();
    } else if (name === 'polyline') {
      flushPolyline();
    } else if (name === 'features' || name === 'group') {
      flushTrace();
      flushPolyline();
      // Restore the parent frame (accumulated transform and polarity).
      for (let i = xformStack.length - 1; i >= 0; i--) {
        if (xformStack[i].kind === name) {
          xformStack.length = i;
          break;
        }
      }
      syncXformState();
    } else if (name === 'set') {
      flushTrace();
      flushPolyline();
      const prev = setStack.pop();
      activeSetNet = prev ? prev.net : '';
      activeSetPadUsage = prev ? prev.padUsage : '';
      activeSetNegative = prev ? prev.negative : false;
    } else if (name === 'layerfeature') {
      flushTrace();
      flushPolyline();
      const prev = layerFeatureStack.pop();
      activeLayerFeature = prev ? prev.name : null;
      layerFeatureNegative = prev ? prev.negative : false;
      if (layerFeatureStack.length === 0) {
        activeSetNet = '';
        activeSetPadUsage = '';
        activeSetNegative = false;
      }
    }
  };

  forEachXmlTokenSlim(input, (isClose, localName, selfClosing, rawAttrs) => {
    if (isClose) {
      finalizeCloseTag(localName);
      const low = localName.toLowerCase();
      if (stack.length && stack[stack.length - 1] === low) stack.pop();
    } else {
      finalizeOpenTag(localName, rawAttrs, selfClosing);
    }
  });

  // Resolve deferred primitive references per bucket (dictionary may
  // follow the Step that uses it).
  for (const bucket of [implicitBucket, ...stepBuckets]) {
    for (const d of bucket.deferredPads) {
      let ref = d.primRef && stdPrims.has(d.primRef) ? d.primRef : '';
      if (!ref && d.padStackRef) {
        const def = padStackDefs.get(d.padStackRef);
        ref = def?.byLayer.get(d.entry.layerName) || def?.firstRef || '';
      }
      const shape = ref ? stdPrims.get(ref) : undefined;
      if (shape) {
        const off = applyAffineLinear(d.linear, shape.offsetXMm, shape.offsetYMm);
        d.entry.x = d.baseX + off.x; d.entry.y = d.baseY + off.y;
        d.entry.widthMm = shape.widthMm; d.entry.heightMm = shape.heightMm;
        d.entry.diameterMm = shape.diameterMm; d.entry.shapeKind = shape.shapeKind;
        if (!d.negative && maskLayerSet.has(d.entry.layerName)) {
          const sideRaw = (layerSides[d.entry.layerName] || '').toUpperCase();
          const side = sideRaw === 'TOP' || sideRaw === 'BOTTOM' ? sideRaw
            : /bot|^b\.|[_-]b$/i.test(d.entry.layerName) ? 'BOTTOM'
            : /top|^f\.|[_-]t$/i.test(d.entry.layerName) ? 'TOP' : null;
          const dd = Math.min(shape.widthMm || shape.diameterMm,
            shape.heightMm || shape.diameterMm) || shape.diameterMm;
          if (side && dd > 0) {
            bucket.maskOpenings.push({
              x: d.entry.x, y: d.entry.y, diameterMm: dd, side,
            });
          }
        }
        for (const h of bucket.holes) if (Math.hypot(h.x - d.baseX, h.y - d.baseY) <= 0.05) {
          if (h.padDiameterMm === null || h.padDiameterMm < shape.diameterMm) h.padDiameterMm = shape.diameterMm;
          if (drillLayerSpans.has(d.entry.layerName)) h.diameterMm = shape.diameterMm;
        }
      }
    }
    for (const d of bucket.deferredSlots) {
      const shape = stdPrims.get(d.primRef);
      if (shape) applySlotShape(d.slot, d.hole, shape, d.affine);
    }
  }

  // Select the primary Step and assemble its geometry, expanding
  // StepRepeat instances recursively. Unrelated Steps contribute
  // nothing; geometry outside any Step is used only when there are no
  // Steps, or the selected assembly is empty (minimal documents).
  const stepInfos: IpcStepInfo[] = stepBuckets.map((bucket) => ({
    name: bucket.summary!.name,
    type: bucket.summary!.type,
    hasProfile: bucket.hasProfile,
    componentCount: bucket.summary!.componentCount,
    featureCount: bucket.featureCount + bucket.repeats.length,
    stepRepeatRefs: bucket.repeats.map((r) => r.ref),
  }));
  const selectedIndex = selectPrimaryStepIndex(stepInfos, contentStepRefs);
  if (selectedIndex >= 0) stepBuckets[selectedIndex].summary!.selected = true;
  const bucketByName = new Map<string, StepBucket>();
  for (const bucket of stepBuckets) {
    if (!bucketByName.has(bucket.summary!.name)) bucketByName.set(bucket.summary!.name, bucket);
  }

  const outTraces: IpcTraceSegment[] = [];
  const outPolygons: IpcPolygonFeature[] = [];
  const outPads: IpcPadFeature[] = [];
  const outHoles: IpcHoleFeature[] = [];
  const outSlots: IpcSlotFeature[] = [];
  const outComponents: IpcComponentPlacement[] = [];
  const outMaskOpenings: IpcMaskOpening[] = [];
  const outMaskSidesByInstance: Record<string, Array<'TOP' | 'BOTTOM'>> = {};
  const outProfileOutlines: IpcPoint2D[][] = [];
  const outProfileCutouts: IpcPoint2D[][] = [];
  const outNetPinsMap = new Map<string, Set<string>>();
  // DoS caps on StepRepeat expansion.
  const MAX_STEP_INSTANCES = 4096;
  const MAX_EXPANDED_FEATURES = 1_000_000;
  let instanceCount = 0;
  let expandedFeatures = 0;

  const axisRotationDeg = (t: Affine): number =>
    normalizeDeg((Math.atan2(t.b, t.a) * 180) / Math.PI);

  const assembleBucket = (
    bucket: StepBucket,
    affine: Affine,
    instance: string,
    visiting: Set<StepBucket>,
  ): void => {
    // Identity-affine repeat instance (board[0,0] at origin) must
    // still carry provenance: it is a distinct physical board from
    // the panel Step's own features.
    const identity = isIdentityAffine(affine) && !instance;
    const mirrored = affineDet(affine) < 0;
    const stackupLower = preScan.stackupOrder.map((l) => l.toLowerCase());
    const completeStackup = conductorLayers.length >= 2
      && conductorLayers.every((l) => stackupLower.includes(l.toLowerCase()));
    const orderedConductors = completeStackup
      ? preScan.stackupOrder
        .map((l) => conductorLayers.find(
          (c) => c.toLowerCase() === l.toLowerCase()))
        .filter((l, i, arr): l is string => Boolean(l) && arr.indexOf(l) === i)
      : (() => {
          const tops = conductorLayers.filter((l) =>
            (layerSides[l] || '').toUpperCase() === 'TOP');
          const bots = conductorLayers.filter((l) =>
            (layerSides[l] || '').toUpperCase() === 'BOTTOM');
          if (tops.length !== 1 || bots.length !== 1) return conductorLayers;
          const inners = conductorLayers.filter((l) =>
            l !== tops[0] && l !== bots[0]);
          const num = (l: string) => {
            const m = /(\d+)\s*$/.exec(l);
            return m ? Number(m[1]) : 0;
          };
          inners.sort((a, b) => num(a) - num(b));
          return [tops[0], ...inners, bots[0]];
        })();
    const flipLayer = (name: string | undefined): string | undefined => {
      if (!mirrored || !name) return name;
      const idx = orderedConductors.indexOf(name);
      if (idx >= 0) {
        return orderedConductors[orderedConductors.length - 1 - idx];
      }
      const declaredSide = (layerSides[name] || '').toUpperCase();
      if (conductorLayers.includes(name)
        && (declaredSide === 'TOP' || declaredSide === 'BOTTOM')) {
        const counterpart = conductorLayers.find((l) =>
          (layerSides[l] || '').toUpperCase()
            === (declaredSide === 'TOP' ? 'BOTTOM' : 'TOP'));
        if (counterpart) return counterpart;
      }
      // Non-conductor (mask/paste/silk): swap side token if the
      // counterpart layer is declared.
      const n = orderedConductors.length || conductorLayers.length;
      const range = /^d_(\d+)_(\d+)$/i.exec(name);
      if (range && n > 0) {
        const lo = Number(range[1]); const hi = Number(range[2]);
        if (lo < 1 || hi > n || lo > hi) return name;
        return `d_${n + 1 - hi}_${n + 1 - lo}`;
      }
      const padLayer = /^(top|bot|bottom|inner)?[_-]?pads?[_-]?(\d+)$/i.exec(name);
      if (padLayer && n > 0) {
        const srcIdx = Number(padLayer[2]);
        if (srcIdx < 1 || srcIdx > n) return name;
        const mirroredIdx = n + 1 - srcIdx;
        if (mirroredIdx === 1) return 'top_pads_1';
        if (mirroredIdx === n) return `bot_pads_${n}`;
        return `pads_${mirroredIdx}`;
      }
      const variants = [
        name.replace(/top/i, '\u0001').replace(/bot(tom)?/i, 'TOP')
          .replace('\u0001', 'BOTTOM'),
        name.replace(/top/i, '\u0001').replace(/bot(tom)?/i, 'TOP')
          .replace('\u0001', 'BOT'),
        name.replace(/^F\./, '\u0002').replace(/^B\./, 'F.')
          .replace('\u0002', 'B.'),
      ];
      for (const v of variants) {
        if (v !== name && layerSides[v]) return v;
      }
      return name;
    };
    const ownCount =
      bucket.traces.length + bucket.polygons.length + bucket.pads.length +
      bucket.holes.length + bucket.slots.length + bucket.maskOpenings.length + bucket.components.length;
    if (!identity) {
      expandedFeatures += ownCount;
      if (expandedFeatures > MAX_EXPANDED_FEATURES) return;
    }
    const prov = instance ? { stepInstance: instance } : {};
    for (const t of bucket.traces) {
      if (identity) { outTraces.push(t); continue; }
      const p1 = applyAffine(affine, t.x1, t.y1);
      const p2 = applyAffine(affine, t.x2, t.y2);
      const seg: IpcTraceSegment = {
        ...t, layerName: flipLayer(t.layerName) ?? t.layerName,
        x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, ...prov,
      };
      if (t.isArc && t.centerX !== undefined && t.centerY !== undefined) {
        const c = applyAffine(affine, t.centerX, t.centerY);
        seg.centerX = c.x;
        seg.centerY = c.y;
        seg.clockwise = Boolean(t.clockwise) !== mirrored;
      }
      outTraces.push(seg);
    }
    for (const poly of bucket.polygons) {
      outPolygons.push(identity ? poly : {
        ...poly, layerName: flipLayer(poly.layerName) ?? poly.layerName,
        points: poly.points.map((pt) => applyAffine(affine, pt.x, pt.y)),
        ...prov,
      });
    }
    for (const pad of bucket.pads) {
      if (identity) { outPads.push(pad); continue; }
      const center = applyAffine(affine, pad.x, pad.y);
      const total = composeAffine(
        affine,
        affineFromLocRotMirror(0, 0, pad.rotationDeg ?? 0, Boolean(pad.mirror)),
      );
      const copy: IpcPadFeature = { ...pad, layerName: flipLayer(pad.layerName) ?? pad.layerName, fromLayer: flipLayer(pad.fromLayer), toLayer: flipLayer(pad.toLayer), x: center.x, y: center.y, ...prov };
      const rot = axisRotationDeg(total);
      if (rot) copy.rotationDeg = rot; else delete copy.rotationDeg;
      if (affineDet(total) < 0) copy.mirror = true; else delete copy.mirror;
      outPads.push(copy);
    }
    for (const hole of bucket.holes) {
      if (identity) { outHoles.push(hole); continue; }
      const center = applyAffine(affine, hole.x, hole.y);
      outHoles.push({ ...hole, fromLayer: flipLayer(hole.fromLayer), toLayer: flipLayer(hole.toLayer), x: center.x, y: center.y, ...prov });
    }
    for (const slot of bucket.slots) {
      if (identity) { outSlots.push(slot); continue; }
      const center = applyAffine(affine, slot.x, slot.y);
      const total = composeAffine(
        affine,
        affineFromLocRotMirror(0, 0, slot.rotationDeg ?? 0, Boolean(slot.mirror)),
      );
      const copy: IpcSlotFeature = {
        ...slot, layerName: flipLayer(slot.layerName),
        fromLayer: flipLayer(slot.fromLayer), toLayer: flipLayer(slot.toLayer),
        x: center.x,
        y: center.y,
        points: slot.points.map((pt) => applyAffine(affine, pt.x, pt.y)),
        ...prov,
      };
      const rot = axisRotationDeg(total);
      if (rot) copy.rotationDeg = rot; else delete copy.rotationDeg;
      if (affineDet(total) < 0) copy.mirror = true; else delete copy.mirror;
      outSlots.push(copy);
    }
    {
      const sides = [...bucket.maskFeatureLayers].map((l) => {
        const declared = (layerSides[l] || '').toUpperCase();
        const side = declared === 'TOP' || declared === 'BOTTOM' ? declared
          : /bot|^b\.|[_-]b$/i.test(l) ? 'BOTTOM'
          : /top|^f\.|[_-]t$/i.test(l) ? 'TOP' : null;
        return side && mirrored ? (side === 'TOP' ? 'BOTTOM' : 'TOP') : side;
      }).filter((x): x is 'TOP' | 'BOTTOM' => Boolean(x));
      if (sides.length) {
        outMaskSidesByInstance[instance] = [...new Set(sides)];
      }
    }
    for (const mo of bucket.maskOpenings) {
      if (identity) { outMaskOpenings.push(mo); continue; }
      const center = applyAffine(affine, mo.x, mo.y);
      outMaskOpenings.push({
        ...mo, x: center.x, y: center.y,
        side: mirrored ? (mo.side === 'TOP' ? 'BOTTOM' : 'TOP') : mo.side,
        ...prov,
      });
    }
    for (const comp of bucket.components) {
      if (identity) { outComponents.push(comp); continue; }
      const center = applyAffine(affine, comp.x, comp.y);
      const total = composeAffine(
        affine,
        affineFromLocRotMirror(0, 0, comp.rotationDeg, Boolean(comp.mirror)),
      );
      const totalMirrored = affineDet(total) < 0;
      const copy: IpcComponentPlacement = {
        ...comp, layerRef: flipLayer(comp.layerRef) ?? comp.layerRef,
        x: center.x,
        y: center.y,
        rotationDeg: normalizeDeg(
          (Math.atan2(totalMirrored ? -total.b : total.b, totalMirrored ? -total.a : total.a) * 180) /
            Math.PI,
        ),
        ...prov,
      };
      if (totalMirrored) copy.mirror = true; else delete copy.mirror;
      if (mirrored) {
        copy.side = comp.side === 'TOP' ? 'BOTTOM' : comp.side === 'BOTTOM' ? 'TOP' : 'BOTTOM';
      }
      outComponents.push(copy);
    }
    for (const outline of bucket.profileOutlines) {
      outProfileOutlines.push(
        identity ? outline : outline.map((pt) => applyAffine(affine, pt.x, pt.y)),
      );
    }
    for (const cutout of bucket.profileCutouts) {
      outProfileCutouts.push(
        identity ? cutout : cutout.map((pt) => applyAffine(affine, pt.x, pt.y)),
      );
    }
    // Net/refDes names stay unqualified across instances (downstream
    // compatibility); provenance rides on the features themselves.
    for (const [net, labels] of bucket.netPinsMap) {
      let set = outNetPinsMap.get(net);
      if (!set) { set = new Set(); outNetPinsMap.set(net, set); }
      for (const label of labels) set.add(label);
    }
    const repeatOrdinal = new Map<string, number>();
    for (const repeat of bucket.repeats) {
      const ordinal = repeatOrdinal.get(repeat.ref) ?? 0;
      repeatOrdinal.set(repeat.ref, ordinal + 1);
      const target = bucketByName.get(repeat.ref);
      if (!target || visiting.has(target)) continue; // unknown / cycle
      for (let j = 0; j < repeat.ny; j++) {
        for (let i = 0; i < repeat.nx; i++) {
          if (instanceCount >= MAX_STEP_INSTANCES) return;
          if (expandedFeatures > MAX_EXPANDED_FEATURES) return;
          instanceCount++;
          const instanceAffine = composeAffine(
            affine,
            composeAffine(
              repeat.parentAffine,
              affineFromLocRotMirror(
                repeat.x + i * repeat.dx,
                repeat.y + j * repeat.dy,
                repeat.angleDeg,
                repeat.mirror,
              ),
            ),
          );
          const label = ordinal === 0 ? `${repeat.ref}[${i},${j}]` : `${repeat.ref}[${i},${j}]#${ordinal + 1}`;
          visiting.add(target);
          assembleBucket(
            target,
            instanceAffine,
            instance ? `${instance}/${label}` : label,
            visiting,
          );
          visiting.delete(target);
        }
      }
    }
  };

  if (selectedIndex >= 0) {
    const selected = stepBuckets[selectedIndex];
    assembleBucket(selected, IDENTITY_AFFINE, '', new Set([selected]));
    const assembledEmpty =
      outTraces.length === 0 && outPads.length === 0 && outHoles.length === 0 &&
      outComponents.length === 0 && outSlots.length === 0 &&
      outProfileOutlines.length === 0 && outPolygons.length === 0;
    if (assembledEmpty) {
      assembleBucket(implicitBucket, IDENTITY_AFFINE, '', new Set([implicitBucket]));
    }
  } else {
    assembleBucket(implicitBucket, IDENTITY_AFFINE, '', new Set([implicitBucket]));
  }
  // The selected Step's own profile wins: assembly pushes it first.
  const profileOutline = outProfileOutlines[0] ?? [];

  // Dedupe Hole/LayerHole duplicates (Altium emits both for one via:
  // LayerHole in PadStack with net+span, bare Hole on drill layer).
  // Same XY/diameter/plating merges into the richer record; conflicting
  // net/span/step records (stacked vias) are kept separate.
  {
    const platingClass = (raw: string): string => {
      const v = (raw || '').toUpperCase().replace(/[-_\s]/g, '');
      if (['NONPLATED', 'NPTH', 'UNPLATED', 'NOTPLATED', 'TOOLING', 'TOOLINGHOLE'].includes(v)) return 'NONPLATED';
      if (['VIA', 'PLATED', 'PTH', 'PLATEDTHROUGH', 'PLATEDTHROUGHHOLE', 'THROUGH', 'THROUGHHOLE'].includes(v)) return 'PLATED';
      return v || 'PLATED';
    };
    const byKey = new Map<string, IpcHoleFeature[]>();
    const deduped: IpcHoleFeature[] = [];
    for (const h of outHoles) {
      const key = [h.x, h.y, h.diameterMm].map((v) => Math.round(v * 1e6)).join(':') +
        `|${platingClass(h.platingStatus)}|${h.isSlot ? 'slot' : 'round'}`;
      const list = byKey.get(key) ?? [];
      const match = list.find((e) =>
        (!e.net || !h.net || e.net === h.net) &&
        (!e.fromLayer || !h.fromLayer || e.fromLayer === h.fromLayer) &&
        (!e.toLayer || !h.toLayer || e.toLayer === h.toLayer) &&
        (e.stepInstance === h.stepInstance));
      if (match) {
        // Preserve the richer record's fields.
        if (!match.name && h.name) match.name = h.name;
        if (!match.net && h.net) match.net = h.net;
        if (!match.fromLayer && h.fromLayer) match.fromLayer = h.fromLayer;
        if (!match.toLayer && h.toLayer) match.toLayer = h.toLayer;
        if (h.padDiameterMm !== null &&
            (match.padDiameterMm === null || h.padDiameterMm > match.padDiameterMm)) {
          match.padDiameterMm = h.padDiameterMm;
        }
        // VIA is more specific than generic PLATED/PTH synonyms.
        if (match.platingStatus.toUpperCase() !== 'VIA' &&
            h.platingStatus.toUpperCase() === 'VIA') {
          match.platingStatus = h.platingStatus;
        }
      } else {
        list.push(h); byKey.set(key, list); deduped.push(h);
      }
    }
    outHoles.length = 0; outHoles.push(...deduped);
  }

  // Fallback: match standalone `<Hole>`s to co-located conductor pads when padDiameterMm is missing
  if (outHoles.some((h) => h.padDiameterMm === null) && outPads.length > 0) {
    const padBuckets = new Map<string, IpcPadFeature[]>();
    for (const p of outPads) {
      const key = `${Math.round(p.x * 10)}:${Math.round(p.y * 10)}`;
      const list = padBuckets.get(key) ?? [];
      list.push(p);
      padBuckets.set(key, list);
    }
    for (const h of outHoles) {
      if (h.padDiameterMm !== null) continue;
      const bx = Math.round(h.x * 10);
      const by = Math.round(h.y * 10);
      let best: number | null = null;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const list = padBuckets.get(`${bx + dx}:${by + dy}`);
          if (!list) continue;
          for (const p of list) {
            if (Math.hypot(p.x - h.x, p.y - h.y) <= 0.08) {
              if (best === null || p.diameterMm > best) best = p.diameterMm;
            }
          }
        }
      }
      if (best !== null) h.padDiameterMm = best;
    }
  }

  // Board bounds from all profile outlines (or fallback to features).
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const expand = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };
  if (outProfileOutlines.length > 0) {
    for (const outline of outProfileOutlines) {
      for (const pt of outline) expand(pt.x, pt.y);
    }
  } else {
    for (const t of outTraces) {
      expand(t.x1, t.y1);
      expand(t.x2, t.y2);
    }
    for (const p of outPads) expand(p.x, p.y);
    for (const c of outComponents) expand(c.x, c.y);
  }

  const netPins: Record<string, string[]> = {};
  for (const [net, set] of outNetPinsMap.entries()) {
    netPins[net] = [...set].sort();
  }

  return {
    unit: globalUnit,
    conductorLayers: orderConductorsByStackup(conductorLayers, preScan.stackupOrder),
    layerSides,
    profileOutline,
    profileOutlines: outProfileOutlines,
    profileCutouts: outProfileCutouts,
    boardBoundsMm: Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null,
    traces: outTraces,
    polygons: outPolygons,
    steps: stepBuckets.map((bucket) => bucket.summary!),
    pads: outPads,
    holes: outHoles,
    slots: outSlots,
    maskOpenings: outMaskOpenings,
    maskSidesByInstance: outMaskSidesByInstance,
    maskSides: outMaskSidesByInstance[''] ?? [],
    components: outComponents,
    packages,
    netPins,
  };
}
