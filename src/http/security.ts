import crypto from 'node:crypto';
import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { type AppConfig, isLoopbackHost } from '../config.js';
import type { Logger } from '../logger.js';

function sha256(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

export function timingSafeTokenEqual(provided: string, expected: string): boolean {
  const providedHash = sha256(provided);
  const expectedHash = sha256(expected);
  return crypto.timingSafeEqual(providedHash, expectedHash);
}

export function createBearerAuthMiddleware(config: AppConfig, logger: Logger): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!config.mcpApiKey) {
      next();
      return;
    }

    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      logger.warn('auth_missing', { ip: req.ip, path: req.path });
      res.status(401).json({
        jsonrpc: '2.0',
        error: { code: -32001, message: 'Unauthorized: missing Bearer token' },
        id: null,
      });
      return;
    }

    const token = header.slice('Bearer '.length).trim();
    if (!token || !timingSafeTokenEqual(token, config.mcpApiKey)) {
      logger.warn('auth_invalid', { ip: req.ip, path: req.path });
      res.status(401).json({
        jsonrpc: '2.0',
        error: { code: -32001, message: 'Unauthorized: invalid Bearer token' },
        id: null,
      });
      return;
    }

    next();
  };
}

function extractHostname(hostHeader: string): string {
  const trimmed = hostHeader.trim().toLowerCase();
  if (trimmed.startsWith('[')) {
    const endBracket = trimmed.indexOf(']');
    return endBracket >= 0 ? trimmed.slice(1, endBracket) : trimmed;
  }
  const colonIdx = trimmed.indexOf(':');
  return colonIdx >= 0 ? trimmed.slice(0, colonIdx) : trimmed;
}

function isLocalOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    return isLoopbackHost(url.hostname);
  } catch {
    return false;
  }
}

export function createHostOriginGuard(config: AppConfig, logger: Logger): RequestHandler {
  const allowedHostnames = new Set<string>(['127.0.0.1', 'localhost', '::1']);
  if (!isLoopbackHost(config.host) && config.host !== '0.0.0.0' && config.host !== '::') {
    allowedHostnames.add(config.host.toLowerCase());
  }
  if (config.publicBaseUrl) {
    try {
      allowedHostnames.add(new URL(config.publicBaseUrl).hostname.toLowerCase());
    } catch {
      // validated by config schema
    }
  }
  for (const h of config.allowedHosts) {
    allowedHostnames.add(extractHostname(h));
  }

  const allowedOriginSet = new Set(config.allowedOrigins.map((o) => o.toLowerCase().replace(/\/+$/, '')));

  return (req: Request, res: Response, next: NextFunction) => {
    const hostHeader = req.headers.host;
    if (hostHeader) {
      const hostname = extractHostname(hostHeader);
      if (!allowedHostnames.has(hostname) && !allowedHostnames.has('*')) {
        logger.warn('host_rejected', { host: hostHeader, ip: req.ip, path: req.path });
        res.status(403).json({ error: 'Forbidden: invalid Host header' });
        return;
      }
    }

    const originHeader = req.headers.origin;
    if (originHeader) {
      const normalizedOrigin = originHeader.toLowerCase().replace(/\/+$/, '');
      const allowed =
        allowedOriginSet.has('*') ||
        allowedOriginSet.has(normalizedOrigin) ||
        (allowedOriginSet.size === 0 && isLocalOrigin(normalizedOrigin));

      if (!allowed) {
        logger.warn('origin_rejected', { origin: originHeader, ip: req.ip, path: req.path });
        res.status(403).json({ error: 'Forbidden: origin not allowed' });
        return;
      }
    }

    next();
  };
}

export function createCorsMiddleware(config: AppConfig): RequestHandler {
  const allowedOriginSet = new Set(config.allowedOrigins.map((o) => o.toLowerCase().replace(/\/+$/, '')));

  return (req: Request, res: Response, next: NextFunction) => {
    const originHeader = req.headers.origin;
    if (originHeader) {
      const normalized = originHeader.toLowerCase().replace(/\/+$/, '');
      const allowed =
        allowedOriginSet.has('*') ||
        allowedOriginSet.has(normalized) ||
        (allowedOriginSet.size === 0 && isLocalOrigin(normalized));

      if (allowed) {
        res.setHeader('Access-Control-Allow-Origin', allowedOriginSet.has('*') ? '*' : originHeader);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'POST, GET, DELETE, OPTIONS');
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Content-Type, Authorization, Mcp-Session-Id, MCP-Protocol-Version',
        );
        res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');
      }
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    next();
  };
}

export interface RateLimiterHandle {
  middleware: RequestHandler;
  dispose: () => void;
}

export function createRateLimiter(rpm: number): RateLimiterHandle {
  const windowMs = 60_000;
  const buckets = new Map<string, { count: number; resetAt: number }>();

  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of buckets.entries()) {
      if (entry.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }, windowMs);
  cleanupTimer.unref();

  const middleware: RequestHandler = (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    let entry = buckets.get(key);

    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, rpm - entry.count);
    res.setHeader('X-RateLimit-Limit', String(rpm));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (entry.count > rpm) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `Rate limit exceeded (${rpm} requests/minute). Retry after ${retryAfterSec}s.`,
      });
      return;
    }

    next();
  };

  return {
    middleware,
    dispose: () => clearInterval(cleanupTimer),
  };
}
