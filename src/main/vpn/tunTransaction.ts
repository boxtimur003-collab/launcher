import {createHash} from 'node:crypto';
import {exactObject} from '../../shared/vpnPlan';

// Pure source foundation only. NOT a route writer, driver, privileged service, or product integration.
export const TUN_TRANSACTION_ENABLED=false;
const MAX_ROWS=32, MAX_CONSENT_MS=5*60_000;
const id=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
const digest=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const int=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const fail=():never=>{throw new Error('TUN transaction proof unavailable.');};

/** A future native verifier must read all of these from the SAME live adapter/compartment;
 * neither an interface name nor ifIndex alone is ownership. No adapter creation/removal here. */
export type AdapterIdentity={guid:string;luid:string;index:number;compartment:number};
export type RouteKey={adapter:AdapterIdentity;store:'ActiveStore';destination:string;nextHop:'0.0.0.0'};
/** Canonical nativeFingerprint is a future verified digest of all stable relevant row fields.
 * It is NOT itself proof that this process installed the row. The independent receipt is mandatory. */
export type RouteRow={key:RouteKey;metric:number;nativeFingerprint:string};
export type TunPlan={transactionId:string;adapter:AdapterIdentity;rows:RouteRow[]};
export type ConsentToken={consentId:string;transactionId:string;planDigest:string;issuedAt:number;expiresAt:number;opaqueProof:string};
export type RouteObservation={key:RouteKey;adapter:AdapterIdentity;matches:RouteRow[];observationId:string};
export type DurableReceipt={transactionId:string;revision:number;journalDigest:string;receiptId:string};
export type InstalledReceipt={transactionId:string;entryId:string;intentRevision:number;installedDigest:string;observationId:string;receiptId:string};
export type RemovalReceipt={transactionId:string;entryId:string;installedReceiptId:string;observationId:string;receiptId:string};
export type EntryPhase='planned'|'intent'|'applied'|'clean';
export type JournalEntry={entryId:string;before:null;installed:RouteRow;phase:EntryPhase;intentRevision:number|null;installedReceipt:InstalledReceipt|null;cleanReceiptId:string|null};
export type TunJournal={version:1;transactionId:string;adapter:AdapterIdentity;planDigest:string;consentId:string;revision:number;recovery:boolean;entries:JournalEntry[]};
export type RollbackDecision={entryId:string;kind:'untouched'|'already-clean'|'absent-proven'|'compare-owned-row'|'blocked';reason?:'unproved-intent'|'foreign-or-changed'|'ownership-unproved'};
/** Only a future independently reviewed native/authenticated journal implementation may issue proofs.
 * No accepting booleans from renderer, no default implementation, no persistent token or server secret.
 * Test doubles are for pure fixtures only. verifyObservation includes scope, freshness, and exact lookup uniqueness.
 * verifyConsent must be live-session-bound and revoked on process/account/session change, NOT just wall-clock expiry. A restart always enters recovery; never resume mutation from a journal. */
export interface TunProofVerifier{
  verifyConsent(token:ConsentToken,plan:TunPlan,now:number):boolean;
  verifyJournal(journal:TunJournal,receipt:DurableReceipt):boolean;
  verifyObservation(observation:RouteObservation):boolean;
  verifyInstalled(receipt:InstalledReceipt,journal:TunJournal,entry:JournalEntry):boolean;
  verifyStillOwned(receipt:InstalledReceipt,observation:RouteObservation):boolean;
  verifyRemoval(receipt:RemovalReceipt,observation:RouteObservation):boolean;
}
function validAdapter(raw:unknown):AdapterIdentity{
  if(!exactObject(raw,['guid','luid','index','compartment'])||typeof raw.guid!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(raw.guid)||raw.guid==='00000000-0000-0000-0000-000000000000'||typeof raw.luid!=='string'||!/^[1-9][0-9]{0,19}$/.test(raw.luid)||BigInt(raw.luid)>18446744073709551615n||!int(raw.index,1,0xffffff)||!int(raw.compartment,1,0xffffffff))return fail();
  return {guid:raw.guid,luid:raw.luid,index:raw.index,compartment:raw.compartment};
}
/** V1 deliberately permits only individual non-special IPv4 /32 destinations, not prefixes,
 * arbitrary next hops, default/persistent/IPv6, LAN/link-local/benchmark or multicast traffic. */
