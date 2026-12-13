import type { Request, Response } from 'express';
import { REFRESH_COOKIE, refreshCookieOptions } from './tokens.js';

/**
 * Два транспорта refresh-токена.
 *
 * В браузере он живёт httpOnly-кукой: её не достанет XSS, и это лучший из
 * доступных вариантов. Заголовок `X-Client: app` оставлен на будущее: если
 * появится сборка под телефон, страница внутри неё откроется с другого
 * адреса, для браузера это будет чужой сайт, и куку он резать начнёт молча.
 * Тогда токен вернётся телом ответа, а срок жизни, ротация и отзыв останутся
 * общими — таблица refresh_tokens про транспорт ничего не знает.
 */
export type ClientKind = 'web' | 'app';

export function clientKind(req: Request): ClientKind {
  return req.header('X-Client') === 'app' ? 'app' : 'web';
}

/** Откуда брать входящий refresh-токен: из куки или из тела запроса. */
export function readRefreshToken(req: Request): string | undefined {
  if (clientKind(req) === 'app') {
    const body = req.body as { refreshToken?: unknown } | undefined;
    return typeof body?.refreshToken === 'string' ? body.refreshToken : undefined;
  }
  return req.cookies?.[REFRESH_COOKIE] as string | undefined;
}

/**
 * Куда класть выданный токен. Возвращает то, что нужно подмешать в тело
 * ответа: для веба — ничего, кука уже поставлена.
 */
export function sendRefreshToken(
  req: Request,
  res: Response,
  token: string,
  mobile = false,
): { refreshToken?: string } {
  if (clientKind(req) === 'app') return { refreshToken: token };
  res.cookie(REFRESH_COOKIE, token, refreshCookieOptions(mobile));
  return {};
}

export function clearRefreshToken(req: Request, res: Response): void {
  if (clientKind(req) === 'app') return;
  res.clearCookie(REFRESH_COOKIE, { ...refreshCookieOptions(), maxAge: undefined });
}
