import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import healthRouter from './modules/health/health.routes.js';
import { auth, workspaces } from './modules/accounts.js';
import { sources, seedScenario } from './modules/ingestion.js';
import { writable } from './modules/accounts.js';
import { route } from './http.js';
import { analytics } from './modules/metrics.js';
import { inbox } from './modules/feedback.js';
import { investigations } from './modules/investigations.js';
import { ingest, attachConnectors } from './modules/connectors.js';

const app = express();
app.disable('x-powered-by');
// Only the deployment operator can establish which immediate proxies are trusted.
if (process.env.TRUSTED_PROXY_CIDRS) {
  app.set(
    'trust proxy',
    process.env.TRUSTED_PROXY_CIDRS.split(',').map((cidr) => cidr.trim()),
  );
}
app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      // Requests without an Origin header (for example local health checks) are not browser CORS requests.
      if (!origin || config.allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error('Origin is not allowed by CORS.'));
    },
  }),
);
app.use(express.json({ limit: '100kb' }));
app.use('/api/health', healthRouter);
app.use('/api/v1/auth', auth);
app.use('/api/v1/ingest', ingest);
attachConnectors(sources);
workspaces.use('/:wid/sources', sources);
workspaces.use('/:wid', analytics);
workspaces.use('/:wid', inbox);
workspaces.use('/:wid', investigations);
workspaces.post(
  '/:wid/synthetic',
  writable,
  route(async (req, res) => res.json(await seedScenario(req.workspace, req.body.scenario))),
);
app.use('/api/v1/workspaces', workspaces);
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
