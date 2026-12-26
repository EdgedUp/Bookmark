import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, ClipboardCheck, Download, FileText, GitBranch,
  Inbox, ListChecks, Lock, Plus, Search, ShieldCheck, Upload, XCircle,
} from 'lucide-react';
import {
  CHECKLIST_TEMPLATE_LIST,
  FINDING_TRANSITIONS,
  addEcoChanges,
  addFinding,
  addFindingAttachment,
  addFindingComment,
  addRedline,
  analyzeEcoImpact,
  applyChecklistTemplate,
  buildEcoCsv,
  buildFindingsCsv,
  buildHtmlReport,
  buildMarkdownReport,
  computeMetrics,
  computeReadiness,
  createReviewSession,
  decideAutoFinding,
  fingerprintFinding,
  freezeSnapshot,
  ingestAutoFindings,
  isFindingOverdue,
  loadReviewSession,
  mergeReviewSessions,
  normalizeCategory,
  normalizeSeverity,
  parseReviewPackage,
  recordApproval,
  removeEcoChange,
  reviewReportFileName,
  saveReviewSession,
  serializeReviewPackage,
  transitionFinding,
  updateChecklistItem,
  updateEcoMetadata,
  updateFinding,
  updateGateConfig,
  updateMetadata,
  updateRedlineStatus,
  verifyFrozenSnapshot,
  verifyFrozenSnapshotAsync,
  type ApprovalDecision,
  type AutoFindingInput,
  type ChecklistStatus,
  type ChecklistTemplateId,
  type EcoChangeInput,
  type EcoDisposition,
  type EvidenceRef,
  type Finding,
  type FindingStatus,
  type ReviewSession,
  type ReviewSeverity,
  type SessionDisposition,
} from './review';
import { copyToClipboard } from '../../utils/exportPipeline';

export interface ReviewSelection {
  id: string;
  label: string;
  kind?: string;
}

export interface PendingFindingDraft {
  title: string;
  description: string;
  severity: string;
  category: string;
  evidence: EvidenceRef[];
}

export interface ReviewPanelProps {
  boardName: string;
  boardKey: string;
  selection?: ReviewSelection | null;
  autoFindings?: AutoFindingInput[];
  ecoChanges?: EcoChangeInput[];
  ecoBaselineLabel?: string;
  pendingFindingDraft?: PendingFindingDraft | null;
  onConsumePendingDraft?: () => void;
  onFocusElement: (id: string) => void;
  onHighlightNet?: (netId: string, netName: string) => void;
  onOpenNet?: (netId: string, netName: string) => void;
  onToast?: (msg: string) => void;
}

type ReviewTab = 'dashboard' | 'checklist' | 'findings' | 'auto' | 'eco' | 'approvals' | 'export';

const SEVERITIES: ReviewSeverity[] = ['critical', 'major', 'minor', 'info'];
const FINDING_STATUSES: FindingStatus[] = ['open', 'action', 'verified', 'closed', 'waived'];
const CHECKLIST_STATUSES: ChecklistStatus[] = ['pending', 'pass', 'fail', 'na', 'waived'];
const CATEGORIES = [
  'electrical', 'mechanical', 'fabrication', 'assembly', 'documentation',
  'hi-rel', 'conformance', 'drc', 'models', 'connectivity', 'stackup', 'bom', 'general', 'other',
];
const PAGE_SIZE = 50;

const inputCls =
  'w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none';
const selectCls =
  'rounded border border-slate-700 bg-slate-800 px-1.5 py-1 text-[11px] text-slate-100 focus:border-cyan-500 focus:outline-none';
const btnCls =
  'inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-40';
const primaryBtnCls =
  'inline-flex items-center gap-1 rounded bg-cyan-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-cyan-500 disabled:opacity-40';
const cardCls = 'rounded border border-slate-800 bg-slate-900/80 p-2.5 space-y-2';
const labelCls = 'block text-[10px] font-semibold uppercase tracking-wide text-slate-400';

function severityCls(sev: ReviewSeverity): string {
  switch (sev) {
    case 'critical': return 'bg-red-950 text-red-300 border-red-800';
    case 'major': return 'bg-orange-950 text-orange-300 border-orange-800';
    case 'minor': return 'bg-yellow-950 text-yellow-300 border-yellow-800';
    default: return 'bg-slate-800 text-slate-300 border-slate-700';
  }
}

