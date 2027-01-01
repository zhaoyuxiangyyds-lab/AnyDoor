package de.robv.android.xposed;
import java.lang.reflect.*;
/** Reflection helpers; like the real ones, calling a hooked method goes through its hooks. */
public final class XposedHelpers {
    public static Class<?> findClassIfExists(String n, ClassLoader cl) {
        try { return Class.forName(n, false, cl); } catch (ClassNotFoundException | LinkageError e) { return null; }
    }
    private static Field field(Class<?> c, String n) {
        for (; c != null; c = c.getSuperclass()) try { Field f = c.getDeclaredField(n); f.setAccessible(true); return f; } catch (NoSuchFieldException ignored) { }
        throw new NoSuchFieldError(n);
    }
    private static boolean fits(Class<?>[] t, Object[] a) {
        if (t.length != a.length) return false;
        for (int i = 0; i < t.length; i++) {
            if (a[i] == null || t[i].isInstance(a[i])) continue;
            if (t[i] == int.class && a[i] instanceof Integer || t[i] == long.class && a[i] instanceof Long || t[i] == boolean.class && a[i] instanceof Boolean) continue;
            return false;
        }
        return true;
    }
    private static Object call(Class<?> c, Object self, String n, Object[] a) {
        for (; c != null; c = c.getSuperclass()) for (Method m : c.getDeclaredMethods())
            if (m.getName().equals(n) && !m.isBridge() && !Modifier.isAbstract(m.getModifiers()) && fits(m.getParameterTypes(), a)) return XposedBridge.invoke(m, self, a);
        throw new NoSuchMethodError(n);
    }
    public static Object callMethod(Object o, String n, Object... a) { return call(o.getClass(), o, n, a); }
    public static Object callStaticMethod(Class<?> c, String n, Object... a) { return call(c, null, n, a); }
    public static Object getObjectField(Object o, String n) { try { return field(o.getClass(), n).get(o); } catch (IllegalAccessException e) { throw new IllegalAccessError(); } }
    public static void setObjectField(Object o, String n, Object v) { try { field(o.getClass(), n).set(o, v); } catch (IllegalAccessException e) { throw new IllegalAccessError(); } }
    public static int getIntField(Object o, String n) { return (Integer) getObjectField(o, n); }
    public static long getLongField(Object o, String n) { return (Long) getObjectField(o, n); }
    public static int getStaticIntField(Class<?> c, String n) { try { return field(c, n).getInt(null); } catch (IllegalAccessException e) { throw new IllegalAccessError(); } }
    public static Object getSurroundingThis(Object o) { return getObjectField(o, "this$0"); }
    public static Object newInstance(Class<?> c, Object... a) {
        for (Constructor<?> k : c.getDeclaredConstructors()) if (fits(k.getParameterTypes(), a)) try { k.setAccessible(true); return k.newInstance(a); } catch (ReflectiveOperationException e) { throw new RuntimeException(e); }
        throw new NoSuchMethodError(c.getName());
    }
}
