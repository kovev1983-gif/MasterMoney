import { newsText } from '../shared/i18n/news.ts';
import { tr, periodLabel } from '../shared/i18n/index.ts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { NewsItem, PeriodKind } from '@msave/shared';
import { periodOf } from '@msave/shared';
import { newsApi, today as todayStr } from '../shared/api/money.ts';

/**
 * Новости (ТЗ 46:53). Раздел перенесён из «Мастер-графика»: лента карточек,
 * сверху кнопка публикации сводки за период, ниже записи от новых к старым.
 *
 * Сводка собирается программой и хранит цифры на момент публикации, поэтому
 * лента не переписывает сама себя, когда операции правят задним числом.
 */
const PERIODS: { value: PeriodKind; label: string }[] = [
  { value: 'week', get label() { return tr("неделю"); } },
  { value: 'month', get label() { return tr("месяц"); } },
  { value: 'quarter', get label() { return tr("квартал"); } },
  { value: 'year', get label() { return tr("год"); } },
];

const KIND_LABEL: Record<NewsItem['kind'], string> = {
  get summary() { return tr("Сводка"); },
  get warning() { return tr("Перерасход"); },
  get achievement() { return tr("В плане"); },
  get note() { return tr("Заметка"); },
};

export function NewsPage() {
  const today = useMemo(todayStr, []);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [period, setPeriod] = useState<PeriodKind>('month');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState({ title: '', body: '' });

  const load = useCallback(async () => {
    const data = await newsApi.list();
    setNews(data.news);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function publish() {
    setBusy(true);
    setError(null);
    try {
      await newsApi.summary({ today, anchor: today, period });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Не удалось собрать сводку"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="news">
      <div className="news__bar">
        <div className="segmented">
          {PERIODS.map((p) => (
            <button
              key={p.value}
              type="button"
              className={period === p.value ? 'segmented__on' : ''}
              onClick={() => setPeriod(p.value)}
            >
              {tr("За")} {p.label}
            </button>
          ))}
        </div>
        <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void publish()}>
          {tr("Опубликовать сводку")}
        </button>
        <button type="button" className="btn btn--ghost" onClick={() => setNoteOpen((v) => !v)}>
          {tr("Своя заметка")}
        </button>
        <span className="news__period">{periodLabel(periodOf(today, period))}</span>
      </div>

      {noteOpen && (
        <div className="news__note">
          <input
            placeholder={tr("Заголовок")}
            value={note.title}
            onChange={(e) => setNote({ ...note, title: e.target.value })}
          />
          <textarea
            rows={4}
            placeholder={tr("Текст")}
            value={note.body}
            onChange={(e) => setNote({ ...note, body: e.target.value })}
          />
          <button
            type="button"
            className="btn btn--primary"
            disabled={!note.title.trim()}
            onClick={async () => {
              await newsApi.create({ title: note.title.trim(), body: note.body });
              setNote({ title: '', body: '' });
              setNoteOpen(false);
              await load();
            }}
          >
            {tr("Опубликовать")}
          </button>
        </div>
      )}

      {error && <p className="error">{error}</p>}

      <div className="news__feed">
        {news.map((n) => {
          const copy = newsText(n);
          return (
          <article key={n.id} className={`ncard ncard--${n.kind}`}>
            <header className="ncard__head">
              <span className={`ncard__tag ncard__tag--${n.kind}`}>{KIND_LABEL[n.kind]}</span>
              <span className="ncard__date">{n.publishedAt.slice(0, 10)}</span>
              <button
                type="button"
                className="ncard__remove"
                aria-label={tr("Удалить")}
                onClick={async () => {
                  await newsApi.remove(n.id);
                  await load();
                }}
              >
                ✕
              </button>
            </header>
            <h2 className="ncard__title">{copy.title}</h2>
            {n.body && <p className="ncard__body">{copy.body}</p>}
            {n.periodFrom && (
              <span className="ncard__period">
                {tr("период")} {n.periodFrom} — {n.periodTo}
              </span>
            )}
          </article>
          );
        })}
        {news.length === 0 && (
          <p className="opform__empty">
            {tr("Лента пуста. Опубликуйте первую сводку — она соберётся из ваших доходов и расходов.")}
          </p>
        )}
      </div>
    </div>
  );
}
