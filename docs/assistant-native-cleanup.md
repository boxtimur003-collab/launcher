# Local Qwen inference staging: dormant native disposal candidate

Exact Qwen ordinary advanced input patch SHA256:
`7371cb81bbae62b4a2db76edd50d05e450c27d4282bd9a5d420b4cf1f61381d1`.
The preceding reviewed updater helper source `TimorOwnedUpdateFile.cs` SHA256
`0ee007d259533403674877ef3c8c995bd7bafe35997f0a8ae69f585dfcfe8913` was used as
provenance for the handle-disposition pattern only; neither its production
updater adapter nor the ordinary runtime compiler is used here.

New AI-only type opens each canonical local ancestor without following its
final reparse point, holds directory handles without write/delete sharing,
requires a canonical direct `assistant-temp/inference-UUID.gguf` name and
unchanged root + file identities from captured Node BigIntStats. NTFS only:
legacy volume/file-index and full 128-bit native file ID must exactly agree
(no truncation of unknown IDs), single link, unchanged size and creation/write/
change timestamps. It rechecks immediately before handle disposition and has
no generic inspect/remove or path-delete fallback. The main process confirms
the file is absent after the native result. Unsupported identity mapping,
locked folders, reparse ancestors, changed timestamps, errors, aborted request
or ambiguous output return false, with no retry. Closing a staged inference
handle on normal completion/cancellation is distinct from deleting a selected
model. No logs containing the file path or model contents are written by this
component. The build compiles a pinned reviewed-source SHA into a managed x64
PE byte array and embeds its SHA; runtime loads only verified bytes over stdin,
never compiles or loads a runtime disk helper.

**Intentionally not supported:** managed download `.part`, selected/final GGUF,
other user files, recursively cleaning folders, recovery sweeps, updater files,
unknown filesystems and non-Windows. Existing resumed managed `.part` paths
lack a durable ownership receipt. The current download pipeline's cleanup
cannot be considered ready until a separate reviewed ownership design exists.
Manual verified local Qwen inference staging is the only proposed cleanup
scope here. A failed cleanup is surfaced as failure, not silent inference
success. An interrupted native operation may already have marked only the
captured exact staging file; no broad deletion or retry follows.

All readiness gates remain hard false. Linux can exercise the exact request
contract, staged handle/hash/stream logic and fail-closed boundaries, but
cannot establish Windows file-ID/time ABI, compiler output, NTFS ancestor
locking or actual deletion. `node scripts/assistant-cleanup-native-qa.mjs`
requires actual Windows x64, builds the exact reviewed native source, and
runs synthetic files only (no model, real account or launcher profile). It
must report six passed, zero skipped and `ASSISTANT_NATIVE_CAPTURED_CLEANUP_QA_PASS`.
After that separate exact packaged Electron ABI verification and independent
review are still required before activation; no release or gate activation is
implied by passing Node-based Windows tests.
