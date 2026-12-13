import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

export async function checkMobileEntryAndChat(browser, base) {
  const context = await browser.newContext({
    viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, userAgent: 'MoneySaveAndroid/3',
  });
  try {
    const page = await context.newPage();
    page.on('pageerror', error => console.error(error));
    const user = { id: 'owner', name: 'Тест', settings: {} };
    const personNames = ['Тест', 'Никита', 'Саша', 'Другие', 'ОченьДлинноеИмя'.repeat(6)];
    const date = '2026-11-29T07:19:00Z';
    const message = (id, role, content) => ({ id, role, content, createdAt: date });
    const history = [{ id: 'previous', title: 'Траты за месяц', updatedAt: date, messageCount: 2 }];
    const messages = new Map([['previous', [
      message('q1', 'user', 'Сколько я потратил за месяц?'),
      message('a1', 'assistant', 'Вот сводка за месяц.'),
    ]]]);
    let asked;
    let failHistory = false;
    await page.route(base + '/api/**', async route => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      switch (path) {
        case '/api/auth/refresh': return route.fulfill({ json: { user, accessToken: 'test' } });
        case '/api/classifier/categories': return route.fulfill({
          json: { categories: [{ id: 'food', name: 'Еда', kind: 'expense' }] },
        });
        case '/api/classifier/persons': return route.fulfill({
          json: { persons: personNames.map((name, i) => ({ id: String(i), name, isSelf: i === 0 })) },
        });
        case '/api/classifier/sources': return route.fulfill({ json: { sources: [] } });
        case '/api/ai/status': return route.fulfill({
          json: { configured: true, model: 'test-model', models: ['test-model'], assistantName: 'Ассистент' },
        });
        case '/api/ai/chats':
          return failHistory ? route.fulfill({ status: 503, json: { error: { message: 'Тестовый сбой' } } })
            : route.fulfill({ json: { conversations: history } });
        case '/api/ai/ask': {
          asked = request.postDataJSON();
          const conversationId = asked.conversationId ?? 'new';
          const question = message('q2', 'user', asked.prompt);
          if (!asked.conversationId) {
            messages.set(conversationId, [question]);
            history.unshift({ id: conversationId, title: asked.prompt, updatedAt: date, messageCount: 1 });
            return route.fulfill({ status: 502, json: { error: {
              code: 'ai_error', message: 'Модель не ответила', details: { conversationId, question },
            } } });
          }
          const answer = message('a2', 'assistant', 'Продолжаем считать в том же чате.');
          messages.get(conversationId).push(question, answer);
          history[0].messageCount += 2;
          return route.fulfill({ json: { conversationId, question, message: answer } });
        }
        default:
          if (path.startsWith('/api/ai/chats/')) {
            return route.fulfill({ json: { messages: messages.get(path.split('/').at(-1)) } });
          }
          return route.fulfill({ status: 404, json: { error: { message: 'Неожиданный запрос в тесте' } } });
      }
    });

    await page.goto(base + '/mobile/');
    const nav = page.getByRole('navigation', { name: 'Мобильные разделы' });
    const people = page.getByRole('group', { name: 'На кого потрачено' });
    await people.getByRole('button', { name: 'Саша' }).waitFor({ timeout: 5000, state: 'attached' });
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await people.evaluate(el => { el.scrollLeft = el.scrollWidth; });
      assert.ok(await people.evaluate(el => el.scrollLeft > 0), 'Лента людей прокручивается');
      await page.getByLabel('Комментарий').focus();
      const bounds = await page.evaluate(() => ({
        screen: document.documentElement.clientWidth, page: document.documentElement.scrollWidth,
        x: window.scrollX, comment: document.querySelector('.pocket-detail textarea').getBoundingClientRect().right,
      }));
      assert.ok(bounds.page <= bounds.screen && bounds.comment <= bounds.screen && bounds.x === 0,
        'Форма и меню остаются в экране: ' + JSON.stringify(bounds));
    }

    await nav.getByText('Спросить').click();
    const log = page.getByRole('log');
    const input = page.getByRole('textbox', { name: 'Ваш вопрос' });
    const newChat = page.getByRole('button', { name: /Новый чат/ });
    const send = page.getByRole('button', { name: 'Отправить' });
    await log.getByText('Вот сводка за месяц.').waitFor({ timeout: 5000 });
    await input.fill('А если сократить расходы?');
    await send.click();
    await log.getByText('Продолжаем считать в том же чате.').waitFor({ timeout: 5000 });
    assert.equal(asked.conversationId, 'previous');
    await newChat.click();
    assert.equal(await newChat.count(), 0);
    await input.fill('Как спланировать декабрь?');
    await send.click();
    await log.getByText('Как спланировать декабрь?').waitFor({ timeout: 5000 });
    await page.getByText('Вопрос сохранён в истории.', { exact: false }).waitFor({ timeout: 5000 });
    assert.equal(asked.conversationId, undefined);
    await page.reload();
    await log.getByText('Как спланировать декабрь?').waitFor({ timeout: 5000 });
    await page.getByRole('button', { name: 'История' }).click();
    await page.getByRole('button', { name: /Траты за месяц/ }).click();
    await log.getByText('Продолжаем считать в том же чате.').waitFor({ timeout: 5000 });
    failHistory = true;
    await page.reload();
    await page.getByText('Не удалось загрузить историю.', { exact: true }).waitFor({ timeout: 5000 });
    assert.ok(await input.isDisabled());
    failHistory = false;
    await page.getByRole('button', { name: 'Повторить' }).click();
    await log.getByText('Как спланировать декабрь?').waitFor({ timeout: 5000 });
    console.log('Мобильная форма и восстановление чатов: OK');
  } finally {
    await context.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    await checkMobileEntryAndChat(browser, process.env.E2E_CLIENT ?? 'http://127.0.0.1:5391');
  } finally {
    await browser.close();
  }
}
