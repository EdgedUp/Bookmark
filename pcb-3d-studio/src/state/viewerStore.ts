import { create } from 'zustand';
import type { ConvertResult } from '@boardui/converter';
import type {
  BoardAppearanceOptions,
  ClippingPlaneConfig,
  ElementInfo,
  LayerState,
  ModelSource,
  ModelStatus,
} from '@boardui/viewer';
import type { ConversionDiagnosticBundle, ConversionExceptionRecord } from '../core/conversionDiagnostics';
import type { ConformanceReport, PreparedConformanceInputs } from '../core/conformance';
import type { GeometryIndex } from '../core/geometryIndex';
import type { IpcBoardGeometry } from '../core/ipcGeometryParser';
import type { IpcStackupData } from '../core/ipcStackupParser';
import type { StackupSanitizationSummary } from '../core/ipcStackupSanitizer';
import type { BomRow, NetSummary, PinSummary, PluginTabId } from '../core/pluginTypes';
import type { ReviewAnnotation } from '../plugins/annotations/annotationSchema';
import type { AssemblyPlacedMap } from '../plugins/assembly/assemblyStorage';
import type { BoardDiffReport } from '../plugins/diff/boardDiffEngine';
import type { DrcProgressEvent, DrcReport, DrcViolation } from '../plugins/drc/drcEngine';
import type { MeasureUnit, MeasurementResult, SnapKind } from '../plugins/measure/measureMath';
import { HoverCoalescer, isSameHover } from './hoverCoalesce';
import type { ConversionToleranceDetails } from '../utils/conversionTolerance';
import type { ClassifiedImportError } from '../utils/importErrors';
import {
  popToolHistory,
  pushToolHistory,
  rememberLastTab,
  type LastTabByWorkspace,
} from '../utils/toolNavigation';

/** Branded 64-char lowercase hex SHA-256 board identity key. */
export type BoardKey = string & { readonly __brand: 'BoardKey' };

const SHA256_HEX_RE = /^[0-9a-f]{64}$/;

/** Strictly validates a SHA-256 hex digest; weak FNV hashes, names, and sentinels return null. */
export function asBoardKey(raw: string | null | undefined): BoardKey | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase();
  return SHA256_HEX_RE.test(normalized) ? (normalized as BoardKey) : null;
}

/** Computes canonical SHA-256 hex digest of source bytes using Web Crypto. */
export async function computeSha256Hex(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const digest = await crypto.subtle.digest('SHA-256', view as BufferSource);
  const out = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < out.length; i++) hex += out[i].toString(16).padStart(2, '0');
  return hex;
}

export type BoardSessionStatus = 'idle' | 'loading' | 'ready' | 'error';
export type BoardSourceKind = 'ipc2581' | 'glb' | 'sample' | 'unknown';

export interface BoardSession {
  id: number;
  contentHash: BoardKey | null;
  status: BoardSessionStatus;
  sourceKind: BoardSourceKind;
}

export interface SnapshotSourceInfo {
  fileName: string;
  includesRawXml: boolean;
  exportedAtIso: string | null;
  manifestSchemaVersion: number;
}

export interface ActiveNetHighlight {
  netId: string;
  netName: string;
  color: string;
}

export interface PcbViewerState {
  // Single authoritative BoardSession identity
  session: BoardSession;
  // Board session
  boardName: string;
  boardSha256: string;
  boardThicknessMm: number | null;
  exportedBy: string | null;
  functionMode: string | null;
  sampleId: string | null;
  loading: boolean;
  progressText: string;
  progressFraction: number;
  errorText: string | null;
  conversion: ConvertResult | null;
  glbBytes: ArrayBuffer | null;
  rawXmlName: string | null;
  rawXmlText: string | null;
  rawOriginalXmlText: string | null;
  /** Set only when the board came from a .zip snapshot bundle. */
  snapshotSource: SnapshotSourceInfo | null;
  stackupSanitization: StackupSanitizationSummary | null;
  autoRepairStackup: boolean;
  conversionDiagnostics: ConversionDiagnosticBundle | null;
  lastException: ConversionExceptionRecord | null;
  importTolerance: ConversionToleranceDetails | null;
  importCompatibility: PreparedConformanceInputs['compatibility'] | null;
  importConformanceReport: ConformanceReport | null;
  importDrillPadsRewritten: number;
  importDrillNonPlated: number;
  lastImportError: ClassifiedImportError | null;
  lastImportErrorDiagnostics: ConversionDiagnosticBundle | null;
  lastImportFileName: string | null;
  warningsPanelOpen: boolean;

  // Derived metadata
  geometryIndex: GeometryIndex | null;
  ipcStackup: IpcStackupData | null;
  ipcGeometry: IpcBoardGeometry | null;
  layers: LayerState[];
  bomRows: BomRow[];
  externalBomColumns: string[];
  externalBomFileName: string | null;
  nets: NetSummary[];
  pins: PinSummary[];

