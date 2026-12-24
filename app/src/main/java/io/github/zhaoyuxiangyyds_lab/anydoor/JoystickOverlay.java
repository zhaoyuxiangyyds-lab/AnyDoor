package io.github.zhaoyuxiangyyds_lab.anydoor;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.RectF;
import android.os.Build;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;

import java.util.Locale;

/**
 * Floating joystick drawn over other apps.
 * Features: speed presets, cruise-lock mode, one-tap collapse to a compact bubble,
 * screen-bounds clamping, and zero per-frame allocations in onDraw().
 */
public class JoystickOverlay {
    public interface Listener {
        void onMove(float x, float y);            // -1..1 east / north, (0,0) = released

        void onSpeedChanged(double metersPerSecond);

        void onClose();
    }

    private static final double[] SPEEDS = {1.5, 4, 8, 20, 40};
    private static final String[] SPEED_NAMES = {"步行", "跑步", "骑行", "开车", "飞车"};

    private final Context ctx;
    private final Listener listener;
    private final WindowManager wm;
    private JoyView view;
    private WindowManager.LayoutParams lp;
    private boolean shown;
    private int speedIdx;

    public JoystickOverlay(Context ctx, Listener l) {
        this.ctx = ctx;
        this.listener = l;
        this.wm = (WindowManager) ctx.getSystemService(Context.WINDOW_SERVICE);
    }

    public boolean isShown() {
        return shown;
    }

