import RestoreSubscription from './RestoreSubscription';
import { FiClock } from 'react-icons/fi';
import { subscriptions } from '../../lib/contracts';
import type { Subscription } from '@/types/Subscription';

function dateText(value?: string) {
  if (!value || !Number.isFinite(Date.parse(value))) return '—';
  return new Date(value).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export default function ContractBillingSection({
  contract,
  onSaved,
}: {
  contract: Subscription;
  onSaved: () => void;
}) {
  const { billingPeriod: period, history = [] } = contract;
  const start = Date.parse(period?.startDate ?? '');
  const end = Date.parse(period?.endDate ?? '');
  const now = Date.now();
  const days = Math.ceil((end - now) / 86400000);
  const renewal = period?.autoRenewal ?? period?.autoRenew;
  const periods = [...history].sort(
    (a, b) => Date.parse(b.startDate ?? '') - Date.parse(a.startDate ?? '')
  );
  const created = contract.createdAt ?? periods[periods.length - 1]?.startDate ?? period?.startDate;

  return (
    <>
      <section className="panel p-4 sm:p-5">
        <h2>Billing</h2>
        {end > start && (
          <div className="period-progress">
            <div>
              <strong>
                {now < start
                  ? 'Scheduled'
                  : now > end
                    ? 'Period ended'
                    : days + ' ' + (days === 1 ? 'day' : 'days') + ' left'}
              </strong>
              <span>{Math.ceil((end - start) / 86400000)}-day period</span>
            </div>
            <div className="usage-track" aria-hidden>
              <div
                className="distribution-bar"
                style={{
                  width: Math.max(0, Math.min(100, (100 * (now - start)) / (end - start))) + '%',
                }}
              />
            </div>
          </div>
        )}
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-right font-medium [&>dt]:text-left [&>dt]:font-normal [&>dt]:text-(--sub)">
          {period?.period && (
            <>
              <dt>Period</dt>
              <dd>{period.period}</dd>
            </>
          )}
          <dt>Start date</dt>
          <dd>{dateText(period?.startDate)}</dd>
          <dt>End date</dt>
          <dd>{dateText(period?.endDate)}</dd>
          <dt>Auto-renewal</dt>
          <dd>{renewal == null ? '—' : renewal ? 'Enabled' : 'Disabled'}</dd>
          {renewal && (
            <>
              <dt>Renews every</dt>
              <dd>
                {period?.renewalDays == null
                  ? '—'
                  : period.renewalDays + (period.renewalDays === 1 ? ' day' : ' days')}
              </dd>
            </>
          )}
          <dt>Created</dt>
          <dd>{dateText(created)}</dd>
        </dl>
      </section>
      <section className="panel p-4 sm:p-5">
        <h2>History</h2>
        {periods.length === 0 ? (
          <p className="mt-3 text-(--sub)">No previous billing periods.</p>
        ) : (
          <div className="mt-2 divide-y divide-(--rule)">
            {periods.map((entry, index) => (
              <details key={index}>
                <summary className="cursor-pointer py-3 text-[13px] font-medium">
                  <FiClock aria-hidden className="mr-2 inline text-(--sub)" />
                  {dateText(entry.startDate)} – {dateText(entry.endDate)}
                </summary>
                <ul className="space-y-2 pb-3 text-[13px] text-(--sub)">
                  {subscriptions({ ...entry, userContact: contract.userContact }).map(item => (
                    <li className="wrap-anywhere" key={item.serviceName}>
                      <strong className="text-(--ink)">{item.serviceName}</strong>
                      {item.pricingVersion && ' v' + item.pricingVersion}
                      {item.subscriptionPlan && ' · ' + item.subscriptionPlan.toUpperCase()}
                      {Object.entries(item.subscriptionAddOns ?? {}).map(([addOn, units]) => (
                        <span key={addOn}>
                          {' '}
                          · {addOn} × {units}
                        </span>
                      ))}
                    </li>
                  ))}
                </ul>
                <RestoreSubscription contract={contract} entry={entry} onSaved={onSaved} />
              </details>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
