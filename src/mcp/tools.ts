import crypto from 'node:crypto';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import type { Logger } from '../logger.js';
import {
  commonRenderFields,
  renderChartInputSchema,
  renderEChartsOptionInputSchema,
  resolveEffectiveScale,
} from '../chart/schemas.js';
import { sanitizeEChartsOption } from '../chart/sanitizer.js';
import { applyDefaultThemeToRawOption, buildEChartsOption } from '../chart/optionBuilder.js';
import type { ChartRenderer } from '../chart/renderPool.js';
import type { ChartStore } from '../storage/chartStore.js';

export interface ToolDependencies {
  config: AppConfig;
  logger: Logger;
  renderPool: ChartRenderer;
  chartStore: ChartStore;
}

const CHART_TEMPLATES = {
  bar: {
    type: 'bar',
    title: 'Doanh thu theo quý (tỷ VNĐ)',
    xAxis: { categories: ['Q1', 'Q2', 'Q3', 'Q4'] },
    yAxis: { label: 'Doanh thu', unit: 'tỷ' },
    series: [{ name: '2025', data: [12, 18, 22, 30], showValues: true }],
  },
  line: {
    type: 'line',
    title: 'Người dùng hoạt động hàng tháng',
    xAxis: { categories: ['Th1', 'Th2', 'Th3', 'Th4'] },
    series: [{ name: 'MAU', data: [1200, 1650, 2100, 2800], smooth: true }],
  },
  area: {
    type: 'area',
    title: 'Lưu lượng truy cập',
    xAxis: { categories: ['T2', 'T3', 'T4', 'T5', 'T6'] },
    series: [{ name: 'Lượt xem', data: [400, 520, 610, 580, 790], smooth: true }],
  },
  combo: {
    type: 'combo',
    title: 'Doanh số & Tỷ lệ tăng trưởng',
    xAxis: { categories: ['Q1', 'Q2', 'Q3', 'Q4'] },
    yAxis: {
      left: { label: 'Doanh số', unit: 'tỷ' },
      right: { label: 'Tăng trưởng', unit: '%' },
    },
    series: [
      { name: 'Doanh số', seriesType: 'bar', yAxisIndex: 0, data: [10, 15, 20, 28] },
      { name: 'Tăng trưởng', seriesType: 'line', yAxisIndex: 1, data: [8, 12, 15, 22], smooth: true },
    ],
  },
  pie: {
    type: 'pie',
    title: 'Cơ cấu thị phần',
    data: [
      { name: 'Miền Bắc', value: 42 },
      { name: 'Miền Trung', value: 21 },
      { name: 'Miền Nam', value: 37 },
    ],
  },
  donut: {
    type: 'donut',
    title: 'Phân bổ ngân sách',
    data: [
      { name: 'Kỹ thuật', value: 50 },
      { name: 'Marketing', value: 30 },
      { name: 'Vận hành', value: 20 },
    ],
  },
  scatter: {
    type: 'scatter',
    title: 'Tương quan chi phí & chuyển đổi',
    xAxis: { label: 'Chi phí (triệu)' },
    yAxis: { label: 'Đơn hàng' },
    series: [{ name: 'Chiến dịch A', data: [[10, 120], [20, 260], [35, 410], [50, 520]] }],
  },
  radar: {
    type: 'radar',
    title: 'Đánh giá năng lực sản phẩm',
    indicators: [
      { name: 'Hiệu năng', max: 100 },
      { name: 'Bảo mật', max: 100 },
      { name: 'UX', max: 100 },
      { name: 'Chi phí', max: 100 },
    ],
    series: [{ name: 'Phiên bản v2', values: [90, 88, 82, 75] }],
  },
  heatmap: {
    type: 'heatmap',
    title: 'Tần suất truy cập theo khung giờ',
    xAxis: { categories: ['Sáng', 'Trưa', 'Tối'] },
    yAxis: { categories: ['T2', 'T3', 'T4'] },
    data: [
      [0, 0, 20], [1, 0, 45], [2, 0, 80],
      [0, 1, 30], [1, 1, 60], [2, 1, 70],
      [0, 2, 25], [1, 2, 50], [2, 2, 95],
    ],
  },
  funnel: {
    type: 'funnel',
    title: 'Phễu chuyển đổi bán hàng',
    data: [
      { name: 'Truy cập', value: 1000 },
      { name: 'Đăng ký', value: 420 },
      { name: 'Dùng thử', value: 180 },
      { name: 'Thanh toán', value: 65 },
    ],
  },
};

function formatZodError(err: z.ZodError): string {
  return err.issues
    .map((issue) => {
      const pathStr = issue.path.length > 0 ? issue.path.join('.') : 'input';
      return `- ${pathStr}: ${issue.message}`;
    })
    .join('\n');
}

