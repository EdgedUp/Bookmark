import { Suspense, lazy } from 'react';
import { ErrorBoundary, scrubErrorMessage } from './ErrorBoundary';
import { ConfirmDialogHost } from './ConfirmDialogHost';
import type { ConversionDiagnosticBundle } from '../core/conversionDiagnostics';
import { exportVaultBundle, type VaultSnapshot } from '../plugins/models/modelVault';
import { downloadTextFile } from '../utils/exportPipeline';
import type { CommandPaletteProps } from '../plugins/search/CommandPalette';
import { resolveToastDisplay, type ToastItem } from '../utils/toastQueue';
import { useViewerStore } from '../state/viewerStore';
import type { TutorialActionHandlers } from '../plugins/tutorials/TutorialsModal';

const WarningsDebugPanel = lazy(() =>
  import('./WarningsDebugPanel').then((m) => ({ default: m.WarningsDebugPanel })),
);
const CommandPalette = lazy(() =>
  import('../plugins/search/CommandPalette').then((m) => ({ default: m.CommandPalette })),
);
const AboutModal = lazy(() =>
  import('./AboutModal').then((m) => ({ default: m.AboutModal })),
);
const TutorialsModal = lazy(() =>
  import('../plugins/tutorials/TutorialsModal').then((m) => ({ default: m.TutorialsModal })),
);

function OverlayFallback({ label }: { label: string }) {
  return (
    <div className="flex h-full items-center justify-center p-6 text-xs text-slate-400">
      {label}
    </div>
  );
}

export interface VaultExportConfirmState {
  snapshot: VaultSnapshot;
  warning: string;
}

export interface AppGlobalOverlaysProps {
  warningsPanelOpen: boolean;
  onCloseWarningsPanel: () => void;
  conversionDiagnostics: ConversionDiagnosticBundle | null;
  rawXmlText: string | null;
  commandPaletteOpen: boolean;
  commandEntries: CommandPaletteProps['entries'];
  onDispatchSuperCommand: CommandPaletteProps['onDispatchSuperCommand'];
  onCloseCommandPalette: () => void;
  aboutOpen: boolean;
  onCloseAbout: () => void;
  tutorialActions?: TutorialActionHandlers;
  vaultExportConfirm: VaultExportConfirmState | null;
  onClearVaultExportConfirm: () => void;
  toastMessage: string | null;
  /** Toast queue (Batch 1B); falls back to toastMessage if absent. */
  toasts?: ToastItem[];
  onDismissToast?: (id: number) => void;
  onToast: (msg: string) => void;
}

