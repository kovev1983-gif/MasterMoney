// Запуск на отдельной базе через node e2e/stack.mjs --password-login=on.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';

const base = 'http://127.0.0.1:5390';
const browser = await chromium.launch();
const login = randomUUID();
const mobile = { viewport: { width: 360, height: 800 }, userAgent: 'MoneySaveAndroid/3', isMobile: true };
try {
  const phone = await browser.newContext(mobile);
  const page = await phone.newPage();
  page.setDefaultTimeout(10000);
  const register = await phone.request.post(base + '/api/auth/register', {
    data: { login, name: 'Тест входа', password: login, passwordRepeat: login, email: login + '@example.invalid' },
  });
  assert.equal(register.status(), 201);
  const entry = page.getByLabel('Сумма расхода', { exact: true });
  const settings = page.getByRole('link', {name:'Настройки', exact:true});
  const toggle = page.getByRole('switch', { name: 'Запрашивать PIN-код' });
  const prompt = page.getByLabel('Введите PIN-код');
  const open = page.getByRole('button', { name: 'Открыть', exact: true });
  const pin = '0137';
  const showSettings = async () => {
    await settings.click();
    await page.getByRole('link', { name: 'Вход в приложение' }).click();
  };
  async function enable() {
    await toggle.click();
    await page.getByLabel('Новый PIN-код из 4 цифр').fill(pin);
    await page.getByLabel('Повторите PIN-код').fill('4321');
    await page.getByText('Включить PIN-код', { exact: true }).click();
    await page.getByText('PIN-коды не совпадают').waitFor();
    await page.getByLabel('Повторите PIN-код').fill(pin);
    await page.getByText('Включить PIN-код', { exact: true }).click();
    await page.locator('[role=switch][aria-checked=true]').waitFor();
  }
  await page.goto(base + '/mobile/');
  await entry.waitFor();
  const cookie = (await phone.cookies()).find(c => c.name === 'msv_refresh');
  assert.ok(cookie?.httpOnly && cookie.expires > Date.now() / 1000 + 360 * 86400);
  await page.reload();
  await entry.waitFor();
  await page.route('**/api/auth/refresh', route => route.fulfill({ status: 503, body: 'Unavailable' }), { times: 1 });
  await page.reload();
  await page.getByText('Нет связи с сервером').waitFor();
  assert.equal(await page.getByLabel('Пароль').count(), 0);
  await page.getByText('Повторить', { exact: true }).click();
  await entry.waitFor();
  // Сервер уже продлил сессию, но ответ с новой cookie потерялся по пути.
  await page.route('**/api/auth/refresh', async route => {
    const request = route.request();
    const headers = await request.allHeaders();
    const renewed = await fetch(request.url(), {
      method:'POST', headers:{ cookie:headers.cookie, 'Content-Type':'application/json' }, body:request.postData(),
    });
    assert.equal(renewed.status, 200);
    const replay = await fetch(request.url(), {
      method:'POST', headers:{ cookie:headers.cookie, 'Content-Type':'application/json' },
      body:JSON.stringify({ mobile:true, requestId:randomUUID() }),
    });
    assert.equal(replay.status, 401);
    await route.abort();
  }, { times: 1 });
  await page.reload();
  await page.getByText('Нет связи с сервером').waitFor();
  await page.getByText('Повторить', { exact: true }).click();
  await entry.waitFor();

  await showSettings();
  assert.equal(await toggle.getAttribute('aria-checked'), 'false');
  await enable();
  await page.goto(base + '/mobile/');
  await prompt.waitFor();
  assert.equal(await entry.count(), 0);
  const noPin = await phone.request.post(base + '/api/auth/refresh', {data:{}});
  assert.equal(noPin.status(), 423);
  assert.ok(!('accessToken' in await noPin.json()));

  const other = await browser.newContext(mobile);
  const second = await other.newPage();
  await second.goto(base + '/mobile/');
  await second.getByLabel('Логин').fill(login);
  await second.getByLabel('Пароль', {exact:true}).fill(login);
  await second.getByRole('button', {name:'Войти',exact:true}).click();
  await second.getByLabel('Сумма расхода').waitFor();
  await second.reload();
  await second.getByLabel('Сумма расхода').waitFor();
  await other.close();

  await prompt.fill('9999');
  await open.click();
  await page.getByText(/Неверный PIN-код/).waitFor();
  await prompt.fill(pin);
  await open.click();
  await entry.waitFor();
  // Пока приложение открыто, истечение access-токена не требует повторного PIN.
  await page.route('**/api/report?*', route => route.fulfill({ status:401, json:{} }), { times:1 });
  await page.getByRole('link', {name:'Дашборд'}).click();
  await page.getByRole('heading', {name:'Остаток денег'}).waitFor();
  await page.getByRole('link', {name:'Запись',exact:true}).click();
  await entry.fill('12,34');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await prompt.waitFor();
  assert.ok(!await entry.isVisible());
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await prompt.fill(pin);
  await open.click();
  await entry.waitFor();
  assert.equal(await entry.inputValue(), '12,34');
  await showSettings();
  await toggle.click();
  await page.getByLabel('Текущий PIN-код').fill('9999');
  await page.getByText('Отключить PIN-код', {exact:true}).click();
  await page.getByText(/Неверный PIN-код/).waitFor();
  await page.getByLabel('Текущий PIN-код').fill(pin);
  await page.getByText('Отключить PIN-код', {exact:true}).click();
  await page.locator('[role=switch][aria-checked=false]').waitFor();
  await page.reload();
  await toggle.waitFor();
  await page.goto(base + '/mobile/');
  await entry.waitFor();
  await showSettings();
  await enable();
  await page.reload();
  await prompt.waitFor();
  for (let i = 1; i <= 5; i++) {
    const wrong = await phone.request.post(base + '/api/auth/refresh', {data: {pin:'9999'}});
    assert.equal(wrong.status(), i === 5 ? 401 : 423);
  }
  assert.equal((await phone.request.post(base + '/api/auth/refresh', {data:{pin}})).status(), 401);
  await page.reload();
  await page.getByLabel('Логин').fill(login);
  await page.getByLabel('Пароль', {exact:true}).fill(login);
  await page.getByRole('button', {name:'Войти',exact:true}).click();
  await toggle.waitFor();
  await page.getByText(/Выйти из аккаунта/).click();
  await page.getByLabel('Логин').waitFor();
  await page.reload();
  await page.getByLabel('Логин').waitFor();
  console.log('Автовход, повтор после сбоя, защита устройства, возврат к черновику, отключение, лимит попыток и выход проверены.');
} finally {
  await browser.close();
}