  // Interactive UI
  activeTab: PluginTabId;
  /** Shared last-tool memory per workspace: digit keys and rail
   *  clicks restore the same tool (Batch 1A). */
  lastTabByWorkspace: LastTabByWorkspace;
  /** Back stack of previously active tools (deduped, capped 20). */
  toolHistory: PluginTabId[];
  sidebarOpen: boolean;
  xray: boolean;
  selection: ElementInfo | null;
  hovered: ElementInfo | null;
  selectedComponentId: string | null;
  commandPaletteOpen: boolean;
  workflowHomeOpen: boolean;
  allToolsOpen: boolean;
  aboutOpen: boolean;
  tutorialsOpen: boolean;
  tutorialsDocked: boolean;
  tutorialTarget: { trackId: string; stepIndex: number; token: number } | null;
  toastMessage: string | null;

  // Multi-net highlighting
  highlightedNets: ActiveNetHighlight[];

  // Review annotations
  annotations: ReviewAnnotation[];
  pinMode: boolean;
  showAnnotationWidgets: boolean;

  // Measurement tool
  measureMode: boolean;
  measureUnit: MeasureUnit;
  measureSnapFilter: SnapKind;
  measureStartId: string | null;
  measureEndId: string | null;
  activeMeasurement: MeasurementResult | null;
  savedMeasurements: MeasurementResult[];

  // Runtime & procedural 3D models (air-gapped by default)
  modelsShown: boolean;
  proceduralModelsEnabled: boolean;
  silkscreenLabelsVisible: boolean;
  kicadOnlineEnabled: boolean;
  kicadProxyEnabled: boolean;
  localModelCount: number;
  localModelLabel: string | null;
  localModelSource: ModelSource | null;
  modelStatus: ModelStatus | null;

  // PBR surface finish, realism, layer explode & clipping plane
  appearance: BoardAppearanceOptions;
  explodeFactor: number;
  explodeAnimated: boolean;
  clippingPlane: ClippingPlaneConfig | null;
  appearanceOpen: boolean;
  sectionOpen: boolean;

  // Assembly & Soldering Guide
  assemblyMode: boolean;
  assemblyDimNonActive: boolean;
  assemblyActiveGroupKey: string | null;
  assemblyPlaced: AssemblyPlacedMap;

  // DFM/ERC Worker
  drcRunning: boolean;
  drcProgress: DrcProgressEvent | null;
  drcReport: DrcReport | null;
  drcActiveViolation: DrcViolation | null;

  // Dual-Board Diff Worker
  diffRunning: boolean;
  diffReport: BoardDiffReport | null;
  diffHighlight3d: boolean;

  // Global export/clipboard redaction policy
  redactionEnabled: boolean;
  redactionClassification: string;
  setRedactionPolicy: (enabled: boolean, classification?: string) => void;

  // Session-scoped import undo snapshots (cleared on board switch)
  bomUndoSnapshot: { sessionId: number; rows: BomRow[]; extraColumns: string[]; fileName: string | null } | null;
  annotationUndoSnapshot: { sessionId: number; annotations: ReviewAnnotation[] } | null;
  setBomUndoSnapshot: (snap: { sessionId: number; rows: BomRow[]; extraColumns: string[]; fileName: string | null } | null) => void;
  setAnnotationUndoSnapshot: (snap: { sessionId: number; annotations: ReviewAnnotation[] } | null) => void;

