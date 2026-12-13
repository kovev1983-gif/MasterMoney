import { useSyncExternalStore } from 'react';
import {
  formatRub as rub, monthName as russianMonth, periodLabel as russianPeriod,
  weightLevel as weight, type Period,
} from '@msave/shared';
import english from './en.json';

export type Language = 'ru' | 'en';
export type Message = keyof typeof english;
const storageKey = 'mastermoney.language';
const listeners = new Set<() => void>();

function initialLanguage(): Language {
  try { return localStorage.getItem(storageKey) === 'en' ? 'en' : 'ru'; }
  catch { return 'ru'; }
}

let current = initialLanguage();
document.documentElement.lang = current;
export const language = () => current;
export const locale = () => current === 'en' ? 'en-GB' : 'ru-RU';

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useLanguage() {
  return useSyncExternalStore(subscribe, language);
}

// The account is authoritative once signed in. The device preference is also
// available before authentication, while offline and at the PIN screen.
export function applyLanguage(next: Language) {
  if (next !== 'en' && next !== 'ru') return;
  try { localStorage.setItem(storageKey, next); } catch { /* Storage is optional. */ }
  document.documentElement.lang = next;
  if (current === next) return;
  current = next;
  listeners.forEach(notify => notify());
}

export function tr(message: Message, ...args: (string | number)[]): string {
  const pattern = current === 'en' ? english[message] : message;
  return args.length ? pattern.replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i)])) : pattern;
}

// Only translate known system messages. Never run substitutions over the ledger,
// names, notes, chat content or other text supplied by a user.
export function systemText(value: string): string {
  if (current === 'ru' || !value) return value;
  if (Object.hasOwn(english, value)) return english[value as Message];
  const pin = /^Неверный PIN-код\. Осталось попыток — (\d+)\.?$/.exec(value);
  if (pin) return tr('Неверный PIN-код. Осталось попыток — ') + pin[1];
  const photo = /^Файл больше (\d+) КБ, уменьшите картинку$/.exec(value);
  if (photo) return tr('Файл больше {0} КБ, уменьшите картинку', photo[1]!);
  return value;
}

export function formatRub(kopeks: number, withKopeks = false): string {
  // Keep unambiguous spaces for thousands in editable fields. Both separators
  // are accepted by the existing kopeck parser.
  const value = rub(kopeks, withKopeks);
  return current === 'en' ? value.replace(',', '.') : value;
}

export function decimal(value: string) {
  return current === 'en' ? value.replace(',', '.') : value.replace('.', ',');
}
const dateStamp = new Intl.DateTimeFormat('en-GB', {day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
export function displayDate(iso: string) {
  return current === 'en' && /^\d{4}-\d{2}-\d{2}$/.test(iso) && !isNaN(Date.parse(iso))
    ? dateStamp.format(new Date(iso)) : iso.split('-').reverse().join('.');
}

const longMonth = new Intl.DateTimeFormat('en-GB', {month:'long',timeZone:'UTC'});
export const monthName = (day: string) => current === 'en'
  ? longMonth.format(new Date(day)) : russianMonth(day);

export function periodLabel(period: Period): string {
  if (current === 'ru') return russianPeriod(period);
  const year = period.from.slice(0,4);
  const short = (day: string) => Number(day.slice(-2)) + ' ' + monthName(day).slice(0,3);
  switch (period.kind) {
    case 'week': return short(period.from) + ' – ' + short(period.to);
    case 'month': return monthName(period.from) + ' ' + year;
    case 'quarter': return 'Q' + Math.ceil(Number(period.from.slice(5,7)) / 3) + ' ' + year;
    case 'year': return year;
  }
}

const ruMonths = ['Янв','Фев','Мар','Апр','Май','Июн','Июл','Авг','Сен','Окт','Ноя','Дек'];
export function bucketTitle(value: string) {
  const month = ruMonths.indexOf(value);
  return current === 'en' && month !== -1
    ? longMonth.format(new Date(Date.UTC(2020, month, 1))).slice(0,3)
    : value;
}

export function weightLevel(amount: number) {
  const level = weight(amount);
  return { ...level, title: systemText(level.title), animal: systemText(level.animal) };
}
