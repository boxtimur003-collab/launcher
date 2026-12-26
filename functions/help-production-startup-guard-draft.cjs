'use strict';
// Single dormant startup preflight. No listen(), SDK, token, endpoint,
// account lookup or environment-based enablement. Old demo factories are
// never invoked, and a tampered/unknown module is not evaluated.
const fs=require('node:fs');
const path=require('node:path');
const {createHash,timingSafeEqual}=require('node:crypto');
const HELP_PRODUCTION_STARTUP_AUTHORIZED=false;
const REVIEWED_DEPLOYMENT=null; // explicit release review + private pin fingerprint still missing
const REVIEWED_API_ORIGIN=null; // never take an unreviewed host from config/env/request
const FIRST_PARTY_ORIGIN='https://timurcall.web.app',FIRST_PARTY_PATH='/help/';
const REQUIRED_RUNTIME='22.22.1';
const digest=b=>createHash('sha256').update(b).digest('hex');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const uid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x)&&x!=='timor-worker-v1'&&!/^__.*__$/.test(x);
const exact=(x,k)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===k.length&&k.every(v=>{const d=Object.getOwnPropertyDescriptor(x,v);return !!d&&d.enumerable&&Object.hasOwn(d,'value');});
/** Pure comparison for a future trusted private-ledger pin read. No pin from
 * a renderer/request can become configuration. Never prints the fingerprint. */
function matchesReviewedOwnerPin(pin,expected){
 if(!hex(expected)||!exact(pin,['v','ownerUid','googleSubjectSha256','createdAt'])||pin.v!==1||!uid(pin.ownerUid)||!hex(pin.googleSubjectSha256)||!Number.isSafeInteger(pin.createdAt)||pin.createdAt<=0)return false;
 const computed=digest(JSON.stringify({createdAt:pin.createdAt,googleSubjectSha256:pin.googleSubjectSha256,ownerUid:pin.ownerUid,v:1}));
 return timingSafeEqual(Buffer.from(computed,'hex'),Buffer.from(expected,'hex'));
}
function exactHttpsOrigin(x){
 if(typeof x!=='string'||x.length>254)return false;
 try{const u=new URL(x);return u.protocol==='https:'&&u.origin===x&&u.pathname==='/'&&!u.username&&!u.password&&!u.search&&!u.hash&&!u.port&&u.hostname.includes('.')&&u.hostname!=='localhost'&&!/^[\d.]+$/.test(u.hostname)&&!u.hostname.startsWith('[');}catch{return false;}
}
/** Structural route check only; approved origin must be a reviewed fixed
 * server constant, never supplied by an HTTP client. No authority grant. */
