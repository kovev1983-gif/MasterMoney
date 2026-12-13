// Два мобильных сценария на локальном стенде с PASSWORD_LOGIN=on.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const base = 'http://127.0.0.1:5390';
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: 'MoneySaveAndroid/3' });
  const page = await context.newPage();
  const nonce = randomUUID();
  const reg = await page.request.post(base + '/api/auth/register', { data: {
    login: nonce, name: 'Тест', email: nonce + '@example.invalid', password: nonce, passwordRepeat: nonce,
  } });
  assert.equal(reg.status(), 201);
  const { accessToken } = await reg.json();
  const headers = { Authorization: 'Bearer ' + accessToken };
  const syms = await (await page.request.get(base + '/api/classifier/symbols', { headers })).json();
  const symbol = syms.symbols[0];
  for (const [kind, name] of [['expense','Проезд'],['income','Зарплата']]) {
    const result = await page.request.post(base + '/api/classifier/categories', { headers, data: {
      kind, name, importance: 'normal', color: '#2874ac', symbolId: symbol.id,
    } });
    assert.equal(result.status(), 201);
  }
  await page.goto(base + '/mobile/');
  const nav = page.getByRole('navigation', { name: 'Мобильные разделы' });
  await nav.waitFor();
  assert.equal(await page.getByRole('main').getByRole('heading', {name:'Запись',exact:true}).count(), 0);
  assert.deepEqual(await nav.getByRole('link').allTextContents(), ['Запись', 'Реестр', 'Дашборд', 'Бюджет', 'Спросить']);
  const settings = page.getByRole('banner').getByRole('link', {name:'Настройки'});
  const people = page.getByRole('group', {name:'На кого потрачено'});
  await people.getByRole('button', {name:/Тест.*Вы/, pressed:true}).waitFor();
  assert.equal(await page.getByText('Настроить список людей', {exact:true}).count(), 0);
  await page.getByRole('button', { name: /Проезд/ }).waitFor();
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const fits = await nav.evaluate(el => [...el.querySelectorAll('a')].every(link => {
      const box = link.getBoundingClientRect();
      const label = document.createRange();
      label.selectNodeContents(link);
      const content = label.getBoundingClientRect();
      return box.width >= 44 && box.height >= 44 && box.left >= 0 && box.right <= innerWidth &&
        box.bottom <= innerHeight && content.left >= box.left && content.right <= box.right;
    }));
    assert.ok(fits, 'Вкладки и их подписи должны помещаться на экране ' + width);
  }
  assert.ok((await page.locator('.pocket-chips button[aria-pressed=true]').innerText()).includes(symbol.glyph));
  const rail = page.locator('.date-rail');
  assert.ok(await rail.evaluate(el => el.scrollLeft + el.clientWidth >= el.scrollWidth - 2));
  const before = await rail.locator('button').first().getAttribute('data-day');
  await rail.evaluate(el => { el.scrollLeft = 0; });
  await page.waitForFunction(old => document.querySelector('.date-rail button').dataset.day < old, before);
  await page.locator('#quick-amount').fill('134,57');
  await page.locator('input[type=date]').fill('2025-04-08');
  await settings.click();
  await page.getByRole('link', {name:'Модель DeepSeek'}).click();
  const model = page.getByRole('button', {name:/deepseek-v4-pro/});
  await model.click();
  await page.getByRole('button', {name:/deepseek-v4-pro/, pressed:true}).waitFor();
  await settings.click();
  await page.getByRole('link', {name:'Модель DeepSeek'}).click();
  await page.getByRole('button', {name:/deepseek-v4-pro/, pressed:true}).waitFor();
  await settings.click();
  await page.getByRole('link', {name:'Люди'}).click();
  const avatar = fileURLToPath(new URL('../client/public/app-icons/wallet-192.png', import.meta.url));
  await page.getByLabel('Фотография: Тест').setInputFiles(avatar);
  await page.locator('.pcard__photo img').waitFor();
  await page.getByPlaceholder('Имя', { exact: true }).fill('Ирина');
  await page.getByRole('button', { name: 'Добавить', exact: true }).click();
  await page.getByLabel('Фотография: Ирина').setInputFiles(avatar);
  await page.locator('.pcard__photo img').nth(1).waitFor();
  const {persons} = await (await page.request.get(base + '/api/classifier/persons', {headers})).json();
  const self = persons.find(p => p.isSelf);
  const friend = persons.find(p => p.name === 'Ирина');
  assert.ok(self.photoId && friend.photoId);
  const {user} = await (await page.request.get(base + '/api/me', {headers})).json();
  assert.equal(user.photoId, self.photoId);
  await nav.getByText('Запись').click();
  await people.getByRole('button', {name:'Ирина'}).locator('img').waitFor();
  await page.getByRole('button', {name:'Выбрать человека из списка'}).click();
  await page.getByRole('dialog', {name:'На кого потрачено'}).getByRole('button', {name:'Ирина'}).click();
  await people.getByRole('button', {name:'Ирина', pressed:true}).waitFor();
  await page.getByLabel('Комментарий').fill('Билет в музей');
  await page.getByRole('button', { name: /Записать расход/ }).click();
  await page.getByRole('status').getByText(/134,57/).waitFor();
  await page.getByRole('button',{name:'Изменить записанный расход'}).click();
  const edit = page.getByRole('dialog',{name:'Изменить расход'});
  await edit.getByLabel('Сумма, рублей').fill('169');
  await edit.getByLabel('Дата расхода').fill('2025-04-09');
  await edit.getByRole('button',{name:'Сохранить'}).click();
  await page.getByRole('status').getByText(/169.*09\.04\.2025/).waitFor();
  await page.getByRole('button', { name: 'Доход', exact: true }).click();
  await page.locator('#quick-amount').fill('1500');
  await page.getByRole('button', { name: /Записать доход/ }).click();
  await page.getByRole('status').getByText(/Зарплата/).waitFor();
  const { operations } = await (await page.request.get(base + '/api/operations', { headers })).json();
  assert.equal(operations.length, 2);
  const expense = operations.find(op => op.kind === 'expense');
  assert.equal(expense.personId, friend.id);
  assert.equal(expense.comment, 'Билет в музей');
  assert.equal(expense.date, '2025-04-09');
  assert.equal(expense.amountKopeks,16900);
  await nav.getByText('Реестр').click();
  await page.getByRole('button',{name:/Билет в музей/}).click();
  await edit.getByLabel('Комментарий').fill('Реестр проверен');
  await edit.getByLabel('На кого потрачено').selectOption(self.id);
  await edit.getByRole('button',{name:'Сохранить'}).click();
  await page.getByRole('button',{name:/Тест.*Реестр проверен/}).waitFor();
  const desktop = await page.context().newPage();
  await desktop.goto(base + '/expenses');
  await desktop.getByRole('button',{name:/Реестр проверен/}).waitFor();
  await desktop.close();
  await nav.getByText('Бюджет').click();
  const budgetSwitch = page.getByRole('group', {name:'Вид бюджета'});
  await budgetSwitch.getByRole('button', {name:'Расходы', pressed:true}).waitFor();
  assert.equal(await page.getByRole('heading', {name:'Лимиты и цели',exact:true}).count(), 0);
  await page.getByRole('button',{name:'Добавить бюджет'}).click();
  const expensePanel = page.getByRole('dialog');
  await expensePanel.getByRole('button',{name:/Проезд/}).click();
  await expensePanel.getByLabel('Месяц начала').fill('2025-04');
  await expensePanel.getByLabel('Срок действия, периодов').fill('1');
  await expensePanel.locator('input[inputmode=decimal]').fill('3000');
  await expensePanel.getByLabel('Пропорциональное распределение').check();
  await expensePanel.getByRole('button',{name:'Сохранить'}).click();
  await expensePanel.waitFor({state:'hidden'});
  const april = await (await page.request.get(base+'/api/report?period=month&anchor=2025-04-01&today=2025-04-10',{headers})).json();
  const forecast = april.expense.forecasts.find(f => f.categoryId===expense.categoryId);
  assert.ok(forecast.proportional);
  assert.equal(forecast.endOfPeriod,50700);
  assert.equal(forecast.dailyAllowance,10000);
  await nav.getByText('Дашборд').click();
  const periods = page.getByRole('group',{name:'Периоды дашборда'});
  const periodType = page.getByLabel('Выбрать период');
  const dateNow = new Date();
  const currentMonth = dateNow.getFullYear() + '-' + String(dateNow.getMonth()+1).padStart(2,'0') + '-01';
  await periods.locator('button[aria-pressed=true][data-from="'+currentMonth+'"]').waitFor();
  assert.ok(await periods.evaluate(el => Math.abs(el.querySelector('[aria-pressed=true]').getBoundingClientRect().right-el.getBoundingClientRect().right) <= 2 &&
    el.scrollLeft > 0 && el.scrollLeft+el.clientWidth < el.scrollWidth));
  for (const kind of ['week','quarter','year','month']) {
    await periodType.selectOption(kind);
    await page.getByText('Потрачено за '+({week:'неделю',quarter:'квартал',year:'год',month:'месяц'})[kind],{exact:true}).waitFor();
  }
  await periods.locator('button[data-from="2025-04-01"]').click();
  await page.locator('.pocket-breakdown').getByText('Проезд', {exact:false}).waitFor();
  await page.getByRole('article',{name:'Проезд'}).getByText(/из 3\s000 ₽/).waitFor();
  await nav.getByRole('link', { name: 'Бюджет' }).click();
  assert.equal(await nav.locator('[aria-current="page"]').innerText(), 'Бюджет');
  await budgetSwitch.getByRole('button', { name: 'Доходы', exact:true }).click();
  await budgetSwitch.getByRole('button', {name:'Доходы', pressed:true}).waitFor();
  assert.equal(await page.locator('.bcard--expense').count(), 0);
  await page.getByRole('button', { name: 'Добавить бюджет' }).click();
  const panel = page.locator('.slide__panel');
  await panel.getByRole('button', {name:/Зарплата/}).click();
  await panel.locator('input[inputmode=decimal]').fill('1200');
  await panel.getByLabel('Месяц начала').fill('2027-02');
  await panel.getByLabel('Срок действия, периодов').fill('2');
  await panel.getByRole('button', {name:'Сохранить'}).click();
  await page.locator('.bcard').getByText(/Зарплата/).waitFor();
  const card = page.locator('.bcard').filter({hasText:'Зарплата'});
  assert.match(await card.innerText(), /01\.02\.2027 по 31\.03\.2027/);
  for (const width of [320, 390]) {
    await page.setViewportSize({width, height:844});
    const [left, right] = await budgetSwitch.getByRole('button').evaluateAll(buttons =>
      buttons.map(button => button.getBoundingClientRect().toJSON()));
    assert.equal(left.y, right.y);
    assert.ok(Math.abs(left.width - right.width) < 1);
    for (const label of ['Править бюджет', 'Удалить бюджет']) {
      const button = card.getByRole('button', {name:label});
      const box = await button.boundingBox();
      assert.equal(box.width, box.height);
      assert.ok(box.width >= 44);
      assert.equal((await button.innerText()).trim(), '');
      await button.locator('svg').waitFor();
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await card.getByRole('button', {name:'Править'}).click();
  await panel.getByRole('button', {name:'Свой период'}).click();
  await panel.getByLabel('Дата начала').fill('2028-02-28');
  await panel.getByLabel('Дата окончания включительно').fill('2028-02-20');
  assert.ok(await panel.getByRole('button', {name:'Сохранить'}).isDisabled());
  await panel.getByLabel('Дата окончания включительно').fill('2028-03-02');
  await panel.getByRole('button', {name:'Сохранить'}).click();
  await card.getByText(/28\.02\.2028 по 02\.03\.2028/).waitFor();
  await card.getByRole('button', {name:'Править'}).click();
  assert.equal(await panel.getByLabel('Дата начала').inputValue(), '2028-02-28');
  assert.equal(await panel.getByLabel('Дата окончания включительно').inputValue(), '2028-03-02');
  await page.keyboard.press('Escape');
  await card.getByRole('button', {name:'Удалить бюджет'}).click();
  await card.waitFor({state:'hidden'});
  await settings.click();
  await page.getByRole('link',{name:'Нижняя панель',exact:true}).click();
  await page.getByRole('switch',{name:'Реестр'}).uncheck();
  await nav.getByText('Реестр').waitFor({state:'hidden'});
  await page.reload();
  await page.getByRole('switch',{name:'Реестр'}).waitFor();
  assert.equal(await nav.getByText('Реестр').count(),0);
  await page.getByRole('switch',{name:'Реестр'}).check();
  await nav.getByText('Реестр').waitFor();
  await settings.click();
  await page.getByRole('link',{name:'Фон приложения'}).click();
  await page.getByRole('button',{name:'Мятный'}).click();
  await page.getByLabel('Рисунок').selectOption('dots');
  await page.getByLabel('Своя картинка').setInputFiles(avatar);
  await page.getByRole('button',{name:'Применить фон'}).click();
  await page.getByText('Фон сохранён').waitFor();
  await page.reload();
  await page.getByRole('button',{name:'Убрать картинку'}).click();
  assert.equal(await page.getByLabel('Рисунок').inputValue(),'dots');
  await page.getByRole('button',{name:'Применить фон'}).click();
  await page.getByText('Фон сохранён').waitFor();
  const profile = await (await page.request.get(base+'/api/me',{headers})).json();
  assert.equal(profile.user.settings.backgroundPattern,'dots');
  assert.equal(profile.user.settings.backgroundColor,'#d8eee4');
  assert.equal(profile.user.settings.backgroundPhotoId,null);
  await nav.getByText('Спросить').click();
  await page.getByPlaceholder('Спросите что угодно про свои деньги').waitFor();
  await page.getByRole('button', {name:'История'}).click();
  await page.getByText('Разговоров пока нет.').waitFor();
  await page.getByRole('button', {name:'История'}).click();
  for (const width of [320, 390]) {
    await page.setViewportSize({width, height:760});
    const log = await page.getByRole('log').boundingBox();
    const input = await page.getByRole('textbox', {name:'Ваш вопрос'}).boundingBox();
    const bar = await nav.boundingBox();
    assert.ok(log.height > 160 && input.y + input.height <= bar.y && bar.y + bar.height <= 761,
      JSON.stringify({width, log, input, bar}));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  console.log('Mobile date rail, icon, people, comment, income, expense, budget and chat: OK');
} finally { await browser.close(); }
