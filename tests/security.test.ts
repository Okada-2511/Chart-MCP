import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { assertSafeNetworkConfig, loadConfig } from '../src/config.js';
import { createApp, type AppInstance } from '../src/app.js';

describe('Network security, authentication & headers', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    for (const fn of cleanups.splice(0)) {
      await fn();
    }
  });

  async function startTestServer(envOverrides: NodeJS.ProcessEnv = {}) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'chart-mcp-sec-'));
    const config = loadConfig({
      HOST: '127.0.0.1',
      PORT: '0',
      CHART_OUTPUT_DIR: dir,
      LOG_LEVEL: 'error',
      ...envOverrides,
    });
    const instance: AppInstance = createApp(config);
    const server = http.createServer(instance.app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Failed to bind port');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    cleanups.push(async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await instance.close();
      await fs.rm(dir, { recursive: true, force: true });
    });

    return { baseUrl, instance };
  }

  it('refuses non-loopback bind without MCP_API_KEY unless explicitly overridden', () => {
    const unsafeCfg = loadConfig({ HOST: '0.0.0.0', PORT: '3000' });
    expect(() => assertSafeNetworkConfig(unsafeCfg)).toThrow(/Refusing to bind/);

    const safeRemoteCfg = loadConfig({ HOST: '0.0.0.0', PORT: '3000', MCP_API_KEY: 'secret-123' });
    expect(assertSafeNetworkConfig(safeRemoteCfg).warning).toBeUndefined();

    const overriddenCfg = loadConfig({
      HOST: '0.0.0.0',
      PORT: '3000',
      ALLOW_UNAUTHENTICATED_REMOTE: 'true',
    });
    expect(assertSafeNetworkConfig(overriddenCfg).warning).toContain('WITHOUT MCP_API_KEY');

    const localCfg = loadConfig({ HOST: '127.0.0.1', PORT: '3000' });
    expect(assertSafeNetworkConfig(localCfg).warning).toBeUndefined();
  });

  it('auto-configures allowedHosts, publicBaseUrl, and tmpdir when VERCEL=1', () => {
    const vercelCfg = loadConfig({
      VERCEL: '1',
      VERCEL_URL: 'chartmcp-preview.vercel.app',
      VERCEL_PROJECT_PRODUCTION_URL: 'chartmcp.vercel.app',
    });
    expect(vercelCfg.publicBaseUrl).toBe('https://chartmcp.vercel.app');
    expect(vercelCfg.allowedHosts).toContain('chartmcp.vercel.app');
    expect(vercelCfg.allowedHosts).toContain('chartmcp-preview.vercel.app');
    expect(vercelCfg.chartOutputDir).toContain('chart-mcp-output');
  });

  it('enforces Bearer API key (missing -> 401, wrong -> 401, valid -> passes auth)', async () => {
    const { baseUrl } = await startTestServer({ MCP_API_KEY: 'super-secret-token' });

    const missing = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    expect(missing.status).toBe(401);

    const wrong = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer wrong-token',
      },
      body: '{}',
    });
    expect(wrong.status).toBe(401);

    // Valid token passes auth (GET /mcp returns 405 from stateless handler, NOT 401)
    const valid = await fetch(`${baseUrl}/mcp`, {
      method: 'GET',
      headers: {
        Authorization: 'Bearer super-secret-token',
      },
    });
    expect(valid.status).toBe(405);
  });

  it('blocks disallowed Origin headers (DNS rebinding / CSRF guard)', async () => {
    const { baseUrl } = await startTestServer();

    const evilOrigin = await fetch(`${baseUrl}/health`, {
      headers: { Origin: 'https://evil-attacker.example' },
    });
    expect(evilOrigin.status).toBe(403);

    const localOrigin = await fetch(`${baseUrl}/health`, {
      headers: { Origin: 'http://localhost:5173' },
    });
    expect(localOrigin.status).toBe(200);
    expect(localOrigin.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
  });

  it('protects /charts/:filename against path traversal and sets SVG sandbox CSP', async () => {
    const { baseUrl, instance } = await startTestServer();

    const traversal = await fetch(`${baseUrl}/charts/..%2F..%2Fpackage.json`);
    expect([400, 404]).toContain(traversal.status);

    const invalidName = await fetch(`${baseUrl}/charts/not-a-uuid.png`);
    expect(invalidName.status).toBe(400);

    const savedSvg = await instance.chartStore.save('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'svg');
    const svgRes = await fetch(`${baseUrl}/charts/${savedSvg.filename}`);
    expect(svgRes.status).toBe(200);
    expect(svgRes.headers.get('content-type')).toContain('image/svg+xml');
    expect(svgRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(svgRes.headers.get('content-security-policy')).toContain('sandbox');
  });
});
