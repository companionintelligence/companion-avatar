# Companion Avatar desktop: store prep

Updated 2026-12-11 in the attached macos-store-prep-2026-12-10 worktree.
The local universal 0.2.0 direct-download app and DMG were signed, notarized, stapled, and accepted
by Gatekeeper. They have not been uploaded to a public release or submitted to a store.
Read the owner decisions at the end. Decision 5, which avatars, animations and props may ship, was
made on 2026-11-14: all of them (see Payload).

## Status

| Item | Status |
| --- | --- |
| Debug `.app` built from the existing `apps/web/dist` snapshot, web build skipped | Builds (exit 0) |
| `Info.plist` contains `NSMicrophoneUsageDescription` | Verified with PlistBuddy |
| Web bundle loads in the webview (`index.html`, JS and CSS fetched with 200) | Verified from inside the webview |
| React UI mounts in the webview (about 26 KB of DOM, 3D canvas present) | Verified from inside the webview |
| Pixels of the window show the UI | Not verified. The macOS session was locked at the last check, and every capture was blank (see Verified and not verified) |
| CSP `connect-src` allows `blob:` (embedded GLTF textures load through blob URLs) | Changed. Checked in a browser against the same policy |
| Window centred on the primary display (`center: true`) | Changed. Not shown to fix anything |
| `src-tauri/Entitlements.plist` wired as `bundle.macOS.entitlements` | Wired. Debug build passes. Unsigned debug builds do not carry it |
| `scripts/desktop-notarize.sh` | Signs, notarizes and staples direct-download builds; auto-selects one unambiguous Developer ID identity and accepts a notarytool Keychain profile. On LiamBook, `CompanionAvatarNotary` validated and the 0.2.0 universal app and DMG passed notarization, stapling and Gatekeeper |
| `scripts/macos-appstore.sh` | Added a separate universal, sandboxed .pkg path with profile, entitlement, app-signature and package-signature checks. A matching Mac App Store profile is still missing |
| Windows NSIS target and thumbprint from the environment | Written. `scripts/desktop-build-windows.mjs` env checks tested on macOS. No Windows build |
| Linux `deb` and `rpm` targets (AppImage dropped in v0.2.0) | Written in `src-tauri/tauri.linux.conf.json`. Built by `native-release.yml` on ubuntu-22.04, not on a local host |
| Icons | Validated: PNG sizes, ICNS and ICO structure, `iconutil` parses the ICNS |

## Current release readiness

| Route | Current state | Remaining gate |
| --- | --- | --- |
| Direct download | Local universal 0.2.0 app and DMG signed, notarized, stapled, and accepted by Gatekeeper on 2026-12-11. GitHub `production` exists and is restricted to `main`. | The local Developer ID cert is from the original authority, which stops signing on 2027-02-01. Obtain a G2 Developer ID certificate for ongoing releases. Add signing and notarization secrets to `production` if CI notarization is needed, then run a signed dry run. |
| Mac App Store | A separate local builder now configures App Sandbox, app/team entitlements, the embedded profile, a universal app, and a signed installer .pkg. The existing Apple Distribution and legacy Mac Installer Distribution identities are available on this Mac. | Create a Mac App Store Connect provisioning profile matching computer.ci.avatar; create a Mac app record/listing; then build, test sandbox behaviour and upload. |

The App Store Connect tab selected during the 2026-12-11 check was **Companion Scan**, iOS version
0.2.2. No App Store Connect changes were made from that page. Switch to the Companion Avatar app
record before creating its macOS listing; an iOS version for another app cannot be used for this
submission.

