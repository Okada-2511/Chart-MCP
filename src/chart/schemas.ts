import { z } from 'zod';

export const MAX_DIMENSION = 2400;
export const MIN_WIDTH = 300;
export const MIN_HEIGHT = 200;
export const MAX_OUTPUT_PIXELS = 16_000_000; // 16 MP (~64MB RGBA max)
export const MAX_DATA_POINTS = 10_000;
export const MAX_SERIES = 30;

export const themeSchema = z
  .enum(['light', 'dark', 'corporate', 'pastel'])
  .default('light')
  .describe('Visual color theme for the chart: light, dark, corporate, or pastel.');

export const formatSchema = z
  .enum(['png', 'svg'])
  .default('png')
  .describe('Output image format: png (rasterized with bundled Noto Sans font) or svg (vector).');

export const outputModeSchema = z
  .enum(['inline', 'url', 'file', 'both'])
  .default('inline')
  .describe(
    'Delivery mode: "inline" returns MCP ImageContent base64 (or SVG text); "url" saves and returns an HTTP URL + Markdown link; "file" saves and returns a local file path (same-host only); "both" returns inline + url/file.',
  );

export const commonRenderFields = {
  title: z.string().max(200).optional().describe('Main chart title (supports full UTF-8 / Vietnamese).'),
  subtitle: z.string().max(300).optional().describe('Optional subtitle rendered below the title.'),
  theme: themeSchema,
  width: z
    .number()
    .int()
    .min(MIN_WIDTH)
    .max(MAX_DIMENSION)
    .default(800)
    .describe('Logical chart width in pixels (300..2400). Default 800.'),
  height: z
    .number()
    .int()
    .min(MIN_HEIGHT)
    .max(MAX_DIMENSION)
    .default(500)
    .describe('Logical chart height in pixels (200..2400). Default 500.'),
  scale: z
    .union([z.literal(1), z.literal(2), z.literal(3)])
    .optional()
    .describe(
      'PNG HiDPI scale factor (1, 2, or 3). Defaults to 1 for inline mode (smaller payload) and 2 for url/file modes. Subject to width*height*scale^2 <= 16,000,000.',
    ),
  format: formatSchema,
  outputMode: outputModeSchema,
};

const numericAxisSchema = z.object({
  label: z.string().max(100).optional().describe('Axis title label.'),
  unit: z.string().max(30).optional().describe('Unit suffix appended to tick labels (e.g. "tỷ VNĐ", "%").'),
  min: z.number().optional().describe('Optional fixed minimum axis value.'),
  max: z.number().optional().describe('Optional fixed maximum axis value.'),
});

const categoryAxisSchema = z.object({
  categories: z.array(z.string().max(120)).min(1).max(2000).describe('Category labels along the axis.'),
  label: z.string().max(100).optional().describe('Optional axis title label.'),
});

const cartesianSeriesSchema = z.object({
  name: z.string().min(1).max(120).describe('Series legend name.'),
  data: z.array(z.number().nullable()).min(1).describe('Numeric values aligned with xAxis.categories (use null for gaps).'),
  color: z.string().max(40).optional().describe('Optional hex/rgb color override.'),
  smooth: z.boolean().optional().describe('Smooth curve (line/area charts).'),
  stack: z.string().max(60).optional().describe('Stack group name to stack multiple series.'),
  showValues: z.boolean().optional().describe('Display numeric labels on data points/bars.'),
});

const barChartSchema = z.object({
  type: z.literal('bar'),
  ...commonRenderFields,
  xAxis: categoryAxisSchema,
  yAxis: numericAxisSchema.optional(),
  horizontal: z.boolean().optional().describe('Render horizontal bar chart when true.'),
  series: z.array(cartesianSeriesSchema).min(1).max(MAX_SERIES),
});

const lineChartSchema = z.object({
  type: z.literal('line'),
  ...commonRenderFields,
  xAxis: categoryAxisSchema,
  yAxis: numericAxisSchema.optional(),
  series: z.array(cartesianSeriesSchema).min(1).max(MAX_SERIES),
});

const areaChartSchema = z.object({
  type: z.literal('area'),
  ...commonRenderFields,
  xAxis: categoryAxisSchema,
  yAxis: numericAxisSchema.optional(),
  series: z.array(cartesianSeriesSchema).min(1).max(MAX_SERIES),
});

