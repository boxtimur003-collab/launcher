# Private own-guidance account boundary (dormant opt-in)

New standalone `helpPrivateGuidanceBoundaryDraft.ts` composes the existing
versioned private transport connector with an account-bound GuidanceClient
lease. It is not imported by the active app, first-party route or legacy
help boundary. `ENABLE_PRIVATE_OWN_GUIDANCE_BOUNDARY` is explicitly false;
production factory returns null before accessing Auth. Existing private
transport production connector also returns null. No real API origin,
route, owner pin, Firebase configuration or startup guard edits. The
current combined release's deliberate startup-integrity mismatch is not
bypassed. No existing product/API/VPN/legacy code changes.

## Boundary behavior

- Future product caller supplies its already initialized official Auth
  object (no SDK initialization or login in this module). The account is
  the exact current User object, not selected from a peer or chat. Every
  connect closes the prior session first, creates an independent random
  auth epoch, and refuses wrong UID or unsupported/unverified account.
- For each private guidance request, token source checks exact account and
  epoch before and after the existing SDK `getIdTokenResult(false)` call.
  No forced refresh, new login, enrollment token or peer token. Explicit
  product project issuer/audience, UID/email verification, exact provider
  and current user providerData, fresh auth_time/iat/exp, no unknown worker
  value/tenant, valid token shape. This is a conservative client preflight,
  not server authentication. Actual certificate/current-self/immutable-pin
  and both-live proof are server responsibilities. No raw token persists
  in the boundary; only passes to the explicit private transport.
- The sole connector is `connectPrivateHostVdsGuidance` (future production
  still disabled) or the explicitly synthetic fixture equivalent. Never
  calls the legacy `GuidanceClient.connect`, HostVDS legacy transport,
  Firebase callable or alternate endpoint. Any failed/private-version
  response is terminal. A superseded or cancelled connect cannot install
  its late client or overwrite the next account lease.
- Account replacement/error and `stopBeforeAuthChange` synchronously close
  the client and transport and notify lease observers before later
  authentication work. Pending token results cannot be sent after that
  fence. Existing explicit requester STOP remains immediate local terminal
  and sends a signed server STOP while account is current. Account/logout
  closure does not depend on a server response and cannot send a stale
  token; pending operation abort or short peer heartbeat expires remaining
  server scope. No claim of instantaneous external revocation.

## Actual synthetic test

The fixture injects the tested `.example.invalid` versioned transport to
an in-process private wire and durable SQLite ledger, fixed synthetic
owner/host identities, synthetic SDK-shaped token results and scoped fake
self authority. Two actual GuidanceClient instances generate independent
WebCrypto P256 keys and use their real local consent gate. The previous
strict public RSA/X509 self-verifier and real local emulator proofs are
separate evidence; this test does not repeat those or contact a service.
No physical gesture or actual Firebase account/token, no external network,
OS input, screen capture, remote desktop or unattended access. The exact
loopback demo-factory environment marker selects a fixture only, no
emulator or network is contacted. All temp state removed.

```sh
node node_modules/esbuild/bin/esbuild scripts/qa/help-private-product-boundary.test.ts --bundle --platform=node --format=cjs --packages=external --outfile=private-boundary-test.cjs
node --test private-boundary-test.cjs
```

6/6 PASS: production boundary hard-off before Auth read; two actual
clients register and perform request/accept/separate local consent, fixed
surface and signed Java marker, signed STOP clears both; actual account
replacement aborts in-flight offer and clears local state; replacement or
explicit stop while SDK token pending denies late request; wrong account,
worker/unknown provider/stale claim rejected before transport and legacy
response never retried; superseded pending connect cannot replace newer
lease. Strict TypeScript and targeted lint also pass. No production
mount or release activation.

Future integration requires independently reviewed first-party origin and
API route/versioned response contract, trusted owner enrollment and current
self proof semantics, durable server/store ownership and discovery/rate
limits, real HTTPS/CORS/latency and actual requester visible consent/STOP.
An explicit approval and startup integrity review are still required;
flipping one gate is not sufficient. Current legacy behavior remains
unchanged until an authorized versioned selection is made.
