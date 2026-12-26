# Proposed provider approval writer (review-only)

This test-only seam composes the prior v2 provider receipt fixture with the
existing reviewed `acceptedVpnAuthority` function. It is not a callable,
Firestore adapter, device enrollment service, or live VPN implementation.
All existing product gates are unchanged, production constructor throws.

The writer receives a bearer only at the trusted host boundary. It requires
revocation-checking verified Google identity, separately pinned owner UID and
verified email, matching current enabled Google Auth record (no worker),
fresh auth_time/expiry and short trusted owner fence. Subject approval also
requires a current enabled verified nonworker subject, and no deletion
markers. Owner identity and subject are distinct, exact UIDs; self-approval is
allowed only when all other exact checks pass, as the owner may be a subject.
External Auth and database transactions are not atomic; the fence and its
trusted IAM writer remain necessary and absent. No live owner UID or email
pin is supplied.

A serializable transaction must read exact bounded account/control/authority/
policy/mirror/deletion/owner-fence/profile metadata/current approval and
one-use provider review records, and return a plan committing the singleton
account approval plus consumption of that review atomically. Production
data-path adapter/IAM absent; the provided in-memory port serializes concurrent
writes and simulates a conflicting transaction retry against fresh state.
Metadata adapter must derive the exact profileId, revision, keyId, UID and
tombstone from the current encrypted server record, without exposing ciphertext.
Profile revision is named `revision` in the old account sync schema and
`profileRevision` at this fixture boundary; no wire migration is implied.

The requested provider is only a comparison and never authorizes itself. An
independent trustworthy classifier/import authority must first create a
server-only exact review tied to fixed catalog provider, current profile/key,
owner UID/auth/fence, control, accepted authority revision/generation and
prior grant fence, expiry at most 30s. Existing ciphertext has no trusted
provider metadata; no review creation service exists, and the fixture never
pretends to decrypt or approve it. A review is consumed on grant or revoke.
Both current grant revision and generation are required, initial absent value
is 0/null, revision increases and generation changes on every mutation.
Revocation leaves disabled record and cannot be blocked by ordinary authority
denial or profile tombstone while account/fences remain readable. An explicit
fresh trusted review is required for re-grant. Old approval cannot match a new
authority/profile/key/revision; there is no fallback. Deleted-subject marker
is now mandatory in the issuer snapshots; missing or true denies.
No deletion of approvals, account/profile ciphertext or tombstone is attempted.

Issuer uses trusted committed snapshots and exact grant binding before/after
signing; revocation between signing and return denies output. Already-delivered
receipt has up to 30s remaining time and cannot be instantly invalidated by
this source-only fixture: native must consume trusted current revision, revoke
leases on logout/policy updates, and prove provider termination; without this
proof live provider remains disabled. No cross-store atomic guarantee is
claimed. Real provider approval review authority, trusted profile inspection,
owner fence writer, serializable Firestore adapter with service IAM/rules,
device enrollment/key pins, native stop and release path remain NO-GO.