async function formatToolResponse(params: {
  rendered: Awaited<ReturnType<ChartRenderer['render']>>;
  outputMode: 'inline' | 'url' | 'file' | 'both';
  title?: string;
  chartType: string;
  deps: ToolDependencies;
  requestId: string;
}): Promise<CallToolResult> {
  const { rendered, outputMode, title, chartType, deps, requestId } = params;
  const { config, chartStore, logger } = deps;
  const content: CallToolResult['content'] = [];
  const wantsInline = outputMode === 'inline' || outputMode === 'both';
  const wantsPersist = outputMode === 'url' || outputMode === 'file' || outputMode === 'both';

  if (wantsInline) {
    if (rendered.format === 'png' && rendered.png) {
      if (rendered.bytes > config.maxInlinePngBytes) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text:
                `Rendered PNG size (${rendered.bytes} bytes) exceeds MAX_INLINE_PNG_BYTES (${config.maxInlinePngBytes} bytes). ` +
                `Reduce width/height/scale or set outputMode="url" to avoid exceeding agent tool payload limits.`,
            },
          ],
        };
      }
      content.push({
        type: 'image',
        data: Buffer.from(rendered.png).toString('base64'),
        mimeType: 'image/png',
      });
    } else if (rendered.format === 'svg' && rendered.svg) {
      if (rendered.bytes > config.maxInlineSvgBytes) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text:
                `Rendered SVG size (${rendered.bytes} bytes) exceeds MAX_INLINE_SVG_BYTES (${config.maxInlineSvgBytes} bytes) to protect agent token budget. ` +
                `Use format="png" or outputMode="url" instead.`,
            },
          ],
        };
      }
      content.push({
        type: 'text',
        text: rendered.svg,
      });
    }
  }

  let savedUrl: string | undefined;
  let savedFilePath: string | undefined;

  if (wantsPersist) {
    const payload = rendered.format === 'png' ? rendered.png! : rendered.svg!;
    const stored = await chartStore.save(payload, rendered.format);
    savedFilePath = stored.filePath;
    if (outputMode === 'url' || (outputMode === 'both' && config.publicBaseUrl)) {
      const baseUrl = config.publicBaseUrl ?? `http://${config.host}:${config.port}`;
      savedUrl = `${baseUrl}/charts/${stored.filename}`;
    }
  }

  const altText = title ? title.replace(/[\[\]]/g, '') : `${chartType} chart`;
  const summaryLines = [
    `Chart rendered successfully (${chartType}, ${rendered.format.toUpperCase()}, ${rendered.pixelWidth}x${rendered.pixelHeight}px, ${rendered.bytes} bytes, ${rendered.renderMs}ms).`,
  ];
  if (savedUrl) {
    summaryLines.push(`URL: ${savedUrl}`);
    summaryLines.push(`Markdown: ![${altText}](${savedUrl})`);
  }
  if (savedFilePath && (outputMode === 'file' || !savedUrl)) {
    summaryLines.push(`File: ${savedFilePath}`);
  }

  if (rendered.format !== 'svg' || !wantsInline) {
    content.push({
      type: 'text',
      text: summaryLines.join('\n'),
    });
  } else if (savedUrl || savedFilePath) {
    content.push({
      type: 'text',
      text: summaryLines.join('\n'),
    });
  }

  logger.info('chart_rendered', {
    requestId,
    chartType,
    format: rendered.format,
    outputMode,
    pixelWidth: rendered.pixelWidth,
    pixelHeight: rendered.pixelHeight,
    bytes: rendered.bytes,
    renderMs: rendered.renderMs,
  });

  return { content };
}

// Flat top-level object shape for broad MCP/LLM JSON-Schema compatibility;
// strict per-type validation is enforced via renderChartInputSchema.safeParse().
const renderChartToolShape = {
  type: z
    .enum(['bar', 'line', 'area', 'combo', 'pie', 'donut', 'scatter', 'radar', 'heatmap', 'funnel'])
    .describe('Chart type: bar, line, area, combo, pie, donut, scatter, radar, heatmap, or funnel.'),
  ...commonRenderFields,
  horizontal: z.boolean().optional().describe('For bar charts: render horizontal bars when true.'),
  xAxis: z
    .record(z.string(), z.unknown())
    .optional()
    .describe(
      'X-axis config. For bar/line/area/combo/heatmap: { categories: string[], label?: string }. For scatter: { label?, unit?, min?, max? }.',
    ),
  yAxis: z
    .record(z.string(), z.unknown())
    .optional()
    .describe(
      'Y-axis config. For bar/line/area/scatter: { label?, unit?, min?, max? }. For combo: { left: {...}, right?: {...} }. For heatmap: { categories: string[], label?: string }.',
    ),
  series: z
    .array(z.record(z.string(), z.unknown()))
    .optional()
    .describe(
      'Series array. For bar/line/area: [{ name, data: number[], color?, smooth?, stack?, showValues? }]. For combo: add seriesType ("bar"|"line") and yAxisIndex (0|1). For scatter: [{ name, data: [x,y][] }]. For radar: [{ name, values: number[] }].',
    ),
  data: z
    .array(z.unknown())
    .optional()
    .describe(
      'Data array. For pie/donut/funnel: [{ name, value, color? }]. For heatmap: [[xIndex, yIndex, value], ...].',
    ),
  indicators: z
    .array(z.object({ name: z.string(), max: z.number() }))
    .optional()
    .describe('For radar charts: [{ name, max }, ...] (at least 3 dimensions).'),
  visualMap: z
    .record(z.string(), z.unknown())
    .optional()
    .describe('For heatmap charts: { min?, max?, colors?: string[], showValues?: boolean }.'),
  showPercentages: z.boolean().optional().describe('For pie/donut charts: show percentage labels (default true).'),
  sort: z.enum(['descending', 'ascending', 'none']).optional().describe('For funnel charts: stage sort order.'),
};

