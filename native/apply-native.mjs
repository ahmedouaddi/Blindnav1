#!/usr/bin/env node
/**
 * Puts the native pieces into the Capacitor Android project.
 *
 * The Android project itself is generated at build time (it is a copy of
 * Capacitor's template, not something anyone edits by hand here). Everything
 * this app adds to it lives under native/, in version control, and this script
 * applies it: the two plugins, the entry point that registers them, the
 * permissions the app asks for, the file provider the updater installs through,
 * and the version numbers and signing key from the release.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const android = path.join(root, 'android');
if (!fs.existsSync(android)) {
  console.error('No android/ project. Run "npx cap add android" first.');
  process.exit(1);
}

const version = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));
const appId = JSON.parse(fs.readFileSync(path.join(root, 'capacitor.config.json'), 'utf8')).appId;
const appIdPath = appId.split('.').join('/');

function copy(from, to) {
  const target = path.join(android, to);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(root, 'native', from), target);
  console.log('copied', to);
}

const nativeJava = `app/src/main/java/${appIdPath}`;
copy('android/app/src/main/java/com/blindnav/app/MainActivity.java', `${nativeJava}/MainActivity.java`);
copy('android/app/src/main/java/com/blindnav/app/AppUpdaterPlugin.java', `${nativeJava}/AppUpdaterPlugin.java`);
copy('android/app/src/main/java/com/blindnav/app/MapsLauncherPlugin.java', `${nativeJava}/MapsLauncherPlugin.java`);

// The provider path the updater writes into. Capacitor's template already ships
// a file_paths.xml for the camera; add to it rather than replacing it.
const filePaths = path.join(android, 'app/src/main/res/xml/file_paths.xml');
const updatesPath = '<cache-path name="updates" path="updates/" />';
if (fs.existsSync(filePaths)) {
  let xml = fs.readFileSync(filePaths, 'utf8');
  if (!xml.includes('name="updates"')) {
    xml = xml.replace('</paths>', `    ${updatesPath}\n</paths>`);
    fs.writeFileSync(filePaths, xml);
    console.log('added the updates cache path');
  }
} else {
  fs.mkdirSync(path.dirname(filePaths), { recursive: true });
  fs.writeFileSync(
    filePaths,
    `<?xml version="1.0" encoding="utf-8"?>\n<paths xmlns:android="http://schemas.android.com/apk/res/android">\n    ${updatesPath}\n</paths>\n`
  );
  console.log('wrote file_paths.xml');
}

// Permissions the app asks for, and the reason each one is there.
const manifestPath = path.join(android, 'app/src/main/AndroidManifest.xml');
let manifest = fs.readFileSync(manifestPath, 'utf8');
const permissions = [
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.RECORD_AUDIO',
  'android.permission.MODIFY_AUDIO_SETTINGS',
  'android.permission.VIBRATE',
  'android.permission.INTERNET',
  'android.permission.REQUEST_INSTALL_PACKAGES',
];
const missing = permissions.filter((name) => !manifest.includes(`android:name="${name}"`));
if (missing.length > 0) {
  const block = missing.map((name) => `    <uses-permission android:name="${name}" />`).join('\n');
  manifest = manifest.replace('<application', `${block}\n\n    <application`);
  fs.writeFileSync(manifestPath, manifest);
  console.log('added permissions:', missing.join(', '));
}

// The updater hands the APK to Android's installer through a FileProvider.
// Capacitor's template declares one; make sure it is there, with the authority
// the plugin asks for.
// The keyboard must resize the window, not float the tab bar over it.
if (!manifest.includes('windowSoftInputMode')) {
  manifest = manifest.replace(
    'android:name=".MainActivity"',
    'android:name=".MainActivity"\n            android:windowSoftInputMode="adjustResize"'
  );
  fs.writeFileSync(manifestPath, manifest);
  console.log('keyboard resizes the window');
}

if (!manifest.includes('androidx.core.content.FileProvider')) {
  const provider = [
    '        <provider',
    '            android:name="androidx.core.content.FileProvider"',
    '            android:authorities="${applicationId}.fileprovider"',
    '            android:exported="false"',
    '            android:grantUriPermissions="true">',
    '            <meta-data',
    '                android:name="android.support.FILE_PROVIDER_PATHS"',
    '                android:resource="@xml/file_paths" />',
    '        </provider>',
  ].join('\n');
  manifest = manifest.replace('</application>', `${provider}\n    </application>`);
  fs.writeFileSync(manifestPath, manifest);
  console.log('added the FileProvider');
}

// --- the app's own look: icon, splash, name, system bar colours ------------

const resDir = path.join(android, 'app/src/main/res');
const iconSource = path.join(root, 'public/pwa-512x512.png');

// One icon for every density. Android scales it, and the launcher does the
// masking, so there is no adaptive-icon XML to fight with.
for (const density of ['mipmap-mdpi', 'mipmap-hdpi', 'mipmap-xhdpi', 'mipmap-xxhdpi', 'mipmap-xxxhdpi']) {
  const dir = path.join(resDir, density);
  fs.mkdirSync(dir, { recursive: true });
  for (const name of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
    fs.copyFileSync(iconSource, path.join(dir, name));
  }
}
const adaptive = path.join(resDir, 'mipmap-anydpi-v26');
if (fs.existsSync(adaptive)) {
  fs.rmSync(adaptive, { recursive: true, force: true });
}

// The splash is a layer list, not a picture: the app's own background colour
// with the icon in the middle. It needs no image tool and it cannot be the
// wrong colour.
for (const entry of fs.readdirSync(resDir)) {
  if (entry.startsWith('drawable')) {
    const splashPng = path.join(resDir, entry, 'splash.png');
    if (fs.existsSync(splashPng)) fs.rmSync(splashPng);
  }
}
const drawableDir = path.join(resDir, 'drawable');
fs.mkdirSync(drawableDir, { recursive: true });
fs.writeFileSync(
  path.join(drawableDir, 'splash.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item>
        <shape android:shape="rectangle">
            <solid android:color="#090C10" />
        </shape>
    </item>
    <item android:gravity="center">
        <bitmap android:src="@mipmap/ic_launcher" android:gravity="center" />
    </item>
</layer-list>
`
);
console.log('icon and splash applied');

// The name the launcher shows, and the colours of the status and navigation
// bars, which the WebView cannot set.
const stringsPath = path.join(resDir, 'values/strings.xml');
if (fs.existsSync(stringsPath)) {
  let strings = fs.readFileSync(stringsPath, 'utf8');
  strings = strings.replace(/<string name="app_name">[^<]*<\/string>/, '<string name="app_name">Blind Nav</string>');
  strings = strings.replace(/<string name="title_activity_main">[^<]*<\/string>/, '<string name="title_activity_main">Blind Nav</string>');
  fs.writeFileSync(stringsPath, strings);
  console.log('app name set');
}

const stylesPath = path.join(resDir, 'values/styles.xml');
if (fs.existsSync(stylesPath)) {
  let styles = fs.readFileSync(stylesPath, 'utf8');
  const extra = [
    '        <item name="android:windowDrawsSystemBarBackgrounds">true</item>',
    '        <item name="android:statusBarColor">@android:color/transparent</item>',
    '        <item name="android:navigationBarColor">@android:color/transparent</item>',
    '        <item name="android:windowLightStatusBar">false</item>',
    '        <item name="android:windowLightNavigationBar">false</item>',
    '        <item name="android:enforceStatusBarContrast">false</item>',
    '        <item name="android:enforceNavigationBarContrast">false</item>',
  ].join('\n');
  if (!styles.includes('android:navigationBarColor')) {
    // Into AppTheme.NoActionBar, which is the theme the activity runs under.
    styles = styles.replace(
      /(<style name="AppTheme\.NoActionBar"[^>]*>)/,
      `$1\n${extra}`
    );
    fs.writeFileSync(stylesPath, styles);
    console.log('system bar colours set');
  }
}

// Version numbers come from version.json, so the manifest the app reads and the
// APK it installs cannot disagree.
const gradlePath = path.join(android, 'app/build.gradle');
let gradle = fs.readFileSync(gradlePath, 'utf8');
gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${version.versionCode}`);
gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${version.versionName}"`);

// Signing, when the key is present in the environment. Without it the release
// build still works; it is simply unsigned, and Android will not install an
// unsigned APK, which is a loud failure rather than a quiet one.
const keyStore = process.env.KEYSTORE_FILE;
const keyStorePassword = process.env.KEYSTORE_PASSWORD;
const keyAlias = process.env.KEY_ALIAS;
const keyPassword = process.env.KEY_PASSWORD;

if (keyStore && keyStorePassword && keyAlias && keyPassword) {
  if (!gradle.includes('signingConfigs')) {
    const block = [
      '    signingConfigs {',
      '        release {',
      `            storeFile file("${keyStore.replace(/\\/g, '/')}")`,
      `            storePassword System.getenv("KEYSTORE_PASSWORD")`,
      `            keyAlias System.getenv("KEY_ALIAS")`,
      `            keyPassword System.getenv("KEY_PASSWORD")`,
      '        }',
      '    }',
      '',
    ].join('\n');
    gradle = gradle.replace('    buildTypes {', `${block}    buildTypes {`);
  }
  gradle = gradle.replace(
    /buildTypes\s*\{\s*release\s*\{/,
    (match) => `${match}\n            signingConfig signingConfigs.release`
  );
  console.log('configured release signing');
} else {
  console.log('no signing key in the environment: the release build will be unsigned');
}

fs.writeFileSync(gradlePath, gradle);
console.log(`version ${version.versionName} (${version.versionCode})`);
