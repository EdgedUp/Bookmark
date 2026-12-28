import { normalizeIpc2581Compatibility } from '../../core/ipc2581Compatibility';
import { sanitizeIpc2581Stackup } from '../../core/ipcStackupSanitizer';
import { parseIpc2581Geometry, type IpcBoardGeometry } from '../../core/ipcGeometryParser';
import { parseIpc2581Stackup, type IpcStackupData } from '../../core/ipcStackupParser';
import { createXmlTokenStream } from '../../core/ipcXmlScanner';
import { computeBoardDiff, type BoardDiffReport } from './boardDiffEngine';

export interface DiffWorkerRequest {
  id: number;
  revAName: string;
  revAGeom: IpcBoardGeometry;
  revAStackup: IpcStackupData | null;
  revBName: string;
  revBXml: string;
  rasterSize?: number;
}

export interface DiffWorkerResponse {
  id: number;
  report?: BoardDiffReport;
  error?: string;
}

const workerSelf = self as unknown as {
  postMessage: (msg: DiffWorkerResponse, transfer?: Transferable[]) => void;
  addEventListener: typeof self.addEventListener;
};

workerSelf.addEventListener('message', (event: MessageEvent<DiffWorkerRequest>) => {
  const { id, revAName, revAGeom, revAStackup, revBName, revBXml, rasterSize } = event.data;
  try {
    const compat = normalizeIpc2581Compatibility(revBXml);
    const sanitized = sanitizeIpc2581Stackup(compat.xml);
    const cleanRevBXml = sanitized.xml;
    // Shared stream bound to the rewritten (compat + sanitized) string.
    const tokenStream = createXmlTokenStream(cleanRevBXml);
    const revBGeom = parseIpc2581Geometry(tokenStream);
    const revBStackup = parseIpc2581Stackup(tokenStream);
    const report = computeBoardDiff(
      revAName,
      revAGeom,
      revAStackup,
      revBName,
      revBGeom,
      revBStackup,
      rasterSize ?? 512,
    );
    const transfers = report.layerRasters.map((r) => r.rgba.buffer as ArrayBuffer);
    workerSelf.postMessage({ id, report }, transfers);
  } catch (err) {
    workerSelf.postMessage({
      id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});
