import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { loadConfig } from '../src/config.js';
import { createApp, type AppInstance } from '../src/app.js';

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

describe('Streamable HTTP MCP E2E', () => {
  let tempDir: string;
  let server: http.Server;
  let instance: AppInstance;
  let baseUrl: string;

  beforeAll(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'chart-mcp-e2e-'));
    const tempServer = http.createServer();
    await new Promise<void>((resolve) => tempServer.listen(0, '127.0.0.1', resolve));
    const addr = tempServer.address();
    if (!addr || typeof addr === 'string') throw new Error('Port allocation failed');
    const port = addr.port;
    await new Promise<void>((resolve) => tempServer.close(() => resolve()));

    baseUrl = `http://127.0.0.1:${port}`;
    const config = loadConfig({
      HOST: '127.0.0.1',
      PORT: String(port),
      PUBLIC_BASE_URL: baseUrl,
      CHART_OUTPUT_DIR: tempDir,
      LOG_LEVEL: 'error',
      RENDER_CONCURRENCY: '2',
      RATE_LIMIT_RPM: '200',
    });

    instance = createApp(config);
    server = http.createServer(instance.app);
    await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await instance.close();
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  async function withClient<T>(fn: (client: Client) => Promise<T>): Promise<T> {
    const client = new Client({ name: 'test-client', version: '1.0.0' });
    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`));
    await client.connect(transport);
    try {
      return await fn(client);
    } finally {
      await client.close();
    }
  }

  it('lists all 3 MCP tools via Streamable HTTP', async () => {
    await withClient(async (client) => {
      const { tools } = await client.listTools();
      const names = tools.map((t) => t.name).sort();
      expect(names).toEqual(['list_chart_templates', 'render_chart', 'render_echarts_option']);
    });
  });

  it('renders inline PNG chart and returns valid ImageContent', async () => {
    await withClient(async (client) => {
      const result = await client.callTool({
        name: 'render_chart',
        arguments: {
          type: 'bar',
          title: 'Doanh thu quý 1 (tỷ VNĐ)',
          xAxis: { categories: ['Th1', 'Th2', 'Th3'] },
          series: [{ name: 'Thực tế', data: [12, 19, 25], showValues: true }],
          outputMode: 'inline',
          format: 'png',
        },
      });

      expect(result.isError).toBeFalsy();
      const content = result.content as Array<{ type: string; data?: string; mimeType?: string; text?: string }>;
      const img = content.find((c) => c.type === 'image');
      expect(img).toBeDefined();
      expect(img!.mimeType).toBe('image/png');
      const buf = Buffer.from(img!.data!, 'base64');
      expect(Array.from(buf.slice(0, 8))).toEqual(PNG_MAGIC);
    });
  });

  it('renders url PNG chart and serves it on GET /charts/:filename', async () => {
    await withClient(async (client) => {
      const result = await client.callTool({
        name: 'render_chart',
        arguments: {
          type: 'donut',
          title: 'Phân bổ ngân sách',
          data: [
            { name: 'Kỹ thuật', value: 60 },
            { name: 'Marketing', value: 40 },
          ],
          outputMode: 'url',
          format: 'png',
        },
      });

      expect(result.isError).toBeFalsy();
      const text = (result.content as Array<{ type: string; text?: string }>)[0].text!;
      const match = text.match(/URL:\s*(http:\/\/\S+\.png)/);
      expect(match).not.toBeNull();

      const fetched = await fetch(match![1]);
      expect(fetched.status).toBe(200);
      expect(fetched.headers.get('content-type')).toBe('image/png');
      const bytes = new Uint8Array(await fetched.arrayBuffer());
      expect(Array.from(bytes.slice(0, 8))).toEqual(PNG_MAGIC);
    });
  });

  it('renders custom chart via render_echarts_option and blocks malicious option', async () => {
    await withClient(async (client) => {
      const ok = await client.callTool({
        name: 'render_echarts_option',
        arguments: {
          theme: 'dark',
          format: 'svg',
          outputMode: 'inline',
          option: {
            title: { text: 'Gauge hiệu năng' },
            series: [{ type: 'gauge', data: [{ value: 78, name: 'CPU %' }] }],
          },
        },
      });
      expect(ok.isError).toBeFalsy();
      const svgText = (ok.content as Array<{ type: string; text?: string }>)[0].text!;
      expect(svgText.startsWith('<svg')).toBe(true);

      const blocked = await client.callTool({
        name: 'render_echarts_option',
        arguments: {
          option: {
            series: [{ type: 'scatter', symbol: 'image://http://127.0.0.1/secret', data: [[1, 2]] }],
          },
        },
      });
      expect(blocked.isError).toBe(true);
    });
  });

  it('returns clear 405 on GET /mcp in stateless mode', async () => {
    const res = await fetch(`${baseUrl}/mcp`, { method: 'GET' });
    expect(res.status).toBe(405);
    const body = (await res.json()) as { error?: { message?: string } };
    expect(body.error?.message).toContain('Stateless Streamable HTTP');
  });

  it('handles 8 concurrent stateless HTTP tools/call requests cleanly', async () => {
    const calls = Array.from({ length: 8 }, (_, idx) =>
      withClient((client) =>
        client.callTool({
          name: 'render_chart',
          arguments: {
            type: 'line',
            title: `Song song #${idx + 1}`,
            xAxis: { categories: ['A', 'B', 'C'] },
            series: [{ name: 'S', data: [idx + 1, idx + 3, idx + 2] }],
            outputMode: 'inline',
          },
        }),
      ),
    );

    const results = await Promise.all(calls);
    for (const res of results) {
      expect(res.isError).toBeFalsy();
    }
  }, 30_000);
});
