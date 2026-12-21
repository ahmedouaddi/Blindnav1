package com.blindnav.app;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

/**
 * The Android entry point.
 *
 * Two plugins are registered before the bridge starts: one updates the app, one
 * hands a destination to Google Maps. Everything else is the web app.
 */
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppUpdaterPlugin.class);
        registerPlugin(MapsLauncherPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
