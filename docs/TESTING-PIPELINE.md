# Companion Avatar test pipeline

## June candidate

Run the [rehearsal](RELEASE-JUNE.md) on a clean checkout. [Release tests](../scripts/release-candidate.test.mjs) reject stale documentation, unsafe defaults, unexpected audio, symlinks and missing routes. [Browser checks](../scripts/check-tour.mjs) exercise two tour stops, camera changes, room sound and transcript visibility without any permission grants. [Voice and XR checks](../scripts/check-june-browser.mjs) use local fixtures. The [distribution matrix](RELEASE-MATRIX.md) identifies the next device test for each channel.

### Recorded tour controls for the next build

With Night Shift in scripted mode and the default browser voice, leave the microphone off and choose **Intro** (the play icon on narrow screens). Press **Stop** to interrupt June or **Replay** to hear her latest recorded answer again. The same button accepts Enter and Space. You can also go directly to **Tape drives** or **Green screen**. Room sound has its own switch. [Browser walkthrough](../scripts/check-tour.mjs)

The other scenes with a host have the same buttons, with two questions of their own and no room sound ([SceneConsole.tsx](../apps/web/src/SceneConsole.tsx)). The browser walkthrough covers June's scene only.

The [playback checks](../packages/core/src/services/tts/tourPlayback.node.test.ts) cover scripted answers, reported replies and rapid activation. The [agent tests](../packages/core/src/services/useAgent.voiceTurns.dom.test.tsx) exercise the audio queue with simulated Web Audio and verify that stopping and replaying use the same chat history. Repeat on signed devices before changing store copy.

## Diagnostics and consent

The [manual rehearsal](../.github/workflows/june-candidate.yml) checks unconfigured output before building synthetic fixtures. Keep a clean environment for the first pass. The test builds replace `apps/web/dist` and `apps/vision-pro/dist`. Never sync them into a distribution package. Use a separate checkout for signing.

Run these focused checks from the repository root after installing dependencies.

```sh
pnpm exec vitest run packages/core/src/services/telemetry/xrDiagnostics.dom.test.ts \
  packages/core/src/components/control/ErrorSharing.dom.test.tsx \
  apps/web/src/lib/telemetry.init.node.test.ts \
  apps/proxy/test/routes.config.test.ts apps/proxy/test/telemetry.settings.test.ts
node --test apps/mobile/tests/reporting.test.mjs apps/mobile/tests/release-candidate.test.mjs
```

| Check | Expected result |
|---|---|
| [Consent and cancellation](../packages/core/src/services/telemetry/xrDiagnostics.dom.test.ts) | A fresh client sends nothing. An operator veto blocks a report. Turning off sharing cancels pending work. Storage failure must fail closed. Only two fixed categories can be attempted, once each per page load. |
| [Share error codes switch](../packages/core/src/components/control/ErrorSharing.dom.test.tsx) | The setting starts off and takes effect without a separate Save action. The [SDK precedence tests](../apps/web/src/lib/telemetry.init.node.test.ts) protect against falling back to the old SDK. |
| [Artifact validation](../apps/mobile/tests/reporting.test.mjs) | A different project, an unexpected SDK marker or a private credential marker fails the check. The iOS declaration describes optional diagnostics for app functionality without linking or tracking. |
| [Compiled browser exercise](../scripts/check-xr-consent.mjs) | For web, mobile and desktop fixtures, intercept the outgoing request and compare the entire envelope, destination, release and channel. Web also exercises denial then approval by the same-origin operator. No live events are sent. |
| [Vision Pro bundle scan](../scripts/check-xr-reports.mjs) | The synthetic `vision` build contains the expected destination and handler. Inspect actual WebSpatial settings, consent and networking on a headset separately. |
| [Tablet typing](../scripts/check-tour-mic.mjs) | The synthetic silence test accepts text while waiting for speech, ends tracks on mic off and sends the preserved draft to the scripted guide. It cannot establish hardware microphone latency. |

