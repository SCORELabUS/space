import type { ServiceSubscription } from '@/types/Subscription';

export default function ContractAddOnsSection({ services }: { services: ServiceSubscription[] }) {
  const quantities = new Map<string, number>();
  let total = 0;
  for (const service of services) {
    for (const [name, quantity] of Object.entries(service.subscriptionAddOns ?? {})) {
      const units = Number(quantity) || 0;
      quantities.set(name, (quantities.get(name) ?? 0) + units);
      total += units;
    }
  }

  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>Add-on totals</h2>
        <span className="text-(--sub)">
          {total.toLocaleString('en')} {total === 1 ? 'unit' : 'units'}
        </span>
      </div>
      {quantities.size ? (
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-3 p-4 sm:p-5">
          {Array.from(quantities)
            .sort(([, a], [, b]) => b - a)
            .map(([name, count]) => (
              <div key={name} className="contents">
                <dt className="wrap-anywhere">{name}</dt>
                <dd className="text-right font-semibold">{count.toLocaleString('en')}</dd>
              </div>
            ))}
        </dl>
      ) : (
        <p className="p-4 text-(--sub) sm:p-5">No add-ons on this contract.</p>
      )}
    </section>
  );
}
