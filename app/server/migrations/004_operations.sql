-- 004_operations: расходы и доходы.
--
-- Черновик и проведённая операция живут в одной таблице и различаются
-- состоянием. Разносить их по разным таблицам нельзя: по ТЗ (17:33) человек
-- переводит операцию из черновика в проведённые и обратно сколько угодно раз,
-- и перенос строки между таблицами каждый раз терял бы её историю.

CREATE TYPE operation_status AS ENUM ('draft', 'posted');

CREATE TABLE operations (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind        flow_kind   NOT NULL,
  -- Удаление категории с операциями запрещено на уровне базы: сначала
  -- перенос на другую категорию (ТЗ 06:43), потом удаление.
  category_id uuid        NOT NULL REFERENCES categories (id) ON DELETE RESTRICT,
  -- Деньги: numeric, а не double. Из pg приходит строкой и разбирается
  -- в целые копейки, дробные числа в расчёты не попадают ни на шаг.
  amount      numeric(14, 2) NOT NULL CHECK (amount > 0),
  -- Дата проведения. Тип date, а не timestamptz: у расхода нет часового
  -- пояса, есть день, в который его записали.
  op_date     date        NOT NULL,
  -- Источник заполняется у дохода, человек — у расхода. Оба необязательны.
  source_id   uuid        REFERENCES income_sources (id) ON DELETE SET NULL,
  person_id   uuid        REFERENCES persons (id) ON DELETE SET NULL,
  comment     text        NOT NULL DEFAULT '',
  status      operation_status NOT NULL DEFAULT 'draft',
  posted_at   timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  -- Источник у расхода и человек у дохода — бессмыслица, и база её не пускает
  CONSTRAINT operations_source_only_for_income CHECK (kind = 'income' OR source_id IS NULL),
  CONSTRAINT operations_person_only_for_expense CHECK (kind = 'expense' OR person_id IS NULL),
  -- Проведённая операция обязана знать, когда её провели
  CONSTRAINT operations_posted_has_time CHECK ((status = 'posted') = (posted_at IS NOT NULL))
);

-- Главный запрос программы: операции пользователя за отрезок дат.
CREATE INDEX operations_user_date_idx ON operations (user_id, op_date);
-- Счётчик непроведённых в шапке (ТЗ 16:54)
CREATE INDEX operations_drafts_idx ON operations (user_id) WHERE status = 'draft';
CREATE INDEX operations_category_idx ON operations (category_id);

CREATE TRIGGER operations_updated_at BEFORE UPDATE ON operations
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
