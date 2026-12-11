import type { RenderChartInput } from './schemas.js';
import { CHART_THEMES, type ChartTheme } from './themes.js';

export type EChartsOption = Record<string, unknown>;

function buildBaseOption(input: RenderChartInput, theme: ChartTheme): EChartsOption {
  const hasTitle = Boolean(input.title || input.subtitle);
  return {
    animation: false,
    backgroundColor: theme.backgroundColor,
    color: theme.palette,
    textStyle: {
      fontFamily: theme.fontFamily,
      color: theme.textColor,
      fontSize: 12,
    },
    title: hasTitle
      ? {
          text: input.title ?? '',
          subtext: input.subtitle ?? '',
          left: 'center',
          top: 14,
          textStyle: {
            fontFamily: theme.fontFamily,
            color: theme.textColor,
            fontSize: 18,
            fontWeight: 'bold',
          },
          subtextStyle: {
            fontFamily: theme.fontFamily,
            color: theme.subtextColor,
            fontSize: 12,
          },
        }
      : undefined,
  };
}

function getTopOffset(input: RenderChartInput, hasLegend: boolean): number {
  let top = 28;
  if (input.title) top += 30;
  if (input.subtitle) top += 20;
  if (hasLegend) top += 32;
  return top;
}

function buildLegend(theme: ChartTheme, input: RenderChartInput, show: boolean) {
  if (!show) return undefined;
  let top = 12;
  if (input.title) top += 34;
  if (input.subtitle) top += 20;
  return {
    top,
    left: 'center',
    textStyle: {
      fontFamily: theme.fontFamily,
      color: theme.textColor,
      fontSize: 12,
    },
  };
}

function formatAxisLabel(unit?: string): string {
  return unit ? `{value} ${unit}` : '{value}';
}

function buildNumericAxis(
  theme: ChartTheme,
  spec?: { label?: string; unit?: string; min?: number; max?: number },
  position?: 'left' | 'right',
) {
  return {
    type: 'value' as const,
    name: spec?.label,
    nameLocation: 'middle' as const,
    nameGap: 44,
    nameTextStyle: {
      fontFamily: theme.fontFamily,
      color: theme.subtextColor,
      fontSize: 12,
    },
    position,
    min: spec?.min,
    max: spec?.max,
    axisLine: { show: true, lineStyle: { color: theme.axisLineColor } },
    axisLabel: {
      fontFamily: theme.fontFamily,
      color: theme.textColor,
      formatter: formatAxisLabel(spec?.unit),
    },
    splitLine: {
      show: position !== 'right',
      lineStyle: { color: theme.splitLineColor, type: 'dashed' as const },
    },
  };
}

function buildCategoryAxis(
  theme: ChartTheme,
  categories: string[],
  label?: string,
  boundaryGap = true,
) {
  return {
    type: 'category' as const,
    data: categories,
    boundaryGap,
    name: label,
    nameLocation: 'middle' as const,
    nameGap: 32,
    nameTextStyle: {
      fontFamily: theme.fontFamily,
      color: theme.subtextColor,
      fontSize: 12,
    },
    axisLine: { lineStyle: { color: theme.axisLineColor } },
    axisLabel: {
      fontFamily: theme.fontFamily,
      color: theme.textColor,
      interval: 'auto' as const,
    },
  };
}

