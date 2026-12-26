package io.github.timorlauncher.app.vpnqa;

import android.os.SystemClock;

/** Production entry seam remains categorically locked. There is deliberately no trusted
 * native Firebase/device receipt adapter in this APK. Renderer auth, Google login and
 * TimorPlugin.setSession data do not establish native entitlement. No provider exists. */
public final class AndroidVpnLockedBoundary {
    public static final boolean NATIVE_RECEIPT_AUTHORITY_PRESENT=false;
    private final VpnPermissionLifecycle lifecycle = new VpnPermissionLifecycle(
        new VpnPermissionLifecycle.Authority() {
            public VpnPermissionLifecycle.Principal currentPrincipal(){return null;}
            public VpnPermissionLifecycle.VerifiedLease verify(VpnPermissionLifecycle.Ticket ticket,byte[] signedReceipt){return null;}
            public boolean currentLease(VpnPermissionLifecycle.VerifiedLease lease){return false;}
        },
        new java.util.function.LongSupplier() {
            public long getAsLong(){return SystemClock.elapsedRealtime();}
        },
        // No provider has ever been constructed. Refuse even a hypothetical flag-only activation.
        new VpnPermissionLifecycle.StopAndForget() {
            public boolean stop(){return !NATIVE_RECEIPT_AUTHORITY_PRESENT && !VpnPermissionLifecycle.PRODUCTION_ENABLED && !AndroidVpnPermissionAdapterDraft.PLATFORM_PERMISSION_ENABLED;}
        }
    );
    private final AndroidVpnPermissionAdapterDraft platform = new AndroidVpnPermissionAdapterDraft(lifecycle);
    public boolean cancelBeforeAccountTransition(){
        platform.onAccountLogoutBeforeAuthTransition();
        return lifecycle.state()==VpnPermissionLifecycle.State.LOCKED;
    }
    public void destroy(){platform.onNativeActivityCancelledOrDestroyed();}
    public boolean receiptAuthorityPresent(){return false;}
    public boolean available(){return false;}
    // Intentionally no begin(), prepare(), permission result, ticket, identity, token or start API.
}
