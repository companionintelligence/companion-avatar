# June desktop builds

Use a clean checkout. The [candidate](../../release/candidate.json) coordinates the desktop installers, Snap, Android and Apple versions. The Windows workflow validates the requested version before building.

```bash
node apps/mobile/scripts/check-release.mjs
pnpm install --frozen-lockfile
pnpm --filter @ci-avatar/desktop test:native
pnpm exec vitest run scripts/distribution-config.test.mjs
```

The check is read-only. The optional [desktop staging helper](scripts/store-version.mjs) changes only the five desktop and Snap files. A new release also needs coordinated changes to the manifest and mobile projects before the gate will pass.

Before embedding the web app, the Mac, Windows and Snap builders run [store-payload.mjs](scripts/store-payload.mjs). It checks June's model and animation file, all 11 tour clips, every other line that a host is [recorded saying](../../docs/VOICE-PIPELINE.md#recorded-lines), the lip-sync, voice and model credits, and selected private QA markers. See [store.test.mjs](tests/store.test.mjs). The check cannot prove live speech or detect every private endpoint. Inspect the packaged app's network requests during device testing.

## Mac

For direct downloads, select the full fingerprint of a valid Developer ID Application certificate with `APPLE_SIGNING_IDENTITY` when renewing certificates leaves duplicate names. Run `apps/desktop/scripts/desktop-notarize.sh --check` with a configured notary profile. This only checks local prerequisites. See [identity tests](tests/store.test.mjs).

The Mac App Store build uses the shared `com.companionintelligence.avatar` listing with iOS and visionOS. Direct Mac downloads keep `computer.ci.avatar`. The two apps use separate containers. Check settings on each separately. From the staged repo, supply a new numeric build number and run one preflight.

```bash
# App Store with unrestricted entitlements only
pnpm --filter @ci-avatar/desktop run build:appstore --check --store-only

# TestFlight or App Store with a matching Mac distribution profile
pnpm --filter @ci-avatar/desktop run build:appstore --check --profile "$MACOS_APPSTORE_PROFILE_PATH"
```

