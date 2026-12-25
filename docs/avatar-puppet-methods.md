# Avatar puppet-method catalogue

Built from eight sources and checked against source code. Not run in an app.

## How it was built

The catalogue lists 358 puppet methods from eight avatar repositories: Companion-Avatar (60 methods), talkinghead (63), face-to-voice (55), dialoglab (53), perxona-connect-kit (44), aiavatarkit (43), talking-avatar (33) and react-gpt-web-guide-docs (7). Methods were grouped into 91 families, each named for the technique a developer chooses between, and each family records whether Companion-Avatar has it (has, partial or missing). In this pass all 1,798 file-and-line evidence pointers were resolved against the clones at the commit each inventory records (all eight clones were clean and at those commits: companion-avatar 8684a92, talkinghead 1563de1, talking-avatar d3e4dcf, dialoglab 7819434, face-to-voice dcd13a1, perxona-connect-kit b218686, aiavatarkit b0393e0, react-gpt-web-guide-docs 3eaa13d), and all 358 catalogue pointers match their inventories. Reading the code also corrected one inventory mechanism (see engine-visemes), and four constant-level spot checks matched the text. Verdict notes from five inventories contested 18 families, marked in the table.

Outside sources for gaps were checked against their own pages in two passes: 19 items are verified and listed under Gaps found outside the eight repos, and 10 partly verified items are named under Not verified and open questions. Each family's best reference is a judgement from the member's mechanism, maturity and tests; docs-only and stub members are used only where nothing better exists, and Companion-Avatar's own member is named where it is the strongest or the only one. "Tested" means the inventory names a test file for the method, not that coverage was checked. Not run: no app was launched, no benchmark or accuracy figure was reproduced, no hosted service or live speech provider was contacted, and binary models and animation files were not opened.

## Categories

| Key | Meaning |
|---|---|
| lip-sync | Mouth shapes from audio, words, phonemes or timing data |
| orchestration | Which producer owns the avatar each frame, and how queued work is sequenced or interrupted |
| control-protocol | Wire formats, APIs and message shapes that carry speech, cues or control to an avatar |
| expression | Facial expression channels: morph layers, emotion sets, blends and limits |
| eyes-gaze | Blinks, eye saccades, gaze targets and eye behaviour |
| other | Face and avatar setup items that fit nowhere else: tiers, framing, validation, reveal, eye geometry |
| gestures-clips | Named gestures, emoji clips, clip catalogues and gesture triggers |
| ik-retarget | Mapping motion onto a rig: bone and morph names, retargeting and inverse kinematics |
| head-neck | Head and neck rotation channels and targets |
| body-posture | Whole-body poses, locomotion and steering |
| procedural-idle | Idle motion with no clip: breathing, sway and idle loop templates |
| physics | Secondary motion: spring chains and rigid-body simulation |
| speech-output | Text preparation for speech and captions |
| ml-generation | Learned or offline-generated models that produce mouth, face or body motion |

The gaps section adds five keys used only by outside items: body-capture, face-capture, signal-conditioning, 2d-image-animation and 2d-rig.

## Families

| Family | Category | Companion-Avatar | Best reference (repo: path:line) | Licence |
|---|---|---|---|---|
| audio-bands (contested) | lip-sync | has | aiavatarkit: `examples/websocket/html/lipsync.js:307` (demo, tested) | Apache-2.0 |
| loudness | lip-sync | has | face-to-voice: `web/src/lib/lipsync/evaluator.ts:91` (production, tested) | MIT |
| onset-activity | lip-sync | partial | face-to-voice: `web/src/lib/lipsync/live.ts:297` (production, tested) | MIT |
| mfcc-profile | lip-sync | missing | aiavatarkit: `examples/websocket/html/mfcc-lipsync.js:300` (demo, tested) | Apache-2.0 |
| mel-cnn (contested) | lip-sync | missing | talking-avatar: `src/visemeModel.ts:147` (production, tested) | MIT |
| audio-worklet | control-protocol | missing | talkinghead: `modules/playback-worklet.js:15` (production, tested) | MIT |
| clock-sync | lip-sync | partial | face-to-voice: `web/src/lib/lipsync/clock.ts:18` (production, tested) | MIT |
| sampled-queue | orchestration | partial | talking-avatar: `src/TalkingAvatar.ts:116` (production, no test) | MIT |
| word-timed | lip-sync | has | talkinghead: `modules/talkinghead.mjs:3143` (production, no test) | MIT |
| engine-visemes (contested) | lip-sync | has | talkinghead: `modules/talkinghead.mjs:3160` (production, tested) | MIT |
| char-timestamps | lip-sync | partial | face-to-voice: `web/src/lib/lipsync/player.ts:273` (production, tested) | MIT |
| forced-alignment | lip-sync | missing | face-to-voice: `web/src/lib/server/speech.ts:43` (production, tested) | MIT |
| boundary-clock | lip-sync | has | companion-avatar: `packages/engine/src/lipsync/BoundaryTimeline.ts:103` (production, tested) | PolyForm-NC-1.0.0 |
| grapheme-table | lip-sync | has | talkinghead: `modules/lipsync-fi.mjs:14` (production, no test) | MIT |
| letter-rules | lip-sync | has | face-to-voice: `web/src/lib/lipsync/lipsync-en.ts:1` (production, tested) | MIT |
| phoneme-dict | lip-sync | missing | face-to-voice: `web/src/lib/lipsync/cues.ts:173` (production, tested) | MIT |
| lang-module | lip-sync | missing | talkinghead: `modules/talkinghead.mjs:2818` (production, no test) | MIT |
| envelope | lip-sync | has | talking-avatar: `src/coarticulation.ts:29` (production, tested) | MIT |
| cue-placement | lip-sync | missing | face-to-voice: `web/src/lib/lipsync/placement.ts:332` (production, tested) | MIT |
| coart | lip-sync | partial | talking-avatar: `src/coarticulation.ts:70` (production, tested) | MIT |
| viseme-shaping | lip-sync | partial | talking-avatar: `src/visemeDetector.ts:53` (production, tested) | MIT |
| smoothing | expression | has | face-to-voice: `web/src/lib/lipsync/mouth.ts:107` (production, tested) | MIT |
| vrm-vowel-presets | lip-sync | has | perxona-connect-kit: `tools/vrm-uploader/upload-vrm.sh:736` (demo, tested) | Apache-2.0 |
| mix-shapes | lip-sync | has | talkinghead: `modules/talkinghead.mjs:1145` (production, no test) | MIT |
| offline-face | ml-generation | partial | face-to-voice: `pipeline/src/ftv_pipeline/export_glb.py:4` (offline, tested) | MIT |
| sprite-2d (contested) | lip-sync | missing | aiavatarkit: `examples/websocket/html/image-avatar.js:96` (demo, tested) | Apache-2.0 |
| vrm-expr-presets | expression | has | aiavatarkit: `examples/websocket/html/vrm-idle.js:266` (demo, tested) | Apache-2.0 |
| layered-morphs | expression | has | face-to-voice: `web/src/lib/morphs/store.ts:127` (production, tested) | MIT |
| direct-setters | expression | partial | talkinghead: `modules/talkinghead.mjs:1678` (production, no test) | MIT |
| morph-binding | expression | has | talking-avatar: `src/renderer.ts:16` (production, no test) | MIT |
| face-tiers | other | has | companion-avatar: `packages/core/src/services/face/faceRigFactory.ts:42` (production, tested) | PolyForm-NC-1.0.0 |
| emotion-baselines | expression | has | face-to-voice: `web/src/lib/emotion.ts:137` (production, tested) | MIT |
| emotion-detect | expression | has | face-to-voice: `agent/src/mood.ts:16` (production, tested) | MIT |
| emotion-param | expression | partial | face-to-voice: `web/src/lib/server/emotion.ts:30` (production, tested) | MIT |
| morph-limits | expression | missing | face-to-voice: `web/src/lib/morphs/fxReach.ts:1` (production, tested) | MIT |
| blink | eyes-gaze | has | face-to-voice: `web/src/components/scene/IdleLife.tsx:66` (production, tested) | MIT |
| saccade | eyes-gaze | has | face-to-voice: `web/src/components/scene/IdleLife.tsx:128` (production, tested) | MIT |
| pointer-gaze | eyes-gaze | has | face-to-voice: `web/src/lib/pose.ts:66` (production, tested) | MIT |
| camera-target | eyes-gaze | has | talkinghead: `modules/talkinghead.mjs:3938` (production, no test) | MIT |
| screen-gaze | eyes-gaze | partial | talkinghead: `modules/talkinghead.mjs:4105` (production, no test) | MIT |
| eye-contact (contested) | eyes-gaze | partial | talkinghead: `modules/talkinghead.mjs:2536` (production, no test) | MIT |
| eye-geometry | other | missing | face-to-voice: `web/src/lib/groomFollow.ts:132` (production, no test) | MIT |
| head-channels | head-neck | partial | face-to-voice: `web/src/lib/pose.ts:128` (production, tested) | MIT |
| head-target | head-neck | has | companion-avatar: `packages/core/src/services/emote/avatarDynamics.ts:45` (production, tested) | PolyForm-NC-1.0.0 |
| nod-sway | head-neck | missing | face-to-voice: `web/src/lib/talk/session.ts:244` (production, no test) | MIT |
| reveal | other | missing | face-to-voice: `web/src/lib/morphShader.ts:1` (production, no test) | MIT |
| framing | other | missing | talking-avatar: `src/renderer.ts:74` (production, no test) | MIT |
| body-base | body-posture | has | talkinghead: `modules/talkinghead.mjs:2736` (production, no test) | MIT |
| breath-sway | procedural-idle | has | face-to-voice: `web/src/components/scene/IdleLife.tsx:111` (production, no test) | MIT |
| idle-loops (contested) | procedural-idle | has | talkinghead: `modules/talkinghead.mjs:2558` (production, no test) | MIT |
| pose (contested) | body-posture | partial | talkinghead: `modules/talkinghead.mjs:271` (production, no test) | MIT |
| locomotion | body-posture | has | companion-avatar: `apps/vanilla-client/src/character/Locomotion.js:138` (production, no test) | PolyForm-NC-1.0.0 |
| gesture-lib (contested) | gestures-clips | has | talkinghead: `modules/talkinghead.mjs:4611` (production, no test) | MIT |
| gesture-triggers | gestures-clips | has | dialoglab: `client/src/components/experience/ExperienceMode.jsx:487` (demo, no test) | MIT |
| emoji-clips | gestures-clips | missing | talkinghead: `modules/talkinghead.mjs:677` (production, no test) | MIT |
| clip-playback | gestures-clips | has | talkinghead: `modules/talkinghead.mjs:4385` (production, no test) | MIT |
| clip-catalog | gestures-clips | has | companion-avatar: `packages/core/src/services/animation/config/animationClips.ts:182` (production, tested) | PolyForm-NC-1.0.0 |
| clip-retarget | ik-retarget | has | aiavatarkit: `examples/websocket/html/vrm-idle.js:433` (demo, tested) | Apache-2.0 |
| motion-auto | orchestration | missing | perxona-connect-kit: `samples/express/public/demos/studio/app.js:195` (production, no test) | Apache-2.0 |
| ik-solver (contested) | ik-retarget | missing | talkinghead: `modules/talkinghead.mjs:4755` (production, no test) | MIT |
| touch-reach (contested) | ik-retarget | missing | talkinghead: `modules/talkinghead.mjs:4171` (production, no test) | MIT |
| speech-hands-ik | ik-retarget | missing | talkinghead: `modules/talkinghead.mjs:4191` (production, no test) | MIT |
| bone-map | ik-retarget | has | talkinghead: `modules/talkinghead.mjs:1299` (production, no test) | MIT |
| spring-chain | physics | has | talkinghead: `modules/dynamicbones.mjs:594` (production, no test) | MIT |
| physics-rigid | physics | missing | aiavatarkit: `examples/websocket/html/avatar3d/models/mmd/mmd-adapter.js:186` (demo, no test) | Apache-2.0 |
| frame-loop | orchestration | has | talkinghead: `modules/talkinghead.mjs:3271` (production, no test) | MIT |
| keyframe | orchestration | partial | talkinghead: `modules/talkinghead.mjs:2233` (production, no test) | MIT |
| async-guards | orchestration | missing | talking-avatar: `src/TalkingAvatar.ts:160` (production, no test) | MIT |
| stream-session | control-protocol | missing | talkinghead: `modules/talkinghead.mjs:3531` (production, tested) | MIT |
| speech-queue | orchestration | missing | talkinghead: `modules/talkinghead.mjs:3315` (production, no test) | MIT |
| interrupt (contested) | orchestration | has | talkinghead: `modules/talkinghead.mjs:3512` (production, tested) | MIT |
| conversation-state (contested) | orchestration | has | talking-avatar: `src/TalkingAvatar.ts:322` (production, no test) | MIT |
| event-bus | control-protocol | partial | perxona-connect-kit: `samples/express/public/demos/embed/app.js:110` (production, no test) | Apache-2.0 |
| subtitles (contested) | speech-output | missing | dialoglab: `client/src/libs/talkinghead.mjs:2647` (experimental, no test) | MIT |
| speech-timing-protocol | control-protocol | has | face-to-voice: `agent/src/character.ts:376` (production, no test) | MIT |
| ndjson-stream | control-protocol | missing | face-to-voice: `web/src/app/api/voice/speak/route.ts:2` (production, tested) | MIT |
| tts-proxy | control-protocol | partial | dialoglab: `server/tts.js:228` (demo, no test) | MIT |
| speech-source | orchestration | has | face-to-voice: `web/src/lib/lipsync/source.ts:17` (production, tested) | MIT |
| control-api | control-protocol | missing | talking-avatar: `src/TalkingAvatar.ts:139` (production, no test) | MIT |
| llm-dispatch (contested) | control-protocol | has | companion-avatar: `apps/vanilla-client/src/agent/ToolRegistry.js:151` (production, no test) | PolyForm-NC-1.0.0 |
| inline-tags (contested) | control-protocol | missing | aiavatarkit: `aiavatar/adapter/base.py:34` (production, tested) | Apache-2.0 |
| cue-dispatch (contested) | orchestration | missing | aiavatarkit: `aiavatar/adapter/websocket/server.py:42` (production, tested) | Apache-2.0 |
| llm-chunk (contested) | orchestration | has | aiavatarkit: `aiavatar/sts/llm/base.py:362` (production, tested) | Apache-2.0 |
| multi-agent (contested) | orchestration | missing | dialoglab: `server/chat.js:128` (demo, no test) | MIT |
| hosted-presenter | control-protocol | missing | perxona-connect-kit: `samples/express/public/demos/interview/app.js:404` (production, no test) | Apache-2.0 |
| text-prep | speech-output | missing | face-to-voice: `web/src/lib/server/characterPrompt.ts:83` (production, tested) | MIT |
| avatar-validation | other | missing | perxona-connect-kit: `tools/vrm-uploader/upload-vrm.sh:694` (production, tested) | Apache-2.0 |
| dev-mock | orchestration | has | face-to-voice: `web/src/lib/server/elevenlabs.ts:224` (demo, tested) | MIT |
| live-agent | orchestration | partial | face-to-voice: `agent/src/character.ts:243` (production, tested) | MIT |
| osc-platform | control-protocol | missing | aiavatarkit: `aiavatar/face/vrchat.py:36` (demo, no test) | Apache-2.0 |
| blendshape-stream | expression | missing | talkinghead: `modules/talkinghead.mjs:3785` (production, tested) | MIT |

