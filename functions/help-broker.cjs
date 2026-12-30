'use strict';
/** DORMANT: deliberately not imported/exported by deployed index.cjs. No network or SDK initialization. */
const {randomBytes,createPublicKey,verify}=require('node:crypto');
const DOMAIN='timor-help-broker/v1', TARGET='launcher-window';
const DEVICE_TTL=30*60*1000, BEAT=5000, REQUEST=30_000, SESSION=10*60*1000, CHALLENGE=30_000, RETAIN=60*60*1000, SURFACE_TTL=1800;
const id=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(s);
const nonce=()=>randomBytes(16).toString('hex');
const plain=x=>!!x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const exact=(x,keys)=>plain(x)&&Object.keys(x).sort().join(',')===keys.slice().sort().join(',');
const b64=(x,n)=>typeof x==='string'&&x.length<200&&/^[A-Za-z0-9_-]+$/.test(x)&&Buffer.from(x,'base64url').length===n&&Buffer.from(x,'base64url').toString('base64url')===x;
function publicJwk(x){return exact(x,['kty','crv','x','y'])&&x.kty==='EC'&&x.crv==='P-256'&&b64(x.x,32)&&b64(x.y,32)?{kty:'EC',crv:'P-256',x:x.x,y:x.y}:null;}
function canonical(x){if(x===null||typeof x==='boolean'||typeof x==='string'||Number.isSafeInteger(x))return JSON.stringify(x);if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';if(!plain(x))throw Error('invalid canonical data');return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';}
function signedBytes(x){return Buffer.from(canonical(x),'utf8');}
function verifyProof(jwk,body,sig){try{return !!publicJwk(jwk)&&b64(sig,64)&&verify('sha256',signedBytes(body),{key:createPublicKey({key:jwk,format:'jwk'}),dsaEncoding:'ieee-p1363'},Buffer.from(sig,'base64url'));}catch{return false;}}
const registration=(uid,challenge,challengeNonce,key)=>[DOMAIN,'register',uid,challenge,challengeNonce,key];
const command=(uid,device,generation,seq,at,op,payload)=>[DOMAIN,'command',uid,device,generation,seq,at,op,payload];
const fail=(code='permission-denied')=>{const e=Error('Help request rejected');e.code=code;throw e;};
const fresh=(t,now,ttl=BEAT)=>Number.isSafeInteger(t)&&t<=now&&now-t<ttl;
const deviceAlive=(d,now)=>d&&!d.revoked&&Number.isSafeInteger(d.expiresAt)&&d.expiresAt>now&&fresh(d.lastBeat,now);
const sessionAlive=(s,now)=>s&&['requested','helper-accepted','active','paused'].includes(s.phase)&&Number.isSafeInteger(s.expiresAt)&&s.expiresAt>now&&(!['active','paused'].includes(s.phase)||(fresh(s.hostHeartbeat,now)&&fresh(s.helperHeartbeat,now)));
const scopeOf=s=>({request:s.request,generation:s.generation,hostUid:s.hostUid,hostDevice:s.hostDevice,helperUid:s.helperUid,helperDevice:s.helperDevice,target:TARGET});
const snapshot=s=>({scope:scopeOf(s),phase:s.phase,expiresAt:s.expiresAt,hostHeartbeat:s.hostHeartbeat,helperHeartbeat:s.helperHeartbeat,...(s.reason?{reason:s.reason}:{})});
const OPS=new Set(['touch','availability','request','current','read','accept','consent','heartbeat','pause','resume','stop','action','deviceClose']);
const TILES=new Set(['launcher','minecraft','java','connection']);
const surfaceValid=x=>exact(x,['selected','marker'])&&[x.selected,x.marker].every(t=>t===null||TILES.has(t));
const scopePayload=p=>exact(p,['request','generation'])&&id(p.request)&&id(p.generation);
const actionValid=p=>exact(p,['request','generation','tile','operation'])&&id(p.request)&&id(p.generation)&&TILES.has(p.tile)&&['highlight','choose'].includes(p.operation);
const payloadValid=(op,p)=>['touch','availability','current','deviceClose'].includes(op)?exact(p,[]):op==='request'?exact(p,['ownerUid'])&&id(p.ownerUid):op==='action'?actionValid(p):op==='heartbeat'?(scopePayload(p)||(exact(p,['request','generation','surface'])&&id(p.request)&&id(p.generation)&&surfaceValid(p.surface))):scopePayload(p);
/** Use actual Firebase Admin instances only when deliberately registered after independent review.
 * `enabled` is false by default; no callable/HTTP route is exported from production.
 * No raw views/screenshots/keys/clipboard/OS commands ever enter this broker. */
