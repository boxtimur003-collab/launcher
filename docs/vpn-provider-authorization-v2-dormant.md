# VPN provider-specific authorization v2 – isolated proposed contract only

Base Android dormant v1 tree `08e75c214cba17d4c2aa72f82650d8060f31e800`. These files are **QA/design source only** outside product and deployment paths. v1 receipt remains unchanged and cannot become a provider grant. No actual provider, Android/Windows connection, service, network or metadata migration is implemented. Both new fixture production flags false; production constructors throw. No real signer/device/auth adapter, endpoints, profile credentials or pins.

## Why a separate v2

Existing v1 `timor/vpn/account-attestation/v1` signs generic VPN audience, enrolled device generation, gateOpen/vpnAllowed, UID/session/nonce/authTime and expiry. It does not sign authority revision, provider, profile revision or local authEpoch. Server transaction does check authority revision/generation, but a client cannot infer them from v1. A distinct v2 domain/audience and new reviewed native enrollment are mandatory. No v1→v2 downgrade, fallback or implicit raw transport conversion.

## Proposed immutable v2 fields

Canonical JSON.stringify array `["timor/vpn/provider-attestation/v2", v, aud, uid, authTime, authEpoch, session, nonce, deviceKeyId, generation, sequence, authorityRevision, authorityGeneration, grantRevision, grantGeneration, providerId, profileId, profileRevision, keyId, issuedAt, expiresAt, gateOpen, vpnAllowed]`. `v=2`, `aud=timor-launcher-vpn-provider`. Positive JS-safe integers, fixed lowercase hex IDs except UID constrained ASCII, exact booleans. Service P-256 SHA256 signature IEEE-P1363 r||s / canonical unpadded base64url. Device ID SHA256 of P256 public SPKI. `generation` = enrolled device/account generation, different from authority and approval generations. `authEpoch` = trusted native authentication epoch, included in explicit signed device command; not a renderer claim. `providerId` one fixed immutable catalog identifier `sing-box-1.14.11` or `xray-26.12.22`; these are backend engine/version identities, not subscription URLs, remote egress identities or credentials. `profileId` opaque reference+revision and `keyId`; no plaintext profile, raw connection config, URL, password or service token.

Native signed command has separate `timor/vpn/provider-command/v2` domain, exact v2 uid/authTime/authEpoch/session/nonce/deviceKeyId/generation/sequence/at/providerId/profileId/profileRevision/keyId. The client-requested provider and opaque profile are expectations only: server derives approved provider from separately authorized fixed-catalog record and compares exact identity/revision. Device signs this complete command; server verifies P1363 proof against enrolled key and consumes exact sequence atomically.

Absolute signed wall expiry `min(now+30s, verified identity expiry)`, client captures local monotonic deadline from remaining signed lifetime, wall and monotonic cannot roll back to extend lease. Challenge one-use, five-second receive window, own handle, current identity and revision/provider selection checked before/after awaited effects in future production composition; fresh demand invalidates old fixture lease. Logout clears generation. Local provider/runtime activation still has separate hard-off gates.

## Authoritative issuance boundary

Fixture calls **actual existing `acceptedVpnAuthority`** from pinned `vpn-account-authority-draft.cjs`; its receipt issuer composes additional proposed trusted records `providerApproval` (uid+authority revision/generation+grant revision/generation+fixed provider+profile id/revision/keyId+enabled) and `profile` (current exact opaque profile id/revision/keyId/tombstone) and enrolled v2-only device identity. All must match accepted current authoritative account/control/policy/mirror and native proof in the same **future** Firestore CAS transaction as device sequence. Revocation, stale profile/authority/approval, wrong provider, arbitrary URL, missing/disabled approval, v1-only enrollment and replay deny. After committed sequence, recheck all authoritative records and trusted identity before and after signing; a changed revision/revocation means no returned receipt even if signing already happened. An unconfirmed sequence must not be retried by guessing; actual native durable reserve/CAS recovery must be built separately. In-memory fixture ports are not production IAM, durable CAS, migration, trusted identity or external auth adapter.

Current encrypted profile storage does not expose a trusted provider identity (and must not expose ciphertext contents). No real `providerApproval` writer or v2 enrollment/authEpoch binding exists. A future administrator-reviewed trusted writer must approve opaque profile+effective backend together, fence all revisions atomically, deny old clients and revoke active providers, rather than accepting arbitrary renderer/provider claims. The current issuer cannot issue live v2; test ports only. Actual server must additionally use strict raw JSON duplicate-key-rejecting decoding before object validation; Node fixture receives own synthetic data objects; Android fixture includes a strict limited raw JSON reader. No network trust, IAM, deployed rule, real profile approval or native stop proof asserted.

## Evidence and how to reproduce

`contract.cjs`: dormant proposed issuer plus explicit Windows/main-compatible Node verifier fixture; `fixture.cjs`: authentic existing authority draft pinned by SHA, ephemeral P256 signatures, synthetic transaction/CAS/authority mutation and Windows verifier cases. Java fixture verifies the **actual Node CAS-issued signature**, exact canonical bytes and strict packet using Android-compatible JCA/P1363-to-DER conversion, own receipt handle and local monotonic deadline. It is not registered in Android app. Both fixture production constructors deny, no service key/secret stored or checked into repo.

Run in the existing reviewed VPN worktree, pass a new empty directory for synthetic output. Generated public keys, packet files, Java classes are disposable and not committed.

```
node qa/vpn-provider-v2/fixture.cjs <reviewed-vpn-worktree> <new-output-dir>
javac -source 8 -target 8 -d <classes> qa/vpn-provider-v2/AndroidVpnProviderV2Fixture.java qa/vpn-provider-v2/AndroidVpnProviderV2FixtureTest.java
java -cp <classes> io.github.timorlauncher.app.vpnqa.AndroidVpnProviderV2FixtureTest <output-dir>
```

Local Node 48/48 + real JDK21 Java8 source/target 35/35 passed. Wrong authority/provider/approval/profile revision/UID/device/nonce/sequence/authEpoch, mixed/unknown fields, v1 downgrade, malformed/duplicate/padded signatures, revoked policy mid-signing, stale lease, fresh challenge, logout, pin missing, monotonic expiry all denied. Actual Android SDK/device, real signed issuer, provider approval writer and data-plane start/stop remain NO-GO. A genuine v2 permission receipt is itself only control-plane evidence, never automatic connection authorization.
