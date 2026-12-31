import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Trash2, X } from 'lucide-react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import {
  clearAllAppSavedData,
  getLocalStorageUsageSummary,
  SHARED_CROSS_APP_STORAGE_KEYS,
  type LocalStorageUsageSummary,
} from '../utils/appStorage';
import {
  ANALYSIS_IDB_MAX_BYTES,
  ANALYSIS_IDB_MAX_ENTRIES,
  closeAnalysisCacheConnection,
  getAnalysisCacheStats,
  type AnalysisCacheStats,
} from '../core/analysisIdbCache';
import { closeKicadCacheConnection } from '../plugins/models/kicadIdbCache';
import { useViewerStore } from '../state/viewerStore';

export interface AboutModalProps {
  open: boolean;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AboutModal({ open, onClose }: AboutModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open);

  const [cacheStats, setCacheStats] = useState<AnalysisCacheStats | null>(null);
  const [lsStats, setLsStats] = useState<LocalStorageUsageSummary | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [includeSharedKeys, setIncludeSharedKeys] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [needsReload, setNeedsReload] = useState(false);

  const refreshStats = useCallback(async () => {
    setLsStats(getLocalStorageUsageSummary());
    // avoidCreate: measuring must not recreate a just-cleared database.
    const stats = await getAnalysisCacheStats({ avoidCreate: true });
    setCacheStats(stats);
  }, []);

  useEffect(() => {
    if (!open) {
      setConfirmOpen(false);
      setIncludeSharedKeys(false);
      setStatusMessage(null);
      return;
    }
    void refreshStats();
  }, [open, refreshStats]);

  const handleConfirmClear = useCallback(async () => {
    setClearing(true);
    setStatusMessage(null);
    try {
      const result = await clearAllAppSavedData({
        includeSharedKeys,
        // Close every cached IDB connection or deleteDatabase blocks.
        beforeDeleteDatabases: async () => {
          await closeAnalysisCacheConnection();
          await closeKicadCacheConnection();
        },
      });
      const keyCount = result.localStorage.removedKeys.length;
      const dbCount = result.deletedDatabases.length;
      const cacheCount = result.deletedCaches.length;
      const sharedNote =
        !includeSharedKeys && result.localStorage.skippedSharedKeys.length > 0
          ? ` Preserved ${result.localStorage.skippedSharedKeys.length} shared cross-app key(s).`
          : '';
      const failures: string[] = [];
      if (result.blockedDatabases.length > 0) {
        failures.push(`blocked database(s): ${result.blockedDatabases.join(', ')}`);
      }
      if (result.failedDatabases.length > 0) {
        failures.push(`failed database(s): ${result.failedDatabases.join(', ')}`);
      }
      if (result.failedCaches.length > 0) {
        failures.push(`failed cache(s): ${result.failedCaches.join(', ')}`);
      }
      setConfirmOpen(false);
      setIncludeSharedKeys(false);
      // In-memory annotations/rework/accessories/vault state would
      // resurrect cleared data on the next autosave: reload is required.
      setNeedsReload(true);
      if (failures.length > 0) {
        setStatusMessage(
          `Cleared ${keyCount} saved key(s), ${dbCount} local database(s), and ${cacheCount} app cache(s), ` +
          `but some data could not be deleted (${failures.join('; ')}).${sharedNote} ` +
          'Reload now, then clear again before editing.',
        );
        await refreshStats();
      } else {
        setStatusMessage(
          `Cleared ${keyCount} saved key(s), ${dbCount} local database(s), and ${cacheCount} app cache(s).${sharedNote} Reloading…`,
        );
        window.setTimeout(() => window.location.reload(), 900);
      }
    } finally {
      setClearing(false);
    }
  }, [includeSharedKeys, refreshStats]);