For the compiled pass, run the **Exercise compiled reporting** step in the [candidate workflow](../.github/workflows/june-candidate.yml) with its synthetic address and no API base. The fixture explicitly intercepts network traffic. For the real release, use the [operator guide](operations/error-reporting.md) and run `node scripts/check-xr-reports.mjs apps/web/dist` with the exact expected public address in `VITE_XR_SENTRY_DSN`, or unset it for a build with no reporting. Scan the actual packaged output again after any rebuild. Keep private screenshots and real reports out of shared Actions artifacts.

## Existing coverage

This pipeline is derived from the product's own description of what an Embodied Agent
_is_: a 3D avatar with **two puppetry systems — one for the face, one for the body —**
that talks (STT/TTS + lip-sync), emotes, and renders across web + spatial (WebGL/WebGPU,
WebSpatial for visionOS / Android XR / Horizon OS), for **hospitality, retail, and
education** deployments.

We test that promise on two axes:

- **Pillars** — the capabilities every deployment shares.
- **Verticals** — the three use cases the product leads with, exercised end-to-end.

…across **five layers**, cheapest/fastest first:

| Layer | Tool | Runs in | What it proves | Speed |
|------|------|--------|----------------|-------|
| **L1 Logic** | Vitest | node/jsdom | pure state machines & mappings are correct | ms |
| **L2 Component** | Storybook + play + axe | headless Chromium (Vitest browser mode) | UI renders, is interactive & accessible | s |
| **L3 Visual** | Capture harness → **WebP** | headless Chromium + WebGL | the rig actually _moves_ (anim/viseme/emote/blend) | ~15 s/clip |
| **L4 Scenario (E2E)** | Playwright | real app | a vertical works door-to-door, and so does a visit to a scene | ~1 min, and for the visit ~30 s more on a Mac or a few minutes with software rendering |
| **L5 Render matrix** | Playwright | capture harness | every avatar loads, and its head is found | one page load per avatar |

---

## Pillars

