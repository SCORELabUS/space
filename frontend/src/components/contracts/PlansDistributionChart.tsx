import { FiArrowUpRight } from 'react-icons/fi';
import type { ContractStats } from '../../lib/contracts';

const palette = [
  'var(--plot)',
  'var(--plan-blue)',
  'var(--plan-gold)',
  '#9976bd',
  '#bd7084',
  '#699492',
];
const sum = (data: Map<string, number>) => [...data.values()].reduce((a, b) => a + b, 0);
export default function PlansDistributionChart({
  stats,
  onService,
}: {
  stats: ContractStats;
  onService: (name: string) => void;
}) {
  const plans = [...stats.plans].sort((a, b) => b[1] - a[1]);
  const services = [...stats.services].sort((a, b) => sum(b[1]) - sum(a[1]));
  const max = sum(services[0]?.[1] ?? new Map());
  const total = stats.subscriptions;
  let cursor = 0;
  const segments = plans.map(([name, count], i) => {
    const start = cursor;
    const share = (count / total) * 100;
    cursor += share;
    return { name, count, start, share, color: palette[i % palette.length] };
  });
  return (
    <>
      <section className="panel contract-plot">
        <h2>Plan distribution</h2>
        <p>Share of matching service subscriptions</p>
        <div className="plan-share">
          <div
            className="plan-ring"
            aria-hidden
            style={{
              background: segments.length
                ? `conic-gradient(${segments.map(s => `${s.color} ${s.start}% ${s.start + s.share}%`).join(',')})`
                : 'var(--rule)',
            }}
          >
            <div>
              <strong>{total.toLocaleString('en')}</strong>Subscriptions
            </div>
          </div>
          <ul>
            {segments.map(({ name, count, share, color }) => (
              <li key={name}>
                <i style={{ background: color }} />
                {name}
                <b>{count.toLocaleString('en')}</b>
                <span>{share.toFixed(1)}%</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <section className="panel contract-plot">
        <h2>Subscriptions by service</h2>
        <p>Select a service to see its contracts</p>
        <div className="plan-services">
          {services.map(([name, counts]) => (
            <button key={name} className="cursor-pointer" onClick={() => onService(name)}>
              <span>
                {name}
                <FiArrowUpRight aria-hidden />
              </span>
              <span className="service-track">
                {segments.map(({ name: plan, color }) => {
                  const n = counts.get(plan) ?? 0;
                  return n > 0 ? (
                    <span
                      key={plan}
                      style={{ width: (100 * n) / max + '%', background: color }}
                      title={plan + ' · ' + n}
                    >
                      <span className="sr-only">
                        {plan} {n}{' '}
                      </span>
                    </span>
                  ) : null;
                })}
              </span>
              <b>{sum(counts).toLocaleString('en')}</b>
            </button>
          ))}
        </div>
        <details className="contract-table">
          <summary className="cursor-pointer">View counts by plan</summary>
          <div>
            <table>
              <thead>
                <tr>
                  <th>Service</th>
                  {plans.map(([plan]) => (
                    <th key={plan}>{plan}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {services.map(([name, map]) => (
                  <tr key={name}>
                    <th>{name}</th>
                    {plans.map(([plan]) => (
                      <td key={plan}>{map.get(plan) ?? 0}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>
    </>
  );
}
