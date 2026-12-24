/** Сборка одним файлом .mrpack для друга: его открывает кнопка «Импорт .mrpack». */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import AdmZip from 'adm-zip';
import { pickDownloadUrl, type MrFile } from './mrpackParse';
import type { Instance, Loader } from '../shared/types';
import { readBuildOptions } from './buildShareCore';

const LOADER_KEY: Record<Exclude<Loader, 'vanilla'>, string> = {
  fabric: 'fabric-loader', quilt: 'quilt-loader', forge: 'forge', neoforge: 'neoforge',
};
/** Миры, серверы, логи и скриншоты не отдаём. */
const FOLDERS = ['mods', 'resourcepacks', 'shaderpacks'];

export type Lookup = (sha1s: string[]) => Promise<Record<string, { files: { url: string; hashes: { sha1?: string } }[] }>>;

function walk(dir: string, rel: string, out: string[]): void {
  const full = path.join(dir, rel);
  if (!fs.existsSync(full) || !fs.lstatSync(full).isDirectory()) return;
  for (const e of fs.readdirSync(full, { withFileTypes: true })) {
    if (e.name.startsWith('.') || /\.disabled$/i.test(e.name)) continue;
    if (e.isDirectory()) walk(dir, `${rel}/${e.name}`, out);
    else if (e.isFile() && !/\.(?:timor-off|part)$/i.test(e.name)) out.push(`${rel}/${e.name}`);
  }
}

export async function exportMrpack(inst: Instance, dir: string, out: string, lookup: Lookup): Promise<void> {
  const names: string[] = [];
  for (const folder of FOLDERS) walk(dir, folder, names);
  const downloadable = names.filter((n) => /^(mods|resourcepacks|shaderpacks)\/[^/]+\.(jar|zip)$/i.test(n));
  const hashes = new Map(downloadable.map((n) => [n, createHash('sha1').update(fs.readFileSync(path.join(dir, n))).digest('hex')]));
  // Что есть на Modrinth, друг скачает оттуда; остальное кладём в сам файл.
  const found = hashes.size ? await lookup([...hashes.values()]).catch(() => ({}) as Awaited<ReturnType<Lookup>>) : {};

  const zip = new AdmZip();
  const files: MrFile[] = [];
  for (const name of names) {
    const data = fs.readFileSync(path.join(dir, name));
    const sha1 = hashes.get(name);
    const url = sha1 ? pickDownloadUrl(found[sha1]?.files.filter((f) => f.hashes.sha1 === sha1).map((f) => f.url)) : null;
    if (sha1 && url) {
      files.push({
        path: name,
        hashes: { sha1, sha512: createHash('sha512').update(data).digest('hex') },
        downloads: [url],
        fileSize: data.length,
      });
    } else zip.addFile(`overrides/${name}`, data);
  }
  const options = readBuildOptions(dir);
  if (Object.keys(options).length)
    zip.addFile('overrides/options.txt', Buffer.from(Object.entries(options).map(([k,v]) => `${k}:${v}`).join('\n') + '\n'));
  const dependencies: Record<string, string> = { minecraft: inst.mcVersion };
  if (inst.loader !== 'vanilla' && inst.loaderVersion) dependencies[LOADER_KEY[inst.loader]] = inst.loaderVersion;
  zip.addFile('modrinth.index.json', Buffer.from(JSON.stringify(
    { formatVersion: 1, game: 'minecraft', versionId: '1', name: inst.name, files, dependencies }, null, 2,
  )));
  zip.writeZip(out);
}
