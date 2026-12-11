import { MAX_DATA_POINTS, MAX_SERIES } from './schemas.js';

export const MAX_OPTION_BYTES = 256 * 1024; // 256 KB
export const MAX_OPTION_DEPTH = 12;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const CALLBACK_KEY_PATTERN = /(formatter|renderItem|symbolSize|colorFunction|sort|compare)$/i;
const JS_CODE_PATTERN = /(\bfunction\s*\(|=>|\beval\s*\(|new\s+Function\b|\breturn\s+)/i;

const RESOURCE_KEYS = new Set([
  'symbol',
  'image',
  'backgroundColor',
  'href',
  'xlink:href',
  'src',
  'decal',
]);
const DANGEROUS_URI_GLOBAL = /\b(image:\/\/|file:\/\/)/i;
const DANGEROUS_URI_RESOURCE = /^\s*(image:\/\/|file:\/\/|https?:\/\/|data:)/i;

export class OptionSanitizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OptionSanitizationError';
  }
}

export function sanitizeEChartsOption(rawOption: unknown): Record<string, unknown> {
  if (!rawOption || typeof rawOption !== 'object' || Array.isArray(rawOption)) {
    throw new OptionSanitizationError('ECharts option must be a plain JSON object.');
  }

  let serialized: string;
  try {
    serialized = JSON.stringify(rawOption);
  } catch {
    throw new OptionSanitizationError('ECharts option must be serializable JSON (no circular references).');
  }

  if (Buffer.byteLength(serialized, 'utf8') > MAX_OPTION_BYTES) {
    throw new OptionSanitizationError(
      `ECharts option exceeds maximum size of ${MAX_OPTION_BYTES} bytes.`,
    );
  }

  let totalDataPoints = 0;

  const walk = (value: unknown, depth: number, keyName?: string): unknown => {
    if (depth > MAX_OPTION_DEPTH) {
      throw new OptionSanitizationError(
        `ECharts option exceeds maximum nesting depth of ${MAX_OPTION_DEPTH}.`,
      );
    }

    if (typeof value === 'function') {
      throw new OptionSanitizationError(
        `JavaScript functions are not allowed in ECharts option (at key "${keyName ?? 'root'}").`,
      );
    }

    if (typeof value === 'string') {
      if (DANGEROUS_URI_GLOBAL.test(value)) {
        throw new OptionSanitizationError(
          `External/local resource URI ("image://" or "file://") is not allowed at key "${keyName ?? 'root'}".`,
        );
      }

      if (keyName && RESOURCE_KEYS.has(keyName) && DANGEROUS_URI_RESOURCE.test(value)) {
        throw new OptionSanitizationError(
          `External or data URI resource is not allowed in "${keyName}".`,
        );
      }

      if (keyName && CALLBACK_KEY_PATTERN.test(keyName) && JS_CODE_PATTERN.test(value)) {
        throw new OptionSanitizationError(
          `JavaScript code is not allowed in "${keyName}". Use ECharts template strings like "{b}: {c} ({d}%)" instead.`,
        );
      }

      return value;
    }

    if (value === null || typeof value !== 'object') {
      return value;
    }

    if (Array.isArray(value)) {
      if (keyName === 'series') {
        if (value.length > MAX_SERIES) {
          throw new OptionSanitizationError(
            `ECharts option has ${value.length} series, exceeding maximum of ${MAX_SERIES}.`,
          );
        }
      }
      if (keyName === 'data' || keyName === 'source') {
        totalDataPoints += value.length;
        if (totalDataPoints > MAX_DATA_POINTS) {
          throw new OptionSanitizationError(
            `ECharts option exceeds maximum total data points of ${MAX_DATA_POINTS}.`,
          );
        }
      }
      return value.map((item) => walk(item, depth + 1));
    }

    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(k)) {
        throw new OptionSanitizationError(`Forbidden key "${k}" in ECharts option.`);
      }
      if (k === 'image' && v !== undefined && v !== null) {
        throw new OptionSanitizationError('Image patterns/objects ("image") are not allowed in ECharts option.');
      }
      if (k === 'type' && v === 'image') {
        throw new OptionSanitizationError('Graphic elements with type="image" are not allowed.');
      }
      out[k] = walk(v, depth + 1, k);
    }

    return out;
  };

  return walk(rawOption, 0) as Record<string, unknown>;
}

const SVG_FORBIDDEN_PATTERN = /<image\b|(?:xlink:)?href\s*=\s*["']\s*(?:https?:|file:|data:)/i;

export function assertSafeSvg(svg: string): string {
  if (!svg || !svg.trimStart().startsWith('<svg')) {
    throw new OptionSanitizationError('Renderer did not produce a valid SVG document.');
  }
  if (SVG_FORBIDDEN_PATTERN.test(svg)) {
    throw new OptionSanitizationError(
      'Generated SVG contains forbidden <image> or external href reference and was blocked.',
    );
  }
  return svg;
}
