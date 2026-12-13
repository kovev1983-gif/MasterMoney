// Изолированный стенд с PASSWORD_LOGIN=on. Все уведомления синтетические.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const base='http://127.0.0.1:5390';
const browser=await chromium.launch({channel:'chrome'});
const settings='/mobile/settings?section=banks';

async function login(userAgent) {
  const ctx=await browser.newContext({userAgent,locale:'ru-RU',viewport:{width:390,height:844}});
  const page=await ctx.newPage();
  const nonce=randomUUID();
  const reg=await page.request.post(base+'/api/auth/register',{data:{
    login:nonce,name:'Тест',email:nonce+'@example.invalid',password:nonce,passwordRepeat:nonce,
  }});
  assert.equal(reg.status(),201);
  return {page,headers:{Authorization:'Bearer '+(await reg.json()).accessToken}};
}
function bridge() {
  const channel=new MessageChannel();
  const s={granted:false,connected:false,enabled:[],modes:{},pending:[]};
  const push=()=>channel.port1.postMessage(JSON.stringify(s));
  window.mockBanks={s,push,commands:[]};
  channel.port1.onmessage=e=>{
    const {action,id}=JSON.parse(e.data);
    window.mockBanks.commands.push(action);
    if (action==='bind') s.account=id;
    if (action==='enable' && s.granted) s.enabled.push(id);
    if (action==='disable') {
      s.enabled=s.enabled.filter(b=>b!==id);
      s.pending=s.pending.filter(it=>it.bank!==id);
    }
    if (action==='remove') s.pending=s.pending.filter(it=>it.id!==id);
    if (['income','expense','both'].includes(action)) s.modes[id]=action;
    push();
  };
  window.dispatchEvent(new MessageEvent('message',{data:'mastermoney.banks.v1',ports:[channel.port2]}));
}
async function screenshot(page,name) {
  const gallery = process.argv.includes('--readme');
  if (!process.env.BANK_SCREENSHOTS && !gallery) return;
  await page.evaluate(()=>window.scrollTo(0,0));
  if (gallery) {
    const filename={Банки:'banks',Очередь:'inbox',Проверка:'review'}[name];
    const dir=new URL('../../docs/images/',import.meta.url);
    await mkdir(dir,{recursive:true});
    await page.screenshot({path:fileURLToPath(new URL(filename+'.png',dir)),animations:'disabled'});
    return;
  }
  await page.screenshot({path:fileURLToPath(new URL('../../outputs/MasterMoney-'+name+'.png',import.meta.url)),animations:'disabled'});
}
try {
  for (const [ua,notice] of [['Chrome','Для Android'],['MoneySaveAndroid/4','Обновите приложение']]) {
    const {page}=await login(ua);
    await page.goto(base+settings);
    await page.locator('.bank-title').getByText(notice).waitFor();
    assert.equal(await page.locator('.bank-settings [role=switch]:disabled').count(),4);
    await page.context().close();
  }
  const {page,headers}=await login('MoneySaveAndroid/5');
  const errors=[],posts=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('request',req=>{
    if (req.url().endsWith('/api/operations') && req.method()==='POST') posts.push(req.postDataJSON());
  });
  page.setDefaultTimeout(8000);
  const symbols=(await (await page.request.get(base+'/api/classifier/symbols',{headers})).json()).symbols;
  for (const [kind,name,icon] of [['expense','Транспорт','🚕'],['expense','Продукты','🛒'],['income','Зарплата','💰']]) {
    const res=await page.request.post(base+'/api/classifier/categories',{headers,data:{
      kind,name,importance:'normal',color:'#2874ac',symbolId:(symbols.find(x=>x.glyph===icon)??symbols[0]).id,
    }});
    assert.equal(res.status(),201);
  }
  await page.goto(base+'/mobile/');
  await page.getByRole('banner').getByRole('link',{name:'Настройки'}).click();
  await page.getByRole('link',{name:'Банки'}).click();
  await page.evaluate(bridge);
  const view=page.locator('.bank-settings');
  const toggle=name=>view.getByRole('switch',{name,exact:true});
  await view.getByText('Нужен доступ к уведомлениям').waitFor();
  assert.equal(await view.locator('[role=switch]:disabled').count(),4);
  await view.getByText('Открыть настройки Android').click();
  await page.waitForFunction(()=>window.mockBanks.commands.includes('access'));
  await page.evaluate(()=>{
    const {s,push}=window.mockBanks;
    s.granted=true; s.connected=true; push();
  });
  for (const name of ['СберБанк','Т-Банк','Альфа-Банк','ВТБ']) {
    await toggle(name).click();
    await view.getByRole('combobox',{name:'Операции · '+name}).waitFor();
  }
  await view.getByRole('combobox',{name:/Т-Банк/}).selectOption('expense');
  await view.getByRole('combobox',{name:/ВТБ/}).selectOption('income');
  await page.waitForFunction(()=>window.mockBanks.s.modes.vtb==='income' && window.mockBanks.s.modes.tbank==='expense');
  await view.getByText('Включено банков · 4 из 4').waitFor();
  await screenshot(page,'Банки');
  const date=await page.evaluate(()=>new Date().toLocaleDateString('sv-SE'));
  const entry={id:'a'.repeat(43),date,at:Date.parse(date+'T13:24:00'),bank:'sber',amountKopeks:124750,
    kind:'expense',merchant:'Пятёрочка',hint:'food'};
  const enqueue=it=>page.evaluate(row=>{window.mockBanks.s.pending.push(row);window.mockBanks.push();},it);
  await enqueue({...entry,id:'b'.repeat(43),bank:'vtb',kind:'income',hint:'salary',merchant:'Зарплата',amountKopeks:8590000});
  await enqueue(entry);
  await view.getByText('На проверку · 2').waitFor();
  await page.getByRole('navigation',{name:'Мобильные разделы'}).getByText('Запись',{exact:true}).click();
  await page.locator('.bank-link').click();
  await view.getByText('На проверку · 2').waitFor();
  await screenshot(page,'Очередь');
  await toggle('СберБанк').click();
  await view.getByText('Отмена',{exact:true}).click();
  assert.ok(await toggle('СберБанк').isChecked());
  for (const width of [320,360,390]) {
    await page.setViewportSize({width,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Горизонтальная прокрутка '+width);
  }
  await view.getByText('Пятёрочка',{exact:true}).click();
  await view.getByRole('button',{name:/Продукты/,pressed:true}).waitFor();
  await view.getByRole('button',{name:/Вы/,pressed:true}).waitFor();
  assert.equal((await page.locator('#bank-amount').inputValue()).replace(/\s/g,'').replace(',','.'),'1247.50');
  assert.equal(await view.locator('textarea').inputValue(),'СберБанк · Пятёрочка');
  assert.equal(posts.length,0);
  await screenshot(page,'Проверка');
  const confirm=view.getByRole('button',{name:/Подтвердить и записать/});
  await page.locator('#bank-amount').fill('1248,10');
  await view.locator('input[type=date]').fill('2026-01-02');
  await confirm.click();
  await view.getByText('Запись добавлена в бюджет').waitFor();
  await view.getByText('На проверку · 1').waitFor();
  assert.equal(posts.length,1);
  assert.equal(posts[0].amountKopeks,124810);
  assert.equal(posts[0].date,'2026-01-02');
  assert.equal(posts[0].comment,'СберБанк · Пятёрочка');
  assert.ok(!('bank' in posts[0]) && !('hint' in posts[0]) && !('at' in posts[0]));
  await enqueue({...entry,id:'d'.repeat(43),amountKopeks:124810,date:'2026-01-02'});
  await view.getByText('Пятёрочка',{exact:true}).click();
  await confirm.click();
  await view.getByText(/В этот день уже есть запись/).waitFor();
  assert.equal(posts.length,1);
  await view.getByText(/К списку банков/).click();
  await toggle('СберБанк').click();
  await view.getByText('Отключить',{exact:true}).click();
  await view.getByText('На проверку · 1').waitFor();
  assert.ok(!(await toggle('СберБанк').isChecked()));
  await view.getByText('Зарплата',{exact:true}).click();
  await view.getByRole('button',{name:'Доход',pressed:true,exact:true}).waitFor();
  await confirm.click();
  await view.getByText('Запись добавлена в бюджет').waitFor();
  assert.equal(posts.length,2);
  assert.equal(posts[1].kind,'income');
  await enqueue({...entry,bank:'alfa',id:'f'.repeat(43),merchant:'Перевод',hint:'transfer'});
  await view.getByText('Перевод',{exact:true}).click();
  await view.getByText(/между своими счетами/).waitFor();
  await view.getByText('Пропустить',{exact:true}).click();
  await view.getByText('Уведомление пропущено').waitFor();
  assert.equal(posts.length,2);
  assert.deepEqual(errors,[]);
  console.log('Банки — веб, старый APK, разрешение, 4 переключателя, фильтры, очередь, правки, дубли, перевод и подтверждение дохода и расхода проверены.');
} finally {
  await browser.close();
}
