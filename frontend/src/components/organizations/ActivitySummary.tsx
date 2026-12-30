import React, { useId, useState } from 'react';
import { FiArrowDownRight, FiArrowUpRight, FiInfo } from 'react-icons/fi';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ActivityReport } from '../../api/organizations/activity';
import DirectoryDialog from './DirectoryDialog';

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function Change({ value }: { value: number | null }): React.JSX.Element {
  if (value === null)
    return (
      <span className="text-(--quiet)">
        <span aria-hidden="true">—</span>
        <span className="sr-only">No comparison</span>
      </span>
    );
  return (
    <span className={`org-change ${value < 0 ? 'negative' : value > 0 ? 'positive' : ''}`}>
      {value > 0 && <FiArrowUpRight aria-hidden="true" />}
      {value < 0 && <FiArrowDownRight aria-hidden="true" />}
      {value > 0 && '+'}
      {value.toFixed(1)}%
    </span>
  );
}

const clock = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'UTC',
});
function dateLabel(start: string, i: number, hourly: boolean) {
  if (hourly) {
    const at = Date.parse(start) + i * 3600000;
    return day.format(at) + ' · ' + clock.format(at);
  }
  return day.format(Date.parse(start) + i * 86_400_000);
}

function ActivityChart({ report }: { report: ActivityReport }) {
  const [showData, setShowData] = useState(false);
  const { summary, from, previousFrom } = report;
  const id = useId();
  const hourly = report.days === 1;
  const title = hourly ? 'Hourly access evaluations' : 'Daily access evaluations';
  const data = (summary.series ?? []).map((count, i) => ({
    date: dateLabel(from, i, hourly),
    previousDate: dateLabel(previousFrom, i, hourly),
    count,
    previous: summary.previousSeries?.[i],
  }));

  return (
    <figure className="min-w-0" aria-label={title}>
      <figcaption className="mb-1 flex flex-wrap items-center justify-between gap-x-2 text-xs text-(--sub)">
        <div className="org-legend flex items-center gap-3">
          <span>Current period</span>
          {summary.previousSeries && <span>Previous</span>}
        </div>
        <button className="org-link cursor-pointer" onClick={() => setShowData(true)}>
          View data
        </button>
      </figcaption>
      <div aria-hidden="true" className="h-[144px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ left: 0, top: 6, bottom: 0, right: 10 }}>
            <defs>
              <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="var(--plot)" stopOpacity={0.18} />
                <stop offset="1" stopColor="var(--plot)" stopOpacity={0.01} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} strokeDasharray="3 4" stroke="var(--edge)" />
            <XAxis
              dataKey="date"
              tickFormatter={hourly ? (value: string) => value.slice(-5) : undefined}
              minTickGap={hourly ? 12 : 30}
              tick={{ fontSize: 11.5, fill: 'var(--quiet)' }}
              axisLine={{ stroke: 'var(--edge)' }}
              tickLine={false}
            />
            <YAxis
              width={44}
              tickCount={4}
              allowDecimals={false}
              tick={{ fontSize: 11.5, fill: 'var(--quiet)' }}
              axisLine={false}
              tickLine={false}
              tickFormatter={compact.format}
            />
            <Tooltip
              isAnimationActive={false}
              cursor={{ stroke: 'var(--brand)', strokeDasharray: '2 2' }}
              content={({ active, payload }) => {
                const item = payload?.[0]?.payload;
                if (!active || !item) return null;
                return (
                  <div className="rounded-md bg-[#10283c] px-3 py-2 text-xs text-white shadow-md">
                    <div>
                      {item.date} · <b>{item.count.toLocaleString('en')}</b>
                    </div>
                    {item.previous != null && (
                      <div>
                        {item.previousDate} · {item.previous.toLocaleString('en')}
                      </div>
                    )}
                  </div>
                );
              }}
            />
            {summary.previousSeries && (
              <Line
                type="monotone"
                dataKey="previous"
                stroke="var(--quiet)"
                strokeDasharray="4 5"
                strokeWidth={1.65}
                dot={false}
                isAnimationActive={false}
              />
            )}
            <Area
              type="monotone"
              dataKey="count"
              stroke="var(--plot)"
              strokeWidth={2.4}
              fill={`url(#${id})`}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {showData && (
        <DirectoryDialog title={title} onClose={() => setShowData(false)}>
          <p>
            {hourly ? (
              'Each row starts a one-hour interval in UTC.'
            ) : (
              <>Complete days in UTC. The previous period starts on {previousFrom}.</>
            )}
          </p>
          <table className="org-daily">
            <thead>
              <tr>
                <th>{hourly ? 'Start (UTC)' : 'Date'}</th>
                <th>Evaluations</th>
                {summary.previousSeries && (
                  <th>{hourly ? '24 h' : report.days + ' days'} earlier</th>
                )}
              </tr>
            </thead>
            <tbody>
              {data.map(d => (
                <tr key={d.date}>
                  <td>{d.date}</td>
                  <td>{d.count.toLocaleString('en')}</td>
                  {summary.previousSeries && <td>{d.previous?.toLocaleString('en')}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </DirectoryDialog>
      )}
    </figure>
  );
}

export default function ActivitySummary({ report }: { report: ActivityReport }) {
  const [info, setInfo] = useState(false);
  const { summary, days } = report;
  const period = days === 1 ? '24 hours' : days + ' days';
  const covered = summary.organizations - summary.unavailable;
  const available = covered > 0 && summary.evaluations !== null && !!summary.series?.length;
  return (
    <section className="panel org-summary" aria-label="Platform activity">
      <div className="org-totals">
        <div className="flex items-center gap-1 font-medium text-(--sub)">
          Access evaluations
          <button
            aria-label="How activity is measured"
            className="org-icon cursor-pointer"
            onClick={() => setInfo(true)}
          >
            <FiInfo />
          </button>
        </div>
        {available ? (
          <>
            <strong className="org-total">{summary.evaluations?.toLocaleString('en')}</strong>
            <div className="my-2 mb-5 flex flex-wrap items-center gap-2 text-xs text-(--sub)">
              <Change value={summary.changePercent} />
              {summary.changePercent === null ? 'No comparable baseline' : `vs. previous ${period}`}
            </div>
            <p>
              <strong className="mr-1 text-[17px] tracking-tight">
                {summary.active} of {covered}
              </strong>{' '}
              active
            </p>
            {summary.partial && (
              <p className="text-xs text-(--sub)">Partial coverage · recorded activity only</p>
            )}
            {summary.unavailable > 0 && (
              <p className="text-xs text-(--sub)">
                {summary.unavailable} excluded without full coverage
              </p>
            )}
          </>
        ) : (
          <strong className="mt-1 text-xl tracking-tight">No data yet</strong>
        )}
      </div>
      {available ? (
        <ActivityChart report={report} />
      ) : (
        <div className="text-(--sub)">
          {summary.organizations === 0 ? (
            'Create an organization to start tracking activity.'
          ) : days === 1 ? (
            <p>
              No hourly activity available yet. Evaluations appear after each complete minute.
              Confirming inactivity requires 24 hours of tracking.
            </p>
          ) : (
            <p>
              No organization has {days} full days of tracking yet.{' '}
              {days === 30
                ? 'Try the 7-day view or check back later.'
                : 'Check back once a full week has been recorded.'}{' '}
              You can still open organizations below.
            </p>
          )}
        </div>
      )}
      {info && (
        <DirectoryDialog title="How activity is measured" onClose={() => setInfo(false)}>
          <p>
            Each completed access check counts once, whether access was granted or denied. A request
            that checks all features counts as one. Errors, replayed requests, tokens and reversals
            are excluded.
          </p>
          <p>
            {days === 1
              ? 'The last 24 hours end at the most recent complete UTC minute. Each point covers one hour. Partial totals include only observed evaluations.'
              : 'Activity covers ' + days + ' complete UTC days.'}{' '}
            An organization is active if it recorded at least one evaluation. No data means tracking
            was incomplete. Inactive means full tracking with zero evaluations.
          </p>
          <p>
            Change compares the same organizations with the previous {period}. A dash means the
            previous total was zero or unavailable. The last evaluation can fall outside the
            selected period.
          </p>
          <p>
            Search and filters affect the list only.{' '}
            {days === 1
              ? 'Organizations with no observations and incomplete coverage show No data.'
              : 'Platform totals exclude organizations with incomplete data.'}
          </p>
        </DirectoryDialog>
      )}
    </section>
  );
}
