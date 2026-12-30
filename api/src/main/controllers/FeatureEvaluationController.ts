import { ServiceRelocationPendingError } from '../services/serviceRelocationState';
import type { Response } from 'express';
import type OrganizationActivityService from '../services/OrganizationActivityService';
import container from '../config/container.js';
import { removeOptionalFieldsOfQueryParams } from '../utils/controllerUtils.js';
import FeatureEvaluationService from '../services/FeatureEvaluationService.js';
import { DormantServiceError } from '../services/ServiceService.js';
import { ConsumptionRevertResult, FeatureEvalQueryParams, FeatureEvaluationResult, FeatureIndexQueryParams, SingleFeatureEvalQueryParams } from '../types/models/FeatureEvaluation.js';

class FeatureEvaluationController {
  private readonly featureEvaluationService: FeatureEvaluationService;
  private readonly activity: OrganizationActivityService;

  constructor() {
    this.featureEvaluationService = container.resolve('featureEvaluationService');
    this.activity = container.resolve('organizationActivityService');
    this.index = this.index.bind(this);
    this.eval = this.eval.bind(this);
    this.generatePricingToken = this.generatePricingToken.bind(this);
    this.evalFeature = this.evalFeature.bind(this);
  }

  // Replays are served before this controller. Wait for the final status:
  // a successful evaluation can still fail idempotency acknowledgement.
  private countOnSuccess(res: Response, organizationId: string, decisions: Record<string, boolean>) {
    res.locals ??= {};
    res.locals.evaluationDecision = Boolean(organizationId);
    res.locals.featureDecisions = {organizationId, decisions};
    res.once('finish', () => {
      if (organizationId && res.statusCode === 200 && !res.getHeader('Idempotent-Replayed')) {
        this.activity.record(organizationId);

      }
    });
  }

  async index(req: any, res: any) {
    try {
      const organizationId = req.org?.id;

      if (!organizationId) {
        throw new Error('PERMISSION ERROR: This endpoint can only be invoqued with organization authentication');
      }

      const queryParams: FeatureIndexQueryParams = this._transformIndexQueryParams(req.query);

      const features = await this.featureEvaluationService.index(queryParams, organizationId);
      res.json(features);
    } catch (err: any) {
      if (err instanceof ServiceRelocationPendingError) return res.status(409).json({ code: err.code, error: err.message });
      res.status(500).send({ error: err.message });
    }
  }

  async eval(req: any, res: any) {
    try {
      const userId = req.params.userId;
      const options = this._transformEvalQueryParams(req.query);
      
      if (!req.org) {
        throw new Error('PERMISSION ERROR: This endpoint can only be invoqued with organization authentication');
      }

      const featureEvaluation = await this.featureEvaluationService.eval(
        userId, req.org, options, decisions => this.countOnSuccess(res, req.org.id, decisions)
      );
      res.json(featureEvaluation);
    } catch (err: any) {
      if (err instanceof ServiceRelocationPendingError) return res.status(409).json({ code: err.code, error: err.message });
      if (err.message.toLowerCase().includes('not found')) {
        res.status(404).send({ error: err.message });
      }else if (err.message.toLowerCase().includes('invalid')) {
        res.status(400).send({ error: err.message });
      }else if (err.message.toLowerCase().includes('permission error')) {
        res.status(403).send({ error: err.message });
      }else {
        res.status(500).send({ error: err.message });
      }
    }
  }

  async generatePricingToken(req: any, res: any) {
    try {
      const userId = req.params.userId;
      const options = this._transformGenerateTokenQueryParams(req.query);

      if (!req.org) {
        throw new Error('PERMISSION ERROR: This endpoint can only be invoqued with organization authentication');
      }

      const token = await this.featureEvaluationService.generatePricingToken(userId, req.org, options);
      res.json({pricingToken: token});
    } catch (err: any) {
      if (err instanceof ServiceRelocationPendingError) return res.status(409).json({ code: err.code, error: err.message });
      if (err.message.toLowerCase().includes('not found')) {
        res.status(404).send({ error: err.message });
      }else if (err.message.toLowerCase().includes('invalid')) {
        res.status(400).send({ error: err.message });
      }else if (err.message.toLowerCase().includes('permission error')) {
        res.status(403).send({ error: err.message });
      }else {
        res.status(500).send({ error: err.message });
      }
    }
  }

