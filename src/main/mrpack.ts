import fs from 'node:fs';
import path from 'node:path';
import {
  createInstanceRecord,
  deleteInstance,
  ensureInstalled,
  instanceDir,
  whileFilling,
} from './instances';
import { downloadFile, pool, scaleReport, type Report } from './download';
import { canonicalGroup, ensureGroups, normalizeGroupName } from './groups';
import {
  clientFiles,
  openMrpack,
  overrideEntries,
  pickDownloadUrl,
  safeJoin,
  META_FILE_NAME,
} from './mrpackParse';
import { log } from './logger';
import type { Instance, MrpackPreview } from '../shared/types';

export function inspectMrpack(file: string): MrpackPreview {
  const { index, zip, mcVersion, loader, loaderVersion } = openMrpack(file);
  return {
    path: file,
    name: (index.name ?? '').trim() || path.basename(file).replace(/\.mrpack$/i, ''),
    versionId: index.versionId ?? '',
    summary: index.summary ?? '',
    mcVersion,
    loader,
    loaderVersion,
    fileCount: clientFiles(index).length,
    overridesCount: overrideEntries(zip).length,
  };
}

/**
 * Создаёт инстанс из .mrpack: ставит Minecraft + загрузчик, скачивает файлы (SHA1),
 * распаковывает overrides и client-overrides. При ошибке недоделанный инстанс удаляется.
 */
export async function importMrpack(
  file: string,
  group: string | null,
  makeReport: (inst: Instance) => Report,
): Promise<Instance> {
  const pack = openMrpack(file);
  const { index, zip } = pack;
  const files = clientFiles(index);

  // Проверяем все пути и ссылки заранее — до создания инстанса и скачивания.
  const tmpRoot = path.resolve('/__timor_check__');
  for (const f of files) {
    if (!f.path) throw new Error('В модпаке есть файл без пути (path).');
    safeJoin(tmpRoot, f.path);
    if (!f.hashes?.sha1) throw new Error(`У файла «${f.path}» в модпаке нет контрольной суммы SHA1.`);
    if (!pickDownloadUrl(f.downloads)) {
      throw new Error(
        `Для файла «${f.path}» нет разрешённой ссылки на скачивание ` +
          '(допустимы cdn.modrinth.com, github.com, raw.githubusercontent.com, gitlab.com).',
      );
    }
  }

  const name = (index.name ?? '').trim() || path.basename(file).replace(/\.mrpack$/i, '');
  let groupName: string | null = null;
  if (group) {
    groupName = canonicalGroup(normalizeGroupName(group));
    ensureGroups([groupName]);
  }
  const inst = createInstanceRecord(
    { name, mcVersion: pack.mcVersion, loader: pack.loader, loaderVersion: pack.loaderVersion },
    { source: 'mrpack', group: groupName },
  );
  const report = makeReport(inst);
  const dest = instanceDir(inst.id);

  return whileFilling(inst.id, async () => {
    try {
      report(`Установка Minecraft ${pack.mcVersion}…`, 0);
      const installed = await ensureInstalled(inst, scaleReport(report, 0, 40));

      let done = 0;
      await pool(files, 6, async (f) => {
        const target = safeJoin(dest, f.path as string);
        const url = pickDownloadUrl(f.downloads) as string;
        await downloadFile(url, target, { sha1: f.hashes?.sha1, size: f.fileSize });
        done++;
        report(
          `Скачивание файлов модпака: ${done}/${files.length}…`,
          40 + (done / files.length) * 50,
        );
      });

      const overrides = overrideEntries(zip);
      let copied = 0;
      for (const { prefix, entry } of overrides) {
        const rel = entry.entryName.replace(/\\/g, '/').slice(prefix.length);
        let target: string;
        try {
          target = safeJoin(dest, rel);
        } catch (e) {
          if (path.basename(rel).toLowerCase() === META_FILE_NAME) continue;
          throw e;
        }
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, entry.getData());
        copied++;
        if (copied % 25 === 0 || copied === overrides.length) {
          report(
            `Копирование конфигов и ресурсов: ${copied}/${overrides.length}…`,
            90 + (copied / overrides.length) * 9,
          );
        }
      }
      log.info(`mrpack «${name}»: ${files.length} файлов, ${copied} из overrides → ${inst.id}`);
      report('Готово', 100);
      return installed;
    } catch (e) {
      log.error(`Импорт mrpack «${name}» не удался`, e);
      try {
        deleteInstance(inst.id);
      } catch {
        /* нечего чистить */
      }
      throw e;
    }
  });
}
