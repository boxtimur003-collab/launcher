import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseVideo,targetTime,clampTime,atVideoEnd} from '../web/assets/cinema-core.js';
import {joinVoice,normalizeVoiceVolume,normalizeVoiceRoster} from '../web/assets/voice.js';
import policy from '../functions/account-policy.cjs';

test('VK links and embed parameters normalize to a safe bridge URL',()=>{
  assert.equal(parseVideo('https://vkvideo.ru/video-123_456').kind,'vk');
  assert.match(parseVideo('https://vk.com/video_ext.php?oid=-123&id=456&hash=abc').src,/oid=-123&id=456&hash=abc/);
  assert.equal(parseVideo('https://evil.test/vk.com/video-123_456'),null);
  assert.equal(parseVideo('javascript:alert(1)'),null);
});
test('player timing never seeks outside the duration',()=>{
  assert.equal(targetTime({pos:10,at:0,playing:true},5000,0,13),13);
  assert.equal(targetTime({pos:10,at:0,playing:false},5000),10);
  assert.equal(clampTime(-3,100),0);
  assert.equal(clampTime(NaN,100),0);
});
test('ending and replay detection is bounded',()=>{
  assert.equal(atVideoEnd(99.95,100),true);
  assert.equal(atVideoEnd(80,100),false);
  assert.equal(atVideoEnd(0,0),false);
  assert.equal(atVideoEnd(0,.1),false);
});
test('voice volume stays in range and malformed roster data does not crash',()=>{
  assert.equal(normalizeVoiceVolume(140),100);
  assert.equal(normalizeVoiceVolume(-10),0);
  assert.equal(normalizeVoiceVolume(39.8),40);
  assert.equal(normalizeVoiceVolume(NaN),100);
  assert.deepEqual(normalizeVoiceRoster({bad:17,old:{sid:'a',name:'Old'},muted:{sid:'b',name:42,muted:true,speaking:true}}),{
    old:{sid:'a',name:'Old',muted:false,speaking:false},
    muted:{sid:'b',name:'Участник',muted:true,speaking:false},
  });
});
function fakeVoice(fail=false){
  const track={enabled:true,stopped:false,stop(){this.stopped=true}},stream={getTracks:()=>[track],getAudioTracks:()=>[track]};
  let present=null;
  const old=Object.getOwnPropertyDescriptor(globalThis,'navigator');Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{getUserMedia:async()=>stream}}});
  const D={
    ref:(_db,path)=>path,onDisconnect:()=>({remove:async()=>{},cancel:async()=>{}}),
    remove:async()=>{},set:async(_p,v)=>{if(fail)throw Error('denied');present=v},runTransaction:async(_p,fn)=>{const v=fn(present);if(v!==undefined)present=v},
    onValue:(_p,fn)=>{fn({val:()=>({me:present})});return ()=>{}},onChildAdded:()=>()=>{},
  };
  return {D,track,presence:()=>present,restore:()=>{if(old)Object.defineProperty(globalThis,'navigator',old);else delete globalThis.navigator}};
}
test('voice status is visible on join, follows mute and is removed on leave',async()=>{
  const h=fakeVoice();
  try{const v=await joinVoice({D:h.D,db:{},room:'r',me:'me',name:'Me',ice:[]});assert.equal(h.presence().muted,false);
    v.mute(true);assert.equal(h.presence().muted,true);assert.equal(h.track.enabled,false);
    v.mute(false);assert.equal(h.presence().muted,false);assert.equal(h.track.enabled,true);
    v.leave();assert.equal(h.track.stopped,true);assert.equal(h.presence(),null);
  }finally{h.restore()}
});
test('failed voice setup stops the microphone',async()=>{
  const h=fakeVoice(true);try{await assert.rejects(joinVoice({D:h.D,db:{},room:'r',me:'me',name:'Me',ice:[]}));assert.equal(h.track.stopped,true)}finally{h.restore()}
});
test('a stalled voice registration times out and releases the microphone',async t=>{
  const h=fakeVoice();
  t.mock.timers.enable({apis:['setTimeout']});
  h.D.remove=()=>new Promise(()=>{});
  try{
    const pending=joinVoice({D:h.D,db:{},room:'r',me:'me',name:'Me',ice:[]});
    const rejected=assert.rejects(pending,/timed out/);
    await Promise.resolve();
    t.mock.timers.tick(10001);
    await rejected;assert.equal(h.track.stopped,true);
  }finally{h.restore();t.mock.timers.reset()}
});
test('deleting accounts requires verified owner, target confirmation and owner protection',()=>{
  const owner={uid:'owner',email:policy.OWNER,emailVerified:true,disabled:false},target={uid:'guest',email:'guest@example.test'};
  assert.equal(policy.validateDelete(owner,target,'guest'),null);
  assert.equal(policy.validateDelete({...owner,emailVerified:false},target,'guest'),'permission-denied');
  assert.equal(policy.validateDelete(owner,target,'wrong'),'invalid-argument');
  assert.equal(policy.validateDelete(owner,owner,'owner'),'failed-precondition');
});
test('both clients have a sound roster; protected rules exist',()=>{
  const app=readFileSync(new URL('../src/renderer/components/Cinema.tsx',import.meta.url),'utf8'),site=readFileSync(new URL('../web/watch.html',import.meta.url),'utf8');
  assert.doesNotMatch(app,/mountHall/);assert.doesNotMatch(site,/id="pinned-url"/);assert.match(site,/id="voice-sound"/);
  const rules=JSON.parse(readFileSync(new URL('../firebase/database.rules.json',import.meta.url),'utf8')).rules;
  assert.equal(rules.deletedAccounts.$uid['.write'],false);assert.match(rules.watch.$room['.read'],/deletedAccounts/);
});

