package io.github.zhaoyuxiangyyds_lab.anydoor.xposed;

import android.app.AndroidAppHelper;
import android.content.ContentProvider;
import android.content.Context;
import android.location.*;
import android.os.*;
import com.android.phone.PhoneInterfaceManager;
import com.android.server.TelephonyRegistry;
import com.android.server.location.provider.LocationProviderManager;
import com.android.server.wifi.WifiServiceImpl;
import de.robv.android.xposed.XposedHelpers;
import de.robv.android.xposed.callbacks.XC_LoadPackage;
import io.github.zhaoyuxiangyyds_lab.anydoor.*;
import java.util.*;
import org.json.JSONObject;

/**
 * Installs the production SystemHooks / Pump / PhoneHooks on a small fake framework and checks what
 * each app really receives in exempt and scope mode. args[0]: "modern" (Android 12+) or "legacy" (11).
 */
public class ScopeHookTest {
    static final String A = "com.example.listed", B = "com.example.other";
    static final int UID_A = 10001, UID_B = 10002, UID_SELF = 10003;
    static final double REAL = 10, FAKE = 30;
    static int count;
    static long revision = 1;
    static boolean modern;
    static Object lms;
    static final SpoofState phoneState = new SpoofState(false, "com.android.phone");

    static void check(boolean ok, String what) { if (!ok) throw new AssertionError(what); count++; }

    /** Runs a framework call the way a binder call from that uid would arrive. */
    static Object as(int uid, Object service, String method, Object... args) {
        Binder.uid = uid; Binder.pid = uid;
        try { return XposedHelpers.callMethod(service, method, args); } finally { Binder.uid = 1000; Binder.pid = 1; }
    }

    static void config(String mode, String exempt, String scope, boolean started, boolean privacy) {
        SystemClock.tick += 1000;
        Map<String, Object> m = new HashMap<>();
        m.put("_schema", 1); m.put("_revision", ++revision); m.put("_wall", System.currentTimeMillis()); m.put("_elapsed", SystemClock.tick);
        m.put("started", started); m.put("lat", String.valueOf(FAKE)); m.put("lng", "120"); m.put("privacy", privacy);
        m.put("fake_android_id", "fake-id"); m.put("fake_imei", "fake-imei");
        if (mode != null) m.put("app_mode", mode);
        m.put("exempt", exempt); m.put("scope_apps", scope);
        String json = new JSONObject(m).toString();
        Bundle b = new Bundle(); b.putString("json", json);
        check(Boolean.TRUE.equals(as(UID_SELF, lms, "sendExtraCommand", Keys.SYNC_PROVIDER, Keys.SYNC_CMD, b)), "own app may push config");
        check(Boolean.FALSE.equals(as(UID_B, lms, "sendExtraCommand", Keys.SYNC_PROVIDER, Keys.SYNC_CMD, b)), "other apps may not");
        check(phoneState.acceptDirect(json), "phone process reads the same config");
    }

    static Location last(int uid, String provider, String pkg) {
        return (Location) (modern ? as(uid, lms, "getLastLocation", provider, null, pkg, null)
                : as(uid, lms, "getLastLocation", new LocationRequest(provider), pkg, null));
    }
    static Location realFix() { Location l = new Location("gps"); l.setLatitude(REAL); l.setLongitude(REAL); return l; }

    // ---- location delivery, one fake framework generation behind a common face
    static LocationProviderManager gps;
    static List<Location> gotA, gotB, gotUnknown, gotFused;
    static void report() {
        if (modern) XposedHelpers.callMethod(gps, "onReportLocation", LocationResult.wrap(new Location[]{realFix()}));
        else XposedHelpers.callMethod(lms, "report", realFix());
    }
    static double cache() { return (modern ? gps.last : ((com.android.server.LocationManagerService) lms).last.get("gps")).getLatitude(); }
    static void clear() { gotA.clear(); gotB.clear(); gotUnknown.clear(); gotFused.clear(); }
    static boolean got(List<Location> l, double lat) { return l.size() == 1 && l.get(0).getLatitude() == lat; }

