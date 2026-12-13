-- 005_budgets: планы по доходам и расходам.
--
-- Длина периода и срок действия задаются отдельно (ТЗ 19:54): бюджет
-- «месяц, 100 000» со сроком действия год означает по сто тысяч в каждом
-- месяце года. Поэтому period_kind и пара valid_from/valid_to — разные
-- колонки, а не одна.

CREATE TYPE period_kind AS ENUM ('week', 'month', 'quarter', 'year');

CREATE TABLE budgets (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind        flow_kind   NOT NULL,
  -- Пусто означает бюджет в целом, без разбивки по категориям (ТЗ 18:41).
  -- Удаление категории с бюджетом обнуляет ссылку, а не удаляет план:
  -- терять установленную сумму из-за правки классификатора нельзя.
  category_id uuid        REFERENCES categories (id) ON DELETE SET NULL,
  period_kind period_kind NOT NULL,
  amount      numeric(14, 2) NOT NULL CHECK (amount > 0),
  valid_from  date        NOT NULL,
  valid_to    date        NOT NULL,
  comment     text        NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT budgets_validity_ordered CHECK (valid_to >= valid_from)
);

CREATE INDEX budgets_user_idx ON budgets (user_id, kind);
CREATE INDEX budgets_validity_idx ON budgets (user_id, valid_from, valid_to);

CREATE TRIGGER budgets_updated_at BEFORE UPDATE ON budgets
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
