'use strict';
// Synthetic feasibility only: no route, credential, Firebase SDK or product wiring.
// Caller is a trusted service boundary, never a renderer or HTTP body.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {DatabaseSync}=require('node:sqlite');
const {createHash,randomBytes}=require('node:crypto');
const {canonical,publicJwk,verifyProof,command,registration}=require('./help-broker.cjs');
const PRIVATE_HELP_LEDGER_READY=false;
const deny=()=>Error('Private help ledger unavailable');
const exact=(x,keys)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===keys.slice().sort().join(',');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const uid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x)&&x!=='timor-worker-v1'&&!/^__.*__$/.test(x);
const n=x=>Number.isSafeInteger(x)&&x>0;
const seq=x=>Number.isSafeInteger(x)&&x>=0;
const hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
const PIN=['v','ownerUid','googleSubjectSha256','createdAt'];
const SCOPE=['request','generation','hostUid','hostDevice','helperUid','helperDevice','target'];
const phase=['requested','helper-accepted','active','paused'];
const tiles=['launcher','minecraft','java','connection'];
const tile=x=>x===null||tiles.includes(x);
const surfaceShape=x=>exact(x,['sequence','selected','marker','at','expiresAt'])&&n(x.sequence)&&tile(x.selected)&&tile(x.marker)&&n(x.at)&&n(x.expiresAt)&&x.expiresAt>x.at&&x.expiresAt<=x.at+1800;
const pinValid=x=>exact(x,PIN)&&x.v===1&&uid(x.ownerUid)&&hex(x.googleSubjectSha256)&&n(x.createdAt);
const sameScope=(a,b)=>exact(a,SCOPE)&&exact(b,SCOPE)&&SCOPE.every(k=>a[k]===b[k]);
const CS=['purpose','actor','key','nonceHash','expiresAt'];
const ACTOR=['verified','uid','role','authTime','googleSubjectSha256'];
const actorShape=a=>exact(a,ACTOR)&&a.verified===true&&uid(a.uid)&&n(a.authTime)&&(a.role==='helper'&&hex(a.googleSubjectSha256)||a.role==='host'&&a.googleSubjectSha256===null);
const DS=['uid','role','authTime','generation','key','seq','lastBeat','expiresAt'];
const stateValid=x=>{
 if(!exact(x,['v','revision','boot','counter','lastTime','pin','devices','session','challenges'])||x.v!==4||!seq(x.revision)||!seq(x.boot)||!seq(x.counter)||!n(x.lastTime)||(x.pin!==null&&(!pinValid(x.pin)||x.pin.createdAt>x.lastTime))||!x.devices||typeof x.devices!=='object'||Array.isArray(x.devices)||Object.keys(x.devices).length>32)return false;
 const pin=x.pin;
 if(!x.challenges||typeof x.challenges!=='object'||Array.isArray(x.challenges)||Object.keys(x.challenges).length>16)return false;
 for(const [id,c] of Object.entries(x.challenges)){
  if(!idValid(id,'c',x)||!exact(c,CS)||!['enroll','device'].includes(c.purpose)||!actorShape(c.actor)||!publicJwk(c.key)||!hex(c.nonceHash)||!n(c.expiresAt)||c.actor.authTime*1000>x.lastTime||c.expiresAt>c.actor.authTime*1000+(c.purpose==='enroll'?300000:900000))return false;
  if(c.purpose==='enroll'&&(pin!==null||c.actor.role!=='helper')||c.purpose==='device'&&(!pin||(c.actor.role==='helper'?c.actor.uid!==pin.ownerUid||c.actor.googleSubjectSha256!==pin.googleSubjectSha256:c.actor.uid===pin.ownerUid)))return false;
 }
 for(const [id,d] of Object.entries(x.devices)){
  if(!idValid(id,'d',x)||!exact(d,DS)||!uid(d.uid)||!['helper','host'].includes(d.role)||!pin||((d.role==='helper')!==(d.uid===pin.ownerUid))||!n(d.authTime)||d.authTime*1000>x.lastTime||!idValid(d.generation,'g',x)||!publicJwk(d.key)||!seq(d.seq)||!n(d.lastBeat)||d.lastBeat>x.lastTime||!n(d.expiresAt)||d.expiresAt>d.authTime*1000+900000)return false;
 }
 const s=x.session;
 if(s===null)return true;
 if(!exact(s,['scope','phase','expiresAt','actionSeq','lastActionAt','surfaceSeq','surface'])||!seq(s.surfaceSeq)||!seq(s.actionSeq)||!seq(s.lastActionAt)||s.lastActionAt>x.lastTime||!exact(s.scope,SCOPE)||!phase.includes(s.phase)||!n(s.expiresAt))return false;
 if(s.surface!==null&&(!surfaceShape(s.surface)||s.surface.sequence>s.surfaceSeq||s.surface.at>x.lastTime||s.phase!=='active'))return false;
 const r=s.scope,h=x.devices[r.hostDevice],o=x.devices[r.helperDevice];
 return !!pin&&r.target==='launcher-window'&&idValid(r.request,'r',x)&&idValid(r.generation,'s',x)&&h?.role==='host'&&o?.role==='helper'&&h.uid===r.hostUid&&o.uid===r.helperUid&&r.helperUid===pin.ownerUid&&s.expiresAt<=Math.min(h.expiresAt,o.expiresAt);
};
function idValid(v,prefix,s){if(typeof v!=='string')return false;const m=new RegExp('^'+prefix+'-([1-9][0-9]{0,15})-[a-f0-9]{16}$').exec(v);return !!m&&n(Number(m[1]))&&Number(m[1])<=s.counter;}
function nextId(s,p){if(!n(s.counter+1))throw deny();return p+'-'+(++s.counter)+'-'+randomBytes(8).toString('hex');}
function privatePath(directory){
 // Existing, caller-created disposable directory, not arbitrary product state.
 const tmp=fs.realpathSync(os.tmpdir()),dir=fs.realpathSync(directory),st=fs.lstatSync(directory);
 if(path.dirname(dir)!==tmp||!path.basename(dir).startsWith('timor-help-ledger-demo-')||st.isSymbolicLink()||!st.isDirectory()||st.mode%512!==448||st.uid!==process.getuid())throw deny();
 return path.join(dir,'ledger.sqlite');
}
function checkedFile(file){const st=fs.lstatSync(file);if(!st.isFile()||st.isSymbolicLink()||st.mode%512!==384||st.uid!==process.getuid()||st.nlink!==1)throw deny();}
function createDemoPrivateLedger({directory,initialize=false,clock=()=>Date.now()}){
 if(process.platform!=='linux'||typeof clock!=='function')throw deny();
 const file=privatePath(directory);
 if(initialize){const fd=fs.openSync(file,'wx',0o600);fs.closeSync(fd);}checkedFile(file);
 let db;try{
  db=new DatabaseSync(file,{enableForeignKeyConstraints:true,enableDoubleQuotedStringLiterals:false});
  db.exec('PRAGMA busy_timeout=1000; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL;');
  if(initialize){
   const t=clock();if(!n(t))throw deny();
   const s={v:4,revision:0,boot:0,counter:0,lastTime:t,pin:null,devices:{},session:null,challenges:{}},body=canonical(s);
   db.exec('BEGIN IMMEDIATE; CREATE TABLE ledger (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, body TEXT NOT NULL, digest TEXT NOT NULL) STRICT;');
   db.prepare('INSERT INTO ledger VALUES(1,?,?,?)').run(0,body,hash(body));db.exec('COMMIT;');
  }
  if(db.prepare('PRAGMA quick_check').get()?.quick_check!=='ok')throw deny();
  const read=db.prepare('SELECT revision,body,digest FROM ledger WHERE id=1'),write=db.prepare('UPDATE ledger SET revision=?,body=?,digest=? WHERE id=1 AND revision=?');
  function load(){const row=read.get();if(!row||!seq(row.revision)||typeof row.body!=='string'||row.body.length>131072||row.digest!==hash(row.body))throw deny();const s=JSON.parse(row.body);if(!stateValid(s)||s.revision!==row.revision||canonical(s)!==row.body)throw deny();return s;}
  load();
  let boot=null,closed=false;
  function tx(expected,fn,{start=false,readOnly=false}={}){
   if(closed)throw deny();
   try{
    checkedFile(file);db.exec('BEGIN IMMEDIATE');const s=load(),now=clock();
    if(!n(now)||now<s.lastTime||!start&&(boot===null||s.boot!==boot)||expected!==undefined&&expected!==s.revision)throw deny();
    if(start){if(!n(s.boot+1))throw deny();s.boot++;s.devices={};s.session=null;s.challenges={};}
    for(const [k,c] of Object.entries(s.challenges))if(c.expiresAt<=now)delete s.challenges[k];
    for(const [k,d] of Object.entries(s.devices))if(d.expiresAt<=now)delete s.devices[k];
    if(s.session){
     const x=s.session,r=x.scope,h=s.devices[r.hostDevice],o=s.devices[r.helperDevice];
     if(!h||!o||x.expiresAt<=now||(['active','paused'].includes(x.phase)&&(now-h.lastBeat>=5000||now-o.lastBeat>=5000)))s.session=null;else if(x.surface&&x.surface.expiresAt<=now)x.surface=null;
    }
    let result,rejected=false;const clean=structuredClone(s);
    try{result=fn(s,now);}catch{rejected=true;Object.assign(s,clean);}
    // Persist expiry and high-water clock even on reads; no resurrection after observed expiration.
    if((!readOnly&&!rejected)||canonical(s)!==canonical(load())||now!==s.lastTime){const old=s.revision;if(!n(old+1))throw deny();s.revision++;s.lastTime=now;if(!stateValid(s))throw deny();const body=canonical(s);if(write.run(s.revision,body,hash(body),old).changes!==1)throw deny();}
    db.exec('COMMIT');if(rejected)throw deny();if(start)boot=s.boot;return {revision:s.revision,result};
   }catch{try{db.exec('ROLLBACK');}catch{/* no receipt */}throw deny();}
  }
  const matches=(a,p,now)=>actorShape(a)&&a.authTime*1000<=now&&now-a.authTime*1000<900000&&p!==null&&(a.role==='helper'?a.uid===p.ownerUid&&a.googleSubjectSha256===p.googleSubjectSha256:a.role==='host'&&a.uid!==p.ownerUid&&a.googleSubjectSha256===null);
  function signed(s,now,a,x){
   if(!matches(a,s.pin,now)||!exact(x,['action','op','device','generation','seq','at','payload','signature'])||x.action!=='command'||!Object.hasOwn(s.devices,x.device)||!n(x.seq)||!n(x.at)||Math.abs(now-x.at)>10000)throw deny();
   const d=s.devices[x.device];if(d.uid!==a.uid||d.role!==a.role||d.authTime!==a.authTime||d.generation!==x.generation||x.seq!==d.seq+1||!verifyProof(d.key,command(a.uid,x.device,x.generation,x.seq,x.at,x.op,x.payload),x.signature))throw deny();
   d.seq=x.seq;d.lastBeat=now;return d;
  }
  function checkPairCommand(s,now,scope,a,x){
   if(!s.session||s.session.phase!=='active'||!sameScope(s.session.scope,scope))throw deny();
   const role=a?.role,helper=role==='helper',expectedDevice=helper?scope.helperDevice:scope.hostDevice,p=x?.payload;
   if(!['helper','host'].includes(role)||x?.device!==expectedDevice||a.uid!==(helper?scope.helperUid:scope.hostUid)||p?.request!==scope.request||p?.generation!==scope.generation)throw deny();
   if(helper){
    if(x.op!=='action'||!exact(p,['request','generation','tile','operation'])||!tiles.includes(p.tile)||!['highlight','choose'].includes(p.operation)||s.session.lastActionAt!==0&&now-s.session.lastActionAt<250)throw deny();
   }else if(x.op!=='heartbeat'||!(exact(p,['request','generation'])||exact(p,['request','generation','surface'])&&exact(p.surface,['selected','marker'])&&[p.surface.selected,p.surface.marker].every(t=>t===null||tiles.includes(t))))throw deny();
   signed(s,now,a,x);
   if(!helper&&Object.hasOwn(p,'surface'))setSurface(s,now,p.surface);
  }
  function setSurface(s,now,p){
   const q=s.session;if(!q||q.phase!=='active'||!exact(p,['selected','marker'])||!tile(p.selected)||!tile(p.marker)||!n(q.surfaceSeq+1))throw deny();
   q.surfaceSeq++;q.surface={sequence:q.surfaceSeq,selected:p.selected,marker:p.marker,at:now,expiresAt:Math.min(now+1800,q.expiresAt)};
   if(!surfaceShape(q.surface))throw deny();
  }
  function publicSnapshot(s,role,now){
   const q=s.session,r=q.scope;return {scope:structuredClone(r),phase:q.phase,expiresAt:q.expiresAt,hostHeartbeat:s.devices[r.hostDevice].lastBeat,helperHeartbeat:s.devices[r.helperDevice].lastBeat,...(role==='helper'&&q.phase==='active'&&q.surface&&q.surface.expiresAt>now?{surface:{...q.surface,scope:structuredClone(r)}}:{})};
  }
  function applyCommand(s,now,a,x){
    const d=signed(s,now,a,x),r=s.session?.scope,p=x.payload;
    if(x.op==='current'){
     if(!exact(p,[]))throw deny();
     if(!r||x.device!==(d.role==='host'?r.hostDevice:r.helperDevice))return {none:true};
     return publicSnapshot(s,d.role,now);
    }
    if(x.op==='request'){
     if(d.role!=='host'||s.session||!exact(p,['ownerUid'])||p.ownerUid!==s.pin.ownerUid)throw deny();
     const helpers=Object.entries(s.devices).filter(([,v])=>v.role==='helper'&&now-v.lastBeat<5000);
     if(helpers.length!==1)throw deny();const [helperDevice,o]=helpers[0];
     s.session={scope:{request:nextId(s,'r'),generation:nextId(s,'s'),hostUid:d.uid,hostDevice:x.device,helperUid:o.uid,helperDevice,target:'launcher-window'},phase:'requested',expiresAt:Math.min(now+30000,d.expiresAt,o.expiresAt),actionSeq:0,lastActionAt:0,surfaceSeq:0,surface:null};
    }else if(x.op==='deviceClose'){
     if(!exact(p,[]))throw deny();if(r&&[r.hostDevice,r.helperDevice].includes(x.device))s.session=null;delete s.devices[x.device];
    }else{
     if(!r||!(exact(p,['request','generation'])||x.op==='heartbeat'&&exact(p,['request','generation','surface']))||p.request!==r.request||p.generation!==r.generation||x.device!==(d.role==='host'?r.hostDevice:r.helperDevice))throw deny();
     const q=s.session;
     if(x.op==='stop')s.session=null;
     else if(x.op==='accept'&&d.role==='helper'&&q.phase==='requested'){q.phase='helper-accepted';q.expiresAt=Math.min(now+30000,s.devices[r.hostDevice].expiresAt,s.devices[r.helperDevice].expiresAt);}
     else if(x.op==='consent'&&d.role==='host'&&q.phase==='helper-accepted'&&now-s.devices[r.helperDevice].lastBeat<5000){q.phase='active';q.expiresAt=Math.min(now+600000,s.devices[r.hostDevice].expiresAt,s.devices[r.helperDevice].expiresAt);}
     else if(x.op==='pause'&&d.role==='host'&&q.phase==='active'){q.phase='paused';q.surface=null;}
     else if(x.op==='resume'&&d.role==='host'&&q.phase==='paused'){q.phase='active';q.surface=null;}
     else if(x.op==='heartbeat'&&['active','paused'].includes(q.phase)){if(Object.hasOwn(p,'surface')){if(d.role!=='host')throw deny();setSurface(s,now,p.surface);}}
     else throw deny();
    }
    return s.session?publicSnapshot(s,d.role,now):null;
  }
  const api={
   // Explicit restart is a fencing operation; it retires all prior consent and devices.
   start:()=>tx(undefined,s=>({boot:s.boot,pin:s.pin}),{start:true}),
   attach:expectedBoot=>{if(boot!==null||!n(expectedBoot))throw deny();boot=expectedBoot;try{return tx(undefined,s=>({boot:s.boot}),{readOnly:true});}catch{boot=null;throw deny();}},
   snapshot:()=>tx(undefined,s=>structuredClone(s),{readOnly:true}),
   // The trusted service must already verify the self actor for this operation.
   // First enrollment authority is external; no client-supplied receipt or UID.
   issueChallenge:(rev,purpose,a,key)=>tx(rev,(s,now)=>{
    const k=publicJwk(key),enroll=purpose==='enroll';
    if(!['enroll','device'].includes(purpose)||!k||!actorShape(a)||a.authTime*1000>now||Object.keys(s.challenges).length>=16)throw deny();
    if(enroll?s.pin!==null||a.role!=='helper'||now-a.authTime*1000>=300000:!matches(a,s.pin,now))throw deny();
    if(Object.values(s.challenges).some(c=>c.purpose===purpose&&c.actor.uid===a.uid))throw deny();
    const challenge=nextId(s,'c'),nonce=randomBytes(32).toString('hex'),expiresAt=Math.min(now+30000,a.authTime*1000+(enroll?300000:900000));
    s.challenges[challenge]={purpose,actor:{...a},key:k,nonceHash:hash(nonce),expiresAt};
    return {challenge,nonce,expiresAt};
   }),
   consumeChallenge:(rev,purpose,a,input)=>tx(rev,(s,now)=>{
    if(!['enroll','device'].includes(purpose)||!actorShape(a)||!exact(input,['challenge','nonce','signature'])||!hex(input.nonce)||!Object.hasOwn(s.challenges,input.challenge))throw deny();
    const c=s.challenges[input.challenge],enroll=purpose==='enroll';
    if(c.purpose!==purpose||canonical(c.actor)!==canonical(a)||hash(input.nonce)!==c.nonceHash||c.expiresAt<=now||a.authTime*1000>now)throw deny();
    if(enroll?s.pin!==null||a.role!=='helper'||now-a.authTime*1000>=300000:!matches(a,s.pin,now))throw deny();
    const message=enroll?['timor-help-private-enrollment/v1',a.uid,a.authTime,a.googleSubjectSha256,input.challenge,input.nonce,c.key]:registration(a.uid,input.challenge,input.nonce,c.key);
    if(!verifyProof(c.key,message,input.signature))throw deny();
    delete s.challenges[input.challenge];
    if(enroll){
     s.pin={v:1,ownerUid:a.uid,googleSubjectSha256:a.googleSubjectSha256,createdAt:now};
     // Any other concurrent first-enrollment challenge is terminal.
     for(const [id,ch] of Object.entries(s.challenges))if(ch.purpose==='enroll')delete s.challenges[id];
     return {created:true};
    }
    if(Object.keys(s.devices).length>=32)throw deny();
    const device=nextId(s,'d'),generation=nextId(s,'g'),expiresAt=Math.min(now+30*60*1000,a.authTime*1000+900000);
    s.devices[device]={uid:a.uid,role:a.role,authTime:a.authTime,generation,key:c.key,seq:0,lastBeat:now,expiresAt};return {device,generation,expiresAt};
   }),
   command:(rev,a,x)=>tx(rev,(s,now)=>applyCommand(s,now,a,x)),
   // No session can be resurrected. A valid signed heartbeat after terminal
   // retirement receives only ended, so the existing client can clear its UI.
   terminalHeartbeat:(rev,a,x)=>tx(rev,(s,now)=>{
    const p=x?.payload;
    if(s.session||x?.op!=='heartbeat'||!idValid(p?.request,'r',s)||!idValid(p?.generation,'s',s)||!(exact(p,['request','generation'])||a?.role==='host'&&exact(p,['request','generation','surface'])&&exact(p.surface,['selected','marker'])&&tile(p.surface.selected)&&tile(p.surface.marker)))throw deny();
    signed(s,now,a,x);return {ended:true};
   }),
   preflightSetup:(stage,a,x)=>tx(undefined,(s,now)=>{
    if(!['request','accept','consent','current'].includes(stage)||x.op!==stage)throw deny();
    applyCommand(structuredClone(s),now,a,x);return true;
   },{readOnly:true}),
   setupPair:(rev,stage,own,ownSigned,peer,peerSigned)=>tx(rev,(s,now)=>{
    if(!['request','accept','consent'].includes(stage)||ownSigned.op!==stage||peerSigned.op!=='current'||own.role===peer.role||own.uid===peer.uid)throw deny();
    const before=s.session?.scope;
    if(stage==='request'){
     if(before||own.role!=='host'||peer.role!=='helper')throw deny();
     const helpers=Object.entries(s.devices).filter(([,v])=>v.role==='helper'&&now-v.lastBeat<5000);
     if(helpers.length!==1||helpers[0][0]!==peerSigned.device)throw deny();
    }else if(!before||ownSigned.device!==(own.role==='host'?before.hostDevice:before.helperDevice)||peerSigned.device!==(peer.role==='host'?before.hostDevice:before.helperDevice))throw deny();
    applyCommand(s,now,peer,peerSigned);const result=applyCommand(s,now,own,ownSigned);
    if(!result||!s.session)throw deny();
    return {own:result,peer:publicSnapshot(s,peer.role,now)};
   }),
   // Admission validates the actual signed command on a clone: no reservation,
   // sequence consumption or hint exists until the paired transaction.
   preflightPair:(scope,a,x)=>tx(undefined,(s,now)=>{checkPairCommand(structuredClone(s),now,scope,a,x);return true;},{readOnly:true}),
   // Exactly one transaction consumes both sequence numbers. No pending marker
   // remains in durable state and no owner response contains the marker.
   pairHint:(rev,scope,owner,ownerSigned,host,hostSigned)=>tx(rev,(s,now)=>{
    if(owner?.role!=='helper'||host?.role!=='host')throw deny();
    checkPairCommand(s,now,scope,owner,ownerSigned);checkPairCommand(s,now,scope,host,hostSigned);
    const q=s.session;if(!n(q.actionSeq+1))throw deny();q.actionSeq++;q.lastActionAt=now;
    const action={sequence:q.actionSeq,tile:ownerSigned.payload.tile,operation:ownerSigned.payload.operation,at:now,expiresAt:Math.min(now+1000,q.expiresAt),scope:structuredClone(scope)};
    if(action.expiresAt<=now)throw deny();return {owner:publicSnapshot(s,'helper',now),host:{...publicSnapshot(s,'host',now),action}};
   }),
   // Exact scope only. Never resurrect an expired/stopped generation.
   retire:scope=>tx(undefined,s=>{if(s.session&&sameScope(s.session.scope,scope)){s.session=null;return true;}return false;}),
   readCurrent:scope=>tx(undefined,s=>s.session&&sameScope(s.session.scope,scope)?structuredClone(s.session):null,{readOnly:true}).result,
   cleanup:()=>tx(undefined,()=>true),
   close:()=>{if(!closed){closed=true;db.close();}}
  };return Object.freeze(api);
 }catch{try{db?.close();}catch{/* denied */}throw deny();}
}
function createProductionPrivateLedger(){throw deny();}
module.exports={PRIVATE_HELP_LEDGER_READY,createDemoPrivateLedger,createProductionPrivateLedger};
