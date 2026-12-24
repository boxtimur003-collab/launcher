/** Published release metadata only, never raw HTML or remote URLs. */
import { VERIFIED_RELEASE_SUMMARIES } from './releaseNewsHistory';
export interface ReleaseNews {
  tag: string;
  version: string;
  title: string;
  publishedAt: string;
  notes: string[];
  channel: 'windows'|'android'|'release';
  major:boolean;
}
export interface ReleaseNewsFeed {
  entries: ReleaseNews[];
  checkedAt: number | null;
  source: 'live' | 'cache' | 'offline' | 'unavailable' | 'bundled';
  complete?:boolean;
}
export const NEWS_LIMIT = 300;
const TAG = /^(?:android-next-)?v(\d{1,5}\.\d{1,5}\.\d{1,5})$/;
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const obj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const text = (value: string, limit: number): string => {
  // Intentionally strip every ASCII control character from untrusted release metadata.
  // eslint-disable-next-line no-control-regex
  const clean=value.replace(/[\x00-\x1f\x7f]/g,' ').replace(/\s+/g,' ').trim();
  return clean.length>limit?clean.slice(0,limit-1).trimEnd()+'…':clean;
};
export function releaseNewsUrl(repo:string,tag?:string):string {
  return REPO.test(repo)&&(!tag||TAG.test(tag))?`https://github.com/${repo}/releases${tag?'/tag/'+tag:''}`:'';
}
/** Extract plain snippets from published notes. Images/links are not loaded, markup is never interpreted. */
export function releaseNoteSnippets(raw:unknown):string[] {
  if(typeof raw!=='string')return [];
  return raw.slice(0,32_000).split(/\r?\n/).flatMap(line=>{
    const clean=line.trim().replace(/^#{1,6}\s+|^[-*+]\s+|^\d+\.\s+/g,'')
      .replace(/!\[[^\]]*\]\([^)]*\)/g,'')
      .replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/[*_`]{1,3}/g,'').trim();
    if(!clean||/^[-=]{3,}$/.test(clean)||/^\s*<[^>]+>\s*$/.test(clean))return [];
    return [text(clean,190)];
  }).slice(0,3);
}
function publicationDate(value:unknown,now:number):string|null {
  if(typeof value!=='string'||value.length>40)return null;
  const n=Date.parse(value);return Number.isFinite(n)&&n<=now+86400000&&n>0?new Date(n).toISOString():null;
}
export function normalizeReleaseNews(raw:unknown,now=Date.now()):ReleaseNews[] {
  if(!Array.isArray(raw))return [];
  const entries:ReleaseNews[]=[];
  for(const item of raw.slice(0,40)){
    if(!obj(item)||item.draft!==false||typeof item.tag_name!=='string'||!TAG.test(item.tag_name)||!Array.isArray(item.assets))continue;
    const android=item.tag_name.startsWith('android-next-');
    // Android Next is an explicitly isolated published channel; unrelated prereleases stay out.
    if(android?item.prerelease!==true:item.prerelease!==false)continue;
    if(android&&!item.assets.some(a=>obj(a)&&typeof a.name==='string'&&/\.apk$/i.test(a.name)&&a.state==='uploaded'))continue;
    const publishedAt=publicationDate(item.published_at,now);if(!publishedAt)continue;
    const version=TAG.exec(item.tag_name)![1]!;
    const windows=!android&&item.assets.some(a=>obj(a)&&typeof a.name==='string'&&/\.exe$/i.test(a.name)&&a.state==='uploaded');
    const known=VERIFIED_RELEASE_SUMMARIES[item.tag_name];
    // Unknown future releases: only substantive published Russian notes, not merge/commit prose.
    const russian=releaseNoteSnippets(item.body).filter(n=>/[а-яё]{10,}/i.test(n.replace(/\s/g,''))&&!/^merge |^pull request|^commit /i.test(n)&&n.length>=25);
    entries.push({tag:item.tag_name,version,title:`Timor Launcher ${version}`,publishedAt,
      channel:android?'android':windows?'windows':'release',major:known?.major===true||(!known&&russian.length>0&&typeof item.body==='string'&&/(?:^|\n)\s*#*\s*(?:крупное обновление|значимое обновление)(?:[\s:—-]|$)/im.test(item.body)),notes:known?[known.summary]:russian.length?russian:['Описание не сохранилось']});
  }
  return dedupeNews(entries);
}
export function dedupeNews(items:ReleaseNews[]):ReleaseNews[]{
  const seen=new Set<string>();
  return items.sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)||b.version.localeCompare(a.version,'en',{numeric:true}))
    .filter(x=>{if(seen.has(x.tag))return false;seen.add(x.tag);return true;}).slice(0,NEWS_LIMIT);
}
/** Validate previously normalized local cache before showing it; never use cached URLs. */
export function parseReleaseNewsCache(raw:unknown,repo:string,now=Date.now()):{entries:ReleaseNews[];checkedAt:number;complete:boolean}|null{
  if(!obj(raw)||raw.repo!==repo||typeof raw.checkedAt!=='number'||!Number.isSafeInteger(raw.checkedAt)||raw.checkedAt>now+60_000||raw.checkedAt<1||!Array.isArray(raw.entries)||raw.entries.length>NEWS_LIMIT)return null;
  const entries:ReleaseNews[]=[];
  for(const item of raw.entries){
    if(!obj(item)||typeof item.tag!=='string'||!TAG.test(item.tag)||item.version!==TAG.exec(item.tag)![1]||typeof item.title!=='string'||!item.title||item.title.length>90||!['windows','android','release'].includes(item.channel as string)||typeof item.major!=='boolean'||!Array.isArray(item.notes)||item.notes.length>3||!item.notes.every(n=>typeof n==='string'&&n.length<=190))return null;
    const publishedAt=publicationDate(item.publishedAt,now);if(!publishedAt)return null;
    entries.push({tag:item.tag,version:item.version as string,title:text(item.title,90),publishedAt,channel:item.channel as ReleaseNews["channel"],major:item.major,notes:item.notes.map(n=>text(n as string,190))});
  }
  return {entries:dedupeNews(entries),checkedAt:raw.checkedAt,complete:raw.complete===true};
}
export function releaseNewsDate(value:string):string {
  const n=Date.parse(value);
  return Number.isFinite(n)?new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',year:'numeric'}).format(n):'';
}

export const majorNews=(entries:ReleaseNews[]):ReleaseNews|undefined=>entries.find(r=>r.major&&r.channel!=='android');
export const releaseChannelLabel=(r:ReleaseNews):string=>r.channel==='android'?'Android':r.channel==='windows'?'Windows EXE':'Релиз';
