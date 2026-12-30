import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { FiArrowUpRight, FiRepeat, FiRotateCcw, FiSliders, FiColumns } from 'react-icons/fi';
import { simulate, type Snapshot } from '@/api/operations';
import { getContractDetail } from '@/api/contracts/contractsApi';
import { getPricingVersion } from '@/api/services/servicesApi';
import { useServiceDirectory } from '@/hooks/useServiceDirectory';
import { useOrganization } from '@/hooks/useOrganization';
import useAuth from '@/hooks/useAuth';
import { canManage } from '@/lib/workspace';
import { contactName, subscriptions } from '@/lib/contracts';
import ScenarioAddOns from './ScenarioAddOns';
import type { Pricing } from '@/types/Services';
import { addOnError, availableTo, sameChoice, parseAmounts, type Choice } from '@/lib/playground';
import type { ServiceSubscription, Subscription } from '@/types/Subscription';
import Link from '@/components/WorkspaceLink';
import CustomSelect from '@/components/CustomSelect';
import ContractPicker, { type Filters } from './ContractPicker';
import SimulationResults from './SimulationResults';
import './operations.css';
import './playground.css';

export default function Playground() {
  const { user } = useAuth();
  const org = useOrganization().currentOrganization!;
  const [params, set] = useSearchParams();
  const customer = params.get('customer') ?? '';
  const [filters, remember] = useState<Filters>();
  const directory = useServiceDirectory();
  const [contract, load] = useState<Subscription>();
  const [error, fail] = useState(false);
  useEffect(() => {
    let live = true;
    load(undefined);
    fail(false);
    if (customer)
      getContractDetail(user.apiKey, org.id!, customer)
        .then(c => {
          if (live) load(c);
        })
        .catch(() => {
          if (live) fail(true);
        });
    return () => {
      live = false;
    };
  }, [customer, org.id, user.apiKey]);
  const services = contract ? subscriptions(contract) : [];
  const item = services.find(s => s.serviceName === params.get('service')) ?? services[0];
  const versions = Object.keys(
    directory.services.find(s => s.name.toLowerCase() === item?.serviceName.toLowerCase())
      ?.activePricings ?? {}
  ).map(v => v.replace(/_/g, '.'));
  return (
    <div className="lab">
      <div className="page-heading">
        <div>
          <h1>Playground</h1>
          <p>Simulate access and usage without changing the contract or billing.</p>
        </div>
        {customer && (
          <button className="btn btn-secondary cursor-pointer" onClick={() => set({})}>
            <FiRepeat />
            Change contract
          </button>
        )}
      </div>
      {directory.error && (
        <p role="alert">
          Service directory unavailable.{' '}
          <button className="text-link cursor-pointer" onClick={directory.reload}>
            Retry
          </button>
        </p>
      )}
      {!customer ? (
        <ContractPicker
          services={directory.services.map(s => s.name)}
          initial={filters}
          choose={(customer, service, filters) => {
            remember(filters);
            set({ customer, service });
          }}
        />
      ) : error ? (
        <p role="alert">Contract unavailable. Choose another contract.</p>
      ) : !contract ? (
        <p role="status">Loading contract…</p>
      ) : (
        <>
          <div className="panel lab-context">
            <Link
              className="flex min-w-0 cursor-pointer items-center gap-3"
              to={'/contracts/' + encodeURIComponent(customer)}
            >
              <span className="lab-avatar">{contactName(contract).slice(0, 1).toUpperCase()}</span>
              <span className="min-w-0">
                <strong className="block truncate">{contactName(contract)}</strong>
                <span className="block truncate text-xs text-(--sub)">{customer}</span>
              </span>
              <FiArrowUpRight />
            </Link>
            {item && (
              <div className="flex flex-wrap items-center gap-3">
                <CustomSelect
                  aria-label="Service"
                  value={item.serviceName}
                  onValueChange={service => {
                    const next = new URLSearchParams(params);
                    next.set('service', service);
                    set(next);
                  }}
                >
                  {services.map(s => (
                    <option key={s.serviceName}>{s.serviceName}</option>
                  ))}
                </CustomSelect>
                <span className="text-sm text-(--sub)">
                  {item.subscriptionPlan || 'No plan'} · v{item.pricingVersion}
                </span>
              </div>
            )}
          </div>
          {item ? (
            <ScenarioForm
              key={JSON.stringify([customer, item.serviceName])}
              customer={customer}
              item={item}
              versions={versions}
              metrics={Object.keys(contract.usageLevels?.[item.serviceName] ?? {})}
            />
          ) : (
            <p>No service subscribed.</p>
          )}
        </>
      )}
    </div>
  );
}

