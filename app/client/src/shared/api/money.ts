import type {
  AiConversation,
  AiMessage,
  AssistantReaction,
  BudgetRecord,
  Category,
  DayFigures,
  FlowKind,
  Forecast,
  IncomeSource,
  NewsItem,
  Operation,
  PeriodKind,
  BudgetPeriodKind,
  PeriodTotals,
  Person,
  Symbol as SymbolRecord,
} from '@msave/shared';
import { api } from './client.ts';

/** Сегодняшний день всегда берётся у браузера и уходит параметром. */
export function today(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function qs(params: Record<string, string | undefined>): string {
  const out = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) out.set(k, v);
  return out.toString();
}

/* --- Классификатор --- */

export const classifierApi = {
  symbols: () => api<{ symbols: SymbolRecord[] }>('/api/classifier/symbols'),
  categories: () => api<{ categories: Category[] }>('/api/classifier/categories'),

  createCategory: (body: {
    kind: FlowKind;
    name: string;
    color: string;
    importance: Category['importance'];
    symbolId: string | null;
  }) => api<{ category: Category }>('/api/classifier/categories', { method: 'POST', body }),

  updateCategory: (id: string, body: Partial<{ name: string; color: string; importance: Category['importance']; symbolId: string | null }>) =>
    api<{ category: Category }>(`/api/classifier/categories/${id}`, { method: 'PATCH', body }),

  /** `moveTo` пусто — сервер откажет, если у категории есть операции. */
  deleteCategory: (id: string, moveTo?: string) =>
    api<{ moved: number }>(`/api/classifier/categories/${id}${moveTo ? `?moveTo=${moveTo}` : ''}`, {
      method: 'DELETE',
    }),

  sources: () => api<{ sources: IncomeSource[] }>('/api/classifier/sources'),
  createSource: (name: string) =>
    api<{ source: IncomeSource }>('/api/classifier/sources', { method: 'POST', body: { name } }),
  renameSource: (id: string, name: string) =>
    api<{ source: IncomeSource }>(`/api/classifier/sources/${id}`, { method: 'PATCH', body: { name } }),
  archiveSource: (id: string) =>
    api<{ source: IncomeSource }>(`/api/classifier/sources/${id}`, { method: 'DELETE' }),

  persons: () => api<{ persons: Person[] }>('/api/classifier/persons'),
  createPerson: (body: { name: string; photoId?: string | null }) =>
    api<{ person: Person }>('/api/classifier/persons', { method: 'POST', body }),
  updatePerson: (id: string, body: { name?: string; photoId?: string | null }) =>
    api<{ person: Person }>(`/api/classifier/persons/${id}`, { method: 'PATCH', body }),
  archivePerson: (id: string) =>
    api<{ person: Person }>(`/api/classifier/persons/${id}`, { method: 'DELETE' }),
};

/* --- Операции --- */

export interface OperationInput {
  kind: FlowKind;
  categoryId: string;
  amountKopeks: number;
  date: string;
  sourceId?: string | null;
  personId?: string | null;
  comment?: string;
  post?: boolean;
}

export const operationsApi = {
  list: (params: { from?: string; to?: string; status?: 'draft' | 'posted'; kind?: FlowKind }) =>
    api<{ operations: Operation[] }>(`/api/operations?${qs(params)}`),

  create: (body: OperationInput) =>
    api<{ operation: Operation }>('/api/operations', { method: 'POST', body }),

  update: (id: string, body: Partial<Omit<OperationInput, 'kind' | 'post'>>) =>
    api<{ operation: Operation }>(`/api/operations/${id}`, { method: 'PATCH', body }),

  setPosted: (id: string, post: boolean) =>
    api<{ operation: Operation }>(`/api/operations/${id}/post`, { method: 'POST', body: { post } }),

  bulkPost: (date: string, post: boolean, kind?: FlowKind) =>
    api<{ operations: Operation[]; changed: number }>('/api/operations/bulk-post', {
      method: 'POST',
      body: { date, post, kind },
    }),

  remove: (id: string) => api<void>(`/api/operations/${id}`, { method: 'DELETE' }),
};

/* --- Бюджеты --- */

export const budgetsApi = {
  list: () => api<{ budgets: BudgetRecord[] }>('/api/budgets'),

  create: (body: {
    kind: FlowKind;
    categoryId: string | null;
    periodKind: BudgetPeriodKind;
    proportional?: boolean;
    amountKopeks: number;
    validFrom: string;
    validTo: string;
    comment?: string;
  }) => api<{ budget: BudgetRecord }>('/api/budgets', { method: 'POST', body }),

  update: (id: string, body: Partial<{ amountKopeks: number; periodKind: BudgetPeriodKind; proportional: boolean; validFrom: string; validTo: string; comment: string }>) =>
    api<{ budget: BudgetRecord }>(`/api/budgets/${id}`, { method: 'PATCH', body }),

  remove: (id: string) => api<void>(`/api/budgets/${id}`, { method: 'DELETE' }),
};

