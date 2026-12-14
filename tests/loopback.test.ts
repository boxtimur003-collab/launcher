import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLoginBody, sameState, startLoopbackLogin } from '../src/main/loopbackLogin';

test('вход Google: state сравнивается строго', () => {
  assert.equal(sameState('abc', 'abc'), true);
  assert.equal(sameState('abc', 'abd'), false);
  assert.equal(sameState('abc', 'abcd'), false);
});

test('вход Google: разбор тела формы', () => {
  assert.deepEqual(parseLoginBody('state=s1&idToken=I&accessToken=A', 's1'), {
    idToken: 'I',
    accessToken: 'A',
  });
  assert.equal(parseLoginBody('state=s1&idToken=I&accessToken=', 's1')?.accessToken, null);
  assert.equal(parseLoginBody('state=bad&idToken=I', 's1'), null);
  assert.equal(parseLoginBody('state=s1', 's1'), null);
});

function run(timeoutMs?: number): {
  ready: Promise<{ port: number; state: string }>;
  handle: ReturnType<typeof startLoopbackLogin>;
} {
  let resolveReady!: (v: { port: number; state: string }) => void;
  const ready = new Promise<{ port: number; state: string }>((r) => (resolveReady = r));
  const handle = startLoopbackLogin({
    pageUrl: (port, state) => `https://example.test/?port=${port}&state=${state}`,
    open: async () => undefined,
    timeoutMs,
    onReady: (port, state) => resolveReady({ port, state }),
  });
  return { ready, handle };
}

const post = (port: number, body: string): Promise<Response> =>
  fetch(`http://127.0.0.1:${port}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

test('вход Google: чужой state не обрывает вход, верный принимается', async () => {
  const { ready, handle } = run();
  const { port, state } = await ready;
  assert.equal((await post(port, 'state=wrong&idToken=X')).status, 400);
  assert.equal((await fetch(`http://127.0.0.1:${port}/`)).status, 405);
  const ok = await post(port, `state=${state}&idToken=ID&accessToken=AC`);
  assert.equal(ok.status, 200);
  assert.deepEqual(await handle.promise, { idToken: 'ID', accessToken: 'AC' });
});

test('вход Google: отмена и таймаут', async () => {
  const a = run();
  await a.ready;
  a.handle.cancel();
  await assert.rejects(a.handle.promise, /отменён/);
  const b = run(50);
  await assert.rejects(b.handle.promise, /вышло/);
});
