import fs from 'node:fs/promises';
import path from 'node:path';
import {
  BUILD_FOLDERS,
  hasBuildControl,
  parseBuildManifest,
  type BuildManifest,
  type BuildFolder,
  type BuildImportOptions,
} from '../shared/buildManifest';
import {
  allowedLocalArtifact,
  LOCAL_TRANSFER_IDLE,
  LOCAL_TRANSFER_MAX_AGE,
  LOCAL_TRANSFER_MAX_BYTES,
  LOCAL_TRANSFER_MAX_FILES,
  LOCAL_TRANSFER_CHUNK,
  localKey,
  localTransferBytes,
  parseLocalBuildOffer,
  type LocalBuildOffer,
  type LocalBuildPreview,
  type LocalSendApproval,
  type LocalTransferExpectation,
} from '../shared/localBuildTransfer';
import type { Instance } from '../shared/types';
import { auditArtifact, auditArtifactFingerprint } from './localArchiveAudit';
import {
  localBuildFrames,
  localOfferFingerprint,
  LocalBuildReceiver,
  prepareLocalBuildOffer,
} from './localBuildTransfer';
interface Dependencies {
  stagingRoot: string;
  describe(id: string): Promise<{ root: string; manifest: BuildManifest }>;
  consent(title: string, message: string, detail: string): Promise<boolean>;
  install(
    directory: string,
    offer: LocalBuildOffer,
    options: BuildImportOptions | undefined,
    signal: AbortSignal,
  ): Promise<Instance>;
}
type State = {
  kind: 'send' | 'receive';
  id: string;
  controller: AbortController;
  offer?: LocalBuildOffer;
  timer?: ReturnType<typeof setTimeout>;
  idle?: ReturnType<typeof setTimeout>;
  iterator?: AsyncGenerator<Uint8Array>;
  receiver?: LocalBuildReceiver;
  directory?: string;
  busy: boolean;
  done?: boolean;
};
const UID = /^[A-Za-z0-9_-]{1,128}$/,
  HASH = /^[a-f0-9]{128}$/,
  UUID = /^[a-f0-9-]{36}$/;
const validName = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= 80 && !hasBuildControl(v);
function missing(manifest: BuildManifest): { folder: BuildFolder; filename: string }[] {
  if (!manifest.unavailable.length || manifest.unavailable.length > LOCAL_TRANSFER_MAX_FILES)
    throw Error('Нет подходящих локальных файлов или слишком много файлов.');
  return manifest.unavailable.map((p) => {
    const i = p.indexOf('/'),
      folder = p.slice(0, i) as BuildFolder,
      filename = p.slice(i + 1);
    if (i < 1 || !BUILD_FOLDERS.includes(folder) || !allowedLocalArtifact(folder, filename))
      throw Error('Неподдерживаемый файл сборки: ' + p);
    return { folder, filename };
  });
}
const size = (n: number) => (n / 1024 / 1024).toFixed(n < 1024 * 1024 ? 2 : 1) + ' МБ';
const detail = (offer: LocalBuildOffer) =>
  offer.files.map((f) => f.folder + '/' + f.filename + ' · ' + size(f.size)).join('\n');
