import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { ah } from '../../middleware/asyncHandler.js';
import { requireAuth } from '../../middleware/auth.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { queryOne } from '../../db/pool.js';

/**
 * Фотографии людей и владельца (ТЗ 09:33).
 *
 * Картинка приезжает в base64 внутри JSON, а не multipart: файл один, он
 * маленький, и ради него не стоит тащить разбор multipart и его особенности
 * с временными файлами.
 *
 * Ограничение в 400 КБ — не бережливость, а защита: без него в bytea уедет
 * снимок с телефона на восемь мегабайт, и дамп базы, которым программа
 * переезжает на другой сервер, распухнет от аватарок.
 */
const MAX_BYTES = 400 * 1024;
const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp']);

const uploadInput = z.object({
  /** data:image/png;base64,.... или голый base64 вместе с mime. */
  dataUrl: z.string().min(1, 'Файл не передан'),
});

export const photosRouter = Router();

photosRouter.post(
  '/',
  requireAuth,
  ah(async (req, res) => {
    const { dataUrl } = uploadInput.parse(req.body);

    const match = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl.trim());
    if (!match) throw badRequest('Ожидается строка вида data:image/png;base64,…');

    const mime = match[1]!;
    if (!ALLOWED.has(mime)) throw badRequest('Поддерживаются JPEG, PNG и WebP');

    const bytes = Buffer.from(match[2]!, 'base64');
    if (bytes.length === 0) throw badRequest('Пустой файл');
    if (bytes.length > MAX_BYTES) {
      throw badRequest(`Файл больше ${Math.round(MAX_BYTES / 1024)} КБ, уменьшите картинку`);
    }

    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');

    // Дедуп: одна и та же карточка, загруженная дважды, занимает место один раз
    const row = await queryOne<{ id: string }>(
      `INSERT INTO photos (user_id, sha256, mime, bytes) VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, sha256) DO UPDATE SET mime = EXCLUDED.mime
       RETURNING id`,
      [req.auth!.sub, sha256, mime, bytes],
    );

    res.status(201).json({ photoId: row!.id });
  }),
);

/**
 * Отдача картинки — только владельцу.
 *
 * Проверка обязательна, хотя из-за неё адрес нельзя подставить прямо в
 * `img src`: заголовок Authorization туда не поставить. Клиент забирает
 * картинку обычным запросом и показывает через blob, разбор — в
 * `client/src/shared/api/photos.ts`. Полагаться на неугадываемость
 * идентификатора здесь нельзя: на фотографиях жена и дети, и ссылка,
 * один раз попавшая в чужую историю браузера, открывала бы их кому угодно.
 */
photosRouter.get(
  '/:id',
  requireAuth,
  ah(async (req, res) => {
    const row = await queryOne<{ mime: string; bytes: Buffer }>(
      'SELECT mime, bytes FROM photos WHERE id = $1 AND user_id = $2',
      [req.params.id, req.auth!.sub],
    );
    // Чужая картинка отдаётся как «не найдено», а не как «нет доступа»:
    // иначе по коду ответа можно перебирать существующие идентификаторы.
    if (!row) throw notFound('Фотография не найдена');

    res.setHeader('Content-Type', row.mime);
    // Содержимое по этому адресу не меняется никогда: адрес зависит от
    // содержимого через дедуп по sha256.
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.send(row.bytes);
  }),
);
