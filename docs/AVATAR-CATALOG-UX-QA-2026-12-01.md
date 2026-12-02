# Avatar catalog and cross-platform UI/UX QA

**Reviewed:** 2026-12-01  
**Scope:** web and native shells in this repository; Companion Avatar Unity app; three requested open-source references.  
**Evidence:** browser screenshots and automated checks from this review, plus the dated Quest 3 simulator report linked below. A source review, build, test, simulator session, and physical-device run are separate evidence types.

## Readout

The web picker and Unity picker share 24 unique GLB/VRM assets. The web picker now merges the duplicate Anselm/RPM label; the Unity picker already did. Both expose Green Orb, personality selection, and voice choices. Web screenshots cover onboarding, a local scripted reply, avatar/personality choice, TTS modes, and persisted selection.

The web GLB mixer was applying absolute position and scale tracks from the source animation rig to target avatars. That displaced and stretched the rig. GLB binding now keeps the target's bone position and scale, then maps source rotation deltas onto each target bone's rest rotation. A focused regression test covers both behaviors. A* walk captures are a browser harness check; they are not Quest or Aura evidence.

The current Meta XR Simulator frontend has no connected OpenXR runtime endpoint. The attached `XR_Glasses` Android XR AVD is not a supported Unity/OpenXR target, and no XREAL Aura runtime or device was available. The active Unity Standalone XR provider also has an empty loader list and `m_InitManagerOnStart: 0`, so the open editor cannot initialize OpenXR in its current configuration. The prior Quest simulator session's screenshots remain failure artifacts: the model rendered, but Unity's disclosure, main, and settings panels did not. Do not treat that prior session as a current pass.

## Platform and app comparison