function hostDestination(v:unknown):v is string{
  if(typeof v!=='string'||v.length>18||!v.endsWith('/32'))return false;
  const parts=v.slice(0,-3).split('.');if(parts.length!==4||parts.some(p=>!(/^(?:0|[1-9][0-9]{0,2})$/).test(p)||Number(p)>255))return false;
  const [a,b,c]=parts.map(Number);
  return !(a===0||a===10||a===127||a>=224||(a===100&&b>=64&&b<=127)||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||(a===192&&(b===168||b===0||b===88&&c===99))||(a===198&&(b===18||b===19||b===51&&c===100))||(a===203&&b===0&&c===113));
}
function validKey(raw:unknown):RouteKey{
  if(!exactObject(raw,['adapter','store','destination','nextHop'])||raw.store!=='ActiveStore'||raw.nextHop!=='0.0.0.0'||!hostDestination(raw.destination))return fail();
  return {adapter:validAdapter(raw.adapter),store:'ActiveStore',destination:raw.destination,nextHop:'0.0.0.0'};
}
function validRow(raw:unknown):RouteRow{
  if(!exactObject(raw,['key','metric','nativeFingerprint'])||!int(raw.metric,1,65535)||!digest(raw.nativeFingerprint))return fail();
  return {key:validKey(raw.key),metric:raw.metric,nativeFingerprint:raw.nativeFingerprint};
}
function same(a:unknown,b:unknown):boolean{return JSON.stringify(a)===JSON.stringify(b);}
function validPlan(raw:unknown):TunPlan{
  if(!exactObject(raw,['transactionId','adapter','rows'])||!id(raw.transactionId)||!Array.isArray(raw.rows)||raw.rows.length<1||raw.rows.length>MAX_ROWS)return fail();
  const adapter=validAdapter(raw.adapter),rows=raw.rows.map(validRow),keys=new Set<string>();
  for(const row of rows){const key=hash(row.key);if(keys.has(key)||!same(row.key.adapter,adapter))return fail();keys.add(key);}
  return {transactionId:raw.transactionId,adapter,rows};
}
export function tunPlanDigest(raw:unknown):string{return hash(validPlan(raw));}
function validConsent(raw:unknown,plan:TunPlan,now:number):ConsentToken{
  if(!exactObject(raw,['consentId','transactionId','planDigest','issuedAt','expiresAt','opaqueProof'])||!id(raw.consentId)||raw.transactionId!==plan.transactionId||raw.planDigest!==hash(plan)||!int(raw.issuedAt,0,Number.MAX_SAFE_INTEGER)||!int(raw.expiresAt,0,Number.MAX_SAFE_INTEGER)||!int(now,0,Number.MAX_SAFE_INTEGER)||raw.issuedAt>now||raw.expiresAt<=now||raw.expiresAt-raw.issuedAt>MAX_CONSENT_MS||!digest(raw.opaqueProof))return fail();
  return {consentId:raw.consentId,transactionId:plan.transactionId,planDigest:hash(plan),issuedAt:raw.issuedAt,expiresAt:raw.expiresAt,opaqueProof:raw.opaqueProof};
}
function validInstalled(raw:unknown,journalId:string,entryId:string,revision:number,row:RouteRow):InstalledReceipt{
  if(!exactObject(raw,['transactionId','entryId','intentRevision','installedDigest','observationId','receiptId'])||raw.transactionId!==journalId||raw.entryId!==entryId||raw.intentRevision!==revision||raw.installedDigest!==hash(row)||!id(raw.observationId)||!id(raw.receiptId))return fail();
  return {transactionId:journalId,entryId,intentRevision:revision,installedDigest:hash(row),observationId:raw.observationId,receiptId:raw.receiptId};
}
function validJournal(raw:unknown):TunJournal{
  if(!exactObject(raw,['version','transactionId','adapter','planDigest','consentId','revision','recovery','entries'])||raw.version!==1||!id(raw.transactionId)||!id(raw.consentId)||!digest(raw.planDigest)||!int(raw.revision,0,MAX_ROWS*3+1)||typeof raw.recovery!=='boolean'||!Array.isArray(raw.entries)||raw.entries.length<1||raw.entries.length>MAX_ROWS)return fail();
  const transactionId=raw.transactionId,adapter=validAdapter(raw.adapter),entries:JournalEntry[]=[],keys=new Set<string>(),ids=new Set<string>();let steps=raw.recovery?1:0;
  for(const value of raw.entries){
    if(!exactObject(value,['entryId','before','installed','phase','intentRevision','installedReceipt','cleanReceiptId'])||!id(value.entryId)||value.before!==null||typeof value.phase!=='string'||!['planned','intent','applied','clean'].includes(value.phase))return fail();
    const installed=validRow(value.installed),key=hash(installed.key),entryId=value.entryId;const phase=value.phase as EntryPhase;
    if(entryId!==hash([transactionId,entries.length,installed.key]).slice(0,32)||(!raw.recovery&&phase==='clean'))return fail();
    if(keys.has(key)||ids.has(entryId)||!same(installed.key.adapter,adapter))return fail();keys.add(key);ids.add(entryId);
    let intentRevision:number|null=null,installedReceipt:InstalledReceipt|null=null,cleanReceiptId:string|null=null;
    if(phase==='planned'){if(value.intentRevision!==null||value.installedReceipt!==null||value.cleanReceiptId!==null)return fail();}
    else{if(!int(value.intentRevision,1,raw.revision))return fail();intentRevision=value.intentRevision;steps++;
      if(phase==='intent'){if(value.installedReceipt!==null||value.cleanReceiptId!==null)return fail();}
      if(phase==='applied'||phase==='clean'&&value.installedReceipt!==null){installedReceipt=validInstalled(value.installedReceipt,transactionId,entryId,intentRevision,installed);steps++;}
      if(phase==='applied'&&value.cleanReceiptId!==null)return fail();
      if(phase==='clean'){if(!id(value.cleanReceiptId))return fail();cleanReceiptId=value.cleanReceiptId;steps++;}
    }
    entries.push({entryId,before:null,installed,phase,intentRevision,installedReceipt,cleanReceiptId});
  }
  if(entries.filter(e=>e.phase==='intent').length>1||steps!==raw.revision||new Set(entries.filter(e=>e.intentRevision!==null).map(e=>e.intentRevision)).size!==entries.filter(e=>e.intentRevision!==null).length)return fail();
  const plan=validPlan({transactionId,adapter,rows:entries.map(e=>e.installed)});
  if(hash(plan)!==raw.planDigest)return fail();
  return {version:1,transactionId,adapter,planDigest:raw.planDigest,consentId:raw.consentId,revision:raw.revision,recovery:raw.recovery,entries};
}
export function tunJournalDigest(raw:unknown):string{return hash(validJournal(raw));}
function durable(raw:unknown,receiptRaw:unknown,proof:TunProofVerifier):TunJournal{
  const journal=validJournal(raw);
  if(!exactObject(receiptRaw,['transactionId','revision','journalDigest','receiptId'])||receiptRaw.transactionId!==journal.transactionId||receiptRaw.revision!==journal.revision||receiptRaw.journalDigest!==hash(journal)||!id(receiptRaw.receiptId))return fail();
  const receipt:DurableReceipt={transactionId:journal.transactionId,revision:journal.revision,journalDigest:hash(journal),receiptId:receiptRaw.receiptId};
  if(proof.verifyJournal(journal,receipt)!==true)return fail();return journal;
}
function observation(raw:unknown,entry:JournalEntry,proof:TunProofVerifier):RouteObservation{
  if(!exactObject(raw,['key','adapter','matches','observationId'])||!Array.isArray(raw.matches)||raw.matches.length>1||!id(raw.observationId))return fail();
  const key=validKey(raw.key),adapter=validAdapter(raw.adapter),matches=raw.matches.map(validRow);
  if(!same(key,entry.installed.key)||!same(adapter,key.adapter)||matches.some(row=>!same(row.key,key)))return fail();
  const result={key,adapter,matches,observationId:raw.observationId};if(proof.verifyObservation(result)!==true)return fail();return result;
}
const entryFor=(journal:TunJournal,entryId:unknown):JournalEntry=>journal.entries.find(e=>e.entryId===entryId)??fail();
function bumped(journal:TunJournal,entry:JournalEntry):TunJournal{return validJournal({...journal,revision:journal.revision+1,entries:journal.entries.map(e=>e.entryId===entry.entryId?entry:e)});}
function consentForJournal(journal:TunJournal,tokenRaw:unknown,now:number,proof:TunProofVerifier):void{
  const plan=validPlan({transactionId:journal.transactionId,adapter:journal.adapter,rows:journal.entries.map(e=>e.installed)}),token=validConsent(tokenRaw,plan,now);
  if(token.consentId!==journal.consentId||proof.verifyConsent(token,plan,now)!==true)return fail();
}
/** Produces proposed journal revision 0; external authenticated durable storage is intentionally unimplemented. */
export function prepareTunJournal(raw:unknown,tokenRaw:unknown,now:number,proof:TunProofVerifier):TunJournal{
  const plan=validPlan(raw),token=validConsent(tokenRaw,plan,now);if(proof.verifyConsent(token,plan,now)!==true)return fail();
  return validJournal({version:1,transactionId:plan.transactionId,adapter:plan.adapter,planDigest:hash(plan),consentId:token.consentId,revision:0,recovery:false,entries:plan.rows.map((installed,i)=>({entryId:hash([plan.transactionId,i,installed.key]).slice(0,32),before:null,installed,phase:'planned',intentRevision:null,installedReceipt:null,cleanReceiptId:null}))});
}
/** Only add to an exactly observed ABSENT row. Never overwrite an existing route, even if identical. */
export function proposeTunIntent(raw:unknown,receipt:unknown,entryId:unknown,observed:unknown,token:unknown,now:number,proof:TunProofVerifier):TunJournal{
  const journal=durable(raw,receipt,proof),entry=entryFor(journal,entryId);consentForJournal(journal,token,now,proof);
  if(journal.recovery||entry.phase!=='planned'||journal.entries.some(e=>e.phase==='intent')||observation(observed,entry,proof).matches.length!==0)return fail();
  return bumped(journal,{...entry,phase:'intent',intentRevision:journal.revision+1});
}
/** Pure gate, never issues a command. Caller would have to durably persist exact proposed intent,
 * independently reobserve absence and revalidate current explicit consent immediately before mutation. */
