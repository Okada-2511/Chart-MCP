import { describe, expect, it } from 'vitest';
import {
  MAX_DATA_POINTS,
  renderChartInputSchema,
  renderEChartsOptionInputSchema,
  resolveEffectiveScale,
} from '../src/chart/schemas.js';

describe('renderChartInputSchema', () => {
  it('validates all 10 chart types with valid payloads', () => {
    const validPayloads = [
      { type: 'bar', xAxis: { categories: ['A', 'B'] }, series: [{ name: 'S1', data: [10, 20] }] },
      { type: 'line', xAxis: { categories: ['A', 'B'] }, series: [{ name: 'S1', data: [10, 20] }] },
      { type: 'area', xAxis: { categories: ['A', 'B'] }, series: [{ name: 'S1', data: [10, 20] }] },
      {
        type: 'combo',
        xAxis: { categories: ['Q1', 'Q2'] },
        yAxis: { left: { label: 'Revenue' }, right: { label: 'Growth', unit: '%' } },
        series: [
          { name: 'Rev', seriesType: 'bar', yAxisIndex: 0, data: [10, 20] },
          { name: 'Growth', seriesType: 'line', yAxisIndex: 1, data: [5, 12] },
        ],
      },
      { type: 'pie', data: [{ name: 'A', value: 40 }, { name: 'B', value: 60 }] },
      { type: 'donut', data: [{ name: 'A', value: 40 }, { name: 'B', value: 60 }] },
      { type: 'scatter', series: [{ name: 'Pts', data: [[1, 2], [3, 4]] }] },
      {
        type: 'radar',
        indicators: [
          { name: 'Speed', max: 100 },
          { name: 'Cost', max: 100 },
          { name: 'Quality', max: 100 },
        ],
        series: [{ name: 'V1', values: [80, 70, 90] }],
      },
      {
        type: 'heatmap',
        xAxis: { categories: ['Mon', 'Tue'] },
        yAxis: { categories: ['AM', 'PM'] },
        data: [[0, 0, 5], [1, 1, 10]],
      },
      { type: 'funnel', data: [{ name: 'Visit', value: 100 }, { name: 'Buy', value: 20 }] },
    ];

    for (const payload of validPayloads) {
      const result = renderChartInputSchema.safeParse(payload);
      expect(result.success, `Failed for type=${payload.type}`).toBe(true);
    }
  });

  it('rejects combo chart using yAxisIndex=1 without yAxis.right', () => {
    const res = renderChartInputSchema.safeParse({
      type: 'combo',
      xAxis: { categories: ['Q1', 'Q2'] },
      yAxis: { left: { label: 'Revenue' } },
      series: [{ name: 'Growth', seriesType: 'line', yAxisIndex: 1, data: [5, 12] }],
    });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.issues[0].message).toContain('yAxis.right');
    }
  });

  it('rejects radar chart when values length does not match indicators length', () => {
    const res = renderChartInputSchema.safeParse({
      type: 'radar',
      indicators: [
        { name: 'A', max: 100 },
        { name: 'B', max: 100 },
        { name: 'C', max: 100 },
      ],
      series: [{ name: 'S1', values: [10, 20, 30, 40] }],
    });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.issues[0].message).toContain('indicators');
    }
  });

  it('rejects heatmap cell indices out of bounds', () => {
    const res = renderChartInputSchema.safeParse({
      type: 'heatmap',
      xAxis: { categories: ['A', 'B'] },
      yAxis: { categories: ['X', 'Y'] },
      data: [[5, 0, 10]],
    });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.issues[0].message).toContain('out of bounds');
    }
  });

  it('enforces 16MP output pixel budget', () => {
    const tooLarge = renderChartInputSchema.safeParse({
      type: 'bar',
      width: 2400,
      height: 2400,
      scale: 3,
      xAxis: { categories: ['A'] },
      series: [{ name: 'S', data: [1] }],
    });
    expect(tooLarge.success).toBe(false);

    const rawTooLarge = renderEChartsOptionInputSchema.safeParse({
      option: { series: [] },
      width: 2400,
      height: 2400,
      scale: 2,
    });
    expect(rawTooLarge.success).toBe(false);
  });

  it('rejects datasets exceeding MAX_DATA_POINTS', () => {
    const bigData = Array.from({ length: MAX_DATA_POINTS + 1 }, (_, i) => i);
    const res = renderChartInputSchema.safeParse({
      type: 'line',
      xAxis: { categories: ['A'] },
      series: [{ name: 'Huge', data: bigData }],
    });
    expect(res.success).toBe(false);
  });

  it('resolves effective scale consistently by format and outputMode', () => {
    expect(resolveEffectiveScale('png', 'inline')).toBe(1);
    expect(resolveEffectiveScale('png', 'both')).toBe(1);
    expect(resolveEffectiveScale('png', 'url')).toBe(2);
    expect(resolveEffectiveScale('png', 'file')).toBe(2);
    expect(resolveEffectiveScale('png', 'inline', 2)).toBe(2);
    expect(resolveEffectiveScale('svg', 'url', 3)).toBe(1);
  });
});
