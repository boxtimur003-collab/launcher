# Synthetic trusted provider metadata review issuer

This is a dormant server-side review creation seam, not a real profile
classifier, provider connection or callable. Production constructor throws;
all existing product/provider gates remain false. Input contains only
subject UID, expected owner fence/control/authority/grant and opaque profile
ID/revision/key ID; no provider claim, profile link, config or credentials.
The actual trusted source of metadata still needs a reviewed provisioning
service. For this demonstration that source is a locally generated synthetic
P-256 signer, with its independent pinned public SPKI SHA-256, never a
shipping key. Missing/wrong pin, signature, unknown fields, wrong version
or stale proof denies. Signature domain is
`timor/vpn/provider-metadata-proof/v2`; canonical exact field array commits
proof ID, UID, owner UID/auth time, owner session/epoch/fence, control,
authority, grant, profile/key revisions, protocol, transport, security,
issue/expiry. No raw profile bytes are read. The fixed normalized metadata
mapping only accepts VLESS TCP/gRPC TLS/REALITY, VLESS XHTTP TLS/REALITY, and
Hysteria/Hysteria2 TLS with their exact normalized transport names. It
derives sing-box-1.14.11 or Xray-26.12.22 respectively; no fallback or URL.

Actual Firestore demo transaction reads current owner fence, independently
trusted owner session record and session adapter output, owner and subject
deletion markers, current accepted account authority, profile projection,
current grant, review/binding and classifier proof record. Recent Google
verified non-worker owner token and current Auth records are required in
the core (test auth adapter synthetic). Owner session record is a proposed
server-only document bound to owner UID/auth time/session/auth epoch/fence
and short expiry. The actual session/fence service and real classifier proof
provenance are not implemented. Existing signed proof is consumed atomically
with creation of historical proof-use marker, exact prior v2 review and
separate session/digest binding. One active review per subject; an expired
review is replaced only against its exact historical proof marker and fresh
unique proof for the selected profile. Missing/incomplete/corrupt binding
fails closed; no silent legacy review acceptance. Historical proof ID cannot
be reused even with updated grant fence. Expiry is bounded by the signed
proof, session, owner fence and token. Review approval writer now requires
same trusted current owner session and exact review digest plus historical
proof-use marker; consumes review and binding atomically. Revocation clears
review/binding without requiring an active session, but retains existing
owner Auth/fence requirements. Existing delivered VPN lease may remain valid
up to 30s; native revoke/stop remains unproven.

Test on actual previously verified local Firestore emulator 1.22.0 jar
SHA256 9b6498b7f62714d67f48f59b3818883cd682dbcd46b9f59511de81c97bb5166c,
Firebase Admin 14.7.0 / @google-cloud/firestore 9.4.1, explicit loopback demo
project and isolated cleared environment, same deny-all QA rules and test
command as prior Firestore v2 draft. The expanded fixture exercises 32 checks:
failed pin, signature, owner UID/time/session/epoch/fence, stale profile and
grant, unknown URL and caller provider claims, unsupported metadata, expired
proof and review, legacy/no-history forged binding, concurrent proof creation
and historical replay, owner session mismatch, actual concurrent grant and
sequence, revoke during signing, profile deletion/tombstones, and existing
mirror/deletion protection. The owner-session mismatch test deliberately
restores the original synthetic fixture record after denial; this is not a
real session rotation service. All keys synthetic, no private keys persisted,
no real auth, service configuration, network provider or data.
No live IAM/rules or service registration is added. Real trusted metadata
provisioning, signed key distribution, session/fence issuance, actual device
enrollment, profile migration and native runtime/stop must remain separate
NO-GO until verified.
