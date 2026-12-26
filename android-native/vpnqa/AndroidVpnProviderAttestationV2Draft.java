package io.github.timorlauncher.app.vpnqa;

import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.AlgorithmParameters;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECFieldFp;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.function.LongSupplier;

/** Dormant native-only provider-specific v2 verifier. No production pin or trusted
 * enrollment/identity/current-selection adapter. Never accepts v1 or renderer auth.
 * Receipt checks are offline evidence; no provider start/permission or routing API. */
public final class AndroidVpnProviderAttestationV2Draft {
    public static final boolean PRODUCTION_ENABLED=false;
    private static final String DOMAIN="timor/vpn/provider-attestation/v2", AUD="timor-launcher-vpn-provider";
    private static final long TTL=30_000, DEADLINE=5_000, SAFE_INTEGER=9_007_199_254_740_991L;
    private static final BigInteger P256_ORDER=new BigInteger("FFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551",16);
    private static final String[] FIELDS={"v","aud","uid","authTime","authEpoch","session","nonce","deviceKeyId","generation","sequence","authorityRevision","authorityGeneration","grantRevision","grantGeneration","providerId","profileId","profileRevision","keyId","issuedAt","expiresAt","gateOpen","vpnAllowed"};
    public static final class Identity {
        final String uid,authEpoch;final long authTime;
        public Identity(String uid,long authTime,String authEpoch){if(!uidOk(uid)||!positive(authTime)||!id(authEpoch))throw bad();this.uid=uid;this.authTime=authTime;this.authEpoch=authEpoch;}
        boolean same(Identity i){return i!=null&&uid.equals(i.uid)&&authTime==i.authTime&&authEpoch.equals(i.authEpoch);}
        boolean matches(Map<String,Object>b){return uid.equals(str(b,"uid"))&&authTime==num(b,"authTime")&&authEpoch.equals(str(b,"authEpoch"));}
    }
    public static final class Selection {
        final long authorityRevision,grantRevision,profileRevision;final String authorityGeneration,grantGeneration,providerId,profileId,keyId;
        public Selection(long ar,String ag,long gr,String gg,String provider,String profile,long pr,String key){
            if(!positive(ar)||!id(ag)||!positive(gr)||!id(gg)||!providerOk(provider)||!id(profile)||!positive(pr)||!id(key))throw bad();authorityRevision=ar;authorityGeneration=ag;grantRevision=gr;grantGeneration=gg;providerId=provider;profileId=profile;profileRevision=pr;keyId=key;
        }
        boolean same(Selection s){return s!=null&&authorityRevision==s.authorityRevision&&authorityGeneration.equals(s.authorityGeneration)&&grantRevision==s.grantRevision&&grantGeneration.equals(s.grantGeneration)&&providerId.equals(s.providerId)&&profileId.equals(s.profileId)&&profileRevision==s.profileRevision&&keyId.equals(s.keyId);}
        boolean matches(Map<String,Object> b){return authorityRevision==num(b,"authorityRevision")&&authorityGeneration.equals(str(b,"authorityGeneration"))&&grantRevision==num(b,"grantRevision")&&grantGeneration.equals(str(b,"grantGeneration"))&&providerId.equals(str(b,"providerId"))&&profileId.equals(str(b,"profileId"))&&profileRevision==num(b,"profileRevision")&&keyId.equals(str(b,"keyId"));}
    }
    private static boolean providerOk(String p){return "sing-box-1.14.11".equals(p)||"xray-26.12.22".equals(p);}
    public static final class Challenge {
        public final String session,nonce,deviceKeyId,generation;public final long sequence;private final long epoch,w,m;private final Identity owner;private final Selection selected;
        private Challenge(String s,String n,String d,String g,long epoch,long w,long m,long seq,Identity owner,Selection selected){session=s;nonce=n;deviceKeyId=d;generation=g;this.epoch=epoch;this.w=w;this.m=m;sequence=seq;this.owner=owner;this.selected=selected;}
    }
    public static final class Lease {private final Identity owner;private final Selection selected;private final long epoch,sequence,w,m,expires,deadline;private Lease(Identity i,Selection s,long epoch,long sequence,long w,long m,long e){owner=i;selected=s;this.epoch=epoch;this.sequence=sequence;this.w=w;this.m=m;expires=e;deadline=m+e-w;}}
    private final PublicKey pin;private final String deviceKeyId,generation;private final LongSupplier wall,mono;private final SecureRandom entropy;private final Identity enrollmentIdentity;
    private long epoch=0,lastReservedSequence;private boolean fault=false,retired=false;private String session;private Challenge pending;private Lease active;private String lastNonce;
    private static IllegalArgumentException bad(){return new IllegalArgumentException("VPN provider attestation unavailable");}
    private static boolean positive(long x){return x>0&&x<=SAFE_INTEGER;}
    private static boolean uidOk(String s){return s!=null&&s.matches("[A-Za-z0-9_-]{1,128}")&&!s.matches("__.*__");}
    private static boolean id(String s){return s!=null&&s.matches("[a-f0-9]{32}");}
    private static boolean hash(String s){return s!=null&&s.matches("[a-f0-9]{64}");}
    private static boolean p256(PublicKey key){
        if(!(key instanceof ECPublicKey)||!"X.509".equalsIgnoreCase(key.getFormat()))return false;
        try{
            ECParameterSpec actual=((ECPublicKey)key).getParams();AlgorithmParameters parameters=AlgorithmParameters.getInstance("EC");parameters.init(new ECGenParameterSpec("secp256r1"));ECParameterSpec expected=parameters.getParameterSpec(ECParameterSpec.class);
            return actual!=null&&actual.getCurve().getField() instanceof ECFieldFp&&expected.getCurve().getField() instanceof ECFieldFp&&
                ((ECFieldFp)actual.getCurve().getField()).getP().equals(((ECFieldFp)expected.getCurve().getField()).getP())&&
                actual.getCurve().getA().equals(expected.getCurve().getA())&&actual.getCurve().getB().equals(expected.getCurve().getB())&&
                actual.getGenerator().equals(expected.getGenerator())&&actual.getOrder().equals(expected.getOrder())&&actual.getCofactor()==expected.getCofactor();
        }catch(Exception e){return false;}
    }
    static String deviceId(PublicKey key){try{if(!p256(key)||key.getEncoded()==null)throw bad();return hex(MessageDigest.getInstance("SHA-256").digest(key.getEncoded()));}catch(Exception e){throw bad();}}
    private static String hex(byte[] data){StringBuilder s=new StringBuilder(data.length*2);for(byte b:data){int n=b&255;s.append(Character.forDigit(n>>>4,16)).append(Character.forDigit(n&15,16));}return s.toString();}
    /** Package-local synthetic constructor. Future enrollment must supply a trusted
     * account/device binding and server-confirmed sequence floor. No renderer path. */
    AndroidVpnProviderAttestationV2Draft(PublicKey nativePub,PublicKey servicePin,String pinnedSha,String generation,Identity enrollmentIdentity,long sequenceFloor,LongSupplier wall,LongSupplier mono,SecureRandom entropy){
        if(!hash(pinnedSha)||!id(generation)||!p256(nativePub)||!p256(servicePin)||!deviceId(servicePin).equals(pinnedSha)||enrollmentIdentity==null||!enrollmentIdentity.uid.matches("synthetic-[A-Za-z0-9_-]{1,100}")||sequenceFloor<0||sequenceFloor>=SAFE_INTEGER||wall==null||mono==null||entropy==null)throw bad();
        pin=servicePin;deviceKeyId=deviceId(nativePub);this.generation=generation;this.enrollmentIdentity=enrollmentIdentity;lastReservedSequence=sequenceFloor;this.wall=wall;this.mono=mono;this.entropy=entropy;session=randomId();
    }
    /** Missing immutable build pin and trusted native adapters: always deny. */
    public static AndroidVpnProviderAttestationV2Draft createProduction(){throw bad();}
    private String randomId(){byte[] x=new byte[16];entropy.nextBytes(x);return hex(x);}
    private void clear(){epoch++;pending=null;active=null;lastNonce=null;}
    /** Logout/revoke permanently retires this enrollment instance. A stale account cannot recreate a challenge. */
    public synchronized void revoke(){clear();retired=true;}
    private void failClosed(){clear();fault=true;retired=true;}
    public synchronized Challenge challenge(Identity identity,Selection selected,long sequence){
        if(fault||retired)return null;
        // A new demand always invalidates previous lease and pending response first.
        active=null;pending=null;
        try{
            long w=wall.getAsLong(),m=mono.getAsLong();
            if(identity==null||!enrollmentIdentity.same(identity)||selected==null||!positive(sequence)||sequence!=lastReservedSequence+1||!positive(w)||m<0||identity.authTime>w/1000){revoke();return null;}
            String nonce=randomId();if(nonce.equals(session)||nonce.equals(lastNonce)){failClosed();return null;}
            // Sequence is reserved locally before network handoff. Unknown delivery
            // cannot be retried on this instance; no rollback of sequence on denial.
            lastReservedSequence=sequence;lastNonce=nonce;
            pending=new Challenge(session,nonce,deviceKeyId,generation,epoch,w,m,sequence,identity,selected);return pending;
        }catch(RuntimeException e){failClosed();return null;}
    }
    private boolean timely(Challenge c,long w,long m){return c.epoch==epoch&&w>=c.w&&w-c.w<=DEADLINE&&m>=c.m&&m-c.m<=DEADLINE;}
    public synchronized Lease verify(Challenge c,byte[] response,Identity current,Selection selected){
        if(fault||retired||c==null||c!=pending)return null;pending=null;
        try{long w=wall.getAsLong(),m=mono.getAsLong();if(!timely(c,w,m)||!positive(w)||!c.owner.same(current)||!enrollmentIdentity.same(current)||!c.selected.same(selected)||c.sequence!=lastReservedSequence)return null;
            Map<String,Object> p=new ReceiptJson(response==null?null:response.clone()).packet(),b=body(p.get("body"));String signature=str(p,"signature");if(!signature.matches("[A-Za-z0-9_-]{86}"))return null;byte[] raw=Base64.getUrlDecoder().decode(signature);if(raw.length!=64||!Base64.getUrlEncoder().withoutPadding().encodeToString(raw).equals(signature))return null;
            long issued=num(b,"issuedAt"),expires=num(b,"expiresAt"),authTime=num(b,"authTime");if(num(b,"v")!=2||!AUD.equals(str(b,"aud"))||!c.owner.matches(b)||!c.selected.matches(b)||!positive(issued)||!positive(expires)||authTime>issued/1000||issued>w||expires<=w||expires-issued>TTL||expires<=issued||!Boolean.TRUE.equals(b.get("gateOpen"))||!Boolean.TRUE.equals(b.get("vpnAllowed")))return null;
            if(!c.session.equals(str(b,"session"))||!c.nonce.equals(str(b,"nonce"))||!c.deviceKeyId.equals(str(b,"deviceKeyId"))||!c.generation.equals(str(b,"generation"))||c.sequence!=num(b,"sequence"))return null;
            Signature verifier=Signature.getInstance("SHA256withECDSA");verifier.initVerify(pin);verifier.update(canonical(b));if(!verifier.verify(der(raw)))return null;
            long w2=wall.getAsLong(),m2=mono.getAsLong();if(!timely(c,w2,m2)||w2<w||m2<m||expires<=w2||m2>Long.MAX_VALUE-(expires-w2))return null;active=new Lease(c.owner,c.selected,epoch,c.sequence,w2,m2,expires);return active;
        }catch(Exception e){return null;}
    }
    /** Exact currently matched offline receipt. Not permission to start any provider. */
    public synchronized boolean current(Lease lease,Identity current,Selection selected){if(fault||retired||lease==null||lease!=active||lease.epoch!=epoch||lease.sequence!=lastReservedSequence)return false;boolean ok=false;try{long w=wall.getAsLong(),m=mono.getAsLong();ok=lease.owner.same(current)&&enrollmentIdentity.same(current)&&lease.selected.same(selected)&&w>=lease.w&&w<lease.expires&&m>=lease.m&&m<lease.deadline;}catch(RuntimeException ignored){}if(!ok)revoke();return ok;}
    /** Native provider gate remains hard-off even for a cryptographically valid synthetic receipt. */
    public boolean currentProviderGrant(Lease lease,Identity current,Selection selected){return false;}
    @SuppressWarnings("unchecked") private static Map<String,Object> body(Object v){if(!(v instanceof Map))throw bad();Map<String,Object> b=(Map<String,Object>)v;if(b.size()!=FIELDS.length)throw bad();for(String f:FIELDS)if(!b.containsKey(f))throw bad();return b;}
    private static String str(Map<String,Object> o,String k){Object v=o.get(k);if(!(v instanceof String))throw bad();return (String)v;}
    private static long num(Map<String,Object> o,String k){Object v=o.get(k);if(!(v instanceof Long))throw bad();return (Long)v;}
    /** Allowed strings are strictly ASCII identifiers; JSON.stringify array canonicalization is exact, no Unicode or escaping ambiguity. */
    private static String quote(String s){if(s==null||!s.matches("[A-Za-z0-9_./-]+"))throw bad();return "\""+s+"\"";}
    static byte[] canonical(Map<String,Object> b){
        StringBuilder s=new StringBuilder("[").append(quote(DOMAIN));
        for(String field:FIELDS){s.append(',');Object value=b.get(field);if(value instanceof String)s.append(quote((String)value));else if(value instanceof Long)s.append(value);else if(value instanceof Boolean)s.append(value.toString());else throw bad();}
        return s.append(']').toString().getBytes(StandardCharsets.US_ASCII);
    }
    /** Node/server signs IEEE-P1363 r||s; Android Java Signature expects canonical DER sequence. */
    private static byte[] der(byte[] raw){
        if(raw.length!=64)throw bad();byte[] r=new byte[32],s=new byte[32];System.arraycopy(raw,0,r,0,32);System.arraycopy(raw,32,s,0,32);BigInteger ri=new BigInteger(1,r),si=new BigInteger(1,s);if(ri.signum()<=0||si.signum()<=0||ri.compareTo(P256_ORDER)>=0||si.compareTo(P256_ORDER)>=0)throw bad();r=ri.toByteArray();s=si.toByteArray();ByteArrayOutputStream out=new ByteArrayOutputStream(72);out.write(0x30);out.write(r.length+s.length+4);out.write(2);out.write(r.length);out.write(r,0,r.length);out.write(2);out.write(s.length);out.write(s,0,s.length);return out.toByteArray();
    }
    /** Strict small JSON reader for exactly packet/body. No duplicate keys/escapes/arrays/floats/foreign fields.
     * All valid server fields are ASCII and JSON.stringify produces unescaped identifiers. */
    private static final class ReceiptJson {
        final String raw;int pos=0;
        ReceiptJson(byte[] bytes){if(bytes==null||bytes.length<1||bytes.length>4096)throw bad();for(byte b:bytes)if((b&255)>127)throw bad();raw=new String(bytes,StandardCharsets.US_ASCII);}
        void ws(){while(pos<raw.length()&&" \r\n\t".indexOf(raw.charAt(pos))>=0)pos++;}
        char peek(){ws();if(pos>=raw.length())throw bad();return raw.charAt(pos);}
        void take(char c){if(peek()!=c)throw bad();pos++;}
        String string(){take('"');int start=pos;while(pos<raw.length()&&raw.charAt(pos)!='"'){char c=raw.charAt(pos++);if(c<33||c>126||c=='\\')throw bad();}if(pos>=raw.length()||pos-start>256)throw bad();return raw.substring(start,pos++);}
        Object value(int depth){char c=peek();if(c=='"')return string();if(c=='{'){if(depth!=0)throw bad();return object(depth+1);}if(raw.startsWith("true",pos)){pos+=4;return Boolean.TRUE;}if(raw.startsWith("false",pos)){pos+=5;return Boolean.FALSE;}int start=pos;if(c<'1'||c>'9')throw bad();while(pos<raw.length()&&raw.charAt(pos)>='0'&&raw.charAt(pos)<='9')pos++;if(pos-start>16)throw bad();long n=Long.parseLong(raw.substring(start,pos));if(!positive(n))throw bad();return n;}
        Map<String,Object> object(int depth){take('{');Map<String,Object> out=new HashMap<>();if(peek()=='}'){pos++;return out;}while(true){String k=string();if(out.containsKey(k)||out.size()>=22)throw bad();take(':');out.put(k,value(depth));char c=peek();if(c=='}'){pos++;return out;}take(',');}}
        Map<String,Object> packet(){Map<String,Object> p=object(0);ws();if(pos!=raw.length()||p.size()!=2||!p.containsKey("body")||!p.containsKey("signature"))throw bad();return p;}
    }
}