export function buildEChartsOption(input: RenderChartInput): EChartsOption {
  const theme = CHART_THEMES[input.theme];
  const base = buildBaseOption(input, theme);

  switch (input.type) {
    case 'bar': {
      const showLegend = input.series.length > 1;
      const catAxis = buildCategoryAxis(theme, input.xAxis.categories, input.xAxis.label, true);
      const valAxis = buildNumericAxis(theme, input.yAxis);

      return {
        ...base,
        legend: buildLegend(theme, input, showLegend),
        grid: {
          top: getTopOffset(input, showLegend),
          left: 24,
          right: 28,
          bottom: input.xAxis.label ? 44 : 24,
          containLabel: true,
        },
        xAxis: input.horizontal ? valAxis : catAxis,
        yAxis: input.horizontal ? catAxis : valAxis,
        series: input.series.map((s) => ({
          name: s.name,
          type: 'bar',
          data: s.data,
          stack: s.stack,
          itemStyle: {
            color: s.color,
            borderRadius: input.horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0],
          },
          label: s.showValues
            ? {
                show: true,
                position: input.horizontal ? 'right' : 'top',
                fontFamily: theme.fontFamily,
                color: theme.textColor,
                fontSize: 11,
              }
            : undefined,
        })),
      };
    }

    case 'line':
    case 'area': {
      const showLegend = input.series.length > 1;
      const isArea = input.type === 'area';

      return {
        ...base,
        legend: buildLegend(theme, input, showLegend),
        grid: {
          top: getTopOffset(input, showLegend),
          left: 24,
          right: 28,
          bottom: input.xAxis.label ? 44 : 24,
          containLabel: true,
        },
        xAxis: buildCategoryAxis(theme, input.xAxis.categories, input.xAxis.label, !isArea),
        yAxis: buildNumericAxis(theme, input.yAxis),
        series: input.series.map((s) => ({
          name: s.name,
          type: 'line',
          data: s.data,
          smooth: s.smooth ?? false,
          stack: s.stack,
          symbolSize: 6,
          lineStyle: { width: 2.5, color: s.color },
          itemStyle: s.color ? { color: s.color } : undefined,
          areaStyle: isArea ? { opacity: 0.28 } : undefined,
          label: s.showValues
            ? {
                show: true,
                position: 'top',
                fontFamily: theme.fontFamily,
                color: theme.textColor,
                fontSize: 11,
              }
            : undefined,
        })),
      };
    }

    case 'combo': {
      const showLegend = input.series.length > 1;
      const yAxes = [buildNumericAxis(theme, input.yAxis.left, 'left')];
      if (input.yAxis.right) {
        yAxes.push(buildNumericAxis(theme, input.yAxis.right, 'right'));
      }

      return {
        ...base,
        legend: buildLegend(theme, input, showLegend),
        grid: {
          top: getTopOffset(input, showLegend),
          left: 24,
          right: input.yAxis.right ? 36 : 28,
          bottom: input.xAxis.label ? 44 : 24,
          containLabel: true,
        },
        xAxis: buildCategoryAxis(theme, input.xAxis.categories, input.xAxis.label, true),
        yAxis: yAxes,
        series: input.series.map((s) => ({
          name: s.name,
          type: s.seriesType,
          yAxisIndex: s.yAxisIndex,
          data: s.data,
          smooth: s.seriesType === 'line' ? (s.smooth ?? false) : undefined,
          stack: s.stack,
          itemStyle: {
            color: s.color,
            borderRadius: s.seriesType === 'bar' ? [4, 4, 0, 0] : undefined,
          },
          lineStyle: s.seriesType === 'line' ? { width: 2.5, color: s.color } : undefined,
          label: s.showValues
            ? {
                show: true,
                position: 'top',
                fontFamily: theme.fontFamily,
                color: theme.textColor,
                fontSize: 11,
              }
            : undefined,
        })),
      };
    }

    case 'pie':
    case 'donut': {
      const isDonut = input.type === 'donut';
      const centerY = input.title ? '56%' : '52%';

      return {
        ...base,
        legend: {
          bottom: 12,
          left: 'center',
          textStyle: {
            fontFamily: theme.fontFamily,
            color: theme.textColor,
            fontSize: 12,
          },
        },
        series: [
          {
            type: 'pie',
            radius: isDonut ? ['40%', '68%'] : '66%',
            center: ['50%', centerY],
            avoidLabelOverlap: true,
            itemStyle: {
              borderRadius: isDonut ? 6 : 2,
              borderColor: theme.backgroundColor,
              borderWidth: 2,
            },
            label: {
              show: true,
              fontFamily: theme.fontFamily,
              color: theme.textColor,
              fontSize: 12,
              formatter: input.showPercentages ? '{b}: {d}%' : '{b}: {c}',
            },
            data: input.data.map((d) => ({
              name: d.name,
              value: d.value,
              itemStyle: d.color ? { color: d.color } : undefined,
            })),
          },
        ],
      };
    }

    case 'scatter': {
      const showLegend = input.series.length > 1;
      return {
        ...base,
        legend: buildLegend(theme, input, showLegend),
        grid: {
          top: getTopOffset(input, showLegend),
          left: 24,
          right: 28,
          bottom: input.xAxis?.label ? 44 : 24,
          containLabel: true,
        },
        xAxis: buildNumericAxis(theme, input.xAxis),
        yAxis: buildNumericAxis(theme, input.yAxis),
        series: input.series.map((s) => ({
          name: s.name,
          type: 'scatter',
          data: s.data,
          symbolSize: s.symbolSize ?? 10,
          itemStyle: s.color ? { color: s.color } : undefined,
        })),
      };
    }

    case 'radar': {
      const showLegend = input.series.length > 1;
      return {
        ...base,
        legend: buildLegend(theme, input, showLegend),
        radar: {
          center: ['50%', input.title ? '57%' : '53%'],
          radius: '62%',
          indicator: input.indicators.map((ind) => ({ name: ind.name, max: ind.max })),
          axisName: {
            fontFamily: theme.fontFamily,
            color: theme.textColor,
            fontSize: 12,
          },
          splitLine: { lineStyle: { color: theme.splitLineColor } },
          axisLine: { lineStyle: { color: theme.axisLineColor } },
        },
        series: [
          {
            type: 'radar',
            data: input.series.map((s) => ({
              name: s.name,
              value: s.values,
              lineStyle: s.color ? { color: s.color, width: 2 } : { width: 2 },
              itemStyle: s.color ? { color: s.color } : undefined,
              areaStyle: { opacity: s.areaOpacity ?? 0.2 },
            })),
          },
        ],
      };
    }

    case 'heatmap': {
      const values = input.data.map((cell) => cell[2]);
      const dataMin = values.length > 0 ? Math.min(...values) : 0;
      const dataMax = values.length > 0 ? Math.max(...values) : 100;
      const min = input.visualMap?.min ?? dataMin;
      const max = input.visualMap?.max ?? (dataMax === dataMin ? dataMin + 1 : dataMax);

      return {
        ...base,
        grid: {
          top: getTopOffset(input, false),
          left: 24,
          right: 28,
          bottom: 64,
          containLabel: true,
        },
        xAxis: buildCategoryAxis(theme, input.xAxis.categories, input.xAxis.label, true),
        yAxis: buildCategoryAxis(theme, input.yAxis.categories, input.yAxis.label, true),
        visualMap: {
          min,
          max,
          calculable: false,
          orient: 'horizontal',
          left: 'center',
          bottom: 10,
          inRange: {
            color: input.visualMap?.colors ?? theme.heatmapColors,
          },
          textStyle: {
            fontFamily: theme.fontFamily,
            color: theme.textColor,
            fontSize: 11,
          },
        },
        series: [
          {
            type: 'heatmap',
            data: input.data,
            label: {
              show: input.visualMap?.showValues ?? true,
              fontFamily: theme.fontFamily,
              color: theme.textColor,
              fontSize: 11,
            },
            itemStyle: {
              borderColor: theme.backgroundColor,
              borderWidth: 1,
            },
          },
        ],
      };
    }

    case 'funnel': {
      return {
        ...base,
        legend: {
          bottom: 12,
          left: 'center',
          textStyle: {
            fontFamily: theme.fontFamily,
            color: theme.textColor,
            fontSize: 12,
          },
        },
        series: [
          {
            type: 'funnel',
            left: '12%',
            right: '12%',
            top: getTopOffset(input, false),
            bottom: 52,
            sort: input.sort,
            gap: 2,
            label: {
              show: true,
              position: 'inside',
              fontFamily: theme.fontFamily,
              color: '#FFFFFF',
              fontSize: 12,
              formatter: '{b}: {c}',
            },
            itemStyle: {
              borderColor: theme.backgroundColor,
              borderWidth: 1,
            },
            data: input.data.map((d) => ({
              name: d.name,
              value: d.value,
              itemStyle: d.color ? { color: d.color } : undefined,
            })),
          },
        ],
      };
    }
  }
}

export function applyDefaultThemeToRawOption(
  option: Record<string, unknown>,
  themeName: RenderChartInput['theme'],
): EChartsOption {
  const theme = CHART_THEMES[themeName];
  const existingTextStyle =
    option.textStyle && typeof option.textStyle === 'object' && !Array.isArray(option.textStyle)
      ? (option.textStyle as Record<string, unknown>)
      : {};

  return {
    backgroundColor: theme.backgroundColor,
    color: theme.palette,
    ...option,
    animation: false,
    textStyle: {
      color: theme.textColor,
      ...existingTextStyle,
      fontFamily: theme.fontFamily,
    },
  } as EChartsOption;
}
