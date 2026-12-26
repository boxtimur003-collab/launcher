# Temporary first-party owner self diagnostic — disabled staging proposal

This is a narrow alternative to requesting broader Admin IAM. It is not
a deployment, auth-domain preview, owner enrollment, remote help grant or
live account test. Baseline is exactly published main `15a6219`/tree
`b9f8fc50…`. Existing web files, App/ordinary UI, current Firebase config,
rules and production auth are not modified. No route is linked from the
published site. All flags false; permit ID and expiry null, staged permit
explicitly disabled. No real token, user or login was accessed.

## Why a separate temporary route and SW overlay are necessary

The published v67 service worker intercepts and caches all same-origin GET
(including no-store responses), and may serve cached HTML/JS while offline.
Simply adding/removing a diagnostic page would not guarantee withdrawal.
The proposed **isolated staging copy only** of SW adds an exact
`/owner-self-diagnostic` subtree bypass before normal caching. Activation
purges only matching temporary-route cache entries from timor-web caches;
normal cache version and network-first/fallback logic remain unchanged.
The new SW responds to a specific one-port MessageChannel protocol; the
old worker cannot acknowledge it. This is a cache-bypass capability check,
not account or owner authority.

The temporary route requires the exact secure top-level
`https://timurcall.web.app/owner-self-diagnostic/` (no query/fragment/target),
visible focus and genuine trusted user activation. Both explicit clicks
separately require the current SW acknowledgment and a fresh same-origin
permit GET with random query, no-store, credentials omitted, no redirect,
exact URL/status/content-type, response no-store and bounded canonical
four-field JSON. Permit must equal a reviewed fixed release ID and expiry,
maximum 15 minutes remaining. Old/no controller, controller change,
offline/missing/disabled/expired/wrong permit, focus loss or abort stops
before token use. A stale page cannot authorize itself. Expiry is a
secondary client-clock bound; actual withdrawal relies on live marker
removal plus bypass, not trusting an adversarial client clock.

First click only initializes the existing official default Firebase Auth
SDK persistence and checks already-signed-in verified Google owner UI
eligibility (no login or reauthentication). SDK may perform its usual
existing-session refresh to official Secure Token service. If no eligible
session, generic unavailable, no login prompt. Second separate explicit
trusted click runs the previously reviewed 14-boolean diagnostic with a
fresh permit check before getIdTokenResult(false). The ID token is sent
only in POST body `{idToken}` to fixed official HTTPS accounts:lookup,
using existing project's public SDK API key; no list, peer/UID/email
selector, account mutation, rule write, HostVDS forwarding, new auth domain
or SDK token copying. Wrong self suppresses other observations. UI/result
show only fixed booleans, no UID/email/token/provider subject/raw claims
or time/API key/request URL/error. Account/focus/visibility/pagehide and
bounded abort fences remain. Browser's own network inspector can inherently
inspect its request; never ask for screenshots/raw request/token. No
output persisted or logged. Diagnostic does not change the strict verifier.

## Reproduction — disabled source/build and isolated staging only

Source manifest is separate from overlay-only manifest. Existing esbuild,
Vite and local Node are sufficient; no external service:

```sh
node node_modules/esbuild/bin/esbuild scripts/qa/owner-self-diagnostic-temporary-permit.test.ts --bundle --platform=node --format=cjs --packages=external --outfile=temporary-permit-test.cjs
node --test temporary-permit-test.cjs
node --test scripts/qa/owner-self-diagnostic-temporary-stage.test.mjs
node node_modules/vite/bin/vite.js build --config vite.owner-self-diagnostic.config.ts
node scripts/qa/owner-self-diagnostic-temporary-stage.mjs
```

The last command verifies exact published SW/config SHA, copies the full
existing `web` into a **new dist-only** staging directory, overlays only
staged SW/temporary route/build/disabled marker, verifies every ordinary
file byte-for-byte, and writes stage-manifest metadata. It refuses
preexisting output, unknown source/config, symlinks or stale route in
ordinary web. It contains no deploy command. Separate
`firebase.owner-self-diagnostic.draft.json` points to that staging copy,
retains exact prior site/headers/ignore and adds one narrow temporary
route no-store/CSP/referrer/frame/permissions header rule. The current
`firebase.web.json`, `web/sw.js` and all ordinary sources remain untouched.

