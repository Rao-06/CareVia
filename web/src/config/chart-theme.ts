/**
 * Chart colours and chrome for Recharts, mirroring the tokens in
 * styles/index.css (Recharts needs plain values for SVG attributes).
 *
 * Rules (from the validated palette):
 * - Series take colours in this FIXED order and keep them when filters change.
 * - Donut/pie charts use at most 3 slices of colour; fold the rest into "Other".
 * - Every chart with 2+ series has a legend and a table view, because slots
 *   3, 5 and 6 are below 3:1 contrast on white.
 * - Text is never drawn in a series colour.
 * - One y-axis per chart: two measures of different scale get two charts.
 */
export const CHART_SERIES = ['#0b7a5c', '#257de0', '#f47230', '#6a4ce2', '#ee7fac', '#f2a600'] as const;

export const chartTheme = {
  series: CHART_SERIES,
  grid: '#e3ece8',
  axis: '#b9c9c3',
  tick: '#4e6a61',
  text: '#103d32',
  surface: '#ffffff',
  fontFamily: "'Plus Jakarta Sans', ui-sans-serif, system-ui, sans-serif",
  fontSize: 12,
  lineWidth: 2,
  barRadius: 4,
  /** Gap between adjacent bars/segments, in px, so fills never touch. */
  gap: 2,
} as const;

/** The colour of the n-th series (0-based). Past the palette, fold into "Other" instead of calling this. */
export function seriesColor(index: number): string {
  const color = CHART_SERIES[index];
  if (!color) throw new RangeError(`Charts support ${CHART_SERIES.length} series; fold the rest into "Other".`);
  return color;
}
