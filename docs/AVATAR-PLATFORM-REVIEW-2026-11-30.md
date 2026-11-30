# Companion Avatar platform and animation review

Reviewed 2026-11-30 across the web/native app in this repository and the Unity Avatar app in `companion-unity`.

## Reference applications

| Reference | Useful design | Limits for Companion Avatar |
| --- | --- | --- |
| [chat-avatar-ai](https://github.com/danieloquelis/chat-avatar-ai) | Timestamped phoneme cues, chunk sequencing, and buffering connect speech timing to viseme animation. | The demo uses server-side wav2vec2/espeak recognition and a roughly 330 MB model download/cold start. It is a research reference, not a mobile or Quest runtime dependency. |
| [rhubarb-lip-sync-wasm](https://github.com/danieloquelis/rhubarb-lip-sync-wasm) | A WASM port can extract Rhubarb's A–H/X cue timeline in-browser. | It is marked beta and processes a complete mono 16 kHz PCM16 clip in memory; that does not solve incremental, interrupted streaming audio on mobile or Quest. |
| [Unity-QuestConversationalAI](https://github.com/danieloquelis/Unity-QuestConversationalAI) | Its Unity flow demonstrates small audio chunks, playback buffering, turn IDs, and stopping the old response when interrupted. | It is a provider sample, not a rig/mixer design. Its sample configuration includes provider credentials, so Companion must continue to keep provider keys server-side. |

The references contribute patterns, not code dependencies. Companion keeps its checked-reply gate and server-side provider custody.

## Findings and changes

### Web and native shell

- The web avatar already uses React Three Fiber and Drei's `useAnimations` mixer. A catalog of Mixamo clips targeted `mixamorig:` names while the active CI model used unprefixed bone names. Three.js could not resolve those tracks, so the body clips did not bind. `animationTrackBinding.ts` now clones clips, normalizes common bone-name prefixes, binds matching bones on the active model, removes missing tracks, and leaves head/neck ownership to gaze.
- The loader previously fetched both VRMA and GLB catalogs for every avatar. It now requests only the active rig's catalog and does not mutate GLTF cache clips. Stable clip arrays keep Drei from recreating the mixer on unrelated avatar-state renders.
- Face ownership remains separated: the face compositor is the single per-frame morph/expression writer, while timed cues/audio drive visemes and gaze/blink have their own face/head channels. Body offsets are applied independently from face weights.
- The responsive HTML chat controls sit outside the WebGL canvas. The reviewed phone viewport exposed chat, text entry, voice, and controls without console warnings after the track fix. The automation runner could not create a WebGL context, so this was not a rendered 3D face/body review or device check.
- The active GLB catalog still loads its animation clips together. The production web bundle also remains large; optional-clip loading and bundle splitting are open performance work.

### Unity app and headset layout

- `AvatarRig` owns avatar discovery. Lip sync/blink own face weights and gaze owns head motion. The scene had no `Animator`, authored body clips, or Unity animation mixer, so conversation states had no body response.
- Added `AvatarBodyMotion`, bound to the scene's `AvatarRig` and `ConversationRunner`. It adds low-amplitude breathing and listening, thinking, and audible-speaking posture on spine/chest only. It reads actual `AudioSource.isPlaying` for speaking, so queued synthesis does not animate as if speech has started. Speech posture takes precedence while the conversation state is still speaking.
- Orb mode disables the body component. The scene keeps body, face, gaze, and audio owners separate. This is procedural motion, not a Unity `Animator` or authored gesture set; expressive hand/arm gestures remain future work.
- Aura's previous settings panel was much wider than the display's central readable area. The Aura layout now uses a 520 × 800 mm panel at 1.7 m with smaller, readable rows, while Quest keeps its existing panel sizing. No physical Aura or Quest display was available for visual confirmation.

## Candidate build and release state

Builds below are compile/package evidence only. They do not mean that an app was uploaded to a store or tested on a physical device.

| Target | Candidate result | Remaining release check |
| --- | --- | --- |
| Web | Vite production build passed. The branch preview at [avatars-zbe.pages.dev](https://588b9d17.avatars-zbe.pages.dev) responds HTTP 200. Its `/config.json` is absent (the SPA fallback returns HTML), so the UI cannot reach a conversation backend. | An HTTPS staging or approved production `APP_PROXY_URL`; production deploy remains separate. |
| iOS | Unsigned Xcode archive built. | Apple team/profile, production API origin, version above the live listing, privacy answers, signed export, device QA, and App Store review. |
| Android | Release AAB/APK built unsigned and passed 16 KB native-page alignment. | Upload key/Play App Signing, production API origin, listing/data-safety/privacy, signed AAB, and device QA. |
| Desktop | macOS arm64 app and DMG built with an ad-hoc signature. | Developer ID signing/notarization; Windows/Linux installer and runtime checks are separate. |
| Quest 3 | Unity Meta OpenXR APK built with Android's debug certificate (41.0 MiB; SHA-256 `764b8e60cffebf47dc4f0993d6333201e37a0176b93b0b87f8470cfecea30bf9`). | Quest device QA, final app identity/distribution signing, store listing/assets/privacy, VRC review, and upload. |
| XREAL Aura | Unity Android XR APK built with Android's debug certificate (40.8 MiB; SHA-256 `79ed217402f1638e5f964f94954b1739c4fda24492086fedaef7a3299f1c4c35`). Manifest declares the Android XR OpenXR feature and full-space unmanaged activity. | Aura device QA, Android XR Play track, final app identity/distribution signing, listing/privacy, and upload. |

The Unity build manifest records the Quest APK, SHA-256, OpenXR features, and an explicit “Not run on a device” item. Unity application IDs remain provisional. `docs/PUBLISHING.md` and the per-store preparation documents list the native signing, privacy, identity, legal, and listing inputs. The repository's PolyForm Noncommercial license needs an owner/counsel distribution decision before store publication.

## Verification performed

- Web production build passed.
- `conversation-machine` specification command passed; `component-stories` reported 51 passing stories and successful type checks/witness behavior.
- Playwright UI review completed at phone and desktop viewport sizes; final browser reload had zero console errors/warnings. WebGL was unavailable in the runner.
- iOS unsigned archive, Android release package/alignment check, and macOS desktop bundle build succeeded.
- Quest 3 and XREAL Aura Unity APK candidates built successfully from the final source. Both use the Android Debug certificate; both records explicitly say “Not run on a device.”

