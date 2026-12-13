// Локальная проверка контракта ЦБ. Используются только синтетические записи.
// Отдельный адрес на loopback, без загрузки .env и подключения к базе.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { formatRub } from '@msave/shared';
import { previewSberAccount, type AuthorizedGet } from '../server/src/modules/banks/sber.js';

const base = '/open-banking/v2.0/aisp-pe/accounts';
const accountId = 'example-account';
const from = '2026-12-01T00:00:00+03:00';
const to = '2026-12-13T23:59:59+03:00';
const bookingDateTime = '2026-12-10T11:32:00+03:00';
const amount = (value:string) => ({amount:value, currency:'RUB'});
const purchase = {
  transactionId:'op1', accountId, Amount:amount('169.00'), creditDebitIndicator:'Debit',
  status:'AcceptedSettlementCompleted', BankTransactionCode:'ObPayment', bookingDateTime,
  valueDateTime:bookingDateTime, InstructedAmount:amount('169.00'),
};
const salary = {
  ...purchase, transactionId:'op2', Amount:amount('85000.00'), InstructedAmount:amount('85000.00'),
  creditDebitIndicator:'Credit', status:'AcceptedCreditSettlementCompleted', BankTransactionCode:'ObSalaryAdding',
};
const calls:string[] = [];
const traceIds = new Set<string>();
const server = createServer((req,res)=>{
  const url = new URL(req.url!, 'http://127.0.0.1');
  const trace = req.headers['x-fapi-interaction-id'];
  const reply = (result:unknown,status=200) => {
    res.writeHead(status,{'Content-Type':'application/json'});
    res.end(JSON.stringify(result));
  };
  if (req.method!=='GET' || req.headers.accept!=='application/json' ||
      typeof trace!=='string' || !/^[a-f0-9-]{36}$/.test(trace) || traceIds.has(trace)) {
    return reply({},400);
  }
  traceIds.add(trace);
  calls.push(url.pathname);
  if (url.pathname===base) {
    return reply({Data:{Account:[{accountId,accountType:'Personal',currency:'RUB',status:'Enabled',
      statusUpdateDateTime:from}]}});
  }
  if (url.pathname===base+'/'+accountId+'/balances') {
    return reply({Data:{Balance:[{accountId,Amount:amount('97120.25'),creditDebitIndicator:'Credit',
      dateTime:to,type:'Expected'}]}});
  }
  if (url.pathname!==base+'/'+accountId+'/transactions' ||
      url.searchParams.get('fromBookingDateTime')!==from || url.searchParams.get('toBookingDateTime')!==to) {
    return reply({},400);
  }
  const page=url.searchParams.get('page');
  if (!page) return reply({
    Data:{Transaction:[purchase,{...purchase,transactionId:'op3',BankTransactionCode:'ObTransferMe2meBySBP'}]},
    Links:{self:url.href, next:'https://unused.invalid'+url.pathname+'?page=2'}, Meta:{totalPages:2},
  });
  if (page!=='2') return reply({},400);
  return reply({
    Data:{Transaction:[purchase,salary,{...purchase,transactionId:'op4',status:'AcceptedSettlementInProcess'}]},
    Meta:{totalPages:2},
  });
});

server.listen(0,'127.0.0.1');
await once(server,'listening');
try {
  const address=server.address();
  assert.ok(address && typeof address!=='string');
  const origin='http://127.0.0.1:'+address.port;
  const get:AuthorizedGet=async(path,headers)=>{
    const url=new URL(path,origin);
    assert.equal(url.origin,origin);
    return fetch(url,{headers,redirect:'error',signal:AbortSignal.timeout(3000)});
  };
  const result=await previewSberAccount(get,{owner:'example-owner',accountId,from,to,includeBalance:true});
  assert.equal(calls.length,4);
  assert.deepEqual(result.pending.map(row=>[row.kind,row.amountKopeks]),[['expense',16900],['income',8500000]]);
  assert.deepEqual(result.skipped,{unsettled:1,selfTransfers:1,amount:0,duplicates:1,outsidePeriod:0});
  assert.equal(result.snapshots[0]!.amountKopeks,9712025);
  console.log('MasterMoney · проверка API личного счёта · 1–13 декабря 2026');
  console.log('Данные вымышлены. Вместо сервера Сбера отвечает локальный тестовый сервер.');
  console.log('Проверены список счетов, остаток и две страницы выписки.');
  console.log('Тестовый остаток отдельно от бюджета — '+formatRub(result.snapshots[0]!.amountKopeks,true)+' ₽.');
  for (const row of result.pending) {
    console.log('На проверку · '+row.date+' · '+row.merchant+' · '+(row.kind==='income'?'+':'−')+formatRub(row.amountKopeks,true)+' ₽');
  }
  console.log('Пропущены перевод между своими счетами, повтор и незавершённая операция.');
  console.log('В бюджет ничего не записано. Подключение к Сберу и выдача согласия не проверялись.');
} finally {
  server.close();
  server.closeAllConnections();
}
