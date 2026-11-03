package com.testrn.notifications;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent != null ? intent.getAction() : null;
        if (Intent.ACTION_BOOT_COMPLETED.equals(action) ||
            "android.intent.action.QUICKBOOT_POWERON".equals(action) ||
            Intent.ACTION_TIMEZONE_CHANGED.equals(action) ||
            Intent.ACTION_TIME_CHANGED.equals(action)) {

            SharedPreferences prefs = context.getSharedPreferences(AlarmReceiver.PREFS_NAME, Context.MODE_PRIVATE);
            boolean tasksEnabled = prefs.getBoolean("tasksEnabled", true);
            String tasksTime = prefs.getString("tasksTime", "09:00");
            boolean pantryEnabled = prefs.getBoolean("pantryEnabled", true);
            String pantryFrequency = prefs.getString("pantryFrequency", "weekly");

            AlarmReceiver.createNotificationChannel(context);

            if (tasksEnabled) {
                AlarmReceiver.scheduleTasksAlarm(context, tasksTime);
            }
            if (pantryEnabled) {
                AlarmReceiver.schedulePantryAlarm(context, pantryFrequency);
            }
        }
    }
}
