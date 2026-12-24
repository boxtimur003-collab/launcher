import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MENU, buildStatus, describePlaying, joinTarget, parseModActivity, samePlaySession, timeActivity } from '../src/shared/activity';
import { PRESENCE_HEARTBEAT_MS, PRESENCE_TTL_MS, elapsedSessionSeconds, formatSessionTime, heartbeatDelay, readTimedPresence, sameVisiblePresence } from '../src/shared/presenceTiming';

test('actual mod session start resets on different world/server and exit; LAN transition retains it', () => {
  const localStart = 10000;
  const menu = {...MENU,startedAt:localStart};
  const first = parseModActivity({at:12000,where:'single',world:'Мир А',session:'11111111-1111-1111-1111-111111111111'},localStart,12000)!;
  const single = timeActivity(menu,first,12000);
  assert.equal(single.startedAt,12000);
  const lan = timeActivity(single,{...first,where:'lan',lanPort:25565},22000);
  assert.equal(lan.startedAt,12000);
  const next = parseModActivity({at:24000,where:'single',world:'Мир А',session:'22222222-2222-2222-2222-222222222222'},localStart,24000)!;
  const other = timeActivity(lan,next,24000); assert.equal(other.startedAt,24000);
  const server = timeActivity(other,{where:'server',server:'play.example.com'},30000);
  assert.equal(server.startedAt,30000);
  assert.equal(timeActivity(server,{where:'server',server:'PLAY.EXAMPLE.COM:25565'},31000).startedAt,30000);
  assert.equal(timeActivity(server,MENU,40000).startedAt,40000);
  assert.equal(samePlaySession({where:'single',world:'A'},{where:'single',world:'B'}),false);
});
test('fallback log learns name without restarting timing', () => {
  const first = timeActivity({ ...MENU,startedAt:1000 },{where:'single'},3000);
  assert.equal(timeActivity(first,{where:'single',world:'Дом'},5500).startedAt,3000);
});
test('heartbeat makes stale new status disappear; legacy status remains readable without timer',()=>{
  const now=100000;
  assert.ok(PRESENCE_HEARTBEAT_MS<=30000);
  assert.equal(heartbeatDelay(now,now),PRESENCE_TTL_MS);
  assert.equal(heartbeatDelay(now-PRESENCE_TTL_MS,now),0);
  assert.equal(heartbeatDelay(undefined,now),null);
  const legacy=readTimedPresence({state:'playing',game:'Fabric',mc:'1.21.11',where:'single',sessionStartedAt:now-5000},now)!;
  assert.equal(legacy.state,'playing');assert.equal(legacy.sessionStartedAt,undefined);
  assert.equal(readTimedPresence({state:'playing',heartbeatAt:now-PRESENCE_TTL_MS},now),null);
  assert.equal(readTimedPresence({state:'playing',heartbeatAt:now+20000},now),null);
});
test('heartbeat-only update cannot cause global visible-state rerender',()=>{
  const now=100000;
  const a=readTimedPresence({state:'playing',game:'Build',mc:'1.21.11',where:'single',world:'Дом',sessionStartedAt:50000,heartbeatAt:75000},now)!;
  const b=readTimedPresence({...a,heartbeatAt:now},now)!;
  assert.equal(sameVisiblePresence(a,b),true);
  assert.equal(sameVisiblePresence(a,{...b,sessionStartedAt:90000}),false);
  assert.equal(sameVisiblePresence(a,null),false);
});
test('privacy disables timing and private addresses cannot leak, local UUID never serialized',()=>{
  const now=100000;
  const hidden=readTimedPresence({state:'playing',sessionStartedAt:50000,heartbeatAt:now},now)!;
  assert.equal(hidden.sessionStartedAt,undefined);
  const priv=readTimedPresence({state:'playing',mc:'1.21.11',where:'server',server:'192.168.1.23:25565',session:'local-guid',sessionStartedAt:101000,heartbeatAt:now},now)!;
  assert.equal(priv.server,undefined);assert.equal('session' in priv,false);
  const inst={name:'Build',mcVersion:'1.21.11',loader:'vanilla' as const,loaderVersion:null};
  assert.deepEqual(buildStatus(inst,{where:'single',session:'local-guid',startedAt:now},false),{state:'playing'});
  const data=buildStatus(inst,{where:'single',session:'local-guid',startedAt:now,world:'Дом'},true);
  assert.equal('session' in data,false);assert.equal('startedAt' in data,false);
});
test('elapsed time is derived locally from numeric start, invalid future and old start rejected',()=>{
  assert.equal(elapsedSessionSeconds(1000,3662000),3661);
  assert.equal(formatSessionTime(3661),'1 ч 01 мин 01 сек');
  assert.equal(formatSessionTime(65),'1 мин 05 сек');
  assert.equal(elapsedSessionSeconds(50000,1000),null);
  assert.equal(elapsedSessionSeconds('1000',2000),null);
});
test('RTDB allows optional numeric timestamps, requires playing details and retains friendship read rule',()=>{
 const status=JSON.parse(fs.readFileSync('firebase/database.rules.json','utf8')).rules.status.$uid;
 assert.match(status['.read'],/allow/);
 assert.match(status['.validate'],/sessionStartedAt/);
 assert.match(status['.validate'],/playing/);
 assert.match(status.sessionStartedAt['.validate'],/isNumber/);
 assert.match(status.heartbeatAt['.validate'],/isNumber/);
 assert.equal(status.$other['.validate'],false);
});

test('actual multiplayer server selection is distinct, not guessed from older logs or a server address',()=>{
 const now=100000;
 const a=parseModActivity({at:now,where:'servers'},now-1000,now)!;
 assert.equal(a.where,'servers');
 assert.equal(timeActivity({...MENU,startedAt:now-500},a,now).startedAt,now);
 assert.match(describePlaying({mc:'1.21.11',where:'servers'}),/выбирает сервер/);
 assert.equal(joinTarget({mc:'1.21.11',where:'servers'}),null);
 assert.equal(readTimedPresence({state:'playing',mc:'1.21.11',where:'servers',server:'play.example.com',heartbeatAt:now},now)!.server,undefined);
});
