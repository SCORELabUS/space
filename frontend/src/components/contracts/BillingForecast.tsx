import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { ContractStats } from '../../lib/contracts';
const date = (s: string) =>
  new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export default function BillingForecast({ periods }: { periods: ContractStats['periods'] }) {
  const groups = [
    { key: 'automatic', label: 'Auto-renewal', color: 'var(--plot)' },
    { key: 'manual', label: 'Renewal off', color: 'var(--plan-gold)' },
    { key: 'unknown', label: 'Unknown', color: 'var(--other)' },
  ] as const;
  const rows = groups
    .map(g => ({ ...g, total: periods.reduce((n, d) => n + d[g.key], 0) }))
    .filter(g => g.total || g.key !== 'unknown');
  return (
    <section className="panel contract-plot">
      <h2>Upcoming period ends</h2>
      <p>Active contracts · Next 28 days (UTC)</p>
      <div className="billing-key">
        {rows.map(g => (
          <span key={g.key}>
            <i style={{ background: g.color }} />
            {g.label} <b>{g.total}</b>
          </span>
        ))}
      </div>
      {rows.some(g => g.total) ? (
        <div aria-hidden className="h-40">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={periods} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--rule)" strokeDasharray="3 3" />
              <XAxis
                dataKey="date"
                tickFormatter={date}
                axisLine={false}
                tickLine={false}
                minTickGap={20}
                tick={{ fontSize: 11, fill: 'var(--sub)' }}
              />
              <YAxis
                allowDecimals={false}
                width={26}
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fill: 'var(--sub)' }}
              />
              <Tooltip
                labelFormatter={v => date(String(v))}
                cursor={{ fill: 'var(--hover)' }}
                contentStyle={{
                  background: 'var(--sheet)',
                  border: '1px solid var(--edge)',
                  borderRadius: 10,
                }}
                itemStyle={{ color: 'var(--ink)' }}
              />
              {rows.map(g => (
                <Bar
                  key={g.key}
                  name={g.label}
                  dataKey={g.key}
                  fill={g.color}
                  stackId="ends"
                  maxBarSize={20}
                  isAnimationActive={false}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p>No active billing periods ending in this window.</p>
      )}
      <details className="contract-table">
        <summary className="cursor-pointer">View daily counts</summary>
        <div>
          <table>
            <thead>
              <tr>
                <th>Date</th>
                {rows.map(g => (
                  <th key={g.key}>{g.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {periods.map(day => (
                <tr key={day.date}>
                  <th>{date(day.date)}</th>
                  {rows.map(g => (
                    <td key={g.key}>{day[g.key]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
