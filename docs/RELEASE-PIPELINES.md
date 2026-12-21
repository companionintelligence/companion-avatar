# Release pipelines

The manual workflows that build this repository's apps for the stores and for direct download, and
what the owner has to supply before they sign or upload. Channel status and runbooks are in
[PUBLISHING.md](PUBLISHING.md). Store dates below were checked on 2026-12-04.

## Candidate rehearsal

Start with [June](RELEASE-JUNE.md) and the [full matrix](RELEASE-MATRIX.md). Run [june-candidate.yml](../.github/workflows/june-candidate.yml) on a reviewed candidate ref. The workflow retains checksums and simulated viewport evidence for seven days. Only use synthetic input. Treat every Actions artifact as visible to repository readers. The [dedicated MSIX job](../.github/workflows/windows-store.yml) uses Partner Center identity variables. [Vision Pro](../apps/vision-pro/APP_STORE_PUBLISHING.md) uses its own WebSpatial packaging process.

### June release inputs

The proposed tag is `v1.2.0-rc.2`. Use [candidate.json](../release/candidate.json) and the [native consistency tests](../apps/mobile/tests/release-candidate.test.mjs) to check Apple version 1.2 and build 504004 before signing. Apple queued the iOS 1.2 submission for review on December 20, 2026. The new version replaced the 1.1 draft and retained manual release. Check review status before shipping. The Mac App Store draft subsequently used 504005 in a separate staging checkout. Reserve a fresh build number before another upload.

The [camera check](../scripts/check-camera-menu.mjs) switches all five framings at five window widths in WebKit and Chromium. It verifies clearance for the camera icon, a readable label, a 44-pixel target and a working 3D canvas without a hidden error button. Investigate failed checks before capturing the listing. Record the engine and operating system when reviewing screenshots.

