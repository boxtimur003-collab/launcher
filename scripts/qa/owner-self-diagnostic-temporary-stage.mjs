/** Source-only staging overlay. No deploy command, no web/sw/config editing,
 * no production enablement. Only exact published-main bytes accepted. */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
const SW_SHA='c6e7c90e1c31c991dce2a077f72b7b815e70979501e87dc02e64684bc7830631';
const CONFIG_SHA='5e6a21dcb7f9a9ff8b347f382b912d2985f6e2532cb28b7335ba15ce3b46e987';
const hash=b=>createHash('sha256').update(b).digest('hex');
const PREFIX='/owner-self-diagnostic';
const PROTOCOL='timor-owner-self-diag-v2';
const fail=()=>Error('temporary diagnostic stage refused');
export function makeDiagnosticWorker(original){
 if(typeof original!=='string'||hash(original)!==SW_SHA)throw fail();
 const pathGuard="const TEMP_DIAG_PATH='"+PREFIX+"';\nconst isTempDiagnostic=url=>url.pathname===TEMP_DIAG_PATH||url.pathname.startsWith(TEMP_DIAG_PATH+'/');\n";
 const purge="const purgeTemp=async()=>{for(const name of await caches.keys()){if(!name.startsWith('timor-web-'))continue;const cache=await caches.open(name);const keys=await cache.keys();await Promise.all(keys.filter(k=>isTempDiagnostic(new URL(k.url))).map(k=>cache.delete(k)));}for(const name of await caches.keys()){if(!name.startsWith('timor-web-'))continue;const cache=await caches.open(name);if((await cache.keys()).some(k=>isTempDiagnostic(new URL(k.url))))throw Error('temporary cache not empty');}};\n";
 // Controllerchange can occur while activating, and message events can arrive
 // during activate waitUntil. No ACK at all before browser-native activated.
 // Re-purge and verify for every ACK, including after worker process restart.
 const message="let activationFailed=false;\nself.addEventListener('message',event=>{if(!event.data||Object.keys(event.data).length!==1||event.data.protocol!=='"+PROTOCOL+"'||event.ports?.length!==1||activationFailed||self.registration.active?.state!=='activated')return;event.waitUntil(purgeTemp().then(()=>{if(!activationFailed&&self.registration.active?.state==='activated')event.ports[0].postMessage({protocol:'"+PROTOCOL+"'});}).catch(()=>{}));});\n";
 const anchor="const CACHE='timor-web-v67';\n",activation=".then(()=>self.clients.claim())",fetchGuard="  if(event.request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/__/'))return;\n";
 for(const value of [anchor,activation,fetchGuard])if(original.split(value).length!==2)throw fail();
 return original.replace(anchor,anchor+pathGuard+purge+message).replace(activation,'.then(purgeTemp)'+activation+".catch(error=>{activationFailed=true;throw error;})").replace(fetchGuard,fetchGuard+"  if(isTempDiagnostic(url))return;\n");
}
function walk(dir,base=dir,result=new Map()){
 for(const item of fs.readdirSync(dir,{withFileTypes:true})){
  const file=path.join(dir,item.name),relative=path.relative(base,file).split(path.sep).join('/');
  if(item.isSymbolicLink())throw fail();if(item.isDirectory())walk(file,base,result);else if(item.isFile())result.set(relative,hash(fs.readFileSync(file)));else throw fail();
 }return result;
}
export function stageDisabledDiagnostic(root=process.cwd()){
 const web=path.join(root,'web'),build=path.join(root,'dist','owner-self-diagnostic'),out=path.join(root,'dist','owner-self-diagnostic-hosting');
 if(fs.existsSync(out)||fs.existsSync(path.join(web,'owner-self-diagnostic'))||!fs.existsSync(path.join(build,'index.html')))throw fail();
 const currentConfig=fs.readFileSync(path.join(root,'firebase.web.json')),worker=fs.readFileSync(path.join(web,'sw.js'),'utf8');
 if(hash(currentConfig)!==CONFIG_SHA||hash(worker)!==SW_SHA)throw fail();
 const base=JSON.parse(currentConfig),proposal=JSON.parse(fs.readFileSync(path.join(root,'firebase.owner-self-diagnostic.draft.json'),'utf8'));
 if(proposal.hosting.public!=='dist/owner-self-diagnostic-hosting'||proposal.hosting.site!==base.hosting.site||
   JSON.stringify(proposal.hosting.ignore)!==JSON.stringify(base.hosting.ignore)||
   JSON.stringify(proposal.hosting.headers.slice(0,-1))!==JSON.stringify(base.hosting.headers)||
   proposal.hosting.headers.at(-1)?.regex!=='^/owner-self-diagnostic(?:/.*)?$')throw fail();
 const before=walk(web),route=walk(build);
 if(route.has('permit.json'))throw fail();
 fs.cpSync(web,out,{recursive:true,errorOnExist:true,force:false});
 const target=path.join(out,'owner-self-diagnostic');fs.cpSync(build,target,{recursive:true,errorOnExist:true,force:false});
 fs.writeFileSync(path.join(target,'permit.json'),JSON.stringify({v:1,enabled:false,id:null,expiresAt:null})+'\n',{flag:'wx'});
 fs.writeFileSync(path.join(out,'sw.js'),makeDiagnosticWorker(worker));
 const after=walk(out);let ordinaryExact=0;
 for(const [p,sha] of before){if(p==='sw.js')continue;if(after.get(p)!==sha)throw fail();ordinaryExact++;}
 for(const p of after.keys())if(!before.has(p)&&!p.startsWith('owner-self-diagnostic/'))throw fail();
 if(walk(web).size!==before.size||[...walk(web)].some(([p,s])=>before.get(p)!==s)||hash(fs.readFileSync(path.join(root,'firebase.web.json')))!==CONFIG_SHA)throw fail();
 const manifest={status:'disabled staging proposal only',baseWebFiles:before.size,ordinaryFilesByteIdentical:ordinaryExact,stagedSwSha256:after.get('sw.js'),originalSwSha256:SW_SHA,originalConfigSha256:CONFIG_SHA,temporaryConfigSha256:hash(fs.readFileSync(path.join(root,'firebase.owner-self-diagnostic.draft.json'))),routeFiles:[...after].filter(([p])=>p.startsWith('owner-self-diagnostic/')).map(([path,sha256])=>({path,sha256})),productionGate:false,deployment:false};
 fs.writeFileSync(path.join(root,'dist','owner-self-diagnostic-stage-manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
 return manifest;
}
if(import.meta.url===pathToFileURL(process.argv[1]??'').href)console.log(JSON.stringify(stageDisabledDiagnostic()));
