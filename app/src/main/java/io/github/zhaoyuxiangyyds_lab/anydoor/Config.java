package io.github.zhaoyuxiangyyds_lab.anydoor;

import android.content.Context;
import android.content.SharedPreferences;
import android.location.LocationManager;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Base64;
import org.json.JSONObject;
import java.util.*;
import java.util.concurrent.*;

/** Private app storage + authenticated Binder push + XSharedPreferences + atomic root snapshot. */
public final class Config {
    public static final String MIRROR_PATH = "/data/system/anydoor_prefs.json";
    private static final ScheduledExecutorService IO = Executors.newSingleThreadScheduledExecutor();
    private static Context appContext;
    private static SharedPreferences cfgPrefs;
    private static long revision;
    private static long requested, completed;
    private static boolean worker;
    private static int mirrorFailures;
    private static volatile String mirrorError = "尚未同步";
    private static volatile long mirrorRevision;
    private static volatile boolean binderSynced;
    private static volatile long binderRevision;
    private Config() {}

    public static synchronized SharedPreferences config(Context c) {
        if (appContext == null && c != null) {
            Context app = c.getApplicationContext();
            appContext = app != null ? app : c;
        }
        if (cfgPrefs == null) {
            cfgPrefs = c.getSharedPreferences(Keys.CONFIG, Context.MODE_PRIVATE);
            revision = cfgPrefs.getLong(ConfigSnapshot.REVISION, 0);
        }
        return cfgPrefs;
    }
    public static SharedPreferences app(Context c) { return c.getSharedPreferences(Keys.APP, Context.MODE_PRIVATE); }

    /** All config mutations go through this method: values and version are committed together. */
    public static synchronized boolean commit(SharedPreferences.Editor e) {
        revision = Math.max(revision + 1, System.currentTimeMillis());
        boolean ok = e.putLong(ConfigSnapshot.REVISION, revision).putInt(ConfigSnapshot.SCHEMA, 1)
                .putLong(ConfigSnapshot.WALL, System.currentTimeMillis())
                .putLong(ConfigSnapshot.ELAPSED, SystemClock.elapsedRealtime()).commit();
        if (!ok) mirrorError = "保存配置失败";
        mirrorFailures = 0;
        boolean pushed = pushToSystem(appContext);
        if (!pushed) mirror();
        else if (mirrorRevision == 0) mirror();
        return ok;
    }

    /**
     * Lightweight lease heartbeat used by SpoofService: avoids spawning a root `su` process every
     * few seconds when the authenticated Binder channel is active (which also prevents OEM background
     * freezers from penalizing or stalling the service).
     */
    public static synchronized void heartbeat(Context c) {
        SharedPreferences p = config(c);
        revision = Math.max(revision + 1, System.currentTimeMillis());
        p.edit().putLong(ConfigSnapshot.REVISION, revision).putInt(ConfigSnapshot.SCHEMA, 1)
                .putLong(ConfigSnapshot.WALL, System.currentTimeMillis())
                .putLong(ConfigSnapshot.ELAPSED, SystemClock.elapsedRealtime()).apply();
        if (!pushToSystem(c)) mirror();
    }

    /** Push current snapshot directly to system_server over authenticated Binder IPC (rootless). */
    public static boolean pushToSystem(Context c) {
        Context ctx = c != null ? c : appContext;
        if (ctx == null) return false;
        JSONObject snapshot;
        long rev;
        synchronized (Config.class) {
            if (cfgPrefs == null) return false;
            snapshot = toJson(cfgPrefs);
            rev = revision;
        }
        try {
            LocationManager lm = (LocationManager) ctx.getSystemService(Context.LOCATION_SERVICE);
            if (lm == null) return false;
            Bundle b = new Bundle();
            b.putString("json", snapshot.toString());
            boolean ok = lm.sendExtraCommand(Keys.SYNC_PROVIDER, Keys.SYNC_CMD, b);
            if (ok) {
                binderSynced = true;
                binderRevision = rev;
            }
            return ok;
        } catch (Throwable ignored) {
            return false;
        }
    }

    public static synchronized long revision() { return revision; }
    public static String mirrorError() { return mirrorError; }
    public static long mirrorRevision() { return mirrorRevision; }
    public static boolean binderSynced() { return binderSynced; }
    public static long binderRevision() { return binderRevision; }

