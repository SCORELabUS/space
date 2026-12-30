import type { Application, Request } from 'express';
import container from '../config/container';
import { memberRole, hasPermission } from '../middlewares/AuthMiddleware';
import { simulate, validScenario } from '../services/SimulationService';

const manager = (req: Request) =>
  req.user?.role === 'ADMIN' || ['OWNER', 'ADMIN', 'MANAGER'].includes(req.user?.orgRole ?? '');
export default function loadOperations(app: Application) {
  const members = hasPermission(['OWNER', 'ADMIN', 'MANAGER', 'EVALUATOR']);
  const base = '/api/v1/organizations/:organizationId';
  app.get(base + '/notifications', memberRole, members, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!req.user?.id) return res.sendStatus(403);
    try {
      res.json(
        await container
          .resolve('operationsService')
          .inbox(req.params.organizationId, String(req.user.id))
      );
    } catch {
      res.status(503).json({ error: 'Inbox unavailable' });
    }
  });
  app.patch(base + '/notifications', memberRole, members, async (req, res) => {
    if (!req.user?.id) return res.sendStatus(403);
    const ids = req.body?.ids;
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > 500 ||
      ids.some(id => typeof id !== 'string' || !/^[a-f0-9]{24}$/.test(id))
    )
      return res.sendStatus(400);
    try {
      await container
        .resolve('operationsService')
        .markRead(req.params.organizationId, String(req.user.id), ids);
      res.sendStatus(204);
    } catch {
      res.status(503).json({ error: 'Inbox unavailable' });
    }
  });
  app.get(base + '/operations', memberRole, members, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      res.json(
        await container
          .resolve('operationsService')
          .snapshot(req.params.organizationId, manager(req), req.query.quotas === 'true')
      );
    } catch {
      res.status(503).json({ error: 'Activity temporarily unavailable' });
    }
  });
  app.post(base + '/contracts/:userId/simulation', memberRole, members, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!validScenario(req.body))
      return res.status(400).json({ error: 'Check the service and consumption.' });
    if ((req.body.version || req.body.plan || req.body.addOns) && !manager(req))
      return res.status(403).json({ error: 'Manager access required' });
    try {
      const result = await simulate(req.params.organizationId, req.params.userId, req.body);
      if (!result) return res.status(404).json({ error: 'Service not subscribed' });
      res.json(result);
    } catch (error) {
      const message = (error as Error).message;
      const status = /not found/i.test(message) ? 404 : /plan|selection/i.test(message) ? 400 : 503;
      res.status(status).json({
        error: 'Could not simulate this contract. Check its pricing version, plan and add-ons.',
      });
    }
  });
}
