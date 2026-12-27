/**
 * Canonical BoardSession lifecycle store.
 *
 * Every board load acquires a monotonically increasing `token` (`session.id`).
 * `commitLoad(token, ...)` and `failLoad(token, ...)` strictly no-op if the
 * token does not match the active session, preventing stale async loads,
 * aborted sample fetches, or failed conversions from corrupting the live board
 * ("Franken-board").
 */
import { create } from 'zustand';

export type BoardSessionStatus = 'idle' | 'loading' | 'ready' | 'error';
export type BoardSourceKind = 'ipc2581' | 'glb' | 'sample' | 'unknown';

export interface BoardSession {
  /** Monotonic session ID used both as async token and React `key={session.id}`. */
  id: number;
  /** Canonical SHA-256 hex digest of source bytes when available. */
  contentHash: string | null;
  boardName: string;
  status: BoardSessionStatus;
  sourceKind: BoardSourceKind;
  error: string | null;
  startedAtMs: number | null;
}

export interface BoardSessionActions {
  /** Begins a new load, invalidating all prior in-flight tokens. */
  beginLoad(sourceKind: BoardSourceKind, boardName?: string): number;
  /** Commits a loaded board iff `token === session.id`. Returns true if applied. */
  commitLoad(
    token: number,
    patch: { boardName: string; contentHash: string | null; sourceKind?: BoardSourceKind },
  ): boolean;
  /** Records a failure and atomically clears board identity iff `token === session.id`. */
  failLoad(token: number, error: string): boolean;
  /** Cancels any in-flight load and resets to idle. */
  reset(): void;
  /** True iff `token` matches the currently active session ID. */
  isCurrent(token: number): boolean;
}

export type BoardSessionStoreState = {
  session: BoardSession;
} & BoardSessionActions;

function createInitialSession(id = 0): BoardSession {
  return {
    id,
    contentHash: null,
    boardName: '',
    status: 'idle',
    sourceKind: 'unknown',
    error: null,
    startedAtMs: null,
  };
}

export function createBoardSessionStore() {
  return create<BoardSessionStoreState>((set, get) => ({
    session: createInitialSession(0),

    beginLoad(sourceKind, boardName = '') {
      const nextId = get().session.id + 1;
      set({
        session: {
          id: nextId,
          contentHash: null,
          boardName,
          status: 'loading',
          sourceKind,
          error: null,
          startedAtMs: Date.now(),
        },
      });
      return nextId;
    },

    commitLoad(token, patch) {
      const cur = get().session;
      if (token !== cur.id) return false;
      set({
        session: {
          id: cur.id,
          contentHash: patch.contentHash,
          boardName: patch.boardName,
          status: 'ready',
          sourceKind: patch.sourceKind ?? cur.sourceKind,
          error: null,
          startedAtMs: cur.startedAtMs,
        },
      });
      return true;
    },

    failLoad(token, error) {
      const cur = get().session;
      if (token !== cur.id) return false;
      set({
        session: {
          id: cur.id,
          contentHash: null,
          boardName: '',
          status: 'error',
          sourceKind: cur.sourceKind,
          error,
          startedAtMs: cur.startedAtMs,
        },
      });
      return true;
    },

    reset() {
      const nextId = get().session.id + 1;
      set({ session: createInitialSession(nextId) });
    },

    isCurrent(token) {
      return get().session.id === token;
    },
  }));
}

export const useBoardSessionStore = createBoardSessionStore();