function statusCls(status: string): string {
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

function Badge({ text, cls }: { text: string; cls: string }) {
  return (
    <span className={`inline-block rounded border px-1.5 py-px text-[10px] font-semibold ${cls}`}>
      {text}
    </span>
  );
}

function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="h-2 flex-1 overflow-hidden rounded bg-slate-800" role="progressbar"
      aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
      <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

function downloadText(content: string, filename: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function loadOrCreate(boardName: string, boardKey: string): { session: ReviewSession; note: string | null } {
  try {
    const loaded = loadReviewSession(window.localStorage, boardKey);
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

export function ReviewPanel(props: ReviewPanelProps) {
  const {
    boardName, boardKey, selection, autoFindings, ecoChanges, ecoBaselineLabel,
    pendingFindingDraft, onConsumePendingDraft, onFocusElement,
    onHighlightNet, onOpenNet, onToast,
  } = props;
  const toast = (msg: string) => onToast?.(msg);

  const [initial] = useState(() => loadOrCreate(boardName, boardKey));
  const [session, setSession] = useState<ReviewSession>(initial.session);
  const [loadNote, setLoadNote] = useState<string | null>(initial.note);
  const [tab, setTab] = useState<ReviewTab>('dashboard');
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const boardKeyRef = useRef(boardKey);

  // Reload when the board changes; autosave on every session change.
  useEffect(() => {
    if (boardKeyRef.current === boardKey) return;
    boardKeyRef.current = boardKey;
    const next = loadOrCreate(boardName, boardKey);
    sessionRef.current = next.session;
    ingestedKeyRef.current = '';
    setSession(next.session);
    setLoadNote(next.note);
    setSelectedFindingId(null);
    setChecked([]);
  }, [boardKey, boardName]);

  useEffect(() => {
    try {
      const res = saveReviewSession(window.localStorage, session);
      if (!res.ok) setLoadNote(`Autosave failed: ${res.error}`);
    } catch {
      /* storage unavailable (e.g. blocked) — session still works in-memory */
    }
  }, [session]);

  const metrics = useMemo(() => computeMetrics(session), [session]);
  const readiness = useMemo(() => computeReadiness(session), [session]);
  const gate = metrics.gate;
  const actor = session.metadata.reviewer || 'reviewer';

  /* ---------------------------------------------------------- auto queue */
  const autoKey = useMemo(
    () => (autoFindings ?? []).map((a) => fingerprintFinding(a.title ?? '', a.evidence ?? [])).join('\n'),
    [autoFindings],
  );
  const ingestedKeyRef = useRef('');
  useEffect(() => {
    if (!autoFindings?.length || ingestedKeyRef.current === autoKey) return;
    if (sessionRef.current.boardKey !== boardKey) return;
    ingestedKeyRef.current = autoKey;
    const res = ingestAutoFindings(sessionRef.current, autoFindings);
    if (res.added > 0) {
      setSession(res.session);
      toast(`Auto-populate: ${res.added} finding(s) queued for review (${res.duplicates} duplicate(s) skipped).`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoKey, boardKey]);

  /* ------------------------------------------------------ finding form */
  const [draftTitle, setDraftTitle] = useState('');
  const [draftDesc, setDraftDesc] = useState('');
  const [draftSeverity, setDraftSeverity] = useState<ReviewSeverity>('major');
  const [draftCategory, setDraftCategory] = useState('general');
  const [draftAssignee, setDraftAssignee] = useState('');
  const [draftDue, setDraftDue] = useState('');
  const [draftEvidence, setDraftEvidence] = useState<EvidenceRef[]>([]);
  const [draftSource, setDraftSource] = useState<'manual' | 'selection'>('manual');

  const consumedDraftRef = useRef<PendingFindingDraft | null>(null);
  useEffect(() => {
    if (!pendingFindingDraft || consumedDraftRef.current === pendingFindingDraft) return;
    consumedDraftRef.current = pendingFindingDraft;
    setDraftTitle(pendingFindingDraft.title);
    setDraftDesc(pendingFindingDraft.description);
    setDraftSeverity(normalizeSeverity(pendingFindingDraft.severity));
    setDraftCategory(normalizeCategory(pendingFindingDraft.category));
    setDraftEvidence(pendingFindingDraft.evidence ?? []);
    setDraftSource('manual');
    setTab('findings');
    onConsumePendingDraft?.();
    toast('Finding draft loaded — review and create it.');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingFindingDraft]);

  const selectionEvidence = (): EvidenceRef | null => {
    if (!selection) return null;
    const kind = selection.kind === 'net' ? 'net'
      : selection.kind === 'layer' ? 'layer'
        : selection.kind === 'pin' ? 'pin' : 'component';
    return { kind, id: selection.id, label: selection.label || selection.id };
  };

  const createFromSelection = () => {
    const ev = selectionEvidence();
    if (!ev) { toast('Select a component, net, pin, or layer first.'); return; }
    setDraftEvidence([ev]);
    setDraftSource('selection');
    if (!draftTitle.trim()) setDraftTitle(`Review ${ev.label}`);
    setTab('findings');
  };

  const submitFinding = (allowDuplicate = false) => {
    const res = addFinding(session, {
      title: draftTitle, description: draftDesc, severity: draftSeverity,
      category: draftCategory, assignee: draftAssignee, due: draftDue,
      evidence: draftEvidence, source: draftSource, createdBy: actor,
    }, { actor, allowDuplicate });
    if (!res.finding) {
      toast(res.error ?? 'Could not create finding.');
      if (res.duplicateOf && !allowDuplicate) {
        setDuplicatePrompt(res.duplicateOf.rid);
      }
      return;
    }
    setSession(res.session);
    setDuplicatePrompt(null);
    setDraftTitle(''); setDraftDesc(''); setDraftEvidence([]); setDraftSource('manual');
    setSelectedFindingId(res.finding.id);
    toast(`Created ${res.finding.rid}: ${res.finding.title}`);
  };
  const [duplicatePrompt, setDuplicatePrompt] = useState<string | null>(null);

  /* --------------------------------------------------------- findings UI */
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [filterSeverity, setFilterSeverity] = useState<string>('ALL');
  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [filterAssignee, setFilterAssignee] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [checked, setChecked] = useState<string[]>([]);
  const [bulkAssignee, setBulkAssignee] = useState('');
  const [bulkWaiverReason, setBulkWaiverReason] = useState('');
  const [selectedFindingId, setSelectedFindingId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');
  const [attachName, setAttachName] = useState('');
  const [transitionNote, setTransitionNote] = useState('');

  const filteredFindings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return session.findings.filter((f) => {
      if (filterStatus !== 'ALL' && f.status !== filterStatus) return false;
      if (filterSeverity !== 'ALL' && f.severity !== filterSeverity) return false;
      if (filterCategory !== 'ALL' && f.category !== filterCategory) return false;
      if (filterAssignee.trim() && !f.assignee.toLowerCase().includes(filterAssignee.trim().toLowerCase())) return false;
      if (q && !`${f.rid} ${f.title} ${f.description} ${f.assignee} ${f.evidence.map((e) => e.label).join(' ')}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [session.findings, search, filterStatus, filterSeverity, filterCategory, filterAssignee]);

  const selectedFinding: Finding | null =
    session.findings.find((f) => f.id === selectedFindingId) ?? null;

  const bulkTransition = (to: FindingStatus) => {
    let reason = (bulkWaiverReason || transitionNote).trim();
    if (to === 'waived' && !reason && typeof window !== 'undefined' && typeof window.prompt === 'function') {
      reason = (window.prompt('Waiver reason for selected findings:') ?? '').trim();
    }
    let next = session;
    let ok = 0; let failed = 0;
    for (const id of checked) {
      const res = transitionFinding(next, id, to, {
        actor,
        waiverReason: to === 'waived' ? reason : undefined,
        note: (reason || transitionNote) || undefined,
      });
      if (res.ok) { next = res.session; ok += 1; } else failed += 1;
    }
    setSession(next);
    toast(`Bulk ${to}: ${ok} updated${failed ? `, ${failed} rejected (invalid transition or missing waiver reason)` : ''}.`);
  };

  const bulkAssign = () => {
    if (!bulkAssignee.trim() || !checked.length) return;
    let next = session;
    for (const id of checked) next = updateFinding(next, id, { assignee: bulkAssignee.trim() }, { actor });
    setSession(next);
    toast(`Assigned ${checked.length} finding(s) to ${bulkAssignee.trim()}.`);
  };

  const handleEvidenceClick = (ev: EvidenceRef) => {
    if (ev.kind === 'net') {
      if (onOpenNet) onOpenNet(ev.id, ev.label);
      else if (onHighlightNet) onHighlightNet(ev.id, ev.label);
      else onFocusElement(ev.id);
    } else if (ev.kind === 'finding') {
      const target = session.findings.find((f) => f.id === ev.id || f.rid === ev.id);
      if (target) { setSelectedFindingId(target.id); setTab('findings'); }
    } else {
      onFocusElement(ev.id);
    }
  };

  const evidenceButtons = (evidence: EvidenceRef[]) => (
    <span className="inline-flex flex-wrap gap-1">
      {evidence.map((ev) => (
        <button key={`${ev.kind}:${ev.id}`} type="button" data-testid="review-evidence"
          className="rounded border border-cyan-900 bg-cyan-950/60 px-1.5 py-px text-[10px] text-cyan-300 hover:bg-cyan-900"
          title={`Cross-probe ${ev.kind} ${ev.id}`}
          onClick={() => handleEvidenceClick(ev)}>
          {ev.kind}:{ev.label}
        </button>
      ))}
    </span>
  );

  /* -------------------------------------------------------------- auto UI */
  const [dismissReasons, setDismissReasons] = useState<Record<string, string>>({});
  const pendingAuto = session.autoQueue.filter((q) => q.status === 'pending');
  const decidedAuto = session.autoQueue.filter((q) => q.status !== 'pending');

  /* --------------------------------------------------------------- ECO UI */
  const [redlineTarget, setRedlineTarget] = useState('');
  const [redlineText, setRedlineText] = useState('');
  const ecoImpact = useMemo(() => analyzeEcoImpact(session.eco.changes), [session.eco.changes]);

  const importEcoChanges = () => {
    if (!ecoChanges?.length) { toast('No diff changes supplied by the coordinator yet.'); return; }
    const res = addEcoChanges(session, ecoChanges, { actor, baselineLabel: ecoBaselineLabel });
    setSession(res.session);
    toast(`ECO import: ${res.added} change(s) added, ${res.duplicates} duplicate(s), ${res.invalid} invalid.`);
  };

  /* ---------------------------------------------------------- approvals UI */
  const [approvalRole, setApprovalRole] = useState('');
  const [approvalName, setApprovalName] = useState('');
  const [approvalDecision, setApprovalDecision] = useState<ApprovalDecision>('approved');
  const [approvalComment, setApprovalComment] = useState('');
  const [approvalConditions, setApprovalConditions] = useState('');

  /* ------------------------------------------------------------- export UI */
  const [redact, setRedact] = useState(false);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [mergeReport, setMergeReport] = useState<string[]>([]);
  const importRef = useRef<HTMLInputElement>(null);

  const exportFile = (kind: 'markdown' | 'html' | 'json' | 'findings-csv' | 'eco-csv') => {
    const name = reviewReportFileName(session, kind);
    if (kind === 'markdown') downloadText(buildMarkdownReport(session, { redact }), name, 'text/markdown;charset=utf-8');
    else if (kind === 'html') downloadText(buildHtmlReport(session, { redact }), name, 'text/html;charset=utf-8');
    else if (kind === 'json') downloadText(serializeReviewPackage(session, { redact }), name, 'application/json');
    else if (kind === 'findings-csv') downloadText(buildFindingsCsv(session, { redact }), name, 'text/csv;charset=utf-8');
    else downloadText(buildEcoCsv(session, { redact }), name, 'text/csv;charset=utf-8');
    toast(`Exported ${name}${redact ? ' (redacted)' : ''}.`);
  };

  const handleImport = async (file: File) => {
    const capturedBoardKey = boardKeyRef.current;
    let text: string;
    try {
      text = await file.text();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast(`Import failed: could not read file (${msg})`);
      setMergeReport([`Import failed: could not read file (${msg})`]);
      return;
    }
    if (boardKeyRef.current !== capturedBoardKey) return;
    const parsed = parseReviewPackage(text);
    if (!parsed.ok) { toast(`Import failed: ${parsed.error}`); setMergeReport([`Import failed: ${parsed.error}`]); return; }
    if (importMode === 'replace') {
      const nextSession = { ...parsed.session, boardKey: capturedBoardKey };
      sessionRef.current = nextSession;
      setSession(nextSession);
      setSelectedFindingId(null);
      setChecked([]);
      setMergeReport([
        `Replaced session with imported package (${parsed.session.findings.length} findings, ${parsed.rejected} invalid item(s) skipped${parsed.redacted ? ', package was redacted' : ''}).`,
      ]);
      toast('Review package imported (replace).');
      return;
    }
    const merged = mergeReviewSessions(sessionRef.current, parsed.session, { actor });
    setSession(merged.session);
    setMergeReport([
      `Merged: ${merged.added} added, ${merged.updated} updated, ${merged.unchanged} unchanged, ${merged.conflicts.length} conflict(s), ${parsed.rejected} invalid item(s) skipped.`,
      ...merged.conflicts.map((c) => `${c.kind} ${c.label}: kept ${c.kept} — ${c.reason}`),
    ]);
    toast(`Merged review package: +${merged.added}, ${merged.conflicts.length} conflict(s).`);
  };

  const recentActivity = useMemo(() => {
    const seen = new Set(session.activity.map((a) => `${a.at}|${a.action}|${a.detail}`));
    const fromFindings = session.findings.flatMap((f) =>
      f.audit
        .map((a) => {
          const detail = a.detail.startsWith(f.rid) ? a.detail : `${f.rid} ${a.detail}`;
          return { ...a, detail };
        })
        .filter((a) => {
          const key = `${a.at}|${a.action}|${a.detail}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        }));
    return [...session.activity, ...fromFindings]
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
      .slice(0, 12);
  }, [session]);

  const [frozenVerifyNote, setFrozenVerifyNote] = useState<string | null>(null);
  useEffect(() => {
    if (!session.frozen) { setFrozenVerifyNote(null); return; }
    const sync = verifyFrozenSnapshot(session);
    setFrozenVerifyNote(sync.note);
    if (sync.matches !== null) return;
    let cancelled = false;
    const capturedKey = session.boardKey;
    void verifyFrozenSnapshotAsync(session).then((asyncRes) => {
      if (!cancelled && boardKeyRef.current === capturedKey) setFrozenVerifyNote(asyncRes.note);
    });
    return () => { cancelled = true; };
  }, [session]);

  const tabs: Array<{ id: ReviewTab; label: string; badge?: number }> = [
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'checklist', label: 'Checklist', badge: metrics.checklist.pending || undefined },
    { id: 'findings', label: 'Findings', badge: metrics.openCount || undefined },
    { id: 'auto', label: 'Auto Queue', badge: metrics.autoPending || undefined },
    { id: 'eco', label: 'ECO', badge: session.eco.changes.length || undefined },
    { id: 'approvals', label: 'Approvals' },
    { id: 'export', label: 'Export' },
  ];

  return (
    <div id="review-panel" data-testid="review-panel" className="flex h-full flex-col gap-2.5 overflow-y-auto p-3 text-xs text-slate-200">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
          <ClipboardCheck className="h-4 w-4 text-cyan-400" /> Design Review &amp; ECO
        </h2>
        <span className="font-mono text-[10px] text-slate-400" title={boardKey}>
          {boardName}{session.metadata.revision ? ` Rev ${session.metadata.revision}` : ''}
        </span>
      </div>
      {loadNote && (
        <div className="rounded border border-amber-800 bg-amber-950/60 px-2 py-1 text-[11px] text-amber-300" role="status">
          {loadNote}
        </div>
      )}

      <div className="flex flex-wrap gap-1" role="tablist" aria-label="Review sections">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id}
            id={`review-tab-${t.id}`} data-testid={`review-tab-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`rounded border px-2 py-1 text-[11px] font-medium ${
              tab === t.id
                ? 'border-cyan-500 bg-cyan-950/60 text-cyan-200'
                : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>
            {t.label}
            {t.badge ? <span className="ml-1 rounded bg-slate-700 px-1 text-[10px]">{t.badge}</span> : null}
          </button>
        ))}
      </div>

      {tab === 'dashboard' && (
        <section id="review-dashboard" data-testid="review-dashboard" className="space-y-2.5" aria-label="Review dashboard">
          <div className={cardCls}>
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-100">Readiness</span>
              <span data-testid="review-readiness-score" className="text-lg font-bold text-cyan-300">
                {readiness.score}/100
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Bar value={readiness.score} max={100}
                color={readiness.score >= 90 ? 'bg-emerald-500' : readiness.score >= 75 ? 'bg-cyan-500' : readiness.score >= 45 ? 'bg-amber-500' : 'bg-red-500'} />
              <Badge text={readiness.grade} cls={statusCls(readiness.grade === 'ready' ? 'approved' : readiness.grade === 'not-ready' ? 'rejected' : 'pending')} />
            </div>
            <ul className="list-inside list-disc text-[11px] text-slate-400">
              {readiness.factors.map((f) => <li key={f}>{f}</li>)}
            </ul>
            <div className={`rounded border px-2 py-1.5 text-[11px] ${gate.ready ? 'border-emerald-800 bg-emerald-950/50 text-emerald-200' : 'border-red-800 bg-red-950/50 text-red-200'}`}
              data-testid="review-gate-status" role="status">
              {gate.ready
                ? <span className="inline-flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" /> Approval gate READY</span>
                : <span className="inline-flex items-center gap-1"><XCircle className="h-3.5 w-3.5" /> Approval gate BLOCKED</span>}
              {gate.blockers.map((b) => <div key={b}>• {b}</div>)}
              {gate.warnings.map((w) => <div key={w} className="text-amber-300">⚠ {w}</div>)}
            </div>
          </div>

          <div className={cardCls}>
            <span className="font-semibold text-slate-100">Findings by severity / status</span>
            {SEVERITIES.map((sev) => (
              <div key={sev} className="flex items-center gap-2">
                <span className="w-16"><Badge text={sev} cls={severityCls(sev)} /></span>
                <Bar value={metrics.bySeverity[sev]} max={Math.max(1, metrics.findingsTotal)}
                  color={sev === 'critical' ? 'bg-red-500' : sev === 'major' ? 'bg-orange-500' : sev === 'minor' ? 'bg-yellow-500' : 'bg-slate-500'} />
                <span className="w-8 text-right font-mono">{metrics.bySeverity[sev]}</span>
              </div>
            ))}
            <div className="flex flex-wrap gap-1 pt-1">
              {FINDING_STATUSES.map((st) => (
                <span key={st} className="inline-flex items-center gap-1">
                  <Badge text={st} cls={statusCls(st)} />
                  <span className="font-mono text-[11px]">{metrics.byStatus[st]}</span>
                </span>
              ))}
              {metrics.overdueCount > 0 && (
                <span className="inline-flex items-center gap-1 text-red-300">
                  <AlertTriangle className="h-3.5 w-3.5" /> {metrics.overdueCount} overdue
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 pt-1">
              <span className="w-16 text-[11px] text-slate-400">Checklist</span>
              <Bar value={metrics.checklist.done} max={Math.max(1, metrics.checklist.total)} color="bg-cyan-500" />
              <span className="font-mono text-[11px]">{metrics.checklist.done}/{metrics.checklist.total} ({metrics.checklist.percent}%)</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-16 text-[11px] text-slate-400">ECO risk</span>
              <Bar value={ecoImpact.riskScore} max={100} color="bg-purple-500" />
              <span className="font-mono text-[11px]">{ecoImpact.riskScore}/100 {ecoImpact.riskLevel}</span>
            </div>
          </div>

          <div id="reviewQuickActions" className={cardCls}>
            <span className="font-semibold text-slate-100">Quick actions</span>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className={btnCls} onClick={() => setTab('checklist')}>
                <ListChecks className="h-3 w-3" /> Checklist
              </button>
              <button type="button" className={btnCls} onClick={() => setTab('findings')}>
                <Plus className="h-3 w-3" /> New Finding
              </button>
              <button type="button" className={btnCls} onClick={() => setTab('auto')}>
                <Inbox className="h-3 w-3" /> Auto-Queue ({pendingAuto.length})
              </button>
              <button type="button" className={btnCls} onClick={() => setTab('approvals')}>
                <ShieldCheck className="h-3 w-3" /> Approvals
              </button>
              <button type="button" className={btnCls} onClick={() => setTab('export')}>
                <Download className="h-3 w-3" /> Export
              </button>
            </div>
          </div>

          <div className={cardCls}>
            <span className="font-semibold text-slate-100">Session metadata</span>
            <div className="grid grid-cols-2 gap-2">
              <label><span className={labelCls}>Revision</span>
                <input id="review-revision" data-testid="review-revision" className={inputCls}
                  defaultValue={session.metadata.revision} key={`rev-${session.id}`}
                  onBlur={(e) => setSession(updateMetadata(session, { revision: e.target.value }, actor))} />
              </label>
              <label><span className={labelCls}>Reviewer</span>
                <input id="review-reviewer" data-testid="review-reviewer" className={inputCls}
                  defaultValue={session.metadata.reviewer} key={`reviewer-${session.id}`}
                  placeholder="Your name"
                  onBlur={(e) => setSession(updateMetadata(session, { reviewer: e.target.value }, e.target.value || actor))} />
              </label>
              <label><span className={labelCls}>Date</span>
                <input id="review-date" type="date" className={inputCls}
                  defaultValue={session.metadata.date.slice(0, 10)} key={`date-${session.id}`}
                  onBlur={(e) => setSession(updateMetadata(session, { date: e.target.value }, actor))} />
              </label>
              <label><span className={labelCls}>Disposition</span>
                <select id="review-disposition" data-testid="review-disposition" className={`${selectCls} w-full`}
                  value={session.metadata.disposition}
                  onChange={(e) => setSession(updateMetadata(session, { disposition: e.target.value as SessionDisposition }, actor))}>
                  {(['pending', 'approved', 'approved-with-actions', 'rejected', 'waived'] as SessionDisposition[])
                    .map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </label>
            </div>
            <label><span className={labelCls}>Purpose</span>
              <textarea id="review-purpose" rows={2} className={`${inputCls} resize-none`}
                defaultValue={session.metadata.purpose} key={`purpose-${session.id}`}
                placeholder="e.g. CDR for Rev B spin, fabrication release gate…"
                onBlur={(e) => setSession(updateMetadata(session, { purpose: e.target.value }, actor))} />
            </label>
            <p className="text-[10px] text-slate-500">
              Autosaves to this browser per board. Use Export for the formal package.
            </p>
          </div>

          <div className={cardCls}>
            <span className="font-semibold text-slate-100">Recent activity</span>
            {recentActivity.length === 0
              ? <p className="text-slate-400">No activity yet.</p>
              : (
                <ul className="space-y-1 text-[11px] text-slate-300">
                  {recentActivity.map((a) => (
                    <li key={a.id}>
                      <span className="font-mono text-slate-500">{a.at.slice(0, 16).replace('T', ' ')}</span>{' '}
                      <strong>{a.actor}</strong> {a.action}: {a.detail}
                    </li>
                  ))}
                </ul>
              )}
          </div>
        </section>
      )}

      {tab === 'checklist' && (
        <section id="review-checklist" data-testid="review-checklist" className="space-y-2.5" aria-label="Review checklist">
          <div className={cardCls}>
            <span className="font-semibold text-slate-100">Checklist templates</span>
            <div className="flex flex-wrap gap-1">
              {CHECKLIST_TEMPLATE_LIST.map((tpl) => {
                const active = session.templateIds.includes(tpl.id);
                return (
                  <button key={tpl.id} type="button" data-testid={`review-template-${tpl.id}`}
                    title={tpl.description} aria-pressed={active}
                    className={`rounded border px-2 py-1 text-[11px] font-medium ${active
                      ? 'border-cyan-500 bg-cyan-950/60 text-cyan-200'
                      : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
                    onClick={() => {
                      setSession(applyChecklistTemplate(session, tpl.id as ChecklistTemplateId, actor));
                      toast(active ? `${tpl.label} already applied.` : `Added ${tpl.label} checklist (${tpl.items.length} items).`);
                    }}>
                    {tpl.label}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2">
              <Bar value={metrics.checklist.done} max={Math.max(1, metrics.checklist.total)} color="bg-cyan-500" />
              <span className="font-mono text-[11px]">
                {metrics.checklist.done}/{metrics.checklist.total} · {metrics.checklist.pass} pass · {metrics.checklist.fail} fail · {metrics.checklist.na} n/a · {metrics.checklist.waived} waived
              </span>
            </div>
          </div>
          {session.checklist.length === 0 && (
            <p className="rounded border border-slate-800 bg-slate-900/80 p-3 text-slate-400">
              No checklist items yet — pick a template above.
            </p>
          )}
          {session.checklist.map((item) => (
            <div key={item.id} data-testid="review-checklist-item" className={cardCls}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[10px] uppercase tracking-wide text-slate-500">
                    {CHECKLIST_TEMPLATE_LIST.find((t) => t.id === item.templateId)?.label ?? item.templateId} · {item.section}
                  </div>
                  <div className="text-slate-100">{item.text}</div>
                  {item.guidance && <div className="text-[11px] text-slate-400">{item.guidance}</div>}
                </div>
                <Badge text={item.severity} cls={severityCls(item.severity)} />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <select aria-label={`Status for: ${item.text}`} data-testid="review-checklist-status"
                  className={selectCls} value={item.status}
                  onChange={(e) => setSession(updateChecklistItem(session, item.id, { status: e.target.value as ChecklistStatus }, actor))}>
                  {CHECKLIST_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                </select>
                <input aria-label="Checklist owner" placeholder="Owner" className={`${inputCls} w-24`}
                  defaultValue={item.owner} key={`owner-${item.id}-${item.owner}`}
                  onBlur={(e) => { if (e.target.value !== item.owner) setSession(updateChecklistItem(session, item.id, { owner: e.target.value }, actor)); }} />
                <input aria-label="Checklist due date" type="date" className={`${inputCls} w-32`}
                  defaultValue={item.due.slice(0, 10)} key={`due-${item.id}-${item.due}`}
                  onBlur={(e) => { if (e.target.value !== item.due) setSession(updateChecklistItem(session, item.id, { due: e.target.value }, actor)); }} />
                <button type="button" className={btnCls} disabled={!selection}
                  title="Attach current selection as evidence"
                  onClick={() => {
                    const ev = selectionEvidence();
                    if (ev) setSession(updateChecklistItem(session, item.id, { evidence: [...item.evidence, ev] }, actor));
                  }}>
                  <Plus className="h-3 w-3" /> Evidence
                </button>
                {evidenceButtons(item.evidence)}
              </div>
              <input aria-label="Checklist comment" placeholder="Comment / evidence note…"
                className={inputCls} defaultValue={item.comment} key={`comment-${item.id}-${item.updatedAt}`}
                onBlur={(e) => { if (e.target.value !== item.comment) setSession(updateChecklistItem(session, item.id, { comment: e.target.value }, actor)); }} />
            </div>
          ))}
        </section>
      )}

      {tab === 'findings' && (
        <section id="review-findings" data-testid="review-findings" className="space-y-2.5" aria-label="Findings">
          <div className={cardCls}>
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-100">New finding (RID)</span>
              <button type="button" id="review-create-from-selection" data-testid="review-create-from-selection"
                className={btnCls} disabled={!selection} onClick={createFromSelection}>
                <Plus className="h-3.5 w-3.5" /> From selection{selection ? `: ${selection.label}` : ''}
              </button>
            </div>
            <input id="review-finding-title" data-testid="review-finding-title" className={inputCls}
              value={draftTitle} onChange={(e) => setDraftTitle(e.target.value)}
              placeholder="Finding title (e.g. Creepage too small near J1)" />
            <textarea id="review-finding-description" rows={2} className={`${inputCls} resize-none`}
              value={draftDesc} onChange={(e) => setDraftDesc(e.target.value)}
              placeholder="Description, requirement reference, measured vs required…" />
            <div className="flex flex-wrap gap-1.5">
              <select aria-label="Finding severity" className={selectCls} value={draftSeverity}
                onChange={(e) => setDraftSeverity(e.target.value as ReviewSeverity)}>
                {SEVERITIES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <select aria-label="Finding category" className={selectCls} value={draftCategory}
                onChange={(e) => setDraftCategory(e.target.value)}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <input aria-label="Finding assignee" placeholder="Assignee" className={`${inputCls} w-28`}
                value={draftAssignee} onChange={(e) => setDraftAssignee(e.target.value)} />
              <input aria-label="Finding due date" type="date" className={`${inputCls} w-32`}
                value={draftDue} onChange={(e) => setDraftDue(e.target.value)} />
              <button type="button" id="review-create-finding" data-testid="review-create-finding"
                className={primaryBtnCls} disabled={!draftTitle.trim()} onClick={() => submitFinding(false)}>
                <Plus className="h-3.5 w-3.5" /> Create
              </button>
            </div>
            {draftEvidence.length > 0 && (
              <div className="flex items-center gap-1 text-[11px] text-slate-400">
                Evidence: {evidenceButtons(draftEvidence)}
                <button type="button" className="text-slate-400 underline" onClick={() => setDraftEvidence([])}>clear</button>
              </div>
            )}
            {duplicatePrompt && (
              <div className="rounded border border-amber-800 bg-amber-950/60 px-2 py-1 text-[11px] text-amber-200" role="alert">
                Duplicate of {duplicatePrompt} (same title + evidence).{' '}
                <button type="button" className="font-semibold underline" onClick={() => submitFinding(true)}>
                  Create anyway
                </button>
              </div>
            )}
          </div>

          <div className={cardCls}>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="relative flex-1 min-w-[140px]">
                <Search className="pointer-events-none absolute left-1.5 top-1.5 h-3.5 w-3.5 text-slate-500" />
                <input id="review-finding-search" data-testid="review-finding-search"
                  className={`${inputCls} pl-6`} placeholder="Search RIDs, titles, evidence…"
                  value={search} onChange={(e) => { setSearch(e.target.value); setVisibleCount(PAGE_SIZE); }} />
              </span>
              <select aria-label="Filter by status" className={selectCls} value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}>
                <option value="ALL">All status</option>
                {FINDING_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <select aria-label="Filter by severity" className={selectCls} value={filterSeverity}
                onChange={(e) => setFilterSeverity(e.target.value)}>
                <option value="ALL">All severity</option>
                {SEVERITIES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <select aria-label="Filter by category" className={selectCls} value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}>
                <option value="ALL">All categories</option>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <input aria-label="Filter by assignee" placeholder="Assignee" className={`${inputCls} w-24`}
                value={filterAssignee} onChange={(e) => setFilterAssignee(e.target.value)} />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-slate-400" data-testid="review-findings-count">
                {filteredFindings.length} of {session.findings.length} finding(s)
                {checked.length ? ` · ${checked.length} selected` : ''}
              </span>
              {checked.length > 0 && (
                <>
                  <input aria-label="Bulk assignee" placeholder="Assign to…" className={`${inputCls} w-24`}
                    value={bulkAssignee} onChange={(e) => setBulkAssignee(e.target.value)} />
                  <button type="button" className={btnCls} onClick={bulkAssign}>Assign</button>
                  <input aria-label="Bulk waiver reason" placeholder="Waiver reason…" className={`${inputCls} w-28`}
                    value={bulkWaiverReason} onChange={(e) => setBulkWaiverReason(e.target.value)} />
                  {FINDING_STATUSES.map((st) => (
                    <button key={st} type="button" className={btnCls} data-testid={`review-bulk-${st}`}
                      onClick={() => bulkTransition(st)}>{st}</button>
                  ))}
                  <button type="button" className={btnCls} onClick={() => setChecked([])}>Clear</button>
                </>
              )}
            </div>
            {session.findings.length === 0 && (
              <p className="text-slate-400">No findings yet. Create one above, from a selection, or accept items from the Auto Queue.</p>
            )}
            {session.findings.length > 0 && filteredFindings.length === 0 && (
              <p className="text-slate-400">No findings match the current filters.</p>
            )}
            <ul className="space-y-1.5">
              {filteredFindings.slice(0, visibleCount).map((f) => {
                const overdue = isFindingOverdue(f, new Date().toISOString());
                return (
                  <li key={f.id} data-testid="review-finding-row"
                    className={`rounded border p-2 ${selectedFindingId === f.id ? 'border-cyan-600 bg-cyan-950/30' : 'border-slate-800 bg-slate-900/60'}`}>
                    <div className="flex items-start gap-2">
                      <input type="checkbox" aria-label={`Select ${f.rid}`}
                        checked={checked.includes(f.id)}
                        onChange={(e) => setChecked(e.target.checked ? [...checked, f.id] : checked.filter((id) => id !== f.id))} />
                      <button type="button" className="flex-1 text-left"
                        onClick={() => setSelectedFindingId(selectedFindingId === f.id ? null : f.id)}
                        aria-expanded={selectedFindingId === f.id}>
                        <span className="font-mono text-[11px] text-cyan-300">{f.rid}</span>{' '}
                        <span className="font-medium text-slate-100">{f.title}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-1">
                          <Badge text={f.severity} cls={severityCls(f.severity)} />
                          <Badge text={f.status} cls={statusCls(f.status)} />
                          <Badge text={f.category} cls={statusCls('')} />
                          {f.assignee && <span className="text-[11px] text-slate-400">→ {f.assignee}</span>}
                          {f.due && <span className={`text-[11px] ${overdue ? 'font-semibold text-red-300' : 'text-slate-400'}`}>due {f.due.slice(0, 10)}{overdue ? ' (overdue)' : ''}</span>}
                          {f.thread.length > 0 && <span className="text-[11px] text-slate-500">{f.thread.length} comment(s)</span>}
                        </span>
                      </button>
                    </div>
                    {f.evidence.length > 0 && <div className="mt-1 pl-6">{evidenceButtons(f.evidence)}</div>}
                  </li>
                );
              })}
            </ul>
            {filteredFindings.length > visibleCount && (
              <button type="button" className={btnCls} data-testid="review-findings-show-more"
                onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}>
                Show more ({filteredFindings.length - visibleCount} remaining)
              </button>
            )}
          </div>

          {selectedFinding && (
            <div id="review-finding-detail" data-testid="review-finding-detail" className={cardCls}
              aria-label={`Finding ${selectedFinding.rid} detail`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-mono text-cyan-300">{selectedFinding.rid}</span>{' '}
                  <span className="font-semibold text-slate-100">{selectedFinding.title}</span>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <Badge text={selectedFinding.severity} cls={severityCls(selectedFinding.severity)} />
                    <Badge text={selectedFinding.status} cls={statusCls(selectedFinding.status)} />
                    <Badge text={selectedFinding.category} cls={statusCls('')} />
                    <span className="text-[11px] text-slate-400">
                      source {selectedFinding.source}{selectedFinding.sourceDetail ? ` (${selectedFinding.sourceDetail})` : ''}
                      {' · '}by {selectedFinding.createdBy || '—'} {selectedFinding.createdAt.slice(0, 10)}
                    </span>
                  </div>
                </div>
                <button type="button" className={btnCls} aria-label="Close finding detail"
                  onClick={() => setSelectedFindingId(null)}>Close</button>
              </div>
              {selectedFinding.description && <p className="whitespace-pre-wrap text-slate-300">{selectedFinding.description}</p>}
              {selectedFinding.evidence.length > 0 && (
                <div>Evidence: {evidenceButtons(selectedFinding.evidence)}</div>
              )}
              {selectedFinding.waiverReason && <p className="text-amber-300">Waiver: {selectedFinding.waiverReason}</p>}
              {selectedFinding.resolution && <p className="text-emerald-300">Resolution: {selectedFinding.resolution}</p>}
              <div className="grid grid-cols-2 gap-2">
                <label><span className={labelCls}>Assignee</span>
                  <input className={inputCls} defaultValue={selectedFinding.assignee}
                    key={`assignee-${selectedFinding.id}-${selectedFinding.assignee}`}
                    onBlur={(e) => { if (e.target.value !== selectedFinding.assignee) setSession(updateFinding(session, selectedFinding.id, { assignee: e.target.value }, { actor })); }} />
                </label>
                <label><span className={labelCls}>Due</span>
                  <input type="date" className={inputCls} defaultValue={selectedFinding.due.slice(0, 10)}
                    key={`due-${selectedFinding.id}-${selectedFinding.due}`}
                    onBlur={(e) => { if (e.target.value !== selectedFinding.due) setSession(updateFinding(session, selectedFinding.id, { due: e.target.value }, { actor })); }} />
                </label>
              </div>
              <label><span className={labelCls}>Transition note / waiver reason</span>
                <input id="review-transition-note" className={inputCls} value={transitionNote}
                  onChange={(e) => setTransitionNote(e.target.value)}
                  placeholder="Required when waiving; recorded in thread + audit" />
              </label>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Finding workflow transitions">
                {FINDING_TRANSITIONS[selectedFinding.status].map((to) => (
                  <button key={to} type="button" data-testid={`review-transition-${to}`} className={btnCls}
                    onClick={() => {
                      const res = transitionFinding(session, selectedFinding.id, to, {
                        actor, note: transitionNote || undefined,
                        waiverReason: to === 'waived' ? transitionNote : undefined,
                      });
                      if (!res.ok) { toast(res.error ?? 'Transition rejected.'); return; }
                      setSession(res.session);
                      setTransitionNote('');
                      toast(`${selectedFinding.rid} → ${to}.`);
                    }}>
                    → {to}
                  </button>
                ))}
                <span className="text-[10px] text-slate-500">
                  Workflow: open → action → verified → closed (waive from open/action)
                </span>
              </div>
              <div>
                <span className={labelCls}>Discussion</span>
                {selectedFinding.thread.length === 0
                  ? <p className="text-slate-400">No comments yet.</p>
                  : (
                    <ul className="space-y-1">
                      {selectedFinding.thread.map((c) => (
                        <li key={c.id} className="rounded bg-slate-800/70 px-2 py-1">
                          <strong>{c.author}</strong>{' '}
                          <span className="font-mono text-[10px] text-slate-500">{c.at.slice(0, 16).replace('T', ' ')}</span>
                          <div className="whitespace-pre-wrap">{c.body}</div>
                        </li>
                      ))}
                    </ul>
                  )}
                <div className="mt-1.5 flex gap-1.5">
                  <input id="review-comment-input" data-testid="review-comment-input" className={inputCls}
                    value={commentText} onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Add a comment…"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && commentText.trim()) {
                        setSession(addFindingComment(session, selectedFinding.id, commentText, { author: actor }));
                        setCommentText('');
                      }
                    }} />
                  <button type="button" className={primaryBtnCls} disabled={!commentText.trim()}
                    onClick={() => {
                      setSession(addFindingComment(session, selectedFinding.id, commentText, { author: actor }));
                      setCommentText('');
                    }}>Comment</button>
                </div>
              </div>
              <div>
                <span className={labelCls}>Attachments (metadata only)</span>
                {selectedFinding.attachments.length > 0 && (
                  <ul className="list-inside list-disc text-slate-300">
                    {selectedFinding.attachments.map((a) => (
                      <li key={a.id}>{a.name}{a.sizeBytes != null ? ` (${a.sizeBytes} B)` : ''}{a.note ? ` — ${a.note}` : ''}</li>
                    ))}
                  </ul>
                )}
                <div className="mt-1 flex gap-1.5">
                  <input aria-label="Attachment name" className={inputCls} value={attachName}
                    onChange={(e) => setAttachName(e.target.value)}
                    placeholder="e.g. creepage-photo.jpg" />
                  <button type="button" className={btnCls} disabled={!attachName.trim()}
                    onClick={() => {
                      setSession(addFindingAttachment(session, selectedFinding.id, { name: attachName }, { actor }));
                      setAttachName('');
                    }}>Add</button>
                </div>
              </div>
              <details>
                <summary className="cursor-pointer text-[11px] font-semibold text-slate-300">
                  Audit trail ({selectedFinding.audit.length})
                </summary>
                <ul className="mt-1 space-y-0.5 text-[11px] text-slate-400">
                  {selectedFinding.audit.map((a) => (
                    <li key={a.id}>
                      <span className="font-mono text-slate-500">{a.at.slice(0, 16).replace('T', ' ')}</span>{' '}
                      {a.actor} — {a.action}: {a.detail}
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          )}
        </section>
      )}

      {tab === 'auto' && (
        <section id="review-auto-queue" data-testid="review-auto-queue" className="space-y-2.5" aria-label="Auto-populate queue">
          <div className={cardCls}>
            <span className="flex items-center gap-1.5 font-semibold text-slate-100">
              <Inbox className="h-4 w-4 text-cyan-400" /> Auto-populated findings
            </span>
            <p className="text-[11px] text-slate-400">
              Findings from conformance, DRC, package verifier, connectivity, stackup, models and BOM
              analysers land here for human accept/dismiss. Duplicates (same title + evidence) and
              previously dismissed items are not re-queued.
            </p>
            <button type="button" className={btnCls} data-testid="review-auto-ingest"
              disabled={!autoFindings?.length}
              onClick={() => {
                const res = ingestAutoFindings(session, autoFindings ?? []);
                setSession(res.session);
                toast(`Ingest: ${res.added} queued, ${res.duplicates} duplicate(s), ${res.invalid} invalid.`);
              }}>
              Ingest {autoFindings?.length ?? 0} supplied finding(s)
            </button>
          </div>
          {pendingAuto.length === 0 && (
            <p className="rounded border border-slate-800 bg-slate-900/80 p-3 text-slate-400">
              Queue is empty — nothing awaiting review.
            </p>
          )}
          {pendingAuto.map((q) => (
            <div key={q.id} data-testid="review-auto-item" className={cardCls}>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge text={q.severity} cls={severityCls(q.severity)} />
                <Badge text={q.category} cls={statusCls('')} />
                <span className="font-mono text-[10px] text-slate-400">from {q.source}</span>
              </div>
              <div className="font-medium text-slate-100">{q.title}</div>
              {q.description && <p className="whitespace-pre-wrap text-slate-300">{q.description}</p>}
              {q.evidence.length > 0 && <div>{evidenceButtons(q.evidence)}</div>}
              <div className="flex flex-wrap gap-1.5">
                <button type="button" className={primaryBtnCls} data-testid="review-auto-accept"
                  onClick={() => {
                    const res = decideAutoFinding(session, q.id, 'accept', { actor });
                    if (!res.ok) { toast(res.error ?? 'Accept failed.'); return; }
                    setSession(res.session);
                    toast(`Accepted as ${res.finding?.rid}.`);
                  }}>
                  <CheckCircle2 className="h-3.5 w-3.5" /> Accept as finding
                </button>
                <input aria-label="Dismiss reason" placeholder="Dismiss reason (required)"
                  className={`${inputCls} w-52`} value={dismissReasons[q.id] ?? ''}
                  onChange={(e) => setDismissReasons({ ...dismissReasons, [q.id]: e.target.value })} />
                <button type="button" className={btnCls} data-testid="review-auto-dismiss"
                  onClick={() => {
                    const res = decideAutoFinding(session, q.id, 'dismiss', {
                      actor, reason: dismissReasons[q.id] ?? '',
                    });
                    if (!res.ok) { toast(res.error ?? 'Dismiss failed.'); return; }
                    setSession(res.session);
                    toast('Dismissed (reason recorded; will not be re-queued).');
                  }}>
                  Dismiss
                </button>
              </div>
            </div>
          ))}
          {decidedAuto.length > 0 && (
            <div className={cardCls}>
              <span className="font-semibold text-slate-100">Decided ({decidedAuto.length})</span>
              <ul className="space-y-1 text-[11px] text-slate-300">
                {decidedAuto.map((q) => (
                  <li key={q.id} className="flex flex-wrap items-center gap-1.5">
                    <Badge text={q.status} cls={statusCls(q.status)} />
                    <span>{q.title}</span>
                    <span className="text-slate-500">
                      [{q.source}] by {q.decidedBy || '—'}
                      {q.status === 'dismissed' && q.dismissReason ? ` — ${q.dismissReason}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {tab === 'eco' && (
        <section id="review-eco" data-testid="review-eco" className="space-y-2.5" aria-label="ECO builder">
          <div className={cardCls}>
            <span className="flex items-center gap-1.5 font-semibold text-slate-100">
              <GitBranch className="h-4 w-4 text-cyan-400" /> Engineering Change Order
            </span>
            <div className="grid grid-cols-2 gap-2">
              <label><span className={labelCls}>ECO number</span>
                <input id="review-eco-number" data-testid="review-eco-number" className={inputCls}
                  defaultValue={session.eco.number} key={`eco-num-${session.id}`}
                  placeholder="ECO-1042"
                  onBlur={(e) => setSession(updateEcoMetadata(session, { number: e.target.value }, { actor }))} />
              </label>
              <label><span className={labelCls}>Disposition</span>
                <select id="review-eco-disposition" data-testid="review-eco-disposition"
                  className={`${selectCls} w-full`} value={session.eco.disposition}
                  onChange={(e) => setSession(updateEcoMetadata(session, { disposition: e.target.value as EcoDisposition }, { actor }))}>
                  {(['pending', 'use-as-is', 'rework', 'scrap'] as EcoDisposition[])
                    .map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </label>
              <label className="col-span-2"><span className={labelCls}>Title</span>
                <input id="review-eco-title" className={inputCls}
                  defaultValue={session.eco.title} key={`eco-title-${session.id}`}
                  onBlur={(e) => setSession(updateEcoMetadata(session, { title: e.target.value }, { actor }))} />
              </label>
              <label className="col-span-2"><span className={labelCls}>Reason for change</span>
                <textarea id="review-eco-reason" rows={2} className={`${inputCls} resize-none`}
                  defaultValue={session.eco.reason} key={`eco-reason-${session.id}`}
                  onBlur={(e) => setSession(updateEcoMetadata(session, { reason: e.target.value }, { actor }))} />
              </label>
              <label><span className={labelCls}>Effectivity</span>
                <input id="review-eco-effectivity" className={inputCls}
                  defaultValue={session.eco.effectivity} key={`eco-eff-${session.id}`}
                  placeholder="e.g. S/N 100+, Rev B onward"
                  onBlur={(e) => setSession(updateEcoMetadata(session, { effectivity: e.target.value }, { actor }))} />
              </label>
              <label><span className={labelCls}>Baseline</span>
                <input id="review-eco-baseline" className={inputCls}
                  defaultValue={session.eco.baselineLabel || ecoBaselineLabel || ''}
                  key={`eco-base-${session.id}-${ecoBaselineLabel ?? ''}`}
                  placeholder="e.g. Rev A vs Rev B"
                  onBlur={(e) => setSession(updateEcoMetadata(session, { baselineLabel: e.target.value }, { actor }))} />
              </label>
            </div>
            <button type="button" className={btnCls} data-testid="review-eco-import"
              disabled={!ecoChanges?.length} onClick={importEcoChanges}>
              <Upload className="h-3.5 w-3.5" /> Import {ecoChanges?.length ?? 0} diff change(s)
              {ecoBaselineLabel ? ` (${ecoBaselineLabel})` : ''}
            </button>
          </div>

          <div className={cardCls} data-testid="review-eco-impact">
            <span className="font-semibold text-slate-100">Impact analysis</span>
            <div className="flex items-center gap-2">
              <span className="w-20 text-[11px] text-slate-400">Risk score</span>
              <Bar value={ecoImpact.riskScore} max={100} color="bg-purple-500" />
              <span className="font-mono">{ecoImpact.riskScore}/100 · {ecoImpact.riskLevel}</span>
            </div>
            <ul className="list-inside list-disc text-[11px] text-slate-300">
              {ecoImpact.factors.map((f) => <li key={f}>{f}</li>)}
            </ul>
            {ecoImpact.affectedComponents.length > 0 && (
              <p className="text-[11px]"><strong>Components:</strong> {ecoImpact.affectedComponents.join(', ')}</p>
            )}
            {ecoImpact.affectedNets.length > 0 && (
              <p className="text-[11px]"><strong>Nets:</strong> {ecoImpact.affectedNets.join(', ')}</p>
            )}
            {ecoImpact.affectedLayers.length > 0 && (
              <p className="text-[11px]"><strong>Layers:</strong> {ecoImpact.affectedLayers.join(', ')}</p>
            )}
            {ecoImpact.affectedAreas.length > 0 && (
              <p className="text-[11px]"><strong>Areas:</strong> {ecoImpact.affectedAreas.join(', ')}</p>
            )}
            <p className="text-[10px] text-slate-500">
              Heuristic triage score from change type, severity and breadth — not a substitute for engineering judgement.
            </p>
          </div>

          <div className={cardCls}>
            <span className="font-semibold text-slate-100">Changes ({session.eco.changes.length})</span>
            {session.eco.changes.length === 0 && (
              <p className="text-slate-400">No ECO changes yet. Import diff changes above or they will appear here once supplied.</p>
            )}
            <ul className="space-y-1.5">
              {session.eco.changes.map((c) => (
                <li key={c.id} data-testid="review-eco-change" className="rounded border border-slate-800 bg-slate-900/60 p-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-medium text-slate-100">{c.title}</span>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <Badge text={c.type} cls={statusCls('')} />
                        <Badge text={c.severity} cls={severityCls(c.severity)} />
                        {c.refDes && <span className="font-mono text-[11px] text-cyan-300">{c.refDes}</span>}
                        {c.netName && <span className="font-mono text-[11px] text-cyan-300">{c.netName}</span>}
                        {c.layerName && <span className="text-[11px] text-slate-400">{c.layerName}</span>}
                        {(c.before || c.after) && (
                          <span className="text-[11px] text-slate-400">{c.before || '—'} → {c.after || '—'}</span>
                        )}
                      </div>
                      {c.description && <p className="mt-1 text-slate-300">{c.description}</p>}
                      {c.evidence.length > 0 && <div className="mt-1">{evidenceButtons(c.evidence)}</div>}
                    </div>
                    <button type="button" className={btnCls} aria-label={`Remove change ${c.title}`}
                      onClick={() => setSession(removeEcoChange(session, c.id, { actor }))}>
                      Remove
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className={cardCls}>
            <span className="font-semibold text-slate-100">Redline annotations</span>
            {session.eco.redlines.length === 0 && <p className="text-slate-400">No redlines yet.</p>}
            <ul className="space-y-1.5">
              {session.eco.redlines.map((r) => (
                <li key={r.id} data-testid="review-redline" className="flex flex-wrap items-center gap-1.5">
                  <Badge text={r.status} cls={statusCls(r.status)} />
                  <strong>{r.targetLabel}:</strong> <span>{r.instruction}</span>
                  <span className="text-[11px] text-slate-500">({r.author})</span>
                  {r.evidence.length > 0 && evidenceButtons(r.evidence)}
                  <select aria-label={`Redline status for ${r.targetLabel}`} className={selectCls}
                    value={r.status}
                    onChange={(e) => setSession(updateRedlineStatus(session, r.id, e.target.value as typeof r.status, { actor }))}>
                    <option value="open">open</option>
                    <option value="applied">applied</option>
                    <option value="rejected">rejected</option>
                  </select>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-1.5">
              <input aria-label="Redline target" placeholder="Target (refdes/net/layer)"
                className={`${inputCls} w-40`} value={redlineTarget}
                onChange={(e) => setRedlineTarget(e.target.value)} />
              <input aria-label="Redline instruction" placeholder="Instruction (e.g. Move J1 1mm north)"
                className={`${inputCls} flex-1 min-w-[160px]`} value={redlineText}
                onChange={(e) => setRedlineText(e.target.value)} />
              <button type="button" className={primaryBtnCls} data-testid="review-redline-add"
                disabled={!redlineText.trim()}
                onClick={() => {
                  const ev = selectionEvidence();
                  setSession(addRedline(session, {
                    targetLabel: redlineTarget || ev?.label || 'Board',
                    instruction: redlineText,
                    evidence: ev ? [ev] : [],
                  }, { actor }));
                  setRedlineText(''); setRedlineTarget('');
                }}>
                <Plus className="h-3.5 w-3.5" /> Redline
              </button>
            </div>
            {selection && <p className="text-[10px] text-slate-500">Current selection ({selection.label}) will be attached as evidence.</p>}
          </div>
        </section>
      )}

      {tab === 'approvals' && (
        <section id="review-approvals" data-testid="review-approvals" className="space-y-2.5" aria-label="Approvals and gate">
          <div className={cardCls}>
            <span className="flex items-center gap-1.5 font-semibold text-slate-100">
              <ShieldCheck className="h-4 w-4 text-cyan-400" /> Approval gate
            </span>
            <div className={`rounded border px-2 py-1.5 text-[11px] ${gate.ready ? 'border-emerald-800 bg-emerald-950/50 text-emerald-200' : 'border-red-800 bg-red-950/50 text-red-200'}`} role="status">
              <strong>{gate.ready ? 'READY' : 'BLOCKED'}</strong>
              {' · '}quorum {gate.satisfiedRoles.length}/{gate.quorumNeeded}
              {' · '}satisfied: {gate.satisfiedRoles.join(', ') || 'none'}
              {' · '}missing: {gate.missingRoles.join(', ') || 'none'}
              {gate.blockers.map((b) => <div key={b}>• {b}</div>)}
              {gate.warnings.map((w) => <div key={w} className="text-amber-300">⚠ {w}</div>)}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="col-span-2"><span className={labelCls}>Required roles (comma-separated)</span>
                <input id="review-required-roles" data-testid="review-required-roles" className={inputCls}
                  defaultValue={session.gateConfig.requiredRoles.join(', ')}
                  key={`roles-${session.gateConfig.requiredRoles.join('|')}`}
                  onBlur={(e) => setSession(updateGateConfig(session, {
                    requiredRoles: e.target.value.split(',').map((r) => r.trim()).filter(Boolean),
                  }, { actor }))} />
              </label>
              <label><span className={labelCls}>Quorum (0 = all roles)</span>
                <input id="review-quorum" type="number" min={0} className={inputCls}
                  defaultValue={session.gateConfig.quorum} key={`quorum-${session.gateConfig.quorum}`}
                  onBlur={(e) => setSession(updateGateConfig(session, {
                    quorum: Math.max(0, parseInt(e.target.value, 10) || 0),
                  }, { actor }))} />
              </label>
              <div className="space-y-1 pt-3 text-[11px]">
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={session.gateConfig.blockOnOpenCritical}
                    onChange={(e) => setSession(updateGateConfig(session, { blockOnOpenCritical: e.target.checked }, { actor }))} />
                  Block on open critical
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={session.gateConfig.blockOnOpenMajor}
                    onChange={(e) => setSession(updateGateConfig(session, { blockOnOpenMajor: e.target.checked }, { actor }))} />
                  Block on open major
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" data-testid="review-block-incomplete"
                    checked={session.gateConfig.blockOnIncompleteChecklist}
                    onChange={(e) => setSession(updateGateConfig(session, { blockOnIncompleteChecklist: e.target.checked }, { actor }))} />
                  Block on incomplete checklist
                </label>
              </div>
            </div>
          </div>

          <div className={cardCls}>
            <span className="font-semibold text-slate-100">Record approval</span>
            <div className="grid grid-cols-2 gap-2">
              <label><span className={labelCls}>Role</span>
                <input id="review-approval-role" data-testid="review-approval-role" className={inputCls}
                  value={approvalRole} onChange={(e) => setApprovalRole(e.target.value)}
                  placeholder={session.gateConfig.requiredRoles[0] ?? 'Design'} list="review-role-suggestions" />
                <datalist id="review-role-suggestions">
                  {session.gateConfig.requiredRoles.map((r) => <option key={r} value={r} />)}
                </datalist>
              </label>
              <label><span className={labelCls}>Name</span>
                <input id="review-approval-name" data-testid="review-approval-name" className={inputCls}
                  value={approvalName} onChange={(e) => setApprovalName(e.target.value)} />
              </label>
              <label><span className={labelCls}>Decision</span>
                <select id="review-approval-decision" className={`${selectCls} w-full`}
                  value={approvalDecision}
                  onChange={(e) => setApprovalDecision(e.target.value as ApprovalDecision)}>
                  {(['approved', 'conditional', 'rejected', 'pending'] as ApprovalDecision[])
                    .map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </label>
              <label><span className={labelCls}>Conditions (if conditional)</span>
                <input className={inputCls} value={approvalConditions}
                  onChange={(e) => setApprovalConditions(e.target.value)} />
              </label>
              <label className="col-span-2"><span className={labelCls}>Comment</span>
                <input className={inputCls} value={approvalComment}
                  onChange={(e) => setApprovalComment(e.target.value)} />
              </label>
            </div>
            <button type="button" className={primaryBtnCls} data-testid="review-record-approval"
              disabled={!approvalRole.trim() || !approvalName.trim()}
              onClick={() => {
                setSession(recordApproval(session, {
                  role: approvalRole, name: approvalName, decision: approvalDecision,
                  comment: approvalComment, conditions: approvalConditions,
                }));
                toast(`Recorded ${approvalDecision} from ${approvalName} (${approvalRole}).`);
                setApprovalComment(''); setApprovalConditions('');
              }}>
              <ShieldCheck className="h-3.5 w-3.5" /> Record
            </button>
          </div>

          <div className={cardCls}>
            <span className="font-semibold text-slate-100">Sign-offs ({session.approvals.length})</span>
            {session.approvals.length === 0 && <p className="text-slate-400">No approvals recorded yet.</p>}
            <ul className="space-y-1.5">
              {session.approvals.map((a) => (
                <li key={a.id} data-testid="review-approval-row" className="flex flex-wrap items-center gap-1.5">
                  <Badge text={a.decision} cls={statusCls(a.decision)} />
                  <strong>{a.role}</strong> <span>{a.name}</span>
                  <span className="font-mono text-[10px] text-slate-500">{a.at ? a.at.slice(0, 16).replace('T', ' ') : '—'}</span>
                  {a.comment && <span className="text-slate-300">— {a.comment}</span>}
                  {a.conditions && <span className="text-amber-300">Conditions: {a.conditions}</span>}
                </li>
              ))}
            </ul>
          </div>

          <div className={cardCls}>
            <span className="flex items-center gap-1.5 font-semibold text-slate-100">
              <Lock className="h-4 w-4 text-cyan-400" /> Frozen snapshot
            </span>
            {session.frozen ? (
              <div className="text-[11px] text-slate-300" data-testid="review-frozen">
                <div className="break-all font-mono">{session.frozen.hash}</div>
                <div className="text-slate-400">
                  {session.frozen.algorithm} · {session.frozen.at} · by {session.frozen.by}
                </div>
                <div>{frozenVerifyNote ?? verifyFrozenSnapshot(session).note}</div>
              </div>
            ) : (
              <p className="text-[11px] text-slate-400">
                Freeze a checksum of the current package (SHA-256 via WebCrypto when available,
                otherwise a labelled non-cryptographic FNV-1a checksum).
              </p>
            )}
            <button type="button" className={btnCls} data-testid="review-freeze"
              onClick={() => {
                const capturedKey = boardKeyRef.current;
                void freezeSnapshot(session, actor).then((next) => {
                  if (boardKeyRef.current !== capturedKey) return;
                  setSession(next);
                  toast(`Snapshot frozen (${next.frozen?.algorithm}).`);
                });
              }}>
              <Lock className="h-3.5 w-3.5" /> {session.frozen ? 'Re-freeze snapshot' : 'Freeze snapshot'}
            </button>
          </div>
        </section>
      )}

      {tab === 'export' && (
        <section id="review-export" data-testid="review-export" className="space-y-2.5" aria-label="Export and import">
          <div className={cardCls}>
            <span className="flex items-center gap-1.5 font-semibold text-slate-100">
              <FileText className="h-4 w-4 text-cyan-400" /> Export center
            </span>
            <label className="flex items-center gap-1.5 text-[11px]">
              <input type="checkbox" data-testid="review-redact" checked={redact}
                onChange={(e) => setRedact(e.target.checked)} />
              Redact people (names, assignees, emails) in exports
            </label>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className={btnCls} data-testid="review-export-markdown"
                onClick={() => exportFile('markdown')}>
                <Download className="h-3.5 w-3.5" /> Markdown report
              </button>
              <button type="button" className={btnCls} data-testid="review-export-html"
                onClick={() => exportFile('html')}>
                <Download className="h-3.5 w-3.5" /> Printable HTML
              </button>
              <button type="button" className={btnCls} data-testid="review-export-json"
                onClick={() => exportFile('json')}>
                <Download className="h-3.5 w-3.5" /> JSON package
              </button>
              <button type="button" className={btnCls} data-testid="review-export-findings-csv"
                onClick={() => exportFile('findings-csv')}>
                <Download className="h-3.5 w-3.5" /> Findings CSV
              </button>
              <button type="button" className={btnCls} data-testid="review-export-eco-csv"
                onClick={() => exportFile('eco-csv')}>
                <Download className="h-3.5 w-3.5" /> ECO CSV
              </button>
              <button type="button" className={btnCls} data-testid="review-copy-markdown"
                onClick={() => {
                  const md = buildMarkdownReport(session, { redact });
                  void copyToClipboard(md).then((ok) =>
                    toast(ok ? 'Markdown report copied to clipboard.' : 'Clipboard unavailable — use the Markdown download.'));
                }}>
                Copy Markdown
              </button>
            </div>
            <p className="text-[10px] text-slate-500">
              Filenames are dated (board-revision-date-kind). HTML is self-contained and printable,
              with all user text escaped. JSON re-imports below.
            </p>
          </div>

          <div className={cardCls}>
            <span className="flex items-center gap-1.5 font-semibold text-slate-100">
              <ListChecks className="h-4 w-4 text-cyan-400" /> Import package
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <select aria-label="Import mode" className={selectCls} value={importMode}
                onChange={(e) => setImportMode(e.target.value as 'merge' | 'replace')}>
                <option value="merge">Merge (newer wins, report conflicts)</option>
                <option value="replace">Replace current session</option>
              </select>
              <button type="button" className={btnCls} data-testid="review-import"
                onClick={() => importRef.current?.click()}>
                <Upload className="h-3.5 w-3.5" /> Import JSON…
              </button>
              <input ref={importRef} id="review-import-input" data-testid="review-import-input"
                type="file" accept=".json,application/json" className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleImport(f);
                  e.target.value = '';
                }} />
            </div>
            {mergeReport.length > 0 && (
              <div className="rounded border border-slate-700 bg-slate-800/70 p-2 text-[11px] text-slate-200"
                data-testid="review-merge-report" role="status">
                {mergeReport.map((line, i) => <div key={i}>{line}</div>)}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
