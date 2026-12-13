import { tr, language } from './i18n/index.ts';
import { useSyncExternalStore } from 'react';
import { isDateStr, type Category, type FlowKind } from '@msave/shared';

export const banks = [
  {id:'sber',get name() { return tr("СберБанк"); },get letter() { return language() === 'en' ? 'S' : 'С'; }},
  {id:'tbank',get name() { return tr("Т-Банк"); },get letter() { return tr("Т"); }},
  {id:'alfa',get name() { return tr("Альфа-Банк"); },get letter() { return tr("А"); }},
  {id:'vtb',get name() { return tr("ВТБ"); },get letter() { return tr("В"); }},
] as const;
export type BankId = typeof banks[number]['id'];
export type ImportMode = 'both' | FlowKind;
export interface BankItem {
  id: string;
  bank: BankId;
  date: string;
  at: number;
  amountKopeks: number;
  kind: FlowKind;
  merchant: string;
  hint: string;
}
type BankState = {
  granted: boolean;
  connected: boolean;
  enabled: BankId[];
  pending: BankItem[];
  modes: Partial<Record<BankId,ImportMode>>;
  error?: 'settings'|'storage';
};
type Command = ImportMode | 'enable'|'disable'|'remove'|'reset'|'access'|'status'|'bind'|'logout'|'lock';

export const apkVersion = Number(navigator.userAgent.match(/\bMoneySaveAndroid\/(\d+)/)?.[1] ?? 0);
export const bankName = (id:BankId) => banks.find(b=>b.id===id)?.name ?? '';
const listeners = new Set<() => void>();
let port: MessagePort | null = null;
let state: BankState | null = null;
let account = '';
let locked = true;

function update(next: BankState | null) {
  state = next;
  listeners.forEach(notify => notify());
}

export function bankCommand(action:Command|'language', id='') {
  port?.postMessage(JSON.stringify({action,id}));
}

// После блокировки экрана не передаём список до повторного входа.
export function bankSession(id:string|null, isLocked:boolean) {
  if (apkVersion < 5) return;
  if (!id || isLocked || account!==id) update(null);
  locked = isLocked;
  account = id ?? '';
  if (locked) bankCommand('lock');
  else if (account) bankCommand('bind',account);
  else bankCommand('logout');
}

function validItem(item:BankItem) {
  return item && typeof item.id==='string' && /^[\w-]{43}$/.test(item.id) && bankName(item.bank) &&
    (item.kind==='expense'||item.kind==='income') && Number.isSafeInteger(item.amountKopeks) &&
    item.amountKopeks>0 && item.amountKopeks<1e14 && typeof item.date==='string' && isDateStr(item.date) &&
    Number.isSafeInteger(item.at) && typeof item.merchant==='string' && item.merchant.length<=50 &&
    typeof item.hint==='string';
}

if (apkVersion>=5 && window.top===window) {
  window.addEventListener('message',event=>{
    if (event.data!=='mastermoney.banks.v1' || event.ports.length!==1 ||
        (event.source!==null && event.source!==window) ||
        (event.origin && event.origin!=='null' && event.origin!==location.origin)) return;
    port?.close();
    const channel = event.ports[0]!;
    port=channel;
    channel.onmessage=message=>{
      if (port!==channel || !account || locked || typeof message.data!=='string') return;
      try {
        const data = JSON.parse(message.data);
        if (data.error==='storage' || data.error==='settings') {
          update({enabled:[],pending:[],modes:{},granted:false,connected:false,error:data.error});
          return;
        }
        if (data.account!==account || !Array.isArray(data.enabled) || !Array.isArray(data.pending)) return;
        update({granted:data.granted===true,connected:data.connected===true,enabled:data.enabled,
          modes:data.modes ?? {},pending:data.pending.filter(validItem).reverse()});
      } catch { /* Пропускаем сообщения неподдерживаемой версии. */ }
    };
    if (apkVersion >= 6) bankCommand('language', language());
    if (!locked && account) bankCommand('bind',account);
    else if (!locked) bankCommand('logout');
  });
}

function subscribe(change:()=>void) {
  listeners.add(change);
  return () => {listeners.delete(change);};
}
export function useBanks() {
  return useSyncExternalStore(subscribe,()=>state);
}

const patterns: Record<string, RegExp> = {
  food: /продукт|супермаркет|^еда$|питани/iu,
  transport:/транспорт|такси|проезд/iu,
  health:/аптек|здоров|медицин|лекарств/iu,
  fuel:/бензин|топлив|азс|авто/iu,
  shopping:/маркетплейс|покупки|шопинг/iu,
  cafe:/кафе|рестора|кофе/iu,
  salary:/зарплат|заработ/iu,
};
export function suggestedCategory(item:BankItem,choices:Category[]) {
  const pattern = patterns[item.hint];
  if (!(pattern instanceof RegExp)) return '';
  const matches = choices.filter(c=>!c.archived && c.kind===item.kind && pattern.test(c.name));
  return matches.length===1 ? matches[0]!.id : '';
}
