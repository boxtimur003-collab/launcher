/** Import a locally selected Java Edition world ZIP. Never extract arbitrary paths or download executable files. */
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import type { Loader } from '../shared/types';
import path from 'node:path';
import zlib from 'node:zlib';
import AdmZip from 'adm-zip';
import { parseNbt } from './nbt';

const MiB = 1024 * 1024;
const MAX_ARCHIVE = 384 * MiB;
const MAX_EXPANDED = 2 * 1024 * MiB;
const MAX_FILE = 64 * MiB;
const MAX_ENTRIES = 20_000;
const LEVEL_LIMIT = 4 * MiB;
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i;
const DATA_FILES = /\.(dat|dat_old|mca|mcc|mcr|json|txt|png|nbt|mcmeta|mcfunction|properties|toml)$/i;
const PACK_FILES = /\.(json|txt|png|jpg|jpeg|ogg|wav|nbt|mcmeta|mcfunction|properties|ttf|otf|fsh|vsh|glsl|lang)$/i;
function invalid(message: string): never { throw new Error(message); }

function safeParts(name: string, directory: boolean): string[] {
  const clean = directory ? name.replace(/\/$/, '') : name;
  const parts = clean.split('/');
  if (!clean || clean.length > 500 || parts.length > 20 || parts.some(p =>
    !p || p === '.' || p === '..' || p.length > 100 ||
    /[\\<>:"|?*\ufffd]/.test(p) || Array.from(p).some(c => c.charCodeAt(0) < 32) || /[. ]$/.test(p) || WINDOWS_RESERVED.test(p))) {
    invalid('Небезопасный путь в архиве карты.');
  }
  return parts;
}
function safeEntries(zip: AdmZip, maxExpanded: number): Array<{parts:string[];entry:AdmZip.IZipEntry}> {
  const records = zip.getEntries();
  if (!records.length || records.length > MAX_ENTRIES) invalid('Архив пуст или содержит слишком много файлов.');
  const known = new Map<string,{spelling:string;directory:boolean;explicit:boolean}>();
  let total = 0;
  return records.map(entry => {
    const parts = safeParts(entry.entryName,entry.isDirectory);
    const mode = (entry.attr >>> 16) & 0xf000;
    if (mode && mode !== (entry.isDirectory ? 0x4000 : 0x8000)) invalid('Символьные ссылки и специальные файлы не поддерживаются.');
    if (entry.header.encrypted || ![0,8].includes(entry.header.method)) invalid('Архив содержит защищённый или неподдерживаемый файл.');
    const size = entry.header.size;
    if (!Number.isSafeInteger(size) || size < 0 || size > MAX_FILE || (entry.isDirectory && size !== 0)) invalid('Слишком большой или повреждённый файл в архиве карты.');
    total += size;
    if (total > maxExpanded) invalid('Карта слишком велика в распакованном виде.');
    for (let i=1;i<=parts.length;i++) {
      const spelling = parts.slice(0,i).join('/').normalize('NFC');
      const key = spelling.toLocaleLowerCase('en-US');
      const explicit = i === parts.length;
      const directory = !explicit || entry.isDirectory;
      const previous = known.get(key);
      if (previous && (previous.spelling !== spelling || previous.directory !== directory || (previous.explicit && explicit))) invalid('В архиве есть повторяющиеся или конфликтующие пути.');
      if (!previous || explicit) known.set(key,{spelling,directory,explicit});
    }
    return {parts,entry};
  });
}
function readEntry(entry:AdmZip.IZipEntry):Buffer {
  // adm-zip 0.6.1 validates CRC and caps decompression to declared size.
  const data = entry.getData();
  if (data.length !== entry.header.size) invalid('Размер файла в архиве карты не совпадает с заголовком.');
  return data;
}
function readLevel(level:Buffer):{name:string;dataVersion:number|null;worldVersion?:string} {
  if (!level.length || level.length > LEVEL_LIMIT) invalid('Повреждённый level.dat.');
  try {
    const raw = level[0]===0x1f && level[1]===0x8b ? zlib.gunzipSync(level,{maxOutputLength:LEVEL_LIMIT}) : level;
    if (raw[0] !== 10) invalid('Некорректный вид level.dat.');
    const data=parseNbt(raw).get('Data');
    if (data?.type!==10) invalid('Не найдено описание мира Java Edition.');
    const name=data.value.get('LevelName'), version=data.value.get('DataVersion');
    if(name?.type!==8 || !name.value.trim()) invalid('В level.dat нет названия мира.');
    const worldVersion=data.value.get('Version');
    const versionName=worldVersion?.type===10?worldVersion.value.get('Name'):undefined;
    return {name:name.value,dataVersion:version?.type===3?version.value:null,worldVersion:versionName?.type===8?versionName.value:undefined};
  } catch {return invalid('level.dat повреждён или это не мир Minecraft Java Edition.');}
}
function metadata(parts:string[]):boolean {
  const name=parts[parts.length-1];
  return parts[0]==='__MACOSX'||name==='.DS_Store'||name==='Thumbs.db';
}
function packArchive(data:Buffer):number {
  if (data.length>64*MiB) invalid('Встроенный ресурспак или датапак слишком велик.');
  const records=safeEntries(new AdmZip(data),256*MiB);
  const meta=records.find(({parts,entry})=>!entry.isDirectory&&parts.join('/')==='pack.mcmeta');
  if(!meta||meta.entry.header.size>MiB)invalid('Встроенный архив не является ресурспаком или датапаком Minecraft.');
  const pack=JSON.parse(readEntry(meta.entry).toString('utf8')) as unknown;
  if(!pack||typeof pack!=='object'||!('pack' in pack)||!pack.pack||typeof pack.pack!=='object')invalid('Некорректный pack.mcmeta.');
  for(const {parts,entry} of records){
    if(entry.isDirectory||metadata(parts))continue;
    if(!PACK_FILES.test(parts[parts.length-1]))invalid('В ресурспаке или датапаке есть неподдерживаемый файл.');
    readEntry(entry);
  }
  return records.reduce((n,r)=>n+r.entry.header.size,0);
}
function safeName(name:string):string {
  const clean=Array.from(name,c=>c.charCodeAt(0)<32?'_':c).join('').replace(/[\\/:*?"<>|\ufffd]/g,'_').trim().replace(/[. ]+$/,'').slice(0,68).replace(/[. ]+$/,'');
  return !clean||clean==='.'||clean==='..'||WINDOWS_RESERVED.test(clean)?'Minecraft world':clean;
}
function reserveWorld(saves:string,title:string):string {
  const existing=new Set(fs.readdirSync(saves).map(n=>n.normalize('NFC').toLocaleLowerCase('en-US')));
  const base=safeName(title);
  for(let n=1;n<=10_000;n++){
    const name=n===1?base:`${base} (${n})`;
    if(existing.has(name.normalize('NFC').toLocaleLowerCase('en-US')))continue;
    const dest=path.join(saves,name);
    try{fs.mkdirSync(dest);return dest;}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;}
  }
  return invalid('Не удалось создать отдельную папку для мира.');
}
export interface ImportedWorld {dirName:string;name:string;dataVersion:number|null;files:number;}
export async function importWorldZip(gameDir:string,archive:string):Promise<ImportedWorld> {
  if(!/\.zip$/i.test(archive))invalid('Выберите ZIP-архив мира Minecraft Java Edition.');
  const stat=fs.lstatSync(archive);
  if(!stat.isFile()||!stat.size||stat.size>MAX_ARCHIVE)invalid('ZIP должен быть обычным файлом размером не более 384 МБ.');
  const game=fs.lstatSync(gameDir);
  if(!game.isDirectory()||game.isSymbolicLink())invalid('Папка инстанса недоступна.');
  let zip:AdmZip;
  try{zip=new AdmZip(archive);}catch{return invalid('Не удалось прочитать ZIP-архив мира.');}
  const records=safeEntries(zip,MAX_EXPANDED);
  const levels=records.filter(({parts,entry})=>!entry.isDirectory&&!metadata(parts)&&parts[parts.length-1]==='level.dat');
  if(levels.length!==1)invalid('Архив должен содержать один мир Java Edition с файлом level.dat.');
  const level=levels[0];
  return importWorldEntries(gameDir,records,level);
}
type WorldEntry=ReturnType<typeof safeEntries>[number];
async function importWorldEntries(gameDir:string,records:WorldEntry[],level:WorldEntry,expectedVersion?:string):Promise<ImportedWorld>{
  const prefix=level.parts.slice(0,-1);
  const rel=(parts:string[]):string[]|null=>prefix.every((p,i)=>parts[i]===p)&&parts.length>prefix.length?parts.slice(prefix.length):null;
  if(level.entry.header.size>LEVEL_LIMIT)invalid('level.dat слишком велик.');
  const info=readLevel(readEntry(level.entry));
  if(expectedVersion&&(info.dataVersion===null||info.dataVersion<1||info.worldVersion&&info.worldVersion!==expectedVersion))invalid('Версия level.dat не совпадает с выбранным Minecraft.');

  const content=records.flatMap(({parts,entry})=>{
    if(entry.isDirectory||metadata(parts))return [];
    const tail=rel(parts);
    if(!tail){
      if(parts.length<=prefix.length&&/^(readme|license|credits)(\.(txt|md))?$/i.test(parts[parts.length-1]))return [];
      invalid('Архив содержит файлы вне папки мира.');
    }
    if(tail.length===1&&tail[0]==='session.lock')return [];
    const name=tail.join('/');
    const nestedPack=name==='resources.zip'||(tail.length===2&&tail[0]==='datapacks'&&/\.zip$/i.test(tail[1]));
    if(!nestedPack&&!DATA_FILES.test(tail[tail.length-1])&&!(tail[0]==='datapacks'&&PACK_FILES.test(tail[tail.length-1])))invalid('Архив содержит неподдерживаемые файлы. Нужен обычный мир Java Edition без программ и модов.');
    return [{rel:tail,entry,nestedPack}];
  });
  if(content.filter(r=>r.nestedPack).length>20)invalid('Слишком много встроенных архивов.');
  const saves=path.join(gameDir,'saves');
  if(fs.existsSync(saves)){
    const saveStat=fs.lstatSync(saves);
    if(!saveStat.isDirectory()||saveStat.isSymbolicLink())invalid('Папка saves является ссылкой или недоступна.');
  }else fs.mkdirSync(saves);
  const destination=reserveWorld(saves,info.name);
  try{
    let nestedExpanded=0;
    // Publish level.dat last so no half-imported save is visible in the list.
    const ordered=[...content].sort((a,b)=>Number(a.rel.join('/')==='level.dat')-Number(b.rel.join('/')==='level.dat'));
    for(const {rel:parts,entry,nestedPack} of ordered){
      const buffer=readEntry(entry);
      if(nestedPack){nestedExpanded+=packArchive(buffer);if(nestedExpanded>512*MiB)invalid('Слишком большой объём встроенных архивов.');}
      const file=path.join(destination,...parts);
      await fs.promises.mkdir(path.dirname(file),{recursive:true});
      await fs.promises.writeFile(file,buffer,{flag:'wx'});
    }
    return {dirName:path.basename(destination),name:info.name,dataVersion:info.dataVersion,files:content.length};
  }catch(e){await fs.promises.rm(destination,{recursive:true,force:true});throw e;}
}

const HASH1=/^[a-f0-9]{40}$/i,HASH512=/^[a-f0-9]{128}$/i;
const isRecord=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const loaderKey:Record<Exclude<Loader,'vanilla'>,string>={fabric:'fabric-loader',quilt:'quilt-loader',forge:'forge',neoforge:'neoforge'};
async function hashExisting(gameDir:string,rel:string,expected:{size:number;sha1:string;sha512:string}):Promise<boolean>{
  const parts=safeParts(rel,false);
  if(parts.length!==2||!['mods','resourcepacks','shaderpacks'].includes(parts[0])||!(parts[0]==='mods'?/\.jar$/i:/\.zip$/i).test(parts[1]))return false;
  try{
    const folder=path.join(gameDir,parts[0]),file=path.join(folder,parts[1]),d=fs.lstatSync(folder),stat=fs.lstatSync(file);
    if(!d.isDirectory()||d.isSymbolicLink()||!stat.isFile()||stat.isSymbolicLink()||stat.size!==expected.size)return false;
    const h1=createHash('sha1'),h512=createHash('sha512');
    for await(const chunk of fs.createReadStream(file)){h1.update(chunk);h512.update(chunk);}
    return h1.digest('hex')===expected.sha1.toLowerCase()&&h512.digest('hex')===expected.sha512.toLowerCase();
  }catch{return false;}
}
/** Install only one world from a hash-verified Modrinth pack, never arbitrary overrides.
 * The caller resolves the exact public artifact and verifies the entire download's SHA1/SHA512 first.
 */
export async function importWorldMrpack(gameDir:string,archive:string,target:{mcVersion:string;loader:Loader;loaderVersion:string|null}):Promise<ImportedWorld>{
  if(!/\.mrpack$/i.test(archive))invalid('Нужен официальный файл .mrpack.');
  const stat=fs.lstatSync(archive),game=fs.lstatSync(gameDir);
  if(!stat.isFile()||!stat.size||stat.size>MAX_ARCHIVE||!game.isDirectory()||game.isSymbolicLink())invalid('Архив или папка инстанса недоступны.');
  const records=safeEntries(new AdmZip(archive),MAX_EXPANDED);
  const indexEntry=records.find(r=>!r.entry.isDirectory&&r.parts.join('/')==='modrinth.index.json');
  if(!indexEntry||indexEntry.entry.header.size>MiB)invalid('Отсутствует корректный modrinth.index.json.');
  const index:unknown=JSON.parse(readEntry(indexEntry.entry).toString('utf8'));
  if(!isRecord(index)||index.formatVersion!==1||index.game!=='minecraft'||!isRecord(index.dependencies)||!Array.isArray(index.files)||index.files.length>400)invalid('Некорректный индекс модпака.');
  const deps=index.dependencies;
  const expected=target.loader==='vanilla'?null:loaderKey[target.loader];
  if(deps.minecraft!==target.mcVersion||Object.keys(deps).some(k=>k!=='minecraft'&&k!==expected)||
    (expected&&(!target.loaderVersion||deps[expected]!==target.loaderVersion)))invalid('Версия Minecraft или загрузчика модпака не совпадает. Откройте полную сборку отдельно.');
  const levels=records.filter(r=>!r.entry.isDirectory&&r.parts.length===4&&
    ['overrides','client-overrides'].includes(r.parts[0])&&r.parts[1]==='saves'&&r.parts[3]==='level.dat');
  if(levels.length!==1)invalid('В файле нет ровно одного встроенного мира Java Edition. Откройте модпак отдельно.');
  const level=levels[0],prefix=level.parts.slice(0,-1),matches=(parts:string[])=>prefix.every((p,i)=>parts[i]===p);
  const worldRecords:WorldEntry[]=[];
  // Entire archive paths and expanded size validated above. No copying any root-level modifications.
  for(const record of records){
    const {parts,entry}=record;
    if(matches(parts)){worldRecords.push(record);continue;}
    if(entry.isDirectory||metadata(parts)||record===indexEntry||parts.length===1&&/^(license|readme|credits)(\.(txt|md))?$/i.test(parts[0]))continue;
    // Even legitimate configs/embedded mods are excluded; they may be essential to the map.
    invalid('В модпаке есть дополнительные файлы вне мира. Установите полный модпак отдельно, без изменения вашей сборки.');
  }
  const seen=new Set<string>();
  for(const file of index.files){
    if(!isRecord(file)||typeof file.path!=='string')invalid('Некорректный путь зависимости модпака.');
    safeParts(file.path,false);
    const key=file.path.normalize('NFC').toLowerCase();if(seen.has(key))invalid('Повторяющиеся зависимости модпака.');seen.add(key);
    if(isRecord(file.env)&&['optional','unsupported'].includes(String(file.env.client)))continue;
    if(!isRecord(file.hashes)||typeof file.hashes.sha1!=='string'||!HASH1.test(file.hashes.sha1)||typeof file.hashes.sha512!=='string'||!HASH512.test(file.hashes.sha512)||
      typeof file.fileSize!=='number'||!Number.isSafeInteger(file.fileSize)||file.fileSize<1||file.fileSize>384*MiB||
      !await hashExisting(gameDir,file.path,{size:file.fileSize,sha1:file.hashes.sha1,sha512:file.hashes.sha512}))
      invalid('Не все обязательные зависимости карты уже установлены точно. Установите полный модпак отдельно.');
  }
  return importWorldEntries(gameDir,worldRecords,level,target.mcVersion);
}
