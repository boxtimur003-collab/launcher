import { net } from 'electron';
import { readFile,stat } from 'node:fs/promises';
import { join } from 'node:path';
import { BUILD_REPO } from '../shared/config';
import { type ReleaseNewsFeed,dedupeNews,normalizeReleaseNews,parseReleaseNewsCache,releaseNewsUrl } from '../shared/releaseNews';
import { HISTORY_REPO,HISTORY_CHECKED_AT,HISTORY_COMPLETE,PUBLISHED_HISTORY } from '../shared/releaseNewsHistory';
import { dataDir } from './paths';
import { writeFileAtomic } from './atomic';
import { USER_AGENT } from './download';

const TTL=30*60_000;
const CACHE=join(dataDir,'release-news-v1.json');
const MAX_CACHE=512_000;
let memory:ReleaseNewsFeed|null=null;
let nextAttempt=0;
let loading:Promise<ReleaseNewsFeed>|null=null;
async function readCache():Promise<ReleaseNewsFeed|null>{
  try{
    if((await stat(CACHE)).size>MAX_CACHE)return null;
    const parsed=parseReleaseNewsCache(JSON.parse(await readFile(CACHE,'utf8')),BUILD_REPO);
    return parsed?{...parsed,entries:dedupeNews([...parsed.entries,...(BUILD_REPO===HISTORY_REPO?PUBLISHED_HISTORY:[])]),source:'cache',complete:parsed.complete||BUILD_REPO===HISTORY_REPO&&HISTORY_COMPLETE}:null;
  }catch{return null;}
}
async function fetchFeed():Promise<ReleaseNewsFeed>{
  if(!releaseNewsUrl(BUILD_REPO))return {entries:[],checkedAt:null,source:'unavailable'};
  const now=Date.now();
  if(!memory){memory=await readCache();if(!memory&&BUILD_REPO===HISTORY_REPO)memory={entries:dedupeNews([...PUBLISHED_HISTORY]),checkedAt:HISTORY_CHECKED_AT,source:'bundled',complete:HISTORY_COMPLETE};}
  if(memory&&memory.source!=='bundled'&&now<(memory.checkedAt??0)+TTL)return memory;
  if(now<nextAttempt)return memory??{entries:[],checkedAt:null,source:'offline'};
  nextAttempt=now+TTL;
  try{
    // One bounded request, independent of automatic-update installation and downloads.
    const response=await net.fetch(`https://api.github.com/repos/${BUILD_REPO}/releases?per_page=24`,
      {headers:{'User-Agent':USER_AGENT,Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(8_000),redirect:'error'});
    if(!response.ok)throw new Error('Release feed unavailable');
    // Bound payload even when the response has no Content-Length.
    const reader=response.body?.getReader();
    if(!reader)throw new Error('Missing release feed');
    const parts:Uint8Array[]=[];let bytes=0;
    try{while(true){const {done,value}=await reader.read();if(done)break;if(!value)continue;bytes+=value.byteLength;if(bytes>2*1024**2)throw new Error('Release feed too large');parts.push(value);}}
    finally{void reader.cancel().catch(()=>undefined);}
    const raw:unknown=JSON.parse(Buffer.concat(parts).toString('utf8'));
    if(!Array.isArray(raw))throw new Error('Malformed release feed');
    const recent=normalizeReleaseNews(raw),checkedAt=Date.now();
    const historical=BUILD_REPO===HISTORY_REPO?PUBLISHED_HISTORY:[];
    const existing=memory?.entries??[];
    const entries=dedupeNews([...recent,...existing,...historical]);
    // Do not claim complete if the latest page has no overlap with the historic snapshot/cache.
    const overlap=recent.some(x=>existing.some(y=>y.tag===x.tag)||historical.some(y=>y.tag===x.tag));
    const complete=raw.length<24||Boolean((memory?.complete||HISTORY_COMPLETE&&BUILD_REPO===HISTORY_REPO)&&overlap);
    memory={entries,checkedAt,source:'live',complete};
    try{writeFileAtomic(CACHE,JSON.stringify({repo:BUILD_REPO,entries,checkedAt,complete}));}catch{/* cache is optional */}
    return memory;
  }catch{
    memory=memory?{...memory,source:'offline'}:{entries:[],checkedAt:null,source:'offline'};
    return memory;
  }
}
export function getReleaseNews():Promise<ReleaseNewsFeed>{
  if(!loading)loading=fetchFeed().finally(()=>{loading=null;});
  return loading;
}