function createHelpBroker({auth,firestore,serverTimestamp,pinnedOwnerUid,enabled=false,clock=()=>Date.now(),peerGuard=null,requireTrustedPeer=false}){
 if(!id(pinnedOwnerUid)||!auth||!firestore||typeof serverTimestamp!=='function'||requireTrustedPeer&&typeof peerGuard!=='function')throw Error('trusted broker configuration required');
 // A real service must supply a current Auth/deletion proof for the other
 // exact device account. Legacy offline fixtures remain nonproduction only.
 const peerCurrent=async(device,uid)=>{if(!device||device.uid!==uid||!Number.isSafeInteger(device.authTime)||device.authTime<=0)return false;
  if(!peerGuard)return !requireTrustedPeer;
  try{return await peerGuard({uid,authTime:device.authTime})===true;}catch{return false;}
 };
 const doc=(c,k)=>firestore.doc(`${c}/${k}`), devices=k=>doc('helpBrokerDevices',k), sessions=k=>doc('helpBrokerSessions',k), rates=k=>doc('helpBrokerRate',k), challenges=k=>doc('helpBrokerChallenges',k), ownerLease=doc('helpBrokerOwner','current');
 const get=async(tx,ref)=>{const s=await tx.get(ref);return s.exists?s.data():null;};
 async function principal(req){
  if(!enabled)fail('failed-precondition');
  const bearer=req?.rawRequest?.headers?.authorization;if(typeof bearer!=='string'||bearer.length>8192||!bearer.startsWith('Bearer '))fail('unauthenticated');
  const token=await auth.verifyIdToken(bearer.slice(7),true).catch(()=>null);
  if(!token||!id(token.uid)||req.auth?.uid!==token.uid||token.email_verified!==true||!Number.isSafeInteger(token.auth_time)||token.auth_time<=0||token.auth_time*1000>clock()||!Number.isSafeInteger(token.exp)||token.exp*1000<=clock())fail('unauthenticated');
  return {uid:token.uid,authTime:token.auth_time};
 }
 async function gate(tx,uid){
  const deleted=await get(tx,doc('deletedAccounts',uid)),pin=await get(tx,doc('gate','main'));
  if(deleted)fail();if(pin?.on===true&&uid!==pinnedOwnerUid){const ok=await get(tx,doc('gateOk',uid));if(!ok||ok.pin!==pin.pin)fail();}
 }
 async function friendship(tx,a,b){const key=[a,b].sort().join('_'),f=await get(tx,doc('friendships',key));if(!f||f.status!=='accepted'||!Array.isArray(f.users)||f.users.length!==2||f.users[0]!==[a,b].sort()[0]||f.users[1]!==[a,b].sort()[1])fail();return key;}
 async function issue(req,p){
  const key=publicJwk(req.data.publicKey);if(!exact(req.data,['action','publicKey'])||!key)fail('invalid-argument');
  const challenge=nonce(),value=nonce();let expiresAt=0;await firestore.runTransaction(async tx=>{
   const now=clock();expiresAt=now+CHALLENGE;await gate(tx,p.uid);const rate=await get(tx,rates(p.uid));if(rate&&fresh(rate.registrationAt,now,10_000))fail('resource-exhausted');
   tx.set(rates(p.uid),{registrationAt:now,purgeAfter:Math.max(rate?.purgeAfter??0,now+RETAIN)},{merge:true});tx.create(challenges(challenge),{uid:p.uid,authTime:p.authTime,key,value,expiresAt,purgeAfter:expiresAt+5*60*1000});
  });return {challenge,nonce:value,expiresAt};
 }
 async function register(req,p){
  const x=req.data;if(!exact(x,['action','challenge','signature'])||!id(x.challenge)||!b64(x.signature,64))fail('invalid-argument');
  const device=nonce(),generation=nonce();let expiresAt=0;await firestore.runTransaction(async tx=>{
   const now=clock();expiresAt=now+DEVICE_TTL;await gate(tx,p.uid);const c=await get(tx,challenges(x.challenge));if(!c||c.uid!==p.uid||c.authTime!==p.authTime||c.expiresAt<=now||!verifyProof(c.key,registration(p.uid,x.challenge,c.value,c.key),x.signature))fail();
   tx.delete(challenges(x.challenge));tx.create(devices(device),{uid:p.uid,authTime:p.authTime,key:c.key,generation,seq:0,lastBeat:now,expiresAt,purgeAfter:expiresAt+RETAIN,revoked:false,activeRequest:null});
  });return {device,generation,expiresAt,ownerUid:pinnedOwnerUid};
 }
 async function signed(req,p){
  const x=req.data;if(!exact(x,['action','op','device','generation','seq','at','payload','signature'])||!OPS.has(x.op)||!id(x.device)||!id(x.generation)||!Number.isSafeInteger(x.seq)||x.seq<1||!Number.isSafeInteger(x.at)||!payloadValid(x.op,x.payload)||!b64(x.signature,64))fail('invalid-argument');
  const started=clock();if(Math.abs(started-x.at)>10_000||canonical(x.payload).length>1024)fail('invalid-argument');
  return firestore.runTransaction(async tx=>{
   const now=clock();if(now<started||Math.abs(now-x.at)>10_000)fail('invalid-argument');
   const dr=devices(x.device);await gate(tx,p.uid);const d=await get(tx,dr);
   if(!d||d.revoked||d.uid!==p.uid||d.authTime!==p.authTime||d.generation!==x.generation||d.expiresAt<=now||x.seq!==d.seq+1||!verifyProof(d.key,command(p.uid,x.device,x.generation,x.seq,x.at,x.op,x.payload),x.signature))fail();
   if(fresh(d.lastCommandAt,now,20))fail('resource-exhausted');
   const patch={seq:x.seq,lastBeat:now,lastCommandAt:now};
   // Owner discovery/heartbeat renews availability atomically in the SAME command.
   // No separate availability call is needed in the poll loop.
   const reply=(out={})=>{if(p.uid===pinnedOwnerUid&&['current','heartbeat'].includes(x.op))tx.set(ownerLease,{uid:p.uid,device:x.device,generation:d.generation,expiresAt:now+BEAT,purgeAfter:now+BEAT+10*60*1000});tx.update(dr,patch);return out;};
   if(x.op==='touch'||x.op==='availability'||x.op==='deviceClose'){
    if(!exact(x.payload,[]))fail('invalid-argument');
    if(x.op==='availability'){if(p.uid!==pinnedOwnerUid)fail();tx.set(ownerLease,{uid:p.uid,device:x.device,generation:d.generation,expiresAt:now+BEAT,purgeAfter:now+BEAT+10*60*1000});}
    if(x.op==='deviceClose'){patch.revoked=true;patch.activeRequest=null;patch.expiresAt=now;patch.purgeAfter=now+RETAIN;if(d.activeRequest){const s=await get(tx,sessions(d.activeRequest));if(s&&[s.hostDevice,s.helperDevice].includes(x.device))tx.update(sessions(d.activeRequest),{phase:'ended',reason:'device closed',expiresAt:now,purgeAfter:now+RETAIN,pendingAction:null,surface:null});}}
    return reply({ok:true});
   }
   if(x.op==='request'){
    if(!exact(x.payload,['ownerUid'])||x.payload.ownerUid!==pinnedOwnerUid||p.uid===pinnedOwnerUid)fail();
    const lease=await get(tx,ownerLease);if(!lease||lease.uid!==pinnedOwnerUid||lease.expiresAt<=now)fail('unavailable');
    const owner=await get(tx,devices(lease.device));if(!deviceAlive(owner,now)||owner.uid!==pinnedOwnerUid||owner.generation!==lease.generation||!await peerCurrent(owner,pinnedOwnerUid))fail('unavailable');
    await gate(tx,pinnedOwnerUid);const chat=await friendship(tx,p.uid,pinnedOwnerUid),rate=await get(tx,rates(p.uid));
    const prior=d.activeRequest?await get(tx,sessions(d.activeRequest)):null,other=owner.activeRequest?await get(tx,sessions(owner.activeRequest)):null;
    if(sessionAlive(prior,now)||sessionAlive(other,now)||(rate&&fresh(rate.requestAt,now,30_000)))fail('resource-exhausted');
    const request=nonce(),generation=nonce(),s={request,generation,hostUid:p.uid,hostDevice:x.device,hostDeviceGeneration:d.generation,helperUid:pinnedOwnerUid,helperDevice:lease.device,helperDeviceGeneration:owner.generation,target:TARGET,phase:'requested',createdAt:now,expiresAt:now+REQUEST,purgeAfter:now+REQUEST+RETAIN,hostHeartbeat:now,helperHeartbeat:now,actionSeq:0,pendingAction:null,surface:null,surfaceSeq:0};
    tx.create(sessions(request),s);patch.activeRequest=request;tx.update(devices(lease.device),{activeRequest:request});tx.set(rates(p.uid),{requestAt:now,purgeAfter:Math.max(rate?.purgeAfter??0,now+RETAIN)},{merge:true});
    // Fixed private chat notice from the authenticated requester; no token, endpoint or URL in chat.
    tx.create(firestore.doc(`chats/${chat}/messages/help-${request}`),{from:p.uid,text:'Запрашивает у вас помощь в окне лаунчера. Откройте раздел помощи; доступ пока не предоставлен.',at:serverTimestamp()});
    return reply(snapshot(s));
   }
   if(x.op==='current'&&!exact(x.payload,[]))fail('invalid-argument');
   if(x.op!=='current'&&!payloadValid(x.op,x.payload))fail('invalid-argument');
   const request=x.op==='current'?d.activeRequest:x.payload.request;if(!request){if(x.op==='current')return reply({none:true});fail();}
   const sr=sessions(request),s=await get(tx,sr);if(!s||(x.op!=='current'&&s.generation!==x.payload.generation)||s.target!==TARGET||s.helperUid!==pinnedOwnerUid||d.activeRequest!==s.request)fail();
   const host=p.uid===s.hostUid&&x.device===s.hostDevice&&d.generation===s.hostDeviceGeneration,helper=p.uid===s.helperUid&&x.device===s.helperDevice&&d.generation===s.helperDeviceGeneration;
   if(!host&&!helper)fail();const otherDevice=await get(tx,devices(host?s.helperDevice:s.hostDevice));
   const otherUid=host?s.helperUid:s.hostUid,otherGeneration=host?s.helperDeviceGeneration:s.hostDeviceGeneration;
   if(x.op==='stop') {tx.update(sr,{phase:'ended',reason:'stopped',expiresAt:now,purgeAfter:now+RETAIN,pendingAction:null,surface:null});patch.activeRequest=null;return reply({ok:true});}
   // Recheck both the selected account's data gate/friendship and the exact
   // registered peer's current Auth epoch before releasing any semantic hint.
   // A revoked/unknown peer terminates this session. No broad account lookup.
   let peerAllowed=false;try{await gate(tx,otherUid);await friendship(tx,s.hostUid,s.helperUid);peerAllowed=await peerCurrent(otherDevice,otherUid);}catch{/* missing/unconfirmed peer proof: end, never release */}
   if(!peerAllowed||!sessionAlive(s,now)||!deviceAlive(otherDevice,now)||otherDevice.uid!==otherUid||otherDevice.generation!==otherGeneration||otherDevice.activeRequest!==s.request){tx.update(sr,{phase:'ended',reason:'expired',expiresAt:now,purgeAfter:now+RETAIN,pendingAction:null,surface:null});patch.activeRequest=null;return reply({ended:true});}
   let next={...s};
   switch(x.op){
    case 'current':case 'read':break;
    case 'accept':if(!helper||s.phase!=='requested')fail();next.phase='helper-accepted';next.expiresAt=now+REQUEST;next.helperHeartbeat=now;break;
    case 'consent':if(!host||s.phase!=='helper-accepted')fail();next.phase='active';next.expiresAt=now+SESSION;next.hostHeartbeat=now;next.helperHeartbeat=otherDevice.lastBeat;break;
    case 'heartbeat':if(!['requested','helper-accepted','active','paused'].includes(s.phase))fail();next[host?'hostHeartbeat':'helperHeartbeat']=now;
     // Exact declarative tile state only. No raw image, text, coordinates, keys or system input.
     if(Object.hasOwn(x.payload,'surface')){if(!host||s.phase!=='active'||!surfaceValid(x.payload.surface))fail();next.surfaceSeq=(Number.isSafeInteger(s.surfaceSeq)?s.surfaceSeq:0)+1;next.surface={sequence:next.surfaceSeq,selected:x.payload.surface.selected,marker:x.payload.surface.marker,at:now,expiresAt:now+SURFACE_TTL};}break;
    case 'pause':if(!host||s.phase!=='active')fail();next.phase='paused';next.pendingAction=null;next.surface=null;next.hostHeartbeat=now;break;
    case 'resume':if(!host||s.phase!=='paused')fail();next.phase='active';next.pendingAction=null;next.surface=null;next.hostHeartbeat=now;break;
    case 'action':if(!helper||s.phase!=='active'||fresh(s.lastActionAt,now,250))fail();next.lastActionAt=now;next.actionSeq=s.actionSeq+1;next.pendingAction={sequence:next.actionSeq,tile:x.payload.tile,operation:x.payload.operation,at:now,expiresAt:now+1000};break;
    default:fail();
   }
   // One bounded semantic action, not raw keyboard/mouse or executable content; only exact host gets it once.
   const a=next.pendingAction;
   const action=host&&next.phase==='active'&&exact(a,['sequence','tile','operation','at','expiresAt'])&&Number.isSafeInteger(a.sequence)&&a.sequence>0&&TILES.has(a.tile)&&['highlight','choose'].includes(a.operation)&&Number.isSafeInteger(a.at)&&a.at<=now&&Number.isSafeInteger(a.expiresAt)&&a.expiresAt>now&&a.expiresAt<=a.at+1000?{sequence:a.sequence,tile:a.tile,operation:a.operation,at:a.at,expiresAt:a.expiresAt,scope:scopeOf(next)}:null;
   if(action||(a&&(!Number.isSafeInteger(a.expiresAt)||a.expiresAt<=now)))next.pendingAction=null;
   next.purgeAfter=next.expiresAt+RETAIN;
   const v=next.surface;if(v&&(!exact(v,['sequence','selected','marker','at','expiresAt'])||!surfaceValid({selected:v.selected,marker:v.marker})||!Number.isSafeInteger(v.sequence)||v.sequence<1||!Number.isSafeInteger(v.at)||v.at>now||!Number.isSafeInteger(v.expiresAt)||v.expiresAt<=now||v.expiresAt>v.at+SURFACE_TTL||next.phase!=='active'))next.surface=null;
   // Only the exact helper receives a short-lived declarative view, fixed fields only, never host pixels.
   const surface=helper&&next.phase==='active'&&next.surface?{sequence:next.surface.sequence,selected:next.surface.selected,marker:next.surface.marker,at:next.surface.at,expiresAt:next.surface.expiresAt,scope:scopeOf(next)}:null;
   tx.set(sr,next);return reply({...snapshot(next),...(action?{action}:{}),...(surface?{surface}:{})});
  });
 }
 return async function handle(request){const p=await principal(request);if(!plain(request.data))fail('invalid-argument');if(request.data.action==='issueDevice')return issue(request,p);if(request.data.action==='registerDevice')return register(request,p);if(request.data.action==='command')return signed(request,p);fail('invalid-argument');};
}
module.exports={createHelpBroker,canonical,publicJwk,verifyProof,registration,command};
