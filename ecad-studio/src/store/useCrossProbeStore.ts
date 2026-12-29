import { create } from 'zustand';
import type {
  AuditReport,
  BomColumnMapping,
  BomDiffResult,
  BomRow,
  DnpAuditReport,
  ExclusionZone,
  FocusedOrphan,
  HistoryEntry,
  LayoutPreset,
  PbaProbeMode,
  PdfIndexResult,
  PdfMatch,
  VisualDiffMode,
} from '../types/ecad';
import { buildDemoBaselineBomRows, computeBomDiff } from '../utils/bomDiff';
import { computeBomReconciliation } from '../utils/bomReconciler';
import { parseBomFile, parseBomMatrix, parseBomText } from '../utils/bomParser';
import { buildDemoComparePdf, generateDemoPackage } from '../utils/demoGenerator';
import { computeDnpAudit } from '../utils/dnpVerifier';
import { DEFAULT_EXCLUSION_ZONES, indexPdfDocument } from '../utils/pdfIndexer';
import {
  buildWorkspaceJson,
  deleteNamedSession,
  listNamedSessions,
  loadNamedSession,
  loadSessionFromIndexedDb,
  parseWorkspaceJson,
  saveNamedSession,
  saveSessionToIndexedDb,
  type NamedSessionMeta,
  type SavedSessionPayload,
} from '../utils/persistence';

export interface CrossProbeState {
  bomFileName: string | null;
  bomRows: BomRow[];
  rawBomMatrix: unknown[][];
  bomHeaderRowIndex: number;
  bomHeaders: string[];
  bomMapping: BomColumnMapping;
  bomSheetNames: string[];
  bomActiveSheetName: string | null;
  bomSheetsByName: Record<string, unknown[][]>;
  refDesToRowId: Record<string, string>;
  findNumberToRowIds: Record<string, string[]>;

  schematicFileName: string | null;
  schematicPdfBytes: Uint8Array | null;
  schematicIndex: PdfIndexResult | null;
  schematicProgress: number | null;

  pbaFileName: string | null;
  pbaPdfBytes: Uint8Array | null;
  pbaIndex: PdfIndexResult | null;
  pbaProgress: number | null;

  pbaProbeMode: PbaProbeMode;
  excludeTitleBlock: boolean;
  customExclusionZones: { schematic: ExclusionZone[]; pba: ExclusionZone[] };
  highlightSamePart: boolean;
  colorByFamily: boolean;
  layoutPreset: LayoutPreset;

  baselineBomFileName: string | null;
  baselineBomRows: BomRow[];
  compareRevisedBomFileName: string | null;
  compareRevisedBomRows: BomRow[];
  ecoDiff: BomDiffResult | null;
  ecoOverlayEnabled: boolean;
  bomCompareModalOpen: boolean;

  selectedBomRowId: string | null;
  activeRefDes: string | null;
  activeSubUnit: string | null;
  activeSchematicMatchIndex: number;
  activePbaMatchIndex: number;
  hoveredRefDes: string | null;
  focusedOrphan: FocusedOrphan | null;
  activeNet: string | null;

  comparePdfBytes: { schematic: Uint8Array | null; pba: Uint8Array | null };
  compareFileName: { schematic: string | null; pba: string | null };
  visualDiffMode: { schematic: VisualDiffMode; pba: VisualDiffMode };

  traceMode: boolean;
  tracePath: string[];

  schematicDnpInput: string;
  dnpModalOpen: boolean;
  showDnpOverlay: boolean;

  historyStack: HistoryEntry[];
  historyCursor: number;

  auditModalOpen: boolean;
  mappingDrawerOpen: boolean;
  statusMessage: string | null;
  storageWarning: string | null;
  redactionEnabled: boolean;
  redactionClassification: string;
  exportNotice: { tone: 'info' | 'warning' | 'error'; message: string } | null;
  savedSessions: NamedSessionMeta[];
  activeSessionId: string | null;
  activeSessionName: string | null;

  loadBomFile: (file: File) => Promise<void>;
  loadBomFromText: (rawText: string, fileName?: string) => Promise<void>;
  selectBomSheet: (sheetName: string) => Promise<void>;
  updateBomMapping: (headerRowIndex: number, mapping: BomColumnMapping) => Promise<void>;
  loadPdfFile: (docType: 'schematic' | 'pba', file: File) => Promise<void>;
  loadDemoPackage: () => Promise<void>;
  selectRefDes: (
    refDes: string | null,
    opts?: { bomRowId?: string | null; subUnit?: string | null; pushHistory?: boolean }
  ) => void;
  selectBomRow: (rowId: string) => void;
  selectSubUnit: (subUnit: string | null) => void;
  setHoveredRefDes: (refDes: string | null) => void;
  stepMatch: (docType: 'schematic' | 'pba', delta: number) => void;
  goBack: () => void;
  goForward: () => void;
  setLayoutPreset: (preset: LayoutPreset) => void;
  setPbaProbeMode: (mode: PbaProbeMode) => void;
  setExcludeTitleBlock: (exclude: boolean) => Promise<void>;
  setHighlightSamePart: (enabled: boolean) => void;
  setColorByFamily: (enabled: boolean) => void;
  loadBaselineBomFile: (file: File) => Promise<void>;
  loadRevisedBomFile: (file: File) => Promise<void>;
  useActiveBomAsRevised: () => void;
  swapCompareBoms: () => void;
  loadDemoEcoDiff: () => Promise<void>;
  clearEcoDiff: () => void;
  setEcoOverlayEnabled: (enabled: boolean) => void;
  setBomCompareModalOpen: (open: boolean) => void;
  focusOrphan: (orphan: FocusedOrphan | null) => void;
  addCustomExclusionZone: (docType: 'schematic' | 'pba', zone: ExclusionZone) => Promise<void>;
  clearCustomExclusionZones: (docType: 'schematic' | 'pba') => Promise<void>;
  setActiveNet: (net: string | null) => void;
  loadComparePdf: (docType: 'schematic' | 'pba', file: File) => Promise<void>;
  loadDemoComparePdf: (docType: 'schematic' | 'pba') => Promise<void>;
  setVisualDiffMode: (docType: 'schematic' | 'pba', mode: VisualDiffMode) => void;
  clearComparePdf: (docType: 'schematic' | 'pba') => void;
  setTraceMode: (enabled: boolean) => void;
  popTraceStep: () => void;
  clearTracePath: () => void;
  setSchematicDnpInput: (raw: string) => void;
  setDnpModalOpen: (open: boolean) => void;
  setShowDnpOverlay: (show: boolean) => void;
  computeDnpAudit: () => DnpAuditReport;
  setAuditModalOpen: (open: boolean) => void;
  setMappingDrawerOpen: (open: boolean) => void;
  setStatusMessage: (msg: string | null) => void;
  setRedactionPolicy: (enabled: boolean, classification?: string) => void;
  setExportNotice: (notice: { tone: 'info' | 'warning' | 'error'; message: string } | null) => void;
  dismissStorageWarning: () => void;
  refreshSavedSessions: () => Promise<void>;
  saveCurrentAsNamedSession: (name: string) => Promise<void>;
  loadNamedProjectSession: (id: string) => Promise<void>;
  deleteNamedProjectSession: (id: string) => Promise<void>;
  mergeOcrMatches: (docType: 'schematic' | 'pba', matches: PdfMatch[]) => void;
  exportWorkspaceJson: () => string;
  importWorkspaceJson: (raw: string) => Promise<void>;
  restoreFromIndexedDb: () => Promise<void>;
  computeAuditReport: () => AuditReport;
}

