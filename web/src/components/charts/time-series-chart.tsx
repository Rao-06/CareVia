import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts';

import { chartTheme, seriesColor } from '@/config/chart-theme';
import type { Granularity } from '@/utils/date-range';
import { formatNumber } from '@/utils/format';

export interface SeriesDef {
  key: string;
  label: string;
}

export type TimePoint = { bucket: string } & Record<string, number | string>;

const utc = (bucket: string) => new Date(`${bucket}T00:00:00Z`);

/** Short axis label for a bucket's first day. */
export function bucketLabel(bucket: string, granularity: Granularity, long = false): string {
  const d = utc(bucket);
  const opts: Intl.DateTimeFormatOptions =
    granularity === 'year'
      ? { year: 'numeric' }
      : granularity === 'month'
        ? { month: 'short', year: long ? 'numeric' : '2-digit' }
        : { day: 'numeric', month: 'short', ...(long ? { year: 'numeric' } : {}) };
  const text = new Intl.DateTimeFormat(undefined, { ...opts, timeZone: 'UTC' }).format(d);
  return granularity === 'week' && long ? `Week of ${text}` : text;
}

function ChartTooltip({ active, payload, label, granularity, series, formatValue = formatNumber }: TooltipContentProps<number, string> & { granularity: Granularity; series: SeriesDef[]; formatValue?: (v: number) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl bg-surface px-3 py-2 text-sm shadow-floating ring-1 ring-line">
      <p className="mb-1 font-semibold text-ink">{bucketLabel(String(label), granularity, true)}</p>
      {series.map((s, i) => {
        const item = payload.find((p) => p.dataKey === s.key);
        return (
          <p key={s.key} className="flex items-center gap-2 text-ink-secondary">
            <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: seriesColor(i) }} />
            {s.label}: <span className="font-semibold text-ink">{formatValue(Number(item?.value ?? 0))}</span>
          </p>
        );
      })}
    </div>
  );
}

export interface TimeSeriesChartProps {
  data: TimePoint[];
  series: SeriesDef[];
  granularity: Granularity;
  /** Bars for counts per period (default); lines to compare 2+ trends. */
  kind?: 'bar' | 'line';
  /** Values in the tooltip (default: a grouped number), e.g. money. */
  formatValue?: (value: number) => string;
  /** Short values on the y-axis, e.g. "PKR 12K". */
  formatAxis?: (value: number) => string;
}

/**
 * Counts over time, in the Carevia chart style: thin marks, recessive grid,
 * one y-axis, colours in fixed series order, hover tooltip.
 */
export function TimeSeriesChart({ data, series, granularity, kind = 'bar', formatValue, formatAxis }: TimeSeriesChartProps) {
  const axis = { stroke: chartTheme.axis, tick: { fill: chartTheme.tick, fontSize: chartTheme.fontSize }, tickLine: false };
  const common = { data, margin: { top: 8, right: 8, bottom: 0, left: -12 } };
  const xAxis = <XAxis dataKey="bucket" {...axis} tickFormatter={(b: string) => bucketLabel(b, granularity)} minTickGap={16} />;
  const yAxis = <YAxis {...axis} axisLine={false} allowDecimals={false} width={formatAxis ? 64 : 44} tickFormatter={(v: number) => (formatAxis ? formatAxis(v) : formatNumber(v))} />;
  const grid = <CartesianGrid stroke={chartTheme.grid} vertical={false} />;
  const tooltip = (
    <Tooltip
      cursor={kind === 'bar' ? { fill: 'rgb(7 155 112 / 0.06)' } : { stroke: chartTheme.axis }}
      content={(props) => <ChartTooltip {...(props as TooltipContentProps<number, string>)} granularity={granularity} series={series} formatValue={formatValue} />}
    />
  );

  return (
    <ResponsiveContainer width="100%" height="100%">
      {kind === 'bar' ? (
        <BarChart {...common} barCategoryGap={data.length > 40 ? 1 : '20%'} barGap={chartTheme.gap}>
          {grid}
          {xAxis}
          {yAxis}
          {tooltip}
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.label} fill={seriesColor(i)} radius={[chartTheme.barRadius, chartTheme.barRadius, 0, 0]} maxBarSize={32} />
          ))}
        </BarChart>
      ) : (
        <LineChart {...common}>
          {grid}
          {xAxis}
          {yAxis}
          {tooltip}
          {series.map((s, i) => (
            <Line
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.label}
              stroke={seriesColor(i)}
              strokeWidth={chartTheme.lineWidth}
              dot={data.length <= 31 ? { r: 3, strokeWidth: 2, fill: chartTheme.surface } : false}
              activeDot={{ r: 5, strokeWidth: 2, stroke: chartTheme.surface }}
            />
          ))}
        </LineChart>
      )}
    </ResponsiveContainer>
  );
}
