package com.blindnav.app;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

/**
 * The in-app updater, the same rules as Basira's.
 *
 *  - The app reads a small manifest published with each release and compares its
 *    version code with the version code installed on the phone.
 *  - Nothing is offered unless the published version is newer.
 *  - Every download is checked against the SHA-256 in the manifest before it is
 *    used, and a half-written file is never left behind.
 *  - The last step is Android's own installer, which the user confirms, and which
 *    refuses an APK that is not signed with the same key as the installed copy.
 */
@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    private static final String USER_AGENT = "BlindNav-Updater/1.0 (Android)";
    private static final int CONNECT_TIMEOUT_MS = 15000;
    private static final int READ_TIMEOUT_MS = 30000;

    @PluginMethod
    public void getVersion(PluginCall call) {
        try {
            PackageInfo info = getContext().getPackageManager()
                    .getPackageInfo(getContext().getPackageName(), 0);
            JSObject result = new JSObject();
            result.put("versionCode", (int) info.getLongVersionCode());
            result.put("versionName", info.versionName == null ? "unknown" : info.versionName);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not read the installed version: " + error.getMessage());
        }
    }

    @PluginMethod
    public void check(final PluginCall call) {
        final String sourceUrl = call.getString("url");
        if (sourceUrl == null || sourceUrl.isEmpty()) {
            call.reject("No update address was given.");
            return;
        }

        new Thread(() -> {
            try {
                String text = fetchText(sourceUrl);
                JSONObject manifest = new JSONObject(text);

                int versionCode = manifest.optInt("versionCode", -1);
                if (versionCode <= 0) {
                    call.reject("The update file has no version number.");
                    return;
                }
                JSONObject apk = manifest.optJSONObject("apk");
                if (apk == null) {
                    call.reject("The update file has no download address.");
                    return;
                }
                String apkUrl = apk.optString("url", "");
                String sha256 = apk.optString("sha256", "");
                if (apkUrl.isEmpty() || sha256.isEmpty()) {
                    call.reject("The update file has no checksum, so nothing will be downloaded.");
                    return;
                }

                PackageInfo info = getContext().getPackageManager()
                        .getPackageInfo(getContext().getPackageName(), 0);
                int installedCode = (int) info.getLongVersionCode();

                String changelog = manifest.optString("changelog", "");
                if (changelog.isEmpty()) {
                    changelog = manifest.optString("notes", "");
                }

                JSObject result = new JSObject();
                result.put("available", versionCode > installedCode);
                result.put("versionCode", versionCode);
                result.put("versionName", manifest.optString("versionName", String.valueOf(versionCode)));
                result.put("changelog", changelog);
                result.put("apkUrl", apkUrl);
                result.put("sha256", sha256);
                result.put("size", apk.optLong("size", 0L));
                call.resolve(result);
            } catch (Exception error) {
                call.reject("Could not check for updates: " + describe(error));
            }
        }).start();
    }

    @PluginMethod
    public void download(final PluginCall call) {
        final String url = call.getString("url");
        final String expectedSha = call.getString("sha256");
        String fileName = call.getString("fileName");
        if (url == null || url.isEmpty() || expectedSha == null || expectedSha.isEmpty()) {
            call.reject("The update is missing its address or its checksum.");
            return;
        }
        if (fileName == null || fileName.isEmpty()) {
            fileName = "update.apk";
        }
        final String safeName = fileName.replaceAll("[^A-Za-z0-9._-]", "_");

        new Thread(() -> {
            File directory = new File(getContext().getCacheDir(), "updates");
            if (!directory.exists() && !directory.mkdirs()) {
                call.reject("There is no room to store the download.");
                return;
            }
            File target = new File(directory, safeName);
            File partial = new File(directory, safeName + ".part");
            if (partial.exists()) {
                partial.delete();
            }

            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(url).openConnection();
                connection.setRequestMethod("GET");
                connection.setConnectTimeout(CONNECT_TIMEOUT_MS);
                connection.setReadTimeout(READ_TIMEOUT_MS);
                connection.setInstanceFollowRedirects(true);
                connection.setRequestProperty("User-Agent", USER_AGENT);

                int code = connection.getResponseCode();
                if (code < 200 || code > 299) {
                    call.reject("The download server answered " + code + ".");
                    return;
                }

                long total = connection.getContentLengthLong();
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                long written = 0L;
                int lastBucket = -1;

                try (InputStream input = connection.getInputStream();
                     FileOutputStream output = new FileOutputStream(partial)) {
                    byte[] buffer = new byte[64 * 1024];
                    int read;
                    while ((read = input.read(buffer)) > 0) {
                        output.write(buffer, 0, read);
                        digest.update(buffer, 0, read);
                        written += read;
                        if (total > 0) {
                            int percent = (int) ((written * 100) / total);
                            int bucket = percent / 5;
                            if (bucket != lastBucket) {
                                lastBucket = bucket;
                                JSObject progress = new JSObject();
                                progress.put("percent", percent);
                                progress.put("bytesLeft", Math.max(0L, total - written));
                                notifyListeners("downloadProgress", progress);
                            }
                        }
                    }
                    output.flush();
                }

                String actual = toHex(digest.digest());
                if (!actual.equalsIgnoreCase(expectedSha)) {
                    partial.delete();
                    call.reject("The downloaded file did not match its checksum. Nothing was installed.");
                    return;
                }

                if (target.exists()) {
                    target.delete();
                }
                if (!partial.renameTo(target)) {
                    call.reject("The download could not be saved.");
                    return;
                }

                JSObject result = new JSObject();
                result.put("path", target.getAbsolutePath());
                result.put("bytes", written);
                call.resolve(result);
            } catch (Exception error) {
                partial.delete();
                call.reject("The download failed: " + describe(error));
            } finally {
                if (connection != null) {
                    connection.disconnect();
                }
            }
        }).start();
    }

    @PluginMethod
    public void install(PluginCall call) {
        String path = call.getString("path");
        if (path == null || path.isEmpty()) {
            call.reject("There is no downloaded file to install.");
            return;
        }
        File apk = new File(path);
        if (!apk.exists()) {
            call.reject("The downloaded file is gone. Download it again.");
            return;
        }
        try {
            Uri uri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    apk);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            call.reject("Android would not open the installer: " + describe(error));
        }
    }

    private String fetchText(String address) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(address).openConnection();
        try {
            connection.setRequestMethod("GET");
            connection.setConnectTimeout(CONNECT_TIMEOUT_MS);
            connection.setReadTimeout(READ_TIMEOUT_MS);
            connection.setInstanceFollowRedirects(true);
            connection.setRequestProperty("User-Agent", USER_AGENT);
            connection.setRequestProperty("Accept", "application/json");
            int code = connection.getResponseCode();
            if (code < 200 || code > 299) {
                throw new IllegalStateException("the update server answered " + code);
            }
            try (InputStream input = connection.getInputStream()) {
                java.io.ByteArrayOutputStream buffer = new java.io.ByteArrayOutputStream();
                byte[] chunk = new byte[8192];
                int read;
                while ((read = input.read(chunk)) > 0) {
                    buffer.write(chunk, 0, read);
                }
                return buffer.toString("UTF-8");
            }
        } finally {
            connection.disconnect();
        }
    }

    private static String toHex(byte[] bytes) {
        StringBuilder builder = new StringBuilder(bytes.length * 2);
        for (byte value : bytes) {
            builder.append(String.format("%02x", value));
        }
        return builder.toString();
    }

    private static String describe(Exception error) {
        String message = error.getMessage();
        return message == null || message.isEmpty() ? error.getClass().getSimpleName() : message;
    }
}
