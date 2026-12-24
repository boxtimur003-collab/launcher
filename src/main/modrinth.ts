import fs from 'node:fs';
import { net } from 'electron';
import path from 'node:path';
import { catalogSearchFacets,parseCatalogCategories,FALLBACK_CATALOG_CATEGORIES,verifiedCatalogIds,resolveCatalogHashes,type CatalogSearchParams,type CatalogCategory,type CatalogInstalledStatus } from '../shared/catalogFilters';
import { writeFileAtomic } from './atomic';
import { selectUpdatePlan } from '../shared/modUpdates';
import { downloadFile, fetchJson, postJson, sha1File, USER_AGENT, type Report } from './download';
import { safeChild } from './gamedata';
import { isLegacyLanJar } from './legacyLan';
import { importMrpack } from './mrpack';
import { runtimeDir } from './paths';
import { getInstance, instanceDir } from './instances';
import { log } from './logger';
import type {
  Instance,
  Loader,
  ModFile,
  ModrinthHit,
  ModrinthInstallResult,
  ModrinthSearchResult,
  ContentKind,
  ModUpdate,
} from '../shared/types';

const API = 'https://api.modrinth.com/v2';
const PAGE = 20;

let categoryCache:CatalogCategory[]|null=null;
let categoryRenew=0;
let categoryPending:Promise<CatalogCategory[]>|null=null;
export async function listCatalogCategories():Promise<CatalogCategory[]>{
 if(categoryCache&&Date.now()<categoryRenew)return categoryCache;
 if(!categoryPending)categoryPending=(async()=>{
   try{
     const response=await net.fetch(API+'/tag/category',{headers:{'User-Agent':USER_AGENT},redirect:'error',signal:AbortSignal.timeout(5_000)});
     if(response.ok){const parsed=parseCatalogCategories(await response.json());if(parsed.length)categoryCache=parsed;}
   }
   catch{/* official snapshot keeps categories available offline */}
   categoryRenew=Date.now()+60*60_000;
   return categoryCache??(categoryCache=[...FALLBACK_CATALOG_CATEGORIES]);
 })().finally(()=>{categoryPending=null;});
 return categoryPending;
}
export async function searchMods(params:CatalogSearchParams):Promise<ModrinthSearchResult>{
 // Existing clients without categories do not need an additional metadata request.
 const groups=categoryCache??FALLBACK_CATALOG_CATEGORIES;
 const {facets,sort}=catalogSearchFacets(params,groups);
 const url=`${API}/search?query=${encodeURIComponent(params.query)}&facets=${encodeURIComponent(JSON.stringify(facets))}&limit=${PAGE}&offset=${params.offset}&index=${sort}`;
 const r=await fetchJson<{hits:ModrinthHit[];total_hits:number}>(url);
 return {hits:r.hits,total:r.total_hits};
}

interface MrVersion {
  id: string;
  project_id: string;
  version_number: string;
  files: {
    url: string;
    filename: string;
    primary: boolean;
    size: number;
    hashes: { sha1?: string };
  }[];
  game_versions?: string[];
  loaders?: string[];
  dependencies: { project_id: string | null; version_id: string | null; dependency_type: string }[];
}

async function bestVersion(
  projectId: string,
  mc: string,
  loader: Loader,
  kind: ContentKind,
): Promise<MrVersion | null> {
  const loaders = loader === 'quilt' ? ['quilt', 'fabric'] : [loader];
  const url =
    `${API}/project/${encodeURIComponent(projectId)}/version` +
    `?game_versions=${encodeURIComponent(JSON.stringify([mc]))}` +
    (kind === 'mod' ? `&loaders=${encodeURIComponent(JSON.stringify(loaders))}` : '');
  const list = await fetchJson<MrVersion[]>(url);
  return list[0] ?? null;
}

/** Какие проекты Modrinth уже лежат в папке (по SHA1). Отключённые моды не трогаем. */
async function installedProjects(
  dir: string,
  ext: RegExp = /\.jar$/i,
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  try {
    const byHash = new Map<string, string>();
    for (const name of fs.readdirSync(dir)) {
      if (ext.test(name)) byHash.set(await sha1File(path.join(dir, name)), name);
    }
    if (byHash.size === 0) return out;
    const found = await postJson<Record<string, MrVersion>>(`${API}/version_files`, {
      hashes: [...byHash.keys()],
      algorithm: 'sha1',
    });
    for (const [hash, v] of Object.entries(found)) {
      const name = byHash.get(hash);
      if (name) out.set(v.project_id, [...(out.get(v.project_id) ?? []), name]);
    }
  } catch (e) {
    log.warn(`Не удалось проверить установленные моды: ${(e as Error).message}`);
  }
  return out;
}


// ---------- какие проекты Modrinth уже установлены ----------

