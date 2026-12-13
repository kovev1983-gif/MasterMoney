/** Local QA data for the MasterMoney overview. Optional --shots saves example screens. */
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const gallery = process.argv.includes('--readme');
const images = fileURLToPath(new URL('../../docs/images/',import.meta.url));
const filenames = {
  Запись:'entry', Дашборд:'dashboard', Лимиты:'limits', Прогноз:'forecast', Реестр:'ledger',
  Бюджет:'budget', Настройки:'settings', Спросить:'assistant', Отчёт:'report',
};
if (gallery) await mkdir(images,{recursive:true});

const browser = await chromium.launch({channel:'chrome'});
const base = 'http://127.0.0.1:5390';
try {
  const context = await browser.newContext({
    viewport:{width:390,height:844}, locale:'ru-RU', userAgent:'MoneySaveAndroid/4', timezoneId:'Europe/Moscow',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  await page.clock.setFixedTime(new Date('2026-12-13T12:00:00+03:00'));
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  async function shot(name) {
    if (gallery) {
      await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
      const file = filenames[name.replace('MasterMoney-','')] ?? name;
      const section = file==='forecast' ? '.pocket-breakdown' :
        ['limits','days','months'].includes(file) ? '.mm-insights' : '';
      if (section) await page.locator(section).first().evaluate(el=>{
        window.scrollBy(0,el.getBoundingClientRect().top-12);
      });
      await page.screenshot({path:images+file+'.png',animations:'disabled'});
      if (section) await page.evaluate(()=>window.scrollTo(0,0));
    }
    if (process.argv.includes('--shots')) {
      await page.screenshot({path:'../outputs/'+name+'.png',animations:'disabled'});
    }
  }
  async function fit() {
    const overflow = await page.evaluate(() => [...document.querySelectorAll('html, .pocket, .pocket-content, .mm-pulse, .mm-insights, .mm-switch, .mm-shares, .mm-ledger, .pocket-nav')]
      .filter(el => el.scrollWidth > el.clientWidth + 1).map(el => [el.className,el.scrollWidth,el.clientWidth]));
    assert.deepEqual(overflow,[]);
  }
  let token;
  async function api(path,data) {
    const res = await context.request.fetch(base+'/api/'+path, {
      method:data ? 'POST' : 'GET', data, headers:token ? {Authorization:'Bearer '+token} : {},
    });
    assert.ok(res.ok(),path+' '+res.status());
    return res.json();
  }
  const id = randomUUID();
  token = (await api('auth/register',{login:id,email:id+'@example.invalid',name:'Алексей',password:id,passwordRepeat:id})).accessToken;
  const {symbols} = await api('classifier/symbols');
  const names = ['Продукты','Транспорт','Дом','Досуг','Кафе','Здоровье','Зарплата'];
  const icons = ['🛒','🚕','🏠','🎬','☕','💊','💰'];
  const ids = [];
  for (const [i,name] of names.entries()) {
    const symbol = symbols.find(s=>s.glyph.startsWith(icons[i])) ?? symbols[i];
    const {category} = await api('classifier/categories',{kind:i===6?'income':'expense',name,color:'#4051e8',importance:'normal',symbolId:symbol.id});
    ids.push(category.id);
  }
  for (const [categoryId,amount] of [[null,68000],[ids[0],26000],[ids[1],6500],[ids[3],8000]]) {
    await api('budgets',{kind:'expense',periodKind:'month',categoryId,validFrom:'2026-12-01',validTo:'2026-12-31',amountKopeks:amount*100});
  }
  for (const [day,index,amount] of [[0,6,43600],[1,0,2750],[2,1,1200],[3,6,16000],[3,2,4800],[4,3,1460],[5,0,1230],[6,6,9600],
    [6,4,1900],[7,0,2000],[8,1,1000],[9,6,25500],[9,0,1870],[10,3,3000],[11,1,1350],[12,4,740],[13,0,1290],[13,1,300],[15,0,15000]]) {
    await api('operations',{kind:index===6?'income':'expense',categoryId:ids[index],post:true,
      amountKopeks:amount*100,date:day?'2026-12-'+String(day).padStart(2,'0'):'2026-11-20'});
  }
  await page.goto(base+'/mobile/');
  await page.getByRole('button',{name:'Продукты'}).click();
  await page.locator('#quick-amount').fill('1 250');
  const digits = async el => (await el.innerText()).replace(/\s/g,'');
  assert.equal(await digits(page.locator('.mm-entry-limit b')),'Останется15610₽');
  await page.locator('#quick-amount').blur();
  await shot('MasterMoney-Запись');
  if (gallery) {
    await page.getByRole('button',{name:'Доход',exact:true}).click();
    await page.getByRole('button',{name:'Зарплата'}).click();
    await page.locator('#quick-amount').fill('25 500');
    await page.locator('#quick-amount').blur();
    await shot('income');
  }
  await page.locator('.pocket-nav a[href="/mobile/dashboard"]').click();
  await page.locator('.mm-ring').waitFor();
  const money = page.locator('.mm-pulse > strong');
  assert.equal(await digits(money),'69810₽');
  await shot('MasterMoney-Дашборд');
  const slider = page.locator('.mm-graph input');
  await slider.press('Home');
  assert.match(await slider.getAttribute('aria-valuetext'),/40\s850/);
  await slider.press('End');
  assert.match(await slider.getAttribute('aria-valuetext'),/69\s810/);
  await page.locator('.mm-ranking button').nth(1).click();
  assert.equal(await page.locator('.mm-ring span').innerText(),'Дом');
  await page.getByRole('button',{name:'Темп расходов'}).click();
  await page.locator('.mm-projection').waitFor();
  if (gallery) await shot('pace');
  await page.getByRole('button',{name:'Лимиты',exact:true}).click();
  await page.locator('.mm-limits table').waitFor();
  assert.equal(await page.locator('.mm-limits [data-tone=risk]').count(),2);
  await shot('MasterMoney-Лимиты');
  await page.getByRole('button',{name:'Дни',exact:true}).click();
  await page.locator('.mm-heat button').nth(12).click();
  assert.equal(await digits(page.locator('.mm-heat b')),'1590₽');
  assert.ok(await page.locator('.mm-heat button').nth(14).isDisabled());
  await page.evaluate(()=>window.scrollTo(0,0));
  await shot('MasterMoney-Прогноз');
  if (gallery) await shot('days');
  for (const width of [320,360,390,430]) {
    await page.setViewportSize({width,height:844});
    await fit();
    for (const toggle of ['Доли','Лимиты','Дни']) {
      await page.getByRole('button',{name:toggle,exact:true}).click();
      await fit();
    }
  }
  await page.setViewportSize({width:390,height:844});
  await page.getByLabel('Выбрать период').selectOption('year');
  await page.getByRole('button',{name:'Месяцы',exact:true}).click();
  await page.locator('.mm-months').waitFor();
  assert.equal(await page.locator('.mm-months button').count(),12);
  await fit();
  if (gallery) {
    await shot('months');
    // A fixed conversation makes the screenshot reproducible without sending any data to a model.
    const time='2026-12-13T09:00:00.000Z';
    await page.route(base+'/api/ai/status',route=>route.fulfill({json:{
      configured:true, model:'deepseek-flash', models:['deepseek-flash'], assistantName:'Ассистент',
    }}));
    await page.route(base+'/api/ai/chats',route=>route.fulfill({json:{conversations:[
      {id:'demo',title:'Продукты в декабре',updatedAt:time,messageCount:2},
    ]}}));
    await page.route(base+'/api/ai/chats/demo',route=>route.fulfill({json:{messages:[
      {id:'q',role:'user',createdAt:time,content:'Сколько осталось на продукты в декабре?'},
      {id:'a',role:'assistant',createdAt:time,content:'Осталось 16 860 ₽ из 26 000 ₽. За первые 13 дней на продукты ушло 9 140 ₽.\n\nЕсли сегодня потратить ещё 1 250 ₽, на оставшиеся 18 дней будет по 867 ₽ в день.'},
    ]}}));
  }
  for (const [path,selector,name] of [['expenses','.register-row','Реестр'],['budgets','.bcard','Бюджет'],['settings','.settings-row','Настройки'],['ask','.assistant__talk','Спросить']]) {
    await page.goto(base+'/mobile/'+path);
    await page.locator(selector).first().waitFor();
    await fit();
    if (path==='ask') await page.getByText('Загружаем историю…').waitFor({state:'hidden'});
    if (path==='ask' && gallery) await page.getByText(/Осталось 16 860/).waitFor();
    await shot('MasterMoney-'+name);
    if (path==='expenses') {
      if (gallery) {
        await page.locator('.register-row').nth(1).click();
        await page.getByText('Изменить расход',{exact:true}).waitFor();
        await shot('edit');
        await page.goto(base+'/mobile/expenses');
        await page.locator('.register-row').first().waitFor();
      }
      assert.equal(await digits(page.locator('.mm-ledger b')),'24890₽');
      await page.locator('input[type=search]').fill('Досуг');
      assert.equal(await digits(page.locator('.mm-ledger b')),'4460₽');
    }
  }
  if (gallery) {
    await page.goto(base+'/mobile/settings?section=tabs');
    await page.locator('.tab-settings-link').first().waitFor();
    await shot('tabs');
    await page.goto(base+'/mobile/settings?section=appearance');
    await page.getByRole('button',{name:'Мятный'}).click();
    await page.getByLabel('Рисунок').selectOption('mix');
    await shot('wallpaper');
    await page.goto(base+'/mobile/settings?section=expense');
    await page.getByText('Продукты',{exact:true}).first().waitFor();
    await shot('categories');
  }
  await page.setViewportSize({width:1440,height:1000});
  await page.goto(base+'/report');
  await page.locator('.mm-ring').waitFor();
  assert.equal(await digits(page.locator('.ccompare--expense .ccompare__fact')),'24890₽');
  await fit();
  await shot('MasterMoney-Отчёт');
  await page.getByLabel('Накопительно').check();
  assert.match(await page.locator('.chart__svg').first().locator('.chart__dot title').last().textContent(),/24\s890/);
  assert.deepEqual(errors,[]);
  console.log('Проверены остаток по дням, прогноз, календарь, доли, сумма реестра и лимит при записи.');
} finally {
  await browser.close();
}
