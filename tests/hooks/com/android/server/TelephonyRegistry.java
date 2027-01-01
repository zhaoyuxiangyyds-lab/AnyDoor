package com.android.server;
public class TelephonyRegistry {
    final android.content.Context mContext = android.app.AndroidAppHelper.app; public int[] events;
    public static class Record { public String callingPackage; public int callerUid; public Record(String p, int u) { callingPackage = p; callerUid = u; } }
    public void listenWithEventList(int sub, String pkg, String tag, Object cb, int[] ev, boolean now) { events = ev; }
    private boolean checkFineLocationAccess(Record r, int minSdk) { return true; }
    private boolean checkCoarseLocationAccess(Record r, int minSdk) { return true; }
}
