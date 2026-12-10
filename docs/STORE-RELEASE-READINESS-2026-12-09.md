# Companion Avatar release readiness — 2026-12-09

This is a point-in-time handoff for the iOS/Android store build and the desktop package-manager
release. It records what is built, what is only a draft, and what still needs an owner, counsel, or
device step. iOS build 494202 was uploaded to App Store Connect and attached to the iOS 1.0 draft.
Nothing was submitted to App Review, notarized, published, or registered in a package store.

## Recommended release order

| Order | Channel | Recommendation | Ready now? | Gate to clear |
| --- | --- | --- | --- | --- |
| 1 | iOS TestFlight | Build 494202 is uploaded and attached to the iOS 1.0 draft | Not ready for testers | Test the demo on iPhone and iPad; resolve the slow first launch; update App Privacy and deploy the app-specific policy |
| 2 | Google Play internal track | Build an AAB and test on a physical Android device | No | Implement a developer-operated report receiver; settle Play Data Safety; configure the upload key and Play App Signing |
| 3 | GitHub desktop prerelease | Build v0.3.0 after the store fixes land | No | Resolve the PolyForm Noncommercial distribution question; sign macOS and Windows packages or label unsigned artifacts clearly |
| 4 | Homebrew tap | Publish a cask for the notarized macOS artifact | No | A real Developer ID-signed, notarized and stapled DMG, plus release SHA-256 values |
| 5 | Scoop and winget | Publish the Windows installer manifests | No | A signed v0.3.0 installer, Windows validation and installation; then create the Scoop and winget submissions |
| 6 | Snap Store | Start with edge, then promote after desktop review | No | Owner registers the package, supplies scoped credentials, and tests the first snap on Linux |
| 7 | Debian/RPM | Link the packages from the GitHub release first | Build workflow exists | Build and inspect v0.3.0 packages; host apt/dnf repositories only if updates warrant the extra service |

## Mobile build evidence

- The App Store Connect record is **Avatar Companion**, app `6757939947`, bundle ID
  `com.companionintelligence.avatar`. The iOS 1.0 version is still **Prepare for Submission**.
- Signed App Store build `494202` (`1.0`, bundle ID unchanged) was uploaded through Xcode Organizer
  on Dec 9, 2026. TestFlight lists it under iOS builds as **Ready to Submit** (90-day expiry); the
  Build Uploads row still displays **Processing**. The build is attached to the iOS 1.0 draft and
  saved. No TestFlight group or tester was assigned, and the version has not been submitted to App Review.
  The locally retained IPA is `apps/mobile/ios/DerivedData/store/avatar-companion-ios-1.0-494202.ipa`
  (SHA-256 `9d2ddd784ea6c39d6aa29748a8f9ceeefbe99fdd5bf55f872d7842ae55cc83af`).
- The mobile store web build hides Local neural voice, maps saved or runtime `local` speech settings
  back to Device voice, and omits the VITS worker and voice catalog that fetch runtime WASM from CDNs.
  Desktop and web builds retain Local neural voice.
- `simctl` eventually rendered the demo onboarding screen on iPhone 17 after a slow first launch.
  No taps, conversation flow, microphone flow, iPad layout, or physical device were verified. The
  onboarding capture is diagnostic and is not a finished screenshot set.
- The listing has product copy and a demo-first review note. The 494202 build is attached, but the
  product page has no screenshots. App Privacy still says **Data Not Collected**, which is stale now
  that optional Companion account sign-in returns account identity. Do not submit this declaration as-is.
- Xcode Organizer upload succeeded after the owner signed in to the existing Apple Account. No API key
  was created. A stale local export with build 494201 was superseded and must not be uploaded.
- The current linked privacy policy is the generic `https://ci.computer/privacy-policy`. An
  app-specific policy draft is in a separate website worktree and is not live; the app keeps the
  working generic link until the draft is reviewed and deployed.

## Package-manager preparation

The repository already has a manifest generator and a dry-run workflow:
`scripts/package-manifests.mjs` and `.github/workflows/package-manifests.yml`. It produces a Homebrew
cask, Scoop JSON, and winget YAML from the checksums of a real GitHub release. The current latest
release is v0.2.0; it is not the recommended package-manager target because its macOS artifact is
ad-hoc signed and not notarized and its Windows installers are unsigned. Do not point package
manifests at a future v0.3.0 tag until that release exists and its actual checksums are available.

For the next package release, follow `docs/PUBLISHING.md` and `docs/RELEASE-PIPELINES.md`:

1. Agree on distribution rights for the repository's PolyForm Noncommercial 1.0.0 license.
2. Make the desktop, mobile Android, Cargo and Snap versions agree at `0.3.0`; raise Android's
   `versionCode`. The iOS marketing version is independent and must exceed the live 1.0.
3. Build v0.3.0 from one reviewed commit. Attach the actual `SHA256SUMS.txt` to the release.
4. Generate package manifests from that release. Set `macos_notarized=true` only after Apple accepts
   notarization and the DMG is stapled.
5. Test Scoop and winget installation on Windows. Open package-manager PRs only after validation.
6. Build the strict Snap on Linux, try it locally, and publish edge before considering stable.

| Manager or format | Prepared in source | Submission/publication state | Next recommended step |
| --- | --- | --- | --- |
| Homebrew | Cask generator and tap target | No new cask submitted | Wait for signed, notarized DMG; then generate from v0.3.0 checksums |
| Scoop | JSON generator and bucket target | No new manifest submitted | Sign installer, test install/update/uninstall on Windows, then open bucket PR |
| winget | YAML generator and manifest target | No Microsoft PR submitted | Validate and sandbox-install signed installer on Windows, then open winget PR |
| Snap | `snap/snapcraft.yaml` and build workflow | Never built or registered in this review | Register only after license clearance; build edge and test locally |
| Debian/RPM | Native release workflow | No new v0.3.0 artifacts or apt/dnf repository | Publish the artifacts with GitHub release first; defer a hosted repository |
| Chocolatey / Flatpak / AUR | Not prepared | None | Defer until the first signed desktop packages are stable |

## Submission blockers

- **Build quality:** tap-test the demo on an iPhone and iPad, verify the first-launch wait, and
  capture genuine product screenshots at the sizes App Store Connect requests.
- **Privacy and policy:** replace Data Not Collected with the exact account fields and purposes; list
  which developer or user-selected servers receive chat, voice, and reports; review the app-specific
  privacy text before publishing it.
- **Google Play moderation:** route in-app AI-content reports to an operated developer endpoint with
  an owner-reviewed retention and response process. A report delivered only to a user-selected
  server does not provide developer reporting.
- **Distribution rights:** confirm that shipping the repository under PolyForm Noncommercial 1.0.0
  is permitted for the intended free store listings and package distribution.
- **Desktop distribution:** add and verify Apple notarization and Windows signing credentials; keep
  Microsoft Store out of scope until the packaged executable and WebView2 install satisfy its rules.
- **Account owner:** confirm the Apple seller account and company transfer plan before public launch.

## Commands after the gates are cleared

```bash
# Android: build a store-only web bundle before syncing the native project.
pnpm --filter @ci-avatar/mobile build:web:store
pnpm --filter @ci-avatar/mobile sync:android

# Desktop: prepare v0.3.0 on the reviewed release commit, then run the dry run first.
gh workflow run native-release.yml --repo companionintelligence/Companion-Avatar \
  --ref main -f tag=v0.3.0

# Generate Homebrew, Scoop and winget drafts only after the real v0.3.0 release exists.
gh workflow run package-manifests.yml --repo companionintelligence/Companion-Avatar \
  --ref main -f tag=v0.3.0
```
