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
  "tts": { "mode": "headtts" }
}
```

Leave the voice out, and everybody speaks with their own. A voice named here is the voice of them all
([test](../packages/core/src/services/characters/castVoice.node.test.ts)).

The [connection test](../packages/core/src/services/connection/useRememberedConnection.dom.test.tsx) covers the first-visit health check. Return JSON with `reachable: true` from `GET /api/health` only when chat is ready. A user-saved proxy at another address still needs a manual check.

Tap **Talk to June**, grant any requested permission, speak, and tap **Send voice**. The [microphone tests](../packages/core/src/services/stt/useJuneTalk.dom.test.tsx) cover permission refusal, background cancellation, late responses and 16 kHz mono capture. The [XR entry tests](../packages/core/src/components/control/ControlOverlay.dom.test.tsx) verify that AR and VR entry leave the mic closed for the guide. In a headset, select the same label on the [panel](HEADSET.md#the-panel). Check controller or gaze selection, microphone permission and session exit on the device.

The [browser check](../scripts/check-june-browser.mjs) exercises capture, raw Float32 transcription, streamed chat, timed WAV playback and first-viseme telemetry. It intercepts requests and uses a synthetic microphone and tone. Run it against an existing build with Chrome installed. WebGPU mode requires a working adapter. The [IWER check](../scripts/check-june-xr.mjs) simulates a Quest 3, substitutes a minimal controller profile and drives the trigger in both immersive modes. It presses the panel inside the headset, checks that session entry leaves the microphone closed, changes the avatar's size and back, and sends one spoken turn in each mode.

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
  is aborted. A typed message, Stop or turning the mic off drops the ones still pending. When the recognizer
  is refused, finds no microphone, or fails to reach its service three times in a row (once, without a
  connection), `useAgent` calls `onSpeechRecognitionDenied` and both apps turn the mic setting off; the web app
  also says why ([tests](../packages/core/src/services/useAgent.voiceTurns.dom.test.tsx)).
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
- **TTS** (`services/tts/`) — five kinds of voice (`TTSConfig.mode`), picked in Settings › Voice:
  - `browser` (the default) — the device's own voices, through `speechSynthesis`. Nothing to install. The hosts'
    [recorded lines](#recorded-lines) play in this mode too. A device that has not begun a sentence after 8 seconds is
    left alone until the next tap or key, and the reply can still be read.
  - `local` — Piper voices through **vits-web**, in a Web Worker (`vits.worker.ts`). A voice is about 60 MB and is
    downloaded the first time it speaks. The phone stores' builds leave this out.
  - `remote` — `POST /api/tts` on the proxy, which asks the speech server at `APP_TTS_URL`.
  - `headtts` — `POST /api/tts/timed` on the proxy, with a HeadTTS server behind it: Kokoro's voices, and the time
    of every mouth shape.
  - `pocket` — a **Pocket TTS** server, at `localhost:8000` unless `VITE_POCKET_TTS_URL` says otherwise.
  Messages are queued and played in order; a network-dead Pocket server degrades to silent text chat.
- **Lip-sync** (`services/face/speechSource.ts`) — the mouth follows the best timings there are: exact shapes from
  HeadTTS or a recording, else the words' times with shapes from the letters, else the loudness and spectrum of the
  sound. See the [lip-sync tests](../packages/core/src/services/face/lipsyncTiers.node.test.ts).
- **Barge-in** — `bargeInEnabled` (Settings › Talking › Interrupt by speaking). On, the app listens while the avatar
  speaks, so a new utterance can cancel the reply. Off, speech heard while the avatar is speaking is ignored.
- **Lookahead** — `remote` and `headtts` modes ask for the next breath's audio while one plays, and the next recorded
  line is fetched the same way.

**Gaps:** no **voice cloning** (each engine has its own fixed voices). Exact mouth shapes only from HeadTTS and the
recordings.

### Whose voice

Each of the cast has a Kokoro voice, a gender and an accent in
[`characters.ts`](../packages/core/src/services/characters/characters.ts).
[`castVoice()`](../packages/core/src/services/characters/castVoice.ts) turns them into something the chosen engine
knows, and its [tests](../packages/core/src/services/characters/castVoice.node.test.ts) go through every mode:

| Mode | What a character speaks with |
|---|---|
| `browser` | A host in their own scene, while every word is scripted: their recordings. Anybody else, and with a model connected: a voice of the device with their gender and accent ([how it is chosen](../packages/core/src/services/tts/deviceVoice.node.test.ts)). |
| `headtts` | Their own Kokoro voice. |
| `local`, `pocket` | One of the engine's voices that is like theirs. |
| `remote` | The server's own voice. It may not know Kokoro's names, so it is never sent one. |

A voice picked in Settings always wins over all of these. "Automatic", the first in every list, brings the character's
own voice back. "Hear it" says one sentence with the settings as they are, and the speed (0.7 to 1.4 times) keeps the
pitch: the device's voices change speed themselves, and every other sound is stretched by
[`tempo.ts`](../packages/core/src/services/tts/tempo.ts) together with its timings. See the tests of the
[picker](../packages/core/src/components/control/VoicePicker.dom.test.tsx) and of the
[stretching](../packages/core/src/services/tts/tempo.node.test.ts).

### Recorded lines

The hosts are recorded saying every sentence of their own scene's script and all that any host can say: about moving,
what they can do in augmented reality, what every visitor may need to know, to somebody in danger, and the sentence that
"Hear it" uses ([`linesToRecord.ts`](../packages/core/src/services/tts/linesToRecord.ts)). Each sentence is an MP3
in `assets/voices/<character>/`, named by a hash of its words and the voice. A table for each character in
`packages/core/src/services/tts/recorded/` has the times of its words and mouth shapes. June's first eleven lines are
the released files in `assets/environments/bay07/`: they have a place in her table and are never written again. The notice
that the avatar is an AI is not recorded. It comes before a model's answer, and the same live voice speaks both.

After any change to what a host can say, or to their voice, run

```sh
node scripts/voices/record.mjs --python <python with kokoro 0.9.4> [--voices <folder of .pt voices>]
node scripts/voices/record.mjs --check
```

It takes the sentences from the app's own source, speaks the new and changed ones with
[Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) and deletes the files nobody says any more. A second run
changes nothing. `--check` measures every file: loudness, peak, pace, the silence at both ends, the times, and whether
anything follows the last word. It needs `ffmpeg` and `lame`. The log shows the sounds Kokoro chose, and the words that
are not in its dictionary. A word that a voice says wrong can be written in sounds there (`spelled` in `record.mjs`).

Kokoro gives the last sound of a short line up to half a second, and some voices fill what is left of it with a hiss or
a murmur, so that "After you" is heard as "after youth". The recorder ends a line where its last sound ends
([`audio.mjs`](../scripts/voices/audio.mjs), [tests](../scripts/voices/audio.test.mjs)).

A sentence is only ever played for exactly its own words. One without a recording is spoken by the device, so a script
can change before it is recorded, but a [test](../packages/core/src/services/tts/recordings.node.test.ts) fails until
it is. The mouth shapes come from the phonemes' own times (`scripts/voices/visemes.mjs`,
[tests](../scripts/voices/visemes.test.mjs)).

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
