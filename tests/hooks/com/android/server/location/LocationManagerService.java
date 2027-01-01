package com.android.server.location;
import android.content.Context; import android.location.Location; import android.os.Bundle;
import com.android.server.location.provider.LocationProviderManager;
import de.robv.android.xposed.XposedBridge;
import java.util.concurrent.CopyOnWriteArrayList;
/** Android 12+ shape. */
public class LocationManagerService {
    final Context mContext;
    public final CopyOnWriteArrayList<LocationProviderManager> mProviderManagers = new CopyOnWriteArrayList<>();
    public int gnssListeners;
    public LocationManagerService(Context c) { mContext = c; XposedBridge.constructed(this); }
    public Location getLastLocation(String provider, Object request, String pkg, String tag) {
        for (LocationProviderManager m : mProviderManagers) if (m.mName.equals(provider)) return m.last;
        return null;
    }
    public boolean sendExtraCommand(String provider, String command, Bundle extras) { return false; }
    public void addGnssMeasurementsListener(Object request, Object listener, String pkg, String tag, String id) { gnssListeners++; }
}
