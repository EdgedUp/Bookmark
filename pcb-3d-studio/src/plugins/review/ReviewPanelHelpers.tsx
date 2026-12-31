import { downloadTextFile, type DownloadTextOptions } from '../../utils/exportPipeline';
import { getDefaultLocalStorage } from '../../utils/safeStorage';
import {
  createReviewSession,
  loadReviewSession,
  type ReviewSession,
  type ReviewSeverity,
} from './review';

export function severityCls(sev: ReviewSeverity): string {
  switch (sev) {
    case 'critical': return 'bg-red-950 text-red-300 border-red-800';
    case 'major': return 'bg-orange-950 text-orange-300 border-orange-800';
    case 'minor': return 'bg-yellow-950 text-yellow-300 border-yellow-800';
    default: return 'bg-slate-800 text-slate-300 border-slate-700';
  }
}

export function statusCls(status: string): string {
  switch (status) {
    case 'closed': case 'pass': case 'approved': case 'accepted': case 'applied':
      return 'bg-emerald-950 text-emerald-300 border-emerald-800';
    case 'open': case 'fail': case 'rejected':
      return 'bg-red-950 text-red-300 border-red-800';
    case 'action': case 'conditional': case 'pending':
      return 'bg-amber-950 text-amber-300 border-amber-800';
    case 'verified': return 'bg-cyan-950 text-cyan-300 border-cyan-800';
    default: return 'bg-slate-800 text-slate-300 border-slate-700';
  }
}

export function Badge({ text, cls }: { text: string; cls: string }) {
  return (
    <span className={`inline-block rounded border px-1.5 py-px text-[10px] font-semibold ${cls}`}>
      {text}
    </span>
  );
}

export function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="h-2 flex-1 overflow-hidden rounded bg-slate-800" role="progressbar"
      aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
      <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function downloadText(content: string, filename: string, mime: string, opts?: DownloadTextOptions) {
  downloadTextFile(content, filename, mime, opts);
}

export function loadOrCreateReviewSession(
  boardName: string,
  boardKey: string,
): { session: ReviewSession; note: string | null } {
  try {
    const storage = getDefaultLocalStorage();
    const loaded = storage ? loadReviewSession(storage, boardKey) : { session: null, recovered: false, error: null, rejected: 0 };
    if (loaded.session) {
      // Keep board identity fresh if the same key now holds a renamed board.
      const session = loaded.session.metadata.boardName === boardName
        ? loaded.session
        : { ...loaded.session, metadata: { ...loaded.session.metadata, boardName } };
      return {
        session,
        note: loaded.recovered
          ? `Recovered saved review (${loaded.rejected} invalid item(s) skipped).`
          : null,
      };
    }
    return {
      session: createReviewSession({ boardName, boardKey }),
      note: loaded.error,
    };
  } catch {
    return { session: createReviewSession({ boardName, boardKey }), note: null };
  }
}
