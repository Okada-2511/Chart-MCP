import { parentPort } from 'node:worker_threads';
import { renderOptionSync, type RenderJobInput } from './renderCore.js';

interface WorkerRequest {
  id: number;
  job: RenderJobInput;
}

if (!parentPort) {
  throw new Error('renderWorker must be executed inside a worker_threads Worker.');
}

parentPort.on('message', (msg: WorkerRequest) => {
  try {
    const result = renderOptionSync(msg.job);
    parentPort!.postMessage({
      id: msg.id,
      ok: true,
      result,
    });
  } catch (err) {
    parentPort!.postMessage({
      id: msg.id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});
