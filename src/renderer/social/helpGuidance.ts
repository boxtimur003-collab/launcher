/** Own launcher guidance. This renderer-only capability is deliberately NOT native
 * authority: it can only change four visual markers in its own React surface. */
import {
  HelpLocalGate,
  currentHelpAction,
  currentHelpSnapshot,
  currentHelpSurface,
  helpRole,
  helpSurfaceAfterAction,
  sameHelpScope,
  type HelpIdentity,
  type HelpSnapshot,
  type HelpScope,
  type HelpSurfaceState,
  type HelpSurfaceView,
  type HelpTileId,
} from './helpConsent';
const DOMAIN = 'timor-help-broker/v1';
const empty = (): HelpSurfaceState => ({ selected: null, marker: null });
const id = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(s);
const exact = (x: unknown, keys: string[]): x is Record<string, unknown> =>
  !!x &&
  typeof x === 'object' &&
  !Array.isArray(x) &&
  Object.keys(x).sort().join(',') === keys.slice().sort().join(',');
function canonical(x: unknown): string {
  if (x === null || typeof x === 'boolean' || typeof x === 'string' || Number.isSafeInteger(x))
    return JSON.stringify(x);
  if (Array.isArray(x)) return '[' + x.map(canonical).join(',') + ']';
  if (!x || typeof x !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(x)))
    throw Error('invalid guidance data');
  const r = x as Record<string, unknown>;
  return (
    '{' +
    Object.keys(r)
      .sort()
      .map((k) => JSON.stringify(k) + ':' + canonical(r[k]))
      .join(',') +
    '}'
  );
}
const b64 = (buffer: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
export interface GuidanceAuth {
  uid: string;
  epoch: string;
}
export interface GuidanceLease {
  current(): GuidanceAuth | null;
  subscribe(cb: () => void): () => void;
}
export type GuidanceRpc = (value: object) => Promise<unknown>;
type Reply = Partial<HelpSnapshot> & {
  action?: unknown;
  surface?: unknown;
  none?: true;
  ended?: true;
  ok?: true;
};
type Operation =
  | 'current'
  | 'request'
  | 'accept'
  | 'consent'
  | 'heartbeat'
  | 'pause'
  | 'resume'
  | 'stop'
  | 'action';
const scopePayload = (s: HelpScope) => ({ request: s.request, generation: s.generation });
export interface GuidanceView {
  identity: HelpIdentity;
  snapshot: HelpSnapshot | null;
  local: ReturnType<HelpLocalGate['state']>;
  surface: HelpSurfaceState;
  remoteSurface: HelpSurfaceView | null;
  pending: boolean;
  message: string;
}
export class GuidanceClient {
  private closed = false;
  private key: CryptoKey | null = null;
  private seq = 0;
  private expiresAt = 0;
  private identityValue: HelpIdentity;
  private deviceGeneration = '';
  private queue: Promise<unknown> = Promise.resolve();
  private completed = -Infinity;
  private off: (() => void) | null = null;
  private snapshot: HelpSnapshot | null = null;
  private gate: HelpLocalGate | null = null;
  private surface = empty();
  private remoteSurface: HelpSurfaceView | null = null;
  private remoteSequence = 0;
  private sequence = 0;
  private retired = new Set<string>();
  private epoch = 0;
  private pending = false;
  private pollInFlight: Promise<void> | null = null;
  private waitingHint = false;
  private message = '';
  private timer: ReturnType<typeof setInterval> | null = null;
  private listeners = new Set<(v: GuidanceView) => void>();
  private constructor(
    private lease: GuidanceLease,
    private auth: GuidanceAuth,
    private rpc: GuidanceRpc,
  ) {
    this.identityValue = { uid: auth.uid, ownerUid: '', device: '', verified: false };
  }
  static connect(lease: GuidanceLease, rpc: GuidanceRpc): Promise<GuidanceClient> {
    return GuidanceClient.connectWithWire(lease, rpc, false);
  }
  /** Explicit dormant private-ledger dialect; never falls back to the old wire. */
  static connectPrivateLedger(lease: GuidanceLease, rpc: GuidanceRpc): Promise<GuidanceClient> {
    return GuidanceClient.connectWithWire(
      lease,
      (data) => rpc({ protocol: 'private-ledger-v1', data }),
      true,
    );
  }
  private static async connectWithWire(
    lease: GuidanceLease,
    rpc: GuidanceRpc,
    privateLedger: boolean,
  ): Promise<GuidanceClient> {
    const first = lease.current();
    if (!first || !id(first.uid) || !id(first.epoch)) throw Error('no guidance account');
    const c = new GuidanceClient(lease, { ...first }, rpc);
    c.off = lease.subscribe(() => {
      if (!c.sameAuth()) c.close();
    });
    try {
      const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
        'sign',
        'verify',
      ]);
      c.key = keys.privateKey;
      const { kty, crv, x, y } = await crypto.subtle.exportKey('jwk', keys.publicKey);
      const publicKey = { kty, crv, x, y };
      c.assertAuth();
      const challenge = await rpc({ action: 'issueDevice', publicKey });
      c.assertAuth();
      if (
        !exact(challenge, ['challenge', 'nonce', 'expiresAt']) ||
        !id(challenge.challenge) ||
        !id(challenge.nonce) ||
        !Number.isSafeInteger(challenge.expiresAt) ||
        Number(challenge.expiresAt) <= Date.now() ||
        Number(challenge.expiresAt) > Date.now() + 30000
      )
        throw Error('invalid challenge');
      const signature = await c.sign([
        DOMAIN,
        'register',
        first.uid,
        challenge.challenge,
        challenge.nonce,
        publicKey,
      ]);
      const registration = await rpc({
        action: 'registerDevice',
        challenge: challenge.challenge,
        ...(privateLedger ? { nonce: challenge.nonce } : {}),
        signature,
      });
      c.assertAuth();
      if (
        !exact(registration, ['device', 'generation', 'expiresAt', 'ownerUid']) ||
        !id(registration.device) ||
        !id(registration.generation) ||
        !id(registration.ownerUid) ||
        !Number.isSafeInteger(registration.expiresAt) ||
        Number(registration.expiresAt) <= Date.now() ||
        Number(registration.expiresAt) > Date.now() + 1800000
      )
        throw Error('invalid device');
      c.identityValue = {
        uid: first.uid,
        ownerUid: registration.ownerUid,
        device: registration.device,
        verified: true,
      };
      c.deviceGeneration = registration.generation;
      c.expiresAt = Number(registration.expiresAt);
      return c;
    } catch (e) {
      c.close();
      throw e;
    }
  }
  private sameAuth() {
    try {
      const a = this.lease.current();
      return !this.closed && !!a && a.uid === this.auth.uid && a.epoch === this.auth.epoch;
    } catch {
      return false;
    }
  }
  private assertAuth() {
    if (!this.sameAuth()) throw Error('guidance account changed');
  }
  private async sign(data: unknown) {
    this.assertAuth();
    if (!this.key) throw Error('guidance key closed');
    const sig = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      this.key,
      new TextEncoder().encode(canonical(data)),
    );
    this.assertAuth();
    return b64(sig);
  }
  private identity() {
    return {
      ...this.identityValue,
      verified: this.sameAuth() && this.identityValue.verified && this.expiresAt > Date.now(),
    };
  }
  view(): GuidanceView {
    const identity = this.identity(),
      snapshot =
        this.snapshot && currentHelpSnapshot(identity, this.snapshot, Date.now())
          ? this.snapshot
          : null;
    return {
      identity,
      snapshot,
      local: snapshot ? (this.gate?.state() ?? 'waiting') : 'ended',
      surface: snapshot && this.gate?.remoteMayAct(snapshot.scope) ? { ...this.surface } : empty(),
      remoteSurface:
        snapshot && currentHelpSurface(identity, snapshot, this.remoteSurface, Date.now())
          ? this.remoteSurface
          : null,
      pending: this.pending || this.waitingHint,
      message: this.message,
    };
  }
  subscribe(cb: (v: GuidanceView) => void) {
    this.listeners.add(cb);
    cb(this.view());
    return () => {
      this.listeners.delete(cb);
    };
  }
  private emit() {
    const v = this.view();
    for (const cb of this.listeners) {
      try {
        cb(v);
      } catch {
        /* observers are not authority */
      }
    }
  }
  private async command(op: Operation, payload: Record<string, unknown>): Promise<Reply> {
    const job = this.queue
      .then(async () => {
        this.assertAuth();
        if (!this.identity().verified) throw Error('guidance device expired');
        const wait = Math.ceil(35 - (performance.now() - this.completed));
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        this.assertAuth();
        const at = Date.now(),
          seq = ++this.seq;
        const signature = await this.sign([
          DOMAIN,
          'command',
          this.auth.uid,
          this.identityValue.device,
          this.deviceGeneration,
          seq,
          at,
          op,
          payload,
        ]);
        const r = await this.rpc({
          action: 'command',
          op,
          device: this.identityValue.device,
          generation: this.deviceGeneration,
          seq,
          at,
          payload,
          signature,
        });
        this.completed = performance.now();
        this.assertAuth();
        if (!r || typeof r !== 'object' || Array.isArray(r))
          throw Error('invalid guidance response');
        return r as Reply;
      })
      .catch((e) => {
        this.close();
        throw e;
      });
    this.queue = job.catch(() => undefined);
    return job;
  }
  private checked(r: Reply): HelpSnapshot | null {
    const s = r as HelpSnapshot;
    return s.scope &&
      currentHelpSnapshot(this.identity(), s, Date.now()) &&
      !this.retired.has(s.scope.generation)
      ? s
      : null;
  }
  private exact(scope: HelpScope, phase: HelpSnapshot['phase'], role: 'host' | 'helper') {
    return (
      !!this.snapshot &&
      sameHelpScope(scope, this.snapshot.scope) &&
      this.snapshot.phase === phase &&
      helpRole(this.identity(), scope) === role &&
      currentHelpSnapshot(this.identity(), this.snapshot, Date.now()) &&
      !this.retired.has(scope.generation)
    );
  }
  private set(s: HelpSnapshot | null, r?: Reply) {
    const old = this.snapshot;
    if (s && !old) this.message = '';
    if (!s && old && !this.message) this.message = 'Помощь завершена или связь потеряна.';
    if (old && (!s || !sameHelpScope(old.scope, s.scope))) {
      this.gate?.stop();
      this.retired.add(old.scope.generation);
      this.gate = null;
      this.surface = empty();
      this.remoteSurface = null;
      this.sequence = 0;
      this.remoteSequence = 0;
    }
    this.snapshot = s;
    if (s && helpRole(this.identity(), s.scope) === 'host' && !this.gate)
      this.gate = new HelpLocalGate(s.scope);
    if (
      s &&
      helpRole(this.identity(), s.scope) === 'helper' &&
      currentHelpSurface(this.identity(), s, r?.surface, Date.now()) &&
      r.surface.sequence > this.remoteSequence
    ) {
      this.remoteSurface = r.surface;
      this.remoteSequence = r.surface.sequence;
    }
    if (!s || s.phase !== 'active') this.remoteSurface = null;
    this.emit();
  }
  private async run(op: Operation, payload: Record<string, unknown>, apply: (r: Reply) => void) {
    if (this.pending || !this.identity().verified) throw Error('guidance busy');
    const epoch = this.epoch;
    this.pending = true;
    this.emit();
    try {
      const r = await this.command(op, payload);
      if (epoch === this.epoch && !this.closed) apply(r);
    } finally {
      if (epoch === this.epoch) {
        this.pending = false;
        this.emit();
      }
    }
  }
  async poll() {
    if (this.closed) return;
    const s = this.snapshot;
    if (s && !currentHelpSnapshot(this.identity(), s, Date.now())) {
      this.stop('Срок помощи истёк или связь потеряна.');
      return;
    }
    if (this.pending || this.waitingHint) return;
    const active = s && ['active', 'paused'].includes(s.phase),
      host = !!s && helpRole(this.identity(), s.scope) === 'host';
    if (
      active &&
      host &&
      (!this.gate || this.gate.state() === 'waiting' || this.gate.state() === 'ended')
    ) {
      this.stop();
      return;
    }
    const work = this.run(
      active ? 'heartbeat' : 'current',
      active && s
        ? host && s.phase === 'active'
          ? { ...scopePayload(s.scope), surface: { ...this.surface } }
          : scopePayload(s.scope)
        : {},
      (r) => {
        // A terminal result for this authenticated, still-current scoped heartbeat
        // means the broker has already retired the scope. Do not send a second
        // STOP against that retired scope: it may be correctly rejected and
        // unnecessarily close the entire authenticated guidance client.
        if (
          active && s && this.sameAuth() && this.identity().verified &&
          this.snapshot && sameHelpScope(s.scope, this.snapshot.scope) &&
          exact(r, ['ended']) && r.ended === true
        ) {
          this.message = 'Помощь завершена.';
          this.epoch++;
          this.pending = false;
          this.gate?.stop();
          this.retired.add(s.scope.generation);
          this.set(null);
          return;
        }
        const next = this.checked(r);
        if (
          active &&
          (!next || !s || !sameHelpScope(s.scope, next.scope) || (host && next.phase !== s.phase))
        ) {
          this.stop();
          return;
        }
        if (
          next &&
          helpRole(this.identity(), next.scope) === 'host' &&
          ['active', 'paused'].includes(next.phase) &&
          (!this.gate || this.gate.state() === 'waiting' || this.gate.state() === 'ended')
        ) {
          this.set(next);
          this.stop();
          return;
        }
        if (
          next &&
          host &&
          next.phase === 'active' &&
          this.gate?.remoteMayAct(next.scope) &&
          currentHelpAction(next.scope, r.action, this.sequence, Date.now())
        ) {
          this.sequence = r.action.sequence;
          this.surface = helpSurfaceAfterAction(r.action);
        }
        this.set(next, r);
      },
    );
    this.pollInFlight = work;
    try {
      await work;
    } finally {
      if (this.pollInFlight === work) this.pollInFlight = null;
    }
  }
  start() {
    if (this.timer || this.closed) return;
    let last = -Infinity;
    const tick = () => {
      const s = this.snapshot;
      if (s && !currentHelpSnapshot(this.identity(), s, Date.now())) {
        this.stop('Срок помощи истёк или связь потеряна.');
        return;
      }
      if (!this.identity().verified) {
        this.close();
        return;
      }
      const interval =
          s && s.phase === 'active' && helpRole(this.identity(), s.scope) === 'host' ? 250 : 1000,
        now = performance.now();
      if (this.pending || now - last < interval - 10) return;
      last = now;
      void this.poll().catch(() => this.close());
    };
    this.timer = setInterval(tick, 250);
    tick();
  }
  async request(ownerUid: string) {
    if (this.snapshot || ownerUid !== this.identity().ownerUid || ownerUid === this.auth.uid)
      throw Error('not eligible');
    await this.run('request', { ownerUid }, (r) => {
      const s = this.checked(r);
      if (!s || s.phase !== 'requested' || helpRole(this.identity(), s.scope) !== 'host')
        throw Error('request refused');
      this.set(s);
    });
  }
  async accept(scope: HelpScope) {
    if (!this.exact(scope, 'requested', 'helper')) throw Error('not eligible');
    await this.run('accept', scopePayload(scope), (r) => {
      const s = this.checked(r);
      if (!s || s.phase !== 'helper-accepted' || !sameHelpScope(scope, s.scope))
        throw Error('accept refused');
      this.set(s);
    });
  }
  async consent(scope: HelpScope) {
    if (!this.exact(scope, 'helper-accepted', 'host')) throw Error('not eligible');
    await this.run('consent', scopePayload(scope), (r) => {
      const s = this.checked(r);
      if (
        !s ||
        s.phase !== 'active' ||
        !sameHelpScope(scope, s.scope) ||
        !this.gate?.acceptBrokerGrant(scope)
      ) {
        this.stop();
        return;
      }
      this.set(s);
    });
  }
  async hint(scope: HelpScope, tile: HelpTileId, operation: 'highlight' | 'choose') {
    const fresh = () =>
      this.exact(scope, 'active', 'helper') &&
      currentHelpSurface(this.identity(), this.snapshot!, this.remoteSurface, Date.now());
    if (!fresh() || this.waitingHint) throw Error('not active');
    // React may still display an enabled button as a heartbeat starts. Wait
    // only for that already-started read, never retry a submitted action.
    // Revalidate the exact scope, lease, epoch and fresh surface afterward.
    const epoch = this.epoch,
      existing = this.pollInFlight;
    if (this.pending && !existing) throw Error('guidance busy');
    this.waitingHint = true;
    this.emit();
    try {
      if (existing) await existing;
      if (epoch !== this.epoch || !fresh()) throw Error('stale guidance gesture');
      await this.run('action', { ...scopePayload(scope), tile, operation }, (r) => {
        const s = this.checked(r);
        if (!s || s.phase !== 'active' || !sameHelpScope(scope, s.scope)) {
          this.stop();
          return;
        }
        this.set(s, r);
      });
    } finally {
      this.waitingHint = false;
      this.emit();
    }
  }
  pause() {
    const s = this.snapshot;
    if (!s || !this.exact(s.scope, 'active', 'host') || !this.gate?.remoteMayAct(s.scope)) return;
    this.gate.localInput();
    this.surface = empty();
    this.epoch++;
    this.pending = true;
    this.snapshot = { ...s, phase: 'paused' };
    this.emit();
    const epoch = this.epoch;
    void this.command('pause', scopePayload(s.scope)).then(
      (r) => {
        if (epoch !== this.epoch) return;
        const paused = this.checked(r);
        if (!paused || paused.phase !== 'paused' || !sameHelpScope(s.scope, paused.scope)) {
          this.stop();
          return;
        }
        this.pending = false;
        this.set(paused);
      },
      () => this.close(),
    );
  }
  async resume(scope: HelpScope) {
    if (!this.exact(scope, 'paused', 'host') || this.gate?.state() !== 'paused')
      throw Error('not paused');
    await this.run('resume', scopePayload(scope), (r) => {
      const s = this.checked(r);
      if (
        !s ||
        s.phase !== 'active' ||
        !sameHelpScope(scope, s.scope) ||
        !this.gate?.localResume(scope)
      ) {
        this.stop();
        return;
      }
      this.set(s);
    });
  }
  stop(reason = 'Помощь завершена.') {
    const s = this.snapshot;
    if (!s) return;
    this.message = reason;
    this.epoch++;
    this.pending = false;
    this.gate?.stop();
    this.retired.add(s.scope.generation);
    this.set(null);
    void this.command('stop', scopePayload(s.scope)).catch(() => this.close());
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.epoch++;
    this.pending = false;
    this.gate?.stop();
    this.key = null;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.off?.();
    this.off = null;
    this.set(null);
    this.listeners.clear();
  }
}
