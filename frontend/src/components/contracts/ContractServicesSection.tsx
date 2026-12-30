import Link from '@/components/WorkspaceLink';
import { FiArrowUpRight } from 'react-icons/fi';
import type { ServiceSubscription, Subscription } from '@/types/Subscription';
import ContractUsageLevelsSection from './ContractUsageLevelsSection';

interface Props {
  services: ServiceSubscription[];
  usageLevels: Subscription['usageLevels'];
}

function ServiceLink({ name }: { name: string }) {
  return (
    <h3 className="min-w-0">
      <Link
        to={'/services/' + encodeURIComponent(name)}
        className="text-link cursor-pointer text-base"
      >
        <span className="wrap-anywhere">{name}</span>
        <FiArrowUpRight aria-hidden />
      </Link>
    </h3>
  );
}

export default function ContractServicesSection({ services, usageLevels }: Props) {
  const subscribed = new Set(services.map(service => service.serviceName));
  const additional = Object.entries(usageLevels ?? {}).filter(([name]) => !subscribed.has(name));

  return (
    <>
      <section className="panel">
        <div className="panel-heading">
          <h2>Services &amp; usage</h2>
          <span className="text-(--sub)">
            {services.length} {services.length === 1 ? 'service' : 'services'}
          </span>
        </div>
        {!services.length && (
          <p className="p-4 text-(--sub) sm:p-5">No services on this contract.</p>
        )}
        <div className="divide-y divide-(--rule)">
          {services.map(({ serviceName, pricingVersion, subscriptionPlan, subscriptionAddOns }) => {
            const addOns = Object.entries(subscriptionAddOns ?? {});
            return (
              <article key={serviceName} className="p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <ServiceLink name={serviceName} />
                  <p className="contract-plan">
                    <span className="sr-only">Plan </span>
                    {subscriptionPlan?.trim().toUpperCase() || 'No plan'}
                  </p>
                </div>
                <p className="text-[13px] text-(--sub)">
                  {pricingVersion && (
                    <>
                      <Link
                        className="text-link cursor-pointer"
                        to={
                          '/services/' +
                          encodeURIComponent(serviceName) +
                          '?' +
                          new URLSearchParams({ version: pricingVersion })
                        }
                      >
                        Pricing v{pricingVersion}
                      </Link>{' '}
                      ·{' '}
                    </>
                  )}
                  {addOns.length === 0
                    ? 'No add-ons'
                    : addOns.length + (addOns.length === 1 ? ' add-on' : ' add-ons')}
                </p>
                {addOns.length > 0 && (
                  <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
                    {addOns.map(([name, units]) => (
                      <li key={name} className="wrap-anywhere">
                        {name} <span className="text-(--sub)">× {units}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <ContractUsageLevelsSection levels={usageLevels?.[serviceName]} />
              </article>
            );
          })}
        </div>
      </section>
      {additional.length > 0 && (
        <section className="panel divide-y divide-(--rule)">
          <div className="panel-heading">
            <h2>Other tracked usage</h2>
          </div>
          {additional.map(([name, levels]) => (
            <article key={name} className="p-4 sm:p-5">
              <ServiceLink name={name} />
              <ContractUsageLevelsSection levels={levels} />
            </article>
          ))}
        </section>
      )}
    </>
  );
}
