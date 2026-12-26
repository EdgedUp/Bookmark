import {
  handleBoardParseRequest,
  type BoardParseStage,
  type BoardParseWorkerRequest,
  type BoardParseWorkerResponse,
} from './boardParseHandler';

export type { BoardParseStage, BoardParseWorkerRequest, BoardParseWorkerResponse };

interface WorkerScope {
  postMessage: (msg: BoardParseWorkerResponse) => void;
  addEventListener: typeof self.addEventListener;
}

const workerSelf = self as unknown as WorkerScope;

workerSelf.addEventListener('message', (event: MessageEvent<BoardParseWorkerRequest>) => {
  handleBoardParseRequest(event.data, (msg) => workerSelf.postMessage(msg));
});
