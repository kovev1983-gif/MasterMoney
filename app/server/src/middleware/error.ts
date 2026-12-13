import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../lib/errors.js';
import { env } from '../config/env.js';

export function notFoundHandler(req: Request, res: Response): void {
  res
    .status(404)
    .json({ error: { code: 'not_found', message: `Маршрут ${req.method} ${req.path} не найден` } });
}

export function errorHandler(err: unknown, _req: Request, res: Response, next: NextFunction): void {
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof AppError) {
    res
      .status(err.status)
      .json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'validation_error',
        message: 'Некорректные данные запроса',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
    });
    return;
  }

  if (typeof err === 'object' && err !== null &&
      (err as { constraint?: string }).constraint === 'budgets_validity_ordered') {
    res.status(400).json({ error: { code: 'bad_request', message: 'Конец периода должен быть не раньше начала' } });
    return;
  }

  // Нарушение уникального индекса
  if (typeof err === 'object' && err !== null && (err as { code?: string }).code === '23505') {
    res
      .status(409)
      .json({ error: { code: 'conflict', message: 'Запись с такими значениями уже существует' } });
    return;
  }

  console.error('Необработанная ошибка:', err);
  res.status(500).json({
    error: {
      code: 'internal_error',
      message: 'Внутренняя ошибка сервера',
      details: env.isProd ? undefined : String(err instanceof Error ? err.stack : err),
    },
  });
}
