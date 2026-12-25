import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import type { KanakkuDatabase } from '../database/db.ts';
import { createAuthRouter } from './routes/authRoutes.ts';
import { createUserRouter } from './routes/userRoutes.ts';
import { createAnalystRouter } from './routes/analystRoutes.ts';
import { createAdminRouter } from './routes/adminRoutes.ts';

export function createKanakkuApp(
  db: KanakkuDatabase,
  options?: { disableRateLimit?: boolean }
): Express {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false,
    })
  );

  const allowedOrigins = new Set(
    [
      process.env.APP_URL?.trim(),
      process.env.CORS_ORIGIN?.trim(),
      'http://localhost:3000',
      'http://127.0.0.1:3000',
    ].filter((v): v is string => Boolean(v))
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (allowedOrigins.has(origin) || origin.endsWith('.run.app')) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));

  if (!options?.disableRateLimit) {
    const recoveryLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 10,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many password recovery requests. Please wait before trying again.' },
    });
    const authLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 120,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many authentication requests. Please wait a moment and try again.' },
    });
    const apiLimiter = rateLimit({
      windowMs: 60 * 1000,
      max: 300,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Rate limit reached. Please slow down requests.' },
    });
    app.use('/api/auth/forgot-password', recoveryLimiter);
    app.use('/api/auth', authLimiter);
    app.use('/api', apiLimiter);
  }

  app.get('/api/health', async (_req: Request, res: Response) => {
    const dbHealth = await db.healthCheck();
    res.status(dbHealth.ok ? 200 : 503).json({
      status: dbHealth.ok ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', createAuthRouter(db));
  app.use('/api/user', createUserRouter(db));
  app.use('/api/analyst', createAnalystRouter(db));
  app.use('/api/admin', createAdminRouter(db));

  // Unmatched API routes return clean JSON 404
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Safe global error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = (err as { status?: number })?.status ?? 500;
    const message = status >= 500 ? 'An unexpected server error occurred.' : (err as Error)?.message || 'Request failed.';
    res.status(status).json({ error: message });
  });

  return app;
}
