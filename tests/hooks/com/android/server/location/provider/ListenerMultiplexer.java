package com.android.server.location.provider;
import java.util.*; import java.util.function.Function;
public abstract class ListenerMultiplexer {
    final List<Object> registrations = new ArrayList<>();
    protected final void deliverToListeners(Function<Object, Object> f) {
        for (Object r : registrations) { Object op = f.apply(r); if (op instanceof Runnable) ((Runnable) op).run(); }
    }
}
