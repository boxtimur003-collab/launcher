import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {diagnosticLeaseUntil,watchDiagnosticLease} from '../web/assets/device-sessions.mjs';
import retention from '../functions/diagnostic-retention.cjs';
const {SESSION_MS,PROMPT_MS,ACTIVITY_MS,LEASE_MS,MAX_UIDS,stale,retentionPass,startDiagnosticMaintenance}=retention;
const now=Date.now();
function fixture(initial={},race,coldCache=false){
 const data=structuredClone(initial),calls=[];
 const get=path=>path.split('/').filter(Boolean).reduce((o,k)=>o?.[k],data)??null;
 const write=(path,v)=>{
  const ks=path.split('/').filter(Boolean),last=ks.pop();let root=data;
  for(const k of ks)root=root[k]??={};
  if(v===null)delete root[last];else root[last]=v;
 };
 const snapshot=(path,limit=Infinity)=>{
  const keys=()=>Object.keys(get(path)||{}).sort().slice(0,limit);
  return {ref:ref(path),val:()=>get(path),hasChildren:()=>keys().length>0,numChildren:()=>keys().length,
   forEach:cb=>keys().some(k=>cb(snapshot(path+'/'+k))===true)};
 };
 const ref=path=>({orderByKey:()=>({limitToFirst:n=>({get:async()=>{calls.push(['query',path,n]);return snapshot(path,n);}})}),
  transaction:async fn=>{calls.push(['transaction',path]);if(coldCache&&fn(null)===undefined)return {committed:false};if(race)race(path,write);const v=fn(get(path));if(v===undefined)return {committed:false};write(path,v);return {committed:true}},
  set:async v=>{calls.push(['set',path]);write(path,v)},remove:async()=>{calls.push(['remove',path]);write(path,null)}});
 return {db:{ref},data,calls};
}
test('lease rejects old booleans, malformed, expired or unbounded values',()=>{
 assert.equal(diagnosticLeaseUntil(true,now),0);
 assert.equal(diagnosticLeaseUntil({schema:1,enabled:true,until:now+LEASE_MS},now),now+LEASE_MS);
 for(const x of [null,{schema:2,enabled:true,until:now+1000},{schema:1,enabled:false,until:now+1000},{schema:1,enabled:true,until:now},{schema:1,enabled:true,until:now+180001},{schema:1,enabled:true,until:'fake'}])assert.equal(diagnosticLeaseUntil(x,now),0);
});
test('client lease expires without another server update and fails closed on subscription error',async()=>{
 let next,failed,off=false;const values=[];
 const stop=watchDiagnosticLease((n,f)=>{next=n;failed=f;return()=>{off=true;}},v=>values.push(v));
 next(true);assert.deepEqual(values,[false]);
 next({schema:1,enabled:true,until:Date.now()+25});assert.equal(values.at(-1),true);
 await new Promise(r=>setTimeout(r,60));assert.equal(values.at(-1),false);
 next({schema:1,enabled:true,until:Date.now()+LEASE_MS});failed();assert.equal(values.at(-1),false);
 stop();assert.ok(off);next({schema:1,enabled:true,until:Date.now()+LEASE_MS});assert.equal(values.at(-1),false);
});
test('bounded retention targets only diagnostic branches, drops legacy and expired rows, preserves fresh heartbeat race',async()=>{
 const h=fixture({diagSessions:{a:{expired:{at:now-SESSION_MS-1},fresh:{at:now},race:{at:now-SESSION_MS-5}}},diagAskSessions:{a:{expired:{at:now-PROMPT_MS-2},fresh:{at:now}}},lastActive:{a:now-1,b:now-ACTIVITY_MS-1},diag:{old:{at:now,ua:'not inspected'}},diagAsk:{old:{at:now}},messages:{ignored:{body:'fixture'}}},(path,write)=>{if(path==='diagSessions/a/race')write(path,{at:Date.now()});});
 const result=await retentionPass(h.db,now);
 assert.equal(result.complete,true);assert.equal(result.deletes,5);
 assert.equal(h.data.diagSessions.a.expired,undefined);assert.ok(h.data.diagSessions.a.fresh);assert.ok(h.data.diagSessions.a.race);
 assert.equal(h.data.diagAskSessions.a.expired,undefined);assert.ok(h.data.diagAskSessions.a.fresh);
 assert.equal(h.data.lastActive.b,undefined);assert.equal(h.data.lastActive.a,now-1);
 assert.deepEqual(h.data.diag,{});assert.deepEqual(h.data.diagAsk,{});
 assert.deepEqual(h.calls.filter(c=>c[0]==='query').map(c=>c[1]),['diagSessions','diagAskSessions','lastActive','diag','diagAsk']);
 assert.ok(h.calls.every(c=>!c[1].includes('messages')));
 assert.equal(stale('diagSessions',{at:now+20000},now,SESSION_MS),true);
});
test('cold child-cache null schedules a conditional transaction; fresh server retry survives',async()=>{
 const h=fixture({diagSessions:{a:{expired:{at:now-SESSION_MS-1},race:{at:now-SESSION_MS-5}}}},(path,write)=>{if(path==='diagSessions/a/race')write(path,{at:Date.now()});},true);
 const result=await retentionPass(h.db,now);
 assert.equal(result.complete,true);assert.equal(result.deletes,1);
 assert.equal(h.data.diagSessions.a.expired,undefined);assert.ok(h.data.diagSessions.a.race);
});
test('default OFF worker makes zero reads/writes; oversized pass does not issue readiness lease',async()=>{
 const disabled=fixture();assert.equal(await startDiagnosticMaintenance(disabled.db).run(),false);assert.equal(disabled.calls.length,0);
 const many=Object.fromEntries(Array.from({length:MAX_UIDS+1},(_,i)=>['u'+i,{live:{at:now}}]));
 const h=fixture({diagSessions:many});const r=await retentionPass(h.db,now);assert.equal(r.complete,false);
 const worker=startDiagnosticMaintenance(h.db,{enabled:true});await new Promise(r=>setImmediate(r));
 assert.equal(h.calls.some(c=>c[0]==='set'&&c[1]==='diagRollout'),false);
 assert.ok(h.calls.some(c=>c[0]==='remove'&&c[1]==='diagRollout'));worker.stop();
});
test('successful enabled cleanup refreshes a short server lease; stopping revokes it',async()=>{
 const h=fixture();const worker=startDiagnosticMaintenance(h.db,{enabled:true});await new Promise(r=>setImmediate(r));
 assert.equal(h.data.diagRollout.schema,1);assert.equal(h.data.diagRollout.enabled,true);
 assert.ok(h.data.diagRollout.until>Date.now()&&h.data.diagRollout.until<=Date.now()+LEASE_MS);
 worker.stop();await new Promise(r=>setImmediate(r));assert.equal(h.data.diagRollout,undefined);
});
test('production rules and old account deletion cleanup are wired fail closed',()=>{
 const rules=JSON.parse(readFileSync(new URL('../firebase/database.rules.json',import.meta.url),'utf8')).rules;
 assert.equal(rules.diagRollout['.write'],false);
 for(const exp of [rules.diagSessions['.read'],rules.diagSessions.$uid.$sid['.write'],rules.diagAskSessions.$uid.$sid['.read'],rules.diagAskSessions.$uid.$sid['.write'],rules.lastActive.$uid['.write']]){
  assert.match(exp,/diagRollout\/until/);assert.match(exp,/ > now/);assert.match(exp,/schema/);
 }
 assert.equal(rules.diag['.read'],false);assert.equal(rules.diagAsk.$uid['.read'],false);
 assert.match(rules.diag.$uid['.write'],/!newData\.exists\(\)$/);
 const worker=readFileSync(new URL('../functions/worker.cjs',import.meta.url),'utf8');
 assert.match(worker,/CINEMA_DIAGNOSTICS==='enabled'&&process\.env\.CINEMA_ACCOUNTS==='enabled'/);
 const code=readFileSync(new URL('../functions/index.cjs',import.meta.url),'utf8');
 for(const path of ['lastActive','diag','diagAsk','diagSessions','diagAskSessions'])assert.ok(code.includes(path+'/${uid}'));
 assert.ok(code.indexOf('await db.ref().update(cleanup)')<code.indexOf('await auth.deleteUser(uid)'));
});
