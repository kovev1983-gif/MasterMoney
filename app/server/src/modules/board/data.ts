/**
 * Сбор данных для календаря и отчёта.
 *
 * Факты и планы читаются из базы один раз на запрос, дальше всё считает
 * общее ядро из `@msave/shared`. Ни один расчёт здесь не повторяется:
 * если цифра на календаре разойдётся с цифрой в отчёте, виноват будет
 * этот файл, а не два разных представления о методике.
 */
import type { Budget, DateStr, FactEntry, FlowKind } from '@msave/shared';
import { kopeksFromNumeric } from '@msave/shared';
import { query } from '../../db/pool.js';

interface FactRow {
  op_date: string;
  kind: FlowKind;
  category_id: string;
  amount: string;
}

/** Только проведённые операции. Черновики в расчёт не попадают никогда. */
export async function loadFacts(
  userId: string,
  from: DateStr,
  to: DateStr,
): Promise<FactEntry[]> {
  const r = await query<FactRow>(
    `SELECT op_date, kind, category_id, amount
       FROM operations
      WHERE user_id = $1 AND status = 'posted' AND op_date BETWEEN $2 AND $3`,
    [userId, from, to],
  );
  return r.rows.map((row) => ({
    date: row.op_date,
    kind: row.kind,
    categoryId: row.category_id,
    amountKopeks: kopeksFromNumeric(row.amount),
  }));
}

interface BudgetRowLite {
  proportional: boolean;
  id: string;
  kind: FlowKind;
  category_id: string | null;
  period_kind: Budget['periodKind'];
  amount: string;
  valid_from: string;
  valid_to: string;
}

/** Бюджеты, срок действия которых пересекается с отрезком. */
export async function loadBudgets(
  userId: string,
  from: DateStr,
  to: DateStr,
): Promise<Budget[]> {
  const r = await query<BudgetRowLite>(
    `SELECT id, kind, category_id, period_kind, amount, valid_from, valid_to, proportional
       FROM budgets
      WHERE user_id = $1 AND valid_from <= $3 AND valid_to >= $2`,
    [userId, from, to],
  );
  return r.rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    categoryId: row.category_id,
    periodKind: row.period_kind,
    proportional: row.proportional,
    amountKopeks: kopeksFromNumeric(row.amount),
    validFrom: row.valid_from,
    validTo: row.valid_to,
  }));
}

export async function draftsCount(userId: string): Promise<number> {
  const r = await query<{ count: number }>(
    `SELECT count(*)::int AS count FROM operations WHERE user_id = $1 AND status = 'draft'`,
    [userId],
  );
  return r.rows[0]?.count ?? 0;
}

/**
 * Общий бюджет для календаря.
 *
 * На календаре показывается план по программе в целом, а не по отдельной
 * категории. Если общий бюджет задан — берём его. Если нет, но есть бюджеты
 * по категориям — складываем их: иначе человек, расписавший план по всем
 * категориям и не заводивший общего, видел бы на календаре пустой план.
 * Складывать оба сразу нельзя, это удвоило бы одну и ту же сумму.
 */
export function overallBudgets(budgets: readonly Budget[], kind: FlowKind): Budget[] {
  const mine = budgets.filter((b) => b.kind === kind);
  const overall = mine.filter((b) => b.categoryId === null);
  return overall.length > 0 ? overall : mine;
}

/** Планы по каждой категории — для прогресс-баров и радара в отчёте. */
export function budgetsByCategory(budgets: readonly Budget[], kind: FlowKind): Map<string, Budget[]> {
  const out = new Map<string, Budget[]>();
  for (const b of budgets) {
    if (b.kind !== kind || b.categoryId === null) continue;
    const list = out.get(b.categoryId) ?? [];
    list.push(b);
    out.set(b.categoryId, list);
  }
  return out;
}
