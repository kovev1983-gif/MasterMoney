import { tr, systemText } from '../shared/i18n/index.ts';
import { useEffect, useRef, useState } from 'react';
import type { AiConversation, AiMessage } from '@msave/shared';
import { ApiRequestError } from '../shared/api/client.ts';
import { aiApi, today as todayStr } from '../shared/api/money.ts';
import { usePhoto } from '../shared/api/photos.ts';
import { useSession } from '../shared/auth/AuthContext.tsx';

/**
 * Ассистент (ТЗ 33:57–40:52).
 *
 * Слева список разговоров, справа переписка. Вся история хранится на сервере,
 * и к любому разговору можно вернуться и продолжить — это прямое требование
 * ТЗ, а не удобство.
 */
export function AssistantPage({ mobile = false }: { mobile?: boolean }) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const { user } = useSession();
  const photo = usePhoto(user?.assistantPhotoId);

  const [status, setStatus] = useState<{ configured: boolean; model: string; assistantName: string } | null>(null);
  const [chats, setChats] = useState<AiConversation[] | null>(null);
  const [historyError, setHistoryError] = useState(false);
  const [historyAttempt, setHistoryAttempt] = useState(0);
  const [thread, setThread] = useState<{ id: string; messages: AiMessage[] | null } | null>(null);
  const [readError, setReadError] = useState(false);
  const [readAttempt, setReadAttempt] = useState(0);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const historyOpened = useRef(false);
  const current = thread?.id ?? null;
  const loadingThread = thread?.messages === null;
  const messages = thread?.messages ?? [];

  useEffect(() => { void aiApi.status().then(setStatus).catch(() => setStatus(null)); }, []);

  useEffect(() => {
    let active = true;
    void aiApi.chats().then(({ conversations }) => {
      if (!active) return;
      if (!historyOpened.current) {
        const latest = conversations[0];
        if (latest) setThread({ id: latest.id, messages: null });
        historyOpened.current = true;
      }
      setChats(conversations);
    }).catch(() => { if (active) setHistoryError(true); });
    return () => { active = false; };
  }, [historyAttempt]);

  useEffect(() => {
    if (!current || !loadingThread) return;
    let active = true;
    void aiApi.messages(current).then(data => {
      if (active) setThread({ id: current, messages: data.messages });
    }).catch(() => { if (active) setReadError(true); });
    return () => { active = false; };
  }, [current, loadingThread, readAttempt]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [thread, pending, busy]);

  function selectChat(id: string | null) {
    if (current !== id) setThread(id ? { id, messages: null } : null);
    setDraft('');
    setError(null);
    if (current !== id) setReadError(false);
    setHistoryOpen(false);
  }

  async function removeChat(id: string) {
    setBusy(true);
    setError(null);
    try {
      await aiApi.removeChat(id);
      const remaining = (chats ?? []).filter(chat => chat.id !== id);
      setChats(remaining);
      if (current === id) selectChat(remaining[0]?.id ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Не удалось удалить разговор."));
    } finally {
      setBusy(false);
    }
  }

  const canAsk = !busy && chats !== null && !loadingThread && !!status?.configured;
  async function ask(body: { prompt?: string; preset?: 'recommendations' | 'report' }) {
    if (!canAsk) return;
    setBusy(true);
    setError(null);
    setPending(body.prompt ?? '');
    let saved = false;
    try {
      const data = await aiApi.ask({ ...body, conversationId: current ?? undefined, today: todayStr() });
      setThread({ id: data.conversationId, messages: [...messages, data.question, data.message] });
      saved = true;
    } catch (e) {
      const details = e instanceof ApiRequestError
        ? e.details as { conversationId?: string; question?: AiMessage } | undefined : undefined;
      if (details?.conversationId && details.question) {
        setThread({ id: details.conversationId, messages: [...messages, details.question] });
        saved = true;
      }
      const notice = e instanceof Error ? e.message : tr("Ассистент не ответил.");
      setError(saved ? tr("Вопрос сохранён в истории. {0}", notice) : notice);
    } finally {
      setPending(null);
      if (saved && body.prompt) setDraft('');
      setBusy(false);
      setHistoryError(false);
      setHistoryAttempt(n => n + 1);
    }
  }

  const name = status?.assistantName ? systemText(status.assistantName) : tr("Ассистент");
  const topic = chats?.find(chat => chat.id === current)?.title
    ?? (current ? tr("Переписка") : chats?.length ? tr("Новый чат") : tr("Первый вопрос"));
  const retryHistory = () => { setHistoryError(false); setHistoryAttempt(n => n + 1); };
  const historyNotice = historyError ? <p className="error">
    <span>{tr("Не удалось загрузить историю.")}</span>{' '}
    <button className="btn btn--ghost" type="button" onClick={retryHistory}>{tr("Повторить")}</button>
  </p> : <p className="opform__empty">{tr("Загружаем историю…")}</p>;

  return (
    <div className="assistant">
      {mobile && <div className="chat-actions">
        <button type="button" aria-expanded={historyOpen} onClick={() => setHistoryOpen(!historyOpen)}>{tr("История")}</button>
        {current && <button type="button" disabled={busy} onClick={() => selectChat(null)}>{tr("＋ Новый чат")}</button>}
      </div>}
      {(!mobile || historyOpen) && <aside className="assistant__chats">
        {!mobile && current &&
        <button
          type="button"
          className="btn btn--primary"
          disabled={busy}
          onClick={() => selectChat(null)}
        >
          {tr("Новый чат")}
        </button>}

        {(chats === null || historyError) && historyNotice}
        {chats?.length === 0 && !historyError && <p className="opform__empty">{tr("Разговоров пока нет.")}</p>}
        <ul className="assistant__list">
          {chats?.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className={`assistant__chat${current === c.id ? ' assistant__chat--on' : ''}`}
                disabled={busy}
                aria-current={current === c.id ? 'true' : undefined}
                onClick={() => selectChat(c.id)}
              >
                <span className="assistant__chatTitle">{c.title}</span>
                <span className="assistant__chatMeta">
                  {c.messageCount ?? 0} {tr("сообщ. ·")} {c.updatedAt.slice(0, 10)}
                </span>
              </button>
              <button
                type="button"
                className="assistant__remove"
                disabled={busy}
                aria-label={tr("Удалить разговор")}
                onClick={() => void removeChat(c.id)}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      </aside>}

      <section className="assistant__talk">
        <header className="assistant__head">
          <span className="assistant__face">
            {photo ? <img src={photo} alt="" /> : <span aria-hidden="true">{status?.assistantName === 'Жена' ? '👩' : '👨'}</span>}
            {/* Стандартный значок нейросети рядом с фотографией (ТЗ 39:20) */}
            <span className="assistant__spark" aria-hidden="true">✦</span>
          </span>
          <div>
            <span className="assistant__name">{name}</span>
            <span className="assistant__model">
              {status?.configured ? status.model : status ? tr("Чат временно недоступен") : tr("Подключение…")}
            </span>
            {chats !== null && <span className="assistant__topic" title={topic}>{topic}</span>}
          </div>
        </header>

        {mobile && !historyOpen && chats === null && historyNotice}
        {status?.configured && chats !== null && !current && <p className="opform__empty">{tr("Для ответа DeepSeek получает ваш вопрос и данные вашего бюджета.")}</p>}

        {(!mobile || (chats !== null && !current && !busy)) && <div className="assistant__presets">
          <button
            type="button"
            className="btn btn--ghost"
            disabled={!canAsk}
            onClick={() => void ask({ preset: 'recommendations' })}
          >
            {tr("Рекомендации по расходам")}
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            disabled={!canAsk}
            onClick={() => void ask({ preset: 'report' })}
          >
            {tr("Отчёт и прогноз")}
          </button>
        </div>}

        {error && <p className="error" role="alert">{error}</p>}

        <div className="assistant__messages" ref={log} role="log" aria-label={tr("Переписка")}>
          {!current && !busy && !historyError && chats !== null && !error && <div className="mm-chat-start">
            <div aria-hidden="true">✦</div>
            <strong>{status && !status.configured ? tr("Пока чат недоступен") : tr("Что посмотрим в бюджете?")}</strong>
            {status && !status.configured ?
              <p>{tr("Остаток, расходы и прогноз по категориям можно посмотреть в")} {mobile ? tr("дашборде") : tr("отчёте")}.</p>
              : [tr("Где я рискую выйти за лимит?"), tr("Что изменилось в расходах за месяц?")].map(prompt =>
                <button type="button" key={prompt} disabled={!canAsk} onClick={() => {setDraft(prompt); composer.current?.focus();}}>
                  {prompt}
                </button>)}
          </div>}
          {loadingThread && (readError ? <p className="error">
            {tr("Не удалось загрузить переписку.")}{' '}
            <button className="btn btn--ghost" type="button" onClick={() => {
              setReadError(false);
              setReadAttempt(n => n + 1);
            }}>{tr("Повторить")}</button>
          </p> : <p className="opform__empty">{tr("Загружаем переписку…")}</p>)}
          {messages.map((m) => (
            <div key={m.id} className={`msg msg--${m.role}`}>
              {m.content}
            </div>
          ))}
          {pending && <div className="msg msg--user">{pending}</div>}
          {pending !== null && <div className="msg msg--assistant msg--thinking">{name} {tr("думает…")}</div>}
        </div>

        <div className="assistant__input">
          <textarea
            ref={composer}
            rows={mobile ? 2 : 3}
            aria-label={tr("Ваш вопрос")}
            value={draft}
            placeholder={tr("Спросите что угодно про свои деньги")}
            disabled={!canAsk}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && draft.trim()) {
                void ask({ prompt: draft.trim() });
              }
            }}
          />
          <button
            type="button"
            className="btn btn--primary"
            disabled={!canAsk || !draft.trim()}
            onClick={() => void ask({ prompt: draft.trim() })}
          >
            {mobile ? tr("Отправить") : tr("Спросить")}
          </button>
        </div>
      </section>
    </div>
  );
}
