# Blind Nav

An Android app for getting to a place you cannot see, made to be used with a screen reader
and without one. It is a front door, not a map: it remembers the places you go, tells you
which way to face and how far it is, makes a sound that moves to the side the place is on,
and then hands the walk to Google Maps for the turn-by-turn.

There is no map provider inside the app and no API key. Google Maps does the map, because
its data is better than the free alternatives where this is used, and it does the
turn-by-turn because that is the part it is best at. The app keeps the part that needs no
key: your position from the phone's own GPS, the bearing to the place you chose, the
distance, the clock-face direction, the sound beacon, and the arrival cue.

## Installing

Open the releases page:

https://github.com/ahmedouaddi/Blindnav1/releases

Take the newest release and the file named `BlindNav-<version>.apk`. Android will ask you to
allow installing from this source the first time.

Once it is installed the app updates itself: open Blind Nav, go to **Places**, then **App &
Updates**, and press **Check for Updates**. It downloads only when there is something newer,
checks the download against its published SHA-256, and then Android asks you to confirm the
install. Android will refuse an update that is not signed with the same key as the copy you
already have, which is what stops anyone else's build replacing it.

## What it does

- **Saved places.** Save where you are now as Home, Work, the clinic, the mosque. Those are
  the places the app can point you at, because pointing needs coordinates and nothing else.
- **The compass.** A large compass dial, the distance in meters, the direction in words
  ("3 o'clock, to your right"), and the cardinal bearing. Tap the dial to hear it.
- **The sound beacon.** A repeating tone that pans to the left or right ear depending on
  which side the destination is on, so you can walk toward it without looking at anything.
- **Hand off to Google Maps.** One button opens Google Maps already navigating, on foot, to
  the place you chose. If Google Maps is not installed, the same destination opens as a web
  page instead.
- **Search and Explore.** A search box and eight categories (pharmacy, transit, cafe, and so
  on). Without a map key the app cannot look places up itself, so it opens Google Maps with
  that search instead, and says so out loud.
- **Bring a place back.** Paste a Google Maps link and the app keeps that place as a
  destination for the compass and the saved places.

## Building it

The web app is React and Vite; the Android app is that same web app inside a Capacitor
shell. The Android project is generated during the build and the native pieces are applied
from `native/`, so nothing in `android/` is edited by hand or committed.

```bash
npm install --legacy-peer-deps
npm run build          # the web app
npx cap add android    # only the first time
node native/apply-native.mjs
npx cap sync android
cd android && ./gradlew assembleRelease
```

GitHub Actions does all of this on every push to `main`, and publishes a release when a tag
like `v1.0.0` is pushed. The workflow is `.github/workflows/build-android.yml`.

### The map key, and the two builds

The published build has **no** Google Maps key. Nothing in this repository contains one, and
the app is built so that it works without one: it hands the map to Google Maps by intent.

A build **with** a key is possible for testing. It lights up the in-app Google map, the place
search and the walking directions, which the keyless build cannot do. To make one, set
`VITE_GOOGLE_MAPS_API_KEY` at build time (the workflow takes it from the
`GOOGLE_MAPS_DEMO_KEY` secret, and only for a manual test run). Two things to know about
that build:

- a key compiled into an APK can be taken out of it, so a test build is for your own phone,
  not for publishing, and the workflow deliberately does **not** upload one as a build
  artifact: in a public repository an artifact can be downloaded by anyone who can read the
  repository, so a key-bearing build is handed over directly instead;
- a demo key is limited to about a hundred requests a day per API, shared with anything else
  that uses the same key, and it runs out.

The provider seam is `src/services/mapsHandoff.ts`. `hasGoogleMapsKey()` decides which build
this is, and every place that used to talk to a map provider goes through that file. Nothing
else in the app knows the difference.

### Signing

The signing key is **not** in this repository and must not be added to it. Anyone holding it
can sign an APK that Android will accept as an update to Blind Nav, and this repository has
to be public for the updater to work.

It lives in the repository's Actions secrets, and the build decodes it into a temporary file:

| Secret | What it is |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | the `.jks` keystore, base64 encoded |
| `ANDROID_KEYSTORE_PASSWORD` | the keystore password |
| `ANDROID_KEY_ALIAS` | the key alias |
| `ANDROID_KEY_PASSWORD` | the key password |

Without those secrets the build still succeeds, but the APK is unsigned and Android will
not install it. Do not generate a new keystore to fix a signing problem: a new key cannot
update an app that was installed with the old one, and everyone would have to uninstall
first.

### How the updater works

`version.json` holds the version code, the version name and the changelog. The build stamps
that version into the APK, computes the SHA-256 of the APK it just built, and writes
`update.json`:

```json
{
  "versionCode": 1,
  "versionName": "1.0.0",
  "changelog": "…",
  "apk": { "url": "…", "sha256": "…", "size": 0 },
  "patches": []
}
```

The APK and `update.json` are both assets of the release, so the address the app reads never
changes:

```
https://github.com/ahmedouaddi/Blindnav1/releases/latest/download/update.json
```

The app compares the manifest's `versionCode` with the version code of the copy installed on
the phone (`native/android/.../AppUpdaterPlugin.java`). Only a higher number is offered. The
download is checked against `sha256` before Android is asked to install it, and Android then
checks the signature. `patches` is in the format for delta updates the way Basira does them;
this app always downloads the whole APK, so the list is empty.

## What is not here

- No account, no sign-in, no analytics, no server of our own.
- No background location: the app asks for a position when it needs one.
- No offline map. Google Maps needs a connection; the compass and the beacon do not.
