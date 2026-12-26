/** Reviewed single-world import only. Never fetch dependencies or activate the
 * dormant full-modpack installer. No instance writes before final approval. */
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import type { Loader } from '../shared/types';
import path from 'node:path';
import zlib from 'node:zlib';
import AdmZip from 'adm-zip';
import { parseNbt } from './nbt';
import {validateWorldZipLayout} from './worldZipLayout';
import {captureWorldGame,WorldSaveWriter,type WorldGameLease} from './worldSaveWriter';
import {decodeTinyTerrainRegionDraft,TERRAIN_REGION_LIMIT,type TerrainHeightPreviewDraft} from './worldTerrainDraft';

const MiB = 1024 * 1024;
const MAX_ARCHIVE = 384 * MiB;
const MAX_EXPANDED = 2 * 1024 * MiB;
const MAX_FILE = 64 * MiB;
const MAX_ENTRIES = 20_000;
const LEVEL_LIMIT = 4 * MiB;
const WINDOWS_RESERVED = /^(con|prn|aux|nul|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³])$/i;
const reservedWindows=(name:string):boolean=>WINDOWS_RESERVED.test(name.split('.')[0].trimEnd());
const DATA_FILES = /\.(dat|dat_old|mca|mcc|mcr|json|txt|png|nbt|mcmeta|mcfunction|properties|toml)$/i;
const PACK_FILES = /\.(json|txt|png|jpg|jpeg|ogg|wav|nbt|mcmeta|mcfunction|properties|ttf|otf|fsh|vsh|glsl|lang)$/i;
function invalid(message: string): never { throw new Error(message); }
const control=(c:string):boolean=>{const code=c.charCodeAt(0);return code<32||code>=127&&code<=159||code>=0x202a&&code<=0x202e||code>=0x2066&&code<=0x2069;};
const display=(s:string,max=180):string=>Array.from(s,c=>control(c)?' ':c).join('').trim().slice(0,max)||'Minecraft world';
const yieldTurn=():Promise<void>=>new Promise(resolve=>setImmediate(resolve));

