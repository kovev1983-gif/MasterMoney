-- 007_news: новости по доходам и расходам за период.
--
-- Раздел взят из «Мастер-графика» (ТЗ 46:59). Схема упрощена: там новость
-- умеет ссылаться на задачу графика и на проект, здесь ссылаться не на что —
-- новость привязана к отрезку дат и к виду операций.

CREATE TYPE news_kind AS ENUM ('summary', 'warning', 'achievement', 'note');

CREATE TABLE news (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind         news_kind   NOT NULL DEFAULT 'note',
  title        text        NOT NULL,
  body         text        NOT NULL DEFAULT '',
  -- Отрезок, о котором новость. Нужен, чтобы сводку можно было пересобрать
  -- и чтобы две сводки за один период не плодились.
  period_from  date,
  period_to    date,
  -- Снимок цифр на момент публикации. Факты потом изменятся задним числом,
  -- а новость должна остаться такой, какой её прочитали.
  figures      jsonb,
  -- Собрана программой или написана человеком
  generated    boolean     NOT NULL DEFAULT false,
  published_at timestamptz NOT NULL DEFAULT now(),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX news_user_idx ON news (user_id, published_at DESC);

CREATE TRIGGER news_updated_at BEFORE UPDATE ON news
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
