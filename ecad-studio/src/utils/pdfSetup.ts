import * as pdfjsLib from 'pdfjs-dist';
import * as pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs';

// Register PDF.js worker in-process so file:// and air-gapped environments
// never fail on blocked cross-origin module Worker fetches.
(globalThis as Record<string, unknown>).pdfjsWorker = pdfjsWorker;

export { pdfjsLib };
export type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
