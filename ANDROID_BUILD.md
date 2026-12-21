# Building & Downloading the Blind Nav Android APK

This repository includes an automated GitHub Actions workflow (`.github/workflows/build-android.yml`) that builds an installable Android `.apk` for **Blind Nav** with GPS, microphone, vibration, and the Blind Nav launcher icon configured.

## 1. Add your required GitHub Secret
In your GitHub repository, go to **Settings → Secrets and variables → Actions → New repository secret**:

- **`VITE_GOOGLE_MAPS_API_KEY`** *(required for Google Maps)*: Your Google Maps Platform API key.
- **`VITE_API_BASE_URL`** *(optional, enables the AI "Where Am I?" Orientation Assistant inside the APK)*: Your published Blind Nav HTTPS URL (no trailing slash).

## 2. Build & Download the APK
1. Push your code to `main` (or open the **Actions** tab → **Build Android APK** → **Run workflow**).
2. Wait ~3–4 minutes for the green checkmark.
3. Click the completed run and download **`BlindNav-Android-APK`** under **Artifacts**.
4. Unzip it on your Android phone and tap `BlindNav-v1.2.<n>.apk` to install.

To create a permanent download link under **Releases**, push a version tag such as `v1.2.0`.

## Web / Instant In-App Updates
When installed from your published HTTPS link in Chrome or Safari as a home-screen web app, Blind Nav also supports instant in-app updates via **Places → App & Updates → Check for Updates** without downloading a new APK.