## Family notes

### audio-bands
Mouth opening and viseme choice come straight from live audio bands, spectral centroid or RMS, with no word or phoneme timing. Companion-Avatar has it in `packages/core/src/services/visemes/audioLipSync.ts:122` and in the vanilla client's band reader (`apps/vanilla-client/src/app.js:64`). The reference, aiavatarkit's legacy engine (`examples/websocket/html/lipsync.js:307`, demo), reads the 256 samples at the playhead, takes RMS and a windowed spectral centroid, and picks closed, half or open from smoothed thresholds. We would take its choice to analyse the window at the playhead rather than at arrival, and its cheap centroid vowel hint.

### loudness
Mouth openness follows a live loudness measure, such as band energy or 10 ms RMS blocks, while the lips keep their own shape. Companion-Avatar has it in `packages/core/src/services/visemes/phonemeTiming.ts:162`, which takes the larger of an audio jaw estimate and the text jaw and scales other keys by loudness between 0.4 and 1.3. The reference, face-to-voice's gate (`web/src/lib/lipsync/evaluator.ts:91`, production, tested), measures loudness against the loudest 10 ms block nearby so a quiet tail still opens, and holds closures back while the voice is loud. We would take the split of openness (from loudness) and shape (from phonemes).

### onset-activity
An analyser or loudness meter on the voice reports when speech starts, stops or peaks, and words or cues are pinned to those onsets. Companion-Avatar is partial, through its FFT band lip sync (`packages/core/src/services/visemes/audioLipSync.ts:122`), which sets a speaking flag from band energy and pins nothing to onsets. The reference, face-to-voice's live voice pinning (`web/src/lib/lipsync/live.ts:297`, production, tested), plays the live voice through a meter with a 130 ms hold, so the mouth sees each sound before it is heard. We would take the fixed hold, and drift correction against the sender's loudness rather than against TTS timestamps.

### mfcc-profile
Live audio is matched against per-phoneme MFCC profiles to pick a vowel or consonant shape. Companion-Avatar has no MFCC code: a search of its source for MFCC found none, so the family is missing. The reference, aiavatarkit's uLipSync-style profile (`examples/websocket/html/mfcc-lipsync.js:300`, demo, tested), computes MFCCs at the playhead, scores each phoneme's calibrated average by cosine similarity, and maps the scores to mouth shapes. The method comes from uLipSync, which is MIT and needs attribution; we would take the per-voice calibration set stored as JSON, since the profiles depend on the voice.

### mel-cnn
A trained model maps audio features to viseme or ARKit weights, either a causal streaming CNN on log-mel frames or a hosted ARKit-52 service. Companion-Avatar has no learned lip-sync model, so the family is missing. The reference, talking-avatar's classifier (`src/visemeModel.ts:147`, production, tested), runs a small causal CNN over 80 mel bands every 10 ms and emits viseme classes that a table maps to Oculus shapes. Its weights are MIT in that repository but derive from LibriTTS-R under CC BY 4.0, so attribution applies, and the model is English-trained; we would evaluate it as a provider-independent source before adopting it.

### audio-worklet
Live PCM moves in and out of the page through an AudioWorklet in fixed blocks, with one shared context, a user-gesture unlock and playback queue metrics. Companion-Avatar has no worklet transport, so the family is missing. The reference, talkinghead's stream transport (`modules/playback-worklet.js:15`, production, tested by a manual browser suite), queues the chunks it receives and emits playback-started and playback-ended events, but has no jitter buffer, so late chunks cause audible underruns. We would take the explicit started and ended events as the handshake that lip sync and the UI wait on.

### clock-sync
Visemes and keyframes are timed to the audio output clock, with output-latency and Bluetooth corrections, a pre-roll shift and a gate that holds data until audio starts. Companion-Avatar is partial through its boundary word clock (`packages/engine/src/lipsync/BoundaryTimeline.ts:103`), and no output-latency or Bluetooth handling exists in its packages or apps. The reference, face-to-voice's heard clock (`web/src/lib/lipsync/clock.ts:18`, production, tested), takes the time sound reaches the listener from the output latency, adds a fixed Bluetooth allowance and an iPhone correction, and carries Chrome's 10.7 ms clock steps. We would take a per-device latency correction, which costs nothing per frame.

### sampled-queue
Visemes from clips and streams go into one time-ordered queue, which each frame samples at the playhead, trims, and falls back to a rest mouth when no timeline is loaded. Companion-Avatar is partial through its speech timings bus and source arbitration (`packages/core/src/services/face/speechSource.ts:174`), which pick one producer per frame rather than sharing one queue. The reference, talking-avatar's shared event queue (`src/TalkingAvatar.ts:116`, production, no test), keeps one event array with history trimming. Detaching a stream clears the whole array, and so does stopping speech during a clip, so one source can silence another; we would keep one queue per source, each cleared on its own.

