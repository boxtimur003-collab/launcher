import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  GuidanceClient,
  type GuidanceLease,
  type GuidanceAuth,
} from '../src/renderer/social/helpGuidance';
import { OwnGuidancePanel } from '../src/renderer/components/OwnGuidancePanel';
const { createHelpBroker } = require('../functions/help-broker.cjs');
const HOST = 'synthetic-friend',
  OWNER = 'synthetic-owner';
type Row = Record<string, unknown>;
type Ref = { path: string };
function memoryStore() {
  const rows = new Map<string, Row>([
    [`friendships/${HOST}_${OWNER}`, { status: 'accepted', users: [HOST, OWNER] }],
  ]);
  let queue: Promise<unknown> = Promise.resolve();
  const store = {
    doc: (path: string) => ({ path }),
    runTransaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
      const job = queue.then(async () => {
        const copy = new Map([...rows].map(([key, v]) => [key, structuredClone(v)]));
        let wrote = false;
        const tx = {
          get: async (r: Ref) => {
            assert.equal(wrote, false, 'transaction reads before writes');
            return { exists: copy.has(r.path), data: () => copy.get(r.path) };
          },
          create: (r: Ref, v: Row) => {
            wrote = true;
            assert.equal(copy.has(r.path), false);
            copy.set(r.path, structuredClone(v));
          },
          set: (r: Ref, v: Row, o?: { merge?: boolean }) => {
            wrote = true;
            copy.set(r.path, structuredClone(o?.merge ? { ...copy.get(r.path), ...v } : v));
          },
          update: (r: Ref, v: Row) => {
            wrote = true;
            assert.equal(copy.has(r.path), true);
            copy.set(r.path, structuredClone({ ...copy.get(r.path), ...v }));
          },
          delete: (r: Ref) => {
            wrote = true;
            copy.delete(r.path);
          },
        };
        const out = await fn(tx);
        rows.clear();
        for (const [k, v] of copy) rows.set(k, v);
        return out;
      });
      queue = job.catch(() => undefined);
      return job;
    },
  };
  return { rows, store };
}

