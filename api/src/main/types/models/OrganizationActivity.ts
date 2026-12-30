export type Activity = 'on' | 'off' | 'na';

export interface OrganizationActivityQuery {
  days: 1 | 7 | 30;
  q: string;
  activity: 'all' | Activity;
  sort: 'eval' | 'name' | 'delta' | 'contracts' | 'last';
  order: 'asc' | 'desc';
  offset: number;
  limit: number;
}

export interface OrganizationActivitySource {
  id: string;
  name: string;
  icon?: number | null;
  logo?: string | null;
  contracts: number;
  lastEvaluationAt: Date | null;
  days: { date: string; evaluations: number; minutes?: Record<string, number>; minuteStart?: Date; failed?: boolean }[];
}

export interface OrganizationActivityRow extends Omit<OrganizationActivitySource, 'days'> {
  activity: Activity;
  partial?: boolean;
  series: number[] | null;
  evaluations: number | null;
  previousEvaluations: number | null;
  changePercent: number | null;
}
