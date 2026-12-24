import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boundedUpdateCheck, fetchUpdateJson, installedWindowsVersion, portableWindowsVersion, singleFlight, UpdateCheckTimeout, updateCheckMessage } from '../src/shared/updateCheck';

const repo='owner/launcher';
const portable=(version:string)=>({tag_name:'v'+version,prerelease:false,draft:false,assets:[{name:`TimorLauncher-${version}-portable.exe`,browser_download_url:`https://github.com/${repo}/releases/download/v${version}/TimorLauncher-${version}-portable.exe`}]});
test('portable only reports newer exact Windows release with matching downloadable asset',()=>{
  assert.equal(portableWindowsVersion(portable('1.17.77'),'1.17.77',repo),null);
  assert.equal(portableWindowsVersion(portable('1.17.78'),'1.17.77',repo),'1.17.78');
  assert.throws(()=>portableWindowsVersion({...portable('1.18.4'),tag_name:'android-next-v1.18.4',prerelease:true},'1.17.77',repo));
  assert.throws(()=>portableWindowsVersion({...portable('1.17.78'),assets:[]},'1.17.77',repo));
  assert.throws(()=>portableWindowsVersion({...portable('1.17.78'),assets:[{name:'TimorLauncher-1.17.78-portable.exe',browser_download_url:'https://other.invalid/file.exe'}]},'1.17.77',repo));
});
test('installer uses actual updater response, never labels null or malformed as latest',()=>{
  assert.equal(installedWindowsVersion({isUpdateAvailable:false,updateInfo:{version:'1.17.77'}},'1.17.77'),null);
  assert.equal(installedWindowsVersion({isUpdateAvailable:true,updateInfo:{version:'1.17.78'}},'1.17.77'),'1.17.78');
  assert.throws(()=>installedWindowsVersion(null,'1.17.77'));
  assert.throws(()=>installedWindowsVersion({isUpdateAvailable:true,updateInfo:{version:'1.17.77'}},'1.17.77'));
  assert.throws(()=>installedWindowsVersion({isUpdateAvailable:true,updateInfo:{version:'1.18.4-next'}},'1.17.77'));
});
test('checks coalesce, finish with same response, and retry after failure',async()=>{
  let calls=0,release:(n:number)=>void=()=>{};
  const check=singleFlight(()=>{calls++;return calls===1?new Promise<number>(r=>{release=r;}):calls===2?Promise.reject(new Error('offline')):Promise.resolve(42);});
  const first=check(),second=check();assert.equal(first,second);
  await Promise.resolve();assert.equal(calls,1);release(7);assert.equal(await first,7);
  await assert.rejects(check(),/offline/);assert.equal(await check(),42);
});
test('deadline fails explicitly, late responses do not turn timeout into latest',async()=>{
  let finish:(n:number)=>void=()=>{};let aborted=false;
  await assert.rejects(boundedUpdateCheck(new Promise<number>(r=>{finish=r;}),5,()=>{aborted=true;}),UpdateCheckTimeout);
  assert.equal(aborted,true);finish(7);
  assert.equal(await boundedUpdateCheck(Promise.resolve(42),10),42);
});
test('metadata fetch aborts hung request, handles status and real JSON results',async()=>{
  let aborted=false;
  const hung=(async(_url:unknown,init?:RequestInit)=>{init?.signal?.addEventListener('abort',()=>{aborted=true;});return new Promise<Response>(()=>{});}) as typeof fetch;
  await assert.rejects(fetchUpdateJson(hung,'https://example.invalid',5),UpdateCheckTimeout);
  assert.equal(aborted,true);
  const denied=(async()=>new Response('',{status:403})) as typeof fetch;
  await assert.rejects(fetchUpdateJson(denied,'https://example.invalid'),/403/);
  const ok=(async()=>new Response('{"ok":true}',{status:200})) as typeof fetch;
  assert.deepEqual(await fetchUpdateJson(ok,'https://example.invalid'),{ok:true});
  assert.match(updateCheckMessage(new UpdateCheckTimeout()),/вовремя/);
  assert.match(updateCheckMessage(new Error('HTTP 429')),/ограничил/);
  assert.match(updateCheckMessage(new Error('HTTP 403 https://secret.invalid')),/отклонил/);
  assert.doesNotMatch(updateCheckMessage(new Error('HTTP 403 https://secret.invalid')),/secret/);
});
