# XHTTP/REALITY profile adapter (source-only, inactive)
This proposal depends on the independently reviewed bounded/shared
`src/shared/vpnJsonProfile.ts` from the sing-box profile adapter. It adds
only a main-process data adapter, focused synthetic tests and this document.
No change to the sing-box classifier/runtime, storage, IPC, renderer,
account entitlement, OS routing, network listeners, provider or release.

- Pinned sing-box **1.14.11** options reject XHTTP (the allowed transport
  enum includes HTTP, WS, QUIC, gRPC and HTTPUpgrade, not XHTTP).
  [Exact upstream source](https://github.com/SagerNet/sing-box/blob/v1.14.11/option/v2ray_transport.go).
- Xray-core **v26.12.22** accepts XHTTP/SplitHTTP alias, and REALITY
  when paired with RAW, XHTTP or gRPC.
  [Exact parser](https://github.com/XTLS/Xray-core/blob/v26.12.22/infra/conf/transport_internet.go);
  [XHTTP fields/modes](https://github.com/XTLS/Xray-core/blob/v26.12.22/infra/conf/transport_method.go);
  [REALITY client settings](https://xtls.github.io/en/config/transports/reality.html).
- Pinned v26.12.22 removed legacy VLESS outbound `settings.vnext`.
  [Exact source](https://github.com/XTLS/Xray-core/blob/v26.12.22/infra/conf/vless.go)
  rejects that member and accepts flat `address, port, id, encryption`.
  Our first hosted schema-only QA stopped on this deterministic mismatch;
  corrected adapter imports either strictly single-user legacy JSON or exact
  flat JSON but always emits flat settings. No runtime gate is changed.
- Narrow accepted VLESS + REALITY + XHTTP, single user/single endpoint,
  explicit path and one of the four upstream modes, canonical UUID/key,
  nonempty even hex short ID, chrome fingerprint, encryption none, no flow.
  URI or strict single outbound JSON only. The client password field is
  the REALITY client-held X25519 public key (old name publicKey); it is still
  treated as account-sensitive. DNS spelling, port, SNI, optional host,
  path, mode, short ID and selected optional plain spider path are preserved.
  Unsupported values are rejected, not silently stripped or replaced.
- Separate TLS branch: explicit certificate SNI DNS name, optional
  Chrome fingerprint and ordered standard H2/HTTP/1.1 ALPN (no H3 in this
  initial subset), always `allowInsecure:false`. No mixed REALITY values,
  custom CA/cert/pin/verification-name override, ECH, alternate endpoints,
  insecure URI options or automatic TLS fallback.
  [Pinned TLS parser](https://github.com/XTLS/Xray-core/blob/v26.12.22/infra/conf/transport_security.go);
  [TLS documentation](https://xtls.github.io/en/config/transports/tls.html);
  [share-link proposal](https://github.com/XTLS/Xray-core/discussions/716).
  Schema validity does not prove a TLS handshake, certificate or ALPN negotiation.
  Redacted classification includes only fixed security discriminator.
- Not a general Xray config importer. No extra/downloadSettings, headers,
  arbitrary H2 options, external config references, nested profiles, custom
  security, insecure TLS, subscription downloads, socket settings, other
  protocols or fallback. Profiles outside this deliberately narrow subset
  require separate review. Offline syntactic validation cannot prove DNS
  publicness, key agreement, server compatibility or user authorization.
- Result is an **outbound fragment only**, with no runnable whole-config,
  no inbounds/routes/DNS, no child launch, no network. Only a fixed redacted
  classification may cross a future presentation boundary. Main-process
  draft fields must not enter renderer/preload, telemetry, logs, crash
  reports or shared storage. All fixture domains are reserved example names.
- Hard gate remains false, hash null, trusted lease absent. Before admission:
  verify immutable pinned engine artifact/provenance and notices, owned
  native process or platform service, authenticated device/account-bound
  time-limited lease, protected local credentials, race/cancellation tests,
  synchronous logout/revocation stop, and exact-platform identity/rollback.
  No automatic fallback/direct connection, no engine auto-switch on failure,
  no runtime activation or user traffic until independently reviewed.
- [Xray-core MPL-2.0](https://github.com/XTLS/Xray-core/blob/v26.12.22/LICENSE);
  [sing-box GPL-3.0-or-later](https://github.com/SagerNet/sing-box/blob/v1.14.11/LICENSE);
  [official libXray MIT wrapper](https://github.com/XTLS/libXray).
  Licensing requires notices, corresponding covered source/access and review
  of dependencies before redistribution. Do not mix independently built
  Go libraries in one process (explicit libXray warning); if both engines
  are eventually approved, isolate native processes, one selected at a time.
  No external client app/UI and no provider substitution.
- This is source-level research, not a statement of tested native
  Xray/Windows/Android compatibility. No binary downloaded or launched.
