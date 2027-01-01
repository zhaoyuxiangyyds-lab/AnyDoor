package android.location;
/** Same signatures as the platform class for everything SpoofState.build and the hooks touch. */
public class Location {
    private final String provider; private double lat, lng, alt; private float acc, speed, bearing;
    private long time, nanos; private android.os.Bundle extras;
    public Location(String p) { provider = p; }
    public Location(Location l) { this(l.provider); set(l); }
    public void set(Location l) { lat = l.lat; lng = l.lng; }
    public String getProvider() { return provider; }
    public double getLatitude() { return lat; } public void setLatitude(double v) { lat = v; }
    public double getLongitude() { return lng; } public void setLongitude(double v) { lng = v; }
    public void setAltitude(double v) { alt = v; } public void setAccuracy(float v) { acc = v; }
    public void setSpeed(float v) { speed = v; } public void setBearing(float v) { bearing = v; }
    public void setTime(long v) { time = v; } public void setElapsedRealtimeNanos(long v) { nanos = v; }
    public boolean hasVerticalAccuracy() { return false; } public float getVerticalAccuracyMeters() { return 0; }
    public void setVerticalAccuracyMeters(float v) { } public void setSpeedAccuracyMetersPerSecond(float v) { }
    public void setBearingAccuracyDegrees(float v) { }
    public android.os.Bundle getExtras() { return extras; } public void setExtras(android.os.Bundle b) { extras = b; }
}