const comboSeriesSchema = cartesianSeriesSchema.extend({
  seriesType: z.enum(['bar', 'line']).describe('Render this series as "bar" or "line".'),
  yAxisIndex: z
    .union([z.literal(0), z.literal(1)])
    .default(0)
    .describe('0 = left Y axis, 1 = right Y axis (requires yAxis.right).'),
});

const comboChartSchema = z.object({
  type: z.literal('combo'),
  ...commonRenderFields,
  xAxis: categoryAxisSchema,
  yAxis: z.object({
    left: numericAxisSchema,
    right: numericAxisSchema.optional(),
  }),
  series: z.array(comboSeriesSchema).min(1).max(MAX_SERIES),
});

const pieSliceSchema = z.object({
  name: z.string().min(1).max(120).describe('Slice category name.'),
  value: z.number().nonnegative().describe('Non-negative slice value.'),
  color: z.string().max(40).optional().describe('Optional slice color override.'),
});

const pieChartSchema = z.object({
  type: z.literal('pie'),
  ...commonRenderFields,
  data: z.array(pieSliceSchema).min(1).max(100).describe('Pie chart slices as { name, value } items.'),
  showPercentages: z.boolean().default(true).describe('Show percentage labels on slices.'),
});

const donutChartSchema = z.object({
  type: z.literal('donut'),
  ...commonRenderFields,
  data: z.array(pieSliceSchema).min(1).max(100).describe('Donut chart slices as { name, value } items.'),
  showPercentages: z.boolean().default(true).describe('Show percentage labels on slices.'),
});

const scatterSeriesSchema = z.object({
  name: z.string().min(1).max(120),
  data: z.array(z.tuple([z.number(), z.number()])).min(1).describe('Array of [x, y] coordinate pairs.'),
  symbolSize: z.number().min(2).max(50).optional().describe('Point radius/diameter in pixels.'),
  color: z.string().max(40).optional(),
});

const scatterChartSchema = z.object({
  type: z.literal('scatter'),
  ...commonRenderFields,
  xAxis: numericAxisSchema.optional(),
  yAxis: numericAxisSchema.optional(),
  series: z.array(scatterSeriesSchema).min(1).max(MAX_SERIES),
});

const radarChartSchema = z.object({
  type: z.literal('radar'),
  ...commonRenderFields,
  indicators: z
    .array(
      z.object({
        name: z.string().min(1).max(100).describe('Dimension name.'),
        max: z.number().positive().describe('Maximum value for this dimension.'),
      }),
    )
    .min(3)
    .max(20)
    .describe('Radar axes/dimensions (at least 3).'),
  series: z
    .array(
      z.object({
        name: z.string().min(1).max(120),
        values: z.array(z.number()).min(3).describe('Values matching indicators order and length.'),
        color: z.string().max(40).optional(),
        areaOpacity: z.number().min(0).max(1).optional(),
      }),
    )
    .min(1)
    .max(MAX_SERIES),
});

const heatmapChartSchema = z.object({
  type: z.literal('heatmap'),
  ...commonRenderFields,
  xAxis: categoryAxisSchema,
  yAxis: categoryAxisSchema,
  data: z
    .array(z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative(), z.number()]))
    .min(1)
    .describe('Cells as [xIndex, yIndex, value] tuples referencing xAxis.categories and yAxis.categories.'),
  visualMap: z
    .object({
      min: z.number().optional(),
      max: z.number().optional(),
      colors: z.array(z.string().max(40)).min(2).max(10).optional(),
      showValues: z.boolean().default(true).describe('Display numeric value inside each cell.'),
    })
    .optional(),
});

const funnelChartSchema = z.object({
  type: z.literal('funnel'),
  ...commonRenderFields,
  data: z.array(pieSliceSchema).min(1).max(50).describe('Funnel stages as { name, value } items.'),
  sort: z.enum(['descending', 'ascending', 'none']).default('descending'),
});

const discriminatedChartSchema = z.discriminatedUnion('type', [
  barChartSchema,
  lineChartSchema,
  areaChartSchema,
  comboChartSchema,
  pieChartSchema,
  donutChartSchema,
  scatterChartSchema,
  radarChartSchema,
  heatmapChartSchema,
  funnelChartSchema,
]);

