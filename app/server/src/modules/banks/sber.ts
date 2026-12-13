import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { isDateStr, kopeksFromNumeric, type FlowKind } from '@msave/shared';

// Профиль Банка России для счетов физлиц v2.0.0 (ОД-2894). Конкретный профиль
// Сбера нужно сверить с банком при допуске. В приложении публичного маршрута нет.
// Транспорт связывает сессию одного владельца с его согласием, адресом банка
// и сертификатами. Адаптер не принимает URL, логин или токен из браузера.
export type AuthorizedGet = (
  path: string, headers: Readonly<Record<string, string>>,
) => Promise<{ status: number; json(): Promise<unknown> }>;

const prefix = '/open-banking/v2.0/aisp-pe';
const id = z.string().regex(/^[a-zA-Z0-9-]{1,40}$/);
const timestamp = z.string().datetime({offset:true})
  .refine(s => isDateStr(s.slice(0,10)) && Number.isFinite(Date.parse(s)));
const amount = z.object({amount:z.string(),currency:z.string()});
const direction = z.enum(['Credit','Debit']);
const account = z.object({accountId:id,status:z.string(),accountType:z.string(),currency:z.string()});
const balance = z.object({
  accountId:id, type:z.string(), Amount:amount, creditDebitIndicator:direction, dateTime:timestamp,
});
const transaction = z.object({
  accountId:id, transactionId:id, status:z.string(), Amount:amount.optional(),
  creditDebitIndicator:direction, bookingDateTime:timestamp, BankTransactionCode:z.string(),
});
const envelope = z.object({
  Data:z.record(z.unknown()),
  Links:z.object({next:z.string().optional()}).optional(),
  Meta:z.object({totalPages:z.number().int().nonnegative().optional()}).optional(),
});
const invalid = () => new Error('Не удалось проверить ответ банка. Операции не импортированы.');

async function readPages<T>(
  get:AuthorizedGet, resource:string, field:'Account'|'Balance'|'Transaction',
  schema:z.ZodType<T>, filters:Record<string,string>={},
): Promise<T[]> {
  const rows:T[]=[];
  const params=new URLSearchParams(filters);
  const visited=new Set<string>();
  for (let page=1;page<=100;page++) {
    const path=prefix+resource+(params.size?'?'+params.toString():'');
    if (visited.has(path)) throw invalid();
    visited.add(path);
    const response=await get(path,{'Accept':'application/json','x-fapi-interaction-id':randomUUID()})
      .catch(()=>{throw new Error('Нет связи с банком.');});
    if (response.status===401 || response.status===403) throw new Error('Проверьте доступ к счёту и согласие в банке.');
    if (response.status!==200) throw new Error('Банк не предоставил данные.');
    const parsed=envelope.safeParse(await response.json().catch(()=>null));
    if (!parsed.success) throw invalid();
    const {Data,Links,Meta}=parsed.data;
    // По разделам 13.2.20 и 13.2.21 пустой Data может не содержать массива.
    const items=z.array(schema).safeParse(Object.keys(Data).length===0 ? [] : Data[field]);
    if (!items.success) throw invalid();
    for (const row of items.data) rows.push(row);
    const count=Meta?.totalPages;
    if (!Links?.next) {
      if (count!==undefined && count!==page && !(page===1 && !count && !rows.length)) throw invalid();
      return rows;
    }
    if (count===undefined || page>=count) throw invalid();
    // Из ссылки берём только номер страницы. Нельзя отправить авторизацию на чужой
    // адрес или изменить выбранные пользователем счёт и период.
    let next:URL;
    try { next=new URL(Links.next,'https://local.invalid'+prefix+resource); } catch { throw invalid(); }
    const numbers=next.searchParams.getAll('page');
    if (next.pathname!==prefix+resource || numbers.length!==1 || !/^[1-9]\d{0,8}$/.test(numbers[0]!)) throw invalid();
    params.set('page',numbers[0]!);
  }
  throw invalid();
}

function rubles(value:z.infer<typeof amount> | undefined) {
  // Отбрасываем только нули за пределами двух дробных знаков.
  if (!value || value.currency!=='RUB' || !/^\d{1,15}\.\d{2}0{0,2}$/.test(value.amount)) return null;
  const result=kopeksFromNumeric(value.amount);
  return Number.isSafeInteger(result) && result<1e14 ? result : null;
}

