# Voice Pipeline

> How speech in/out and lip-sync work today, and the plan to add self-hosted
> voice cloning behind the BFF. Drafted 2026-07-04.

## 1. Data flow

```
mic → VAD (@ricky0123/vad-web) → STT (Web Speech API) → LLM (breath-chunked, via BFF /api/chat)
    → TTS (queued per breath) → audio playback
                              ↘ WhisperData (word timings) → visemes → avatar mouth (lip-sync)
barge-in: a new message or utterance, Stop, or triggerBargein() cancels the turn in progress
```

Orchestrated in `services/useAgent.ts`; the LLM breath-chunking that paces TTS lives in the
`llm*` models (`llmProxy.ts` / `llmOllama.ts`).

Cancelling a turn (`cancelTurn` in `useAgent.ts`) aborts the model request and the speech requests, empties
the audio queue, drops the cues not yet fired and resets the face. Nothing more of that turn is spoken. What
had been said of it stays in the history. A voice utterance cancels once it has been transcribed, not when
the voice activity detector first hears it.

### June on the web and visionOS

Serve either the web build or the Vision Pro browser preview from the same authenticated HTTPS origin as the guide. Open `/?env=retrofutura`. For a desktop WebGPU trial append `&renderer=webgpu`. Check the active canvas with `document.querySelector('canvas[data-renderer]').dataset.renderer`. Keep immersive AR and VR on WebGL2. See [renderer tests](../packages/core/src/components/scene/rendering/guideRenderer.node.test.ts).

Return this public runtime configuration from `GET /config.json`. Keep credentials on the bridge.

```json
{
  "llm": { "llm_provider": "proxy", "proxy_url": "/api/chat", "proxy_model": "qwen4:35b-a3b" },
  "stt": { "remote": true },
  "tts": { "mode": "headtts", "voice": "bf_emma" }
}
```

The [connection test](../packages/core/src/services/connection/useRememberedConnection.dom.test.tsx) covers the first-visit health check. Return JSON with `reachable: true` from `GET /api/health` only when chat is ready. A user-saved proxy at another address still needs a manual check.

Tap **Talk to June**, grant any requested permission, speak, and tap **Send voice**. The [microphone tests](../packages/core/src/services/stt/useJuneTalk.dom.test.tsx) cover permission refusal, background cancellation, late responses and 16 kHz mono capture. The [XR entry tests](../packages/core/src/components/control/ControlOverlay.dom.test.tsx) verify that AR and VR entry leave the mic closed for the guide. In a headset, select the same label in the scene. Check controller or gaze selection, microphone permission and session exit on the device.

The [browser check](../scripts/check-june-browser.mjs) exercises capture, raw Float32 transcription, streamed chat, timed WAV playback and first-viseme telemetry. It intercepts requests and uses a synthetic microphone and tone. Run it against an existing build with Chrome installed. WebGPU mode requires a working adapter. The [IWER check](../scripts/check-june-xr.mjs) simulates a Quest 3, substitutes a minimal controller profile and drives the trigger in both immersive modes. It verifies the scene scale after recentering and checks that session entry leaves the microphone closed.

```sh
JUNE_CHROME=1 node scripts/check-june-browser.mjs apps/web/dist webgl2
JUNE_CHROME=1 node scripts/check-june-browser.mjs apps/web/dist webgpu
JUNE_CHROME=1 node scripts/check-june-browser.mjs apps/web/dist xr
JUNE_CHROME=1 node scripts/check-june-browser.mjs apps/vision-pro/dist webgl2
```

For a live latency measurement, begin at **Send voice** and time through audible output. The [lip-sync tests](../packages/core/src/services/face/lipsyncTiers.node.test.ts) cover millisecond `vtimes` and `vdurations`, explicit pauses and shape-only tracks with empty word arrays.

## 2. Current components

- **STT** (`services/stt/`) — by default the browser **Web Speech API** (`SpeechRecognition`), `en-US`,
  continuous. It is not on-device on Chromium, which sends the audio to the browser vendor. In the
  native apps it is not started until the person has allowed its audio (`services/consent/`), nor is
  audio sent to a server transcription. On iOS the system's own alert asks about the recognizer, with the
  app's `NSSpeechRecognitionUsageDescription`, and the app shows no sheet for it. With `remote`
  on, the recognizer is never started; each utterance goes to the proxy's `/api/stt` (`remoteStt.ts`), which
  calls the Whisper server at `APP_STT_URL`. Utterances are sent in the order they were spoken: one that is
  transcribed first waits for those before it, and a request still unanswered 15 s after a later one answered
  is aborted. A typed message, Stop or turning the mic off drops the ones still pending.
- **VAD** (`services/vad/`) — `@ricky0123/vad-web`, runs in the browser. It gates the recognizer so it only
  listens when you're speaking, and in remote mode it captures the audio that is transcribed. Speech too
  short to be an utterance ends detection without one. Its worklet, model and onnxruntime files ship with
  the app (`scripts/vite-vad-assets.mjs`; `services/vad/vadAssets.ts` gives MicVAD their folder).
  `services/vad/micVadController.ts` owns the one detector and its microphone tracks: the mic opens only if
  it is still wanted when the load ends, turning it off stops the tracks at once, and a detector that fails
  to start or resume is replaced the next time the mic is asked for. `useVADService` hands events to the
  current render's callbacks, and none once the mic is off. Stop turns the mic setting off. Turning the
  setting off, by Stop or the Mic button, also drops what was heard and is not a turn yet (a pending
  transcription, or the recognizer's unfinished result). If the mic is wanted and cannot be opened (refused,
  or the detector fails to load or start), `useAgent` calls `onMicUnavailable` and both apps turn the setting
  off.
