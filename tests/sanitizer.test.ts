import { describe, expect, it } from 'vitest';
import {
  assertSafeSvg,
  OptionSanitizationError,
  sanitizeEChartsOption,
} from '../src/chart/sanitizer.js';

describe('sanitizeEChartsOption', () => {
  it('allows valid ECharts option with safe template formatters', () => {
    const option = {
      title: { text: 'Doanh thu quý 1' },
      tooltip: { formatter: '{b}: {c} ({d}%)' },
      series: [{ type: 'bar', data: [10, 20, 30], label: { formatter: '{@score} điểm' } }],
    };
    const sanitized = sanitizeEChartsOption(option);
    expect(sanitized.title).toEqual({ text: 'Doanh thu quý 1' });
  });

  it('rejects JS functions inside option', () => {
    expect(() =>
      sanitizeEChartsOption({
        tooltip: { formatter: () => 'hack' },
      }),
    ).toThrow(OptionSanitizationError);
  });

  it('rejects JS code strings inside formatter fields', () => {
    expect(() =>
      sanitizeEChartsOption({
        tooltip: { formatter: 'function(params) { return params.value; }' },
      }),
    ).toThrow(OptionSanitizationError);

    expect(() =>
      sanitizeEChartsOption({
        axisLabel: { formatter: '(val) => val * 2' },
      }),
    ).toThrow(OptionSanitizationError);
  });

  it('rejects prototype pollution keys', () => {
    const malicious = JSON.parse('{"__proto__": {"polluted": true}}');
    expect(() => sanitizeEChartsOption(malicious)).toThrow(OptionSanitizationError);
  });

  it('rejects external/local resource URIs (SSRF protection)', () => {
    expect(() =>
      sanitizeEChartsOption({
        series: [{ type: 'scatter', symbol: 'image://http://169.254.169.254/latest/meta-data/' }],
      }),
    ).toThrow(OptionSanitizationError);

    expect(() =>
      sanitizeEChartsOption({
        backgroundColor: 'file:///etc/passwd',
      }),
    ).toThrow(OptionSanitizationError);

    expect(() =>
      sanitizeEChartsOption({
        graphic: [{ type: 'image', style: { image: 'https://evil.example/x.png' } }],
      }),
    ).toThrow(OptionSanitizationError);
  });

  it('rejects excessive nesting depth', () => {
    let deep: Record<string, unknown> = { value: 1 };
    for (let i = 0; i < 15; i++) {
      deep = { nested: deep };
    }
    expect(() => sanitizeEChartsOption(deep)).toThrow(OptionSanitizationError);
  });

  it('rejects too many data points or series', () => {
    expect(() =>
      sanitizeEChartsOption({
        series: [{ type: 'line', data: new Array(10_001).fill(1) }],
      }),
    ).toThrow(OptionSanitizationError);

    expect(() =>
      sanitizeEChartsOption({
        series: Array.from({ length: 31 }, () => ({ type: 'line', data: [1] })),
      }),
    ).toThrow(OptionSanitizationError);
  });

  it('blocks SVG containing <image> or external href references', () => {
    expect(() =>
      assertSafeSvg('<svg xmlns="http://www.w3.org/2000/svg"><image href="file:///etc/passwd"/></svg>'),
    ).toThrow(OptionSanitizationError);

    expect(() =>
      assertSafeSvg('<svg xmlns="http://www.w3.org/2000/svg"><use xlink:href="https://evil.com/a.svg"/></svg>'),
    ).toThrow(OptionSanitizationError);

    expect(assertSafeSvg('<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>')).toContain(
      '<rect',
    );
  });
});
