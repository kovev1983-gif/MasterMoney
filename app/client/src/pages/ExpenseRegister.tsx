import { tr, displayDate, locale, formatRub } from '../shared/i18n/index.ts';
import { useEffect, useMemo, useState } from 'react';
import { isDateStr, kopeksFromInput, type Category, type Operation, type Person } from '@msave/shared';
import { classifierApi, operationsApi, today, type OperationInput } from '../shared/api/money.ts';
import { operationToForm } from '../features/operations/OperationForm.tsx';
import { SlideOver } from '../widgets/SlideOver/SlideOver.tsx';
import { Icon } from '../widgets/AppShell/Icon.tsx';

function LedgerTotal({items}: {items:Operation[]}) {
  const days = [0,0,0,0,0,0,0];
  const cutoff = today();
  let total = 0;
  let count = 0;
  let future = 0;
  for (const item of items) {
    if (item.status !== 'posted') continue;
    if (item.date > cutoff) { future += item.amountKopeks; continue; }
    const index = (new Date(item.date).getUTCDay()+6) % 7;
    days[index] = days[index]! + item.amountKopeks;
    total += item.amountKopeks;
    count++;
  }
  if (!count) return null;
  const peak = Math.max(1,...days);
  return <div className="mm-ledger">
    <div>{tr("Расходы на")} {displayDate(cutoff)}<b>{formatRub(total,total % 100 !== 0)} ₽</b>
      {future > 0 && <small>{tr("Будущие записи ·")} {formatRub(future,future % 100 !== 0)} ₽</small>}</div>
    <div role="img" aria-label={tr("Сумма расходов по дням недели")}>
      {[tr("Пн"),tr("Вт"),tr("Ср"),tr("Чт"),tr("Пт"),tr("Сб"),tr("Вс")].map((label,i) =>
        <span key={label} title={label+' · '+formatRub(days[i]!,true)+' ₽'}>
          <i style={{height:Math.round(34*days[i]!/peak)+'px'}} data-peak={days[i]===peak}/>{label}
        </span>)}
    </div>
  </div>;
}

