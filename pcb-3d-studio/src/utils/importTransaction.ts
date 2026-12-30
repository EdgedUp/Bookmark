/**
 * Generic transactional import pipeline:
 *   validate (schema + optional board SHA check) → preview delta → confirm → apply (with undo snapshot).
 */

export interface ImportValidationResult<T> {
  ok: boolean;
  items: T[];
  rejected: number;
  errors: string[];
}

export interface ImportDeltaPreview<T> {
  added: T[];
  updated: T[];
  unchanged: number;
  rejected: number;
  boardShaMismatch: boolean;
  errors: string[];
}

export interface ImportTransaction<T> {
  preview: ImportDeltaPreview<T>;
  undoSnapshot: T[];
  apply(opts?: { allowMismatch?: boolean }): T[];
}

function deepCloneArray<T>(items: readonly T[]): T[] {
  try {
    if (typeof structuredClone === 'function') return structuredClone(items.slice());
  } catch {
    /* fallback below */
  }
  return JSON.parse(JSON.stringify(items)) as T[];
}

export function prepareImportTransaction<T>(params: {
  existing: readonly T[];
  incoming: unknown;
  getId: (item: T) => string;
  validate: (raw: unknown) => ImportValidationResult<T>;
  expectedBoardSha?: string | null;
  payloadBoardSha?: string | null;
  isEqual?: (a: T, b: T) => boolean;
}): ImportTransaction<T> {
  const {
    existing,
    incoming,
    getId,
    validate,
    expectedBoardSha,
    payloadBoardSha,
    isEqual = (a, b) => JSON.stringify(a) === JSON.stringify(b),
  } = params;

  const validated = validate(incoming);
  const boardShaMismatch = Boolean(
    expectedBoardSha &&
    payloadBoardSha &&
    expectedBoardSha.toLowerCase() !== payloadBoardSha.toLowerCase(),
  );

  const byId = new Map<string, T>();
  for (const item of existing) byId.set(getId(item), item);

  const added: T[] = [];
  const updated: T[] = [];
  let unchanged = 0;

  for (const item of validated.items) {
    const id = getId(item);
    const prev = byId.get(id);
    if (!prev) added.push(item);
    else if (!isEqual(prev, item)) updated.push(item);
    else unchanged += 1;
  }

  const undoSnapshot = deepCloneArray(existing);
  return {
    preview: {
      added,
      updated,
      unchanged,
      rejected: validated.rejected,
      boardShaMismatch,
      errors: validated.errors,
    },
    undoSnapshot,
    apply(opts = {}): T[] {
      if (validated.items.length === 0) {
        throw new Error(validated.errors[0] || 'Import rejected: zero valid items');
      }
      if (boardShaMismatch && !opts.allowMismatch) {
        throw new Error('Import blocked: payload board SHA does not match the active board');
      }
      const merged = new Map<string, T>(deepCloneArray(existing).map((it) => [getId(it), it]));
      for (const item of deepCloneArray(validated.items)) merged.set(getId(item), item);
      return [...merged.values()];
    },
  };
}

export interface BoardImportTransactionOutcome<TSnapshot> {
  mode: 'preserved-previous' | 'cleared-empty';
  snapshot: TSnapshot | null;
}

/**
 * Coordinates failure handling for transactional board imports:
 *   - When a prior board snapshot exists (replacement import), restores it so
 *     a failed import never destroys the user's loaded board.
 *   - When no prior board exists (initial import), leaves the app in a clean
 *     "no board" state.
 */
export function resolveBoardImportFailure<TSnapshot>(params: {
  previousSnapshot: TSnapshot | null;
  onPreservePrevious: (snapshot: TSnapshot) => void;
  onClearToNoBoard: () => void;
}): BoardImportTransactionOutcome<TSnapshot> {
  if (params.previousSnapshot !== null) {
    params.onPreservePrevious(params.previousSnapshot);
    return { mode: 'preserved-previous', snapshot: params.previousSnapshot };
  }
  params.onClearToNoBoard();
  return { mode: 'cleared-empty', snapshot: null };
}


import {
  restoreViewerSnapshot,
  type RestorableViewer,
  type SavedNetHighlight,
  type ViewerViewSnapshot,
} from './gpuRecovery';

/**
 * Reloads the previous board's GLB into the viewer and reapplies view
 * state (layers/camera/selection/appearance/highlights). Store-only
 * rollback is not enough: a failed conversion may already have replaced
 * or cleared the 3D scene. Returns false when there is no GLB to reload
 * (caller must not claim the scene was preserved).
 */
export async function restorePreviousBoardScene(params: {
  viewer: RestorableViewer & { load: (glb: ArrayBuffer) => Promise<unknown> };
  glbBytes: ArrayBuffer | null | undefined;
  viewSnapshot: ViewerViewSnapshot | null;
  reapplyHighlights?: (highlights: SavedNetHighlight[]) => void;
}): Promise<boolean> {
  if (!params.glbBytes || params.glbBytes.byteLength === 0) return false;
  await params.viewer.load(params.glbBytes.slice(0));
  if (params.viewSnapshot) {
    restoreViewerSnapshot(params.viewer, params.viewSnapshot, params.reapplyHighlights);
  }
  return true;
}
