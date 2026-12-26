# Private own-guidance generation ledger (demo only)

This is the next narrow persistence feasibility experiment, not an enabled
help broker, an authentication authority, or a full remote desktop. The
existing product and dual-self gates remain false. No HTTP route, Firebase
credentials, token field, screen capture, input injection, or deployment.

## Trust and transaction boundary

The synthetic Linux-only factory accepts only an existing mode-0700,
current-UID-owned, non-symlink direct child of the system temp directory
with a fixed demo prefix, and only its mode-0600 single-link SQLite file.
Creation is explicit and exclusive; opening a missing/corrupt store is not
a fresh enrollment. Node 24 builtin SQLite, no extra dependencies. SQLite
BEGIN IMMEDIATE, revision conditional UPDATE, FULL synchronous and a
bounded busy timeout; exact shapes and SHA-256 integrity checksum checked
on every load. Checksum detects accidental inconsistency, not an attacker
with write access. No arbitrary SQL, paths, or data fields from a client.

- `start()` is the explicit service-start fence: increments persisted boot
  generation, retires all prior consents/devices/challenges, retains immutable pin
  and monotonically allocated identifier counter. Service supervisor must
  perform this on each restart before any request. `attach(boot)` is a
  **trusted same-boot worker-only** operation, not a way to restore a
  client's stale consent. Old workers fail subsequent transactions.
- `issueChallenge(revision,purpose,actor,jwk)` and
  `consumeChallenge(revision,purpose,actor,input)` replace direct enrollment
  and registration. The **trusted server** must already verify the self
  actor on each operation, including the first owner eligibility and Google
  subject hash; no arbitrary helper or email-only claim may become that
  receipt. No caller-supplied persistent pin. Challenge exact purpose, UID,
  role, auth_time, Google digest and public P-256 key; only a hash of the
  random nonce persists, expiry <=30s. The enrollment signature has a distinct
  domain, device signature uses the existing broker registration domain.
  Consumption and creation of immutable pin or device happen in a single
  revision CAS; a winning first enrollment retires all competing enrollment
  challenges. Replay, wrong actor/digest/key/purpose, timeout, boot change,
  and stale revision deny. No raw ID token persists. Schema v4 rejects earlier schemas
  without reset or migration; explicit production migration remains separate.
  Device allocation binds exact UID, role, auth_time, key, seq, finite expiry.
- `command(revision,actor,signed)` uses the real broker canonical
  command and signature verifier, exact device binding and next sequence.
  Single-session fixture requires exactly one fresh enrolled helper.
  Request, helper acceptance, separate requester consent, heartbeat,
  pause/resume, signed STOP/device close; no OS action.
- `preflightPair` validates exact active scope and signature on a clone,
  with no sequence reservation. `pairHint` commits both exact signed commands
  (owner fixed hint plus requester heartbeat) in one CAS. Both device seqs
  and the bounded action counter advance together, or neither does. No pending action
  is persisted. Only the exact requester gets the 1s-or-shorter fixed tile
  marker; owner receives only the phase snapshot. No general text, mouse,
  coordinates, pixels or clipboard. A consumed action cannot be replayed.
  The existing dual-self rendezvous now has a demo private pair service
  composition: fresh current proofs before preadmission and paired commit,
  again before release; exact retirement on abort, timeout, STOP or proof
  failure. No tokens persist; active request closures drop at completion. STOP port
  validates the caller's own current proof and signature; if unavailable,
  the client must still stop locally and server pending/heartbeat expiry
  remains fail-closed. No claim of instantaneous external revocation.
  The trusted actor receipt must come from fresh self proof outside this
  store for each command; a JSON boolean from a client is not authority.
- `readCurrent(scope)`, `retire(scope)` are exact private rendezvous
  ports. Retirement applies only to the same full request/generation and
  both exact devices. Expiry cleanup and high-water wall clock persist
  even on an expiry-triggering rejected command/read. IDs are not reused;
  old signed scopes cannot be resurrected after physical row cleanup.
  A nonterminal consent is never recovered across explicit service restart.

## Reproduce

From repository root, Node 24 on Linux:

```sh
node --test scripts/qa/help-private-ledger.test.cjs
```

Actual tests use temporary private directories, synthetic identities, real
P-256 signatures and independent Node processes competing for the same
SQLite revision. They cover separate consent, signed replay/wrong-device
negatives, stop and exact retirement, restart persistence and stale boot
fence, expiry/clock rollback, immutable pin and wrong identity, corrupted
bytes/permissions, and CAS one winner, atomic paired rollback/one-use receipt/STOP, one-time signed enrollment/device challenge CAS, restart/expiry challenge denial, prior-schema no reset, plus rollback after abrupt child exit before COMMIT. All fixture directories removed.
No emulator or production service is needed for this isolated test.

## Actual emulator pair proof