function lease(uid: string) {
  let current: GuidanceAuth | null = { uid, epoch: 'fixture-' + uid };
  const callbacks = new Set<() => void>();
  const source: GuidanceLease = {
    current: () => current,
    subscribe(cb) {
      callbacks.add(cb);
      return () => {
        callbacks.delete(cb);
      };
    },
  };
  return {
    source,
    revoke() {
      current = null;
      for (const cb of callbacks) cb();
    },
  };
}
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
function markup(c: GuidanceClient) {
  const no = () => {
    throw Error('SSR does not perform actions');
  };
  return renderToStaticMarkup(
    createElement(OwnGuidancePanel, {
      view: c.view(),
      onAccept: no,
      onConsent: no,
      onPause: no,
      onResume: no,
      onStop: no,
      onHint: no,
    }),
  );
}
async function fixture() {
  const { rows, store } = memoryStore(),
    registeredAt = Math.floor(Date.now() / 1000) - 10;
  const auth = {
    verifyIdToken: async (token: string) => {
      assert.ok(token === HOST || token === OWNER);
      return {
        uid: token,
        auth_time: registeredAt,
        exp: registeredAt + 3600,
        email_verified: true,
      };
    },
  };
  const broker = createHelpBroker({
    auth,
    firestore: store,
    serverTimestamp: () => Date.now(),
    pinnedOwnerUid: OWNER,
    enabled: true,
    requireTrustedPeer: true,
    peerGuard: async ({ uid, authTime }: { uid: string; authTime: number }) =>
      (uid === HOST || uid === OWNER) && authTime === registeredAt,
  });
  const hl = lease(HOST),
    ol = lease(OWNER);
  let hold: null | { entered: () => void; release: Promise<void> } = null;
  let holdOwner: null | { entered: () => void; release: Promise<void> } = null;
  let actionAttempts = 0;
  const rpc = (uid: string) => async (data: object) => {
    if (uid === OWNER && (data as { op?: string }).op === 'action') actionAttempts++;
    const r = await broker({
      auth: { uid },
      rawRequest: { headers: { authorization: 'Bearer ' + uid } },
      data,
    });
    if (uid === HOST && hold && r.action) {
      const h = hold;
      hold = null;
      h.entered();
      await h.release;
    }
    if (uid === OWNER && holdOwner && (data as { op?: string }).op === 'heartbeat') {
      const h = holdOwner;
      holdOwner = null;
      h.entered();
      await h.release;
    }
    return r;
  };
  const host = await GuidanceClient.connect(hl.source, rpc(HOST)),
    owner = await GuidanceClient.connect(ol.source, rpc(OWNER));
  return {
    rows,
    host,
    owner,
    hl,
    ol,
    actionAttempts: () => actionAttempts,
    holdOwner() {
      let entered!: () => void, release!: () => void;
      const reached = new Promise<void>((r) => (entered = r)),
        pending = new Promise<void>((r) => (release = r));
      holdOwner = { entered, release: pending };
      return { reached, release };
    },
    hold() {
      let entered!: () => void, release!: () => void;
      const reached = new Promise<void>((r) => (entered = r)),
        pending = new Promise<void>((r) => (release = r));
      hold = { entered, release: pending };
      return { reached, release };
    },
    close() {
      host.close();
      owner.close();
    },
  };
}
test('own launcher guidance actual independent WebCrypto clients, broker, view, consent, shared hint, pause/resume, held response STOP', async () => {
  const f = await fixture();
  try {
    await f.owner.poll();
    await f.host.request(OWNER);
    const scope = f.host.view().snapshot!.scope;
    assert.notEqual(scope.hostDevice, scope.helperDevice);
    assert.match(markup(f.host), /Доступ не разрешён/);
    await f.owner.poll();
    assert.match(markup(f.owner), /Принять запрос/);
    await assert.rejects(f.owner.hint(scope, 'java', 'highlight'));
    await f.owner.accept(scope);
    await f.host.poll();
    assert.match(markup(f.host), /Разрешить общую схему/);
    assert.doesNotMatch(markup(f.owner), /Подсветить/);
    await f.host.consent(scope);
    await f.host.poll();
    await f.owner.poll();
    assert.match(markup(f.owner), /Подсветить/);
    await f.owner.hint(scope, 'java', 'highlight');
    await f.host.poll();
    assert.deepEqual(f.host.view().surface, { selected: null, marker: 'java' });
    assert.match(markup(f.host), /Подсвечено/);
    await f.host.poll();
    await f.owner.poll();
    assert.match(markup(f.owner), /Подсвечено/);
    f.host.pause();
    assert.equal(f.host.view().local, 'paused');
    assert.deepEqual(f.host.view().surface, { selected: null, marker: null });
    await wait(100);
    await f.owner.poll();
    assert.doesNotMatch(markup(f.owner), /Подсветить/);
    assert.match(markup(f.host), /Продолжить подсказки/);
    await f.host.resume(scope);
    await f.host.poll();
    await f.owner.poll();
    await wait(270);
    await f.owner.hint(scope, 'connection', 'choose');
    const held = f.hold(),
      poll = f.host.poll();
    await held.reached;
    f.host.stop();
    assert.equal(f.host.view().snapshot, null);
    assert.deepEqual(f.host.view().surface, { selected: null, marker: null });
    held.release();
    await poll;
    await wait(100);
    assert.equal(f.host.view().snapshot, null);
    assert.equal(f.rows.get('helpBrokerSessions/' + scope.request)?.phase, 'ended');
  } finally {
    f.close();
  }
});
test('reject and auth revoke close guidance, no local grant', async () => {
  const f = await fixture();
  try {
    await f.owner.poll();
    await f.host.request(OWNER);
    const scope = f.host.view().snapshot!.scope;
    await f.owner.poll();
    assert.match(markup(f.owner), /Отказаться от помощи/);
    f.owner.stop();
    await wait(100);
    await f.host.poll();
    assert.equal(f.rows.get('helpBrokerSessions/' + scope.request)?.phase, 'ended');
    assert.equal(f.host.view().snapshot, null);
    f.hl.revoke();
    assert.equal(f.host.view().identity.verified, false);
    assert.equal(markup(f.host), '');
  } finally {
    f.close();
  }
});
test('expired held action never paints and a late response cannot reopen after auth is removed', async () => {
  const f = await fixture();
  try {
    await f.owner.poll();
    await f.host.request(OWNER);
    const scope = f.host.view().snapshot!.scope;
    await f.owner.poll();
    await f.owner.accept(scope);
    await f.host.poll();
    await f.host.consent(scope);
    await f.host.poll();
    await f.owner.poll();
    await f.owner.hint(scope, 'minecraft', 'choose');
    const held = f.hold(),
      poll = f.host.poll();
    await held.reached;
    await wait(1100);
    held.release();
    await poll;
    assert.deepEqual(f.host.view().surface, { selected: null, marker: null });
    await f.host.poll();
    await f.owner.poll();
    await f.owner.hint(scope, 'java', 'highlight');
    const late = f.hold(),
      pending = f.host.poll();
    await late.reached;
    f.hl.revoke();
    assert.equal(f.host.view().snapshot, null);
    assert.equal(f.host.view().identity.verified, false);
    late.release();
    await assert.rejects(pending);
    assert.deepEqual(f.host.view().surface, { selected: null, marker: null });
  } finally {
    f.close();
  }
});