  // Setters / actions
  beginSession: (sourceKind: BoardSourceKind, boardName?: string) => number;
  isSessionCurrent: (token: number) => boolean;
  commitBoardLoaded: (
    token: number,
    payload: Parameters<PcbViewerState['setBoardLoadedData']>[0],
  ) => boolean;
  failBoardLoad: (
    token: number,
    payload: Parameters<PcbViewerState['setConversionFailure']>[0],
  ) => boolean;
  captureBoardSnapshot: () => Partial<PcbViewerState> | null;
  restoreBoardSnapshotAfterFailure: (
    token: number,
    snapshot: Partial<PcbViewerState>,
    error: ClassifiedImportError,
    fileName: string | null,
    diagnostics?: ConversionDiagnosticBundle | null,
  ) => boolean;
  setImportTolerance: (tolerance: ConversionToleranceDetails | null) => void;
  setImportConformanceReport: (report: ConformanceReport | null) => void;
  setLastImportError: (
    error: ClassifiedImportError | null,
    fileName?: string | null,
    diagnostics?: ConversionDiagnosticBundle | null,
  ) => void;
  setBoardLoading: (loading: boolean, text?: string, fraction?: number) => void;
  setBoardError: (error: string | null) => void;
  setConversionFailure: (payload: {
    errorText: string;
    rawXmlName: string | null;
    rawXmlText: string | null;
    rawOriginalXmlText: string | null;
    stackupSanitization: StackupSanitizationSummary | null;
    conversionDiagnostics: ConversionDiagnosticBundle | null;
    lastException: ConversionExceptionRecord | null;
  }) => void;
  setAutoRepairStackup: (on: boolean) => void;
  setConversionDiagnostics: (bundle: ConversionDiagnosticBundle | null) => void;
  setLastException: (exception: ConversionExceptionRecord | null) => void;
  setWarningsPanelOpen: (open: boolean) => void;
  setBoardLoadedData: (payload: {
    boardName: string;
    boardSha256: string;
    boardThicknessMm: number | null;
    exportedBy: string | null;
    functionMode: string | null;
    sampleId: string | null;
    conversion: ConvertResult | null;
    glbBytes: ArrayBuffer | null;
    rawXmlName: string | null;
    rawXmlText: string | null;
    rawOriginalXmlText: string | null;
    stackupSanitization: StackupSanitizationSummary | null;
    conversionDiagnostics: ConversionDiagnosticBundle | null;
    lastException: ConversionExceptionRecord | null;
    geometryIndex: GeometryIndex | null;
    ipcStackup: IpcStackupData | null;
    ipcGeometry: IpcBoardGeometry | null;
    layers: LayerState[];
    bomRows: BomRow[];
    nets: NetSummary[];
    pins: PinSummary[];
    annotations: ReviewAnnotation[];
    assemblyPlaced: AssemblyPlacedMap;
    importTolerance?: ConversionToleranceDetails | null;
    importCompatibility?: PreparedConformanceInputs['compatibility'] | null;
    importDrillPadsRewritten?: number;
    importDrillNonPlated?: number;
  }) => void;
  setLayers: (layers: LayerState[]) => void;
  setXray: (xray: boolean) => void;
  setActiveTab: (tab: PluginTabId) => void;
  /** Return to the previous tool without pushing history. */
  goBackTool: () => void;
  clearToolHistory: () => void;
  setSidebarOpen: (open: boolean) => void;
  setSelection: (info: ElementInfo | null, resolvedCompId?: string | null) => void;
  setHovered: (info: ElementInfo | null) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setWorkflowHomeOpen: (open: boolean) => void;
  setAllToolsOpen: (open: boolean) => void;
  setAboutOpen: (open: boolean) => void;
  setTutorialsOpen: (open: boolean) => void;
  setTutorialsDocked: (docked: boolean) => void;
  openTutorialTarget: (trackId: string, stepIndex?: number) => void;
  setToast: (msg: string | null) => void;
  setBomMergeResult: (rows: BomRow[], extraColumns: string[], fileName: string | null) => void;
  setHighlightedNets: (items: ActiveNetHighlight[]) => void;
  setAnnotations: (items: ReviewAnnotation[]) => void;
  setPinMode: (on: boolean) => void;
  setShowAnnotationWidgets: (on: boolean) => void;
  setMeasureMode: (on: boolean) => void;
  setMeasureUnit: (unit: MeasureUnit) => void;
  setMeasureSnapFilter: (filter: SnapKind) => void;
  setMeasurePoints: (startId: string | null, endId: string | null, result: MeasurementResult | null) => void;
  addSavedMeasurement: (m: MeasurementResult) => void;
  removeSavedMeasurement: (id: string) => void;
  clearSavedMeasurements: () => void;
  setModelsShown: (on: boolean) => void;
  setProceduralModelsEnabled: (on: boolean) => void;
  setSilkscreenLabelsVisible: (on: boolean) => void;
  setKicadOnlineEnabled: (on: boolean) => void;
  setKicadProxyEnabled: (on: boolean) => void;
  setLocalModelSource: (source: ModelSource | null, count: number, label: string | null) => void;
  setModelStatus: (status: ModelStatus | null) => void;
  setAppearance: (patch: Partial<BoardAppearanceOptions>) => void;
  resetAppearance: () => void;
  setExplodeFactor: (factor: number) => void;
  setExplodeAnimated: (on: boolean) => void;
  setClippingPlane: (plane: ClippingPlaneConfig | null) => void;
  setAppearanceOpen: (open: boolean) => void;
  setSectionOpen: (open: boolean) => void;
  setAssemblyMode: (on: boolean) => void;
  setAssemblyDimNonActive: (on: boolean) => void;
  setAssemblyActiveGroupKey: (key: string | null) => void;
  setAssemblyPlaced: (placed: AssemblyPlacedMap) => void;
  setDrcRunning: (running: boolean) => void;
  setDrcProgress: (progress: DrcProgressEvent | null) => void;
  setDrcReport: (report: DrcReport | null) => void;
  setDrcActiveViolation: (v: DrcViolation | null) => void;
  setDiffRunning: (running: boolean) => void;
  setDiffReport: (report: BoardDiffReport | null) => void;
  setDiffHighlight3d: (on: boolean) => void;
}

