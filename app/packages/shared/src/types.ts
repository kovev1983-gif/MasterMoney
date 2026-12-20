/** Общие типы. Живут здесь, чтобы сервер и браузер понимали одно и то же. */

export type UserRole = 'admin' | 'user';

/** Пол владельца. Ассистент зовётся зеркально: мужчине — «Жена», женщине — «Муж». */
export type Gender = 'male' | 'female';

export interface UserSettings {
  colorTheme?: import('./appearance.js').ColorTheme;
  colorMode?: import('./appearance.js').ColorMode;
  language?: 'ru' | 'en';
  expenseCategoryIconsOnly?: boolean;
  hiddenMobileTabs?: string[];
  backgroundColor?: string | null;
  backgroundPattern?: string;
  backgroundPhotoId?: string | null;
  /** Сторона панели навигации, на будущее. */
  navSide?: 'left' | 'right';
  /** Звуки проведения операций. */
  sounds?: boolean;
  /** Имя ассистента, если владелец переименовал его. */
  assistantName?: string;
}

export interface User {
  id: string;
  login: string;
  name: string;
  email: string | null;
  gender: Gender | null;
  /** Фотография владельца и фотография ассистента (ТЗ 35:43, 36:28). */
  photoId: string | null;
  assistantPhotoId: string | null;
  role: UserRole;
  isActive: boolean;
  mustChangePassword: boolean;
  settings: UserSettings;
  createdAt: string;
}

export interface AuthPayload {
  sub: string;
  login: string;
  role: UserRole;
}

export interface LoginResponse {
  user: User;
  accessToken: string;
  /** Секунды до истечения access-токена: клиент планирует по нему refresh. */
  expiresIn: number;
  /** Только для мобильной сборки, в вебе токен уходит httpOnly-кукой. */
  refreshToken?: string;
  /** Только в памяти открытого приложения, для продления разблокированной сессии. */
  pinProof?: string;
  /** Локальный режим без учётных записей не поддерживает PIN-код. */
  passwordless?: boolean;
}

export interface HealthResponse {
  ok: boolean;
  version: string;
  db: 'up' | 'down';
  uptimeSec: number;
}

/** Регистрация личных аккаунтов доступна при включённом входе по паролю. */
export interface RegistrationState {
  open: boolean;
}

const ROLE_ORDER: Record<UserRole, number> = { user: 1, admin: 2 };

export function roleAtLeast(role: UserRole, min: UserRole): boolean {
  return ROLE_ORDER[role] >= ROLE_ORDER[min];
}

// --- Классификатор ---

/** Вид операции и категории. Расход или доход, третьего нет. */
export type FlowKind = 'expense' | 'income';

/** Важность категории из ТЗ: три степени. */
export type Importance = 'high' | 'normal' | 'low';

/** Длина периода бюджета. */
export type PeriodKind = 'week' | 'month' | 'quarter' | 'year';
export type BudgetPeriodKind = PeriodKind | 'custom';

/** Состояние операции. Черновик в бюджет не идёт. */
export type OperationStatus = 'draft' | 'posted';

/** Префикс короткого кода категории: EXP-01 и INC-01. */
export const CODE_PREFIX: Record<FlowKind, string> = {
  expense: 'EXP',
  income: 'INC',
};

export function formatCategoryCode(kind: FlowKind, number: number): string {
  return `${CODE_PREFIX[kind]}-${String(number).padStart(2, '0')}`;
}

/** Тело ответа при ошибке. Один формат на все ручки. */
export interface ApiError {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
