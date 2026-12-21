package com.blindnav.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Opens a maps: or google.navigation: link with the app that can handle it.
 *
 * The Google Maps navigation intent is the only way to get turn-by-turn without
 * an API key, and it only works if the intent actually reaches Google Maps. If
 * there is no app for it, the same destination is opened as an ordinary Google
 * Maps web address instead, so the button never does nothing.
 */
@CapacitorPlugin(name = "MapsLauncher")
public class MapsLauncherPlugin extends Plugin {

    @PluginMethod
    public void open(PluginCall call) {
        String url = call.getString("url");
        String fallbackUrl = call.getString("fallbackUrl");
        if (url == null || url.isEmpty()) {
            call.reject("No address to open.");
            return;
        }

        boolean opened = tryOpen(url);
        if (!opened && fallbackUrl != null && !fallbackUrl.isEmpty()) {
            opened = tryOpen(fallbackUrl);
        }

        if (!opened) {
            call.reject("No app on this phone can open that address.");
            return;
        }
        JSObject result = new JSObject();
        result.put("opened", true);
        call.resolve(result);
    }

    private boolean tryOpen(String address) {
        try {
            Intent intent;
            if (address.startsWith("http://") || address.startsWith("https://")) {
                intent = new Intent(Intent.ACTION_VIEW, Uri.parse(address));
            } else {
                intent = Intent.parseUri(address, Intent.URI_INTENT_SCHEME);
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            return true;
        } catch (ActivityNotFoundException notFound) {
            return false;
        } catch (Exception other) {
            return false;
        }
    }
}
