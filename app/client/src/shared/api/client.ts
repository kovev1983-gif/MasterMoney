import { tr, systemText, language } from '../i18n/index.ts';
import type { ApiError, LoginResponse, RegistrationState, User } from '@msave/shared';

/**
 * Access-токен живёт только в памяти вкладки: в localStorage его класть
 * нельзя — оттуда его достанет любой XSS. Долгоживущая часть сессии —
 * httpOnly-кука refresh, к которой у скриптов доступа нет.
 */
let accessToken: string | null = null;
let sessionUserId: string | undefined;
let pinProof: string | undefined;
let onSessionLost: ((locked: boolean) => void) | null = null;
let sessionVersion = 0;
const mobile = location.pathname.startsWith('/mobile') || /Android|iPhone|iPad/.test(navigator.userAgent);

export function setSession(session: LoginResponse | null): void {
  sessionVersion++;
  accessToken = session?.accessToken ?? null;
  sessionUserId = session?.user.id;
  pinProof = session?.pinProof;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function setSessionLostHandler(fn: ((locked: boolean) => void) | null): void {
  onSessionLost = fn;
}

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(systemText(message));
    this.name = 'ApiRequestError';
  }
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  /** Внутренний флаг: запрос уже повторялся после обновления сессии. */
  retried?: boolean;
  signal?: AbortSignal;
}

/**
 * Обновление сессии — ровно одно на всё приложение в каждый момент.
 *
 * Сервер меняет refresh-токен при каждом использовании, старый тут же
 * отзывается. Поэтому два одновременных обновления — это всегда одно
 * успешное и одно с отказом, а отказ на обновлении выбрасывает человека
 * на страницу входа. В разработке React вызывает эффекты дважды, так что
 * без общей очереди это ломалось бы прямо после входа.
 */
let refreshInFlight: Promise<LoginResponse> | null = null;

// Соседние вкладки используют одну и ту же cookie. Вторая отправит уже обновлённую.
async function withSessionLock<T>(request: () => Promise<T>): Promise<T> {
  if (!navigator.locks) return request();
  return await navigator.locks.request('money-save-session', request);
}

// Храним только идентификатор незавершённого запроса. Для повтора серверу
// также нужна исходная HttpOnly-cookie, а при включённой защите — PIN-код.
async function requestRefresh(pin?: string) {
  const key = 'msv.pendingRefresh';
  let requestId: string | undefined;
  if (mobile && crypto.randomUUID) {
    try {
      const saved = localStorage.getItem(key);
      requestId = saved && /^[a-f0-9-]{36}$/.test(saved) ? saved : crypto.randomUUID();
      localStorage.setItem(key, requestId);
    } catch { /* Хранилище может быть отключено в браузере. */ }
  }
  const data = await api<LoginResponse>('/api/auth/refresh', {
    method: 'POST', body: { mobile, requestId, pin, pinProof },
  });
  if (requestId) {
    try { localStorage.removeItem(key); } catch { /* Вход уже восстановлен. */ }
  }
  return data;
}

function refreshOnce(): Promise<LoginResponse> {
  if (refreshInFlight) return refreshInFlight;
  const version = sessionVersion;
  refreshInFlight = withSessionLock(async () => {
    const data = await requestRefresh();
    if (version !== sessionVersion) throw new ApiRequestError(409, 'changed_session', tr("Сессия изменилась"));
    if (sessionUserId && data.user.id !== sessionUserId) {
      throw new ApiRequestError(401, 'changed_user', tr("На этом устройстве сменился пользователь"));
    }
    setSession(data);
    return data;
  }).finally(() => { refreshInFlight = null; });
  return refreshInFlight;
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const sentToken = accessToken;
  const sentUserId = sessionUserId;
  const headers: Record<string, string> = { 'Accept-Language': language() };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    credentials: 'include',
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
  });

  if (res.status === 401 && sentToken && !options.retried && !path.startsWith('/api/auth/')) {
    try {
      if (sentToken === accessToken) await refreshOnce();
    } catch (error) {
      // Потеря сети и перезапуск сервера не означают, что пользователь вышел.
      if (error instanceof ApiRequestError && (error.status === 401 || error.status === 423) && sentToken === accessToken) {
        setSession(null);
        onSessionLost?.(error.status === 423);
      }
      throw error;
    }
    if (accessToken && sessionUserId === sentUserId) return api<T>(path, { ...options, retried: true });
  }

  if (res.status === 204) return undefined as T;

  const text = await res.text();
  const data: unknown = text ? JSON.parse(text) : null;

  if (!res.ok) {
    const err = (data as ApiError | null)?.error;
    throw new ApiRequestError(
      res.status,
      err?.code ?? 'unknown',
      err?.message ?? tr("Ошибка запроса ({0})", res.status),
      err?.details,
    );
  }

  return data as T;
}

export const authApi = {
  /** Доступна ли регистрация личных аккаунтов. */
  registrationState: () => api<RegistrationState>('/api/auth/registration'),

  register: (body: {
    login: string;
    email: string;
    name: string;
    password: string;
    passwordRepeat: string;
  }) => api<LoginResponse>('/api/auth/register', { method: 'POST', body: { ...body, mobile, language: language() } }),

  login: (login: string, password: string) =>
    api<LoginResponse>('/api/auth/login', { method: 'POST', body: { login, password, mobile } }),

  /**
   * Восстановление сессии на старте идёт через тот же общий запрос, что и
   * повтор после отказа. Своим запросом отсюда ходить нельзя: он отозвал бы
   * токен у соседнего обновления, идущего в этот же момент.
   */
  restore: refreshOnce,

  unlock: (pin: string) => withSessionLock(() => requestRefresh(pin)),

  changePin: async (nextPin: string | null, currentPin?: string) => {
    // В настройках можно оказаться и после истечения короткого access-токена.
    await refreshOnce();
    return withSessionLock(() =>
      api<LoginResponse>('/api/auth/pin', { method: 'POST', body: { currentPin, nextPin } }));
  },

  logout: () => withSessionLock(() => api<void>('/api/auth/logout', { method: 'POST', body: {} })),
};

export const meApi = {
  get: () =>
    api<{
      user: User;
      ai: { configured: boolean; model: string };
      auth: { passwordLogin: boolean };
    }>('/api/me'),

  patch: (body: Record<string, unknown>) => api<{ user: User }>('/api/me', { method: 'PATCH', body }),

  changePassword: (current: string, next: string, repeat: string) =>
    api<void>('/api/me/password', { method: 'POST', body: { current, next, repeat } }),
};