async function active(f: Awaited<ReturnType<typeof fixture>>) {
  await f.owner.poll();
  await f.host.request(OWNER);
  const scope = f.host.view().snapshot!.scope;
  await f.owner.poll();
  await f.owner.accept(scope);
  await f.host.poll();
  await f.host.consent(scope);
  await f.host.poll();
  await f.owner.poll();
  return scope;
}
test('one valid helper gesture concurrent with already-started heartbeat must not be lost', async () => {
  const f = await fixture();
  try {
    const scope = await active(f);
    const hold = f.holdOwner(),
      poll = f.owner.poll();
    await hold.reached;
    const hint = f.owner.hint(scope, 'java', 'highlight');
    let rejection: unknown;
    void hint.catch((e) => {
      rejection = e;
    });
    await wait(30);
    assert.equal(f.actionAttempts(), 0);
    hold.release();
    await poll;
    await hint;
    assert.equal(rejection, undefined);
    assert.equal(f.actionAttempts(), 1);
    await f.host.poll();
    assert.equal(f.host.view().surface.marker, 'java');
  } finally {
    f.close();
  }
});
test('queued helper gesture cannot send after stop or auth revocation', async () => {
  for (const condition of ['stop', 'revoke']) {
    const f = await fixture();
    try {
      const scope = await active(f);
      const hold = f.holdOwner(),
        poll = f.owner.poll();
      void poll.catch(() => undefined);
      await hold.reached;
      const hint = f.owner.hint(scope, 'java', 'highlight');
      void hint.catch(() => undefined);
      await wait(20);
      assert.equal(f.actionAttempts(), 0);
      if (condition === 'stop') f.owner.stop();
      else f.ol.revoke();
      hold.release();
      await poll.catch(() => undefined);
      await assert.rejects(hint);
      assert.equal(f.actionAttempts(), 0);
      assert.equal(f.owner.view().snapshot, null);
    } finally {
      f.close();
    }
  }
});
test('queued helper gesture cannot use a surface that expires while waiting', async () => {
  const f = await fixture();
  try {
    const scope = await active(f);
    const hold = f.holdOwner(),
      poll = f.owner.poll();
    await hold.reached;
    const hint = f.owner.hint(scope, 'java', 'highlight');
    void hint.catch(() => undefined);
    await wait(1900);
    hold.release();
    await poll;
    await assert.rejects(hint, /stale guidance gesture/);
    assert.equal(f.actionAttempts(), 0);
  } finally {
    f.close();
  }
});