- **TTS** (`services/tts/`) — four selectable modes (`TTSConfig.mode`):
  - `browser` — `speechSynthesis`.
  - `local` — a Web Worker running **vits-web** (Piper VITS models) loaded from a CDN.
  - `remote` — an **OpenAI-compatible** `/v1/audio/speech` endpoint (`tts-1`).
  - `pocket` — **Pocket TTS** server (default; `localhost:8000`; voices marius/javert/jean/…).
  Messages are queued and played in order; a network-dead Pocket server degrades to silent text chat.
- **Visemes / lip-sync** (`services/visemes/`) — mouth shapes are driven by **`WhisperData`**
  (`words` + `wtimes` + `wdurations`). Because the local TTS engines don't emit timings,
  `tts/whisperDataGenerator.approximateWhisperDataFromText()` synthesizes approximate word timings
  from the text; `Xenova/whisper-tiny` is available for real alignment.
- **Barge-in** — `bargeInEnabled` (Settings › Behavior). On, the app listens while the avatar speaks, so a
  new utterance can cancel the reply. Off, speech heard while the avatar is speaking is ignored.
- **Lookahead** — `remote` and `headtts` modes ask for the next breath's audio while one plays.

**Gaps:** no **voice cloning** (fixed Piper/Pocket voices); no per-avatar voice identity; viseme
timing is approximate; TTS runs client-side or against an ad-hoc Pocket server, not through the BFF.

## 3. Research — self-hostable cloning TTS (mid-2026)

Neither VibeVoice nor Qwen-Omni is the right pick; the practical choice is CosyVoice2.

| Option | Clone from ref audio? | Streaming | First-audio | License | Server |
|---|---|---|---|---|---|
| **CosyVoice2-0.5B** ✅ recommended | yes (few sec) | bidirectional | **~150 ms** | **Apache-2.0** | official FastAPI+gRPC+Docker; OpenAI `/v1/audio/speech` wrappers exist |
| Qwen3-TTS Base (0.6B/1.7B) | yes (~3 s) | yes | **~97 ms** | Apache-2.0 | Gradio demo only — roll your own server |
| Chatterbox (Resemble) | yes | yes | low | MIT | community |
| VibeVoice 7B/Large | yes (5–30 s) | weak (batch) | ≥ realtime | MIT* (MS pulled code; mirrors only) | community FastAPI |
| Qwen2.5/3-Omni | **no** (fixed voices) | yes | — | "other" | heavy (24 GB+) |

Notes: VibeVoice's realtime 0.5B variant **can't clone** (fixed presets); the cloning 7B needs ~24 GB
VRAM and depends on community mirrors of weights Microsoft removed. **None of these emit word/phoneme
timestamps** — lip-sync needs a forced-alignment pass (WhisperX) on the output, or the existing
text-approximation timings.

**Recommendation: CosyVoice2-0.5B** — the only option that is Apache-2.0 (commercial-safe), genuinely
streaming (~150 ms), clones from a few seconds of reference audio, runs on a single GPU, and already
ships a Docker server with an OpenAI-compatible `/v1/audio/speech` shim. Qwen3-TTS Base is the
runner-up to prototype in parallel if we want the lowest latency.

## 4. Integration plan

1. **BFF TTS route** — add `POST /api/tts` to `apps/proxy` (analogous to `/api/chat`): streams audio
   from a runtime-configured upstream (CosyVoice2 OpenAI-compat server by default; env
   `APP_TTS_URL` / `APP_TTS_UPSTREAM`). Keep it a same-origin streaming endpoint so the browser needs
   no CORS/keys and the appliance keeps everything local.
2. **Client `remote` TTS via BFF** — point the existing `remote` TTS mode at `/api/tts` (a thin
   `ttsRemote` path) alongside `browser`/`local`/`pocket`. Selectable in Settings.
3. **Per-avatar voice profiles** — a voice profile = a reference-audio clip (5–30 s) → cloned voice.
   Attach a `voiceProfile` to each `AvatarOptions` entry so a given avatar speaks in a consistent
   cloned voice. The BFF forwards the reference to CosyVoice2's cloning input.
4. **Lip-sync timings** — keep `approximateWhisperDataFromText` as the default (works with any
   engine); optionally add a forced-alignment pass (WhisperX / VibeVoice-ASR) over generated audio
   for tighter visemes when latency budget allows.
5. **Marketplace** — CosyVoice2 as a sibling GPU container (or a shared CI-Server voice service);
   the appliance's GPU story gates this (document the CPU-fallback = existing Piper/Pocket).

Concrete files: `apps/proxy/src/routes/tts.ts` + `upstreams/cosyvoice.ts`; a `ttsRemote` path in
`services/tts/ttsService.ts`; `voiceProfile` on `AvatarOptions`; env in `apps/proxy/src/config.ts`.

## 5. Risks

- **GPU on the appliance** — CosyVoice2 (and any cloning TTS) wants a GPU; the appliance may not have
  one. Keep the client-side Piper/`pocket` path as the CPU fallback.
- **Latency** — even ~150 ms first-audio stacks on top of LLM + network; tune against the existing
  breath cadence so speech starts as breaths arrive, not after the full reply.
- **No native timestamps** — visemes rely on approximate or post-hoc alignment; perfect lip-sync
  needs the forced-alignment pass.
- **Licensing/ethics of cloning** — voice cloning needs consent controls; VibeVoice's takedown is a
  cautionary tale. Prefer Apache-2.0 CosyVoice2 and gate cloning behind explicit consent.
