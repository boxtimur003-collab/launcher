/** Experimental local-only transfer service. No IPC registration or automatic installation. */
import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import type { FileHandle } from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import type { BuildManifest, BuildFolder } from '../shared/buildManifest';
import {
  allowedLocalArtifact,
  decodeLocalFrame,
  encodeLocalFrame,
  localTransferBytes,
  parseLocalBuildOffer,
  LOCAL_TRANSFER_CHUNK,
  LOCAL_TRANSFER_IDLE,
  LOCAL_TRANSFER_MAX_AGE,
  LOCAL_TRANSFER_MAX_FILE_BYTES,
  type LocalArtifact,
  type LocalBuildOffer,
} from '../shared/localBuildTransfer';

type Approved = { folder: BuildFolder; filename: string; authorized: true };
const zipStart = (b: Uint8Array) =>
  b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4;
const fresh = (offer: LocalBuildOffer, signal?: AbortSignal) => {
  if (signal?.aborted || Date.now() > offer.issuedAt + LOCAL_TRANSFER_MAX_AGE)
    throw new Error('Transfer cancelled or expired');
};
async function openArtifact(
  root: string,
  folder: BuildFolder,
  filename: string,
): Promise<FileHandle> {
  if (!allowedLocalArtifact(folder, filename)) throw new Error('Unsafe artifact');
  const dir = path.join(root, folder),
    file = path.join(dir, filename);
  const d = await fs.lstat(dir);
  const before = await fs.lstat(file);
  if (
    !d.isDirectory() ||
    d.isSymbolicLink() ||
    !before.isFile() ||
    before.isSymbolicLink() ||
    before.nlink !== 1 ||
    (await fs.realpath(dir)) !== dir ||
    (await fs.realpath(file)) !== file
  )
    throw new Error('Linked or nonlocal artifact');
  const handle = await fs.open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const stat = await handle.stat();
    if (
      !stat.isFile() ||
      stat.nlink !== 1 ||
      stat.dev !== before.dev ||
      stat.ino !== before.ino ||
      stat.size < 4 ||
      stat.size > LOCAL_TRANSFER_MAX_FILE_BYTES
    )
      throw new Error('Artifact changed or too large');
    return handle;
  } catch (e) {
    await handle.close();
    throw e;
  }
}
async function inspectFile(
  handle: FileHandle,
  signal?: AbortSignal,
): Promise<{ size: number; sha512: string }> {
  const { size } = await handle.stat(),
    hash = createHash('sha512');
  let offset = 0;
  const buffer = Buffer.alloc(LOCAL_TRANSFER_CHUNK);
  while (offset < size) {
    if (signal?.aborted) throw new Error('Transfer cancelled');
    const { bytesRead } = await handle.read(
      buffer,
      0,
      Math.min(buffer.length, size - offset),
      offset,
    );
    if (bytesRead <= 0 || (!offset && !zipStart(buffer.subarray(0, bytesRead))))
      throw new Error('Artifact is not a local ZIP/JAR or changed');
    offset += bytesRead;
    hash.update(buffer.subarray(0, bytesRead));
  }
  if ((await handle.stat()).size !== size) throw new Error('Artifact changed');
  return { size, sha512: hash.digest('hex') };
}
/** Caller MUST be native trusted consent UI, after resolving exact provider artifacts and accepted friendship. */
export async function prepareLocalBuildOffer(
  instanceDir: string,
  manifest: BuildManifest,
  from: string,
  to: string,
  approved: Approved[],
  signal?: AbortSignal,
): Promise<LocalBuildOffer> {
  const root = await fs.realpath(instanceDir);
  const files: LocalArtifact[] = [];
  // Bound preflight before hashing.
  if (!approved.length || approved.length > 100)
    throw new Error('Too many files or empty approval');
  let total = 0;
  for (const item of approved) {
    if (item.authorized !== true || !allowedLocalArtifact(item.folder, item.filename))
      throw new Error('File not approved for redistribution');
    const handle = await openArtifact(root, item.folder, item.filename);
    try {
      total += (await handle.stat()).size;
      if (total > 4 * 1024 ** 3) throw new Error('Transfer exceeds storage quota');
      files.push({ ...item, ...(await inspectFile(handle, signal)) });
    } finally {
      await handle.close();
    }
  }
  const offer = parseLocalBuildOffer({
    version: 1,
    id: randomUUID(),
    from,
    to,
    issuedAt: Date.now(),
    manifest,
    files,
  });
  if (!offer) throw new Error('Approval does not exactly cover the missing artifacts');
  return offer;
}
/** Reads at most one bounded chunk at a time; hash each transmitted byte again to detect changes. */
export async function* localBuildFrames(
  instanceDir: string,
  approvedOffer: LocalBuildOffer,
  signal: AbortSignal,
  approvedChunks?: readonly (readonly string[])[],
): AsyncGenerator<Uint8Array> {
  const offer = parseLocalBuildOffer(approvedOffer);
  if (!offer) throw new Error('Invalid offer');
  const root = await fs.realpath(instanceDir);
  for (const [index, f] of offer.files.entries()) {
    fresh(offer, signal);
    const handle = await openArtifact(root, f.folder, f.filename);
    try {
      if ((await handle.stat()).size !== f.size) throw new Error('File changed after approval');
      let offset = 0;
      const hash = createHash('sha512');
      while (offset < f.size) {
        fresh(offer, signal);
        const b = Buffer.alloc(Math.min(LOCAL_TRANSFER_CHUNK, f.size - offset));
        const { bytesRead } = await handle.read(b, 0, b.length, offset);
        if (bytesRead !== b.length || (!offset && !zipStart(b)))
          throw new Error('File changed after approval');
        if (
          approvedChunks &&
          createHash('sha256').update(b).digest('hex') !==
            approvedChunks[index]?.[offset / LOCAL_TRANSFER_CHUNK]
        )
          throw new Error('Artifact bytes changed after approval');
        hash.update(b);
        yield encodeLocalFrame(index, offset, b);
        offset += bytesRead;
      }
      if (hash.digest('hex') !== f.sha512 || (await handle.stat()).size !== f.size)
        throw new Error('File changed after approval');
    } finally {
      await handle.close();
    }
  }
}
/** Bind native recipient confirmation to the full canonical offer, not just its id/size. */
export function localOfferFingerprint(raw: unknown): string {
  const offer = parseLocalBuildOffer(raw);
  if (!offer) throw new Error('Invalid local transfer offer');
  return createHash('sha512').update(JSON.stringify(offer)).digest('hex');
}
/** Receiver accepts a single immutable offer and verifies sequential writes; never runs or extracts archives. */
export class LocalBuildReceiver {
  private handle: FileHandle | null = null;
  private hash = createHash('sha512');
  private index = 0;
  private offset = 0;
  private busy = false;
  private ended = false;
  private failed = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private abortCleanup: () => void = () => undefined;
  private constructor(
    private readonly offer: LocalBuildOffer,
    private readonly stage: string,
    signal: AbortSignal,
  ) {
    const abort = () => {
      void this.abort();
    };
    signal.addEventListener('abort', abort, { once: true });
    this.abortCleanup = () => signal.removeEventListener('abort', abort);
    this.arm();
  }
  static async accept(
    tempRoot: string,
    raw: unknown,
    expected: { id: string; from: string; to: string; bytes: number; fingerprint: string },
    signal: AbortSignal,
  ): Promise<LocalBuildReceiver> {
    const offer = parseLocalBuildOffer(raw);
    if (
      !offer ||
      offer.id !== expected.id ||
      offer.from !== expected.from ||
      offer.to !== expected.to ||
      localTransferBytes(offer) !== expected.bytes ||
      localOfferFingerprint(offer) !== expected.fingerprint ||
      signal.aborted
    )
      throw new Error('Offer differs from recipient consent');
    const root = await fs.realpath(tempRoot);
    // Disk quota preflight; allow extra margin for additional provider files.
    const stat = await fs.statfs(root, { bigint: true });
    if (stat.bavail * stat.bsize < BigInt(expected.bytes) + 64n * 1024n * 1024n)
      throw new Error('Not enough local storage');
    const stage = await fs.mkdtemp(path.join(root, 'timor-peer-'));
    await fs.chmod(stage, 0o700);
    if (signal.aborted) {
      await fs.rm(stage, { recursive: true, force: true });
      throw new Error('Transfer cancelled');
    }
    return new LocalBuildReceiver(offer, stage, signal);
  }
  private arm() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      void this.abort();
    }, LOCAL_TRANSFER_IDLE);
    this.timer.unref?.();
  }
  async frame(bytes: Uint8Array): Promise<void> {
    // Concurrent frame processing is a protocol violation: no unbounded write queue.
    if (this.busy || this.ended || this.failed) {
      await this.abort();
      throw new Error('Transfer not active or backpressure violated');
    }
    this.busy = true;
    try {
      fresh(this.offer);
      const { index, offset, payload } = decodeLocalFrame(bytes);
      const file = this.offer.files[this.index];
      if (
        !file ||
        index !== this.index ||
        offset !== this.offset ||
        payload.length > file.size - offset
      )
        throw new Error('Out-of-order or oversized transfer chunk');
      if (!this.handle) {
        if (!zipStart(payload)) throw new Error('Invalid ZIP/JAR magic');
        const dir = path.join(this.stage, file.folder);
        await fs.mkdir(dir, { recursive: true, mode: 0o700 });
        this.handle = await fs.open(path.join(dir, file.filename), 'wx', 0o600);
      }
      if (this.failed) throw new Error('Transfer cancelled');
      const written = await this.handle.write(payload, 0, payload.length, offset);
      if (written.bytesWritten !== payload.length) throw new Error('Incomplete file write');
      this.hash.update(payload);
      this.offset += payload.length;
      if (this.offset === file.size) {
        await this.handle.close();
        this.handle = null;
        if (this.hash.digest('hex') !== file.sha512) throw new Error('Artifact SHA512 mismatch');
        this.index++;
        this.offset = 0;
        this.hash = createHash('sha512');
      }
      if (this.failed) throw new Error('Transfer cancelled');
      this.arm();
    } catch (e) {
      await this.abort();
      throw e;
    } finally {
      this.busy = false;
      if (this.failed) await fs.rm(this.stage, { recursive: true, force: true });
    }
  }
  /** Explicit remote end marker is required; caller may only now stage an independent instance import. */
  async complete(): Promise<{ directory: string; offer: LocalBuildOffer }> {
    if (this.busy || this.failed || this.ended || this.index !== this.offer.files.length) {
      await this.abort();
      throw new Error('Incomplete transfer');
    }
    try {
      fresh(this.offer);
    } catch (e) {
      await this.abort();
      throw e;
    }
    clearTimeout(this.timer);
    this.abortCleanup();
    this.ended = true;
    return { directory: this.stage, offer: this.offer };
  }
  async abort(): Promise<void> {
    if (this.ended) return;
    this.failed = true;
    clearTimeout(this.timer);
    this.abortCleanup();
    if (this.handle) {
      try {
        await this.handle.close();
      } catch {
        /* already closed */
      }
      this.handle = null;
    }
    if (!this.busy) await fs.rm(this.stage, { recursive: true, force: true });
  }
}
