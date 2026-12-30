import type { ActivityQuery } from '../../api/organizations/activity';

export const pageSizes = [5, 10, 20, 50];
export const sortLabels = {
  name: 'Organization',
  eval: 'Evaluations',
  delta: 'Change',
  contracts: 'Contracts',
  last: 'Last evaluation',
};
export const activityLabels = { all: 'All activity', on: 'Active', off: 'Inactive', na: 'No data' };

export function activityQuery(params: URLSearchParams): ActivityQuery {
  const size = Number(params.get('limit'));
  const limit = pageSizes.includes(size) ? size : 10;
  const page = Number(params.get('page'));
  const activity = params.get('activity') as ActivityQuery['activity'];
  const sort = params.get('sort') as ActivityQuery['sort'];
  return {
    days: params.get('period') === '24h' ? 1 : params.get('days') === '30' ? 30 : 7,
    q: (params.get('q') || '').slice(0, 100),
    activity: Object.keys(activityLabels).includes(activity) ? activity : 'all',
    sort: Object.keys(sortLabels).includes(sort) ? sort : 'eval',
    order: params.get('order') === 'asc' ? 'asc' : 'desc',
    limit,
    offset:
      Number.isSafeInteger(page) && page > 0 && Number.isSafeInteger((page - 1) * limit)
        ? (page - 1) * limit
        : 0,
  };
}

export type QueryUpdate = Partial<Omit<ActivityQuery, 'offset'>> & { page?: number };

export function updateActivityQuery(params: URLSearchParams, change: QueryUpdate) {
  const next = new URLSearchParams(params);
  next.delete('page');
  for (const [key, value] of Object.entries(change)) {
    if (key === 'days') {
      next.delete('period');
      if (value === 1) {
        next.delete('days');
        next.set('period', '24h');
        continue;
      }
    }
    if (value === '' || (key === 'page' && value === 1)) next.delete(key);
    else next.set(key, String(value));
  }
  return next;
}

export function sortBy(query: ActivityQuery, sort: ActivityQuery['sort']): QueryUpdate {
  const ascending = query.sort === sort ? query.order === 'desc' : sort === 'name';
  return { sort, order: ascending ? 'asc' : 'desc' };
}
