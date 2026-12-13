/**
 * Транспорт для запросов к нейросети.
 *
 * Отдельный модуль появился не ради красоты, а перенесён из «Мастер-графика»
 * дословно вместе с причиной. Рукопожатие TLS с api.deepseek.com с наших
 * машин занимает пять-десять секунд при том, что само TCP-соединение
 * устанавливается за тридцать миллисекунд: канал душит не пропускную
 * способность, а установку защищённого соединения. Undici по умолчанию ждёт
 * десять секунд и рвёт попытку, а человек видит «внутреннюю ошибку сервера»
 * и не понимает, при чём тут он.
 *
 * Отсюда две меры:
 *
 * 1. Ждать установки соединения долго — минуту вместо десяти секунд.
 * 2. Держать соединение открытым между запросами. Это важнее первой: разбор
 *    недели ходит к модели несколько раз подряд, и платить за рукопожатие
 *    каждый раз — значит либо тянуть минутами, либо срываться на первой же
 *    неудачной попытке.
 *
 * Ответы идут долго, поэтому ожидание заголовков и тела тоже поднято.
 */
import { Agent, fetch as undiciFetch } from 'undici';
import OpenAI from 'openai';
import { AppError } from '../../lib/errors.js';
import { env } from '../../config/env.js';

/** Сколько ждать установки соединения вместе с рукопожатием TLS. */
const CONNECT_MS = 60_000;

/** Сколько ждать первого байта ответа и его окончания. */
const RESPONSE_MS = 5 * 60_000;

/** Сколько держать соединение открытым без запросов. */
const KEEP_ALIVE_MS = 4 * 60_000;

let agent: Agent | null = null;

/** Общий пул соединений к API модели. Один на процесс — в этом и смысл. */
export function modelAgent(): Agent {
  agent ??= new Agent({
    connect: { timeout: CONNECT_MS },
    headersTimeout: RESPONSE_MS,
    bodyTimeout: RESPONSE_MS,
    keepAliveTimeout: KEEP_ALIVE_MS,
    keepAliveMaxTimeout: KEEP_ALIVE_MS,
  });
  return agent;
}

/**
 * Клиент к модели. Один способ его собрать на всё приложение.
 *
 * Приведения типов собраны здесь намеренно. Пакет `undici` приносит свои
 * описания типов, а в `@types/node` лежат почти такие же от `undici-types`:
 * для сборки это разные типы, хотя в работе диспетчер и `fetch` — одни и те
 * же. Разбираться с этим в каждом месте вызова незачем.
 */
export function modelClient(): OpenAI {
  return new OpenAI({
    apiKey: env.DEEPSEEK_API_KEY,
    baseURL: env.DEEPSEEK_BASE_URL,
    timeout: RESPONSE_MS,
    // Повторов больше двух: срыв рукопожатия здесь обычное дело, и одна
    // неудачная попытка не должна ронять весь разбор.
    maxRetries: 4,
    /*
     * `fetch` берётся из того же пакета, что и диспетчер. Встроенный в Node
     * fetch — своя копия undici, и чужой диспетчер она не принимает: запрос
     * обрывается сразу с «Connection error».
     */
    fetch: undiciFetch as unknown as typeof globalThis.fetch,
    fetchOptions: { dispatcher: modelAgent() } as never,
  });
}

/** Ключ прописан. Без него разделы с разбором не показываются вовсе. */
export function aiConfigured(): boolean {
  return env.DEEPSEEK_API_KEY.trim().length > 0;
}

/**
 * Понятный текст вместо технического.
 *
 * Обрыв связи с моделью — не поломка приложения, и говорить о нём надо так,
 * чтобы человек понял, что делать: подождать и повторить.
 */
export function modelError(e: unknown): AppError {
  const raw = e instanceof Error ? e.message : String(e);
  const cause = e instanceof Error && e.cause instanceof Error ? e.cause.message : '';
  const all = `${raw} ${cause}`;

  if (/ETIMEDOUT|ENOTFOUND|ECONNREFUSED|ECONNRESET|fetch failed|Connection error/i.test(all)) {
    return new AppError(
      503,
      'ai_unreachable',
      'Не удалось связаться с нейросетью. Проверьте, что сервер видит api.deepseek.com, и повторите.',
    );
  }
  if (/401|invalid.*api.*key|authentication/i.test(all)) {
    return new AppError(502, 'ai_auth', 'Подключение к DeepSeek требует настройки администратором.');
  }
  if (/402|insufficient|balance|quota/i.test(all)) {
    return new AppError(502, 'ai_quota', 'На счёте нейросети закончились средства.');
  }
  return new AppError(502, 'ai_error', 'Нейросеть ответила ошибкой, попробуйте ещё раз.');
}
