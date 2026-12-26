# Synthetic durable provider transaction contract (SQLite QA)

The actual Node24 built-in SQLite engine is used, not a mock, network service
or Firebase substitute. Only synthetic UID, private temporary directory,
one isolated subject and selected profile are used; public device SPKI is
persisted, never private signing key, bearer, profile ciphertext or actual
account. There is no production adapter/registration. Production constructor
throws, all product gates unchanged. Use only a newly prepared fixture-owned
directory; this is not a security sandbox for hostile processes.

SQLite `BEGIN IMMEDIATE` serializes reads and writes across processes; the
exact current global control/owner/deletion fence and subject account,
authority, policy, mirror, profile metadata, approval, one-use review and
enrolled device sequence are read together. A grant transaction commits
approval and consumes review atomically; revision must increment from current
and unique database constraints retain every historical grant generation and
revision across restart. A reused generation aborts and rolls back review
consumption. Sequence reservation atomically checks account/profile scope,
device generation/key/session/auth epoch, exact next sequence and current
v2 issuer validation, then commits reservation before signing. An abrupt
process exit before receipt return leaves that sequence spent; no receipt is
reissued from it. Post-sign fresh read detects a concurrently revoked grant.
Already delivered receipts remain valid at most 30 seconds; actual native
revocation/stop notification is not provided.

SQLite uses synchronous FULL and rollback journaling, transaction rollback,
checked row CAS and private fixture storage. The existing writer callback
is narrowed from async to synchronous because it does no I/O in the plan;
all outside identity checks remain awaited before it. No promise is allowed
to escape the DB critical section. Test-only fixture inputs simulate trusted
metadata updates and review creation, not production authority; profile
metadata mutations increase revision, tombstones and deletion markers
cannot be resurrected. Test cases actually run independent child processes,
close/reopen, revoke, duplicate generation, a deliberately abrupt synthetic
child exit after durable reservation but before returning signed receipt,
and stale profile/tombstone/deletion denials.

This proves only the local SQL contract, not Firestore's distributed
serializability, cross-store Auth invalidation, durable disk/power-failure
recovery, cloud IAM/rules, multi-account migration or native provider stop.
A real trusted Firestore port must read the authoritative records in one
serializable transaction, include globally unique grant fencing and
one-use review, then recheck identity/fences before and after signing,
and independently prove process/device stop. Existing provider approval
review signer, owner fence issuer, device enrollment and real provider are
not implemented. Never activate or deploy this fixture.
