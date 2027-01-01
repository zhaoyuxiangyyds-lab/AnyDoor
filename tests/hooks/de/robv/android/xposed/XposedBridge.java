package de.robv.android.xposed;
import java.lang.reflect.*;
import java.util.*;
/** Records hooks and runs them around {@link #invoke}, in the order the real bridge uses. */
public final class XposedBridge {
    private static final Map<Member, List<XC_MethodHook>> HOOKS = new HashMap<>();
    public static final List<String> LOG = new ArrayList<>();
    public static void log(String s) { LOG.add(s); }
    public static XC_MethodHook.Unhook hookMethod(Member m, XC_MethodHook h) {
        HOOKS.computeIfAbsent(m, k -> new ArrayList<>()).add(h); return h.new Unhook();
    }
    public static Set<XC_MethodHook.Unhook> hookAllMethods(Class<?> c, String name, XC_MethodHook h) {
        Set<XC_MethodHook.Unhook> s = new HashSet<>();
        for (Method m : c.getDeclaredMethods()) if (m.getName().equals(name)) s.add(hookMethod(m, h));
        return s;
    }
    public static Set<XC_MethodHook.Unhook> hookAllConstructors(Class<?> c, XC_MethodHook h) {
        Set<XC_MethodHook.Unhook> s = new HashSet<>();
        for (Constructor<?> m : c.getDeclaredConstructors()) s.add(hookMethod(m, h));
        return s;
    }
    static Object invoke(Method m, Object self, Object[] args) {
        XC_MethodHook.MethodHookParam p = new XC_MethodHook.MethodHookParam();
        p.method = m; p.thisObject = self; p.args = args;
        List<XC_MethodHook> hooks = HOOKS.getOrDefault(m, Collections.emptyList());
        try {
            int n = 0;
            while (n < hooks.size() && !p.returnEarly) hooks.get(n++).beforeHookedMethod(p);
            if (!p.returnEarly) {
                m.setAccessible(true);
                try { p.setResult(m.invoke(self, p.args)); } catch (InvocationTargetException e) { p.setThrowable(e.getCause()); }
            }
            while (n > 0) hooks.get(--n).afterHookedMethod(p);
            if (p.hasThrowable()) throw p.getThrowable();
            return p.getResult();
        } catch (RuntimeException | Error e) { throw e; } catch (Throwable t) { throw new RuntimeException(t); }
    }
    /** Fake framework constructors call this last, as a hooked constructor would. */
    public static void constructed(Object o) {
        XC_MethodHook.MethodHookParam p = new XC_MethodHook.MethodHookParam(); p.thisObject = o;
        for (Constructor<?> c : o.getClass().getDeclaredConstructors())
            for (XC_MethodHook h : HOOKS.getOrDefault(c, Collections.emptyList()))
                try { h.afterHookedMethod(p); } catch (Throwable t) { throw new RuntimeException(t); }
    }
}
