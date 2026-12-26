# Dormant product-side provider v2 Firestore port

The server issuer and owner approval writer are now separate `functions/`
source modules, derived from the previously tested exact v2 contract and
writer. They import the reviewed existing authority implementation (exact
SHA256 00690bb5a00aafb6c7969ec6fb2b684f0ad3f84ff80254d42c9050b22ea8abf2);
that source was absent on the current Android QA branch and is added without
registration. The QA wire/SQLite fixtures remain unchanged, not runtime
dependencies. All production constructors throw, all production gates remain
false. Issuer/writer reject non-synthetic UIDs; Firestore port additionally
requires a demo project prefix and explicit IPv4 loopback emulator host.
No Auth initialization, environment credential, production Firebase, provider
core, network provisioning, signing key or account data is supplied.

An injected actual Firebase Admin Firestore client uses official
`runTransaction/getAll(fieldMask)/get/create/set/delete/update` methods.
One transaction reads bounded existing account metadata, authority, policy,
control, deletion markers, current encrypted-profile metadata projection,
provider approval, trusted mirror, and for issuance the selected v2 public
device record. Approval mutation reads the owner fence and one-use review but
does not read device record. Existing account recovery and ciphertext fields
are excluded by server projection (tested with synthetic sentinels).
Current approval and review live under proposed `providerV2` documents; the
fixed subject's historical generation and revision markers use transactional
`create` and cannot be reused even after revocation. Sequence update reads
and checks the exact v2 native device/session/epoch, and commits before
signing. No v1 device or v1 receipt downgrade. A missing/tombstoned/mutated
profile denies issuance, and a missing profile still permits exact explicit
revocation of the previous approval when subject account/fences exist.
Fresh transactional reads before and after signing detect revocation.

Actual local demo validation ran with installed Firebase Admin 14.7.0 and
Firestore emulator 1.22.0 (jar SHA256
9b6498b7f62714d67f48f59b3818883cd682dbcd46b9f59511de81c97bb5166c).
Emulator invoked with explicit 127.0.0.1, demo project
`demo-vpn-provider-atomic`, single-project mode/error and the separate QA
deny-all rules. No download/install or production rules were needed. Test
process used a fresh empty HOME and cleared environment except PATH and
FIRESTORE_EMULATOR_HOST, synthetic test identities/keys only. 12 actual
transaction checks passed, including concurrent grant and sequence CAS,
historical generation collision, revoke while signing, missing mirror,
profile tombstone/missing record and owner/subject deletion. Test-only Admin
writes seed these records (Admin bypasses rules by design), not a claim that
production IAM or client access rules are valid.

Reproduce with the existing installed, verified official emulator jar and
Admin package: start the jar in isolated scratch with command
`java -jar <verified-jar> --host 127.0.0.1 --port <unused-local-port> --project_id demo-vpn-provider-atomic --single_project_mode true --single_project_mode_error true --rules qa/vpn-provider-v2/firestore-port.demo.rules`.
Run `env -i PATH="$PATH" HOME=<empty-private-dir> FIRESTORE_EMULATOR_HOST=127.0.0.1:<port> node qa/vpn-provider-v2/firestore-port.test.cjs <absolute-functions-dir> <absolute-installed-firebase-admin-package-dir>`.
Stop the exact child process. Do not use any production project or real
credentials.

The current base does not contain a live v1 profile broker or authoritative
provider review writer. Actual mirror provenance/freshness, trusted real Auth
and owner fence writer, approved provider classifier, exact device enrollment,
distinct service IAM/client rules, durable retention for historical markers
and native revocation/stop still absent. The demo adapter is not a distributed
deployment/migration proof. A delivered receipt may last up to 30 seconds;
instant native stop is not proven. No production service route, deployment,
Firebase configuration, app registration, provider or VPN activation.
