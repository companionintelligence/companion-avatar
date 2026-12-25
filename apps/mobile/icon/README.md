# Companion Avatar icons

`background.svg` and `mark.svg` are the source of every Companion Avatar app icon. The mark is a head-and-shoulders
figure with two orbit rings, on a teal gradient. It is not the Companion Intelligence logo.

Draw them all, from the repository root:

    pnpm gen-icons                                # every icon in this repository
    pnpm gen-icons --unity <path>/avatar.png      # also the Unity builds' icon (companion-unity, Assets/Build/Icons)

`scripts/generate-icons.mjs` needs librsvg (`rsvg-convert`) and ImageMagick (`magick`), plus the desktop app's Tauri
CLI from `pnpm install`. Store icons come out opaque, and the PNGs carry no metadata, so the same sources give the same
files.

## One name and icon per build

The name under the icon is **Companion Avatar** for the store apps (iPhone, iPad, Android, Vision Pro) and the desktop
app. Each other build is **Avatar**, plus what sets it apart from the other Avatar apps on that device. A badge under the mark
says the same (`scripts/icon-source/badges.mjs`, which uses Companion Scan's pills):

| Icon | Name | Builds |
| --- | --- | --- |
| <img src="../../../docs/images/builds/avatar.png" width="44" alt=""> | **Companion Avatar** | iPhone and iPad, Android, and macOS, Windows and Linux (on a desktop the name is also the package and the menu entry) |
| <img src="../../../docs/images/builds/avatar.png" width="44" alt=""> | **Companion Avatar** | Vision Pro |
| <img src="../../../docs/images/builds/avatar-web.png" width="44" alt=""> | **Avatar Web** | The web app installed from a browser |
| <img src="../../../docs/images/builds/avatar-unity.png" width="44" alt=""> | **Avatar Unity** | The Unity builds (companion-unity): iPhone, iPad, Android, Quest 3, PICO 4 Pro, XREAL Aura, macOS |

A store listing says **Companion Avatar**.

## What it writes

- **iOS:** `Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png`, 1024 x 1024 and opaque. The launch screen's mark
  comes from `apps/mobile/scripts/ios-launch-mark.sh`.
- **Android:** the legacy square and round launcher icons and the adaptive foreground in every density, and the 512 px
  Google Play icon `play-store-512.png` here. The adaptive background colour is in
  `android/app/src/main/res/values/ic_launcher_background.xml`.
- **Vision Pro:** `apps/vision-pro/public/icons/`, opaque; visionOS masks them to a circle.
- **Desktop:** `apps/desktop/app-icon.png`, then the Tauri CLI's sizes, `.icns` and `.ico` into
  `apps/desktop/src-tauri/icons/`, and the snap's `snap/gui/icon.png`.
- **Web:** the plain browser-tab icons and the installed app's badged ones in `apps/web/public/icons/`.
- **README:** the pictures in its table of builds, `docs/images/builds/`.
