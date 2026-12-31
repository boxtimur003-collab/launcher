import type { CrashLine } from './crashDiagnosis';

/** Local, bounded extraction from explicit loader diagnostics, never commands or file operations. */
export type ModConflictKind='missing'|'version'|'duplicate'|'incompatible';
export interface ModReference { name:string; id?:string; version?:string }
export interface ModConflict {
  kind:ModConflictKind;
  mod:ModReference;
  dependency?:ModReference;
  required?:string;
  installed?:string;
  files?:string[];
  evidence:CrashLine[];
}
const ID=/^[a-z0-9][a-z0-9_.-]{0,80}$/i;
const VERSION=/^(?=.*[a-z0-9])[a-z0-9._+~:*,<>=^|()[\]!-]+(?:[ \t]+[a-z0-9._+~:*,<>=^|()[\]!-]+)*$/i;
function id(raw:string|undefined):string|undefined {
  const x=raw?.trim();return x&&ID.test(x)?x:undefined;
}
function version(raw:string|undefined):string|undefined {
  const x=raw?.trim().replace(/!$/,'');
  if(!x||x.length>120)return undefined;
  if(/^any version$/i.test(x))return 'Любая версия';
  if(/^[[(][a-z0-9._+~:<>=* \t,-]{0,110}[\])]$/i.test(x))return x;
  if(!VERSION.test(x))return undefined;
  return x.replace(/\bany version between\b/gi,'любая версия между').replace(/\bany version after\b/gi,'любая версия после').replace(/\bany version above\b/gi,'любая версия выше').replace(/\bany version below\b/gi,'любая версия ниже').replace(/\bat least version\b/gi,'не ниже версии').replace(/\(inclusive\)/gi,'(включительно)').replace(/\(exclusive\)/gi,'(не включая)').replace(/\band\b/gi,'и').replace(/\bor any newer version\b/gi,'или новее').replace(/\bor later\b/gi,'или новее').replace(/\bor newer\b/gi,'или новее').replace(/\bor above\b/gi,'или новее').replace(/\bor earlier\b/gi,'или старее').replace(/\bor below\b/gi,'или старее').replace(/\bor\b/gi,'или').replace(/\bversion\b/gi,'версия');
}
function actualVersion(raw:string|undefined):string|undefined {
  const x=raw?.trim().replace(/!$/,'');
  return x&&/^[a-z0-9][a-z0-9._+~:-]{0,119}$/i.test(x)?x:undefined;
}
function cleanName(raw:string):string|undefined {
  const x=raw.trim();
  return x&&x.length<=100&&!/[\\/@<>]/.test(x)&&!/^https?:/i.test(x)?x:undefined;
}
function quotedRef(name:string,rawId:string|undefined,rawVersion?:string):ModReference|undefined {
  const label=cleanName(name),modId=id(rawId);
  if(!label||rawId&&!modId)return undefined;
  const installed=actualVersion(rawVersion);
  return {name:label,...(modId?{id:modId}:{}),...(installed?{version:installed}:{})};
}
function bareRef(raw:string):ModReference|undefined {
  const label=id(raw);return label?{name:label,id:label}:undefined;
}
function quiltDependency(raw:string):ModReference|undefined {
  const pair=/^([a-z0-9_.-]{1,81}):([a-z0-9_.-]{1,81})$/i.exec(raw.trim());
  return pair?{name:pair[0],id:pair[2]}:dependency(raw);
}
function dependency(raw:string):ModReference|undefined {
  const x=raw.trim().replace(/^mod\s+/i,'');
  const q=/^['"]([^'"]{1,100})['"](?:\s*\(([a-z0-9_.-]{1,81})\))?$/i.exec(x);
  return q?quotedRef(q[1]!,q[2]):bareRef(x);
}
function depRequirement(raw:string):{dependency:ModReference;required:string}|undefined {
  const x=raw.replace(/^versions?\s+/i,'').trim();
  const match=/^(.{1,120}?)\s+of\s+(.{1,200})$/i.exec(x);
  if(!match)return undefined;
  const required=version(match[1]),reference=dependency(match[2]!);
  return reference&&required?{dependency:reference,required}:undefined;
}
function lineBody(text:string):string {
  // Captured prefixes are ordinary logger metadata. Don't interpret URLs or stack frames.
  return text.replace(/^(?:\s*\[[^\]\r\n]{1,100}\]\s*){1,5}:?\s*/,'').replace(/^\s*[-•]\s+/,'').trim();
}
function parseFabric(row:CrashLine):ModConflict|undefined {
  const m=/^Mod\s+['"]([^'"]{1,100})['"]\s*(?:\(([a-z0-9_.-]{1,81})\))?\s+([a-z0-9._+~:-]{1,120})\s+(requires|is incompatible with)\s+(.{1,380})$/i.exec(lineBody(row.text));
  if(!m)return undefined;
  const mod=quotedRef(m[1]!,m[2],m[3]);if(!mod)return undefined;
  const requires=m[4]!.toLowerCase()==='requires',body=m[5]!;
  // Fabric / Quilt formatted loader statements include an explicit factual suffix.
  const missing=/^(.{1,360}),\s*(?:which\s+(?:is|was)\s+(?:missing|not (?:installed|present))|but\s+(?:it\s+)?is\s+not\s+installed)[.!]*$/i.exec(body);
  const mismatch=/^(.{1,360}),\s*but\s+only\s+(?:the wrong version is present:\s*)?(.{1,120}?)(?:\s+is present)?[.!]*$/i.exec(body);
  const negative=/^(.{1,360}),\s*but\s+(?:a matching version is present|the matching version is present):\s*(.{1,120}?)[.!]*$/i.exec(body);
  const detail=requires?(missing??mismatch):negative;
  if(!detail)return undefined;
  const req=depRequirement(detail[1]!);
  if(!req)return undefined;
  if(requires&&missing)return {kind:'missing',mod,...req,evidence:[row]};
  const installed=actualVersion(detail[2]);if(!installed)return undefined;
  return {kind:requires?'version':'incompatible',mod,...req,installed,evidence:[row]};
}
function parseForgeTuple(row:CrashLine):ModConflict|undefined {
  const x=lineBody(row.text);
  const m=/^Mod ID:\s*['"]([a-z0-9_.-]{1,81})['"]\s*,\s*Requested by:\s*['"]([a-z0-9_.-]{1,81})['"]\s*,\s*Expected range:\s*['"]([^'"]{1,120})['"]\s*,\s*Actual version:\s*['"]([^'"]{1,120})['"]\s*[.!]?$/i.exec(x);
  if(!m)return undefined;
  const mod=bareRef(m[2]!),dep=bareRef(m[1]!),required=version(m[3]);
  if(!mod||!dep||!required)return undefined;
  if(/^\[?(?:missing|not installed)\]?$/i.test(m[4]!.trim()))return {kind:'missing',mod,dependency:dep,required,evidence:[row]};
  const installed=actualVersion(m[4]);return installed?{kind:'version',mod,dependency:dep,required,installed,evidence:[row]}:undefined;
}
function parseForgePair(rows:CrashLine[],i:number):ModConflict|undefined {
  const row=rows[i]!;
  // FML crash report: Failure message: Mod <requester> requires <dependency> <range>
  // followed by "Currently, <dependency> is [not installed|version]".
  const m=/^(?:Failure message:\s*)?Mod\s+([a-z0-9_.-]{1,81})\s+requires\s+([a-z0-9_.-]{1,81})\s+(.{1,120})$/i.exec(lineBody(row.text));
  if(!m)return undefined;
  const mod=bareRef(m[1]!),dep=bareRef(m[2]!),required=version(m[3]);if(!mod||!dep||!required)return undefined;
  for(let n=i+1;n<Math.min(rows.length,i+4);n++){
    const next=rows[n]!;
    if(next.source!==row.source)break;
    const body=lineBody(next.text);
    if(/^Mod\s|^Failure message:|^--\s|^Mod ID:/i.test(body))break;
    const current=/^Currently,\s*([a-z0-9_.-]{1,81})\s+is\s+(.{1,120})$/i.exec(body);
    if(!current)continue;
    if(current[1]!.toLowerCase()!==dep.id?.toLowerCase())break;
    if(/^not installed[.!]?$/i.test(current[2]!))return {kind:'missing',mod,dependency:dep,required,evidence:[row,next]};
    const installed=actualVersion(current[2]);
    return installed?{kind:'version',mod,dependency:dep,required,installed,evidence:[row,next]}:undefined;
  }
  return undefined;
}
function parseQuiltReport(rows:CrashLine[],i:number):ModConflict|undefined {
  const row=rows[i]!;
  // Quilt SolverErrorHelper reports a display name (no explicit requester ID),
  // followed by a dependency identifier and an explicit missing/wrong/break suffix.
  const body=lineBody(row.text);
  const m=/^(.{1,100}?)\s+(requires|breaks)\s+(.{1,380}),\s*(which is missing!?|but only wrong versions are present:|which is present!?)$/i.exec(body);
  if(!m||/^Mod\s+['"]/i.test(m[1]!)||/^\d+\s+mods$/i.test(m[1]!))return undefined;
  const name=cleanName(m[1]!);if(!name)return undefined;
  const breaking=m[2]!.toLowerCase()==='breaks',suffix=m[4]!.toLowerCase();
  if((breaking&&suffix.startsWith('which is missing'))||(!breaking&&suffix.startsWith('which is present')))return undefined;
  const req=/^(.{1,120}?)\s+of\s+(.{1,180})$/i.exec(m[3]!);if(!req)return undefined;
  const required=/^all versions$/i.test(req[1]!)?'Все версии':version(req[1]!.replace(/^versions?\s+/i,''));
  const dependency=quiltDependency(req[2]!);if(!required||!dependency)return undefined;
  const mod={name};
  if(breaking)return {kind:'incompatible',mod,dependency,required,evidence:[row]};
  if(suffix.startsWith('which is missing'))return {kind:'missing',mod,dependency,required,evidence:[row]};
  const installedVersions:string[]=[],proof=[row];
  for(let n=i+1;n<Math.min(rows.length,i+7);n++){
    const next=rows[n]!;
    if(next.source!==row.source)break;
    const value=/^version\s+([a-z0-9._+~:-]{1,120})(?:\s+(?:provided by|from)\b|$)/i.exec(lineBody(next.text));
    if(!value)break;
    const v=actualVersion(value[1]);if(v&&!installedVersions.includes(v)){installedVersions.push(v);proof.push(next);}
  }
  return {kind:'version',mod,dependency,required,...(installedVersions.length?{installed:installedVersions.join(', ')}:{}),evidence:proof};
}
function parseDuplicate(row:CrashLine):ModConflict|undefined {
  // Only definite, named duplicate identifiers; a generic heading is not a mod name.
  const x=lineBody(row.text);
  const tuple=/^Mod ID:\s*['"]([a-z0-9_.-]{1,81})['"]\s+from mod files:\s*(.{1,1200})$/i.exec(x);
  if(tuple){
    const mod=bareRef(tuple[1]!);
    const files=tuple[2]!.split(',').map(part=>part.trim().split(/[\\/]/).pop()??'').filter(file=>/^[a-z0-9._+() @-]{1,140}\.jar$/i.test(file));
    if(mod&&files.length>=2)return {kind:'duplicate',mod,files:files.slice(0,8),evidence:[row]};
  }
  const quilt=/^Duplicate mandatory mod ids\s+\[([a-z0-9_.-]{1,81})\]$/i.exec(x);
  if(quilt){const mod=bareRef(quilt[1]!);if(mod)return {kind:'duplicate',mod,evidence:[row]};}
  const m=/^(?:Duplicate mod (?:ID|identifier):|Found multiple versions of mod)\s*['"]?([a-z0-9_.-]{1,81})['"]?(?:[.!]|$|\s+in\b|\s+\(|\s*:)/i.exec(x);
  const mod=m&&bareRef(m[1]!);
  return mod?{kind:'duplicate',mod,evidence:[row]}:undefined;
}
/** Up to eight distinct local issues. Unknown text is left to the existing conservative diagnosis. */
export function extractModConflicts(lines:CrashLine[]):ModConflict[]{
  const results:ModConflict[]=[],seen=new Set<string>();
  for(let i=0;i<lines.length;i++){
    const row=lines[i]!;
    const parsed=parseFabric(row)??parseForgeTuple(row)??parseForgePair(lines,i)??parseQuiltReport(lines,i)??parseDuplicate(row);
    if(!parsed)continue;
    const key=JSON.stringify([parsed.kind,parsed.mod.id??parsed.mod.name,parsed.dependency?.id??parsed.dependency?.name,parsed.required,parsed.installed]);
    if(seen.has(key))continue;
    seen.add(key);results.push(parsed);
    if(results.length>=8)break;
  }
  return results;
}
export function modReferenceLabel(ref:ModReference):string {
  return ref.id&&ref.id!==ref.name?ref.name+' ('+ref.id+')':ref.name;
}
export function modConflictAdvice(issue:ModConflict):string {
  const name=modReferenceLabel(issue.mod),dep=issue.dependency&&modReferenceLabel(issue.dependency);
  if(issue.kind==='duplicate')return 'В папке модов найдите копии «'+name+'» и оставьте только подходящий выпуск после проверки.';
  const core=issue.dependency?.id??issue.dependency?.name??'';
  if(issue.kind==='missing'&&/^java$/i.test(core))return 'Откройте настройки Java для сборки и проверьте автоподбор поддерживаемой Java.';
  if(issue.kind==='missing'&&/^(?:minecraft|forge|fabricloader|fabric loader|neoforge|quilt loader|quilt_loader)$/i.test(core))return 'Проверьте выбранные версии Minecraft и загрузчика в настройках сборки; не устанавливайте основной компонент как обычный мод.';
  if(issue.kind==='missing')return 'Установите «'+dep+'» с указанным требованием для вашей версии Minecraft и загрузчика.';
  if(issue.kind==='incompatible')return 'Подберите совместимые выпуски «'+name+'» и «'+dep+'» либо вручную отключите один из модов.';
  if(/^(?:minecraft|java|forge|fabricloader|fabric loader|neoforge|quilt loader|quilt_loader)$/i.test(issue.dependency?.id??issue.dependency?.name??''))return 'Найдите выпуск «'+name+'» для текущей версии игры или загрузчика. Не меняйте версию существующего мира без резервной копии.';
  return 'Подберите совместимую версию «'+dep+'» для «'+name+'» и текущего Minecraft/загрузчика.';
}
export function modConflictLabel(issue:ModConflict):string {
  switch(issue.kind){
    case 'missing':return 'Не установлена обязательная зависимость';
    case 'version':return 'Установлена неподходящая версия';
    case 'duplicate':return 'Мод установлен несколько раз';
    case 'incompatible':return 'Эти версии модов несовместимы';
  }
}