const FOLDERS = { mod: 'mods', resourcepack: 'resourcepacks', shader: 'shaderpacks' } as const;
const PROJECT_FILE = '.timor-projects.json';

function readProjects(instanceId: string): Record<string, string> {
  try {
    const v: unknown = JSON.parse(
      fs.readFileSync(path.join(instanceDir(instanceId), PROJECT_FILE), 'utf8'),
    );
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      return Object.fromEntries(
        Object.entries(v as Record<string, unknown>).filter(
          (e): e is [string, string] => typeof e[1] === 'string',
        ),
      );
    }
  } catch {
    // файла ещё нет или он испорчен: просто начнём заново
  }
  return {};
}

function writeProjects(instanceId: string, map: Record<string, string>): void {
  try {
    fs.writeFileSync(path.join(instanceDir(instanceId), PROJECT_FILE), JSON.stringify(map));
  } catch (e) {
    log.warn(`Не удалось записать список установленных проектов: ${(e as Error).message}`);
  }
}

/** Запоминаем, какой файл принадлежит какому проекту: «Установлено» видно сразу, без сети. */
function rememberProject(instanceId: string, folder: string, file: string, projectId: string): void {
  const map = readProjects(instanceId);
  map[`${folder}/${file}`] = projectId;
  writeProjects(instanceId, map);
}

const VERIFIED_PROJECT_FILE='.timor-project-hashes.json';
function readVerifiedProjects(instanceId:string):Record<string,string>{
 try{return verifiedCatalogIds(JSON.parse(fs.readFileSync(path.join(instanceDir(instanceId),VERIFIED_PROJECT_FILE),'utf8')));}
 catch{return {};}
}
function writeVerifiedProjects(instanceId:string,map:Record<string,string>):void{
 try{writeFileAtomic(path.join(instanceDir(instanceId),VERIFIED_PROJECT_FILE),JSON.stringify(verifiedCatalogIds(map)));}
 catch(e){log.warn(`Не удалось сохранить проверенные хеши модов: ${(e as Error).message}`);}
}
const hashMemo=new Map<string,{signature:string;hash:string}>();
async function currentInstalledHash(file:string):Promise<string>{
 const stat=fs.lstatSync(file);
 if(!stat.isFile()||stat.isSymbolicLink())throw new Error('Недоступный файл мода.');
 const signature=[stat.dev,stat.ino,stat.size,stat.mtimeMs,stat.ctimeMs].join(':');
 const previous=hashMemo.get(file);if(previous?.signature===signature)return previous.hash;
 const hash=(await sha1File(file)).toLowerCase();
 if(hashMemo.size>=3000)hashMemo.clear();
 hashMemo.set(file,{signature,hash});return hash;
}
/** Installed filter is grounded in actual per-instance bytes, not a stale filename cache. */
export async function installedCatalogStatus(instanceId:string,kind:Exclude<ContentKind,'modpack'>):Promise<CatalogInstalledStatus>{
 getInstance(instanceId);
 const folder=FOLDERS[kind];if(!folder)throw new Error('Некорректный тип модификации.');
 const dir=path.join(instanceDir(instanceId),folder),out:CatalogInstalledStatus={instanceId,kind,ids:[],unresolved:0};
 if(!fs.existsSync(dir))return out;
 const ext=kind==='mod'?/\.jar(\.disabled)?$/i:/\.(zip|jar)(\.disabled)?$/i;
 const files=fs.readdirSync(dir,{withFileTypes:true}).filter(f=>f.isFile()&&ext.test(f.name));
 const map=readVerifiedProjects(instanceId),hashes=new Map<string,number>();
 for(const f of files){try{const hash=await currentInstalledHash(path.join(dir,f.name));hashes.set(hash,(hashes.get(hash)??0)+1);}catch{out.unresolved++;}}
 const resolved=await resolveCatalogHashes(hashes,map,async batch=>{
  const found=await postJson<Record<string,MrVersion>>(API+'/version_files',{hashes:batch,algorithm:'sha1'});
  return Object.fromEntries(Object.entries(found).map(([hash,v])=>[hash,v?.project_id]));
 });
 if(Object.keys(resolved.cache).length!==Object.keys(map).length)writeVerifiedProjects(instanceId,resolved.cache);
 out.unresolved+=resolved.unresolved;out.ids=resolved.ids;return out;
}
export async function installedProjectIds(instanceId:string,kind:Exclude<ContentKind,'modpack'>):Promise<string[]>{
 return (await installedCatalogStatus(instanceId,kind)).ids;
}

