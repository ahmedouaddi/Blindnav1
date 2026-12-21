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