### word-timed
Each word's start time and duration are expanded into viseme keys by a language rule set, so the mouth follows the word timeline. Companion-Avatar has it in its legacy word sequence (`packages/core/src/services/visemes/visemesService.ts:93`, production, tested), which turns whisper-style word timings into per-viseme items with attack and release shaping. The reference, talkinghead's word-timing path (`modules/talkinghead.mjs:3143`, production, no test), runs the language module on each word and places its visemes inside the word span, capped at 200 ms per viseme. We would take the per-viseme span cap and the spare-time vowel level as cheap heuristics for word-level timing.

### engine-visemes
The speech engine returns viseme ids with their own start times and durations, and the client plays them as keyframes without expanding words itself. Companion-Avatar has the HeadTTS route (`apps/proxy/src/routes/tts.ts:90`, demo, tested), which returns word timings and Oculus viseme ids with millisecond values. The reference, talkinghead's explicit-viseme branch (`modules/talkinghead.mjs:3160`, production, tested), makes one keyframe per viseme, but the branch sits inside the words branch (closed at line 3192), so visemes sent without words are ignored, and unknown viseme names are dropped without error at dispatch. We would accept engine-native viseme streams directly, as the Azure example does, but only with word times present and names validated.

### char-timestamps
The provider returns a timestamp for each character of the spoken line, and each letter's span maps onto a viseme shape. Companion-Avatar is partial: its character-count heuristic (`packages/core/src/services/visemes/phonemeTiming.ts:96`) estimates each character's duration and does not use provider stamps. The reference, face-to-voice's ElevenLabs character times (`web/src/lib/lipsync/player.ts:273`, production, tested), streams per-character timestamps with the 24 kHz audio, and the browser places each sound at its stamped time. The provider documentation says version 4 stamps can sit about 0.2 s off, which was not reproduced; we would take the provider's character times as the baseline, since they arrive with the audio.

### forced-alignment
After a line's audio is complete, its known text is aligned to the audio on the server, and words squeezed to a few milliseconds are widened back to a usable length. Companion-Avatar has no forced alignment, so the family is missing. The reference, face-to-voice's per-line alignment (`web/src/lib/server/speech.ts:43`, production, tested), sends the WAV and text for alignment, uses the returned character times in place of the stamps, and caches the aligned clip with its audio; the word repair is in `web/src/lib/server/alignSpeech.ts:97`. Alignment adds roughly 0.2 to 0.35 s before a new line plays, so we would take the align-once-and-cache pattern with stamps as the fallback.

### boundary-clock
The browser's speech synthesis boundary events mark the start of each word, and each word's duration is corrected when the next boundary arrives. Companion-Avatar is the only source for this family, in `packages/engine/src/lipsync/BoundaryTimeline.ts:103` (production, tested), which records each word from the event's character index and elapsed time and closes the last word when the utterance ends. No outside member exists, so nothing is taken from elsewhere. The family is backed only by our code, and reuse of that code is limited to noncommercial work.

### grapheme-table
Each letter maps to one viseme through a fixed table, with a relative duration per viseme and no dictionary or context rules. Companion-Avatar has a Latin and IPA table with duration weights (`packages/core/src/services/visemes/phonemeTiming.ts:36`, production, tested), where vowels weigh 1.5 and silence 0.5. The reference, talkinghead's Finnish grapheme table (`modules/lipsync-fi.mjs:14`, production, no test), merges a repeated viseme into the previous one at 70 percent of its duration and gives spaces and punctuation fixed pause weights. We would take the repeated-viseme merge and the pause weights as a reviewable baseline for languages with near one-to-one spelling.

### letter-rules
Ordered, context-sensitive letter rules based on NRL letter-to-sound rules turn words that have no dictionary entry into viseme sequences. Companion-Avatar has them in `packages/core/src/services/visemes/lipsync/lipsyncEn.ts:1`, and schedules the result in `packages/engine/src/lipsync/VisemeSchedule.ts:152`. The reference, face-to-voice's English rules (`web/src/lib/lipsync/lipsync-en.ts:1`, production, tested), spell digits out first so numbers still move the mouth. The rules are adapted from TalkingHead (MIT), whose attribution must be kept if the code is taken; we would take a rule-based fallback so unknown words still move the mouth, sharing one viseme set with the dictionary path.

### phoneme-dict
Words are looked up in the CMU Pronouncing Dictionary and each phoneme maps to a viseme, which is more accurate than letter rules but covers only dictionary words. Companion-Avatar has no dictionary lookup, so the family is missing. The reference, face-to-voice's CMU mapping (`web/src/lib/lipsync/cues.ts:173`, production, tested), receives each line's phonemes from the server's pronouncing step (`web/src/lib/server/pronounce.ts:1`), maps each to a viseme cue with glide, nasal, back and lateral flags, and falls back to letter rules for unknown words. CMUdict is under a BSD-style licence, so its attribution travels with the data; we would take the dictionary-first, letter-rules-second order.

### lang-module
Each language ships as a module loaded by naming convention, supplying text preprocessing and word-to-viseme conversion, so a new language plugs in without core changes. Companion-Avatar has no language modules, so the family is missing. The reference, talkinghead's module loader (`modules/talkinghead.mjs:2818`, production, no test), calls the requested language module's preprocessing, or the first loaded one, and its Finnish module spells out symbols and numbers and strips characters the language does not use. We would take per-language normalisation inside the module, so numbers and currencies are read the way that language's speech engine reads them.

### envelope
Each viseme ramps in before its start, holds, and ramps out after its end, and bilabial closures get a minimum duration and their own ramp lengths. Companion-Avatar has the trapezoid envelope in `packages/engine/src/lipsync/VisemeSchedule.ts:42` (production, tested), with 30 ms ramps and a 35 ms minimum for the PP closure. The reference, talking-avatar's ramp and closure override (`src/coarticulation.ts:29`, production, tested), ramps in over 80 ms (95 ms for lip-heavy classes), holds 70 percent of each segment, and blends overlaps at 78 percent of full weight. We would take the anticipatory ramp-in and the closure override, so the mouth appears to lead the sound without added latency.

### cue-placement
Cues are moved onto measured audio: the line start snaps to voice onset, releases follow the sound, a phrase-final vowel holds to the pause, and a missing vowel stamp is covered by the nearer open vowel. Companion-Avatar has no equivalent, so the family is missing. The reference, face-to-voice's placement (`web/src/lib/lipsync/placement.ts:332`, production, tested), moves the line start to voice onset, closures onto a quiet-then-burst, and vowels onto loudness peaks, with each step behind its own flag. We would take one switchable step at a time, so each correction can be A/B tested; the file is large (755 lines) and tuned to measured data.

### coart
Context rules shape the mouth beyond each sound: tongue-only sounds borrow the nearest lip shape, lips round around U and O for p, b and m, a vowel across a quick consonant is held as one, and the tongue tip has its own track. Companion-Avatar is partial through its viseme schedule (`packages/engine/src/lipsync/VisemeSchedule.ts:42`), which covers ramps and closure timing. The reference, talking-avatar's tongue-only borrowing (`src/coarticulation.ts:70`, production, tested), lets h, l, t, d, n, k and g take the nearest lip shape within 250 ms at 25 percent strength. We would take that cheap layer for rigs without tongue morphs; its last viseme holds until the next event, so a stalled stream freezes the mouth.

### viseme-shaping
Per-viseme gains and ARKit rounding add-ons shape the final mouth, and a run filter needs a class to persist before it switches and backdates the change. Companion-Avatar is partial through its legacy word sequence (`packages/core/src/services/visemes/visemesService.ts:93`), which applies attack, release and gain to each viseme. The reference, talking-avatar's run filter (`src/visemeDetector.ts:53`, production, tested), emits a new class only after it persists for two 10 ms frames and stamps it at the centre of its first frame. We would take the two-frame hysteresis with backdated timestamps, which stops mouth twitching without adding latency, while noting that it also removes genuine one-frame sounds mid-word.

### smoothing
Each frame moves a mouth morph toward its target by a capped step or an exponential approach, so shapes never snap. Companion-Avatar eases its FFT bands toward each new value by a fixed 0.35 per frame (`packages/core/src/services/visemes/audioLipSync.ts:122`, production, tested). The reference, face-to-voice's mouth writer (`web/src/lib/lipsync/mouth.ts:107`, production, tested), converts each change to lip gap, jaw, width and rounding in millimetres per second, with a cap and a time constant per shape. While the voice is heard the mouth sliders are replaced, and they fade back over 0.8 s after speech ends; we would take the per-frame speed cap expressed in millimetres.

### vrm-vowel-presets
Visemes or wlipsync output are folded onto the five VRM 1.0 vowel presets (aa, ih, ou, ee, oh), taking the largest weight where shapes collapse onto one preset. Companion-Avatar has this in `packages/core/src/services/visemes/visemesService.ts:330` (production, tested), which chooses five-shape mode when the VRM exposes all five presets and none of PP, FF or TH. The reference, perxona-connect-kit's uploader check (`tools/vrm-uploader/upload-vrm.sh:736`, demo, tested), counts the mouth presets a model binds and records a wlipsync mode when the ARKit set does not resolve fully, but it only records the choice and its runtime is not in the repository, so the handbook's claim about live lip sync is unverified. We would take choosing the lip-sync path from measured capability and printing the chosen mode in the validation report.

### mix-shapes
Oculus viseme shapes and extra morph targets are built as weighted sums of ARKit position and normal deltas, either baked offline or computed at runtime. Companion-Avatar bakes them offline from weighted blends of ARKit mouth and jaw shapes (`pipeline/lib/facemorphs.py:130`, production, no test). The reference, talkinghead's runtime mixer (`modules/talkinghead.mjs:1145`, production, no test), sums weighted deltas into a new morph target on each mesh and creates five extra expression targets only where the avatar lacks them. We would take building missing expression channels at load time from existing shapes, so one animation vocabulary works across exporters; it allocates morph buffers per mesh, and that cost was not measured.

