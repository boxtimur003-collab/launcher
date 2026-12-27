# Alternative trusted Admin self proof (dormant)

This is a narrow alternative for the existing private wire, not a change
or fallback to the strict public-certificate self verifier. Its production
factory throws and `ADMIN_PRIVATE_SELF_READY=false`. No Firebase Admin SDK
initialization, service account, IAM grant, real account lookup/listing,
route, deployment or changed product gate. The only usable constructor is
the fixed synthetic `demo-own-guidance-dual-self` Auth emulator adapter.
Unsigned emulator JWTs are not acceptable production credentials.

## Exact official SDK implementation audited locally

Installed/pinned Firebase Admin Node SDK **14.7.0** source and declaration
files (local reviewed dependency, no network):

- `lib/auth/base-auth.js`: `verifyIdToken(token, true)` uses JWT verification
  and `verifyDecodedJWTNotRevokedOrDisabled`; the latter calls
  `getUser(decodedIdToken.sub)`, denies disabled and auth_time older than
  `tokensValidAfterTime`. The SDK itself treats missing cutoff as not
  revoked. Emulator mode also invokes that check but accepts synthetic
  unsigned Auth emulator tokens; this is not production signature evidence.
- `getUser(uid)` calls `getAccountInfoByUid(uid)`; the API request in
  `lib/auth/auth-api-request.js` contains only `localId: [uid]` and returns
  a `UserRecord`. No listUsers/getUsers/getUserByEmail is needed by this
  adapter. Underlying Admin credential still has project-level authority;
  this code's exact self restriction does not narrow IAM itself.
- `lib/auth/user-record.js`: UserRecord maps missing `disabled` to false
  by SDK contract; `customClaims` is defined only when response contains
  customAttributes; `tokensValidAfterTime` maps validSince or is undefined.
  Provider record `uid` is mapped from raw provider ID. Declaration
  `user-record.d.ts` makes customClaims and tokensValidAfterTime optional.
  Thus genuine trusted SDK gives a normalized UserRecord, not evidence
  that a missing raw HTTP field was explicitly present. Do not equate
  this with the credential-free REST response's omitted-field semantics.

## Boundary

Only the caller's own token and exact immutable server-read owner pin:
UID + Google provider subject SHA-256 + creation time. No pin or account
UID from a caller-selected target. Verify actual injected SDK
`verifyIdToken(token,true)` then explicitly read **only its verified self
UID** using `getUser`. Match exact demo issuer/audience/UID/auth_time/iat/
exp/email verified/current provider, no tenant, no protected worker UID.
Require token and current UserRecord explicitly `timorWorker:false`, a
current customClaims object and finite positive revocation cutoff;
missing/empty/unknown claims or cutoff are denied. Google subject match
must hold for current provider and immutable pin; host cannot impersonate
owner by reusing the subject. Require current exact self marker absence in
both stores and accepted friendship/Gate; re-read exact immutable pin
before returning proof. Return only UID/role/auth_time/exp/verified as
needed by existing private wire. No peer lookup, list, token/current-user
cache or raw response logs. Bounded caller abort; Admin SDK request itself
is not cancellable via this public API, so stale result is discarded.
Cross-store/SDK/current local commit still not atomic.

Explicit negative worker claim is conservative fixture policy: ordinary
accounts without explicit marker remain denied. No live claim changes are
requested or implied. UserRecord's `disabled===false` is trusted SDK
normalization in this alternative, not a raw `disabled` presence proof.
The credential-free public-self verifier remains unchanged and continues
to fail closed on missing raw fields.

## Actual synthetic proof

Use existing pinned Firebase CLI Auth-only emulator and Admin14.7.0
fixture SDK, exact project `demo-own-guidance-dual-self` and loopback
`127.0.0.1:9199`, fresh isolated HOME/cache, no credentials. From repo root:

```sh
node --test scripts/qa/help-admin-private-self-emulator.test.cjs
```

Run only within `firebase emulators:exec --only auth --project
demo-own-guidance-dual-self` with existing exact demo Auth config and
SDK dependencies; no production API or network. Actual **7/7 PASS**:
real verifyIdToken(true) + exact current self UserRecord and provider pin;
old token current worker claim change, cleared custom claims `{}` and
unknown marker denied; actual revoke/disable/delete; missing/mismatched/
changed pin and both synthetic marker/friendship negative; existing
private wire direct integration with actual P256 challenge/device/current,
then current worker denial; newly imported no-claim account has undefined
customClaims and denies; actual Google provider unlink denies old token.
SDK observed `setCustomUserClaims(null)` clears to `{}`; never-set
customClaims was undefined, both denied. Admin methods seed/revoke only
the explicitly synthetic identities. Marker/friendship ports are fake
here; earlier exact unchanged-rule emulator proof is independent. No
JWT-shaped output, real user lookup or account listing. Targeted lint
passes.

## Remaining production NO-GO

A real HostVDS Admin adapter would require a separately authorized,
least-privilege trusted service credential with only necessary access
(including `firebaseauth.users.get`, which is not self-scoped by our code),
production JWT verification with emulator disabled, immutable trusted owner
eligibility/enrollment, explicit current worker policy, trusted durable
store and approved rule/peer eligibility ports. Do not grant or reuse the
existing broad worker credential just to make help work. No live IAM,
service account, account claims, production route, actual token or
activation is included. This alternative has no automatic fallback from
or override of the strict public self verifier. Real current-field, WAN,
two-device visible consent/STOP and explicit reviewed release remain
separate prerequisites.
