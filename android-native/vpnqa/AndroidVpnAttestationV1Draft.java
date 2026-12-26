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

/** Exact existing timor/vpn/account-attestation/v1 receipt, dormant native-only verifier.
 * No production key or native account adapter exists. Generic VPN audience only:
 * v1 does not carry authority revision or engine/provider scope. Never use as a provider grant. */
public final class AndroidVpnAttestationV1Draft {
    public static final boolean PRODUCTION_ENABLED=false;
    private static final String DOMAIN="timor/vpn/account-attestation/v1", AUD="timor-launcher-vpn";
    private static final long TTL=30_000, DEADLINE=5_000, SAFE_INTEGER=9_007_199_254_740_991L;
    private static final BigInteger P256_ORDER=new BigInteger("FFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551",16);
    private static final String[] FIELDS={"v","aud","uid","session","nonce","deviceKeyId","generation","issuedAt","expiresAt","authTime","gateOpen","vpnAllowed"};
    public static final class Identity {
        final String uid,authEpoch;final long authTime;
        public Identity(String uid,long authTime,String authEpoch){if(!uidOk(uid)||!positive(authTime)||!id(authEpoch))throw bad();this.uid=uid;this.authTime=authTime;this.authEpoch=authEpoch;}
        boolean same(Identity i){return i!=null&&uid.equals(i.uid)&&authTime==i.authTime&&authEpoch.equals(i.authEpoch);}
    }
    public static final class Challenge {
        public final String session,nonce,deviceKeyId,generation;
        private final long epoch,startWall,startMono; private final Identity owner;
        private Challenge(String session,String nonce,String key,String generation,long epoch,long wall,long mono,Identity owner){this.session=session;this.nonce=nonce;this.deviceKeyId=key;this.generation=generation;this.epoch=epoch;this.startWall=wall;this.startMono=mono;this.owner=owner;}
    }
    /** Opaque own object; only confirms generic v1 receipt offline. Never a provider-specific permission. */
    public static final class Lease {
        private final Identity owner;private final String session;private final long epoch,acceptedWall,acceptedMono,expiresWall,deadlineMono;
        private Lease(Identity owner,String session,long epoch,long wall,long mono,long expires){this.owner=owner;this.session=session;this.epoch=epoch;this.acceptedWall=wall;this.acceptedMono=mono;this.expiresWall=expires;this.deadlineMono=mono+(expires-wall);}
        public long expiresWall(){return expiresWall;}
    }
    private final PublicKey pin;private final String deviceKeyId,generation;private final LongSupplier wall,mono;private final SecureRandom entropy;
    private long epoch=0;private boolean fault=false;private String session;private Identity bound=null;private Challenge pending=null;private Lease active=null;
    private static IllegalArgumentException bad(){return new IllegalArgumentException("VPN account attestation unavailable");}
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
    /** Test-only package constructor. Future production adapter needs trusted native auth/device and immutable reviewed service pin. */
    AndroidVpnAttestationV1Draft(PublicKey nativePublic,PublicKey servicePin,String pinnedSha,String generation,LongSupplier wall,LongSupplier mono,SecureRandom entropy){
        if(!hash(pinnedSha)||!id(generation)||!p256(nativePublic)||!p256(servicePin)||!deviceId(servicePin).equals(pinnedSha)||wall==null||mono==null||entropy==null)throw bad();
        this.pin=servicePin;this.deviceKeyId=deviceId(nativePublic);this.generation=generation;this.wall=wall;this.mono=mono;this.entropy=entropy;this.session=randomId();
    }
    /** No production receipt pin or enrollment adapter. This method always denies, even if a flag is edited. */
    public static AndroidVpnAttestationV1Draft createProduction(){throw bad();}
    private String randomId(){byte[] x=new byte[16];entropy.nextBytes(x);return hex(x);}
    public synchronized Challenge challenge(Identity expected){
        if(fault)return null;
        try{
            long w=wall.getAsLong(),m=mono.getAsLong();
            if(expected==null||!positive(w)||m<0||expected.authTime>w/1000||(bound!=null&&!bound.same(expected))){revoke();return null;}
            // One in-flight challenge, no extension of old lease. A new demand invalidates prior lease.
            active=null;pending=new Challenge(session,randomId(),deviceKeyId,generation,epoch,w,m,expected);return pending;
        }catch(RuntimeException e){fault=true;pending=null;active=null;bound=null;return null;}
    }
    public synchronized void revoke(){epoch++;pending=null;active=null;bound=null;try{session=randomId();}catch(RuntimeException e){fault=true;}}
    private boolean timely(Challenge c,long w,long m){return c.epoch==epoch&&w>=c.startWall&&w-c.startWall<=DEADLINE&&m>=c.startMono&&m-c.startMono<=DEADLINE;}
    public synchronized Lease verify(Challenge c,byte[] response,Identity trustedCurrent){
        if(fault||c==null||c!=pending)return null;pending=null;
        try{
            long w=wall.getAsLong(),m=mono.getAsLong();if(!timely(c,w,m)||!c.owner.same(trustedCurrent)||!positive(w))return null;
            Map<String,Object> packet=new ReceiptJson(response==null?null:response.clone()).packet();Map<String,Object> b=body(packet.get("body"));
            String signature=str(packet,"signature");if(!signature.matches("[A-Za-z0-9_-]{86}"))return null;byte[] raw=Base64.getUrlDecoder().decode(signature);if(raw.length!=64||!Base64.getUrlEncoder().withoutPadding().encodeToString(raw).equals(signature))return null;
            long issued=num(b,"issuedAt"),expires=num(b,"expiresAt"),authTime=num(b,"authTime");
            if(num(b,"v")!=1||!AUD.equals(str(b,"aud"))||!uidOk(str(b,"uid"))||!c.owner.uid.equals(str(b,"uid"))||authTime!=c.owner.authTime||!positive(issued)||!positive(expires)||!positive(authTime)||authTime>issued/1000||issued>w||expires<=w||expires-issued>TTL||expires<=issued||!Boolean.TRUE.equals(b.get("gateOpen"))||!Boolean.TRUE.equals(b.get("vpnAllowed")))return null;
            if(!c.session.equals(str(b,"session"))||!c.nonce.equals(str(b,"nonce"))||!c.deviceKeyId.equals(str(b,"deviceKeyId"))||!c.generation.equals(str(b,"generation")))return null;
            Signature verifier=Signature.getInstance("SHA256withECDSA");verifier.initVerify(pin);verifier.update(canonical(b));if(!verifier.verify(der(raw)))return null;
            long w2=wall.getAsLong(),m2=mono.getAsLong();if(!timely(c,w2,m2)||w2<w||m2<m||expires<=w2||m2>Long.MAX_VALUE-(expires-w2))return null;
            bound=c.owner;active=new Lease(c.owner,c.session,epoch,w2,m2,expires);return active;
        }catch(Exception e){return null;}
    }
    public synchronized boolean currentGenericReceipt(Lease lease,Identity trustedCurrent){
        if(fault||lease==null||lease!=active||lease.epoch!=epoch)return false;
        boolean ok=false;try{long w=wall.getAsLong(),m=mono.getAsLong();ok=lease.owner.same(trustedCurrent)&&lease.session.equals(session)&&w>=lease.acceptedWall&&w<lease.expiresWall&&m>=lease.acceptedMono&&m<lease.deadlineMono;}catch(RuntimeException ignored){}
        if(!ok)revoke();return ok;
    }
    /** v1 lacks a signed authority revision/provider. No local metadata may upgrade generic receipt to a provider lease. */
    public boolean currentProviderGrant(Lease lease,Identity trustedCurrent,long authorityRevision,String provider){return false;}
    @SuppressWarnings("unchecked") private static Map<String,Object> body(Object v){if(!(v instanceof Map))throw bad();Map<String,Object> b=(Map<String,Object>)v;if(b.size()!=FIELDS.length)throw bad();for(String f:FIELDS)if(!b.containsKey(f))throw bad();return b;}
    private static String str(Map<String,Object> o,String k){Object v=o.get(k);if(!(v instanceof String))throw bad();return (String)v;}
    private static long num(Map<String,Object> o,String k){Object v=o.get(k);if(!(v instanceof Long))throw bad();return (Long)v;}
    /** Allowed strings are strictly ASCII identifiers; JSON.stringify array canonicalization is exact, no Unicode or escaping ambiguity. */
    private static String quote(String s){if(s==null||!s.matches("[A-Za-z0-9_/-]+"))throw bad();return "\""+s+"\"";}
    static byte[] canonical(Map<String,Object> b){
        String s="["+quote(DOMAIN)+","+num(b,"v")+","+quote(str(b,"aud"))+","+quote(str(b,"uid"))+","+quote(str(b,"session"))+","+quote(str(b,"nonce"))+","+quote(str(b,"deviceKeyId"))+","+quote(str(b,"generation"))+","+num(b,"issuedAt")+","+num(b,"expiresAt")+","+num(b,"authTime")+","+(Boolean.TRUE.equals(b.get("gateOpen"))?"true":"false")+","+(Boolean.TRUE.equals(b.get("vpnAllowed"))?"true":"false")+"]";return s.getBytes(StandardCharsets.US_ASCII);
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
        Map<String,Object> object(int depth){take('{');Map<String,Object> out=new HashMap<>();if(peek()=='}'){pos++;return out;}while(true){String k=string();if(out.containsKey(k)||out.size()>=12)throw bad();take(':');out.put(k,value(depth));char c=peek();if(c=='}'){pos++;return out;}take(',');}}
        Map<String,Object> packet(){Map<String,Object> p=object(0);ws();if(pos!=raw.length()||p.size()!=2||!p.containsKey("body")||!p.containsKey("signature"))throw bad();return p;}
    }
}