export function durableTunIntentReady(raw:unknown,receipt:unknown,entryId:unknown,observed:unknown,token:unknown,now:number,proof:TunProofVerifier):boolean{
  try{const journal=durable(raw,receipt,proof),entry=entryFor(journal,entryId);consentForJournal(journal,token,now,proof);return !journal.recovery&&entry.phase==='intent'&&entry.intentRevision===journal.revision&&observation(observed,entry,proof).matches.length===0;}catch{return false;}
}
/** Durable native installation receipt + exact immediate readback required; no inferred ownership. */
export function proposeTunApplied(raw:unknown,receipt:unknown,entryId:unknown,observed:unknown,installedRaw:unknown,proof:TunProofVerifier):TunJournal{
  const journal=durable(raw,receipt,proof),entry=entryFor(journal,entryId),current=observation(observed,entry,proof);
  if(journal.recovery||entry.phase!=='intent'||entry.intentRevision!==journal.revision||current.matches.length!==1||!same(current.matches[0],entry.installed))return fail();
  const installedReceipt=validInstalled(installedRaw,journal.transactionId,entry.entryId,entry.intentRevision,entry.installed);
  if(installedReceipt.observationId!==current.observationId||proof.verifyInstalled(installedReceipt,journal,entry)!==true)return fail();
  return bumped(journal,{...entry,phase:'applied',installedReceipt});
}
/** Durable recovery transition is irreversible. No new mutation intent or applied acknowledgement
 * after entering recovery, including a process restart or revoked consent. */
