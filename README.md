<p align="center">
  <img src="docs/images/builds/avatar.png" width="96" height="96" alt="Companion Avatar icon">
</p>

<h1 align="center">Open Companion</h1>
<h3 align="center">Agentic Avatar Framework</h3>

<p align="center"><strong>A 3D AI companion you talk to, on the web, phones, desktops and headsets</strong></p>

<p align="center"><a href="https://opencompanion.org"><strong>Open it in your browser</strong></a> · <a href="https://apps.apple.com/us/app/companion-avatar/id6757939947">App Store for iPhone and iPad</a> · <a href="#run-it-yourself">Run it yourself</a></p>

<p align="center">
  <a href="https://opencompanion.org"><img src="docs/media/rooms.webp" width="100%" alt="The five hosts in their rooms: June in a computer room of 1976, Maya in her kitchen, Theo in a bicycle workshop, Iris in an observatory and Felix in a record shop"></a>
</p>

<p align="center"><a href="https://opencompanion.org/?env=retrofutura">June’s night shift</a> · <a href="https://opencompanion.org/?env=kitchen">Maya’s kitchen</a> · <a href="https://opencompanion.org/?env=workshop">Theo’s workshop</a> · <a href="https://opencompanion.org/?env=observatory">Iris’s observatory</a> · <a href="https://opencompanion.org/?env=record-shop">Felix’s record shop</a></p>

