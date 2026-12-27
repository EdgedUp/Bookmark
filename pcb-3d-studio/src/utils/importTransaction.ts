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
  apply(): T[];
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

  const undoSnapshot = existing.slice();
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
    apply(): T[] {
      const merged = new Map<string, T>(byId);
      for (const item of validated.items) merged.set(getId(item), item);
      return [...merged.values()];
    },
  };
}
