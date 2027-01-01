package com.android.server.wifi;
import java.util.*;
public class WifiServiceImpl {
    final android.content.Context mContext = android.app.AndroidAppHelper.app;
    public List<String> getScanResults(String pkg, String tag) { return new ArrayList<>(Collections.singletonList("real-ap")); }
}
