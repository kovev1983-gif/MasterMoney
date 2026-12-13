import { tr } from '../../shared/i18n/index.ts';
import type { IconName } from './Icon.tsx';

/**
 * Разделы левого бара в порядке из ТЗ. Заголовок отсюда же попадает
 * в шапку страницы, поэтому список один на навигацию и на шапку.
 */
export interface Section {
  path: string;
  title: string;
  icon: IconName;
}

export const SECTIONS: readonly Section[] = [
  { path: '/', get title() { return tr("Календарь"); }, icon: 'calendar' },
  { path: '/expenses', get title() { return tr("Реестр расходов"); }, icon: 'ledger' },
  { path: '/classifier', get title() { return tr("Классификатор"); }, icon: 'classifier' },
  { path: '/budgets', get title() { return tr("Бюджеты"); }, icon: 'budget' },
  { path: '/report', get title() { return tr("Отчёт"); }, icon: 'report' },
  { path: '/news', get title() { return tr("Новости"); }, icon: 'news' },
  { path: '/assistant', get title() { return tr("Ассистент"); }, icon: 'assistant' },
  { path: '/profile', get title() { return tr("Личный кабинет"); }, icon: 'profile' },
];