  async evalFeature(req: any, res: any) {
    try {
      const userId = req.params.userId;
      const featureId = req.params.featureId;
      const expectedConsumption = req.body ?? {};
      const options = this._transformFeatureEvalQueryParams(req.query);

      if (!req.org) {
        throw new Error('PERMISSION ERROR: This endpoint can only be invoqued with organization authentication');
      }

      const featureEvaluation: boolean | FeatureEvaluationResult | ConsumptionRevertResult =
        await this.featureEvaluationService.evalFeature(userId, featureId, expectedConsumption, req.org, options);

      if (typeof featureEvaluation === 'boolean') {
        res.status(204).json("Usage level reset successfully");
      }else{
        if (!options.revert && 'eval' in featureEvaluation && !featureEvaluation.error) {
          this.countOnSuccess(res, req.org.id, { [featureId]: featureEvaluation.eval });
        }
        // An evaluation, or a revert that skipped usage levels (200 with what
        // was reverted and skipped instead of 204).
        res.json(featureEvaluation);
      }
    }
    catch (err: any) {
      if (err instanceof DormantServiceError) {
        res.status(409).send({ error: err.message, code: err.code, service: err.service });
      } else if (err.message.toLowerCase().includes('not found')) {
        res.status(404).send({ error: err.message });
      }else if (err.message.toLowerCase().includes('invalid')) {
        res.status(400).send({ error: err.message });
      }else if (err.message.toLowerCase().includes('permission error')) {
        res.status(403).send({ error: err.message });
      }else if (err.message.startsWith('CONFLICT:')) {
        res.status(409).send({ error: err.message });
      }else {
        res.status(500).send({ error: err.message });
      }
    }
  }

  _transformIndexQueryParams(
    indexQueryParams: Record<string, string | number>
  ): FeatureIndexQueryParams {
    const transformedData: FeatureIndexQueryParams = {
      featureName: indexQueryParams['featureName'] as string,
      serviceName: indexQueryParams['serviceName'] as string,
      pricingVersion: indexQueryParams['pricingVersion'] as string,
      page: parseInt(indexQueryParams['page'] as string) || 1,
      offset: parseInt(indexQueryParams['offset'] as string) || 0,
      limit: parseInt(indexQueryParams['limit'] as string) || 20,
      sort: indexQueryParams.sort as 'featureName' | 'serviceName',
      order: (indexQueryParams.order as 'asc' | 'desc') || 'asc',
      show: indexQueryParams.show as 'active' | 'archived' | 'all',
    };

    const optionalFields: string[] = Object.keys(transformedData);

    removeOptionalFieldsOfQueryParams(transformedData, optionalFields);

    return transformedData;
  }

  _transformEvalQueryParams(
    indexQueryParams: Record<string, string | number>
  ): FeatureEvalQueryParams {
    const transformedData: FeatureEvalQueryParams = {
      details: indexQueryParams['details'] === "true",
      server: indexQueryParams['server'] === "true",
    };

    return transformedData;
  }

  _transformGenerateTokenQueryParams(
    indexQueryParams: Record<string, string | number>
  ): {server: boolean} {
    const transformedData: {server: boolean} = {
      server: indexQueryParams['server'] === "true",
    };

    return transformedData;
  }

  _transformFeatureEvalQueryParams(
    queryParams: Record<string, string | number>
  ): SingleFeatureEvalQueryParams {
    const transformedData: SingleFeatureEvalQueryParams = {
      server: queryParams['server'] === "true",
      revert: queryParams['revert'] === "true",
      latest: queryParams['latest'] === "true",
    };

    const consumptionId = queryParams['consumptionId'];
    if (consumptionId !== undefined) {
      if (typeof consumptionId !== 'string' || consumptionId.length === 0 || consumptionId.length > 255) {
        throw new Error('Invalid query: consumptionId must be one non-empty id');
      }
      if (!transformedData.revert) {
        throw new Error('Invalid query: consumptionId is only accepted with revert=true');
      }
      transformedData.consumptionId = consumptionId;
    }

    return transformedData;
  }
}

export default FeatureEvaluationController;
