import app from './app.js';
import { config } from './config/env.js';
import { closeDatabasePool } from './db/pool.js';

const server = app.listen(config.port, config.host, () => {
  console.log(`InsightTrace API listening on port ${config.port}`);
});

let isShuttingDown = false;

function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`Received ${signal}; shutting down gracefully.`);

  server.close(async (serverError) => {
    let poolError;
    try {
      await closeDatabasePool();
    } catch {
      poolError = true;
      console.error('Database pool shutdown failed.');
    }

    if (serverError || poolError) process.exitCode = 1;
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