function ScenarioForm({
  customer,
  item,
  versions,
  metrics,
}: {
  customer: string;
  item: ServiceSubscription;
  versions: string[];
  metrics: string[];
}) {
  const { user } = useAuth();
  const org = useOrganization().currentOrganization!;
  const manager = canManage(user, org);
  const service = item.serviceName;
  const current = useMemo(
    () => ({
      version: item.pricingVersion,
      plan: item.subscriptionPlan ?? '',
      addOns: Object.fromEntries(
        Object.entries(item.subscriptionAddOns ?? {}).filter(([, n]) => n > 0)
      ),
    }),
    [item.pricingVersion, item.subscriptionPlan, item.subscriptionAddOns]
  );
  const [params, navigate] = useSearchParams();
  const compare = manager && params.get('tab') === 'compare';
  function switchTab(comparing: boolean) {
    if (comparing === compare) return;
    const next = new URLSearchParams(params);
    if (comparing) next.set('tab', 'compare');
    else next.delete('tab');
    navigate(next);
  }
  const [a, left] = useState<Choice>(current);
  const [choiceB, right] = useState<Choice>();
  const [server, toggle] = useState(false);
  const [amounts, edit] = useState<Record<string, string>>({});
  const [attempt, retry] = useState(0);
  const [result, show] = useState<{ first: Snapshot; second?: Snapshot; status: string }>();
  const [pending, busy] = useState(true);
  const [error, fail] = useState(false);
  const [reset, clear] = useState(0);
  const [catalog, store] = useState<Record<string, Pricing | null>>({});
  const available = [...new Set([current.version, ...versions])];
  const b = useMemo(() => {
    if (choiceB) return choiceB;
    const pricing = catalog[current.version];
    const plan = Object.keys(pricing?.plans ?? {}).find(
      p => p !== current.plan && !pricing?.plans?.[p]?.private
    );
    if (!plan) return current;
    return {
      ...current,
      plan,
      addOns: Object.fromEntries(
        Object.entries(current.addOns).filter(([name]) => {
          const addon = pricing?.addOns?.[name];
          return addon && availableTo(addon, plan);
        })
      ),
    };
  }, [choiceB, current, catalog]);
  const versionA = a.version,
    versionB = b.version;
  useEffect(() => {
    if (!compare) return;
    let live = true;
    for (const v of new Set([versionA, versionB])) {
      if (Object.prototype.hasOwnProperty.call(catalog, v)) continue;
      getPricingVersion(user.apiKey, org.id!, service, v).then(p => {
        if (live) store(prev => ({ ...prev, [v]: p }));
      });
    }
    return () => {
      live = false;
    };
  }, [compare, versionA, versionB, service, user.apiKey, org.id, catalog]);
  const valid = (v: Choice) => {
    if (sameChoice(v, current)) return true;
    const pricing = catalog[v.version];
    if (!pricing) return false;
    const plans = Object.keys(pricing.plans ?? {});
    return (
      (plans.length ? plans.includes(v.plan) : !v.plan) &&
      Object.keys(v.addOns ?? {}).every(name => !addOnError(name, v, pricing.addOns ?? {}))
    );
  };
  const ready = !compare || (valid(a) && valid(b));
  const invalid = !parseAmounts(amounts);
  useEffect(() => {
    const consumption = parseAmounts(amounts);
    if (!consumption || !ready) return;
    const controller = new AbortController();
    busy(true);
    fail(false);
    const timer = setTimeout(async () => {
      const run = (choice?: Choice) =>
        simulate(
          org.id!,
          user.apiKey,
          customer,
          {
            service,
            server,
            consumption,
            ...(choice && {
              version: choice.version,
              plan: choice.plan || undefined,
              addOns: choice.addOns ?? {},
            }),
          },
          controller.signal
        );
      try {
        const base = current;
        const customA = compare && !sameChoice(a, base);
        const customB = compare && !sameChoice(b, base) && !sameChoice(a, b);
        const [one, two] = await Promise.all([
          run(customA ? a : customB ? b : undefined),
          customA && customB ? run(b) : undefined,
        ]);
        if (controller.signal.aborted) return;
        const first = customA ? one.proposed! : one.current;
        const second = !compare
          ? undefined
          : sameChoice(a, b)
            ? first
            : customB
              ? (two ?? one).proposed!
              : one.current;
        show({ first, second, status: one.status });
      } catch {
        if (!controller.signal.aborted) fail(true);
      } finally {
        if (!controller.signal.aborted) busy(false);
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    org.id,
    user.apiKey,
    service,
    customer,
    current,
    server,
    amounts,
    a,
    b,
    compare,
    attempt,
    ready,
  ]);
  function side(label: string, value: Choice, update: (c: Choice) => void) {
    const pricing = catalog[value.version];
    const options = pricing ? Object.keys(pricing.plans ?? {}) : pricing;
    return (
      <section className="panel lab-side">
        <div className="lab-side-title flex items-center justify-between gap-2">
          <h2>Pricing {label}</h2>
          {sameChoice(value, current) ? (
            <span className="status-tag">Current contract</span>
          ) : (
            <button className="text-link cursor-pointer text-xs" onClick={() => update(current)}>
              Use current
            </button>
          )}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label>
            Version
            <CustomSelect
              aria-label={'Version ' + label}
              value={value.version}
              onValueChange={version =>
                update(version === current.version ? current : { version, plan: '', addOns: {} })
              }
            >
              {available.map(v => (
                <option key={v} value={v}>
                  v{v}
                </option>
              ))}
            </CustomSelect>
          </label>
          <label>
            Plan
            <CustomSelect
              aria-label={'Plan ' + label}
              value={value.plan}
              disabled={!options?.length}
              onValueChange={plan =>
                update({
                  ...value,
                  plan,
                  addOns: Object.fromEntries(
                    Object.entries(value.addOns ?? {}).filter(([name]) => {
                      const addon = pricing?.addOns?.[name];
                      return addon && availableTo(addon, plan);
                    })
                  ),
                })
              }
            >
              {!value.plan && (
                <option disabled value="">
                  {options === undefined ? 'Loading…' : options?.length ? 'Choose plan' : 'No plan'}
                </option>
              )}
              {value.plan && !options?.includes(value.plan) && <option>{value.plan}</option>}
              {options?.map(p => (
                <option key={p} disabled={!!pricing?.plans?.[p]?.private && p !== current.plan}>
                  {p}
                </option>
              ))}
            </CustomSelect>
          </label>
        </div>
        {pricing && (!options?.length || value.plan) && (
          <ScenarioAddOns
            label={label}
            choice={value}
            update={update}
            options={pricing.addOns ?? {}}
            original={current}
          />
        )}
        {options === null && (
          <p className="mt-2 text-sm" role="alert">
            Plans unavailable.{' '}
            <button className="text-link cursor-pointer" onClick={() => store({})}>
              Retry
            </button>
          </p>
        )}
      </section>
    );
  }
  return (
    <>
      {manager && (
        <div className="op-tabs">
          <button
            className="cursor-pointer"
            aria-pressed={!compare}
            onClick={() => switchTab(false)}
          >
            <FiSliders />
            Simulate
          </button>
          <button className="cursor-pointer" aria-pressed={compare} onClick={() => switchTab(true)}>
            <FiColumns />
            Compare pricing
          </button>
        </div>
      )}
      {compare && (
        <>
          <div className="lab-sides">
            {side('A', a, left)}
            {side('B', b, right)}
          </div>
          <p className="mb-4 text-sm text-(--sub)">
            {sameChoice(a, b)
              ? 'Choose a different plan, version or add-on on either side to see changes. '
              : ''}
            Both sides start with the same recorded usage.
          </p>
        </>
      )}
      <div className="op-lab">
        <section className="panel op-card">
          <div className="flex items-center justify-between gap-2">
            <h2>Scenario</h2>
            <button
              className="text-link flex cursor-pointer items-center gap-1 text-xs"
              onClick={() => {
                left(current);
                right(undefined);
                toggle(false);
                edit({});
                clear(n => n + 1);
                retry(n => n + 1);
              }}
            >
              <FiRotateCcw />
              Reset
            </button>
          </div>
          <div className="mt-5 text-sm">Evaluation mode</div>
          <div className="lab-toggle" role="group" aria-label="Evaluation mode">
            {['Client', 'Server'].map((name, i) => (
              <button key={name} aria-pressed={server === !!i} onClick={() => toggle(!!i)}>
                {name}
              </button>
            ))}
          </div>
          <p>
            {server
              ? 'Use server rules when available, otherwise client rules.'
              : 'Use the feature rules supplied to the client.'}
          </p>
          {metrics.length > 0 && (
            <>
              <h3 className="mt-5 border-t border-(--rule) pt-4 text-sm font-semibold">
                Expected consumption
              </h3>
              <p>Usage expected for one request, added to the recorded usage in this simulation.</p>
              {metrics.map(name => {
                const usage = result?.first.limits.find(l => l.name === name);
                const remaining = usage?.limit != null ? usage.limit - usage.used : null;
                return (
                  <div key={name}>
                    <label>
                      {name}
                      <input
                        type="number"
                        min="0"
                        max={Number.MAX_SAFE_INTEGER}
                        step="any"
                        className="op-input"
                        value={amounts[name] ?? ''}
                        placeholder="0"
                        onChange={e => edit({ ...amounts, [name]: e.target.value })}
                      />
                    </label>
                    {remaining != null && remaining >= 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        <button
                          disabled={pending || !ready || error}
                          className="text-link cursor-pointer"
                          onClick={() => edit({ ...amounts, [name]: String(remaining) })}
                        >
                          At {compare ? 'A’s ' : ''}limit
                        </button>
                        <button
                          disabled={pending || !ready || error}
                          className="text-link cursor-pointer"
                          onClick={() => edit({ ...amounts, [name]: String(remaining + 1) })}
                        >
                          1 over
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          )}
          {invalid && (
            <p role="alert">
              Enter amounts between 0 and {Number.MAX_SAFE_INTEGER.toLocaleString('en')}.
            </p>
          )}
        </section>
        <div className="min-w-0">
          {!ready ? (
            <p role="status" className="panel p-5">
              Check the plan and add-ons on each side.
            </p>
          ) : invalid ? (
            <p role="alert" className="panel p-5">
              Correct the expected consumption to continue.
            </p>
          ) : error ? (
            <p role="alert" className="panel p-5">
              Unable to evaluate this combination. Check the plan and compatibility with the
              contract’s add-ons.{' '}
              <button className="text-link cursor-pointer" onClick={() => retry(n => n + 1)}>
                Retry
              </button>
            </p>
          ) : result && !!result.second === compare ? (
            <SimulationResults key={reset} {...result} pending={pending} />
          ) : (
            <p role="status" className="panel p-5">
              Evaluating…
            </p>
          )}
        </div>
      </div>
    </>
  );
}
