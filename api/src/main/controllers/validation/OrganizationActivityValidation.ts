import type { RequestHandler } from 'express';
import type { OrganizationActivityQuery } from '../../types/models/OrganizationActivity';

const oneOf = <T extends string>(value: unknown, allowed: readonly T[]): value is T =>
  typeof value === 'string' && allowed.some(option => option === value);

export function parseActivityQuery(query: Record<string, unknown>): OrganizationActivityQuery | null {
  const { days = '7', q = '', activity = 'all', sort = 'eval', order = 'desc', offset = '0', limit = '10' } = query;
  if ((query.period !== undefined && (query.period !== '24h' || query.days !== undefined)) ||
    !oneOf(days, ['7', '30']) ||
    typeof q !== 'string' || q.length > 100 ||
    !oneOf(activity, ['all', 'on', 'off', 'na']) ||
    !oneOf(sort, ['name', 'eval', 'delta', 'contracts', 'last']) ||
    !oneOf(order, ['asc', 'desc']) ||
    typeof offset !== 'string' || !/^\d+$/.test(offset) || !Number.isSafeInteger(Number(offset)) ||
    typeof limit !== 'string' || !/^\d+$/.test(limit) || Number(limit) < 1 || Number(limit) > 50
  ) return null;
  return {
    days: query.period === '24h' ? 1 : days === '30' ? 30 : 7, q: q.trim(), activity, sort, order,
    offset: Number(offset), limit: Number(limit),
  };
}

export const validateOrganizationActivity: RequestHandler = (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  // Express is case-insensitive. Keep this check even if a spelling of the
  // path reaches us through the broader, legacy analytics permission rule.
  if (req.authType !== 'user' || req.user?.role !== 'ADMIN') {
    res.status(403).json({ error: 'Platform administrator access required.' });
    return;
  }
  const params = parseActivityQuery(req.query);
  if (!params) {
    res.status(400).json({ error: 'Invalid organization activity filters or pagination.' });
    return;
  }
  res.locals.activityQuery = params;
  next();
};
