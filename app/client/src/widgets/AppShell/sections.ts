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
  { path: '/', title: 'Календарь', icon: 'calendar' },
  { path: '/expenses', title: 'Реестр расходов', icon: 'ledger' },
  { path: '/classifier', title: 'Классификатор', icon: 'classifier' },
  { path: '/budgets', title: 'Бюджеты', icon: 'budget' },
  { path: '/report', title: 'Отчёт', icon: 'report' },
  { path: '/news', title: 'Новости', icon: 'news' },
  { path: '/assistant', title: 'Ассистент', icon: 'assistant' },
  { path: '/profile', title: 'Личный кабинет', icon: 'profile' },
];
