import express, { type Express } from 'express';
import type { AppConfig } from './config.js';
import { createLogger, type Logger } from './logger.js';
import { InProcessRenderer, RenderPool, type ChartRenderer } from './chart/renderPool.js';
import { LocalDiskChartStore, type ChartStore } from './storage/chartStore.js';
import {
  createCorsMiddleware,
  createHostOriginGuard,
  createRateLimiter,
} from './http/security.js';
import { registerRoutes } from './http/routes.js';

export interface AppInstance {
  app: Express;
  renderPool: ChartRenderer;
  chartStore: ChartStore;
  logger: Logger;
  close: () => Promise<void>;
}

export function createApp(
  config: AppConfig,
  overrides?: {
    logger?: Logger;
    renderPool?: ChartRenderer;
    chartStore?: ChartStore;
    useWorkerPool?: boolean;
  },
): AppInstance {
  const logger = overrides?.logger ?? createLogger(config.logLevel);
  const isVercel = process.env.VERCEL === '1' || process.env.VERCEL === 'true';
  const useWorkerPool = overrides?.useWorkerPool ?? !isVercel;

  const renderPool: ChartRenderer =
    overrides?.renderPool ??
    (useWorkerPool
      ? new RenderPool({
          concurrency: config.renderConcurrency,
          maxQueueSize: config.renderQueueMax,
          timeoutMs: config.renderTimeoutMs,
        })
      : new InProcessRenderer());
  const chartStore =
    overrides?.chartStore ?? new LocalDiskChartStore(config.chartOutputDir, config.chartTtlMinutes);

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '512kb' }));

  const rateLimiter = createRateLimiter(config.rateLimitRpm);
  app.use(createHostOriginGuard(config, logger));
  app.use(createCorsMiddleware(config));
  app.use('/mcp', rateLimiter.middleware);
  app.use('/charts', rateLimiter.middleware);

  registerRoutes(app, { config, logger, renderPool, chartStore });

  const close = async () => {
    rateLimiter.dispose();
    chartStore.dispose();
    await renderPool.close();
  };

  return { app, renderPool, chartStore, logger, close };
}