function matchesReviewedRoute(profile,approvedOrigin){
 return exactHttpsOrigin(approvedOrigin)&&exact(profile,['projectId','appOrigin','appPath','apiOrigin','wire'])&&profile.projectId==='launcher-timor'&&profile.appOrigin===FIRST_PARTY_ORIGIN&&profile.appPath===FIRST_PARTY_PATH&&profile.apiOrigin===approvedOrigin&&profile.wire==='private-ledger-v1';
}
// Exact dormant bytes reviewed in 1943df. This catches accidental module
// substitution, not an attacker who can rewrite the entire release.
const DEPS=Object.freeze([
 ['functions/help-broker.cjs','2648056365edc4523808a8f9f16ac6e492b39553efa1b57c7c22d6d30595d33d',null,null],
 ['functions/help-dual-self-proof-draft.cjs','1bc3cfa49ad529f215ac4cad4be247aa8f004595df3f0257554afb751e1287b8','DUAL_SELF_AUTHORITY_READY',false], // unsigned demo must not activate
 ['functions/help-dual-self-rendezvous-draft.cjs','a0980cdae3583bb6d7bbe100b78f6520ff7fa069a41c35021acc03ed91834f9a','DUAL_SELF_RENDEZVOUS_READY',true],
 ['functions/help-firebase-public-self-draft.cjs','38f8fa720535a0fcdacafaa480199f1c48e518b063322a4020918fb65be0e3e2','FIREBASE_PUBLIC_SELF_READY',true],
 ['functions/help-private-ledger-draft.cjs','6fca55a1f4df22d0afbc7d44c1baae2f99a0ff6f97210921eaf874eeb5556bbe','PRIVATE_HELP_LEDGER_READY',true],
 ['functions/help-private-pair-service-draft.cjs','9eaee07e3750cbc490a23a4197d17c701a2162616463058aca059b173b4c70fa','PRIVATE_HELP_PAIR_READY',true],
 ['functions/help-private-wire-draft.cjs','958098da10f145f858ad296ccfe6083a5adb19215c7a1657542ac260fe25ffe8','PRIVATE_HELP_WIRE_READY',true],
 ['functions/help-self-rule-reads-draft.cjs','4562d457e5c38120d8fc84ab111f9d397f64083377ab25953985032b80ac7209','SELF_RULE_PORTS_READY',true],
 ['functions/owner-enrollment-draft.cjs','b9f21e09a351e34d448f9094727f8213039a9b9758ec73029aad919c4dd32694','OWNER_ENROLLMENT_READY',false], // old Admin path not authorized
 ['functions/owner-guidance-route-draft.cjs','cbd4a32447782712ed45991efd2edf21ff776e3bfa1a0aeca1cfd8fb95048474','OWNER_GUIDANCE_ROUTES_READY',false], // legacy callable must remain unavailable
 ['src/renderer/social/helpGuidance.ts','1f93500e30708dcf1e6fff4815c70f886a3a433b69dbe899634ac8f8d94bd776',null,null],
 ['src/renderer/social/helpGuidanceBoundary.ts','087c93f482c4156c349c0b42910704bd5c66272e9de1f4be9eedaca7010a9b3f',null,null],
 ['src/renderer/social/helpHostVdsTransport.ts','269085aad9441ed719cbd4b96fae55d86b8daf419e53b9f621faf87a33ab2b74',null,null],
 ['src/renderer/social/helpPrivateTransportDraft.ts','d1720e3599976a3f682c6653e845f0e42deac8cc0fb6587951ff9a14b46e3b9a',null,null],
 ['src/guidance-web/routePolicy.ts','bd2079e43f31027dd6b7d49106ff6d6593a6c16e6bb5274f09ba720adc8b00aa',null,null],
 ['firebase.web.json','de06108dbe7b6bf4bfceaa1c19e7ebfd19da65f45858c384556ff9f640d0295d',null,null]
].map(x=>Object.freeze(x)));
function auditedFile(root,relative,expected){
 try{
  const file=path.join(root,relative),stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>512000||fs.realpathSync(file)!==file)return null;
  return digest(fs.readFileSync(file))===expected?file:null;
 }catch{return null;}
}
function diagnoseProductionHelpStartup(){
 const blockers=[],dependencies=[],root=fs.realpathSync(path.resolve(__dirname,'..'));
 if(!HELP_PRODUCTION_STARTUP_AUTHORIZED)blockers.push('EXPLICIT_PRODUCTION_AUTHORIZATION_MISSING');
 if(REVIEWED_DEPLOYMENT===null)blockers.push('REVIEWED_RELEASE_MISSING','IMMUTABLE_OWNER_PIN_NOT_REVIEWED');
 if(REVIEWED_API_ORIGIN===null)blockers.push('PINNED_FIRST_PARTY_API_ORIGIN_MISSING');
 if(process.versions.node!==REQUIRED_RUNTIME)blockers.push('REVIEWED_RUNTIME_MISMATCH');
 // Verify the whole reviewed graph BEFORE evaluating any module, since a
 // valid parent may import a substituted child. If one byte differs, none
 // are required. No runtime/artifact signature is asserted by these hashes.
 const files=DEPS.map(([relative,sha])=>auditedFile(root,relative,sha));
 const graphIntact=files.every(Boolean);
 if(!graphIntact)blockers.push('DEPENDENCY_GATES_NOT_EVALUATED');
 for(let i=0;i<DEPS.length;i++){
  const [relative,,flag,expected]=DEPS[i],file=files[i];let gateMatches=null;
  if(!file)blockers.push('DEPENDENCY_INTEGRITY:'+relative);
  if(graphIntact&&flag){
   try{const m=require(file);gateMatches=Object.hasOwn(m,flag)&&typeof m[flag]==='boolean'&&m[flag]===expected;}catch{gateMatches=false;}
   if(!gateMatches)blockers.push('DEPENDENCY_GATE:'+flag);
  }
  dependencies.push(Object.freeze({source:relative,integrity:!!file,gateMatches}));
 }
 // These are actual unresolved integration work, not booleans supplied by
 // environment or client requests. Removing them requires separate review.
 blockers.push('LIVE_CURRENT_SELF_CONTRACT_UNVERIFIED','DURABLE_PRODUCTION_STORE_AND_ENROLLMENT_MISSING',
  'ELIGIBLE_FRIEND_DISCOVERY_AND_RATE_LIMITS_MISSING','PRODUCT_PRIVATE_WIRE_ROUTE_NOT_MOUNTED',
  'REVIEWED_HTTPS_CORS_AND_NATIVE_CONSENT_MISSING','PRODUCTION_COMPOSITION_MISSING');
 return Object.freeze({ready:false,blockers:Object.freeze(blockers),dependencies:Object.freeze(dependencies)});
}
function assertProductionHelpStartup(){
 // No factory/listener can be reached from this preflight. Explicit future
 // production composition and release authorization are separate changes.
 diagnoseProductionHelpStartup();
 const e=Error('Own guidance production startup blocked');e.code='HELP_STARTUP_BLOCKED';throw e;
}
if(require.main===module){
 try{assertProductionHelpStartup();}catch{console.error(JSON.stringify(diagnoseProductionHelpStartup()));process.exitCode=78;}
}
module.exports={HELP_PRODUCTION_STARTUP_AUTHORIZED,diagnoseProductionHelpStartup,assertProductionHelpStartup,matchesReviewedOwnerPin,matchesReviewedRoute};
