# Own guidance: first-party UI selection and production readiness

## Audit of the current published path

The current App/FriendProfile/SocialProvider do not mount old
`OwnGuidanceProvider`/`OwnGuidanceRequestButton`. Do **not** simply restore
that old provider: it automatically attempts a device session on account
ready, and desktop file/null origin is intentionally rejected by HTTPS
transport. The current friend profile has accepted-friend UI but no
trusted immutable owner UID returned by a live authority. Display name,
profile email and client friend list alone must not grant owner discovery.
No App/FriendProfile/SocialProvider, active website bundle, mobile, shared
API or VPN changes in this patch.

The existing standalone first-party `/help/` source is the safer path:
exact top-level secure `https://timurcall.web.app/help/`, already existing
official SDK session, explicit open click, request → helper accept →
separate requester consent, shared fixed tile surface, local pause/STOP.
It is not deployed, its route gate remains false and it previously called
legacy guidance by default. The isolated Vite guidance-web output is not
part of the existing published website.

## New dormant source-only UI wiring

Independent `ENABLE_PRIVATE_GUIDANCE_ROUTE_UI=false` selects **only** the
explicit private dialect if a future reviewed build enables it. Current
false mode uses the existing one-argument legacy connector and unchanged
legacy enrollment UI. Private mode omits legacy enrollment and the new
login/reauth prompt; requires an already existing official sign-in. It
calls `connectOwnGuidance(uid,'private')`, whose private latch cannot fall
back. Existing separate first-party route flag, product selector, account
boundary, private transport, server gates and startup guard remain off.
No current product/hosting/Firebase config changes or route activation.

Private open/request requires a trusted click and live browser user
activation, exact secure top-level route, visible focused page; after the
async connect still requires same User object, same operation epoch and
visible focused exact route before subscribing/start. Hidden/blur/pagehide
or account change invalidates pending/active session, clears local client
subscription and state; stale result closes, no automatic reconnect.
A private connection with no active scope has an explicit disconnect
button. Actual requester consent/STOP remains in the existing trusted
focused guidance surface. No new native bridge, raw pixels, credentials,
clipboard, keys, global input or full OS control. The verified owner UID
from a future trusted server is the sole request target, and that server
must independently check current friendship/eligibility and both actors.

## Actual source verification

Focused route-policy tests (3/3), targeted strict TypeScript and ESLint
pass. Tests distinguish disabled legacy/default from explicit private UI,
reject query/hash/file/other origin/hidden/unfocused/untrusted gestures,
reject delayed results with replaced account or stale epoch. They are
pure policy tests, not a physical browser/user gesture proof.

```sh
node node_modules/esbuild/bin/esbuild scripts/qa/help-private-route-ui.test.ts --bundle --platform=node --format=cjs --packages=external --outfile=private-route-ui-test.cjs
node --test private-route-ui-test.cjs
node node_modules/vite/bin/vite.js build --config vite.guidance-web.config.ts
```

Actual isolated Vite build PASS: one JS and one CSS, disabled message
present; no Firebase Identity Toolkit hostname, `getIdTokenResult`,
private-wire protocol or public API key prefix in built JS (auth/private
path tree-shaken because route remains off). Build output stays in the
isolated `dist/guidance-web`, not uploaded/served/deployed. No real account,
token, login, network service or user PC accessed.

## Exact remaining activation prerequisites

1. Trusted owner authority: independently verified real owner enrollment
   eligibility, explicit immutable UID + Google subject pin in the private
   durable store; no guessed UID/email-only bootstrap. Replace the
   synthetic fixed pair locator with exact verified eligible friendship/
   owner availability and bounded rate limits.
2. Current-self contract: official public cert TLS/rotation and live
   caller-self lookup fields/worker/revocation semantics independently
   verified with authorized already-signed-in diagnostic only when safe.
   Earlier public endpoint direct GET was DNS blocked; omitted fields
   remain fail-closed. No broad Firebase Admin grant. Exact current
   Firestore/RTDB caller-only rule reads and actual WAN pre/post-proof.
3. Real service: review private production SQLite/startup/supervisor
   ownership, crash/rollback and external-revocation race; implement exact
   versioned private HTTPS endpoint/response, pin approved API origin and
   review CORS, CSP (currently no HostVDS API allowed), SW bypass and rate/
   timeout behavior. The startup guard/source mismatch intentionally denies.
4. First-party UI: after explicit user approval and actual route deployment,
   add a normal same-origin help entry from existing site's settings/services.
   In desktop use a separately reviewed explicit user-click HTTPS external
   link, never embedded Google OAuth or token forwarding from file:null;
   no UID, token, target or query in link. No profile button before exact
   trusted owner eligibility is available. Perform actual two-device
   visible user consent, separate helper acceptance, marker and local
   STOP/blur/logout/revoke proof on already authenticated sessions; do not
   ask for login on an untrusted computer. This is semantic in-app help,
   not full remote desktop. Keep disabled until those proofs and an
   authorized reviewed release.