const EMPTY_MAPPING: BomColumnMapping = {
  findNumber: null,
  refDes: null,
  partNumber: null,
  description: null,
  quantity: null,
  manufacturer: null,
};

export function buildAuditReport(
  bomRows: BomRow[],
  schematicIndex: PdfIndexResult | null,
  pbaIndex: PdfIndexResult | null
): AuditReport {
  const missingInSchematic: AuditReport['missingInSchematic'] = [];
  const missingInPba: AuditReport['missingInPba'] = [];
  let totalDiscreteRefDes = 0;
  let matchedInBothCount = 0;

  for (const row of bomRows) {
    for (const rd of row.refDesList) {
      totalDiscreteRefDes += 1;
      const inSch = Boolean(schematicIndex?.byParentRefDes[rd]?.length);
      const inPba =
        Boolean(pbaIndex?.byParentRefDes[rd]?.length) ||
        Boolean(row.findNumber && pbaIndex?.byFindNumber[row.findNumber.toUpperCase()]?.length);
      if (schematicIndex && !inSch) {
        missingInSchematic.push({ rowId: row.id, refDes: rd, partNumber: row.partNumber });
      }
      if (pbaIndex && !inPba) {
        missingInPba.push({ rowId: row.id, refDes: rd, partNumber: row.partNumber });
      }
      if (inSch && inPba) matchedInBothCount += 1;
    }
  }

  return {
    totalBomRows: bomRows.length,
    totalDiscreteRefDes,
    matchedInBothCount,
    missingInSchematic,
    missingInPba,
    orphanInSchematic: schematicIndex?.orphanTokens ?? [],
    orphanInPba: pbaIndex?.orphanTokens ?? [],
    reconciliation: computeBomReconciliation(bomRows, pbaIndex),
  };
}

let lastAuditCache: {
  bomRows: BomRow[];
  schematicIndex: PdfIndexResult | null;
  pbaIndex: PdfIndexResult | null;
  result: AuditReport;
} | null = null;

export function selectAuditReport(state: CrossProbeState): AuditReport {
  if (
    lastAuditCache &&
    lastAuditCache.bomRows === state.bomRows &&
    lastAuditCache.schematicIndex === state.schematicIndex &&
    lastAuditCache.pbaIndex === state.pbaIndex
  ) {
    return lastAuditCache.result;
  }
  const result = buildAuditReport(state.bomRows, state.schematicIndex, state.pbaIndex);
  lastAuditCache = {
    bomRows: state.bomRows,
    schematicIndex: state.schematicIndex,
    pbaIndex: state.pbaIndex,
    result,
  };
  return result;
}

let lastDnpCache: {
  schematicDnpInput: string;
  bomRows: BomRow[];
  schematicIndex: PdfIndexResult | null;
  pbaIndex: PdfIndexResult | null;
  result: DnpAuditReport;
} | null = null;

export function selectDnpAudit(state: CrossProbeState): DnpAuditReport {
  if (
    lastDnpCache &&
    lastDnpCache.schematicDnpInput === state.schematicDnpInput &&
    lastDnpCache.bomRows === state.bomRows &&
    lastDnpCache.schematicIndex === state.schematicIndex &&
    lastDnpCache.pbaIndex === state.pbaIndex
  ) {
    return lastDnpCache.result;
  }
  const result = computeDnpAudit(
    state.schematicDnpInput,
    state.bomRows,
    state.schematicIndex,
    state.pbaIndex
  );
  lastDnpCache = {
    schematicDnpInput: state.schematicDnpInput,
    bomRows: state.bomRows,
    schematicIndex: state.schematicIndex,
    pbaIndex: state.pbaIndex,
    result,
  };
  return result;
}

function buildSavedPayload(state: CrossProbeState): SavedSessionPayload {
  return {
    bom: state.bomFileName
      ? {
          fileName: state.bomFileName,
          rawMatrix: state.rawBomMatrix,
          headerRowIndex: state.bomHeaderRowIndex,
          mapping: state.bomMapping,
        }
      : null,
    schematic:
      state.schematicFileName && state.schematicPdfBytes
        ? { fileName: state.schematicFileName, pdfBytes: state.schematicPdfBytes }
        : null,
    pba:
      state.pbaFileName && state.pbaPdfBytes
        ? { fileName: state.pbaFileName, pdfBytes: state.pbaPdfBytes }
        : null,
  };
}

function persistCurrent(state: CrossProbeState) {
  const payload = buildSavedPayload(state);
  void saveSessionToIndexedDb(payload).then((res) => {
    if (!res.ok) {
      useCrossProbeStore.setState({
        storageWarning: res.quotaExceeded
          ? 'Browser storage quota exceeded — large PDFs/BOM could not be auto-saved locally. Export a portable .json workspace package or delete old Projects sessions.'
          : `Could not persist local IndexedDB session: ${res.error || 'unknown storage error'}`,
      });
    } else if (useCrossProbeStore.getState().storageWarning) {
      useCrossProbeStore.setState({ storageWarning: null });
    }
  });
}

