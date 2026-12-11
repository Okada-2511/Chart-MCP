import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Resvg } from '@resvg/resvg-js';
import { PROJECT_ROOT } from '../src/config.js';
import { buildEChartsOption } from '../src/chart/optionBuilder.js';
import { renderOptionSync } from '../src/chart/renderCore.js';
import { RenderPool, RenderQueueFullError } from '../src/chart/renderPool.js';
import { renderChartInputSchema } from '../src/chart/schemas.js';
import { CHART_FONT_FAMILY } from '../src/chart/themes.js';

const FONT_FILES = [
  path.join(PROJECT_ROOT, 'assets', 'fonts', 'NotoSans-Regular.ttf'),
  path.join(PROJECT_ROOT, 'assets', 'fonts', 'NotoSans-Bold.ttf'),
];

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

describe('Chart renderer & Vietnamese glyph verification', () => {
  it('renders valid SVG and PNG with bundled Noto Sans font', () => {
    const input = renderChartInputSchema.parse({
      type: 'bar',
      title: 'Doanh thu Quý 1 – 2026 (tỷ VNĐ)',
      xAxis: { categories: ['Hà Nội', 'Đà Nẵng', 'TP. Hồ Chí Minh'] },
      series: [{ name: 'Doanh thu', data: [42, 19, 58], showValues: true }],
    });
    const option = buildEChartsOption(input);

    const svgOut = renderOptionSync({
      option,
      width: 800,
      height: 500,
      scale: 1,
      format: 'svg',
      fontFiles: FONT_FILES,
    });
    expect(svgOut.svg).toBeDefined();
    expect(svgOut.svg!.startsWith('<svg')).toBe(true);
    expect(svgOut.svg!).toContain('Noto Sans');
    expect(svgOut.svg!).toContain('Doanh thu Quý 1 – 2026 (tỷ VNĐ)');

    const pngOut = renderOptionSync({
      option,
      width: 800,
      height: 500,
      scale: 2,
      format: 'png',
      fontFiles: FONT_FILES,
    });
    expect(pngOut.png).toBeDefined();
    expect(Array.from(pngOut.png!.slice(0, 8))).toEqual(PNG_MAGIC);
    expect(pngOut.pixelWidth).toBe(1600);
    expect(pngOut.pixelHeight).toBe(1000);
    expect(pngOut.bytes).toBeGreaterThan(5_000);
  });

  it('proves Vietnamese diacritics actually rasterize into visible non-background pixels', () => {
    const vnTitle = 'ĂÂĐÊÔƠƯăâđêôơư — Báo cáo Tăng trưởng Quý 1 (tỷ VNĐ)';

    const basePayload = {
      type: 'bar' as const,
      width: 800,
      height: 400,
      xAxis: { categories: ['A', 'B'] },
      series: [{ name: 'S', data: [10, 20] }],
    };

    const withTitleSvg = renderOptionSync({
      option: buildEChartsOption(renderChartInputSchema.parse({ ...basePayload, title: vnTitle })),
      width: 800,
      height: 400,
      scale: 1,
      format: 'svg',
      fontFiles: FONT_FILES,
    }).svg!;

    const withoutTitleSvg = renderOptionSync({
      option: buildEChartsOption(renderChartInputSchema.parse(basePayload)),
      width: 800,
      height: 400,
      scale: 1,
      format: 'svg',
      fontFiles: FONT_FILES,
    }).svg!;

    const renderPixels = (svg: string) =>
      new Resvg(svg, {
        fitTo: { mode: 'width', value: 800 },
        font: {
          fontFiles: FONT_FILES,
          loadSystemFonts: false,
          defaultFontFamily: CHART_FONT_FAMILY,
        },
      }).render().pixels;

    const pxWith = renderPixels(withTitleSvg);
    const pxWithout = renderPixels(withoutTitleSvg);

    // Inspect top title band (y = 0..50, x = 0..800): must contain significant rendered ink pixels
    let diffPixelsInTitleBand = 0;
    const width = 800;
    for (let y = 0; y < 50; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const dr = Math.abs(pxWith[idx] - pxWithout[idx]);
        const dg = Math.abs(pxWith[idx + 1] - pxWithout[idx + 1]);
        const db = Math.abs(pxWith[idx + 2] - pxWithout[idx + 2]);
        if (dr + dg + db > 30) {
          diffPixelsInTitleBand += 1;
        }
      }
    }

    // A full Vietnamese title at 18px bold produces well over 1,000 ink pixels in the title band
    expect(diffPixelsInTitleBand).toBeGreaterThan(1_000);
  });

  it('handles 12 concurrent render jobs through RenderPool without failure', async () => {
    const pool = new RenderPool({
      concurrency: 2,
      maxQueueSize: 20,
      timeoutMs: 10_000,
    });

    try {
      const jobs = Array.from({ length: 12 }, (_, idx) => {
        const input = renderChartInputSchema.parse({
          type: idx % 2 === 0 ? 'bar' : 'pie',
          title: `Biểu đồ #${idx + 1}`,
          ...(idx % 2 === 0
            ? { xAxis: { categories: ['Q1', 'Q2'] }, series: [{ name: 'S', data: [idx + 1, idx + 5] }] }
            : { data: [{ name: 'A', value: 30 }, { name: 'B', value: 70 }] }),
        });
        return pool.render({
          option: buildEChartsOption(input),
          width: 600,
          height: 400,
          scale: 1,
          format: 'png',
          fontFiles: FONT_FILES,
        });
      });

      const results = await Promise.all(jobs);
      expect(results).toHaveLength(12);
      for (const r of results) {
        expect(r.format).toBe('png');
        expect(Array.from(r.png!.slice(0, 8))).toEqual(PNG_MAGIC);
      }
    } finally {
      await pool.close();
    }
  }, 30_000);

  it('rejects with RenderQueueFullError when queue capacity is exceeded', async () => {
    const pool = new RenderPool({
      concurrency: 1,
      maxQueueSize: 1,
      timeoutMs: 10_000,
    });

    try {
      const option = buildEChartsOption(
        renderChartInputSchema.parse({
          type: 'bar',
          xAxis: { categories: ['A', 'B'] },
          series: [{ name: 'S', data: [1, 2] }],
        }),
      );
      const job = {
        option,
        width: 600,
        height: 400,
        scale: 1 as const,
        format: 'png' as const,
        fontFiles: FONT_FILES,
      };

      const p1 = pool.render(job);
      const p2 = pool.render(job);
      const p3 = pool.render(job); // exceeds maxQueueSize=1 while slot 1 is busy and p2 is queued

      await expect(p3).rejects.toThrow(RenderQueueFullError);
      await Promise.all([p1, p2]);
    } finally {
      await pool.close();
    }
  }, 20_000);
});