export async function cleanPeerStaging(stagingRoot: string, create = false): Promise<void> {
  if (create) await fs.mkdir(stagingRoot, { recursive: true, mode: 0o700 });
  else {
    try {
      await fs.lstat(stagingRoot);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw e;
    }
  }
  const root = await fs.realpath(stagingRoot);
  if (root !== path.resolve(stagingRoot)) throw Error('Некорректная директория временных файлов.');
  for (const d of await fs.readdir(root, { withFileTypes: true }))
    if (d.isDirectory() && !d.isSymbolicLink() && /^timor-peer-[A-Za-z0-9]{6,}$/.test(d.name)) {
      const target = path.join(root, d.name);
      if ((await fs.realpath(target)) === target)
        await fs.rm(target, { recursive: true, force: true });
    }
}
/** Single native consent-bound session. Renderer cannot supply local disk paths. */
export class LocalBuildManager {
  private current: State | null = null;
  private readonly initial: Promise<void>;
  constructor(private readonly deps: Dependencies) {
    this.initial = cleanPeerStaging(deps.stagingRoot, true);
    void this.initial.catch(() => undefined);
  }
  async preview(
    id: string,
    includeOptions: boolean,
    signal?: AbortSignal,
  ): Promise<LocalBuildPreview> {
    await this.initial;
    if (this.current) throw Error('Уже выполняется передача сборки.');
    return (await this.inspect(id, includeOptions, signal)).preview;
  }
  private async inspect(id: string, includeOptions: boolean, signal?: AbortSignal) {
    if (
      typeof id !== 'string' ||
      id.length < 1 ||
      id.length > 120 ||
      typeof includeOptions !== 'boolean'
    )
      throw Error('Некорректная сборка.');
    const { root, manifest: raw } = await this.deps.describe(id),
      manifest = parseBuildManifest({ ...raw, options: includeOptions ? raw.options : {} });
    if (!manifest) throw Error('Некорректный состав сборки.');
    const files: LocalBuildPreview['files'] = [];
    let bytes = 0;
    for (const f of missing(manifest)) {
      const count = await auditArtifact(root, f.folder, f.filename, signal);
      bytes += count;
      if (bytes > LOCAL_TRANSFER_MAX_BYTES) throw Error('Лимит передачи: 4 ГБ.');
      files.push({ ...f, size: count });
    }
    return { root, preview: { manifest, files } };
  }
  private reserve(kind: State['kind'], id: string): State {
    if (this.current) throw Error('Уже выполняется передача сборки.');
    const s: State = { kind, id, controller: new AbortController(), busy: true };
    this.current = s;
    return s;
  }
  private active(id: string, kind: State['kind']): State {
    const s = this.current;
    if (!s || s.id !== id || s.kind !== kind || s.controller.signal.aborted)
      throw Error('Передача не активна.');
    return s;
  }
  private arm(s: State, timeout = LOCAL_TRANSFER_IDLE) {
    clearTimeout(s.idle);
    s.idle = setTimeout(() => {
      if (this.current === s) void this.cancel(s.id);
    }, timeout);
    s.idle.unref?.();
  }
  private limit(s: State, offer: LocalBuildOffer) {
    s.timer = setTimeout(
      () => {
        if (this.current === s) void this.cancel(s.id);
      },
      Math.max(1, offer.issuedAt + LOCAL_TRANSFER_MAX_AGE - Date.now()),
    );
    s.timer.unref?.();
  }
  async prepareSend(
    approval: LocalSendApproval,
    includeOptions: boolean,
  ): Promise<{ offer: LocalBuildOffer; expected: LocalTransferExpectation }> {
    if (
      !approval ||
      typeof approval.from !== 'string' ||
      typeof approval.to !== 'string' ||
      !UID.test(approval.from) ||
      !UID.test(approval.to) ||
      approval.from === approval.to ||
      !validName(approval.recipientName) ||
      !approval.preview ||
      !Array.isArray(approval.approved) ||
      approval.approved.length > LOCAL_TRANSFER_MAX_FILES
    )
      throw Error('Некорректное согласие отправителя.');
    const s = this.reserve('send', 'preparing');
    try {
      await this.initial;
      const { root, preview } = await this.inspect(
        approval.instanceId,
        includeOptions,
        s.controller.signal,
      );
      if (JSON.stringify(preview) !== JSON.stringify(approval.preview))
        throw Error('Состав сборки изменился. Проверьте его заново.');
      const required = new Set(preview.files.map((f) => localKey(f.folder, f.filename)));
      if (
        approval.approved.length !== required.size ||
        approval.approved.some((k) => typeof k !== 'string' || !required.delete(k)) ||
        required.size
      )
        throw Error('Нужно отдельно разрешить передачу каждого отсутствующего файла.');
      const offer = await prepareLocalBuildOffer(
        root,
        preview.manifest,
        approval.from,
        approval.to,
        preview.files.map((f) => ({ folder: f.folder, filename: f.filename, authorized: true })),
        s.controller.signal,
      );
      const approvedChunks: string[][] = [];
      for (const f of offer.files) {
        const checked = await auditArtifactFingerprint(
          root,
          f.folder,
          f.filename,
          s.controller.signal,
        );
        if (checked.size !== f.size || checked.sha512 !== f.sha512)
          throw Error('Файл изменился. Проверьте сборку заново.');
        approvedChunks.push(checked.chunks);
      }
      const accepted = await this.deps.consent(
        'Частная передача сборки',
        'Отправить ' +
          offer.files.length +
          ' локальных архивов (' +
          size(localTransferBytes(offer)) +
          ') другу ' +
          approval.recipientName +
          '?',
        'Только разрешённые вами архивы. Подтвердите право передать каждый файл этому другу. Приватные файлы и миры не отправляются.\n\n' +
          detail(offer),
      );
      if (!accepted || s.controller.signal.aborted) throw Error('Отправка отменена.');
      offer.issuedAt = Date.now();
      s.id = offer.id;
      s.offer = offer;
      s.iterator = localBuildFrames(root, offer, s.controller.signal, approvedChunks);
      this.limit(s, offer);
      this.arm(s, 420_000);
      s.busy = false;
      return {
        offer,
        expected: {
          id: offer.id,
          from: offer.from,
          to: offer.to,
          bytes: localTransferBytes(offer),
          fingerprint: localOfferFingerprint(offer),
        },
      };
    } catch (e) {
      s.busy = false;
      await this.cancel(s.id);
      throw e;
    }
  }
  async approveReceive(
    raw: unknown,
    expected: LocalTransferExpectation,
    senderName: string,
  ): Promise<void> {
    const offer = parseLocalBuildOffer(raw);
    if (
      !offer ||
      !expected ||
      !UUID.test(expected.id) ||
      !HASH.test(expected.fingerprint) ||
      !validName(senderName) ||
      offer.id !== expected.id ||
      offer.from !== expected.from ||
      offer.to !== expected.to ||
      expected.bytes !== localTransferBytes(offer) ||
      expected.fingerprint !== localOfferFingerprint(offer)
    )
      throw Error('Предложение не соответствует согласованной передаче.');
    const s = this.reserve('receive', offer.id);
    s.offer = offer;
    try {
      await this.initial;
      const accepted = await this.deps.consent(
        'Получить частную сборку',
        senderName +
          ' предлагает ' +
          offer.manifest.name +
          ' · ' +
          size(expected.bytes) +
          ' локальных файлов.',
        'Неизвестные моды могут выполнять код при запуске Minecraft. Сборка установится отдельно и не будет запущена автоматически.\n\n' +
          detail(offer),
      );
      if (!accepted || s.controller.signal.aborted) throw Error('Получение отменено.');
      s.receiver = await LocalBuildReceiver.accept(
        this.deps.stagingRoot,
        offer,
        expected,
        s.controller.signal,
      );
      this.limit(s, offer);
      this.arm(s);
      s.busy = false;
    } catch (e) {
      s.busy = false;
      await this.cancel(s.id);
      throw e;
    }
  }
  async next(id: string): Promise<Uint8Array | null> {
    const s = this.active(id, 'send');
    if (s.busy || !s.iterator || s.done) throw Error('Недопустимый запрос чтения.');
    s.busy = true;
    try {
      const frame = await s.iterator.next();
      if (s.controller.signal.aborted) throw Error('Отправка отменена.');
      if (frame.done) {
        s.done = true;
        this.arm(s, 180_000);
        return null;
      }
      this.arm(s);
      return frame.value;
    } catch (e) {
      await this.cancel(id);
      throw e;
    } finally {
      s.busy = false;
      if (s.controller.signal.aborted) await this.dispose(s);
    }
  }
  async frame(id: string, frame: Uint8Array): Promise<void> {
    const s = this.active(id, 'receive');
    if (
      s.busy ||
      !s.receiver ||
      !(frame instanceof Uint8Array) ||
      frame.byteLength > LOCAL_TRANSFER_CHUNK + 7
    )
      throw Error('Недопустимый кадр.');
    s.busy = true;
    try {
      await s.receiver.frame(frame);
      this.arm(s);
    } catch (e) {
      await this.cancel(id);
      throw e;
    } finally {
      s.busy = false;
      if (s.controller.signal.aborted) await this.dispose(s);
    }
  }
  async complete(id: string): Promise<void> {
    const s = this.active(id, 'receive');
    if (s.busy || !s.receiver || !s.offer) throw Error('Передача ещё не завершена.');
    s.busy = true;
    clearTimeout(s.idle);
    try {
      const stage = await s.receiver.complete();
      s.directory = stage.directory;
      for (const f of stage.offer.files) {
        const checked = await auditArtifactFingerprint(
          stage.directory,
          f.folder,
          f.filename,
          s.controller.signal,
        );
        if (checked.size !== f.size || checked.sha512 !== f.sha512)
          throw Error('Файл не прошёл проверку.');
      }
      s.done = true;
      this.arm(s, 120_000);
    } catch (e) {
      await this.cancel(id);
      throw e;
    } finally {
      s.busy = false;
      if (s.controller.signal.aborted) await this.dispose(s);
    }
  }
  async install(id: string, options?: BuildImportOptions): Promise<Instance> {
    const s = this.active(id, 'receive');
    if (s.busy || !s.done || !s.offer || !s.directory) throw Error('Сборка ещё не получена.');
    if (
      options &&
      (typeof options !== 'object' ||
        Object.keys(options).some((k) => k !== 'fromId' && k !== 'friendOptions') ||
        (options.fromId !== undefined &&
          (typeof options.fromId !== 'string' || options.fromId.length > 120)) ||
        (options.friendOptions !== undefined && typeof options.friendOptions !== 'boolean'))
    )
      throw Error('Некорректные настройки.');
    s.busy = true;
    clearTimeout(s.idle);
    clearTimeout(s.timer);
    try {
      return await this.deps.install(s.directory, s.offer, options, s.controller.signal);
    } finally {
      s.busy = false;
      await this.dispose(s);
    }
  }
  async finishSend(id: string) {
    const s = this.active(id, 'send');
    if (s.busy || !s.done) throw Error('Отправлено не всё.');
    await this.dispose(s);
  }
  async cancel(id?: string) {
    const s = this.current;
    if (!s || (id !== undefined && s.id !== id)) return;
    s.controller.abort();
    clearTimeout(s.timer);
    clearTimeout(s.idle);
    await s.receiver?.abort().catch(() => undefined);
    if (!s.busy) await this.dispose(s);
  }
  private async dispose(s: State) {
    clearTimeout(s.timer);
    clearTimeout(s.idle);
    s.controller.abort();
    await s.iterator?.return(undefined).catch(() => undefined);
    await s.receiver?.abort().catch(() => undefined);
    if (s.directory)
      await fs.rm(s.directory, { recursive: true, force: true }).catch(() => undefined);
    if (this.current === s) this.current = null;
  }
}