export function beginTunRecovery(raw:unknown,receipt:unknown,proof:TunProofVerifier):TunJournal{
  const journal=durable(raw,receipt,proof);if(journal.recovery)return journal;
  return validJournal({...journal,recovery:true,revision:journal.revision+1});
}
/** Nonmutating rollback classification for crash recovery. No valid consent required to undo an
 * already-owned row, but authenticated journal, exact live observation, AND ownership are required.
 * Intent-without-applied-receipt is NEVER owned, even if the row is byte-identical. */
export function inspectTunRollback(raw:unknown,receipt:unknown,entryId:unknown,observed:unknown,proof:TunProofVerifier):RollbackDecision{
  const journal=durable(raw,receipt,proof),entry=entryFor(journal,entryId);
  if(!journal.recovery)return fail();
  if(entry.phase==='planned')return {entryId:entry.entryId,kind:'untouched'};
  if(entry.phase==='clean')return {entryId:entry.entryId,kind:'already-clean'};
  let current:RouteObservation;try{current=observation(observed,entry,proof);}catch{return {entryId:entry.entryId,kind:'blocked',reason:'foreign-or-changed'};}
  if(current.matches.length===0)return {entryId:entry.entryId,kind:'absent-proven'};
  if(entry.phase==='intent'||!entry.installedReceipt)return {entryId:entry.entryId,kind:'blocked',reason:'unproved-intent'};
  if(!same(current.matches[0],entry.installed))return {entryId:entry.entryId,kind:'blocked',reason:'foreign-or-changed'};
  if(proof.verifyInstalled(entry.installedReceipt,journal,entry)!==true||proof.verifyStillOwned(entry.installedReceipt,current)!==true)return {entryId:entry.entryId,kind:'blocked',reason:'ownership-unproved'};
  return {entryId:entry.entryId,kind:'compare-owned-row'}; // not delete permission; native atomic identity/CAS still missing
}
/** Re-run classification immediately before any hypothetical native CAS. This is still only pure data. */
export function compareTunRollback(raw:unknown,receipt:unknown,entryId:unknown,fresh:unknown,proof:TunProofVerifier):boolean{
  try{return inspectTunRollback(raw,receipt,entryId,fresh,proof).kind==='compare-owned-row';}catch{return false;}
}
/** No cleanup proof until exact scoped absence is freshly established. If a native removal was used,
 * its receipt must bind ownership and observation; absent-without-removal is simply observed absent. */
