import { describe, expect, it } from 'vitest';
import { buildEChartsOption } from '../src/chart/optionBuilder.js';
import { renderChartInputSchema, type RenderChartInput } from '../src/chart/schemas.js';
import { CHART_FONT_FAMILY, type ChartThemeName } from '../src/chart/themes.js';

const THEMES: ChartThemeName[] = ['light', 'dark', 'corporate', 'pastel'];

const SAMPLE_CHARTS: Record<string, Record<string, unknown>> = {
  bar: {
    type: 'bar',
    title: 'Doanh thu quý',
    xAxis: { categories: ['Q1', 'Q2', 'Q3', 'Q4'], label: 'Quý' },
    yAxis: { label: 'Tỷ VNĐ', unit: 'tỷ' },
    series: [{ name: '2025', data: [12, 18, 25, 31], showValues: true }],
  },
  line: {
    type: 'line',
    title: 'Tăng trưởng người dùng',
    xAxis: { categories: ['Th1', 'Th2', 'Th3'] },
    series: [{ name: 'MAU', data: [100, 150, 220], smooth: true }],
  },
  area: {
    type: 'area',
    title: 'Lưu lượng mạng',
    xAxis: { categories: ['T2', 'T3', 'T4'] },
    series: [{ name: 'Traffic', data: [50, 80, 120] }],
  },
  combo: {
    type: 'combo',
    title: 'Doanh số & Tỷ suất',
    xAxis: { categories: ['Q1', 'Q2', 'Q3'] },
    yAxis: {
      left: { label: 'Doanh số', unit: 'tỷ' },
      right: { label: 'Tỷ suất', unit: '%' },
    },
    series: [
      { name: 'Doanh số', seriesType: 'bar', yAxisIndex: 0, data: [10, 20, 30] },
      { name: 'Tỷ suất', seriesType: 'line', yAxisIndex: 1, data: [12, 18, 21] },
    ],
  },
  pie: {
    type: 'pie',
    title: 'Thị phần',
    data: [{ name: 'Bắc', value: 45 }, { name: 'Trung', value: 20 }, { name: 'Nam', value: 35 }],
  },
  donut: {
    type: 'donut',
    title: 'Ngân sách',
    data: [{ name: 'Tech', value: 60 }, { name: 'Ops', value: 40 }],
  },
  scatter: {
    type: 'scatter',
    title: 'Phân tán',
    xAxis: { label: 'X' },
    yAxis: { label: 'Y' },
    series: [{ name: 'Nhóm A', data: [[1, 2], [4, 8], [7, 15]] }],
  },
  radar: {
    type: 'radar',
    title: 'Năng lực',
    indicators: [
      { name: 'Tốc độ', max: 100 },
      { name: 'Ổn định', max: 100 },
      { name: 'Bảo mật', max: 100 },
    ],
    series: [{ name: 'Hệ thống A', values: [90, 85, 95] }],
  },
  heatmap: {
    type: 'heatmap',
    title: 'Nhiệt độ truy cập',
    xAxis: { categories: ['Sáng', 'Chiều'] },
    yAxis: { categories: ['T2', 'T3'] },
    data: [[0, 0, 10], [1, 0, 30], [0, 1, 20], [1, 1, 40]],
  },
  funnel: {
    type: 'funnel',
    title: 'Phễu chuyển đổi',
    data: [{ name: 'Xem', value: 1000 }, { name: 'Mua', value: 120 }],
  },
};

describe('buildEChartsOption (10 chart types × 4 themes)', () => {
  for (const [chartType, payload] of Object.entries(SAMPLE_CHARTS)) {
    for (const theme of THEMES) {
      it(`builds valid EChartsOption for ${chartType} with ${theme} theme`, () => {
        const parsed = renderChartInputSchema.parse({ ...payload, theme }) as RenderChartInput;
        const option = buildEChartsOption(parsed);

        expect(option.animation).toBe(false);
        expect((option.textStyle as Record<string, unknown>).fontFamily).toBe(CHART_FONT_FAMILY);
        expect(option.backgroundColor).toBeTruthy();
        expect(Array.isArray(option.series)).toBe(true);
      });
    }
  }
});
