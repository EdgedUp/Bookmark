import { useMemo, useRef, useState } from 'react';
import { requestConfirm } from '../../utils/dialogService';
import type { ElementInfo } from '@boardui/viewer';
import { Check, Download, Eye, EyeOff, MapPin, Plus, Trash2, Upload } from 'lucide-react';
import {
  parseAnnotationBundleJson,
  serializeAnnotationBundle,
  type AnnotationCategory,
  type AnnotationSeverity,
  type ReviewAnnotation,
} from './annotationSchema';
import { prepareImportTransaction } from '../../utils/importTransaction';
import { downloadTextFile, safeFileStem } from '../../utils/exportPipeline';
import { useViewerStore } from '../../state/viewerStore';

export interface AnnotationsPanelProps {
  boardName: string;
  boardSha256: string;
  selection: ElementInfo | null;
  annotations: ReviewAnnotation[];
  pinMode: boolean;
  showWidgets: boolean;
  onTogglePinMode: () => void;
  onToggleShowWidgets: () => void;
  onAddAnnotation: (ann: ReviewAnnotation) => void;
  onUpdateAnnotations: (next: ReviewAnnotation[]) => void;
  onFocusTarget: (targetId: string) => void;
  onToast: (msg: string) => void;
}

export function AnnotationsPanel({
  boardName,
  boardSha256,
  selection,
  annotations,
  pinMode,
  showWidgets,
  onTogglePinMode,
  onToggleShowWidgets,
  onAddAnnotation,
  onUpdateAnnotations,
  onFocusTarget,
  onToast,
}: AnnotationsPanelProps) {
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [category, setCategory] = useState<AnnotationCategory>('DFM');
  const [severity, setSeverity] = useState<AnnotationSeverity>('info');
  const [filterCat, setFilterCat] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'open' | 'resolved'>('ALL');
  const currentSessionId = useViewerStore((s) => s.session.id);
  const rawImportUndo = useViewerStore((s) => s.annotationUndoSnapshot);
  const setStoreImportUndo = useViewerStore((s) => s.setAnnotationUndoSnapshot);
  const lastImportUndo = rawImportUndo && rawImportUndo.sessionId === currentSessionId ? rawImportUndo.annotations : null;
  const setLastImportUndo = (anns: ReviewAnnotation[] | null) => {
    setStoreImportUndo(anns ? { sessionId: useViewerStore.getState().session.id, annotations: anns } : null);
  };
  const importRef = useRef<HTMLInputElement>(null);

  const canAttach = Boolean(selection && selection.id !== 'board' && selection.kind !== 'layer' && selection.kind !== 'net');

  const filtered = useMemo(
    () =>
      annotations.filter((a) => {
        if (filterCat !== 'ALL' && a.category !== filterCat) return false;
        if (filterStatus !== 'ALL' && a.status !== filterStatus) return false;
        return true;
      }),
    [annotations, filterCat, filterStatus],
  );

  const handleCreate = () => {
    if (!selection || !canAttach) {
      onToast('Select a component, pin, or copper feature first (or toggle Click-to-Pin mode).');
      return;
    }
    const cleanTitle = title.trim() || `${category} Note`;
    const item: ReviewAnnotation = {
      id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      targetId: selection.id,
      targetLabel:
        typeof selection.properties?.refDes === 'string'
          ? selection.properties.refDes
          : selection.id.replace(/^(cmp|pin|feat|net)\//, ''),
      title: cleanTitle,
      note: note.trim(),
      category,
      severity,
      status: 'open',
      anchor: 'top',
      createdAt: new Date().toISOString(),
    };
    onAddAnnotation(item);
    setTitle('');
    setNote('');
    onToast(`Pinned review note "${item.title}" to ${item.targetLabel}.`);
  };

  const handleExportJson = () => {
    const json = serializeAnnotationBundle(boardSha256, boardName, annotations);
    downloadTextFile(json, `${safeFileStem(boardName)}-annotations.json`, 'application/json');
    onToast(`Exported ${annotations.length} annotation(s) as JSON.`);
  };

  const handleImportJson = async (file: File) => {
    const boardShaAtStart = boardSha256;
    const boardChanged = () => useViewerStore.getState().boardSha256 !== boardShaAtStart;
    let text = '';
    try {
      text = await file.text();
    } catch (err) {
      onToast(`Import failed: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    const res = parseAnnotationBundleJson(text);
    if (!res.ok) {
      onToast(`Import failed: ${res.error}`);
      return;
    }
    const tx = prepareImportTransaction<ReviewAnnotation>({
      existing: annotations,
      incoming: res.annotations,
      getId: (a) => a.id,
      expectedBoardSha: boardSha256 || null,
      payloadBoardSha: res.boardSha256 ?? null,
      validate: (raw) => ({
        ok: Array.isArray(raw) && raw.length > 0,
        items: Array.isArray(raw) ? (raw as ReviewAnnotation[]) : [],
        rejected: res.rejected,
        errors: [],
      }),
    });
    const { added, updated, unchanged, rejected, boardShaMismatch } = tx.preview;
    if (added.length + updated.length + unchanged === 0) {
      onToast('Annotation import rejected: no valid annotations found.');
      return;
    }
    if (boardShaMismatch) {
      const proceedMismatch = await requestConfirm({
        title: 'Board mismatch',
        message: 'This annotation bundle is from a DIFFERENT board SHA-256. Import anyway?',
        confirmLabel: 'Import anyway',
        tone: 'danger',
      });
      if (!proceedMismatch) {
        onToast('Annotation import cancelled (board SHA mismatch).');
        return;
      }
      if (boardChanged()) { onToast('Board changed while confirming — annotation import cancelled.'); return; }
    }
    const previewMsg =
      `Annotation import preview:\n` +
      `• Added: ${added.length}\n` +
      `• Updated: ${updated.length}\n` +
      `• Unchanged: ${unchanged}\n` +
      (rejected > 0 ? `• Rejected invalid: ${rejected}\n` : '') +
      `\nApply import?`;
    if (!(await requestConfirm({ title: 'Import annotations', message: previewMsg, confirmLabel: 'Apply import' }))) {
      onToast('Annotation import cancelled.');
      return;
    }
    if (boardChanged()) { onToast('Board changed while confirming — annotation import cancelled.'); return; }
    const next = tx.apply(boardShaMismatch ? { allowMismatch: true } : undefined);
    setLastImportUndo(tx.undoSnapshot);
    onUpdateAnnotations(next);
    onToast(
      `Imported annotations: +${added.length} added, ${updated.length} updated${rejected ? ` (${rejected} skipped)` : ''}.`,
    );
  };

  return (
    <div className="flex h-full flex-col gap-2.5 overflow-y-auto p-3 text-xs">
      <div className="flex items-center justify-between gap-1.5">
        {lastImportUndo && (
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded border border-amber-600/60 bg-amber-950/60 px-2 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-900/60"
            onClick={() => {
              onUpdateAnnotations(lastImportUndo);
              setLastImportUndo(null);
              onToast('Undid last annotation import.');
            }}
          >
            Undo Import
          </button>
        )}
        <button
          id="toggleClickToPinBtn"
          type="button"
          aria-pressed={pinMode}
          onClick={onTogglePinMode}
          className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium ${
            pinMode
              ? 'border-emerald-500 bg-emerald-950/60 text-emerald-300'
              : 'border-slate-700 bg-slate-800 hover:bg-slate-700'
          }`}
        >
          <MapPin className="h-3.5 w-3.5" /> {pinMode ? 'Click-to-Pin ON' : 'Click-to-Pin'}
        </button>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleShowWidgets}
            className="rounded border border-slate-700 bg-slate-800 p-1 hover:bg-slate-700"
            title={showWidgets ? 'Hide 3D callout pins' : 'Show 3D callout pins'}
          >
            {showWidgets ? <Eye className="h-3.5 w-3.5 text-cyan-400" /> : <EyeOff className="h-3.5 w-3.5 text-slate-400" />}
          </button>
          <button
            id="exportAnnotationsJsonBtn"
            type="button"
            disabled={!annotations.length}
            onClick={handleExportJson}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] hover:bg-slate-700 disabled:opacity-40"
            title="Export review annotations JSON"
          >
            <Download className="h-3 w-3" /> JSON
          </button>
          <button
            id="importAnnotationsJsonBtn"
            type="button"
            onClick={() => importRef.current?.click()}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] hover:bg-slate-700"
            title="Import review annotations JSON"
          >
            <Upload className="h-3 w-3" /> Import
          </button>
        </div>
      </div>

      <input
        ref={importRef}
        id="annotationsImportInput"
        type="file"
        accept=".json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportJson(f);
          e.target.value = '';
        }}
      />

      <div className="rounded border border-slate-800 bg-slate-900/80 p-2.5 space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-slate-200">New Review Pin</span>
          <span className="font-mono text-[10px] text-cyan-300 truncate max-w-[160px]">
            {selection ? selection.id : 'No target selected'}
          </span>
        </div>
        <input
          id="annotationTitleInput"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Callout title (e.g., Check solder fillet)"
          className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
        />
        <textarea
          id="annotationNoteInput"
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="DFM/DFA/FA observation or corrective action..."
          className="w-full resize-none rounded border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
        />
        <div className="flex items-center gap-1.5">
          <select
            aria-label="Annotation category"
            value={category}
            onChange={(e) => setCategory(e.target.value as AnnotationCategory)}
            className="flex-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-1 text-[11px]"
          >
            <option value="DFM">DFM</option>
            <option value="DFA">DFA</option>
            <option value="FA">FA</option>
            <option value="Electrical">Electrical</option>
            <option value="Mechanical">Mechanical</option>
            <option value="General">General</option>
          </select>
          <select
            aria-label="Annotation severity"
            value={severity}
            onChange={(e) => setSeverity(e.target.value as AnnotationSeverity)}
            className="flex-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-1 text-[11px]"
          >
            <option value="info">Info</option>
            <option value="warning">Warning</option>
            <option value="critical">Critical</option>
          </select>
          <button
            id="addAnnotationBtn"
            type="button"
            disabled={!canAttach}
            onClick={handleCreate}
            className="inline-flex items-center gap-1 rounded bg-cyan-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-cyan-500 disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        </div>
        {selection && !canAttach && (
          <div className="text-[10px] text-amber-300">
            Note: <code>{selection.kind}</code> elements have no single 3D anchor point; pick a component, pin, or pad for floating pins.
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <select
          aria-label="Filter annotations by category"
          value={filterCat}
          onChange={(e) => setFilterCat(e.target.value)}
          className="rounded border border-slate-700 bg-slate-800 px-1.5 py-1 text-[11px]"
        >
          <option value="ALL">All Categories</option>
          <option value="DFM">DFM</option>
          <option value="DFA">DFA</option>
          <option value="FA">FA</option>
          <option value="Electrical">Electrical</option>
          <option value="Mechanical">Mechanical</option>
          <option value="General">General</option>
        </select>
        <select
          aria-label="Filter annotations by status"
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value as 'ALL' | 'open' | 'resolved')}
          className="rounded border border-slate-700 bg-slate-800 px-1.5 py-1 text-[11px]"
        >
          <option value="ALL">All Status</option>
          <option value="open">Open</option>
          <option value="resolved">Resolved</option>
        </select>
        <span className="ml-auto text-[10px] text-slate-400">{filtered.length} pin(s)</span>
      </div>

      <div className="space-y-1.5">
        {filtered.map((ann) => (
          <div
            key={ann.id}
            data-annotation-item={ann.id}
            className={`rounded border p-2 transition-colors ${
              ann.severity === 'critical'
                ? 'border-rose-500/40 bg-rose-950/20'
                : ann.severity === 'warning'
                  ? 'border-amber-500/40 bg-amber-950/20'
                  : 'border-slate-800 bg-slate-900/80'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <button
                type="button"
                onClick={() => onFocusTarget(ann.targetId)}
                className="min-w-0 flex-1 text-left"
              >
                <div className={`font-semibold truncate ${ann.status === 'resolved' ? 'line-through text-slate-400' : 'text-slate-100'}`}>
                  {ann.title}
                </div>
                <div className="font-mono text-[10px] text-cyan-400 truncate">
                  {ann.category} · {ann.severity} · {ann.targetLabel}
                </div>
              </button>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateAnnotations(
                      annotations.map((x) =>
                        x.id === ann.id ? { ...x, status: x.status === 'resolved' ? 'open' : 'resolved' } : x,
                      ),
                    )
                  }
                  className="rounded border border-slate-700 bg-slate-800 p-1 hover:bg-slate-700"
                  title={ann.status === 'resolved' ? 'Reopen note' : 'Mark resolved'}
                >
                  <Check className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateAnnotations(annotations.filter((x) => x.id !== ann.id))}
                  className="rounded border border-slate-700 bg-slate-800 p-1 text-rose-300 hover:bg-rose-950/60"
                  title="Delete note"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
            {ann.note && <p className="mt-1 text-[11px] text-slate-300 leading-snug">{ann.note}</p>}
          </div>
        ))}
        {!filtered.length && (
          <div className="rounded border border-dashed border-slate-800 p-4 text-center text-[11px] text-slate-500">
            No review annotations yet. Select a component or pin and click Add.
          </div>
        )}
      </div>
    </div>
  );
}
