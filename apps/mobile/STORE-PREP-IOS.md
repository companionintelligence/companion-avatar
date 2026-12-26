# iOS store prep: Companion Avatar

> For 1.3 use the [current version checks](README.md#versions). The older build records below are historical evidence. Confirm the selected build in the store before any submission.

## 1.3 review

On December 25, 2026, [App Store Connect](https://appstoreconnect.apple.com/apps/6757939947/distribution/ios/version/inflight) showed iOS **1.3 (504007)** waiting for review with **manual release**. The submission contained only the iOS version, with seven screenshots in each of three display sizes. Version 1.2 remained live.

Build 504006 was uploaded and excluded from review after Continue stalled in iPhone Simulator. The replacement used `IOS_BUILD_NUMBER=504007` for iOS only. The shared candidate number stays at 504006. Reserve a fresh build number for any subsequent upload.

The [startup checks](tests/ios-startup.test.mjs) cover the two disabled Capacitor plugin probes. The [first gesture tests](../web/src/App.dom.test.tsx) cover audio activation in recorded mode and when a user switches to a device voice. The [tour test](tests/ios-tour/README.md) passed from clean installs on iPhone 17 Pro Max and iPad Pro 13-inch M5 simulators running iOS 27.0. It reads the tape-drive reply in Chat and checks that onboarding stays dismissed on restart. This run did not verify physical devices, live inference or microphone access.

### Changes for reviewers

> The message-box instructions here apply to build 504007. For the updated interface, use
> **Chat** → **About this session** ([test](../../tests/scenarios/safety.spec.ts)).

- **Four more rooms and hosts**, moves and a gallery. All of it is in the app, and the tours use recordings, as June’s does.
- **What the avatar is.** A label on the message box says that the replies are scripted, or that an AI gives them, and that no person does. It opens a sheet with that, the limits of the app and numbers to call. The same is on the [public page](https://opencompanion.org/safety/) ([check](../../tests/scenarios/safety.spec.ts)).
- **Somebody in danger.** When a message says so, the app answers itself, without the model, and shows the numbers ([tests](../../packages/core/src/services/llm/config/urgentReply.node.test.ts), [card](../../packages/core/src/components/common/CrisisHelp.dom.test.tsx)). It misses much of what people write in their own words, so it is no protection to rely on.

What leaves the device is what it was in 1.2, so the privacy answers stay as they are.

## June 1.2 review

Build 504004 was submitted on December 20, 2026 and has been in the App Store for iPhone and iPad since December 21, 2026. The [public notice](https://ci.computer/privacy/companion-avatar) and [US listing](https://apps.apple.com/us/app/companion-avatar/id6757939947) cover the optional error codes. Name, Email Address and User ID are linked to identity. Other Diagnostic Data is unlinked. All four have App Functionality as their only purpose. There is no tracking.

The signed manifest also lists Other User Content for chat and speech synthesis sent to a server selected by the user. The packaged tour has no preconfigured model service. Reassess the public label before switching to any developer-operated service that collects messages.

## Earlier checks

Checked 2026-11-02 on branch `feat/native-shells-face-to-voice` in the native-shells worktree. Nothing was signed, uploaded or submitted. No certificates, profiles or accounts were created.

Updated 2026-12-09 with the review changes and the data flows below. The store-only voice gate was built into signed iOS build 494202, uploaded through Xcode Organizer, and attached to the App Store Connect iOS 1.0 draft. TestFlight lists it as **Ready to Submit**; the upload row still says **Processing**. It has not been submitted to App Review. `simctl` eventually rendered the demo onboarding on iPhone 17 after a slow first launch. The app was not tapped through, iPad and physical-device behavior remain unverified, and no store-ready screenshots were produced. See [the release-readiness handoff](../../docs/STORE-RELEASE-READINESS-2026-12-09.md).

Updated 2026-12-10 for the scripted-reply wording, the developer link in Report, the in-app account page and the licence wording. Build 494202 has none of these: archive again before submitting, and paste the review notes and listing text again, because what is saved in App Store Connect still uses the old words.

The bundle ID `com.companionintelligence.avatar` is final. It matches the live App Store app (released 2026-01-30 as "Avatar Companion" 1.0; the product is now named Companion Avatar), so it cannot change.

## Review changes

- **Guideline 5.1.1(i), privacy policy.** In the apps, Settings has an **About** section right after the Companion account. It links `https://ci.computer/privacy/companion-avatar` and `https://ci.computer/support` (`PRIVACY_POLICY_URL` in `SettingsPanel.tsx`, `SUPPORT_URL` in `config/links.ts`), which open in the system browser. In the iOS app, **Licences and notices** there shows `THIRD-PARTY-NOTICES.txt`, `LICENSE.txt` and the voice detector's licences, read from the app's own files.
- **Guideline 5.1.2(i), sharing with AI services.** Nothing the person types or says leaves the app until they allow it, per destination (`packages/core/src/services/consent/remoteConsent.ts`): chat to a proxy, Ollama or OpenAI-compatible server; reply text to a server voice; audio to server transcription or live talk. A sheet names the host and what is sent. Apple's speech recognition has no sheet: iOS's own alert asks, and says that speech data will be sent to Apple. A refused message is not sent later with the history. Settings, **Sharing**, lists what was allowed on a sheet and withdraws it, and says that iOS speech recognition is turned off in the device's Settings. Sends do not follow redirects.
- **Reporting replies** (Google Play's AI-content policy; see item 12 below). Each reply, scripted ones included, has **Report**: a reason and an optional note. The sheet also links `https://ci.computer/support` at every step, in the in-app browser, so the developer can be reached with no server and when sending fails (`ReportSheet.dom.test.tsx`). The app's own notices ("Not sent", "not connected", "couldn't reach") do not. The reply is hidden at once. With a proxy to chat with, the report goes to its `POST /api/report` ([docs/DEPLOYMENT.md](../../docs/DEPLOYMENT.md#reported-replies)); otherwise the sheet says nothing is sent.
- **Guideline 5.1.1(iv), permission requests.** Onboarding ends with one **Continue** button, which only closes it. iOS asks for the microphone and for speech recognition with its own alerts once the person turns on the Mic, with no sheet of the app's own before them. A build with server transcription or live talk still asks, on a sheet, before audio goes to that server. If either permission is refused, the Mic goes off and a notice says what to do, or to type instead.
- **Local network.** `NSLocalNetworkUsageDescription` gives the app's own reason when iOS asks before the app reaches a server on the person's network.
- **Scripted replies say what they are.** Onboarding, the empty chat and the scripted replies say the replies are scripted, Settings names the provider "Scripted replies (no server)", and the session reads "Scripted". Nothing in the app calls itself a demo, which App Review reads as a beta build (guideline 2.2). An avatar that fails to load is replaced by the default, and Settings names the one that failed.
- **Not offered in the apps:** "OpenAI-compatible" (there is no field for its key) and "On-device (WebLLM)" (a model picked in Settings loads only after a restart, and has not been run on iOS). A saved choice of either still shows. XR buttons are hidden unless the web view offers WebXR.

## What leaves the device

For the App Privacy answers. Read from the code on 2026-12-08. Rows marked "observed" match what was seen on the iOS 27.0 simulator on 2026-11-29, for an earlier build of these changes with no server built in and its traffic sent through a logging proxy.

| When | To | What | Basis |
| --- | --- | --- | --- |
| Launch, scripted chat, a bundled avatar, Settings, Report with no server | nowhere | nothing | observed |
| Microphone on, after the person allows iOS's microphone and speech recognition alerts | Apple, through iOS speech recognition | audio while they speak; whether iOS processes it on the device or on Apple's servers is not known | code; not observable on the simulator |
| Check connection, and at launch for a server checked before | the server the person entered | `GET /api/health` (proxy) or `GET /api/tags` (Ollama): no content | observed (proxy) |
| Sending a message, after **Allow** | that server | `POST /api/chat`: the system prompt, every message of this launch (scripted replies included), the model name if set, a random conversation ID. Ollama gets the same messages and model, no ID | observed (proxy) |
| A spoken reply with a server voice (Settings, Voice), after **Allow** | the proxy the app chats with, or the Pocket TTS server | the reply's text | code |
| Server transcription (`VITE_STT_REMOTE=true`) or live talk (`VITE_TALK_ENABLED=true`), after **Allow** | the proxy the app chats with | audio while they speak | code |
| **Report** | the proxy the app chats with | `POST /api/report`: the reply, the reason, the note | observed |
| Companion account sign-in | `hub.ci.computer`, Companion Intelligence's Portal | a device-code request with the app's client ID, the scope `openid profile email`, the device name "Companion Avatar" and the platform, then token polls. The account's name, email and picture come back and are held in memory only | code |
| Voices to download (Settings, Voice) | `huggingface.co`, `cdnjs.cloudflare.com`, `cdn.jsdelivr.net` | downloads of the voice, onnxruntime's WebAssembly and the phonemizer (`services/tts/vits.worker.ts`); the reply text stays on the device | code |
| A custom avatar address, or a CC0 avatar | that host; `arweave.net` for CC0 | a download request for the model file and any file it links to | observed (`arweave.net`) |
| **Privacy Policy** or **Support** | `ci.computer`, in the system browser | the browser's own page requests | observed |
| **ci.computer/support** in the Report sheet, or **Delete account** | `ci.computer` or `hub.ci.computer`, in the in-app browser | the browser's own page requests | code |
| **Licences and notices** | nowhere | files inside the app | code |

Every request reveals the device's IP address to the host it goes to. Kept on the device only: the settings (server address and model, voice, avatar, personality and switches), the scene the app was left in, which servers were checked, the sharing answers, the onboarding flag and the theme. The conversation is held in memory and goes when the app closes.

**App Privacy answer.** On 2026-11-29 the owner confirmed Data Not Collected for a build in which nothing reached the developer: no server of its own, no analytics, no crash reporting and no account. Companion account sign-in has since been kept in the store build. Signing in links this device's session to the person's Companion Intelligence account on the developer's Portal, and the Portal sends the app the person's name and email. The code-based draft in this document is **Name**, **Email Address**, and **User ID**, each linked to the person and used for App Functionality, not tracking; `PrivacyInfo.xcprivacy` declares the same. Memory history goes from the person's own Memory server to their device and is not collected by the developer. However, App Store Connect still shows **Data Not Collected**. Do not submit that declaration: the owner must verify the draft against the exact account and server flows, then update App Privacy. The answer also depends on whether the store build has a server of the developer's built in (`VITE_API_BASE`, [docs/PUBLISHING.md](../../docs/PUBLISHING.md#ios)) and whether reports go to an address of the developer's (item 12).

**Account deletion (guideline 5.1.1(v)).** People create Companion Intelligence accounts on the Portal, and the sign-in page the app opens offers that. Settings, Companion account, **Delete account** opens the Portal's account settings (`https://hub.ci.computer/user-settings`) in the in-app browser (`AccountSettings.dom.test.tsx`; not yet tried on a device), whose General tab deletes the account and its data. Signing in is optional: chat, reports and settings need no account. App Review needs a demo account that can sign in: give its email and password in App Review Information.

## Ready

- **Sync.** `pnpm exec cap sync ios` succeeds on Capacitor 8.6.0. The project uses Swift Package Manager (`ios/App/CapApp-SPM`), so there is no Podfile and no CocoaPods step. The synced web bundle is `ios/App/App/public`, copied from the lead's `apps/web/dist` snapshot.
- **Debug build.** Builds for the iPhone 17 Pro simulator with Xcode 27.0 and the iphonesimulator 27.0 SDK. The project has no `App.xcworkspace`, so the build uses `-project ios/App/App.xcodeproj`.
- **Release archive, unsigned.** `apps/mobile/scripts/ios-archive.sh --unsigned` succeeds. The archive is arm64 only, has MinimumOSVersion 15.0, lists device families 1 and 2 (iPhone and iPad), and has CFBundleIdentifier `com.companionintelligence.avatar`. Its `capacitor.config.json` has no `server` key, so the shell loads the bundled web app and not a remote URL.
- **Export compliance.** `ITSAppUsesNonExemptEncryption` is `false` in `App/Info.plist`.
- **Privacy manifest.** `App/PrivacyInfo.xcprivacy` is in the app target's Resources phase and inside the Release archive's `App.app`. It is provisional (see below).
- **App icon.** The avatar mark (a head-and-shoulders figure with two orbit rings) on a dark teal gradient. The sources are in `apps/mobile/icon/`, `pnpm gen-icons` draws it, and the mark is not the company logo. The file is 1024 x 1024, RGB, no alpha. The launch screen shows the same mark on the app's background colour; it replaced the stock Capacitor placeholder on 2026-12-02 (`apps/mobile/scripts/ios-launch-mark.sh`).
- **Minimum iOS.** Capacitor 8.6.0 declares `s.platform = :ios, 15.0` in `@capacitor/ios`, and the generated `CapApp-SPM/Package.swift` declares `.iOS(.v15)`. The App target has `IPHONEOS_DEPLOYMENT_TARGET = 15.0` in every configuration, so the two agree.
- **Archive script.** `apps/mobile/scripts/ios-archive.sh` exits 2 before calling `xcodebuild` when the synced web bundle or its third-party notices are missing (`apps/mobile/tests/ios-archive.test.mjs`), when `APPLE_TEAM_ID` is unset or malformed, when no export profile is set, or when an unknown argument is given. It never uploads.

## Remaining owner decisions and work

1. **Bundle ID — done for this build.** `com.companionintelligence.avatar` matches the existing App Store record and the signed build; it cannot change now that the app is live. Android uses the same application ID.
2. **Team ID, distribution certificate, and profile — done for this build.** Xcode signed build 494202 with the configured Apple Developer team, Apple Distribution identity, and App Store profile. The profile expires August 13, 2027. Keep these credentials local and renew the profile before it expires.
3. **App Store Connect listing — mostly saved.** The iOS 1.0 draft contains the description, promotional text, keywords, support and marketing URLs, reviewer notes, 18+ rating, and manual release setting. The current privacy-policy URL is `https://ci.computer/privacy-policy`; it loads, but the policy does not describe Companion Avatar and includes language for another product. Replace it with an owner-reviewed, live app-specific policy before submission: the app now links `https://ci.computer/privacy/companion-avatar`, so publish that page and give App Store Connect the same address. The earlier `https://ci.computer/support-faqs` URL returned 404; the listing uses `https://ci.computer/support`.
4. **Age rating — saved as 18+.** Recheck the unrestricted web-access answers against the store build if its referenced `ollama.com/api/web_search` or `/api/web_fetch` tools are reachable.
5. **App Privacy answers — blocked.** See [What leaves the device](#what-leaves-the-device). App Store Connect still says Data Not Collected. The code-based draft is Name, Email Address, and User ID, but the owner must verify the account and any developer-operated server/report flows before replacing the current answer. The provisional manifest declares Other User Content; reconcile it with the final disclosure. Add Audio Data only if the production build sets `VITE_STT_REMOTE=true`; add diagnostics only if a Sentry DSN is baked in.
6. **Export compliance.** `ITSAppUsesNonExemptEncryption` is false in `Info.plist`. Confirm that the app uses only HTTPS and operating-system cryptography; the web bundle was not audited for custom cryptography.
7. **Screenshots — blocked.** Capture iPhone and iPad sets; the app is universal (`TARGETED_DEVICE_FAMILY = 1,2`). Use the sizes App Store Connect asks for. No store-ready screenshots exist; simulator captures listed under Evidence are debugging only.
8. **Review notes — saved; device path still needs verification.** The draft provides a demo path and says no reviewer account is needed. Verify the demo and microphone flows on iPhone and iPad, and verify any live backend path before claiming those flows in review notes.
    - Demo path, verified on the iPhone 17 Pro simulator with the placeholder backend: launch, then the "Start your companion" sheet, then "Check connection" (which read `Session: Demo-only` when verified, and now reads `Session: Scripted`), then Skip (that button now reads **Continue**), then type a message. The avatar answers from the local scripted responder.
    - Live path: the store build needs a production `VITE_API_BASE`, and the proxy's `APP_ALLOWED_ORIGINS` must include `capacitor://localhost` (see `packages/core/src/config/apiBase.ts`).
    - A build with no server built in starts with scripted replies, with no Check connection: launch, **Continue**, type "Hello". **Report** is on the reply; **Controls**, then **Settings**, adds a server. A reviewer sees the sharing question only with a server, so give one if the notes mention it.
9. **Guideline 4.2 (minimum functionality).** The owner has to make the argument. The honest material is: the 3D avatar renders on the device, the app has its own microphone permission text, it answers with scripted replies without a server, and it has a native icon and launch screen. The shell loads its bundled web app, not a website. Do not overstate this, because reviewers will try the demo path.
10. **Guideline 5.1.2(i) (sharing data with AI services).** In-app disclosure and consent are built (see [Review changes](#review-changes)). Chat text goes to the server in Settings (`/api/chat`) and text-to-speech input to `/api/tts`. The BFF can forward to an LLM provider; the bundle also names `api.openai.com` and `ollama.com`. Name the providers in the privacy policy.
11. **Account deletion.** Companion account sign-in now exists (`packages/core/src/components/control/AccountSettings.tsx`): the app signs in to an existing Companion Intelligence account through the Portal at `hub.ci.computer`, with a device code, and has no sign-up form of its own. Guideline 5.1.1(v) asks for deletion inside the app when an app supports account creation. The owner decides whether the Portal page the app opens counts, and if it does, how deletion is reached from the app.
12. **Reports do not reach Companion Intelligence.** A report goes to the proxy the app chats with, and with none it is not sent. Google Play's AI-Generated Content policy asks for flags that reach the developer ([STORE-PREP-ANDROID.md](STORE-PREP-ANDROID.md), item 11), and App Review may ask how reports are acted on. A report address of the developer's own would close this; none exists.
13. **Voices to download — fixed in the mobile store build.** The store build uses `VITE_MOBILE_STORE_BUILD=true`, hides **Voices to download**, clamps any saved or runtime-selected local mode to **Voices of this device**, and substitutes a tiny worker so the bundle does not include the CDN-loaded VITS worker or voice catalog. Build the web bundle with `pnpm --filter @ci-avatar/mobile build:web:store` before syncing the iOS project. Web and desktop builds keep them. Build 494202 contains this gate, but still needs a device run.
14. **Redistribution wording.** The app's notices (`ASSET_DECISION` in `scripts/third-party/assets.mjs`) give the owner's 2026-11-14 statement of permission, then say that the apps ship all of the files. They attribute no choice of platforms to the owner and name none (guideline 2.3.10). `NOTICE.md` and `README.md` record the decision as covering the desktop and Android apps: confirm that it covers iOS, and align the wording there.
15. **Privacy page wording — edit the website before submitting.** The app links `https://ci.computer/privacy/companion-avatar`. Read on 2026-12-10, it still says "The built-in demo uses scripted replies" and "in demo mode and with other connection types", wording the app no longer uses (App Review reads a demo as a beta build, guideline 2.2), and it names Android, Windows and Linux. Replace both demo phrases with "scripted replies" and, if possible, drop the non-Apple platform names. The page is not in this repository.

## Blockers (owner or counsel decisions, not code)

- **Avatar redistribution. Decided 2026-11-14:** the owner stated that Companion Intelligence has permission to redistribute the bundled avatars, animations and props, and the native builds shipped all of `assets/` as it was. Since then some files were changed, which `NOTICE.md` marks, and the builds leave out the props and the clips that no avatar plays. The findings below are kept for the record; `NOTICE.md` credits every file. `NOTICE.md` lists the terms for the 10 VRMs in `assets/avatars/vrm/`. Seven say "Redistribution prohibited": `casualman`, `sportboy`, `sportwoman`, `erik`, `maya`, `scout` and `kenji`. Two say "author only": `casualperson` and `workboy`. Only `yuki` allows redistribution, and only without commercial use. So 9 of the 10 restrict redistribution. The brief said 8, and `NOTICE.md` gives 9. `AvatarOptions.ts` lists all 10. The default avatar is `25-1-3_CI_model_male_Greg.hd.glb`, which is not a VRM. The 11th VRM, `humgen-aria-03.vrm`, is Companion Intelligence's own avatar, made with Human Generator 3D under the Human Generator Asset License; its embedded VRM terms say author only, credit required, no redistribution and no modification (see `NOTICE.md`).
  - Eleven of the GLB avatars carry the glTF copyright "Ready Player Me": Avatar Creator output, published under CC BY-NC 4.0 and credited as such in `NOTICE.md`. `LiamCES.hd.glb` and `LiamCES2.hd.glb` look like models of a named person (the filename contains "Liam"); the owner's 2026-11-14 statement covers them with the other avatars, as it does `rpm-mixamo-t-posed.hd.glb` and `unbranded-woman-short-hair.hd.glb`.
  - The options were to remove the restricted files from the store build or to get permission per file. The owner has the permission, so nothing is removed.
- **Licence.** The repository is PolyForm Noncommercial 1.0.0. A free App Store listing distributes the app publicly. The owner or counsel must decide whether that counts as noncommercial use.
- **Size.** Measured 2026-12-02 on the Debug simulator build: the app is 297 MB (283.5 MiB), 292 MB of it the web bundle. Decimal MB: avatars 192.9 (24 files; the 11 VRMs are 141.6), props 34.3, animations 27.4, scripts and WebAssembly 20.5, voice-activity detector 14.6, environment map 1.7. The release archive and the compressed App Store download were not measured. Check Apple's current limit for cellular downloads.
  - **Version 1.3 (2026-12-25, Debug simulator build 504006):** the app is 297.5 MB, 292 MB of it the web bundle. What goes into it from `assets/` adds up to 256.9 MB: avatars 200.6 (the 11 VRMs 129.5, the Rocketbox avatars 47.7, the 12 Ready Player Me avatars 22.1), rooms and their sounds 27.2, animations 18.3, recorded voices 10.8. The unsigned release archive, zipped, is 209 MB. The machine models of `assets/props` and the clips that no avatar plays stay out (`scripts/pack-assets.mjs`). The rebuilt avatars' meshes are compressed and their pictures are WebP. The item on textures below is done, as far as the files' terms allow.
  - Needs no licence decision, because an iOS build would only leave files out:
    - The XR emulator and its four room chunks (5.0 MB), which the shells never run (`emulate: false`).
  - Textures: 110.1 MB of the avatar files and 24.5 MB of the prop files are embedded images, and no file uses KTX2. The Rocketbox avatars already have WebP images and meshopt compression. Re-encoding keeps every avatar but modifies the files. Three VRMs' embedded terms forbid that (`casualperson`, `workboy` and CI's own `humgen-aria-03`), so check each file's terms (`NOTICE.md`) first.
  - Fetch avatars on demand, or ship fewer: the largest saving. It needs hosting or the owner's licence decision, and redistribution terms also apply to hosted copies.
  - Drop on-device models (WebLLM worker, 5.5 MB) if the iOS app will not offer them. Native speech input could also make the voice-activity detector (14.6 MB) unnecessary.
- **Placeholder backend.** The bundle contains `https://bff.example.invalid` in `index-D7DUBsCu.js`. The store build needs the production BFF origin.
- **On-device model download.** `@mlc-ai/web-llm` fetches weights from `huggingface.co` (the bundle lists Llama-3.2 model URLs). Weights are data, not code, so this is probably acceptable under guideline 2.5.2. Confirm that the runtime and any WebAssembly come from the bundle, and disclose the download.

## Privacy manifest (provisional)

`PrivacyInfo.xcprivacy` declares:

- `NSPrivacyTracking` false and no tracking domains.
- One collected type, `NSPrivacyCollectedDataTypeOtherUserContent`, not linked and not used for tracking, with purpose App Functionality.
- No required-reason API entries.

Evidence for the empty required-reason list: `nm -u` on the App binary lists 30 undefined symbols, all from the C library, dyld, `os_log` and the dynamic loader. None is on Apple's required-reason list. `Capacitor.framework` and `Cordova.framework` both ship empty manifests.

Not declared, on purpose:

- **Audio data.** Remote speech is off in this build: the bundle contains `remote:!1`, which is the default when `VITE_STT_REMOTE` is not `'true'`. If the production build sets `VITE_STT_REMOTE=true`, add `NSPrivacyCollectedDataTypeAudioData`.
- **Diagnostics.** No Sentry code is in the bundle (zero matches across all 13 JS chunks). If a DSN is baked in, add crash and performance data.

Not confirmed: Apple revises the required-reason list, so recheck it before each submission. The manifest covers native code only. WebKit's own storage APIs, which the web code uses, are not declared by the app.

A 2026-11-29 draft emptied `NSPrivacyCollectedDataTypes` to match the owner's Data Not Collected answer for a build with no server and no sign-in. It was not carried over: the store builds keep sign-in, so the manifest declares name, email address and user ID (see [What leaves the device](#what-leaves-the-device)).

## Signing and archive commands

```
pnpm --filter @ci-avatar/mobile build:web:store
pnpm --filter @ci-avatar/mobile sync:ios
APPLE_TEAM_ID=ABCDE12345 APPLE_APP_STORE_PROFILE="Avatar Companion App Store" \
  apps/mobile/scripts/ios-archive.sh
```

`build:web:store` is the web build with `VITE_MOBILE_STORE_BUILD=true` (item 13); a plain web build puts the voices to download and their CDN-loading worker into the app. Neither `ios-archive.sh` nor `ios-store-build.sh` builds the web app, so run the first two commands before every archive, or it carries whatever was synced last.

`sync:ios` (`pnpm sync:ios` in `apps/mobile`) copies the web build into the project and writes `THIRD-PARTY-NOTICES.txt` and `LICENSE.txt` into `ios/App/App/public/licenses`. `cap sync ios` alone empties `ios/App/App/public` and writes no notices, and the script refuses to archive without them.

The team ID and profile above are examples. The script rejects malformed team IDs.

Output goes to `ios/DerivedData/archives/AvatarCompanion-<stamp>.xcarchive` and `ios/DerivedData/export-<stamp>/`, both under the gitignored DerivedData folder. The script never uploads. Upload is a separate step that the owner approves.

Compile-only check, with no team and no signing: `apps/mobile/scripts/ios-archive.sh --unsigned`.

## Not verified

- iPad layout and iPad screenshots. The iPad simulator is shared with other work, so no iPad screenshots were taken.
- Landscape rendering of this app. A rotation test landed on another app on the shared iPhone, and the device was rotated back.
- Microphone permission and speech input. The microphone was never turned on. Onboarding then had an "Enable Mic" button; it now only has **Continue**, and the Mic button asks.
- Signed archive, export and App Store validation. These need a team, certificates and profiles, which were deliberately not used.
- Any backend behaviour. Only the placeholder backend was exercised.
- The 2026-12-08 review changes on a simulator or device: the sharing sheet, Report, the About links and the local-network prompt.
- Two hangs seen on 2026-11-29, only on new or erased simulators on a very busy Mac: a first launch that stayed blank until relaunched (the web view waiting in Capacitor's startup `prompt()`, before any of the app's code), and a spoken reply that froze the app for minutes (inside iOS speech synthesis). Rule both out on a device.

## Web-side changes for the lead

1. `apps/web/src/styles/index.css`, `body` rule: add `font-family: var(--font-sans);`. Without it, unstyled text falls back to the browser's default serif. This is the likely cause of the serif titles, such as "Start your companion", "Chat Log" and "Connection truth" render in a Times-like face on the simulator.
2. `apps/web/index.html` viewport meta: add `viewport-fit=cover`. Then add `padding-bottom: env(safe-area-inset-bottom)` to the bottom Controls and input dock, and `padding-top: env(safe-area-inset-top)` to the top header. Without `viewport-fit=cover`, `env()` returns 0, so the padding alone does nothing. On the iPhone 17 Pro the Controls pill sits about 20 pt above the bottom edge, inside the 34 pt home-indicator area (estimated from the screenshot). Recheck on the simulator after the change.
3. Production build: set `VITE_API_BASE` to the production BFF origin, and add `capacitor://localhost` to the proxy's `APP_ALLOWED_ORIGINS`. Decide `VITE_STT_REMOTE`.
4. Store builds: no avatar needs removing or gating for licence reasons. The owner decided on 2026-11-14 that the native builds ship all of `assets/` (see Blockers).
5. Done. When the keyboard opened, the avatar canvas shifted up under the status bar, so the head was clipped. `keepPageVisible` in the core now keeps the page above the keyboard.

## Evidence

Logs were kept locally and are not in the repo:

- `ios-cap-sync.log`: exit 0.
- `ios-xcodebuild-debug-sim.log`: `BUILD SUCCEEDED`, exit 0.
- `ios-iphone17pro-install-launch.log`: install and launch exit 0, pid 77670.
- `ios-app-log-1.txt` and `ios-app-log-2.txt`: no crash. The haptic and accessibility errors look like simulator noise.
- `ios-archive-unsigned.log`: `ARCHIVE SUCCEEDED`, exit 0.
- `ios-archive-guards.log`: guard paths, exit 2 each.
- `ios-iphone17pro-launch-1.png`, `ios-iphone17pro-demo-only-check.png`, `ios-iphone17pro-main-ui.png`, `ios-iphone17pro-controls-and-input.png`, `ios-iphone17pro-keyboard-demo-reply.png`: simulator screenshots.
