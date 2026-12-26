import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {VPN_ACCOUNT_ATTESTATION_ENABLED,createProductionVpnAttestation,VpnAttestationVerifierDraft,vpnAttestationBytes,vpnDeviceId,type VpnAttestationBody} from '../src/main/vpn/accountAttestationDraft';
const pair=()=>generateKeyPairSync('ec',{namedCurve:'prime256v1'});
function fixture(){const server=pair(),native=pair(),foreign=pair(),generation='f'.repeat(32);let wall=1_800_000_000_000,mono=100;
 const v=new VpnAttestationVerifierDraft(native.publicKey,server.publicKey.export({type:'spki',format:'pem'}).toString(),vpnDeviceId(server.publicKey),generation,()=>wall,()=>mono);
 const make=(c:ReturnType<typeof v.challenge>,uid='fixture-user'):VpnAttestationBody=>({v:1,aud:'timor-launcher-vpn',uid,session:c.session,nonce:c.nonce,deviceKeyId:c.deviceKeyId,generation,issuedAt:wall,expiresAt:wall+30_000,authTime:Math.floor(wall/1000)-10,gateOpen:true,vpnAllowed:true});
 const expected=()=>({uid:'fixture-user',authTime:Math.floor(wall/1000)-10});
 const check=(c:ReturnType<typeof v.challenge>,value:unknown)=>v.verify(c,value,expected());
 const packet=(body:VpnAttestationBody,key=server.privateKey)=>({body,signature:sign('sha256',vpnAttestationBytes(body),{key,dsaEncoding:'ieee-p1363'}).toString('base64url')});return {v,make,packet,foreign,check,move:(n:number)=>{wall+=n;mono+=n;}};
}
test('hard disabled; valid pinned signer and own one-use challenge bind signed UID not arbitrary renderer UID',()=>{assert.equal(VPN_ACCOUNT_ATTESTATION_ENABLED,false);assert.throws(()=>createProductionVpnAttestation());const {v,make,packet,check}=fixture(),c=v.challenge(),b=make(c);assert.equal(check({...c},packet(b)),null);assert.deepEqual(check(c,packet(b)),{uid:b.uid,session:b.session,expiresAt:b.expiresAt,gateOpen:true,vpnAllowed:true});assert.equal(check(c,packet(b)),null);const other=v.challenge();assert.equal(check(other,packet(make(other,'different-account'))),null);});
test('wrong pin, nonce, session, generation, device, expired and malformed signed envelope denied',()=>{const {v,make,packet,foreign,move,check}=fixture();for(const field of ['nonce','session','generation','deviceKeyId'] as const){const c=v.challenge(),b=make(c);b[field]='a'.repeat(field==='deviceKeyId'?64:32);assert.equal(check(c,packet(b)),null);}let c=v.challenge();assert.equal(check(c,packet(make(c),foreign.privateKey)),null);c=v.challenge();assert.equal(check(c,{...packet(make(c)),token:'synthetic'}),null);c=v.challenge();const p=packet(make(c));move(5001);assert.equal(check(c,p),null);c=v.challenge();const b=make(c);b.expiresAt=b.issuedAt+30_001;assert.equal(check(c,packet(b)),null);});
test('native local revoke invalidates old challenge and rotates local session; foreign key cannot verify',()=>{const {v,make,packet,check}=fixture(),c=v.challenge(),p=packet(make(c));v.revoke();const n=v.challenge();assert.notEqual(n.session,c.session);assert.equal(check(c,p),null);assert.equal(check(n,packet(make(n)))?.uid,'fixture-user');});

test('native attestation getter is rejected without evaluation; immutable signed values only',()=>{const {v,make,packet,check}=fixture(),c=v.challenge(),b=make(c);let reads=0;const p=packet(b);Object.defineProperty(b,'uid',{enumerable:true,get(){reads++;return 'fixture-user';}});assert.equal(check(c,p),null);assert.equal(reads,0);});

test('native expected authentication time is bound to the signed receipt',()=>{const {v,make,packet,check}=fixture(),c=v.challenge(),b=make(c);b.authTime--;assert.equal(check(c,packet(b)),null);});