async function applyParsedBomToStore(
  parsed: ReturnType<typeof parseBomMatrix>,
  set: (partial: Partial<CrossProbeState>) => void,
  get: () => CrossProbeState
) {
  const prev = get();
  const nextEcoDiff =
    prev.baselineBomRows.length > 0 && !prev.compareRevisedBomFileName
      ? computeBomDiff(prev.baselineBomRows, parsed.rows)
      : prev.ecoDiff;
  const sheetNames = parsed.sheetNames || (parsed.activeSheetName ? [parsed.activeSheetName] : []);
  const activeSheetName = parsed.activeSheetName || sheetNames[0] || null;
  const sheetsByName = parsed.sheetsByName || (activeSheetName ? { [activeSheetName]: parsed.rawMatrix } : {});
  set({
    bomFileName: parsed.fileName,
    bomRows: parsed.rows,
    rawBomMatrix: parsed.rawMatrix,
    bomHeaderRowIndex: parsed.headerRowIndex,
    bomHeaders: parsed.headers,
    bomMapping: parsed.mapping,
    bomSheetNames: sheetNames,
    bomActiveSheetName: activeSheetName,
    bomSheetsByName: sheetsByName,
    refDesToRowId: parsed.refDesToRowId,
    findNumberToRowIds: parsed.findNumberToRowIds,
    ecoDiff: nextEcoDiff,
    selectedBomRowId: null,
    activeRefDes: null,
    activeSubUnit: null,
    statusMessage: `Loaded BOM: ${parsed.rows.length} line items from ${parsed.fileName}${
      sheetNames.length > 1 && activeSheetName ? ` (sheet "${activeSheetName}")` : ''
    }`,
  });

  const st = get();
  const baseZones = st.excludeTitleBlock ? DEFAULT_EXCLUSION_ZONES : [];
  const tasks: Promise<void>[] = [];
  if (st.schematicPdfBytes && st.schematicFileName) {
    tasks.push(
      indexPdfDocument(st.schematicPdfBytes, parsed.rows, {
        docType: 'schematic',
        fileName: st.schematicFileName,
        excludeZones: [...baseZones, ...st.customExclusionZones.schematic],
        onProgress: (pct) => set({ schematicProgress: pct }),
      }).then((idx) => set({ schematicIndex: idx, schematicProgress: null }))
    );
  }
  if (st.pbaPdfBytes && st.pbaFileName) {
    tasks.push(
      indexPdfDocument(st.pbaPdfBytes, parsed.rows, {
        docType: 'pba',
        fileName: st.pbaFileName,
        excludeZones: [...baseZones, ...st.customExclusionZones.pba],
        onProgress: (pct) => set({ pbaProgress: pct }),
      }).then((idx) => set({ pbaIndex: idx, pbaProgress: null }))
    );
  }
  await Promise.all(tasks);
  persistCurrent(get());
}

