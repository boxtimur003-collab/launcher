# Own guidance production startup preflight (dormant)

The existing source has a tested synthetic composition, not a production
service. This new preflight is a single explicit fail-closed barrier for a
future startup workflow. It is not imported by the active Firebase worker,
HostVDS service, product renderer, or first-party web route. It does not
start a listener, read user data, fetch certificates, initialize an SDK,
open a database, instantiate a demo factory or create auth tokens.

## Exact missing production pieces

- `FIREBASE_PUBLIC_SELF_READY`, `SELF_RULE_PORTS_READY`,
  `DUAL_SELF_RENDEZVOUS_READY`, `PRIVATE_HELP_LEDGER_READY`,
  `PRIVATE_HELP_PAIR_READY`, and `PRIVATE_HELP_WIRE_READY` are false; their
  production factories currently throw. Live public certificate fetch,
  live current-self field/claim/revocation semantics and privacy-safe
  rule ports remain unverified. No unknown/default current claims allowed.
- Existing owner enrollment/callable and emulator unsigned-auth paths are
  intentionally unavailable and are **not production alternatives**.
  First owner eligibility, private immutable enrollment pin challenge and
  durable private store need real authorized composition. No guessed UID,
  email-only authority, broad existing worker grant or caller-provided pin.
- Existing renderer `helpGuidanceBoundary` still calls legacy
  `GuidanceClient.connect` via legacy HostVdsGuidanceTransport; it cannot
  consume the new versioned registration nonce/envelope. App/HostVDS origin
  pins are null, first-party route flag false. Synthetic fixed-pair locator
  is not general eligible friend discovery; rate limits and trusted
  production process ownership/boot fence/anti-rollback remain required.
- Actual reviewed HTTPS/CORS/first-party deployment, WAN deadline and
  real-device explicitly visible consent/STOP are missing. No full remote
  desktop, arbitrary input, screen capture or unattended access.

## Preflight behavior

`help-production-startup-guard-draft.cjs` uses no caller or environment
configuration, fixed reviewed source identities and exact expected gate
exports. It hashes the **entire** dependency graph before requiring any
module, so an intact parent cannot import an altered child through this
preflight. A missing/mutated/symlinked source prevents gate evaluation.
The checked TS/CSP source digests reflect the exact dormant product boundary;
this is source parity, not a signed build or hostile-root attestation.
The dependency graph includes the separate new dormant private transport
source, not any actual product mount. Runtime pin is the tested production
host's Node22.22.1. On a different runtime this is another blocker.

Explicit release authorization, reviewed deployment/pin fingerprint and API
origin are all unset; no environment variable can set them. The pure pin
comparison helper requires an exact record (UID, Google subject digest,
creation timestamp; no extra fields/getters) matching an explicitly
reviewed fingerprint. Future caller must obtain that record from trusted
private storage, never request data. The pure route comparator requires
exact `launcher-timor`, `https://timurcall.web.app`, `/help/`, reviewed exact
HTTPS API origin and `private-ledger-v1`; no null/file/HTTP/loopback/IP/
credentials/query or arbitrary fallback origin. Neither helper grants
anything. No reviewed real owner pin or API hostname is in the new source.

The startup entry always denies while production composition is absent;
it cannot become usable by flipping a lone flag. This is intentionally a
preflight, not a runnable service. CLI returns exit 78 (configuration
unavailable), emitting only fixed source labels/booleans/blocker codes.
A future signed immutable release and explicit user approval must be
reviewed separately. File ownership and trusted process startup are
required to address TOCTOU or privileged file tampering.

## Separate explicit versioned transport proof

`helpPrivateTransportDraft.ts` is a new unmounted adapter; it does not edit
legacy product transport or boundary. Production entry returns null
before reading auth or configuration. Only an injected synthetic transport
with a fixed `.example.invalid` fixture endpoint is exercised. No real
API URL, route, key or token. It validates exact `private-ledger-v1`
envelope, P256 public key, registration challenge + nonce + signature,
fixed signed command and fixed tile schemas, 4096-byte request, 16384-byte
response, explicit versioned response and duplicate-key rejection. It
calls actual `GuidanceClient.connectPrivateLedger` only; no legacy
`connect`, retry, downgrade or alternative endpoint. Per-active-request
synthetic token only in Authorization header; exact HTTPS URL, redirect
refusal, no cookie/persistence, bounded timeout, auth lease change abort,
recheck after response. Existing client independently checks local scope,
phase, action and surface. The actual service composition must eventually
agree on the explicit versioned response envelope; no real route is
registered by this proposal.

## Actual synthetic test reproduction

```sh
node --test scripts/qa/help-production-startup-guard.test.cjs
node node_modules/esbuild/bin/esbuild scripts/qa/help-private-transport-draft.test.ts --bundle --platform=node --format=cjs --packages=external --outfile=private-transport-test.cjs
node --test private-transport-test.cjs
```

5/5 startup guard tests: exact reviewed graph, false actual gates, CLI
exit78 despite fake injected environment values (not printed), tampered
transitive dependency not executed, immutable pin fingerprint and route
shape negatives. 4/4 private transport: actual independent WebCrypto
registration signature includes nonce and signed current, old envelope and
missing nonce denied before token/network, legacy/duplicate version/wrong
URL/redirect/oversize responses denied without fallback, auth replacement
while token or response pending aborts. Strict TS and targeted ESLint pass.
No live route, token, endpoint, data, rules, credentials or gate activation.

## Current published-base integration (dormant source only)

The current ordinary hosting configuration is intentionally preserved byte-for-byte; it does not contain the separately reviewed help route. On this rebase the startup guard therefore verifies 15/16 dependency pins, rejects the unchanged current `firebase.web.json`, and evaluates zero dependency gates. The runtime guard and its pinned hashes are exactly unchanged. QA asserts this refusal rather than pretending the separate advanced deployment graph is present. The original 16-pin QA proof remains on its original reviewed advanced branch; this current-base candidate is not deployable.
