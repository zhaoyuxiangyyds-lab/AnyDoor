package com.android.server.location.provider;
import android.location.Location; import android.location.LocationResult;
import de.robv.android.xposed.*;
import java.util.*;
/** Report → last-location cache → acceptLocationChange of every registration, as in Android 12+. */
public class LocationProviderManager extends ListenerMultiplexer {
    public final String mName; public Location last;
    public LocationProviderManager(String name) { mName = name; XposedBridge.constructed(this); }
    public static class CallerIdentity { final String pkg; CallerIdentity(String p) { pkg = p; } public String getPackageName() { return pkg; } }
    public class LocationRegistration {
        final CallerIdentity id; public final List<Location> got = new ArrayList<>();
        LocationRegistration(String pkg) { id = new CallerIdentity(pkg); }
        public CallerIdentity getIdentity() { return id; }
        public Runnable acceptLocationChange(final LocationResult r) {
            if (mName == null) return null;
            return () -> got.add(r.getLastLocation());
        }
    }
    public LocationRegistration register(String pkg) { LocationRegistration r = new LocationRegistration(pkg); registrations.add(r); return r; }
    public void onReportLocation(LocationResult r) {
        last = r.getLastLocation();
        deliverToListeners(reg -> XposedHelpers.callMethod(reg, "acceptLocationChange", r));
    }
}