Before the preflight, set `MACOS_APPSTORE_BUILD_NUMBER` to the registered build in the candidate file. The marketing version is 1.2. Desktop package metadata uses 1.2.0. The first shared-ID upload used 504004. Mac build 504005 fixed the camera menu and was attached to the draft. Use a separate checkout when advancing the Mac build ahead of the phone version. Remove `--check` to build and sign locally. Do not combine the two modes. [Apple TN3125](https://developer.apple.com/documentation/technotes/tn3125-inside-code-signing-provisioning-profiles) distinguishes unrestricted entitlements from those authorized by a profile and requires a profile for TestFlight. The [builder](scripts/macos-appstore.sh) checks the signed sandbox, outbound network and microphone entitlements in both modes. Store-only rejects unexpected entitlements or an embedded profile. Use the profile path for any new restricted capability. Check the universal build, sign-in flow, mic denial, settings persistence and sandboxed network access before review.

## Microsoft Store

In Partner Center verify the reserved display name and copy the three product identity values exactly into repository variables. Use `MSIX_PACKAGE_NAME` for Package/Identity/Name, `MSIX_PUBLISHER` for Package/Identity/Publisher and `MSIX_PUBLISHER_DISPLAY_NAME` for the publisher display name. The manifest uses Companion Avatar as the default display name. Use the optional `MSIX_DISPLAY_NAME` variable or `-DisplayName` for a different reservation. The [payload tests](tests/desktop-store.test.mjs) reject a mismatched CPU, logo size or missing credit before packaging. Archive previous output first.

The [manual Windows workflow](../../.github/workflows/windows-store.yml) runs on Windows x64. Alternatively run these in PowerShell 7 from a prepared checkout with the Windows SDK and the variables available.

```powershell
./apps/desktop/scripts/windows-store.ps1 -ManifestOnly
./apps/desktop/scripts/windows-store.ps1
```

The [packager](scripts/windows-store.ps1) stages the Tauri EXE, three generated logos and both notice files. It reserves the fourth [package version component](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/package-version-numbering?pivots=store-installer-msix) for the Store and verifies hashes after a [MakeAppx](https://learn.microsoft.com/en-us/windows/msix/package/create-app-package-with-makeappx-tool) round trip. The output is an unsigned Store candidate. [Microsoft signs Store MSIX packages](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/choose-distribution-path). Test through an authorized private channel or a separate trusted test signature. Check identity, installation, update, WebView2 startup on a clean PC, microphone consent and the justification for running a desktop application with full trust.

## Linux

Build the staged strict Snap using Snapcraft on Linux. The [manual workflow](../../.github/workflows/snap-build.yml) defaults to build only. It permits only edge or beta while the [grade](https://snapcraft.io/docs/snapcraft-top-level-metadata/) is devel. The [input helper](scripts/snap-inputs.mjs) passes an optional public XR project address into the isolated build in a temporary checkout. Without it the package has no reporting destination. See [channel and input tests](tests/desktop-store.test.mjs). Keep the devel grade through the first installed edge test. [The Snap recipe](../../snap/snapcraft.yaml) validates the AMD64 DEB, installed executable and lip-sync credit. Test graphics, network and speech with audio recording disconnected and connected.

For a local x86-64 Flatpak, use a **trusted DEB built from the same staged checkout**. The [staging script](scripts/flatpak-stage.sh) checks package architecture, version, ELF format and notices. Supply an unused output directory. With the [GNOME runtime, SDK and Flatpak Builder](https://v2.tauri.app/distribute/flatpak/) present on Linux, run from the repo root.

```bash
export VITE_XR_PACKAGE=desktop
pnpm --filter @ci-avatar/web build
AVATAR_NOTICES_STRICT=1 pnpm --filter @ci-avatar/desktop run notices
node apps/desktop/scripts/store-payload.mjs
pnpm --filter @ci-avatar/desktop exec tauri build --ci --bundles deb --config '{"build":{"beforeBuildCommand":""}}'
bash apps/desktop/scripts/flatpak-stage.sh apps/desktop/src-tauri/target/release/bundle/deb/*.deb /tmp/avatar-flatpak
cd /tmp/avatar-flatpak
flatpak run org.flatpak.Builder --user --repo=repo build computer.ci.avatar.json
flatpak run --command=flatpak-builder-lint org.flatpak.Builder manifest computer.ci.avatar.json
flatpak run --command=flatpak-builder-lint org.flatpak.Builder repo repo
```

The manifest uses a **local directory source** for package testing. Before [Flathub submission](https://docs.flathub.org/docs/for-app-authors/submission), provide a reproducible source build or an accepted pinned binary source, confirm the app ID, distribution permissions and license metadata, and add real screenshots, content rating and release data following the [MetaInfo guidelines](https://docs.flathub.org/docs/for-app-authors/metainfo-guidelines). Validate both manifest and built repo. Check sound, GPU acceleration, link handling and the ability to decline microphone access on a clean Linux desktop.

## Steam desktop preview

Confirm software eligibility and obtain partner app and depot IDs. Set `STEAM_APP_ID`, `STEAM_WINDOWS_DEPOT` and `STEAM_LINUX_DEPOT` in a private shell. Choose a new directory outside the checkout.

```bash
node apps/desktop/scripts/check-desktop-package.mjs steam "$HOME/avatar-steam-preview"
```

This creates an empty [SteamPipe preview](https://partner.steamgames.com/doc/sdk/uploading) with one folder per desktop OS. The [tests](tests/desktop-store.test.mjs) check distinct depot IDs, no overwrite, preview mode and absence of a live branch. The tool does not invoke SteamCMD. Inspect the generated mapping. Put only the reviewed [Unity desktop](../../release/channels.json) player for each OS and its dependencies and licenses under `content/windows` and `content/linux`. Exclude development data, local settings, symbols and private voice recordings. Keep the Frame APK separate. Verify executable permissions, signatures, account-free tour startup, controls, audio and suspend on each OS before any authorized partner preview. A preview cannot demonstrate branch delivery or entitlement handling.

## Mac install permissions

Apple installs the package as root. A restrictive build umask can leave the application unreadable to another user. The [bundle helper](scripts/macos-bundle-permissions.sh) makes only the staged app payload readable, preserves executable bits and skips links. Run it after signing and before packaging. Verify the signature again, validate the installer with Apple, then test as a standard user. Keep staging parents and signing material private. The [regression tests](tests/macos-bundle-permissions.test.mjs) cover a private build and unrelated files outside the bundle.