    public static synchronized void mirror() {
        requested++;
        if (worker) return;
        worker = true;
        IO.schedule(Config::writeMirror, 100, TimeUnit.MILLISECONDS);
    }
    private static void writeMirror() {
        long request;
        JSONObject snapshot;
        synchronized (Config.class) {
            request = requested;
            snapshot = cfgPrefs == null ? null : toJson(cfgPrefs);
        }
        try {
            if (android.os.Process.myUid() / 100000 != 0) throw new IllegalStateException("请在手机主用户中使用任意门控制全局定位");
            if (snapshot == null) throw new IllegalStateException("配置未初始化");
            String b64 = Base64.encodeToString(snapshot.toString().getBytes("UTF-8"), Base64.NO_WRAP);
            RootShell.Result r = RootShell.run(MirrorCommand.build(MIRROR_PATH, b64,
                    System.currentTimeMillis() / 1000 + 12, System.nanoTime()));
            if (!r.ok()) throw new IllegalStateException("Root 同步失败 (" + r.code + "): " + r.err);
            mirrorRevision = snapshot.optLong(ConfigSnapshot.REVISION, 0);
            mirrorError = "";
            mirrorFailures = 0;
        } catch (Exception e) { mirrorError = e.toString(); }
        synchronized (Config.class) {
            completed = request;
            Config.class.notifyAll();
            if (requested > request) IO.schedule(Config::writeMirror, 100, TimeUnit.MILLISECONDS);
            else {
                worker = false;
                // Retry transient authorization/IO failures with bounded backoff; do not loop su forever.
                if (!mirrorError.isEmpty() && android.os.Process.myUid() / 100000 == 0 && mirrorFailures < 3) {
                    long delayMs = 5000L * (1L << mirrorFailures);
                    mirrorFailures++;
                    IO.schedule(Config::mirror, delayMs, TimeUnit.MILLISECONDS);
                }
            }
        }
    }
    /** Called off the UI thread by explicit repair and diagnostics. */
    public static String syncNow(Context c) {
        config(c);
        boolean binderOk = pushToSystem(c);
        synchronized (Config.class) {
            mirrorFailures = 0;
            mirror(); long target = requested, end = SystemClock.elapsedRealtime() + 14000;
            while (completed < target) {
                long left = end - SystemClock.elapsedRealtime();
                if (left <= 0) return binderOk ? "" : "配置同步超时";
                try { Config.class.wait(left); } catch (InterruptedException e) { Thread.currentThread().interrupt(); return "配置同步被中断"; }
            }
            return binderOk ? "" : mirrorError;
        }
    }

    public static void ensureDefaults(Context c) {
        SharedPreferences p = config(c);
        SharedPreferences.Editor e = p.edit();
        if (!p.contains(Keys.STARTED)) e.putBoolean(Keys.STARTED, false);
        if (!p.contains(Keys.SEED)) e.putLong(Keys.SEED, new Random().nextLong());
        if (!p.contains(Keys.LAT)) e.putString(Keys.LAT, "39.908722").putString(Keys.LNG, "116.397499");
        if (!p.contains(Keys.ALT)) e.putString(Keys.ALT, "50");
        if (!p.contains(Keys.ACC)) e.putString(Keys.ACC, "8");
        if (!p.contains(Keys.SPEED)) e.putString(Keys.SPEED, "0");
        if (!p.contains(Keys.BEARING)) e.putString(Keys.BEARING, "0");
        if (!p.contains(Keys.JITTER)) e.putString(Keys.JITTER, "3");
        if (!p.contains(Keys.INTERVAL)) e.putInt(Keys.INTERVAL, Keys.DEFAULT_INTERVAL);
        if (!p.contains(Keys.WIFI_BLOCK)) e.putBoolean(Keys.WIFI_BLOCK, true);
        if (!p.contains(Keys.CELL_BLOCK)) e.putBoolean(Keys.CELL_BLOCK, true);
        if (!p.contains(Keys.GNSS_BLOCK)) e.putBoolean(Keys.GNSS_BLOCK, true);
        if (!p.contains(Keys.MOCK_DRIVER)) e.putBoolean(Keys.MOCK_DRIVER, true);
        if (!p.contains(Keys.MOCK_NETWORK)) e.putBoolean(Keys.MOCK_NETWORK, true);
        if (!p.contains(Keys.APP_HOOK)) e.putBoolean(Keys.APP_HOOK, true);
        if (!p.contains(Keys.APP_MODE)) e.putString(Keys.APP_MODE, Keys.MODE_EXEMPT);
        if (!p.contains(Keys.EXEMPT)) e.putString(Keys.EXEMPT, "");
        if (!p.contains(Keys.SCOPE_APPS)) e.putString(Keys.SCOPE_APPS, "");
        if (!p.contains(Keys.STEPS)) e.putString(Keys.STEPS, "0");
        if (!p.contains(Keys.STRIDE)) e.putString(Keys.STRIDE, "0.7");
        if (!p.contains(Keys.STEP_FAKE)) e.putBoolean(Keys.STEP_FAKE, false);
        if (!p.contains(Keys.PRIVACY)) e.putBoolean(Keys.PRIVACY, false);
        if (!p.contains(Keys.ID_SPOOF)) e.putBoolean(Keys.ID_SPOOF, true);
        if (!p.contains(Keys.BT_BLOCK)) e.putBoolean(Keys.BT_BLOCK, true);
        if (!p.contains(Keys.SENSOR_BLOCK)) e.putBoolean(Keys.SENSOR_BLOCK, true);
        commit(e);
        ensureIdentity(c, false);
    }

