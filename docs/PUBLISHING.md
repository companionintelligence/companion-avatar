# Publishing Companion Avatar

> For June use the [current release rehearsal](RELEASE-JUNE.md) and [distribution matrix](RELEASE-MATRIX.md). The dates and completed releases in this older record apply only to those versions.

Where each build goes, what is ready, and what only the owner can supply. Nothing in this repository
signs with a release key, notarizes, uploads or submits anything on its own: every step below that
does is a person running a command or a workflow with their own credentials. Store status was checked
on 2026-12-09 against `main` at `9877d8a`; the GitHub release rows were refreshed on 2026-12-14.
The iOS store build was prepared in the 2026-12-09 release worktree.
[DEVICE-QA.md](DEVICE-QA.md) says what was run on devices.

Store-by-store detail that predates this page stays where it is:
[apps/desktop/STORE-PREP.md](../apps/desktop/STORE-PREP.md),
[apps/mobile/STORE-PREP-IOS.md](../apps/mobile/STORE-PREP-IOS.md),
[apps/mobile/STORE-PREP-ANDROID.md](../apps/mobile/STORE-PREP-ANDROID.md) and
[store-readiness.md](store-readiness.md).

The manual release workflows, their dry-run defaults and the secrets they read are in
[RELEASE-PIPELINES.md](RELEASE-PIPELINES.md).

## Channels