function safeParts(name: string, directory: boolean): string[] {
  const clean = directory ? name.replace(/\/$/, '') : name;
  const parts = clean.split('/');
  if (!clean || clean.length > 500 || parts.length > 20 || parts.some(p =>
    !p || p === '.' || p === '..' || p.length > 100 ||
    /[\\<>:"|?*\ufffd]/.test(p) || Array.from(p).some(control) || /^ |[. ]$/.test(p) || reservedWindows(p))) {
    invalid('Небезопасный путь в архиве карты.');
  }
  return parts;
}
function safeEntries(bytes:Buffer,maxExpanded:number): Array<{parts:string[];entry:AdmZip.IZipEntry}> {
  const layout=validateWorldZipLayout(bytes,maxExpanded,MAX_FILE,MAX_ENTRIES);
  const knownLayout=new Map(layout.map(r=>[r.name,r]));
  if(knownLayout.size!==layout.length)invalid('В архиве есть повторяющиеся или конфликтующие пути.');
  const zip=new AdmZip(bytes),records=zip.getEntries();
  if(records.length!==layout.length)invalid('ZIP не соответствует проверенному каталогу записей.');
  const known = new Map<string,{spelling:string;directory:boolean;explicit:boolean}>();
  return records.map(entry => {
    const checked=knownLayout.get(entry.entryName);
    if(!checked||checked.size!==entry.header.size||checked.compressedSize!==entry.header.compressedSize||checked.method!==entry.header.method||
      checked.crc!==(entry.header.crc>>>0)||checked.attrs!==(entry.attr>>>0))invalid('ZIP не соответствует проверенному каталогу записей.');
    const parts = safeParts(entry.entryName,entry.isDirectory);
    for (let i=1;i<=parts.length;i++) {
      const spelling = parts.slice(0,i).join('/');
      const key = spelling.normalize('NFC').toLocaleLowerCase('en-US');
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
  // adm-zip 0.6.1 caps decompression to declared size; verify actual CRC
  // independently after matching both ZIP headers/descriptor and ranges.
  const data = entry.getData();
  if (data.length !== entry.header.size || zlib.crc32(data)!==(entry.header.crc>>>0)) invalid('Размер или CRC файла в архиве карты не совпадает с заголовком.');
  return data;
}
function readLevel(level:Buffer):{name:string;dataVersion:number|null;worldVersion?:string} {
  if (!level.length || level.length > LEVEL_LIMIT) invalid('Повреждённый level.dat.');
  try {
    const raw = level[0]===0x1f && level[1]===0x8b ? zlib.gunzipSync(level,{maxOutputLength:LEVEL_LIMIT}) : level;
    if (raw[0] !== 10) invalid('Некорректный вид level.dat.');
    const data=parseNbt(raw,true).get('Data');
    if (data?.type!==10) invalid('Не найдено описание мира Java Edition.');
    const name=data.value.get('LevelName'), version=data.value.get('DataVersion');
    if(name?.type!==8 || !name.value.trim()) invalid('В level.dat нет названия мира.');
    const worldVersion=data.value.get('Version');
    const versionName=worldVersion?.type===10?worldVersion.value.get('Name'):undefined;
    return {name:display(name.value),dataVersion:version?.type===3?version.value:null,worldVersion:versionName?.type===8?versionName.value:undefined};
  } catch {return invalid('level.dat повреждён или это не мир Minecraft Java Edition.');}
}
function metadata(parts:string[]):boolean {
  const name=parts[parts.length-1];
  return parts[0]==='__MACOSX'||name==='.DS_Store'||name==='Thumbs.db';
}
function packArchive(data:Buffer,remaining:number):number {
  if (data.length>64*MiB) invalid('Встроенный ресурспак или датапак слишком велик.');
  const records=safeEntries(data,Math.min(256*MiB,remaining));
  const meta=records.find(({parts,entry})=>!entry.isDirectory&&parts.join('/')==='pack.mcmeta');
  if(!meta||meta.entry.header.size>MiB)invalid('Встроенный архив не является ресурспаком или датапаком Minecraft.');
  const pack=JSON.parse(readEntry(meta.entry).toString('utf8')) as unknown;
  if(!pack||typeof pack!=='object'||!('pack' in pack)||!pack.pack||typeof pack.pack!=='object')invalid('Некорректный pack.mcmeta.');
  for(const {parts,entry} of records){
    if(entry.isDirectory)continue;
    // The entire embedded pack is copied as-is, so unsupported files cannot
    // be hidden inside a metadata directory. Harmless OS marker files only.
    if(!['.DS_Store','Thumbs.db'].includes(parts[parts.length-1])&&!PACK_FILES.test(parts[parts.length-1]))invalid('В ресурспаке или датапаке есть неподдерживаемый файл.');
    readEntry(entry);
  }
  return records.reduce((n,r)=>n+r.entry.header.size,0);
}
function safeName(name:string):string {
  const clean=Array.from(name,c=>control(c)?'_':c).join('').normalize('NFC').replace(/[\\/:*?"<>|\ufffd]/g,'_').trim().replace(/[. ]+$/,'').slice(0,68).replace(/[. ]+$/,'');
  return !clean||clean==='.'||clean==='..'||reservedWindows(clean)?'Minecraft world':clean;
}
export interface ImportedWorld {dirName:string;name:string;dataVersion:number|null;files:number;}
/** Inventory only: recognized relative region filenames, not decoded chunks,
 * terrain size, actual generated dimensions or map geometry. */
export interface WorldRegionSummary {
 readonly overworldFiles:number;readonly netherFiles:number;readonly endFiles:number;
 readonly customFolders:number;readonly customFiles:number;
}
export interface WorldInstallReview {
 readonly source:'zip'|'mrpack';readonly name:string;readonly folderBase:string;
 readonly worldVersion:string|null;readonly dataVersion:number|null;readonly files:number;readonly unpackedBytes:number;
 readonly requiredDependencies:number;readonly datapacks:boolean;readonly regions:WorldRegionSummary;
}
/** Native IPC owns these callbacks. Review is required even for local ZIPs. */
export interface WorldInstallApproval {
 readonly assertCurrent:()=>void|Promise<void>;
 readonly confirm:(review:Readonly<WorldInstallReview>)=>Promise<boolean>;
}
export interface MapArchiveProof{readonly size:number;readonly sha1:string;readonly sha512:string;}
const sameFile=(a:fs.BigIntStats,b:fs.BigIntStats):boolean=>a.dev===b.dev&&a.ino===b.ino&&a.ino!==0n&&a.birthtimeNs===b.birthtimeNs&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs&&b.isFile()&&!b.isSymbolicLink();
/** Snapshot the exact archive while its regular-file identity is held. The
 * subsequent review and write consume only this in-memory snapshot, not a
 * filename that can change while the native confirmation dialog is open. */
function snapshotArchive(archive:string,extension:'zip'|'mrpack',proof?:MapArchiveProof):Buffer{
 if(!archive.toLowerCase().endsWith('.'+extension))invalid('Выберите '+(extension==='zip'?'ZIP-архив мира Minecraft Java Edition.':'официальный файл .mrpack.'));
 const before=fs.lstatSync(archive,{bigint:true});
 if(!before.isFile()||before.isSymbolicLink()||before.ino===0n||before.size<1n||before.size>BigInt(MAX_ARCHIVE))invalid('Архив должен быть обычным файлом размером не более 384 МБ.');
 if(proof&&before.size!==BigInt(proof.size))invalid('Размер скачанного архива карты изменился.');
 const fd=fs.openSync(archive,'r');
 try{
  const open=fs.fstatSync(fd,{bigint:true});
  if(!sameFile(before,open))invalid('Архив карты изменился.');
  const bytes=Buffer.alloc(Number(before.size));let read=0;
  while(read<bytes.length){
   const count=fs.readSync(fd,bytes,read,Math.min(MiB,bytes.length-read),read);
   if(!count)invalid('Файл архива оборван.');read+=count;
  }
  if(!sameFile(before,fs.fstatSync(fd,{bigint:true}))||!sameFile(before,fs.lstatSync(archive,{bigint:true})))invalid('Архив карты изменился.');
  if(proof&&(createHash('sha1').update(bytes).digest('hex')!==proof.sha1||createHash('sha512').update(bytes).digest('hex')!==proof.sha512))invalid('Контрольные суммы скачанного архива карты изменились.');
  return bytes;
 }finally{fs.closeSync(fd);}
}
type WorldEntry=ReturnType<typeof safeEntries>[number];
type Content={rel:string[];entry:AdmZip.IZipEntry;nestedPack:boolean};
type WorldPlan={readonly info:ReturnType<typeof readLevel>;readonly folderBase:string;readonly content:readonly Content[];readonly bytes:number;readonly datapacks:boolean;readonly regions:WorldRegionSummary;};
function summarizeRegions(content:readonly Content[]):WorldRegionSummary{
 let overworldFiles=0,netherFiles=0,endFiles=0,customFiles=0;
 const customFolders=new Set<string>();
 for(const {rel} of content){
  // Count only canonical direct region filenames in known root/dimension paths.
  // Entity/POI files, external chunk payloads and embedded packs do not count.
  if(rel.at(-2)!=='region'||!/^r\.-?(?:0|[1-9]\d{0,9})\.-?(?:0|[1-9]\d{0,9})\.(?:mca|mcr)$/.test(rel.at(-1)??''))continue;
  if(rel.length===2)overworldFiles++;
  else if(rel.length===3&&rel[0]==='DIM-1')netherFiles++;
  else if(rel.length===3&&rel[0]==='DIM1')endFiles++;
  else if(rel.length>=5&&rel[0]==='dimensions'&&rel.slice(1,-2).every(p=>/^[a-z0-9._-]+$/.test(p))){
   customFiles++;customFolders.add(rel.slice(0,-2).join('/'));
  }
 }
 return Object.freeze({overworldFiles,netherFiles,endFiles,customFolders:customFolders.size,customFiles});
}
/** Fixed labels and counts only: no seed, coordinates or custom folder names. */
export function formatWorldRegionSummary(r:WorldRegionSummary):string{
 if(!r.overworldFiles&&!r.netherFiles&&!r.endFiles&&!r.customFiles)return 'Файлы регионов по стандартным путям не обнаружены. Содержимое чанков не проверялось.';
 return `Файлы регионов по именам: обычный мир — ${r.overworldFiles}, Нижний мир — ${r.netherFiles}, Край — ${r.endFiles}.\nНестандартные папки измерений: ${r.customFolders}; файлов регионов в них: ${r.customFiles}. Содержимое чанков не проверялось.`;
}
async function prepareWorldEntries(records:WorldEntry[],level:WorldEntry,expectedVersion?:string):Promise<WorldPlan>{
 const prefix=level.parts.slice(0,-1);
 const rel=(parts:string[]):string[]|null=>prefix.every((p,i)=>parts[i]===p)&&parts.length>prefix.length?parts.slice(prefix.length):null;
 if(level.entry.header.size>LEVEL_LIMIT)invalid('level.dat слишком велик.');
 const info=readLevel(readEntry(level.entry));
 if(expectedVersion&&(info.dataVersion===null||info.dataVersion<1||info.worldVersion!==expectedVersion))invalid('Версия level.dat не совпадает с выбранным Minecraft.');
 const content=records.flatMap(({parts,entry})=>{
  if(entry.isDirectory||metadata(parts))return [];
  const tail=rel(parts);
  if(!tail){
   if(parts.length<=prefix.length&&/^(readme|license|credits)(\.(txt|md))?$/i.test(parts[parts.length-1]))return [];
   invalid('Архив содержит файлы вне папки мира.');
  }
  if(tail.length===1&&tail[0]==='session.lock')return [];
  const name=tail.join('/'),nestedPack=name==='resources.zip'||tail.length===2&&tail[0]==='datapacks'&&/\.zip$/i.test(tail[1]);
  if(!nestedPack&&!DATA_FILES.test(tail[tail.length-1])&&!(tail[0]==='datapacks'&&PACK_FILES.test(tail[tail.length-1])))invalid('Архив содержит неподдерживаемые файлы. Нужен обычный мир Java Edition без программ и модов.');
  return [{rel:tail,entry,nestedPack}];
 });
 if(content.filter(r=>r.nestedPack).length>20)invalid('Слишком много встроенных архивов.');
 let nestedExpanded=0,bytes=0;
 // Validate actual content (including nested pack contents) before approval;
 // do not hold expanded entries in memory or write anything to the instance.
 let index=0;
 for(const {entry,nestedPack} of content){
  const data=readEntry(entry);bytes+=data.length;
  if(nestedPack){nestedExpanded+=packArchive(data,512*MiB-nestedExpanded);if(nestedExpanded>512*MiB)invalid('Слишком большой объём встроенных архивов.');}
  if(++index%32===0)await yieldTurn();
 }
 return Object.freeze({info,folderBase:safeName(info.name),content:Object.freeze(content),bytes,datapacks:content.some(r=>r.rel[0].toLowerCase()==='datapacks'||r.rel.at(-1)?.toLowerCase().endsWith('.mcfunction')),regions:summarizeRegions(content)});
}
/** Dormant fixture composition only; never called by production IPC/import.
 * Reuse the complete existing path/layout/CRC validator on one bounded,
 * privately held ZIP snapshot. No file paths or world writes are accepted. */
export async function previewTinyWorldTerrainDraft(input:Buffer):Promise<TerrainHeightPreviewDraft|null>{
 const cap=2*MiB;
 try{
  if(!Buffer.isBuffer(input)||input.length<1||input.length>cap)return null;
  const snapshot=Buffer.from(input),records=safeEntries(snapshot,cap);
  if(records.length>16)return null;
  const files=records.filter(r=>!r.entry.isDirectory);
  const level=files.find(r=>r.parts.at(-1)==='level.dat');
  if(files.length!==2||!level||level.entry.header.size>128*1024)return null;
  const region=files.find(r=>r!==level)!;const prefix=level.parts.slice(0,-1);
  if(region.parts.length!==prefix.length+2||!prefix.every((p,i)=>region.parts[i]===p)||region.parts[prefix.length]!=='region'||region.entry.header.size>TERRAIN_REGION_LIMIT)return null;
  // No extra files, custom datapacks or dimensions in this intentionally tiny
  // preview input. Verify the default vanilla dimension metadata explicitly.
  const plan=await prepareWorldEntries(records,level,'1.20.1');
  if(plan.info.dataVersion!==3465||plan.content.length!==2||plan.datapacks)return null;
  const root=parseNbt(readEntry(level.entry),true),data=root.get('Data');
  if(data?.type!==10)return null;
  const tags=data.value,pack=tags.get('DataPacks'),settings=tags.get('WorldGenSettings');
  if(pack?.type!==10||settings?.type!==10)return null;
  const enabled=pack.value.get('Enabled'),disabled=pack.value.get('Disabled');
  if(enabled?.type!==9||enabled.itemType!==8||enabled.value.length!==1||enabled.value[0].type!==8||enabled.value[0].value!=='vanilla'||disabled!==undefined&&(disabled.type!==9||disabled.value.length!==0))return null;
  const dims=settings.value.get('dimensions'),overworld=dims?.type===10?dims.value.get('minecraft:overworld'):undefined;
  if(overworld?.type!==10)return null;
  const type=overworld.value.get('type'),gen=overworld.value.get('generator');
  if(type?.type!==8||type.value!=='minecraft:overworld'||gen?.type!==10)return null;
  const genType=gen.value.get('type'),genSettings=gen.value.get('settings');
  if(genType?.type!==8||genType.value!=='minecraft:noise'||genSettings?.type!==8||genSettings.value!=='minecraft:overworld')return null;
  return decodeTinyTerrainRegionDraft(readEntry(region.entry),region.parts.at(-1)!);
 }catch{return null;}
}
async function approveAndPublish(game:WorldGameLease,plan:WorldPlan,approval:WorldInstallApproval,source:'zip'|'mrpack',requirements:readonly RequiredDependency[]=[]):Promise<ImportedWorld|null>{
 const verify=async(disk=true)=>{await approval.assertCurrent();if(disk)game.checkBeforePublish(plan.bytes);await checkRequiredDependencies(game,requirements);await approval.assertCurrent();game.assertCurrent();};
 await verify();
 const review=Object.freeze({source,name:plan.info.name,folderBase:plan.folderBase,worldVersion:plan.info.worldVersion?display(plan.info.worldVersion,80):null,
  dataVersion:plan.info.dataVersion,files:plan.content.length,unpackedBytes:plan.bytes,requiredDependencies:requirements.length,datapacks:plan.datapacks,regions:plan.regions});
 if(await approval.confirm(review)!==true)return null;
 // The selected instance, its path and exact required files must still match
 // after the native dialog; no path/bytes come back from the renderer.
 await verify();
 const writer=new WorldSaveWriter(game,plan.folderBase);
 try{
  // Write to exclusively created objects only; publish level.dat last.
  const ordered=[...plan.content].sort((a,b)=>Number(a.rel.join('/')==='level.dat')-Number(b.rel.join('/')==='level.dat'));
  let index=0;
  for(const {rel:parts,entry} of ordered){
   if(parts.join('/')==='level.dat'){await verify(false);writer.verifyContents();}
   writer.write(parts,readEntry(entry));
   if(++index%32===0)await yieldTurn();
  }
  writer.finish();
  return {dirName:writer.dirName,name:plan.info.name,dataVersion:plan.info.dataVersion,files:plan.content.length};
 }catch(e){writer.abandon();throw e;}
}
export async function importWorldZip(gameDir:string,archive:string,approval:WorldInstallApproval):Promise<ImportedWorld|null> {
 const game=captureWorldGame(gameDir),snapshot=snapshotArchive(archive,'zip');
 const records=safeEntries(snapshot,MAX_EXPANDED);
 const levels=records.filter(({parts,entry})=>!entry.isDirectory&&!metadata(parts)&&parts[parts.length-1]==='level.dat');
 if(levels.length!==1)invalid('Архив должен содержать один мир Java Edition с файлом level.dat.');
 const plan=await prepareWorldEntries(records,levels[0]);
 return approveAndPublish(game,plan,approval,'zip');
}

const HASH1=/^[a-f0-9]{40}$/i,HASH512=/^[a-f0-9]{128}$/i;
const isRecord=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const loaderKey:Record<Exclude<Loader,'vanilla'>,string>={fabric:'fabric-loader',quilt:'quilt-loader',forge:'forge',neoforge:'neoforge'};
function worldDependencyPath(rel:string):string[]{
 const parts=safeParts(rel,false);
 if(parts.length!==2||!['mods','resourcepacks','shaderpacks'].includes(parts[0])||!(parts[0]==='mods'?/\.jar$/i:/\.zip$/i).test(parts[1]))
  invalid('В модпаке есть зависимость вне папок модов, ресурспаков и шейдеров. Установите полный модпак отдельно.');
 return parts;
}
interface RequiredDependency {readonly parts:readonly string[];readonly size:number;readonly sha1:string;readonly sha512:string;}
async function hashExisting(game:WorldGameLease,dep:RequiredDependency):Promise<boolean>{
 try{
  game.assertCurrent();
  const folder=path.join(game.dir,dep.parts[0]),file=path.join(folder,dep.parts[1]),d=fs.lstatSync(folder,{bigint:true}),stat=fs.lstatSync(file,{bigint:true});
  const normalize=(s:string)=>process.platform==='win32'?path.resolve(s).toLowerCase():path.resolve(s);
  if(!d.isDirectory()||d.isSymbolicLink()||normalize(fs.realpathSync.native(folder))!==normalize(folder)||
    !stat.isFile()||stat.isSymbolicLink()||stat.size!==BigInt(dep.size))return false;
  const fd=fs.openSync(file,'r');
  try{
   if(!sameFile(stat,fs.fstatSync(fd,{bigint:true})))return false;
   const h1=createHash('sha1'),h512=createHash('sha512'),buffer=Buffer.alloc(Math.min(dep.size,MiB));
   let read=0;
   while(read<dep.size){
    const count=fs.readSync(fd,buffer,0,Math.min(buffer.length,dep.size-read),read);
    if(!count)return false;const part=buffer.subarray(0,count);h1.update(part);h512.update(part);read+=count;
    if(read%(32*MiB)===0)await yieldTurn();
   }
   game.assertCurrent();
   return sameFile(stat,fs.fstatSync(fd,{bigint:true}))&&sameFile(stat,fs.lstatSync(file,{bigint:true}))&&
    h1.digest('hex')===dep.sha1&&h512.digest('hex')===dep.sha512;
  }finally{fs.closeSync(fd);}
 }catch{return false;}
}
async function checkRequiredDependencies(game:WorldGameLease,requirements:readonly RequiredDependency[]):Promise<void>{
 for(const dep of requirements)if(!await hashExisting(game,dep))invalid('Не все обязательные зависимости карты уже установлены точно. Установите полный модпак отдельно.');
}
/** Install only one world from a hash-verified official Modrinth pack, never
 * arbitrary overrides or dependencies. The archive proof is rechecked against
 * the held snapshot; this function is not a full-modpack installer. */
export async function importWorldMrpack(gameDir:string,archive:string,target:{mcVersion:string;loader:Loader;loaderVersion:string|null},proof:MapArchiveProof,approval:WorldInstallApproval):Promise<ImportedWorld|null>{
 const game=captureWorldGame(gameDir),snapshot=snapshotArchive(archive,'mrpack',proof);
 const records=safeEntries(snapshot,MAX_EXPANDED);
 const indexEntry=records.find(r=>!r.entry.isDirectory&&r.parts.join('/')==='modrinth.index.json');
 if(!indexEntry||indexEntry.entry.header.size>MiB)invalid('Отсутствует корректный modrinth.index.json.');
 const index:unknown=JSON.parse(readEntry(indexEntry.entry).toString('utf8'));
 if(!isRecord(index)||index.formatVersion!==1||index.game!=='minecraft'||!isRecord(index.dependencies)||!Array.isArray(index.files)||index.files.length>400)invalid('Некорректный индекс модпака.');
 const deps=index.dependencies,expected=target.loader==='vanilla'?null:loaderKey[target.loader];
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
  invalid('В модпаке есть дополнительные файлы вне мира. Установите полный модпак отдельно, без изменения вашей сборки.');
 }
 const seen=new Set<string>(),requirements:RequiredDependency[]=[];let totalRequiredBytes=0;
 for(const file of index.files){
  if(!isRecord(file)||typeof file.path!=='string')invalid('Некорректный путь зависимости модпака.');
  const parts=worldDependencyPath(file.path);
  const key=file.path.normalize('NFC').toLowerCase();if(seen.has(key))invalid('Повторяющиеся зависимости модпака.');seen.add(key);
  const environments=['required','optional','unsupported'];
  if(file.env!==undefined&&(!isRecord(file.env)||!environments.includes(String(file.env.client))||
    (file.env.server!==undefined&&!environments.includes(String(file.env.server)))))invalid('Некорректная среда зависимости модпака.');
  if(!isRecord(file.hashes)||typeof file.hashes.sha1!=='string'||!HASH1.test(file.hashes.sha1)||typeof file.hashes.sha512!=='string'||!HASH512.test(file.hashes.sha512)||
    typeof file.fileSize!=='number'||!Number.isSafeInteger(file.fileSize)||file.fileSize<1||file.fileSize>384*MiB)invalid('Нет точного размера и контрольных сумм зависимости модпака.');
  if(isRecord(file.env)&&['optional','unsupported'].includes(String(file.env.client)))continue;
  totalRequiredBytes+=file.fileSize;
  if(totalRequiredBytes>MAX_EXPANDED)invalid('Слишком большой объём обязательных зависимостей карты.');
  requirements.push(Object.freeze({parts:Object.freeze(parts),size:file.fileSize,sha1:file.hashes.sha1.toLowerCase(),sha512:file.hashes.sha512.toLowerCase()}));
 }
 const plan=await prepareWorldEntries(worldRecords,level,target.mcVersion);
 return approveAndPublish(game,plan,approval,'mrpack',requirements);
}
