# Diagnostics rollout (disabled by default)

This is a source/staging checklist, not an instruction to enable diagnostics
automatically. No billing change is needed: project launcher-timor uses Spark,
so a dedicated outbound VPS worker is the intended execution environment.
Read-only inspection found the worker service is not currently installed;
existing media and TURN services must be preserved. The client release does
not deploy rules, install the worker, or enable diagnostics.
Firebase Cloud Functions deployment requires Blaze and is not part of this rollout.

## Data and retention

* Only the existing coarse, per-session OS/browser/app/permission state and
  nickname, with timestamps. No raw user-agent, IP, hardware IDs, device names,
  recording, or chat contents. Older diagnostic paths are cleanup-only.
* Session records: 5-minute retention target; requests: 2 minutes; last-active:
  7 days. Clients stop foreground heartbeats in the background and remove
  ephemeral rows on disconnect when possible. Server maintenance handles orphans.
* Maintenance queries only these five diagnostic branches, limits root keys,
  visits and transactions per pass, and atomically rechecks stale rows. Nested
  Firebase queries return child payloads (not shallow keys); in overload the
  lease is revoked and an operator must review/clear the backlog rather than
  enlarge limits blindly. Expiration is best-effort while the VPS is unavailable:
  no client read/write is permitted after the short lease expires.
* Owner cannot write the lease via a client, including a verified owner. Only
  the separately approved backend identity may renew it, every 60s after a
  successful cleanup pass, with a 150s deadline. Old boolean flags and clients
  are fail-closed. On expiry clients unsubscribe and rules deny new writes/reads;
  cleanup deletes remain possible when authorized. No new diagnostic grants or
  recording occur.

## Before rollout

1. **Keep the rollout off.** Do not change the Spark plan, add OAuth scopes,
   create/download credentials, or enable a worker environment flag yet.
2. Run local tests and the official RTDB emulator with the exact current rules
   under a demo project (synthetic identities only), plus main/renderer/mobile
   builds and web syntax. Verify owner/ordinary/unverified/tombstoned cases,
   expiry, full cleanup before Auth deletion, refusal to enable on backlog or
   startup failure, and no diagnostic collection with worker opt-in unset.
   Run the explicit demo-only emulator check using firebase.diagnostics.qa.json:
   firebase emulators:exec --project demo-timor-diagnostics --config firebase.diagnostics.qa.json --only database "node scripts/diagnostic-rules-emulator.mjs".
3. With explicit deployment approval, verify the live project ID and review
   rules diff; back up rule **configuration** and existing worker code only,
   not account records. Deploy exact new database rules while worker opt-in
   remains unset; confirm diagnostics stays off. Deploy new clients together.
4. Only after separately authorizing the dedicated service identity and
   protected credential provisioning, install the outgoing worker (no new
   inbound ports). Reuse a suitable existing dedicated restricted identity
   only if verified; do not recycle media credentials or use owner/editor.
   Keep both service opt-ins unset/disabled until explicitly approved. The
   worker still connects and sweeps old job/reply records even when disabled;
   do not start it against production for a dry run. The Admin SDK defaults
   to bypassing database rules; IAM scope is not a per-record path ACL.
   Require the separately reviewed restricted backend architecture before activation.
   Verify it can reach the project and has the permissions needed by the
   existing account management path (Auth/Firestore/RTDB), service is healthy,
   and CINEMA_ACCOUNTS is enabled. Never list or delete real accounts just to
   test. Use a disposable synthetic test account only with explicit separate
   authorization for that record, or verify entire deletion in a staging
   emulator, including tombstone and all five diagnostic paths. Do not rely on
   a client-only or direct Firebase Auth deletion.
5. The existing account deletion handler first tombstones the account in both
   databases, removes diagnostic/profile paths, revokes refresh tokens, then
   deletes Auth. Preserve this order. Verify exact deployed worker version before
   any diagnostic rollout. If worker permission/region/network problems remain,
   leave diagnostics disabled.
6. Only after explicit rollout approval, set CINEMA_DIAGNOSTICS=enabled on the
   approved worker alongside CINEMA_ACCOUNTS=enabled and restart the worker.
   A successful bounded sweep is required before it issues a short lease.
   Verify with synthetic session(s): owner can read permitted coarse state,
   ordinary peers cannot read diagnostic records, requests reach only the
   selected fresh foreground session, and no microphone/camera is automatically
   acquired. Review no-cost RTDB usage and generic worker health.
7. Do not promise continuous collection when the server is offline; stale data
   is hidden/denied by lease expiry and removed on resumed maintenance.

## Rollback

* Immediately stop renewing the lease: unset diagnostic opt-in and stop/restart
  the worker appropriately, then remove the lease through the already-authorized
  Admin SDK. If unavailable, rules reject new reads/writes after at most 150s
  from the last successful renewal (assuming correct server clock).
* Keep the hardened rules, all tombstones and account deletion semantics. Do not
  revert to legacy diagnostic collection.
* With approval, purge only the five diagnostic branches through the authorized
  worker/Admin SDK, retaining other account/chat/voice/game records and rules.
  No broad database restore or billing change is needed. Restore the previous
  worker version only after diagnostics are disabled; the old worker cannot
  renew the object lease.
