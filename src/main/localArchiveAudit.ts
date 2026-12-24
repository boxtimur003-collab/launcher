import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import type { FileHandle } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { hasBuildControl, type BuildFolder } from '../shared/buildManifest';
import { allowedLocalArtifact, LOCAL_TRANSFER_MAX_FILE_BYTES } from '../shared/localBuildTransfer';
const PRIVATE =
  /^(?:saves?|worlds?|logs?|crash-reports?|screenshots?|chat(?:[-_ ]?history)?|accounts?|authentication|credentials?|tokens?|secrets?|\.git|\.env)(?:\.(?:json|txt|log|dat|db|sqlite|yml|yaml|ini|properties))?$/i;
const PRIVATE_FILES =
  /^(?:launcher_accounts|launcher_profiles|usercache|servers|level|session|options|auth|access_token|refresh_token|client_token|id_token)(?:\.(?:json|dat|txt|lock|db|log|ini|properties))?$/i;
const PRIVATE_EXT = /\.(?:log|db|sqlite|sqlite3|pem|p12|pfx|key|keystore|jks|kdbx|dat_old)$/i;
const CREDENTIAL =
  /^(?:api[-_]?key|private[-_]?key|secret[-_]?key|passwords?|refresh[-_]?token|access[-_]?token|client[-_]?secret|\.env)(?:\..*)?$/i;