Actual isolated results: 5/5 permit/default-route tests including actual
React disabled SSR with Auth import trap; 2/2 old-vs-new real SW source
synthetic VM (old worker demonstrably serves stale temporary HTML, new
worker bypass/purge and exact ack, normal cache intact); 6/6 reused reviewed
boolean core synthetic regression against these copied bytes; strict TS
and targeted lint; actual Vite build one disabled JS/CSS/index, no Auth/API/
permit code in tree-shaken disabled bundle. Stage proof: 121 existing web
files, 120 ordinary byte-identical + only staged SW differs, 4 temp route
files including disabled permit, original SW/config SHA unchanged. No
actual browser controller update, HTTPS/CORS, live hosting or real Auth
response verified. Synthetic results are not permission to activate.

## Future explicit approval and rollback (not executed)

1. **Do not deploy this stale baseline over a newer site.** Rebase staging
   overlay on exact then-current published site and independently confirm
   ordinary file parity and narrow SW/header diff. Obtain owner approval
   specifically for this short temporary **same-origin** route, not a
   different auth-domain preview, and a clean device with an existing
   official signed-in owner session. Do not request new login on an
   untrusted device. If approval or existing session absent, stop.
2. Before any activation, independently verify actual disabled hosting
   headers, old/current SW control and missing marker/offline denial on
   real browser with no token request, ordinary site regression and clean
   withdrawal. The normal browser may need to update the existing SW from
   the first-party site; never bypass the acknowledgment. If real clean
   withdrawal cannot be demonstrated, do not enable anything. Future
   activation requires separately reviewed explicit two flags + fixed
   random permit ID and short absolute expiry matching the static marker;
   no enabling patch or real permit is included here.
3. After the approved single diagnostic (or timeout), withdraw marker
   FIRST (disable/remove) while keeping narrow bypass and purge active.
   Verify current and preexisting/open/offline tab attempts fail before
   any token request. Any already in-flight read is bounded and may have
   reached official endpoint, but no subsequent click can pass withdrawn
   live permit; do not claim remote cancellation of a sent request.
4. Remove temporary route/marker and keep narrow SW purge/bypass until
   expiry plus in-flight timeout and verified controller update. Then
   restore exact approved ordinary SW/hosting config (or rebase removal
   onto any newer ordinary release, preserving its changes), remove
   staging artifact; verify route/marker gone, old cached route cannot
   acknowledge old SW and ordinary site still works. Never clear all
   user browser data/cache or Firebase session. A stale cached old route
   has no usable marker/ack; if uncertain, retain narrow bypass and do
   not reactivate. Actual browser/hosting withdrawal must be independently
   verified before considering cleanup complete.

No production deployment, route activation, permissions, credentials or
real diagnostic operation is authorized by this source proposal.

## Disabled isolated preview verification (optional, not executed)

The exact disabled staging tree is suitable only for a separately
authorized isolated Firebase preview experiment (never main while
unreviewed). Preview origin differs from `https://timurcall.web.app`, so
it cannot test same-origin existing Auth, and the compiled route is hard
false anyway. It can only test actual headers, existing/staged controller
update, narrow cache bypass/purge and clean withdrawal without any SDK
initialization or token/session access. Before preview, verify the exact
site/preview target and ordinary parity; use the approved short expiry.
For withdrawal proof, remove/disable marker and route in the same isolated
preview, verify network response and old/open/offline tab refusal, restore
exact preview baseline SW/ordinary tree, confirm site main unchanged, then
delete/expire preview channel. No preview URL or live deployment has been
created by this work. Preview proof is not real same-origin owner proof.

### v2 worker readiness correction (still disabled)

Hosted Chromium verification of the discarded v1 proposal proved controllerchange
and a positive protocol ACK could occur while the worker was still activating
and all old temporary cache entries remained. v2 rejects v1 ACK and requires
the exact same controller to be natively activated before ACK, after ACK, and
after reading the live marker. The staged worker does not ACK while its
registration's active worker is not activated or its activation failed; every
ACK independently removes and verifies the absence of the exact temporary
subtree from all timor-web caches (including a late stale write or restarted
worker), then rechecks activation status. A failed deletion means no ACK.
Ordinary cache names and prefix-sibling routes are untouched. The product
worker and hosting config remain byte-identical. An actual isolated browser
v2 lifecycle test remains mandatory before considering any enabled route.
