export type BomColumnKey =
  | 'findNumber'
  | 'refDes'
  | 'partNumber'
  | 'description'
  | 'quantity'
  | 'manufacturer';

export type BomColumnMapping = Record<BomColumnKey, number | null>;

export interface BomRow {
  id: string;
  rowIndex: number;
  findNumber: string;
  refDesRaw: string;
  refDesList: string[];
  partNumber: string;
  description: string;
  quantity: number;
  manufacturer: string;
}

export interface BomParseResult {
  fileName: string;
  rows: BomRow[];
  rawMatrix: unknown[][];
  headerRowIndex: number;
  headers: string[];
  mapping: BomColumnMapping;
  refDesToRowId: Record<string, string>;
  findNumberToRowIds: Record<string, string[]>;
  sheetNames?: string[];
  activeSheetName?: string;
  sheetsByName?: Record<string, unknown[][]>;
}

export interface PdfBox {
  /** Normalized 0..1 coordinates relative to PDF page viewport at scale=1, rotation=0 */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Text rotation in degrees (0, 90, 180, 270) */
  rotationDeg: number;
}

export interface PdfMatch {
  id: string;
  /** Normalized token found on PDF (e.g., U1A, R104, or Find # 14) */
  token: string;
  /** Parent BOM refdes (e.g., U1 for U1A, or R104 for R104) */
  parentRefDes: string;
  /** Sub-unit suffix when multi-gate/multi-unit IC (e.g., U1A, U1-1) */
  subUnit?: string;
  /** Associated BOM row id if matched */
  bomRowId: string | null;
  /** Whether matched via RefDes or PBA Find Number balloon */
  matchType: 'refdes' | 'findNumber';
  page: number; // 1-based
  box: PdfBox;
  source: 'vector' | 'ocr';
}

