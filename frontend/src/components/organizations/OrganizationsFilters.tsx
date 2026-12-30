import CustomSelect from '../CustomSelect';
import React from 'react';
import { FiSearch } from 'react-icons/fi';
import type { ActivityQuery } from '../../api/organizations/activity';
import { activityLabels, sortLabels, type QueryUpdate } from './activityQuery';

export default function OrganizationsFilters({
  query,
  update,
  directory,
  total,
}: {
  query: ActivityQuery;
  update: (change: QueryUpdate) => void;
  directory: boolean;
  total?: number;
}): React.JSX.Element {
  return (
    <div className="org-controls">
      <div className="flex items-center gap-2">
        <h2>{directory ? 'Organization directory' : 'Activity by organization'}</h2>
        {total !== undefined && (
          <span
            role="status"
            className="rounded-md border border-(--edge) bg-(--soft) px-1.5 text-xs font-semibold text-(--sub)"
          >
            {total.toLocaleString('en')}
            <span className="sr-only"> organizations</span>
          </span>
        )}
      </div>
      <div className="org-filters">
        <label className="relative min-w-0">
          <FiSearch
            aria-hidden="true"
            className="absolute top-1/2 left-3 -translate-y-1/2 text-(--sub)"
          />
          <input
            aria-label="Search organizations"
            type="search"
            placeholder="Search organizations"
            maxLength={100}
            className="w-full pl-9"
            value={query.q}
            onChange={event => update({ q: event.target.value })}
          />
        </label>
        {!directory && (
          <>
            <CustomSelect
              aria-label="Filter by activity"
              className="cursor-pointer"
              value={query.activity}
              onValueChange={nextValue =>
                update({ activity: nextValue as ActivityQuery['activity'] })
              }
            >
              {Object.entries(activityLabels).map(([v, label]) => (
                <option value={v} key={v}>
                  {label}
                </option>
              ))}
            </CustomSelect>
            <CustomSelect
              aria-label="Sort organizations"
              className="org-mobile-sort cursor-pointer"
              value={query.sort + '-' + query.order}
              onValueChange={nextValue => {
                const [sort, order] = nextValue.split('-');
                update({
                  sort: sort as ActivityQuery['sort'],
                  order: order as ActivityQuery['order'],
                });
              }}
            >
              {Object.entries(sortLabels).flatMap(([v, label]) =>
                ['asc', 'desc'].map(order => (
                  <option key={v + order} value={v + '-' + order}>
                    {label} {order === 'asc' ? '↑' : '↓'}
                  </option>
                ))
              )}
            </CustomSelect>
          </>
        )}
      </div>
    </div>
  );
}