    /** What A, B, an unidentifiable registration and the system cache see. */
    static void expect(String mode, boolean a, boolean b, boolean unknown, boolean cachedFake) {
        clear(); report();
        check(got(gotA, a ? FAKE : REAL), mode + ": updates of the listed app");
        check(got(gotB, b ? FAKE : REAL), mode + ": updates of the other app");
        check(got(gotUnknown, unknown ? FAKE : REAL), mode + ": updates of an unidentified registration");
        check(cache() == (cachedFake ? FAKE : REAL), mode + ": system last-location cache");
        check(last(UID_A, "gps", A).getLatitude() == (a ? FAKE : REAL), mode + ": last location of the listed app");
        check(last(UID_B, "gps", B).getLatitude() == (b ? FAKE : REAL), mode + ": last location of the other app");
        if (!cachedFake) check(got(gotFused, REAL), mode + ": the platform fused provider keeps its real input");
        // direct delivery, asked for by the driver whenever no test provider may run
        clear();
        check(last(UID_SELF, Keys.PUMP_PROVIDER + ":gps,network", Keys.PKG).getExtras() != null, mode + ": pump answers the driver");
        check(a ? got(gotA, FAKE) : gotA.isEmpty(), mode + ": direct delivery to the listed app");
        check(b ? got(gotB, FAKE) : gotB.isEmpty(), mode + ": direct delivery to the other app");
        check(gotUnknown.isEmpty() && gotFused.isEmpty(), mode + ": no direct delivery to unknown / fused");
    }

    static WifiServiceImpl wifi; static TelephonyRegistry registry; static PhoneInterfaceManager phone; static Object settings;
    static int cellEvents(int uid, String pkg) {
        as(uid, registry, "listenWithEventList", 0, pkg, null, null, new int[]{1, 5, 11}, true);
        return registry.events.length;
    }
    /** Environment blocking and (in privacy mode) identifiers follow the same per-app decision. */
    static void expectEnv(String mode, boolean a, boolean b, boolean ids) {
        boolean[] hit = {a, b}; int[] uid = {UID_A, UID_B}; String[] pkg = {A, B};
        for (int i = 0; i < 2; i++) {
            String who = mode + " (" + pkg[i] + "): ";
            check(((List<?>) as(uid[i], wifi, "getScanResults", pkg[i], null)).isEmpty() == hit[i], who + "WiFi scan");
            check(((List<?>) as(uid[i], phone, "getAllCellInfo", pkg[i], null)).isEmpty() == hit[i], who + "cell info from the phone process");
            check(cellEvents(uid[i], pkg[i]) == (hit[i] ? 1 : 3), who + "cell events");
            check((Boolean) as(1000, registry, "checkFineLocationAccess", new TelephonyRegistry.Record(pkg[i], uid[i]), 29) != hit[i], who + "stored cell registration");
            String id = ((Bundle) as(uid[i], settings, "call", pkg[i], "settings", "GET_secure", "android_id", null)).getString("value");
            check(id.equals(hit[i] && ids ? "fake-id" : "real-android-id"), who + "Android ID");
            check(as(uid[i], phone, "getImeiForSlot", 0, pkg[i], null).equals(hit[i] && ids ? "fake-imei" : "real-imei"), who + "IMEI");
        }
    }
    static void expectGnss(String mode, boolean a, boolean b) {
        if (!modern) return;
        com.android.server.location.LocationManagerService s = (com.android.server.location.LocationManagerService) lms;
        s.gnssListeners = 0; as(UID_A, lms, "addGnssMeasurementsListener", null, null, A, null, null);
        check(s.gnssListeners == (a ? 0 : 1), mode + ": raw GNSS of the listed app");
        s.gnssListeners = 0; as(UID_B, lms, "addGnssMeasurementsListener", null, null, B, null, null);
        check(s.gnssListeners == (b ? 0 : 1), mode + ": raw GNSS of the other app");
    }

