package com.testrn.notifications;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction()) ||
            "android.intent.action.QUICKBOOT_POWERON".equals(intent.getAction())) {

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