| App / target | Avatar implementation and catalog | Face/body animation | Test evidence and current gap |
|---|---|---|---|
| Web | React Three Fiber / Three.js. 24 unique GLB/VRM assets, Green Orb, typed CC0 aliases, and custom model URL. | Three.js mixer; GLB rotations are now retargeted to target bone rest rotations. Face compositor owns visemes and expressions; gaze/blink are separate. | Browser UI captures and focused tests below. The A* walkthrough is a deterministic web harness, not a device build. |
| iOS / Android | Capacitor shells around the web app and shared `packages/core` catalog/settings. | Same web renderer and services when running in the WebView. | Not installed or exercised on a phone in this pass. Shell parity is source-reviewed, not device-tested. |
| Desktop | Tauri shell around the web app and shared `packages/core`. | Same web renderer and services. | No desktop package was launched in this pass. |
| Unity Avatar / Quest 3 | Separate Unity UI and model loader. It mirrors the same 24 GLB/VRM choices, and adds bundled CI Companion, Green Orb, and HTTPS GLB/VRM URLs. | `AvatarRig`, GLB/VRM importers, `AvatarAnimationMixer`, lip-sync, blink/gaze, and procedural conversation posture. | Prior Quest 3 simulator screenshots show an avatar but no UI pixels. Current Meta runtime list is empty; no new Unity simulator session was possible. |
| Unity Avatar / XREAL Aura | Unity target with an Aura-specific compact panel layout in source. Same Unity model catalog. | Same Unity rig and procedural body-motion path. | No Aura simulator/device was available. The connected Android XR glasses AVD is not a Unity/OpenXR substitute. |
| [chat-avatar-ai](https://github.com/danieloquelis/chat-avatar-ai) | Experimental 3D avatar chat demo; README describes OpenAI text chat and an ElevenLabs voice agent, not a comparable cross-platform catalog. | Server-side wav2vec2 ONNX phoneme recognition and streamed avatar output are useful reference patterns. | Research/demo implementation; model download and server runtime make it unsuitable as a direct Quest/mobile dependency. |
| [rhubarb-lip-sync-wasm](https://github.com/danieloquelis/rhubarb-lip-sync-wasm) | Browser/WASM lip-sync library, not an avatar app or catalog. | Generates Rhubarb A–H/X mouth cue timelines from a complete audio clip. | Useful for offline clip timing; not incremental streaming, avatar body motion, or platform UI. |
| [Unity-QuestConversationalAI](https://github.com/danieloquelis/Unity-QuestConversationalAI) | Unity conversational-AI package/sample; README does not publish an avatar inventory. | Chunked audio, turn IDs, playback buffering, and interruption patterns are useful references. | Provider sample rather than a rig/mixer design; keep provider secrets server-side. |

The three repositories provide patterns, not drop-in runtime dependencies. Their READMEs do not define a shared avatar catalog. The catalog table below is the one shared by Companion's web/native shells and Unity picker.

## Review findings and priorities

| Priority | Finding | User impact | Evidence and next step |
|---|---|---|---|
| P0 | Unity world-space UI rendered no visible pixels in the prior Quest simulator captures. | Users cannot see onboarding, chat controls, or Settings even when the app reports those panels active. | Preserve the fail screenshots, fix the Canvas/render path, then repeat the same screenshots and input flows on a live Meta XR Simulator runtime. |
| P1 | OIDC/OAuth/QR sign-in and account sync are absent from the Avatar app flows. | Users cannot sign in to a Companion Intelligence account or carry profile, memory, and settings across platforms. | Implement a CI Portal code/QR pairing and callback/session contract shared by web, iOS, Android, desktop, and Unity. |
| P1 | Web/native and Unity have similar catalogs but separate selector/importer implementations. | Model choice can diverge by platform, and the same URL/model may fail differently. | Keep the duplicate alias merged; add parity tests for catalog IDs, VRM versions, custom URL validation, loading, cancellation, and recovery. |
| P1 | Voice labels describe provider modes, but available voices depend on backend configuration and no live voice inventory was checked. | A saved voice ID may not exist on the configured server; users may hear a fallback or no speech. | Fetch supported IDs when the backend provides discovery; show availability and connection state beside each voice; verify a real utterance and visemes. |
| P1 | Unity's body mixer and face path are not yet behaviorally equivalent to the Web clip/retarget/viseme pipeline. | Idle, emotion, greeting, lip motion, and avatar-specific quality may differ across headsets and web. | Exercise matched GLB and VRM clips and short phoneme phrases in both renderers; keep Scout's body-only face capability visible in selection UX. |
| P2 | XR, mobile, and desktop UI flows were not exercised in current attached-device/runtime lanes. | Safe areas, focus, touch/controller targets, recenter, and login callback behavior remain unknown. | Repeat the AV story matrix on actual WebXR runtime, iOS, Android, desktop, Quest, and XREAL-compatible target. |
| P2 | Web avatar selection supports custom and CC0 aliases; Unity only supports its catalog plus HTTPS model URLs. | Users may see different choices or import errors between platforms. | Decide whether typed CC0 aliases should be added to Unity or intentionally documented as web-only. |
| P2 | The A* harness uses a custom VRM gait because Erik has no authored walk clip. | The capture proves route traversal and visible limb motion in the web harness, not production locomotion or Quest animation parity. | Add a reusable authored/retargeted walk clip for shipping runtimes and repeat with an imported GLB and VRM. |

Screenshots are attached where a run exists. Unexecuted and blocked states are identified explicitly instead of represented by mock screens.

## Companion avatar catalog

`AvatarOptions` has 25 labels that resolve to 24 unique model files. Anselm and RPM Mixamo T-Pose are aliases for the same GLB. Unity displays that alias as one entry; the web picker now does the same.

| Web label | Asset | Format | Unity picker label | Face/body note |
|---|---|---|---|---|
| Anselm | `rpm-mixamo-t-posed.glb` | GLB | Anselm / RPM Mixamo T-Pose | Face morphs and body rig available |
| Aria | `humgen-aria-01.vrm` | VRM | Aria | Face expressions and humanoid rig available |
| Ash | `25-1-3_CI_model_female_Ash.glb` | GLB | Ash | Face morphs and body rig available |
| Cara | `25-1-3_CI_model_female_Cara.glb` | GLB | Cara | Face morphs and body rig available |
| Greg | `25-1-3_CI_model_male_Greg.glb` | GLB | Greg | Face morphs and body rig available |
| Brit | `25-1-3_CI_model_female_Brit.glb` | GLB | Brit | Face morphs and body rig available |
| Jack | `25-1-3_CI_model_male_Jack.glb` | GLB | Jack | Face morphs and body rig available |
| Courtney | `25-1-3_CI_model_female_Courtney.glb` | GLB | Courtney | Face morphs and body rig available |
| Liam | `LiamCES2.glb` | GLB | Liam | Face morphs and body rig available |
| Glasses Short Hair | `25-1-3_CI_model_female_glasses_short_hair.glb` | GLB | Glasses Short Hair | Face morphs and body rig available |
| Liam CES | `LiamCES.glb` | GLB | Liam CES | Face morphs and body rig available |
| Shanee | `25-1-3_CI_model_female_Shanee.glb` | GLB | Shanee | Face morphs and body rig available |
| RPM Mixamo T-Pose | `rpm-mixamo-t-posed.glb` | GLB | Anselm / RPM Mixamo T-Pose | Same model file as Anselm |
| Brad | `25-1-3_CI_model_male_Brad.glb` | GLB | Brad | Face morphs and body rig available |
| Unbranded Woman Short Hair | `unbranded-woman-short-hair.glb` | GLB | Unbranded Woman Short Hair | Face morphs and body rig available |
| Work Boy | `vrm/workboy.vrm` | VRM | Work Boy | Face expressions and humanoid rig available |
| Casual Person | `vrm/casualperson.vrm` | VRM | Casual Person | Face expressions and humanoid rig available |
| Erik | `vrm/erik.vrm` | VRM | Erik | Face expressions and humanoid rig available |
| Yuki | `vrm/yuki.vrm` | VRM | Yuki | Face expressions and humanoid rig available |
| Sport Woman | `vrm/sportwoman.vrm` | VRM | Sport Woman | Face expressions and humanoid rig available |
| Casual Man | `vrm/casualman.vrm` | VRM | Casual Man | Face expressions and humanoid rig available |
| Scout | `vrm/scout.vrm` | VRM | Scout | Body/gaze rig; no facial morphs or jaw bone |
| Maya | `vrm/maya.vrm` | VRM | Maya | Face expressions and humanoid rig available |
| Sport Boy | `vrm/sportboy.vrm` | VRM | Sport Boy | Face expressions and humanoid rig available |
| Kenji | `vrm/kenji.vrm` | VRM | Kenji | Face expressions and humanoid rig available |

The Unity importer/mixer report records all 24 unique files passing its importer contract. That test establishes that the fixture can be imported and bound; it does not establish equal facial quality, a live audio turn, or a visible Settings flow for every model.

| Selector surface | Included choices | Extra selection behavior |
|---|---|---|
| Web | 24 unique GLB/VRM assets and Green Orb | `osa: Devil`, `osa: Polydancer`, and `osa: Rose` can be typed into the avatar field and fetched from Arweave; they are not built-in picker rows. Custom GLB/VRM URL is supported. |
| Unity | 24 unique GLB/VRM assets, bundled CI Companion, Green Orb | HTTPS GLB/VRM URL field. No CC0 aliases in the Unity picker. |
| iOS / Android / desktop | Web catalog through the shared app shell | No separate native avatar catalog was found. |
| chat-avatar-ai / Rhubarb WASM / Unity conversational sample | No common catalog documented | Do not imply that these references offer the Companion roster. |

## Voice and personality selection

| Voice mode | Web choices and behavior | Unity choices and behavior |
|---|---|---|
| Device voice | Installed browser/OS voices; device default if the list is empty. | No equivalent provider selector is exposed in the avatar row; speech service configuration supplies the voice. |
| Local neural / Piper | Piper voice catalog loads from the local worker; default is `en_US-hfc_male-medium`. | Not exposed as a separate choice in the Avatar picker. |
| Remote TTS | Editable backend voice ID with suggestions `alloy`, `ash`, `coral`, `echo`, `fable`, `nova`, `onyx`, `sage`, `shimmer`. The configured server decides which IDs it supports. | Cycles the same nine IDs; accepts a custom ID, with a notice that the configured service must support it. |
| HeadTTS | Optional backend voice ID, sent to the configured HeadTTS service. | Uses the speech backend's configured voice. |
| Pocket TTS | Eight IDs: `marius`, `javert`, `jean`, `alba`, `fantine`, `cosette`, `eponine`, `azelma`. | Not exposed as a separate choice in the Avatar picker. |

| Personality | Web intent | Unity intent |
|---|---|---|
| Friendly | Warm and encouraging; more frequent gestures and communication. | Friendly response tone and body-motion profile. |
| Energetic | Upbeat, expressive movement, movement/action clips. | Energetic response tone and body-motion profile. |
| Calm | Measured and patient; slower, mostly idle/expression motion. | Calm response tone and body-motion profile. |
| Professional | Polished and direct; restrained motion. | Professional response tone and body-motion profile. |
| Playful | Light and witty; gestures, movement, action, expression. | Playful response tone and body-motion profile. |
| Thoughtful | Reflective and considerate; slower, quieter motion. | Thoughtful response tone and body-motion profile. |

The same six labels are available in web and Unity source. Voice/personality persistence and web LLM prompt behavior are covered by focused checks. No Unity panel interaction or cross-device account sync was completed in the current run.

## UI/UX flow coverage

This table includes every primary UI flow in the Unity test plan and adds explicit web evidence. Exact Unity steps and expected states are in the dated test report at `companion-unity-avatar-parity/Assets/Apps/Avatar/TEST-REPORT-2026-12-01.md` in the sibling Unity checkout.

| Flow / stories | User outcome and pass condition | Current evidence / status |
|---|---|---|
| First-run disclosure (AV-01) | Explain AI answers; acknowledge and continue. | Web first-run screenshot captured. Unity prior Quest screenshot is a visual fail: notice state is active but no panel pixels render. |
| Returning user / main screen (AV-02) | Companion, status, transcript, Talk, Settings, Recenter are visible. | Web shell screenshot captured with an empty chat log. Unity prior Quest screenshot shows only the avatar; controls are missing. |
| Conversation status and spoken reply (AV-03, AV-06) | Listening → Thinking → Speaking; text, audio and face/body response correspond to one turn. | Not run against a live backend/TTS session. No end-to-end pass. |
| Push to talk and microphone permission (AV-04) | Grant mic, hold to record, release to submit, cancel without sending. | Not exercised in this run. Browser screenshots do not prove mic permission or audio behavior. |
| Typed chat and keyboard (AV-05) | Enter prompt, send once, show reply, handle empty/multiline input. | Web main and local scripted demo reply screenshots captured. Empty/multiline and failure states not captured. Unity screen field is source-reviewed only. |
| Settings open/close and focus (AV-07) | Open, close, reopen Settings; visible panel, stable placement and focus. | Web Settings screenshots captured. Unity prior Quest Settings screenshot is a visual fail despite active Canvas/graphics. |
| LLM endpoint and model choice (AV-08, AV-09) | Validate endpoint, list models, save and reconnect. | Web settings are visible; endpoint/model service response not exercised. Unity settings model validation tests are historical automated evidence. |
| Speech endpoint and privacy consent (AV-10, AV-11) | Edit speech service; understand local/cloud destination and explicitly confirm cloud use. | Web mode selection screenshot captured; no live audio or service consent transaction was performed. Unity state-machine tests are not UI evidence. |
| Report reply / cancel (AV-12) | Select reason; confirm send or cancel with no side effect. | Not triggered. Unity model-level behavior is in the simulator report. |
| Reset and persistence (AV-13) | Reset returns defaults; valid avatar/personality/voice choices persist after reload. | Web picker settings persistence was checked in browser storage. Reset flow was not executed. Unity reset is model-test evidence only. |
| Recenter after head movement (AV-14) | Return panel/avatar to a comfortable forward location without camera billboarding. | Source-reviewed only. No XR input/runtime session in the current run. |
| Model / Green Orb selection (AV-15) | Switch model → Orb → model without losing conversation state. | Picker contents and model alias are covered by tests; complete interaction sequence was not captured. |
| Ready Player Me GLB and VRM import (AV-16, AV-17) | Load HTTPS GLB/VRM, report loading/error, retain old avatar on failure. | Local catalog importer/mixer contract exists in Unity report. Remote URL, loading UX, and failure recovery were not executed. |
| Reject malformed/insecure/oversized avatar URL (AV-18) | Show actionable error and keep current model. | URL validation is automated in Unity model tests; runtime UI error flow was not observed. |
| Idle, gait, face, gaze and blink (AV-19–21) | Natural motion, speech visemes, supported emotion, gaze and blink without billboard behavior. | Web mixer track binding regression test is green; A* walk harness captures a single VRM. Live audio, all-avatar visual motion, and Unity face/body behavior remain unverified. Scout has no face morphs/jaw. |
| Controller tip input (AV-22) | Poke visible XR control; one click plus feedback. | Historical 31/31 focused Unity Core/XR PlayMode suite passed. The current screenshot still shows no production panel pixels. |
| Tracked hand fingertip / hand poke (AV-23, AV-24) | Joint/fallback pose activates one visible control with click feedback. | Historical PlayMode cases passed; not a physical hand observation and not a visible UI flow. |
| Companion Intelligence login (AV-25) | OIDC/OAuth browser login or short code/QR pairing; clear success/cancel/expiry/error. | Gap: no Avatar account login, CI Portal pairing, OIDC/OAuth, or QR flow found in the web or Unity app code. |
| Cross-platform identity and sync (AV-26) | Same signed-in account/backend and profile/settings/memory sync on all shells. | Gap / unverified: no shared Avatar account session or sync contract found. Server URLs alone do not prove account-backed shared state. |
| Web onboarding, chat, controls and XR entry (AV-27) | Complete web first run, chat and control actions; enter/exit XR. | Screenshots cover onboarding, empty chat, scripted reply, and Settings. Headless browser cannot establish a WebXR session. |
| iOS / Android touch, keyboard, mic and login (AV-28) | Safe-area layout, native keyboard/mic and same account flow. | Capacitor source reviewed; no device build/phone flow tested in this pass. |
| Desktop keyboard/mouse and login callback (AV-29) | Chat/settings and sign-in work in the desktop shell. | Tauri source reviewed; no desktop app launched in this pass. |
| Quest 3 enter/exit and comfort (AV-30) | Readable/reachable UI, recenter, controller/hand flow, clean exit. | Prior Quest sim screenshots: UI visual fail. Current Quest runtime endpoint list is empty; no new simulator pass. |
| XREAL Aura optical display and input (AV-31) | Compact high-contrast panel; supported gaze/hand/controller input. | No Aura simulator or hardware run. `XR_Glasses` AVD is Android XR and does not test Unity/OpenXR Aura behavior. |

## Story index: AV-01 through AV-31

| ID | User story | Status |
|---|---|---|
| AV-01 | I understand the AI-answer disclosure before continuing. | Web screenshot; Unity prior simulator visual fail. |
| AV-02 | I land on the companion avatar with its controls. | Web shell captured; Unity controls absent in prior screenshot. |
| AV-03 | I can see idle, listening, thinking or speaking status. | No complete live turn tested. |
| AV-04 | I can start and stop voice input comfortably. | Mic/record/cancel flow not tested. |
| AV-05 | I can type and submit a question. | Web scripted reply screenshot captured; empty/multiline/error states remain. |
| AV-06 | I receive a spoken answer and see the avatar respond. | No live backend/TTS turn. |
| AV-07 | I can reopen and close Settings. | Web screenshots; Unity prior screenshot visual fail. |
| AV-08 | I can edit the LLM server URL. | Web UI visible; Unity validation model tests only. |
| AV-09 | I can choose an available server model. | Server response not live-checked. |
| AV-10 | I can edit the speech server. | Web UI visible; no live connection. |
| AV-11 | I can choose self-hosted/cloud speech with privacy clarity. | UI source/screenshot; no consent/audio transaction. |
| AV-12 | I can report the last reply with a reason and confirm. | Not exercised. |
| AV-13 | I can reset settings and avatar choices. | Web persistence checked; reset sequence not run. |
| AV-14 | I can recenter after moving my head. | Source-reviewed; XR runtime unavailable. |
| AV-15 | I can switch between a model and Green Orb. | Catalog asserted; full switch sequence not captured. |
| AV-16 | I can load an HTTPS Ready Player Me GLB. | Local importer contract; remote URL UX not run. |
| AV-17 | I can load VRM 0.x or VRM 1.0. | Local importer contract; remote URL UX not run. |
| AV-18 | Insecure or invalid URLs cannot silently replace my avatar. | URL validation tests; visible recovery not run. |
| AV-19 | I see natural idle breathing and responsive body movement. | Mixer track retarget test; A* harness capture; Unity visual motion not confirmed. |
| AV-20 | Face follows spoken phonemes and emotion. | No live speech; Scout is body-only. |
| AV-21 | Avatar looks toward me and blinks naturally. | Source/import checks only. |
| AV-22 | Quest controller tip presses a visible button. | Historical automated PlayMode pass; panel render still fails. |
| AV-23 | Tracked index fingertip presses a visible button. | Historical automated PlayMode pass; no physical observation. |
| AV-24 | Hand-profile poke activates a visible button. | Historical automated PlayMode pass; no physical observation. |
| AV-25 | I sign in with OIDC/OAuth or QR pairing. | Missing in Avatar app code. |
| AV-26 | My profile, memory and settings sync across platforms. | Missing/unverified account session and sync contract. |
| AV-27 | I complete web onboarding, chat and control flows. | Onboarding and shell screenshots; XR entry unavailable in headless browser. |
| AV-28 | iOS/Android provide the same touch and login flows. | Shell source only; no phone test. |
| AV-29 | Desktop provides the same keyboard/mouse and login flows. | Shell source only; no desktop launch. |
| AV-30 | Quest 3 provides comfortable UI, recenter and clean exit. | Prior simulator UI render fail; current runtime absent. |
| AV-31 | XREAL Aura provides compact optical UI and supported input. | Not tested; no compatible Unity/OpenXR runtime. |

## Screenshots and video

Browser captures are from Chromium at 1440 × 900 against the local web dev server. The scripted offline LLM is used for UI-only state; these images do not establish live backend, TTS audio, phone, desktop, Quest, or Aura behavior.

The [artifact README](qa/avatar-ux-2026-12-01/README.md) lists every generated file and the capture scripts.

| Capture | What it documents | Evidence |
|---|---|---|
| Web first run | First-launch disclosure and skip/continue controls. | ![Web first run onboarding](qa/avatar-ux-2026-12-01/web-first-run-onboarding.png) |
| Web shell | Main avatar canvas, chat panel, input and control dock. | ![Web chat shell](qa/avatar-ux-2026-12-01/web-chat-main.png) |
| Scripted demo reply | Typed chat flow using the local directed-response provider; no live LLM backend. | ![Web scripted reply](qa/avatar-ux-2026-12-01/web-chat-reply.png) |
| Settings overview | Settings navigation and visible sections. | ![Web settings overview](qa/avatar-ux-2026-12-01/web-settings-overview.png) |
| Avatar and personality | Model/personality selection state. | ![Avatar and personality settings](qa/avatar-ux-2026-12-01/web-settings-avatar-personality.png) |
| Voice mode | Remote voice ID selection and provider guidance. | ![Remote voice settings](qa/avatar-ux-2026-12-01/web-settings-voice-remote.png) |
| Saved settings | Persisted avatar, personality, and voice state. | ![Saved avatar settings](qa/avatar-ux-2026-12-01/web-settings-saved.png) |
| A* walk overview | Route, central cart obstacle and avatar at route start. | ![A star walk overview](qa/avatar-ux-2026-12-01/astar-walk-erik-overview.png) |
| A* walk mid-route | Avatar progressing around the cart. | ![A star walk mid-route](qa/avatar-ux-2026-12-01/astar-walk-erik-midroute.png) |
| A* walk arrival | Avatar reaching the goal and returning to idle. | ![A star walk arrival](qa/avatar-ux-2026-12-01/astar-walk-erik-arrival.png) |
| A* walk video | Playwright WebM of the full route run in the WebGL harness. | [Open the A* walk WebM](qa/avatar-ux-2026-12-01/astar-walk-erik.webm) |

### A* route capture details

This is a browser harness experiment, not a Unity Quest build or an XR locomotion feature. It documents the path solver and makes the route/collision result repeatable.

| Setting | Value |
|---|---|
| Environment | Detailed datacenter diorama with a visible maintenance cart, floor route markers, shelving/equipment and directional lighting. |
| Search | Deterministic eight-neighbor A* in the floor XZ plane; unit cardinal cost, √2 diagonal cost, Euclidean distance heuristic. |
| Grid | X `-3.2…3.2`, Z `1.5…4.0`, cell size `0.25 m`. |
| Route endpoints | Start `(-2.6, 2.5)` → goal `(2.6, 2.5)`; the avatar head anchor is held at `1.65 m`. |
| Obstacle and clearance | Cart obstacle centered at `(0, 2.5)`, radius `0.75 m`, including the avatar clearance margin. Diagonal corner cutting is rejected. |
| Tie-break and outcome | Equal-score choices prefer positive Z to route around the camera-visible side of the cart; the deterministic path has 22 points and reaches the goal without intersecting the obstacle. |
| Avatar motion | Erik VRM has no authored walk clip in this harness. Four mapped thigh/upper-arm bones get a sinusoidal QA gait while the rig moves at `0.72 m/s`; the normal idle state is restored at arrival. |
| Captures | Three stills show start, mid-route and arrival; the WebM records the full run. The route test also checks determinism, exact endpoints, obstacle clearance, blocked endpoints and an unreachable wall. |
| Boundary | The web capture proves browser path traversal and visible procedural limb motion only. No matching Unity A* run or Quest simulator video was produced because the current Unity editor has no active OpenXR loader/runtime. |

The Unity checkout's `Assets/Apps/Avatar/TEST-REPORT-2026-12-01.md` preserves the Quest simulator screenshots, active Canvas counts, expected flows, and findings. Those are historical simulator screenshots, not current runtime evidence.

## XR simulator recheck

| Target | Current observation | What this proves |
|---|---|---|
| Meta XR Simulator frontend | `metavr xrsim app ensure-running` reports already running on port `33794`. | The frontend process is present; it does not imply an active OpenXR session. |
| Meta XR Simulator runtime | After `metavr xrsim app ensure-running` returned `already running` at port `33794`, `metavr xrsim runtime list --format json --timeout 3` returned `[]`. | The simulator frontend is alive, but no app is connected to its OpenXR runtime; Quest 3 input and rendering cannot run in this pass. |
| Unity editor OpenXR activation | `Assets/XR/XRGeneralSettingsPerBuildTarget.asset` has Standalone `m_Loaders: []`; Standalone `m_InitManagerOnStart: 0`. | The editor's current Standalone target has no XR loader configured to start. This is a concrete simulator setup blocker; the setting was left untouched in this documentation pass. |
| Android XR glasses AVD | ADB reports `emulator-5554`, model `Android XR SDK built for arm64`, AVD name `XR_Glasses`. | Android XR AVD is connected, but Google's guidance excludes Unity/OpenXR apps from this emulator path. |
| XREAL Aura | No XREAL runtime/device available. | No Aura build rendering/input claim is made. XREAL publishes a separate [Unity SDK](https://developer.xreal.com/download/). |
| Simulator environment | Restored to `LivingRoom` after the earlier environment-selection probe. | Restores the simulator's original selected room; no Unity app runtime is attached. |
| Prior Quest session | `Assets/Apps/Avatar/Tests/Artifacts/Quest3/00–06*.png` from the dated Unity report. | Historical Quest 3 profile startup/avatar rendering and visible-panel failures only; not a current runtime. |

Meta's [XR Simulator setup guide](https://developers.meta.com/vr/documentation/unity/xrsim-getting-started/) describes the Unity editor simulator workflow. Google's [XR headset/glasses AVD guide](https://developer.android.com/develop/xr/jetpack-xr-sdk/run/create-avds/xr-headsets-glasses) says its Android XR emulator does not support Unity/OpenXR apps. Build, simulator, and physical headset results must remain separate.

## Current test results and release gaps

| Check | Result | Limit |
|---|---|---|
| Web TypeScript app check | Pass, rerun 2026-12-01: `pnpm exec tsc -p apps/web/tsconfig.app.json --noEmit`. | No native compiler/runtime coverage. |
| Focused web/settings/voice/mixer tests | Pass, rerun 2026-12-01: 75 tests across 6 files. | Unit and DOM checks do not establish audio, XR, or physical-device behavior. |
| A* web walk capture | Pass: 22-cell route avoids the cart and reaches the goal; start/mid/arrival screenshots plus full WebM capture were visually reviewed. | Browser harness only. Erik has no authored walk clip; the VRM leg/arm gait is QA animation, not a shipping XR locomotion system. |
| Unity importer/mixer and input suites | Historical 24/24 catalog contract and 31/31 focused Core/XR PlayMode results are documented in the Unity report. | Not rerun in the current empty-runtime check; automated tests are not visible-panel proof. |
| Quest 3 Unity UI | Fail in prior simulator screenshots. | No current OpenXR runtime, so panel fix cannot be revalidated here. |
| XREAL Aura Unity build | Not tested on emulator or device. | No compatible Aura runtime/device. |
| OIDC/OAuth/QR and shared account | Gap. | Implement a CI Portal pairing/callback flow plus shared session and sync contract across web, iOS, Android, desktop and Unity before claiming login parity. |
| Live chat/voice | Not tested end-to-end in this pass. | Need a configured shared backend, real response, audio playback, visemes, interruption, and error-path evidence. |

