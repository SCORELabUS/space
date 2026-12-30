import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { FiArrowUpRight, FiRefreshCw } from 'react-icons/fi';
import { operations, type ActivityReport } from '@/api/operations';
import Link from '@/components/WorkspaceLink';
import useAuth from '@/hooks/useAuth';
import { useOrganization } from '@/hooks/useOrganization';
import { canManage } from '@/lib/workspace';
import { download } from '@/lib/export';
import './operations.css';

import { date, describe, destination } from '@/lib/notices';
import { useInbox } from '@/hooks/useInbox';
export default function Activity() {
  const { user } = useAuth();
  const org = useOrganization().currentOrganization!;
  const manager = canManage(user, org);
  const [params, set] = useSearchParams();
  const tabs = ['Notifications', 'Usage', ...(manager ? ['Audit'] : [])];
  const tab = tabs.find(t => t.toLowerCase() === params.get('tab')) ?? tabs[0];
  const [data, setData] = useState<ActivityReport>();
  const inbox = useInbox();
  const notifications = tab === 'Notifications';
  const [reportFailed, fail] = useState(false);
  const [refresh, reload] = useState(0);
  const [reportPending, busy] = useState(false);
  const [filter, search] = useState('');
  useEffect(() => {
    if (notifications) return;
    const controller = new AbortController();
    let running = false;
    async function read() {
      if (running) return;
      running = true;
      busy(true);
      try {
        const report = await operations(org.id!, user.apiKey, controller.signal);
        if (!controller.signal.aborted) {
          setData(report);
          fail(false);
        }
      } catch {
        if (!controller.signal.aborted) fail(true);
      } finally {
        running = false;
        if (!controller.signal.aborted) busy(false);
      }
    }
    void read();
    const timer = setInterval(() => {
      if (!document.hidden) void read();
    }, 60000);
    window.addEventListener('online', read);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener('online', read);
    };
  }, [refresh, org.id, user.apiKey, notifications]);
  const items = inbox.items ?? [];
  const ready = notifications ? !!inbox.items : !!data;
  const failed = notifications ? inbox.error : reportFailed;
  const pending = notifications ? inbox.pending : reportPending;
  const max = Math.max(1, ...(data?.days ?? []).map(d => d.allowed + d.denied));
  const rows =
    data?.audit.filter(r =>
      [r.actor, r.action, r.resource].join(' ').toLowerCase().includes(filter.trim().toLowerCase())
    ) ?? [];
  function exportData() {
    if (notifications)
      return download('alerts', [
        ['Category', 'Resource', 'Details', 'Detected UTC', 'Read'],
        ...items.map(a => [a.kind, a.target, describe(a), a.detectedAt, a.read ? 'Yes' : 'No']),
      ]);
    if (!data) return;
    if (tab === 'Audit')
      download('activity', [
        ['UTC', 'Actor', 'Action', 'Resource'],
        ...rows.map(r => [r.at, r.actor, r.action, r.resource]),
      ]);
    else if (tab === 'Usage')
      download('decisions', [
        ['Feature', 'Allowed', 'Denied'],
        ...data.features.map(f => [f.feature, f.allowed, f.denied]),
      ]);
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Activity</h1>
          <p>{org.name} · Operations and access decisions</p>
        </div>
        <div className="flex gap-2">
          <button
            className="btn btn-secondary cursor-pointer"
            disabled={!ready || pending}
            onClick={exportData}
          >
            Export CSV
          </button>
          <button
            className="btn btn-secondary cursor-pointer"
            onClick={() => (notifications ? inbox.refresh() : reload(n => n + 1))}
            disabled={pending}
          >
            <FiRefreshCw />
            Refresh
          </button>
        </div>
      </div>
      <div className="op-tabs">
        {tabs.map(t => (
          <button
            key={t}
            className="cursor-pointer"
            aria-pressed={t === tab}
            onClick={() => set({ tab: t.toLowerCase() })}
          >
            {t}
          </button>
        ))}
      </div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 text-sm text-(--sub)">
        {notifications ? (
          <>
            <p>Active alerts for {org.name}. Reading an alert keeps it here until it clears.</p>
            {inbox.unread.length > 0 && (
              <button className="text-link cursor-pointer" onClick={() => inbox.mark()}>
                Mark all as read ({inbox.unread.length})
              </button>
            )}
            {inbox.writeError && <p role="alert">Could not save read status. Try again.</p>}
          </>
        ) : tab === 'Usage' ? (
          <p>
            How often did SPACE allow or deny access? Each feature counts once per evaluation. For
            customers nearing a limit, see{' '}
            <button
              className="text-link cursor-pointer"
              onClick={() => set({ tab: 'notifications' })}
            >
              Notifications
            </button>
            .
          </p>
        ) : (
          <p>
            Who changed what and when? Successful changes to contracts, services, pricing, members,
            keys and organization settings appear here. Reads and simulations are excluded.
          </p>
        )}
      </div>
      {failed && (
        <p role="alert" className="panel mb-4 p-4">
          Could not refresh activity. {ready ? 'Showing the last snapshot. ' : ''}Try Refresh.
        </p>
      )}
      {!ready && pending && (
        <p className="panel p-6 motion-safe:animate-pulse" role="status">
          Loading activity…
        </p>
      )}
      {ready && notifications && (
        <div className="op-columns">
          {(['sync', 'quota', 'expiry'] as const).map(kind => {
            const list = items.filter(a => a.kind === kind);
            if (kind === 'quota') list.sort((a, b) => b.used! / b.limit! - a.used! / a.limit!);
            if (kind === 'expiry') list.sort((a, b) => a.date!.localeCompare(b.date!));
            return (
              <section className="panel" key={kind}>
                <div className="panel-heading">
                  <h2>
                    {
                      {
                        sync: 'Synchronization',
                        quota: 'Usage ≥ 75%',
                        expiry: 'Ending within 7 days',
                      }[kind]
                    }
                  </h2>
                  <strong>
                    {list.length}
                    {list.length === 50 && kind !== 'sync' ? '+' : ''}
                  </strong>
                </div>
                {!list.length && <p className="p-5 text-(--sub)">No current alerts.</p>}
                <div className="max-h-[56vh] overflow-auto">
                  {list.map(a => (
                    <Link
                      key={a.id}
                      className="op-alert cursor-pointer"
                      to={destination(a)}
                      onClick={() => {
                        if (!a.read) void inbox.mark([a]);
                      }}
                    >
                      <strong>
                        <span>
                          {!a.read && <b className="mr-2 text-(--brand)">New</b>}
                          {a.target}
                        </span>
                        <FiArrowUpRight />
                      </strong>
                      <span>{describe(a)}</span>
                      {kind === 'quota' && (
                        <div className="usage-track">
                          <div
                            style={{
                              width: Math.min(100, (100 * a.used!) / a.limit!) + '%',
                              background: 'var(--down)',
                            }}
                          />
                        </div>
                      )}
                    </Link>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {data && tab === 'Usage' && (
        <div className="op-pair">
          <section className="panel op-card">
            <h2>Feature decisions</h2>
            <p>Last 7 UTC dates · One count per evaluated feature</p>
            <div className="op-row">
              <span>UTC</span>
              <span>Allowed / denied</span>
            </div>
            {data.days.map(d => (
              <div key={d.date} className="op-row">
                <span>{date(d.date).slice(0, -5)}</span>
                <span className="flex h-3 flex-1 overflow-hidden rounded bg-(--rule)" aria-hidden>
                  <span
                    style={{ width: (100 * d.allowed) / max + '%', background: 'var(--plot)' }}
                  />
                  <span
                    style={{ width: (100 * d.denied) / max + '%', background: 'var(--down)' }}
                  />
                </span>
                <b>{d.allowed + d.denied ? d.allowed + ' / ' + d.denied : '—'}</b>
              </div>
            ))}
            <p>
              A dash means no recorded decisions. Simulations and failed expressions are excluded.
            </p>
          </section>
          <section className="panel op-card">
            <h2>Most evaluated features</h2>
            <p>Allowed / denied</p>
            {data.features.map(f => (
              <div className="op-row" key={f.feature}>
                <strong>{f.feature}</strong>
                <span>
                  {f.allowed} / {f.denied}
                </span>
              </div>
            ))}
            {!data.features.length && <p>No decisions recorded yet.</p>}
          </section>
        </div>
      )}
      {data && tab === 'Audit' && (
        <section className="panel op-card">
          <h2>Recent changes</h2>
          <p>Latest 100 recorded changes · 90-day retention · UTC</p>
          <input
            className="op-input my-4"
            aria-label="Filter audit"
            placeholder="Search actor, action or resource"
            value={filter}
            onChange={e => search(e.target.value)}
          />
          {!rows.length && (
            <p>
              {filter
                ? 'No matching changes.'
                : 'No changes recorded yet. Earlier changes are not imported.'}
            </p>
          )}
          {rows.map(r => (
            <div className="op-row flex-wrap" key={r._id}>
              <div>
                <strong>{r.action}</strong> {r.resource}
                <p className="text-(--sub)">{r.actor}</p>
              </div>
              <time>
                {date(r.at)} · {r.at.slice(11, 19)}
              </time>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