export const useCrossProbeStore = create<CrossProbeState>((set, get) => ({
  bomFileName: null,
  bomRows: [],
  rawBomMatrix: [],
  bomHeaderRowIndex: 0,
  bomHeaders: [],
  bomMapping: EMPTY_MAPPING,
  bomSheetNames: [],
  bomActiveSheetName: null,
  bomSheetsByName: {},
  refDesToRowId: {},
  findNumberToRowIds: {},

  schematicFileName: null,
  schematicPdfBytes: null,
  schematicIndex: null,
  schematicProgress: null,

  pbaFileName: null,
  pbaPdfBytes: null,
  pbaIndex: null,
  pbaProgress: null,

  pbaProbeMode: 'refdes',
  excludeTitleBlock: true,
  customExclusionZones: { schematic: [], pba: [] },
  highlightSamePart: true,
  colorByFamily: false,
  layoutPreset: 'tri-view',

  baselineBomFileName: null,
  baselineBomRows: [],
  compareRevisedBomFileName: null,
  compareRevisedBomRows: [],
  ecoDiff: null,
  ecoOverlayEnabled: true,
  bomCompareModalOpen: false,

  selectedBomRowId: null,
  activeRefDes: null,
  activeSubUnit: null,
  activeSchematicMatchIndex: 0,
  activePbaMatchIndex: 0,
  hoveredRefDes: null,
  focusedOrphan: null,
  activeNet: null,

  comparePdfBytes: { schematic: null, pba: null },
  compareFileName: { schematic: null, pba: null },
  visualDiffMode: { schematic: 'off', pba: 'off' },

  traceMode: false,
  tracePath: [],

  schematicDnpInput: '',
  dnpModalOpen: false,
  showDnpOverlay: true,

  historyStack: [],
  historyCursor: -1,

  auditModalOpen: false,
  mappingDrawerOpen: false,
  statusMessage: null,
  storageWarning: null,
  ...(() => {
    try {
      const raw = typeof localStorage !== 'undefined'
        ? localStorage.getItem('ecad-cross-probe-export-policy-v1')
        : null;
      if (raw) {
        const parsed = JSON.parse(raw) as { redacted?: unknown; classification?: unknown };
        return {
          redactionEnabled: Boolean(parsed.redacted),
          redactionClassification:
            typeof parsed.classification === 'string' && parsed.classification.trim()
              ? parsed.classification.trim()
              : 'Internal',
        };
      }
    } catch {
      /* ignore unavailable/corrupt localStorage */
    }
    return { redactionEnabled: false, redactionClassification: 'Internal' };
  })(),
  exportNotice: null,
  savedSessions: [],
  activeSessionId: null,
  activeSessionName: null,

  loadBomFile: async (file) => {
    const parsed = await parseBomFile(file);
    await applyParsedBomToStore(parsed, set, get);
  },

  loadBomFromText: async (rawText, fileName = 'active-project-bom.csv') => {
    const parsed = parseBomText(rawText, fileName);
    await applyParsedBomToStore(parsed, set, get);
  },

  selectBomSheet: async (sheetName) => {
    const st = get();
    if (!st.bomFileName || !st.bomSheetsByName[sheetName]) return;
    const matrix = st.bomSheetsByName[sheetName];
    const parsed = parseBomMatrix(matrix, st.bomFileName);
    const nextEcoDiff =
      st.baselineBomRows.length > 0 && !st.compareRevisedBomFileName
        ? computeBomDiff(st.baselineBomRows, parsed.rows)
        : st.ecoDiff;
    set({
      bomRows: parsed.rows,
      rawBomMatrix: parsed.rawMatrix,
      bomHeaderRowIndex: parsed.headerRowIndex,
      bomHeaders: parsed.headers,
      bomMapping: parsed.mapping,
      bomActiveSheetName: sheetName,
      refDesToRowId: parsed.refDesToRowId,
      findNumberToRowIds: parsed.findNumberToRowIds,
      ecoDiff: nextEcoDiff,
      selectedBomRowId: null,
      activeRefDes: null,
      activeSubUnit: null,
      statusMessage: `Switched BOM sheet to "${sheetName}": ${parsed.rows.length} line items`,
    });

    const baseZones = st.excludeTitleBlock ? DEFAULT_EXCLUSION_ZONES : [];
    const tasks: Promise<void>[] = [];
    if (st.schematicPdfBytes && st.schematicFileName) {
      tasks.push(
        indexPdfDocument(st.schematicPdfBytes, parsed.rows, {
          docType: 'schematic',
          fileName: st.schematicFileName,
          excludeZones: [...baseZones, ...st.customExclusionZones.schematic],
          onProgress: (pct) => set({ schematicProgress: pct }),
        }).then((idx) => set({ schematicIndex: idx, schematicProgress: null }))
      );
    }
    if (st.pbaPdfBytes && st.pbaFileName) {
      tasks.push(
        indexPdfDocument(st.pbaPdfBytes, parsed.rows, {
          docType: 'pba',
          fileName: st.pbaFileName,
          excludeZones: [...baseZones, ...st.customExclusionZones.pba],
          onProgress: (pct) => set({ pbaProgress: pct }),
        }).then((idx) => set({ pbaIndex: idx, pbaProgress: null }))
      );
    }
    await Promise.all(tasks);
    persistCurrent(get());
  },

  updateBomMapping: async (headerRowIndex, mapping) => {
    const st = get();
    if (!st.bomFileName || !st.rawBomMatrix.length) return;
    const parsed = parseBomMatrix(st.rawBomMatrix, st.bomFileName, headerRowIndex, mapping);
    set({
      bomRows: parsed.rows,
      bomHeaderRowIndex: parsed.headerRowIndex,
      bomHeaders: parsed.headers,
      bomMapping: parsed.mapping,
      refDesToRowId: parsed.refDesToRowId,
      findNumberToRowIds: parsed.findNumberToRowIds,
      mappingDrawerOpen: false,
      statusMessage: `Updated BOM mapping: ${parsed.rows.length} items`,
    });

    const baseZones = st.excludeTitleBlock ? DEFAULT_EXCLUSION_ZONES : [];
    const tasks: Promise<void>[] = [];
    if (st.schematicPdfBytes && st.schematicFileName) {
      tasks.push(
        indexPdfDocument(st.schematicPdfBytes, parsed.rows, {
          docType: 'schematic',
          fileName: st.schematicFileName,
          excludeZones: [...baseZones, ...st.customExclusionZones.schematic],
          onProgress: (pct) => set({ schematicProgress: pct }),
        }).then((idx) => set({ schematicIndex: idx, schematicProgress: null }))
      );
    }
    if (st.pbaPdfBytes && st.pbaFileName) {
      tasks.push(
        indexPdfDocument(st.pbaPdfBytes, parsed.rows, {
          docType: 'pba',
          fileName: st.pbaFileName,
          excludeZones: [...baseZones, ...st.customExclusionZones.pba],
          onProgress: (pct) => set({ pbaProgress: pct }),
        }).then((idx) => set({ pbaIndex: idx, pbaProgress: null }))
      );
    }
    await Promise.all(tasks);
    persistCurrent(get());
  },

  loadPdfFile: async (docType, file) => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const st = get();
    const excludeZones = st.excludeTitleBlock ? DEFAULT_EXCLUSION_ZONES : [];
    if (docType === 'schematic') {
      set({ schematicFileName: file.name, schematicPdfBytes: bytes, schematicProgress: 0 });
      const idx = await indexPdfDocument(bytes, st.bomRows, {
        docType: 'schematic',
        fileName: file.name,
        excludeZones,
        onProgress: (pct) => set({ schematicProgress: pct }),
      });
      set({
        schematicIndex: idx,
        schematicProgress: null,
        statusMessage: `Indexed Schematic (${idx.pageCount} pages, ${idx.matches.length} hits in ${idx.elapsedMs}ms)`,
      });
    } else {
      set({ pbaFileName: file.name, pbaPdfBytes: bytes, pbaProgress: 0 });
      const idx = await indexPdfDocument(bytes, st.bomRows, {
        docType: 'pba',
        fileName: file.name,
        excludeZones,
        onProgress: (pct) => set({ pbaProgress: pct }),
      });
      set({
        pbaIndex: idx,
        pbaProgress: null,
        statusMessage: `Indexed PBA Drawing (${idx.pageCount} pages, ${idx.matches.length} hits in ${idx.elapsedMs}ms)`,
      });
    }
    persistCurrent(get());
  },

  loadDemoPackage: async () => {
    set({ schematicProgress: 10, pbaProgress: 10, statusMessage: 'Generating sample engineering package...' });
    const demo = await generateDemoPackage();
    const excludeZones = get().excludeTitleBlock ? DEFAULT_EXCLUSION_ZONES : [];

    const [schIdx, pbaIdx] = await Promise.all([
      indexPdfDocument(demo.schematicBytes, demo.bom.rows, {
        docType: 'schematic',
        fileName: demo.schematicFileName,
        excludeZones,
        onProgress: (pct) => set({ schematicProgress: pct }),
      }),
      indexPdfDocument(demo.pbaBytes, demo.bom.rows, {
        docType: 'pba',
        fileName: demo.pbaFileName,
        excludeZones,
        onProgress: (pct) => set({ pbaProgress: pct }),
      }),
    ]);

    set({
      bomFileName: demo.bom.fileName,
      bomRows: demo.bom.rows,
      rawBomMatrix: demo.bom.rawMatrix,
      bomHeaderRowIndex: demo.bom.headerRowIndex,
      bomHeaders: demo.bom.headers,
      bomMapping: demo.bom.mapping,
      bomSheetNames: ['Parts List'],
      bomActiveSheetName: 'Parts List',
      bomSheetsByName: { 'Parts List': demo.bom.rawMatrix },
      refDesToRowId: demo.bom.refDesToRowId,
      findNumberToRowIds: demo.bom.findNumberToRowIds,
      schematicFileName: demo.schematicFileName,
      schematicPdfBytes: demo.schematicBytes,
      schematicIndex: schIdx,
      schematicProgress: null,
      pbaFileName: demo.pbaFileName,
      pbaPdfBytes: demo.pbaBytes,
      pbaIndex: pbaIdx,
      pbaProgress: null,
      selectedBomRowId: demo.bom.rows[0]?.id ?? null,
      activeRefDes: 'U1',
      activeSubUnit: 'U1A',
      activeSchematicMatchIndex: 0,
      activePbaMatchIndex: 0,
      historyStack: [{ bomRowId: demo.bom.rows[0]?.id ?? null, refDes: 'U1', subUnit: 'U1A' }],
      historyCursor: 0,
      statusMessage: `Loaded Sample Package: ${demo.bom.rows.length} BOM rows · ${schIdx.matches.length} Schematic hits · ${pbaIdx.matches.length} PBA hits`,
    });
    persistCurrent(get());
  },

  selectRefDes: (refDes, opts) => {
    const st = get();
    const up = refDes ? refDes.toUpperCase() : null;
    const rowId = opts?.bomRowId !== undefined ? opts.bomRowId : up ? st.refDesToRowId[up] ?? null : null;
    const subUnit = opts?.subUnit ?? null;
    const pushHistory = opts?.pushHistory !== false;

    let nextStack = st.historyStack;
    let nextCursor = st.historyCursor;
    if (pushHistory && (up || rowId)) {
      const entry: HistoryEntry = { bomRowId: rowId, refDes: up, subUnit };
      const sliced = st.historyStack.slice(0, st.historyCursor + 1);
      const prev = sliced[sliced.length - 1];
      if (!prev || prev.refDes !== entry.refDes || prev.bomRowId !== entry.bomRowId || prev.subUnit !== entry.subUnit) {
        nextStack = [...sliced, entry].slice(-60);
        nextCursor = nextStack.length - 1;
      }
    }

    let nextTracePath = st.tracePath;
    if (st.traceMode && up) {
      if (st.tracePath[st.tracePath.length - 1] !== up) {
        nextTracePath = [...st.tracePath, up].slice(-40);
      }
    }

    set({
      selectedBomRowId: rowId,
      activeRefDes: up,
      activeSubUnit: subUnit,
      activeSchematicMatchIndex: 0,
      activePbaMatchIndex: 0,
      focusedOrphan: null,
      activeNet: null,
      tracePath: nextTracePath,
      historyStack: nextStack,
      historyCursor: nextCursor,
    });
  },

  selectBomRow: (rowId) => {
    const st = get();
    const row = st.bomRows.find((r) => r.id === rowId);
    if (!row) return;
    const firstRef = row.refDesList[0] ?? null;
    let subUnit: string | null = null;
    if (firstRef && st.schematicIndex) {
      const matches = st.schematicIndex.byParentRefDes[firstRef] || [];
      const firstSub = matches.find((m) => Boolean(m.subUnit));
      if (firstSub?.subUnit) subUnit = firstSub.subUnit;
    }
    st.selectRefDes(firstRef, { bomRowId: rowId, subUnit, pushHistory: true });
  },

  selectSubUnit: (subUnit) => {
    set({
      activeSubUnit: subUnit,
      activeSchematicMatchIndex: 0,
    });
  },

  setHoveredRefDes: (refDes) => set({ hoveredRefDes: refDes ? refDes.toUpperCase() : null }),

  stepMatch: (docType, delta) => {
    const st = get();
    const idxObj = docType === 'schematic' ? st.schematicIndex : st.pbaIndex;
    if (!idxObj || !st.activeRefDes) return;

    let list: PdfMatch[] = [];
    if (docType === 'pba' && st.pbaProbeMode === 'findNumber' && st.selectedBomRowId) {
      const row = st.bomRows.find((r) => r.id === st.selectedBomRowId);
      if (row?.findNumber) {
        list = idxObj.byFindNumber[row.findNumber.toUpperCase()] || [];
      }
    }
    if (!list.length) {
      if (docType === 'schematic' && st.activeSubUnit && idxObj.byToken[st.activeSubUnit]) {
        list = idxObj.byToken[st.activeSubUnit];
      } else {
        list = idxObj.byParentRefDes[st.activeRefDes] || [];
      }
    }
    if (!list.length) return;

    if (docType === 'schematic') {
      const next = (st.activeSchematicMatchIndex + delta + list.length) % list.length;
      set({ activeSchematicMatchIndex: next });
    } else {
      const next = (st.activePbaMatchIndex + delta + list.length) % list.length;
      set({ activePbaMatchIndex: next });
    }
  },

  goBack: () => {
    const st = get();
    if (st.historyCursor <= 0) return;
    const nextCursor = st.historyCursor - 1;
    const entry = st.historyStack[nextCursor];
    set({
      historyCursor: nextCursor,
      selectedBomRowId: entry.bomRowId,
      activeRefDes: entry.refDes,
      activeSubUnit: entry.subUnit,
      activeSchematicMatchIndex: 0,
      activePbaMatchIndex: 0,
    });
  },

  goForward: () => {
    const st = get();
    if (st.historyCursor >= st.historyStack.length - 1) return;
    const nextCursor = st.historyCursor + 1;
    const entry = st.historyStack[nextCursor];
    set({
      historyCursor: nextCursor,
      selectedBomRowId: entry.bomRowId,
      activeRefDes: entry.refDes,
      activeSubUnit: entry.subUnit,
      activeSchematicMatchIndex: 0,
      activePbaMatchIndex: 0,
    });
  },

  setLayoutPreset: (preset) => set({ layoutPreset: preset }),
  setPbaProbeMode: (mode) => set({ pbaProbeMode: mode, activePbaMatchIndex: 0 }),

  setExcludeTitleBlock: async (exclude) => {
    set({ excludeTitleBlock: exclude });
    const st = get();
    const baseZones = exclude ? DEFAULT_EXCLUSION_ZONES : [];
    const tasks: Promise<void>[] = [];
    if (st.schematicPdfBytes && st.schematicFileName) {
      tasks.push(
        indexPdfDocument(st.schematicPdfBytes, st.bomRows, {
          docType: 'schematic',
          fileName: st.schematicFileName,
          excludeZones: [...baseZones, ...st.customExclusionZones.schematic],
          onProgress: (pct) => set({ schematicProgress: pct }),
        }).then((idx) => set({ schematicIndex: idx, schematicProgress: null }))
      );
    }
    if (st.pbaPdfBytes && st.pbaFileName) {
      tasks.push(
        indexPdfDocument(st.pbaPdfBytes, st.bomRows, {
          docType: 'pba',
          fileName: st.pbaFileName,
          excludeZones: [...baseZones, ...st.customExclusionZones.pba],
          onProgress: (pct) => set({ pbaProgress: pct }),
        }).then((idx) => set({ pbaIndex: idx, pbaProgress: null }))
      );
    }
    await Promise.all(tasks);
  },

  setHighlightSamePart: (enabled) => set({ highlightSamePart: enabled }),
  setColorByFamily: (enabled) => set({ colorByFamily: enabled }),

  loadBaselineBomFile: async (file) => {
    const parsed = await parseBomFile(file);
    const st = get();
    const targetRows = st.compareRevisedBomFileName ? st.compareRevisedBomRows : st.bomRows;
    const targetName = st.compareRevisedBomFileName ?? st.bomFileName ?? 'Workspace BOM';
    const diff = targetRows.length > 0 ? computeBomDiff(parsed.rows, targetRows) : null;
    set({
      baselineBomFileName: parsed.fileName,
      baselineBomRows: parsed.rows,
      ecoDiff: diff,
      ecoOverlayEnabled: true,
      statusMessage: diff
        ? `BOM Compare (${parsed.fileName} → ${targetName}): +${diff.addedCount} added, -${diff.removedCount} removed, ${diff.pnChangedCount} P/N changed`
        : `Loaded Baseline BOM: ${parsed.fileName} (${parsed.rows.length} line items). Load Revised BOM to diff.`,
    });
  },

  loadRevisedBomFile: async (file) => {
    const parsed = await parseBomFile(file);
    const st = get();
    const diff = st.baselineBomRows.length > 0 ? computeBomDiff(st.baselineBomRows, parsed.rows) : null;
    set({
      compareRevisedBomFileName: parsed.fileName,
      compareRevisedBomRows: parsed.rows,
      ecoDiff: diff,
      ecoOverlayEnabled: true,
      statusMessage: diff
        ? `BOM Compare (${st.baselineBomFileName || 'Baseline'} → ${parsed.fileName}): +${diff.addedCount} added, -${diff.removedCount} removed, ${diff.pnChangedCount} P/N changed`
        : `Loaded Revised BOM: ${parsed.fileName} (${parsed.rows.length} line items). Load Baseline BOM to diff.`,
    });
  },

  useActiveBomAsRevised: () => {
    const st = get();
    const diff = st.baselineBomRows.length > 0 && st.bomRows.length > 0
      ? computeBomDiff(st.baselineBomRows, st.bomRows)
      : null;
    set({
      compareRevisedBomFileName: null,
      compareRevisedBomRows: [],
      ecoDiff: diff,
    });
  },

  swapCompareBoms: () => {
    const st = get();
    const revName = st.compareRevisedBomFileName ?? st.bomFileName;
    const revRows = st.compareRevisedBomFileName ? st.compareRevisedBomRows : st.bomRows;
    if (!st.baselineBomRows.length || !revRows.length) return;
    const nextBaseName = revName;
    const nextBaseRows = revRows;
    const nextRevName = st.baselineBomFileName;
    const nextRevRows = st.baselineBomRows;
    const diff = computeBomDiff(nextBaseRows, nextRevRows);
    set({
      baselineBomFileName: nextBaseName,
      baselineBomRows: nextBaseRows,
      compareRevisedBomFileName: nextRevName,
      compareRevisedBomRows: nextRevRows,
      ecoDiff: diff,
      statusMessage: `Swapped BOM revisions (${nextBaseName || 'Rev A'} → ${nextRevName || 'Rev B'})`,
    });
  },

  loadDemoEcoDiff: async () => {
    if (!get().bomRows.length) {
      await get().loadDemoPackage();
    }
    const activeRows = get().bomRows;
    if (!activeRows.length) return;
    const baseRows = buildDemoBaselineBomRows(activeRows);
    const diff = computeBomDiff(baseRows, activeRows);
    set({
      baselineBomFileName: 'Avionics_Telemetry_BOM_RevB.xlsx',
      baselineBomRows: baseRows,
      compareRevisedBomFileName: null,
      compareRevisedBomRows: [],
      ecoDiff: diff,
      ecoOverlayEnabled: true,
      statusMessage: `Demo ECO Diff (Rev B → Rev C): +${diff.addedCount} added, -${diff.removedCount} removed, ${diff.pnChangedCount} P/N changed`,
    });
  },

  clearEcoDiff: () =>
    set({
      baselineBomFileName: null,
      baselineBomRows: [],
      compareRevisedBomFileName: null,
      compareRevisedBomRows: [],
      ecoDiff: null,
      ecoOverlayEnabled: false,
    }),

  setEcoOverlayEnabled: (enabled) => set({ ecoOverlayEnabled: enabled }),
  setBomCompareModalOpen: (open) => set({ bomCompareModalOpen: open }),

  focusOrphan: (orphan) =>
    set({
      focusedOrphan: orphan,
      selectedBomRowId: null,
      activeRefDes: null,
      activeSubUnit: null,
      activeNet: null,
    }),

  addCustomExclusionZone: async (docType, zone) => {
    const st = get();
    const nextZones = [...st.customExclusionZones[docType], zone];
    set({
      customExclusionZones: {
        ...st.customExclusionZones,
        [docType]: nextZones,
      },
    });
    const baseZones = st.excludeTitleBlock ? DEFAULT_EXCLUSION_ZONES : [];
    const bytes = docType === 'schematic' ? st.schematicPdfBytes : st.pbaPdfBytes;
    const fileName = docType === 'schematic' ? st.schematicFileName : st.pbaFileName;
    if (!bytes || !fileName) return;
    const idx = await indexPdfDocument(bytes, st.bomRows, {
      docType,
      fileName,
      excludeZones: [...baseZones, ...nextZones],
    });
    if (docType === 'schematic') set({ schematicIndex: idx });
    else set({ pbaIndex: idx });
  },

  clearCustomExclusionZones: async (docType) => {
    const st = get();
    set({
      customExclusionZones: {
        ...st.customExclusionZones,
        [docType]: [],
      },
    });
    const baseZones = st.excludeTitleBlock ? DEFAULT_EXCLUSION_ZONES : [];
    const bytes = docType === 'schematic' ? st.schematicPdfBytes : st.pbaPdfBytes;
    const fileName = docType === 'schematic' ? st.schematicFileName : st.pbaFileName;
    if (!bytes || !fileName) return;
    const idx = await indexPdfDocument(bytes, st.bomRows, {
      docType,
      fileName,
      excludeZones: baseZones,
    });
    if (docType === 'schematic') set({ schematicIndex: idx });
    else set({ pbaIndex: idx });
  },

  setActiveNet: (net) => set({ activeNet: net ? net.toUpperCase() : null, focusedOrphan: null }),

  loadComparePdf: async (docType, file) => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const st = get();
    set({
      comparePdfBytes: { ...st.comparePdfBytes, [docType]: bytes },
      compareFileName: { ...st.compareFileName, [docType]: file.name },
      visualDiffMode: { ...st.visualDiffMode, [docType]: 'onion' },
      statusMessage: `Loaded ${docType.toUpperCase()} Rev B compare PDF: ${file.name} (Onion-Skin active)`,
    });
  },

  loadDemoComparePdf: async (docType) => {
    const bytes = await buildDemoComparePdf(docType);
    const st = get();
    set({
      comparePdfBytes: { ...st.comparePdfBytes, [docType]: bytes },
      compareFileName: { ...st.compareFileName, [docType]: `Demo_${docType}_RevB.pdf` },
      visualDiffMode: { ...st.visualDiffMode, [docType]: 'onion' },
      statusMessage: `Loaded Demo ${docType.toUpperCase()} Rev B Visual Diff overlay (Onion-Skin)`,
    });
  },

  setVisualDiffMode: (docType, mode) =>
    set((st) => ({
      visualDiffMode: { ...st.visualDiffMode, [docType]: mode },
    })),

  clearComparePdf: (docType) =>
    set((st) => ({
      comparePdfBytes: { ...st.comparePdfBytes, [docType]: null },
      compareFileName: { ...st.compareFileName, [docType]: null },
      visualDiffMode: { ...st.visualDiffMode, [docType]: 'off' },
    })),

  setTraceMode: (enabled) => set({ traceMode: enabled }),
  popTraceStep: () => set((st) => ({ tracePath: st.tracePath.slice(0, -1) })),
  clearTracePath: () => set({ tracePath: [] }),

  setSchematicDnpInput: (raw) => set({ schematicDnpInput: raw }),
  setDnpModalOpen: (open) => set({ dnpModalOpen: open }),
  setShowDnpOverlay: (show) => set({ showDnpOverlay: show }),
  computeDnpAudit: () => selectDnpAudit(get()),

  setAuditModalOpen: (open) => set({ auditModalOpen: open }),
  setMappingDrawerOpen: (open) => set({ mappingDrawerOpen: open }),
  setStatusMessage: (msg) => set({ statusMessage: msg }),
  setRedactionPolicy: (redactionEnabled, redactionClassification) =>
    set((st) => {
      const nextClassification =
        redactionClassification !== undefined && redactionClassification.trim() !== ''
          ? redactionClassification.trim()
          : st.redactionClassification;
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(
            'ecad-cross-probe-export-policy-v1',
            JSON.stringify({ redacted: redactionEnabled, classification: nextClassification }),
          );
        }
      } catch {
        /* ignore unavailable/quota localStorage */
      }
      return {
        redactionEnabled,
        redactionClassification: nextClassification,
      };
    }),
  setExportNotice: (exportNotice) => set({ exportNotice }),

  mergeOcrMatches: (docType, newMatches) => {
    const st = get();
    const target = docType === 'schematic' ? st.schematicIndex : st.pbaIndex;
    if (!target || !newMatches.length) return;
    const nextMatches = [...target.matches, ...newMatches];
    const byParentRefDes = { ...target.byParentRefDes };
    const byToken = { ...target.byToken };
    for (const m of newMatches) {
      byParentRefDes[m.parentRefDes] = [...(byParentRefDes[m.parentRefDes] || []), m];
      byToken[m.token] = [...(byToken[m.token] || []), m];
    }
    const updated: PdfIndexResult = {
      ...target,
      matches: nextMatches,
      byParentRefDes,
      byToken,
    };
    if (docType === 'schematic') set({ schematicIndex: updated });
    else set({ pbaIndex: updated });
  },

  exportWorkspaceJson: () => {
    const st = get();
    return buildWorkspaceJson({
      bom: st.bomFileName
        ? {
            fileName: st.bomFileName,
            rawMatrix: st.rawBomMatrix,
            headerRowIndex: st.bomHeaderRowIndex,
            mapping: st.bomMapping,
          }
        : null,
      schematic:
        st.schematicFileName && st.schematicPdfBytes
          ? { fileName: st.schematicFileName, pdfBytes: st.schematicPdfBytes }
          : null,
      pba:
        st.pbaFileName && st.pbaPdfBytes
          ? { fileName: st.pbaFileName, pdfBytes: st.pbaPdfBytes }
          : null,
    });
  },

  importWorkspaceJson: async (raw) => {
    const payload = parseWorkspaceJson(raw);
    const excludeZones = get().excludeTitleBlock ? DEFAULT_EXCLUSION_ZONES : [];
    const parsedBom = payload.bom
      ? parseBomMatrix(payload.bom.rawMatrix, payload.bom.fileName, payload.bom.headerRowIndex, payload.bom.mapping)
      : null;

    const [schIdx, pbaIdx] = await Promise.all([
      payload.schematic
        ? indexPdfDocument(payload.schematic.pdfBytes, parsedBom?.rows ?? [], {
            docType: 'schematic',
            fileName: payload.schematic.fileName,
            excludeZones,
          })
        : Promise.resolve(null),
      payload.pba
        ? indexPdfDocument(payload.pba.pdfBytes, parsedBom?.rows ?? [], {
            docType: 'pba',
            fileName: payload.pba.fileName,
            excludeZones,
          })
        : Promise.resolve(null),
    ]);

    set({
      bomFileName: parsedBom?.fileName ?? null,
      bomRows: parsedBom?.rows ?? [],
      rawBomMatrix: parsedBom?.rawMatrix ?? [],
      bomHeaderRowIndex: parsedBom?.headerRowIndex ?? 0,
      bomHeaders: parsedBom?.headers ?? [],
      bomMapping: parsedBom?.mapping ?? EMPTY_MAPPING,
      bomSheetNames: parsedBom ? ['Sheet 1'] : [],
      bomActiveSheetName: parsedBom ? 'Sheet 1' : null,
      bomSheetsByName: parsedBom ? { 'Sheet 1': parsedBom.rawMatrix } : {},
      refDesToRowId: parsedBom?.refDesToRowId ?? {},
      findNumberToRowIds: parsedBom?.findNumberToRowIds ?? {},
      schematicFileName: payload.schematic?.fileName ?? null,
      schematicPdfBytes: payload.schematic?.pdfBytes ?? null,
      schematicIndex: schIdx,
      pbaFileName: payload.pba?.fileName ?? null,
      pbaPdfBytes: payload.pba?.pdfBytes ?? null,
      pbaIndex: pbaIdx,
      selectedBomRowId: null,
      activeRefDes: null,
      activeSubUnit: null,
      statusMessage: 'Imported portable ECAD Cross-Probe workspace package.',
    });
    persistCurrent(get());
  },

  dismissStorageWarning: () => set({ storageWarning: null }),

  refreshSavedSessions: async () => {
    const list = await listNamedSessions();
    set({ savedSessions: list });
  },

  saveCurrentAsNamedSession: async (name) => {
    const payload = buildSavedPayload(get());
    const res = await saveNamedSession(name, payload);
    if (!res.ok) {
      set({
        storageWarning: res.quotaExceeded
          ? 'Browser storage quota exceeded — could not save named session. Export a portable .json workspace or delete old Projects sessions.'
          : `Failed to save named project session: ${res.error || 'unknown error'}`,
      });
      return;
    }
    const list = await listNamedSessions();
    set({
      savedSessions: list,
      activeSessionId: res.meta?.id ?? null,
      activeSessionName: res.meta?.name ?? name,
      storageWarning: null,
      statusMessage: `Saved project session "${res.meta?.name || name}" to IndexedDB.`,
    });
  },

  loadNamedProjectSession: async (id) => {
    const saved = await loadNamedSession(id);
    if (!saved) {
      set({ statusMessage: 'Could not load selected project session.' });
      return;
    }
    const excludeZones = get().excludeTitleBlock ? DEFAULT_EXCLUSION_ZONES : [];
    const parsedBom = saved.bom
      ? parseBomMatrix(saved.bom.rawMatrix, saved.bom.fileName, saved.bom.headerRowIndex, saved.bom.mapping)
      : null;

    const [schIdx, pbaIdx] = await Promise.all([
      saved.schematic
        ? indexPdfDocument(saved.schematic.pdfBytes, parsedBom?.rows ?? [], {
            docType: 'schematic',
            fileName: saved.schematic.fileName,
            excludeZones,
          })
        : Promise.resolve(null),
      saved.pba
        ? indexPdfDocument(saved.pba.pdfBytes, parsedBom?.rows ?? [], {
            docType: 'pba',
            fileName: saved.pba.fileName,
            excludeZones,
          })
        : Promise.resolve(null),
    ]);

    const meta = get().savedSessions.find((s) => s.id === id);
    set({
      bomFileName: parsedBom?.fileName ?? null,
      bomRows: parsedBom?.rows ?? [],
      rawBomMatrix: parsedBom?.rawMatrix ?? [],
      bomHeaderRowIndex: parsedBom?.headerRowIndex ?? 0,
      bomHeaders: parsedBom?.headers ?? [],
      bomMapping: parsedBom?.mapping ?? EMPTY_MAPPING,
      bomSheetNames: parsedBom ? ['Sheet 1'] : [],
      bomActiveSheetName: parsedBom ? 'Sheet 1' : null,
      bomSheetsByName: parsedBom ? { 'Sheet 1': parsedBom.rawMatrix } : {},
      refDesToRowId: parsedBom?.refDesToRowId ?? {},
      findNumberToRowIds: parsedBom?.findNumberToRowIds ?? {},
      schematicFileName: saved.schematic?.fileName ?? null,
      schematicPdfBytes: saved.schematic?.pdfBytes ?? null,
      schematicIndex: schIdx,
      pbaFileName: saved.pba?.fileName ?? null,
      pbaPdfBytes: saved.pba?.pdfBytes ?? null,
      pbaIndex: pbaIdx,
      selectedBomRowId: null,
      activeRefDes: null,
      activeSubUnit: null,
      activeSessionId: id,
      activeSessionName: meta?.name ?? null,
      statusMessage: `Loaded project session "${meta?.name || id}".`,
    });
    persistCurrent(get());
  },

  deleteNamedProjectSession: async (id) => {
    await deleteNamedSession(id);
    const list = await listNamedSessions();
    const st = get();
    set({
      savedSessions: list,
      activeSessionId: st.activeSessionId === id ? null : st.activeSessionId,
      activeSessionName: st.activeSessionId === id ? null : st.activeSessionName,
      statusMessage: 'Deleted named project session.',
    });
  },

  restoreFromIndexedDb: async () => {
    const [saved, sessionsList] = await Promise.all([
      loadSessionFromIndexedDb(),
      listNamedSessions(),
    ]);
    set({ savedSessions: sessionsList });
    if (!saved || (!saved.bom && !saved.schematic && !saved.pba)) return;
    const excludeZones = get().excludeTitleBlock ? DEFAULT_EXCLUSION_ZONES : [];
    const parsedBom = saved.bom
      ? parseBomMatrix(saved.bom.rawMatrix, saved.bom.fileName, saved.bom.headerRowIndex, saved.bom.mapping)
      : null;

    const [schIdx, pbaIdx] = await Promise.all([
      saved.schematic
        ? indexPdfDocument(saved.schematic.pdfBytes, parsedBom?.rows ?? [], {
            docType: 'schematic',
            fileName: saved.schematic.fileName,
            excludeZones,
          })
        : Promise.resolve(null),
      saved.pba
        ? indexPdfDocument(saved.pba.pdfBytes, parsedBom?.rows ?? [], {
            docType: 'pba',
            fileName: saved.pba.fileName,
            excludeZones,
          })
        : Promise.resolve(null),
    ]);

    set({
      bomFileName: parsedBom?.fileName ?? null,
      bomRows: parsedBom?.rows ?? [],
      rawBomMatrix: parsedBom?.rawMatrix ?? [],
      bomHeaderRowIndex: parsedBom?.headerRowIndex ?? 0,
      bomHeaders: parsedBom?.headers ?? [],
      bomMapping: parsedBom?.mapping ?? EMPTY_MAPPING,
      bomSheetNames: parsedBom ? ['Sheet 1'] : [],
      bomActiveSheetName: parsedBom ? 'Sheet 1' : null,
      bomSheetsByName: parsedBom ? { 'Sheet 1': parsedBom.rawMatrix } : {},
      refDesToRowId: parsedBom?.refDesToRowId ?? {},
      findNumberToRowIds: parsedBom?.findNumberToRowIds ?? {},
      schematicFileName: saved.schematic?.fileName ?? null,
      schematicPdfBytes: saved.schematic?.pdfBytes ?? null,
      schematicIndex: schIdx,
      pbaFileName: saved.pba?.fileName ?? null,
      pbaPdfBytes: saved.pba?.pdfBytes ?? null,
      pbaIndex: pbaIdx,
      statusMessage: 'Restored previous air-gapped session from IndexedDB.',
    });
  },

  computeAuditReport: () => selectAuditReport(get()),
}));
