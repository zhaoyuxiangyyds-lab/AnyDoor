package android.location;
public class LocationResult {
    private final Location[] all;
    private LocationResult(Location[] l) { all = l; }
    public static LocationResult wrap(Location[] l) { return new LocationResult(l); }
    public Location getLastLocation() { return all[all.length - 1]; }
}
