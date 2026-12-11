import { Worker } from 'node:worker_threads';
import { renderOptionSync, type RenderJobInput, type RenderJobOutput } from './renderCore.js';

export interface ChartRenderer {
  render(job: RenderJobInput): Promise<RenderJobOutput>;
  close(): Promise<void>;
}

export class InProcessRenderer implements ChartRenderer {
  public async render(job: RenderJobInput): Promise<RenderJobOutput> {
    return renderOptionSync(job);
  }

  public async close(): Promise<void> {
    // Nothing to terminate
  }
}

export interface RenderPoolOptions {
  concurrency: number;
  maxQueueSize: number;
  timeoutMs: number;
}

interface QueuedTask {
  id: number;
  job: RenderJobInput;
  resolve: (value: RenderJobOutput) => void;
  reject: (reason: Error) => void;
}

interface WorkerSlot {
  worker: Worker;
  busy: boolean;
  currentTask: QueuedTask | null;
  timeoutHandle: ReturnType<typeof setTimeout> | null;
}

interface WorkerResponse {
  id: number;
  ok: boolean;
  result?: RenderJobOutput;
  error?: string;
}

export class RenderQueueFullError extends Error {
  constructor(maxQueueSize: number) {
    super(`Render queue is full (max ${maxQueueSize} pending jobs). Please retry shortly.`);
    this.name = 'RenderQueueFullError';
  }
}

export class RenderTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Chart rendering exceeded timeout of ${timeoutMs}ms and was terminated.`);
    this.name = 'RenderTimeoutError';
  }
}

export class RenderPool implements ChartRenderer {
  private readonly slots: WorkerSlot[] = [];
  private readonly queue: QueuedTask[] = [];
  private nextTaskId = 1;
  private closed = false;

  constructor(private readonly options: RenderPoolOptions) {
    for (let i = 0; i < options.concurrency; i++) {
      this.slots.push(this.createSlot());
    }
  }

  private spawnWorker(): Worker {
    const isTsRuntime = import.meta.url.endsWith('.ts');
    const workerUrl = new URL(isTsRuntime ? './renderWorker.ts' : './renderWorker.js', import.meta.url);
    return new Worker(workerUrl, isTsRuntime ? { execArgv: ['--import', 'tsx'] } : undefined);
  }

  private createSlot(): WorkerSlot {
    const worker = this.spawnWorker();
    const slot: WorkerSlot = {
      worker,
      busy: false,
      currentTask: null,
      timeoutHandle: null,
    };
    this.attachWorkerListeners(slot);
    return slot;
  }

  private attachWorkerListeners(slot: WorkerSlot): void {
    slot.worker.on('message', (msg: WorkerResponse) => {
      const task = slot.currentTask;
      if (!task || task.id !== msg.id) return;

      if (slot.timeoutHandle) {
        clearTimeout(slot.timeoutHandle);
        slot.timeoutHandle = null;
      }
      slot.currentTask = null;
      slot.busy = false;

      if (msg.ok && msg.result) {
        task.resolve(msg.result);
      } else {
        task.reject(new Error(msg.error ?? 'Unknown worker render error'));
      }

      this.dispatchNext();
    });

    slot.worker.on('error', (err) => {
      this.handleWorkerFailure(slot, err instanceof Error ? err : new Error(String(err)));
    });

    slot.worker.on('exit', (code) => {
      if (this.closed) return;
      if (slot.currentTask) {
        this.handleWorkerFailure(slot, new Error(`Render worker exited unexpectedly with code ${code}`));
      } else if (code !== 0) {
        this.replaceWorker(slot);
      }
    });
  }

  private handleWorkerFailure(slot: WorkerSlot, err: Error): void {
    const task = slot.currentTask;
    if (slot.timeoutHandle) {
      clearTimeout(slot.timeoutHandle);
      slot.timeoutHandle = null;
    }
    slot.currentTask = null;
    slot.busy = false;

    if (task) {
      task.reject(err);
    }

    if (!this.closed) {
      this.replaceWorker(slot);
      this.dispatchNext();
    }
  }

  private replaceWorker(slot: WorkerSlot): void {
    slot.worker.removeAllListeners();
    void slot.worker.terminate().catch(() => {});
    slot.worker = this.spawnWorker();
    this.attachWorkerListeners(slot);
  }

  public render(job: RenderJobInput): Promise<RenderJobOutput> {
    if (this.closed) {
      return Promise.reject(new Error('RenderPool has been shut down.'));
    }

    if (this.queue.length >= this.options.maxQueueSize) {
      return Promise.reject(new RenderQueueFullError(this.options.maxQueueSize));
    }

    return new Promise<RenderJobOutput>((resolve, reject) => {
      const task: QueuedTask = {
        id: this.nextTaskId++,
        job,
        resolve,
        reject,
      };
      this.queue.push(task);
      this.dispatchNext();
    });
  }

  private dispatchNext(): void {
    if (this.closed || this.queue.length === 0) return;
    const freeSlot = this.slots.find((s) => !s.busy);
    if (!freeSlot) return;

    const task = this.queue.shift()!;
    freeSlot.busy = true;
    freeSlot.currentTask = task;

    freeSlot.timeoutHandle = setTimeout(() => {
      if (freeSlot.currentTask?.id !== task.id) return;
      freeSlot.currentTask = null;
      freeSlot.busy = false;
      freeSlot.timeoutHandle = null;
      this.replaceWorker(freeSlot);
      task.reject(new RenderTimeoutError(this.options.timeoutMs));
      this.dispatchNext();
    }, this.options.timeoutMs);
    freeSlot.timeoutHandle.unref();

    freeSlot.worker.postMessage({ id: task.id, job: task.job });
  }

  public async close(): Promise<void> {
    this.closed = true;
    while (this.queue.length > 0) {
      const pending = this.queue.shift()!;
      pending.reject(new Error('RenderPool closed before task started.'));
    }
    await Promise.all(
      this.slots.map(async (slot) => {
        if (slot.timeoutHandle) {
          clearTimeout(slot.timeoutHandle);
          slot.timeoutHandle = null;
        }
        if (slot.currentTask) {
          slot.currentTask.reject(new Error('RenderPool closed while task was running.'));
          slot.currentTask = null;
        }
        slot.worker.removeAllListeners();
        await slot.worker.terminate();
      }),
    );
  }
}
