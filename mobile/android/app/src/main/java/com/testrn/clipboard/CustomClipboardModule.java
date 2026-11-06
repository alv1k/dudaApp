package com.testrn.clipboard;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.Log;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.UiThreadUtil;

public class CustomClipboardModule extends ReactContextBaseJavaModule {
    private static final String TAG = "CustomClipboard";
    private final ReactApplicationContext reactContext;

    public CustomClipboardModule(ReactApplicationContext reactContext) {
        super(reactContext);
        this.reactContext = reactContext;
    }

    @Override
    public String getName() {
        return "CustomClipboard";
    }

    private ClipboardManager getClipboardManager() {
        Activity activity = getCurrentActivity();
        Context context = activity != null ? activity : reactContext;
        return (ClipboardManager) context.getSystemService(Context.CLIPBOARD_SERVICE);
    }

    private void safeVibrate(Context context, long durationMs) {
        try {
            Vibrator v = (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
            if (v != null && v.hasVibrator()) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    v.vibrate(VibrationEffect.createOneShot(durationMs, VibrationEffect.DEFAULT_AMPLITUDE));
                } else {
                    v.vibrate(durationMs);
                }
            }
        } catch (Throwable ignored) {
            // Безопасно игнорируем любые исключения вибромотора
        }
    }

    @ReactMethod
    public void setString(final String text) {
        UiThreadUtil.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    Activity activity = getCurrentActivity();
                    Context context = activity != null ? activity : reactContext;

                    ClipboardManager clipboard = getClipboardManager();
                    if (clipboard != null) {
                        ClipData clip = ClipData.newPlainText("text", text != null ? text : "");
                        clipboard.setPrimaryClip(clip);
                        Log.d(TAG, "setString successful for text length: " + (text != null ? text.length() : 0));
                    } else {
                        Log.e(TAG, "ClipboardManager is null");
                    }

                    // Вызываем безопасную вибрацию прямо в нативном слое
                    safeVibrate(context, 40);
                } catch (Throwable e) {
                    Log.e(TAG, "Error in setString: " + e.getMessage(), e);
                }
            }
        });
    }

    @ReactMethod
    public void getString(final Promise promise) {
        UiThreadUtil.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    ClipboardManager clipboard = getClipboardManager();
                    if (clipboard != null && clipboard.hasPrimaryClip()) {
                        ClipData clip = clipboard.getPrimaryClip();
                        if (clip != null && clip.getItemCount() > 0) {
                            CharSequence text = clip.getItemAt(0).coerceToText(reactContext);
                            promise.resolve(text != null ? text.toString() : "");
                            return;
                        }
                    }
                    promise.resolve("");
                } catch (Throwable e) {
                    Log.e(TAG, "Error in getString: " + e.getMessage(), e);
                    promise.reject("E_CLIPBOARD_ERROR", e.getMessage(), e);
                }
            }
        });
    }

    @ReactMethod
    public void hasString(final Promise promise) {
        UiThreadUtil.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    ClipboardManager clipboard = getClipboardManager();
                    boolean has = clipboard != null && clipboard.hasPrimaryClip();
                    promise.resolve(has);
                } catch (Throwable e) {
                    Log.e(TAG, "Error in hasString: " + e.getMessage(), e);
                    promise.reject("E_CLIPBOARD_ERROR", e.getMessage(), e);
                }
            }
        });
    }
}
