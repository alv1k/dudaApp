package com.wenkesj.voice;

import android.Manifest;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.os.Bundle;
import android.os.Handler;
import android.os.SystemClock;
import android.speech.RecognitionListener;
import android.speech.RecognitionService;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import androidx.annotation.NonNull;
import android.util.Log;

import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.Callback;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.ReadableMap;
import com.facebook.react.bridge.ReadableMapKeySetIterator;
import com.facebook.react.bridge.WritableArray;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.modules.core.DeviceEventManagerModule;
import com.facebook.react.modules.core.PermissionAwareActivity;
import com.facebook.react.modules.core.PermissionListener;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

import javax.annotation.Nullable;

public class VoiceModule extends ReactContextBaseJavaModule implements RecognitionListener {

  private static final long CANCEL_SETTLE_MS = 250L;

  final ReactApplicationContext reactContext;
  private final Handler mainHandler;
  private SpeechRecognizer speech = null;
  private boolean isRecognizing = false;
  private boolean sessionActive = false;
  private long lastCancelTime = 0L;
  private long lastStartRequestTime = 0L;
  private int startGeneration = 0;
  private Runnable pendingStartRunnable = null;
  private String locale = null;

  public VoiceModule(ReactApplicationContext reactContext) {
    super(reactContext);
    this.reactContext = reactContext;
    this.mainHandler = new Handler(reactContext.getMainLooper());
  }

  private String getLocale(String locale) {
    if (locale != null && !locale.equals("")) {
      return locale;
    }

    return Locale.getDefault().toString();
  }

  private void cancelPendingStart() {
    if (pendingStartRunnable != null) {
      mainHandler.removeCallbacks(pendingStartRunnable);
      pendingStartRunnable = null;
    }
  }

  private void createRecognizerIfNeeded(ReadableMap opts) {
    if (speech != null) {
      return;
    }
    if (opts != null && opts.hasKey("RECOGNIZER_ENGINE") && "GOOGLE".equals(opts.getString("RECOGNIZER_ENGINE"))) {
      speech = SpeechRecognizer.createSpeechRecognizer(this.reactContext, ComponentName.unflattenFromString("com.google.android.googlequicksearchbox/com.google.android.voicesearch.serviceapi.GoogleRecognitionService"));
    } else {
      speech = SpeechRecognizer.createSpeechRecognizer(this.reactContext);
    }
    speech.setRecognitionListener(this);
  }

  private void doStartListening(Intent intent) {
    pendingStartRunnable = null;
    try {
      createRecognizerIfNeeded(null);
      lastStartRequestTime = SystemClock.uptimeMillis();
      sessionActive = true;
      isRecognizing = true;
      speech.startListening(intent);
    } catch (Exception e) {
      sessionActive = false;
      isRecognizing = false;
      emitStartError(e.getMessage());
    }
  }

  private void startListening(ReadableMap opts) {
    startGeneration++;
    final int generation = startGeneration;
    cancelPendingStart();

    final Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);

