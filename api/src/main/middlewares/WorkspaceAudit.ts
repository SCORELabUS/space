import type { RequestHandler } from 'express';
import container from '../config/container';

// Store an allowlisted description only. Never persist a body, headers, key, or URL.
export const workspaceAudit: RequestHandler = (req, res, next) => {
  if (!['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method)) return next();
  const match =
    /^\/api\/v1\/(?:organizations\/([^/]+)(?:\/|$))?(contracts|services|members|api-keys)?(?:\/|$)/i.exec(
      req.path
    );
  if (!match) return next();
  const org = req.org?.id ?? match[1];
  const actor = req.user?.username ?? (req.org ? 'Organization key' : undefined);
  if (!org || !actor || (!match[1] && !match[2])) return next();
  res.once('finish', () => {
    if (res.statusCode < 200 || res.statusCode >= 300 || res.getHeader('Idempotent-Replayed'))
      return;
    const route = String(req.route?.path ?? '');
    if (!route || /\/(preview|simulation)$/.test(route)) return;
    const resource =
      req.params.userId ||
      req.params.serviceName ||
      req.params.username ||
      (match[2] === 'contracts' && typeof req.body?.userContact?.userId === 'string'
        ? req.body.userContact.userId
        : '') ||
      (match[2] === 'members' && typeof req.body?.username === 'string' ? req.body.username : '');
    const category = match[2]?.toLowerCase() ?? 'organization';
    const detail = [
      'synchronization',
      'pricings',
      'usageLevels',
      'billingPeriod',
      'userContact',
    ].find(k => route.includes('/' + k));
    const action = (
      { POST: 'Created', PUT: 'Updated', DELETE: 'Deleted', PATCH: 'Updated' } as Record<
        string,
        string
      >
    )[req.method];
    container
      .resolve('operationsService')
      .log(
        org,
        actor,
        detail === 'synchronization' ? 'Synchronization' : action + ' ' + (detail ?? category),
        category === 'api-keys'
          ? ''
          : [resource, req.params.pricingVersion].filter(Boolean).join(' · ')
      );
  });
  next();
};