### offline-face
A linear parametric face model is exported offline as glTF morph targets, with emotion morphs averaged from sampled decodes and mouth presets solved to measured geometry. Companion-Avatar is partial, through its offline viseme bake (`pipeline/lib/facemorphs.py:130`). The reference, face-to-voice's GNM export (`pipeline/src/ftv_pipeline/export_glb.py:4`, offline, tested), bakes each identity, expression and semantic component into morph targets with an error measured in micrometres, so the browser mixes about 125 weights and never evaluates the model. The GNM model is Apache-2.0 and its weights file is fetched rather than vendored, while derived head GLBs are shipped; we would take baking a linear model into morph targets with a measured error bound.

### sprite-2d
A 2D character swaps mouth or face images from the lip-sync result or a precomputed mouth track, with a latest-wins revert for face changes. Companion-Avatar has no 2D sprite path, so the family is missing. The reference, aiavatarkit's image avatar (`examples/websocket/html/image-avatar.js:96`, demo, tested), maps each lip-sync result without keeping state to closed, half, open, u or e, with the mouth as a separate image layer over the face. We would take a stateless viseme-to-sprite table with confidence gating as the cheapest mouth for a 2D avatar, noting that it re-decides the mouth every frame and so has no hold time.

### vrm-expr-presets
Emotion, look and face names are mapped onto VRM expression presets, or ARKit names are folded onto the presets a VRM model exposes. Companion-Avatar has this in `packages/engine/src/face/rigs/vrmExpressionRig.ts:107` (production, tested), which drives an ARKit name directly when the VRM exposes it and otherwise folds ARKit keys onto presets with a per-key scale. The reference, aiavatarkit's face-tag table (`examples/websocket/html/vrm-idle.js:266`, demo, tested), lowercases the face name, looks it up in one table, zeroes the previous preset, and reverts to neutral after the duration. We would take a small named emotion vocabulary mapped to the rig's presets in one table, so the model picks from a short list.

### layered-morphs
Morph values come from ordered layers or from additive layers, so one source wins per key and the others keep their state. Companion-Avatar has this in `packages/engine/src/face/FaceCompositor.ts:145` (production, tested), with BASE, EMOTION, SPEECH and VITALITY layers, each replacing or taking the maximum. The reference, face-to-voice's morph layer store (`web/src/lib/morphs/store.ts:127`, production, tested), keeps the slider values as the base and named additive layers on top, with each animation layer scaled by a per-face cap. We would take the idea of keeping the held shape and the passing motion (blink, mouth) in one store, so a blink never overwrites a slider.

### direct-setters
Callers write morph values directly through setValue, setFixedValue, setBaselineValue or accessors, and per-avatar baseline offsets are applied at load. Companion-Avatar is partial, through its compositor (`packages/engine/src/face/FaceCompositor.ts:145`), which takes weighted contributions per layer. The reference, talkinghead's override channels (`modules/talkinghead.mjs:1678`, production, no test), makes setFixedValue override every other source and setValue write the system field with an optional hold, and its realtime path bypasses smoothing but has no caller in the repository. We would take a documented, priority-ordered override API, so tracking and manual controls share one path into the rig.

### morph-binding
Standard morph names (ARKit, Oculus, MMD, Ready Player Me) are matched or remapped to each model's own morph targets, with fallbacks, and every mesh sharing a name is covered. Companion-Avatar has this in `packages/engine/src/face/rigs/morphTargetRig.ts:94` (production, tested), which writes ARKit weights to every mesh that shares a name, and in `packages/engine/src/rig/avatarSource.ts:66` (production, tested), which adds morph-target parameters to Ready Player Me model URLs. The reference, talking-avatar's name map (`src/renderer.ts:16`, production, no test), maps each standard name to one or more of the avatar's own morph names, and an empty array switches a name off. We would take the per-avatar name map as the retargeting layer for mixed morph vocabularies, noting that custom entries override built-in ones.

### face-tiers
A model is classified by how many ARKit or Oculus names it carries, so the app picks the richest face mode it can drive. Companion-Avatar has this in `packages/core/src/services/face/faceRigFactory.ts:42` (production, tested), with ARKit at 60 percent of the 52 names, Oculus at 66 percent of 15 and basic VRM at 80 percent of five mouth presets, but its FACS and MetaHuman tiers are roadmap only. The outside member is a talking-avatar stub (`avatars/female.glb:1`) noting that the built-in asset carries ARKit eye, smile and brow channels that nothing drives. We would take that idea: drive those existing channels from our own gaze and emotion logic, with no new assets.

### emotion-baselines
A named emotion is a sparse set of morph targets, applied as a baseline and relaxed back to neutral after a performance. Companion-Avatar has this in `packages/core/src/services/emote/configs/moodConfigurations.ts:27` (production, tested), with sparse ARKit baselines per emotion, and in `packages/core/src/services/emote/emoteService.ts:226` (production, tested), which eases the emotion back to neutral with an ease-out cubic. The reference, face-to-voice's emotion pairs (`web/src/lib/emotion.ts:137`, production, tested), uses one morph pair per emotion, one for brows and lids and one for mouth and cheeks, cross-fades over 0.45 s, and steps the lower face back to 30 percent while the voice is heard. We would take the upper and lower split, so the mouth stays readable while the eyes carry the emotion.

### emotion-detect
An emotion is inferred from the reply: a keyword scan, a leading tag the model writes, a field on the message, or a structured score mapped through a table. Companion-Avatar has the keyword scan in `packages/core/src/integration/emotionIntegration.ts:22` (production, tested), which matches fixed keyword and emoji substrings in a fixed order and defaults to neutral. The reference, face-to-voice's mood tag (`agent/src/mood.ts:16`, production, tested), reads a leading tag with a known emotion and a strength from 0 to 3 before any text is spoken, removes it, and publishes the mood when that reply's audio starts. We would take one leading tag per reply, which keeps the face in step with the voice; it relies on the model obeying the tag rule.

### emotion-param
The emotion, intensity or mood travels as a parameter of the speech call, and the server maps it to a voice tag, prosody or presentation style. Companion-Avatar is partial through its reaction map (`packages/core/src/services/useAgent.ts:275`), which maps emotions to gesture categories and speeds rather than to a voice setting. The reference, face-to-voice's server emotion tags (`web/src/lib/server/emotion.ts:30`, production, tested), accepts only allow-listed emotion ids, quantises intensity to quarter steps, and builds the delivery tag on the server, so the browser never supplies tag text. We would take a per-emotion, per-strength delivery table for the voice model, which keeps face and voice decoupled.

### morph-limits
A limiter works out from geometry how far the blink, emotion and mouth morphs may go before the face deforms, and stacked fine-tune controls are capped so they stay face-like. Companion-Avatar has no such limiter, so the family is missing. The reference, face-to-voice's fine-tune reach (`web/src/lib/morphs/fxReach.ts:1`, production, tested), limits each expression control by the envelope of what real expressions reach, plus a tolerance, and by a geometry limit; its constants live in a data file that was not opened here. We would take the envelope cap, so a combination cannot reach a face that no real expression makes.

### blink
Blinks fire at random intervals with a short close-and-open shape, and the lids follow the gaze when the eyes look down. Companion-Avatar has this in `packages/core/src/services/emote/emoteService.ts:32` (production, tested), which schedules a blink 2 to 8 s after the previous one and runs a 150 ms sine-shaped close. The reference, face-to-voice's blink layer (`web/src/components/scene/IdleLife.tsx:66`, production, tested), draws a skewed random interval with a mean of 3.5 s, clamped to 0.8 to 8 s, and some blinks close only to 70 percent or are doubled. We would take the skewed interval with occasional partial and double blinks in place of a fixed period.

### saccade
Small random eye jumps are scheduled at intervals, with idle and speaking variants, and fixational drift keeps the eyes from looking frozen. Companion-Avatar has saccade targets in `packages/core/src/services/emote/avatarDynamics.ts:39` (production, tested), which change every 0.8 to 2.2 s and about 2.5 times more slowly when idle. The reference, face-to-voice's saccade and drift (`web/src/components/scene/IdleLife.tsx:128`, production, tested), fires a saccade every 0.6 to 2.5 s with its amplitude squared, so small jumps dominate, and adds a slow sum-of-sines drift. We would take the squared amplitude and the slow drift, which read as alive with no target to track.

### pointer-gaze
The eyes follow the pointer, with random saccades on top, and gaze is split between head and eyes. Companion-Avatar has this in `packages/core/src/services/emote/avatarDynamics.ts:39` (production, tested), and takes the 3D pointer as its only live gaze input (`packages/core/src/components/scene/avatar/AvatarModel.tsx:736`). The reference, face-to-voice's cursor follow (`web/src/lib/pose.ts:66`, production, tested), turns the pointer into a look of up to 30 degrees yaw and 20 degrees pitch, gives the head 35 percent and the eyes the rest, and returns to base 2.5 s after input stops. We would take the head-and-eye split with an eye clamp, so the head turns only when the eyes run out of range.

### camera-target
The eyes or head aim at the camera, a speaking target or a visible viewer, with view cones and a switch per avatar. Companion-Avatar has this in `packages/core/src/services/emote/modules/gazeService.ts:78` (production, no test), which treats a viewer as visible inside a focused cone (45 by 30 degrees) or a peripheral cone (100 by 70 degrees) and gives focused viewers eye tracking. The reference, talkinghead's look-at-camera (`modules/talkinghead.mjs:3938`, production, no test), uses the speakTo target when one is set and the camera otherwise, and turns the eye-to-target direction into yaw and pitch with empirical scale factors. We would take a single speakTo target, so an avatar can address the camera, a point or another avatar through one call.

### screen-gaze
A screen point is projected into the eyes' frame and converted to eye and head rotation, optionally for a timed interval. Companion-Avatar is partial through its pointer gaze (`packages/core/src/services/emote/avatarDynamics.ts:39`), which turns a pointer position into a look. The reference, talkinghead's look-at-screen (`modules/talkinghead.mjs:4105`, production, no test), projects the eye midpoint into screen space, maps the requested point to rotation ranges, and queues the result as a timed body and eye rotation. We would take the projected eye-midpoint mapping so the avatar can look at interface elements, but its ranges use the window size and so are off inside embedded frames.

