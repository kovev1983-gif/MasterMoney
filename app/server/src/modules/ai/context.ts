/**
 * Что ассистент видит.
 *
 * По ТЗ (40:40) «агент должен видеть все базы данных, которые у нас есть:
 * классификаторы, расходы, доходы и так далее», а комментарии к операциям
 * «искусственный интеллект должен видеть, и на основании этого он сможет
 * сделать определённые выводы» (41:35).
 *
 * Все цифры приходят к модели уже посчитанными нашим ядром. Модель не
 * считает, а объясняет: в промптах прямо запрещено сочинять записи и
 * пересчитывать суммы, потому что её арифметика разойдётся с экраном,
 * и человек поверит не тому числу.
 */
import type { DateStr } from '@msave/shared';
import {
  categoryProgress,
  combinedDailyPlan,
  dayFigures,
  forecast,
  formatRub,
  periodOf,
  periodTotals,
  planTotal,
} from '@msave/shared';
import { query } from '../../db/pool.js';
import { budgetsByCategory, loadBudgets, loadFacts, overallBudgets } from '../board/data.js';

export interface AiContext {
  today: DateStr;
  period: { from: DateStr; to: DateStr; label: string };
  summary: string;
}

interface CategoryRow {
  id: string;
  kind: 'expense' | 'income';
  code: string;
  name: string;
  importance: string;
}

interface CommentRow {
  op_date: string;
  kind: string;
  amount: string;
  comment: string;
  category: string;
}

/**
 * Свод за месяц в виде текста.
 *
 * Именно текстом, а не JSON: модель одинаково хорошо читает и то и другое,
 * а человек, открывший сохранённый разговор через полгода, поймёт только
 * текст. Свод кладётся в базу вместе с сообщением.
 */
export async function buildContext(userId: string, today: DateStr): Promise<AiContext> {
  const month = periodOf(today, 'month');

  const [facts, budgets, categories, comments] = await Promise.all([
    loadFacts(userId, month.from, month.to),
    loadBudgets(userId, month.from, month.to),
    query<CategoryRow>(
      'SELECT id, kind, code, name, importance FROM categories WHERE user_id = $1 ORDER BY kind, code',
      [userId],
    ).then((r) => r.rows),
    query<CommentRow>(
      `SELECT o.op_date, o.kind, o.amount, o.comment, c.name AS category
         FROM operations o JOIN categories c ON c.id = o.category_id
        WHERE o.user_id = $1 AND o.comment <> '' AND o.op_date BETWEEN $2 AND $3
        ORDER BY o.op_date DESC LIMIT 30`,
      [userId, month.from, month.to],
    ).then((r) => r.rows),
  ]);

  const byId = new Map(categories.map((c) => [c.id, c]));
  const lines: string[] = [];

  for (const kind of ['expense', 'income'] as const) {
    const word = kind === 'expense' ? 'Расходы' : 'Доходы';
    const plan = combinedDailyPlan(overallBudgets(budgets, kind), month.from, month.to);
    const rows = dayFigures({ kind, from: month.from, to: month.to, facts, plan });
    const totals = periodTotals(rows, kind);

    const factToDate = rows.filter((r) => r.date <= today).reduce((s, r) => s + r.factDay, 0);
    const f = forecast({ period: month, today, factToDate, planTotal: totals.plan });

    lines.push(`${word} за месяц: факт ${formatRub(totals.fact)} ₽, бюджет ${
      totals.plan > 0 ? formatRub(totals.plan) + ' ₽' : 'не установлен'
    }.`);
    if (totals.plan > 0) {
      lines.push(
        `  На сегодня по плану должно было быть ${formatRub(
          rows.find((r) => r.date === today)?.planTotal ?? 0,
        )} ₽, отклонение ${formatRub(totals.deviation)} ₽.`,
      );
      lines.push(`  Прогноз к концу месяца по текущему темпу: ${formatRub(f.endOfPeriod)} ₽.`);
    }

    const perCategory = budgetsByCategory(budgets, kind);
    const planByCategory = new Map<string, number>();
    for (const [categoryId, list] of perCategory) {
      planByCategory.set(
        categoryId,
        planTotal(combinedDailyPlan(list, month.from, month.to), month.from, month.to),
      );
    }
    const progress = categoryProgress(facts, kind, month.from, month.to, planByCategory);
    if (progress.length) {
      lines.push(`  По категориям:`);
      for (const p of progress.slice(0, 15)) {
        const c = byId.get(p.categoryId);
        const budgetPart =
          p.plan > 0 ? `, бюджет ${formatRub(p.plan)} ₽` : ', бюджет не установлен';
        const importance =
          c?.importance === 'high' ? ', очень важная' : c?.importance === 'low' ? ', неважная' : '';
        lines.push(`    ${c?.code ?? '—'} ${c?.name ?? 'без категории'}: ${formatRub(p.fact)} ₽${budgetPart}${importance}`);
      }
    }
  }

  if (comments.length) {
    lines.push('', 'Комментарии человека к операциям за месяц:');
    for (const c of comments) {
      lines.push(`  ${c.op_date} ${c.category}, ${c.amount} ₽: ${c.comment}`);
    }
  }

  return {
    today,
    period: { from: month.from, to: month.to, label: `${month.from} — ${month.to}` },
    summary: lines.join('\n'),
  };
}
