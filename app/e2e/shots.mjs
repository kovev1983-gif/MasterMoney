/**
 * Снимки экранов для показа заказчику. Кладёт png в e2e/screenshots/.
 *
 * Заводит владельца, категории, бюджеты и несколько операций, чтобы на
 * снимках были настоящие цифры, а не пустые экраны.
 *
 * Запуск: приложение должно быть поднято, затем node e2e/shots.mjs
 */
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const CLIENT = process.env.E2E_CLIENT ?? 'http://127.0.0.1:5390';
const API = process.env.E2E_API ?? 'http://127.0.0.1:3290';

/*
 * Прогон пишет в базу: заводит учётку, категории, бюджеты, операции. С 14.09.2026
 * в основной базе живут данные заказчика, поэтому по умолчанию прогон идёт на
 * тестовый стенд (npm run stack:test) с отдельной базой. На основные адреса он
 * соглашается только с явным E2E_LIVE=1.
 */
const LIVE_PORTS = [':8082', ':5300', ':3200'];
function refuseLive(url) {
  if (LIVE_PORTS.some((p) => url.includes(p)) && process.env.E2E_LIVE !== '1') {
    console.error(
      `Отказ: ${url} работает на живой базе заказчика. ` +
        'Поднимите стенд командой npm run stack:test или задайте E2E_LIVE=1.',
    );
    process.exit(2);
  }
}
refuseLive(CLIENT);
refuseLive(API);

// Путь проекта содержит кириллицу, и в URL она приезжает процентными
// последовательностями. Разбирать pathname руками нельзя — только fileURLToPath.
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'screenshots');

const OWNER = {
  login: 'shots-owner',
  email: 'shots@example.com',
  name: 'Евгений',
  password: 'shots-pass-12345',
};

const rub = (n) => Math.round(n * 100);

let token = null;
let cookie = null;

