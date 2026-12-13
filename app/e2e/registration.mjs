// Запуск на локальном стенде: node e2e/stack.mjs --password-login=on
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const base = 'http://127.0.0.1:3290';
const nonce = randomUUID();
async function api(path, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  return fetch(base + path, { method: body ? 'POST' : 'GET', headers, body: JSON.stringify(body) });
}
function member(label) {
  const login = label + '-' + nonce;
  return { login, email: login + '@example.invalid', name: label, password: nonce, passwordRepeat: nonce };
}
assert.equal((await (await api('/api/auth/registration')).json()).open, true);
const first = member('alice');
const second = member('bob');
const sessions = await Promise.all([first, second].map(async input => {
  const res = await api('/api/auth/register', input);
  assert.equal(res.status, 201);
  const session = await res.json();
  assert.equal(session.user.role, 'user');
  return session.accessToken;
}));
assert.equal((await api('/api/auth/register', { ...first, login: first.login.toUpperCase() })).status, 409);
assert.equal((await api('/api/auth/login', { login: first.login, password: nonce })).status, 200);
const created = await api('/api/classifier/categories', {
  kind: 'expense', name: 'Продукты', color: '#1268cf', importance: 'normal', symbolId: null,
}, sessions[0]);
assert.equal(created.status, 201);
const { category } = await created.json();
assert.equal((await api('/api/operations', {
  kind: 'expense', categoryId: category.id, date: '2026-01-12', amountKopeks: 25000, post: true,
}, sessions[0])).status, 201);
for (const [i, token] of sessions.entries()) {
  const { operations } = await (await api('/api/operations', undefined, token)).json();
  assert.equal(operations.length, i === 0 ? 1 : 0);
}
console.log('Регистрация, роль, повторный вход и отдельные бюджеты проверены.');
