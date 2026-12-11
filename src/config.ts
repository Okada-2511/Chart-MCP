import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PROJECT_ROOT = path.resolve(__dirname, '..');

const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1', 'localhost']);

const booleanFromEnv = z
  .union([z.boolean(), z.string()])
  .optional()
  .transform((val) => {
    if (typeof val === 'boolean') return val;
    if (!val) return false;
    return ['1', 'true', 'yes', 'on'].includes(val.trim().toLowerCase());
  });

const csvFromEnv = z
  .string()
  .optional()
  .transform((val) =>
    val
      ? val
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean)
      : [],
  );

const defaultConcurrency = Math.min(4, Math.max(2, os.cpus().length - 1));

const configSchema = z.object({
  host: z.string().min(1).default('127.0.0.1'),
  port: z.coerce.number().int().min(0).max(65535).default(3000),
  publicBaseUrl: z.string().url().optional(),
  mcpApiKey: z
    .string()
    .optional()
    .transform((v) => (v && v.trim().length > 0 ? v.trim() : undefined)),
  allowUnauthenticatedRemote: booleanFromEnv,
  allowedHosts: csvFromEnv,
  allowedOrigins: csvFromEnv,
  rateLimitRpm: z.coerce.number().int().min(1).max(100_000).default(60),
  chartOutputDir: z.string().min(1).default(path.join(PROJECT_ROOT, 'output', 'charts')),
  chartTtlMinutes: z.coerce.number().int().min(1).max(10_080).default(60),
  renderConcurrency: z.coerce.number().int().min(1).max(16).default(defaultConcurrency),
  renderQueueMax: z.coerce.number().int().min(1).max(500).default(20),
  renderTimeoutMs: z.coerce.number().int().min(500).max(60_000).default(5000),
  maxInlinePngBytes: z.coerce.number().int().min(10_000).max(20_000_000).default(1_572_864),
  maxInlineSvgBytes: z.coerce.number().int().min(10_000).max(5_000_000).default(204_800),
  logLevel: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  fontFiles: z.array(z.string()).default([
    path.join(PROJECT_ROOT, 'assets', 'fonts', 'NotoSans-Regular.ttf'),
    path.join(PROJECT_ROOT, 'assets', 'fonts', 'NotoSans-Bold.ttf'),
  ]),
});

export type AppConfig = z.infer<typeof configSchema>;

export function isLoopbackHost(host: string): boolean {
  const normalized = host.trim().toLowerCase().replace(/^\[|\]$/g, '');
  return LOOPBACK_HOSTS.has(normalized);
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const rawPublicUrl = env.PUBLIC_BASE_URL?.trim();
  const parsed = configSchema.parse({
    host: env.HOST || undefined,
    port: env.PORT || undefined,
    publicBaseUrl: rawPublicUrl && rawPublicUrl.length > 0 ? rawPublicUrl.replace(/\/+$/, '') : undefined,
    mcpApiKey: env.MCP_API_KEY,
    allowUnauthenticatedRemote: env.ALLOW_UNAUTHENTICATED_REMOTE,
    allowedHosts: env.ALLOWED_HOSTS,
    allowedOrigins: env.ALLOWED_ORIGINS,
    rateLimitRpm: env.RATE_LIMIT_RPM || undefined,
    chartOutputDir: env.CHART_OUTPUT_DIR
      ? path.resolve(env.CHART_OUTPUT_DIR)
      : undefined,
    chartTtlMinutes: env.CHART_TTL_MINUTES || undefined,
    renderConcurrency: env.RENDER_CONCURRENCY || undefined,
    renderQueueMax: env.RENDER_QUEUE_MAX || undefined,
    renderTimeoutMs: env.RENDER_TIMEOUT_MS || undefined,
    maxInlinePngBytes: env.MAX_INLINE_PNG_BYTES || undefined,
    maxInlineSvgBytes: env.MAX_INLINE_SVG_BYTES || undefined,
    logLevel: env.LOG_LEVEL || undefined,
  });

  return parsed;
}

export function assertSafeNetworkConfig(config: AppConfig): { warning?: string } {
  if (!isLoopbackHost(config.host) && !config.mcpApiKey) {
    if (!config.allowUnauthenticatedRemote) {
      throw new Error(
        `Refusing to bind to non-loopback host "${config.host}" without MCP_API_KEY. ` +
          `Set MCP_API_KEY, bind to 127.0.0.1, or explicitly set ALLOW_UNAUTHENTICATED_REMOTE=true.`,
      );
    }
    return {
      warning: `Server is binding to non-loopback host "${config.host}" WITHOUT MCP_API_KEY (ALLOW_UNAUTHENTICATED_REMOTE=true).`,
    };
  }
  return {};
}
