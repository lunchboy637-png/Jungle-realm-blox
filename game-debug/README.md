# Game Debug Folder — Luminous Games (Emerald Resonance)

**App Name:** Luminous Games  
**Developer:** Luminous Boy 95  
**Package ID:** `com.luminousboy95.luminousgames`  
**Minimum Android:** Android 8.0 Oreo (`minSdk = 26`)

## What Is Inside This Folder
- **`LuminousGames-Playable.html`** — Complete standalone playable game (single HTML file with CSS, JS, icon, and splash embedded — tap to open directly in Chrome offline for quick testing). *Note: this is an HTML game file, not a compiled `.apk`.*
- **`icon.png`** — High-res **Luminous Games** app icon foreground (432×432 PNG).
- **`icon-launcher.png`** / **`icon-round.png`** — Square & round launcher icons (192×192 PNG).
- **`splash.jpg`** — Full **Luminous Games** splash screen artwork.
- **`web/`** — Ready-to-run web build (`index.html`, JS/CSS bundle, splash screen, and launcher icon). Dead reference screenshots are excluded.
- **`android/`** — Complete debugged Android Studio project with the latest game already synced into `android/app/src/main/assets/www/`, Android 8.0+ cutout compatibility (`values-v28/themes.xml`), adaptive launcher icons, splash screen, fullscreen immersive mode, double-back exit guard, local save (`localStorage`), Logcat/console forwarding, `chrome://inspect` debug support, and low-RAM WebGL recovery.
- **`source/`** — Full readable source code snapshot of the game (`src/game/*`, `src/components/*`, `src/App.tsx`, `server.ts`, configs) for debugging or editing.
- **`ci/build-android-apk.yml`** — GitHub Actions workflow that builds and verifies `LuminousGames-debug.apk`.

## Storage Size
This folder only contains real game files, assets, source code, and the Android Studio project — no fake/junk filler bytes were added to artificially pad it to 50 MB.

## Quick Debug & Build Steps
1. **Debug the Web Build locally:**
   ```bash
   npx serve game-debug/web
   ```
2. **Build & Test the Android APK:**
   - Open `game-debug/android` (or the root `android/`) folder in **Android Studio**, run **Gradle Sync**, and select **Build > Build Bundle(s) / APK(s) > Build APK(s)**.
   - Or run the **Build Android APK** workflow on GitHub to download `LuminousGames-debug.apk`.
   - Note: This cloud workspace does not have Java/JDK, Gradle, or the Android SDK, so a compiled `.apk` binary is not pre-built inside this folder.
3. **Inspect on a Connected Android Phone:**
   ```bash
   adb install -r LuminousGames-debug.apk
   adb logcat -s LuminousGames
   ```
   Open `chrome://inspect/#devices` in desktop Chrome for live WebGL/console/`localStorage` debugging (enabled automatically on debug builds only).
