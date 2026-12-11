import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocalDiskChartStore } from '../src/storage/chartStore.js';

describe('LocalDiskChartStore', () => {
  const tempDirs: string[] = [];

  async function makeTempDir(): Promise<string> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'chart-mcp-store-'));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(async () => {
    vi.useRealTimers();
    for (const dir of tempDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('saves and reads PNG and SVG files cleanly', async () => {
    const dir = await makeTempDir();
    const store = new LocalDiskChartStore(dir, 10);
    try {
      const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const savedPng = await store.save(pngBytes, 'png');
      const readPng = await store.read(savedPng.filename);
      expect(readPng).not.toBeNull();
      expect(readPng!.format).toBe('png');
      expect(Buffer.compare(readPng!.data, Buffer.from(pngBytes))).toBe(0);

      const savedSvg = await store.save('<svg></svg>', 'svg');
      const readSvg = await store.read(savedSvg.filename);
      expect(readSvg).not.toBeNull();
      expect(readSvg!.format).toBe('svg');
      expect(readSvg!.data.toString('utf8')).toBe('<svg></svg>');
    } finally {
      store.dispose();
    }
  });

  it('rejects path traversal and non-UUID filenames', async () => {
    const dir = await makeTempDir();
    const store = new LocalDiskChartStore(dir, 10);
    try {
      expect(await store.read('../../package.json')).toBeNull();
      expect(await store.read('../evil.png')).toBeNull();
      expect(await store.read('not-a-uuid.png')).toBeNull();
      expect(await store.read('%2e%2e%2fsecret.png')).toBeNull();
    } finally {
      store.dispose();
    }
  });

  it('cleans up expired files based on TTL using fake timers', async () => {
    vi.useFakeTimers();
    const startTime = new Date('2026-01-01T00:00:00Z');
    vi.setSystemTime(startTime);

    const dir = await makeTempDir();
    const store = new LocalDiskChartStore(dir, 5); // 5 minutes TTL
    try {
      const saved = await store.save('<svg></svg>', 'svg');
      // Set file mtime explicitly to startTime so cleanupExpired is deterministic
      await fs.utimes(saved.filePath, startTime, startTime);

      // Before TTL (4 minutes later) -> should NOT be removed
      vi.advanceTimersByTime(4 * 60_000);
      expect(await store.cleanupExpired(Date.now())).toBe(0);
      expect(await store.read(saved.filename)).not.toBeNull();

      // After TTL (2 more minutes = 6 minutes total) -> expired file is removed
      vi.advanceTimersByTime(2 * 60_000);
      await store.cleanupExpired(Date.now());
      expect(await store.read(saved.filename)).toBeNull();
    } finally {
      store.dispose();
    }
  });
});
