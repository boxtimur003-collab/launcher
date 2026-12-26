import {useSyncExternalStore} from 'react';
// No Firebase, credentials, or real account are loaded. The public owner email
// literal only exercises the same production verified-owner check; all other
// values are synthetic and never displayed or transmitted.
const owner={uid:'synthetic-owner',email:'boxtimur003@gmail.com',emailVerified:true};
const udp='turn:31.56.196.196:3478?transport=udp',tcp='turn:31.56.196.196:3478?transport=tcp';
const makeCloud=(urls:string[])=>({urls,username:'synthetic-only',credential:'synthetic-only'});
let state={isAdmin:true,account:{...owner},user:{...owner},cloud:makeCloud([udp,tcp])};
const listeners=new Set<()=>void>();
const subscribe=(fn:()=>void)=>{listeners.add(fn);return()=>listeners.delete(fn)};
export const current=()=>state;
export const auth={get currentUser(){return state.user}};
export const useTurn=()=>useSyncExternalStore(subscribe,current,current);
const publish=()=>{for(const fn of listeners)fn()};
export const revoke=()=>{state={...state,user:{...owner,uid:'synthetic-other'}};publish()};
export const restore=()=>{state={isAdmin:true,account:{...owner},user:{...owner},cloud:makeCloud([udp,tcp])};publish()};
export const onlyUDP=()=>{state={...state,cloud:makeCloud([udp])};publish()};
export const onlyTCP=()=>{state={...state,cloud:makeCloud([tcp])};publish()};
type Transport='udp'|'tcp'|'all';
type Summary={transport:Transport;mode:'ok'|'no-relay'|'hanging';peers:number;closed:number;channels:number;channelClosed:number;sends:number};
const summaries:Summary[]=[];
let group:{summary:Summary;peers:FakePeer[];channels:FakeChannel[]}|null=null,hangNext=false;
export const hang=()=>{hangNext=true};
export const snapshot=()=>summaries.map(s=>({...s}));
class FakeChannel {
 readyState='connecting';closed=false;onopen:any=null;onmessage:any=null;onerror:any=null;onclose:any=null;
 constructor(private g:NonNullable<typeof group>){g.channels.push(this);g.summary.channels++}
 send(data:string){const g=this.g;g.summary.sends++;const other=g.channels[1-g.channels.indexOf(this)];queueMicrotask(()=>{if(!other.closed)other.onmessage?.({data})})}
 close(){if(this.closed)return;this.closed=true;this.readyState='closed';this.g.summary.channelClosed++}
}
class FakePeer {
 onicecandidate:any=null;onicecandidateerror:any=null;onicegatheringstatechange:any=null;onconnectionstatechange:any=null;ondatachannel:any=null;closed=false;iceGatheringState='new';connectionState='new';
 private g:NonNullable<typeof group>;private i:number;
 constructor(cfg:RTCConfiguration){
  // The actual constructor receives the chosen production configuration but
  // the fake backend has no socket or RTCPeerConnection and stores no URLs/secret.
  if(cfg.iceTransportPolicy!=='relay'||cfg.iceServers?.length!==1)throw Error('non-relay fixture request');
  const raw=cfg.iceServers[0].urls,urls=Array.isArray(raw)?raw:[raw];
  if(!urls.length||urls.some(s=>s!==udp&&s!==tcp))throw Error('unexpected fixture URL');
  const transport:Transport=urls.length===2?'all':urls[0]===udp?'udp':'tcp';
  if(!group||group.peers.length>=2){
   const summary:Summary={transport,mode:hangNext?'hanging':transport==='udp'?'no-relay':'ok',peers:0,closed:0,channels:0,channelClosed:0,sends:0};
   hangNext=false;summaries.push(summary);group={summary,peers:[],channels:[]};
  }
  if(group.summary.transport!==transport)throw Error('mixed paths in one test');
  this.g=group;this.i=group.peers.length;group.peers.push(this);group.summary.peers++;
 }
 createDataChannel(){return new FakeChannel(this.g)}
 async createOffer(){return {type:'offer',sdp:''}}
 async createAnswer(){return {type:'answer',sdp:''}}
 async setLocalDescription(){
  if(this.closed||this.g.summary.mode==='hanging')return;
  if(this.g.summary.mode==='no-relay')this.onicecandidateerror?.({errorCode:701,get url(){throw Error('must not inspect URL')},get errorText(){throw Error('must not inspect errorText')}});
  else this.onicecandidate?.({candidate:{type:'relay',candidate:'x typ relay'}});
  this.onicecandidate?.({candidate:null});
 }
 async setRemoteDescription(){
  if(this.i===0&&!this.closed&&this.g.summary.mode==='ok'){
   const channel=new FakeChannel(this.g);this.g.peers[1].ondatachannel?.({channel});
   for(const c of this.g.channels){c.readyState='open';c.onopen?.()}
  }
 }
 async addIceCandidate(c:unknown){if((c as {type:string}).type!=='relay')throw Error('not relay')}
 close(){if(this.closed)return;this.closed=true;this.g.summary.closed++}
}
Object.defineProperty(globalThis,'RTCPeerConnection',{value:FakePeer,configurable:false,writable:false});
Object.defineProperty(globalThis,'__qaSnapshot',{value:snapshot});