  if (!open) return null;
  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pcbAboutTitle"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border border-slate-700 bg-slate-900 p-5 text-xs text-slate-200 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="pcbAboutTitle" className="text-sm font-semibold text-slate-100">
            About 3D IPC-2581 PCB Viewer
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-2.5 leading-relaxed text-slate-300">
          <p>
            100% client-side IPC-2581 Rev A/B/C (<code>.xml</code> / <code>.cvg</code>) to glTF/GLB
            converter and 3D viewer powered by your fork of{' '}
            <strong className="text-slate-100">EdgedUp/boardui</strong> (v1.2.0). Board files are
            never uploaded; KiCad model lookup (on by default) requests package/model
            names from GitLab — disable it for air-gapped use.
          </p>
          <button
            type="button"
            data-testid="about-open-tutorials"
            onClick={() => {
              onClose();
              useViewerStore.getState().setTutorialsOpen(true);
            }}
            className="flex w-full items-center justify-between gap-2 rounded border border-cyan-500/40 bg-cyan-950/40 px-3 py-2 text-left text-[11px] font-medium text-cyan-100 hover:bg-cyan-950/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <span className="inline-flex items-center gap-2"><BookOpen className="h-4 w-4" /> Interactive Tutorials, Examples &amp; Field Guide</span>
            <kbd className="rounded border border-cyan-500/40 bg-slate-900/70 px-1.5 py-0.5 font-mono text-[10px]">?</kbd>
          </button>
          <div className="rounded border border-slate-800 bg-slate-950/60 p-3 space-y-1.5 text-[11px]">
            <div>
              <strong className="text-cyan-300">boardui</strong> (<code>@boardui/converter</code>,{' '}
              <code>@boardui/viewer</code>, <code>@boardui/models</code>, <code>@boardui/react</code>)
              — Licensed under <span className="font-mono">AGPL-3.0-only</span>.
            </div>
            <div>
              <strong className="text-cyan-300">occt-import-js / OpenCascade</strong> — STEP AP203/214/242
              WebAssembly tessellator, lazy-loaded only when reading STEP files. Licensed under{' '}
              <span className="font-mono">LGPL-2.1</span>.
            </div>
            <div>
              <strong className="text-cyan-300">KiCad 3D Libraries (optional)</strong> — On by
              default; lookup sends package/model names (never board files) to gitlab.com.
              Disable Online KiCad Libraries for air-gapped use. Models are under{' '}
              <span className="font-mono">CC-BY-SA 4.0</span> with design exception.
            </div>
            <div>
              <strong className="text-cyan-300">Bundled Samples</strong> — Open-licensed boards from
              boardui&apos;s <code>spec/samples/</code> (see LICENSE files under{' '}
              <code>./samples/</code>).
            </div>
          </div>

          <section
            aria-labelledby="pcbPrivacyHeading"
            className="rounded border border-slate-800 bg-slate-950/60 p-3 space-y-2 text-[11px]"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 id="pcbPrivacyHeading" className="text-xs font-semibold text-slate-100">
                Data &amp; privacy
              </h3>
              <span className="rounded bg-emerald-950/70 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                Local + optional KiCad lookup
              </span>
            </div>
            <p className="text-slate-300">
              Board files, analysis results, workspaces, annotations, and model vault
              assets stay in your browser and are never uploaded. The one network
              exception is KiCad model lookup (on by default): it requests
              package/model names from gitlab.com. Disable Online KiCad Libraries
              for fully air-gapped use. The suite-wide service-worker cache
              (app assets/samples) is not cleared here.
            </p>
            <ul className="space-y-1 text-slate-300">
              <li className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong className="text-slate-100">IndexedDB analysis cache</strong>{' '}
                  (soft LRU cap: {ANALYSIS_IDB_MAX_ENTRIES}/store, {formatBytes(ANALYSIS_IDB_MAX_BYTES)};
                  a single newest entry may exceed it)
                </span>
                <span className="font-mono text-[10px] text-cyan-300" data-testid="analysis-cache-readout">
                  {cacheStats === null
                    ? 'Measuring…'
                    : !cacheStats.available
                      ? 'Unavailable'
                      : `${formatBytes(cacheStats.totalBytes)} / ${formatBytes(cacheStats.maxBytes)} · ${cacheStats.entryCount} ${cacheStats.entryCount === 1 ? 'entry' : 'entries'}`}
                </span>
              </li>
              <li className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong className="text-slate-100">Workspaces, annotations &amp; prefs</strong>{' '}
                  (browser storage)
                </span>
                <span className="font-mono text-[10px] text-cyan-300" data-testid="local-storage-readout">
                  {lsStats === null
                    ? 'Measuring…'
                    : !lsStats.available
                      ? 'Unavailable'
                      : `${formatBytes(lsStats.appBytes)} · ${lsStats.appKeyCount} ${lsStats.appKeyCount === 1 ? 'key' : 'keys'}`}
                </span>
              </li>
              <li>
                <strong className="text-slate-100">Model vault &amp; 3D caches</strong> (IndexedDB:
                imported models, optional KiCad &amp; STEP mesh caches)
              </li>
            </ul>

