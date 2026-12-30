import { Request, Response } from 'express';
import AnalyticsService from '../services/AnalyticsService';
import type OrganizationActivityService from '../services/OrganizationActivityService';
import container from '../config/container';

class AnalyticsController {
  private analyticsService: AnalyticsService;
  private readonly activity: OrganizationActivityService;

  constructor() {
    this.analyticsService = container.resolve('analyticsService');
    this.activity = container.resolve('organizationActivityService');
    this.getOrganizationActivity = this.getOrganizationActivity.bind(this);
    this.getApiCallsStats = this.getApiCallsStats.bind(this);
    this.getEvaluationsStats = this.getEvaluationsStats.bind(this);
  }

  async getOrganizationActivity(_req: Request, res: Response) {
    try {
      res.json(await this.activity.report(res.locals.activityQuery));
    } catch {
      res.set('Retry-After', '5');
      res.status(503).json({ error: 'Organization activity is temporarily unavailable.' });
    }
  }

  private async report(res: Response, metric: 'getWeeklyApiCalls' | 'getWeeklyEvaluations') {
    res.set('Cache-Control', 'no-store');
    try {
      res.json(await this.analyticsService[metric]());
    } catch {
      res.set('Retry-After', '5');
      res.status(503).json({ error: 'Activity is temporarily unavailable.' });
    }
  }

  getApiCallsStats(_req: Request, res: Response) {
    return this.report(res, 'getWeeklyApiCalls');
  }

  getEvaluationsStats(_req: Request, res: Response) {
    return this.report(res, 'getWeeklyEvaluations');
  }
}

export default AnalyticsController;
