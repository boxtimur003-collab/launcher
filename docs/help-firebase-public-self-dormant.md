# Credential-free Firebase public self proof (dormant)

This isolated candidate verifies signed Firebase-style JWT using actual
Node RSA/X509 crypto and a **synthetic injected transport**. It composes
with the existing versioned private wire only in a fixture. No route,
production activation, live JWT, live certificate fetch, service account,
Admin SDK or arbitrary peer-account lookup. Production factory throws.

Official contract reviewed:
- [Firebase Verify ID Tokens](https://firebase.google.com/docs/auth/admin/verify-id-tokens): RS256, `kid` in public X509 set, exact project audience and `https://securetoken.google.com/<project>` issuer, time claims, use Cache-Control max-age for key refresh.
- [Identity Platform accounts.lookup](https://docs.cloud.google.com/identity-platform/docs/reference/rest/v1/accounts/lookup): ordinary end-user lookup uses the caller's own ID token, unlike OAuth-authorized arbitrary account lookup.
- [Firebase token revocation](https://firebase.google.com/docs/auth/admin/manage-sessions): signature verification alone does not establish current revocation status.

## Boundary and cache

- Exact existing product project `launcher-timor` or fixed synthetic demo,
  exact issuer/audience and subject, RS256 only, exact allowed header fields,
  no URL/key material/critical extensions from token. Canonical base64url and
  duplicate-key-rejecting bounded JSON, including escaped duplicate keys.
  Reject unsigned Auth-emulator tokens, alternate JWT algorithms, wrong
  issuer/audience/key/UID/provider, worker/tenant claims, stale auth_time,
  future iat/nbf, expired/excessively long lifetime. No permissive clock skew;
  backwards observed clock fails closed. Existing 15-minute help freshness.
- Only pinned official HTTPS X509 URL, redirect:error, exact response URL,
  bounded JSON/body/key count, valid RSA X509 dates and modulus 2048–4096,
  actual PKCS#1 RS256 verify. In production the platform HTTPS trust store
  would authenticate the fixed Google host; these tests inject responses and
  therefore do not prove real TLS. No caller-supplied endpoint or SSRF URL.
- Public cert cache follows max-age minus Age, capped conservatively at one
  hour, checks certificate validity again on use; single-flight with ten
  second refresh cooldown; unknown key can refresh but never fall back to
  another key. Refresh replaces the cache, failure clears it. Cache retains
  only public keys, no caller identity, JWT or lookup result.
- Every accepted signature is followed by a fresh exact caller-self
  `accounts:lookup` POST to the fixed official HTTPS endpoint, body only
  `{idToken}` and server-pinned public API key. No localId/email/peer/admin
  selector and no token in URL. Redirect/error/oversize/unknown fields needed
  for current authority fail closed. Match current UID, email verification,
  explicit disabled=false, validSince, current worker claims and exact
  Google provider subject against immutable enrolled pin; no email-only
  bootstrap. Current caller marker reads in both stores and accepted
  friendship/Gate reads must independently pass. Tokens are held only in
  this active proof, not shared with peer or persisted. Generic errors;
  no token, provider identifier or external response logging.

## Actual synthetic test

Node 24 (Node22 validation separate), local OpenSSL creates two temporary
RSA2048 self-signed X509 certificates and destroys key files after loading:

```sh
node --test scripts/qa/help-firebase-public-self.test.cjs
```

8/8 actual local tests: real RSA/X509 signature, exact production project
claims, duplicate/malformed/unsigned/forged/wrong issuer/audience/alg/key and
expired/future/SSRF header rejection before lookup; cache single-flight,
unknown-key throttling, real rotation and stale-key/refresh failure denial;
redirect/oversize/invalid certificate and expiry; *synthetic* current lookup
revocation/disabled/deleted/worker or ambiguity and marker/friendship deny;
external abort and clock rollback; direct existing versioned private wire
integration with signed synthetic Google-style JWT, one-time P256 device
registration, own signed current, old/unsigned wire denial and no raw
persisted token. Fake transport assertions cover exact URL, headers, method,
body. The private demo factory context is fixed only for this synthetic
injection, no emulator or external network called by this suite.

## Remaining production NO-GO

This intentionally strict draft fails closed if lookup omits explicit
`disabled` or current `customAttributes` fields. The official response schema
and earlier emulator observation alone do not prove live field presence,
current claims/deletion or revocation response behavior for normal accounts.
Need authorized independently reviewed live contract verification before
production; do not silently infer omitted fields or broaden authority. No
live project API key or Google certificate fetch is included. Must also
validate real platform TLS/DNS, current official certificate rotation/cache,
immutable trusted first enrollment and eligible friend discovery, exact
self rule ports with privacy-preserving transport, actual WAN deadline and
cancellation, durable private store ownership/anti-rollback, and real
requester UI consent/STOP. Auth/Firestore/RTDB/local storage do not share an
atomic transaction: even fresh pre/postproofs only bound a revocation race;
local terminal latch and short hint expiry remain mandatory. No remote OS
control, capture, or unattended access. All production gates remain false.
