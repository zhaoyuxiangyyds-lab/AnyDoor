package android.os;
import java.util.*;
public class Bundle {
    private final Map<String, Object> m = new HashMap<>();
    public Bundle() { } public Bundle(Bundle b) { m.putAll(b.m); }
    public void putString(String k, String v) { m.put(k, v); } public String getString(String k) { return (String) m.get(k); }
    public String getString(String k, String d) { return m.containsKey(k) ? (String) m.get(k) : d; }
    public void putInt(String k, int v) { m.put(k, v); } public int getInt(String k, int d) { return m.containsKey(k) ? (Integer) m.get(k) : d; }
    public void putLong(String k, long v) { m.put(k, v); } public long getLong(String k, long d) { return m.containsKey(k) ? (Long) m.get(k) : d; }
    public void putFloat(String k, float v) { m.put(k, v); }
    public void putBoolean(String k, boolean v) { m.put(k, v); } public boolean getBoolean(String k, boolean d) { return m.containsKey(k) ? (Boolean) m.get(k) : d; }
}
