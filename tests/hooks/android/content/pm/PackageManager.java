package android.content.pm;
import java.util.*;
public class PackageManager {
    public static final int PERMISSION_GRANTED = 0;
    public final Map<Integer, String[]> uids = new HashMap<>();
    public String[] getPackagesForUid(int uid) { return uids.get(uid); }
}
