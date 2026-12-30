import type { Request, Response, NextFunction } from 'express';
import container from '../config/container';

export const analyticsTrackerMiddleware = (req: Request, res: Response, next: NextFunction) => {
  if (req.method === 'GET' && /^\/api\/v1\/users\/me\/favorites\/?$/i.test(req.path)) return next();
  if (/^\/api\/v1\/organizations\/[^/]+\/(operations|notifications)\/?$/i.test(req.path)) return next();
  // Polling the dashboard and deployment probes must not inflate usage.
  if (/^\/api\/v1\//i.test(req.path) && !/^\/api\/v1\/(analytics|healthcheck)(\/|$)/i.test(req.path)) {
    const analytics = container.resolve('analyticsService');
    res.once('finish', () => {
      const evaluated = res.locals.evaluationDecision === true &&
        res.statusCode === 200 && !res.getHeader('Idempotent-Replayed');
      analytics.record(evaluated);
      const features = res.locals.featureDecisions;
      if (evaluated && features?.decisions) container.resolve('operationsService').count(features.organizationId, features.decisions);
    });
  }
  next();
};
