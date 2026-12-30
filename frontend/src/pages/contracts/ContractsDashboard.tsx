import { SaveLocation } from '@/components/Shortcuts';
import BulkChanges from '@/components/contracts/BulkChanges';
import { contractId } from '@/lib/contracts';
import type { Subscription } from '@/types/Subscription';
import { canManage } from '@/lib/workspace';
import CreateContract from '@/components/contracts/CreateContract';
import CustomSelect from '../../components/CustomSelect';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams, useLocation } from 'react-router';
import { FiBarChart2, FiList, FiSearch, FiSliders } from 'react-icons/fi';
import useAuth from '@/hooks/useAuth';
import { useOrganization } from '@/hooks/useOrganization';
import { useServiceDirectory } from '@/hooks/useServiceDirectory';
import useContracts from '@/hooks/useContracts';
import BillingForecast from '@/components/contracts/BillingForecast';
import SummaryCards from '@/components/contracts/SummaryCards';
import PlansDistributionChart from '@/components/contracts/PlansDistributionChart';
import AddonsByPlanCharts from '@/components/contracts/AddonsByPlanCharts';
import ContractsTable from '@/components/contracts/ContractsTable';
import './contracts.css';

export default function ContractsDashboard() {
  const [creating, setCreating] = useState(false);
  const { user } = useAuth();
  const { currentOrganization } = useOrganization();
  const [params, setParams] = useSearchParams();
  const {
    query: { filters, page, limit, analysis },
    result,
    loading,
    error,
    retry,
  } = useContracts(user.apiKey, currentOrganization?.id, params);
  const { services, error: directoryFailed, reload } = useServiceDirectory();
  const manager = !!currentOrganization && canManage(user, currentOrganization);
  const [selected, select] = useState(new Map<string, Subscription>());
  const [selecting, enable] = useState(false);
  const [dialog, open] = useState<'impact' | 'export' | null>(
    params.get('bulk') === 'impact' && manager ? 'impact' : null
  );
  const toggle = (row: Subscription) =>
    select(previous => {
      const next = new Map(previous);
      const id = contractId(row);
      if (!next.delete(id)) next.set(id, row);
      return next;
    });
  const scope = JSON.stringify(filters);
  useEffect(() => {
    select(new Map());
    enable(false);
  }, [scope, analysis]);
  const service = services.find(s => s.name === filters.service);
  const versions = Object.keys({ ...service?.activePricings, ...service?.archivedPricings });
  const [more, setMore] = useState(!!(filters.plan || filters.addOn));
  const search = useRef<HTMLInputElement>(null);
  const { state } = useLocation();
  useEffect(() => {
    if (state?.focusSearch) {
      const frame = requestAnimationFrame(() => search.current?.focus());
      return () => cancelAnimationFrame(frame);
    }
  }, [state?.focusSearch]);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        event.key !== '/' ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        document.querySelector('dialog[open]') ||
        (event.target instanceof HTMLElement &&
          event.target.closest('input,textarea,select,[contenteditable]'))
      )
        return;
      event.preventDefault();
      search.current?.focus();
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);
  function update(next: Record<string, string>) {
    const values = new URLSearchParams(params);
    values.delete('bulk');
    if (!next.page && !('view' in next)) values.delete('page');
    if ('service' in next && !('view' in next)) values.delete('version');
    for (const [key, value] of Object.entries(next)) {
      if (value) values.set(key, value);
      else values.delete(key);
    }
    setParams(values, { replace: !('service' in next && 'view' in next) });
  }
  const clear = () => setParams(analysis ? { view: 'analysis' } : {}, { replace: true });
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="flex flex-wrap items-center gap-1">
            <h1>Contracts</h1>
            <div className="flex items-center">
              <SaveLocation />
            </div>
          </div>
          <p>Subscriptions and billing for {currentOrganization?.name}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {currentOrganization && canManage(user, currentOrganization) && (
            <button className="btn btn-primary cursor-pointer" onClick={() => setCreating(true)}>
              Create contract
            </button>
          )}
          <div className="view-modes" role="group" aria-label="View">
            <button
              className="btn cursor-pointer"
              aria-pressed={!analysis}
              onClick={() => update({ view: '' })}
            >
              <FiList />
              List
            </button>
            <button
              className="btn cursor-pointer"
              aria-pressed={analysis}
              onClick={() => update({ view: 'analysis' })}
            >
              <FiBarChart2 />
              Analysis
            </button>
          </div>
        </div>
      </div>
      {creating && <CreateContract close={() => setCreating(false)} />}
      <section className="panel" aria-label="Contract search">
        <form className="filter-strip" onSubmit={e => e.preventDefault()}>
          <label className="search-input">
            <FiSearch />
            <input
              ref={search}
              type="search"
              maxLength={256}
              placeholder="Name, email or user ID"
              aria-label="Search contracts"
              aria-keyshortcuts="/"
              title="Focus search with /"
              value={params.get('search') ?? ''}
              onChange={e => update({ search: e.target.value })}
            />
          </label>
          <CustomSelect
            aria-label="Service"
            value={filters.service ?? ''}
            onValueChange={nextValue => update({ service: nextValue })}
          >
            <option value="">All services</option>
            {filters.service && !service && <option>{filters.service}</option>}
            {services.map(s => (
              <option key={s.name}>{s.name}</option>
            ))}
          </CustomSelect>
          {(filters.service || filters.version) && (
            <CustomSelect
              aria-label="Version"
              value={filters.version ?? ''}
              onValueChange={nextValue => update({ version: nextValue })}
            >
              <option value="">All versions</option>
              {filters.version && !versions.includes(filters.version) && (
                <option>{filters.version}</option>
              )}
              {versions.map(v => (
                <option value={v} key={v}>
                  v{v}
                </option>
              ))}
            </CustomSelect>
          )}
          <CustomSelect
            aria-label="Contract status"
            value={filters.status ?? ''}
            onValueChange={nextValue => update({ status: nextValue })}
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </CustomSelect>
          <button
            className="btn btn-secondary cursor-pointer"
            type="button"
            aria-expanded={more}
            aria-controls="contract-options"
            onClick={() => setMore(!more)}
          >
            <FiSliders /> Filters
            {!more && (filters.plan || filters.addOn)
              ? ' · ' + [filters.plan, filters.addOn].filter(Boolean).length
              : ''}
          </button>
          {Object.keys(filters).length > 0 && (
            <button className="text-link cursor-pointer" type="button" onClick={clear}>
              Clear
            </button>
          )}
          <div
            hidden={!more}
            id="contract-options"
            className="w-full grid-cols-1 gap-3 not-[hidden]:grid sm:grid-cols-2"
          >
            <label>
              Plan
              <input
                type="search"
                maxLength={256}
                placeholder="Filter by plan"
                value={params.get('plan') ?? ''}
                onChange={e => update({ plan: e.target.value })}
              />
            </label>
            <label>
              Add-on
              <input
                type="search"
                maxLength={256}
                placeholder="Filter by add-on"
                value={params.get('addOn') ?? ''}
                onChange={e => update({ addOn: e.target.value })}
              />
            </label>
          </div>
        </form>
        {!loading && !error && result && result.total > 0 && (
          <div className="flex flex-wrap items-center gap-3 border-y border-(--rule) px-4 py-2">
            <span className="mr-auto text-[13px] text-(--sub)">
              {selected.size
                ? selected.size + ' selected'
                : result.total.toLocaleString('en') + ' matching'}
            </span>
            {!analysis && (
              <button
                className="text-link cursor-pointer"
                onClick={() => {
                  enable(!selecting);
                  select(new Map());
                }}
              >
                {selecting ? 'Cancel selection' : 'Select'}
              </button>
            )}
            {selecting && !analysis && (
              <button
                className="text-link cursor-pointer"
                onClick={() =>
                  select(
                    new Map([
                      ...selected,
                      ...result.rows.map(row => [contractId(row), row] as const),
                    ])
                  )
                }
              >
                Select page
              </button>
            )}
            <button
              className="btn btn-secondary cursor-pointer"
              disabled={selecting && !selected.size}
              onClick={() => open('export')}
            >
              Export
            </button>
            {manager && (
              <button
                className="btn btn-secondary cursor-pointer"
                disabled={selecting && !selected.size}
                onClick={() => open('impact')}
              >
                Bulk changes
              </button>
            )}
            {dialog && (dialog === 'export' || manager) && (
              <BulkChanges
                mode={dialog}
                selected={[...selected.values()]}
                filters={filters}
                total={result.total}
                services={services.map(s => s.name)}
                close={changed => {
                  open(null);
                  if (params.has('bulk')) update({ bulk: '' });
                  if (changed) {
                    select(new Map());
                    enable(false);
                    retry();
                  }
                }}
              />
            )}
          </div>
        )}
        {directoryFailed && (
          <p className="px-5" role="alert">
            Service list unavailable.{' '}
            <button className="text-link cursor-pointer" onClick={reload}>
              Try again
            </button>
          </p>
        )}
        {loading ? (
          <div role="status" className="grid gap-3 p-5 text-(--sub)">
            <div aria-hidden className="grid gap-3 motion-safe:animate-pulse">
              {[1, 2, 3].map(i => (
                <div key={i} className="h-8 rounded-md bg-(--soft)" />
              ))}
            </div>
            {analysis ? 'Calculating across all matching contracts…' : 'Loading contracts…'}
          </div>
        ) : error ? (
          <p role="alert" className="p-6">
            Could not load contracts.{' '}
            <button className="text-link cursor-pointer" onClick={retry}>
              Try again
            </button>
          </p>
        ) : !result?.rows.length ? (
          <div className="p-10 text-center">
            <h2>{result?.total ? 'No contracts on this page' : 'No matching contracts'}</h2>
            {page > 1 ? (
              <button className="text-link cursor-pointer" onClick={() => update({ page: '1' })}>
                First page
              </button>
            ) : (
              Object.keys(filters).length > 0 && (
                <button className="text-link cursor-pointer" onClick={clear}>
                  Clear filters
                </button>
              )
            )}
          </div>
        ) : (
          !analysis && (
            <ContractsTable
              contracts={result.rows}
              selection={selecting ? selected : undefined}
              toggle={toggle}
              {...{ limit, page, filters, update }}
              total={result.total}
            />
          )
        )}
      </section>
      {analysis && !loading && !error && result && result.total > 0 && (
        <div className="page-enter mt-5">
          <SummaryCards total={result.total} stats={result.distribution} />
          <div className="contract-plots">
            <PlansDistributionChart
              stats={result.distribution}
              onService={name => update({ service: name, view: '', page: '1' })}
            />
            <BillingForecast periods={result.distribution.periods} />
            <AddonsByPlanCharts stats={result.distribution} />
          </div>
        </div>
      )}
    </>
  );
}
