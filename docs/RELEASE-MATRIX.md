# June 1.2.0 distribution matrix

Generated with `pnpm release:check --write` from [channel definitions](../release/channels.json).

Proposed v1.2.0-rc.2 · Apple 1.2 · build 504004 · manual release. Each row is a target with an outstanding acceptance test. A pipeline link identifies an entry point. It does not establish eligibility or a completed build.

Follow the [release rehearsal](RELEASE-JUNE.md) before running a publishing workflow. GHCR also needs the [proxy build](../.github/workflows/publish-proxy.yml).

| Channel | First delivery | Entry point | Test surface | Required evidence |
|---|---|---|---|---|
| Web / PWA | Pages preview | [pages-deploy.yml](../.github/workflows/pages-deploy.yml) | Chrome, Safari, Firefox and Edge | Install, reload offline, restore connection and roll back to prior deployment |
| WebGPU | Desktop browser preview | [pages-deploy.yml](../.github/workflows/pages-deploy.yml) | WebGPU hardware and WebGL2 fallback | Verify camera frames and recover after GPU loss |
| WebXR | HTTPS preview | [pages-deploy.yml](../.github/workflows/pages-deploy.yml) | Quest Browser and another supported headset | Enter VR and AR, recenter, interrupt voice and exit twice |
| GitHub | Private dry run, then approved prerelease | [native-release.yml](../.github/workflows/native-release.yml) | Clean Mac, Windows and Linux installs | Match commit, notices, signatures and published checksums |
| iOS | TestFlight, then manual App Store release | [mobile-release.yml](../.github/workflows/mobile-release.yml) | Physical iPhone | Upgrade from 1.0, check terms, microphone denial, transcript, interruption and background return |
| iPadOS | Same universal TestFlight build | [mobile-release.yml](../.github/workflows/mobile-release.yml) | Physical iPad | Rotate during reply, reopen chat in split view and test Bluetooth audio |
| visionOS | Vision Pro TestFlight | [store-build.mjs](../apps/vision-pro/scripts/store-build.mjs) | Physical Vision Pro | Gaze selection, window resize, speech consent, relaunch and audio handoff |
| Google Play | Internal testing AAB | [mobile-release.yml](../.github/workflows/mobile-release.yml) | Android phone and tablet | Verify upload identity, installed splits, 16 KB support, upgrade and low memory recovery |
| Direct APK | Private download | [native-release.yml](../.github/workflows/native-release.yml) | Android arm64 phone | Check signature continuity and upgrades without removing existing app data |
| Mac direct | Notarized DMG | [native-release.yml](../.github/workflows/native-release.yml) | Intel and Apple silicon | Gatekeeper, stapling, microphone permission and upgrade |
| Mac App Store | Mac TestFlight | [macos-appstore.sh](../apps/desktop/scripts/macos-appstore.sh) | Sandboxed macOS app | Confirm App ID and profile, entitlements and export receipt |
| Windows direct | Signed installer | [native-release.yml](../.github/workflows/native-release.yml) | Clean Windows x64 | Verify publisher, WebView2 bootstrap, upgrade, uninstall and retained preferences |
| Microsoft Store | Private MSIX flight | [windows-store.yml](../.github/workflows/windows-store.yml) | Windows x64 | Match Partner Center identity, WACK, fresh install and update |
| Linux direct | DEB, RPM and AppImage | [native-release.yml](../.github/workflows/native-release.yml) | Ubuntu and Fedora | Test Wayland, X11, audio permissions and dependency resolution |
| Snap Store | Edge channel | [snap-build.yml](../.github/workflows/snap-build.yml) | Ubuntu confined install | Verify camera and audio interfaces, upgrade, rollback and remove |
| Flathub | Local repository, then review | [flatpak-stage.sh](../apps/desktop/scripts/flatpak-stage.sh) | Flatpak with portals | Verify sandbox permissions, runtime, source provenance and reproducible build |
| Homebrew | Tap review | [package-manifests.yml](../.github/workflows/package-manifests.yml) | Apple silicon and Intel | Verify DMG digest, cask install, upgrade and uninstall |
| WinGet | Manifest review | [package-manifests.yml](../.github/workflows/package-manifests.yml) | Windows x64 | Validate installer URL and SHA-256, silent install and upgrade |
| Scoop | Bucket review | [package-manifests.yml](../.github/workflows/package-manifests.yml) | Windows x64 | Install, launch and update from the candidate manifest |
| Meta Horizon | Private release channel | Unity · separate project | Quest 3 | Verify production ID, Guardian, suspend on removal, recenter and second response |
| Android XR | Play XR testing track | Unity · separate project | XREAL Aura | Confirm package and version-code strategy, controller, focus, resume and speech |
| PICO Store | Private test channel | Unity · separate project | PICO 4 Pro | Check vendor loader isolation, tracking loss and controller prompts |
| Steam desktop | Private branch after eligibility review | Unity · separate project | Windows and Linux | Confirm non-game eligibility, partner setup, signed depots and account-free startup |
| Steam Frame | Private Android depot APK | Unity · separate project | Steam Frame | Verify OpenXR loader, entitlement, tracking, audio and resume. Validate PC streaming separately |
| GHCR | Immutable image pair | [docker-publish.yml](../.github/workflows/docker-publish.yml) | Linux amd64 | Test web and proxy as a pair with an authenticated model and a failed upstream |
| CI Marketplace | Staged Hub listing | CI Marketplace · separate project | Clean amd64 Hub | Pin both digests, validate permissions, install, update and restore previous pins |
| Unreal source | Reviewed source archive | CI-MetaHuman · separate project | Clean Unreal build host | Check source allowlist and rebuild with the default mannequin |
| Unreal Pixel Streaming | Private staging only | CI-MetaHuman · separate project | GPU host and remote browser | Verify TURN, authenticated session isolation and disconnect. Hold binaries for terms review |
