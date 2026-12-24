/**
 * Records the first start of a packaged build. A build change is NOT a reason
 * to modify Chromium storage: IndexedDB includes Firebase login and other
 * persistent user data. Leave even legacy IndexedDB.old folders untouched;
 * never recover a login that the user may have explicitly signed out of.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export type FreshStart = 'same' | 'recorded' | 'failed';
const MAX_MARKER_BYTES = 4096;

export function freshStart(dataDir: string, build: string): FreshStart {
  // This is a diagnostic marker, not a migration or a condition for launch.
  if (!build || Buffer.byteLength(build, 'utf8') > MAX_MARKER_BYTES) return 'failed';
  const marker = path.join(dataDir, 'last-build');
  const temp = path.join(dataDir, `.last-build-${randomUUID()}.tmp`);
  let created = false;
  try {
    let existing: fs.Stats | undefined;
    try {
      existing = fs.lstatSync(marker);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') return 'failed';
    }
    // Never follow a symlink or remove a directory posing as a build marker.
    if (existing && !existing.isFile()) return 'failed';
    if (existing && existing.size <= MAX_MARKER_BYTES && fs.readFileSync(marker, 'utf8') === build) {
      return 'same';
    }
    // Replace the marker atomically. Its absence/corruption or failed write
    // must not affect login, settings, worlds, or any of Chromium's stores.
    const fd = fs.openSync(temp, 'wx', 0o600);
    created = true;
    try {
      fs.writeFileSync(fd, build, 'utf8');
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(temp, marker);
    created = false;
    return 'recorded';
  } catch {
    return 'failed';
  } finally {
    if (created) {
      try { fs.unlinkSync(temp); } catch { /* only our temporary marker */ }
    }
  }
}
