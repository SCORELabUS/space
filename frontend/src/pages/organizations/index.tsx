import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { FiPlus } from 'react-icons/fi';
import useAuth from '@/hooks/useAuth';
import { useOrganization } from '@/hooks/useOrganization';
import {
  getOrganizationActivity,
  type ActivityRow,
  type OrganizationRef,
  type OrganizationResults,
} from '@/api/organizations/activity';
import CreateOrganizationModal from '@/components/CreateOrganizationModal';
import ActivitySummary from '@/components/organizations/ActivitySummary';
import OrganizationActions from '@/components/organizations/OrganizationActions';
import OrganizationsFilters from '@/components/organizations/OrganizationsFilters';
import OrganizationsList from '@/components/organizations/OrganizationsList';
import {
  activityQuery,
  updateActivityQuery,
  type QueryUpdate,
} from '@/components/organizations/activityQuery';
import './organizations.css';

const date = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

const hourlyDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'UTC',
});

export default function OrganizationsPage() {
  const { user } = useAuth();
  const { currentOrganization, organizations, openOrganization } = useOrganization();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const query = useMemo(() => activityQuery(params), [params]);
  const [results, setResults] = useState<OrganizationResults>();
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [opening, setOpening] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [target, setTarget] = useState<OrganizationRef | ActivityRow>();
  const [message, setMessage] = useState('');

  function update(change: QueryUpdate) {
    setParams(updateActivityQuery(params, change), { replace: true });
  }

  useEffect(() => {
    setLoading(true);
  }, [query, user.apiKey, user.username]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(
      async () => {
        try {
          const response = await getOrganizationActivity(user.apiKey, query, signal);
          if (signal.aborted) return;
          const { page, pages } = response.pagination;
          if (page > pages && page > 1) {
            setParams(updateActivityQuery(params, { page: Math.max(pages, 1) }), { replace: true });
            return;
          }
          setResults(response);
        } catch {
          if (!signal.aborted) setResults(undefined);
        }
        if (!signal.aborted) setLoading(false);
      },
      query.q ? 220 : 0
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [params, query, setParams, user.apiKey, user.username, refresh, organizations.length]);

  useEffect(() => {
    if (query.days !== 1) return;
    const tick = () => {
      if (!document.hidden) setRefresh(n => n + 1);
    };
    const timer = setInterval(tick, 60000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [query.days]);

  async function open(org: OrganizationRef) {
    setMessage('');
    setOpening(org.id);
    try {
      await openOrganization(org.id);
      navigate('/organizations/' + encodeURIComponent(org.id), {
        state: { fromOrganizations: location.pathname + location.search },
      });
    } catch {
      setOpening(null);
      setMessage(`Could not open ${org.name}. Check your access and try again.`);
    }
  }

  const report = results?.summary && results.days === query.days ? results : null;
  const directory = results?.summary === null;
  const format = query.days === 1 ? hourlyDate : date;
  const range = report
    ? format.format(new Date(report.from)) + ' – ' + format.format(new Date(report.to))
    : query.days === 1
      ? 'Last 24 hours'
      : `Last ${query.days} complete days`;

  return (
    <div className="org-page">
      <div className="page-heading">
        <div>
          <h1>Organizations</h1>
          <p>Platform activity · {range} · UTC</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="org-period" role="group" aria-label="Activity period">
            {([1, 7, 30] as const).map(days => (
              <button
                className="cursor-pointer"
                key={days}
                aria-pressed={query.days === days}
                onClick={() => {
                  if (days !== query.days) update({ days });
                }}
              >
                {days === 1 ? '24 h' : days + ' days'}
              </button>
            ))}
          </div>
          <button className="btn btn-primary cursor-pointer" onClick={() => setCreating(true)}>
            <FiPlus />
            New organization
          </button>
        </div>
      </div>
      {report ? (
        <ActivitySummary report={report} />
      ) : loading && !directory ? (
        <div className="panel mb-6 p-6 text-(--sub)" role="status">
          Loading activity…
        </div>
      ) : (
        <div
          className="panel mb-6 flex flex-wrap items-center justify-between gap-3 p-5"
          role="alert"
        >
          <p>
            {directory
              ? 'Activity is unavailable. Showing the directory with search only.'
              : 'Could not load organizations. Check your access or try again.'}
          </p>
          <button
            className="btn btn-secondary cursor-pointer"
            disabled={loading}
            onClick={() => setRefresh(n => n + 1)}
          >
            Try again
          </button>
        </div>
      )}
      {message && (
        <p className="mb-4 text-sm [overflow-wrap:anywhere]" role="status">
          {message}
        </p>
      )}
      {opening && (
        <span role="status" className="sr-only">
          Opening organization…
        </span>
      )}
      <section className="panel" aria-label="Organizations">
        <OrganizationsFilters
          query={query}
          update={update}
          directory={directory}
          total={results?.pagination.total}
        />
        <div aria-busy={loading} className={loading ? 'opacity-60' : ''}>
          {results ? (
            <OrganizationsList
              results={results}
              query={query}
              update={update}
              currentId={currentOrganization?.id}
              loading={loading}
              opening={opening}
              open={open}
              manage={setTarget}
            />
          ) : (
            loading && (
              <p className="p-6" role="status">
                Loading organizations…
              </p>
            )
          )}
        </div>
      </section>
      {target && (
        <OrganizationActions
          target={target}
          onClose={() => setTarget(undefined)}
          onChanged={notice => {
            setTarget(undefined);
            setMessage(notice);
            setRefresh(n => n + 1);
          }}
        />
      )}
      {creating && <CreateOrganizationModal isOpen onClose={() => setCreating(false)} />}
    </div>
  );
}
