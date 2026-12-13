-- 002_classifiers: категории, справочники и фотографии.

CREATE TYPE flow_kind AS ENUM ('expense', 'income');
CREATE TYPE importance AS ENUM ('high', 'normal', 'low');

-- Фотографии людей и владельца. Хранятся в базе, а не файлами: копия
-- программы переезжает одним дампом, и отдельная папка с картинками
-- потерялась бы при переносе. Дедуп по sha256: одна и та же карточка,
-- загруженная дважды, занимает место один раз.
CREATE TABLE photos (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  sha256     text        NOT NULL,
  mime       text        NOT NULL,
  bytes      bytea       NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, sha256)
);

ALTER TABLE users
  ADD COLUMN photo_id           uuid REFERENCES photos (id) ON DELETE SET NULL,
  ADD COLUMN assistant_photo_id uuid REFERENCES photos (id) ON DELETE SET NULL;

-- Библиотека символов для категорий. Наполняется миграцией 003.
CREATE TABLE symbols (
  id       text PRIMARY KEY,
  glyph    text NOT NULL,
  title    text NOT NULL,
  keywords text NOT NULL DEFAULT '',
  sort     integer NOT NULL DEFAULT 0
);

-- Счётчик коротких кодов. Отдельная таблица, а не max(number)+1 по категориям:
-- удалённый код не должен переиспользоваться, иначе старая операция начнёт
-- указывать на чужую категорию (ТЗ 02:31).
CREATE TABLE category_counters (
  user_id uuid      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind    flow_kind NOT NULL,
  last    integer   NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, kind)
);

CREATE TABLE categories (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind        flow_kind   NOT NULL,
  -- Короткий код вида EXP-01 или INC-01, выдаётся счётчиком в транзакции
  code        text        NOT NULL,
  name        text        NOT NULL,
  color       text        NOT NULL DEFAULT '#2f80ed',
  importance  importance  NOT NULL DEFAULT 'normal',
  symbol_id   text        REFERENCES symbols (id) ON DELETE SET NULL,
  archived_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, code),
  CONSTRAINT categories_color_hex CHECK (color ~ '^#[0-9a-fA-F]{6}$')
);

CREATE INDEX categories_user_kind_idx ON categories (user_id, kind) WHERE archived_at IS NULL;

CREATE TRIGGER categories_updated_at BEFORE UPDATE ON categories
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Источники дохода: работа 1-3, бизнес, инвестиции, подарок (ТЗ 04:49).
-- Заводятся при регистрации владельца, дальше пополняются им самим.
CREATE TABLE income_sources (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name        text        NOT NULL,
  sort        integer     NOT NULL DEFAULT 0,
  archived_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX income_sources_user_idx ON income_sources (user_id) WHERE archived_at IS NULL;

-- Люди, на которых тратим (ТЗ 05:40). Начинается пустым, у человека
-- может быть фотография.
CREATE TABLE persons (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name        text        NOT NULL,
  photo_id    uuid        REFERENCES photos (id) ON DELETE SET NULL,
  sort        integer     NOT NULL DEFAULT 0,
  archived_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX persons_user_idx ON persons (user_id) WHERE archived_at IS NULL;
