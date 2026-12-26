# Explicit dormant private transport selection

This narrow source integration updates the **existing dormant**
`helpGuidanceBoundary.ts` to use a pure selection coordinator. No product
component, first-party route, Native/Windows/Android UI or caller is changed
to select private. `ENABLE_OWN_LAUNCHER_GUIDANCE`, new
`ENABLE_PRIVATE_GUIDANCE_SELECTION`, private product boundary and private
transport production gates remain false. Existing HostVDS/app origin pins
stay null; no actual URL/route, Firebase configuration/rules, shared API or
VPN edits. The startup guard's immutable reviewed boundary hash is not
updated: the deliberate current mismatch remains fail-closed and this
changed boundary requires a future explicit integrity review.

## Selection contract

- Before any explicit private request, existing `connectOwnGuidance(uid)`
  default still invokes exactly the existing legacy connector, preserving
  its gate, current Auth checks and legacy endpoint validation. An unknown
  runtime transport value cannot fall through to legacy.
- Optional `connectOwnGuidance(uid, 'private')` selects the private dialect
  **before** closing old guidance/enrollment and before any async work.
  Private selection requires both existing and new false gates, then the
  separate private product boundary factory (also false). No real private
  production connector currently exists. If unavailable, malformed or
  failed, return null, never call the legacy connector or enrollment.
- Private selection remains latched even on failure. Subsequent omitted
  mode/default legacy calls and old begin/confirm enrollment are denied
  until explicit session STOP/auth-reset (`stopOwnGuidanceBeforeAuthChange`)
  closes both sides and resets the selection. This is a new session, not a
  fallback. A closure fault makes the selector terminal for all further
  connections; all legacy session/client close attempts still run before
  reporting failure. No old authority intentionally left running.
- Every private selection and STOP/reset fences older pending results.
  Late legacy/private clients from older generation close and return null;
  private returned client must still be the current account-bound client.
  Existing PrivateOwnGuidanceBoundary independently closes its lease,
  client and transport on account replacement and token cancellation.
- Existing legacy owner enrollment remains unchanged when no private
  selection exists; private enrollment is not implemented or delegated to
  legacy. Explicit approved startup, trusted immutable owner enrollment,
  real current self proof, pinned actual HTTPS and service discovery remain
  prerequisites.

## Actual synthetic regression

Existing `scripts/qa/help-private-product-boundary.test.ts` now covers the
new coordinator and integrated boundary, in addition to prior six tests.
From repository root using existing esbuild and Node:

```sh
node node_modules/esbuild/bin/esbuild scripts/qa/help-private-product-boundary.test.ts --bundle --platform=node --format=cjs --packages=external --outfile=private-selection-test.cjs
node --test private-selection-test.cjs
```

11/11 PASS, targeted strict TypeScript and ESLint pass. Additional tests:

- explicit unavailable private request blocks all default/legacy until
  explicit reset, unknown mode denied;
- pending old legacy/private results close, closure fault prevents both
  future paths;
- actual synthetic private selector with two existing GuidanceClients,
  independent WebCrypto registration through fixed .invalid fake transport
  to real SQLite/wire, separate requester consent, signed marker and STOP,
  no legacy invocation;
- actual account replacement while hint is pending closes private client,
  aborts request, prevents marker, leaves selection latched until reset;
- exact integrated `helpGuidanceBoundary.ts` entrypoint bundled with only
  Firebase imports replaced by an Auth getter/subscription trap. Both
  actual production gates false; private/default/enrollment entrypoints
  return null without touching SDK/Auth or login, reset safe. This verifies
  dormant wrapper behavior, not an enabled real route.

No network, actual user account/token, real Firebase data/API/credentials,
new login, native click/window proof, OS input or screen capture. Real
physical user consent, trusted authority, signed release, actual
first-party HTTPS/CORS/latency and server deployment remain separate.
