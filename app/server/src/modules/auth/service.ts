import type pg from 'pg';
import type { User } from '@msave/shared';
import { query, queryOne, withTransaction } from '../../db/pool.js';
import { toUser, USER_COLUMNS, type UserRow } from '../../lib/rows.js';
import { AppError, conflict, forbidden, unauthorized } from '../../lib/errors.js';
import { hashPassword, verifyPassword } from './password.js';
import { generateRefreshToken, hashRefreshToken, mobileRefreshToken, pinProof, refreshExpiryDate, validPinProof } from './tokens.js';

export interface IssuedSession {
  user: User;
  refreshToken: string;
  pinProof?: string;
}

// Блокировка первого запуска локального режима без пароля.
const REGISTRATION_LOCK = 774_311;

export async function registerUser(input: {
  language?: 'ru' | 'en';
  login: string;
  email: string;
  name: string;
  password: string;
  userAgent?: string;
  mobile?: boolean;
}): Promise<IssuedSession> {
  const passwordHash = await hashPassword(input.password);

  return withTransaction(async (client) => {
    const created = await client.query<UserRow>(
      `INSERT INTO users (login, email, name, password_hash, role, settings)
       VALUES ($1, $2, $3, $4, 'user', $5::jsonb)
       ON CONFLICT DO NOTHING
       RETURNING ${USER_COLUMNS}`,
      [input.login, input.email, input.name, passwordHash, JSON.stringify({language:input.language ?? 'ru'})],
    );
    const row = created.rows[0];
    if (!row) throw conflict('Логин или почта уже используются');

    await seedIncomeSources(client, row.id, input.language);

    const next = generateRefreshToken();
    await client.query(
      `INSERT INTO refresh_tokens (user_id, token_hash, expires_at, user_agent)
       VALUES ($1, $2, $3, $4)`,
      [row.id, next.hash, refreshExpiryDate(input.mobile), input.userAgent?.slice(0, 255) ?? null],
    );

    return { user: toUser(row), refreshToken: next.token };
  });
}

/**
 * Шесть источников дохода из ТЗ (04:49): три работы, бизнес, инвестиции,
 * подарок. Заводятся сразу при регистрации, дальше владелец правит список
 * сам. Категории задаёт владелец. Его собственную карточку создаёт база.
 */
const STARTING_SOURCES = ['Работа 1', 'Работа 2', 'Работа 3', 'Бизнес', 'Инвестиции', 'Подарок'];

async function seedIncomeSources(client: pg.PoolClient, userId: string, language = 'ru'): Promise<void> {
  const sources = language === 'en' ? ['Job 1','Job 2','Job 3','Business','Investments','Gift'] : STARTING_SOURCES;
  for (let i = 0; i < sources.length; i += 1) {
    await client.query('INSERT INTO income_sources (user_id, name, sort) VALUES ($1, $2, $3)', [
      userId,
      sources[i],
      (i + 1) * 10,
    ]);
  }
}

const OWNER_COLUMNS_ORDERED = `SELECT ${USER_COLUMNS} FROM users WHERE is_active ORDER BY created_at LIMIT 1`;

/**
 * Владелец копии для режима без пароля (PASSWORD_LOGIN=off).
 *
 * Берётся самая ранняя учётная запись: это тот, кто зарегистрировался первым,
 * и все его данные остаются при нём. Если учёток нет вовсе, владелец заводится
 * здесь же, под той же блокировкой, что и обычная регистрация, и с теми же
 * шестью источниками дохода.
 *
 * Пароль у заведённого так владельца случайный и никому не известен. Когда
 * вход вернут, его назначат заново, как любой забытый пароль.
 */
export async function passwordlessOwner(): Promise<User> {
  const existing = await queryOne<UserRow>(OWNER_COLUMNS_ORDERED);
  if (existing) return toUser(existing);

  const passwordHash = await hashPassword(generateRefreshToken().token);

  return withTransaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock($1)', [REGISTRATION_LOCK]);

    // Второй запрос уже под блокировкой: пока ждали, владельца мог завести
    // соседний запрос, и второй владелец здесь не нужен.
    const again = await client.query<UserRow>(OWNER_COLUMNS_ORDERED);
    if (again.rows[0]) return toUser(again.rows[0]);

    const created = await client.query<UserRow>(
      `INSERT INTO users (login, name, password_hash, role)
       VALUES ('owner', 'Владелец', $1, 'admin')
       RETURNING ${USER_COLUMNS}`,
      [passwordHash],
    );
    const row = created.rows[0]!;
    await seedIncomeSources(client, row.id);
    return toUser(row);
  });
}

/** Проверка логина и пароля, выдача refresh-токена. */
export async function login(
  loginName: string,
  password: string,
  userAgent?: string,
  mobile = false,
): Promise<IssuedSession> {
  const row = await queryOne<UserRow & { password_hash: string }>(
    `SELECT ${USER_COLUMNS}, password_hash FROM users WHERE lower(login) = lower($1)`,
    [loginName],
  );

  // Одна и та же ошибка для неизвестного логина и неверного пароля —
  // чтобы перебором нельзя было узнать существующие логины.
  const invalid = unauthorized('Неверный логин или пароль');

  if (!row) {
    // Холостая проверка выравнивает время ответа с реальным сравнением bcrypt.
    await verifyPassword(password, '$2a$12$0000000000000000000000000000000000000000000000000000');
    throw invalid;
  }
  if (!(await verifyPassword(password, row.password_hash))) throw invalid;
  if (!row.is_active) throw unauthorized('Учётная запись отключена');

  const refreshToken = await issueRefreshToken(row.id, userAgent, mobile);
  return { user: toUser(row), refreshToken };
}

