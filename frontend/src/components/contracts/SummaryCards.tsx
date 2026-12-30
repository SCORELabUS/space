import { FiFileText, FiGrid, FiPlusSquare, FiRefreshCw } from 'react-icons/fi';
import type { ContractStats } from '../../lib/contracts';

export default function SummaryCards({ total, stats }: { total: number; stats: ContractStats }) {
  const { active, renewing, subscriptions, plans, addons, units, withAddOns } = stats;
  const n = (v: number) => v.toLocaleString('en');
  const items = [
    {
      icon: FiFileText,
      label: 'Contracts',
      value: total,
      note: `${n(active)} active · ${n(total - active)} inactive`,
    },
    {
      icon: FiRefreshCw,
      label: 'Auto-renewal',
      value: renewing,
      note: active
        ? `${((100 * renewing) / active).toFixed(1)}% of active contracts`
        : 'No active contracts',
    },
    {
      icon: FiGrid,
      label: 'Subscriptions',
      value: subscriptions,
      note: `${plans.size} distinct ${plans.size === 1 ? 'plan' : 'plans'} · ${stats.services.size} ${stats.services.size === 1 ? 'service' : 'services'}`,
    },
    {
      icon: FiPlusSquare,
      label: 'Add-on units',
      value: units,
      note: `${addons.size} distinct ${addons.size === 1 ? 'add-on' : 'add-ons'} · ${n(withAddOns)} ${withAddOns === 1 ? 'contract' : 'contracts'}`,
    },
  ];
  return (
    <div className="panel contract-kpis">
      {items.map(({ icon: Icon, label, value, note }) => (
        <div key={label}>
          <span>
            <Icon aria-hidden />
            {label}
          </span>
          <strong>{n(value)}</strong>
          <small>{note}</small>
        </div>
      ))}
    </div>
  );
}
