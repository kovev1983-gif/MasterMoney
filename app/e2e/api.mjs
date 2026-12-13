/**
 * Сквозная проверка сервера без браузера.
 *
 * Проходит путь, ради которого написана программа: завести категории,
 * поставить бюджет, занести операции, провести часть из них и убедиться,
 * что календарь и отчёт показывают именно то, что посчитано вручную.
 *
 * Запуск: сервер должен быть поднят, затем node e2e/api.mjs
 */
const BASE = process.env.E2E_API ?? 'http://127.0.0.1:3290';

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
refuseLive(BASE);

// Each isolated run needs an empty ledger, even when the test stack is reused.
const account = BASE === 'http://127.0.0.1:3290' ? 'api-' + crypto.randomUUID() : 'api-probe';
const OWNER = {
  login: account,
  email: account + '@example.com',
  name: 'Проверка API',
  password: 'api-probe-12345',
};

let failures = 0;
let token = null;
let cookie = null;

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

async function api(path, { method = 'GET', body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  if (cookie) headers.Cookie = cookie;

  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];

  if (res.status === 204) return { status: res.status, data: null };
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

/** Рубли в копейки — тесту удобнее писать рублями. */
const rub = (n) => Math.round(n * 100);

try {
  step('Учётная запись');
  const state = await api('/api/auth/registration');
  const login = await api(state.data.open ? '/api/auth/login' : '/api/auth/refresh', {
    method: 'POST', body: { login: OWNER.login, password: OWNER.password },
  });
  if (login.status === 401 && state.data.open) {
    const reg = await api('/api/auth/register', {
      method: 'POST',
      body: { ...OWNER, passwordRepeat: OWNER.password },
    });
    check('регистрация пользователя', reg.status === 201, `HTTP ${reg.status}`);
    token = reg.data.accessToken;
  } else {
    check('вход', login.status === 200, `HTTP ${login.status}`);
    token = login.data.accessToken;
  }

  step('Справочники заведены при регистрации');
  const sources = await api('/api/classifier/sources');
  check('шесть источников дохода из ТЗ', sources.data.sources.length === 6,
    `их ${sources.data.sources.length}`);
  check('среди них три работы',
    sources.data.sources.filter((s) => s.name.startsWith('Работа')).length === 3);

  const symbols = await api('/api/classifier/symbols');
  check('библиотека символов не пуста', symbols.data.symbols.length >= 50,
    `символов ${symbols.data.symbols.length}`);

  step('Категории');
  const food = await api('/api/classifier/categories', {
    method: 'POST',
    body: { kind: 'expense', name: 'Продукты', color: '#43c98b', importance: 'high', symbolId: 'groceries' },
  });
  check('категория расходов заведена', food.status === 201, `HTTP ${food.status}`);
  check('код вида EXP-01', /^EXP-\d\d/.test(food.data.category.code), food.data.category.code);
  check('символ подставлен', food.data.category.glyph === '🛒');

  const fun = await api('/api/classifier/categories', {
    method: 'POST',
    body: { kind: 'expense', name: 'Развлечения', color: '#e8483d', importance: 'low', symbolId: 'cinema' },
  });
  const salary = await api('/api/classifier/categories', {
    method: 'POST',
    body: { kind: 'income', name: 'Зарплата', color: '#2f80ed', importance: 'high', symbolId: 'salary' },
  });
  check('код доходов вида INC-01', /^INC-\d\d/.test(salary.data.category.code),
    salary.data.category.code);

  const foodId = food.data.category.id;
  const funId = fun.data.category.id;
  const salaryId = salary.data.category.id;

  step('Коды не переиспользуются');
  const temp = await api('/api/classifier/categories', {
    method: 'POST',
    body: { kind: 'expense', name: 'Временная', color: '#8b95a7' },
  });
  const tempCode = temp.data.category.code;
  await api(`/api/classifier/categories/${temp.data.category.id}`, { method: 'DELETE' });
  const after = await api('/api/classifier/categories', {
    method: 'POST',
    body: { kind: 'expense', name: 'Следующая', color: '#8b95a7' },
  });
  check('удалённый код не достался новой категории', after.data.category.code !== tempCode,
    `${tempCode} и ${after.data.category.code}`);
  await api(`/api/classifier/categories/${after.data.category.id}`, { method: 'DELETE' });

  step('Бюджет');
  // Сентябрь 2026: 30 дней, сто тысяч в месяц — по 3333,33 в день
  const budget = await api('/api/budgets', {
    method: 'POST',
    body: {
      kind: 'expense',
      categoryId: null,
      periodKind: 'month',
      amountKopeks: rub(100000),
      validFrom: '2026-09-01',
      validTo: '2026-12-31',
      comment: 'Общий бюджет расходов',
    },
  });
  check('бюджет установлен', budget.status === 201, `HTTP ${budget.status}`);

  const foodBudget = await api('/api/budgets', {
    method: 'POST',
    body: {
      kind: 'expense',
      categoryId: foodId,
      periodKind: 'month',
      amountKopeks: rub(30000),
      validFrom: '2026-09-01',
      validTo: '2026-12-31',
    },
  });
  check('бюджет по категории установлен', foodBudget.status === 201);

  step('Операции');
  const draft = await api('/api/operations', {
    method: 'POST',
    body: {
      kind: 'expense',
      categoryId: foodId,
      amountKopeks: rub(1500),
      date: '2026-09-08',
      comment: 'Черновик, в бюджет идти не должен',
    },
  });
  check('операция создаётся черновиком', draft.data.operation.status === 'draft');

  const posted = await api('/api/operations', {
    method: 'POST',
    body: { kind: 'expense', categoryId: foodId, amountKopeks: rub(4000), date: '2026-09-08', post: true },
  });
  check('операция создаётся сразу проведённой', posted.data.operation.status === 'posted');

  await api('/api/operations', {
    method: 'POST',
    body: { kind: 'expense', categoryId: funId, amountKopeks: rub(27000), date: '2026-09-09', post: true },
  });
  await api('/api/operations', {
    method: 'POST',
    body: { kind: 'income', categoryId: salaryId, amountKopeks: rub(120000), date: '2026-09-05', post: true },
  });

  step('Проверки, которые база обязана отбить');
  const wrongKind = await api('/api/operations', {
    method: 'POST',
    body: { kind: 'income', categoryId: foodId, amountKopeks: rub(100), date: '2026-09-08' },
  });
  check('доход в категорию расходов не проходит', wrongKind.status === 400, `HTTP ${wrongKind.status}`);

  const negative = await api('/api/operations', {
    method: 'POST',
    body: { kind: 'expense', categoryId: foodId, amountKopeks: -500, date: '2026-09-08' },
  });
  check('отрицательная сумма не проходит', negative.status === 400, `HTTP ${negative.status}`);

  step('Счётчик непроведённых');
  const drafts = await api('/api/board/drafts');
  check('счётчик видит черновик', drafts.data.count >= 1, `их ${drafts.data.count}`);

  step('Календарь: четыре числа на дне');
  const board = await api('/api/board?today=2026-09-10&anchor=2026-09-10&window=month&kind=expense');
  check('календарь отвечает', board.status === 200, `HTTP ${board.status}`);
  check('в сентябре тридцать дней', board.data.days.length === 30, `их ${board.data.days.length}`);

  const sep8 = board.data.days.find((d) => d.date === '2026-09-08');
  const sep9 = board.data.days.find((d) => d.date === '2026-09-09');
  // Черновик на 1500 не должен попасть: 8 сентября только проведённые 4000
  check('черновик в цифры не попал', sep8.factDay === rub(4000),
    `в дне ${sep8.factDay / 100} рублей`);
  check('накопительно к 9 сентября 31 000', sep9.factTotal === rub(31000),
    `${sep9.factTotal / 100}`);
  check('план на день около 3333 рублей', Math.abs(sep8.planDay - rub(3333.33)) <= 100,
    `${sep8.planDay / 100}`);
  check('к 9 сентября накопительно обогнали план', sep9.behind === true);

  // Ровно на плане — это ещё не отставание. Край проверяется отдельно,
  // потому что на нём легко ошибиться в обе стороны: девять дней месячного
  // плана дают 30 000,06 рубля, а не круглые 30 000.
  check('план за девять дней чуть больше тридцати тысяч',
    sep9.planTotal > rub(30000) && sep9.planTotal < rub(30001),
    `${sep9.planTotal / 100}`);
  const onPlan = board.data.days.find((d) => d.date === '2026-09-05');
  check('день без трат отставанием не считается', onPlan.behind === false);

  step('Проведение черновика меняет цифры');
  await api(`/api/operations/${draft.data.operation.id}/post`, { method: 'POST', body: { post: true } });
  const board2 = await api('/api/board?today=2026-09-10&anchor=2026-09-10&window=month&kind=expense');
  const sep8b = board2.data.days.find((d) => d.date === '2026-09-08');
  check('проведённый черновик добавился к дню', sep8b.factDay === rub(5500),
    `${sep8b.factDay / 100}`);

  step('Массовое проведение за день');
  await api('/api/operations', {
    method: 'POST',
    body: { kind: 'expense', categoryId: foodId, amountKopeks: rub(700), date: '2026-09-11' },
  });
  await api('/api/operations', {
    method: 'POST',
    body: { kind: 'expense', categoryId: funId, amountKopeks: rub(300), date: '2026-09-11' },
  });
  const bulk = await api('/api/operations/bulk-post', {
    method: 'POST',
    body: { date: '2026-09-11', post: true },
  });
  check('провелись обе операции дня', bulk.data.changed === 2, `их ${bulk.data.changed}`);

  const bulkBack = await api('/api/operations/bulk-post', {
    method: 'POST',
    body: { date: '2026-09-11', post: false },
  });
  check('и обе отменились обратно', bulkBack.data.changed === 2, `их ${bulkBack.data.changed}`);

  step('Окно накопления: неделя обнуляет счёт');
  const weekBoard = await api('/api/board?today=2026-09-10&anchor=2026-09-10&window=week&kind=expense');
  const mon = weekBoard.data.days.find((d) => d.date === '2026-09-07');
  const tue = weekBoard.data.days.find((d) => d.date === '2026-09-08');
  check('накопление начинается с понедельника', mon.factTotal === mon.factDay);
  check('во вторник накопительно продолжается', tue.factTotal === mon.factDay + tue.factDay);

  step('Отчёт');
  const report = await api('/api/report?today=2026-09-10&anchor=2026-09-10&period=month');
  check('отчёт отвечает', report.status === 200, `HTTP ${report.status}`);
  check('расходы за месяц сошлись', report.data.expense.totals.fact === rub(32500),
    `${report.data.expense.totals.fact / 100}`);
  check('доходы за месяц сошлись', report.data.income.totals.fact === rub(120000),
    `${report.data.income.totals.fact / 100}`);
  check('в отчёте есть прогресс-бары по категориям', report.data.expense.categories.length >= 2);
  check('категория без бюджета показана фактом',
    report.data.expense.categories.some((c) => c.categoryId === funId && c.ratio === null));
  check('категория с бюджетом имеет долю',
    report.data.expense.categories.some((c) => c.categoryId === foodId && c.ratio !== null));
  check('график месяца разбит по неделям', report.data.expense.chart.length >= 4,
    `корзин ${report.data.expense.chart.length}`);
  check('вывод для человека сформулирован', typeof report.data.verdict.text === 'string');
  check('прогноз посчитан', report.data.expense.forecast.endOfPeriod > 0);

  step('Цифры календаря и отчёта совпадают');
  check('факт за месяц один и тот же',
    board2.data.monthTotals.fact === report.data.expense.totals.fact,
    `${board2.data.monthTotals.fact} и ${report.data.expense.totals.fact}`);

  step('Годовое представление');
  const year = await api('/api/board/year?today=2026-09-10&anchor=2026-09-10&kind=expense');
  check('двенадцать месяцев', year.data.months.length === 12, `их ${year.data.months.length}`);
  const september = year.data.months[8];
  check('сентябрь в году совпал с месячным итогом',
    september.totals.fact === board2.data.monthTotals.fact);

  step('Удаление категории с операциями');
  const refuse = await api(`/api/classifier/categories/${funId}`, { method: 'DELETE' });
  check('без переноса удалить нельзя', refuse.status === 409, `HTTP ${refuse.status}`);
  check('сервер сказал, сколько операций', refuse.data.error.details.operations >= 1);

  const moved = await api(`/api/classifier/categories/${funId}?moveTo=${foodId}`, { method: 'DELETE' });
  check('с переносом удаляется', moved.status === 200, `HTTP ${moved.status}`);
  check('операции перенесены', moved.data.moved >= 1, `перенесено ${moved.data.moved}`);

  const afterMove = await api('/api/report?today=2026-09-10&anchor=2026-09-10&period=month');
  check('сумма расходов после переноса не изменилась',
    afterMove.data.expense.totals.fact === rub(32500),
    `${afterMove.data.expense.totals.fact / 100}`);
} catch (e) {
  failures += 1;
  console.log(`\nПрогон оборвался: ${e instanceof Error ? e.stack : e}`);
}

console.log(failures === 0 ? '\nПрогон API пройден.' : `\nПрогон API не пройден, сбоев: ${failures}`);
process.exit(failures === 0 ? 0 : 1);
