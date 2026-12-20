import { tr, displayDate, formatRub } from '../../shared/i18n/index.ts';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { kopeksFromInput } from '@msave/shared';
import type { Category, FlowKind, Person, IncomeSource, Operation } from '@msave/shared';
import { Icon } from '../../widgets/AppShell/Icon.tsx';
import { ExpenseEditor } from '../ExpenseRegister.tsx';
import { classifierApi, operationsApi, reportApi, type ReportResponse } from '../../shared/api/money.ts';
import { DateRail } from './DateRail.tsx';
import { PersonRail } from './PersonRail.tsx';
import { CategoryChoice } from '../../features/operations/CategoryChoice.tsx';
import { bankName, suggestedCategory, type BankItem } from '../../shared/banks.ts';

function EntryLimit({date, today, category, amount, revision}: {
  date: string; today: string; category: Category; amount: number; revision: number;
}) {
  const [report, setReport] = useState<ReportResponse | null>(null);
  const month = date.slice(0,7) + '-01';
  useEffect(() => {
    let live = true;
    setReport(null);
    reportApi.get({today, anchor:month, period:'month'}).then(result => {
      if (live) setReport(result);
    }).catch(() => { /* The form also works when the optional summary is unavailable. */ });
    return () => { live = false; };
  }, [today, month, revision]);
  if (!report || report.period.from !== month) return null;
  const side = report[category.kind];
  const row = side.categories.find(c => c.categoryId === category.id);
  const limit = row?.budget?.limit ?? side.generalBudget?.limit;
  if (!limit) return null;
  const used = row?.budget ? row.spentToDate : side.toDate.fact;
  const left = limit - used - amount;
  const expense = category.kind === 'expense';
  const message = expense ? (left < 0 ? tr("Сверх лимита") : tr("Останется")) : (left < 0 ? tr("Сверх цели") : tr("До цели"));
  const width = (value:number) => Math.min(100,100 * value / limit)+'%';
  return <div className="mm-entry-limit" data-over={expense && left < 0}>
    <div><span>{row?.budget ? category.name : expense ? tr("Общий бюджет") : tr("Общая цель")} {tr("· за месяц")}</span>
      <b>{message} {formatRub(Math.abs(left), left % 100 !== 0)} ₽</b></div>
    <div aria-hidden="true"><i style={{width:width(used+amount)}}/><i style={{width:width(used)}}/></div>
  </div>;
}