const selfTransfers=new Set(['ObTransferMe2me','ObTransferMe2meBySBP','ObAutoTransferMe2me']);
const finalStatuses=new Set(['AcceptedCreditSettlementCompleted','AcceptedSettlementCompleted']);
function label(code:string,kind:FlowKind) {
  if (code.endsWith('Refund')) return {merchant:'Возврат',hint:'refund'};
  if (code.includes('Transfer') && code!=='ObTransferFee') return {merchant:'Перевод',hint:'transfer'};
  if (code==='ObSalaryAdding' && kind==='income') return {merchant:'Зарплата',hint:'salary'};
  if (code==='ObTransferFee') return {merchant:'Комиссия',hint:''};
  if (['ObPayment','ObPaymentByQr','ObPaymentByQrSBP'].includes(code)) return {merchant:'Покупка',hint:''};
  return {merchant:kind==='income'?'Поступление':'Списание',hint:''};
}

export interface SberCandidate {
  id:string; bank:'sber'; source:'api'; date:string; at:number;
  kind:FlowKind; amountKopeks:number; merchant:string; hint:string;
}

// Только предпросмотр одного счёта после согласия. Без проведения операций,
// передачи ИИ, сохранения номеров карт, ФИО и назначения платежа.
export async function previewSberAccount(get:AuthorizedGet, options:{
  owner:string; accountId:string; from:string; to:string; includeBalance?:boolean;
}) {
  const {owner,accountId,from,to}=options;
  if (!owner || !id.safeParse(accountId).success || !timestamp.safeParse(from).success ||
      !timestamp.safeParse(to).success || Date.parse(from)>Date.parse(to)) {
    throw new Error('Проверьте счёт и границы периода.');
  }
  const start=Date.parse(from), end=Date.parse(to);
  const accounts=await readPages(get,'/accounts','Account',account);
  if (!accounts.some(a=>a.accountId===accountId && a.status==='Enabled' &&
      a.accountType==='Personal' && a.currency==='RUB')) {
    throw new Error('Выбранный личный рублёвый счёт недоступен.');
  }
  const path='/accounts/'+accountId;
  const balances=options.includeBalance ? await readPages(get,path+'/balances','Balance',balance) : [];
  // Сохраняем тип остатка. Банковский остаток не меняет накопительный показатель бюджета.
  const snapshots=balances.map(row=>{
    const value=rubles(row.Amount);
    if (row.accountId!==accountId || value===null) throw invalid();
    return {type:row.type,at:row.dateTime,amountKopeks:row.creditDebitIndicator==='Debit'?-value:value};
  });
  const items=await readPages(get,path+'/transactions','Transaction',transaction,{
    fromBookingDateTime:from,toBookingDateTime:to,
  });
  const skipped={unsettled:0,selfTransfers:0,amount:0,duplicates:0,outsidePeriod:0};
  const unique=new Map<string,SberCandidate>();
  for (const row of items) {
    if (row.accountId!==accountId) throw invalid();
    const at=Date.parse(row.bookingDateTime);
    if (at<start || at>end) {skipped.outsidePeriod++;continue;}
    if (!finalStatuses.has(row.status)) {skipped.unsettled++;continue;}
    if (selfTransfers.has(row.BankTransactionCode)) {skipped.selfTransfers++;continue;}
    const amountKopeks=rubles(row.Amount);
    if (!amountKopeks) {skipped.amount++;continue;}
    const kind=row.creditDebitIndicator==='Credit'?'income':'expense';
    const hash=createHash('sha256').update(JSON.stringify(['sber',owner,accountId,row.transactionId])).digest('base64url');
    const previous=unique.get(hash);
    if (previous) {
      if (previous.amountKopeks!==amountKopeks || previous.kind!==kind || previous.at!==at) throw invalid();
      skipped.duplicates++;
      continue;
    }
    // Дата бухгалтерской записи на стороне банка, без сдвига при переводе в UTC.
    unique.set(hash,{id:hash,bank:'sber',source:'api',kind,amountKopeks,at,
      date:row.bookingDateTime.slice(0,10),...label(row.BankTransactionCode,kind)});
  }
  return {pending:[...unique.values()],snapshots,skipped};
}
