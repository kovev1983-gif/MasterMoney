import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { LoginResponse, RegistrationState } from '@msave/shared';
import { ah } from '../../middleware/asyncHandler.js';
import { requireAuth } from '../../middleware/auth.js';
import { forbidden, unauthorized } from '../../lib/errors.js';
import { env } from '../../config/env.js';
import * as service from './service.js';
import { accessTokenTtlSec, signAccessToken } from './tokens.js';
import { clearRefreshToken, readRefreshToken, sendRefreshToken } from './transport.js';

const loginSchema = z.object({
  login: z.string().trim().min(1, 'Укажите логин'),
  password: z.string().min(1, 'Укажите пароль'),
  mobile: z.boolean().optional(),
});

const pinCode = z.string().regex(/^\d{4}$/, 'Введите четыре цифры');
const refreshSchema = z.object({
  mobile: z.boolean().optional(),
  requestId: z.string().uuid().optional(),
  pin: pinCode.optional(),
  pinProof: z.string().max(64).optional(),
});
const changePinSchema = z.object({ currentPin: pinCode.optional(), nextPin: pinCode.nullable() });

function sessionBody(req: Request, res: Response, session: service.IssuedSession, mobile = false): LoginResponse {
  res.set('Cache-Control', 'no-store');
  return {
    user: session.user,
    accessToken: signAccessToken(session.user),
    expiresIn: accessTokenTtlSec(),
    pinProof: session.pinProof,
    ...sendRefreshToken(req, res, session.refreshToken, mobile),
  };
}

const registerSchema = z
  .object({
    login: z.string().trim().min(3, 'Логин не короче трёх символов').max(64),
    email: z.string().trim().email('Проверьте адрес почты'),
    name: z.string().trim().min(1, 'Укажите, как к вам обращаться').max(120),
    password: z.string().min(8, 'Пароль не короче восьми символов').max(200),
    passwordRepeat: z.string(),
    language: z.enum(['ru', 'en']).optional(),
    mobile: z.boolean().optional(),
  })
  .refine((v) => v.password === v.passwordRepeat, {
    path: ['passwordRepeat'],
    message: 'Пароли не совпадают',
  });

export const authRouter = Router();

authRouter.get('/registration', (_req, res) => {
  const body: RegistrationState = { open: env.PASSWORD_LOGIN === 'on' };
  res.set('Cache-Control', 'no-store').json(body);
});

authRouter.post(
  '/register',
  ah(async (req, res) => {
    if (env.PASSWORD_LOGIN === 'off') throw forbidden('Регистрация доступна в режиме входа по паролю');
    const input = registerSchema.parse(req.body);
    const session = await service.registerUser({
      ...input,
      userAgent: req.headers['user-agent'],
    });

    res.status(201).json(sessionBody(req, res, session, input.mobile));
  }),
);

authRouter.post(
  '/login',
  ah(async (req, res) => {
    const { login, password, mobile } = loginSchema.parse(req.body);
    const session = await service.login(login, password, req.headers['user-agent'], mobile);
    res.json(sessionBody(req, res, session, mobile));
  }),
);

authRouter.post(
  '/refresh',
  ah(async (req, res) => {
    /*
     * Вход по паролю выключен (PASSWORD_LOGIN=off): сессия выдаётся владельцу
     * копии без куки и без пароля.
     *
     * Выключатель стоит именно здесь, а не в проверке каждого запроса. Клиент
     * и так ходит сюда при открытии страницы и после каждого истёкшего токена,
     * поэтому остальная программа работает без единой правки: запросы несут
     * настоящий токен, и проверка прав на сервере остаётся прежней. Вернуть
     * вход — значит поставить «on» и перезапустить сервер.
     *
     * В этом режиме владельцем становится любой, кто откроет адрес. Годится
     * только пока программа живёт на своей машине.
     */
    if (env.PASSWORD_LOGIN === 'off') {
      const user = await service.passwordlessOwner();
      const body: LoginResponse = {
        user,
        passwordless: true,
        accessToken: signAccessToken(user),
        expiresIn: accessTokenTtlSec(),
      };
      res.json(body);
      return;
    }

    const token = readRefreshToken(req);
    if (!token) throw unauthorized('Сессия не найдена');

    const input = refreshSchema.parse(req.body ?? {});
    const session = await service.refresh(token, req.headers['user-agent'], input);
    res.json(sessionBody(req, res, session, input.mobile));
  }),
);

authRouter.post(
  '/pin',
  requireAuth,
  ah(async (req, res) => {
    if (env.PASSWORD_LOGIN === 'off') throw forbidden('PIN-код доступен после входа в аккаунт');
    const token = readRefreshToken(req);
    if (!token) throw unauthorized('Войдите заново');
    const { currentPin, nextPin } = changePinSchema.parse(req.body);
    const session = await service.refresh(token, req.headers['user-agent'], {
      mobile: true,
      pin: currentPin,
      change: { userId: req.auth!.sub, nextPin },
    });
    res.json(sessionBody(req, res, session, true));
  }),
);

authRouter.post(
  '/logout',
  ah(async (req, res) => {
    await service.logout(readRefreshToken(req));
    clearRefreshToken(req, res);
    res.status(204).end();
  }),
);

authRouter.get(
  '/me',
  requireAuth,
  ah(async (req, res) => {
    const user = await service.findUserById(req.auth!.sub);
    // Учётку могли отключить уже после выдачи access-токена
    if (!user || !user.isActive) throw unauthorized('Учётная запись недоступна');
    res.json({ user });
  }),
);
