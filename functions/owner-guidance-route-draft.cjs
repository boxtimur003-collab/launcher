'use strict';
/** DORMANT callable handler contract only. Never imported/exported by index.cjs.
 * No cloud functions SDK, Admin initialization, credentials, native/OS input,
 * production endpoint, IAM, Firebase rules or worker transport. */
const OWNER_GUIDANCE_ROUTES_READY=false;
const fail=()=>Error('Scoped owner service unavailable');
const uidOk=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&v!=='timor-worker-v1'&&!/^__.*__$/.test(v);
function makeOwnerGuidanceRouteFixture({auth,enrollment,guidance}){
 if(!auth||typeof auth.verifyIdToken!=='function'||typeof enrollment?.call!=='function'||typeof guidance?.call!=='function')throw fail();
 const verifiedEnvelope=async request=>{
  const bearer=request?.rawRequest?.headers?.authorization,ctx=request?.auth?.uid,data=request?.data;
  if(typeof bearer!=='string'||bearer.length>8192||!/^Bearer [A-Za-z0-9_.-]+$/.test(bearer)||!uidOk(ctx)||!data||typeof data!=='object'||Array.isArray(data)||Buffer.byteLength(JSON.stringify(data))>4096)throw fail();
  // request.auth is only a consistency check. Reverify genuine raw bearer,
  // with revocation, then underlying service repeats its scoped validation.
  const t=await auth.verifyIdToken(bearer.slice(7),true);
  if(!t||t.uid!==ctx||t.sub!==ctx||t.timorWorker===true)throw fail();
  return {bearer,data};
 };
 return Object.freeze({
  async ownerEnrollment(request){try{const p=await verifiedEnvelope(request);return await enrollment.call(p.bearer,p.data);}catch{throw fail();}},
  async helpBroker(request){try{const p=await verifiedEnvelope(request),reply=await guidance.call(p.bearer.slice(7),{data:p.data});if(!reply||!Object.hasOwn(reply,'result'))throw fail();return reply.result;}catch{throw fail();}}
 });
}
/** A future reviewed onCall wrapper may serialize these domain results once.
 * Do not mount in production or toggle a flag to bypass trusted store setup. */
function createProductionOwnerGuidanceRoutes(){throw fail();}
module.exports={OWNER_GUIDANCE_ROUTES_READY,makeOwnerGuidanceRouteFixture,createProductionOwnerGuidanceRoutes};
