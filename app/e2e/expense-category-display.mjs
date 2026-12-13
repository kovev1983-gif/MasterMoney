import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';

const base = 'http://127.0.0.1:5390';
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const login = randomUUID();
  const register = await page.request.post(base + '/api/auth/register', { data: {
    login, name: 'Проверка', email: login + '@example.invalid', password: login, passwordRepeat: login,
  } });
  assert.equal(register.status(), 201);
  const { accessToken } = await register.json();
  const headers = { Authorization: 'Bearer ' + accessToken };
  const { symbols } = await (await page.request.get(base + '/api/classifier/symbols', { headers })).json();
  assert.ok(symbols.length >= 100);
  const symbol = symbols.find(item => item.id === 'bread');
  const advance = symbols.find(item => item.id === 'advance');
  assert.equal(symbol.glyph, '🥖');
  assert.equal(advance.glyph, '💵');
  for (const [kind, name, symbolId] of [
    ['expense', 'Еда', symbol.id], ['expense', 'Дом', null], ['income', 'Зарплата', advance.id],
  ]) {
    const result = await page.request.post(base + '/api/classifier/categories', {
      headers, data: { kind, name, symbolId, color: '#2874ac', importance: 'normal' },
    });
    assert.equal(result.status(), 201);
  }

  async function chooseMode(label) {
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url() === base + '/api/me' && r.request().method() === 'PATCH'),
      page.getByRole('radio', { name: label, exact: true }).check(),
    ]);
    assert.equal(response.status(), 200);
  }
  const choice = name => page.getByRole('button', { name, exact: true });
  async function record(category, amount) {
    await choice(category).click();
    assert.equal(await choice(category).getAttribute('aria-pressed'), 'true');
    await page.locator('#quick-amount').fill(amount);
    await page.getByRole('button', { name: /Записать расход/ }).click();
    await page.getByRole('status').getByText(new RegExp(category)).waitFor();
  }

  await page.goto(base + '/mobile/');
  assert.ok((await choice('Еда').innerText()).includes('Еда'));
  await record('Еда', '169');
  await page.getByRole('link', { name: 'Настройки', exact: true }).click();
  await page.getByRole('link', { name: 'Ввод расходов' }).click();
  assert.ok(await page.getByRole('radio', { name: 'Значок и название' }).isChecked());
  await chooseMode('Только значок');
  await page.reload();
  assert.ok(await page.getByRole('radio', { name: 'Только значок' }).isChecked());
  await page.getByRole('navigation', { name: 'Мобильные разделы' }).getByText('Запись').click();
  assert.equal(await choice('Еда').innerText(), symbol.glyph);
  assert.equal(await choice('Дом').innerText(), 'Д');
  await record('Дом', '250');
  await choice('Доход').click();
  assert.ok((await choice('Зарплата').innerText()).includes('Зарплата'));
  assert.ok((await choice('Зарплата').innerText()).includes(advance.glyph));
  await page.goto(base + '/mobile/settings?section=income');
  await choice('Править').click();
  await page.getByPlaceholder('Поиск по названию').fill('депозит');
  await page.getByTitle('Проценты по вкладу', { exact: true }).click();
  await choice('Сохранить').click();
  await page.locator('.ccard__glyph').filter({ hasText: '💰' }).waitFor();

  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto(base + '/profile');
  assert.ok(await page.getByRole('radio', { name: 'Только значок' }).isChecked());
  await page.goto(base + '/');
  await page.locator('.calpage').waitFor();
  await page.getByTitle('Записать расход', { exact: true }).click();
  assert.equal(await page.locator('.opform__chips').getByRole('button', { name: 'Еда' }).innerText(), symbol.glyph);
  await page.goto(base + '/profile');
  await chooseMode('Значок и название');
  await page.goto(base + '/mobile/');
  assert.ok((await choice('Дом').innerText()).includes('Дом'));
  const { operations } = await (await page.request.get(base + '/api/operations', { headers })).json();
  assert.deepEqual(operations.map(op => op.amountKopeks).sort((a, b) => a - b), [16900, 25000]);
  console.log('Оба вида категорий, запись расходов, доходы и сохранение настройки между версиями проверены.');
} finally {
  await browser.close();
}
