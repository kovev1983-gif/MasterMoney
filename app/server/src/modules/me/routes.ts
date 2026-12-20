import { Router } from 'express';
import { requireOwnedReference } from '../../lib/ownedReference.js';
import { z } from 'zod';
import { COLOR_THEME_IDS, COLOR_MODE_IDS } from '@msave/shared';
import { ah } from '../../middleware/asyncHandler.js';
import { requireAuth } from '../../middleware/auth.js';
import { badRequest, notFound, unauthorized } from '../../lib/errors.js';
import { queryOne } from '../../db/pool.js';
import { toUser, USER_COLUMNS, type UserRow } from '../../lib/rows.js';
import { hashPassword, verifyPassword } from '../auth/password.js';
import { revokeAllSessions } from '../auth/service.js';
import { env } from '../../config/env.js';

const profileSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  email: z.string().trim().email('Проверьте адрес почты').optional(),
  gender: z.enum(['male', 'female']).nullable().optional(),
  photoId: z.string().uuid().nullable().optional(),
  assistantPhotoId: z.string().uuid().nullable().optional(),
  settings: z.object({
    colorTheme: z.enum(COLOR_THEME_IDS).optional(),
    colorMode: z.enum(COLOR_MODE_IDS).optional(),
    language: z.enum(['ru','en']).optional(),
    expenseCategoryIconsOnly: z.boolean().optional(),
    hiddenMobileTabs: z.array(z.enum(['entry','expenses','dashboard','budgets','ask'])).max(5).optional(),
    backgroundColor: z.string().regex(/^#[0-9a-f]{6}$/i).nullable().optional(),
    backgroundPattern: z.enum(['plain','dots','dollars','rubles','coins','cards','chart','mix']).optional(),
    backgroundPhotoId: z.string().uuid().nullable().optional(),
  }).passthrough().optional(),
});

const passwordSchema = z
  .object({
    current: z.string().min(1, 'Укажите текущий пароль'),
    next: z.string().min(8, 'Пароль не короче восьми символов').max(200),
    repeat: z.string(),
  })
  .refine((v) => v.next === v.repeat, {
    path: ['repeat'],
    message: 'Пароли не совпадают',
  });

export const meRouter = Router();

meRouter.use(requireAuth);

meRouter.get(
  '/',
  ah(async (req, res) => {
    const row = await queryOne<UserRow & { ai_model: string | null }>(`SELECT ${USER_COLUMNS}, ai_model FROM users WHERE id = $1`, [
      req.auth!.sub,
    ]);
    if (!row) throw notFound('Учётная запись не найдена');
    res.json({
      user: toUser(row),
      // Наружу уходит только признак «ключ есть». Сам ключ клиенту
      // не отдаётся ни в каком виде.
      ai: { configured: env.DEEPSEEK_API_KEY.length > 0, model: row.ai_model ?? env.AI_MODEL },
      // Личный кабинет прячет смену пароля и выход, пока вход выключен:
      // выйти из программы без входа некуда, страница тут же откроется снова.
      auth: { passwordLogin: env.PASSWORD_LOGIN === 'on' },
    });
  }),
);

meRouter.patch(
  '/',
  ah(async (req, res) => {
    const patch = profileSchema.parse(req.body);
    await requireOwnedReference(req.auth!.sub, 'photos', patch.photoId);
    await requireOwnedReference(req.auth!.sub, 'photos', patch.assistantPhotoId);
    await requireOwnedReference(req.auth!.sub, 'photos', patch.settings?.backgroundPhotoId);

    const sets: string[] = [];
    const values: unknown[] = [];
    const push = (column: string, value: unknown) => {
      values.push(value);
      sets.push(`${column} = $${values.length}`);
    };

    if (patch.name !== undefined) push('name', patch.name);
    if (patch.email !== undefined) push('email', patch.email);
    if (patch.gender !== undefined) push('gender', patch.gender);
    if (patch.photoId !== undefined) push('photo_id', patch.photoId);
    if (patch.assistantPhotoId !== undefined) push('assistant_photo_id', patch.assistantPhotoId);
    if (patch.settings !== undefined) {
      values.push(JSON.stringify(patch.settings));
      sets.push(`settings = settings || $${values.length}::jsonb`);
    }

    if (!sets.length) throw badRequest('Нечего менять');

    values.push(req.auth!.sub);
    const row = await queryOne<UserRow>(
      `UPDATE users SET ${sets.join(', ')} WHERE id = $${values.length} RETURNING ${USER_COLUMNS}`,
      values,
    );
    if (!row) throw notFound('Учётная запись не найдена');
    res.json({ user: toUser(row) });
  }),
);

meRouter.post(
  '/password',
  ah(async (req, res) => {
    const { current, next } = passwordSchema.parse(req.body);

    const row = await queryOne<{ password_hash: string }>(
      'SELECT password_hash FROM users WHERE id = $1',
      [req.auth!.sub],
    );
    if (!row) throw notFound('Учётная запись не найдена');
    if (!(await verifyPassword(current, row.password_hash))) {
      throw unauthorized('Текущий пароль указан неверно');
    }

    await queryOne(
      'UPDATE users SET password_hash = $1, must_change_password = false WHERE id = $2',
      [await hashPassword(next), req.auth!.sub],
    );
    // Пароль сменили — все прежние сессии перестают действовать, включая
    // ту, из которой могли увести токен.
    await revokeAllSessions(req.auth!.sub);
    res.status(204).end();
  }),
);
