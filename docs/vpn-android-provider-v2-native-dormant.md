# Dormant Android native provider v2 receipt verifier

The new Android-native source `AndroidVpnProviderAttestationV2Draft.java`
is separate from unchanged v1 generic receipt and existing status/cancel
boundary. It reuses reviewed v2 P256 canonical field order/domain/audience
and strict ASCII JSON parsing, duplicate/unknown fields and malformed
encoding denial. It verifies exact provider ID, authority and grant
revision/generation, opaque profile ID/revision/key ID, UID/auth time/auth
epoch, enrolled device SPKI SHA-256/generation, native session/nonce and
sequence, P1363 signature converted to DER, issued/expiry and both
wall/monotonic clocks. There is no v1 fallback or client boolean upgrade.

Package-local synthetic constructor takes exact synthetic enrolled identity,
trusted sequence floor and pinned public key SHA-256. A new demand
invalidates active lease and pending result first; exact next sequence
reserved locally before handoff, cannot be reused after failure, sequence
gap rejects. Unknown reservation status requires a future trusted enrollment
reconciliation rather than replay. Logout/revoke permanently retires the
instance and late response; clock/entropy exceptions fail closed. Current
offline receipt requires exact identity/current selection and monotonic
expiry; changed provider/profile/authority/grant invalidates receipt.
Production factory always throws, production constant false, and
`currentProviderGrant` always returns false even for signed synthetic
receipt. No service permission, VPN prepare, routing or provider API;
no TimorPlugin registration, manifest or signer change.

The existing Node signed v2 fixture is regenerated with the actual reviewed
account authority source and tested against this exact Java class. Its
canonical bytes are also byte-equal to the current product server
`vpn-provider-authority-v2-draft.cjs` export. Actual local JDK21 Java8 source/
target 48 checks pass (strict lint except synthetic SecureRandom serial
warning). Includes original positive and 21 signed negative packets, pin
and service key mismatch, sequence reservation replay/gap/floor, clock
rollback/fault, logout before/after/separate thread, wrong native account,
provider/revision/key/session/epoch mismatch and hard-off grant. No local
Android SDK is available; SDK35 compile-only proof is separate. This does
not prove Android running device, hardware-backed enrollment or signer,
trusted native identity/fence/selection delivery, process stop, live provider,
or actual VPN session. No real account, profile, credentials or network.
