-- 001_core: владелец копии программы, сессии, заготовка под сброс пароля.
--
-- Регистрация в «Money-Save» открыта, пока в таблице users нет ни одной
-- строки. Первый зарегистрировавшийся становится хозяином, дальше форма
-- регистрации исчезает. Отдельного флага «регистрация закрыта» нет
-- намеренно: состояние выводится из самой таблицы и не может разъехаться
-- с действительностью.
--
-- Колонка email заполняется сразу, хотя писем программа пока не шлёт.
-- Спросить почту при регистрации дёшево, а добраться до людей, которые
-- зарегистрировались до появления рассылки, потом уже нельзя.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE user_role AS ENUM ('admin', 'user');
CREATE TYPE gender AS ENUM ('male', 'female');

CREATE TABLE users (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  login                text        NOT NULL,
  email                text,
  name                 text        NOT NULL,
  -- Пол владельца. Ассистент зовётся зеркально: мужчине «Жена», женщине «Муж».
  gender               gender,
  password_hash        text        NOT NULL,
  role                 user_role   NOT NULL DEFAULT 'user',
  is_active            boolean     NOT NULL DEFAULT true,
  -- Пароль назначил администратор: при следующем входе просим сменить
  must_change_password boolean     NOT NULL DEFAULT false,
  -- Настройки экранов держим на сервере, а не в браузере: человек открывает
  -- программу и с компьютера, и с телефона и должен увидеть одно и то же
  settings             jsonb       NOT NULL DEFAULT '{}'::jsonb,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

-- Логин и почта уникальны без учёта регистра.
CREATE UNIQUE INDEX users_login_key ON users (lower(login));
CREATE UNIQUE INDEX users_email_key ON users (lower(email)) WHERE email IS NOT NULL;

-- Refresh-токены: в базе только sha256-хеш, ротация при каждом обновлении.
CREATE TABLE refresh_tokens (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash text        NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX refresh_tokens_user_idx ON refresh_tokens (user_id) WHERE revoked_at IS NULL;

-- Заготовка под сброс пароля письмом. Таблица заводится сейчас, отправка
-- включается отдельным шагом на этапе приёмки: здесь тоже хранится только
-- хеш, сама ссылка живёт час и гасится после первого применения.
CREATE TABLE password_resets (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash text        NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX password_resets_user_idx ON password_resets (user_id) WHERE used_at IS NULL;

-- Автообновление updated_at
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER users_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
