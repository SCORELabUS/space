import type { ContractStats } from '../../lib/contracts';
export default function AddonsByPlanCharts({ stats }: { stats: ContractStats }) {
  const plans = [...stats.plans].sort((a, b) => b[1] - a[1]);
  return (
    <section className="panel contract-plot">
      <h2>Add-ons by plan</h2>
      <p>Units purchased across matching subscriptions</p>
      {!stats.addons.size && <p>No add-ons in these contracts.</p>}
      <div className="addon-plans">
        {Array.from(stats.addons, ([name, values]) => {
          const total = [...values.values()].reduce((a, b) => a + b, 0);
          return (
            <div key={name}>
              <h3>
                {name}
                <span>
                  {total.toLocaleString('en')} {total === 1 ? 'unit' : 'units'}
                </span>
              </h3>
              {plans.map(([plan]) => {
                const count = values.get(plan) ?? 0;
                const share = total ? (count / total) * 100 : 0;
                return (
                  <div className="addon-row" key={plan}>
                    <span>{plan}</span>
                    <div className="service-track">
                      <span
                        className="distribution-bar"
                        style={{ width: share + '%', background: 'var(--plot)' }}
                      />
                    </div>
                    <b>{count.toLocaleString('en')}</b>
                    <small>{total ? share.toFixed(1) + '%' : '—'}</small>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
}
