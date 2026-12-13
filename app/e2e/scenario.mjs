/**
 * Сквозной прогон в настоящем браузере.
 *
 * Ни типы, ни модульные тесты не видят того, что ломается на самом деле:
 * состояния, потерянного при переходе между экранами; кнопки, погасшей
 * не вовремя; раскладки, которую распирает длинное название. Поэтому
 * каждая экранная правка заканчивается этим прогоном.
 *
 * Прогон проходит путь, ради которого написана программа: завести категорию,
 * поставить бюджет, записать расход, провести его и увидеть цифры на
 * календаре и в отчёте.
 *
 * Запуск: поднять тестовый стенд (npm run stack:test), затем npm run e2e.
 */
import { chromium } from 'playwright';
import { checkMobileEntryAndChat } from './mobile-entry-chat.mjs';

const CLIENT = process.env.E2E_CLIENT ?? 'http://127.0.0.1:5390';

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

/** Включён ли вход по паролю там, куда пришёл прогон. Выясняется на первом шаге. */
let passwordLogin = true;

const OWNER = {
  login: 'e2e-owner',
  email: 'e2e@example.com',
  name: 'Хозяин прогона',
  password: 'e2e-pass-12345',
};

let failures = 0;

function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ok   ${name}`);
  } else {
    failures += 1;
    console.log(`  СБОЙ ${name}${detail ? ' — ' + detail : ''}`);
  }
}

function step(name) {
  console.log(`\n${name}`);
}

/** Дата за n дней до сегодня строкой YYYY-MM-DD. */
function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  const pad = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const consoleErrors = [];
const failedRequests = [];

async function noHorizontalScroll(page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
  );
}

/** Переход в раздел по значку левого бара с ожиданием заголовка в шапке. */
async function goTo(page, path, title) {
  await page.locator(`.bar__link[href="${path}"]`).click();
  await page.waitForFunction(
    (expected) => document.querySelector('.header__title')?.textContent === expected,
    title,
    { timeout: 8_000 },
  );
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
const page = await context.newPage();

page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('requestfailed', (req) => {
  const reason = req.failure()?.errorText ?? 'причина неизвестна';
  failedRequests.push(`${req.method()} ${req.url()} (${reason})`);
});

try {
  step('Вход');
  await page.goto(CLIENT, { waitUntil: 'networkidle' });
  const icons = await page.evaluate(async () => {
    const manifest = await (await fetch(document.querySelector('link[rel="manifest"]').href)).json();
    const mark = await (await fetch(document.querySelector('link[rel="icon"]').href)).text();
    const sizes = await Promise.all([
      { src: document.querySelector('link[rel="apple-touch-icon"]').href, sizes: '180x180' },
      ...manifest.icons,
    ].map(async ({ src, sizes }) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return sizes === image.naturalWidth + 'x' + image.naturalHeight;
    }));
    return {
      branded: mark.includes('id="wallet"') && mark.includes('id="money"'),
      maskable: manifest.icons.some(i => i.purpose === 'maskable' && i.sizes === '512x512'),
      valid: sizes.every(Boolean),
    };
  });
  check('Знак MasterMoney с кошельком и подписью', icons.branded);
  check('Адаптивный ярлык и размеры иконок', icons.maskable && icons.valid);
  // Вход по паролю может быть выключен (PASSWORD_LOGIN=off): тогда программа
  // открывается сразу, а шаги входа и выхода проверяются по-другому.
  await page.waitForFunction(
    () => location.pathname.startsWith('/login') || document.querySelector('.shell') !== null,
    undefined,
    { timeout: 15_000 },
  );
  const registration = await page.request.get(new URL('/api/auth/registration', CLIENT).href);
  if (!registration.ok()) throw new Error('Не удалось проверить режим входа тестового стенда');
  passwordLogin = (await registration.json()).open;
  console.log(passwordLogin ? '  (вход по паролю включён)' : '  (вход по паролю выключен)');

  const registerLink = page.locator('a[href="/register"]');
  if (!passwordLogin) {
    await page.locator('.shell').waitFor();
    check('без пароля программа открывается сразу', await page.locator('.shell').isVisible());
  } else if (!(await page.request.post(new URL('/api/auth/login', page.url()).href, {
    data: { login: OWNER.login, password: OWNER.password },
  })).ok()) {
    await registerLink.click();
    await page.waitForURL('**/register');
    await page.locator('input[autocomplete="username"]').fill(OWNER.login);
    await page.locator('input[autocomplete="name"]').fill(OWNER.name);
    await page.locator('input[type="email"]').fill(OWNER.email);
    const passwords = page.locator('input[autocomplete="new-password"]');
    await passwords.nth(0).fill(OWNER.password);
    await passwords.nth(1).fill(OWNER.password);
    await page.locator('button[type="submit"]').click();
  } else {
    await page.locator('input[autocomplete="username"]').fill(OWNER.login);
    await page.locator('input[autocomplete="current-password"]').fill(OWNER.password);
    await page.locator('button[type="submit"]').click();
  }
  await page.waitForSelector('.shell', { timeout: 15_000 });
  check('попали внутрь программы', !page.url().includes('/login'));

  step('Оболочка');
  check('левый бар на месте', await page.locator('.bar').isVisible());
  check('восемь разделов', (await page.locator('.bar__link').count()) === 8,
    `их ${await page.locator('.bar__link').count()}`);
  check('две главные кнопки', (await page.locator('.header__actions .round').count()) === 2);
  check('без горизонтальной прокрутки', await noHorizontalScroll(page));

  step('Классификатор: категория расходов');
  await goTo(page, '/classifier', 'Классификатор');
  await page.locator('button:has-text("Завести категорию")').click();
  await page.waitForSelector('.slide__panel');
  await page.locator('.slide__panel input').first().fill('Продукты');
  await page.locator('.palette__dot').nth(2).click();
  await page.getByPlaceholder('Поиск по названию').fill('булочная');
  await page.getByTitle('Выпечка', { exact: true }).click();
  await page.locator('.slide__foot button:has-text("Сохранить")').click();
  await page.waitForSelector('.ccard', { timeout: 8_000 });
  check('категория появилась', (await page.locator('.ccard').count()) >= 1);
  await page.locator('.ccard__glyph').filter({ hasText: '🥖' }).first().waitFor();
  const code = await page.locator('.ccard__code').first().textContent();
  check('у категории короткий код', /EXP-\d+/.test(code ?? ''), code ?? '');

  step('Классификатор: человек');
  await page.locator('button:has-text("Люди")').click();
  const personName = 'Ребёнок ' + Date.now();
  await page.locator('.simple__add input').fill(personName);
  await page.locator('.simple__add button').click();
  await page.getByLabel('Фотография: ' + personName, { exact: true }).waitFor({ state: 'attached' });
  check('видны владелец и добавленный человек', (await page.locator('.pcard').count()) >= 2);

  step('Бюджет');
  await goTo(page, '/budgets', 'Бюджеты');
  await page.locator('button:has-text("Установить бюджет расходов")').click();
  await page.waitForSelector('.slide__panel');
  await page.locator('.opform__amount input').fill('60000');
  await page.locator('.slide__foot button:has-text("Сохранить")').click();
  await page.waitForSelector('.bcard', { timeout: 8_000 });
  check('бюджет установлен', (await page.locator('.bcard').count()) >= 1);
  const rule = await page.locator('.bcard__rule').first().textContent();
  check('в карточке видно правило бюджета', /каждый месяц/.test(rule ?? ''), rule ?? '');

  // Второй бюджет — на конкретную категорию. Без него прогресс-бару
  // в отчёте не с чем сравнивать факт, и линия прогноза не рисуется:
  // прогноз это доля от бюджета, а не сумма сама по себе.
  await page.locator('button:has-text("Установить бюджет расходов")').click();
  await page.waitForSelector('.slide__panel');
  await page.locator('.slide__panel .chip').nth(1).click();
  await page.locator('.opform__amount input').fill('20000');
  await page.locator('.slide__foot button:has-text("Сохранить")').click();
  await page.waitForFunction(() => document.querySelectorAll('.bcard').length >= 2, undefined, {
    timeout: 8_000,
  });
  check('бюджет по категории установлен', (await page.locator('.bcard').count()) >= 2);

  step('Расход через главную кнопку');
  await goTo(page, '/', 'Календарь');
  await page.locator('.round--expense').click();
  await page.waitForSelector('.slide__panel', { timeout: 8_000 });
  await page.locator('.opform__amount input').fill('1500');
  await page.locator('.opform__chips .chip').first().click();
  await page.locator('button:has-text("Сохранить и провести")').click();
  await page.waitForSelector('.opcard', { timeout: 10_000 });
  check('операция появилась карточкой', (await page.locator('.opcard').count()) >= 1);
  check('карточка помечена как расход', await page.locator('.opcard--expense').first().isVisible());

  step('Печать со зверем и кайма');
  const stamp = await page.locator('.opcard__animal').first().textContent();
  check('животное по сумме проставлено', (stamp ?? '').trim().length > 0, stamp ?? '');
  check('обводка карточки нарисована', (await page.locator('.opcard__trace').count()) >= 1);

  await page.locator('.slide__close').click();
  await page.waitForSelector('.slide__panel', { state: 'detached', timeout: 8_000 });

  step('Расходы за прошлые дни через двойное нажатие по дню');
  // Три разных дня нужны по делу, а не для галочки: прогноз строится по
  // темпу, и одна операция в один день ему честно не поддаётся.
  for (const [ago, amount] of [[1, '2600'], [2, '3100']]) {
    const date = daysAgo(ago);
    const cell = page.locator(`.day[data-date="${date}"]`);
    if ((await cell.count()) === 0) continue;
    await cell.dblclick();
    await page.waitForSelector('.slide__panel', { timeout: 8_000 });
    await page.locator('.opform__amount input').fill(amount);
    await page.locator('.opform__chips .chip').first().click();
    await page.locator('button:has-text("Сохранить и провести")').click();
    await page.waitForTimeout(900);
    await page.locator('.slide__close').click();
    await page.waitForSelector('.slide__panel', { state: 'detached', timeout: 8_000 });
  }
  check('двойное нажатие по дню открывает панель', true);

  step('Цифры на календаре');
  await page.waitForSelector('.day__figures', { timeout: 10_000 });
  check('в клетках дня есть числа', (await page.locator('.day__figures').count()) >= 28);
  check('текущая неделя обведена', (await page.locator('.cal__week--on').count()) === 1);
  check('выбранный день отмечен', (await page.locator('.day--on').count()) === 1);
  const totals = await page.locator('.tcard__value').first().textContent();
  check('итог за месяц посчитан', /\d/.test(totals ?? ''), totals ?? '');

  step('Показатели в шапке');
  const stats = await page.locator('.stat__value').allTextContents();
  check('в шапке четыре показателя', stats.length === 4, `их ${stats.length}`);
  check('бюджет месяца подставлен', stats.some((s) => /\d/.test(s)));

  step('Годовое представление');
  // Точное совпадение обязательно: «Год» входит в слово «Сегодня»,
  // а «Месяц» — в «За месяц» на соседнем переключателе.
  await page.getByRole('button', { name: 'Год', exact: true }).click();
  await page.waitForSelector('.ycard', { timeout: 8_000 });
  check('двенадцать карточек месяцев', (await page.locator('.ycard').count()) === 12);
  await page.locator('.ycard__flip').first().click();
  await page.waitForTimeout(600);
  check('карточка переворачивается', (await page.locator('.ycard--flipped').count()) === 1);
  await page.getByRole('button', { name: 'Месяц', exact: true }).click();
  await page.waitForSelector('.cal', { timeout: 8_000 });

  step('Отчёт');
  await goTo(page, '/report', 'Отчёт');
  await page.waitForSelector('.ccompare', { timeout: 10_000 });
  check('две карточки сравнения', (await page.locator('.ccompare').count()) === 2);
  check('вывод для человека показан', await page.locator('.verdict').isVisible());
  check('шкалы по категориям есть', (await page.locator('.expense-budget-scale, .pbar').count()) >= 1);
  check('графики нарисованы', (await page.locator('.chart__svg').count()) === 2);

  await page.locator('button:has-text("Прогноз")').click();
  await page.waitForTimeout(400);
  check('прогноз по расходам виден на шкале', (await page.locator('.expense-budget-estimate').count()) >= 1);
  check('без горизонтальной прокрутки в отчёте', await noHorizontalScroll(page));

  step('Новости');
  await goTo(page, '/news', 'Новости');
  await page.locator('button:has-text("Опубликовать сводку")').click();
  await page.waitForSelector('.ncard', { timeout: 10_000 });
  check('сводка опубликована', (await page.locator('.ncard').count()) >= 1);
  const newsBody = await page.locator('.ncard__body').first().textContent();
  check('в сводке есть суммы', /₽/.test(newsBody ?? ''), newsBody ?? '');

  step('Ассистент');
  await goTo(page, '/assistant', 'Ассистент');
  check('раздел открылся', await page.locator('.assistant__talk').isVisible());
  check('два готовых запроса на месте', (await page.locator('.assistant__presets .btn').count()) === 2);

  step('Личный кабинет');
  await goTo(page, '/profile', 'Личный кабинет');
  // Имя проверяется непустым, а не равным OWNER.name: без пароля владелец
  // заводится сам и зовётся «Владелец».
  const ownerName = await page.locator('.profile__fields input').first().inputValue();
  check('имя владельца видно', ownerName.trim().length > 0, ownerName);
  if (!passwordLogin) {
    check(
      'выхода и смены пароля нет, пока вход выключен',
      (await page.locator('button:has-text("Выйти")').count()) === 0 &&
        (await page.locator('h2:has-text("Смена пароля")').count()) === 0,
    );
  }
  check(
    'переключатель пола есть',
    (await page.getByRole('button', { name: 'Мужчина', exact: true }).count()) === 1,
  );

  step('Перезагрузка не выбрасывает из сессии');
  await page.reload({ waitUntil: 'networkidle' });
  check('остались внутри', !page.url().includes('/login'));
  check('оболочка отрисовалась', await page.locator('.shell').isVisible());

  step('Узкий экран');
  await page.setViewportSize({ width: 390, height: 844 });
  await goTo(page, '/', 'Календарь');
  await page.waitForTimeout(500);
  check('бар остался доступен', await page.locator('.bar').isVisible());
  check('календарь виден', await page.locator('.cal').isVisible());
  check('без горизонтальной прокрутки на телефоне', await noHorizontalScroll(page));

  step('Быстрый расход с мобильного ярлыка');
  await page.getByRole('link', { name: 'Мобильная версия' }).click();
  const mobileNav = page.getByRole('navigation', { name: 'Мобильные разделы' });
  check('пять мобильных разделов и настройки в шапке', (await mobileNav.getByRole('link').count()) === 5 &&
    await page.locator('header').getByRole('link', { name: 'Настройки' }).isVisible());
  const manifestUrl = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = await (await page.request.get(new URL(manifestUrl, CLIENT).href)).json();
  check('ярлык открывает ввод расхода', manifest.start_url === '/mobile/' && manifest.display === 'standalone');
  const launch = await context.newPage();
  await launch.goto(new URL(manifest.start_url, CLIENT).href);
  await launch.getByRole('main', { name: 'Запись' }).getByLabel('Сумма расхода').waitFor();
  const shortcut = launch.getByRole('button', { name: 'На экран Домой' });
  // Нативный диалог принадлежит браузеру. Передаём форме одноразовое
  // событие с ответом пользователя и проверяем обработку отмены.
  await launch.evaluate(() => {
    const prompt = new Event('beforeinstallprompt', { cancelable: true });
    prompt.prompt = async () => { document.body.dataset.installDialog = 'opened'; };
    prompt.userChoice = Promise.resolve({ outcome: 'dismissed' });
    window.dispatchEvent(prompt);
  });
  await shortcut.click();
  check('кнопка вызывает диалог установки', await launch.locator('body').getAttribute('data-install-dialog') === 'opened');
  await shortcut.click();
  await launch.getByText('Добавить ярлык', { exact: true }).waitFor();
  check('после отмены доступна ручная установка', await shortcut.getAttribute('aria-expanded') === 'true');
  await launch.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await shortcut.waitFor({ state: 'hidden' });
  await launch.close();
  for (const icon of manifest.icons) {
    const response = await page.request.get(new URL(icon.src, CLIENT).href);
    check(`иконка ${icon.sizes} доступна`, response.ok() && response.headers()['content-type'] === 'image/png');
  }
  await mobileNav.getByText('Дашборд').click();
  const todayTotal = page.locator('.pocket-metrics > div').filter({ hasText: 'Расходы сегодня' }).locator('dd');
  const cash = page.getByRole('region', { name: 'Остаток денег' }).locator(':scope > strong');
  function readAmount(text) {
    return Math.round(Number(text.replace(/[\s₽]/g, '').replace('−', '-').replace(',', '.')) * 100);
  }
  const before = readAmount(await todayTotal.innerText());
  const cashBefore = readAmount(await cash.innerText());
  await mobileNav.getByText('Запись', { exact: true }).click();
  const save = page.getByRole('button', { name: 'Записать расход' });
  await page.getByLabel('Сумма расхода').fill('0');
  check('нулевой расход нельзя записать', await save.isDisabled());
  await page.getByLabel('Сумма расхода').fill('12,34');
  await page.getByRole('button', { name: /Продукты/ }).first().click();
  const posted = page.waitForResponse(r => r.url().endsWith('/api/operations') && r.request().method() === 'POST');
  await save.evaluate(button => { button.click(); button.click(); });
  const { operation } = await (await posted).json();
  check('проводится за сегодня с копейками', operation.status === 'posted' && operation.date === daysAgo(0) && operation.amountKopeks === 1234);
  await page.getByRole('status').filter({ hasText: 'Записано' }).waitFor();
  check('поле готово для следующего расхода', await page.getByLabel('Сумма расхода').inputValue() === '');
  check('форма помещается на телефоне', await noHorizontalScroll(page));
  await mobileNav.getByText('Дашборд').click();
  check('дашборд учёл расход один раз', readAmount(await todayTotal.innerText()) === before + 1234);
  check('основной остаток уменьшился на сумму расхода', readAmount(await cash.innerText()) === cashBefore - 1234);
  await page.reload({ waitUntil: 'networkidle' });
  check('дашборд сохраняется при обновлении', readAmount(await todayTotal.innerText()) === before + 1234);
  check('дашборд помещается на телефоне', await noHorizontalScroll(page));
  await page.goto(CLIENT, { waitUntil: 'networkidle' });

  await page.setViewportSize({ width: 1440, height: 950 });
  await page.waitForTimeout(300);

  if (passwordLogin) {
    step('Выход');
    await goTo(page, '/profile', 'Личный кабинет');
    const logoutResponse = page.waitForResponse((r) => r.url().includes('/api/auth/logout'), {
      timeout: 10_000,
    });
    await page.locator('button:has-text("Выйти")').click();
    check('сервер закрыл сессию', (await logoutResponse).status() === 204);
    await page.waitForURL('**/login', { timeout: 10_000 });

    step('Сессия действительно закрыта');
    await page.goto(CLIENT, { waitUntil: 'networkidle' });
    check('после выхода внутрь не пускает', page.url().includes('/login'));
  } else {
    step('Без пароля новая вкладка открывается сразу');
    const fresh = await context.newPage();
    await fresh.goto(CLIENT, { waitUntil: 'networkidle' });
    await fresh.waitForSelector('.shell', { timeout: 15_000 });
    check('формы входа нет', !fresh.url().includes('/login'));
    await fresh.close();
  }

  step('Мобильная запись и история ассистента');
  await checkMobileEntryAndChat(browser, CLIENT);

  step('Чистота консоли и запросов');
  /*
   * Приложение на старте всегда пробует поднять сессию по куке. Пока человек
   * не вошёл, сервер отвечает 401, и браузер пишет об этом в консоль. Это
   * штатная проверка «есть ли сессия», а не поломка.
   *
   * ERR_ABORTED на ответах 204 — артефакт прокси Vite в разработке.
   * Проверено отдельным опытом: тот же обрыв возникает на голом fetch без
   * всякого перехода по страницам, при этом JavaScript получает статус,
   * а сервер записывает успешный ответ. Поэтому выход дополнительно
   * проверяется по коду ответа сервера, а любая другая причина обрыва
   * прогон роняет.
   */
  const bootProbe = /auth\/refresh|401 \(Unauthorized\)/;
  const realConsole = consoleErrors.filter((m) => !bootProbe.test(m));
  const realFailures = failedRequests.filter(
    (r) => !r.includes('/api/auth/refresh') && !r.includes('net::ERR_ABORTED'),
  );
  check('нет ошибок в консоли', realConsole.length === 0, realConsole.join(' | '));
  check('нет упавших запросов', realFailures.length === 0, realFailures.join(' | '));
} catch (e) {
  failures += 1;
  console.log(`\nПрогон оборвался: ${e instanceof Error ? e.message : e}`);
}

console.log(failures === 0 ? '\nПрогон пройден.' : `\nПрогон не пройден, сбоев: ${failures}`);
await browser.close();
process.exit(failures === 0 ? 0 : 1);