/* --- Календарь --- */

export interface BoardResponse {
  kind: FlowKind;
  window: 'week' | 'month';
  month: { from: string; to: string };
  week: { from: string; to: string };
  days: DayFigures[];
  weekTotals: PeriodTotals;
  monthTotals: PeriodTotals;
  forecast: Forecast;
  draftsCount: number;
}

export interface YearResponse {
  kind: FlowKind;
  year: { from: string; to: string };
  months: { from: string; to: string; totals: PeriodTotals }[];
  yearTotals: PeriodTotals;
}

export const boardApi = {
  get: (params: { today: string; anchor: string; window: 'week' | 'month'; kind: FlowKind }) =>
    api<BoardResponse>(`/api/board?${qs(params)}`),

  year: (params: { today: string; anchor: string; kind: FlowKind }) =>
    api<YearResponse>(`/api/board/year?${qs(params)}`),

  drafts: () => api<{ count: number }>('/api/board/drafts'),
};

/* --- Отчёт --- */

export interface CategoryLite {
  archived: boolean;
  id: string;
  kind: FlowKind;
  code: string;
  name: string;
  color: string;
  glyph: string | null;
}

export interface ChartPoint {
  label: string;
  from: string;
  to: string;
  fact: number;
  plan: number;
  factCumulative: number;
  planCumulative: number;
}

export interface BudgetPace {
  limit: number;
  warningLimit: number;
  dailyAllowance: number;
  proportional: boolean;
}

export interface ReportSide {
  generalBudget: BudgetPace | null;
  proportional: boolean;
  dailyAllowance: number;
  totals: PeriodTotals;
  /** План и факт на сегодняшний день: по ним считается отклонение. */
  toDate: { plan: number; fact: number; deviation: number; behind: boolean };
  days: DayFigures[];
  categories: { categoryId: string; fact: number; spentToDate: number; budget: BudgetPace | null; plan: number; ratio: number | null; level: string }[];
  forecasts: ({ categoryId: string; proportional: boolean; dailyAllowance: number } & Forecast)[];
  chart: ChartPoint[];
  forecast: Forecast;
  daysGone: number;
}

export interface ReportResponse {
  period: { kind: PeriodKind; from: string; to: string };
  categories: CategoryLite[];
  /** Все проведённые доходы минус расходы на сегодня, независимо от периода отчёта. */
  balanceKopeks: number;
  periodBalance: { asOf: string; openingKopeks: number; closingKopeks: number };
  expense: ReportSide;
  income: ReportSide;
  verdict: { onPlan: boolean | null; text: string };
}

export const reportApi = {
  get: (params: { today: string; anchor: string; period: PeriodKind }) =>
    api<ReportResponse>(`/api/report?${qs(params)}`),
};

/* --- Ассистент --- */

export const aiApi = {
  status: () => api<{ configured: boolean; model: string; models: string[]; assistantName: string }>('/api/ai/status'),
  setModel: (model: string) => api<{ model: string }>('/api/ai/model', { method: 'PUT', body: { model } }),

  reaction: (tone: 'scold' | 'praise') =>
    api<{ reaction: AssistantReaction }>(`/api/ai/reaction?tone=${tone}`),

  chats: () => api<{ conversations: AiConversation[] }>('/api/ai/chats'),
  messages: (id: string) => api<{ messages: AiMessage[] }>(`/api/ai/chats/${id}`),
  removeChat: (id: string) => api<void>(`/api/ai/chats/${id}`, { method: 'DELETE' }),

  ask: (body: { conversationId?: string; prompt?: string; preset?: 'recommendations' | 'report'; today: string }) =>
    api<{ conversationId: string; question: AiMessage; message: AiMessage }>('/api/ai/ask', { method: 'POST', body }),
};

/* --- Новости --- */

export const newsApi = {
  list: () => api<{ news: NewsItem[] }>('/api/news'),
  create: (body: { kind?: NewsItem['kind']; title: string; body?: string }) =>
    api<{ news: NewsItem }>('/api/news', { method: 'POST', body }),
  summary: (body: { today: string; anchor: string; period: PeriodKind }) =>
    api<{ news: NewsItem }>('/api/news/summary', { method: 'POST', body }),
  remove: (id: string) => api<void>(`/api/news/${id}`, { method: 'DELETE' }),
};

/* --- Фотографии --- */

export const photosApi = {
  upload: (dataUrl: string) => api<{ photoId: string }>('/api/photos', { method: 'POST', body: { dataUrl } }),
};
