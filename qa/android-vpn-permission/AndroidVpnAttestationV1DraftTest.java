package io.github.timorlauncher.app.vpnqa;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.spec.X509EncodedKeySpec;
import java.util.Map;
import java.util.HashMap;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicLong;

public final class AndroidVpnAttestationV1DraftTest {
 static final long NOW=1800000000000L;static final String GENERATION="abababababababababababababababab",EPOCH="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
 static final AndroidVpnAttestationV1Draft.Identity ID=new AndroidVpnAttestationV1Draft.Identity("synthetic-uid_1",NOW/1000,EPOCH);
 static Path root;static int checks=0;
 static void need(boolean b){if(!b)throw new AssertionError("fixture assertion");}
 static void pass(String s){checks++;System.out.println("PASS "+s);}
 static byte[] read(String file)throws Exception{return Files.readAllBytes(root.resolve(file));}
 static String text(String file)throws Exception{return new String(read(file),StandardCharsets.US_ASCII);}
 static PublicKey key(String file)throws Exception{return KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(read(file)));}
 static final class Entropy extends SecureRandom {private int n=0;@Override public void nextBytes(byte[] b){Arrays.fill(b,(byte)(++n*0x11));}}
 static final class Fixture {
  final AtomicLong wall=new AtomicLong(NOW),mono=new AtomicLong(1000);final AndroidVpnAttestationV1Draft verifier;
  Fixture()throws Exception{this(key("native.der"),key("service.der"),text("pin.txt"));}
  Fixture(PublicKey nativeKey,PublicKey servicePin,String pin){verifier=new AndroidVpnAttestationV1Draft(nativeKey,servicePin,pin,GENERATION,wall::get,mono::get,new Entropy());}
  AndroidVpnAttestationV1Draft.Challenge challenge(){AndroidVpnAttestationV1Draft.Challenge c=verifier.challenge(ID);need(c!=null);return c;}
  AndroidVpnAttestationV1Draft.Lease accept()throws Exception{AndroidVpnAttestationV1Draft.Lease l=verifier.verify(challenge(),read("good.json"),ID);need(l!=null);return l;}
 }
 public static void main(String[] args)throws Exception{
  root=Paths.get(args[0]);need(!AndroidVpnAttestationV1Draft.PRODUCTION_ENABLED);
  try{AndroidVpnAttestationV1Draft.createProduction();throw new AssertionError();}catch(IllegalArgumentException expected){}
  for(String missing:new String[]{null,"","0"})try{new Fixture(key("native.der"),key("service.der"),missing);throw new AssertionError();}catch(IllegalArgumentException expected){}pass("no production/missing signer pin denies");
  try{new Fixture(key("native.der"),key("wrong.der"),text("pin.txt"));throw new AssertionError();}catch(IllegalArgumentException expected){}pass("wrong service SPKI pin rejected");
  Map<String,Object> canonical=new HashMap<>();canonical.put("v",1L);canonical.put("aud","timor-launcher-vpn");canonical.put("uid","synthetic-uid_1");canonical.put("session","11111111111111111111111111111111");canonical.put("nonce","22222222222222222222222222222222");canonical.put("deviceKeyId",text("device-id.txt"));canonical.put("generation",GENERATION);canonical.put("issuedAt",NOW);canonical.put("expiresAt",NOW+30000);canonical.put("authTime",NOW/1000);canonical.put("gateOpen",true);canonical.put("vpnAllowed",true);need(Arrays.equals(AndroidVpnAttestationV1Draft.canonical(canonical),read("canonical.bin")));pass("exact Java canonical array bytes equal actual server and Windows bytes");
  Fixture f=new Fixture();AndroidVpnAttestationV1Draft.Challenge c=f.challenge();need(c.deviceKeyId.equals(text("device-id.txt")));AndroidVpnAttestationV1Draft.Lease lease=f.verifier.verify(c,read("good.json"),ID);need(lease!=null&&f.verifier.currentGenericReceipt(lease,ID)&&lease.expiresWall()==NOW+30000);need(!f.verifier.currentProviderGrant(lease,ID,7,"xray"));need(!f.verifier.currentProviderGrant(lease,ID,7,"sing-box"));pass("Node P1363 receipt verifies in Android-compatible JCA; generic only, provider/revision not signed and denied");
  need(f.verifier.verify(c,read("good.json"),ID)==null);pass("one-use challenge rejects replay");
  for(String name:new String[]{"wrong-signer","wrong-uid","wrong-device","wrong-generation","wrong-session","wrong-nonce","wrong-auth-time","wrong-audience","too-long","expired","future","gate-denied","vpn-denied","wrong-version","extra-revision","extra-provider","tamper","duplicate","padded","decimal"}){f=new Fixture();need(f.verifier.verify(f.challenge(),read(name+".json"),ID)==null);pass(name+" denied");}
  f=new Fixture(key("wrong.der"),key("service.der"),text("pin.txt"));need(f.verifier.verify(f.challenge(),read("good.json"),ID)==null);pass("different local enrolled device key cannot replay other device packet");
  f=new Fixture(key("native.der"),key("wrong.der"),text("wrong-pin.txt"));need(f.verifier.verify(f.challenge(),read("good.json"),ID)==null);pass("different genuine signer pin cannot accept receipt from previous signer");
  f=new Fixture();c=f.challenge();f.verifier.revoke();need(f.verifier.verify(c,read("good.json"),ID)==null);pass("logout before signed response invalidates pending challenge");
  f=new Fixture();lease=f.accept();f.verifier.revoke();need(!f.verifier.currentGenericReceipt(lease,ID));pass("logout invalidates accepted lease");
  f=new Fixture();c=f.challenge();AndroidVpnAttestationV1Draft.Identity switched=new AndroidVpnAttestationV1Draft.Identity("synthetic-uid_1",NOW/1000,"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb");need(f.verifier.verify(c,read("good.json"),switched)==null);pass("same UID changed auth epoch denies pending receipt");
  f=new Fixture();lease=f.accept();need(!f.verifier.currentGenericReceipt(lease,switched));pass("same UID changed auth epoch invalidates accepted receipt");
  f=new Fixture();c=f.challenge();f.mono.addAndGet(5001);need(f.verifier.verify(c,read("good.json"),ID)==null);pass("late signed response denied by monotonic deadline");
  f=new Fixture();lease=f.accept();f.mono.addAndGet(30001);need(!f.verifier.currentGenericReceipt(lease,ID));pass("monotonic lease expires even with frozen wall clock");
  f=new Fixture();lease=f.accept();f.wall.decrementAndGet();need(!f.verifier.currentGenericReceipt(lease,ID));pass("wall clock rollback denies, never extends lease");
  f=new Fixture();lease=f.accept();f.mono.decrementAndGet();need(!f.verifier.currentGenericReceipt(lease,ID));pass("monotonic clock rollback denies");
  f=new Fixture();lease=f.accept();f.challenge();need(!f.verifier.currentGenericReceipt(lease,ID));pass("fresh challenge does not extend old lease");
  f=new Fixture();lease=f.accept();need(f.verifier.challenge(switched)==null);need(!f.verifier.currentGenericReceipt(lease,ID));pass("new identity challenge cannot keep old receipt alive");
  System.out.println("ANDROID_VPN_ATTESTATION_V1_CROSS_LANGUAGE_PASS "+checks);
 }
}