The complementary `scripts/qa/help-private-pair-emulator.test.cjs` uses the
exact existing `help-dual-self-proof-draft` and `help-self-rule-reads-draft`
ports, actual loopback Auth/Firestore/RTDB demo emulators, unchanged
repository rules, two synthetic Google accounts and separate P-256 keys.
Admin SDK is used only for emulator seeding/revoking synthetic identities;
the pair service itself uses caller-self proof. No network except exact
loopback emulators. Initial fixture has a known synthetic owner subject,
not a production enrollment authority; prospective scope in setup is only
for exact self-rule friendship reads. Request/accept/consent use genuine
signed ledger operations and fresh individual self proofs; this lower-level fixture does not implement the client wire; the
separate versioned wire fixture below adds that proof.

Use the existing pinned emulator setup from
`docs/help-dual-self-exact-rule-reads-dormant.md` and the same exact
`scripts/qa/firebase-dual-self-rules-demo.json` with unchanged rule copies
in an isolated directory; replace the test command with
`node --test scripts/qa/help-private-pair-emulator.test.cjs` (when run from
repository root with the approved synthetic fixture SDK and emulator
environment). Actual run: four passes: signed request/accept/consent,
one-use marker and STOP; actual Auth revoke after SQLite commit before
receipt (fresh Auth denies); exact rule deletion while pending and restart
fence; signed requester STOP while owner request pending. Unit suite:
ten passes, including rollback of the first command's seq after the
second signature fails. The paired service is a private active-session
port, not an HTTP endpoint.

## Remaining production NO-GO

This is a deliberately constrained ledger, not a replacement for the
existing broker's private challenge/rate/device/marker transactions.
Before any launch, connect the existing verified owner-enrollment eligibility and fresh
dual-self actor proof to the newly tested private challenge issue/consume
ports, then replace the synthetic fixed-pair locator, implement production rate
limits and authenticated transport, and complete actual UI/window consent
proof (see the newer versioned wire stage below), service
ownership/IAM and authenticated local filesystem ownership, Linux
supervisor restart fencing, resource limits, backup/restore and
anti-rollback policy. A root/storage operator can rewrite or restore an
old database and recompute an unkeyed checksum; no claim of adversarial
rollback protection. The production factory always throws. Cross-store
Auth/Firestore/RTDB/local transactions still cannot be atomic; require
both current self proofs and immediate local revoke/expiry. No actual
TLS/VPS latency, power-loss, real enrollment, or two-device
deployment verified here.

## Actual GuidanceClient versioned private wire (newer stage)

GuidanceClient.connectPrivateLedger explicitly wraps requests in
`{protocol:'private-ledger-v1', data}` and echoes the one-time registration
nonce along with existing signed challenge. The old connect path retains
its previous wire without protocol envelope or nonce; no automatic
fallback in either direction. No product component calls the new method.

The private wire composes the ledger and pair service for one explicitly
synthetic requester UID and immutable synthetic owner pin. This fixed pair
restriction is not a production discovery strategy. Each participant
supplies only their own active-request token to the trusted self verifier;
none is returned to the other peer or persisted. Both-live setup uses a
bounded 900ms offer/current rendezvous. Request, helper acceptance and
separate requester consent each consume both exact signed commands in one
private CAS after fresh current proof of both, then recheck both before
receipt. A requester can still STOP locally regardless of service result.
Current discovery and fixed surface heartbeats are own-verified and scoped.
Only two fixed tile-state fields may persist with <=1800ms lifetime. Valid
signed old heartbeat in a terminal ledger gets only ended; it cannot
recreate a session. The helper must receive genuinely fresh declarative
surface before hint(), as the existing client requires; no gate override.

Actual local synthetic `scripts/qa/help-private-wire-emulator.test.ts`
imports existing renderer GuidanceClient and HelpLocalGate (two independent
nonexportable WebCrypto signing keys), no mock client. Bundle with the
repository's existing esbuild from root:

```sh
node node_modules/esbuild/bin/esbuild scripts/qa/help-private-wire-emulator.test.ts --bundle --platform=node --format=cjs --packages=external --outfile=/tmp/private-wire-test.cjs
```

Run it via the exact loopback emulator fixture recipe above with the
synthetic Firebase Admin SDK on NODE_PATH. Actual result: 2/2 passes:
full registration, both-live request, accept, separate local consent,
genuine client surface heartbeat, client hint, host Java marker, signed
STOP and both local clients terminal; then actual legacy wire client
rejection and owner Auth revocation during request offer (no session/grant).
Existing 4/4 lower-level pair tests and 10/10 unit regressions also pass on
these source bytes. This is programmatic synthetic client consent, not a
physical user/native window or browser gesture. Existing Firebase rules are
not modified.

Still production NO-GO: replace synthetic fixed-pair locator with explicit
trusted owner availability and verified eligible friend discovery, implement
production rate limits and cancellable authenticated HTTPS transport, and
complete actual UI/window/two-device consent proof. The versioned client and
private paired receipt are now tested; existing 1-second hint life and
5-second heartbeat remain unchanged. Trusted first owner eligibility and
live server/public cert authority remain separate prerequisites.
