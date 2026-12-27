# Owner self-response diagnostic (independent, dormant)

Purpose: distinguish actual field presence from inferred defaults in the
current user's official Firebase `accounts:lookup` response. This is a
read-only diagnostic, not owner enrollment, remote help authority, or a
change to the strict public-self verifier. No product route/import/mount,
no deployment, no rules or data changes. `ENABLE_OWNER_SELF_DIAGNOSTIC`
is explicitly false and the production wrapper returns before accessing
Auth, DOM or network. The optional button component is not mounted.

## Exact future interaction

Only an already authenticated official Firebase SDK default-app session on
the exact first-party `https://timurcall.web.app/help/` top-level secure
route, with existing verified owner UI eligibility and Google provider,
may click the button. Genuine browser `MouseEvent` (`isTrusted`), current
user activation, focus and visible document required. Owner eligibility
is only a UI restriction: it is not an immutable enrollment pin and this
diagnostic cannot grant a capability.

One click reads the existing `User.getIdTokenResult(false)` without
forcing refresh, requesting any new login or displaying credentials. A
normal SDK refresh may use its usual official HTTPS Secure Token service
if the existing session needs it. The diagnostic sends only the current
ID token, in one POST body `{idToken}` to the fixed official HTTPS
Identity Toolkit accounts:lookup endpoint, using the existing default
Firebase app's public Web API key. No user/peer selector, secret key,
external host, URL override, automatic poll or retry. Browser fetch:
redirect:error, credentials:omit, cache:no-store, referrerPolicy:no-referrer,
keepalive:false; exact final URL and HTTP200 JSON required. Max response
32768 bytes, duplicate keys/invalid JSON rejected, five-second cancellation.
No redirect or token forwarding to launcher/HostVDS. The current `/help/`
CSP already includes `https://identitytoolkit.googleapis.com` and
`https://securetoken.googleapis.com`; no CSP relaxation is proposed.

Abort if auth switches/logs out, focus is lost, document hidden, page
unloads, or time limit passes. Check exact current user/focus before token
read, before request, after response and before rendering. If self
identity/email verification mismatch, only `completed=true` and
`identityMatches=false` are returned; no other observations from the
mismatched record. Pending/previous UI output clears on account change,
blur, pagehide and hidden. No storage, telemetry or logging. The normal
browser network inspector can inherently inspect its own request; do not
ask the person to copy screenshots of request headers/body, raw JWT,
provider ID or account details.

## Boolean disclosure only

Exactly 14 booleans: completed; exact self identity match; disabled field
present/explicit true/explicit false; customAttributes field present and
is unambiguous JSON object; worker claim absent/explicit true/explicit
false; validSince present and valid integer; auth_time is at or after
validSince; same Google provider subject. No raw JWT, UID, email, provider
identifier, claim values/names beyond the fixed worker-class booleans,
time values, endpoint, API key, error message or response body in result
or UI. `present=false` is not interpreted as `false` or empty claims.
Duplicate/ambiguous customAttributes reports field present but object
invalid and no worker class. Failed responses report generic unavailable.

The existing strict verifier remains unchanged, and neither a diagnostic
result nor an explicit click can toggle its gate or authorize remote help.

## Actual synthetic verification

From repository root, with existing esbuild and Node:

```sh
node node_modules/esbuild/bin/esbuild scripts/qa/help-owner-self-diagnostic.test.ts --bundle --platform=node --format=cjs --packages=external --outfile=diagnostic-test.cjs
node --test diagnostic-test.cjs
```

6/6 PASS: production wrapper and component hard off even if Auth property
access throws; explicit click/owner/focus/current fixture guards; exact
one official endpoint/body/headers; result key/type privacy; field
absence vs explicit worker class and no inferred status; wrong self
suppression; malformed/duplicate/oversize/redirect/URL/HTTP negatives;
current account replacement, focus loss and hanging-response abort.
Targeted strict TypeScript and ESLint pass. Synthetic injected transport
only (no browser native gesture proof, real token, Firebase network call,
state mutation or new login). Existing Auth/CSP source was inspected;
no live CORS or official response field presence was verified. Future
execution requires explicit owner approval, first-party route and real
signed-in session already available. Do not ask the owner to sign in on
an untrusted computer. No production activation is implied.