export function ExpenseRegister({ onSaved }: { onSaved?: (op:Operation) => void }) {
  const [items, setItems] = useState<Operation[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [persons, setPersons] = useState<Person[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, reload] = useState(0);
  const [query, setQuery] = useState('');
  const [month, setMonth] = useState('');
  const [limit, setLimit] = useState(50);
  const [editing, setEditing] = useState<Operation | null>(null);
  useEffect(() => {
    let live = true;
    setError(''); setLoading(true);
    Promise.all([operationsApi.list({kind:'expense'}), classifierApi.categories(), classifierApi.persons()])
      .then(([list, cats, people]) => {
        if (!live) return;
        setItems(list.operations); setCategories(cats.categories); setPersons(people.persons);
      }).catch(() => { if (live) setError(tr("Не удалось загрузить расходы.")); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [revision]);
  const names = useMemo(() => new Map(categories.map(c => [c.id,c])), [categories]);
  const people = useMemo(() => new Map(persons.map(p => [p.id,p.name])), [persons]);
  const search = query.trim().toLocaleLowerCase(locale());
  const filtered = items.filter(o => {
    if (month && !o.date.startsWith(month)) return false;
    const text = [names.get(o.categoryId)?.name, people.get(o.personId ?? ''), o.comment, o.date,
      displayDate(o.date), formatRub(o.amountKopeks,true), o.amountKopeks / 100].join(' ').toLocaleLowerCase(locale());
    return !search || text.includes(search);
  });
  return <section className="expense-register" aria-label={tr("Реестр расходов")}>
    <div className="register-filters">
      <label className="field">{tr("Поиск расходов")}<input type="search" value={query} placeholder={tr("Категория, человек или комментарий")}
        onChange={e => { setQuery(e.target.value); setLimit(50); }} /></label>
      <label className="field">{tr("Месяц")}<input type="month" value={month} onChange={e => { setMonth(e.target.value); setLimit(50); }} /></label>
      {month && <button className="btn btn--ghost" type="button" onClick={() => setMonth('')}>{tr("За всё время")}</button>}
    </div>
    {error ? <p role="alert">{error} <button onClick={() => reload(n => n + 1)}>{tr("Повторить")}</button></p> :
      loading ? <p>{tr("Загрузка расходов…")}</p> : !filtered.length ? <p>{items.length ? tr("По вашему запросу расходов нет.") : tr("Расходов пока нет.")}</p> :
      <><LedgerTotal items={filtered}/>
      <div className="register-list">{filtered.slice(0,limit).map(o => {
        const cat = names.get(o.categoryId);
        return <button key={o.id} className="register-row" type="button" onClick={() => setEditing(o)}>
          <span className="register-icon" aria-hidden="true" style={{color:cat?.color}}>{cat?.glyph || '₽'}</span>
          <span className="register-detail"><strong>{cat?.name ?? tr("Расход")}</strong>
            <small>{[displayDate(o.date), people.get(o.personId ?? ''), o.status === 'draft' ? tr("Черновик") : ''].filter(Boolean).join(' · ')}</small>
            {o.comment && <span>{o.comment}</span>}</span>
          <b>{formatRub(o.amountKopeks, o.amountKopeks % 100 !== 0)} ₽</b><span aria-hidden="true"><Icon name="pencil"/></span>
        </button>;})}
        {filtered.length > limit && <button className="btn btn--ghost" onClick={() => setLimit(n => n + 50)}>{tr("Показать ещё")}</button>}
      </div></>}
    {editing && <ExpenseEditor key={editing.id} item={editing} categories={categories} persons={persons}
      onClose={() => setEditing(null)} onSaved={op => {
        setItems(all => all.map(o => o.id === op.id ? op : o).sort((a,b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)));
        setEditing(null); onSaved?.(op);
      }} />}
  </section>;
}

export function ExpenseEditor({item, categories, persons, onClose, onSaved}: {item:Operation; categories:Category[]; persons:Person[];
  onClose:() => void; onSaved:(op:Operation) => void}) {
  const [form, setForm] = useState(() => operationToForm(item));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const amount = kopeksFromInput(form.amountText);
  const valid = amount !== null && amount > 0 && Number.isSafeInteger(amount) && /^\d+(?:[.,]\d{0,2})?$/.test(form.amountText.trim()) && isDateStr(form.date);
  async function save() {
    if (!valid || busy) return;
    const patch: Partial<OperationInput> = {};
    if (item.amountKopeks !== amount) patch.amountKopeks = amount;
    if (item.date !== form.date) patch.date = form.date;
    if (item.categoryId !== form.categoryId) patch.categoryId = form.categoryId;
    if (item.personId !== form.personId) patch.personId = form.personId;
    if (item.comment !== form.comment) patch.comment = form.comment;
    if (!Object.keys(patch).length) { onClose(); return; }
    setError(''); setBusy(true);
    try { onSaved((await operationsApi.update(item.id, patch)).operation); }
    catch (e) { setError(e instanceof Error ? e.message : tr("Не удалось сохранить расход")); setBusy(false); }
  }
  return <SlideOver open title={tr("Изменить расход")} onClose={() => { if (!busy) onClose(); }}
    footer={<button className="btn btn--primary" disabled={busy || !valid} onClick={() => void save()}>{tr("Сохранить")}</button>}>
    <fieldset className="register-edit" disabled={busy}>
      <label className="field">{tr("Сумма, рублей")}<input inputMode="decimal" value={form.amountText} onChange={e => setForm({...form,amountText:e.target.value})} /></label>
      <label className="field">{tr("Дата расхода")}<input type="date" value={form.date} onChange={e => setForm({...form,date:e.target.value})} /></label>
      <label className="field">{tr("Категория")}<select value={form.categoryId} onChange={e => setForm({...form,categoryId:e.target.value})}>
        {categories.filter(c => c.kind === 'expense' && (!c.archived || c.id === item.categoryId)).map(c => <option key={c.id} value={c.id}>{c.glyph} {c.name}</option>)}</select></label>
      <label className="field">{tr("На кого потрачено")}<select value={form.personId ?? ''} onChange={e => setForm({...form,personId:e.target.value || null})}>
        <option value="">{tr("Не указано")}</option>{persons.filter(p => !p.archived || p.id === item.personId).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label className="field">{tr("Комментарий")}<textarea rows={3} maxLength={4000} value={form.comment} onChange={e => setForm({...form,comment:e.target.value})}/></label>
      {error && <p role="alert">{error}</p>}
    </fieldset>
  </SlideOver>;
}
