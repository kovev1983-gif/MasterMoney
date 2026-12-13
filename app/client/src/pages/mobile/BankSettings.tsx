import { tr, locale, formatRub } from '../../shared/i18n/index.ts';
import { useEffect, useState } from 'react';
import { apkVersion, bankCommand, bankName, banks, useBanks, type BankId, type BankItem, type ImportMode } from '../../shared/banks.ts';
import { today } from '../../shared/api/money.ts';
import { Icon } from '../../widgets/AppShell/Icon.tsx';
import { ExpenseEntry } from './ExpenseEntry.tsx';
import './banks.css';

function BankBadge({id}: {id:BankId}) {
  return <span className="bank-badge" data-bank={id} aria-hidden="true">{banks.find(bank=>bank.id===id)?.letter}</span>;
}

function itemTime(item:BankItem) {
  return new Date(item.at).toLocaleString(locale(),{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
}

export function BankSettings() {
  const state = useBanks();
  const [review,setReview] = useState('');
  const [confirm,setConfirm] = useState('');
  const [notice,setNotice] = useState('');
  const [timeout,setTimeoutReached] = useState(false);
  useEffect(()=>{
    const timer = window.setTimeout(()=>setTimeoutReached(true),3000);
    bankCommand('status');
    return ()=>window.clearTimeout(timer);
  },[]);
  const pending = state?.pending ?? [];
  const item = pending.find(row=>row.id===review);
  useEffect(()=>{
    if (review && !item) setReview('');
  },[review,item]);
  useEffect(()=>{
    if (review) window.scrollTo(0,0);
  },[review]);
  const granted=!!state?.granted;
  const enabled=state?.enabled ?? [];
  function remove(id:string,saved:boolean) {
    bankCommand('remove',id);
    setConfirm('');
    setReview('');
    setNotice(saved?tr("Запись добавлена в бюджет"):tr("Уведомление пропущено"));
  }
  function toggle(id:BankId,on:boolean) {
    setNotice('');
    if (!on && pending.some(row=>row.bank===id)) setConfirm(id);
    else { setConfirm(''); bankCommand(on?'enable':'disable',id); }
  }
  if (item) return <div className="bank-settings">
    <button className="bank-return" type="button" onClick={()=>setReview('')}>{tr("← К списку банков")}</button>
    <div className="bank-row bank-summary">
      <BankBadge id={item.bank}/>
      <div><b>{bankName(item.bank)} · {item.merchant}</b><small>{itemTime(item)} {tr("· Время уведомления")}</small></div>
    </div>
    {(item.hint==='transfer' || item.hint==='refund') && <div className="bank-warning">
      {item.hint==='transfer' ? tr("Если это перевод между своими счетами, пропустите его, чтобы не изменить остаток.") :
        tr("Возможный возврат. Проверьте исходную покупку, чтобы не учесть возврат дважды.")}
      <button type="button" onClick={()=>remove(item.id,false)}>{tr("Пропустить")}</button>
    </div>}
    <ExpenseEntry key={item.id} imported={item} today={today()} active corrected={null} revision={0}
      onSaved={()=>remove(item.id,true)}/>
  </div>;

  const unavailable = !state && apkVersion>=5;
  const status = apkVersion===0 ? tr("Для Android") : apkVersion<5 ? tr("Обновите приложение") :
    unavailable ? timeout ? tr("Модуль не подключён") : tr("Проверяем доступ…") :
    state?.error ? tr("Импорт приостановлен") :
    !granted ? tr("Нужен доступ к уведомлениям") : !state?.connected ? tr("Ожидаем подключения Android") :
    enabled.length ? tr("Включено банков · ")+enabled.length+tr(" из 4") : tr("Выберите банки");
  const description = apkVersion===0 ?
    tr("Включите импорт на телефоне в MasterMoney 0.5.0 или новее. После подтверждения операции появятся и здесь, в вашем бюджете.") :
    apkVersion<5 ? tr("Для импорта PUSH-уведомлений нужен MasterMoney 0.5.0 или новее.") :
    unavailable && timeout ? tr("Откройте MasterMoney на основном сайте в приложении для Android.") :
    state?.error==='settings' ? tr("Откройте доступ к уведомлениям для MasterMoney в системных настройках телефона.") :
    state?.error==='storage' ? tr("Не удалось прочитать локальную очередь. Повторите попытку или удалите очередь и настройки банков на этом устройстве.") :
    !granted ? tr("Android выдаёт доступ к уведомлениям всех приложений. MasterMoney обрабатывает только новые уведомления выбранных банков.") :
    tr("Операции остаются на телефоне. В бюджет попадут только подтверждённые записи.");

  return <div className="bank-settings">
    <div className="bank-panel">
      <div className="bank-title"><Icon name="bank"/><strong>{status}</strong></div>
      <p>{description}</p>
      {state && !state.error && <button type="button" onClick={()=>bankCommand('access')}>
        {granted?tr("Управлять доступом"):tr("Открыть настройки Android")}</button>}
      {state?.error && <button type="button" onClick={()=>bankCommand('status')}>{tr("Повторить")}</button>}
    </div>
    {state?.error==='storage' && <button className="btn btn--danger" type="button" onClick={()=>{
      if (window.confirm(tr("Удалить очередь и отключить банки на этом устройстве?"))) bankCommand('reset');
    }}>{tr("Сбросить настройки банков")}</button>}
    {notice && <p role="status" className="bank-notice">{notice}</p>}
    {pending.length>0 && <section>
      <h3>{tr("На проверку ·")} {pending.length}</h3>
      <div className="bank-list">{pending.map(row=>
        <div className="bank-source" key={row.id}>
          <button className="bank-row bank-select" type="button" onClick={()=>{setConfirm('');setNotice('');setReview(row.id);}}>
            <BankBadge id={row.bank}/>
            <div><b>{row.merchant}</b><small>{bankName(row.bank)} · {itemTime(row)}</small></div>
            <strong data-kind={row.kind}>{row.kind==='income'?'+':'−'}{formatRub(row.amountKopeks,row.amountKopeks%100!==0)} ₽</strong>
            <span aria-hidden="true">›</span>
          </button>
          <div className="bank-actions">
            <button type="button" onClick={()=>remove(row.id,false)}>{tr("Пропустить")}</button>
            <button type="button" onClick={()=>{setConfirm('');setReview(row.id);}}>{tr("Проверить")}</button>
          </div>
        </div>)}</div>
    </section>}
    <section>
      <h3>{tr("Банки на телефоне")}</h3>
      <div className="bank-list">{banks.map(bank=>{
        const on=enabled.includes(bank.id);
        const detail = !state ? tr("Доступно в Android") : on ? !granted ? tr("Нет доступа") :
          state.connected ? tr("На проверку") : tr("Ожидание подключения") : tr("Выключено");
        const modeVisible=on && granted && state?.connected && confirm!==bank.id;
        return <div className="bank-source" key={bank.id}>
          <div className="bank-row bank-choice">
            <BankBadge id={bank.id}/>
            <div className="bank-choice-name">
              <label htmlFor={'bank-'+bank.id}><b>{bank.name}</b></label>
              {modeVisible ? <select className="bank-mode" aria-label={tr("Операции · ")+bank.name}
                value={state.modes[bank.id] ?? 'both'} onChange={e=>bankCommand(e.target.value as ImportMode,bank.id)}>
                <option value="both">{tr("Расходы и доходы")}</option>
                <option value="expense">{tr("Только расходы")}</option>
                <option value="income">{tr("Только доходы")}</option>
              </select> : <small>{detail}</small>}
            </div>
            <input id={'bank-'+bank.id} type="checkbox" className="tab-switch" role="switch" aria-label={bank.name}
              aria-checked={on} checked={on} disabled={(!granted && !on) || !!state?.error}
              onChange={e=>toggle(bank.id,e.target.checked)}/>
          </div>
          {confirm===bank.id && <div className="bank-warning">
            {tr("Отключить")} {bank.name} {tr("и удалить его непроверенные операции?")}
            <div className="bank-actions">
              <button type="button" onClick={()=>setConfirm('')}>{tr("Отмена")}</button>
              <button type="button" onClick={()=>{bankCommand('disable',bank.id);setConfirm('');}}>{tr("Отключить")}</button>
            </div>
          </div>}
        </div>;
      })}</div>
    </section>
    <div className="bank-info"><Icon name="lock"/><p>{tr("Только новые PUSH в рублях. СМС, пароли, коды и история счёта не импортируются. Не все операции сопровождаются уведомлениями.")}</p></div>
    <details className="bank-help">
      <summary>{tr("Как настраивать и проверять")}</summary>
      <p>{tr("Включите PUSH об операциях в приложении банка. В MasterMoney откройте настройки Android, разрешите доступ к уведомлениям и вернитесь к списку. Включите нужные банки и выберите виды операций.")}</p>
      <p>{tr("При поступлении уведомления на экране «Запись» появится ссылка на проверку. Проверьте сумму, дату и категорию. Переводы между своими счетами пропускайте.")}</p>
      <p>{tr("В зашифрованной очереди хранятся до 100 операций за 30 дней. При выходе из аккаунта очередь очищается и импорт отключается. Само разрешение можно отозвать в настройках Android.")}</p>
    </details>
  </div>;
}