import {albumId,canResume,filtered} from '../web/assets/hall.js';
test('VK playlists accept official domains and distinguish single films',()=>{
  assert.deepEqual(albumId('https://vkvideo.ru/playlist/-32_123'),['-32','123']);
  assert.deepEqual(albumId('https://vk.com/video/playlist/62_4'),['62','4']);
  assert.equal(albumId('https://evil.example/playlist/-32_123'),null);
  assert.equal(albumId('https://vkvideo.ru/video-32_123'),null);
});
test('resume requires a paused shared video and recent host heartbeat',()=>{
  const s={url:'https://vkvideo.ru/video-32_123',playing:false};
  assert.equal(canResume(s,{at:10000},16000),true);
  assert.equal(canResume(s,{at:10000},28000),false);
  assert.equal(canResume({...s,playing:true},{at:10000},11000),false);
  assert.equal(canResume(s,null,12000),false);
  assert.equal(canResume(null,{at:10000},12000),false);
});
test('folder and source filters combine',()=>{
  const a={title:'Космос',folder:'На вечер',url:'https://vkvideo.ru/video-32_123'};
  const b={...a,url:'https://youtu.be/0123456789a'};
  assert.deepEqual(filtered([a,b],'vk','ВЕЧЕР'),[a]);
  assert.deepEqual(filtered([a,b],'youtube','космос'),[b]);
});
test('only a limited request is added to the guest paths',()=>{
  const room=JSON.parse(readFileSync(new URL('../firebase/database.rules.json',import.meta.url),'utf8')).rules.watch.$room;
  assert.equal(room.state['.write'],undefined);assert.equal(room.shelf,undefined);
  const grant=room.requests.$uid;
  for(const name of ['watchTickets','members','host/at','state/playing','auth.uid === $uid'])assert.ok(grant['.write'].includes(name));
  assert.match(grant.version['.validate'],/state\/at/);assert.equal(grant.$other['.validate'],false);
});

test('mobile VK links with nested query and clips resolve to the right film',()=>{
  assert.match(parseVideo('https://m.vk.com/feed?z=video-32_55%3Flist%3Dabc').src,/oid=-32&id=55/);
  assert.match(parseVideo('https://vk.com/clip-32_56').src,/oid=-32&id=56/);
});

