import { useRef } from 'react';
import { X } from 'lucide-react';
import { useFocusTrap } from '../hooks/useFocusTrap';

export interface AboutModalProps {
  open: boolean;
  onClose: () => void;
}

export function AboutModal({ open, onClose }: AboutModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open);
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
      <div className="w-full max-w-lg rounded-lg border border-slate-700 bg-slate-900 p-5 text-xs text-slate-200 shadow-2xl">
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
            <strong className="text-slate-100">EdgedUp/boardui</strong> (v1.2.0). No board files leave
            your machine unless you explicitly opt into fetching KiCad 3D models from GitLab.
          </p>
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
              <strong className="text-cyan-300">KiCad 3D Libraries (optional)</strong> — Disabled by
              default to keep the app air-gapped. When opted in, models come from gitlab.com under{' '}
              <span className="font-mono">CC-BY-SA 4.0</span> with design exception.
            </div>
            <div>
              <strong className="text-cyan-300">Bundled Samples</strong> — Open-licensed boards from
              boardui&apos;s <code>spec/samples/</code> (see LICENSE files under{' '}
              <code>./samples/</code>).
            </div>
          </div>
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