export function proposeTunClean(raw:unknown,receipt:unknown,entryId:unknown,observed:unknown,removalRaw:unknown|null,proof:TunProofVerifier):TunJournal{
  const journal=durable(raw,receipt,proof),entry=entryFor(journal,entryId),current=observation(observed,entry,proof);
  if(!journal.recovery||!['intent','applied'].includes(entry.phase)||current.matches.length!==0)return fail();
  let cleanReceiptId=current.observationId;
  if(removalRaw!==null){
    if(!entry.installedReceipt||!exactObject(removalRaw,['transactionId','entryId','installedReceiptId','observationId','receiptId'])||removalRaw.transactionId!==journal.transactionId||removalRaw.entryId!==entry.entryId||removalRaw.installedReceiptId!==entry.installedReceipt.receiptId||removalRaw.observationId!==current.observationId||!id(removalRaw.receiptId))return fail();
    const removal:RemovalReceipt={transactionId:journal.transactionId,entryId:entry.entryId,installedReceiptId:entry.installedReceipt.receiptId,observationId:current.observationId,receiptId:removalRaw.receiptId};
    if(proof.verifyRemoval(removal,current)!==true)return fail();cleanReceiptId=removal.receiptId;
  }
  return bumped(journal,{...entry,phase:'clean',cleanReceiptId});
}
/** Journal-level settlement only: NOT independent fresh OS rollback proof. Native final snapshot,
 * same-generation observation and owned process-exit proof remain an activation blocker. */
export function tunRecoveryJournalSettled(raw:unknown,receipt:unknown,proof:TunProofVerifier):boolean{
  try{const journal=durable(raw,receipt,proof);return journal.recovery&&journal.entries.every(e=>e.phase==='planned'||e.phase==='clean');}catch{return false;}
}
