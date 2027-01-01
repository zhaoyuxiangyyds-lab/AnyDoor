package com.android.phone;
import java.util.*;
public class PhoneInterfaceManager {
    final android.content.Context mApp = android.app.AndroidAppHelper.app;
    public List<String> getAllCellInfo(String pkg, String tag) { return Collections.singletonList("real-cell"); }
    public String getImeiForSlot(int slot, String pkg, String tag) { return "real-imei"; }
}
