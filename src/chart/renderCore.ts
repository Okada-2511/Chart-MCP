import { createRequire } from 'node:module';
import { Resvg } from '@resvg/resvg-js';
import { assertSafeSvg } from './sanitizer.js';
import { CHART_FONT_FAMILY } from './themes.js';

const require = createRequire(import.meta.url);
const echarts = require('echarts') as {
  init: (
    dom: null,
    theme?: string | object,
    opts?: { renderer?: 'svg' | 'canvas'; ssr?: boolean; width?: number; height?: number },
  ) => {
    setOption: (option: Record<string, unknown>) => void;
    renderToSVGString: () => string;
    dispose: () => void;
  };
};

export interface RenderJobInput {
  option: Record<string, unknown>;
  width: number;
  height: number;
  scale: 1 | 2 | 3;
  format: 'png' | 'svg';
  fontFiles: string[];
}

export interface RenderJobOutput {
  format: 'png' | 'svg';
  svg?: string;
  png?: Uint8Array;
  bytes: number;
  pixelWidth: number;
  pixelHeight: number;
  renderMs: number;
}

export function renderOptionSync(job: RenderJobInput): RenderJobOutput {
  const start = performance.now();
  const chart = echarts.init(null, undefined, {
    renderer: 'svg',
    ssr: true,
    width: job.width,
    height: job.height,
  });

  let svg: string;
  try {
    chart.setOption({
      ...job.option,
      animation: false,
    });
    svg = chart.renderToSVGString();
  } finally {
    chart.dispose();
  }

  const safeSvg = assertSafeSvg(svg);

  if (job.format === 'svg') {
    const bytes = Buffer.byteLength(safeSvg, 'utf8');
    return {
      format: 'svg',
      svg: safeSvg,
      bytes,
      pixelWidth: job.width,
      pixelHeight: job.height,
      renderMs: Math.round(performance.now() - start),
    };
  }

  const pixelWidth = job.width * job.scale;
  const pixelHeight = job.height * job.scale;

  const resvg = new Resvg(safeSvg, {
    fitTo: {
      mode: 'width',
      value: pixelWidth,
    },
    font: {
      fontFiles: job.fontFiles,
      loadSystemFonts: false,
      defaultFontFamily: CHART_FONT_FAMILY,
    },
  });

  const rendered = resvg.render();
  const pngBuffer = rendered.asPng();

  return {
    format: 'png',
    png: pngBuffer,
    bytes: pngBuffer.byteLength,
    pixelWidth: rendered.width,
    pixelHeight: rendered.height,
    renderMs: Math.round(performance.now() - start),
  };
}
