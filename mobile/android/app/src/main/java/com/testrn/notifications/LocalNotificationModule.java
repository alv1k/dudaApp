package com.testrn.notifications;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.ReadableMap;
import java.util.TimeZone;

public class LocalNotificationModule extends ReactContextBaseJavaModule {
    private final ReactApplicationContext reactContext;

    public LocalNotificationModule(ReactApplicationContext reactContext) {
        super(reactContext);
        this.reactContext = reactContext;
    }

    @Override
    public String getName() {
        return "LocalNotificationModule";
    }

    /**
     * Возвращает системный часовой пояс устройства (название и смещение в часах)
     */
    @ReactMethod
    public void getSystemTimeZone(Promise promise) {
        try {
            TimeZone tz = TimeZone.getDefault();
            int rawOffset = tz.getRawOffset() / (1000 * 60 * 60);
            String displayName = tz.getDisplayName(false, TimeZone.SHORT);
            String id = tz.getID();
            String offsetStr = (rawOffset >= 0 ? "+" : "") + rawOffset;

            com.facebook.react.bridge.WritableMap map = com.facebook.react.bridge.Arguments.createMap();
            map.putString("id", id);
            map.putString("name", displayName);
            map.putString("offset", offsetStr);
            map.putString("fullDisplay", id + " (UTC" + offsetStr + ")");
            promise.resolve(map);
        } catch (Exception e) {
            promise.reject("TIMEZONE_ERROR", e.getMessage(), e);
        }
    }

    /**
     * Безопасное сворачивание приложения в фон без принудительного убийства процесса
     */
    @ReactMethod
    public void moveTaskToBack(Promise promise) {
        try {
            Activity activity = getCurrentActivity();
            if (activity != null) {
                activity.moveTaskToBack(true);
                promise.resolve(true);
            } else {
                promise.resolve(false);
            }
        } catch (Exception e) {
            promise.reject("MOVE_TO_BACK_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void setupNotifications(ReadableMap settings, Promise promise) {
        try {
            boolean tasksEnabled = settings.hasKey("tasksEnabled") && settings.getBoolean("tasksEnabled");
            String tasksTime = settings.hasKey("tasksTime") ? settings.getString("tasksTime") : "09:00";
            boolean pantryEnabled = settings.hasKey("pantryEnabled") && settings.getBoolean("pantryEnabled");
            String pantryFrequency = settings.hasKey("pantryFrequency") ? settings.getString("pantryFrequency") : "weekly";

            // Сохраняем в SharedPreferences для корректного перепланирования после перезагрузки
            SharedPreferences prefs = reactContext.getSharedPreferences(AlarmReceiver.PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit()
                    .putBoolean("tasksEnabled", tasksEnabled)
                    .putString("tasksTime", tasksTime)
                    .putBoolean("pantryEnabled", pantryEnabled)
                    .putString("pantryFrequency", pantryFrequency)
                    .apply();

            AlarmReceiver.createNotificationChannel(reactContext);

            if (tasksEnabled) {
                AlarmReceiver.scheduleTasksAlarm(reactContext, tasksTime);
            } else {
                AlarmReceiver.cancelTasksAlarm(reactContext);
            }

            if (pantryEnabled) {
                AlarmReceiver.schedulePantryAlarm(reactContext, pantryFrequency);
            } else {
                AlarmReceiver.cancelPantryAlarm(reactContext);
            }

            promise.resolve(true);
        } catch (Exception e) {
            promise.reject("NOTIFICATION_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void testNotification(String title, String message, Promise promise) {
        try {
            AlarmReceiver.createNotificationChannel(reactContext);
            android.app.NotificationManager manager = (android.app.NotificationManager) reactContext.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                android.content.Intent tapIntent = new android.content.Intent(reactContext, com.testrn.MainActivity.class);
                tapIntent.setFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK | android.content.Intent.FLAG_ACTIVITY_CLEAR_TOP);
                android.app.PendingIntent pendingIntent = android.app.PendingIntent.getActivity(
                        reactContext,
                        9999,
                        tapIntent,
                        android.app.PendingIntent.FLAG_UPDATE_CURRENT | (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.M ? android.app.PendingIntent.FLAG_IMMUTABLE : 0)
                );

                androidx.core.app.NotificationCompat.Builder builder = new androidx.core.app.NotificationCompat.Builder(reactContext, AlarmReceiver.CHANNEL_ID)
                        .setSmallIcon(com.testrn.R.mipmap.ic_launcher)
                        .setContentTitle(title != null ? title : "Тестовое уведомление Duda")
                        .setContentText(message != null ? message : "Уведомления успешно работают!")
                        .setAutoCancel(true)
                        .setPriority(androidx.core.app.NotificationCompat.PRIORITY_HIGH)
                        .setDefaults(androidx.core.app.NotificationCompat.DEFAULT_ALL)
                        .setContentIntent(pendingIntent);

                manager.notify(9999, builder.build());
            }
            promise.resolve(true);
        } catch (Exception e) {
            promise.reject("TEST_NOTIF_ERROR", e.getMessage(), e);
        }
    }
}
