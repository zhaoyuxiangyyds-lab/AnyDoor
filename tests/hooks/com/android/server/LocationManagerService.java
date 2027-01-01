package com.android.server;
import android.content.Context; import android.location.*; import android.os.Bundle;
import de.robv.android.xposed.*;
import java.util.*;
/** Android 11 shape. */
public class LocationManagerService {
    final Context mContext; final Object mLock = new Object(); public final Map<String, Location> last = new HashMap<>();
    final HashMap<String, ArrayList<UpdateRecord>> mRecordsByProvider = new HashMap<>();
    final AppOps mAppOpsHelper = new AppOps();
    public LocationManagerService(Context c) { mContext = c; XposedBridge.constructed(this); }
    static class AppOps { boolean noteLocationAccess(CallerIdentity id) { return true; } }
    static class CallerIdentity { final String packageName; final int permissionLevel = 2; CallerIdentity(String p) { packageName = p; } }
    public class Receiver {
        final CallerIdentity mCallerIdentity; public final List<Location> got = new ArrayList<>();
        Receiver(String pkg) { mCallerIdentity = new CallerIdentity(pkg); }
        public boolean callLocationChangedLocked(Location l) { return mLock != null && got.add(l); }
    }
    static class UpdateRecord {
        final Receiver mReceiver; Location mLastFixBroadcast; final LocationRequest mRealRequest; final long mExpirationRealtimeMs = Long.MAX_VALUE;
        UpdateRecord(Receiver r, String p) { mReceiver = r; mRealRequest = new LocationRequest(p); }
    }
    static boolean shouldBroadcastSafeLocked(Location l, Location last, UpdateRecord r, long now) { return true; }
    public Receiver register(String provider, String pkg) {
        Receiver r = new Receiver(pkg); mRecordsByProvider.computeIfAbsent(provider, k -> new ArrayList<>()).add(new UpdateRecord(r, provider)); return r;
    }
    public void report(Location l) {
        last.put(l.getProvider(), l);
        for (UpdateRecord r : mRecordsByProvider.get(l.getProvider())) XposedHelpers.callMethod(r.mReceiver, "callLocationChangedLocked", new Location(l));
    }
    public Location getLastLocation(LocationRequest r, String pkg, String tag) { return last.get(r.getProvider()); }
    public boolean sendExtraCommand(String provider, String command, Bundle extras) { return false; }
}
