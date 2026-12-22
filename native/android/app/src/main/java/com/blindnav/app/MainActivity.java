package com.blindnav.app;

import android.os.Bundle;

import androidx.core.view.WindowCompat;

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

        // Draw behind the status bar and the navigation bar, so the app's own
        // background reaches every edge instead of leaving a strip of system
        // colour under the tab bar. The web layer insets its own contents with
        // the safe-area values.
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
    }
}
