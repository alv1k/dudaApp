package com.testrn.clipboard;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.UiThreadUtil;

public class CustomClipboardModule extends ReactContextBaseJavaModule {
    private final ReactApplicationContext reactContext;

    public CustomClipboardModule(ReactApplicationContext reactContext) {
        super(reactContext);
        this.reactContext = reactContext;
    }

    @Override
    public String getName() {
        return "CustomClipboard";
    }

    @ReactMethod
    public void setString(final String text) {
        UiThreadUtil.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    ClipboardManager clipboard = (ClipboardManager) reactContext.getSystemService(Context.CLIPBOARD_SERVICE);
                    if (clipboard != null) {
                        ClipData clip = ClipData.newPlainText("text", text != null ? text : "");
                        clipboard.setPrimaryClip(clip);
                    }
                } catch (Exception e) {
                    // Ignore clipboard errors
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
                    ClipboardManager clipboard = (ClipboardManager) reactContext.getSystemService(Context.CLIPBOARD_SERVICE);
                    if (clipboard != null && clipboard.hasPrimaryClip()) {
                        ClipData clip = clipboard.getPrimaryClip();
                        if (clip != null && clip.getItemCount() > 0) {
                            CharSequence text = clip.getItemAt(0).coerceToText(reactContext);
                            promise.resolve(text != null ? text.toString() : "");
                            return;
                        }
                    }
                    promise.resolve("");
                } catch (Exception e) {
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
                    ClipboardManager clipboard = (ClipboardManager) reactContext.getSystemService(Context.CLIPBOARD_SERVICE);
                    boolean has = clipboard != null && clipboard.hasPrimaryClip();
                    promise.resolve(has);
                } catch (Exception e) {
                    promise.reject("E_CLIPBOARD_ERROR", e.getMessage(), e);
                }
            }
        });
    }
}

