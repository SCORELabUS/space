import express from 'express';
import AnalyticsController from '../controllers/AnalyticsController';
import { validateOrganizationActivity } from '../controllers/validation/OrganizationActivityValidation';

const loadFileRoutes = function (app: express.Application) {
  const analyticsController = new AnalyticsController();

  const baseUrl = '/api/v1';

  app.get(baseUrl + '/analytics/organizations', validateOrganizationActivity, analyticsController.getOrganizationActivity);

  app
  .route(baseUrl + '/analytics/api-calls')
  .get(analyticsController.getApiCallsStats);

  app
  .route(baseUrl + '/analytics/evaluations')
  .get(analyticsController.getEvaluationsStats);

};

export default loadFileRoutes;
