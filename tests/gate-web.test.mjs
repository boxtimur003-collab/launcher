import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const code = readFileSync(new URL('../web/assets/gate.js', import.meta.url), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));
function harness(responses) {
  const calls = [], nodes = new Map(), window = {};
  const node = selector => {
    if (!nodes.has(selector)) nodes.set(selector, {
      value: '', hidden: false, textContent: '', disabled: false,
      focus() {}, setAttribute() {}, addEventListener() {},
    });
    return nodes.get(selector);
  };
  let overlay = null;
  const document = {
    getElementById: () => overlay,
    createElement: () => ({ querySelector: node, remove() { overlay = null; } }),
    body: { append(el) { overlay = el; } },
  };
  runInNewContext(code, {
    window, document, AbortController, setTimeout, clearTimeout,
    fetch: async (url, opts) => {
      calls.push({url, opts});
      const status = responses.shift();
      return { status, ok: status >= 200 && status < 300, json: async () => url.includes('/documents/gate/main') ? {fields:{on:{booleanValue:true}}} : true };
    },
  });
  return { window, node, calls, overlay: () => overlay };
}
const guest = { uid: 'guest', email: 'guest@example.test', emailVerified: true, getIdToken: async () => 'fake-token' };

test('existing permission in both databases opens without a reload', async () => {
  const h = harness([200, 404]);
  assert.equal(await h.window.tcGate(guest), true);
  assert.equal(h.overlay(), null);
});
test('denied access, wrong PIN, then successful PIN closes the gate', async () => {
  const h = harness([401, 403, 401, 200, 200]);
  const promise = h.window.tcGate(guest);
  await flush();
  assert.equal(h.node('h1').textContent, 'Введите ПИН-код');
  const input = h.node('input'), form = h.node('form');
  const submit = () => form.onsubmit({preventDefault() {}});
  input.value = 'wrong1';
  await submit();
  assert.match(h.node('.pin-error').textContent, /Неверный/);
  assert.ok(h.overlay());
  input.value = 'right1';
  await submit();
  assert.equal(await promise, true);
  assert.equal(h.overlay(), null);
  assert.equal(h.calls.length, 5);
  assert.match(h.calls[4].url, /gateOk\/guest/);
});
test('partial permission does not unlock; failed second write keeps the gate open', async () => {
  const h = harness([200, 403, 200, 500]);
  const promise = h.window.tcGate(guest);
  await flush();
  assert.equal(h.node('h1').textContent, 'Введите ПИН-код');
  h.node('input').value = 'right1';
  await h.node('form').onsubmit({preventDefault() {}});
  assert.ok(h.overlay());
  assert.match(h.node('.pin-error').textContent, /Нет связи/);
  await h.window.tcGate(null);
  assert.equal(await promise, false);
});
test('server error shows retry instead of a wrong PIN message', async () => {
  const h = harness([500, 404, 200, 200]);
  const promise = h.window.tcGate(guest);
  await flush();
  assert.equal(h.node('h1').textContent, 'Нет связи');
  await h.node('.pin-retry').onclick();
  assert.equal(await promise, true);
});
test('owner can change or explicitly disable the PIN in both databases', async () => {
  const h = harness([200, 200, 200, 200, 200, 200]);
  assert.equal(await h.window.tcGate({...guest,email:'boxtimur003@gmail.com'}),true);
  assert.equal(await h.window.tcPinStatus(),true);
  await h.window.tcPinSave('new123',true);
  assert.equal(h.calls[3].opts.method,'PATCH');
  assert.equal(JSON.parse(h.calls[3].opts.body).pin,'new123');
  await h.window.tcPinSave('',false);
  assert.deepEqual(JSON.parse(h.calls[5].opts.body),{on:false});
});
