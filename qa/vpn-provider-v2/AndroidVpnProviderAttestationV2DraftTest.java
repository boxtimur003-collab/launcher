package io.github.timorlauncher.app.vpnqa;

import java.nio.file.Files;import java.nio.file.Path;import java.nio.file.Paths;import java.nio.charset.StandardCharsets;import java.security.KeyFactory;import java.security.PublicKey;import java.security.SecureRandom;import java.security.spec.X509EncodedKeySpec;import java.util.Map;import java.util.HashMap;import java.util.Arrays;import java.util.concurrent.atomic.AtomicLong;
public final class AndroidVpnProviderAttestationV2DraftTest {
 static final long NOW=1800000000000L;static final String GENERATION=repeat("ab"),EPOCH=repeat("aa");
 static final AndroidVpnProviderAttestationV2Draft.Identity ID=new AndroidVpnProviderAttestationV2Draft.Identity("synthetic-uid_v2",NOW/1000,EPOCH);
 static AndroidVpnProviderAttestationV2Draft.Selection select(long ar,long gr,long pr,String provider){return new AndroidVpnProviderAttestationV2Draft.Selection(ar,repeat("b1"),gr,repeat("b2"),provider,repeat("b3"),pr,repeat("b4"));}
 static final AndroidVpnProviderAttestationV2Draft.Selection SELECT=select(7,9,4,"xray-26.12.22");
 static Path root;static int tests=0;
 static String repeat(String s){StringBuilder b=new StringBuilder();for(int i=0;i<16;i++)b.append(s);return b.toString();}
 static void need(boolean b){if(!b)throw new AssertionError("fixture assertion");}static void pass(String l){tests++;System.out.println("PASS "+l);}
 static byte[] read(String file)throws Exception{return Files.readAllBytes(root.resolve(file));}static String text(String f)throws Exception{return new String(read(f),StandardCharsets.US_ASCII);}static PublicKey key(String f)throws Exception{return KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(read(f)));}
 static final class Entropy extends SecureRandom{private int n=0;@Override public void nextBytes(byte[] b){Arrays.fill(b,(byte)(++n*0x11));}}
 static final class F {final AtomicLong wall=new AtomicLong(NOW),mono=new AtomicLong(1000);final AndroidVpnProviderAttestationV2Draft v;F()throws Exception{this(text("pin.txt"));}F(String pin)throws Exception{v=new AndroidVpnProviderAttestationV2Draft(key("native.der"),key("service.der"),pin,GENERATION,ID,0,wall::get,mono::get,new Entropy());}AndroidVpnProviderAttestationV2Draft.Challenge challenge(){return v.challenge(ID,SELECT,1);}AndroidVpnProviderAttestationV2Draft.Lease accept()throws Exception{AndroidVpnProviderAttestationV2Draft.Lease l=v.verify(challenge(),read("good.json"),ID,SELECT);need(l!=null);return l;}}
 public static void main(String[] args)throws Exception{
  root=Paths.get(args[0]);need(!AndroidVpnProviderAttestationV2Draft.PRODUCTION_ENABLED);try{AndroidVpnProviderAttestationV2Draft.createProduction();throw new AssertionError();}catch(IllegalArgumentException e){}try{new F(null);throw new AssertionError();}catch(IllegalArgumentException e){}pass("no production/missing pin denies");
  Map<String,Object>b=new HashMap<>();b.put("v",2L);b.put("aud","timor-launcher-vpn-provider");b.put("uid","synthetic-uid_v2");b.put("authTime",NOW/1000);b.put("authEpoch",EPOCH);b.put("session",repeat("11"));b.put("nonce",repeat("22"));b.put("deviceKeyId",text("device-id.txt"));b.put("generation",GENERATION);b.put("sequence",1L);b.put("authorityRevision",7L);b.put("authorityGeneration",repeat("b1"));b.put("grantRevision",9L);b.put("grantGeneration",repeat("b2"));b.put("providerId","xray-26.12.22");b.put("profileId",repeat("b3"));b.put("profileRevision",4L);b.put("keyId",repeat("b4"));b.put("issuedAt",NOW);b.put("expiresAt",NOW+30000);b.put("gateOpen",true);b.put("vpnAllowed",true);need(Arrays.equals(AndroidVpnProviderAttestationV2Draft.canonical(b),read("canonical.bin")));pass("Android canonical bytes match server CAS-issued Node v2 receipt");
  F f=new F();AndroidVpnProviderAttestationV2Draft.Challenge c=f.challenge();AndroidVpnProviderAttestationV2Draft.Lease l=f.v.verify(c,read("good.json"),ID,SELECT);need(l!=null&&f.v.current(l,ID,SELECT));need(!f.v.currentProviderGrant(l,ID,SELECT));need(f.v.verify(c,read("good.json"),ID,SELECT)==null);pass("P1363 synthetic v2 verifies and one-use challenge rejects replay");
  for(String name:new String[]{"wrong-provider","authority-revision","profile-revision","grant-revision","wrong-uid","wrong-epoch","wrong-key","wrong-device","wrong-generation","wrong-session","wrong-nonce","wrong-sequence","v1","aud","expired","too-long","unknown-provider","unknown-field","wrong-signer","duplicate","padded"}){f=new F();need(f.v.verify(f.challenge(),read(name+".json"),ID,SELECT)==null);pass(name+" denied");}
  f=new F();c=f.challenge();f.v.revoke();need(f.v.verify(c,read("good.json"),ID,SELECT)==null);pass("logout before receipt denies");
  f=new F();l=f.accept();f.v.revoke();need(!f.v.current(l,ID,SELECT));pass("logout after receipt denies");
  f=new F();l=f.accept();need(!f.v.current(l,ID,select(7,9,5,"xray-26.12.22")));pass("old profile lease denied when current revision changes");
  f=new F();l=f.accept();need(!f.v.current(l,ID,select(8,9,4,"xray-26.12.22")));pass("authority revision change invalidates lease");
  f=new F();l=f.accept();need(!f.v.current(l,ID,select(7,10,4,"xray-26.12.22")));pass("approval revision change invalidates lease");
  f=new F();l=f.accept();need(!f.v.current(l,ID,select(7,9,4,"sing-box-1.14.11")));pass("provider switch invalidates lease, no fallback");
  f=new F();l=f.accept();need(!f.v.current(l,new AndroidVpnProviderAttestationV2Draft.Identity("synthetic-uid_v2",NOW/1000,repeat("bb")),SELECT));pass("auth epoch changes invalidate lease");
  f=new F();l=f.accept();f.mono.addAndGet(30001);need(!f.v.current(l,ID,SELECT));pass("monotonic expiry despite frozen wall");
  f=new F();c=f.challenge();f.mono.addAndGet(5001);need(f.v.verify(c,read("good.json"),ID,SELECT)==null);pass("late receipt denied");
  f=new F();l=f.accept();f.v.challenge(ID,SELECT,2);need(!f.v.current(l,ID,SELECT));pass("fresh challenge invalidates old lease");
  f=new F();l=f.accept();need(f.v.challenge(new AndroidVpnProviderAttestationV2Draft.Identity("synthetic-uid_v2",NOW/1000,repeat("bb")),SELECT,2)==null);need(!f.v.current(l,ID,SELECT));pass("wrong account epoch challenge cannot preserve old lease");
  f=new F();l=f.accept();need(f.v.challenge(ID,SELECT,1)==null);need(!f.v.current(l,ID,SELECT));need(f.v.challenge(ID,SELECT,2)==null);pass("reused native sequence retires verifier and invalidates lease");
  f=new F();c=f.challenge();need(f.v.verify(c,read("wrong-signer.json"),ID,SELECT)==null);need(f.v.challenge(ID,SELECT,1)==null);pass("failed receipt cannot reuse reserved sequence");
  f=new F();l=f.accept();f.v.revoke();need(f.v.challenge(ID,SELECT,2)==null);pass("logout permanently retires enrolled native instance");
  f=new F();need(f.v.challenge(new AndroidVpnProviderAttestationV2Draft.Identity("synthetic-other",NOW/1000,EPOCH),SELECT,1)==null);need(f.v.challenge(ID,SELECT,1)==null);pass("foreign account cannot reuse native enrollment");
  f=new F();need(f.v.challenge(ID,SELECT,2)==null);pass("unreserved sequence gap denied");
  f=new F();l=f.accept();f.wall.decrementAndGet();need(!f.v.current(l,ID,SELECT));pass("wall rollback invalidates lease");
  f=new F();l=f.accept();f.mono.decrementAndGet();need(!f.v.current(l,ID,SELECT));pass("monotonic rollback invalidates lease");
  f=new F();l=f.accept();need(!f.v.currentProviderGrant(l,ID,SELECT));pass("valid synthetic receipt never enables production provider");
  try{new F((text("pin.txt").startsWith("0")?"1":"0")+text("pin.txt").substring(1));throw new AssertionError();}catch(IllegalArgumentException expected){}pass("wrong pinned service hash denies");
  try{new AndroidVpnProviderAttestationV2Draft(key("native.der"),key("wrong.der"),text("pin.txt"),GENERATION,ID,0,()->NOW,()->1000L,new Entropy());throw new AssertionError();}catch(IllegalArgumentException expected){}pass("different service key even with claimed pin denies");
  AndroidVpnProviderAttestationV2Draft floor=new AndroidVpnProviderAttestationV2Draft(key("native.der"),key("service.der"),text("pin.txt"),GENERATION,ID,5,()->NOW,()->1000L,new Entropy());
  need(floor.challenge(ID,SELECT,6)!=null);need(floor.challenge(ID,SELECT,6)==null);pass("trusted enrollment sequence floor and one reservation enforced");
  AndroidVpnProviderAttestationV2Draft fault=new AndroidVpnProviderAttestationV2Draft(key("native.der"),key("service.der"),text("pin.txt"),GENERATION,ID,0,()->{throw new IllegalStateException();},()->1000L,new Entropy());
  need(fault.challenge(ID,SELECT,1)==null);need(fault.challenge(ID,SELECT,1)==null);pass("native time source fault permanently denies");
  f=new F();c=f.challenge();final F pending=f;Thread logout=new Thread(()->pending.v.revoke());logout.start();logout.join();need(f.v.verify(c,read("good.json"),ID,SELECT)==null);pass("separate thread logout before pending signed result denies");
  System.out.println("ANDROID_VPN_PROVIDER_V2_NATIVE_DRAFT_PASS "+tests);
 }
}
