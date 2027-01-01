package android.content;
public class Context {
    public final android.content.pm.PackageManager pm = new android.content.pm.PackageManager();
    public android.content.pm.PackageManager getPackageManager() { return pm; }
    public int checkCallingPermission(String permission) { return 0; }
}
