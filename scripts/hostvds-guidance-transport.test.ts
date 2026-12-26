import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  HostVdsGuidanceTransport,
  exactGuidanceHttpsOrigin,
  type GuidanceTokenSource,
} from '../src/renderer/social/helpHostVdsTransport';
const api = 'https://guidance-api.example.invalid',
  app = 'https://owner-guidance.example.invalid';
const pins = { apiOrigin: api, appOrigin: app, actualOrigin: app, secureContext: true };
const deferred = <T>() => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
};
function source() {
  let current: { uid: string; epoch: string } | null = {
      uid: 'synthetic-owner',
      epoch: 'fixture-epoch',
    },
    tokenCalls = 0;
  const listeners = new Set<() => void>();
  const base: GuidanceTokenSource = {
    current: () => current,
    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    async token(expected, signal) {
      tokenCalls++;
      assert.deepEqual(expected, current);
      assert.equal(signal.aborted, false);
      return 'synthetic.fixture.token';
    },
  };
  return {
    base,
    calls: () => tokenCalls,
    revoke() {
      current = null;
      for (const cb of listeners) cb();
    },
  };
}
function response(
  url: string,
  data: unknown,
  options: {
    status?: number;
    contentType?: string;
    length?: string;
    redirected?: boolean;
    raw?: Uint8Array;
  } = {},
) {
  const headers = new Headers({ 'content-type': options.contentType ?? 'application/json' });
  if (options.length !== undefined) headers.set('content-length', options.length);
  const r = new Response(options.raw ?? JSON.stringify(data), {
    status: options.status ?? 200,
    headers,
  });
  Object.defineProperty(r, 'url', { value: url });
  Object.defineProperty(r, 'redirected', { value: !!options.redirected });
  return r;
}
const key = {
  action: 'issueDevice',
  publicKey: { kty: 'EC', crv: 'P-256', x: 'a'.repeat(43), y: 'b'.repeat(43) },
};
const challenge = () => ({ challenge: 'challenge', nonce: 'nonce', expiresAt: Date.now() + 10000 });
const command = {
  action: 'command',
  op: 'current',
  device: 'device',
  generation: 'gen',
  seq: 1,
  at: Date.now(),
  payload: {},
  signature: 'c'.repeat(86),
};
test('exact canonical HTTPS pins, no null/file/HTTP/IP/port/spoofed renderer origin, no token or fetch', () => {
  const f = source();
  let calls = 0;
  const fetcher = async () => {
    calls++;
    throw Error('must never fetch');
  };
  for (const bad of [
    null,
    'null',
    'file://',
    'http://api.example.invalid',
    'https://127.0.0.1',
    'https://localhost',
    'https://[::1]',
    'https://api.example.invalid/',
    'https://api.example.invalid:444',
    'https://user@api.example.invalid',
    'https://api.example.invalid?x=1',
  ]) {
    assert.equal(exactGuidanceHttpsOrigin(bad), null);
    assert.equal(
      HostVdsGuidanceTransport.create({ ...pins, apiOrigin: bad }, f.base, fetcher),
      null,
    );
  }
  for (const bad of ['null', 'file://', 'https://other.example.invalid'])
    assert.equal(
      HostVdsGuidanceTransport.create({ ...pins, actualOrigin: bad }, f.base, fetcher),
      null,
    );
  assert.equal(
    HostVdsGuidanceTransport.create({ ...pins, secureContext: false }, f.base, fetcher),
    null,
  );
  assert.equal(f.calls(), 0);
  assert.equal(calls, 0);
});
test('exact broker route and signed request envelope; no manual Origin or cookies; exact reply shape', async () => {
  const f = source();
  let calls = 0;
  const transport = HostVdsGuidanceTransport.create(pins, f.base, async (input, init) => {
    calls++;
    assert.equal(input, api + '/v1/help-broker');
    assert.equal(init?.method, 'POST');
    assert.equal(init?.mode, 'cors');
    assert.equal(init?.redirect, 'error');
    assert.equal(init?.credentials, 'omit');
    assert.equal(init?.referrerPolicy, 'no-referrer');
    const headers = new Headers(init?.headers);
    assert.equal(headers.has('origin'), false);
    assert.equal(headers.get('Authorization'), 'Bearer synthetic.fixture.token');
    const body = JSON.parse(String(init?.body));
    assert.deepEqual(Object.keys(body), ['data']);
    return response(String(input), {
      result: body.data.action === 'issueDevice' ? challenge() : { none: true },
    });
  })!;
  try {
    await assert.rejects(transport.call({ ...key, url: 'https://other.example.invalid' }));
    await assert.rejects(transport.call({ ...command, op: 'execute' }));
    await assert.rejects(transport.call({ ...command, payload: { uid: 'arbitrary' } }));
    assert.equal(calls, 0);
    assert.deepEqual(Object.keys((await transport.call(key)) as object).sort(), [
      'challenge',
      'expiresAt',
      'nonce',
    ]);
    assert.deepEqual(await transport.call(command), { none: true });
    assert.equal(calls, 2);
  } finally {
    transport.close();
  }
});
test('reject redirect, unexpected URL/status/type, extra envelope/response fields, overflow and invalid UTF-8', async () => {
  const cases = [
    (u: string) => response(u, { result: challenge() }, { redirected: true }),
    (u: string) => response(u + '/other', { result: challenge() }),
    (u: string) => response(u, { result: challenge() }, { status: 403 }),
    (u: string) => response(u, { result: challenge() }, { contentType: 'text/html' }),
    (u: string) => response(u, { result: challenge(), error: 'extra' }),
    (u: string) => response(u, { result: { ...challenge(), unknown: 'extra' } }),
    (u: string) => response(u, { result: challenge() }, { length: '99999' }),
    (u: string) => response(u, { result: 'x'.repeat(17000) }),
    (u: string) => response(u, {}, { raw: new Uint8Array([0xff, 0xff]) }),
  ];
  for (const c of cases) {
    const f = source(),
      t = HostVdsGuidanceTransport.create(pins, f.base, async (input) => c(String(input)))!;
    try {
      await assert.rejects(t.call(key));
    } finally {
      t.close();
    }
  }
});
test('owner enrollment exact explicit begin and distinct confirm, private one-shot challenge and no UID/body authority', async () => {
  const f = source(),
    calls: unknown[] = [];
  const raw = 'a'.repeat(64);
  const t = HostVdsGuidanceTransport.create(pins, f.base, async (input, init) => {
    assert.equal(input, api + '/v1/owner-enrollment');
    const { data } = JSON.parse(String(init?.body));
    calls.push(data);
    if (data.action === 'begin')
      return response(String(input), {
        result: { status: 'confirm-required', challenge: raw, expiresAt: Date.now() + 10000 },
      });
    assert.deepEqual(data, { action: 'confirm-owner-enrollment', challenge: raw });
    return response(String(input), { result: { status: 'enrolled' } });
  })!;
  try {
    await assert.rejects(t.confirmOwnerEnrollment());
    const first = await t.beginOwnerEnrollment();
    assert.equal(first.status, 'confirm-required');
    assert.equal(Object.hasOwn(first, 'challenge'), false);
    assert.deepEqual(calls, [{ action: 'begin' }]);
    assert.deepEqual(await t.confirmOwnerEnrollment(), { status: 'enrolled' });
    await assert.rejects(t.confirmOwnerEnrollment());
    assert.equal(calls.length, 2);
  } finally {
    t.close();
  }
});
test('revocation aborts pending token acquisition or network reply; no late request/result; consumed challenge never retried', async () => {
  for (const stage of ['token', 'fetch']) {
    const f = source(),
      d = deferred<string | null>(),
      pending = deferred<Response>();
    let fetches = 0;
    const began = deferred<void>();
    if (stage === 'token')
      f.base.token = async () => {
        began.resolve();
        return d.promise;
      };
    const t = HostVdsGuidanceTransport.create(pins, f.base, async () => {
      fetches++;
      began.resolve();
      return pending.promise;
    })!;
    const pendingCall = t.call(key);
    await began.promise;
    f.revoke();
    await assert.rejects(pendingCall);
    d.resolve('synthetic.fixture.token');
    pending.resolve(response(api + '/v1/help-broker', { result: challenge() }));
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(fetches, stage === 'token' ? 0 : 1);
    await assert.rejects(t.call(key));
  }
  const f = source();
  let n = 0;
  const t = HostVdsGuidanceTransport.create(pins, f.base, async (input) => {
    n++;
    return n === 1
      ? response(String(input), {
          result: {
            status: 'confirm-required',
            challenge: 'b'.repeat(64),
            expiresAt: Date.now() + 10000,
          },
        })
      : response(String(input), { error: 'uncertain' }, { status: 504 });
  })!;
  await t.beginOwnerEnrollment();
  await assert.rejects(t.confirmOwnerEnrollment());
  await assert.rejects(t.confirmOwnerEnrollment());
  assert.equal(n, 2);
  t.close();
});
test('expired enrollment challenge cannot send confirmation', async () => {
  const f = source();
  let n = 0;
  const t = HostVdsGuidanceTransport.create(pins, f.base, async (input) => {
    n++;
    return response(String(input), {
      result: { status: 'confirm-required', challenge: 'c'.repeat(64), expiresAt: Date.now() + 30 },
    });
  })!;
  await t.beginOwnerEnrollment();
  await new Promise((r) => setTimeout(r, 50));
  await assert.rejects(t.confirmOwnerEnrollment());
  assert.equal(n, 1);
  t.close();
});
