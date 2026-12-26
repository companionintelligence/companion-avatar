# Release rehearsal · 1.3

**Apple received iOS 1.3 build 504007 for review on December 25, 2026.** The [iOS review record](../apps/mobile/STORE-PREP-IOS.md#13-review) explains the build override, the simulator coverage and the manual release setting. Check the store before announcing availability.

[The shared candidate](../release/candidate.json) is **v1.3.0-rc.1**, Apple **1.3**, build **504006** with manual release. Version 1.2 (**v1.2.0-rc.2**, build 504004) was released for iPhone and iPad on December 21, 2026, a day after it was submitted. That status covers no other channel. The RC1 container pair and the device evidence of build 504003 belong to 1.2 and say nothing about this candidate. The [matrix](RELEASE-MATRIX.md) covers each planned route. [Store copy and the reviewer walkthrough](STORE-JUNE.md) are drafts. A clean dry run authorizes no distribution.

### Mac and Play status on December 20, 2026

The shared Apple listing has a separate manual macOS 1.2 draft. Apple processed build 504005 and the three screenshots. This Mac build uses the corrected camera control. Its build number was staged in an isolated checkout. The 1.3 candidate starts at 504006, above both. The free English Google Play draft has its text, policy URL, app icon, feature graphic and four phone captures. No Play track is active.

Since 1.2 the source has also lost an erroneous screen reader announcement of the rendered canvas. For the signed release, install via the target channel and verify the spoken labels with VoiceOver or TalkBack.

## What this version shows

Open Night Shift, visit the tape drives or green screen, adjust the view, hear the room and read the transcript. Then choose **Gallery → Scenes** and visit Maya, Theo, Iris and Felix, who have consoles like June’s. In every scene, tap the floor, or write “come closer”, “sit down” or “raise your hand”. [SCENES.md](SCENES.md) lists what each scene has, and [a visit](../tests/scenarios/visit.spec.ts) goes through one of them in a browser. For the 1.3 review build, tap the message-box label for AI and safety information. In the updated interface, choose **Chat** → **About this session** ([check](../tests/scenarios/safety.spec.ts)). The bundled hosts run scripted tours. Test that path with a fresh profile first. The separate, configured model path needs consent, a functioning backend and supported audio services. The [tour](../scripts/check-tour.mjs), [guide](../scripts/check-june-browser.mjs) and [Chat panel](../packages/core/src/components/chat/ChatPanel.dom.test.tsx) checks exercise these paths under controlled conditions.

Keep private recordings, test accounts, routing overrides, neural portraits, LAM experiments, test images, performance traces and QA services outside public artifacts and media. Do not use a model timing claim for this release. Maintain the repository license and [asset credits](../NOTICE.md). Get distribution and promotional clearance for the exact avatar, animations, music, voice, fonts and every bundled model. Record replacements and regenerate notices if a right is missing.

## Repeat the rehearsal

Start without reporting variables, deployment settings or local overrides. Use a clean candidate ref, Node 24, pinned pnpm and the repository lockfile. Do not put backend credentials in environment files used for front-end builds. The [manual rehearsal](../.github/workflows/june-candidate.yml) has read-only repository access. It saves checksums, viewport screenshots and results. Treat artifacts as visible to repo readers. The [critical job](../.github/workflows/critical-recovery.yml) also exercises interrupt recovery and the release matrix.

```sh
pnpm install --frozen-lockfile
pnpm release:check
pnpm exec playwright install chromium webkit
pnpm lint
pnpm exec vitest run --maxWorkers=3
node --test apps/mobile/tests/*.test.mjs apps/desktop/tests/*.test.mjs
STORYBOOK_DISABLE_TELEMETRY=1 pnpm check:stories
pnpm test:portrait
pnpm --filter @ci-avatar/proxy build
pnpm build:vanilla
pnpm --filter @ci-avatar/web build
pnpm --filter @ci-avatar/vision-pro build
pnpm release:verify
pnpm --filter @ci-avatar/desktop run notices
node apps/desktop/scripts/store-payload.mjs
pnpm test:tour
node scripts/check-camera-menu.mjs
pnpm test:tour-mic
node scripts/check-june-browser.mjs apps/web/dist webgl2
node scripts/check-june-browser.mjs apps/web/dist xr
node scripts/check-june-browser.mjs apps/vision-pro/dist webgl2
```

Next run the [compiled consent checks](TESTING-PIPELINE.md#diagnostics-and-consent) in the [workflow](../.github/workflows/june-candidate.yml). They replace the web output with successive synthetic builds. Keep those builds out of deployment. Rebuild from clean output with the correct [product destination and channel](operations/error-reporting.md) and verify the exact packaged files before signing. Test the switch in each native shell. Browser interception cannot prove production Sentry delivery or native crash coverage.

Run `JUNE_CHROME=1 node scripts/check-june-browser.mjs apps/web/dist webgpu` on a GPU machine with Chrome. Inspect `output/playwright/tour/` and `output/release/`. The bundle check expects the unpaired build without config.json and checks assets, notices, file hashes and selected private markers. For deployment-specific Pages settings rerun the postbuild PWA and secret checks. Check the actual browser Network panel for public requests. A file scan cannot prove absence of personal data.

No browser fixture tests real ASR, backend availability, cold-start latency or headset optics. Use fresh devices and separate test accounts. If marketing later needs a two-second claim, record at least 30 independent cold sessions per device and network plus warm turns. Measure end of human speech to first audible answer on a common clock. Keep timeouts in the denominator. Report p50, p95, maximum, failures, actual serving host, audio gaps and visible drift. Hold the claim if any tested turn takes two seconds or longer. Exclude chimes, prebaked replies and silent samples.

## Container and tablet checks

`pnpm test:tour-mic` feeds silent Web Audio into the shipped voice detector on a tablet-sized
Chromium page. It checks that text remains editable, turning off the mic ends each synthetic
track, and the draft can still be sent. The test blocks network writes and uses no hardware mic.
Keep the physical microphone and denial checks separate.

The web and proxy workflows run manually. Leave **publish** off for a local image rehearsal.
On a publishing run, a branch selects its commit tag and a matching prerelease selects only its
exact candidate tag. Only a matching final release can advance the stable aliases. Check both
public manifest digests and platforms independently. Stage both digest pins together and keep the
catalog on hold until review. See the [Docker setup](../README.md#docker--ci-hub) for both modes.

Use a fresh profile on the tablet. Check the transcript with Room and Close-up framing.
With explicit microphone permission, let the detector listen in silence. Type a draft, speak
briefly, and check that the draft returns after dictation. A pending request must leave typing
available. If startup exceeds 20 seconds, verify that the microphone turns off and that any late
permission grant releases the stream. Repeat with access denied. Confirm Stop releases the
microphone before leaving the device unattended.

## Release sequence and owners

| Order | Owner | Evidence required to proceed |
|---|---|---|
| 1. Freeze | Release engineering | Integrate reviewed source in all participating repos. Record each commit, confirm the tag is unused, regenerate the matrix after edits, verify version and build uniqueness against consoles. Check licenses and secrets before any public push. |
| 2. Preview | Web and QA | Stage on HTTPS, open the campaign deep link from a fresh profile and a returning one, test downloaded assets and service worker upgrade, private browsing, text-only use, mute, denied mic, return from background and a failed server. Compare WebGPU and WebGL2 on actual hardware. |
| 3. Packages | Mobile and desktop owners | Build the separate mobile variant and generate notices before syncing for distribution. Compare installed identifiers, versions and checksums. Confirm signing identities, private installs and updates. Keep direct downloads and Store builds separate. |
| 4. Field test | QA and support | Run each acceptance check in the matrix on the named device. Attach build hash, OS, input method, test account class, network, consent result, evidence and failures. Review readability, focus order, screen reader labels, caption contrast and orientation. |
| 5. Approve by channel | Product, legal and store owner | Approve listing copy, privacy and account disclosures, accessibility, content rating, rights, support link and rollback contact for that exact binary. Release a channel only after its own approval. Recheck links from a logged-out device before announcing availability. |

### Mobile and spatial

Use [Capacitor instructions](../apps/mobile/README.md#versions) in a separate build directory. `VITE_XR_PACKAGE=mobile pnpm --filter @ci-avatar/mobile build:web:store` replaces web dist. Sync **after** that command. Use `pnpm --filter @ci-avatar/mobile sync:ios` and `bash apps/mobile/scripts/ios-archive.sh --unsigned` for a compile rehearsal. Android needs `cap sync android`, mobile notices and [android-release.sh](../apps/mobile/scripts/android-release.sh) with no keystore for an unsigned rehearsal.

* **Apple** — Build 504004 replaced the 1.1 draft and was released on December 21, 2026. Since December 22, 2026 its listing has six screenshots in each size. Check [App Store Connect](https://appstoreconnect.apple.com/apps/6757939947/distribution/ios/version/inflight) before taking any further action. Do not reuse builds 504004 and 504005. On a device, verify the update from 1.2 to 1.3 before the release: the settings, the chosen character and the last scene have to survive it. Retest microphone denial, offline tour and purchases or account features actually present in the build. Capture iPhone and iPad separately. Use the [visionOS workflow](../apps/vision-pro/APP_STORE_PUBLISHING.md) with confirmed team, identifier and server origins. A WebSpatial browser check cannot validate a headset IPA.
* **Play** — Verify signing and the actual download estimate in App Bundle Explorer against [Play size guidance](https://support.google.com/googleplay/android-developer/answer/9859372?hl=en). Include metered network, low storage, interrupted download and upgrade tests. The [Android XR distribution guide](https://developer.android.com/develop/xr/package-and-distribute) covers targeted delivery. The Unity Aura profile shares the phone package ID. Reserve distinct version codes and verify device targeting before any upload. Never offer a temporary-key APK as an update.
* **Headsets** — Use the [Unity Avatar profiles](https://github.com/companionintelligence/companion-unity/tree/main/Assets/Apps/Avatar) for Quest 3, XREAL Aura, PICO and Steam Frame. Build each loader independently. Capture in-headset input, recenter, tracking loss, resume and frame timing. Confirm vendor and non-game eligibility before creating store-specific depots. Keep Steam desktop review and experimental Frame testing separate. Check [Steam review](https://partner.steamgames.com/doc/store/review_process).

### Desktop, hosts and engines

Follow [desktop packaging](../apps/desktop/STORE-BUILDS.md) for Mac distribution profiles, [MSIX](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/create-app-submission), Snap and Flatpak. Run direct installers on clean systems. Run package-manager generation only after immutable release downloads and hashes exist. Test an actual app upgrade retaining preferences and a clean uninstall. Flathub needs a reviewable build source. A locally staged DEB is a packaging test.

For Hub, verify both images from the same approved source, record digests, check the catalog on dev, then staging and production separately. Test a clean install, model failure, private proxy boundary and rollback. Do not relabel an older image pair as June. Keep the Unreal source overlay under review, the catalog entry disabled and all Unreal binaries and streams private pending terms, assets, authentication and host review.

## Announce one destination at a time

Use the [store walkthrough and campaign plan](STORE-JUNE.md#video-campaign). Confirm that a signed-out visitor can reach the intended version and perform the action shown before opening the corresponding campaign window. Keep the consent preference independent of marketing measurement. Never use error events, prompts or audio for attribution.

## Stop and rollback

Block the affected route for an unsigned production payload, unapproved use of media, unexpected outbound content, crash, blank avatar, lost settings, inaccessible controls, failing upgrade or mismatched package identity. Stop scheduled posts and paid distribution for that route. Restore the previous Pages deployment and recheck service worker recovery, or repin both prior image digests together. Pause store rollout where supported. Keep an approved previous installer available for direct downloads. Ship a corrected higher build where downgrades are unavailable. Document impact, affected builds, owner, mitigation and retest results before resuming.
