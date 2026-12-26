'use strict';
/** Bounded admission after current token verification. A lease-shaped packet is
 * not authority: the signed broker still validates exact device/session/key.
 * No client timestamp controls rate windows. */
const TOTAL_PER_MIN=360,LEASE_PER_MIN=300,MUTATION_PER_MIN=60,ENROLL_PER_MIN=6,MAX_UID_BUCKETS=1024;
const TILES=new Set(['launcher','minecraft','java','connection']);
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const exact=(v,ks)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Reflect.ownKeys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k)&&Object.getOwnPropertyDescriptor(v,k).enumerable&&Object.hasOwn(Object.getOwnPropertyDescriptor(v,k),'value'));
const scope=p=>exact(p,['request','generation'])&&id(p.request)&&id(p.generation);
function isLeaseCommand(data){
 if(!exact(data,['action','op','device','generation','seq','at','payload','signature'])||data.action!=='command'||!id(data.device)||!id(data.generation)||!Number.isSafeInteger(data.seq)||data.seq<1||!Number.isSafeInteger(data.at)||data.at<0||typeof data.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(data.signature))return false;
 if(data.op==='current')return exact(data.payload,[]);
 if(data.op!=='heartbeat')return false;
 const p=data.payload;
 return scope(p)||(exact(p,['request','generation','surface'])&&id(p.request)&&id(p.generation)&&exact(p.surface,['selected','marker'])&&[p.surface.selected,p.surface.marker].every(t=>t===null||TILES.has(t)));
}
function createUidAdmission(){
 const callers=new Map();
 function bucket(){return{start:0,count:0};}
 function available(b,limit,at){if(at<b.start||at-b.start>=60000){b.start=at;b.count=0;}return b.count<limit;}
 return (uid,route,data,at)=>{
  if(!id(uid)||!Number.isSafeInteger(at)||at<=0||!['/v1/help-broker','/v1/owner-enrollment'].includes(route))return false;
  for(const [k,v] of callers)if(at-v.last>=60000)callers.delete(k);
  let b=callers.get(uid);if(!b){if(callers.size>=MAX_UID_BUCKETS)return false;b={all:bucket(),lease:bucket(),mutation:bucket(),enroll:bucket(),last:at};callers.set(uid,b);}b.last=at;
  const lease=route==='/v1/help-broker'&&isLeaseCommand(data),enroll=route==='/v1/owner-enrollment';
  const checks=[[b.all,TOTAL_PER_MIN],[lease?b.lease:b.mutation,lease?LEASE_PER_MIN:MUTATION_PER_MIN]];
  if(enroll)checks.push([b.enroll,ENROLL_PER_MIN]);
  if(!checks.every(([bucket,limit])=>available(bucket,limit,at)))return false;
  for(const [bucket] of checks)bucket.count++;return true;
 };
}
module.exports={TOTAL_PER_MIN,LEASE_PER_MIN,MUTATION_PER_MIN,ENROLL_PER_MIN,isLeaseCommand,createUidAdmission};
