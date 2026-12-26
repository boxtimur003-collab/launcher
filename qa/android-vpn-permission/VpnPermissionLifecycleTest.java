package io.github.timorlauncher.app.vpnqa;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.Signature;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicInteger;

/** Synthetic signed receipts only; no Firebase, Android system settings or real identity. */
public final class VpnPermissionLifecycleTest {
 static int checks=0;
 static void need(boolean b){if(!b)throw new AssertionError("fixture assertion");}
 static void pass(String s){checks++;System.out.println("PASS "+s);}
 static final class Fixture implements VpnPermissionLifecycle.Authority {
  final KeyPair k;final AtomicLong now=new AtomicLong(1000);final AtomicInteger stops=new AtomicInteger();
  final AtomicBoolean stopOk=new AtomicBoolean(true),eligible=new AtomicBoolean(true);
  volatile VpnPermissionLifecycle.Principal current=new VpnPermissionLifecycle.Principal("synthetic-a","epoch-1");
  volatile CountDownLatch entered=null,release=null;
  final VpnPermissionLifecycle lifecycle;
  Fixture()throws Exception{k=KeyPairGenerator.getInstance("EC").generateKeyPair();lifecycle=new VpnPermissionLifecycle(this,now::get,()->{stops.incrementAndGet();return stopOk.get();});}
  public VpnPermissionLifecycle.Principal currentPrincipal(){return current;}
  byte[] signed(VpnPermissionLifecycle.Principal p,long expires)throws Exception{
   byte[] message=(p.uid+"|"+p.authEpoch+"|"+expires).getBytes(StandardCharsets.UTF_8);Signature s=Signature.getInstance("SHA256withECDSA");s.initSign(k.getPrivate());s.update(message);byte[] sig=s.sign();return ByteBuffer.allocate(4+message.length+sig.length).putInt(message.length).put(message).put(sig).array();
  }
  public VpnPermissionLifecycle.VerifiedLease verify(VpnPermissionLifecycle.Ticket ticket,byte[] receipt){
   try{
    CountDownLatch e=entered,r=release;if(e!=null&&r!=null){e.countDown();need(r.await(3,TimeUnit.SECONDS));}
    ByteBuffer b=ByteBuffer.wrap(receipt);int n=b.getInt();if(n<1||n>b.remaining()-1)return null;byte[] msg=new byte[n],sig=new byte[b.remaining()-n];b.get(msg);b.get(sig);Signature s=Signature.getInstance("SHA256withECDSA");s.initVerify(k.getPublic());s.update(msg);if(!s.verify(sig))return null;
    String[] fields=new String(msg,StandardCharsets.UTF_8).split("\\|",-1);if(fields.length!=3)return null;return new VpnPermissionLifecycle.VerifiedLease(new VpnPermissionLifecycle.Principal(fields[0],fields[1]),Long.parseLong(fields[2]));
   }catch(Exception e){return null;}
  }
  public boolean currentLease(VpnPermissionLifecycle.VerifiedLease lease){return eligible.get()&&lease.owner.same(current)&&lease.expiresElapsed>now.get();}
  VpnPermissionLifecycle.Ticket begin(){VpnPermissionLifecycle.Ticket t=lifecycle.begin(true);need(t!=null);return t;}
  byte[] good()throws Exception{return signed(current,now.get()+20_000);}
  VpnPermissionLifecycle.Ticket authorized()throws Exception{VpnPermissionLifecycle.Ticket t=begin();need(lifecycle.acceptSignedEntitlement(t,good()));return t;}
 }
 public static void main(String[] args)throws Exception{
  need(!VpnPermissionLifecycle.PRODUCTION_ENABLED);
  Fixture f=new Fixture();need(f.lifecycle.begin(false)==null);f.current=null;need(f.lifecycle.begin(true)==null);pass("no foreground/no identity -> locked");
  f=new Fixture();VpnPermissionLifecycle.Ticket t=f.begin();need(!f.lifecycle.platformPrepareResult(t,true));need(f.lifecycle.acceptSignedEntitlement(t,f.good()));need(f.lifecycle.platformPrepareResult(t,false));need(f.lifecycle.permissionActivityResult(t,true));need(!f.lifecycle.offlinePermissionValid(t));need(f.lifecycle.freshPreparedCheck(t,true));need(f.lifecycle.offlinePermissionValid(t));pass("signed lease, explicit Android consent, fresh prepare, only offline permission valid");
  f=new Fixture();t=f.authorized();need(f.lifecycle.platformPrepareResult(t,true));need(!f.lifecycle.offlinePermissionValid(t));need(f.lifecycle.freshPreparedCheck(t,true));pass("previous OS permission alone insufficient; fresh check with signed lease required");
  f=new Fixture();t=f.authorized();need(f.lifecycle.platformPrepareResult(t,false));need(!f.lifecycle.permissionActivityResult(t,false));need(f.lifecycle.state()==VpnPermissionLifecycle.State.LOCKED&&!f.lifecycle.offlinePermissionValid(t));pass("denied consent closes generation");
  f=new Fixture();t=f.authorized();need(f.lifecycle.platformPrepareResult(t,false));need(f.lifecycle.permissionActivityResult(t,true));need(!f.lifecycle.freshPreparedCheck(t,false));need(f.lifecycle.state()==VpnPermissionLifecycle.State.LOCKED);pass("RESULT_OK but platform no longer prepared -> locked");
  f=new Fixture();t=f.begin();byte[] bad=f.good();bad[bad.length-1]^=1;need(!f.lifecycle.acceptSignedEntitlement(t,bad));need(f.lifecycle.state()==VpnPermissionLifecycle.State.LOCKED);pass("tampered signature rejected");
  f=new Fixture();t=f.begin();byte[] tooLong=f.signed(f.current,f.now.get()+31_000);need(!f.lifecycle.acceptSignedEntitlement(t,tooLong));pass("overlong receipt lifetime rejected");
  f=new Fixture();t=f.begin();byte[] wrong=f.signed(new VpnPermissionLifecycle.Principal("synthetic-b","other"),f.now.get()+20_000);need(!f.lifecycle.acceptSignedEntitlement(t,wrong));pass("signed wrong account rejected");
  for(String action:new String[]{"logout","platform-revoke","permission-denied","cancel"}){
   Fixture r=new Fixture();VpnPermissionLifecycle.Ticket pending=r.begin();byte[] signed=r.good();r.entered=new CountDownLatch(1);r.release=new CountDownLatch(1);AtomicBoolean accepted=new AtomicBoolean(true);Thread verifier=new Thread(()->accepted.set(r.lifecycle.acceptSignedEntitlement(pending,signed)));verifier.start();need(r.entered.await(2,TimeUnit.SECONDS));
   switch(action){case "logout":r.lifecycle.logout();r.current=new VpnPermissionLifecycle.Principal("synthetic-b","epoch-2");break;case "platform-revoke":r.lifecycle.onPlatformRevoke();break;case "permission-denied":need(!r.lifecycle.permissionActivityResult(pending,false));break;default:r.lifecycle.onCancel();}
   need(r.lifecycle.state()==VpnPermissionLifecycle.State.LOCKED);r.release.countDown();verifier.join(3500);need(!verifier.isAlive()&&!accepted.get());need(!r.lifecycle.platformPrepareResult(pending,true));pass(action+" while signed verification pending: late valid signed receipt denied");
  }
  f=new Fixture();t=f.authorized();need(f.lifecycle.platformPrepareResult(t,false));f.lifecycle.logout();f.current=new VpnPermissionLifecycle.Principal("synthetic-b","epoch-2");VpnPermissionLifecycle.Ticket next=f.authorized();need(f.lifecycle.platformPrepareResult(next,false));need(!f.lifecycle.permissionActivityResult(t,true));f.lifecycle.cancel(t);need(f.lifecycle.state()==VpnPermissionLifecycle.State.WAIT_CONSENT);need(f.lifecycle.permissionActivityResult(next,true));need(f.lifecycle.freshPreparedCheck(next,true));pass("stale permission result after account switch cannot affect new generation");
  f=new Fixture();t=f.authorized();need(f.lifecycle.platformPrepareResult(t,true));need(f.lifecycle.freshPreparedCheck(t,true));f.now.addAndGet(21_000);f.lifecycle.tick();need(!f.lifecycle.offlinePermissionValid(t));pass("monotonic signed lease expiry revokes permission readiness");
  f=new Fixture();t=f.authorized();f.eligible.set(false);need(!f.lifecycle.platformPrepareResult(t,true));need(f.lifecycle.state()==VpnPermissionLifecycle.State.LOCKED);pass("authority revoke denies next platform operation");
  f=new Fixture();t=f.begin();byte[] delayed=f.good();f.now.addAndGet(11_000);need(!f.lifecycle.acceptSignedEntitlement(t,delayed));pass("authorization deadline denies delayed signed response");
  f=new Fixture();t=f.authorized();f.stopOk.set(false);f.lifecycle.logout();need(f.lifecycle.state()==VpnPermissionLifecycle.State.TERMINAL_FAULT);f.stopOk.set(true);need(f.lifecycle.begin(true)==null);pass("unconfirmed stop permanently latches future attempts");
  f=new Fixture();t=f.authorized();need(f.lifecycle.platformPrepareResult(t,true));f.lifecycle.onDestroy();need(!f.lifecycle.freshPreparedCheck(t,true));pass("destroy invalidates pending OS callback");
  System.out.println("ANDROID_VPN_PERMISSION_LIFECYCLE_SYNTHETIC_PASS "+checks);
 }
}
