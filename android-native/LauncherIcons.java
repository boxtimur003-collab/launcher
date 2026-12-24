package io.github.timorlauncher.app;

import android.content.ComponentName;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import java.util.ArrayList;
import java.util.List;

/** Fixed, local launcher-only activity aliases. Never toggle MainActivity or a service. */
final class LauncherIcons {
    private static final String[] IDS = {"default", "forest", "moon", "sakura", "aurora"};
    private static final String[] ALIASES = {"Default", "Forest", "Moon", "Sakura", "Aurora"};
    private static final String PREFIX = "io.github.timorlauncher.app.Icon";
    private static ComponentName component(Context context, int index) {
        return new ComponentName(context.getPackageName(), PREFIX + ALIASES[index]);
    }
    static synchronized String current(Context context) {
        PackageManager manager = context.getPackageManager();
        for (int i = 0; i < IDS.length; ++i) {
            int state = manager.getComponentEnabledSetting(component(context, i));
            if (state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED) return IDS[i];
        }
        return IDS[0];
    }
    static synchronized String select(Context context, String id) {
        int selected = -1;
        for (int i = 0; i < IDS.length; ++i) if (IDS[i].equals(id)) selected = i;
        if (selected < 0) throw new IllegalArgumentException("Unknown icon");
        PackageManager manager = context.getPackageManager();
        int flags = PackageManager.DONT_KILL_APP;
        if (Build.VERSION.SDK_INT >= 33) {
            setAtomic(context, manager, selected, flags);
        } else {
            // Make the destination launchable before disabling other aliases. If a
            // launcher refresh is interrupted, there is always a working entry.
            manager.setComponentEnabledSetting(component(context, selected), PackageManager.COMPONENT_ENABLED_STATE_ENABLED, flags);
            for (int i = 0; i < IDS.length; ++i) if (i != selected)
                manager.setComponentEnabledSetting(component(context, i), PackageManager.COMPONENT_ENABLED_STATE_DISABLED, flags);
        }
        if (!id.equals(current(context))) throw new IllegalStateException("Icon not enabled");
        return id;
    }
    @android.annotation.TargetApi(33)
    private static void setAtomic(Context context, PackageManager manager, int selected, int flags) {
        List<PackageManager.ComponentEnabledSetting> settings = new ArrayList<>();
        for (int i = 0; i < IDS.length; ++i) settings.add(new PackageManager.ComponentEnabledSetting(
            component(context, i), i == selected ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED
            : PackageManager.COMPONENT_ENABLED_STATE_DISABLED, flags));
        manager.setComponentEnabledSettings(settings);
    }
}
