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
  and stale revision deny. No raw ID token persists. Schema v2 rejects v1
  without reset or migration; explicit production migration remains separate.
  Device allocation binds exact UID, role, auth_time, key, seq, finite expiry.
- `command(revision,actor,signed)` uses the real broker canonical
  command and signature verifier, exact device binding and next sequence.
  Single-session fixture requires exactly one fresh enrolled helper.
  Request, helper acceptance, separate requester consent, heartbeat,
  pause/resume, signed STOP/device close; no hint payload or OS action.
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
bytes/permissions, and CAS one winner, one-time signed enrollment/device challenge CAS, restart/expiry challenge denial, prior-schema no reset, plus rollback after abrupt child exit before COMMIT. All fixture directories removed.
No emulator or production service is needed for this isolated test.

## Remaining production NO-GO

This is a deliberately constrained ledger, not a replacement for the
existing broker's private challenge/rate/device/marker transactions.
Before any launch, connect the existing verified owner-enrollment eligibility and fresh
dual-self actor proof to the newly tested private challenge issue/consume
ports, then implement exact dual-self broker command/paired receipt integration
(including existing 1-second hint life and 5-second heartbeat), service
ownership/IAM and authenticated local filesystem ownership, Linux
supervisor restart fencing, resource limits, backup/restore and
anti-rollback policy. A root/storage operator can rewrite or restore an
old database and recompute an unkeyed checksum; no claim of adversarial
rollback protection. The production factory always throws. Cross-store
Auth/Firestore/RTDB/local transactions still cannot be atomic; require
both current self proofs and immediate local revoke/expiry. No actual
TLS/VPS latency, power-loss, real enrollment, or two-device
deployment verified here.
