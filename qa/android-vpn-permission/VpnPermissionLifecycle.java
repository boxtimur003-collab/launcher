package io.github.timorlauncher.app.vpnqa;

import java.util.Objects;
import java.util.function.LongSupplier;

/** Source-only native lifecycle contract. No service, TUN, networking, credentials, or renderer authority.
 * All callbacks must be from the future trusted native auth/UI adapter, not WebView or JS. */
public final class VpnPermissionLifecycle {
    public static final boolean PRODUCTION_ENABLED = false;
    static final long REQUEST_MS=10_000, MAX_LEASE_MS=30_000;
    public enum State { LOCKED, AWAIT_SIGNED_ENTITLEMENT, PREPARE_REQUIRED, WAIT_CONSENT, RECHECK_PERMISSION, OFFLINE_PERMISSION_VALID, TERMINAL_FAULT }
    public static final class Principal {
        final String uid, authEpoch;
        public Principal(String uid,String authEpoch){this.uid=Objects.requireNonNull(uid);this.authEpoch=Objects.requireNonNull(authEpoch);}
        boolean same(Principal p){return p!=null&&uid.equals(p.uid)&&authEpoch.equals(p.authEpoch);}
    }
    public static final class Ticket {
        private final long generation, started;
        private final Principal owner;
        private Ticket(long generation,long start,Principal owner){this.generation=generation;this.started=start;this.owner=owner;}
    }
    /** Returned only by the injected native verifier after device-bound signed receipt validation. */
    public static final class VerifiedLease {
        final Principal owner;final long expiresElapsed;
        public VerifiedLease(Principal owner,long expiresElapsed){this.owner=Objects.requireNonNull(owner);this.expiresElapsed=expiresElapsed;}
    }
    public interface Authority {
        Principal currentPrincipal();
        VerifiedLease verify(Ticket ticket,byte[] signedReceipt);
        boolean currentLease(VerifiedLease lease);
    }
    public interface StopAndForget {boolean stop();}
    private final Authority auth;private final LongSupplier mono;private final StopAndForget stop;
    private long generation=0;private Ticket pending=null;private VerifiedLease lease=null;private State state=State.LOCKED;private boolean fault=false;
    public VpnPermissionLifecycle(Authority auth,LongSupplier monotonic,StopAndForget stop){this.auth=Objects.requireNonNull(auth);this.mono=Objects.requireNonNull(monotonic);this.stop=Objects.requireNonNull(stop);}
    public synchronized State state(){return state;}
    /** Invalidate first; no late callback can restore prior generation. A failed future provider stop permanently latches. */
    public synchronized void revoke(){
        generation++;pending=null;lease=null;state=fault?State.TERMINAL_FAULT:State.LOCKED;
        try{if(!stop.stop())fault=true;}catch(RuntimeException e){fault=true;}
        if(fault)state=State.TERMINAL_FAULT;
    }
    public void logout(){revoke();} public void onPlatformRevoke(){revoke();} public void onCancel(){revoke();} public void onDestroy(){revoke();}
    public synchronized void cancel(Ticket ticket){if(sameTicket(ticket))revoke();}
    /** Begin only on explicit trusted native foreground user action. No OS permission request yet. */
    public synchronized Ticket begin(boolean explicitForegroundAction){
        if(fault||!explicitForegroundAction||state!=State.LOCKED)return null;
        try{Principal p=auth.currentPrincipal();if(p==null)return null;pending=new Ticket(++generation,mono.getAsLong(),p);state=State.AWAIT_SIGNED_ENTITLEMENT;return pending;}
        catch(RuntimeException e){revoke();return null;}
    }
    private boolean sameTicket(Ticket ticket){return !fault&&ticket!=null&&ticket==pending&&ticket.generation==generation;}
    private boolean currentTicket(Ticket ticket){
        if(!sameTicket(ticket))return false;
        try{long now=mono.getAsLong();if(now<ticket.started||!ticket.owner.same(auth.currentPrincipal())||(state==State.AWAIT_SIGNED_ENTITLEMENT&&now-ticket.started>REQUEST_MS)){revoke();return false;}
            if(lease!=null&&(now>=lease.expiresElapsed||!auth.currentLease(lease))){revoke();return false;}return true;
        }catch(RuntimeException e){revoke();return false;}
    }
    /** Verify outside lifecycle monitor, so logout/cancel/revoke cannot be delayed by a pending verification.
     * Then recheck original identity, generation, time, and authoritative lease before admitting any OS probe. */
    public boolean acceptSignedEntitlement(Ticket ticket,byte[] receipt){
        synchronized(this){if(!currentTicket(ticket)||state!=State.AWAIT_SIGNED_ENTITLEMENT)return false;}
        VerifiedLease got=null;try{if(receipt!=null&&receipt.length>=1&&receipt.length<=8192)got=auth.verify(ticket,receipt.clone());}catch(RuntimeException ignored){}
        synchronized(this){
            if(!currentTicket(ticket)||state!=State.AWAIT_SIGNED_ENTITLEMENT)return false;
            try{long now=mono.getAsLong();if(got==null||!ticket.owner.same(got.owner)||got.expiresElapsed<=now||got.expiresElapsed-now>MAX_LEASE_MS||!auth.currentLease(got)){revoke();return false;}}
            catch(RuntimeException e){revoke();return false;}
            lease=got;state=State.PREPARE_REQUIRED;return true;
        }
    }
    /** Native adapter calls only after actual VpnService.prepare: null means already prepared; Intent means consent needed. */
    public synchronized boolean platformPrepareResult(Ticket ticket,boolean alreadyPrepared){
        if(!currentTicket(ticket)||state!=State.PREPARE_REQUIRED)return false;
        state=alreadyPrepared?State.RECHECK_PERMISSION:State.WAIT_CONSENT;return true;
    }
    /** A successful Android activity result is not a lease and is not sufficient permission evidence. */
    public synchronized boolean permissionActivityResult(Ticket ticket,boolean resultOk){
        if(!sameTicket(ticket))return false;
        if(!resultOk){revoke();return false;} // denial while entitlement pending also cancels it
        if(!currentTicket(ticket)||state!=State.WAIT_CONSENT){revoke();return false;}
        state=State.RECHECK_PERMISSION;return true;
    }
    /** Fresh platform prepare() == null after result AND current trusted signed entitlement. No provider start. */
    public synchronized boolean freshPreparedCheck(Ticket ticket,boolean freshlyPrepared){
        if(!sameTicket(ticket))return false;
        if(!currentTicket(ticket)||state!=State.RECHECK_PERMISSION||!freshlyPrepared){revoke();return false;}
        state=State.OFFLINE_PERMISSION_VALID;return true;
    }
    public synchronized boolean mayProbe(Ticket ticket,State expected){return currentTicket(ticket)&&state==expected;}
    public synchronized boolean offlinePermissionValid(Ticket ticket){return currentTicket(ticket)&&state==State.OFFLINE_PERMISSION_VALID;}
    /** For future native lifecycle timer/foreground changes; no implicit recovery or restart. */
    public synchronized void tick(){if(pending!=null)currentTicket(pending);}
}
