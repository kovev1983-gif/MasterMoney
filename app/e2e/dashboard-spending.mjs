import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';

const base = 'http://127.0.0.1:5390';
const browser = await chromium.launch({channel:'chrome'});
try {
  const context = await browser.newContext({viewport:{width:320,height:740}, locale:'ru-RU', userAgent:'MoneySaveAndroid/3'});
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date('2027-02-07T12:00:00+03:00'));
  let token;
  async function api(path, data, method = 'POST') {
    const res = await context.request.fetch(base+path, {method, data, headers:token ? {Authorization:'Bearer '+token} : {}});
    assert.ok(res.ok(),path+' '+res.status());
    return res.json();
  }
  const id = randomUUID();
  token = (await api('/api/auth/register',{login:id,email:id+'@example.invalid',name:'Демо',password:id,passwordRepeat:id})).accessToken;
  const {category} = await api('/api/classifier/categories',{kind:'expense',name:'Еда',color:'#146d68',importance:'normal',symbolId:null});
  const {category:salary} = await api('/api/classifier/categories',{kind:'income',name:'Зарплата',color:'#146d68',importance:'normal',symbolId:null});
  const monthly = {kind:'expense',periodKind:'month',validFrom:'2027-02-01',validTo:'2027-02-28'};
  const {budget:general} = await api('/api/budgets',{...monthly,amountKopeks:4000000});
  const operation = {kind:'expense',categoryId:category.id,post:true,amountKopeks:16900,date:'2027-02-07'};
  const {operation:first} = await api('/api/operations',operation);
  await api('/api/operations',{...operation,date:'2027-02-20',amountKopeks:1000000});
  await api('/api/operations',{...operation,date:'2027-01-10',amountKopeks:5000});
  await api('/api/operations',{...operation,kind:'income',categoryId:salary.id,date:'2027-01-05',amountKopeks:100000});
  await api('/api/operations',{...operation,kind:'income',categoryId:salary.id,amountKopeks:20000});
  await api('/api/operations',{...operation,kind:'income',categoryId:salary.id,amountKopeks:12345,post:false});
  const card = page.getByRole('article',{name:'Еда',exact:true});
  const amount = card.locator('.expense-budget-amount');
  const estimate = card.locator('.expense-budget-legend div').filter({has:page.getByText('Прогноз',{exact:true})}).locator('dd');
  async function assertCard(spent,end,state,scope) {
    await card.waitFor();
    assert.equal((await amount.innerText()).replace(/\s/g,''),spent+'₽из'+scope);
    assert.equal((await estimate.innerText()).replace(/\s/g,''),end+'₽');
    assert.equal(await card.getAttribute('data-state'),state);
    const positions = await card.locator('.expense-budget-scale').evaluate(el => {
      const plan=el.querySelector('.expense-budget-limit'), forecast=el.querySelector('.expense-budget-estimate');
      const fact=el.querySelector('.expense-budget-spent'), box=el.getBoundingClientRect();
      const radius=box.height/2;
      function inside(x,y) {
        const centerX=Math.max(box.left+radius,Math.min(x,box.right-radius));
        return Math.hypot(x-centerX, y-(box.top+radius))<=radius+0.1;
      }
      const marksInside=[plan,forecast].every(line=>{
        const bounds=line.getBoundingClientRect(), tip=getComputedStyle(line,'::after');
        const halfW=parseFloat(tip.width)/2, halfH=parseFloat(tip.height)/2;
        const cy=(bounds.top+bounds.bottom)/2;
        return [bounds.right-halfW,bounds.right+halfW].every(x=>[cy-halfH,cy+halfH].every(y=>inside(x,y)));
      });
      const sheet=el.closest('article');
      const color=n=>getComputedStyle(n).backgroundColor;
      return {plan:parseFloat(plan.style.width), forecast:parseFloat(forecast.style.width), fact:parseFloat(fact.style.width),
        fill:color(fact), budgetColor:color(plan), forecastColor:color(forecast), marksInside,
        keysMatch:color(plan)===color(sheet.querySelector('.limit-key')) && color(forecast)===color(sheet.querySelector('.forecast-key'))};
    });
    assert.equal(positions.fill, state==='over'?'rgb(179, 51, 57)':'rgb(21, 113, 88)');
    assert.equal(positions.budgetColor,'rgb(71, 118, 175)');
    assert.equal(positions.forecastColor,'rgb(133, 84, 174)');
    assert.ok(positions.keysMatch && positions.marksInside);
    return positions;
  }
  await page.goto(base+'/mobile/dashboard');
  const below = await assertCard('169','676','within','40000₽общегобюджета');
  assert.equal(await page.getByRole('heading', {name:'Дашборд', exact:true}).count(), 0);
  const cash = page.getByRole('region',{name:'Остаток денег'});
  const balance = cash.locator(':scope > strong');
  assert.equal((await balance.innerText()).replace(/\s/g,''),'981₽');
  assert.equal((await cash.getByText('На начало месяца').innerText()).replace(/\s/g,''),'Наначаломесяца950₽');
  assert.equal(await cash.locator('time').getAttribute('datetime'),'2027-02-07');
  assert.ok(below.fact < below.forecast && below.forecast < below.plan);
  const periods = page.getByRole('group',{name:'Периоды дашборда'});
  const current = periods.getByRole('button',{name:'Февраль 2027',exact:true});
  assert.equal(await current.locator('b').innerText(),'февр.');
  assert.equal(await current.locator('small').innerText(),'2027');
  const size = await current.boundingBox();
  assert.equal(size.width,size.height);
  const march = periods.getByRole('button',{name:'Март 2027',exact:true});
  await periods.evaluate(el => {el.scrollLeft+=60;});
  await periods.locator('[data-from="2027-03-01"][aria-pressed=true]').waitFor();
  await page.getByText('За этот период расходов и лимитов нет.').waitFor();
  assert.equal((await balance.innerText()).replace(/\s/g,''),'981₽');
  const january = periods.getByRole('button',{name:'Январь 2027',exact:true});
  await january.click();
  await cash.locator('time[datetime="2027-01-31"]').waitFor();
  assert.equal((await balance.innerText()).replace(/\s/g,''),'950₽');
  assert.equal((await cash.getByText('На начало месяца').innerText()).replace(/\s/g,''),'Наначаломесяца0₽');
  await periods.getByRole('button',{name:'Декабрь 2026',exact:true}).click();
  await cash.locator('time[datetime="2026-12-31"]').waitFor();
  assert.equal((await balance.innerText()).replace(/\s/g,''),'0₽');
  await current.click();
  await card.waitFor();
  await card.getByRole('button',{name:'Задать лимит категории'}).click();
  const editor = page.getByRole('dialog');
  assert.equal(await editor.getByLabel('Месяц начала').inputValue(),'2027-02');
  assert.equal(await editor.getByLabel('Срок действия, периодов').inputValue(),'1');
  await editor.locator('input[inputmode=decimal]').fill('28000');
  await editor.getByRole('button',{name:'Сохранить'}).click();
  await amount.getByText(/из 28\s000 ₽/).waitFor();
  const {budgets} = await api('/api/budgets',undefined,'GET');
  const own = budgets.find(b=>b.categoryId===category.id);
  assert.equal(own.proportional,false); assert.equal(own.validTo,monthly.validTo);
  assert.ok(budgets.some(b=>b.id===general.id && b.amountKopeks===4000000));
  async function changeSpent(value) {
    await api('/api/operations/'+first.id,{amountKopeks:value},'PATCH');
    await page.reload(); await card.waitFor();
  }
  await changeSpent(2000000);
  const above = await assertCard('20000','80000','risk','28000₽');
  assert.equal((await balance.innerText()).replace(/\s/g,''),'−18850₽');
  assert.ok(above.fact < above.plan && above.plan < above.forecast);
  await changeSpent(2800000);
  await assertCard('28000','112000','risk','28000₽');
  await changeSpent(2800001);
  await assertCard('28000,01','112000,04','over','28000₽');
  await api('/api/budgets/'+own.id,{proportional:true},'PATCH');
  await changeSpent(700000);
  await assertCard('7000','28000','within','28000₽');
  await changeSpent(700001);
  await assertCard('7000,01','28000,04','over','28000₽');
  await card.getByText(/План на сегодня превышен/).waitFor();
  await page.goto(base+'/report');
  await assertCard('7000,01','28000,04','over','28000₽');
  assert.equal((await page.locator('.header__stats .stat').first().innerText()).replace(/\s/g,''),'Остатокденег−5850,01₽');
  const priorIncome = await api('/api/operations',{...operation,kind:'income',categoryId:salary.id,date:'2026-12-31',amountKopeks:12345});
  const feb = '/api/report?today=2027-02-07&anchor=2027-02-01&period=month';
  assert.deepEqual((await api(feb,undefined,'GET')).periodBalance,{asOf:'2027-02-07',openingKopeks:107345,closingKopeks:-572656});
  await api('/api/operations/'+priorIncome.operation.id,{date:'2027-02-08'},'PATCH');
  assert.deepEqual((await api(feb,undefined,'GET')).periodBalance,{asOf:'2027-02-07',openingKopeks:95000,closingKopeks:-585001});
  await page.goto(base+'/mobile/dashboard');
  for (const kind of ['week','quarter','year','month']) {
    await page.getByLabel('Выбрать период').selectOption(kind);
    const old = await periods.locator('button[aria-pressed=true]').getAttribute('data-from');
    await periods.evaluate(el=>{el.scrollLeft=el.scrollWidth;});
    await page.waitForFunction(from=>document.querySelector('.period-rail [aria-pressed=true]')?.getAttribute('data-from')>from,old);
    const last = await periods.locator('button[aria-pressed=true]').getAttribute('data-from');
    await periods.evaluate(el=>{el.scrollLeft=0;});
    await page.waitForFunction(from=>document.querySelector('.period-rail [aria-pressed=true]')?.getAttribute('data-from')<from,last);
  }
  console.log('Budget scope, visible forecast, both warning modes and boundaries, future transactions, desktop and bi-directional period rail: OK');
} finally {await browser.close();}
