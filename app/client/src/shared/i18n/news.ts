import type { NewsItem } from '@msave/shared';
import { formatRub, language } from './index.ts';

// Use the immutable totals recorded with generated summaries. Manual notes
// and older items without a snapshot stay verbatim.
export function newsText(item: NewsItem) {
  const f = item.figures;
  if (language() !== 'en' || !item.generated || !f || !item.periodFrom || !item.periodTo) return item;
  const { expenseFact, expensePlan, incomeFact, incomePlan, balance } = f;
  if (expenseFact == null || expensePlan == null || incomeFact == null || incomePlan == null || balance == null) return item;
  const date = new Intl.DateTimeFormat('en-GB', {month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
  const dates = date.format(new Date(item.periodFrom)) + ' – ' + date.format(new Date(item.periodTo));
  const title = (item.kind === 'warning' ? 'Over budget · ' : 'Summary · ') + dates;
  const rub = (value: number) => '₽' + formatRub(value, value % 100 !== 0);
  const lines = [
    'Spent ' + rub(expenseFact) + (expensePlan > 0 ? ' of ' + rub(expensePlan) : ' (no spending limit)'),
    'Income ' + rub(incomeFact) + (incomePlan > 0 ? ' of ' + rub(incomePlan) : ' (no income goal)'),
    'Net income ' + rub(balance),
  ];
  if (item.kind === 'warning') lines.push('Over budget by ' + rub(expenseFact - expensePlan));
  return {title, body: lines.join('\n')};
}