import worker from '../functions/worker.cjs';
import {callVps} from '../web/assets/bridge.js';
test('worker rejects stale, claimed and unknown jobs',()=>{
 const job={at:1000,payload:JSON.stringify({action:'list'})};
 assert.equal(worker.accept(job,2000).action,'list');
 assert.equal(worker.accept(job,18000),null);
 assert.equal(worker.accept({...job,claimed:1200},1300),null);
 assert.equal(worker.accept({...job,payload:'{}'},1300),null);
 assert.equal(worker.accept({...job,payload:'{'},1300),null);
});
test('VPS responses are private, one-shot and no ID token is sent',async()=>{
 const user={uid:'owner',email:policy.OWNER,emailVerified:true};
 let handler,removed=false,stopped=false,payload;
 const D={ref:(_,k)=>k,onValue:(k,fn)=>{handler=fn;return ()=>{stopped=true}},set:async(k,v)=>{
   if(v===null){removed=true;return}
   payload=JSON.parse(v.payload);handler({val:()=>({body:JSON.stringify({result:[]})})});
 }};
 assert.deepEqual(await callVps(D,{},user,{action:'search',q:'VK'}),[]);
 assert.deepEqual(payload,{action:'search',q:'VK'});assert.ok(removed&&stopped);
 assert.throws(()=>callVps(D,{},{...user,emailVerified:false},{action:'delete'}));
 const rules=JSON.parse(readFileSync(new URL('../firebase/database.rules.json',import.meta.url),'utf8')).rules;
 assert.match(rules.cinemaJobs.$uid.$id['.write'],/!data.exists/);
 assert.match(rules.cinemaReplies.$uid.$id['.write'],/!newData.exists/);
 assert.match(rules.cinemaReplies.$uid.$id['.read'],/email_verified/);
});

import {parseInvite,changeInvite,deleteRoom,renameRoom} from '../web/assets/invites.js';
test('private invitations are per recipient, rotate and remove membership on revoke',async()=>{
 const writes=[],sent=[];
 const D={ref:()=>null,update:async(_,v)=>writes.push(v)};
 const change=rev=>changeInvite(D,{},'room','friend','Кино',rev,async text=>sent.push(text));
 await change(false);await change(true);await change(false);
 assert.equal(sent.length,2);
 const a=parseInvite(sent[0]),b=parseInvite(sent[1]);
 assert.equal(writes[0]['watchTickets/room/friend'],a.ticket);
 assert.equal(writes[0]['watch/room/members/friend'],a.ticket);
 assert.equal(writes[0]['watchInvites/friend/room'],'Кино');
 assert.equal(writes[1]['watchInvites/friend/room'],null);
 assert.notEqual(a.ticket,b.ticket);
 assert.equal(writes[1]['watchTickets/room/friend'],null);
 assert.equal(writes[1]['watch/room/members/friend'],null);
 assert.equal(parseInvite(a.link.replace('timurcall.web.app','other.example')),null);
 const rules=JSON.parse(readFileSync(new URL('../firebase/database.rules.json',import.meta.url),'utf8')).rules;
 assert.match(rules.watch.$room.state['.read'],/watchTickets/);assert.equal(rules.watch.$room['.read'],rules.watch.$room['.write']);
 assert.match(rules.watch.$room.members.$uid['.write'],/newData.val\(\) === root.child\('watchTickets'\)/);
 assert.match(rules.watchTickets['.write'],/email_verified/);
});