### eye-contact
A timed flag turns on a camera lock, so the eye morphs hold the camera for as long as the flag is on. Companion-Avatar is partial through its viewer-visibility gaze (`packages/core/src/services/emote/modules/gazeService.ts:78`), which decides whether a viewer is in view and whether to track with the eyes or the head. The reference, talkinghead's eye-contact lock (`modules/talkinghead.mjs:2536`, production, no test), converts head rotation into a small yaw and pitch and writes the eye morphs so the eyes stay on the camera while the head turns. We would take eye compensation derived from head orientation, which keeps contact steady during head sway; its clamped linear map has no per-avatar calibration, and its timed variant has no caller.

### eye-geometry
Eye pivots follow the face's identity shape, the eye shader draws the iris and lid shadow from the head matrix, and hair, brows and lashes are tied to nearby skin vertices at load. Companion-Avatar has no equivalent, so the family is missing. The reference, face-to-voice's skin-tied follow (`web/src/lib/groomFollow.ts:132`, production, no test), ties each hair root to its three nearest skin vertices when the model loads, so strands, brows and lashes move with the skin's live morph offsets. We would take per-root skin weights and a root-offset texture, so hair and brows follow expressions with no runtime simulation; the hair itself has no physics.

### head-channels
Head yaw, pitch and roll come from named channels or sliders, summed with body rotation and clamped to per-axis limits. Companion-Avatar is partial through its vanilla gaze controller (`apps/vanilla-client/src/character/GazeController.js:20`). The reference, face-to-voice's pose sliders (`web/src/lib/pose.ts:128`, production, tested), sets head yaw, pitch and roll and gaze yaw and pitch in degrees, each within fixed limits, and eases the base pose with 0.35 s damping. We would take head and gaze as separate degree-limited channels, both summed by one per-frame writer.

### head-target
The head and neck turn toward a target such as the pointer, a viewer or the user's head pose, with clamped yaw and pitch and eased smoothing. Companion-Avatar has this in `packages/core/src/services/emote/avatarDynamics.ts:45` (production, tested), which takes 0.6 of the pointer's x as target yaw, clamps yaw to 0.45 rad and pitch to 0.25 rad, and splits the turn across head, neck and spine (0.5, 0.3 and 0.2). Its neck gaze (`packages/core/src/services/emote/modules/gazeService.ts:152`) clamps yaw to 80 degrees and pitch to 70 for peripheral viewers. No outside member exists, so nothing is taken from elsewhere; the split and the clamps are ours to keep under test.

### nod-sway
Head nods and sway respond to speech or listening: loudness peaks, voice activity or a probabilistic move during eye contact trigger a short downward or sideways motion. Companion-Avatar has no nod or sway response in this family, so the family is missing. The reference, face-to-voice's speech and listening nods (`web/src/lib/talk/session.ts:244`, production, no test), plays a slow nod while the visitor's microphone is the active speaker and an acknowledging nod as the agent moves from listening to thinking. We would take nods tied to conversation state rather than random timers, so the head moves for a reason; it depends on the client library's active-speaker detection.

### reveal
A new face forms from a bubble-like morph shader while the head swings in from an offset, with the parts released together on one clock. Companion-Avatar has no reveal effect, so the family is missing. The reference, face-to-voice's reveal shader (`web/src/lib/morphShader.ts:1`, production, no test), pulls each vertex onto a bubble sphere and releases it into place as progress runs from 0 to 1, with vertices far from the face point starting later; no test covers it. We would take a reveal as one shader term with a small per-vertex stagger instead of a per-part animation.

### framing
The camera frames the face or full figure from presets or from morph-deformed vertices, the stage can be made transparent, and materials are calibrated on load. Companion-Avatar has no equivalent in this family, so it is missing. The reference, talking-avatar's framing (`src/renderer.ts:74`, production, no test), takes the face centre from morph-moved vertices, falls back to the Head node and then to a point near the top of the model, and places a 22-degree eye-level camera that frames 0.42 m of height, refitted on resize. We would take framing from morph-deformed face vertices, so it stays right when the avatar is swapped; the camera is set on load and on resize only.

### body-base
With no clip driving the body, the torso hovers or leans, body rotation spreads across spine, hips and legs, and the hips move each frame so both feet stay on the floor. Companion-Avatar has the hover, lean and sway base posture in `apps/vanilla-client/src/character/AnimationController.js:93` (production, no test). The reference, talkinghead's ground-contact correction (`modules/talkinghead.mjs:2736`, production, no test), moves the Hips object each frame from the lowest point of the armature and the two toe bases, so poses with different leg lengths still rest on the floor. We would take that per-frame contact correction; its cost has not been measured, since it scans the whole armature every frame.

### breath-sway
A breath cycle or noise-driven sway moves the chest, spine, arms or head while idle, and rest-pose offsets hold the arms relaxed. Companion-Avatar has this in `packages/core/src/services/emote/avatarDynamics.ts:225` (production, tested), with fixed rest offsets and a breath phase that moves the upper spine and shoulders. The reference, face-to-voice's idle sway and breathing (`web/src/components/scene/IdleLife.tsx:111`, production, no test), sums three incommensurate sines per head axis so the sway never visibly repeats, and adds a 4.2 s breathing sine with a small bob; both stop under reduced motion. We would take the sum of incommensurate sines for idle drift, since it gives an alive look with no animation data; the model moves only the head.

### idle-loops
Idle behaviour is a set of timed loop templates per mood or state: micro-expressions, brow and cheek ticks, look-ahead poses, eye and head wander, and personality-weighted cycling. Companion-Avatar has the ticks in `packages/core/src/services/emote/modules/facialTicksService.ts:21` (production, tested) and cycles clips by personality in `packages/core/src/services/animation/animationService.ts:288` (demo, tested). The reference, talkinghead's idle templates (`modules/talkinghead.mjs:2558`, production, no test), start a new instance of each loop when one ends so idle motion is re-sampled, and scale head and eye loops to a quarter of their amplitude (not their period) while speaking. We would take probability-weighted templates re-sampled each cycle; the restraint factor is a hard-coded constant.

### pose
Named poses are stored as bone positions and rotations, and the base pose eases toward a target with additive per-bone deltas. Companion-Avatar is partial through its procedural base posture (`apps/vanilla-client/src/character/AnimationController.js:93`). The reference, talkinghead's pose library (`modules/talkinghead.mjs:271`, production, no test), stores ten named poses with standing, sitting, lying, kneeling or bend flags, and mirrors a pose so the weight moves to the other leg when the template changes. We would take a small set of named, weight-aware poses with mirroring, so body-language variety costs little authoring; its restraint limits the torso and legs, not the arms.

### locomotion
The avatar turns toward a target until the heading error is small, then walks at a set speed, slowing while the turn is still large. Companion-Avatar has this in `apps/vanilla-client/src/character/Locomotion.js:138` (production, no test), which turns at 3.0 rad/s until the heading error is under 0.25 rad and then walks at 0.9 m/s, and in `packages/engine/src/locomotion/steering.ts:31` (demo, tested), which holds the pure steering functions apart from the scene. No outside member exists, so the family is backed only by our code. We would take nothing from outside; the pure steering functions are the part worth keeping under test.

### gesture-lib
Named gestures are stored as bone rotations or pose overrides for arms and fingers, and played with blend, mirror and timeout options. Companion-Avatar has this in `apps/vanilla-client/src/character/AnimationController.js:206` (production, no test), which runs six procedural one-shots (wave, nod, shake, point, celebrate, think) over bone rotations. The reference, talkinghead's gesture overrides (`modules/talkinghead.mjs:4611`, production, no test), stores eight named gestures as arm and finger quaternions, mirrors them on request, and restores the template after a timeout. We would take sparse pose overrides with a timed release, so a gesture can layer over any idle pose.

### gesture-triggers
A click, startup, a speech-time draw or an emotion picks a gesture or emote. Companion-Avatar has a startup greeting trigger (`packages/core/src/services/animation/config/animationClips.ts:207`, production, tested), an emotion-to-gesture trigger (`packages/core/src/services/useAgent.ts:275`, production, tested) and a click handler (`packages/core/src/components/scene/avatar/AvatarModel.tsx:857`, production, no test). The reference, dialoglab's random gesture loop (`client/src/components/experience/ExperienceMode.jsx:487`, demo, no test; the same loop is in `client/src/components/nodeeditor/utils/NodeEditorUtils.tsx:139`), picks side or shrug at random during speech, ignoring the text and mood, and its exit guard reads a property the library never sets. We would take gestures chosen from the sentence (questions, agreement, emphasis) through the same play call.

### emoji-clips
Emoji and named expressions map to short keyframe lists with morph values and durations, and an emoji in speech text fires its clip. Companion-Avatar has no emoji clip library, so the family is missing. The reference, talkinghead's animated emoji clips (`modules/talkinghead.mjs:677`, production, no test), stores several dozen emoji keys as short keyframe lists and queues any emoji found in speech text, though a rescale value declared on each entry is never applied. We would take a small emoji-keyed clip library, so model output can carry mood through text alone.

### clip-playback
Clips from GLB, FBX, VRMA, VMD or a platform URL are loaded, cached and played on a mixer, with crossfades, stop and explicit play calls. Companion-Avatar has this in `packages/core/src/services/animation/animationService.ts:119` (production, tested), which crossfades immediate performances and queues the rest. The reference, talkinghead's Mixamo clip playback (`modules/talkinghead.mjs:4385`, production, no test), loads a Mixamo FBX clip, caches it by URL and index, plays it on an animation mixer for the requested duration, and fades in over 0.5 s. We would take a mixer-based clip path for full-body motion beside the pose tween, since it blends with morph-driven head and eye motion; its cache key ignores the scale factor.

