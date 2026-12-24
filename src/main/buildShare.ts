import fs from 'node:fs';
import path from 'node:path';
import { downloadFile, pool, postJson, scaleReport, type Report } from './download';
import { createInstanceRecord, deleteInstance, ensureInstalled, instanceDir, getInstance, whileFilling } from './instances';
import type { BuildImportOptions } from '../shared/buildManifest';
import type { Instance } from '../shared/types';
import { buildHashes, readBuildOptions, resolveBuild, describeBuild as describeCore, type BuildLookup } from './buildShareCore';

const lookup: BuildLookup = (hashes) => postJson('https://api.modrinth.com/v2/version_files', { hashes, algorithm: 'sha1' });
export const describeBuild = (inst: Instance, dir: string) => describeCore(inst, dir, lookup);


export async function importSharedBuild(
  raw: unknown, options: BuildImportOptions | undefined, makeReport: (inst: Instance) => Report,
): Promise<Instance> {
  const { manifest, files } = await resolveBuild(raw, lookup);
  const from = options?.fromId && !options.friendOptions ? getInstance(options.fromId) : null;
  const gameOptions = options?.friendOptions === true ? manifest.options
    : from?.mcVersion === manifest.mcVersion ? readBuildOptions(instanceDir(from.id)) : {};
  const inst = createInstanceRecord({
    name: manifest.name, mcVersion: manifest.mcVersion, loader: manifest.loader, loaderVersion: manifest.loaderVersion,
  }, { source: 'mrpack' });
  const dir = instanceDir(inst.id);
  const report = makeReport(inst);
  return whileFilling(inst.id, async () => {
    try {
      report('Проверка точных версий…', 0);
      const installed = await ensureInstalled(inst, scaleReport(report, 0, 40));
      let done = 0;
      await pool(files, 4, async ({ artifact:a, url }) => {
        const dest = path.join(dir, a.folder, a.filename);
        await downloadFile(url, dest, { sha1: a.sha1, size: a.size });
        if ((await buildHashes(dest)).sha512 !== a.sha512) throw new Error(`SHA512 не совпадает: ${a.filename}`);
        report(`Загружено: ${++done}/${files.length}`, 40 + done / files.length * 59);
      });
      if (Object.keys(gameOptions).length) fs.writeFileSync(path.join(dir, 'options.txt'),
        Object.entries(gameOptions).map(([k,v]) => `${k}:${v}`).join('\n') + '\n');
      report('Сборка готова', 100);
      return installed;
    } catch (e) {
      // Only remove the newly-created instance, never the existing personal settings source.
      try { deleteInstance(inst.id); } catch { /* ignore */ }
      throw e;
    }
  });
}
