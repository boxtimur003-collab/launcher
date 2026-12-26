# Composed synthetic own-guidance service proof

This test composes the existing exact source modules, without replacing or
modifying them:

- actual renderer GuidanceClient and HelpLocalGate (two independent
  nonexportable P-256 WebCrypto signing keys and independent auth leases);
- explicit versioned private wire and paired setup/hint/STOP service;
- durable private SQLite ledger, immutable pin, single-use signed challenge,
  exact device/session generation, sequence and CAS;
- strict public Firebase-style RSA/X509 self verifier, including fresh
  caller-self lookup and both existing proof-port contracts.

The fixture generates a temporary RSA2048 self-signed X509 certificate and
two signed synthetic JWT, then destroys temporary key files. The HTTPS
transport is injected and entirely in-process: only the exact official
certificate URL and accounts:lookup URL/body are accepted by the fake.
No network, emulator, actual Firebase project request, real token/account,
service account, browser login, production server/route, or external
communication is involved. The fixed loopback demo context variable only
selects the private demo factory; no emulator is contacted and unsigned
emulator JWT is not accepted. The owner pin is from explicitly known
synthetic Google subject, not a real UID or email guess. Real RSA/PKCS1
verification proves the fixture cryptography, not actual Google trust.
Fake current self response/marker/friendship ports model the contract;
previous independent real loopback emulator and rule proofs are separate.
No production feature is enabled, no OS capture/input/remote desktop.

## Reproduce

Node 24, OpenSSL and existing repository esbuild, no downloads or credentials:

```sh
node node_modules/esbuild/bin/esbuild scripts/qa/help-signed-composed-service.test.ts --bundle --platform=node --format=cjs --packages=external --outfile=/tmp/help-composed-service-test.cjs
node --test /tmp/help-composed-service-test.cjs
```

Five actual passing tests on exact unchanged runtime modules:

1. Two separate GuidanceClient registration keys, real P256 challenge
   proof, both-live request, helper acceptance, separate requester local
   consent (programmatic test action), fresh fixed declarative surface,
   signed helper Java marker applied by actual requester client and
   reflected to actual helper client. A captured exact signed action
   replay is denied after the action cooldown, action sequence stays
   unchanged. Raw synthetic JWT absent from persisted ledger. Signed
   requester STOP clears its local surface synchronously and the helper
   terminal heartbeat clears its local snapshot/surface.
2. Synthetic current owner revocation denies a still-valid RSA-signed JWT
   before a new hint; requester continues own heartbeat, but the old
   peer heartbeat expires at the existing five-second limit. Both local
   visible states and durable session become terminal. No claim of instant
   remote revocation: there is no arbitrary peer account lookup.
3. Actual requester/helper auth-lease replacement callback and per-request
   abort close the replaced client and cancel its pending offer. No marker
   is delivered; surviving client observes terminal state.
4. Independent SQLite connection starts a new boot fence: immutable pin
   remains, old devices/session retire, old signed heartbeat and stale
   client denied. Synthetic worker-revoked owner cannot register. After
   restored synthetic eligible current self, fresh clients use new device
   and request/session generation and must separately consent again.
5. Synthetic current owner revocation after SQLite paired commit but
   before receipt suppresses both responses via fresh self proof, retires
   exact scope, requester receives no marker.

Strict TypeScript check of the fixture passes. No token, key bytes, UID,
email, raw claims or request URL in emitted test logs; test-created state
is temporary and removed. This is a true client/crypto/ledger composition
with synthetic authority transport, not a native user gesture, actual
VPS deployment, live Firebase field verification or production launch.
Existing strict missing-current-field denial, owner eligibility/pin
provisioning, actual HTTPS/CORS/latency, real-device consent/STOP and
storage/supervisor security remain prerequisites. All production gates
stay false. Cross-store revocation race is bounded, not atomic.
