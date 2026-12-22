# Luminous Games — Android Studio Build Instructions

**App Name:** Luminous Games  
**Developer:** Luminous Boy 95  
**Package ID:** `com.luminousboy95.luminousgames`  
**Minimum Android:** Android 8.0 Oreo (`minSdk = 26`)  
**Target Android:** Android 14 (`targetSdk = 34`)

## Important Note About Compilation
This AI Studio cloud workspace does **not** include Java/JDK, Gradle, or the Android SDK, so a compiled `.apk` binary could **not** be built or tested inside this sandbox. The complete, ready-to-compile Android Studio project and bundled game build (`app/src/main/assets/www/`) are already set up inside `/android/`.

## Option 1: Build with Android Studio (Recommended)
1. Download or push this repository to your computer.
2. Open **Android Studio** (Hedgehog / Iguana / Jellyfish / Ladybug or newer).
3. Choose **File > Open...** and select the **`android`** folder.
4. Wait for **Gradle Sync** to download AndroidX dependencies (`core-splashscreen`, `webkit`, `appcompat`).
5. Confirm a connected Android 8.0+ device or emulator, or build directly:
   - **Test APK:** Click **Build > Build Bundle(s) / APK(s) > Build APK(s)**.
   - Output file: `android/app/build/outputs/apk/debug/app-debug.apk`.
   - **Signed Release APK:** Click **Build > Generate Signed Bundle / APK...**, choose **APK**, create/select your keystore, pick `release`, and build.
6. Copy the `.apk` to your Android phone and open it (allow "Install unknown apps" when prompted).

## Option 2: Automated Cloud APK Build (No Local SDK Needed)
1. Push this repository to **GitHub**.
2. Open the **Actions** tab and run the **Build Android APK** workflow.
3. When it finishes, download the **`LuminousGames-Android-APK`** artifact (`LuminousGames-debug.apk`) and install it on your Android phone.

## Updating the Game Inside Android
Whenever you update the web game, run:
```bash
npm run android:sync
```
Then rebuild the APK in Android Studio or GitHub Actions.

## Notes on APK Size & Offline Play
- **Natural Size:** Because the 3D world, textures, shaders, and audio are generated procedurally in code, the real bundled web assets + Android launcher icons are ~5 MB (producing a real APK around **~6–9 MB** after AndroidX packaging). No fake filler bytes were added to artificially pad the size to 10–30 MB. If you want a larger APK with genuine content, place high-resolution offline audio tracks, skyboxes, or 3D models inside `public/assets/`.
- **Offline Gameplay:** Exploring the islands, Grand Canopy Falls, deep-water diving, coral reefs, wildlife, Outpost Shop, and local save progress (`localStorage`) work **100% offline** inside the APK.
- **Guide Chat:** The optional **Aria** chat drawer calls `/api/chat`, which requires a hosted server URL if you want live chat enabled inside the standalone APK.

## Included Android Features
- Fullscreen sticky immersive mode (supports notched/cutout screens)
- Landscape orientation with hardware-accelerated WebGL2
- Native splash screen + custom **Luminous Games** launcher icons (`mdpi`–`xxxhdpi` + adaptive)
- Subtle in-game credit: **Created by Luminous Boy 95**
- Double-back confirmation guard (closes open menus first, then requires pressing Back twice within 2 seconds to exit)
- Persistent local save data via WebView `domStorageEnabled`
- Low-RAM WebGL renderer recovery (`onRenderProcessGone`) and memory cache trimming

## Debugging & Testing the Installed Debug APK
1. Install the compiled APK over USB (replace existing test install safely):
   ```bash
   adb install -r LuminousGames-debug.apk
   ```
2. Watch game console logs and WebView errors live:
   ```bash
   adb logcat -s LuminousGames
   ```
3. Inspect the running game's WebGL canvas, `localStorage`, and network requests:
   - Open `chrome://inspect/#devices` in desktop Chrome while the phone is connected with USB debugging enabled.
   - Click **inspect** under **Luminous Games** (`https://appassets.androidplatform.net/index.html`).
   - Remote inspection is automatically enabled for **debug** builds only and disabled in **release** builds.
4. Note on Gradle wrapper: this repo intentionally omits `gradlew`/`gradle-wrapper.jar` binary files. Open `android/` directly in Android Studio (which generates/runs Gradle automatically) or run `gradle assembleDebug` when using a local Gradle 8.7 installation (as the GitHub Actions workflow does).
