import type { Gender, User, UserRole, UserSettings } from '@msave/shared';

/** Строка таблицы users, как её отдаёт pg. */
export interface UserRow {
  id: string;
  login: string;
  email: string | null;
  name: string;
  gender: Gender | null;
  photo_id: string | null;
  assistant_photo_id: string | null;
  role: UserRole;
  is_active: boolean;
  must_change_password: boolean;
  settings: UserSettings | null;
  created_at: Date;
  password_hash?: string;
}

/** snake_case из базы → camelCase API. Хеш пароля наружу не попадает никогда. */
export function toUser(row: UserRow): User {
  return {
    id: row.id,
    login: row.login,
    email: row.email,
    name: row.name,
    gender: row.gender,
    photoId: row.photo_id,
    assistantPhotoId: row.assistant_photo_id,
    role: row.role,
    isActive: row.is_active,
    mustChangePassword: row.must_change_password,
    settings: row.settings ?? {},
    createdAt: row.created_at.toISOString(),
  };
}

/** Колонки users для SELECT без password_hash. */
export const USER_COLUMNS =
  'id, login, email, name, gender, photo_id, assistant_photo_id, role, is_active, must_change_password, settings, created_at';