| Channel | What ships | Built by | Ready | Missing |
| --- | --- | --- | --- | --- |
| GitHub pre-release | Windows NSIS and MSI, macOS dmg, Linux deb and rpm, Android APK, notices, `SHA256SUMS.txt` | `native-release.yml` and manual release assembly | [v0.3.0](https://github.com/companionintelligence/Companion-Avatar/releases/tag/v0.3.0) is published (2026-12-14) | Windows and Linux unsigned; Android APK uses a temporary key. The release notes record how the assets were assembled and checked |
| macOS, direct | dmg, Developer ID signed, notarized, stapled | `apps/desktop/scripts/desktop-notarize.sh`, or `native-release.yml` with `macos_signing=developer-id` | v0.3.0 universal DMG signed, notarized and stapled ([release](https://github.com/companionintelligence/Companion-Avatar/releases/tag/v0.3.0)) | New releases still require a Developer ID identity and notary credentials |
| Mac App Store | Sandboxed `.pkg` | [Mac build helper](../apps/desktop/STORE-BUILDS.md#mac) | Separate local preflight for Store and TestFlight | Confirm app identity, profile, sandbox and review eligibility |
| iOS | App Store or TestFlight build | `apps/mobile/scripts/ios-store-build.sh` | 1.2, build 504004, has been in the App Store for iPhone and iPad since December 21, 2026 | A signed build of 1.3, its texts and screenshots, and the review |
| Google Play | `.aab` | `apps/mobile/scripts/android-release.sh` | Release AAB and APK build, sign, pass the 16 KB check ([DEVICE-QA.md](DEVICE-QA.md)) | Upload keystore, Play App Signing, listing, data safety form, privacy policy |
| Windows, direct | NSIS `.exe` and `.msi`, Authenticode signed | `native-release.yml` with `windows_signing=azure`, or `apps/desktop/scripts/desktop-build-windows.mjs` on Windows | CI builds both unsigned | Azure Artifact Signing or a code-signing certificate (`WINDOWS_CERTIFICATE_THUMBPRINT`); without either SmartScreen warns |
| Microsoft Store | MSIX candidate | [Windows workflow](../.github/workflows/windows-store.yml) | Manifest fixture checked | Partner Center identity, Windows build, WACK and flight |
| Snap Store | `avatar-companion` snap, strict confinement | `snap-build.yml` | `snap/snapcraft.yaml` written and checked against the app. **Never built**: `snapcraft` does not run on macOS, so the first build is the workflow. The name `avatar-companion` was free on 2026-11-24 | `snapcraft register`, store credentials as a secret, a first build and a run on a real desktop |
| Homebrew | Cask `avatar-companion` in `companionintelligence/homebrew-tap` | `package-manifests.yml` | v0.3.0 has a notarized macOS DMG; no new cask publication is verified here | Generate the v0.3.0 cask from its checksums, test installation and submit it for review |
| Scoop | `avatar-companion.json` in `companionintelligence/scoop-bucket` | `package-manifests.yml` | Manifest generated, valid against Scoop's schema | A run on Windows (never installed); the unsigned installer will trip SmartScreen |
| winget | Three YAML files, a pull request to `microsoft/winget-pkgs` | `package-manifests.yml` | Files generated, valid against the winget 1.10.0 schemas | `winget validate` and a sandbox install on Windows, then the pull request |
| deb, rpm | The CI packages, downloaded from the release | `native-release.yml` | Built and inspected by CI | No apt or dnf repository hosts them |

Not prepared: Chocolatey and the AUR. A Flatpak can be built for a local repository
([STORE-BUILDS.md](../apps/desktop/STORE-BUILDS.md)).

## Cut a release

1. Raise the version in every place that carries one. They must agree, and the release workflow fails
   when the tag disagrees with the first two:
   `apps/desktop/src-tauri/tauri.conf.json`, `apps/mobile/android/app/build.gradle` (`versionName`, and
   `versionCode`, which must go up for every build installed over an earlier one), then
   `apps/desktop/src-tauri/Cargo.toml`, `apps/desktop/package.json`, `apps/mobile/package.json` and
   `snap/snapcraft.yaml` (a test fails if the snap differs from the desktop version).
   The iOS version is separate: `MARKETING_VERSION` and `CURRENT_PROJECT_VERSION` in
   `apps/mobile/ios/App/App.xcodeproj/project.pbxproj`. `release/candidate.json` has all of them, and
   `node apps/mobile/scripts/check-release.mjs` fails when one disagrees. Every upload needs a build number
   above the last one of any Apple platform: iPhone and iPad 1.2 has 504004, the Mac draft 504005.
   `ios_version` in `mobile-release.yml` is required for TestFlight uploads.
2. Run `pnpm test`, `pnpm lint` and the shells' tests: `pnpm --filter @ci-avatar/desktop test:native`
   and `pnpm --filter @ci-avatar/mobile test:native`.
3. Dispatch the release with `publish=true`; without it the run is a dry run. It refuses a tag that
   exists, builds every installer from one commit and publishes a pre-release:

   ```bash
   gh workflow run native-release.yml --repo companionintelligence/Companion-Avatar \
     --ref main -f tag=vX.Y.Z -f android_signing=auto -f publish=true
   ```

   `-f macos_signing=developer-id` and `-f windows_signing=azure` sign the desktop installers
   ([RELEASE-PIPELINES.md](RELEASE-PIPELINES.md#secrets)).

4. Render the package-manager files from that release's checksums. Add `-f macos_notarized=true` only
   when the macOS app really was notarized:

   ```bash
   gh workflow run package-manifests.yml --repo companionintelligence/Companion-Avatar \
     --ref main -f tag=v0.3.0
   ```

   The files are in the run's `package-manifests-v0.3.0` artifact. To render them without GitHub:
   `node scripts/package-manifests.mjs --tag v0.3.0 --sums SHA256SUMS.txt --out manifests`.
5. Build the snap, and publish only after a person has tried the artifact:

   ```bash
   gh workflow run snap-build.yml --repo companionintelligence/Companion-Avatar --ref main
   ```

## Each channel

### macOS

`pnpm --filter @ci-avatar/desktop build` produces `Companion Avatar.app` and the dmg under
`apps/desktop/src-tauri/target/release/bundle/` (with the Rust that `src-tauri/rust-toolchain.toml` pins). Add
`--target universal-apple-darwin` for the build that runs on Apple silicon and Intel, as CI does; it lands
under `apps/desktop/src-tauri/target/universal-apple-darwin/release/bundle/`. Then
`apps/desktop/scripts/desktop-notarize.sh "<path to the .app>"` signs, notarizes and staples it. Run
it with `--check` first. It never uploads to a store and never prints a credential. In CI,
`native-release.yml` with `macos_signing=developer-id` signs, notarizes and staples both the app and its
disk image.

The Mac App Store is a different build (sandboxed, signed with the Apple Distribution identity,
packaged with `productbuild` into a `.pkg` signed by an installer identity, which the build Mac has) and
uses [macos-appstore.sh](../apps/desktop/scripts/macos-appstore.sh). Test the sandbox and native features before review.

### iOS

```bash
VITE_XR_PACKAGE=mobile pnpm --filter @ci-avatar/mobile build:web:store
pnpm --filter @ci-avatar/mobile sync:ios
IOS_BUILD_NUMBER=<new integer> IOS_VERSION=1.3 APPLE_TEAM_ID=<10 characters> \
  IOS_PROFILE_NAME="<installed App Store profile>" apps/mobile/scripts/ios-store-build.sh signed
```

`sync:ios` copies the web build into the project and writes the third-party notices the app carries.
The store script writes a signed `.xcarchive` and an exported `.ipa` under
`apps/mobile/ios/DerivedData/store/`. `signed` never uploads; `upload` additionally needs an App Store
Connect API key. For an already signed build, Xcode Organizer can upload it after the archive is
opened in Xcode and the Apple Account is signed in. Run `apps/mobile/scripts/ios-archive.sh --unsigned`
for a separate compile-only check that needs no team. The bundle ID
`com.companionintelligence.avatar` is the live app's and cannot change.

A store build needs `VITE_API_BASE` set to the production proxy, and that proxy must list
`capacitor://localhost` in `APP_ALLOWED_ORIGINS`, or the app cannot reach it (finding 2 in
[DEVICE-QA.md](DEVICE-QA.md)). A user can point the app at their own proxy in Settings; chat,
speech output, transcription and talk all follow that address, and their proxy needs the same
origin listed. Left unset (`api_base` in `mobile-release.yml`), the app starts in demo mode. Which of
the two the store build is decides the App Privacy answers ([STORE-PREP-IOS.md](../apps/mobile/STORE-PREP-IOS.md#what-leaves-the-device)).
Either way the app asks before anything typed or said goes to a server, and Report sends to the proxy
the app chats with.

### Android

```bash
VITE_XR_PACKAGE=mobile pnpm --filter @ci-avatar/mobile build:web:store
pnpm --filter @ci-avatar/mobile exec cap sync android
pnpm --filter @ci-avatar/mobile run notices
KEYSTORE_PATH=... KEYSTORE_PASSWORD=... KEY_ALIAS=... KEY_PASSWORD=... apps/mobile/scripts/android-release.sh
```

That builds `app-release.aab`, which is what Google Play takes (the APK exceeds Play's APK size cap), and
`app-release.apk`, then checks 16 KB page alignment. Without the four variables the outputs are
unsigned and Play rejects them. Start on the internal testing track and read the pre-launch report.
The upload key stays outside the repository; enrol the app in Play App Signing so Google holds the
signing key. `mobile-release.yml` builds the same two files and can upload the bundle to the internal
testing track.

### Windows

For Microsoft Store MSIX preparation use the [dedicated packaging instructions](../apps/desktop/STORE-BUILDS.md). The following applies to direct installers.

CI builds the unsigned installers, and `native-release.yml` with `windows_signing=azure` signs them
with Azure Artifact Signing (the installers only, not the executable inside). To sign on your own, run
`node apps/desktop/scripts/desktop-build-windows.mjs` on a Windows machine with the certificate
installed and `WINDOWS_CERTIFICATE_THUMBPRINT` set. The Microsoft Store takes an `.exe` or `.msi` as a
Win32 app, so no MSIX is needed, but the workflow's installers do not yet meet its requirements
([RELEASE-PIPELINES.md](RELEASE-PIPELINES.md#windows)); that route has not been tried.

### Snap

1. `snapcraft register avatar-companion` (the owner's Snap Store account).
2. Export credentials scoped to this snap and channels, and store them as the repository secret
   `SNAPCRAFT_STORE_CREDENTIALS`:
   `snapcraft export-login --snaps avatar-companion --channels edge,beta --acls package_access,package_push,package_release credentials.txt`.
3. Run `snap-build.yml` with `publish` left at `none`, download the `avatar-companion-snap` artifact,
   and try it on a desktop: `sudo snap install --dangerous ./avatar-companion_*.snap`, then
   `snap connect avatar-companion:audio-record` for the microphone.
4. Run it again with `-f publish=edge`. Add required reviewers to the `snap-store` environment in the
   repository settings if the upload should wait for a person.
5. Change `grade: devel` to `grade: stable` in `snap/snapcraft.yaml` before releasing to candidate or
   stable: the store refuses a `devel` snap there.

The snap builds from source inside snapcraft's build environment, which needs network access, so a
Launchpad remote build cannot produce it. It targets `amd64`; adding `arm64` needs an arm64 runner.

### Homebrew, Scoop and winget

Copy the generated files into place, review them, and open a pull request in each repository:

| File | Goes to |
| --- | --- |
| `homebrew/Casks/avatar-companion.rb` | `Casks/` in `companionintelligence/homebrew-tap`, after generating the v0.3.0 cask from its release checksums and testing installation. |
| `scoop/avatar-companion.json` | The root of `companionintelligence/scoop-bucket`, beside the other manifests. |
| `winget/CompanionIntelligence.AvatarCompanion*.yaml` | `manifests/c/CompanionIntelligence/AvatarCompanion/<version>/` in a fork of `microsoft/winget-pkgs`. |

On Windows, check the winget files with `winget validate --manifest <folder>` and install them
locally from the folder before the pull request. Scoop installs the manifest with
`scoop install .\avatar-companion.json`. Both use the NSIS installer, which installs for the current
user, and neither has been run.

## Owner decisions

- **Bundle identifier.** The desktop app's `computer.ci.avatar` is provisional. Changing it later moves
  the app's data folder, so decide before any signed or store build.
- **Licence.** The repository is PolyForm Noncommercial 1.0.0. Whether a free store listing is allowed
  under it is a counsel question, and it applies to every channel above.
- **Notarization credentials.** An App Store Connect API key is preferred to an Apple ID password.
- **`capacitor://localhost`.** Should the proxy allow the iOS app's origin by default, as it does
  Android's and the desktop's? Today its tests require the refusal.
- **Updates.** Direct downloads have no updater; Tauri's needs a signing key the owner generates.
- **Privacy policy.** The apps link `https://ci.computer/privacy/companion-avatar` and
  `https://ci.computer/support` from Settings (`SettingsPanel.tsx`); the policy page must be live before a
  submission. The store privacy answers for microphone use, chat text sent to the proxy and Companion
  account sign-in.
- **Reports.** Report sends to the proxy the app chats with, so a report reaches Companion Intelligence
  only from a store build with a server of its own. Google Play asks for in-app flags that reach the
  developer.
- **Rules for AI companions.** What the app says of itself, and to somebody in danger, is on its
  [safety page](https://opencompanion.org/safety/). Which laws apply where, and whether a store build needs an age
  check, is a question for counsel.
- **Snap confinement.** Strict, as written, needs the microphone connected by hand until the store grants
  auto-connection for `audio-record`.
