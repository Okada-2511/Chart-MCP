import type { Express, Request, Response } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { AppConfig } from '../config.js';
import type { Logger } from '../logger.js';
import { createChartMcpServer, SERVER_VERSION } from '../mcp/server.js';
import type { ChartRenderer } from '../chart/renderPool.js';
import type { ChartStore } from '../storage/chartStore.js';
import { SAFE_CHART_FILENAME_REGEX } from '../storage/chartStore.js';
import { createBearerAuthMiddleware } from './security.js';

export interface RouteDependencies {
  config: AppConfig;
  logger: Logger;
  renderPool: ChartRenderer;
  chartStore: ChartStore;
}

export function registerRoutes(app: Express, deps: RouteDependencies): void {
  const { config, logger, renderPool, chartStore } = deps;
  const bearerAuth = createBearerAuthMiddleware(config, logger);

  app.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      version: SERVER_VERSION,
      uptimeSeconds: Math.round(process.uptime()),
      mode: 'stateless-streamable-http',
    });
  });

  // Stateless Streamable HTTP MCP endpoint
  app.post('/mcp', bearerAuth, async (req: Request, res: Response) => {
    const server = createChartMcpServer({ config, logger, renderPool, chartStore });
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    res.on('close', () => {
      void transport.close().catch(() => {});
      void server.close().catch(() => {});
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      logger.error('mcp_request_error', {
        error: err instanceof Error ? err.message : String(err),
      });
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: { code: -32603, message: 'Internal server error handling MCP request' },
          id: null,
        });
      }
    }
  });

  // Stateless mode: GET/DELETE are not supported; return clear 405 message
  const statelessNotAllowed = (req: Request, res: Response) => {
    res.status(405).setHeader('Allow', 'POST, OPTIONS').json({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: `Method ${req.method} not allowed. This MCP server runs in Stateless Streamable HTTP mode (use POST /mcp; server-initiated SSE streams and session termination are disabled).`,
      },
      id: null,
    });
  };

  app.get('/mcp', bearerAuth, statelessNotAllowed);
  app.delete('/mcp', bearerAuth, statelessNotAllowed);

  // Public capability-URL chart image endpoint (intentionally unauthenticated; UUIDv4 filenames)
  app.get('/charts/:filename', async (req: Request, res: Response) => {
    const filename = String(req.params.filename ?? '');
    if (!SAFE_CHART_FILENAME_REGEX.test(filename)) {
      res.status(400).json({ error: 'Invalid chart filename.' });
      return;
    }

    const stored = await chartStore.read(filename);
    if (!stored) {
      res.status(404).json({ error: 'Chart not found or expired.' });
      return;
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=3600, immutable');

    if (stored.format === 'svg') {
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    } else {
      res.setHeader('Content-Type', 'image/png');
    }

    res.send(stored.data);
  });
}
