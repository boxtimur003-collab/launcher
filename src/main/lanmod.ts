/** Мод LAN World Plug-n-Play: позволяет хозяину пускать в свой мир игроков без лицензии. */
import { mkdirSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { downloadFile, fetchJson } from './download';

interface Version {
  files: {
    url: string;
    filename: string;
    primary: boolean;
    size?: number;
    hashes?: { sha1?: string };
  }[];
  dependencies?: { project_id: string | null; dependency_type: string }[];
}

async function install(project: string, mods: string, loader: string, mc: string): Promise<void> {
  const q = `loaders=${encodeURIComponent(`["${loader}"]`)}&game_versions=${encodeURIComponent(`["${mc}"]`)}`;
  const list = await fetchJson<Version[]>(
    `https://api.modrinth.com/v2/project/${project}/version?${q}`,
  );
  const version = list[0];
  const file = version?.files.find((f) => f.primary) ?? version?.files[0];
  if (!version || !file) return;
  // сначала зависимости: без них игра с модом не запустится
  for (const d of version.dependencies ?? []) {
    if (d.dependency_type !== 'required' || !d.project_id) continue;
    // Fabric API мог уже стоять под своим именем
    if (d.project_id === 'P7dR8mSH' && readdirSync(mods).some((n) => /fabric-api/i.test(n)))
      continue;
    await install(d.project_id, mods, loader, mc);
  }
  const name = basename(file.filename.replace(/\\/g, '/'));
  if (!readdirSync(mods).includes(name))
    await downloadFile(file.url, join(mods, name), { sha1: file.hashes?.sha1, size: file.size });
}

export async function setupLan(gameDir: string, loader: string, mc: string): Promise<void> {
  if (loader === 'vanilla') return;
  const mods = join(gameDir, 'mods');
  mkdirSync(mods, { recursive: true });
  if (readdirSync(mods).some((n) => /mcwifipnp|lanserverproperties|offlinelan/i.test(n))) return;
  await install('mcwifipnp', mods, loader, mc);
}
