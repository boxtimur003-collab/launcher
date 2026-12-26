package io.github.timorlauncher.app.vpnqa;

import android.app.Activity;
import android.content.Intent;
import android.net.VpnService;

/** Dormant Android-specific seam. Not registered with Capacitor or AndroidManifest.
 * Never calls startActivityForResult, starts a VpnService, establishes an interface,
 * or requests OS permission automatically. A later trusted native Activity would own the returned intent. */
public final class AndroidVpnPermissionAdapterDraft {
    public static final boolean PLATFORM_PERMISSION_ENABLED=false;
    private final VpnPermissionLifecycle lifecycle;
    public AndroidVpnPermissionAdapterDraft(VpnPermissionLifecycle lifecycle){this.lifecycle=lifecycle;}
    public Intent prepareForExplicitNativeActivity(Activity activity,VpnPermissionLifecycle.Ticket ticket){
        if(!PLATFORM_PERMISSION_ENABLED||activity==null||activity.isFinishing()||activity.isDestroyed()||!activity.hasWindowFocus()||!lifecycle.mayProbe(ticket,VpnPermissionLifecycle.State.PREPARE_REQUIRED))return null;
        try{
            Intent request=VpnService.prepare(activity); // null is OS-prepared, not account authorization
            if(!activity.hasWindowFocus()||activity.isFinishing()||activity.isDestroyed()){lifecycle.cancel(ticket);return null;}
            if(!lifecycle.platformPrepareResult(ticket,request==null))return null;
            return request; // future trusted explicit local user action only; do not launch here
        }catch(RuntimeException e){lifecycle.cancel(ticket);return null;}
    }
    public boolean onNativeActivityResult(Activity activity,VpnPermissionLifecycle.Ticket ticket,int resultCode){
        if(!PLATFORM_PERMISSION_ENABLED)return false;
        if(!lifecycle.permissionActivityResult(ticket,resultCode==Activity.RESULT_OK))return false;
        return freshPlatformCheck(activity,ticket);
    }
    public boolean freshPlatformCheck(Activity activity,VpnPermissionLifecycle.Ticket ticket){
        if(!PLATFORM_PERMISSION_ENABLED||activity==null||activity.isFinishing()||activity.isDestroyed()||!activity.hasWindowFocus()||!lifecycle.mayProbe(ticket,VpnPermissionLifecycle.State.RECHECK_PERMISSION))return false;
        try{boolean prepared=VpnService.prepare(activity)==null;
            if(!activity.hasWindowFocus()||activity.isFinishing()||activity.isDestroyed()){lifecycle.cancel(ticket);return false;}
            return lifecycle.freshPreparedCheck(ticket,prepared);
        }
        catch(RuntimeException e){lifecycle.cancel(ticket);return false;}
    }
    public void onAccountLogoutBeforeAuthTransition(){lifecycle.logout();}
    public void onAndroidVpnRevoked(){lifecycle.onPlatformRevoke();}
    public void onNativeActivityCancelledOrDestroyed(){lifecycle.onCancel();}
}