### clip-catalog
Clips are declared with names, categories, blend times and key points, and a request picks a loaded clip by category through a fallback table. Companion-Avatar has this in `packages/core/src/services/animation/config/animationClips.ts:182` (production, tested), which declares the 34 GLB clips by name, category and blend time, and in `packages/core/src/services/animation/animationService.ts:334` (production, tested), which picks a random loaded clip of the category and walks a fallback table when none is loaded. The only outside member is a docs-only motion catalogue endpoint in perxona-connect-kit (`samples/express/server.mjs:256`), which no demo calls, so it is not used as the reference. We would take its idea of tagging motions so the app picks gestures by intent rather than by hard-coded id.

### clip-retarget
Motion clips are converted to the target model's humanoid bones at load, so one clip library drives many rigs. Companion-Avatar has this in `packages/core/src/components/scene/avatar/AvatarModel.tsx:138` (production, no test), which loads six VRMA clips, converts them against the target humanoid, and removes neck and head tracks so the gaze system owns the head. The reference, aiavatarkit's VRMA retarget (`examples/websocket/html/vrm-idle.js:433`, demo, tested), converts each loaded clip per model and caches it by name for that model; the conversion itself is done by an external package. We would take humanoid-normalised clips, so one gesture library performs on any character without per-model authoring.

### motion-auto
A hosted or local director reads the text and picks body motions and expressions, or a suggestion endpoint returns motion marks for plain text. Companion-Avatar has no automatic motion director, so the family is missing. The reference, perxona-connect-kit's Motion Director (`samples/express/public/demos/studio/app.js:195`, production, no test), is hosted and selects motions and expressions on each present call, switching selection off for an utterance that carries any inline motion mark; its logic is not in the repository. We would take an automatic director as the default, with hand-placed cues as exceptions.

### ik-solver
A chain solver iterates from a root bone to an end effector toward a target point, applying per-link angle limits. Companion-Avatar has no IK solver: a search of its source for IK, inverse kinematics, FABRIK, two-bone and CCD found none, so the family is missing. The reference, talkinghead's CCD solver (`modules/talkinghead.mjs:4755`, production, no test), keeps a shadow skeleton per arm, runs cyclic coordinate descent for up to ten iterations with per-joint Euler limits and an optional step cap, and is adapted from three.js's MIT solver. We would take a shadow chain with per-joint limits and a step cap for reach and gesture targets, which avoids arms passing through the body, though its Euler clamping near limits is untested.

### touch-reach
A pointer raycast finds the touched point on the avatar, and the nearest arm reaches to it with IK. Companion-Avatar has no touch reach, and its IK search found nothing, so the family is missing. The reference, talkinghead's touch reach (`modules/talkinghead.mjs:4171`, production, no test), raycasts from the pointer into the armature, solves IK for the arm whose shoulder is nearer the hit, sets the fist morph to open, and tweens both arms back to their template poses over one second on a miss. We would take the raycast and nearest-limb choice for pointer reach; the raycast hits the full armature rather than a collider, so thin parts can be missed.

### speech-hands-ik
While the avatar stands and speaks, a random share of calls solves both arms with IK toward randomised targets, so the hands move with the speech. Companion-Avatar has no speech-driven hand motion, so the family is missing. The reference, talkinghead's talking hands (`modules/talkinghead.mjs:4191`, production, no test), runs on about half of the speech calls unless a clip, gesture or non-standing pose is active, solves CCD for both hands toward random points in front of the chest, and eases them out and back over one to three seconds. We would take random points in a gesture volume solved by CCD, which varies hand motion without a clip library, though the right arm has no joint limits, unlike the left.

### bone-map
Bones are found by name pattern, alias list, the VRM humanoid map or a per-bone offset table, so one control code addresses many rigs. Companion-Avatar has this in `packages/engine/src/rig/boneResolver.ts:89` (production, tested), which maps sixteen humanoid slots through anchored patterns and uses the VRM humanoid lookup first when one is present. The reference, talkinghead's rig adjustment (`modules/talkinghead.mjs:1299`, production, no test), applies per-bone position and rotation offsets to the Mixamo skeleton before morph and pose bones are read, and stores the options per avatar. We would take per-avatar rig corrections kept beside the avatar config, so one motion library fits several exporters; the mesh rebinding it performs was not inspected in detail.

### spring-chain
Hair, cloth or extra bones follow the body through spring-damper or Verlet chains, or through the VRM spring-bone update. Companion-Avatar has this in `packages/engine/src/motion/SpringChain.ts:233` (production, tested), which simulates dangling chains as Verlet particles with stiffness, damping and gravity, and it also runs the VRM spring-bone update (`packages/core/src/components/scene/avatar/AvatarModel.tsx:842`, production, no test). The reference, talkinghead's dynamic bones (`modules/dynamicbones.mjs:594`, production, no test), integrates a per-axis spring-damper with velocity Verlet on each update, with exclusion spheres. We would take a compact Verlet spring-damper for hair and clothing without adding a physics engine; it depends on the frame clamp in the animate loop, and one axis has an acknowledged TODO.

### physics-rigid
A Bullet physics WebAssembly runtime is attached to an MMD scene so the model's rigid bodies and joints simulate. Companion-Avatar has no rigid-body physics, so the family is missing. The reference, aiavatarkit's MMD Bullet runtime (`examples/websocket/html/avatar3d/models/mmd/mmd-adapter.js:186`, demo, no test), starts a Bullet WebAssembly instance and carries on without physics if setup fails, though no test covers it and it relies on external MMD objects. We would take that fallback, so the avatar stays usable when physics cannot start.

### frame-loop
The avatar runs its own animation-frame loop or accepts a host loop, paced by model FPS, with a fixed order for gaze, locomotion, animation and lip sync. Companion-Avatar has this in `packages/core/src/components/scene/avatar/AvatarModel.tsx:635` (production, no test), with a priority hook that clears last frame's procedural offsets before the mixer ticks, and in the vanilla client's frame order (`apps/vanilla-client/src/app.js:64`). The reference, talkinghead's frame clock (`modules/talkinghead.mjs:3271`, production, no test), skips frames until the model FPS interval has passed and advances one animation clock by the scaled frame delta, though its stop call suspends the shared audio context. We would take one scaled animation clock for every channel, so slow motion or pauses apply to speech and motion alike.

### keyframe
Animation is a queue of timed keyframe items with easing and loops, generated from random templates, and items can carry commands such as speak, subtitles, pose or gesture that fire when their keyframe is reached. Companion-Avatar is partial through its crossfade queue (`packages/core/src/services/animation/animationService.ts:119`), which queues whole clips rather than keyframe items. The reference, talkinghead's template resolver (`modules/talkinghead.mjs:2233`, production, no test), walks each template's keys in a fixed order (state, mood, pose, view, body form), picks an alternative by cumulative probability, and accepts Gaussian ranges. We would take a nested template resolver keyed by state, mood and view, giving one authoring format for idle and gesture behaviour; the README calls the state key "talking" but the code uses "speaking", and the code wins.

### async-guards
Async attach, speak and load calls take a generation token, a superseded or disposed result is discarded, and per-URL model loads are cached with a retry on failure. Companion-Avatar has no generation-token guard in this family, so it is missing. The reference, talking-avatar's cancellation tokens (`src/TalkingAvatar.ts:160`, production, no test), gives each attach and speak call a token, and detaching, stopping or a newer call bumps it so late work exits quietly; a superseded speak resolves without playing, so callers must not read that as the clip ending. We would take generation tokens for async audio starts, so a late request cannot play after a newer one.

### stream-session
A live audio stream can be reconfigured, told that its audio has ended, interrupted or stopped, and a gap in the input restarts the timeline. Companion-Avatar has no streaming session lifecycle in this family, so it is missing. The reference, talkinghead's stream session (`modules/talkinghead.mjs:3531`, production, tested), lets the start call run again on a live session, posts a no-more-data notice so playback ends after buffered audio, and posts a stop on interrupt, though a second start call replaces the options and callbacks. We would take one long-lived session with explicit end, interrupt and stop calls, so a provider can barge in without tearing down the audio graph.

### speech-queue
Speech is queued as text, audio, marker, break or emoji items and consumed in order, and markers fire callbacks at their point. Companion-Avatar has no typed speech queue in this family, so it is missing. The reference, talkinghead's speech queue (`modules/talkinghead.mjs:3315`, production, no test), pushes typed items and consumes them one at a time, though with mute on its viseme keyframes are still queued and played by an anim-only branch. We would take one ordered queue of typed speech items with explicit break and marker entries, so speech, gestures and UI timing live in one place.

### interrupt
Stop or barge-in clears the speech queue and any audio playlist, resets emotion and visemes so the mouth closes, gates the remaining cues of an interrupted turn, and releases the send lock when speech ends. Companion-Avatar has this in its barge-in chain (`packages/engine/src/conversation/ConversationMachine.ts:82`, production, tested), which stops audio, relaxes emotes to neutral, resets visemes and closes the compositor at once. The reference, talkinghead's stop and interrupt path (`modules/talkinghead.mjs:3512`, production, tested), removes only the interruptible animation items (visemes, subtitles, blendshapes), so the lips stop without cancelling gestures or idle motion. We would take that narrow removal on barge-in; pauseSpeaking has no caller in the module or its test app.

### conversation-state
A state machine (idle, listening, thinking, speaking) sets mood, brow and idle behaviour, and returns to idle when a performance drains. Companion-Avatar has this in `packages/engine/src/conversation/ConversationMachine.ts:62` (production, tested), a total transition table over six states and twelve events, where illegal events are ignored and counted rather than thrown. The reference, talking-avatar's idle mode (`src/TalkingAvatar.ts:322`, production, no test), is a three-state layer: speaking while sound is detected, otherwise the status set by setStatus, and that mode alone sets blink rate and brow level. We would adopt its speaking, listening and thinking model as the idle state, with breathing and gaze drift keyed to the same state.

### event-bus
Scene and performance events are published as window events or lifecycle events, so a host can react without polling. Companion-Avatar is partial through its crossfade queue (`packages/core/src/services/animation/animationService.ts:119`), whose mixer finished event advances clips. The reference, perxona-connect-kit's presenter status events (`samples/express/public/demos/embed/app.js:110`, production, no test), report Initializing, Ready or Failed, with a message on failure. We would take the rules that clients attach the listener before initializing, since a stage can fail after initialisation has settled, and that a rejected key is terminal and cannot be retried.

