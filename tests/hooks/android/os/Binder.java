package android.os; public class Binder { public static int uid = 1000, pid = 1; public static int getCallingUid() { return uid; } public static int getCallingPid() { return pid; } }