const NESTED = /\.(?:jar|zip|7z|rar|tar(?:\.gz)?|tgz|gz)$/i;
async function read(h: FileHandle, n: number, at: number) {
  const b = Buffer.alloc(n);
  if ((await h.read(b, 0, n, at)).bytesRead !== n) throw Error('Повреждённый архив.');
  return b;
}
export async function openAuditedArtifact(
  root: string,
  folder: BuildFolder,
  filename: string,
): Promise<FileHandle> {
  if (!allowedLocalArtifact(folder, filename)) throw Error('Неподдерживаемый тип файла.');
  const dir = path.join(root, folder),
    file = path.join(dir, filename),
    d = await fs.lstat(dir),
    before = await fs.lstat(file);
  if (
    !d.isDirectory() ||
    d.isSymbolicLink() ||
    !before.isFile() ||
    before.isSymbolicLink() ||
    before.nlink !== 1 ||
    (await fs.realpath(dir)) !== dir ||
    (await fs.realpath(file)) !== file
  )
    throw Error('Ссылки на чужие файлы не передаются.');
  const h = await fs.open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const s = await h.stat();
    if (
      !s.isFile() ||
      s.dev !== before.dev ||
      s.ino !== before.ino ||
      s.nlink !== 1 ||
      s.size < 22 ||
      s.size > LOCAL_TRANSFER_MAX_FILE_BYTES
    )
      throw Error('Недопустимый размер файла.');
    return h;
  } catch (e) {
    await h.close();
    throw e;
  }
}
/** Inspect central directory and local headers, no decompression or execution. Conservative screen, not proof of safety/license. */
export async function auditLocalArchive(h: FileHandle, signal?: AbortSignal): Promise<void> {
  const { size } = await h.stat(),
    fail = (why: string): never => {
      throw Error('Архив не разрешён для частной передачи: ' + why);
    };
  if (size < 22 || size > LOCAL_TRANSFER_MAX_FILE_BYTES) fail('размер');
  const tailSize = Math.min(size, 65557),
    tail = await read(h, tailSize, size - tailSize);
  let end = -1;
  for (let i = tail.length - 22; i >= 0; i--)
    if (tail.readUInt32LE(i) === 0x06054b50 && i + 22 + tail.readUInt16LE(i + 20) === tail.length) {
      end = i;
      break;
    }
  if (end < 0) fail('нет центрального каталога ZIP');
  const count = tail.readUInt16LE(end + 10),
    cdSize = tail.readUInt32LE(end + 12),
    cdOffset = tail.readUInt32LE(end + 16);
  if (
    tail.readUInt16LE(end + 4) !== 0 ||
    tail.readUInt16LE(end + 6) !== 0 ||
    tail.readUInt16LE(end + 8) !== count ||
    count < 1 ||
    count > 65534 ||
    cdSize > 64 * 1024 ** 2 ||
    cdOffset + cdSize !== size - tailSize + end
  )
    fail('многотомный, ZIP64 или неверный каталог');
  let at = cdOffset,
    expanded = 0;
  const seen = new Set<string>(),
    ranges: { from: number; to: number }[] = [];
  for (let i = 0; i < count; i++) {
    if (signal?.aborted) throw Error('Передача отменена.');
    if (at + 46 > cdOffset + cdSize) fail('неполный каталог');
    const b = await read(h, 46, at);
    if (b.readUInt32LE(0) !== 0x02014b50) fail('неверный каталог');
    const flags = b.readUInt16LE(8),
      method = b.readUInt16LE(10),
      compressed = b.readUInt32LE(20),
      uncompressed = b.readUInt32LE(24),
      n = b.readUInt16LE(28),
      extra = b.readUInt16LE(30),
      comment = b.readUInt16LE(32),
      attrs = b.readUInt32LE(38),
      local = b.readUInt32LE(42),
      next = at + 46 + n + extra + comment;
    if (
      (flags & 0x41) !== 0 ||
      ![0, 8].includes(method) ||
      b.readUInt16LE(34) !== 0 ||
      n < 1 ||
      n > 1024 ||
      next > cdOffset + cdSize ||
      local + 30 > cdOffset ||
      ((attrs >>> 16) & 0xf000) === 0xa000
    )
      fail('шифрование, ссылка или неверная запись');
    const raw = await read(h, n, at + 46),
      name = raw.toString('utf8');
    if (
      !Buffer.from(name, 'utf8').equals(raw) ||
      name.startsWith('/') ||
      name.includes('\\') ||
      name.includes(':') ||
      hasBuildControl(name)
    )
      fail('опасный путь');
    const directory = name.endsWith('/'),
      parts = (directory ? name.slice(0, -1) : name).split('/');
    if (
      parts.some(
        (p) =>
          !p ||
          p === '.' ||
          p === '..' ||
          PRIVATE.test(p) ||
          PRIVATE_FILES.test(p) ||
          CREDENTIAL.test(p) ||
          PRIVATE_EXT.test(p),
      ) ||
      ['config', 'configs', 'options'].includes(parts[0]!.toLowerCase()) ||
      (!directory && NESTED.test(parts[parts.length - 1]!))
    )
      fail('личные данные или вложенный архив');
    const key = name.normalize('NFC').toLowerCase();
    if (seen.has(key)) fail('дублирующиеся пути');
    seen.add(key);
    if (
      uncompressed > 1024 ** 3 ||
      compressed > size ||
      (compressed === 0 && uncompressed > 0) ||
      uncompressed > Math.max(1, compressed) * 1000
    )
      fail('слишком большой распакованный файл');
    expanded += uncompressed;
    if (expanded > 16 * 1024 ** 3) fail('слишком большой распакованный архив');
    const lh = await read(h, 30, local);
    if (
      lh.readUInt32LE(0) !== 0x04034b50 ||
      lh.readUInt16LE(6) !== flags ||
      lh.readUInt16LE(8) !== method ||
      lh.readUInt16LE(26) !== n ||
      !(await read(h, n, local + 30)).equals(raw)
    )
      fail('заголовок изменён');
    const dataEnd = local + 30 + n + lh.readUInt16LE(28) + compressed;
    if (dataEnd > cdOffset) fail('неверные границы архива');
    ranges.push({ from: local, to: dataEnd });
    at = next;
  }
  if (at !== cdOffset + cdSize || (await h.stat()).size !== size) fail('каталог изменён');
  ranges.sort((a, b) => a.from - b.from);
  for (let i = 1; i < ranges.length; i++)
    if (ranges[i]!.from < ranges[i - 1]!.to) fail('перекрывающиеся записи');
}
export async function auditArtifact(
  root: string,
  folder: BuildFolder,
  filename: string,
  signal?: AbortSignal,
) {
  const h = await openAuditedArtifact(root, folder, filename);
  try {
    await auditLocalArchive(h, signal);
    return (await h.stat()).size;
  } finally {
    await h.close();
  }
}
export async function auditArtifactFingerprint(
  root: string,
  folder: BuildFolder,
  filename: string,
  signal?: AbortSignal,
) {
  const h = await openAuditedArtifact(root, folder, filename);
  try {
    const before = await h.stat();
    await auditLocalArchive(h, signal);
    const hash = createHash('sha512'),
      buffer = Buffer.alloc(64 * 1024),
      chunks: string[] = [];
    let offset = 0;
    while (offset < before.size) {
      if (signal?.aborted) throw Error('Передача отменена.');
      const { bytesRead } = await h.read(
        buffer,
        0,
        Math.min(buffer.length, before.size - offset),
        offset,
      );
      if (bytesRead !== Math.min(buffer.length, before.size - offset))
        throw Error('Файл изменился.');
      const bytes = buffer.subarray(0, bytesRead);
      hash.update(bytes);
      chunks.push(createHash('sha256').update(bytes).digest('hex'));
      offset += bytesRead;
    }
    const after = await h.stat();
    if (
      after.size !== before.size ||
      after.mtimeMs !== before.mtimeMs ||
      after.ctimeMs !== before.ctimeMs
    )
      throw Error('Файл изменился.');
    return { size: after.size, sha512: hash.digest('hex'), chunks };
  } finally {
    await h.close();
  }
}
