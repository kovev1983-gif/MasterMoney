import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { AuthPayload, User } from '@msave/shared';
import { env } from '../../config/env.js';

export const REFRESH_COOKIE = 'msv_refresh';

export function signAccessToken(user: Pick<User, 'id' | 'login' | 'role'>): string {
  const payload: AuthPayload = { sub: user.id, login: user.login, role: user.role };
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.ACCESS_TOKEN_TTL as jwt.SignOptions['expiresIn'],
  });
}

export function verifyAccessToken(token: string): AuthPayload {
  return jwt.verify(token, env.JWT_SECRET) as AuthPayload;
}

/** Срок жизни access-токена в секундах — клиенту, чтобы планировать refresh. */
export function accessTokenTtlSec(): number {
  const m = /^(\d+)([smhd])?$/.exec(env.ACCESS_TOKEN_TTL.trim());
  if (!m) return 900;
  const n = Number(m[1]);
  switch (m[2]) {
    case 'd': return n * 86_400;
    case 'h': return n * 3_600;
    case 'm': return n * 60;
    default: return n;
  }
}

/** Случайный refresh-токен. В базу кладётся только его sha256-хеш. */
export function generateRefreshToken(): { token: string; hash: string } {
  const token = crypto.randomBytes(48).toString('base64url');
  return { token, hash: hashRefreshToken(token) };
}

// Если связь оборвалась после ротации, повтор того же запроса может получить
// ровно тот же результат. Для другого запроса старый токен уже недействителен.
export function mobileRefreshToken(previous: string, requestId: string) {
  const token = crypto.createHmac('sha384', env.JWT_SECRET)
    .update('mobile-refresh:' + requestId + ':' + previous).digest('base64url');
  return { token, hash: hashRefreshToken(token) };
}

export function hashRefreshToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// Случайная соль bcrypt уникальна для каждой установки PIN-кода.
export function pinProof(pinHash: string): string {
  return crypto.createHmac('sha256', env.JWT_SECRET).update('device-pin:' + pinHash).digest('hex');
}

export function validPinProof(pinHash: string, proof?: string): boolean {
  if (!proof || !/^[a-f0-9]{64}$/.test(proof)) return false;
  return crypto.timingSafeEqual(Buffer.from(proof), Buffer.from(pinProof(pinHash)));
}

function refreshLifetime(mobile: boolean) {
  return (mobile ? 365 : env.REFRESH_TOKEN_TTL_DAYS) * 86_400_000;
}

export function refreshExpiryDate(mobile = false): Date {
  return new Date(Date.now() + refreshLifetime(mobile));
}

export function refreshCookieOptions(mobile = false) {
  return {
    httpOnly: true,
    // В разработке клиент на :5175, сервер на :3002 — это один и тот же site
    // (localhost), поэтому 'lax' достаточно и HTTPS не требуется.
    sameSite: 'lax' as const,
    secure: env.isProd,
    path: '/api/auth',
    maxAge: refreshLifetime(mobile),
  };
}
