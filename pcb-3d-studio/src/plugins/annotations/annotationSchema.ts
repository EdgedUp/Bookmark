import { isValidBoardKey, readBoardStorageJson, writeBoardStorageJson } from '../../utils/boardStorage';

export type AnnotationCategory = 'DFM' | 'DFA' | 'FA' | 'Electrical' | 'Mechanical' | 'General';
export type AnnotationSeverity = 'info' | 'warning' | 'critical';
export type AnnotationStatus = 'open' | 'resolved';

export interface ReviewAnnotation {
  id: string;
  targetId: string;
  targetLabel: string;
  title: string;
  note: string;
  category: AnnotationCategory;
  severity: AnnotationSeverity;
  status: AnnotationStatus;
  anchor: 'top' | 'center';
  createdAt: string;
  author?: string;
}

export interface AnnotationBundle {
  version: 1;
  exportedAt: string;
  boardSha256: string;
  boardName: string;
  annotations: ReviewAnnotation[];
}

const VALID_CATEGORIES = new Set<AnnotationCategory>([
  'DFM',
  'DFA',
  'FA',
  'Electrical',
  'Mechanical',
  'General',
]);
const VALID_SEVERITIES = new Set<AnnotationSeverity>(['info', 'warning', 'critical']);
const VALID_STATUSES = new Set<AnnotationStatus>(['open', 'resolved']);
const STORAGE_PREFIX = 'dla-pcb3d-annotations-v1:';

export function annotationStorageKey(boardSha256: string): string {
  return boardSha256 ? `${STORAGE_PREFIX}${boardSha256}` : '';
}

export function loadAnnotationsFromStorage(boardSha256: string): ReviewAnnotation[] {
  if (!isValidBoardKey(boardSha256)) return [];
  const parsed = readBoardStorageJson<unknown>('annotations', boardSha256, {
    legacyKey: `${STORAGE_PREFIX}${boardSha256}`,
  });
  if (!parsed) return [];
  const list = Array.isArray(parsed) ? parsed : (parsed as { annotations?: unknown }).annotations;
  return validateAnnotationsList(list).annotations;
}

export function saveAnnotationsToStorage(boardSha256: string, annotations: readonly ReviewAnnotation[]): boolean {
  if (!isValidBoardKey(boardSha256)) return false;
  return writeBoardStorageJson('annotations', boardSha256, annotations).ok;
}

export function validateAnnotationsList(rawList: unknown): {
  annotations: ReviewAnnotation[];
  rejected: number;
} {
  if (!Array.isArray(rawList)) {
    return { annotations: [], rejected: 0 };
  }
  const annotations: ReviewAnnotation[] = [];
  const seenIds = new Set<string>();
  let rejected = 0;
  for (const item of rawList) {
    if (!item || typeof item !== 'object') {
      rejected++;
      continue;
    }
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : '';
    const targetId = typeof obj.targetId === 'string' && obj.targetId.trim() ? obj.targetId.trim() : '';
    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    const note = typeof obj.note === 'string' ? obj.note : '';
    if (!id || seenIds.has(id) || !targetId || (!title && !note.trim())) {
      rejected++;
      continue;
    }
    seenIds.add(id);
    const category = VALID_CATEGORIES.has(obj.category as AnnotationCategory)
      ? (obj.category as AnnotationCategory)
      : 'General';
    const severity = VALID_SEVERITIES.has(obj.severity as AnnotationSeverity)
      ? (obj.severity as AnnotationSeverity)
      : 'info';
    const status = VALID_STATUSES.has(obj.status as AnnotationStatus)
      ? (obj.status as AnnotationStatus)
      : 'open';
    const anchor = obj.anchor === 'center' ? 'center' : 'top';
    annotations.push({
      id,
      targetId,
      targetLabel: typeof obj.targetLabel === 'string' && obj.targetLabel.trim() ? obj.targetLabel.trim() : targetId,
      title: title || note.trim().slice(0, 48),
      note,
      category,
      severity,
      status,
      anchor,
      createdAt: typeof obj.createdAt === 'string' && obj.createdAt ? obj.createdAt : new Date().toISOString(),
      ...(typeof obj.author === 'string' && obj.author.trim() ? { author: obj.author.trim() } : {}),
    });
  }
  return { annotations, rejected };
}

export function serializeAnnotationBundle(
  boardSha256: string,
  boardName: string,
  annotations: readonly ReviewAnnotation[],
): string {
  const bundle: AnnotationBundle = {
    version: 1,
    exportedAt: new Date().toISOString(),
    boardSha256,
    boardName,
    annotations: [...annotations],
  };
  return JSON.stringify(bundle, null, 2);
}

export function parseAnnotationBundleJson(jsonText: string): {
  ok: true;
  annotations: ReviewAnnotation[];
  boardSha256: string | null;
  rejected: number;
} | {
  ok: false;
  error: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    return { ok: false, error: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}` };
  }
  if (Array.isArray(parsed)) {
    const { annotations, rejected } = validateAnnotationsList(parsed);
    return { ok: true, annotations, boardSha256: null, rejected };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'JSON root must be an object or array of annotations.' };
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.version !== undefined && obj.version !== 1) {
    return { ok: false, error: `Unsupported annotation bundle version: ${String(obj.version)}` };
  }
  if (!Array.isArray(obj.annotations)) {
    return { ok: false, error: 'Missing "annotations" array in JSON bundle.' };
  }
  const { annotations, rejected } = validateAnnotationsList(obj.annotations);
  return {
    ok: true,
    annotations,
    boardSha256: typeof obj.boardSha256 === 'string' ? obj.boardSha256 : null,
    rejected,
  };
}
