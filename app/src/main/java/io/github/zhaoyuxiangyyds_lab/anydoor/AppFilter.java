package io.github.zhaoyuxiangyyds_lab.anydoor;

import java.util.*;

/**
 * Which apps receive the spoofed location. Shared by the driver (SpoofService) and the hooks, so both
 * sides always agree on whether some app must keep its real location.
 * <ul>
 * <li>exempt mode (default): every app except the listed ones;</li>
 * <li>scope mode: only the listed ones – an unidentified caller is left alone, and an empty list
 *     means nobody is spoofed (never "everybody").</li>
 * </ul>
 * The two modes keep separate lists: switching must not turn "keep real" into "spoof" for an app.
 */
public final class AppFilter {
    public final boolean scopeMode;
    /** packages listed for the active mode */
    public final Set<String> apps;

    private AppFilter(boolean scopeMode, Set<String> apps) {
        this.scopeMode = scopeMode;
        this.apps = Collections.unmodifiableSet(apps);
    }

    public static AppFilter of(String mode, String exempt, String scope) {
        boolean scoped = Keys.MODE_SCOPE.equals(mode);
        return new AppFilter(scoped, parse(scoped ? scope : exempt));
    }

    /** Package names separated by commas; tolerates full-width punctuation, spaces and line breaks. */
    static Set<String> parse(String list) {
        Set<String> out = new LinkedHashSet<>();
        if (list != null) for (String s : list.split("[\\s,;，；、]+")) if (!s.isEmpty()) out.add(s);
        return out;
    }

    /** Whether this app must keep its real location; {@code pkg} is null when the caller is unknown. */
    public boolean keepsReal(String pkg) {
        return scopeMode != (pkg != null && apps.contains(pkg));
    }

    /**
     * Some apps must keep their real location, so nothing device-wide (test providers, rewriting the
     * provider report itself) may run and every delivery has to be decided per app.
     */
    public boolean perApp() {
        return scopeMode || !apps.isEmpty();
    }
}