[![release](https://img.shields.io/github/v/release/companionintelligence/Companion-Avatar?include_prereleases&filter=v*&style=flat-square&label=release)](https://github.com/companionintelligence/Companion-Avatar/releases)
[![platform](https://img.shields.io/badge/platform-Web%20%C2%B7%20WebXR%20%C2%B7%20iOS%20%C2%B7%20visionOS%20%C2%B7%20Windows%20%C2%B7%20macOS%20%C2%B7%20Linux%20%C2%B7%20Android-0a6358?style=flat-square)](https://github.com/companionintelligence/Companion-Avatar)
[![License](https://img.shields.io/badge/license-PolyForm%20Noncommercial%201.0.0-0a6358?style=flat-square)](LICENSE)
[![Discord](https://img.shields.io/badge/chat-Discord-5865F2?style=flat-square&logo=discord&logoColor=white)](https://discord.com/invite/yQp9hwpzAa)

Companion Avatar shows a person in 3D who talks with you, walks about a room and does what you ask: “Go to the stove, light it, then sit down.” Write to them, or turn on the microphone and speak. [opencompanion.org](https://opencompanion.org) needs no account and no download. The replies there are scripted. For an open conversation, connect a language model of your own in **Settings**.

<p align="center"><a href="#scenes-and-the-gallery">Scenes</a> · <a href="#documentation">Documentation</a> · <a href="#builds">Builds</a> · <a href="#build-targets">Build targets</a> · <a href="#test-with-a-backend">Test with a backend</a> · <a href="#publishing">Publishing</a> · <a href="#license">License</a> · <a href="https://docs.ci.computer/docs/reference/open-source-systems">Systems map</a></p>

<p align="center">
  <a href="#docker--ci-hub"><img src="https://img.shields.io/badge/Run%20with%20Docker-0a6358?style=for-the-badge&logo=docker&logoColor=white" alt="Run with Docker" height="30"></a>
</p>

## Run it yourself

With Node 24 and pnpm 10.28.2 (`corepack enable` gives you that pnpm):

```sh
pnpm install --frozen-lockfile
pnpm dev:web          # http://localhost:5173
```

No model, headset or microphone is needed for the rooms and their guided tours. [Build targets](#build-targets) has the production build and the apps, [Test with a backend](#test-with-a-backend) connects a model, and [Docker / CI Hub](#docker--ci-hub) runs it in containers.

## Version 1.3

**Version 1.3** adds rooms to walk around in and people to meet there. June is still on the night shift in Bay 07. Maya has a kitchen, Theo a bicycle workshop, Iris an observatory and Felix a record shop, and each of them shows you round with [recorded lines](packages/core/src/services/tts/recordings.node.test.ts). Tap the floor, or write “come closer” or “sit down”, and the avatar does it ([a whole visit, in a browser](tests/scenarios/visit.spec.ts)). The message box says that the avatar is not a person ([check](tests/scenarios/safety.spec.ts)). Open-ended chat uses a separately configured service.

The [candidate](release/candidate.json) is **v1.3.0-rc.1**, Apple **1.3**, build **504006**. The web version runs at [opencompanion.org](https://opencompanion.org). Apple received [iOS 1.3 build 504007](apps/mobile/STORE-PREP-IOS.md#13-review) for review on December 25, 2026 with manual release selected. Version 1.2, build 504004, has been in the App Store for iPhone and iPad since December 21, 2026, and does not have the four new rooms. The Mac App Store draft holds 1.2 with build 504005. Google Play has a private store listing draft. Check each destination for its actual available version. [Release steps](docs/RELEASE-JUNE.md) · [28 distribution targets](docs/RELEASE-MATRIX.md) · [Store copy and campaign](docs/STORE-JUNE.md)

For a clean preview of the production build, run the commands below and open http://127.0.0.1:4173/?env=retrofutura for June, or the address of [another scene](docs/SCENES.md).

```sh
pnpm install --frozen-lockfile
pnpm --filter @ci-avatar/web build
pnpm --filter @ci-avatar/web exec vite preview --host 127.0.0.1
```

Where configured, **Settings → Share error codes** lets you opt in to sending limited diagnostics to Sentry. It starts off. See the [privacy notice](https://ci.computer/privacy/companion-avatar), [consent tests](packages/core/src/services/telemetry/xrDiagnostics.dom.test.ts) and [operator guide](docs/operations/error-reporting.md).

[Rehearse June candidate](.github/workflows/june-candidate.yml) runs the browser and packaging checks without distribution credentials. [Testing](docs/TESTING-PIPELINE.md) describes what is checked in Node, in a browser and in an emulated headset. None of it replaces a pass on a physical device.

## Scenes and the gallery

[Visit the computer museum](https://opencompanion.org/?env=museum) with June. Follow a time card through a 1960s payroll run, compare a 1970s supercomputer with a hobby kit, start an Amiga graphics demo in the 1980s, then trace the web back to CERN in the 1990s. Choose **Exhibits** for a closer look. The [museum guide](docs/MUSEUM.md) has questions, sources and commands for each room.

Nine of the twelve scenes have a host. The machine room has computers from 1956 to 1982, and the studio is a plain backdrop with room to walk. Ask the avatar to walk with you, show you round, sit down or give you a high five. [docs/SCENES.md](docs/SCENES.md) lists the scenes and what you can say in them. A [test](packages/core/src/services/stage/scenesDoc.node.test.ts) compares that list with the code.

**Neural portraits and scenes.** Open the [Gaussian workshop](https://opencompanion.org/?env=gaussian-workshop).
Open [Two voices](https://opencompanion.org/?duet=1) from **Gallery → People** to cast two presenters, play a conversation and export the scene with both voices. You can also [load your own script and audio](docs/DUET.md) in the browser.

In **Settings → Avatar** search for “neural” to try Jack, Jane, John or Sasha. Ask “Show me the drill” to walk to the bench. In the machine room, try “Grab the spare reel” and “Put it on the tape shelf”. [Body and motion checks](packages/core/src/components/scene/avatar/neuralBodyFit.node.test.ts) cover the four built-in rigs. In Studio you can also open a local Gaussian scene. [Import a portrait](docs/GSPLAT-ASSETS.md) or
[compare rendering options](docs/NEURAL-RENDERING.md).

**Gallery**, in the corner of the page and in Settings, has a page each for the people, their moves, their voices, the scenes and things to say ([tests](packages/core/src/components/gallery/Gallery.dom.test.tsx)). An address opens it too: `?gallery`, or `?gallery=people`, `moves`, `voices`, `scenes` or `say`.

The phone and desktop apps open in June's room the first time, and later in the scene they were left in, unless you have chosen another character since. A web page opens the scene that its address names, or else the machine room ([tests](packages/core/src/components/scene/environment/scenes/openScene.dom.test.ts)).

## Walk with a companion

Walk is a small page of its own, apart from the scenes above. Open [Maya's practice courtyard](https://opencompanion.org/?walk=supper), or start the preview below and open http://127.0.0.1:5191/?walk=supper. Click the paving beyond the planter to send her around it. Choose **Follow**, then **More → Move me** to move your viewpoint marker. The same four characters can walk in an immersive WebXR room. Start with the [Quest browser simulation and setup guide](docs/WALK.md) before trying a headset.

For voice commands, try “walk right” or “follow me and tell me what the service includes.” A [voice server of your own](scripts/live-stories/README.md#walking-and-talking) supports movement alone or a live Qwen4 conversation. The static build works without speech or a Hub account.

```sh
pnpm --filter @ci-avatar/web build
pnpm --filter @ci-avatar/web exec vite preview --host 127.0.0.1 --port 5191 --strictPort
```

## Live stories

Run [a server of your own](scripts/live-stories/README.md) to talk with Maya about dinner, compare bike service quotes with Theo, explore parallax with Iris or draft a record shop invitation with Felix. Select **Live stories** in Bay 07 or open `/?story=supper` on that server. Each character has a separate scene, voice and conversation. Live replies require a configured Hub pool and speech workers. The guided tour needs neither.

## Night Shift

On a build with [Bay 07](packages/core/src/services/llm/config/bay07.node.test.ts), append `?env=retrofutura` to the web address or select **Night shift with June** in Settings. Choose **Tape drives** or **Green screen**, then ask about the room. Room sound is optional. Open **Chat** for the transcript. To leave, open another scene in the gallery or in **Settings**. A scene without a host brings back the character you chose. The tour uses scripted answers until a chat service is configured.

To try a session on your own Companion Hub, install the workspace dependencies, then run the following from the repository root. Replace the example origin with the HTTPS address listed for your Hub in Portal.

```sh
pnpm --filter @ci-avatar/web build
cd apps/proxy
node --import tsx/esm hub-demo.mjs https://your-hub.example gemma3:4b
```

Approve the Portal device code and open [the loopback session](http://127.0.0.1:5387/?env=retrofutura) in a fresh browser profile. A previously saved provider can override deployment settings. Select **Check connection** and look for **Model chat**. Set `AVATAR_EXPECT_ACCOUNT` in the environment to require a specific Portal account. The launcher checks the selected model and keeps the session key in memory. Ctrl+C ends the session and requests revocation. The same cleanup runs after an hour. Check the revocation message before leaving. A force quit or network failure can require manual revocation in Hub.

Only use the launcher on a trusted computer. Other local processes can use the inference session while it runs. Do not expose it on a public interface. The browser uses same-origin chat. Native clients on the same host can use `http://127.0.0.1:5387/pool` as an Ollama base URL or append `/v1` for OpenAI-compatible chat. Configure speech separately. The launcher does not provision models or disable model safety checks.

### Build the room and operator

`node packages/core/retrofutura.mjs` generates the room in metres. `python3 scripts/bay07-audio.py` creates the room loop. With Pillow and glTF-Transform CLI 4.2.1 on PATH, `python3 scripts/bay07-operator.py /tmp/June.glb` prepares the input for Unreal. Add `--unity` for Unity, which needs the hair as a mesh of its own. Retain the Rocketbox notice with derivatives. The web scene loads Female 07 directly from the catalog.

## Builds

The store listings and the iPhone, iPad, Apple Vision Pro, Android and desktop apps are named **Companion Avatar**.
Each other build is named **Avatar**, plus what sets it apart from the other Avatar apps on that device, and wears a matching badge.
`pnpm gen-icons` draws every icon ([apps/mobile/icon/README.md](apps/mobile/icon/README.md)).

| Icon | Name | Runs on | Made from | Where it stands |
|---|---|---|---|---|
| <img src="docs/images/builds/avatar.png" width="44" alt="Companion Avatar icon"> | **Companion Avatar** | iPhone and iPad | `apps/mobile` (Capacitor 8), [iOS](#ios) | [App Store record](https://apps.apple.com/us/app/companion-avatar/id6757939947) · [1.2](docs/RELEASE-JUNE.md), released December 21, 2026 |
| <img src="docs/images/builds/avatar.png" width="44" alt="Companion Avatar icon"> | **Companion Avatar** | Android phones and tablets | `apps/mobile` (Capacitor 8), [Android](#android) | [Earlier v0.3.0 APK](https://github.com/companionintelligence/Companion-Avatar/releases/tag/v0.3.0) used a temporary key. [Google Play preparation](apps/mobile/STORE-PREP-ANDROID.md) |
| <img src="docs/images/builds/avatar.png" width="44" alt="Companion Avatar icon"> | **Companion Avatar** | Apple Vision Pro | [June in your room](apps/vision-pro/ROOM.md) · WebSpatial and RealityKit | [Separate WebSpatial build and review](apps/vision-pro/APP_STORE_PUBLISHING.md) |
| <img src="docs/images/builds/avatar.png" width="44" alt="Companion Avatar icon"> | **Companion Avatar** | macOS, Windows, Linux | `apps/desktop` (Tauri 2), `snap/` | v0.3.0 pre-release; macOS DMG signed and notarized, Windows and Linux unsigned ([release](https://github.com/companionintelligence/Companion-Avatar/releases/tag/v0.3.0)) |
| <img src="docs/images/builds/avatar-web.png" width="44" alt="Avatar Web icon"> | **Avatar Web** | Any browser, installed as an app | `apps/web` | Live at [opencompanion.org](https://opencompanion.org) |
| <img src="docs/images/builds/avatar-unity.png" width="44" alt="Avatar Unity icon"> | **Avatar Unity** | iPhone, iPad, Android, Quest 3, PICO 4 Pro, XREAL Aura, Steam Frame, macOS | [companion-unity](https://github.com/companionintelligence/companion-unity/blob/main/Assets/Apps/Avatar/README.md) | Separate Unity profiles. Review the [acceptance test for each target](docs/RELEASE-MATRIX.md) |
| | **Avatar server** | Linux, Apple silicon Macs | `apps/proxy` and the web app, as containers | [Docker / CI Hub](#docker--ci-hub) |

App IDs did not change with the names: `com.companionintelligence.avatar` (phones, Vision Pro),
`computer.ci.avatar` (desktop) and `com.companionintelligence.avatar.unity` (Unity). The desktop installers keep
upgrading an installed "Avatar Companion" 0.2.0, and the release files, the snap and the package-manager names
stay `avatar-companion`.

## Documentation

**Start here.** How it all works, with diagrams:

| Doc | What it covers |
|---|---|
| [architecture.md](docs/architecture.md) | How a conversation turn runs from end to end, the services behind `useAgent`, what each platform draws, and deployment |
| [SCENES.md](docs/SCENES.md) | The twelve scenes with their hosts and things, what you can ask the avatar to do, and the code that carries it out |
| [HEADSET.md](docs/HEADSET.md) | AR and VR on a headset or a phone: putting the avatar in your room, moving about, the panel, pointing, high fives and handshakes, and what is tested |
| [animation.md](docs/animation.md) | How the body moves: gestures, standing about, talking hands, the six personalities, a hand on things, and the animation mixer under them |
| [avatar.md](docs/avatar.md) | Avatar **rig contract**, the viseme + emote face systems, facial capability tiers, the avatar catalog, and the HumGen→VRM pipeline |
| [Film gallery](docs/visual-tests/) | 98 short films (animated WebP) of six avatars from the summer of 2026, before version 1.3 rebuilt the avatars: [body animations](docs/visual-tests/animations.md), [faces](docs/visual-tests/faces.md), [eye movement](docs/visual-tests/eyes.md) and [blends](docs/visual-tests/blends.md) |

**Pipelines & plans:**

| Doc | What it covers |
|---|---|
| [ANIMATION-PIPELINE.md](docs/ANIMATION-PIPELINE.md) | The first plan for body animation and the RPM/Mixamo clip library. [animation.md](docs/animation.md) describes what the app does now |
| [AVATAR-PIPELINE.md](docs/AVATAR-PIPELINE.md) | Avatar pipeline + the rig contract in depth |
| [VOICE-PIPELINE.md](docs/VOICE-PIPELINE.md) | How speech goes in and out: voice detection, transcription, the kinds of voice, the recorded lines and lip-sync. Its last sections are a plan for cloned voices |
| [FACIAL-ANIMATION-PLAN.md](docs/FACIAL-ANIMATION-PLAN.md) | Tiered facial animation (VRM → ARKit → FACS → **MetaHuman** roadmap) |
| [WEBSPATIAL-PLAN.md](docs/WEBSPATIAL-PLAN.md) | WebSpatial / spatial-platform support (visionOS, Android XR, Pico) |
| [TESTING-PIPELINE.md](docs/TESTING-PIPELINE.md) | The 5-layer test strategy (unit → visual WebP → E2E) |
| [PUBLISHING.md](docs/PUBLISHING.md) | Where each build ships (stores, Snap, Homebrew, Scoop, winget), what is ready, and what only the owner can supply |
| [RELEASE-PIPELINES.md](docs/RELEASE-PIPELINES.md) | The manual release workflows: dry-run defaults, signing inputs and the secrets they read |
| [DEVICE-QA.md](docs/DEVICE-QA.md) | The 2026-11-24 run of web, desktop, iOS and Android against a backend, with its findings |
| [Avatar catalog and UI/UX QA](docs/AVATAR-CATALOG-UX-QA-2026-12-01.md) | A dated record (December 2026) of a check of the avatar catalog and the pages on every platform |
| [operations/error-reporting.md](docs/operations/error-reporting.md) | Opt-in error codes, deployment controls, privacy checks and the separate proxy SDK |
| [ASSET-PIPELINE.md](docs/ASSET-PIPELINE.md) · [DEPLOYMENT.md](docs/DEPLOYMENT.md) · [PRODUCT-PLAN.md](docs/PRODUCT-PLAN.md) · [BUTTON-AUDIT.md](docs/BUTTON-AUDIT.md) | How a new room, sound, recording, portrait or avatar gets into the app · deploying the website and the containers · the product plan of July 2026 · a check of the control bar from July 2026 |

## Interface

The page shows the avatar in a scene. Over it lie the logo, the **Chat** panel, the message box, the **Move** and **Gallery** buttons and the dock. The page is always dark, also on a computer that is set to light. Its colours and its font, Manrope, come from the [Companion Intelligence design system](https://github.com/companionintelligence/CI-Common/tree/main/styles) by way of `packages/core/src/styles/globals.css`.

The pictures show the web app without a server, as [opencompanion.org](https://opencompanion.org) serves it, so the replies in them are scripted.

### The first visit

A card says where the replies come from and what you can ask. **Continue** closes it. It asks for nothing: the browser asks for the microphone when you press **Mic** for the first time.

![The first card, “Start your companion”, over the machine room](docs/media/first-visit.webp)

### The page

Opened without a scene in its address, the website shows the machine room, here with Greg. The **Chat** panel can be folded away. Each reply in it has the avatar's name and a **Report** button. Select **About this session** in the Chat header to [see who is answering](tests/ai-notice.spec.ts). The button at the bottom left hides the dock, and the other buttons stay.

![The page with a conversation in the chat panel, and the dock](docs/media/page.webp)

### In a room

In a room with a host, the chat starts folded away and the words appear as captions. Here Maya was asked to go to the stove, light it and sit down, and then what is for supper. Behind the camera button are the views of the room.

![Maya sits in her kitchen and answers, and the stove burns](docs/media/kitchen.webp)

### The gallery

People, moves, voices, scenes and things to say, each on a page of its own.

![The gallery, open at the scenes](docs/media/gallery.webp)

Not pictured: AR and VR, which need a browser with WebXR, on a headset or, for AR, also on a phone. **Enter VR** and **Enter AR** work only where the browser offers that kind of session. **Recenter**, **Smaller** and **Larger** work on the page as well. [docs/HEADSET.md](docs/HEADSET.md) says what you can do in a session. The Vision Pro app (`apps/vision-pro`) needs visionOS.

## Structure

```
├── packages/
│   ├── core/           # Shared services, components, and utilities
│   ├── engine/         # Rigs, facial animation, lip-sync, motion, walking, orders and conversation
│   └── agent/          # Agent memory and tools
├── apps/
│   ├── web/            # React/R3F standard web application
│   ├── desktop/        # Tauri 2 desktop app (Windows, macOS, Linux) around the web app
│   ├── mobile/         # Capacitor 8 Android and iOS apps around the web app
│   ├── proxy/          # Hono BFF: chat, voice and health under /api
│   ├── detect/         # Older Grounding DINO sidecar, superseded by the shared POST /detect service
│   ├── vision-pro/     # Apple Vision Pro (WebSpatial) application
│   └── vanilla-client/ # Vanilla Three.js/WebGPU/WebXR client from Web-2
├── assets/             # The avatars, clips, rooms and recorded voices that are packed into each app
├── tests/, e2e/        # Browser tests, and the scripts that film the avatars
├── spec/               # Executable specifications
├── pipeline/           # Blender scripts that make avatars
├── nginx/              # Settings of the web container
├── marketplace/        # The CI Hub listing
├── snap/               # Snapcraft definition for the Linux snap
├── release/            # The release candidate and its channels
├── video/              # The product film
├── scripts/            # Build, packaging and release tooling (package-manifests.mjs, notices, checks)
└── docs/               # Architecture, pipelines, deployment, publishing and device QA
```

## Build targets

One web app, packaged for each platform. Every native app carries its own copy of the web build, so the
web build comes first.

| Target | Stack | Build it | Output | Where it stands |
| --- | --- | --- | --- | --- |
| Web | Vite, React, three.js | `pnpm --filter @ci-avatar/web build` | `apps/web/dist` | Deployed at [opencompanion.org](https://opencompanion.org) |
| Docker | nginx, and the proxy | [Docker / CI Hub](#docker--ci-hub) | Two images on GHCR | Published |
| macOS, Windows, Linux | Tauri 2 | `pnpm --filter @ci-avatar/desktop build` | dmg, NSIS and MSI, deb and rpm | v0.3.0 pre-release |
| iOS | Capacitor 8, Xcode | `sync:ios`, then `xcodebuild` | `.app`, `.xcarchive`, `.ipa` | 1.2 is in the App Store. 1.3 is the next candidate |
| Android | Capacitor 8, Gradle | `cap sync android`, then `./gradlew` | `.apk`, `.aab` | v0.3.0 pre-release APK |
| Snap | snapcraft | [`snap-build.yml`](.github/workflows/snap-build.yml) | `.snap` | Written, not built yet |
| Vision Pro | WebSpatial | `pnpm --filter @ci-avatar/vision-pro build:avp` | `.ipa` under `apps/vision-pro/build` | Needs a Mac with the visionOS SDK ([steps](apps/vision-pro/APP_STORE_PUBLISHING.md)) |
| Vanilla client | Three.js, WebXR | `pnpm build:vanilla` | `apps/vanilla-client/dist` | A separate demo without React |

What you need installed:

- **Everything:** Node 24 and pnpm 10.28.2, as in the [candidate workflow](.github/workflows/june-candidate.yml) and the [package manifest](package.json). The phone apps need at least Node 22. Install once from the root with `pnpm install --frozen-lockfile`.
- **Desktop:** rustup. `apps/desktop/src-tauri/rust-toolchain.toml` pins Rust **1.99.1**, and rustup installs it
  the first time the build runs cargo there. Rust 1.94.0 and 1.95.0 cannot build the macOS app on macOS 27.2.1
  with Xcode 27.2: their proc-macro libraries fail to load. Linux needs `libwebkit2gtk-4.1-dev`, `libayatana-appindicator3-dev`,
  `librsvg2-dev`, `libssl-dev` and, for the rpm, `rpm` (build on Ubuntu 22.04 to run on later releases). Windows installs
  WebView2 itself when it is missing.
- **iOS:** Xcode on a Mac. The project uses Swift Package Manager, so there is no CocoaPods step and no
  workspace: build with `-project`.
- **Android:** JDK 21, the Android SDK with platform 36 and build-tools 35.0.0, and `ANDROID_HOME` set.

### Web

```bash
pnpm dev:web                           # http://localhost:5173, with /api forwarded to the proxy on :8787
pnpm dev:proxy                         # the backend proxy (see Test with a backend)
pnpm --filter @ci-avatar/web build     # the production build, into apps/web/dist
pnpm --filter @ci-avatar/web preview   # serve that build, with /api forwarded the same way
pnpm lint && pnpm test                 # lint and the unit tests; TESTING.md has the rest
```

The build first packs the shared `assets/` into `apps/*/public`, and fails if a credential would be
published in `dist` (`scripts/check-dist-secrets.mjs`). Deployment is in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

### Desktop: macOS, Windows, Linux

```bash
pnpm --filter @ci-avatar/desktop dev      # a Tauri window on the dev server
VITE_XR_PACKAGE=desktop pnpm --filter @ci-avatar/desktop build
```

For a specific bundle, or the universal macOS app that CI builds, run Tauri directly after the notices step
(the bundle carries them as resources):

```bash
cd apps/desktop && export VITE_XR_PACKAGE=desktop && pnpm run notices
pnpm exec tauri build --target universal-apple-darwin --bundles app,dmg   # macOS; rustup target add aarch64-apple-darwin x86_64-apple-darwin
pnpm exec tauri build --bundles nsis,msi                                   # Windows
pnpm exec tauri build --bundles deb,rpm                                    # Linux
```

Everything lands under `apps/desktop/src-tauri/target/release/bundle/`, and the universal macOS build under
`apps/desktop/src-tauri/target/universal-apple-darwin/release/bundle/`. A local macOS build is ad-hoc
signed until you sign and notarize it; the v0.3.0 release DMG passed those steps. Windows installers
remain unsigned. Signing is in [docs/PUBLISHING.md](docs/PUBLISHING.md).
More in [apps/desktop/README.md](apps/desktop/README.md).

### iOS

```bash
VITE_XR_PACKAGE=mobile pnpm --filter @ci-avatar/mobile build:web:store
pnpm --filter @ci-avatar/mobile sync:ios      # cap sync, and the third-party notices into the app
cd apps/mobile/ios/App

# the simulator
xcodebuild -project App.xcodeproj -scheme App -configuration Debug -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath build CODE_SIGNING_ALLOWED=NO build
xcrun simctl install booted build/Build/Products/Debug-iphonesimulator/App.app
xcrun simctl launch booted com.companionintelligence.avatar

# a paired, unlocked iPhone with Developer Mode on (automatic signing, your own team)
xcodebuild -project App.xcodeproj -scheme App -configuration Debug -destination 'id=<device UDID>' \
  -derivedDataPath build -allowProvisioningUpdates DEVELOPMENT_TEAM=<team ID> build
xcrun devicectl device install app --device <device UDID> build/Build/Products/Debug-iphoneos/App.app
```

`pnpm --filter @ci-avatar/mobile exec cap open ios` opens the project in Xcode instead. A store build is
`APPLE_TEAM_ID=<team ID> apps/mobile/scripts/ios-archive.sh` (or `--unsigned` for a compile-only archive that
needs no team), which never uploads. The bundle ID `com.companionintelligence.avatar` is the live App Store
app's. Details and the App Store checklist: [apps/mobile/STORE-PREP-IOS.md](apps/mobile/STORE-PREP-IOS.md).

### Android

```bash
VITE_XR_PACKAGE=mobile pnpm --filter @ci-avatar/mobile build:web:store
pnpm --filter @ci-avatar/mobile exec cap sync android
cd apps/mobile/android
./gradlew assembleDebug                   # app/build/outputs/apk/debug/app-debug.apk
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n com.companionintelligence.avatar/.MainActivity
```

A release is `./gradlew assembleRelease` for the APK, or `apps/mobile/scripts/android-release.sh` for the APK
and the `.aab` Google Play takes, with a 16 KB page-alignment check. Both sign only when `KEYSTORE_PATH`,
`KEYSTORE_PASSWORD`, `KEY_ALIAS` and `KEY_PASSWORD` are all set (or `android/keystore.properties` exists); otherwise
they are unsigned. Run `pnpm --filter @ci-avatar/mobile run notices` first so the APK carries the third-party
notices. Details: [apps/mobile/README.md](apps/mobile/README.md) and
[apps/mobile/STORE-PREP-ANDROID.md](apps/mobile/STORE-PREP-ANDROID.md).

### Vision Pro and the vanilla client

```bash
pnpm dev:vision      # Apple Vision Pro (WebSpatial) dev server
pnpm dev:vanilla     # the vanilla WebGL/WebGPU/WebXR client
pnpm build:vanilla   # build only the vanilla client
```

## Test with a backend

The web build and the apps run without a server, in demo mode. To test the whole chain, run a model and the
proxy, then point each target at the proxy:

```bash
ollama pull gemma3:1b && ollama serve   # skip if Ollama already runs
APP_UPSTREAM=ollama APP_OLLAMA_URL=http://127.0.0.1:11434 APP_OLLAMA_MODEL=gemma3:1b pnpm dev:proxy
curl http://127.0.0.1:8787/api/health
```

The health check says `"status":"degraded"` until a text-to-speech server is running; chat works regardless.

| Target | What to set in **Settings** (**Replies come from**: Proxy) | Also needed |
| --- | --- | --- |
| Web, dev or preview | Nothing: the default `/api/chat` reaches the proxy | |
| macOS, Windows, Linux app | `http://127.0.0.1:8787/api/chat` (plain HTTP is allowed to the same computer) | Nothing: the proxy allows the desktop origins |
| Android app, emulator or phone | An `https://` URL | Nothing: the proxy allows `https://localhost` |
| iOS app, simulator or phone | An `https://` URL | `APP_ALLOWED_ORIGINS=capacitor://localhost` on the proxy. Without it the check says that it could not reach the server, and names the origin to add |

The phones and emulators need HTTPS. The simplest private route is [Tailscale Serve](https://tailscale.com/kb/1242/tailscale-serve),
which reaches only your tailnet:

```bash
tailscale serve --bg --https=18787 http://127.0.0.1:8787
# use https://<machine>.<tailnet>.ts.net:18787/api/chat; to stop: tailscale serve --https=18787 off
```

Any HTTPS tunnel works, but the proxy has no authentication, so do not leave one open on the internet.

In each app: **Settings**, choose **Proxy (recommended)** under **Replies come from**, enter the URL, **Check
connection**, **Save**, then send a message. A good result reads **Session: Chat-only**, **Chat: reachable** and
**Voice: unreachable**. The app does not talk to a server until that check has passed once. After a restart it
repeats the check of that server [by itself](packages/core/src/services/connection/useRememberedConnection.dom.test.tsx).
The 2026-11-24 run of all four targets this way, with its findings, is in
[docs/DEVICE-QA.md](docs/DEVICE-QA.md).

## Desktop and mobile apps

The web app also ships as a desktop app for Windows, macOS and Linux ([`apps/desktop`](apps/desktop/README.md), Tauri 2)
and as iPhone, iPad and Android apps ([`apps/mobile`](apps/mobile/README.md), Capacitor 8). Each carries its own copy of the web
build, all that it uses of `assets/` (every avatar, the animations, the rooms and the recorded voices, which
[a script checks](apps/desktop/scripts/store-payload.mjs)), `LICENSE.txt` and `THIRD-PARTY-NOTICES.txt`. None loads the website.

The iPhone and iPad app is in the [App Store](https://apps.apple.com/us/app/companion-avatar/id6757939947), for iOS and
iPadOS 15 or later. **Download** a pre-release for the others from
[Releases](https://github.com/companionintelligence/Companion-Avatar/releases), starting with v0.2.0:

| Platform | File |
| --- | --- |
| Windows 10 and 11 (x64) | `avatar-companion-<tag>-windows-x64-setup.exe` (per user) or `…-windows-x64.msi` |
| macOS 12 or later, Apple silicon and Intel | `avatar-companion-<tag>-macos-universal.dmg` |
| Debian, Ubuntu 22.04 or later | `avatar-companion-<tag>-linux-amd64.deb` |
| Fedora, RHEL, openSUSE | `avatar-companion-<tag>-linux-x86_64.rpm` |
| Android 7.0 or later | `avatar-companion-<tag>-android-keystore-signed.apk` or `…-throwaway-signed.apk` |

These are pre-releases, not store builds. The v0.3.0 macOS DMG is Developer ID signed, notarized and
stapled; the Windows and Linux downloads are unsigned, and the APK is sideloaded with a temporary
key ([release](https://github.com/companionintelligence/Companion-Avatar/releases/tag/v0.3.0)). Read
each release's notes before installing: an APK signed with a different key needs the old one
uninstalled first. `SHA256SUMS.txt` comes with every release.

**Recorded tour.** The [scripted tour](scripts/check-tour.mjs) works without a model account. June's tour is [eleven recorded lines](packages/core/src/services/llm/config/bay07.node.test.ts). Whatever else she and the other four hosts say in their own scenes without a model is [recorded too](packages/core/src/services/tts/recordings.node.test.ts). A visitor can select a topic, read the transcript or switch views. The [tablet test](scripts/check-tour-mic.mjs) also checks that silent microphone input leaves typing available.

**Model chat.** Open **Settings**. Under **Replies come from**, pick **Proxy (recommended)** and enter your server’s chat URL (`https://<host>/api/chat`), or pick **Ollama (direct)** and enter that server’s address. Press **Check connection**. The check goes to the server you
picked, and chat goes only there. Before the first message, or the first spoken word, the app names where it
goes and what is sent, and sends nothing until you allow it; Settings withdraws that. Every reply has
**Report** (the app's own notices do not). With **Proxy**, the report goes to that server's `/api/report`, and a store build
can name a report server of its own. With any other choice nobody receives it, and it only hides the reply.

- The BFF (`apps/proxy`) accepts the apps' origins without configuration: `tauri://localhost` (desktop on macOS
  and Linux), `http://tauri.localhost` and `https://tauri.localhost` (desktop on Windows) and `https://localhost`
  (Android). `APP_ALLOW_NATIVE_APPS=false` turns that off. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
- The desktop app reaches servers over HTTPS, or over plain HTTP on the same computer (`localhost`, `127.0.0.1`).
  The Android app reaches HTTPS servers only.
- Ollama must allow the app's origin. Its defaults already cover `tauri://localhost` and `https://localhost`; for
  the Windows app set `OLLAMA_ORIGINS=http://tauri.localhost`.
- Companion memory works when the BFF you pick has `APP_CISERVER_URL` set
  ([docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#companion-memory)).

**Safety.** In **Chat**, select **About this session** to see whether replies are [scripted](tests/scenarios/safety.spec.ts)
or [generated by an AI model](tests/ai-notice.spec.ts) and find numbers to call for help.
The [safety page](https://opencompanion.org/safety/) says what the app does
when somebody writes that they are in danger, and a [test](packages/core/src/services/safety/safetyPage.dom.test.ts)
compares it with the app. It is not a crisis service: it knows
[a list of phrases](packages/core/src/services/llm/config/urgentReply.node.test.ts) in English, some about suicide and
self-harm [in Spanish](packages/core/src/services/crisis/selfHarmWords.node.test.ts), and misses many.

**Platform scope.** Browser WebXR, the desktop and mobile shells, and the separate Unity headset builds have different capabilities. Test immersive input and audio on the [named target](docs/RELEASE-MATRIX.md) before advertising them. Validate the selected provider and voice service separately from the recorded tour.

See [Build targets](#build-targets) to build a candidate. Check the [App Store listing](https://apps.apple.com/us/app/companion-avatar/id6757939947) for current versions and supported devices.

**Build the Android APK** through the [mobile workflow](.github/workflows/mobile-release.yml) and verify the `mobile` channel in the packaged web files. The [desktop and mobile instructions](docs/RELEASE-PIPELINES.md#june-release-inputs) separate the two payloads.

**Rehearse a desktop prerelease** with the manual [`native-release.yml`](.github/workflows/native-release.yml) workflow:

```bash
gh workflow run native-release.yml --repo companionintelligence/Companion-Avatar --ref main \
  -f tag=v1.3.0-rc.1 -f android_signing=skip -f publish=false
```

Without `publish=true` the run is a dry run that only attaches the files to it. `android_signing` is `throwaway` (the
default), `auto` (the release keystore when its secrets are set, else a throwaway key), `keystore` or `skip`.
The keystore secrets are `AVATAR_KEYSTORE_BASE64`, `AVATAR_KEYSTORE_PASSWORD`, `AVATAR_KEY_ALIAS` and
`AVATAR_KEY_PASSWORD`. `macos_signing=developer-id` and `windows_signing=azure` sign the desktop installers. The tag
must be unused and match the [candidate](release/candidate.json). Confirm the selected ref includes the candidate.
See [release pipelines](docs/RELEASE-PIPELINES.md) for mobile and desktop packaging.

## Publishing

Nothing here signs with a release key or uploads to a store by itself: each step is a person running a command or a
workflow with their own credentials. The runbook, with what every channel still needs from the owner, is
[docs/PUBLISHING.md](docs/PUBLISHING.md).

| Channel | Artifact | How | Where it stands |
| --- | --- | --- | --- |
| GitHub pre-release | Desktop installers and optional APK | [`native-release.yml`](.github/workflows/native-release.yml) | v0.3.0 published; see its signing details above |
| macOS | dmg, Developer ID signed and notarized | `native-release.yml`, or `apps/desktop/scripts/desktop-notarize.sh` | 1.2.0 universal DMG verified locally with notarization and stapling |
| iOS | App Store and TestFlight build | [`mobile-release.yml`](.github/workflows/mobile-release.yml), or `apps/mobile/scripts/ios-archive.sh` | 1.2 has been in the App Store for iPhone and iPad since December 21, 2026. 1.3 is the next candidate |
| Android | `.aab` for Google Play | `mobile-release.yml`, or `apps/mobile/scripts/android-release.sh` | 1.2.0 signed for upload. Draft created. Play enrollment and testing pending |
| Windows | Signed NSIS and MSI | `native-release.yml`, or `apps/desktop/scripts/desktop-build-windows.mjs` | Needs Azure Artifact Signing or a code-signing certificate |
| Snap | `avatar-companion` | [`snap-build.yml`](.github/workflows/snap-build.yml) | Written, not built yet; needs `snapcraft register` |
| Homebrew, Scoop, winget | Cask, manifest, YAML | [`package-manifests.yml`](.github/workflows/package-manifests.yml) | Generated and validated. The cask for the notarized v0.3.0 DMG still has to be installed once and sent for review |

```bash
gh workflow run package-manifests.yml --repo companionintelligence/Companion-Avatar --ref main -f tag=v0.3.0 -f macos_notarized=true
```

The files are in the run's artifact, to review and copy into the tap, the bucket and a `winget-pkgs` pull request.

## Docker / CI Hub

The CI Hub listing pairs a web container on port **5173** with a separate
proxy on its private network. For a local preview of Night Shift, select the scripted tour
explicitly. Use the same verified release candidate tag for both containers. The examples below use the older pair v1.2.0-rc.1. The [1.3 candidate](release/candidate.json) needs a fresh build of both images, and both digests have to be verified.

```bash
export AVATAR_TAG=v1.2.0-rc.1
docker run --rm -p 127.0.0.1:8080:5173 -e APP_LLM_PROVIDER=script \
  ghcr.io/companionintelligence/ci-spatial-companion-webxr:$AVATAR_TAG
# Open http://127.0.0.1:8080/?env=retrofutura
```

June's scripted tour includes recorded answers, captions and room sound. Try **Tape drives**
or **Green screen** and open Chat. This path needs no model, account or microphone.
Stop the preview before using the same port for model chat.

### Connecting an LLM/TTS backend

The image reads its LLM/TTS config from **environment variables at container start**,
by way of `/config.json`, which the container writes when it starts. No rebuild is needed:

```bash
export AVATAR_TAG=v1.2.0-rc.1
docker network create avatar-demo
docker run -d --name avatar-backend --network avatar-demo --network-alias proxy \
  --add-host=host.docker.internal:host-gateway -e APP_UPSTREAM=ollama \
  -e APP_OLLAMA_URL=http://host.docker.internal:11434 \
  -e APP_OLLAMA_MODEL=gemma3:1b \
  ghcr.io/companionintelligence/ci-spatial-companion-proxy:$AVATAR_TAG
docker run --rm --network avatar-demo -p 127.0.0.1:8080:5173 \
  -e APP_LLM_PROVIDER=proxy \
  -e APP_LLM_MODEL=gemma3:1b \
  ghcr.io/companionintelligence/ci-spatial-companion-webxr:$AVATAR_TAG
```

The example assumes Ollama is reachable from the proxy with the named model installed.
nginx routes `/api/chat` on the web origin to `proxy:8787`. Keep upstream credentials
on the proxy. Verify `/api/health` and send a test message before demonstrating model chat.
After exiting the web container, remove this example's backend with `docker rm -f avatar-backend`
and its network with `docker network rm avatar-demo`. Browser overrides persist to `localStorage`.
Precedence: `localStorage` > runtime `/config.json` > build-time `VITE_LLM_*` defaults.

| Env var             | Default                              | Purpose                                                             |
| -------------------- | ------------------------------------ | -------------------------------------------------------------------- |
| `APP_LLM_PROVIDER`   | `proxy`                              | Set `script` for the standalone tour. The default needs the companion proxy. Capitals do not matter, and a name that the app does not know leaves the scripted replies on and is reported in the browser's console. |
| `APP_OLLAMA_URL`     | Empty on web                       | On the proxy: the Ollama it asks. On the web container: the Ollama the browser asks when `APP_LLM_PROVIDER=ollama`. |
| `APP_LLM_MODEL`      | Empty for proxy, `gemma3:1b` for direct Ollama | Set the same model as the upstream. |
| `APP_TTS_MODE`       | `browser`                            | `browser` (speechSynthesis), `pocket`, `local`, `remote` or `headtts` |
| `APP_TTS_VOICE`      | the character's own                  | One voice for whoever is on screen. Unset, each character speaks as [VOICE-PIPELINE.md](docs/VOICE-PIPELINE.md#whose-voice) says for the mode. For any other avatar `local` uses the Piper voice `en_US-hfc_male-medium`, and `remote` and `headtts` send none, so the proxy's own `APP_TTS_VOICE` decides. `local` takes any id in vits-web's list; another name gets `en_US-hfc_male-medium` and a console warning. `pocket` does not read this |
| `APP_STT_REMOTE`     | `false`                              | `false` uses the browser's speech recognition, which is not on-device on Chromium. `true` sends speech to your proxy's Whisper server. See [Voice input and where the audio goes](#voice-input-and-where-the-audio-goes) |

The default `APP_TTS_MODE` is `browser` because it is the only mode that needs
nothing installed: a stock install speaks out of the box. `pocket`, `local`, `remote`
and `headtts` are quality upgrades you opt into. If you choose `pocket` and its server
cannot be reached, the app logs one warning and the avatar stays silent for the rest of
the session. The replies can still be read.

The browser can also ask an Ollama itself, without the proxy: start the web container with
`-e APP_LLM_PROVIDER=ollama -e APP_OLLAMA_URL=https://ollama.example.com -e APP_LLM_MODEL=gemma3:1b`.
That Ollama has to be within reach of the visitor's own computer and has to allow the address of the
page (`OLLAMA_ORIGINS`). Only the address of a Pocket TTS server cannot be set when the container
starts: build the image with `--build-arg VITE_POCKET_TTS_URL=https://pocket.example.com` and start
it with `APP_TTS_MODE=pocket`.

### Voice input and where the audio goes

Voice activity detection always runs in the browser. It decides when you are speaking; what turns the speech into
text depends on `APP_STT_REMOTE` (`VITE_STT_REMOTE` at build time).

- **`false`, the default: the browser's own speech recognition (`SpeechRecognition`). It is not on-device on
  Chromium.** On Chromium browsers such as Chrome, the recognizer streams the microphone audio to the browser
  vendor's speech service (Google's, for Chrome) to transcribe it, so your speech leaves your network even when the
  model and the voice are local. Other browsers handle it their own way, and a browser without `SpeechRecognition`,
  such as Firefox, has no voice input in this mode.
- **`true`: your own server.** The app never creates or starts the browser's recognizer. Each utterance the voice
  activity detector hears is posted as 16 kHz audio to the proxy's `/api/stt`, and the proxy sends it to the
  OpenAI-compatible transcription server at `APP_STT_URL` (default `http://host.docker.internal:8081`, model
  `APP_STT_MODEL`). The audio goes only where those two point. You need to run that server; the image does not
  include one. There are no interim captions: the text appears when the utterance has been transcribed.

Either way, each new message or utterance cancels the reply in progress, and so do **Stop** and a spoken "stop".
With **Interrupt by speaking** off, speech heard while the avatar is speaking is ignored. Turning the microphone off (**Stop** or the
**Mic** button) also drops what you have said that has not been sent as a message yet. Audio already posted for
transcription has left the browser; its text is discarded.

## Core Features

- **3D Avatar System**: VRM and glTF avatars with emotion and speech animation, and orbs
- **Scenes**: twelve places to walk about in, nine of them with a host, and orders in plain English ([SCENES.md](docs/SCENES.md))
- **LLM Integration**: Local (WebLLM, Ollama) and cloud backends
- **Voice Pipeline**: STT → LLM → TTS with viseme lip sync
- **WebXR Support**: AR/VR experiences via `@react-three/xr`
- **WebGPU Rendering**: In the vanilla client; the web and Vision Pro apps draw with WebGL

## How it fits together

Platform adapters collect text, speech and XR input; the shared conversation pipeline streams an agent response, then TTS, viseme timing and emotion drive the avatar renderer.

```mermaid
flowchart LR
  Input[Web, WebXR or visionOS input] --> Core[Shared conversation core]
  Core --> BFF[Optional Hono BFF]
  BFF --> Agent[Agent or LLM backend]
  Agent --> Speech[TTS and viseme timing]
  Speech --> Avatar[Three.js or native avatar renderer]
```

The services behind this, and what each platform draws, are in [docs/architecture.md](docs/architecture.md).

## License

This repository is public. Companion Avatar is free for noncommercial use under the [PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0). The full text is in [`LICENSE`](LICENSE); common questions are answered in the [License FAQ](docs/License-FAQ.md), or email support@companionintelligence.com.

The Companion avatars, the rooms and the recorded voices are our own, under the same license. The other bundled avatars, the animations and the props have their own terms, most of them from third parties; [NOTICE.md](NOTICE.md) credits each one. On 2026-11-14 the owner stated that Companion Intelligence has permission to redistribute them, and the desktop and Android apps ship them. That permission is Companion Intelligence's; it does not extend to reusing the files elsewhere.

> Required Notice: Copyright LifeScope INC, DBA Companion Intelligence (https://ci.computer)
