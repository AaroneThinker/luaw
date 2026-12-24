import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { shortDay } from '@/lib/dates';
import type { Activity } from './api';

const compact = new Intl.NumberFormat('en', {
  notation: 'compact',
  maximumFractionDigits: 1,
});
const full = new Intl.NumberFormat('en');

/**
 * Collections against withdrawals paid out, a pair of bars per day. Loaded
 * on its own (React.lazy) so the chart library isn't in the first download.
 */
export default function ActivityChart({
  series,
}: {
  series: Activity['currencies'][number];
}) {
  const data = series.days.map((d) => ({
    day: shortDay(d.date),
    collections: Number(d.collections),
    withdrawals: Number(d.withdrawals),
  }));
  return (
    <div className="h-64 w-full" aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis
            dataKey="day"
            tickLine={false}
            axisLine={false}
            fontSize={12}
            minTickGap={16}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            fontSize={12}
            width={48}
            tickFormatter={(v: number) => compact.format(v)}
          />
          <Tooltip
            formatter={(v) => `${series.currency} ${full.format(Number(v))}`}
            contentStyle={{
              background: 'var(--popover)',
              border: '1px solid var(--border)',
              borderRadius: 8,
              fontSize: 12,
            }}
            cursor={{ fill: 'var(--muted)' }}
          />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          <Bar
            dataKey="collections"
            name="Collected"
            fill="var(--chart-1)"
            radius={[3, 3, 0, 0]}
          />
          <Bar
            dataKey="withdrawals"
            name="Paid out"
            fill="var(--chart-3)"
            radius={[3, 3, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
