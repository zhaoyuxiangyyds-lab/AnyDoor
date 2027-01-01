package de.robv.android.xposed;
import java.lang.reflect.Member;
public abstract class XC_MethodHook {
    protected void beforeHookedMethod(MethodHookParam p) throws Throwable { }
    protected void afterHookedMethod(MethodHookParam p) throws Throwable { }
    public class Unhook { }
    public static final class MethodHookParam {
        public Member method; public Object thisObject; public Object[] args;
        private Object result; private Throwable error; boolean returnEarly;
        public Object getResult() { return result; }
        public void setResult(Object r) { result = r; error = null; returnEarly = true; }
        public Throwable getThrowable() { return error; }
        public boolean hasThrowable() { return error != null; }
        public void setThrowable(Throwable t) { error = t; result = null; returnEarly = true; }
    }
}