export interface ExclusionZone {
  id: string;
  label: string;
  /** Normalized 0..1 box */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PdfPageMeta {
  page: number;
  width: number;
  height: number;
  hasText: boolean;
  isRaster: boolean;
}

export interface NetMatch {
  net: string;
  page: number;
  box: PdfBox;
}

export interface PdfTextRun {
  text: string;
  box: PdfBox;
}

export interface PdfIndexResult {
  docType: 'schematic' | 'pba';
  fileName: string;
  pageCount: number;
  pages: PdfPageMeta[];
  matches: PdfMatch[];
  /** Map from parentRefDes (uppercase) -> PdfMatch[] */
  byParentRefDes: Record<string, PdfMatch[]>;
  /** Map from discrete token (uppercase, e.g. U1A) -> PdfMatch[] */
  byToken: Record<string, PdfMatch[]>;
  /** Map from Find Number -> PdfMatch[] (primarily PBA balloons) */
  byFindNumber: Record<string, PdfMatch[]>;
  /** Map from Schematic Net / Power Rail label -> NetMatch[] */
  nets: Record<string, NetMatch[]>;
  /** Tokens resembling RefDes found on drawing but missing from BOM */
  orphanTokens: Array<{ token: string; page: number; box: PdfBox }>;
  /** Merged text runs per page for exact/substring PDF text search */
  rawRunsByPage?: Record<number, PdfTextRun[]>;
  rasterPages: number[];
  elapsedMs: number;
}

export type EcoStatus =
  | 'added'
  | 'removed'
  | 'pn-changed'
  | 'mfr-changed'
  | 'desc-changed'
  | 'find-changed'
  | 'dnp-changed'
  | 'unchanged';

export type EcoFieldDelta = 'partNumber' | 'manufacturer' | 'description' | 'findNumber' | 'dnp';

export interface EcoChange {
  refDes: string;
  status: EcoStatus;
  changedFields?: EcoFieldDelta[];
  oldPn?: string;
  newPn?: string;
  oldDesc?: string;
  newDesc?: string;
  oldMfr?: string;
  newMfr?: string;
  oldFind?: string;
  newFind?: string;
  oldDnp?: boolean;
  newDnp?: boolean;
  baselineRowId?: string;
  activeRowId?: string;
}

export type BomPartRollupStatus =
  | 'added'
  | 'removed'
  | 'qty-increased'
  | 'qty-decreased'
  | 'refs-moved'
  | 'unchanged';

export interface BomPartRollupDelta {
  partNumber: string;
  description: string;
  manufacturer: string;
  oldQty: number;
  newQty: number;
  qtyDelta: number;
  addedRefs: string[];
  removedRefs: string[];
  retainedRefs: string[];
  status: BomPartRollupStatus;
}

export interface BomDiffResult {
  addedCount: number;
  removedCount: number;
  pnChangedCount: number;
  mfrChangedCount: number;
  descChangedCount: number;
  findChangedCount: number;
  dnpChangedCount: number;
  unchangedCount: number;
  baselineTotalRefs: number;
  revisedTotalRefs: number;
  changesByRefDes: Record<string, EcoChange>;
  changes: EcoChange[];
  unchangedItems: EcoChange[];
  partRollups: BomPartRollupDelta[];
}

export interface FocusedOrphan {
  docType: 'schematic' | 'pba';
  token: string;
  page: number;
  box: PdfBox;
}

export type VisualDiffMode = 'off' | 'onion' | 'blink';
export type DnpMatchStatus = 'matched-dnp' | 'bom-stuff-conflict' | 'bom-only-dnp' | 'not-in-bom';

export interface DnpAuditItem {
  refDes: string;
  inSchematicDnpInput: boolean;
  inBomAsDnp: boolean;
  inBomAsPopulated: boolean;
  onSchematicPages: number[];
  onPbaPages: number[];
  bomRowId: string | null;
  partNumber: string;
  status: DnpMatchStatus;
}

export interface DnpAuditReport {
  items: DnpAuditItem[];
  allDnpRefDesSet: Set<string>;
  conflictCount: number;
  matchedCount: number;
  bomOnlyCount: number;
  notInBomCount: number;
}

export type LayoutPreset = 'tri-view' | 'side-by-side' | 'focus-schematic' | 'focus-pba';
export type PbaProbeMode = 'refdes' | 'findNumber';
export type BomStatusFilter =
  | 'all'
  | 'matched-both'
  | 'missing-schematic'
  | 'missing-pba'
  | 'dnp'
  | 'eco-changed'
  | 'qty-issues';

export interface QtyMismatchItem {
  rowId: string;
  rowIndex: number;
  findNumber: string;
  partNumber: string;
  statedQty: number;
  refDesCount: number;
  delta: number;
  refDesList: string[];
  refDesRaw: string;
  isDnp: boolean;
}

export interface DuplicateRefDesItem {
  refDes: string;
  occurrences: Array<{
    rowId: string;
    rowIndex: number;
    findNumber: string;
    partNumber: string;
    description: string;
  }>;
}

export type PbaBalloonStatus = 'missing-balloons' | 'under-count' | 'over-count' | 'multi-view';

export interface PbaBalloonMismatchItem {
  rowId: string;
  findNumber: string;
  partNumber: string;
  expectedQty: number;
  pbaBalloonCount: number;
  pbaRefMatchCount: number;
  pages: number[];
  status: PbaBalloonStatus;
  severity: 'error' | 'info';
}

export interface BomReconciliationReport {
  qtyMismatches: QtyMismatchItem[];
  duplicateRefDes: DuplicateRefDesItem[];
  pbaBalloonMismatches: PbaBalloonMismatchItem[];
  rowIssueBadges: Record<string, string[]>;
  totalIssues: number;
}

export interface HistoryEntry {
  bomRowId: string | null;
  refDes: string | null;
  subUnit: string | null;
}

export interface AuditReport {
  totalBomRows: number;
  totalDiscreteRefDes: number;
  matchedInBothCount: number;
  missingInSchematic: Array<{ rowId: string; refDes: string; partNumber: string }>;
  missingInPba: Array<{ rowId: string; refDes: string; partNumber: string }>;
  orphanInSchematic: Array<{ token: string; page: number; box: PdfBox }>;
  orphanInPba: Array<{ token: string; page: number; box: PdfBox }>;
  reconciliation: BomReconciliationReport;
}

export interface WorkspacePackageJson {
  version: 1;
  exportedAt: string;
  bom: {
    fileName: string;
    rawMatrix: unknown[][];
    headerRowIndex: number;
    mapping: BomColumnMapping;
  } | null;
  schematic: {
    fileName: string;
    pdfBase64: string;
  } | null;
  pba: {
    fileName: string;
    pdfBase64: string;
  } | null;
}
