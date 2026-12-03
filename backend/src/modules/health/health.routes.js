import { Router } from 'express';
import { checkDatabaseHealth } from '../../db/pool.js';

const healthRouter = Router();

healthRouter.get('/', (_request, response) => {
  response.status(200).json({ status: 'ok' });
});

healthRouter.get('/db', async (_request, response) => {
  const isAvailable = await checkDatabaseHealth();
  if (!isAvailable) {
    return response.status(503).json({ status: 'unavailable' });
  }
  return response.status(200).json({ status: 'ok' });
});

export default healthRouter;
