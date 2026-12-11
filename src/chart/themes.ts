export type ChartThemeName = 'light' | 'dark' | 'corporate' | 'pastel';

export interface ChartTheme {
  name: ChartThemeName;
  fontFamily: string;
  backgroundColor: string;
  textColor: string;
  subtextColor: string;
  axisLineColor: string;
  splitLineColor: string;
  palette: string[];
  heatmapColors: string[];
}

export const CHART_FONT_FAMILY = 'Noto Sans';

export const CHART_THEMES: Record<ChartThemeName, ChartTheme> = {
  light: {
    name: 'light',
    fontFamily: CHART_FONT_FAMILY,
    backgroundColor: '#FFFFFF',
    textColor: '#1F2937',
    subtextColor: '#6B7280',
    axisLineColor: '#D1D5DB',
    splitLineColor: '#E5E7EB',
    palette: ['#2563EB', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#06B6D4', '#EC4899', '#84CC16'],
    heatmapColors: ['#EFF6FF', '#93C5FD', '#3B82F6', '#1D4ED8', '#1E3A8A'],
  },
  dark: {
    name: 'dark',
    fontFamily: CHART_FONT_FAMILY,
    backgroundColor: '#0F172A',
    textColor: '#F1F5F9',
    subtextColor: '#94A3B8',
    axisLineColor: '#475569',
    splitLineColor: '#1E293B',
    palette: ['#60A5FA', '#34D399', '#FBBF24', '#F87171', '#A78BFA', '#22D3EE', '#F472B6', '#A3E635'],
    heatmapColors: ['#1E293B', '#1D4ED8', '#3B82F6', '#38BDF8', '#FDE047'],
  },
  corporate: {
    name: 'corporate',
    fontFamily: CHART_FONT_FAMILY,
    backgroundColor: '#FFFFFF',
    textColor: '#0F172A',
    subtextColor: '#475569',
    axisLineColor: '#CBD5E1',
    splitLineColor: '#E2E8F0',
    palette: ['#1E3A5F', '#2E7D9B', '#D97706', '#059669', '#64748B', '#B91C1C', '#4338CA', '#0D9488'],
    heatmapColors: ['#F1F5F9', '#BAE6FD', '#38BDF8', '#0284C7', '#1E3A5F'],
  },
  pastel: {
    name: 'pastel',
    fontFamily: CHART_FONT_FAMILY,
    backgroundColor: '#FFFDF9',
    textColor: '#374151',
    subtextColor: '#6B7280',
    axisLineColor: '#E5E7EB',
    splitLineColor: '#F3F4F6',
    palette: ['#7C9CF5', '#7AD3B5', '#F6BD7A', '#F28B82', '#B79CED', '#7DD3FC', '#F9A8D4', '#BEF264'],
    heatmapColors: ['#FEF3C7', '#FDE68A', '#FDBA74', '#FB923C', '#EA580C'],
  },
};
