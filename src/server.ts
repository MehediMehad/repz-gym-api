import http from 'http';
import { createApp } from './app';
import { disconnectDatabase } from './config/database';
import { env } from './config/env';
import { logger } from './utils/logger';

const app = createApp();
const server = http.createServer(app);

let isShuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;

  logger.info(`Received ${signal}. Starting graceful shutdown...`);

  const forceExitTimer = setTimeout(() => {
    logger.error('Graceful shutdown timed out. Forcing exit.');
    process.exit(1);
  }, 10_000);

  forceExitTimer.unref();

  server.close(async (closeErr) => {
    if (closeErr) {
      logger.error('Error while closing HTTP server', { error: closeErr.message });
    }
    await disconnectDatabase();
    logger.info('Shutdown complete.');
    process.exit(closeErr ? 1 : 0);
  });
}

server.listen(env.PORT, '0.0.0.0', () => {
  logger.info('Repz Gym Backend started', {
    port: env.PORT,
    environment: env.NODE_ENV,
    allowedOrigins: env.allowedOrigins,
  });
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled Promise Rejection', {
    error: reason instanceof Error ? reason.message : String(reason),
  });
});

process.on('uncaughtException', (err) => {
  logger.error('Uncaught Exception', { error: err.message, stack: err.stack });
  void shutdown('uncaughtException');
});
