package android.content;
import android.os.Bundle;
/** Only the binder transport of the Settings provider. */
public class ContentProvider {
    public final Context mContext = android.app.AndroidAppHelper.app;
    public Transport transport() { return new Transport(); }
    public class Transport {
        public Bundle call(String pkg, String authority, String method, String arg, Bundle extras) {
            if (mContext == null) throw new IllegalStateException();
            Bundle b = new Bundle(); b.putString("value", "real-android-id"); return b;
        }
    }
}
