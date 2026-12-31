import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import {
  getCurrentDialog,
  registerDialogHost,
  resolveCurrentDialog,
  subscribeDialog,
  type ActiveDialog,
} from '../utils/dialogService';

/**
 * Global focus-trapped, non-blocking replacement for `window.confirm()` and
 * `window.prompt()`. Mount once inside `AppGlobalOverlays`.
 */
export function ConfirmDialogHost() {
  const [dialog, setDialog] = useState<ActiveDialog | null>(() => getCurrentDialog());
  const [promptValue, setPromptValue] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const confirmBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const unregister = registerDialogHost();
    const unsubscribe = subscribeDialog((next) => setDialog(next));
    return () => {
      unsubscribe();
      unregister();
    };
  }, []);

  useEffect(() => {
    if (!dialog) return;
    if (dialog.kind === 'prompt') {
      setPromptValue(dialog.initialValue);
      window.setTimeout(() => inputRef.current?.focus(), 0);
    } else {
      window.setTimeout(() => confirmBtnRef.current?.focus(), 0);
    }
  }, [dialog]);

  useFocusTrap(dialogRef, dialog !== null);

  useEffect(() => {
    if (!dialog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        resolveCurrentDialog(dialog.kind === 'confirm' ? false : null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [dialog]);

  if (!dialog) return null;

  const isConfirm = dialog.kind === 'confirm';
  const isDanger = isConfirm && dialog.tone === 'danger';
  const titleId = `pcbDialogTitle-${dialog.id}`;
  const descId = `pcbDialogDesc-${dialog.id}`;

  const handleCancel = () => resolveCurrentDialog(isConfirm ? false : null);
  const handleConfirm = () => resolveCurrentDialog(isConfirm ? true : promptValue);

  return (
    <div
      ref={dialogRef}
      role={isConfirm ? 'alertdialog' : 'dialog'}
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descId}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCancel();
      }}
    >
      <div className="w-full max-w-md rounded-lg border border-slate-700 bg-slate-900 p-5 text-xs text-slate-200 shadow-2xl">
        <div className="mb-2.5 flex items-start justify-between gap-3">
          <h2 id={titleId} className="text-sm font-semibold text-slate-100">
            {dialog.title}
          </h2>
          <button
            type="button"
            onClick={handleCancel}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p id={descId} className="whitespace-pre-line leading-relaxed text-slate-300">
          {dialog.message}
        </p>

        {dialog.kind === 'prompt' ? (
          <form
            className="mt-3 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              handleConfirm();
            }}
          >
            <input
              ref={inputRef}
              type="text"
              value={promptValue}
              onChange={(e) => setPromptValue(e.target.value)}
              placeholder={dialog.placeholder}
              aria-label={dialog.title}
              className="w-full rounded border border-slate-600 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={handleCancel}
                className="rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
              >
                {dialog.cancelLabel}
              </button>
              <button
                type="submit"
                className="rounded bg-cyan-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-cyan-500"
              >
                {dialog.confirmLabel}
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={handleCancel}
              className="rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
            >
              {dialog.cancelLabel}
            </button>
            <button
              ref={confirmBtnRef}
              type="button"
              onClick={handleConfirm}
              className={
                isDanger
                  ? 'rounded bg-rose-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-600'
                  : 'rounded bg-cyan-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-cyan-500'
              }
            >
              {dialog.confirmLabel}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
