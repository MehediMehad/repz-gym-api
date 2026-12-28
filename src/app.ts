import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { Application } from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env';
import { errorHandler } from './middlewares/errorHandler';
import { notFoundHandler } from './middlewares/notFound';
import { apiRateLimiter } from './middlewares/rateLimiter';
import { requestLogger } from './middlewares/requestLogger';
import { apiRoutes } from './routes';
import { AppError } from './utils/AppError';

export function createApp(): Application {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow non-browser requests (health probes, curl, server-to-server webhooks)
        if (!origin) {
          callback(null, true);
          return;
        }
        if (env.allowedOrigins.includes(origin) || env.allowedOrigins.includes('*')) {
          callback(null, true);
          return;
        }
        callback(AppError.forbidden(`Origin ${origin} is not allowed by CORS`));
      },
      credentials: true,
    })
  );

  app.use(compression());
  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));
  app.use(requestLogger);

  if (env.isDevelopment) {
    app.use(morgan('dev'));
  }

  app.get('/', (_req, res) => {
    res.json({
      success: true,
      message: 'Repz Gym Backend API',
      health: '/api/health',
      databaseHealth: '/api/health/db',
    });
  });

  app.use('/api', apiRateLimiter, apiRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
