package android.location;
/** Android 8 - 11 shape: the request names its provider. */
public class LocationRequest {
    private final String provider;
    public LocationRequest(String p) { provider = p; }
    public String getProvider() { return provider; }
    public int getNumUpdates() { return Integer.MAX_VALUE; }
    public void decrementNumUpdates() { }
}
