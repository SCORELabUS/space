import { useId } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

export default function LineChartCard({
  title,
  labels,
  data,
  loading,
}: {
  title: string;
  labels: string[];
  data: number[];
  loading: boolean;
}) {
  const id = useId();
  const entries = labels.map((label, i) => ({ label, value: data[i] }));
  const available = entries.length > 0 && entries.every(item => Number.isFinite(item.value));
  return (
    <section className="panel min-w-0 p-5">
      <h2>{title}</h2>
      {loading && !available ? (
        <p className="mt-4 text-(--sub)" role="status">
          Loading activity…
        </p>
      ) : !available ? (
        <p className="mt-4 text-(--sub)" role="alert">
          Activity is unavailable. Refresh to try again.
        </p>
      ) : (
        <>
          <p className="mt-2 mb-5 text-3xl font-semibold tracking-tight">
            {data.reduce((a, b) => a + b, 0).toLocaleString('en')}
          </p>
          <div aria-hidden="true" className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={entries} margin={{ top: 8, right: 18, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="var(--plot)" stopOpacity={0.2} />
                    <stop offset="1" stopColor="var(--plot)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 4" stroke="var(--edge)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tickFormatter={label => label.slice(0, 3)}
                  tick={{ fontSize: 12, fill: 'var(--sub)' }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  tick={{ fontSize: 12, fill: 'var(--sub)' }}
                  tickFormatter={compact.format}
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                  width={43}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: 8,
                    background: 'var(--sheet)',
                    border: '1px solid var(--edge)',
                  }}
                  itemStyle={{ color: 'var(--ink)' }}
                  formatter={value => Number(value).toLocaleString('en')}
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="value"
                  name={title}
                  stroke="var(--plot)"
                  strokeWidth={2.3}
                  fill={`url(#${id})`}
                  dot={{ r: 3, fill: 'var(--sheet)' }}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <details className="mt-3 border-t border-(--edge)">
            <summary className="cursor-pointer py-3 font-semibold text-(--brand)">
              View daily totals
            </summary>
            <dl>
              {entries.map(({ label, value }, i) => (
                <div key={i} className="flex justify-between border-t border-(--rule) py-2">
                  <dt>{label}</dt>
                  <dd>{value.toLocaleString('en')}</dd>
                </div>
              ))}
            </dl>
          </details>
        </>
      )}
    </section>
  );
}
