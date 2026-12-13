import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import type { HealthResponse } from '@msave/shared';
import { env } from './config/env.js';
import { checkDb } from './db/pool.js';
import { authRouter } from './modules/auth/routes.js';
import { meRouter } from './modules/me/routes.js';
import { classifierRouter } from './modules/classifier/routes.js';
import { operationsRouter } from './modules/operations/routes.js';
import { budgetsRouter } from './modules/budgets/routes.js';
import { boardRouter } from './modules/board/routes.js';
import { reportRouter } from './modules/report/routes.js';
import { photosRouter } from './modules/photos/routes.js';
import { aiRouter } from './modules/ai/routes.js';
import { newsRouter } from './modules/news/routes.js';
import { ah } from './middleware/asyncHandler.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';

export const APP_VERSION = '0.1.0';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  /*
   * credentials: true обязателен — в вебе refresh ходит httpOnly-кукой.
   * Заголовок X-Client оставлен на будущую сборку под телефон, разрешаем
   * его явно: иначе браузер отсечёт запрос ещё до сервера.
   */
  app.use(
    cors({
      origin: env.CLIENT_ORIGIN,
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Client'],
    }),
  );
  // 2 МБ: фотографии людей и ассистента приходят сюда же в base64.
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  if (!env.isTest) {
    app.use((req, res, next) => {
      const started = Date.now();
      res.on('finish', () => {
        console.log(
          `${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - started}ms)`,
        );
      });
      next();
    });
  }

  app.get(
    '/api/health',
    ah(async (_req, res) => {
      const dbUp = await checkDb();
      const body: HealthResponse = {
        ok: dbUp,
        version: APP_VERSION,
        db: dbUp ? 'up' : 'down',
        uptimeSec: Math.round(process.uptime()),
      };
      res.status(dbUp ? 200 : 503).json(body);
    }),
  );

  app.use('/api/auth', authRouter);
  app.use('/api/me', meRouter);
  app.use('/api/classifier', classifierRouter);
  app.use('/api/operations', operationsRouter);
  app.use('/api/budgets', budgetsRouter);
  app.use('/api/board', boardRouter);
  app.use('/api/report', reportRouter);
  app.use('/api/photos', photosRouter);
  app.use('/api/ai', aiRouter);
  app.use('/api/news', newsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
