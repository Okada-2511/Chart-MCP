import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export const SAFE_CHART_FILENAME_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(png|svg)$/i;

export interface StoredChart {
  filename: string;
  filePath: string;
  format: 'png' | 'svg';
}

export interface ChartStore {
  save(content: Uint8Array | string, format: 'png' | 'svg'): Promise<StoredChart>;
  read(filename: string): Promise<{ data: Buffer; format: 'png' | 'svg' } | null>;
  cleanupExpired(nowMs?: number): Promise<number>;
  dispose(): void;
}

export class LocalDiskChartStore implements ChartStore {
  private readonly ttlMs: number;
  private readonly cleanupTimer: ReturnType<typeof setInterval>;

  constructor(
    private readonly outputDir: string,
    ttlMinutes: number,
  ) {
    this.ttlMs = ttlMinutes * 60_000;
    const intervalMs = Math.min(Math.max(ttlMinutes * 15_000, 30_000), 10 * 60_000);
    this.cleanupTimer = setInterval(() => {
      void this.cleanupExpired().catch(() => {});
    }, intervalMs);
    this.cleanupTimer.unref();
  }

  public async save(content: Uint8Array | string, format: 'png' | 'svg'): Promise<StoredChart> {
    await fs.mkdir(this.outputDir, { recursive: true });
    const filename = `${crypto.randomUUID()}.${format}`;
    const filePath = path.join(this.outputDir, filename);
    if (typeof content === 'string') {
      await fs.writeFile(filePath, content, 'utf8');
    } else {
      await fs.writeFile(filePath, content);
    }
    return { filename, filePath, format };
  }

  public async read(filename: string): Promise<{ data: Buffer; format: 'png' | 'svg' } | null> {
    if (!SAFE_CHART_FILENAME_REGEX.test(filename)) {
      return null;
    }
    const resolvedDir = path.resolve(this.outputDir);
    const targetPath = path.resolve(resolvedDir, filename);
    if (!targetPath.startsWith(resolvedDir + path.sep)) {
      return null;
    }

    try {
      const stat = await fs.stat(targetPath);
      if (Date.now() - stat.mtimeMs > this.ttlMs) {
        await fs.unlink(targetPath).catch(() => {});
        return null;
      }
      const data = await fs.readFile(targetPath);
      const format = filename.endsWith('.svg') ? 'svg' : 'png';
      return { data, format };
    } catch {
      return null;
    }
  }

  public async cleanupExpired(nowMs = Date.now()): Promise<number> {
    let entries: string[];
    try {
      entries = await fs.readdir(this.outputDir);
    } catch {
      return 0;
    }

    let removed = 0;
    for (const entry of entries) {
      if (!SAFE_CHART_FILENAME_REGEX.test(entry)) continue;
      const fullPath = path.join(this.outputDir, entry);
      try {
        const stat = await fs.stat(fullPath);
        if (nowMs - stat.mtimeMs >= this.ttlMs) {
          await fs.unlink(fullPath);
          removed += 1;
        }
      } catch {
        // file may have been removed concurrently
      }
    }
    return removed;
  }

  public dispose(): void {
    clearInterval(this.cleanupTimer);
  }
}