async function issueRefreshToken(userId: string, userAgent: string | undefined, mobile: boolean): Promise<string> {
  const { token, hash } = generateRefreshToken();
  await query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at, user_agent)
     VALUES ($1, $2, $3, $4)`,
    [userId, hash, refreshExpiryDate(mobile), userAgent?.slice(0, 255) ?? null],
  );
  return token;
}

interface RefreshOptions {
  mobile?: boolean;
  requestId?: string;
  pin?: string;
  pinProof?: string;
  change?: { userId: string; nextPin: string | null };
}

interface SessionRow {
  id: string;
  user_id: string;
  pin_hash: string | null;
  pin_failures: number;
}

async function checkDevicePin(client: pg.PoolClient, row: SessionRow, options: RefreshOptions) {
  if (!row.pin_hash) return;
  // Для отключения кода нужно заново его ввести, даже в открытом приложении.
  if (!options.change && validPinProof(row.pin_hash, options.pinProof)) return;
  if (!options.pin) return new AppError(423, 'pin_required', 'Введите PIN-код');
  if (await verifyPassword(options.pin, row.pin_hash)) return;

  const remaining = 5 - row.pin_failures - 1;
  await client.query(
    `UPDATE refresh_tokens SET pin_failures = pin_failures + 1,
       revoked_at = CASE WHEN $2 THEN now() ELSE revoked_at END WHERE id = $1`,
    [row.id, remaining <= 0],
  );
  if (remaining <= 0) return unauthorized('PIN-код введён неверно 5 раз. Войдите по паролю.');
  return new AppError(423, 'wrong_pin', 'Неверный PIN-код. Осталось попыток — ' + remaining);
}

export async function refresh(token: string, userAgent?: string, options: RefreshOptions = {}): Promise<IssuedSession> {
  const retryable = options.mobile && options.requestId && !options.change
    ? mobileRefreshToken(token, options.requestId) : null;
  const result = await withTransaction(async (client) => {
    const found = await client.query<SessionRow>(
      `SELECT id, user_id, pin_hash, pin_failures FROM refresh_tokens
       WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()
       FOR UPDATE`,
      [hashRefreshToken(token)],
    );

    let tokenRow = found.rows[0];
    const retry = !tokenRow && retryable;
    if (retry) {
      const issued = await client.query<SessionRow>(
        `SELECT id, user_id, pin_hash, pin_failures FROM refresh_tokens
          WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()
            AND created_at >= now() - interval '5 minutes' FOR UPDATE`,
        [retry.hash],
      );
      tokenRow = issued.rows[0];
    }
    if (!tokenRow) throw unauthorized('Сессия истекла, войдите заново');
    if (options.change && options.change.userId !== tokenRow.user_id) throw forbidden();
    const denied = await checkDevicePin(client, tokenRow, options);
    if (denied) return denied;

    const users = await client.query<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [
      tokenRow.user_id,
    ]);
    const userRow = users.rows[0];
    if (!userRow || !userRow.is_active) throw unauthorized('Учётная запись отключена');

    let pinHash = tokenRow.pin_hash;
    if (retry) {
      return { user: toUser(userRow), refreshToken: retry.token, pinProof: pinHash ? pinProof(pinHash) : undefined };
    }
    if (options.change) {
      pinHash = options.change.nextPin ? await hashPassword(options.change.nextPin) : null;
    }
    await client.query('UPDATE refresh_tokens SET revoked_at = now(), pin_hash = NULL WHERE id = $1', [tokenRow.id]);

    const next = retryable ?? generateRefreshToken();
    await client.query(
      `INSERT INTO refresh_tokens (user_id, token_hash, expires_at, user_agent, pin_hash, pin_failures)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [userRow.id, next.hash, refreshExpiryDate(options.mobile), userAgent?.slice(0, 255) ?? null, pinHash,
        !options.change && tokenRow.pin_hash && validPinProof(tokenRow.pin_hash, options.pinProof) ? tokenRow.pin_failures : 0],
    );

    return { user: toUser(userRow), refreshToken: next.token, pinProof: pinHash ? pinProof(pinHash) : undefined };
  });
  // Счётчик неудачных попыток должен зафиксироваться до отправки ошибки клиенту.
  if (result instanceof AppError) throw result;
  return result;
}

export async function logout(token: string | undefined): Promise<void> {
  if (!token) return;
  await query(
    'UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL',
    [hashRefreshToken(token)],
  );
}

/** Отзыв всех сессий — при смене пароля или отключении учётки. */
export async function revokeAllSessions(userId: string): Promise<void> {
  await query(
    'UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
    [userId],
  );
}

export async function findUserById(id: string): Promise<User | null> {
  const row = await queryOne<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [id]);
  return row ? toUser(row) : null;
}