export function resolveEffectiveScale(
  format: 'png' | 'svg',
  outputMode: 'inline' | 'url' | 'file' | 'both',
  explicitScale?: 1 | 2 | 3,
): 1 | 2 | 3 {
  if (format === 'svg') return 1;
  if (explicitScale !== undefined) return explicitScale;
  return outputMode === 'inline' || outputMode === 'both' ? 1 : 2;
}

export function validatePixelBudget(
  width: number,
  height: number,
  scale: number,
  ctx: z.RefinementCtx,
): void {
  const totalPixels = width * height * scale * scale;
  if (totalPixels > MAX_OUTPUT_PIXELS) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `Output image size (${width}x${height} at scale ${scale} = ${totalPixels.toLocaleString()} pixels) exceeds maximum budget of ${MAX_OUTPUT_PIXELS.toLocaleString()} pixels. Reduce width, height, or scale.`,
      path: ['scale'],
    });
  }
}

export const renderChartInputSchema = discriminatedChartSchema.superRefine((input, ctx) => {
  const effectiveScale = resolveEffectiveScale(input.format, input.outputMode, input.scale);
  validatePixelBudget(input.width, input.height, effectiveScale, ctx);

  let totalPoints = 0;

  switch (input.type) {
    case 'bar':
    case 'line':
    case 'area': {
      for (const s of input.series) {
        totalPoints += s.data.length;
      }
      break;
    }
    case 'combo': {
      for (let i = 0; i < input.series.length; i++) {
        const s = input.series[i];
        totalPoints += s.data.length;
        if (s.yAxisIndex === 1 && !input.yAxis.right) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Series "${s.name}" sets yAxisIndex=1, but yAxis.right is not defined. Add yAxis.right or set yAxisIndex=0.`,
            path: ['series', i, 'yAxisIndex'],
          });
        }
      }
      break;
    }
    case 'pie':
    case 'donut':
    case 'funnel': {
      totalPoints = input.data.length;
      break;
    }
    case 'scatter': {
      for (const s of input.series) {
        totalPoints += s.data.length;
      }
      break;
    }
    case 'radar': {
      const expectedLen = input.indicators.length;
      for (let i = 0; i < input.series.length; i++) {
        const s = input.series[i];
        totalPoints += s.values.length;
        if (s.values.length !== expectedLen) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Radar series "${s.name}" has ${s.values.length} values, but ${expectedLen} indicators were defined. Match values length to indicators.`,
            path: ['series', i, 'values'],
          });
        }
      }
      break;
    }
    case 'heatmap': {
      totalPoints = input.data.length;
      const maxX = input.xAxis.categories.length - 1;
      const maxY = input.yAxis.categories.length - 1;
      for (let i = 0; i < input.data.length; i++) {
        const [xIdx, yIdx] = input.data[i];
        if (xIdx > maxX || yIdx > maxY) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Heatmap cell [${xIdx}, ${yIdx}] is out of bounds (xAxis has ${maxX + 1} categories, yAxis has ${maxY + 1} categories).`,
            path: ['data', i],
          });
          break;
        }
      }
      break;
    }
  }

  if (totalPoints > MAX_DATA_POINTS) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `Total data points (${totalPoints}) exceeds maximum limit of ${MAX_DATA_POINTS}. Aggregate or sample your dataset.`,
      path: ['series'],
    });
  }
});

export type RenderChartInput = z.infer<typeof renderChartInputSchema>;

export const renderEChartsOptionInputSchema = z
  .object({
    option: z
      .record(z.string(), z.unknown())
      .describe(
        'Raw Apache ECharts JSON option object (no JS functions, no external image:// or http(s):// image resources). Suitable for candlestick, treemap, sankey, gauge, boxplot, markLine, etc.',
      ),
    ...commonRenderFields,
  })
  .superRefine((input, ctx) => {
    const effectiveScale = resolveEffectiveScale(input.format, input.outputMode, input.scale);
    validatePixelBudget(input.width, input.height, effectiveScale, ctx);
  });

export type RenderEChartsOptionInput = z.infer<typeof renderEChartsOptionInputSchema>;