            {statusMessage && (
              <div
                role="status"
                className="rounded border border-emerald-800/70 bg-emerald-950/50 px-2.5 py-1.5 text-[11px] text-emerald-200"
              >
                {statusMessage}
                {needsReload && (
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="ml-2 rounded border border-emerald-700/70 px-2 py-0.5 text-[11px] font-medium text-emerald-100 hover:bg-emerald-900/50"
                  >
                    Reload now
                  </button>
                )}
              </div>
            )}

            {!confirmOpen ? (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setStatusMessage(null);
                    setConfirmOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded border border-rose-700/70 bg-rose-950/40 px-2.5 py-1.5 text-[11px] font-medium text-rose-200 hover:bg-rose-900/50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear all saved data…
                </button>
              </div>
            ) : (
              <div className="space-y-2 rounded border border-rose-800/70 bg-rose-950/30 p-2.5">
                <p className="text-rose-100">
                  Delete all saved workspaces, annotations, preferences, cached analyses, model
                  vault data, and app-owned Cache Storage entries for this viewer? Other apps (DLA
                  Finder, Lessons Learned, ECAD Studio) are never touched. The app reloads
                  afterwards so in-memory state cannot resurrect cleared data; unsaved
                  in-memory work will be lost.
                </p>
                <label className="flex items-start gap-2 text-[11px] text-slate-200">
                  <input
                    type="checkbox"
                    checked={includeSharedKeys}
                    onChange={(e) => setIncludeSharedKeys(e.target.checked)}
                    className="mt-0.5 rounded border-slate-600 bg-slate-900"
                  />
                  <span>
                    Also reset shared cross-app keys (
                    {SHARED_CROSS_APP_STORAGE_KEYS.map((key, idx) => (
                      <span key={key}>
                        {idx > 0 ? ', ' : ''}
                        <code>{key}</code>
                      </span>
                    ))}
                    )
                  </span>
                </label>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={clearing}
                    onClick={() => void handleConfirmClear()}
                    className="rounded bg-rose-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-rose-600 disabled:opacity-50"
                  >
                    {clearing ? 'Clearing…' : 'Confirm clear'}
                  </button>
                  <button
                    type="button"
                    disabled={clearing}
                    onClick={() => {
                      setConfirmOpen(false);
                      setIncludeSharedKeys(false);
                    }}
                    className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </section>

          <div className="rounded border border-slate-800 bg-slate-950/60 p-2.5 text-[11px] text-slate-400">
            <strong>Keyboard shortcuts:</strong> <code>T</code> Top · <code>B</code> Bottom ·{' '}
            <code>I</code> Iso · <code>X</code> X-Ray · <code>F</code> Focus · <code>M</code> Measure ·{' '}
            <code>Ctrl+K</code> Command Search · <code>Esc</code> Clear / Close
          </div>
        </div>
      </div>
    </div>
  );
}