    public static void main(String[] args) {
        modern = "modern".equals(args[0]);
        Context ctx = AndroidAppHelper.app = new Context();
        ctx.pm.uids.put(UID_A, new String[]{A}); ctx.pm.uids.put(UID_B, new String[]{B}); ctx.pm.uids.put(UID_SELF, new String[]{Keys.PKG});
        XC_LoadPackage.LoadPackageParam lp = new XC_LoadPackage.LoadPackageParam();
        lp.packageName = "android";
        // only one generation of LocationManagerService is visible, like on a real device
        lp.classLoader = new ClassLoader(ScopeHookTest.class.getClassLoader()) {
            @Override protected Class<?> loadClass(String n, boolean r) throws ClassNotFoundException {
                if (modern ? n.startsWith("com.android.server.LocationManagerService") : n.startsWith("com.android.server.location.")) throw new ClassNotFoundException(n);
                return super.loadClass(n, r);
            }
        };
        final SpoofState st = new SpoofState();
        SystemHooks.install(lp, st);
        PhoneHooks.install(lp, phoneState);
        if (modern) {
            com.android.server.location.LocationManagerService s = new com.android.server.location.LocationManagerService(ctx);
            lms = s; gps = new LocationProviderManager("gps"); s.mProviderManagers.add(gps);
            gotA = gps.register(A).got; gotB = gps.register(B).got; gotUnknown = gps.register(null).got; gotFused = gps.register("com.android.location.fused").got;
        } else {
            com.android.server.LocationManagerService s = new com.android.server.LocationManagerService(ctx);
            lms = s; gotA = s.register("gps", A).got; gotB = s.register("gps", B).got; gotUnknown = s.register("gps", null).got; gotFused = s.register("gps", "com.android.location.fused").got;
        }
        wifi = new WifiServiceImpl(); registry = new TelephonyRegistry(); phone = new PhoneInterfaceManager(); settings = new ContentProvider().transport();

        config("scope", "", A, false, false);
        clear(); report();
        check(got(gotA, REAL) && got(gotB, REAL), "stopped: nobody is spoofed");

        // config written by older versions has no app_mode; its behaviour must not change
        config(null, "", "", true, false);
        expect("global", true, true, true, modern); expectEnv("global", true, true, false); expectGnss("global", true, true);
        config(null, A, "", true, false);
        expect("exempt A", false, true, true, false); expectEnv("exempt A", false, true, false); expectGnss("exempt A", false, true);

        config("scope", "", A, true, false);
        expect("scope A", true, false, false, false); expectEnv("scope A", true, false, false); expectGnss("scope A", true, false);
        check(!SystemHooks.shouldBlockPackage(st, UID_B, null, Keys.WIFI_BLOCK), "scope A: unnamed caller not blocked");
        config("scope", "", A, true, true);
        expectEnv("scope A + privacy", true, false, true);
        config("scope", "", A, false, true);
        expectEnv("scope A, privacy only", true, false, true);

        // each mode reads only its own list
        config("scope", A, B, true, false);
        expect("scope B with old exempt list", false, true, false, false);
        config("exempt", A, B, true, false);
        expect("exempt A with old scope list", false, true, true, false);
        config("scope", "", B + "，\n " + A, true, false);
        expect("scope A+B, pasted separators", true, true, false, false);

        config("scope", "", "", true, false);
        expect("empty scope", false, false, false, false); expectEnv("empty scope", false, false, false); expectGnss("empty scope", false, false);
        config("scope", "", Keys.PKG + ",com.android.location.fused", true, false);
        clear(); report();
        check(got(gotFused, REAL), "fused provider cannot be put into scope");
        System.out.println("ScopeHookTest(" + args[0] + "): " + count + " assertions passed");
    }
}