### P1 — Body system (animation)
`services/animation/*` — a pure state machine over `THREE.AnimationMixer` with native
`crossFadeTo` blending, a one-shot→idle queue, and a
skeleton-aware catalog (`GLB_CLIPS` for RPM/Mixamo/HumGen, `VRMA_CLIPS` for VRM).
On a stage, which is how the app shows every avatar, the mixer mostly plays the idle.
Steps, gestures, the chair and the talking hands come from `packages/engine/src/motion/`
and are laid over it ([two layers](animation.md#two-layers)).

- **L1**: transition gating (`isTransitioning`), `finished`-event queue advance,
  loop/clamp config, no clip by chance that travels or yawns (`getRandomClip`).
- **L1**, for the layer on top: the clips that ship, on every kind of skeleton
  ([what holds, and its test](animation.md#what-is-tested)).
- **L1**, for walking and orders: no renderer needed, and every scene's floor, things and
  seats are checked ([what holds, and its test](SCENES.md#how-it-works)).
- **L3**: `*-idle`, `*-gesture`, `*-action`, and an **idle→gesture→idle blend** clip
  per skeleton family (GLB + VRM via VRMA). The harness has no stage, so these show the
  mixer alone.
- **L4**: the visit walks, waves, sits and gets up in the real app.

### P2 — Face system A: visemes / lip-sync
`services/visemes/*` — `WhisperData → visemesSequence → visemesUpdate → visemesToRig`,
mapping phonemes to 14 Oculus visemes (GLB `viseme_*` morphs) or 5 VRM mouth
expressions (`aa/ee/ih/oh/ou`, auto-migrated from VRM0 `a/i/u/e/o`).

- **L1**: `lipsyncEn` grapheme→viseme mapping, sequence timing/ordering, GLB↔VRM
  target conversion (`convertToVRMTarget`).
- **L3**: `*-lipsync` face clips on GLB (Greg), VRM (Erik), and HumGen (Aria) — the
  three rig contracts that must all drive a mouth.

### P3 — Face system B: emotes / mood
`services/emote/*` — emotion → facial morph targets (ARKit-ish) + head/gaze, with
blinking and barge-in relax.

- **L1**: `applyEmotion` target math, mood configs, looks that come and go, barge-in handling, blink timers.
- **L3**: `*-emote-{happy,sad,angry}` face clips.

### P4 — Avatars (GLB · VRM · HumGen pipeline)
Every entry of `AvatarOptions` ([the catalog](avatar.md#the-avatar-catalog)). The rig
contract: RPM/ARKit/viseme morphs (GLB) or humanoid + expression manager (VRM). The
[orbs](avatar.md#drawn-avatars) have no rig and a test of their own
(`tests/orb-avatar.spec.ts`).

- **L1**: `pack-assets` gate (every `AvatarOptions` entry resolves to a packaged file), and
  a head and two eyes in every file
  ([`shippedAvatars.node.test.ts`](../packages/core/src/services/emote/modules/shippedAvatars.node.test.ts)).
- **L5**: every avatar loads without error, moves, and has its mouth follow speech.

### P5 — Conversation (chat → response → embodiment)
`useAgent` + `integration/*` — the orders in a chat turn go to the avatar's body
([how](SCENES.md#how-it-works)). The rest drives text emotion detection →
`emotionIntegration` emote + TTS lip-sync, skeleton-agnostically.

- **L1**: `detectEmotionFromText`, `shouldTriggerBargeIn`.
  Which phrases are orders, and which scripted reply answers the others
  ([question bank](../tests/README.md#question-bank-dataquestionbankts)).
- **L1**: a visitor's words move the avatar and a reply never does
  ([`useAgent.stage.dom.test.tsx`](../packages/core/src/services/useAgent.stage.dom.test.tsx)).
- **L1**: somebody in danger gets the app's own answer, whatever is connected, and no server is asked
  ([`llmService.dom.test.ts`](../packages/core/src/services/llm/llmService.dom.test.ts)). It knows
  [these ways](../packages/core/src/services/llm/config/urgentReply.node.test.ts) of saying so in English, and
  [these](../packages/core/src/services/crisis/selfHarmWords.node.test.ts) about suicide and self-harm, in Spanish too.
- **L1**: whoever asks a connected model whether it is a person gets the app's own answer too
  ([`honestReply.node.test.ts`](../packages/core/src/services/llm/config/honestReply.node.test.ts)). Before a
  model's first answer, and again after an hour, the avatar says that it is an AI
  ([`llmService.dom.test.ts`](../packages/core/src/services/llm/llmService.dom.test.ts)).
- **L1**: the public [safety page](../apps/web/public/safety/index.html) has the numbers and the sentences of the app
  ([`safetyPage.dom.test.ts`](../packages/core/src/services/safety/safetyPage.dom.test.ts)).
- **L2**: `ChatPanel` / `ChatInput` / `ChatBubble` render + submit.
- **L4**: chat message → visible response (per vertical), and a typed order → the avatar
  carries it out and says its line (the visit).
- **L4**: the label on the message box opens the sheet that says what the avatar is, and a message about danger puts a
  card with the numbers to call on the screen: with the scripted replies
  ([`safety.spec.ts`](../tests/scenarios/safety.spec.ts)) and with a model that does not answer
  ([`ai-notice.spec.ts`](../tests/ai-notice.spec.ts)).

### P6 — Rendering & XR (WebGL / WebGPU / WebSpatial)
- **L1**: the renderer and the quality a device gets
  ([test](../packages/core/src/components/scene/rendering/RendererConfig.node.test.ts)), and the
  message for a browser without WebGL
  ([test](../packages/core/src/components/scene/WebGLGate.dom.test.tsx)).
- **L5**: the render matrix loads every avatar on WebGL.
- WebGPU draws June's scene only, on a desktop, and only when the address asks for it
  ([test](../packages/core/src/components/scene/rendering/guideRenderer.node.test.ts)).
  [VOICE-PIPELINE.md](VOICE-PIPELINE.md#june-on-the-web-and-visionos) has the command that
  opens a finished build with it.
- The [candidate workflow](../.github/workflows/june-candidate.yml) builds the Vision Pro app and
  opens it in a browser on WebGL.
- AR and VR: [HEADSET.md](HEADSET.md#how-it-works) names the test for each rule, and
  [how to run a visit](HEADSET.md#try-it-on-a-computer) in an emulated Quest 3. An emulator
  does not replace a device.

---

## Verticals (L4 scenario specs)

Each is a Playwright spec driving the **real app** in offline `directed-responses`
mode (deterministic replies), asserting: avatar loads → user turn → visible reply, with no
page error. What the face, the voice and the hands should do meanwhile is written down in
skipped tests.

| Scenario | What happens | Asserted | Only in a skipped test |
|---|---|---|---|
| **Hospitality** | greeter/wayfinding: "Where's the conference room?" | a reply to the greeting and to the question | pointing/greet gesture; lip-sync |
| **Retail** | product assistant: "Tell me about this jacket." | a reply to the question and to a kind word | product text in the reply; a happy emote and gesture |
| **Education** | tutor turn-taking: a short Q&A | a reply to each turn; "wait" cuts off a reply that is still streaming, and the talk goes on | the voice stops mid-utterance; the expression changes between turns |
| **A visit** | one visitor in Maya's kitchen: a walk, an order, a gesture, the chair, the gallery and two other scenes | the avatar gets to where it is sent; its line is in the chat log; a wave raises its hand; another avatar and other scenes appear | |
| **Safety** | somebody asks what the avatar is, and then writes that they do not want to live | the label says that no AI or person is answering; the reply sends them to a person; the card with 988 comes up, and stays until it is closed | |

---

## Layer L3 — the WebP visual harness (how it works)

The keystone. Most rig bugs (frozen avatar, missing morphs, blend that snaps, a viseme
that never fires) are invisible to unit tests and only show up as _motion_. L3 makes
motion a reviewable artifact.

```
apps/web/harness.html  ─ dedicated capture page (no chat/control UI)
apps/web/src/harness/AvatarHarness.tsx
    └─ window.__harness = { selectAvatar, playAnimation, playCategory,
                            setEmote, speak, speechInfo, audioMetrics,
                            faceSnapshot, setShot }             # reuses the REAL services
e2e/capture/gen-webp.mjs  ─ Playwright drives __harness, screenshots frames,
                            img2webp encodes → docs/visual-tests/*.webp + manifest.json
```

Run it:

```bash
PORT=5199 pnpm --filter @ci-avatar/web dev &         # serves /harness.html
BASE=http://localhost:5199 node e2e/capture/gen-webp.mjs   # writes docs/visual-tests/
# open docs/visual-tests/index.html to review the gallery
```

Because the harness mounts the same `AvatarModel` + viseme/emote/animation/TTS path the
app ships, a clip is a faithful record of production behavior — not a mock. Speech uses
deterministic decoded PCM with zero output volume, so the browser still exercises the
real analyser and lip-sync path without requiring a network voice server. Add a row to
`MATRIX` to cover a new avatar/behavior; captions + sizes land in `manifest.json`.

For a render-level speech proof, run the focused Playwright gate:

```bash
CAPTURE_PORT=5200 CAPTURE_BASE_URL=http://127.0.0.1:5200 \
  pnpm exec playwright test -c playwright.config.capture.ts \
  tests/avatar-visual-matrix.spec.ts --grep 'Avatar \\[Greg\\]|Avatar \\[Erik\\]'
```

The gate waits until the rendered scene reports both analyser energy and a non-zero
mouth target (`jawOpen` for GLB, `aa/ee/ih/oh/ou` for VRM). A queued utterance alone is
not considered a passing lip-sync result.

> **Regression use:** commit a curated hero set; regenerate on demand. For pixel-diff
> gating later, freeze fps/seed and diff against a committed baseline (out of scope v1;
> the harness is deterministic enough to add it).

---

## What to run when

| Trigger | Layers |
|---|---|
| Before a merge (CI `test.yml`, started by hand) | **L1** (`pnpm test`), and `build-storybook` as a smoke build |
| Every commit, before you push | **+ L2** (`pnpm test:stories`; `pnpm check:stories` adds the stories typecheck and the planted-bug witness) |
| Touching a rig/service/avatar | **+ L3** curated clips for the affected pillar |
| Adding/re-rigging an avatar | **+ L5** render matrix + L3 `*-lipsync`/`*-gesture` |
| Release candidate | **all five**, incl. L4 verticals + vision-pro build smoke |

## Status (v1 of this pipeline)

- **L1** — runs in CI. The Vitest projects and what each covers are in
  [TESTING.md](../TESTING.md#vitest--unit--component-tests).
- **L2** — every story runs as a test, with axe at `error` (`pnpm test:stories`, see
  TESTING.md). CI still only builds Storybook.
- **L3** — harness + `gen-webp.mjs` live; hero set in `docs/visual-tests/`; the
  production decoded-audio path is covered by `speechInfo`/`audioMetrics`/`faceSnapshot`.
- **L4** — hospitality/retail/education specs and the visit live (`tests/scenarios/*.spec.ts`,
  run with `pnpm test:l4` via `playwright.config.capture.ts`): each boots the real app in
  offline `script` mode. The first three assert avatar boot → user turn → visible reply
  bubble → multi-turn/barge-in. [The visit](../tests/README.md#5-a-visit-scenariosvisitspects)
  also asserts where the avatar stands, which body it has and how high its hand is.
  `tests/support/stage.ts` reads these from the scene, which three.js announces to its
  developer tools. Strict embodiment in the first three (specific gesture, lip-sync frames,
  expression delta, barge-in halt) is parked in documented `test.skip`s: the app exposes no
  state of its voice, face or clips on `window`. The L3/L5 harness is the surface
  instrumented for these; the next gate is a non-production probe for the canonical app.
- **L5** — render matrix live (`tests/render-matrix.spec.ts` plus
  `tests/avatar-visual-matrix.spec.ts`): one test for every key of `AvatarOptions`, so a new
  avatar is covered as soon as it is in the catalog. Each loads on the WebGL renderer via the
  harness, and the test asserts `__avatarLoaded`, no page error, non-zero canvas.

## Layer L6 — curated demo evidence

L6 is a communication artifact, not a release gate. It records the canonical
web surface and the instrumented avatar surface separately so a polished reel
cannot be mistaken for proof of memory or agency:

- `pnpm generate:system-demo` captures the real web app in deterministic
  `script / demo-only` mode, including onboarding, activation labeling, two
  visible turns, Chat Log, Settings, and five PNG stills under `docs/demo/`.
- `pnpm generate:avatar-media -- --only=Greg --fps=30` captures the real avatar
  harness as PNG stills plus MP4/WebM clips under `docs/visual-tests/`.
- The demo manifest records `audio: silent capture` and the page-error list.
  A clean media run is evidence of the tested flow, not a claim that
  CI-Server memory, TTS, XR, or tools are connected.

Current artifact: [`docs/demo/README.md`](demo/README.md). Round record:
[`docs/gauntlet/ROUND-4-DEMO.md`](gauntlet/ROUND-4-DEMO.md).

### Mobile package integrity

Run `python3 -B apps/mobile/tests/test_payload.py` to exercise all three archive layouts and negative cases. With the exact mobile output still in place, run the comparison before distribution.

```bash
python3 -B apps/mobile/scripts/check_payload.py apps/web/dist path/to/App.ipa path/to/app-release.apk path/to/app-release.aab
```

Pass one or more packages. The check compares sizes and SHA-256 digests without extracting user files. It rejects missing, changed or extra web content and requires both notices. Capacitor can add empty Cordova placeholders. Save separate output directories for parallel builds. A byte match does not verify code signing or server behavior.