export const DEFAULT_APPEARANCE: BoardAppearanceOptions = {
  solderMaskPreset: 'original',
  solderMaskFinish: 'satin',
  solderMaskOpacity: 0.82,
  padFinish: 'original',
  silkscreenColor: 'original',
  fiberglassWeave: true,
};

/** Batch 2B: drawer auto-opens after load on desktop, stays
 *  closed on mobile (<=640px) where it is a bottom sheet. */
export function drawerOpenOnLoad(viewportWidth?: number): boolean {
  const w = viewportWidth
    ?? (typeof window !== 'undefined' ? window.innerWidth : 1024);
  return w > 640;
}

const EMPTY_BOARD_SCOPED_STATE = {
  boardName: '',
  boardSha256: '',
  boardThicknessMm: null,
  exportedBy: null,
  functionMode: null,
  sampleId: null,
  conversion: null,
  glbBytes: null,
  rawXmlName: null,
  rawXmlText: null,
  rawOriginalXmlText: null,
  snapshotSource: null as SnapshotSourceInfo | null,
  stackupSanitization: null,
  conversionDiagnostics: null,
  lastException: null,
  importTolerance: null as ConversionToleranceDetails | null,
  importCompatibility: null as PreparedConformanceInputs['compatibility'] | null,
  importConformanceReport: null as ConformanceReport | null,
  importDrillPadsRewritten: 0,
  importDrillNonPlated: 0,
  lastImportError: null as ClassifiedImportError | null,
  lastImportErrorDiagnostics: null as ConversionDiagnosticBundle | null,
  lastImportFileName: null as string | null,
  errorText: null,
  warningsPanelOpen: false,
  toast: null,
  geometryIndex: null,
  ipcStackup: null,
  ipcGeometry: null,
  layers: [] as LayerState[],
  bomRows: [] as BomRow[],
  externalBomColumns: [] as string[],
  externalBomFileName: null,
  nets: [] as NetSummary[],
  pins: [] as PinSummary[],
  annotations: [] as ReviewAnnotation[],
  assemblyPlaced: {} as AssemblyPlacedMap,
  selection: null,
  hovered: null,
  selectedComponentId: null,
  highlightedNets: [] as ActiveNetHighlight[],
  measureStartId: null,
  measureEndId: null,
  activeMeasurement: null,
  savedMeasurements: [] as MeasurementResult[],
  modelStatus: null,
  assemblyMode: false,
  assemblyActiveGroupKey: null,
  drcRunning: false,
  drcProgress: null as DrcProgressEvent | null,
  drcReport: null,
  drcActiveViolation: null,
  diffRunning: false,
  diffReport: null,
  diffHighlight3d: false,
  clippingPlane: null,
  bomUndoSnapshot: null as { sessionId: number; rows: BomRow[]; extraColumns: string[]; fileName: string | null } | null,
  annotationUndoSnapshot: null as { sessionId: number; annotations: ReviewAnnotation[] } | null,
};


let firstBoardLoadPending = true;
/** Home auto-opens only on the first successful load, only when the
 *  drawer itself auto-opens (desktop), and never over a #tab= deep
 *  link. Board swaps preserve the user's open/closed choice instead
 *  of hijacking the current tool on every load. */