export function AppGlobalOverlays({
  warningsPanelOpen,
  onCloseWarningsPanel,
  conversionDiagnostics,
  rawXmlText,
  commandPaletteOpen,
  commandEntries,
  onDispatchSuperCommand,
  onCloseCommandPalette,
  aboutOpen,
  onCloseAbout,
  tutorialActions,
  vaultExportConfirm,
  onClearVaultExportConfirm,
  toastMessage,
  toasts,
  onDismissToast,
  onToast,
}: AppGlobalOverlaysProps) {
  const tutorialsOpen = useViewerStore((s) => s.tutorialsOpen);
  return (
    <>
      {warningsPanelOpen && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-slate-950/60"
          role="dialog"
          aria-modal="true"
          aria-label="Warning Debugger"
        >
          <button
            type="button"
            aria-label="Close Warning Debugger backdrop"
            className="min-w-0 flex-1 cursor-default"
            onClick={onCloseWarningsPanel}
          />
          <aside className="h-full w-full max-w-2xl overflow-y-auto border-l border-slate-700 bg-slate-950 p-3 shadow-2xl">
            <ErrorBoundary label="Warning Debugger" variant="panel" resetKey={String(warningsPanelOpen)}>
              <Suspense fallback={<OverlayFallback label="Loading diagnostics…" />}>
                <WarningsDebugPanel
                  bundle={conversionDiagnostics}
                  rawXmlText={rawXmlText}
                  variant="drawer"
                  onClose={onCloseWarningsPanel}
                  onToast={onToast}
                />
              </Suspense>
            </ErrorBoundary>
          </aside>
        </div>
      )}

      {commandPaletteOpen && (
        <ErrorBoundary
          label="Command Palette"
          variant="silent"
          resetKey={String(commandPaletteOpen)}
          onError={(err) => onToast(`Command Palette failed: ${scrubErrorMessage(err.message)}`)}
        >
          <Suspense fallback={null}>
            <CommandPalette
              open={commandPaletteOpen}
              entries={commandEntries}
              onDispatchSuperCommand={onDispatchSuperCommand}
              onClose={onCloseCommandPalette}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {aboutOpen && (
        <ErrorBoundary
          label="About modal"
          variant="silent"
          resetKey={String(aboutOpen)}
          onError={(err) => onToast(`About modal failed: ${scrubErrorMessage(err.message)}`)}
        >
          <Suspense fallback={null}>
            <AboutModal open={aboutOpen} onClose={onCloseAbout} />
          </Suspense>
        </ErrorBoundary>
      )}

      {tutorialsOpen && tutorialActions && (
        <ErrorBoundary
          label="Tutorials & Field Guide"
          variant="silent"
          resetKey={String(tutorialsOpen)}
          onError={(err) => onToast(`Tutorials failed: ${scrubErrorMessage(err.message)}`)}
        >
          <Suspense fallback={null}>
            <TutorialsModal
              open={tutorialsOpen}
              onClose={() => useViewerStore.getState().setTutorialsOpen(false)}
              actions={tutorialActions}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {vaultExportConfirm && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="vaultExportConfirmTitle"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              onClearVaultExportConfirm();
            } else if (e.key === 'Tab') {
              const buttons = [...e.currentTarget.querySelectorAll('button')] as HTMLButtonElement[];
              if (buttons.length === 2) {
                const active = document.activeElement;
                if (e.shiftKey && active === buttons[0]) {
                  e.preventDefault();
                  buttons[1].focus();
                } else if (!e.shiftKey && active === buttons[1]) {
                  e.preventDefault();
                  buttons[0].focus();
                }
              }
            }
          }}
        >
          <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-4 text-xs text-slate-200 shadow-2xl">
            <h2 id="vaultExportConfirmTitle" className="text-sm font-semibold text-slate-100">
              Confirm Large Embedded Export
            </h2>
            <p className="mt-2 leading-relaxed text-slate-300">{vaultExportConfirm.warning}</p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                autoFocus
                className="rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-slate-200 hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                onClick={onClearVaultExportConfirm}
              >
                Cancel
              </button>
              <button
                type="button"
                className="rounded border border-cyan-600 bg-cyan-600/80 px-3 py-1.5 font-medium text-white hover:bg-cyan-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                onClick={() => {
                  const snap = vaultExportConfirm.snapshot;
                  onClearVaultExportConfirm();
                  void exportVaultBundle(snap, { includeBinaries: true })
                    .then((result) => {
                      downloadTextFile(result.text, 'pcb3d-model-vault-embedded.json', 'application/json');
                      onToast(
                        `Exported vault bundle with embedded model binaries (${(result.estimate.estimatedTotalBytes / 1048576).toFixed(1)} MB). Keep it private.`,
                      );
                    })
                    .catch((err) =>
                      onToast(`Embedded bundle export failed: ${err instanceof Error ? err.message : String(err)}`),
                    );
                }}
              >
                Export Anyway
              </button>
            </div>
          </div>
        </div>
      )}

      {resolveToastDisplay(toasts, toastMessage) === 'queue' && toasts ? (
        <div
          id="pcbToast" data-testid="pcb-toast-queue"
          className="fixed right-3 top-14 z-50 flex w-[min(360px,calc(100vw-1.5rem))] flex-col gap-1.5 sm:bottom-4 sm:right-4 sm:top-auto sm:w-[min(360px,calc(100vw-2rem))]"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              data-toast-kind={toast.kind}
              role={toast.kind === 'error' ? 'alert' : 'status'}
              aria-live={toast.kind === 'error' ? 'assertive' : 'polite'}
              className={`flex items-start gap-2 rounded-lg border px-3.5 py-2 text-xs shadow-2xl ${
                toast.kind === 'error'
                  ? 'border-rose-600 bg-rose-950/95 text-rose-100'
                  : toast.kind === 'warn'
                    ? 'border-amber-600 bg-amber-950/95 text-amber-100'
                    : 'border-cyan-500/50 bg-slate-900/95 text-slate-100'
              }`}
            >
              <span className="min-w-0 flex-1">{toast.msg}</span>
              {toast.action && (
                <button
                  type="button"
                  data-testid="toast-action-btn"
                  className="shrink-0 rounded border border-current px-1.5 py-0.5 font-semibold hover:bg-slate-700/60"
                  onClick={() => {
                    toast.action?.onClick();
                    onDismissToast?.(toast.id);
                  }}
                >
                  {toast.action.label}
                </button>
              )}
              <button
                type="button"
                aria-label="Dismiss notification"
                className="shrink-0 rounded px-1 leading-none hover:bg-slate-700/60"
                onClick={() => onDismissToast?.(toast.id)}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      ) : resolveToastDisplay(toasts, toastMessage) === 'legacy' ? (
        <div
          id="pcbToast"
          role="status"
          aria-live="polite"
          className="fixed right-3 top-14 z-50 rounded-lg border border-cyan-500/40 bg-slate-900/95 px-3.5 py-2 text-xs text-slate-100 shadow-2xl sm:bottom-4 sm:right-4 sm:top-auto"
        >
          {toastMessage}
        </div>
      ) : null}
      <ConfirmDialogHost />
    </>
  );
}