    /** Generate the fake device identity used by privacy mode (once, or again when regen is true). */
    public static JSONObject ensureIdentity(Context c, boolean regen) {
        SharedPreferences p = config(c);
        if (regen || !p.contains(Keys.FAKE_IMEI)) {
            Random r = new Random();
            String tac = "86" + digits(r, 6);                       // TAC of a mainland-market phone
            String imei14 = tac + digits(r, 6);
            String[] mnc = {"00", "01", "11", "07", "03"};
            String imsi = "460" + mnc[r.nextInt(mnc.length)] + digits(r, 10);
            String iccid19 = "8986" + mnc[r.nextInt(mnc.length)] + digits(r, 13);
            String[] prefix = {"133", "135", "136", "137", "138", "139", "150", "151", "152", "158", "159",
                    "176", "177", "180", "181", "182", "185", "186", "187", "188", "189"};
            commit(p.edit()
                    .putString(Keys.FAKE_IMEI, imei14 + luhn(imei14))
                    .putString(Keys.FAKE_MEID, "A0" + hex(r, 12).toUpperCase())
                    .putString(Keys.FAKE_IMSI, imsi)
                    .putString(Keys.FAKE_ICCID, iccid19 + luhn(iccid19))
                    .putString(Keys.FAKE_ANDROID_ID, hex(r, 16))
                    .putString(Keys.FAKE_SERIAL, alnum(r, 16))
                    .putString(Keys.FAKE_PHONE, prefix[r.nextInt(prefix.length)] + digits(r, 8))
                    );
        }
        return identity(c);
    }

    public static JSONObject identity(Context c) {
        SharedPreferences p = config(c);
        JSONObject o = new JSONObject();
        try {
            for (String k : new String[]{Keys.FAKE_IMEI, Keys.FAKE_MEID, Keys.FAKE_IMSI, Keys.FAKE_ICCID,
                    Keys.FAKE_ANDROID_ID, Keys.FAKE_SERIAL, Keys.FAKE_PHONE}) o.put(k, p.getString(k, ""));
        } catch (Exception ignored) {
        }
        return o;
    }

    private static String digits(Random r, int n) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < n; i++) sb.append(r.nextInt(10));
        return sb.toString();
    }

    private static String hex(Random r, int n) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < n; i++) sb.append(Character.forDigit(r.nextInt(16), 16));
        return sb.toString();
    }

    private static String alnum(Random r, int n) {
        String cs = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < n; i++) sb.append(cs.charAt(r.nextInt(cs.length())));
        return sb.toString();
    }

    /** Luhn check digit for a numeric string. */
    private static int luhn(String s) {
        int sum = 0;
        boolean dbl = true;
        for (int i = s.length() - 1; i >= 0; i--) {
            int d = s.charAt(i) - '0';
            if (dbl) {
                d *= 2;
                if (d > 9) d -= 9;
            }
            sum += d;
            dbl = !dbl;
        }
        return (10 - sum % 10) % 10;
    }

    public static AppFilter filter(SharedPreferences p) {
        return AppFilter.of(p.getString(Keys.APP_MODE, ""), p.getString(Keys.EXEMPT, ""), p.getString(Keys.SCOPE_APPS, ""));
    }

    public static double num(SharedPreferences p, String k, double def) {
        String s = p.getString(k, null);
        if (s == null) return def;
        try {
            return Double.parseDouble(s);
        } catch (NumberFormatException e) {
            return def;
        }
    }

    /** Apply a JSON object of key → value onto the config prefs, using the right type per key. */
    public static void applyJson(Context c, JSONObject o) {
        SharedPreferences.Editor e = config(c).edit();
        Iterator<String> it = o.keys();
        while (it.hasNext()) {
            String k = it.next();
            if (k.startsWith("_")) continue;
            Object v = o.opt(k);
            if (v == null || v == JSONObject.NULL) {
                e.remove(k);
            } else if (Keys.INTERVAL.equals(k)) {
                e.putInt(k, o.optInt(k, Keys.DEFAULT_INTERVAL));
            } else if (v instanceof Boolean) {
                e.putBoolean(k, (Boolean) v);
            } else if (v instanceof Number) {
                e.putString(k, String.valueOf(((Number) v).doubleValue()));
            } else {
                e.putString(k, String.valueOf(v));
            }
        }
        commit(e);
    }

    public static JSONObject toJson(SharedPreferences p) {
        JSONObject o = new JSONObject();
        try {
            for (Map.Entry<String, ?> en : p.getAll().entrySet()) o.put(en.getKey(), en.getValue());
        } catch (Exception ignored) {
        }
        return o;
    }
}
