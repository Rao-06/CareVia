import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';

import { chartTheme, seriesColor } from '@/config/chart-theme';
import { formatNumber, formatPercent } from '@/utils/format';

export interface DonutSlice {
  label: string;
  value: number;
}

/**
 * Parts of a whole, with the total in the middle. At most 3 slices (the
 * colours validated for any pair); fold the rest into "Other" before calling.
 * Slices are separated by a 2px gap in the card's colour.
 */
export function DonutChart({ slices, totalLabel }: { slices: DonutSlice[]; totalLabel: string }) {
  if (slices.length > 3) throw new RangeError('DonutChart supports 3 slices; fold the rest into "Other".');
  const total = slices.reduce((n, s) => n + s.value, 0);

  return (
    <div className="relative grid h-full grid-cols-1 items-center gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
      <div className="relative h-full min-h-40">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="value"
              nameKey="label"
              innerRadius="64%"
              outerRadius="92%"
              startAngle={90}
              endAngle={-270}
              stroke={chartTheme.surface}
              strokeWidth={chartTheme.gap}
              isAnimationActive={false}>
              {slices.map((s, i) => (
                <Cell key={s.label} fill={seriesColor(i)} />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) => {
                const p = payload?.[0];
                if (!active || !p) return null;
                const value = Number(p.value ?? 0);
                return (
                  <div className="rounded-xl bg-surface px-3 py-2 text-sm shadow-floating ring-1 ring-line">
                    <p className="font-semibold text-ink">{String(p.name)}</p>
                    <p className="text-ink-secondary">
                      {formatNumber(value)} · {formatPercent(total ? value / total : 0)}
                    </p>
                  </div>
                );
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-extrabold text-ink">{formatNumber(total)}</span>
          <span className="text-xs text-ink-secondary">{totalLabel}</span>
        </div>
      </div>
      {/* Direct labels: name, count and share, in text colours. */}
      <ul className="flex flex-col gap-2 text-sm">
        {slices.map((s, i) => (
          <li key={s.label} className="flex items-center gap-2">
            <span aria-hidden="true" className="size-3 shrink-0 rounded-full" style={{ background: seriesColor(i) }} />
            <span className="text-ink-secondary">{s.label}</span>
            <span className="ml-auto pl-3 font-bold text-ink">{formatNumber(s.value)}</span>
            <span className="w-14 text-right text-xs text-ink-secondary">{formatPercent(total ? s.value / total : 0)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