### subtitles
The spoken text or its words go to a subtitle or highlight track as the audio plays, through a callback or a highlight component. Companion-Avatar has no subtitle track in its code, so the family is missing. The reference, dialoglab's subtitle callback (`client/src/libs/talkinghead.mjs:2647`, experimental, no test), passes spoken text to an onsubtitles callback during playback, but no DialogLab code passes that callback, so its app shows no subtitles. We would take one callback that drives captions and lip sync from the same speech event, so they cannot drift.

### speech-timing-protocol
Speech timings are published as one revisioned object or as newline JSON lines of word times, onset and loudness, and renderers poll or subscribe to them. Companion-Avatar has this in `packages/core/src/services/tts/ttsService.ts:81` (production, tested), a SpeechTimings object whose revision rises on every change, which renderers poll each frame. The reference, face-to-voice's word stream (`agent/src/character.ts:376`, production, no test), opens one text stream per reply on a fixed topic, carrying newline JSON word objects with start and end times, an onset line and loudness blocks. We would take that ordered per-reply channel with a stream-id guard, so a late line from an interrupted reply cannot land in the next one, though the protocol has no version field.

### ndjson-stream
Speech and conversation responses are sent as chunked newline-delimited JSON, with one object per line for phonemes, aligned times, audio or messages. Companion-Avatar has no NDJSON speech route in this family, so it is missing. The reference, face-to-voice's speak route (`web/src/app/api/voice/speak/route.ts:2`, production, tested), returns a phonemes line, then an aligned line when alignment was requested, then audio chunks with their alignment. We would take phonemes and aligned times as their own lines ahead of the audio, so the client can build mouth cues before decoding; the cached clip keeps the same shape.

### tts-proxy
A server route forwards SSML or segment requests to a speech provider with server-side credentials, and returns audio with word timings or per-segment audio URLs. Companion-Avatar is partial through its HeadTTS proxy (`apps/proxy/src/routes/tts.ts:90`, demo, tested), which returns word timings and viseme ids with millisecond values. The reference, dialoglab's timing route (`server/tts.js:228`, demo, no test), forwards SSML to Google's synthesis with the server's credentials, but it reads the time-pointing option without forwarding it and always returns an empty timepoints array, so the client has no word times. We would take the lesson to request mark timepoints from the provider and return them with the audio, since word timing is what lip sync needs.

### speech-source
Each frame one producer owns the mouth: scheduled timings, the live legacy sequence, the live analyser or the recorded speech player. Companion-Avatar has this in `packages/core/src/services/face/speechSource.ts:174` (production, tested), which returns one producer per frame in priority order, and in the live talk analyser fallback (`packages/core/src/components/scene/avatar/AvatarModel.tsx:664`, production, tested). The reference, face-to-voice's source selection (`web/src/lib/lipsync/source.ts:17`, production, tested), returns the live voice while it plays and the speech player otherwise, though its only test reaches the recorded branch alone. We would take one speech-source interface, so recorded and live audio share one code path and one test.

### control-api
The avatar component exposes verbs such as attach, speak, status and dispose, and a React wrapper maps component props onto those calls. Companion-Avatar has no equivalent verb surface in this family, so it is missing. The reference, talking-avatar's control verbs (`src/TalkingAvatar.ts:139`, production, no test), exposes attachStream and detachStream for live audio, speak and stopSpeaking for clips, setStatus, setAvatar and dispose, all as direct method calls with no wire protocol. We would take a small verb-only surface, since a lip-sync layer needs no server messages.

### llm-dispatch
The LLM is offered a closed set of tools, and each call is dispatched to the matching controller or page function. Companion-Avatar has this in `apps/vanilla-client/src/agent/ToolRegistry.js:151` (production, no test), where gesture names go to the animation controller, look_at sets a timed gaze override and walk_to drives locomotion. Its schema package (`packages/agent/src/tools/toolRegistry.ts:56`, demo, tested) declares the same closed set with JSON-schema validation, but no app imports it. The only outside member is a docs-only entry from react-gpt-web-guide-docs, which has no licence, so we would build on the tested schema package and connect it to the vanilla registry.

### inline-tags
Bracket or XML cue tags for face, animation or motion are written into the reply text, and a parser separates them from the spoken text and builds a typed control request, or drops the markup for a channel with no cues. Companion-Avatar has no inline cue tags in this family, so it is missing. The reference, aiavatarkit's tag grammar (`aiavatar/adapter/base.py:34`, production, tested), accepts bracket and XML-style tags but keeps only the names it has registered, so a new avatar intent needs no protocol change. We would take a generic registered-tag grammar with typed control requests, noting that the example prompt uses brackets while the docs use XML.

### cue-dispatch
Each WebSocket chunk carries text, control tags and base64 audio together, and cues are applied on arrival, queued in speech order or reset on the first chunk. Companion-Avatar has no equivalent envelope in this family, so it is missing. The reference, aiavatarkit's chunk envelope (`aiavatar/adapter/websocket/server.py:42`, production, tested), sends each chunk as one JSON message with text, voice text, control tags, the avatar control request and base64 audio, and attaches cues only to chunk responses. We would take one envelope per sentence, so a client can time each face change to its sentence; tag-only chunks are sent at once, and the browser queue decides when they apply.

### llm-chunk
The token stream is cut into sentence-sized pieces for speech, and each control tag starts its own piece, so each cue leads the sentence it belongs to. Companion-Avatar has this in `packages/core/src/services/useAgent.ts:277` (production, tested), a breath buffer that emits once it holds at least 20 characters and a comma, full stop, exclamation or question mark arrives. The reference, aiavatarkit's tag-split stream (`aiavatar/sts/llm/base.py:362`, production, tested), cuts at sentence punctuation outside markup and before each control tag, and holds back an incomplete XML-style tag until it closes; bracket tags are not covered by that hold. We would take the cut before each tag and the hold for partial tags, and note that stripping control tags also removes bracketed word-colon text from speech.

### multi-agent
Several agents share a conversation: the next speaker is set directly or by mode, interruptions and backchannels follow probability or frequency rules, and each message is routed to the matching avatar's speech. Companion-Avatar has no multi-agent turn-taking, so it is missing. The reference, dialoglab's turn taking (`server/chat.js:128`, demo, no test), records a next recipient and switches to direct mode, the only mode that changes behaviour, since random and round-robin have no branch. We would take an explicit next-recipient field in the protocol, so the app and the server agree on who speaks without parsing text.

### hosted-presenter
A hosted presenter takes text or audio with a key and returns a performance of speech, motion and expression with a manifest, and reports status events. Companion-Avatar runs its own avatar and has no hosted presenter, so it is missing. The reference, perxona-connect-kit's initialise call (`samples/express/public/demos/interview/app.js:404`, production, no test), takes a publishable key with avatar, scene and voice ids and starts the stage, but readiness comes only from status events, and a second call with another voice drops the current session. We would treat re-initialisation as destructive and gate it on a ready flag.

### text-prep
Stage directions and motion marks are stripped before text reaches TTS or captions. Companion-Avatar has no equivalent in this family, so it is missing. The reference, face-to-voice's action strip (`agent/src/character.ts:484`, production, tested), removes text between asterisks or parentheses before it reaches speech and captions, and drives no gesture, since no clip, bone or morph moves. We would take the rule that gestures come from a typed event channel, not from text cues the voice could read aloud.

### avatar-validation
Uploaded avatars and motions are checked before use: a skinned mesh and joint weights must exist, constraint order must not loop, VRM rules must pass, and an authoring tool previews motions on the avatar. Companion-Avatar has no upload validator in this family, so it is missing. The reference, perxona-connect-kit's skin-weight check (`tools/vrm-uploader/upload-vrm.sh:694`, production, tested), fails a model with no skinned mesh and any skinned primitive without joint and weight attributes, since the avatar runtime cannot load such a model. We would take a no-network rig preflight that rejects unloadable models before upload; the check validates the file only, and the hosted runtime's loading is not tested.

### dev-mock
Synthetic speech, recorded mock characters, scripted replies and a window test harness let lip sync and animation run without live services. Companion-Avatar has this in its harness (`apps/web/src/harness/AvatarHarness.tsx:430`, demo, tested) and a synthetic speech probe (`packages/core/src/services/tts/syntheticSpeech.ts:27`, demo, no test), which generates a WAV whose energy alternates between vowel-like and consonant-like bands. The reference, face-to-voice's mock speech tone (`web/src/lib/server/elevenlabs.ts:224`, demo, tested), produces a generated tone with character times 65 ms apart when a mock flag is set outside a deployment, so lip sync runs without credits. We would take a generated stub with known character times as a cheap fixture for lip-sync tests; it is for development only.

### live-agent
A live voice agent runs turns with voice activity detection, a reply stream with word caps and stall timeouts, signed dispatch metadata for persona and limits, and participant attributes that the browser watches. Companion-Avatar is partial through its live talk reply analyser (`packages/core/src/components/scene/avatar/AvatarModel.tsx:664`, production, tested), which routes the agent's audio into the mouth's analyser. The reference, face-to-voice's reply stream (`agent/src/character.ts:243`, production, tested), stops a spoken reply at the sentence that passes 22 words and aborts a request that stays silent for 8 s; a second failure in a row ends the chat. We would take a sentence-boundary cap and silence timeouts, so a stalled model cannot leave the avatar silent.

### osc-platform
Face and emote values are sent as OSC integer parameters to an external avatar platform, with a reset deadline that returns them to neutral. Companion-Avatar has no OSC output, so it is missing. The reference, aiavatarkit's VRChat face controller (`aiavatar/face/vrchat.py:36`, demo, no test), maps face names to integers and sends each as an OSC message to a local port, returning the neutral integer when the duration passes; the example needs python-osc, which the project does not declare. We would take one integer parameter that the avatar's animator maps, a portable pattern for any rig that exposes a single expression index.