const renderEChartsToolShape = {
  option: z
    .record(z.string(), z.unknown())
    .describe(
      'Raw Apache ECharts JSON option object (no JS functions, no image:// or http(s):// image URLs). Use for candlestick, treemap, sankey, gauge, boxplot, markLine, etc.',
    ),
  ...commonRenderFields,
};

export function registerChartTools(server: McpServer, deps: ToolDependencies): void {
  server.registerTool(
    'render_chart',
    {
      title: 'Render Static Chart (PNG/SVG)',
      description:
        'Render a high-quality static chart (PNG or SVG) with full Vietnamese UTF-8 font support (Noto Sans). ' +
        'Supports 10 chart types: bar, line, area, combo (dual Y-axis), pie, donut, scatter, radar, heatmap, funnel. ' +
        'Note: SSR SVG mode (no WebGL/interactive tooltips). Call list_chart_templates if you need example payloads.',
      inputSchema: renderChartToolShape,
    },
    async (rawArgs) => {
      const requestId = crypto.randomUUID().slice(0, 8);
      const parsed = renderChartInputSchema.safeParse(rawArgs);
      if (!parsed.success) {
        deps.logger.warn('render_chart_validation_failed', { requestId, issues: parsed.error.issues.length });
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `Invalid chart specification:\n${formatZodError(parsed.error)}`,
            },
          ],
        };
      }

      const input = parsed.data;
      const effectiveScale = resolveEffectiveScale(input.format, input.outputMode, input.scale);

      try {
        const option = buildEChartsOption(input) as Record<string, unknown>;
        const rendered = await deps.renderPool.render({
          option,
          width: input.width,
          height: input.height,
          scale: effectiveScale,
          format: input.format,
          fontFiles: deps.config.fontFiles,
        });

        return await formatToolResponse({
          rendered,
          outputMode: input.outputMode,
          title: input.title,
          chartType: input.type,
          deps,
          requestId,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        deps.logger.error('render_chart_failed', { requestId, chartType: input.type, error: message });
        return {
          isError: true,
          content: [{ type: 'text', text: `Failed to render chart: ${message}` }],
        };
      }
    },
  );

  server.registerTool(
    'render_echarts_option',
    {
      title: 'Render Raw Apache ECharts Option',
      description:
        'Render any custom Apache ECharts JSON option to PNG or SVG (e.g. candlestick, treemap, sankey, gauge, boxplot, markLine). ' +
        'Strictly JSON-only: JavaScript functions, code formatters, and external image:// or http(s):// image URLs are blocked for security. ' +
        'Template string formatters like "{b}: {c} ({d}%)" are allowed.',
      inputSchema: renderEChartsToolShape,
    },
    async (rawArgs) => {
      const requestId = crypto.randomUUID().slice(0, 8);
      const parsed = renderEChartsOptionInputSchema.safeParse(rawArgs);
      if (!parsed.success) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `Invalid render_echarts_option arguments:\n${formatZodError(parsed.error)}`,
            },
          ],
        };
      }

      const input = parsed.data;
      const effectiveScale = resolveEffectiveScale(input.format, input.outputMode, input.scale);

      try {
        const sanitized = sanitizeEChartsOption(input.option);
        const themedOption = applyDefaultThemeToRawOption(sanitized, input.theme) as Record<string, unknown>;
        const rendered = await deps.renderPool.render({
          option: themedOption,
          width: input.width,
          height: input.height,
          scale: effectiveScale,
          format: input.format,
          fontFiles: deps.config.fontFiles,
        });

        return await formatToolResponse({
          rendered,
          outputMode: input.outputMode,
          title: input.title,
          chartType: 'echarts_raw',
          deps,
          requestId,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        deps.logger.error('render_echarts_option_failed', { requestId, error: message });
        return {
          isError: true,
          content: [{ type: 'text', text: `Failed to render ECharts option: ${message}` }],
        };
      }
    },
  );

  server.registerTool(
    'list_chart_templates',
    {
      title: 'List Chart Templates & Supported Types',
      description:
        'Returns supported chart types, color themes, output modes, and concise example payloads for render_chart.',
    },
    async () => {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                themes: ['light', 'dark', 'corporate', 'pastel'],
                formats: ['png', 'svg'],
                outputModes: ['inline', 'url', 'file', 'both'],
                limits: {
                  width: '300..2400',
                  height: '200..2400',
                  scale: '1 | 2 | 3',
                  maxOutputPixels: 16_000_000,
                  maxDataPoints: 10_000,
                },
                examples: CHART_TEMPLATES,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );
}
