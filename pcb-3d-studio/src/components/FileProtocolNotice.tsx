import { AlertTriangle } from 'lucide-react';

export function FileProtocolNotice() {
  return (
    <div
      id="fileProtocolNotice"
      role="alert"
      className="m-4 max-w-xl rounded-lg border border-amber-500/40 bg-amber-950/40 p-5 text-sm text-amber-100 shadow-lg"
    >
      <div className="mb-2 flex items-center gap-2 font-semibold text-amber-300">
        <AlertTriangle className="h-5 w-5" />
        <span>Board loading is unavailable over file:// — serve over HTTP</span>
      </div>
      <p className="text-xs leading-relaxed text-amber-100/90">
        Browsers block ES module Web Workers and sibling <code>.wasm</code> fetches on{' '}
        <code>file://</code> URLs for security, and this viewer has no main-thread
        board-load fallback: IPC-2581, sample, and GLB loads are refused from disk.
        Serve the site locally over HTTP for full speed and 3D WASM loading:
      </p>
      <pre className="mt-3 rounded bg-slate-950/90 p-2.5 font-mono text-xs text-cyan-300">
        npm run serve{'\n'}
        # or:{'\n'}
        npm run serve:static
      </pre>
      <p className="mt-2 text-[11px] text-amber-200/80">
        Then open <code>pcb-3d-viewer/index.html</code> from localhost (or visit the deployed GitHub Pages site).
      </p>
    </div>
  );
}
