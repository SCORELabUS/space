import { getOrganizationActivity, type ActivityRow } from '@/api/organizations/activity';
import { activityQuery } from '@/components/organizations/activityQuery';
import { workspaceUrl } from '@/lib/navigation';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { FiRefreshCw, FiArrowRight } from 'react-icons/fi';
import useAuth from '@/hooks/useAuth';
import { getApiCallsStats, getEvaluationsStats } from '@/api/dashboardApi';
import LineChartCard from '@/components/LineChartCard';

type WeeklyData = { labels: string[]; data: number[] };

export default function InstanceMonitoringPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState<{ apiCalls?: WeeklyData; evaluations?: WeeklyData }>({});
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const update = () => {
      if (!document.hidden && navigator.onLine) setRefresh(n => n + 1);
    };
    const interval = setInterval(update, 60000);
    window.addEventListener('online', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(interval);
      window.removeEventListener('online', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  const [stale, setStale] = useState(false);
  const [top, setTop] = useState<ActivityRow[]>([]);
  useEffect(() => {
    const controller = new AbortController();

    getOrganizationActivity(
      user.apiKey,
      activityQuery(new URLSearchParams('sort=eval&order=desc&activity=on&limit=5')),
      controller.signal
    )
      .then(report => {
        if (report.summary && !controller.signal.aborted) setTop(report.data.slice(0, 3));
      })
      .catch(() => {
        /* The directory link remains available independently. */
      });
    return () => controller.abort();
  }, [user.apiKey, refresh]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.allSettled([getApiCallsStats(user.apiKey), getEvaluationsStats(user.apiKey)]).then(
      ([calls, evaluations]) => {
        if (!active) return;
        setStale(calls.status === 'rejected' || evaluations.status === 'rejected');
        setStats(previous => ({
          apiCalls: calls.status === 'fulfilled' ? calls.value : previous.apiCalls,
          evaluations:
            evaluations.status === 'fulfilled' ? evaluations.value : previous.evaluations,
        }));
        setLoading(false);
      }
    );
    return () => {
      active = false;
    };
  }, [user.apiKey, refresh]);

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Monitoring</h1>
          <p>
            Last 7 days in UTC, including today so far. API calls exclude health checks and
            analytics.
          </p>
        </div>
        <button
          className="btn btn-secondary cursor-pointer"
          disabled={loading}
          onClick={() => setRefresh(n => n + 1)}
        >
          <FiRefreshCw />
          Refresh
        </button>
      </div>
      {stale && (
        <p className="panel mb-4 p-4" role="status">
          Some metrics may be out of date. Retrying automatically.
        </p>
      )}
      <div className="grid gap-5 xl:grid-cols-2">
        <LineChartCard
          title="API calls"
          labels={stats.apiCalls?.labels ?? []}
          data={stats.apiCalls?.data ?? []}
          loading={loading}
        />
        <LineChartCard
          title="Completed evaluations"
          labels={stats.evaluations?.labels ?? []}
          data={stats.evaluations?.data ?? []}
          loading={loading}
        />
      </div>
      {top.length > 0 && (
        <section className="panel mt-5 p-5">
          <h2>Most active organizations</h2>
          <p className="mb-2 text-sm text-(--sub)">
            Completed evaluations · 7 full UTC days through yesterday
          </p>
          {top.map(item => (
            <Link
              key={item.id}
              className="flex cursor-pointer items-center gap-3 border-t border-(--rule) py-3 hover:text-(--brand)"
              to={workspaceUrl(item.id, '/')}
            >
              <span className="flex-1 truncate">{item.name}</span>
              <strong>{item.evaluations?.toLocaleString('en')}</strong>
              <FiArrowRight />
            </Link>
          ))}
        </section>
      )}
      <Link className="text-link mt-4 cursor-pointer" to="/organizations">
        Compare organizations by completed evaluations <FiArrowRight />
      </Link>
    </>
  );
}
