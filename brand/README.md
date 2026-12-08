# Sparky Fitness brand mark

Source of truth for the app icon / logo: a heartbeat line peaking into a four-point spark.

- `sparky-mark.svg` — light-context color (`#F2375A`), transparent background. Used wherever the mark sits on a themed/unknown background (in-app logo, docs nav logo light variant).
- `sparky-mark-dark.svg` — dark-context color (`#FF6B82`), for dark backgrounds (docs nav logo dark variant, iOS dark-appearance icon gradient).
- `generate-icons.py` — regenerates every app icon / favicon / logo file in the repo from the two SVGs above. Requires `rsvg-convert` and ImageMagick's `magick` on `PATH`. Run from anywhere:

  ```bash
  python3 brand/generate-icons.py
  ```

## What it touches

- `SparkyFitnessMobile/assets/icons/appicon.icon/` — iOS Icon Composer bundle. `icon.json`'s gradient colors for all three appearances (light, dark, and a hand-picked grayscale tinted variant — iOS would otherwise auto-desaturate the light gradient, which the HIG calls out as a worse fallback) are edited by hand, not generated. Keep `SparkyFitnessMobile/ios/SparkyFitness/appicon.icon/icon.json` (the copy inside the generated native project) identical after any edit here — `expo prebuild` normally re-copies it, but a quick manual edit of both is fine for a JSON-only change.
- `SparkyFitnessMobile/assets/icons/alt-icon-dark.appiconset/` — the flat, opaque "Dark" **alternate** app icon (iOS Settings > App Icon, independent of the system Light/Dark/Tinted setting — see `plugins/withAlternateAppIcon.ts` and `modules/alternate-app-icon/`). A plain asset-catalog App Icon set (one 1024x1024 image), copied into `ios/SparkyFitness/Images.xcassets/AppIcon-Dark.appiconset/` at prebuild — unlike the primary icon, iOS alternate icons can't use an Icon Composer `.icon` bundle, so this one is a static render of the dark mark on a solid dark background.
- `SparkyFitnessMobile/assets/icons/adaptiveicon.png` — Android adaptive icon foreground.
- `SparkyFitnessMobile/assets/icons/watchicon.png`, `live-activity-icon.png`.
- `SparkyFitnessMobile/assets/images/logo.png` / `logo@2x.png` — in-app logo (Onboarding, About).
- `SparkyFitnessMobile/assets/images/splash.png` / `splash-dark.png` — launch screen mark (transparent; colors and size are set on the `expo-splash-screen` plugin in `app.json`).
- `SparkyFitnessMobile/targets/watch/` and `targets/widget/` `AppIcon.appiconset` — watch app and widget extension icons (must stay opaque; no alpha channel).
- `SparkyFitnessFrontend/public/favicon.ico`, `public/images/icons/icon-192x192.png` / `icon-512x512.png`, `public/images/SparkyFitness.webp` (apple-touch-icon).
- `docs/src/public/favicon.ico`, `logo.png` (hero image), `logo-light.svg` / `logo-dark.svg` (nav logo, wired into `.vitepress/config.mts` `themeConfig.logo`).

After running the generator for a mobile icon/asset change, regenerate the native projects:

```bash
cd SparkyFitnessMobile && npx expo prebuild --clean
```
