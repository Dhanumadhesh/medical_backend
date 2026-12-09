import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { env } from './config/env.js';
import { apiRoutes } from './routes/index.js';
import { errorHandler, unknownRoute } from './middleware/error.js';

export function createApp() {
  const app = express();
    app.set('trust proxy', 1);
  app.use(helmet());
  // Browsers from other origins get no CORS headers. Non-browser clients are unaffected.
  app.use(cors({ origin: env.corsOrigins, allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'] }));
  app.use(express.json({ limit: '100kb' }));
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', apiRoutes);
  app.use(unknownRoute);
  app.use(errorHandler);
  return app;
}
