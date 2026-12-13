import type { NextFunction, Request, Response } from 'express';
import type { AuthPayload, UserRole } from '@msave/shared';
import { roleAtLeast } from '@msave/shared';
import { verifyAccessToken } from '../modules/auth/tokens.js';
import { forbidden, unauthorized } from '../lib/errors.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthPayload;
    }
  }
}

/** Разбирает `Authorization: Bearer …` и кладёт полезную нагрузку в req.auth. */
export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    next(unauthorized());
    return;
  }
  try {
    req.auth = verifyAccessToken(header.slice(7).trim());
    next();
  } catch (e) {
    const expired = e instanceof Error && e.name === 'TokenExpiredError';
    // Отдельный текст: клиент по нему понимает, что нужен refresh, а не вход заново.
    next(unauthorized(expired ? 'Срок действия токена истёк' : 'Недействительный токен'));
  }
}

/** Роль не ниже указанной по иерархии пользователь < администратор. */
export function requireMinRole(min: UserRole) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) return next(unauthorized());
    if (!roleAtLeast(req.auth.role, min)) return next(forbidden());
    next();
  };
}
