import {build} from 'esbuild';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const root=await fs.mkdtemp(path.join(os.tmpdir(),'ordinary-voice-fixture-'));
const entry=`
import assert from 'node:assert/strict';
import {VoiceSession} from './src/renderer/social/voice.ts';
import {writes,delayNextSet} from 'firebase/database';
class Track {
 kind='video';readyState='live';onended=null;stops=0;enabled=true;
 constructor(kind='video'){this.kind=kind}
 stop(){this.stops++;this.readyState='ended'}
 end(){this.readyState='ended';this.onended?.()}
}
class Stream {
 constructor(tracks){this.tracks=tracks}
 getTracks(){return this.tracks}
 getVideoTracks(){return this.tracks.filter(t=>t.kind==='video')}
 getAudioTracks(){return this.tracks.filter(t=>t.kind==='audio')}
}
const wait=()=>new Promise(r=>setImmediate(r));
const states=[];let camera,screens,mic,cameraCalls=0,screenCalls=0;
const originalNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator');
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{
 getUserMedia(request){if(request.audio)return mic();cameraCalls++;return camera()},
 getDisplayMedia(){screenCalls++;return screens()},
}}});
globalThis.MediaStream=Stream;
globalThis.window=globalThis;
globalThis.AudioContext=class{createMediaStreamSource(){return {connect(){},disconnect(){}}}createAnalyser(){return {fftSize:32,getByteTimeDomainData(){}}}async close(){}};
const create=()=>new VoiceSession('synthetic-gid','synthetic-cid','synthetic-uid','Fixture',s=>states.push(s),{iceServers:[],turn:false});
const current=()=>states.at(-1)?.video??null;
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
try{
 const ms=create(),oldMic=new Track('audio');mic=()=>Promise.resolve(new Stream([oldMic]));await ms.start();
 const entered=deferred(),ack=deferred(),pendingMic=new Track('audio');
 const sender={track:oldMic,async replaceTrack(t){this.track=t;entered.resolve();await ack.promise;}};
 ms.peers.set('peer-fixture',{pc:{getSenders:()=>[sender],close(){}},uid:'peer-fixture',timer:0});
 mic=()=>Promise.resolve(new Stream([pendingMic]));const changing=ms.setMicDevice('new');await entered.promise;
 ms.setMuted(true);const enabledDuringMute=pendingMic.enabled;ack.resolve();await changing;
 const enabledAfterMute=pendingMic.enabled;ms.peers.clear();await ms.stop();
 assert.equal(enabledDuringMute,false,'MIC LEAK: sender accepted new track, setMuted does not disable pending microphone');
 assert.equal(enabledAfterMute,false,'new committed microphone remains enabled after user mute');
 const mixed=create(),mixedOld=new Track('audio');mic=()=>Promise.resolve(new Stream([mixedOld]));await mixed.start();
 const first=new Track('audio'),second=new Track('audio'),firstEntered=deferred(),firstAck=deferred();
 const mixedSender={track:mixedOld,async replaceTrack(t){this.track=t;if(t===first){firstEntered.resolve();await firstAck.promise;}}};
 mixed.peers.set('peer-fixture',{pc:{getSenders:()=>[mixedSender],close(){}},uid:'peer-fixture',timer:0});
 mic=()=>Promise.resolve(new Stream([first]));const firstChange=mixed.setMicDevice('first');await firstEntered.promise;
 mic=()=>Promise.resolve(new Stream([second]));const secondChange=mixed.setMicDevice('second');await wait();
 mixed.setDeafened(true);assert.equal(first.enabled,false);assert.equal(second.enabled,false);
 firstAck.resolve();assert.equal(await firstChange,false,'superseded ACK cannot commit obsolete microphone');assert.equal(await secondChange,true);assert.equal(mixedSender.track,second);assert.equal(first.readyState,'ended');assert.equal(second.enabled,false);
 mixed.setMuted(true);mixed.setDeafened(false);assert.equal(second.enabled,false);mixed.setMuted(false);assert.equal(second.enabled,true);
 const rollback=new Track('audio'),bad={track:second,async replaceTrack(t){if(t===rollback)throw Error('synthetic failure');this.track=t;}};
 mixed.peers.set('peer-fails',{pc:{getSenders:()=>[bad],close(){}},uid:'peer-fails',timer:0});
 mic=()=>Promise.resolve(new Stream([rollback]));assert.equal(await mixed.setMicDevice('rollback'),false);assert.equal(mixedSender.track,second);assert.equal(rollback.readyState,'ended');assert.equal(second.readyState,'live');
 const stopped=new Track('audio'),stopEntered=deferred(),stopAck=deferred();mixedSender.replaceTrack=async function(t){this.track=t;stopEntered.resolve();await stopAck.promise;};
 mic=()=>Promise.resolve(new Stream([stopped]));const stopChange=mixed.setMicDevice('stop');await stopEntered.promise;
 mixed.peers.clear();await mixed.stop();assert.equal(stopped.readyState,'ended');assert.equal(second.readyState,'ended');assert.equal(await stopChange,false,'STOP cancels wait before sender ACK');stopAck.resolve();await wait();assert.equal(stopped.enabled,false);
 const chooser=create(),chooserOld=new Track('audio');mic=()=>Promise.resolve(new Stream([chooserOld]));await chooser.start();
 const delayedMic=deferred(),oldChoice=new Track('audio'),newChoice=new Track('audio');mic=()=>delayedMic.promise;const older=chooser.setMicDevice('older');
 mic=()=>Promise.resolve(new Stream([newChoice]));assert.equal(await chooser.setMicDevice('newer'),true);delayedMic.resolve(new Stream([oldChoice]));assert.equal(await older,false);assert.equal(oldChoice.readyState,'ended');assert.equal(newChoice.readyState,'live');await chooser.stop();
 const failedLatest=create(),prior=new Track('audio');mic=()=>Promise.resolve(new Stream([prior]));await failedLatest.start();
 const staleCommit=new Track('audio'),staleEntered=deferred(),staleAck=deferred();
 const staleSender={track:prior,async replaceTrack(t){this.track=t;if(t===staleCommit){staleEntered.resolve();await staleAck.promise;}}};
 failedLatest.peers.set('peer-fixture',{pc:{getSenders:()=>[staleSender],close(){}},uid:'peer-fixture',timer:0});
 mic=()=>Promise.resolve(new Stream([staleCommit]));const staleOp=failedLatest.setMicDevice('obsolete');await staleEntered.promise;
 mic=()=>Promise.reject(Error('synthetic latest chooser failure'));await assert.rejects(failedLatest.setMicDevice('latest'));
 staleAck.resolve();assert.equal(await staleOp,false);assert.equal(staleSender.track,prior);assert.equal(staleCommit.readyState,'ended');assert.equal(prior.readyState,'live');failedLatest.peers.clear();await failedLatest.stop();
 const timeout=create(),timeoutOld=new Track('audio'),timeoutNew=new Track('audio'),timeoutQueued=new Track('audio');mic=()=>Promise.resolve(new Stream([timeoutOld]));await timeout.start();
 const timeoutEntered=deferred(),timeoutAck=deferred();const timeoutSender={track:timeoutOld,async replaceTrack(t){if(t===timeoutNew){timeoutEntered.resolve();await timeoutAck.promise;}this.track=t;}};
 timeout.peers.set('peer-fixture',{pc:{getSenders:()=>[timeoutSender],close(){}},uid:'peer-fixture',timer:0,cand:{}});
 mic=()=>Promise.resolve(new Stream([timeoutNew]));const blockedMic=timeout.setMicDevice('blocked');await timeoutEntered.promise;
 mic=()=>Promise.resolve(new Stream([timeoutQueued]));const queuedMic=timeout.setMicDevice('queued');await wait();
 // The actual five-second transaction deadline expires while sender is blocked.
 assert.equal(await blockedMic,false);assert.equal(await queuedMic,false);
 for(const t of [timeoutOld,timeoutNew,timeoutQueued]){assert.equal(t.readyState,'ended');assert.equal(t.enabled,false);}
 assert.match(states.at(-1)?.micError??'',/Микрофон|микрофон/);timeoutAck.resolve();await wait();assert.equal(timeoutSender.track,timeoutNew);assert.equal(timeoutNew.enabled,false);assert.equal(timeoutNew.readyState,'ended');
 timeout.peers.clear();await timeout.stop();
 const s=create();
 let cam=deferred(),oldCam=new Track(),newScreen=new Track();
 camera=()=>cam.promise;screens=()=>Promise.resolve(new Stream([newScreen]));
 const pending=s.setVideo('camera');await s.setVideo('screen');cam.resolve(new Stream([oldCam]));await pending;
 assert.equal(current(),'screen');assert.equal(oldCam.stops,1);assert.equal(newScreen.stops,0);
 const freshCam=new Track();camera=()=>Promise.resolve(new Stream([freshCam]));await s.setVideo('camera');
 const oldEnded=freshCam.onended,newerScreen=new Track();screens=()=>Promise.resolve(new Stream([newerScreen]));
 await s.setVideo('screen');oldEnded();await wait();assert.equal(current(),'screen');
 assert.equal(newerScreen.stops,0);
 cam=deferred();const nextCam=new Track();camera=()=>cam.promise;
 const waiting=s.setVideo('camera');newerScreen.end();await wait();assert.equal(current(),null);
 cam.resolve(new Stream([nextCam]));await waiting;assert.equal(current(),'camera');
 await s.setVideo(null);assert.equal(current(),null);
 let permitted=false;const callsBefore=cameraCalls;
 await s.setVideo('camera',undefined,()=>permitted);assert.equal(cameraCalls,callsBefore);
 permitted=true;cam=deferred();camera=()=>cam.promise;const stale=new Track();
 const scoped=s.setVideo('camera',undefined,()=>permitted);permitted=false;cam.resolve(new Stream([stale]));await scoped;
 assert.equal(stale.stops,1);assert.equal(current(),null);
 const blocked=deferred(),committed=new Track();camera=()=>Promise.resolve(new Stream([committed]));
 delayNextSet(blocked.promise);const publishing=s.setVideo('camera');await wait();assert.equal(current(),'camera');
 const stopping=s.setVideo(null);assert.equal(committed.stops,1);assert.equal(current(),null,'STOP cannot wait for an old server acknowledgement');
 blocked.resolve();await publishing;await stopping;
 const screenDeferred=deferred(),single=new Track();screens=()=>screenDeferred.promise;
 const screenBefore=screenCalls,one=s.setVideo('screen');await s.setVideo('screen');
 assert.equal(screenCalls,screenBefore+1);screenDeferred.resolve(new Stream([single]));await one;assert.equal(current(),'screen');
 cam=deferred();camera=()=>cam.promise;const late=new Track();const afterStop=s.setVideo('camera');await s.stop();
 cam.resolve(new Stream([late]));await afterStop;assert.equal(late.stops,1);assert.equal(single.stops,1);
 assert.ok(writes.every(x=>typeof x.path==='string'&&x.path.startsWith('voice/synthetic-gid/synthetic-cid/synthetic-uid')));
 console.log('ACTUAL ordinary VoiceSession mic mute/deafen/stale chooser/serialized sender rollback/deadline/STOP and setVideo entrypoint: stale camera denied; screen wins; ended owner; stop/hide consent; duplicate screen chooser; no real media/network: PASS');
}finally{if(originalNavigator)Object.defineProperty(globalThis,'navigator',originalNavigator);delete globalThis.MediaStream;delete globalThis.AudioContext;delete globalThis.window;}
`;
try{
 const file=path.join(root,'entry.mjs');
 await build({stdin:{contents:entry,resolveDir:process.cwd(),sourcefile:'ordinary-voice-entry.ts'},bundle:true,format:'esm',platform:'node',outfile:file,logLevel:'error',plugins:[{name:'synthetic-media-transport',setup(b){
 const stubs={
 'firebase/database':`export const writes=[];let delay=null;export const delayNextSet=p=>{delay=p};export const ref=(_,path)=>({path});export const set=async(r,v)=>{writes.push({path:r.path,v});const pending=delay;delay=null;if(pending)await pending};export const remove=async(r)=>{writes.push({path:r.path,v:null})};export const get=async()=>({forEach(){},child(){return {val:()=>1}}});export const serverTimestamp=()=>1;export const onDisconnect=()=>({cancel:async()=>undefined,remove:async()=>undefined});export const onChildAdded=()=>()=>{};export const onChildChanged=()=>()=>{};export const onChildRemoved=()=>()=>{};export const push=async()=>undefined;`,
 './firebase':`export const rtdb={};`,
 './screenNative':`export const needsNativeScreen=()=>false;export const nativeScreenTrack=async()=>{throw Error('not Android fixture')};`,
 './model':`export const isInitiator=()=>false;`,
 './audioDevices':`export const loadAudioPrefs=()=>({camera:'',mic:'',speaker:''});export const setSink=async()=>undefined;`,
 };
 b.onResolve({filter:/.*/},args=>Object.hasOwn(stubs,args.path)?{path:args.path,namespace:'synthetic'}:undefined);
 b.onLoad({filter:/.*/,namespace:'synthetic'},args=>({contents:stubs[args.path],loader:'js'}));
 }}]});
 await import(pathToFileURL(file));
}finally{await fs.rm(root,{recursive:true,force:true});}
