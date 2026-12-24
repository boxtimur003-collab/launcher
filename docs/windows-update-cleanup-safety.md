# Confined Windows update cleanup (source patch, Windows QA required)

The previous recursive stat/readdir/rm traversed a junction inside a cache. New
code has no recursive delete and accepts no renderer-supplied path. The current
Windows updater's two known cache directory names are direct children of the
canonical user's AppData/Local; only direct candidate files and a direct
pending child are scanned. Exact released installer/blockmap filenames or three
known update metadata filenames only; unknown/other data stays untouched.
Portable cleanup requires the exact current versioned, ordinary portable EXE
and its launcher-provided directory/file environment variables; only an older
exact versioned portable filename can qualify. Unrecognized or redirected
locations are skipped. A native main dialog lists at most 20 specific files
and their sizes; Cancel is default and changes nothing. No new files can be
added to the approved set. The update lifecycle is blocked during confirmation
and deletion. Cleanup never touches userData/IndexedDB, settings or game data.

Directory/file lstat and realpath checks refuse symlinks/junctions, recheck
ancestors and identity before native inspect/commit, but Node path-based
unlink alone cannot eliminate a check/use race. The fixed Windows PowerShell
program (JSON base64 over stdin, no shell interpolation, no elevation) opens
each file with FILE_FLAG_OPEN_REPARSE_POINT, only ordinary disk objects,
requires exact normalized final path from the opened handle, single link, and
compares 128-bit Windows file identity + volume ID, size, creation/last write
and attributes. It refuses final reparse points, directories and hard links,
opens with read share only to reject concurrent write/rename/delete, and
marks that same handle for deletion via SetFileInformationByHandle. No
path-based unlink/rm fallback if Windows capability unavailable. Even if a
path changes after the Node lstat checks, an unpreviewed replacement cannot
be deleted by this program. Earlier read-only directory listing is bounded;
no arbitrary file contents are opened and no directory tree is traversed.
Unknown filesystem/file ID support, denied access, different canonical path
or unexpected output fails closed. Size totals are best-effort bytes of
approved file names verified absent after native deletion.

Synthetic test fixtures use temporary files only, not real caches. Linux tests
exercise planner, symlinks, hardlinks, file/root replacement at approval and
mock native boundary; two Windows-specific tests exercise actual handle
identity/deletion and parent junction swap on synthetic temp files. They
are skipped on Linux and MUST pass in actual Windows QA before publishing.
The PowerShell/C# code was not executed in the Linux environment. No live
files were deleted and no production deployment occurred.