Set the **public** Avatar project address in `XR_SENTRY_DSN` only where approved. Keep Sentry access tokens out of Vite inputs. [Consent checks](TESTING-PIPELINE.md#diagnostics-and-consent) run with mocked network traffic under a synthetic address. They cannot attest to the installed binary or hosted operator. [Release diagnostics](operations/error-reporting.md) must match the deployed privacy notice.

| Route | Build input and check |
|---|---|
| [Pages](../.github/workflows/pages-deploy.yml) | `APP_PROXY_URL` supplies the operator route. Without it the workflow omits the XR address. Check the final Pages output after public configuration is generated. |
| [Web container](../.github/workflows/docker-publish.yml) | Build the public project address into the browser bundle. Validate the paired proxy’s permission endpoint from the web origin before promoting new digest pins. |
| [iOS and Android](../.github/workflows/mobile-release.yml) | Use the mobile store build with `VITE_XR_PACKAGE=mobile`. The optional API base adds an operator check. Confirm that both signed artifacts contain the correct web payload. |
| [Desktop](../.github/workflows/native-release.yml) and [MSIX](../.github/workflows/windows-store.yml) | Use `VITE_XR_PACKAGE=desktop`. Verify the payload embedded in Tauri, especially if platform packaging triggers another web build. |
| [Vision Pro](../apps/vision-pro/APP_STORE_PUBLISHING.md) | Supply `XR_SENTRY_DSN` to the wrapper for the `vision` channel. Check hosted content and the exported IPA separately. |

For a desktop-only rehearsal, select `android_signing=skip`. Use [mobile-release.yml](../.github/workflows/mobile-release.yml) to prepare both the APK and the AAB for mobile review. The direct APK job downloads `android-web-dist` from the mobile build. The desktop job uses the separate `web-dist` artifact. The [package check](../apps/mobile/scripts/check_payload.py) compares every shipped web file against the selected build before collecting the APK and AAB or uploading a signed iOS archive. It also checks the license and third-party notices. The Mac App Store script verifies a private copy of the web build so both CPU architectures use the same files.

## Dry run by default

The following distribution workflows require manual dispatch. Their defaults leave store uploads and publication off. Actions are pinned to commits and
inputs reach scripts only through the environment (`scripts/release-workflows.test.mjs` checks the
build and release workflows below, except `package-manifests.yml`). Asking for signing or an upload
whose secrets are missing still builds, and the run says why. A publishing `native-release.yml` run that
cannot sign as asked publishes nothing.

| Platform | Workflow | By default | With the inputs and secrets |
| --- | --- | --- | --- |
| Android, Google Play | `mobile-release.yml` | `.aab` and `.apk` signed with a throwaway key | Signed with the upload key; the internal testing track, as a draft or released to testers |
| iOS | `mobile-release.yml` | Unsigned Release archive | App Store `.ipa`; TestFlight |
| macOS direct download | `native-release.yml` | Ad-hoc signed universal `.dmg` | Developer ID signed, notarized and stapled |
| Mac App Store | `apps/desktop/scripts/macos-appstore.sh` | Not built by the GitHub release workflow | Sandboxed universal app in a Mac Installer Distribution-signed `.pkg`; upload with Transporter |
| Windows | `native-release.yml` | Unsigned NSIS and MSI | The two installers signed with Azure Artifact Signing; [not Microsoft Store ready](#windows) |
| Linux | `native-release.yml` | Unsigned `.deb` and `.rpm` | The same |
| Android, direct | `native-release.yml` | `.apk` signed with a throwaway key | Signed with the upload key |
| Snap | `snap-build.yml` | `.snap` attached to the run | Released to a Snap Store channel |
| Homebrew, Scoop, winget | `package-manifests.yml` | Manifests rendered from a published release | |

`native-build.yml` builds unsigned desktop installers, a debug APK (checked for 16 KB pages) and an iOS
Simulator app for QA.

## Run them

```bash
repo=companionintelligence/Companion-Avatar
gh workflow run mobile-release.yml --repo $repo --ref main                   # dry run, both phone apps
gh workflow run mobile-release.yml --repo $repo --ref main -f platforms=android \
  -f android_signing=throwaway
gh workflow run mobile-release.yml --repo $repo --ref main -f platforms=ios \
  -f ios_version=1.2 -f build_number=504004 -f testflight_upload=false
gh workflow run native-release.yml --repo $repo --ref main -f tag=v1.2.0-rc.2 \
  -f android_signing=skip -f publish=false
gh workflow run snap-build.yml --repo $repo --ref main
```

Both phone apps carry `THIRD-PARTY-NOTICES.txt` and `LICENSE.txt`, in `assets/licenses/` on Android and
`public/licenses/` on iOS. The iOS list covers the web app's packages, the asset credits, Capacitor's
iOS runtime and the Cordova framework it ships, and both iOS archive scripts (`ios-store-build.sh` and
the local `ios-archive.sh`) refuse a web bundle without it. Inspect Licences and notices on the iOS build during the reviewer walkthrough.

Each workflow file starts with its inputs. Build numbers default to [candidate.json](../release/candidate.json). Verify uniqueness in both stores before selecting a new one. A TestFlight upload from `mobile-release.yml` needs `ios_version`.
TestFlight uploads go through `xcodebuild` with an App Store Connect API key, not `altool`, and nothing
is submitted for review. Play uploads go to the internal track only.

## Secrets

| Secret | Used by | What it holds |
| --- | --- | --- |
| `AVATAR_KEYSTORE_BASE64`, `AVATAR_KEYSTORE_PASSWORD`, `AVATAR_KEY_ALIAS`, `AVATAR_KEY_PASSWORD` | `mobile-release`, `native-release` | The Play upload keystore, base64, and its passwords |
| `PLAY_SERVICE_ACCOUNT_JSON` | `mobile-release` upload (`production` environment) | A Google Play service account allowed to release `com.companionintelligence.avatar` to testing tracks |
| `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD` | `mobile-release`, `native-release` macOS | A base64 `.p12`. The store builds need an Apple Distribution identity. macOS needs a Developer ID Application identity from Apple's G2 authority: give the `production` environment its own pair, since an environment secret overrides the repository's |
| `APPLE_TEAM_ID` | The Apple jobs | The 10-character team ID |
| `APPLE_PROVISIONING_PROFILE_BASE64` | `mobile-release` iOS | An App Store profile for `com.companionintelligence.avatar` |
| `APPSTORE_API_KEY_ID`, `APPSTORE_API_ISSUER_ID`, `APPSTORE_API_PRIVATE_KEY_BASE64` | TestFlight uploads, macOS notarization | An App Store Connect API key |
| `APPLE_ID`, `APPLE_PASSWORD` | macOS notarization, instead of the API key | An Apple ID and an app-specific password (with `APPLE_TEAM_ID`) |
| `APPLE_SIGNING_IDENTITY` | macOS, optional | The identity to sign with, else the certificate's first |
| `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_SUBSCRIPTION_ID`, `AZURE_SIGNING_ENDPOINT`, `AZURE_SIGNING_ACCOUNT`, `AZURE_CERTIFICATE_PROFILE` | `native-release` Windows (`production` environment) | Azure Artifact Signing, with a federated credential for `environment:production`; the names Companion-Hub uses |
| `SNAPCRAFT_STORE_CREDENTIALS` | `snap-build` publish | `snapcraft export-login` output ([PUBLISHING.md](PUBLISHING.md#snap)) |

macOS and Windows signing and the Play upload run in the `production` environment, and the Snap release
in `snap-store`: add required reviewers to both. Android keystore signing and the iOS signing and
TestFlight job name no environment and read repository secrets
(`scripts/release-workflows.test.mjs` holds which job uses which).

## The proxy address

`api_base` (in `mobile-release.yml`) is the public HTTPS address of the proxy, built in as
`VITE_API_BASE`; without it the apps start in demo mode and users point them at a server in Settings.
The iOS app needs `capacitor://localhost` in the proxy's `APP_ALLOWED_ORIGINS`. `mobile-release.yml`
sends both mobile origins' preflight to the proxy, and an upload is refused when it fails
([preflight tests](../scripts/store-api-base.test.mjs)). This tests `/api/chat`. Also verify `GET /api/config/telemetry` from both origins if an operator is configured. Without an operator, explicitly labeled mobile packages can still offer local opt-in to the fixed error codes.

## Windows

The [separate MSIX route](../apps/desktop/STORE-BUILDS.md) requires a Windows SDK runner and a reserved identity. The caveats below apply to the direct installer route.

`windows_signing=azure` signs the finished `.msi` and setup `.exe` and nothing inside them, so the app's
own executable stays unsigned. **The output is not Microsoft Store ready.** For an MSI or EXE app the
Store wants the installer and every executable (PE) file in it signed, a silent install, and an
installer that downloads nothing while it runs
([Microsoft's requirements](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msi/app-package-requirements),
read on 2026-12-04). These installers also fetch the WebView2 runtime when a PC lacks it (Tauri's
default, `downloadBootstrapper`), where Tauri's
[Store guide](https://v2.tauri.app/distribute/microsoft-store/) asks for `offlineInstaller`. A Store
build needs the executable signed while Tauri bundles it (`bundle.windows.signCommand`, which means the
signing credentials in the job that bundles) and a configuration with the offline installer. Neither is
set up.

## Dates

- From April 2027, App Store uploads need the iOS 27 SDK, and iOS apps a deployment target of 15 or
  later (the project's is 15.0). Pick Xcode 27 with `xcode_version` (for example `27.0`): a version
  starting 27 runs the iOS job on GitHub's `xcode-27` runner, since `macos-26` has Xcode 26 only. On
  2026-12-04 [that image](https://github.com/actions/runner-images/blob/main/images/macos/xcode-27-arm64-Readme.md)
  listed Xcode 27.0, 27.1 (its default) and 27.2. No run here has used it yet.
- Developer ID certificates from Apple's previous authority stop signing on 2027-02-01. The signing
  steps print the certificate's issuer and warn when a Developer ID certificate is not from the G2
  authority (`scripts/apple-signing-issuer.test.mjs`).
- From 2027-02-01 Google Play refuses updates without 16 KB page support. The Android builds check zip
  and ELF alignment and fail otherwise (`apps/mobile/tests/check-16kb.test.mjs`).
