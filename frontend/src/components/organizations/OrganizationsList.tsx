import CustomSelect from '../CustomSelect';
import React from 'react';
import {
  FiArrowDown,
  FiArrowLeft,
  FiArrowRight,
  FiArrowUp,
  FiMoreHorizontal,
  FiSearch,
} from 'react-icons/fi';
import { formatDistanceToNowStrict } from 'date-fns';
import { Line, LineChart } from 'recharts';
import type {
  ActivityQuery,
  ActivityRow,
  OrganizationRef,
  OrganizationResults,
} from '../../api/organizations/activity';
import { Change } from './ActivitySummary';
import { pageSizes, sortBy, sortLabels, type QueryUpdate } from './activityQuery';
import OrganizationMark from './OrganizationMark';

function Trend({ row }: { row: ActivityRow }) {
  if (!row.series?.length || !row.evaluations) {
    return (
      <span className="text-xs text-(--quiet)">
        {row.activity === 'off' ? 'Inactive' : 'No data'}
      </span>
    );
  }
  return (
    <div aria-hidden="true" className="org-spark">
      <LineChart
        width={106}
        height={30}
        data={row.series.map(value => ({ value }))}
        margin={{ top: 2, bottom: 2, left: 1, right: 1 }}
      >
        <Line
          dataKey="value"
          stroke="var(--plot)"
          strokeWidth={1.65}
          dot={false}
          type="monotone"
          isAnimationActive={false}
        />
      </LineChart>
    </div>
  );
}

function ActivityCells({ row }: { row: ActivityRow }) {
  const last = row.lastEvaluationAt;
  return (
    <>
      <td className="org-measure font-semibold">
        {row.evaluations?.toLocaleString('en') ?? 'No data'}
        {row.partial && <small className="block text-(--sub)">Partial</small>}
      </td>
      <td className="org-trend">
        <Trend row={row} />
      </td>
      <td className="org-delta">
        <Change value={row.changePercent} />
      </td>
      <td className="org-measure org-contracts">{row.contracts.toLocaleString('en')}</td>
      <td className="org-last text-(--sub)">
        {last ? (
          <time dateTime={last} title={new Date(last).toUTCString()}>
            {formatDistanceToNowStrict(new Date(last), { addSuffix: true })}
          </time>
        ) : (
          'None recorded'
        )}
      </td>
    </>
  );
}

export default function OrganizationsList({
  results,
  query,
  update,
  currentId,
  loading,
  opening,
  open,
  manage,
}: {
  results: OrganizationResults;
  query: ActivityQuery;
  update: (change: QueryUpdate) => void;
  currentId?: string;
  loading?: boolean;
  opening: string | null;
  open: (org: OrganizationRef) => void;
  manage: (org: OrganizationRef | ActivityRow) => void;
}): React.JSX.Element {
  const {
    data,
    summary,
    pagination: { total, offset, page, pages },
  } = results;
  const hasFilters = query.q.trim() || (summary && query.activity !== 'all');
  if (!data.length)
    return (
      <div
        className="grid justify-items-center gap-2 border-t border-(--edge) px-4 py-10 text-center text-(--sub)"
        role="status"
      >
        <FiSearch aria-hidden="true" size={22} />
        <strong>{hasFilters ? 'No matching organizations' : 'No organizations yet'}</strong>
        {hasFilters ? (
          <button
            className="org-link cursor-pointer"
            onClick={() => update({ q: '', activity: 'all' })}
          >
            Clear filters
          </button>
        ) : (
          <p>Create an organization to start managing services and contracts.</p>
        )}
      </div>
    );

  const heading = (sort: ActivityQuery['sort'], className = '') => {
    const selected = sort === query.sort;
    const Arrow = query.order === 'asc' ? FiArrowUp : FiArrowDown;
    return (
      <th
        scope="col"
        className={className}
        aria-sort={selected ? (query.order === 'asc' ? 'ascending' : 'descending') : undefined}
      >
        <button className="cursor-pointer" onClick={() => update(sortBy(query, sort))}>
          {sortLabels[sort]} {selected && <Arrow aria-hidden="true" />}
        </button>
      </th>
    );
  };

  return (
    <>
      <table
        className="org-table"
        aria-label={summary ? 'Organizations by activity' : 'Organization directory'}
      >
        <thead>
          <tr>
            {summary ? (
              <>
                {heading('name')}
                {heading('eval', 'org-measure')}
                <th scope="col" className="org-trend">
                  Trend
                </th>
                {heading('delta', 'org-delta')}
                {heading('contracts', 'org-measure org-contracts')}
                {heading('last', 'org-last')}
              </>
            ) : (
              <th scope="col">Organization</th>
            )}
            <th scope="col" className="org-options">
              <span className="sr-only">Organization actions</span>
            </th>
          </tr>
        </thead>
        <tbody inert={loading}>
          {data.map((org, i) => (
            <tr key={org.id} className="cursor-pointer" onClick={() => !opening && open(org)}>
              <td>
                <div className="org-open">
                  <span aria-hidden="true" className="org-rank">
                    {offset + i + 1}
                  </span>
                  <OrganizationMark logo={org.logo} icon={org.icon} name={org.name} />
                  <div className="min-w-0 text-left [overflow-wrap:anywhere]">
                    <button
                      disabled={!!opening}
                      className="cursor-pointer text-left"
                      aria-label={`Open ${org.name}`}
                      onClick={event => {
                        event.stopPropagation();
                        open(org);
                      }}
                    >
                      {org.name}
                    </button>
                    {opening === org.id ? (
                      <small>Opening…</small>
                    ) : (
                      currentId === org.id && <small>Current workspace</small>
                    )}
                  </div>
                </div>
              </td>
              {'activity' in org && <ActivityCells row={org as ActivityRow} />}
              <td className="org-options">
                <div className="flex items-center justify-end">
                  <FiArrowRight className="org-arrow" aria-hidden="true" />
                  <button
                    className="org-icon cursor-pointer"
                    aria-label={`Manage ${org.name}`}
                    disabled={!!opening}
                    onClick={event => {
                      event.stopPropagation();
                      manage(org);
                    }}
                  >
                    <FiMoreHorizontal />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="org-pagination">
        <span>
          {offset + 1}–{offset + data.length} of {total.toLocaleString('en')} organizations
        </span>
        <div className="flex items-center gap-1">
          <label>
            Rows{' '}
            <CustomSelect
              className="mr-2 cursor-pointer"
              value={query.limit}
              onValueChange={nextValue => update({ limit: Number(nextValue) })}
            >
              {pageSizes.map(value => (
                <option value={value} key={value}>
                  {value}
                </option>
              ))}
            </CustomSelect>
          </label>
          <button
            className="org-icon cursor-pointer"
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => update({ page: page - 1 })}
          >
            <FiArrowLeft />
          </button>
          <span>
            {page} / {pages}
          </span>
          <button
            className="org-icon cursor-pointer"
            aria-label="Next page"
            disabled={page >= pages}
            onClick={() => update({ page: page + 1 })}
          >
            <FiArrowRight />
          </button>
        </div>
      </div>
    </>
  );
}