export async function installMod(
  instanceId: string,
  projectId: string,
  onStep: (message: string) => void,
  kind: Exclude<ContentKind, 'modpack'> = 'mod',
): Promise<ModrinthInstallResult> {
  const inst = getInstance(instanceId);
  if (kind === 'mod' && inst.loader === 'vanilla') {
    throw new Error('В Vanilla-инстанс моды установить нельзя.');
  }
  const folder = { mod: 'mods', resourcepack: 'resourcepacks', shader: 'shaderpacks' }[kind];
  const modsDir = path.join(instanceDir(instanceId), folder);
  fs.mkdirSync(modsDir, { recursive: true });

  const result: ModrinthInstallResult = { installed: [], skipped: [] };
  const present = kind === 'mod' ? await installedProjects(modsDir) : new Map<string, string[]>();
  const visited = new Set<string>();

  const visit = async (pid: string, isDependency: boolean): Promise<void> => {
    if (visited.has(pid)) return;
    visited.add(pid);
    const v = await bestVersion(pid, inst.mcVersion, inst.loader, kind);
    if (!v) {
      if (isDependency) {
        result.skipped.push(`${pid} (нет версии для ${inst.mcVersion} / ${inst.loader})`);
        return;
      }
      throw new Error(
        `У этого мода нет файла для Minecraft ${inst.mcVersion} и загрузчика ${inst.loader}.`,
      );
    }
    const file = v.files.find((f) => f.primary) ?? v.files[0];
    if (!file) throw new Error('У версии мода нет файлов для скачивания.');
    onStep(`Скачивание ${file.filename}…`);
    const safeName = path.basename(file.filename);
    await downloadFile(file.url, path.join(modsDir, safeName), {
      sha1: file.hashes.sha1,
      size: file.size,
    });
    // прежнюю версию того же мода убираем только после успешной загрузки новой
    for (const old of present.get(v.project_id) ?? []) {
      if (old !== safeName) fs.rmSync(path.join(modsDir, old), { force: true });
    }
    result.installed.push(safeName);
    rememberProject(instanceId, folder, safeName, v.project_id);
    if(file.hashes.sha1){
      const verified=readVerifiedProjects(instanceId);
      verified[file.hashes.sha1.toLowerCase()]=v.project_id;writeVerifiedProjects(instanceId,verified);
    }
    log.info(`Modrinth: установлен ${safeName} в ${instanceId}`);
    for (const dep of v.dependencies) {
      if (dep.dependency_type === 'required' && dep.project_id) await visit(dep.project_id, true);
    }
  };

  await visit(projectId, false);
  return result;
}

export function listMods(instanceId: string): ModFile[] {
  const dir = path.join(instanceDir(instanceId), 'mods');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((f) => f.isFile() && /\.jar(\.disabled|\.timor-off)?$/i.test(f.name))
    .map((f) => {
      const file = path.join(dir, f.name);
      return { fileName: f.name, size: fs.statSync(file).size, legacyLan: isLegacyLanJar(file) };
    })
    .filter((f) => !/\.timor-off$/i.test(f.fileName) || f.legacyLan)
    .sort((a, b) => a.fileName.localeCompare(b.fileName));
}

export function removeMod(instanceId: string, fileName: string): void {
  const dir = path.join(instanceDir(instanceId), 'mods');
  const safe = path.basename(fileName);
  fs.rmSync(path.join(dir, safe), { force: true });
}

export function toggleMod(instanceId: string, fileName: string): void {
  const file = safeChild(path.join(instanceDir(instanceId), 'mods'), fileName);
  const retired = /\.timor-off$/i.test(file) && isLegacyLanJar(file);
  const next = retired ? file.replace(/\.timor-off$/i, '') : /\.disabled$/i.test(file) ? file.replace(/\.disabled$/i, '') : `${file}.disabled`;
  if (fs.existsSync(next)) throw new Error('Файл с таким именем уже есть в папке mods.');
  fs.renameSync(file, next);
}

interface PendingUpdate extends ModUpdate {
  url: string;
  sha1: string;
  size: number;
}

