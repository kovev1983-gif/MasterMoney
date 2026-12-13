import { describe, expect, it } from 'vitest';
import { previewSberAccount, type AuthorizedGet } from '../src/modules/banks/sber.js';

const scope = {
  owner: 'owner-1', accountId: 'account-2',
  from: '2026-12-01T00:00:00+03:00', to: '2026-12-13T23:59:59+03:00',
};
const personal = { accountId:scope.accountId, status:'Enabled', currency:'RUB', accountType:'Personal' };
const entry = {
  accountId:scope.accountId, transactionId:'id-1', Amount:{amount:'169.0100', currency:'RUB'},
  status:'AcceptedSettlementCompleted', creditDebitIndicator:'Debit', BankTransactionCode:'ObPayment',
  bookingDateTime:'2026-12-01T00:03:00+03:00',
};
function ok(body:unknown) { return {status:200, json:async()=>body}; }
function reader(transactions:unknown[]):AuthorizedGet {
  return async path => path.endsWith('/accounts') ?
    ok({Data:{Account:[personal]}}) : ok({Data:{Transaction:transactions}});
}

describe('Личный счёт, предварительная обработка выписки v2.0 для Сбера', () => {
  it('сохраняет дату банка и копейки, исключает исходный текст и данные карты', async () => {
    const result = await previewSberAccount(reader([{
      ...entry, transactionInformation:'не раскрывать', CardTransaction:{PAN:'1111'},
      InstructedAmount:{amount:'799.00',currency:'RUB'}, ChargeAmount:{amount:'2.00',currency:'RUB'},
    }]), scope);
    expect(result.pending).toHaveLength(1);
    expect(result.pending[0]).toEqual({
      bank:'sber', source:'api', id:expect.stringMatching(/^[\w-]{43}$/), merchant:'Покупка', hint:'',
      date:'2026-12-01', at:Date.parse(entry.bookingDateTime), amountKopeks:16901, kind:'expense',
    });
    expect(result.snapshots).toEqual([]);
  });

  it('различает владельцев и одинаковые платежи с разными идентификаторами', async () => {
    const get = reader([entry, entry, {...entry, transactionId:'id-2'}]);
    const first = await previewSberAccount(get,scope);
    const retry = await previewSberAccount(get,scope);
    const other = await previewSberAccount(get,{...scope,owner:'owner-2'});
    expect(first.pending).toHaveLength(2);
    expect(first.pending[0]!.id).not.toBe(first.pending[1]!.id);
    expect(first.skipped.duplicates).toBe(1);
    expect(first).toEqual(retry);
    expect(first.pending[0]!.id).not.toBe(other.pending[0]!.id);
  });

  it('не выбирает произвольно одну из двух конфликтующих записей', async () => {
    await expect(previewSberAccount(reader([entry,{...entry,creditDebitIndicator:'Credit'}]),scope))
      .rejects.toThrow('проверить ответ');
  });

  it('оставляет переводы и возвраты на проверку, исключает движения между своими счетами', async () => {
    const codes=['ObTransferMe2me','ObTransferMe2meBySBP','ObAutoTransferMe2me','ObTransferBySBP','ObPaymentRefund'];
    const result = await previewSberAccount(reader(codes.map(code=>({
      ...entry, BankTransactionCode:code, transactionId:code, creditDebitIndicator:'Credit',
      status:'AcceptedCreditSettlementCompleted',
    }))),scope);
    expect(result.pending.map(p=>p.hint)).toEqual(['transfer','refund']);
    expect(result.skipped.selfTransfers).toBe(3);
  });

  it('пропускает незавершённые, отклонённые, не относящиеся к периоду и непригодные суммы', async () => {
    const result = await previewSberAccount(reader([
      {...entry,status:'AcceptedSettlementInProcess'}, {...entry,status:'Rejected'},
      {...entry,status:'AcceptedWithoutPosting'}, {...entry,bookingDateTime:'2026-12-14T02:00:00+03:00'},
      {...entry,Amount:undefined}, {...entry,Amount:{currency:'USD',amount:'125.00'}},
      ...['0.00','1000000000000.00','1.001','-1.00'].map(amount=>({...entry,Amount:{currency:'RUB',amount}})),
    ]),scope);
    expect(result.pending).toEqual([]);
    expect(result.skipped).toMatchObject({unsettled:3, outsidePeriod:1, amount:6});
  });

  it('допускает отсутствие массива в пустом ответе', async () => {
    const result=await previewSberAccount(async path=>path.endsWith('/accounts') ?
      ok({Data:{Account:[personal]}}) : ok({Data:{},Meta:{totalPages:0}}),scope);
    expect(result.pending).toEqual([]);
  });

  it.each([401,403])('останавливается при отказе %s, тело ответа остаётся закрытым',async status=>{
    let opened=false;
    const get:AuthorizedGet=async()=>({status,json:async()=>{opened=true;return null;}});
    await expect(previewSberAccount(get,scope)).rejects.toThrow('согласие');
    expect(opened).toBe(false);
  });

  it('не запрашивает данные недоступного счёта',async()=>{
    const calls:string[]=[];
    const get:AuthorizedGet=async path=>{
      calls.push(path);
      return ok({Data:{Account:[{...personal,status:'Disabled'},{...personal,accountId:'another'}]}});
    };
    await expect(previewSberAccount(get,scope)).rejects.toThrow('недоступен');
    expect(calls).toEqual(['/open-banking/v2.0/aisp-pe/accounts']);
    await expect(previewSberAccount(reader([{...entry,accountId:'another'}]),scope)).rejects.toThrow('проверить ответ');
  });

  it('отклоняет неподходящий период и путь до обращения к банку',async()=>{
    let called=false;
    const get:AuthorizedGet=async()=>{called=true; return ok({});};
    await expect(previewSberAccount(get,{...scope,accountId:'../other'})).rejects.toThrow('Проверьте');
    await expect(previewSberAccount(get,{...scope,from:'2026-12-14T05:00:00Z'})).rejects.toThrow('Проверьте');
    expect(called).toBe(false);
  });

  it('не выдаёт усечённую выписку и не раскрывает детали транспортной ошибки',async()=>{
    await expect(previewSberAccount(async path=>path.endsWith('/accounts') ?
      ok({Data:{Account:[personal]}}) : ok({Data:{Transaction:[entry]},Meta:{totalPages:2}}),scope))
      .rejects.toThrow('проверить ответ');
    await expect(previewSberAccount(async()=>{throw new Error('private');},scope))
      .rejects.toThrowError(/^Нет связи с банком\.$/);
  });
});