    public void show(double speed) {
        if (shown) return;
        speedIdx = 0;
        for (int i = 0; i < SPEEDS.length; i++) if (Math.abs(SPEEDS[i] - speed) < 0.01) speedIdx = i;
        DisplayMetrics dm = ctx.getResources().getDisplayMetrics();
        float d = dm.density;
        view = new JoyView(ctx, d);
        int type = Build.VERSION.SDK_INT >= 26 ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;
        lp = new WindowManager.LayoutParams((int) (208 * d), (int) (262 * d), type,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.START;
        lp.x = (int) (16 * d);
        lp.y = Math.max((int) (80 * d), dm.heightPixels / 2 - (int) (131 * d));
        try {
            wm.addView(view, lp);
            shown = true;
        } catch (Throwable t) {
            shown = false;
            view = null;
        }
    }

    public void hide() {
        if (!shown) return;
        shown = false;
        try {
            wm.removeView(view);
        } catch (Throwable ignored) {
        }
        view = null;
    }

    private void clampWindow(int widthPx, int heightPx) {
        DisplayMetrics dm = ctx.getResources().getDisplayMetrics();
        int maxX = Math.max(0, dm.widthPixels - widthPx);
        int maxY = Math.max(0, dm.heightPixels - heightPx);
        lp.x = Math.max(0, Math.min(maxX, lp.x));
        lp.y = Math.max(0, Math.min(maxY, lp.y));
    }

    private class JoyView extends View {
        final float d;
        final int fullW, fullH, miniSize;

        final Paint bg = new Paint(Paint.ANTI_ALIAS_FLAG);
        final Paint border = new Paint(Paint.ANTI_ALIAS_FLAG);
        final Paint ring = new Paint(Paint.ANTI_ALIAS_FLAG);
        final Paint innerRing = new Paint(Paint.ANTI_ALIAS_FLAG);
        final Paint ray = new Paint(Paint.ANTI_ALIAS_FLAG);
        final Paint knobGlow = new Paint(Paint.ANTI_ALIAS_FLAG);
        final Paint knob = new Paint(Paint.ANTI_ALIAS_FLAG);
        final Paint knobCore = new Paint(Paint.ANTI_ALIAS_FLAG);
        final Paint text = new Paint(Paint.ANTI_ALIAS_FLAG);
        final Paint dirText = new Paint(Paint.ANTI_ALIAS_FLAG);
        final Paint chip = new Paint(Paint.ANTI_ALIAS_FLAG);
        final Paint chipOn = new Paint(Paint.ANTI_ALIAS_FLAG);
        final Paint iconStroke = new Paint(Paint.ANTI_ALIAS_FLAG);
        final Paint bubbleBg = new Paint(Paint.ANTI_ALIAS_FLAG);
        final Paint bubbleDoor = new Paint(Paint.ANTI_ALIAS_FLAG);
        final Paint bubbleRing = new Paint(Paint.ANTI_ALIAS_FLAG);

        final RectF cardRect = new RectF();
        final RectF speedRect = new RectF();
        final RectF lockRect = new RectF();
        final RectF minRect = new RectF();
        final RectF closeRect = new RectF();
        final RectF doorRect = new RectF();

        float kx, ky;              // knob offset in px
        boolean locked;            // cruise lock: keep heading after finger release
        boolean minimized;         // compact floating bubble mode
        int mode;                  // 0 none, 1 knob, 2 drag window, 3 bubble tap/drag
        float downX, downY;
        int winX, winY;
        boolean dragged;

        JoyView(Context c, float density) {
            super(c);
            d = density;
            fullW = (int) (208 * d);
            fullH = (int) (262 * d);
            miniSize = (int) (50 * d);

            bg.setColor(0xDE161820);
            border.setStyle(Paint.Style.STROKE);
            border.setStrokeWidth(1.2f * d);
            border.setColor(0x2EFFFFFF);

            ring.setStyle(Paint.Style.STROKE);
            ring.setStrokeWidth(1.8f * d);
            ring.setColor(0x55FFFFFF);

            innerRing.setStyle(Paint.Style.STROKE);
            innerRing.setStrokeWidth(1.2f * d);
            innerRing.setColor(0x22FFFFFF);

            ray.setStyle(Paint.Style.STROKE);
            ray.setStrokeWidth(3f * d);
            ray.setStrokeCap(Paint.Cap.ROUND);
            ray.setColor(0x88FF4D8D);

            knobGlow.setColor(0x3DFF4D8D);
            knob.setColor(0xFFFF4D8D);
            knobCore.setColor(0x44FFFFFF);

            text.setColor(Color.WHITE);
            text.setTextSize(11.5f * d);
            text.setTextAlign(Paint.Align.CENTER);

            dirText.setColor(0x99FFFFFF);
            dirText.setTextSize(11f * d);
            dirText.setTextAlign(Paint.Align.CENTER);

            chip.setColor(0x28FFFFFF);
            chipOn.setColor(0xCCFF4D8D);

            iconStroke.setStyle(Paint.Style.STROKE);
            iconStroke.setStrokeWidth(2f * d);
            iconStroke.setStrokeCap(Paint.Cap.ROUND);
            iconStroke.setColor(0xDDFFFFFF);

            bubbleBg.setColor(0xEEFF4D8D);
            bubbleDoor.setColor(Color.WHITE);
            bubbleRing.setStyle(Paint.Style.STROKE);
            bubbleRing.setStrokeWidth(2.5f * d);
            bubbleRing.setColor(0xFF22C55E);
        }

        float cx() {
            return getWidth() / 2f;
        }

        float cy() {
            return 52 * d + 92 * d;
        }

        float radius() {
            return 78 * d;
        }

        @Override
        protected void onDraw(Canvas c) {
            float w = getWidth(), h = getHeight();
            if (minimized) {
                float r = Math.min(w, h) / 2f - 3 * d;
                c.drawCircle(w / 2f, h / 2f, r, bubbleBg);
                if (locked && (kx != 0 || ky != 0)) {
                    c.drawCircle(w / 2f, h / 2f, r, bubbleRing);
                } else {
                    c.drawCircle(w / 2f, h / 2f, r, border);
                }
                doorRect.set(w / 2f - 6 * d, h / 2f - 10 * d, w / 2f + 6 * d, h / 2f + 10 * d);
                c.drawRoundRect(doorRect, 2.5f * d, 2.5f * d, bubbleDoor);
                return;
            }

            float inset = 1 * d;
            cardRect.set(inset, inset, w - inset, h - inset);
            c.drawRoundRect(cardRect, 22 * d, 22 * d, bg);
            c.drawRoundRect(cardRect, 22 * d, 22 * d, border);

            // Top bar: speed chip | lock chip | minimize | close
            speedRect.set(10 * d, 10 * d, 92 * d, 36 * d);
            c.drawRoundRect(speedRect, 12 * d, 12 * d, chip);
            c.drawText(SPEED_NAMES[speedIdx] + " " + fmtSpeed(SPEEDS[speedIdx]),
                    speedRect.centerX(), speedRect.centerY() + 4 * d, text);

            lockRect.set(97 * d, 10 * d, 138 * d, 36 * d);
            c.drawRoundRect(lockRect, 12 * d, 12 * d, locked ? chipOn : chip);
            c.drawText(locked ? "锁定" : "巡航", lockRect.centerX(), lockRect.centerY() + 4 * d, text);

            minRect.set(w - 64 * d, 10 * d, w - 38 * d, 36 * d);
            c.drawRoundRect(minRect, 12 * d, 12 * d, chip);
            c.drawLine(minRect.centerX() - 5 * d, minRect.centerY(), minRect.centerX() + 5 * d, minRect.centerY(), iconStroke);

            closeRect.set(w - 34 * d, 10 * d, w - 10 * d, 36 * d);
            c.drawRoundRect(closeRect, 12 * d, 12 * d, chip);
            c.drawLine(closeRect.centerX() - 4.5f * d, closeRect.centerY() - 4.5f * d,
                    closeRect.centerX() + 4.5f * d, closeRect.centerY() + 4.5f * d, iconStroke);
            c.drawLine(closeRect.centerX() - 4.5f * d, closeRect.centerY() + 4.5f * d,
                    closeRect.centerX() + 4.5f * d, closeRect.centerY() - 4.5f * d, iconStroke);

            // Drag handle bar
            c.drawLine(w / 2f - 16 * d, 44 * d, w / 2f + 16 * d, 44 * d, ring);

            // Joystick pad
            float cx = cx(), cy = cy(), r = radius();
            c.drawCircle(cx, cy, r, ring);
            c.drawCircle(cx, cy, r * 0.52f, innerRing);

            c.drawText("北", cx, cy - r + 15 * d, dirText);
            c.drawText("南", cx, cy + r - 6 * d, dirText);
            c.drawText("西", cx - r + 12 * d, cy + 4 * d, dirText);
            c.drawText("东", cx + r - 12 * d, cy + 4 * d, dirText);

            if (kx != 0 || ky != 0) {
                c.drawLine(cx, cy, cx + kx, cy + ky, ray);
                c.drawCircle(cx + kx, cy + ky, 33 * d, knobGlow);
            }
            c.drawCircle(cx + kx, cy + ky, 26 * d, knob);
            c.drawCircle(cx + kx, cy + ky, 10 * d, knobCore);

            // Footer hint
            String hint = locked && (kx != 0 || ky != 0) ? "巡航锁定中 · 点击摇杆停止" : "拖动顶部移动 · 推杆行走";
            c.drawText(hint, w / 2f, h - 10 * d, dirText);
        }

        String fmtSpeed(double v) {
            return String.format(Locale.US, "%.0fkm/h", v * 3.6);
        }

        private void toggleMinimized(boolean mini) {
            minimized = mini;
            lp.width = mini ? miniSize : fullW;
            lp.height = mini ? miniSize : fullH;
            clampWindow(lp.width, lp.height);
            try {
                wm.updateViewLayout(this, lp);
            } catch (Throwable ignored) {
            }
            invalidate();
        }

        @Override
        public boolean onTouchEvent(MotionEvent e) {
            float x = e.getX(), y = e.getY();
            if (minimized) {
                switch (e.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        mode = 3;
                        dragged = false;
                        downX = e.getRawX();
                        downY = e.getRawY();
                        winX = lp.x;
                        winY = lp.y;
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        if (mode == 3) {
                            float dx = e.getRawX() - downX, dy = e.getRawY() - downY;
                            if (Math.hypot(dx, dy) > 6 * d) dragged = true;
                            lp.x = winX + (int) dx;
                            lp.y = winY + (int) dy;
                            clampWindow(miniSize, miniSize);
                            try {
                                wm.updateViewLayout(this, lp);
                            } catch (Throwable ignored) {
                            }
                        }
                        return true;
                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        if (mode == 3 && !dragged) toggleMinimized(false);
                        mode = 0;
                        return true;
                }
                return true;
            }

            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    if (y < 52 * d) {
                        if (speedRect.contains(x, y)) {
                            speedIdx = (speedIdx + 1) % SPEEDS.length;
                            listener.onSpeedChanged(SPEEDS[speedIdx]);
                            invalidate();
                            mode = 0;
                        } else if (lockRect.contains(x, y)) {
                            locked = !locked;
                            if (!locked && mode != 1) {
                                kx = ky = 0;
                                listener.onMove(0, 0);
                            }
                            invalidate();
                            mode = 0;
                        } else if (minRect.contains(x, y)) {
                            toggleMinimized(true);
                            mode = 0;
                        } else if (closeRect.contains(x, y)) {
                            listener.onClose();
                            mode = 0;
                        } else {
                            mode = 2;
                            downX = e.getRawX();
                            downY = e.getRawY();
                            winX = lp.x;
                            winY = lp.y;
                        }
                    } else {
                        // Tapping near the center while locked stops cruise cleanly.
                        if (locked && Math.hypot(x - cx(), y - cy()) < 22 * d && (kx != 0 || ky != 0)) {
                            kx = ky = 0;
                            listener.onMove(0, 0);
                            invalidate();
                            mode = 0;
                        } else {
                            mode = 1;
                            moveKnob(x, y);
                        }
                    }
                    return true;
                case MotionEvent.ACTION_MOVE:
                    if (mode == 1) moveKnob(x, y);
                    else if (mode == 2) {
                        lp.x = winX + (int) (e.getRawX() - downX);
                        lp.y = winY + (int) (e.getRawY() - downY);
                        clampWindow(fullW, fullH);
                        try {
                            wm.updateViewLayout(this, lp);
                        } catch (Throwable ignored) {
                        }
                    }
                    return true;
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    if (mode == 1 && !locked) {
                        kx = ky = 0;
                        listener.onMove(0, 0);
                        invalidate();
                    }
                    mode = 0;
                    return true;
            }
            return super.onTouchEvent(e);
        }

        void moveKnob(float x, float y) {
            float dx = x - cx(), dy = y - cy(), r = radius() - 20 * d;
            float len = (float) Math.sqrt(dx * dx + dy * dy);
            if (len > r) {
                dx = dx / len * r;
                dy = dy / len * r;
            }
            kx = dx;
            ky = dy;
            listener.onMove(dx / r, -dy / r);
            invalidate();
        }
    }
}
