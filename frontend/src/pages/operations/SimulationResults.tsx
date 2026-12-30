import { useState } from 'react';
import { FiCheck, FiMinus, FiSearch, FiX, FiAlertCircle } from 'react-icons/fi';
import type { Snapshot } from '@/api/operations';
import { compareFeatures } from '@/lib/playground';

function Decision({ value, active }: { value?: Snapshot['decisions'][number]; active: boolean }) {
  if (!value) return <span className="text-(--sub)">Not included</span>;
  const unknown = value.reason === 'Unavailable';
  const Icon = !active ? FiMinus : unknown ? FiAlertCircle : value.allowed ? FiCheck : FiX;
  return (
    <div>
      <strong
        className={
          'flex items-center gap-1 ' +
          (!active ? 'text-(--sub)' : value.allowed ? 'text-(--brand)' : 'text-(--down)')
        }
      >
        <Icon className="shrink-0" />
        {unknown
          ? 'Check rule'
          : !active
            ? value.allowed
              ? 'Would allow'
              : 'Would deny'
            : value.allowed
              ? 'Allowed'
              : 'Denied'}
      </strong>
      {!value.allowed && (
        <p className="mt-1 text-xs text-(--sub)">
          {unknown
            ? 'Missing or unsupported rule'
            : value.exceeded.length
              ? 'Over limit · ' + value.exceeded.join(', ')
              : 'Plan or usage rule not met'}
        </p>
      )}
    </div>
  );
}
function Limit({ value }: { value?: Snapshot['limits'][number] }) {
  if (!value) return <span>—</span>;
  const { limit, projected, used, requested } = value;
  const fmt = (n: number) => n.toLocaleString('en', { maximumFractionDigits: 8 });
  return (
    <div>
      <strong>
        {fmt(projected)} / {limit == null ? '—' : fmt(limit)}
      </strong>
      {requested > 0 && (
        <div className="text-xs text-(--sub)">
          {fmt(used)} + {fmt(requested)}
        </div>
      )}
      {limit != null ? (
        <>
          <div className="usage-track">
            <div
              style={{
                background: projected > limit ? 'var(--down)' : 'var(--plot)',
                width: Math.min(100, limit ? (100 * projected) / limit : projected ? 100 : 0) + '%',
              }}
            />
          </div>
          <span className="text-xs text-(--sub)">
            {fmt(Math.abs(limit - projected))} {projected > limit ? 'over limit' : 'remaining'}
          </span>
        </>
      ) : (
        <span className="block text-xs text-(--sub)">No numeric limit</span>
      )}
    </div>
  );
}
export default function SimulationResults({
  first,
  second,
  status,
  pending,
}: {
  first: Snapshot;
  second?: Snapshot;
  status: string;
  pending: boolean;
}) {
  const [search, query] = useState('');
  const [selected, pick] = useState('');
  const [only, filter] = useState(false);
  const active = status === 'Active';
  const rows = compareFeatures(first, second);
  const features = rows.filter(
    r =>
      (!only || !second || r.change) &&
      (selected
        ? r.feature === selected
        : r.feature.toLowerCase().includes(search.trim().toLowerCase()))
  );
  const metrics = [...new Set([...first.limits, ...(second?.limits ?? [])].map(l => l.name))];
  const count = (kind: string) => rows.filter(r => r.change === kind).length;
  const title = (s: Snapshot) => (s.plan || 'No plan') + ' · v' + s.version;
  return (
    <div className={'lab-results ' + (second ? 'dual' : '')} aria-busy={pending}>
      <section className="panel op-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2>{second ? 'Access changes' : 'Feature access'}</h2>
          <span role="status" className="text-sm text-(--sub)">
            {pending
              ? 'Evaluating…'
              : !active
                ? status
                : second
                  ? count('Gained') +
                    ' gained · ' +
                    count('Lost') +
                    ' lost · ' +
                    (count('Changed') + count('Review')) +
                    ' to review'
                  : rows.filter(r => r.first?.allowed).length + ' of ' + rows.length + ' allowed'}
          </span>
        </div>
        {!active && (
          <p>
            Preview only. These rules would apply if the contract and service were active. No
            renewal is performed.
          </p>
        )}
        <div className="my-4 flex flex-wrap items-center gap-3">
          <div className="lab-search min-w-0 flex-1">
            <FiSearch />
            <input
              type="search"
              placeholder="Search features"
              aria-label="Search features"
              value={selected || search}
              onChange={e => {
                pick('');
                query(e.target.value);
              }}
              onKeyDown={e => {
                if (e.key === 'Escape') {
                  pick('');
                  query('');
                }
                if (e.key === 'Enter' && features.length === 1) pick(features[0].feature);
              }}
            />
          </div>
          {second && (
            <button
              className="btn btn-secondary cursor-pointer"
              aria-pressed={only}
              onClick={() => filter(!only)}
            >
              {only ? 'Show all' : 'Differences only'}
            </button>
          )}
        </div>
        <div className="lab-grid lab-head">
          <span>Feature</span>
          <span>
            {second ? 'A · ' : ''}
            {title(first)}
          </span>
          {second && <span>B · {title(second)}</span>}
        </div>
        {features.map(r => (
          <div className="lab-grid" key={r.feature}>
            <div>
              <button
                className="text-link cursor-pointer text-left"
                title="Focus on this feature"
                aria-pressed={selected === r.feature}
                onClick={() => {
                  pick(selected === r.feature ? '' : r.feature);
                  query('');
                }}
              >
                {r.feature}
              </button>
              {r.change && <span className="block text-xs text-(--sub)">{r.change}</span>}
            </div>
            <Decision value={r.first} active={active} />
            {second && <Decision value={r.second} active={active} />}
          </div>
        ))}
        {!features.length && (
          <p className="py-4">
            {search || selected
              ? 'No matching features.'
              : only
                ? 'No differences in feature access.'
                : 'No features in this pricing.'}
          </p>
        )}
        {(search || selected) && (
          <button
            className="text-link mt-3 cursor-pointer text-sm"
            onClick={() => {
              pick('');
              query('');
            }}
          >
            Clear feature filter
          </button>
        )}
      </section>
      {!!metrics.length && (
        <section className="panel op-card mt-4">
          <h2>Projected usage</h2>
          <div className="lab-grid lab-head mt-3">
            <span>Usage limit</span>
            <span>
              {second ? 'A · ' : ''}
              {title(first)}
            </span>
            {second && <span>B · {title(second)}</span>}
          </div>
          {metrics.map(name => (
            <div className="lab-grid" key={name}>
              <strong>{name}</strong>
              <Limit value={first.limits.find(l => l.name === name)} />
              {second && <Limit value={second.limits.find(l => l.name === name)} />}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