export function ExpenseEntry({ today, active, onSaved, corrected, revision, imported }: {
  today: string; active: boolean; onSaved: () => void; corrected:Operation|null; revision:number; imported?:BankItem
}) {
  const [kind, setKind] = useState<FlowKind>(imported?.kind ?? 'expense');
  const [chosenDate, setChosenDate] = useState<string | null>(imported?.date ?? null);
  const date = chosenDate ?? today;
  const [comment, setComment] = useState(imported ? bankName(imported.bank)+' · '+imported.merchant : '');
  const [persons, setPersons] = useState<Person[]>([]);
  const [sources, setSources] = useState<IncomeSource[]>([]);
  const [personId, setPersonId] = useState<string | null>(null);
  const recipient = personId ?? persons.find(p => p.isSelf)?.id ?? '';
  const [sourceId, setSourceId] = useState('');
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [categoryId, setCategoryId] = useState('');
  const [firstName, setFirstName] = useState('');
  const [amount, setAmount] = useState(imported ? formatRub(imported.amountKopeks,imported.amountKopeks % 100 !== 0) : '');
  const inputId = imported ? 'bank-amount' : 'quick-amount';
  const [duplicate, setDuplicate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<Operation | null>(null);
  useEffect(() => { if (corrected) setReceipt(old => old?.id === corrected.id ? corrected : old); }, [corrected]);
  const [editReceipt, setEditReceipt] = useState(false);
  const receiptCategory = categories?.find(c => c.id === receipt?.categoryId);
  const lock = useRef(false);

  useEffect(() => {
    if (!active) return;
    let live = true;
    setLoadError('');
    Promise.all([classifierApi.categories(), classifierApi.persons(), classifierApi.sources()]).then(([c, p, s]) => {
      if (!live) return;
      setCategories(c.categories.filter(item => !item.archived));
      setPersons(p.persons.filter(item => !item.archived));
      setSources(s.sources.filter(item => !item.archived));
      setPersonId(id => !id || p.persons.some(item => item.id === id && !item.archived) ? id : null);
      setSourceId(id => s.sources.some(item => item.id === id && !item.archived) ? id : '');
    }).catch(() => { if (live) setLoadError(tr("Не удалось загрузить справочники.")); });
    return () => { live = false; };
  }, [attempt, active]);

  const kopeks = kopeksFromInput(amount);
  const validAmount = kopeks !== null && kopeks > 0 && kopeks < 1e14
    && /^\d*(?:[.,]\d{0,2})?$/.test(amount.replace(/\s/g, ''));
  const choices = categories?.filter(c => c.kind === kind);
  const initialChoice = imported && !categoryId && choices ? suggestedCategory(imported,choices) : '';
  const selected = choices?.find(c => c.id === (categoryId || initialChoice)) ?? (choices?.length === 1 ? choices[0] : undefined);
  const expense = kind === 'expense';
  const key = [date,kind,kopeks].join('|');
  useEffect(() => {setDuplicate('');},[key]);

  async function addFirstCategory() {
    if (!firstName.trim() || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const { category } = await classifierApi.createCategory({
        kind, name: firstName.trim(), color: '#2f80ed', importance: 'normal', symbolId: null,
      });
      setCategories(all => [...(all ?? []), category]);
      setFirstName('');
      setCategoryId(category.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Не удалось создать категорию."));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!selected || !validAmount || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setReceipt(null);
    try {
      if (imported && duplicate !== key) {
        const existing = await operationsApi.list({from:date,to:date,kind});
        if (existing.operations.some(row => row.amountKopeks===kopeks)) {
          setDuplicate(key);
          return;
        }
      }
      if (imported) setDuplicate('');
      const { operation } = await operationsApi.create({
        kind, date, amountKopeks: kopeks, categoryId: selected.id, post: true, comment: comment.trim(),
        personId: expense && recipient ? recipient : null, sourceId: !expense && sourceId ? sourceId : null,
      });
      setReceipt(operation);
      setAmount('');
      setComment('');
      setPersonId(null);
      setSourceId('');
      onSaved();
    } catch (err) {
      setError(err instanceof TypeError ? tr("Связь прервалась. Перед повтором проверьте запись в дашборде.")
        : err instanceof Error ? err.message : tr("Не удалось сохранить запись."));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <><form onSubmit={save} className="pocket-form">
      <div className="pocket-amount">
        <div className="pocket-kind mm-switch">{(['expense','income'] as const).map(k =>
        <button type="button" key={k} disabled={busy} aria-pressed={k === kind}
          className={k === kind ? 'segmented__on' : ''} onClick={() => { setKind(k); setReceipt(null); setError(''); }}>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8">
            <path d={k === 'expense' ? 'M3 3l10 10M5 13h8V5' : 'M13 13L3 3M3 11V3h8'}/>
          </svg>{k === 'expense' ? tr("Расход") : tr("Доход")}</button>)}</div>
        <label htmlFor={inputId}>{expense ? tr("Сумма расхода") : tr("Сумма дохода")}</label>
        <div className="pocket-currency">
          <input id={inputId} inputMode="decimal" autoComplete="off" placeholder="0"
            disabled={busy} value={amount} aria-invalid={!!amount && !validAmount}
            onChange={e => { setAmount(e.target.value); setReceipt(null); setError(''); }} />
          <span aria-hidden="true">₽</span>
          {!imported && <button className="quick-save" type="submit"
            disabled={busy || !selected || !validAmount}
            aria-label={busy ? tr("Записываем…") : expense ? tr("Записать расход") : tr("Записать доход")}
            title={expense ? tr("Записать расход") : tr("Записать доход")}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>}
        </div>
        {active && selected && <EntryLimit today={today} date={date} category={selected} revision={revision}
          amount={validAmount ? kopeks : 0}/>}
      </div>
      <div role="status" className="pocket-receipt">{receipt && <>
        <span>{tr("Записано:")} {formatRub(receipt.amountKopeks, receipt.amountKopeks % 100 !== 0)} ₽ · {receiptCategory?.glyph} {receiptCategory?.name} · {displayDate(receipt.date)}</span>
        {receipt.kind === 'expense' && <button type="button" className="receipt-edit" aria-label={tr("Изменить записанный расход")} onClick={() => setEditReceipt(true)}><Icon name="pencil" /></button>}
      </>}</div>
      {error && <p role="alert" className="pocket-error">{error}</p>}
      {active && <fieldset className="pocket-fields" disabled={busy}><DateRail today={today} value={date}
        onChange={d => setChosenDate(d === today ? null : d)} /></fieldset>}
      <fieldset className="pocket-categories" disabled={busy}>
        <legend>{tr("Категория")}</legend>
        {loadError ? <p role="alert">{loadError} <button type="button" onClick={() => setAttempt(a => a + 1)}>{tr("Повторить")}</button></p>
          : !choices ? <p>{tr("Загрузка категорий…")}</p>
          : choices.length === 0 ? <div className="pocket-first">
            <label htmlFor="first-category">{tr("Название первой категории")}</label>
            <div><input id="first-category" placeholder={expense ? tr("Например, продукты") : tr("Например, зарплата")} maxLength={80}
              value={firstName} onChange={e => setFirstName(e.target.value)} />
              <button type="button" disabled={!firstName.trim()} onClick={addFirstCategory}>{tr("Добавить")}</button></div>
          </div>
          : <div className="pocket-chips">{choices.map(c => (
            <CategoryChoice key={c.id} category={c} selected={c.id === selected?.id} mobile
              onSelect={() => { setCategoryId(c.id); setError(''); }} />
          ))}</div>}
      </fieldset>
      <fieldset className="pocket-fields pocket-detail" disabled={busy}>
        {expense ? <PersonRail persons={persons} selected={recipient} onSelect={setPersonId} /> : <label>{tr("Источник дохода")}<select value={sourceId} onChange={e => setSourceId(e.target.value)}>
          <option value="">{tr("Не указан")}</option>{sources.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label>}
        <label>{tr("Комментарий")}<textarea maxLength={4000} rows={1} value={comment}
          placeholder={tr("Необязательно")} onChange={e => setComment(e.target.value)} /></label>
      </fieldset>
      {amount && !validAmount && <p className="pocket-error">{tr("Введите положительную сумму с точностью до копейки.")}</p>}
      {imported && duplicate === key && <p className="bank-warning" role="alert">{tr("В этот день уже есть запись на ту же сумму. Добавляйте её только в случае второй операции.")}</p>}
      {imported && <button className="pocket-save" disabled={busy || !selected || !validAmount}>
        {busy ? tr("Записываем…") : imported ? duplicate === key ? tr("Добавить ещё одну запись") : tr("Подтвердить и записать") :
          expense ? tr("Записать расход") : tr("Записать доход")} <span aria-hidden="true">→</span>
      </button>}
    </form>{editReceipt && receipt && <ExpenseEditor item={receipt} categories={categories ?? []} persons={persons}
      onClose={() => setEditReceipt(false)} onSaved={updated => { setReceipt(updated); setEditReceipt(false); onSaved(); }} />}</>
  );
}