/** Ищет обновления по SHA1 файлов. Моды не из Modrinth пропускаются. */
async function findUpdates(instanceId: string): Promise<PendingUpdate[]> {
  const inst = getInstance(instanceId);
  if (inst.loader === 'vanilla') return [];
  const dir = path.join(instanceDir(instanceId), 'mods');
  const byHash = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (const m of listMods(instanceId)) {
    if (/\.disabled$/i.test(m.fileName)) continue;
    const sha = await sha1File(path.join(dir, m.fileName));
    if (byHash.has(sha)) ambiguous.add(sha);
    byHash.set(sha, m.fileName);
  }
  if (byHash.size === 0) return [];
  const latest = await postJson<Record<string, MrVersion>>(`${API}/version_files/update`, {
    hashes: [...byHash.keys()],
    algorithm: 'sha1',
    loaders: inst.loader === 'quilt' ? ['quilt', 'fabric'] : [inst.loader],
    game_versions: [inst.mcVersion],
  });
  const out: PendingUpdate[] = [];
  for (const [hash, v] of Object.entries(latest)) {
    const fileName = byHash.get(hash);
    const file = v.files.find((f) => f.primary) ?? v.files[0];
    if (!fileName || ambiguous.has(hash) || !file || v.files.some((f) => f.hashes.sha1 === hash)) continue;
    if (!v.game_versions?.includes(inst.mcVersion) || !v.loaders?.some(l => l === inst.loader || inst.loader === 'quilt' && l === 'fabric')) continue;
    if (!file.hashes.sha1 || !/^[a-f0-9]{40}$/i.test(file.hashes.sha1) || !/^[a-f0-9]{40}$/i.test(hash) || !/\.jar$/i.test(file.filename) || path.basename(file.filename)!==file.filename || /[<>:"/\\|?*]/.test(file.filename) || [...file.filename].some(c => c.charCodeAt(0) < 32)) continue;
    const url = new URL(file.url);
    if (url.protocol !== 'https:' || url.hostname !== 'cdn.modrinth.com') continue;
    out.push({
      fileName,
      newFileName: path.basename(file.filename),
      version: v.version_number,
      oldSha1: hash,
      newSha1: file.hashes.sha1,
      url: file.url,
      sha1: file.hashes.sha1,
      size: file.size,
    });
  }
  return out;
}

export async function checkUpdates(instanceId: string): Promise<ModUpdate[]> {
  return (await findUpdates(instanceId)).map(({ fileName, newFileName, version, oldSha1, newSha1 }) => ({
    fileName, newFileName, version, oldSha1, newSha1,
  }));
}

export async function updateMods(instanceId: string, selected: ModUpdate[], onStep: (m: string) => void): Promise<number> {
  const dir = path.join(instanceDir(instanceId), 'mods');
  const before = getInstance(instanceId);
  const scope = JSON.stringify([before.mcVersion, before.loader, before.loaderVersion]);
  const list = selectUpdatePlan(await findUpdates(instanceId), selected);
  const checkScope = () => {
    const current = getInstance(instanceId);
    if (JSON.stringify([current.mcVersion, current.loader, current.loaderVersion]) !== scope) throw new Error('Версия сборки изменилась. Проверьте обновления заново.');
  };
  checkScope();
  // Never replace an unrelated existing mod (including another selected source).
  for (const u of list) {
    if (u.newFileName !== u.fileName && fs.existsSync(path.join(dir, u.newFileName))) throw new Error('Файл назначения уже существует: ' + u.newFileName);
  }
  // Download and verify everything before modifying the original mods.
  const staging = fs.mkdtempSync(path.join(path.dirname(dir), '.timor-mod-update-'));
  try {
    for (const [i, u] of list.entries()) {
      onStep(`Обновление ${u.fileName}…`);
      await downloadFile(u.url, path.join(staging, String(i)), { sha1: u.sha1, size: u.size });
    }
    checkScope();
    // Reject a changed source before committing anything.
    for (const u of list) {
      const current = path.join(dir, u.fileName);
      if (!fs.existsSync(current) || await sha1File(current) !== u.oldSha1 || (u.newFileName !== u.fileName && fs.existsSync(path.join(dir, u.newFileName)))) {
        throw new Error('Файлы сборки изменились. Проверьте обновления заново.');
      }
    }
    checkScope();
    for (const [i, u] of list.entries()) {
      const old = path.join(dir, u.fileName), dest = path.join(dir, u.newFileName), tmp = path.join(staging, String(i));
      if (dest === old) fs.renameSync(tmp, old);
      else {
        fs.copyFileSync(tmp, dest, fs.constants.COPYFILE_EXCL);
        fs.rmSync(old);
      }
    }
    return list.length;
  } finally { fs.rmSync(staging, { recursive: true, force: true }); }
}

/** Скачивает последнюю версию модпака и создаёт из неё инстанс. */
export async function installModpack(
  projectId: string,
  makeReport: (inst: Instance) => Report,
): Promise<Instance> {
  const versions = await fetchJson<MrVersion[]>(
    `${API}/project/${encodeURIComponent(projectId)}/version`,
  );
  const files = versions[0]?.files ?? [];
  const file = files.find((f) => f.primary) ?? files[0];
  if (!file || !/\.mrpack$/i.test(file.filename)) {
    throw new Error('У этого модпака нет файла .mrpack.');
  }
  const tmp = path.join(runtimeDir, 'modpacks', path.basename(file.filename));
  await downloadFile(file.url, tmp, { sha1: file.hashes.sha1, size: file.size });
  try {
    return await importMrpack(tmp, null, makeReport);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
