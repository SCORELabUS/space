import axios from '@/lib/axios';
import { getOrganizationsPaginated } from './organizationsApi';

export type ActivityQuery = {
  days: 1 | 7 | 30;
  q: string;
  activity: 'all' | 'on' | 'off' | 'na';
  sort: 'eval' | 'name' | 'delta' | 'contracts' | 'last';
  order: 'desc' | 'asc';
  offset: number;
  limit: number;
};

type Measurements = {
  partial?: boolean;
  evaluations: number | null;
  previousEvaluations: number | null;
  changePercent: number | null;
  series: number[] | null;
};

export type OrganizationRef = {
  id: string;
  name: string;
  logo?: string | null;
  icon?: number | null;
};
export type ActivityRow = OrganizationRef &
  Measurements & {
    activity: Exclude<ActivityQuery['activity'], 'all'>;
    contracts: number;
    lastEvaluationAt: string | null;
  };

export type ActivityReport = {
  days: ActivityQuery['days'];
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  summary: Measurements & {
    organizations: number;
    active: number;
    inactive: number;
    unavailable: number;
    previousSeries: number[] | null;
  };
  data: ActivityRow[];
  pagination: { offset: number; limit: number; total: number; page: number; pages: number };
};

export type OrganizationResults =
  | ActivityReport
  | {
      summary: null;
      data: OrganizationRef[];
      pagination: ActivityReport['pagination'];
    };

export async function getOrganizationActivity(
  apiKey: string,
  query: ActivityQuery,
  signal: AbortSignal
): Promise<OrganizationResults> {
  try {
    const { data } = await axios.get<ActivityReport>('/analytics/organizations', {
      params: {
        ...query,
        ...(query.days === 1 ? { days: undefined, period: '24h' } : {}),
        q: query.q.trim() || undefined,
      },
      headers: { 'x-api-key': apiKey },
      timeout: 10000,
      signal,
    });
    if (data?.summary && Array.isArray(data.data) && data.pagination) return data;
  } catch (error) {
    const status = (error as { response?: { status: number } }).response?.status;
    if (signal.aborted || status === 401 || status === 403) throw error;
  }

  // Older servers and analytics outages should still allow directory access.
  const { data, pagination } = await getOrganizationsPaginated(
    apiKey,
    query.offset,
    query.limit,
    query.q.trim(),
    signal
  );
  if (!pagination || !Array.isArray(data)) throw new Error('Organization directory unavailable');
  return {
    data: data.map(({ name, id, icon, logo }) => ({ name, id, icon, logo })),
    pagination,
    summary: null,
  };
}