function workflowHomeOnBoardLoad(currentOpen: boolean): boolean {
  if (!firstBoardLoadPending) return currentOpen;
  firstBoardLoadPending = false;
  return drawerOpenOnLoad() && !initialHashHasTab();
}
function initialHashHasTab(): boolean {
  try {
    return typeof window !== 'undefined' && /[#&]tab=/.test(window.location.hash);
  } catch { return false; }
}

export const useViewerStore = create<PcbViewerState>((set, get) => ({
  session: { id: 0, contentHash: null, status: 'idle', sourceKind: 'unknown' },
  boardName: '',
  boardSha256: '',
  boardThicknessMm: null,
  exportedBy: null,
  functionMode: null,
  sampleId: null,
  loading: false,
  progressText: '',
  progressFraction: 0,
  errorText: null,
  conversion: null,
  glbBytes: null,
  rawXmlName: null,
  rawXmlText: null,
  rawOriginalXmlText: null,
  snapshotSource: null,
  stackupSanitization: null,
  autoRepairStackup: true,
  conversionDiagnostics: null,
  lastException: null,
  importTolerance: null,
  importCompatibility: null,
  importConformanceReport: null,
  importDrillPadsRewritten: 0,
  importDrillNonPlated: 0,
  lastImportError: null,
  lastImportErrorDiagnostics: null,
  lastImportFileName: null,
  warningsPanelOpen: false,

  geometryIndex: null,
  ipcStackup: null,
  ipcGeometry: null,
  layers: [],
  bomRows: [],
  externalBomColumns: [],
  externalBomFileName: null,
  nets: [],
  pins: [],

  activeTab: 'bom',
  lastTabByWorkspace: { explore: 'bom' },
  toolHistory: [],
  // Drawer closed pre-load; setBoardLoadedData auto-opens on
  // desktop (>640px) and stays closed on mobile (Batch 2B).
  sidebarOpen: false,
  xray: false,
  selection: null,
  hovered: null,
  selectedComponentId: null,
  commandPaletteOpen: false,
  workflowHomeOpen: false,
  allToolsOpen: false,
  aboutOpen: false,
  tutorialsOpen: false,
  tutorialsDocked: false,
  tutorialTarget: null,
  toastMessage: null,

  highlightedNets: [],

  annotations: [],
  pinMode: false,
  showAnnotationWidgets: true,

  measureMode: false,
  measureUnit: 'mm',
  measureSnapFilter: 'all',
  measureStartId: null,
  measureEndId: null,
  activeMeasurement: null,
  savedMeasurements: [],

  modelsShown: true,
  proceduralModelsEnabled: true,
  silkscreenLabelsVisible: false,
  kicadOnlineEnabled: true,
  kicadProxyEnabled: false,
  localModelCount: 0,
  localModelLabel: null,
  localModelSource: null,
  modelStatus: null,

  appearance: { ...DEFAULT_APPEARANCE },
  explodeFactor: 0,
  explodeAnimated: true,
  clippingPlane: null,
  appearanceOpen: false,
  sectionOpen: false,

  assemblyMode: false,
  assemblyDimNonActive: false,
  assemblyActiveGroupKey: null,
  assemblyPlaced: {},

  drcRunning: false,
  drcProgress: null,
  drcReport: null,
  drcActiveViolation: null,

  diffRunning: false,
  diffReport: null,
  diffHighlight3d: false,

  beginSession: (sourceKind) => {
    // A pending hover belongs to the previous board; never let it commit
    // onto the next session.
    hoverCoalescer.cancel();
    const nextId = get().session.id + 1;
    set({
      ...EMPTY_BOARD_SCOPED_STATE,
      session: {
        id: nextId,
        contentHash: null,
        status: 'loading',
        sourceKind,
      },
    });
    return nextId;
  },
  isSessionCurrent: (token) => get().session.id === token,
  commitBoardLoaded: (token, payload) => {
    const cur = get().session;
    if (token !== cur.id) return false;
    hoverCoalescer.cancel();
    const contentHash = asBoardKey(payload.boardSha256);
    const openHome = workflowHomeOnBoardLoad(get().workflowHomeOpen);
    set({
      ...payload,
      workflowHomeOpen: openHome,
      sidebarOpen: drawerOpenOnLoad(),
      session: {
        id: cur.id,
        contentHash,
        status: 'ready',
        sourceKind: cur.sourceKind,
      },
      loading: false,
      progressText: '',
      progressFraction: 1,
      errorText: null,
      lastImportError: null,
      lastImportErrorDiagnostics: null,
      lastImportFileName: null,
      snapshotSource: null,
      warningsPanelOpen: false,
      externalBomColumns: [],
      externalBomFileName: null,
      selection: null,
      hovered: null,
      selectedComponentId: null,
      highlightedNets: [],
      measureStartId: null,
      measureEndId: null,
      activeMeasurement: null,
      savedMeasurements: [],
      modelStatus: null,
      assemblyMode: false,
      assemblyActiveGroupKey: null,
      drcRunning: false,
      drcProgress: null,
      drcReport: null,
      drcActiveViolation: null,
      diffRunning: false,
      diffReport: null,
      diffHighlight3d: false,
      clippingPlane: null,
    });
    return true;
  },
  failBoardLoad: (token, payload) => {
    const cur = get().session;
    if (token !== cur.id) return false;
    hoverCoalescer.cancel();
    set({
      ...EMPTY_BOARD_SCOPED_STATE,
      ...payload,
      workflowHomeOpen: false,
      session: {
        id: cur.id,
        contentHash: null,
        status: 'error',
        sourceKind: cur.sourceKind,
      },
      loading: false,
      progressText: '',
      progressFraction: 0,
    });
    return true;
  },
  captureBoardSnapshot: () => {
    const s = get();
    if (s.session.status !== 'ready' || !s.boardName) return null;
    const snap: Partial<PcbViewerState> = {
      session: { ...s.session },
      boardName: s.boardName,
      boardSha256: s.boardSha256,
      boardThicknessMm: s.boardThicknessMm,
      exportedBy: s.exportedBy,
      functionMode: s.functionMode,
      sampleId: s.sampleId,
      conversion: s.conversion,
      glbBytes: s.glbBytes,
      rawXmlName: s.rawXmlName,
      rawXmlText: s.rawXmlText,
      rawOriginalXmlText: s.rawOriginalXmlText,
      snapshotSource: s.snapshotSource,
      stackupSanitization: s.stackupSanitization,
      conversionDiagnostics: s.conversionDiagnostics,
      lastException: s.lastException,
      importTolerance: s.importTolerance,
      importCompatibility: s.importCompatibility,
      importConformanceReport: s.importConformanceReport,
      importDrillPadsRewritten: s.importDrillPadsRewritten,
      importDrillNonPlated: s.importDrillNonPlated,
      geometryIndex: s.geometryIndex,
      ipcStackup: s.ipcStackup,
      ipcGeometry: s.ipcGeometry,
      layers: s.layers.slice(),
      bomRows: s.bomRows.slice(),
      externalBomColumns: s.externalBomColumns.slice(),
      externalBomFileName: s.externalBomFileName,
      nets: s.nets.slice(),
      pins: s.pins.slice(),
      annotations: s.annotations.slice(),
      assemblyPlaced: { ...s.assemblyPlaced },
      selection: s.selection,
      selectedComponentId: s.selectedComponentId,
      highlightedNets: s.highlightedNets.slice(),
      measureStartId: s.measureStartId,
      measureEndId: s.measureEndId,
      activeMeasurement: s.activeMeasurement,
      savedMeasurements: s.savedMeasurements.slice(),
      modelStatus: s.modelStatus,
      assemblyMode: s.assemblyMode,
      assemblyActiveGroupKey: s.assemblyActiveGroupKey,
      drcReport: s.drcReport,
      drcActiveViolation: s.drcActiveViolation,
      diffReport: s.diffReport,
      diffHighlight3d: s.diffHighlight3d,
      clippingPlane: s.clippingPlane ? { ...s.clippingPlane } : null,
      bomUndoSnapshot: s.bomUndoSnapshot,
      annotationUndoSnapshot: s.annotationUndoSnapshot,
    };
    return snap;
  },
  restoreBoardSnapshotAfterFailure: (token, snapshot, error, fileName, diagnostics = null) => {
    const cur = get().session;
    if (token !== cur.id) return false;
    hoverCoalescer.cancel();
    set({
      ...snapshot,
      // Keep monotonically increasing session id so any in-flight tasks from
      // the failed attempt remain invalidated.
      session: {
        ...(snapshot.session ?? cur),
        id: cur.id,
        status: 'ready',
      },
      loading: false,
      progressText: '',
      progressFraction: 0,
      errorText: null,
      lastImportError: error,
      lastImportFileName: fileName,
      lastImportErrorDiagnostics: diagnostics,
    });
    return true;
  },
  setImportTolerance: (importTolerance) => set({ importTolerance }),
  setImportConformanceReport: (importConformanceReport) => set({ importConformanceReport }),
  setLastImportError: (lastImportError, lastImportFileName = null, lastImportErrorDiagnostics = null) =>
    set({ lastImportError, lastImportFileName, lastImportErrorDiagnostics }),
  setBoardLoading: (loading, text = '', fraction = 0) =>
    set({ loading, progressText: text, progressFraction: fraction, errorText: null }),
  setBoardError: (errorText) => set({ errorText, loading: false, progressText: '', progressFraction: 0 }),
  setConversionFailure: (payload) => {
    hoverCoalescer.cancel();
    set((s) => ({
      ...EMPTY_BOARD_SCOPED_STATE,
      ...payload,
      workflowHomeOpen: false,
      session: {
        id: s.session.id,
        contentHash: null,
        status: 'error',
        sourceKind: s.session.sourceKind,
      },
      loading: false,
      progressText: '',
      progressFraction: 0,
    }));
  },
  setAutoRepairStackup: (autoRepairStackup) => set({ autoRepairStackup }),
  setConversionDiagnostics: (conversionDiagnostics) => set({ conversionDiagnostics }),
  setLastException: (lastException) => set({ lastException }),
  setWarningsPanelOpen: (warningsPanelOpen) => set((state) => (
    warningsPanelOpen
      ? {
          warningsPanelOpen,
          aboutOpen: false,
          commandPaletteOpen: false,
  workflowHomeOpen: false,
          tutorialsOpen: state.tutorialsDocked ? state.tutorialsOpen : false,
        }
      : { warningsPanelOpen }
  )),
  setBoardLoadedData: (payload) => {
    hoverCoalescer.cancel();
    const openHome = workflowHomeOnBoardLoad(get().workflowHomeOpen);
    set({
      ...payload,
      workflowHomeOpen: openHome,
      sidebarOpen: drawerOpenOnLoad(),
      loading: false,
      progressText: '',
      progressFraction: 1,
      errorText: null,
      warningsPanelOpen: false,
      externalBomColumns: [],
      externalBomFileName: null,
      selection: null,
      hovered: null,
      selectedComponentId: null,
      highlightedNets: [],
      measureStartId: null,
      measureEndId: null,
      activeMeasurement: null,
      savedMeasurements: [],
      modelStatus: null,
      assemblyMode: false,
      assemblyActiveGroupKey: null,
      drcRunning: false,
      drcReport: null,
      drcActiveViolation: null,
      diffRunning: false,
      diffReport: null,
      diffHighlight3d: false,
      clippingPlane: null,
    });
  },
  setLayers: (layers) => set({ layers }),
  setXray: (xray) => set({ xray }),
  setActiveTab: (activeTab) =>
    set((s) => ({
      activeTab,
      workflowHomeOpen: false,
      allToolsOpen: false,
      sidebarOpen: true,
      lastTabByWorkspace: rememberLastTab(s.lastTabByWorkspace, activeTab),
      toolHistory:
        s.activeTab === activeTab
          ? s.toolHistory
          : pushToolHistory(s.toolHistory, s.activeTab),
    })),
  goBackTool: () =>
    set((s) => {
      const { target, stack } = popToolHistory(s.toolHistory);
      if (!target || target === s.activeTab) {
        return { toolHistory: stack };
      }
      return {
        activeTab: target,
        workflowHomeOpen: false,
        sidebarOpen: true,
        toolHistory: stack,
        lastTabByWorkspace: rememberLastTab(s.lastTabByWorkspace, target),
      };
    }),
  clearToolHistory: () => set({ toolHistory: [] }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setSelection: (selection, resolvedCompId = null) => {
    // Selection is click-critical and stays synchronous; flush any pending
    // hover first so `hovered` reflects where the pointer actually is.
    hoverCoalescer.flush();
    set({ selection, selectedComponentId: resolvedCompId });
  },
  // Deduped + settle-coalesced: see hoverCoalesce.ts. Clearing (null) and
  // returning to the committed element take effect immediately.
  setHovered: (hovered) => {
    hoverCoalescer.offer(hovered, get().hovered);
  },
  setCommandPaletteOpen: (commandPaletteOpen) => set((state) => (
    commandPaletteOpen
      ? {
          commandPaletteOpen,
          workflowHomeOpen: false,
          allToolsOpen: false,
          aboutOpen: false,
          warningsPanelOpen: false,
          tutorialsOpen: state.tutorialsDocked ? state.tutorialsOpen : false,
        }
      : { commandPaletteOpen }
  )),
  setWorkflowHomeOpen: (workflowHomeOpen) => set((state) => (workflowHomeOpen
    ? {
        workflowHomeOpen,
        sidebarOpen: true,
        commandPaletteOpen: false,
        allToolsOpen: false,
        aboutOpen: false,
        warningsPanelOpen: false,
        tutorialsOpen: state.tutorialsDocked ? state.tutorialsOpen : false,
      }
    : { workflowHomeOpen })),
  setAllToolsOpen: (allToolsOpen) => set(() => (allToolsOpen
    ? {
        allToolsOpen,
        sidebarOpen: true,
        workflowHomeOpen: false,
        commandPaletteOpen: false,
      }
    : { allToolsOpen })),
  setAboutOpen: (aboutOpen) => set((state) => (
    aboutOpen
      ? {
          aboutOpen,
          workflowHomeOpen: false,
          commandPaletteOpen: false,
          warningsPanelOpen: false,
          tutorialsOpen: state.tutorialsDocked ? state.tutorialsOpen : false,
        }
      : { aboutOpen }
  )),
  setTutorialsOpen: (tutorialsOpen) => set(
    tutorialsOpen
      ? { tutorialsOpen, aboutOpen: false, warningsPanelOpen: false, commandPaletteOpen: false, workflowHomeOpen: false }
      : { tutorialsOpen, tutorialsDocked: false },
  ),
  setTutorialsDocked: (tutorialsDocked) => set({ tutorialsDocked }),
  openTutorialTarget: (trackId, stepIndex = 0) => set((state) => ({
    tutorialsOpen: true,
    tutorialsDocked: false,
    aboutOpen: false,
    warningsPanelOpen: false,
    commandPaletteOpen: false,
    workflowHomeOpen: false,
    tutorialTarget: {
      trackId,
      stepIndex,
      token: (state.tutorialTarget?.token ?? 0) + 1,
    },
  })),
  setToast: (toastMessage) => set({ toastMessage }),
  setBomMergeResult: (bomRows, externalBomColumns, externalBomFileName) =>
    set({ bomRows, externalBomColumns, externalBomFileName }),
  setHighlightedNets: (highlightedNets) => set({ highlightedNets }),
  setAnnotations: (annotations) => set({ annotations }),
  setPinMode: (pinMode) => set({ pinMode, ...(pinMode ? { measureMode: false } : {}) }),
  setShowAnnotationWidgets: (showAnnotationWidgets) => set({ showAnnotationWidgets }),
  setMeasureMode: (measureMode) =>
    set({
      measureMode,
      ...(measureMode ? { pinMode: false } : { measureStartId: null, measureEndId: null }),
    }),
  setMeasureUnit: (measureUnit) => set({ measureUnit }),
  setMeasureSnapFilter: (measureSnapFilter) => set({ measureSnapFilter }),
  setMeasurePoints: (measureStartId, measureEndId, activeMeasurement) =>
    set({ measureStartId, measureEndId, activeMeasurement }),
  addSavedMeasurement: (m) =>
    set((s) => ({ savedMeasurements: [m, ...s.savedMeasurements] })),
  removeSavedMeasurement: (id) =>
    set((s) => ({ savedMeasurements: s.savedMeasurements.filter((m) => m.id !== id) })),
  clearSavedMeasurements: () => set({ savedMeasurements: [], activeMeasurement: null, measureStartId: null, measureEndId: null }),
  setModelsShown: (modelsShown) => set({ modelsShown }),
  setProceduralModelsEnabled: (proceduralModelsEnabled) => set({ proceduralModelsEnabled }),
  setSilkscreenLabelsVisible: (silkscreenLabelsVisible) => set({ silkscreenLabelsVisible }),
  setKicadOnlineEnabled: (kicadOnlineEnabled) => set((s) => ({
    kicadOnlineEnabled,
    kicadProxyEnabled: kicadOnlineEnabled ? s.kicadProxyEnabled : false,
  })),
  setKicadProxyEnabled: (kicadProxyEnabled) => set((s) => ({
    kicadProxyEnabled: s.kicadOnlineEnabled && kicadProxyEnabled,
  })),
  setLocalModelSource: (localModelSource, localModelCount, localModelLabel) =>
    set({ localModelSource, localModelCount, localModelLabel }),
  setModelStatus: (modelStatus) => set({ modelStatus }),
  setAppearance: (patch) =>
    set((s) => ({ appearance: { ...s.appearance, ...patch } })),
  resetAppearance: () => set({ appearance: { ...DEFAULT_APPEARANCE }, explodeFactor: 0 }),
  setExplodeFactor: (factor) =>
    set({ explodeFactor: Math.max(0, Math.min(1, Number.isFinite(factor) ? factor : 0)) }),
  setExplodeAnimated: (explodeAnimated) => set({ explodeAnimated }),
  setClippingPlane: (clippingPlane) => set({ clippingPlane }),
  setAppearanceOpen: (appearanceOpen) =>
    set({ appearanceOpen, ...(appearanceOpen ? { sectionOpen: false } : {}) }),
  setSectionOpen: (sectionOpen) =>
    set({ sectionOpen, ...(sectionOpen ? { appearanceOpen: false } : {}) }),
  setAssemblyMode: (assemblyMode) => set({ assemblyMode }),
  setAssemblyDimNonActive: (assemblyDimNonActive) => set({ assemblyDimNonActive }),
  setAssemblyActiveGroupKey: (assemblyActiveGroupKey) => set({ assemblyActiveGroupKey }),
  setAssemblyPlaced: (assemblyPlaced) => set({ assemblyPlaced }),
  setDrcRunning: (drcRunning) => set({ drcRunning }),
  setDrcProgress: (drcProgress) => set({ drcProgress }),
  setDrcReport: (drcReport) => set({ drcReport }),
  setDrcActiveViolation: (drcActiveViolation) => set({ drcActiveViolation }),
  setDiffRunning: (diffRunning) => set({ diffRunning }),
  setDiffReport: (diffReport) => set({ diffReport }),
  setDiffHighlight3d: (diffHighlight3d) => set({ diffHighlight3d }),
  redactionEnabled: false,
  redactionClassification: 'Internal',
  setRedactionPolicy: (redactionEnabled, redactionClassification) =>
    set((s) => ({
      redactionEnabled,
      redactionClassification: redactionClassification ?? s.redactionClassification,
    })),
  bomUndoSnapshot: null,
  annotationUndoSnapshot: null,
  setBomUndoSnapshot: (bomUndoSnapshot) => set({ bomUndoSnapshot }),
  setAnnotationUndoSnapshot: (annotationUndoSnapshot) => set({ annotationUndoSnapshot }),
}));

/**
 * Settle-coalescer in front of `hovered` commits. Declared after the store
 * because its commit callback writes back into it; store actions only run
 * after module initialization, so the forward reference is safe. The commit
 * re-dedupes against the live value in case hover changed while pending.
 */
const hoverCoalescer = new HoverCoalescer<ElementInfo>((hovered) => {
  if (!isSameHover(useViewerStore.getState().hovered, hovered)) {
    useViewerStore.setState({ hovered });
  }
});
