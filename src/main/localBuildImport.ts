import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { downloadFile, pool, postJson, scaleReport, type Report } from './download';
import {
  createInstanceRecord,
  deleteInstance,
  ensureInstalled,
  instanceDir,
  instancesRoot,
  getInstance,
  whileFilling,
} from './instances';
import type { BuildImportOptions } from '../shared/buildManifest';
import { parseLocalBuildOffer, type LocalBuildOffer } from '../shared/localBuildTransfer';
import type { Instance } from '../shared/types';
import { buildHashes, readBuildOptions, resolveBuild, type BuildLookup } from './buildShareCore';
import { auditArtifactFingerprint } from './localArchiveAudit';
const lookup: BuildLookup = (hashes) =>
  postJson('https://api.modrinth.com/v2/version_files', { hashes, algorithm: 'sha1' });
const check = (signal: AbortSignal) => {
  if (signal.aborted) throw Error('Импорт отменён.');
};
export async function importVerifiedLocalBuild(
  stage: string,
  raw: LocalBuildOffer,
  options: BuildImportOptions | undefined,
  signal: AbortSignal,
  makeReport: (inst: Instance) => Report,
): Promise<Instance> {
  const offer = parseLocalBuildOffer(raw);
  if (!offer) throw Error('Передача истекла.');
  const { manifest, files } = await resolveBuild(offer.manifest, lookup, true);
  check(signal);
  const root = await fs.realpath(stage);
  for (const item of offer.files) {
    check(signal);
    const checked = await auditArtifactFingerprint(root, item.folder, item.filename, signal);
    if (checked.size !== item.size || checked.sha512 !== item.sha512)
      throw Error('Файл изменился после получения: ' + item.filename);
  }
  const from = options?.fromId && !options.friendOptions ? getInstance(options.fromId) : null;
  const gameOptions =
    options?.friendOptions === true
      ? manifest.options
      : from?.mcVersion === manifest.mcVersion
        ? readBuildOptions(instanceDir(from.id))
        : {};
  const required =
    files.reduce((n, f) => n + f.artifact.size, 0) +
    offer.files.reduce((n, f) => n + f.size, 0) +
    128 * 1024 ** 2;
  const disk = await fs.statfs(instancesRoot(), { bigint: true });
  if (disk.bavail * disk.bsize < BigInt(required))
    throw Error('Недостаточно места для новой сборки.');
  const inst = createInstanceRecord(
    {
      name: manifest.name + ' — от друга',
      mcVersion: manifest.mcVersion,
      loader: manifest.loader,
      loaderVersion: manifest.loaderVersion,
    },
    { source: 'mrpack' },
  );
  const dir = instanceDir(inst.id),
    report = makeReport(inst);
  return whileFilling(inst.id, async () => {
    try {
      check(signal);
      report('Проверка точного состава…', 0);
      const installed = await ensureInstalled(inst, scaleReport(report, 0, 35));
      check(signal);
      let done = 0;
      const total = files.length + offer.files.length;
      await pool(files, 3, async ({ artifact: a, url }) => {
        check(signal);
        const dest = path.join(dir, a.folder, a.filename);
        await downloadFile(url, dest, { sha1: a.sha1, size: a.size });
        if ((await buildHashes(dest)).sha512 !== a.sha512)
          throw Error('Контрольная сумма не совпала: ' + a.filename);
        check(signal);
        report('Проверено ' + ++done + '/' + total, 35 + (done / total) * 64);
      });
      for (const item of offer.files) {
        check(signal);
        const source = path.join(root, item.folder, item.filename),
          dest = path.join(dir, item.folder, item.filename);
        await fs.mkdir(path.dirname(dest), { recursive: true });
        await fs.copyFile(source, dest, constants.COPYFILE_EXCL);
        if (
          (await fs.stat(dest)).size !== item.size ||
          (await buildHashes(dest)).sha512 !== item.sha512
        )
          throw Error('Контрольная сумма не совпала: ' + item.filename);
        check(signal);
        report('Проверено ' + ++done + '/' + total, 35 + (done / total) * 64);
      }
      if (Object.keys(gameOptions).length)
        await fs.writeFile(
          path.join(dir, 'options.txt'),
          Object.entries(gameOptions)
            .map(([k, v]) => k + ':' + v)
            .join('\n') + '\n',
        );
      check(signal);
      report('Сборка готова', 100);
      return installed;
    } catch (e) {
      try {
        deleteInstance(inst.id);
      } catch {
        /* preserve original error */
      }
      throw e;
    }
  });
}