The Developer ID and Mac App Store routes use different certificates and packages. Apple does not require
notarization for apps distributed through the Mac App Store; its store review already performs equivalent
security checks. Direct downloads require notarization; the local 0.2.0 artifact has passed. See
[Apple's notarization requirements](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution)
and [Tauri's Mac App Store guide](https://v2.tauri.app/distribute/app-store/).

## Web runtime integration

1. **The WebXR emulator is already disabled in native shells.**
   `Scene3D.tsx` calls `createXRStore({ emulate: false })` when `isNativeShell()` detects Tauri or
   Capacitor. Confirm the desktop layout in runtime QA; no source change is outstanding for this
   item.
2. **Hosted chat and voice need a product decision.** `apiUrl()` in
   `packages/core/src/config/apiBase.ts` prefixes `VITE_API_BASE` when set. The public native release
   workflow intentionally builds without `VITE_API_BASE` or another server address, so it starts in
   demo mode and relative `/api/*` requests cannot reach a hosted BFF from `tauri://localhost`. If the
   Mac store build should include Companion-hosted chat and voice, set `VITE_API_BASE` to the public
   HTTPS BFF origin and verify its CORS allowlist for `tauri://localhost`. If it remains a demo and
   user-configured-server build, verify those promised paths and make the limitation clear in the
   listing. This setting must not contain API credentials.
3. No web change is needed for the CSP. The desktop CSP already allows `blob:` in `connect-src`.

## Distribution routes

| | Direct (macOS Developer ID, Windows NSIS, Linux packages) | Mac App Store | Microsoft Store |
| --- | --- | --- | --- |
| Package | `.app` (in a DMG if wanted), NSIS `.exe` and `.msi`, `.deb`, `.rpm` | `.pkg` from `productbuild`, sandboxed | MSIX (not verified here) |
| Signing | Developer ID Application, hardened runtime, notarized and stapled by `scripts/desktop-notarize.sh`. Authenticode for Windows via `WINDOWS_CERTIFICATE_THUMBPRINT` | Mac App Distribution/Apple Distribution for the app, a matching Mac App Store Connect provisioning profile, and Mac Installer Distribution for the `.pkg`. The older "3rd Party Mac Developer" names also work. App Sandbox required; notarization is not used | Partner Center signs MSIX for the store (not verified here) |
| Review | None by Apple or Microsoft. Gatekeeper and SmartScreen warn on unsigned or unnotarized builds | Apple App Review. Guideline 4.2 (Minimum Functionality) is a rejection risk for a plain web wrapper | Microsoft Store certification |
| Updates | Needs an updater and its own signing key (owner decision) | Store updates | Store updates |
| Fees | Not applicable | Apple program terms | Partner Center terms |

Current store rules and fees were not checked from this environment. Recheck the developer
agreements before any submission.

The GitHub pre-releases from `.github/workflows/native-release.yml` (v0.2.0 on) are the direct route
without signing: Windows NSIS and MSI not code-signed, macOS ad-hoc signed and not notarized, Linux
deb and rpm. Their release notes explain SmartScreen and Gatekeeper. The same workflow signs the macOS
app with `macos_signing=developer-id` (notarized and stapled) and the Windows installers with
`windows_signing=azure` ([docs/RELEASE-PIPELINES.md](../../docs/RELEASE-PIPELINES.md)). Those
installers are not Microsoft Store ready ([why](../../docs/RELEASE-PIPELINES.md#windows)).

## Payload: third-party avatar models

Measured 2026-11-02 from `apps/web/dist` (read-only):

- `du` reports 257 MiB (263,484 KiB) for the whole `dist` folder. That is the "about 257 MB"
  figure. In decimal units it is about 270 MB.
- 82 model files (`.glb`, `.vrm`, `.gltf`, `.bin`) total 244.9 MB (233.5 MiB).
- The 10 VRM files under `assets/avatars/vrm/` total 119.0 MB. `NOTICE.md` records their embedded
  terms: redistribution prohibited, author only, or no commercial use. Two are VRoid Hub terms.
- `assets/avatars/humgen-aria-02.vrm` (22.6 MB) is Companion Intelligence's, made with Human
  Generator 3D. The other GLB avatars total 51.4 MB. Twelve of them carry the glTF copyright
  "Ready Player Me": Ready Player Me Avatar Creator output, published under CC BY-NC 4.0.

Every desktop build copies all of `apps/web/dist` into the binary, so every build carries these
files.

On 2026-12-24 `assets/` had changed (sizes of the files; no desktop build was measured): 199.0 MB of avatars, of
which the VRMs are 129.5, the twelve Rocketbox avatars 45.1 and the thirteen Ready Player Me avatars
24.1. The 34.3 MB of props are no longer packed. `apps/web/dist` is 257.0 MB, or 178.9 MB zipped.

**Decided 2026-11-14: ship them.** The owner stated on 2026-11-14 that Companion Intelligence
has permission to redistribute the bundled avatars, animations and props, and decided that the
native builds include all of `assets/` as it is. The earlier rule for this track (no build leaves
the owner's machine until a slim store build leaves out the restricted models) is withdrawn, and no
slim build is needed. `NOTICE.md` credits every file with its author, source and licence.

## WebXR

WebXR is not available in WKWebView (macOS). The task brief assumes the same for WebView2 (Windows),
which is unverified here. The desktop shell does not change either. The web app's immersive mode
stays on the web. Inside the desktop webview the IWER emulator currently stands in for a Quest 3
headset (web-side change 1), so no real WebXR session is exercised. Do not claim XR support in a
store listing.

## Owner decisions

1. **Bundle identifier.** `computer.ci.avatar` is the identifier shipped by the v0.2.0 desktop app.
   Keep it for upgrade compatibility unless the Apple account shows it cannot be registered for the
   Mac App Store. Confirm the Mac app record and profile use this exact ID before the first store
   build; changing it later creates a separate app and data folder.
2. **Signing identities.** The local keychain has valid Developer ID Application and Apple
   Distribution identities. The Mac App Store builder also needs a valid Mac Installer Distribution
   identity for the same team. Add signing material to the GitHub `production` environment for CI;
   do not put certificates, passwords or API key contents in chat or source control.
3. **Notarization.** For local direct builds, store App Store Connect API key credentials in the
   Keychain with `xcrun notarytool store-credentials` and set `APPLE_NOTARY_PROFILE`. For GitHub,
   set `APPSTORE_API_KEY_ID`, `APPSTORE_API_ISSUER_ID` and
   `APPSTORE_API_PRIVATE_KEY_BASE64` as environment secrets. The workflow also supports Apple ID
   and app-specific-password secrets, but the API key route is preferred.
4. **Licence.** The repository licence is PolyForm Noncommercial 1.0.0, which restricts commercial
   use. Decide whether store distribution is allowed under it, paid or free, or whether a separate
   store licence is needed.
5. **Third-party models.** Decided 2026-11-14. The owner stated that Companion Intelligence has
   permission to redistribute the bundled avatars, animations and props, so every native build ships
   all of `assets/` as it is. The files' own embedded terms (for the 10 VRMs: no redistribution, or
   no commercial use) are kept in `NOTICE.md` as credit, beside that permission.
6. **Updates.** Decide whether direct builds ship an updater. Tauri's updater needs a signing key that
   the owner generates and holds.
7. **Privacy and export compliance.** `NSMicrophoneUsageDescription` is already in `Info.plist`.
   The Mac plist now declares `ITSAppUsesNonExemptEncryption=false`: the source audit found the
   browser's `crypto.getRandomValues` call for random IDs, but no custom encryption implementation;
   network encryption uses the system HTTPS/TLS stack. Confirm this classification in App Store
   Connect's export-compliance flow when submitting, and complete microphone privacy answers.
8. **Store review risk.** Apple Guideline 4.2 (Minimum Functionality) can reject an app that mainly
   wraps a website. The shell currently adds link handling and microphone access; Chat/voice runtime
   configuration still needs verification. Confirm the Mac app's native value, test it under the
   sandbox, and prepare real Mac screenshots before submitting.
9. **Web runtime.** Native shells already disable the WebXR emulator. Decide whether the store build
   includes Companion-hosted chat and voice: the current public release workflow omits `VITE_API_BASE`
   and starts in demo mode. Set a public HTTPS BFF origin only if those hosted features are part of
   this release, and verify CORS and the store build at runtime.

## Mac App Store setup

1. Create or confirm a Mac app record in App Store Connect for bundle ID computer.ci.avatar. The
   currently open Companion Avatar record is iOS App Version 1.0, not a macOS version. If the Mac
   bundle ID is already registered to another app or unavailable, decide the final ID before making
   a profile.
2. In Certificates, Identifiers & Profiles, create a Mac App Distribution certificate and a
   Mac App Store Connect provisioning profile for that explicit bundle ID. Create a
   Mac Installer Distribution certificate too. Import both certificates, including private keys,
   into the build Mac's login keychain.
3. Save the profile outside Git or at the ignored default
   apps/desktop/src-tauri/MacAppStore.provisionprofile.
4. Choose a new numeric build number for every upload. Run the preflight with
   MACOS_APPSTORE_BUILD_NUMBER=1 pnpm run build:appstore -- --check; replace 1 with a value newer
   than the latest uploaded build.
5. Build with MACOS_APPSTORE_BUILD_NUMBER=<new number> pnpm run build:appstore. The script checks
   the profile, bundle ID, signing team, App Sandbox entitlements and universal architectures, then
   writes src-tauri/target/appstore/Companion-Avatar-<number>.pkg.
6. Install and exercise the signed app under its sandbox. Then use Transporter or App Store Connect
   to upload the .pkg; wait for processing, attach the build to the Mac version, finish metadata,
   privacy/export-compliance answers, screenshots, age rating and pricing, then submit for review.
   The script does not upload or submit.

For a local direct build, create a Keychain profile once (replace placeholders locally; never paste a
private key or password into chat):

    xcrun notarytool store-credentials CompanionAvatarNotary \
      --key /secure/path/AuthKey_<KEY_ID>.p8 --key-id <KEY_ID> --issuer <ISSUER_ID>
    APPLE_NOTARY_PROFILE=CompanionAvatarNotary scripts/desktop-notarize.sh --check

The notary script auto-selects the only valid Developer ID Application identity. If the keychain has
more than one, set APPLE_SIGNING_IDENTITY. For CI, create the GitHub production environment and set
APPLE_CERTIFICATE (base64 PKCS#12), APPLE_CERTIFICATE_PASSWORD, APPSTORE_API_KEY_ID,
APPSTORE_API_ISSUER_ID and APPSTORE_API_PRIVATE_KEY_BASE64. Use a Developer ID Application
certificate for direct downloads; a Mac App Distribution certificate or provisioning profile cannot
replace it.

## Commands

From `apps/desktop`:

```sh
pnpm exec tauri build --debug --bundles app --config '{"build":{"beforeBuildCommand":""}}'   # debug .app, web bundle not rebuilt
scripts/desktop-notarize.sh --check                                                         # environment check only, nothing signed
scripts/desktop-notarize.sh "src-tauri/target/release/bundle/macos/Companion Avatar.app"    # sign, notarize, staple (needs owner credentials)
node scripts/desktop-build-windows.mjs                                                      # Windows NSIS and MSI, on Windows, needs WINDOWS_CERTIFICATE_THUMBPRINT
pnpm exec tauri build --bundles deb,rpm                                                     # Linux, on Linux (not run here)
```

`scripts/desktop-notarize.sh --check` now auto-selects the single valid Developer ID identity on
this Mac and reports that notary credentials are missing. It does not print values or sign anything
in check mode.

## Verified and not verified

Verified on the macOS build host:

- The debug `.app` builds from the existing `apps/web/dist` snapshot. `beforeBuildCommand` is
  overridden to an empty string, and the log shows no web build step.
- The bundle's `Info.plist` has `NSMicrophoneUsageDescription`, `CFBundleIdentifier`
  `computer.ci.avatar`, `LSMinimumSystemVersion` 12.0 and `LSApplicationCategoryType`
  `public.app-category.productivity`.
- The binary embeds the web bundle. Inside the webview, `tauri://localhost/index.html`, the module,
  the stylesheet and `/config.json` all return 200 (the last with an HTML fallback, which the app
  treats as no runtime config). The React tree mounts.
- The icon set is well formed (see Status).
- `desktop-notarize.sh` exits 2 without signing when configuration is missing or the identity is not in the keychain.
- `desktop-build-windows.mjs` exits 2 when the thumbprint is missing or malformed.
- The `tauri.windows.conf.json` and `tauri.linux.conf.json` keys exist in the Tauri CLI config schema.

Not verified:

- **Pixels in the window.** The macOS session was locked at the last check
  (`CGSSessionScreenIsLocked` = `Yes`). In the runs that were probed, WebKit reported the page as
  hidden (`document.visibilityState` was `hidden`, `requestAnimationFrame` did not run) and painted
  nothing. The app is not known to be at fault. Repeat the check from an unlocked session: launch
  `Companion Avatar.app` from `src-tauri/target/debug/bundle/macos/`, keep the window on screen and
  in front, and take a screenshot.
- Windows and Linux builds. There is no Windows or Linux host here.
- The local universal 0.2.0 app and DMG passed Developer ID signing, Apple's notarization, stapling,
  Gatekeeper assessment, universal-architecture inspection, and `hdiutil verify`. This does not verify
  the Mac App Store package or end-user runtime behaviour.
- Mac App Store sandbox behaviour under a real signature. The entitlements were checked only by
  ad-hoc signing a scratch copy.
- WebXR in WKWebView or WebView2.
- Chat and voice against a hosted BFF. Not tested; the public build intentionally starts in demo mode
  without `VITE_API_BASE` (see Web runtime integration).
- Store acceptance by Apple or Microsoft.
