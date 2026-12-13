/**
 * Превращение строк базы в записи API.
 *
 * Одно место на всю программу, где `numeric` из PostgreSQL становится целыми
 * копейками. Дальше по коду дробных сумм не существует.
 */
import type {
  BudgetRecord,
  Category,
  FlowKind,
  Importance,
  IncomeSource,
  NewsItem,
  Operation,
  OperationStatus,
  BudgetPeriodKind,
  Person,
  Symbol as SymbolRecord,
} from '@msave/shared';
import { kopeksFromNumeric } from '@msave/shared';

export interface CategoryRow {
  id: string;
  kind: FlowKind;
  code: string;
  name: string;
  color: string;
  importance: Importance;
  symbol_id: string | null;
  glyph: string | null;
  archived_at: Date | null;
  operations_count?: number;
}

export function toCategory(row: CategoryRow): Category {
  return {
    id: row.id,
    kind: row.kind,
    code: row.code,
    name: row.name,
    color: row.color,
    importance: row.importance,
    symbolId: row.symbol_id,
    glyph: row.glyph,
    archived: row.archived_at !== null,
    ...(row.operations_count === undefined ? {} : { operationsCount: Number(row.operations_count) }),
  };
}

export const CATEGORY_COLUMNS = `
  c.id, c.kind, c.code, c.name, c.color, c.importance, c.symbol_id,
  s.glyph AS glyph, c.archived_at
`;

export const CATEGORY_FROM = 'categories c LEFT JOIN symbols s ON s.id = c.symbol_id';

export interface OperationRow {
  id: string;
  kind: FlowKind;
  category_id: string;
  amount: string;
  op_date: string;
  source_id: string | null;
  person_id: string | null;
  comment: string;
  status: OperationStatus;
  posted_at: Date | null;
  created_at: Date;
}

export function toOperation(row: OperationRow): Operation {
  return {
    id: row.id,
    kind: row.kind,
    categoryId: row.category_id,
    amountKopeks: kopeksFromNumeric(row.amount),
    date: row.op_date,
    sourceId: row.source_id,
    personId: row.person_id,
    comment: row.comment,
    status: row.status,
    postedAt: row.posted_at ? row.posted_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
  };
}

export const OPERATION_COLUMNS =
  'id, kind, category_id, amount, op_date, source_id, person_id, comment, status, posted_at, created_at';

export interface BudgetRow {
  proportional: boolean;
  id: string;
  kind: FlowKind;
  category_id: string | null;
  period_kind: BudgetPeriodKind;
  amount: string;
  valid_from: string;
  valid_to: string;
  comment: string;
}

export function toBudget(row: BudgetRow): BudgetRecord {
  return {
    proportional: row.proportional,
    id: row.id,
    kind: row.kind,
    categoryId: row.category_id,
    periodKind: row.period_kind,
    amountKopeks: kopeksFromNumeric(row.amount),
    validFrom: row.valid_from,
    validTo: row.valid_to,
    comment: row.comment,
  };
}

export const BUDGET_COLUMNS =
  'id, kind, category_id, period_kind, amount, valid_from, valid_to, comment, proportional';

export interface SimpleRow {
  is_self?: boolean;
  id: string;
  name: string;
  photo_id?: string | null;
  archived_at: Date | null;
}

export function toIncomeSource(row: SimpleRow): IncomeSource {
  return { id: row.id, name: row.name, archived: row.archived_at !== null };
}

export function toPerson(row: SimpleRow): Person {
  return {
    isSelf: row.is_self === true,
    id: row.id,
    name: row.name,
    photoId: row.photo_id ?? null,
    archived: row.archived_at !== null,
  };
}

export interface SymbolRow {
  id: string;
  glyph: string;
  title: string;
  keywords: string;
}

export function toSymbol(row: SymbolRow): SymbolRecord {
  return { id: row.id, glyph: row.glyph, title: row.title, keywords: row.keywords };
}

export interface NewsRow {
  id: string;
  kind: NewsItem['kind'];
  title: string;
  body: string;
  period_from: string | null;
  period_to: string | null;
  figures: Record<string, number> | null;
  generated: boolean;
  published_at: Date;
}

export function toNews(row: NewsRow): NewsItem {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    periodFrom: row.period_from,
    periodTo: row.period_to,
    figures: row.figures,
    generated: row.generated,
    publishedAt: row.published_at.toISOString(),
  };
}

export const NEWS_COLUMNS =
  'id, kind, title, body, period_from, period_to, figures, generated, published_at';
