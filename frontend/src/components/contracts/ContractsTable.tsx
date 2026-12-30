import { workspaceRoute } from '@/lib/navigation';
import CustomSelect from '../CustomSelect';
import { useLocation } from 'react-router';
import Link from '@/components/WorkspaceLink';
import { FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import type { Subscription } from '@/types/Subscription';
import {
  contactName,
  contractId,
  inForce,
  matchesSubscription,
  pageSizes,
  subscriptions,
  type ContractFilters,
} from '@/lib/contracts';

interface Props {
  contracts: Subscription[];
  selection?: Map<string, Subscription>;
  toggle?: (row: Subscription) => void;
  page: number;
  limit: number;
  total: number;
  filters: ContractFilters;
  update: (next: Record<string, string>) => void;
}

export default function ContractsTable({
  contracts,
  page,
  limit,
  total,
  filters,
  update,
  selection,
  toggle,
}: Props) {
  const location = useLocation();
  const { orgId, path } = workspaceRoute(location.pathname);
  const sequence = { page, limit, orgId, ids: contracts.map(contractId), total };
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <>
      <div className="contract-row contract-head" aria-hidden>
        <span>Customer</span>
        <span>Service</span>
        <span>Plan</span>
        <span>Billing</span>
        <span>Status</span>
      </div>
      {contracts.map(c => {
        const id = contractId(c);
        const name = contactName(c);
        const items = subscriptions(c).sort(
          (a, b) =>
            Number(matchesSubscription(b, filters)) - Number(matchesSubscription(a, filters))
        );
        const end = c.billingPeriod?.endDate;
        const autoRenew = c.billingPeriod?.autoRenewal ?? c.billingPeriod?.autoRenew;
        const username = c.userContact.username;
        const active = inForce(c);
        return (
          <div
            key={id}
            className={selection ? 'flex items-center border-b border-(--rule) pl-4' : ''}
          >
            {selection && (
              <input
                type="checkbox"
                aria-label={'Select ' + name}
                className="size-4 shrink-0 cursor-pointer accent-(--brand)"
                checked={selection.has(id)}
                onChange={() => toggle?.(c)}
              />
            )}
            <Link
              className="contract-row min-w-0 flex-1 cursor-pointer"
              to={'/contracts/' + encodeURIComponent(id)}
              state={{ from: path + location.search, sequence }}
            >
              <span className="flex items-center gap-3">
                <span className="resource-icon text-xs font-semibold" aria-hidden>
                  {name
                    .split(' ')
                    .slice(0, 2)
                    .map(s => s[0])
                    .join('')
                    .toUpperCase()}
                </span>
                <span className="min-w-0">
                  <strong className="block truncate">
                    {name}{' '}
                    {username && name !== username && (
                      <small className="font-normal">@{username}</small>
                    )}
                  </strong>
                  <small className="block truncate">{c.userContact.email || id}</small>
                </span>
              </span>
              <span className="contract-services">
                {items.map(item => (
                  <span className="block" key={item.serviceName}>
                    {item.serviceName}
                    {item.pricingVersion && <small> v{item.pricingVersion}</small>}
                    <span className="md:hidden"> · {item.subscriptionPlan || 'No plan'}</span>
                  </span>
                ))}
              </span>
              <span className="hidden md:block">
                {items.map(item => (
                  <span className="block" key={item.serviceName}>
                    {item.subscriptionPlan || '—'}
                  </span>
                ))}
              </span>
              <span className="hidden lg:block">
                {end
                  ? new Date(end).toLocaleDateString('en-GB', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                      timeZone: 'UTC',
                    })
                  : '—'}
                {autoRenew && <small className="block">Auto-renewal</small>}
              </span>
              <span className={active ? 'status-tag' : 'status-tag neutral'}>
                {active ? 'Active' : 'Inactive'}
              </span>
              <FiChevronRight aria-hidden className="text-[var(--sub)]" />
            </Link>
          </div>
        );
      })}
      <div className="pagination">
        <span>
          {total ? (page - 1) * limit + 1 : 0}–{Math.min(total, page * limit)} of{' '}
          {total.toLocaleString('en')} contracts
        </span>
        <div>
          <CustomSelect
            aria-label="Contracts per page"
            value={limit}
            onValueChange={nextValue => update({ limit: nextValue })}
          >
            {pageSizes.map(n => (
              <option value={n} key={n}>
                {n} per page
              </option>
            ))}
          </CustomSelect>
          <button
            className="icon-button cursor-pointer"
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => update({ page: String(page - 1) })}
          >
            <FiChevronLeft />
          </button>
          <CustomSelect
            aria-label="Page"
            value={page}
            onValueChange={nextValue => update({ page: nextValue })}
          >
            {Array.from({ length: pages }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1} / {pages}
              </option>
            ))}
          </CustomSelect>
          <button
            className="icon-button cursor-pointer"
            aria-label="Next page"
            disabled={page >= pages}
            onClick={() => update({ page: String(page + 1) })}
          >
            <FiChevronRight />
          </button>
        </div>
      </div>
    </>
  );
}
