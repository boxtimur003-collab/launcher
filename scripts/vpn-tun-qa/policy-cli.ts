/** Pure CLI used only by the disposable TUN runner/watchdog. Never performs a network mutation. */
import fs from 'node:fs';
import {preflightTun,proveOwnedTun,ownedCleanupPlan,verifyTunRollback,buildTunQaConfig,type Snapshot,type Ownership} from './policy';
function main():unknown{
  const raw=fs.readFileSync(0,'utf8');
  if(raw.length>1024*1024)throw Error('oversized fixture');
  const input=JSON.parse(raw) as {op:string;before:Snapshot;current:Snapshot;name:string;owner:Ownership;port:number};
  switch(input.op){
    case 'config': return {config:buildTunQaConfig(input.name,input.port)};
    case 'preflight': preflightTun(input.before,input.name);return {ok:true};
    case 'prove': return {owner:proveOwnedTun(input.before,input.current,input.name)};
    case 'cleanup': return {plan:ownedCleanupPlan(input.before,input.current,input.owner)};
    case 'rollback': verifyTunRollback(input.before,input.current);return {ok:true};
    default:throw Error('unsupported QA operation');
  }
}
try{process.stdout.write(JSON.stringify(main()));}
catch{process.stderr.write('TUN QA policy rejected: stop and discard runner.');process.exitCode=1;}