    // Load the intent with options from JS
    ReadableMapKeySetIterator iterator = opts.keySetIterator();
    while (iterator.hasNextKey()) {
      String key = iterator.nextKey();
      switch (key) {
        case "EXTRA_LANGUAGE_MODEL":
          switch (opts.getString(key)) {
            case "LANGUAGE_MODEL_FREE_FORM":
              intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
              break;
            case "LANGUAGE_MODEL_WEB_SEARCH":
              intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_WEB_SEARCH);
              break;
            default:
              intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
              break;
          }
          break;
        case "EXTRA_MAX_RESULTS": {
          Double extras = opts.getDouble(key);
          intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, extras.intValue());
          break;
        }
        case "EXTRA_PARTIAL_RESULTS": {
          intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, opts.getBoolean(key));
          break;
        }
        case "EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS": {
          Double extras = opts.getDouble(key);
          intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, extras.longValue());
          intent.putExtra("android.speech.extras.SPEECH_INPUT_MINIMUM_LENGTH_MILLIS", extras.longValue());
          break;
        }
        case "EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS": {
          Double extras = opts.getDouble(key);
          intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, extras.longValue());
          intent.putExtra("android.speech.extras.SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS", extras.longValue());
          break;
        }
        case "EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS": {
          Double extras = opts.getDouble(key);
          intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, extras.longValue());
          intent.putExtra("android.speech.extras.SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS", extras.longValue());
          break;
        }
        case "EXTRA_PREFER_OFFLINE": {
          intent.putExtra("android.speech.extra.PREFER_OFFLINE", opts.getBoolean(key));
          break;
        }
      }
    }

    if (!opts.hasKey("EXTRA_PREFER_OFFLINE")) {
      intent.putExtra("android.speech.extra.PREFER_OFFLINE", false);
    }

    intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, getLocale(this.locale));

    final ReadableMap engineOpts = opts;
    if (speech != null && sessionActive) {
      try { speech.cancel(); } catch (Exception e) {}
      sessionActive = false;
      isRecognizing = false;
      lastCancelTime = SystemClock.uptimeMillis();
    }

    long sinceCancel = SystemClock.uptimeMillis() - lastCancelTime;
    long delayMs = Math.max(0L, CANCEL_SETTLE_MS - sinceCancel);

    if (delayMs == 0L) {
      createRecognizerIfNeeded(engineOpts);
      doStartListening(intent);
    } else {
      pendingStartRunnable = new Runnable() {
        @Override
        public void run() {
          if (generation != startGeneration) {
            return;
          }
          createRecognizerIfNeeded(engineOpts);
          doStartListening(intent);
        }
      };
      mainHandler.postDelayed(pendingStartRunnable, delayMs);
    }
  }

  private void emitStartError(String message) {
    WritableMap error = Arguments.createMap();
    error.putString("message", message != null ? message : "Failed to start listening");
    error.putString("code", String.valueOf(SpeechRecognizer.ERROR_CLIENT));
    WritableMap event = Arguments.createMap();
    event.putMap("error", error);
    sendEvent("onSpeechError", event);
  }

  private void startSpeechWithPermissions(final String locale, final ReadableMap opts, final Callback callback) {
    this.locale = locale;

    mainHandler.post(new Runnable() {
      @Override
      public void run() {
        try {
          startListening(opts);
          callback.invoke(false);
        } catch (Exception e) {
          sessionActive = false;
          isRecognizing = false;
          callback.invoke(e.getMessage() != null ? e.getMessage() : "startListening failed");
        }
      }
    });
  }

  @Override
  public String getName() {
    return "RCTVoice";
  }

  @ReactMethod
  public void startSpeech(final String locale, final ReadableMap opts, final Callback callback) {
    boolean autoRequest = opts.hasKey("REQUEST_PERMISSIONS_AUTO") && opts.getBoolean("REQUEST_PERMISSIONS_AUTO");
    if (!isPermissionGranted()) {
      if (autoRequest && this.getCurrentActivity() instanceof PermissionAwareActivity) {
        String[] PERMISSIONS = {Manifest.permission.RECORD_AUDIO};
        ((PermissionAwareActivity) this.getCurrentActivity()).requestPermissions(PERMISSIONS, 1, new PermissionListener() {
          public boolean onRequestPermissionsResult(final int requestCode,
                                                    @NonNull final String[] permissions,
                                                    @NonNull final int[] grantResults) {
            boolean permissionsGranted = grantResults.length > 0;
            for (int i = 0; i < permissions.length; i++) {
              boolean granted = i < grantResults.length && grantResults[i] == PackageManager.PERMISSION_GRANTED;
              permissionsGranted = permissionsGranted && granted;
            }
            if (permissionsGranted) {
              startSpeechWithPermissions(locale, opts, callback);
            } else {
              callback.invoke("Insufficient permissions");
            }
            return permissionsGranted;
          }
        });
      } else {
        callback.invoke("Insufficient permissions");
      }
      return;
    }
    startSpeechWithPermissions(locale, opts, callback);
  }

  @ReactMethod
  public void stopSpeech(final Callback callback) {
    mainHandler.post(new Runnable() {
      @Override
      public void run() {
        try {
          if (sessionActive) {
            cancelPendingStart();
            if (speech != null) {
              speech.stopListening();
            }
          }
          isRecognizing = false;
          callback.invoke(false);
        } catch(Exception e) {
          callback.invoke(e.getMessage() != null ? e.getMessage() : "stopSpeech failed");
        }
      }
    });
  }

  @ReactMethod
  public void cancelSpeech(final Callback callback) {
    mainHandler.post(new Runnable() {
      @Override
      public void run() {
        try {
          startGeneration++;
          cancelPendingStart();
          if (speech != null) {
            speech.cancel();
          }
          lastCancelTime = SystemClock.uptimeMillis();
          sessionActive = false;
          isRecognizing = false;
          callback.invoke(false);
        } catch(Exception e) {
          callback.invoke(e.getMessage() != null ? e.getMessage() : "cancelSpeech failed");
        }
      }
    });
  }

  @ReactMethod
  public void destroySpeech(final Callback callback) {
    mainHandler.post(new Runnable() {
      @Override
      public void run() {
        try {
          startGeneration++;
          cancelPendingStart();
          sessionActive = false;
          isRecognizing = false;
          lastCancelTime = SystemClock.uptimeMillis();
          if (speech != null) {
            speech.destroy();
            speech = null;
          }
          callback.invoke(false);
        } catch(Exception e) {
          speech = null;
          callback.invoke(e.getMessage() != null ? e.getMessage() : "destroySpeech failed");
        }
      }
    });
  }

  @ReactMethod
  public void isSpeechAvailable(final Callback callback) {
    final VoiceModule self = this;
    mainHandler.post(new Runnable() {
      @Override
      public void run() {
        try {
          Boolean isSpeechAvailable = SpeechRecognizer.isRecognitionAvailable(self.reactContext);
          callback.invoke(isSpeechAvailable, false);
        } catch(Exception e) {
          callback.invoke(false, e.getMessage());
        }
      }
    });
  }

  @ReactMethod
  public void getSpeechRecognitionServices(Promise promise) {
    final List<ResolveInfo> services = this.reactContext.getPackageManager()
        .queryIntentServices(new Intent(RecognitionService.SERVICE_INTERFACE), 0);
    WritableArray serviceNames = Arguments.createArray();
    for (ResolveInfo service : services) {
      serviceNames.pushString(service.serviceInfo.packageName);
    }

    promise.resolve(serviceNames);
  }

  private boolean isPermissionGranted() {
    String permission = Manifest.permission.RECORD_AUDIO;
    int res = getReactApplicationContext().checkCallingOrSelfPermission(permission);
    return res == PackageManager.PERMISSION_GRANTED;
  }

  @ReactMethod
  public void isRecognizing(Callback callback) {
    callback.invoke(isRecognizing);
  }

  private void sendEvent(String eventName, @Nullable WritableMap params) {
    this.reactContext
      .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class)
      .emit(eventName, params);
  }

  @Override
  public void onBeginningOfSpeech() {
    WritableMap event = Arguments.createMap();
    event.putBoolean("error", false);
    sendEvent("onSpeechStart", event);
    Log.d("ASR", "onBeginningOfSpeech()");
  }

  @Override
  public void onBufferReceived(byte[] buffer) {
    WritableMap event = Arguments.createMap();
    event.putBoolean("error", false);
    sendEvent("onSpeechRecognized", event);
  }

  @Override
  public void onEndOfSpeech() {
    WritableMap event = Arguments.createMap();
    event.putBoolean("error", false);
    sendEvent("onSpeechEnd", event);
    Log.d("ASR", "onEndOfSpeech()");
    isRecognizing = false;
  }

  @Override
  public void onError(int errorCode) {
    boolean hadActiveSession = sessionActive;
    sessionActive = false;
    isRecognizing = false;

    if (!hadActiveSession && (errorCode == SpeechRecognizer.ERROR_CLIENT || errorCode == SpeechRecognizer.ERROR_NO_MATCH || errorCode == 11)) {
      Log.d("ASR", "Ignoring stale onError() code " + errorCode + " because session is not active");
      return;
    }
    if (errorCode == 11) {
      Log.d("ASR", "ERROR_SERVER_DISCONNECTED (11) caught, resetting recognizer instance");
      if (speech != null) {
        try { speech.destroy(); } catch (Exception e) {}
        speech = null;
      }
    }
    String errorMessage = String.format("%d/%s", errorCode, getErrorText(errorCode));
    WritableMap error = Arguments.createMap();
    error.putString("message", errorMessage);
    error.putString("code", String.valueOf(errorCode));
    WritableMap event = Arguments.createMap();
    event.putMap("error", error);
    sendEvent("onSpeechError", event);
    Log.d("ASR", "onError() - " + errorMessage);
  }

  @Override
  public void onEvent(int arg0, Bundle arg1) { }

  @Override
  public void onPartialResults(Bundle results) {
    WritableArray arr = Arguments.createArray();

    ArrayList<String> matches = results != null ? results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION) : null;
    if (matches != null) {
      for (String result : matches) {
        arr.pushString(result);
      }
    }

    WritableMap event = Arguments.createMap();
    event.putArray("value", arr);
    sendEvent("onSpeechPartialResults", event);
    Log.d("ASR", "onPartialResults()");
  }

  @Override
  public void onReadyForSpeech(Bundle arg0) {
    isRecognizing = true;
    WritableMap event = Arguments.createMap();
    event.putBoolean("error", false);
    sendEvent("onSpeechStart", event);
    Log.d("ASR", "onReadyForSpeech()");
  }

  @Override
  public void onResults(Bundle results) {
    sessionActive = false;
    isRecognizing = false;
    WritableArray arr = Arguments.createArray();

    ArrayList<String> matches = results != null ? results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION) : null;
    if (matches != null) {
      for (String result : matches) {
        arr.pushString(result);
      }
    }

    WritableMap event = Arguments.createMap();
    event.putArray("value", arr);
    sendEvent("onSpeechResults", event);
    Log.d("ASR", "onResults()");
  }

  @Override
  public void onRmsChanged(float rmsdB) {
    WritableMap event = Arguments.createMap();
    event.putDouble("value", (double) rmsdB);
    sendEvent("onSpeechVolumeChanged", event);
  }

  public static String getErrorText(int errorCode) {
    String message;
    switch (errorCode) {
      case SpeechRecognizer.ERROR_AUDIO:
        message = "Audio recording error";
        break;
      case SpeechRecognizer.ERROR_CLIENT:
        message = "Client side error";
        break;
      case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
        message = "Insufficient permissions";
        break;
      case SpeechRecognizer.ERROR_NETWORK:
        message = "Network error";
        break;
      case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
        message = "Network timeout";
        break;
      case SpeechRecognizer.ERROR_NO_MATCH:
        message = "No match";
        break;
      case SpeechRecognizer.ERROR_RECOGNIZER_BUSY:
        message = "RecognitionService busy";
        break;
      case SpeechRecognizer.ERROR_SERVER:
        message = "error from server";
        break;
      case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
        message = "No speech input";
        break;
      default:
        message = "Didn't understand, please try again.";
        break;
    }
    return message;
  }
}