### blendshape-stream
A per-frame track of morph or ARKit blendshape values travels with the audio, or streams in from an external ML facial-animation service, and is applied to morph targets on the audio timeline. Companion-Avatar has no blendshape stream in this family, so it is missing. The reference, talkinghead's streaming lip sync (`modules/talkinghead.mjs:3785`, production, tested), selects its lip-sync payload with a type setting: visemes by default, words through the language module, or blendshape animation tracks, and silently ignores payloads of the wrong type. We would take one streaming API with interchangeable lip-sync payloads, so providers that send visemes, words or blendshapes need no separate code path.

## Gaps found outside the eight repos (verified items only)

| Item | Category | Nearest family and difference | Source |
|---|---|---|---|
| BML behaviour blocks with phase sync points linked across behaviours (SAIBA) | control-protocol | `inline-tags` and `speech-queue` fire commands at a point; BML links phase sync points between behaviours | [Kopp et al., IVA 2006](https://alumni.media.mit.edu/~kris/ftp/BML-IVA-06-KoppEtAl.pdf) |
| Motion matching: nearest-pose search over a clip database (Unreal Engine) | orchestration | `idle-loops`, `conversation-state` and `clip-catalog` choose by timer, state or category; none searches pose and trajectory cost | [Epic developer docs](https://dev.epicgames.com/documentation/en-us/unreal-engine/motion-matching-in-unreal-engine) |
| Gaze derived from the agent's reasoning and dialogue state (Rickel gaze model) | eyes-gaze | `conversation-state` does not drive gaze; `camera-target` and `saccade` aim at targets or fire at random | [Lee et al., IVA 2007](https://www.khoury.northeastern.edu/~marsella/publications/abstracts/LeeIVA07-abstract.html) |
| Webcam face-landmark blendshape capture (MediaPipe Face Landmarker) | face-capture | `blendshape-stream` plays audio-timed tracks or an external service; no family captures the user's face from a camera | [Google MediaPipe guide](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker) |
| Speed-adaptive One Euro filter for tracked signals | signal-conditioning | `smoothing` caps output slew; none adapts a cutoff to the measured speed of an incoming signal | [1 Euro project page](https://gery.casiez.net/1euro) |
| Keypoint and local-affine warping of a still image from a driving video (First Order Motion Model) | 2d-image-animation | `sprite-2d` swaps whole mouth images; none warps one image with motion taken from a driving video | [arXiv 2003.00196](https://arxiv.org/abs/2003.00196) |
| Person-specific speech-to-gesture learned from in-the-wild video (Ginosar et al.) | ml-generation | `gesture-triggers` picks from a fixed set; `speech-hands-ik` uses no learned model | [arXiv 1906.04160](https://arxiv.org/abs/1906.04160) |
| Rhubarb Lip Sync: text-free phonetic recognition to mouth cues | lip-sync | `forced-alignment` needs the known text; `mel-cnn` outputs weights rather than timed mouth cues | [DanielSWolf/rhubarb-lip-sync](https://github.com/DanielSWolf/rhubarb-lip-sync) |
| Dynamic visemes learned from video (Taylor, 2013) | lip-sync | `coart` and the dictionary families are hand-written; none derives mouth units from clustered recorded motion | [UEA eprints](https://ueaeprints.uea.ac.uk/id/eprint/47913/) |
| Wav2Lip: lip-sync expert discriminator | ml-generation | `mel-cnn` outputs viseme or ARKit weights; none re-renders the mouth of recorded video from audio | [ar5iv, arXiv 2008.10010](https://ar5iv.labs.arxiv.org/html/2008.10010) |
| Speech-to-articulatory trajectory inversion (Ben-Youssef et al., ICASSP 2014) | lip-sync | `mel-cnn` is a per-frame classifier; this route yields continuous articulatory trajectories | [CSTR PDF](https://www.cstr.ed.ac.uk/downloads/publications/2014/benyoussef_etal_icassp2014.pdf) |
| VTube Studio public API: token-authenticated WebSocket parameter injection | control-protocol | `osc-platform` sends unauthenticated integers; `control-api` runs in-process | [DenchiSoft/VTubeStudio](https://github.com/DenchiSoft/VTubeStudio) |
| Unreal Remote Control HTTP: reflected property and function calls on live objects | control-protocol | `control-api` is a fixed verb set on one component; this is a generic reflection RPC into another process | [Epic Remote Control API](https://dev.epicgames.com/documentation/en-us/unreal-engine/remote-control-api-http-reference-for-unreal-engine) |
| Eye-tracked addressee inference across several agents (Vertegaal et al., CHI 2001) | eyes-gaze | `multi-agent` has no gaze input; `camera-target` aims the agent's gaze, not the user's | [Vertegaal et al.](https://research.utwente.nl/en/publications/eye-gaze-patterns-in-conversations-there-is-more-to-conversationa/) |
| Gaze-cued floor transfer: robot takes the turn when the speaker faces it | orchestration | `multi-agent` takes turns with no gaze input; `onset-activity` reports onsets but triggers no floor transfer | [arXiv 2503.15496](https://arxiv.org/html/2503.15496v1) |
| Webcam pose landmarks solved to bone Euler rotations (KalidoKit) | body-capture | `clip-retarget` and `bone-map` convert stored clips or names, not live pose landmarks | [yeemachine/kalidokit](https://github.com/yeemachine/kalidokit) |
| Papagayo-NG waveform phoneme keying | lip-sync | `cue-placement` snaps cues to measured audio automatically; Papagayo timing is placed by hand | [morevnaproject/papagayo-ng](https://github.com/morevnaproject/papagayo-ng) |
| Video Rewrite: footage reordered by phoneme (1997) | lip-sync | `sprite-2d` swaps precomputed images without tracking or warping footage | [Purdue project page](https://engineering.purdue.edu/~malcolm/interval/1997-012/) |
| SadTalker: 3D motion coefficients rendered on a still portrait | ml-generation | `blendshape-stream` drives a rig; this renders a still photo from coefficients, with no rig or morph set | [OpenTalker/SadTalker](https://github.com/OpenTalker/SadTalker) |

## Licences

Read from each repository's own licence file. This records what the files say and is not legal advice.

| Source | Licence (file) | What may be adopted |
|---|---|---|
| companion-avatar | PolyForm Noncommercial 1.0.0 (LICENSE, NOTICE.md) | Noncommercial use only. Reuse outside noncommercial work is not licensed, so no code or assets from this repository go into commercial work. Re-implementing an idea from scratch is a separate decision for the owner. |
| talkinghead | MIT (LICENSE, 2023-2024 Mika Suominen) | Code may be taken with the MIT notice kept. The bundled GLB avatars, FBX clips and pose files are binary and were not checked for their own terms. |
| talking-avatar | MIT (LICENSE, 2026 InterviewFlowAI) | Code may be taken with the MIT notice kept. The mel-CNN weights are MIT in the repository but derive from LibriTTS-R under CC BY 4.0, so attribution applies if they are reused. |
| dialoglab | MIT (LICENSE, 2025 Erzhen Hu); server/package.json declares ISC | Code may be taken with the MIT notice kept. Vendored TalkingHead and DynamicBones files keep their own MIT notices (2024). Ready Player Me GLB avatars carry their own terms (README.md:106-109). |
| face-to-voice | MIT (LICENSE); agent/package.json has no licence field; NOTICE lists other terms | Code may be taken with the MIT notice kept. Not MIT: GNM Head is Apache-2.0 and head.glb and head.extra.glb are derivative works of it (NOTICE); CMUdict data is BSD-2-style; hair styles are CC BY-NC 4.0 (non-commercial only) or CC BY-SA 4.0. Do not take the hair assets. |
| aiavatarkit | Apache-2.0 (LICENSE) | Code may be taken under Apache-2.0 with the licence and any notices kept. The uLipSync profile method is MIT and needs attribution. External packages the examples use (three-vrm animation, MMD, python-osc) carry their own licences, not checked here. |
| perxona-connect-kit | Apache-2.0 (LICENSE) | Code may be taken under Apache-2.0. The hosted presenter, Motion Director and CDN runtime are not in the repository and cannot be adopted from it. |
| react-gpt-web-guide-docs | None: no LICENSE file; the README's FAQ and payment sections describe a paid package that is not open source | Nothing may be copied. Its docs-only members are ideas to re-derive, and no family in this catalogue uses it as its reference. |

## Not verified and open questions

- The catalogue holds 92 unverified claims: companion-avatar 13, talkinghead 10, talking-avatar 7, dialoglab 10, perxona-connect-kit 18, react-gpt-web-guide-docs 12, face-to-voice 14 and aiavatarkit 8. None of them creates a family.
- Several claims record a document that disagrees with code (33 GLB clips against 34, 14 Oculus visemes against 15, handbook checks the uploader does not run). The code side was read and the documents were not corrected. Two brief statements about face-to-voice were also found wrong: its agent is Node and TypeScript, and its GNM head files are tracked.
- Benchmarks and accuracy figures were not reproduced: talking-avatar's frame accuracy, size and CPU; talkinghead's lip-sync accuracy; face-to-voice's 15 ms figure and 0.2 s stamp error; aiavatarkit's latency. No live or hosted service was contacted, including HeadTTS, the Google, Azure, ElevenLabs and Whisper timepoint formats, the hosted Perxona presenter, the Anthropic plugin and dialoglab's CDN build.
- Binary assets were not opened: GLB and FBX files in talkinghead and dialoglab, companion-avatar's GLB bone data, and face-to-voice's hair and head models. Tests were not run: companion-avatar's SpringChain test is expected to fail, talkinghead's package test is a stub, and its mute and rescale faults were found by reading code only.
- Absence results come from search, not audit: no IK solver, OSC output or subtitle track in companion-avatar, and no skeletal animation, body posture or physics in face-to-voice's web and agent code.
- Ten gap items were partly verified and are left out of the gaps section: VMC streaming, environment-aware motion matching, TalkSHOW, eyebrow and head motion from prosody, eye aspect ratio blinks, Live2D standard parameters, deformation transfer, DiffGesture, EMAGE and formant-driven vowel shaping.