test('a failed chat notification preserves a durable explicit grant',async()=>{
 let updates;
 const D={ref:()=>null,update:async(_,x)=>{updates=x}};
 assert.equal(await changeInvite(D,{},'r','u','Зал',false,async()=>{throw Error('offline')}),false);
 assert.equal(updates['watchInvites/u/r'],'Зал');
 assert.equal(updates['watch/r/members/u'],updates['watchTickets/r/u']);
});
test('deleting one room atomically removes every access entry and keeps media',async()=>{
 let updates;
 const D={ref:(_,path)=>path,get:async()=>({val:()=>({viewer:'ticket',viewer2:'ticket'})}),update:async(_,x)=>{updates=x}};
 await deleteRoom(D,{},'r','owner');
 assert.deepEqual(updates,{'watch/r':null,'watchTickets/r':null,'watchInvites/owner/r':null,'watchInvites/viewer/r':null,'watchInvites/viewer2/r':null});
});
test('owner secret is protected and viewer cannot write shared state',()=>{
 const rules=JSON.parse(readFileSync(new URL('../firebase/database.rules.json',import.meta.url),'utf8')).rules;
 const sec=rules.cinemaMediaSecrets.owner;assert.match(sec['.read'],/boxtimur003@gmail.com/);assert.match(sec['.read'],/email_verified === true/);assert.equal(rules.cinemaMediaSecrets['.read'],undefined);
 assert.equal(rules.watch.$room.state['.write'],undefined);assert.match(rules.watch.$room.requests.$uid.playing['.validate'],/isBoolean/);
});

import {videoPage,playlistPage} from '../server/media/import-video.mjs';
test('media import resolves just the selected VK or Rutube video',()=>{
  const id='3eac3b4561676c17df9132a9a1e62e3e';
  assert.equal(videoPage('https://vkvideo.ru/video-42_12?utm_source=chat'),'https://vk.com/video-42_12');
  assert.equal(videoPage('https://m.vk.com/feed?z=clip-42_56%2Fwall-42_1'),'https://vk.com/clip-42_56');
  assert.equal(videoPage('https://vk.ru/video_ext.php?id=12&oid=-42&hash=ab_C'),'https://vk.com/video_ext.php?oid=-42&id=12&hash=ab_C');
  for(const path of ['video','play/embed','shorts']){
    assert.equal(videoPage('https://rutube.ru/'+path+'/'+id+'/?t=12'),'https://rutube.ru/video/'+id+'/');
  }
  assert.equal(videoPage('https://rutube.ru/play/embed/8083783?p=ok'),'https://rutube.ru/play/embed/8083783?p=ok');
});
test('media import refuses arbitrary hosts, ports, credentials and playlists',()=>{
  for(const url of [null,{},'--help','file:///tmp/x','http://vk.com/video1_2','https://vk.com.evil.test/video1_2',
    'https://vk.com@127.0.0.1/video1_2','https://user@vk.com/video1_2','https://vk.com:9000/video1_2',
    'https://vkvideo.ru/playlist/-1_2','https://rutube.ru/plst/12','https://rutube.ru/video/bad/']){
    assert.equal(videoPage(url),null);
  }
});

test('playlist discovery only accepts explicit VK playlists and YouTube single video URLs',()=>{
 assert.equal(playlistPage('https://vkvideo.ru/playlist/-12_3/video-12_4'),'https://vkvideo.ru/playlist/-12_3');
 assert.equal(playlistPage('https://evil.test/playlist/-12_3'),null);
 assert.equal(playlistPage('https://vkvideo.ru/video-12_4'),null);
 assert.equal(videoPage('https://youtu.be/0123456789a'),'https://www.youtube.com/watch?v=0123456789a');
 assert.equal(videoPage('https://youtube.com/playlist?list=abc'),null);
 assert.equal(videoPage('https://youtube.com.evil.test/watch?v=0123456789a'),null);
});
test('rename updates every invited viewer index without changing permissions',async()=>{
 let updates;const D={ref:(_,path)=>path,get:async()=>({val:()=>({viewer:'ticket'})}),update:async(_,x)=>{updates=x}};
 await renameRoom(D,{},'r','owner','New');
 assert.deepEqual(updates,{'watch/r/name':'New','watchInvites/owner/r':'New','watchInvites/viewer/r':'New'});
});
import {streamThreshold,hlsArgs} from '../server/media/stream-video.mjs';
test('progressive download creates proper HLS segments with medium and large buffers',()=>{
 assert.equal(streamThreshold(100*1024**2),50*1024**2);
 assert.equal(streamThreshold(2*1024**3),100*1024**2);
 assert.equal(parseVideo('https://31-56-196-196.sslip.io/v/'+'a'.repeat(32)+'.m3u8').kind,'file');
 assert.ok(hlsArgs('/tmp','a'.repeat(32)).includes('event'));
});