async function api(pathname, { method = 'GET', body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  if (cookie) headers.Cookie = cookie;

  const res = await fetch(API + pathname, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

function today() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  const pad = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Демонстрационные данные заводятся через API: так быстрее и надёжнее форм. */
async function seed() {
  const state = await api('/api/auth/registration');
  const login = await api(state.open ? '/api/auth/login' : '/api/auth/refresh', {
    method: 'POST', body: { login: OWNER.login, password: OWNER.password },
  });
  if (!login.accessToken && state.open) {
    const reg = await api('/api/auth/register', {
      method: 'POST',
      body: { ...OWNER, passwordRepeat: OWNER.password },
    });
    token = reg.accessToken;
  } else {
    token = login.accessToken;
  }

  const existing = await api('/api/classifier/categories');
  if (existing.categories.length > 0) return;

  await api('/api/me', { method: 'PATCH', body: { gender: 'male' } });

  const categories = {};
  for (const [key, def] of Object.entries({
    food: { kind: 'expense', name: 'Продукты', color: '#43c98b', importance: 'high', symbolId: 'groceries' },
    home: { kind: 'expense', name: 'Жильё', color: '#2f80ed', importance: 'high', symbolId: 'home' },
    car: { kind: 'expense', name: 'Автомобиль', color: '#22c5dd', importance: 'normal', symbolId: 'car' },
    fun: { kind: 'expense', name: 'Развлечения', color: '#f2994a', importance: 'low', symbolId: 'cinema' },
    kids: { kind: 'expense', name: 'Дети', color: '#9b51e0', importance: 'high', symbolId: 'kids' },
    salary: { kind: 'income', name: 'Зарплата', color: '#2f80ed', importance: 'high', symbolId: 'salary' },
    invest: { kind: 'income', name: 'Инвестиции', color: '#43c98b', importance: 'normal', symbolId: 'investment' },
  })) {
    const created = await api('/api/classifier/categories', { method: 'POST', body: def });
    categories[key] = created.category.id;
  }

  const person = await api('/api/classifier/persons', { method: 'POST', body: { name: 'Дочь' } });
  const sources = await api('/api/classifier/sources');
  const work = sources.sources[0].id;

  const month = `${today().slice(0, 7)}-01`;
  const validTo = `${Number(today().slice(0, 4)) + 1}-12-31`;

  await api('/api/budgets', {
    method: 'POST',
    body: { kind: 'expense', categoryId: null, periodKind: 'month', amountKopeks: rub(120000), validFrom: month, validTo, comment: 'Общий бюджет на месяц' },
  });
  for (const [key, amount] of [['food', 35000], ['home', 40000], ['car', 15000], ['fun', 10000], ['kids', 12000]]) {
    await api('/api/budgets', {
      method: 'POST',
      body: { kind: 'expense', categoryId: categories[key], periodKind: 'month', amountKopeks: rub(amount), validFrom: month, validTo },
    });
  }
  await api('/api/budgets', {
    method: 'POST',
    body: { kind: 'income', categoryId: null, periodKind: 'month', amountKopeks: rub(180000), validFrom: month, validTo },
  });

  const spending = [
    [8, 'food', 3200, 'Закупка на неделю'],
    [8, 'car', 3800, 'Заправка'],
    [7, 'food', 1450, ''],
    [6, 'fun', 4200, 'Кино с семьёй'],
    [6, 'kids', 6300, 'Кружок по плаванию'],
    [5, 'home', 38000, 'Аренда за месяц'],
    [4, 'food', 2100, ''],
    [3, 'car', 12500, 'Замена резины'],
    [2, 'food', 890, ''],
    [2, 'fun', 7800, 'Ресторан'],
    [1, 'food', 2600, ''],
    [1, 'kids', 1500, 'Книги'],
    [0, 'food', 740, 'Хлеб и молоко'],
  ];
  for (const [ago, key, amount, comment] of spending) {
    await api('/api/operations', {
      method: 'POST',
      body: {
        kind: 'expense',
        categoryId: categories[key],
        amountKopeks: rub(amount),
        date: daysAgo(ago),
        personId: key === 'kids' ? person.person.id : null,
        comment,
        post: true,
      },
    });
  }

  // Один черновик: пусть в шапке горит счётчик непроведённых
  await api('/api/operations', {
    method: 'POST',
    body: { kind: 'expense', categoryId: categories.fun, amountKopeks: rub(2300), date: today(), comment: 'Ещё не решил, проводить ли' },
  });

  await api('/api/operations', {
    method: 'POST',
    body: { kind: 'income', categoryId: categories.salary, amountKopeks: rub(165000), date: daysAgo(5), sourceId: work, post: true },
  });
  await api('/api/operations', {
    method: 'POST',
    body: { kind: 'income', categoryId: categories.invest, amountKopeks: rub(9400), date: daysAgo(2), post: true },
  });

  await api('/api/news/summary', { method: 'POST', body: { today: today(), anchor: today(), period: 'month' } });
}

await mkdir(OUT, { recursive: true });
await seed();

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
const page = await context.newPage();

async function shot(name) {
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  console.log(`  ${name}.png`);
}

async function goTo(pathname, title) {
  await page.locator(`.bar__link[href="${pathname}"]`).click();
  await page.waitForFunction(
    (expected) => document.querySelector('.header__title')?.textContent === expected,
    title,
    { timeout: 10_000 },
  );
  await page.waitForTimeout(700);
}

await page.goto(CLIENT, { waitUntil: 'networkidle' });
await shot('01-вход');

await page.locator('input[autocomplete="username"]').fill(OWNER.login);
await page.locator('input[autocomplete="current-password"]').fill(OWNER.password);
await page.locator('button[type="submit"]').click();
await page.waitForSelector('.cal', { timeout: 15_000 });
await page.waitForTimeout(900);
await shot('02-календарь');

await page.getByRole('button', { name: 'Год', exact: true }).click();
await page.waitForSelector('.ycard', { timeout: 10_000 });
await page.waitForTimeout(600);
await shot('03-год');
await page.locator('.ycard__flip').nth(new Date().getMonth()).click();
await page.waitForTimeout(1500);
await shot('04-год-радар');
await page.getByRole('button', { name: 'Месяц', exact: true }).click();
await page.waitForSelector('.cal', { timeout: 10_000 });

await page.locator('.round--expense').click();
await page.waitForSelector('.slide__panel', { timeout: 10_000 });
await page.locator('.opform__amount input').fill('2400');
await page.locator('.opform__chips .chip').first().click();
// Панель прокручивается к нажатой плашке, и на снимке пропадает поле суммы.
// Возвращаем её наверх: снимок должен показывать форму с начала.
await page.evaluate(() => document.querySelector('.slide__body')?.scrollTo(0, 0));
await page.waitForTimeout(500);
await shot('05-запись-расхода');
await page.locator('.slide__close').click();
await page.waitForTimeout(400);

await goTo('/classifier', 'Классификатор');
await shot('06-классификатор');

await goTo('/budgets', 'Бюджеты');
await shot('07-бюджеты');

await goTo('/report', 'Отчёт');
await page.waitForSelector('.ccompare', { timeout: 10_000 });
await page.locator('button:has-text("Прогноз")').click();
await page.waitForTimeout(700);
await shot('08-отчёт');
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(600);
await shot('09-отчёт-графики');

await goTo('/news', 'Новости');
await shot('10-новости');

await goTo('/assistant', 'Ассистент');
await shot('11-ассистент');

await goTo('/profile', 'Личный кабинет');
await shot('12-личный-кабинет');

await page.setViewportSize({ width: 390, height: 844 });
await goTo('/', 'Календарь');
await page.waitForTimeout(700);
await shot('13-телефон');

await browser.close();
console.log(`\nСнимки в ${OUT}`);
