/** Exercise real language preferences on the isolated test stack, never production. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';

const base = 'http://127.0.0.1:5390';
const browser = await chromium.launch({ channel:'chrome' });
try {
  const desktop = await browser.newContext({ viewport:{width:1440,height:940}, locale:'ru-RU' });
  const page = await desktop.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(10000);
  await page.goto(base + '/login');
  const english = p => p.getByRole('button',{name:'English',exact:true}).click();
  const russian = p => p.getByRole('button',{name:'Русский',exact:true}).click();
  await english(page);
  await page.getByRole('button',{name:'Sign in',exact:true}).waitFor();
  await page.getByRole('link',{name:'Create account'}).click();
  await page.getByRole('heading',{name:'Create account'}).waitFor();
  const id = randomUUID();
  const account = {login:id, name:'Alex', email:id+'@example.invalid',password:id,passwordRepeat:id};
  const fields=page.locator('form input');
  for (const [i,value] of [id,account.name,account.email,id,id].entries()) await fields.nth(i).fill(value);
  await page.getByRole('button',{name:'Create account',exact:true}).click();
  await page.waitForURL(base+'/');
  await page.evaluate(() => localStorage.removeItem('mastermoney.language'));
  await page.goto(base+'/profile');
  await page.getByRole('heading',{name:'App language'}).waitFor();
  await russian(page);
  await page.getByRole('heading',{name:'Язык приложения'}).waitFor();
  await page.reload();
  await page.getByRole('heading',{name:'Язык приложения'}).waitFor();
  await english(page);
  await page.getByRole('heading',{name:'App language'}).waitFor();

  const mobile = await browser.newContext({ viewport:{width:360,height:800},isMobile:true, locale:'ru-RU' });
  const login=await mobile.request.post(base+'/api/auth/login',{data:{login:id,password:id,mobile:true}});
  assert.equal(login.status(),200);
  const {accessToken,user} = await login.json();
  assert.equal(user.settings.language,'en');
  const headers={Authorization:'Bearer '+accessToken};
  const call=async(path,data,method=data?'POST':'GET')=>{
    const r=await mobile.request.fetch(base+'/api/'+path,{headers,method,data});
    assert.ok(r.ok(),path+' '+r.status());
    return r.json();
  };
  const invalid=await mobile.request.patch(base+'/api/me',{headers,data:{settings:{language:'xx'}}});
  assert.equal(invalid.status(),400);
  const sources=await call('classifier/sources');
  assert.equal(sources.sources[0].name,'Job 1');
  const {category}=await call('classifier/categories',{kind:'expense',name:'Groceries',color:'#4051e8',importance:'normal',symbolId:'groceries'});
  await call('budgets',{kind:'expense',periodKind:'month',categoryId:category.id,validFrom:'2026-12-01',validTo:'2026-12-31',amountKopeks:2600000});
  await call('operations',{kind:'expense',categoryId:category.id,post:true,amountKopeks:16925,date:'2026-12-10',comment:'Market'});
  const phone=await mobile.newPage();
  phone.setDefaultTimeout(10000);
  phone.on('pageerror', e => errors.push(e.message));
  await phone.clock.setFixedTime(new Date('2026-12-13T12:00:00+03:00'));
  await phone.goto(base+'/mobile/');
  await phone.getByRole('button',{name:'Save expense'}).waitFor();
  await phone.getByRole('button',{name:'Groceries'}).click();
  await phone.locator('#quick-amount').fill('25.75');
  await phone.getByRole('button',{name:'Save expense'}).click();
  await phone.getByRole('button',{name:'Edit saved expense'}).waitFor();
  await phone.getByRole('link',{name:'Dashboard',exact:true}).click();
  await phone.locator('.mm-pulse').waitFor();
  assert.match(await phone.locator('.mm-pulse > strong').innerText(),/195/);
  assert.match(await phone.locator('.period-rail [aria-pressed=true]').first().innerText(),/Dec/);
  const check = async (p, route) => {
    await p.goto(base+route);
    await p.locator('html[lang=en]').waitFor({state:'attached'});
    await p.waitForLoadState('networkidle');
    const problems=await p.evaluate(()=>{
      const copy=document.body.innerText+'\n'+[...document.querySelectorAll('[title],[aria-label],[placeholder]')]
        .flatMap(n=>['title','aria-label','placeholder'].map(k=>n.getAttribute(k))).join('\n');
      return { russian:copy.split('\n').filter(l=>/[А-Яа-яёЁ]/.test(l)&&l.trim()!=='Русский').slice(0,5),
        overflow:document.documentElement.scrollWidth>innerWidth+1, empty:!document.body.innerText.trim() };
    });
    if(problems.russian.length||problems.overflow||problems.empty)errors.push({route,...problems});
    if(process.argv.includes('--shots')&&['/profile','/mobile/settings','/mobile/','/mobile/dashboard'].includes(route)){
      await p.screenshot({path:'../outputs/en'+route.replaceAll('/','-')+'.png'});
    }
  };
  for(const route of ['/','/expenses','/classifier','/budgets','/report','/news','/assistant','/profile'])await check(page,route);
  for(const route of ['/mobile/','/mobile/expenses','/mobile/dashboard','/mobile/budgets','/mobile/ask','/mobile/settings',
    ...['security','entry','banks','persons','expense','income','sources','model','tabs','appearance'].map(k=>'/mobile/settings?section='+k)])await check(phone,route);
  await phone.goto(base+'/mobile/settings');
  await russian(phone);
  await phone.getByRole('heading',{name:'Язык приложения'}).waitFor();
  await page.reload();
  await page.getByRole('heading',{name:'Язык приложения'}).waitFor();
  assert.equal((await call('me')).user.settings.language,'ru');
  const {category:custom}=await call('classifier/categories',{kind:'income',name:'Расход',color:'#4051e8',importance:'normal'});
  assert.equal(custom.name,'Расход');
  await english(phone);
  await phone.getByRole('heading',{name:'App language'}).waitFor();
  await phone.getByRole('link',{name:'Entry',exact:true}).click();
  await phone.getByRole('button',{name:'Income',exact:true}).click();
  await phone.getByRole('button',{name:'Расход',exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('Language selection, profile sync, registration, entry and 24 English views passed.');
}finally{await browser.close()}
