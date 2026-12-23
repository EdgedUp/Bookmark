import { create } from 'zustand';
import type { ConvertResult } from '@boardui/converter';
import type { ElementInfo, LayerState, ModelSource, ModelStatus } from '@boardui/viewer';
import type { GeometryIndex } from '../core/geometryIndex';
import type { IpcStackupData } from '../core/ipcStackupParser';
import type { BomRow, NetSummary, PinSummary, PluginTabId } from '../core/pluginTypes';
import type { ReviewAnnotation } from '../plugins/annotations/annotationSchema';
import type { MeasureUnit, MeasurementResult } from '../plugins/measure/measureMath';

export interface ActiveNetHighlight {
  netId: string;
  netName: string;
  color: string;
}

export interface PcbViewerState {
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

  // Derived metadata
  geometryIndex: GeometryIndex | null;
  ipcStackup: IpcStackupData | null;
  layers: LayerState[];
  bomRows: BomRow[];
  externalBomColumns: string[];
  externalBomFileName: string | null;
  nets: NetSummary[];
  pins: PinSummary[];

  // Interactive UI
  activeTab: PluginTabId;
  sidebarOpen: boolean;
  xray: boolean;
  selection: ElementInfo | null;
  hovered: ElementInfo | null;
  selectedComponentId: string | null;
  commandPaletteOpen: boolean;
  aboutOpen: boolean;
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
  measureStartId: string | null;
  measureEndId: string | null;
  activeMeasurement: MeasurementResult | null;
  savedMeasurements: MeasurementResult[];

  // Runtime 3D models (air-gapped by default)
  modelsShown: boolean;
  kicadOnlineEnabled: boolean;
  localModelCount: number;
  localModelLabel: string | null;
  localModelSource: ModelSource | null;
  modelStatus: ModelStatus | null;

  // Setters / actions
  setBoardLoading: (loading: boolean, text?: string, fraction?: number) => void;
  setBoardError: (error: string | null) => void;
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
    geometryIndex: GeometryIndex | null;
    ipcStackup: IpcStackupData | null;
    layers: LayerState[];
    bomRows: BomRow[];
    nets: NetSummary[];
    pins: PinSummary[];
    annotations: ReviewAnnotation[];
  }) => void;
  setLayers: (layers: LayerState[]) => void;
  setXray: (xray: boolean) => void;
  setActiveTab: (tab: PluginTabId) => void;
  setSidebarOpen: (open: boolean) => void;
  setSelection: (info: ElementInfo | null, resolvedCompId?: string | null) => void;
  setHovered: (info: ElementInfo | null) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setAboutOpen: (open: boolean) => void;
  setToast: (msg: string | null) => void;
  setBomMergeResult: (rows: BomRow[], extraColumns: string[], fileName: string | null) => void;
  setHighlightedNets: (items: ActiveNetHighlight[]) => void;
  setAnnotations: (items: ReviewAnnotation[]) => void;
  setPinMode: (on: boolean) => void;
  setShowAnnotationWidgets: (on: boolean) => void;
  setMeasureMode: (on: boolean) => void;
  setMeasureUnit: (unit: MeasureUnit) => void;
  setMeasurePoints: (startId: string | null, endId: string | null, result: MeasurementResult | null) => void;
  addSavedMeasurement: (m: MeasurementResult) => void;
  removeSavedMeasurement: (id: string) => void;
  clearSavedMeasurements: () => void;
  setModelsShown: (on: boolean) => void;
  setKicadOnlineEnabled: (on: boolean) => void;
  setLocalModelSource: (source: ModelSource | null, count: number, label: string | null) => void;
  setModelStatus: (status: ModelStatus | null) => void;
}

export const useViewerStore = create<PcbViewerState>((set) => ({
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

  geometryIndex: null,
  ipcStackup: null,
  layers: [],
  bomRows: [],
  externalBomColumns: [],
  externalBomFileName: null,
  nets: [],
  pins: [],

  activeTab: 'bom',
  sidebarOpen: true,
  xray: false,
  selection: null,
  hovered: null,
  selectedComponentId: null,
  commandPaletteOpen: false,
  aboutOpen: false,
  toastMessage: null,

  highlightedNets: [],

  annotations: [],
  pinMode: false,
  showAnnotationWidgets: true,

  measureMode: false,
  measureUnit: 'mm',
  measureStartId: null,
  measureEndId: null,
  activeMeasurement: null,
  savedMeasurements: [],

  modelsShown: true,
  kicadOnlineEnabled: false,
  localModelCount: 0,
  localModelLabel: null,
  localModelSource: null,
  modelStatus: null,

  setBoardLoading: (loading, text = '', fraction = 0) =>
    set({ loading, progressText: text, progressFraction: fraction, errorText: null }),
  setBoardError: (errorText) => set({ errorText, loading: false, progressText: '', progressFraction: 0 }),
  setBoardLoadedData: (payload) =>
    set({
      ...payload,
      loading: false,
      progressText: '',
      progressFraction: 1,
      errorText: null,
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
    }),
  setLayers: (layers) => set({ layers }),
  setXray: (xray) => set({ xray }),
  setActiveTab: (activeTab) => set({ activeTab, sidebarOpen: true }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setSelection: (selection, resolvedCompId = null) => set({ selection, selectedComponentId: resolvedCompId }),
  setHovered: (hovered) => set({ hovered }),
  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
  setAboutOpen: (aboutOpen) => set({ aboutOpen }),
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
  setMeasurePoints: (measureStartId, measureEndId, activeMeasurement) =>
    set({ measureStartId, measureEndId, activeMeasurement }),
  addSavedMeasurement: (m) =>
    set((s) => ({ savedMeasurements: [m, ...s.savedMeasurements] })),
  removeSavedMeasurement: (id) =>
    set((s) => ({ savedMeasurements: s.savedMeasurements.filter((m) => m.id !== id) })),
  clearSavedMeasurements: () => set({ savedMeasurements: [], activeMeasurement: null, measureStartId: null, measureEndId: null }),
  setModelsShown: (modelsShown) => set({ modelsShown }),
  setKicadOnlineEnabled: (kicadOnlineEnabled) => set({ kicadOnlineEnabled }),
  setLocalModelSource: (localModelSource, localModelCount, localModelLabel) =>
    set({ localModelSource, localModelCount, localModelLabel }),
  setModelStatus: (modelStatus) => set({ modelStatus }),
}));
