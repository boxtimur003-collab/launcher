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
 kind='video';readyState='live';onended=null;stops=0;
 stop(){this.stops++;this.readyState='ended'}
 end(){this.readyState='ended';this.onended?.()}
}
class Stream {
 constructor(tracks){this.tracks=tracks}
 getTracks(){return this.tracks}
 getVideoTracks(){return this.tracks.filter(t=>t.kind==='video')}
}
const wait=()=>new Promise(r=>setImmediate(r));
const states=[];let camera,screens,cameraCalls=0,screenCalls=0;
const originalNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator');
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{
 getUserMedia(){cameraCalls++;return camera()},
 getDisplayMedia(){screenCalls++;return screens()},
}}});
globalThis.MediaStream=Stream;
const create=()=>new VoiceSession('synthetic-gid','synthetic-cid','synthetic-uid','Fixture',s=>states.push(s),{iceServers:[],turn:false});
const current=()=>states.at(-1)?.video??null;
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
try{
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
 console.log('ACTUAL ordinary VoiceSession.setVideo entrypoint: stale camera denied; screen wins; ended owner; stop/hide consent; duplicate screen chooser; no real media/network: PASS');
}finally{if(originalNavigator)Object.defineProperty(globalThis,'navigator',originalNavigator);delete globalThis.MediaStream;}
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
