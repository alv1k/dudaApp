package com.testrn.widget;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;

import com.reactnativeandroidwidget.RNWidgetProvider;
import com.testrn.MainActivity;

public class QuickCaptureWidget extends RNWidgetProvider {
    private static final String QUICK_VOICE_CLICK = "QUICK_VOICE";
    private static final int QUICK_VOICE_REQUEST_CODE = 4102;

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        String clickAction = intent.getStringExtra("clickAction");
        if (action != null
                && action.equals(context.getPackageName() + ".WIDGET_CLICK")
                && QUICK_VOICE_CLICK.equals(clickAction)) {
            openQuickVoice(context);
            return;
        }
        super.onReceive(context, intent);
    }

    private void openQuickVoice(Context context) {
        Intent launchIntent = new Intent(Intent.ACTION_VIEW, Uri.parse("duda://quick-voice"), context, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }

        try {
            PendingIntent pendingIntent = PendingIntent.getActivity(context, QUICK_VOICE_REQUEST_CODE, launchIntent, flags);
            pendingIntent.send();
        } catch (Exception e) {
            try {
                context.startActivity(launchIntent);
            } catch (Exception fallbackError) {
                e.printStackTrace();
            }
        }
    }
}
