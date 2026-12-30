import { useEffect, useState } from 'react';
import { FiArrowRight, FiChevronLeft, FiChevronRight, FiSearch } from 'react-icons/fi';
import { getContracts } from '@/api/contracts/contractsApi';
import { useOrganization } from '@/hooks/useOrganization';
import useAuth from '@/hooks/useAuth';
import { contactName, contractId, inForce, subscriptions } from '@/lib/contracts';
import type { Subscription } from '@/types/Subscription';
import CustomSelect from '@/components/CustomSelect';

export type Filters = { search: string; service: string; status: string; page: number };
export default function ContractPicker({
  initial,
  services,
  choose,
}: {
  initial?: Filters;
  services: string[];
  choose: (customer: string, service: string, filters: Filters) => void;
}) {
  const { user } = useAuth();
  const id = useOrganization().currentOrganization!.id!;
  const [search, query] = useState(initial?.search ?? '');
  const [service, filter] = useState(initial?.service ?? '');
  const [status, scope] = useState(initial?.status ?? '');
  const [page, go] = useState(initial?.page ?? 1);
  const [retry, again] = useState(0);
  const [loading, busy] = useState(true);
  const [error, fail] = useState(false);
  const [result, list] = useState<{ data: Subscription[]; total?: number }>({ data: [] });
  const limit = 10;
  useEffect(() => {
    const controller = new AbortController();
    busy(true);
    fail(false);
    const timer = setTimeout(
      () => {
        getContracts(
          user.apiKey,
          id,
          {
            search: search.trim() || undefined,
            service: service || undefined,
            status: status || undefined,
            page,
            limit,
          },
          undefined,
          controller.signal
        )
          .then(r => {
            if (!controller.signal.aborted) list(r);
          })
          .catch(() => {
            if (!controller.signal.aborted) fail(true);
          })
          .finally(() => {
            if (!controller.signal.aborted) busy(false);
          });
      },
      search ? 200 : 0
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [id, user.apiKey, search, service, status, page, retry]);
  const pages = Math.ceil((result.total ?? result.data.length) / limit);
  return (
    <section className="panel lab-picker">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2>Choose a contract</h2>
        <span role="status" className="text-sm text-(--sub)">
          {loading
            ? 'Searching…'
            : error
              ? ''
              : (result.total ?? result.data.length).toLocaleString('en') + ' contracts'}
        </span>
      </div>
      <div className="lab-filters">
        <div className="lab-search">
          <FiSearch />
          <input
            type="search"
            aria-label="Find customer"
            placeholder="Search name, email or user ID"
            value={search}
            onChange={e => {
              query(e.target.value);
              go(1);
            }}
          />
        </div>
        <CustomSelect
          aria-label="Filter by service"
          value={service}
          onValueChange={v => {
            filter(v);
            go(1);
          }}
        >
          <option value="">All services</option>
          {services.map(s => (
            <option key={s}>{s}</option>
          ))}
        </CustomSelect>
        <CustomSelect
          aria-label="Contract status"
          value={status}
          onValueChange={v => {
            scope(v);
            go(1);
          }}
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </CustomSelect>
      </div>
      {error ? (
        <p role="alert" className="py-8">
          Contracts unavailable.{' '}
          <button className="text-link cursor-pointer" onClick={() => again(x => x + 1)}>
            Retry
          </button>
        </p>
      ) : (
        <div aria-busy={loading} className={loading ? 'opacity-60' : ''}>
          <div className="lab-person lab-head">
            <span>Customer</span>
            <span>Service & plan</span>
            <span>Status</span>
          </div>
          {result.data.map(c => {
            const items = subscriptions(c);
            const main = items.find(s => s.serviceName === service) ?? items[0];
            const live = inForce(c);
            return (
              <button
                key={contractId(c)}
                className="lab-person cursor-pointer"
                disabled={loading || !main}
                onClick={() =>
                  choose(contractId(c), main.serviceName, { search, service, status, page })
                }
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span className="lab-avatar">{contactName(c).slice(0, 1).toUpperCase()}</span>
                  <span className="min-w-0">
                    <strong className="block truncate">{contactName(c)}</strong>
                    <span className="block truncate text-xs text-(--sub)">{contractId(c)}</span>
                  </span>
                </span>
                <span className="min-w-0 truncate">
                  {main ? (
                    <>
                      {main.serviceName}{' '}
                      <span className="text-(--sub)">
                        · {main.subscriptionPlan || 'No plan'}{' '}
                        {items.length > 1 ? ' +' + (items.length - 1) : ''}
                      </span>
                    </>
                  ) : (
                    'No subscription'
                  )}
                </span>
                <span className={'status-tag justify-self-start ' + (live ? '' : 'neutral')}>
                  {live ? 'Active' : 'Inactive'}
                </span>
                <FiArrowRight />
              </button>
            );
          })}
          {!loading && !result.data.length && (
            <p className="py-10 text-center text-(--sub)">
              No matching contracts.{' '}
              {(search || service || status) && (
                <button
                  className="text-link cursor-pointer"
                  onClick={() => {
                    query('');
                    filter('');
                    scope('');
                    go(1);
                  }}
                >
                  Clear filters
                </button>
              )}
            </p>
          )}
          {pages > 1 && (
            <div className="flex items-center justify-end gap-3 border-t border-(--rule) pt-3 text-sm">
              Page {page} of {pages}
              <button
                className="icon-button cursor-pointer"
                aria-label="Previous page"
                disabled={loading || page === 1}
                onClick={() => go(page - 1)}
              >
                <FiChevronLeft />
              </button>
              <button
                className="icon-button cursor-pointer"
                aria-label="Next page"
                disabled={loading || page >= pages}
                onClick={() => go(page + 1)}
              >
                <FiChevronRight />
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
