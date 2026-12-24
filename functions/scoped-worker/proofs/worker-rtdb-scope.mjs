/** Proposal only: generate emulator rules from the exact reviewed rules. Never used by production config. */
import fs from 'node:fs';
export function generateScopedRtdbRules(ownerUid){
if(typeof ownerUid!=='string'||!(/^[A-Za-z0-9_-]{1,128}$/).test(ownerUid)||ownerUid==='timor-worker-v1')throw Error('Invalid pinned owner UID');
const base=JSON.parse(fs.readFileSync(new URL('../../../firebase/database.rules.json',import.meta.url),'utf8'));
const WORKER_UID='timor-worker-v1';
const worker="(auth != null && auth.uid === '"+WORKER_UID+"' && auth.token.timorWorker === true && auth.token.workerOwnerUid != null && auth.token.workerOwnerUid.matches(/^[A-Za-z0-9_-]{1,128}$/) && auth.token.workerOwnerUid === '"+ownerUid+"' && auth.token.workerOwnerUid !== auth.uid && auth.token.firebase.sign_in_provider === 'password' && !root.child('deletedAccounts').child(auth.uid).exists())";
const normal="(auth == null || (auth.uid !== '"+WORKER_UID+"' && auth.token.timorWorker !== true))";
const ownerPath=worker+" && auth.token.workerOwnerUid === $uid";
const nonProtected=worker+" && $uid !== auth.uid && $uid !== auth.token.workerOwnerUid";
const tombstone=nonProtected+" && root.child('deletedAccounts').child($uid).val() === true";
const deleteTarget=tombstone+" && !newData.exists()";
const oldTimestamp=(expr,ttl)=>"(!"+expr+".isNumber() || "+expr+".val() > now + 10000 || "+expr+".val() <= now - "+ttl+")";
const deletion=(ttl,field)=>worker+" && !newData.exists() && "+oldTimestamp(field,ttl);
const walk=o=>{for(const [k,v] of Object.entries(o)){if((k==='.read'||k==='.write')&&typeof v==='string'&&v!=='false')o[k]=normal+' && ('+v+')';else if(v&&typeof v==='object')walk(v);}};
walk(base.rules);
const r=base.rules;
function permit(node,key,expr){const old=node[key];node[key]=old&&old!==false&&old!=='false'?'('+old+') || ('+expr+')':expr;}
function at(...parts){return parts.reduce((node,k)=>node[k]??={},r);}
const read=(node,expr=worker)=>permit(node,'.read',expr);
const write=(node,expr)=>permit(node,'.write',expr);
const removeTarget=node=>write(node,deleteTarget);
// Worker never inherits normal-app private leaves. Only these narrow exceptions.
read(r.cinemaJobs.$uid,ownerPath);
const job=r.cinemaJobs.$uid.$id;
write(job,ownerPath+" && $id.matches(/^[a-f0-9]{32}$/) && ((!newData.exists() && (data.child('claimed').exists() || data.child('at').val() <= now - 120000)) || (data.exists() && newData.exists() && !data.child('claimed').exists() && data.child('at').val() === newData.child('at').val() && data.child('payload').val() === newData.child('payload').val() && newData.child('claimed').isNumber() && newData.child('claimed').val() >= now - 5000 && newData.child('claimed').val() <= now + 5000))");
job.at['.validate']='('+job.at['.validate']+') || ('+worker+" && data.isNumber() && newData.val() === data.val())";
job.claimed={'.validate':worker+" && newData.isNumber() && newData.val() >= now - 5000 && newData.val() <= now + 5000"};
read(r.cinemaReplies.$uid,ownerPath);
const reply=r.cinemaReplies.$uid.$id;
write(reply,ownerPath+" && $id.matches(/^[a-f0-9]{32}$/) && ((!newData.exists() && data.child('at').val() <= now - 120000) || (!data.exists() && newData.exists() && root.child('cinemaJobs').child($uid).child($id).child('claimed').exists()))");
reply['.validate']="newData.hasChildren(['at','body'])";
reply.at={'.validate':"newData.isNumber() && newData.val() >= now - 5000 && newData.val() <= now + 5000"};
reply.body={'.validate':"newData.isString() && newData.val().length <= 200000"};
reply.$other={'.validate':false};
// Account deletion remains bound to validated, protected target in backend code.
// Rules add an independent restriction: only a non-owner/non-worker tombstone,
// then delete-only cleanup against that tombstoned UID.
write(r.deletedAccounts.$uid,nonProtected+" && newData.val() === true");
read(r.watchInvites.$uid,ownerPath+" || ("+tombstone+")");
removeTarget(r.watchInvites.$uid);removeTarget(r.gate.ok.$uid);removeTarget(r.status.$uid);
removeTarget(r.allow.$uid);removeTarget(r.owner.titles.$uid);
for(const field of ['members','voice','requests'])removeTarget(at('watch','$room',field,'$uid'));
for(const field of ['sig','castSig'])removeTarget(at('watch','$room',field,'$uid'));
// Existing signal rules use $to wildcard, so replace added alias with that existing variable.
for(const field of ['sig','castSig']){
 delete r.watch.$room[field].$uid;
 write(r.watch.$room[field].$to,deleteTarget.replaceAll('$uid','$to'));
}
removeTarget(at('watchTickets','$room','$uid'));
// Diagnostics: only coarse rows and timestamps can be read by worker for expiry;
// old raw diagnostics are purge-only, never readable by its app credential.
for(const [name,ttl] of [['diagSessions',300000],['diagAskSessions',120000]]){
 read(r[name]);
 removeTarget(r[name].$uid);
 write(r[name].$uid.$sid,deletion(ttl,"data.child('at')"));
}
read(r.lastActive);removeTarget(r.lastActive.$uid);write(r.lastActive.$uid,deletion(604800000,'data'));
for(const name of ['diag','diagAsk']){write(r[name],worker+' && !newData.exists()');removeTarget(r[name].$uid);}
r.diagRollout['.write']=worker+" && (!newData.exists() || (newData.child('schema').val() === 1 && newData.child('enabled').val() === true && newData.child('until').isNumber() && newData.child('until').val() > now && newData.child('until').val() <= now + 180000))";
r.diagRollout.schema={'.validate':"newData.val() === 1"};
r.diagRollout.enabled={'.validate':"newData.val() === true"};
r.diagRollout.until={'.validate':"newData.isNumber() && newData.val() > now && newData.val() <= now + 180000"};
r.diagRollout.$other={'.validate':false};
return base;
}
export const proofRules=generateScopedRtdbRules('synthetic-owner');
if(process.argv[2]==='--emit-demo-only')fs.writeFileSync(new URL('./worker-rtdb-scope.generated.json',import.meta.url),JSON.stringify(proofRules,null,2)+'\n');
