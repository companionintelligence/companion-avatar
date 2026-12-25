# Live stories in Companion Avatar

This optional web mode uses the four film sets and their adult Rocketbox rigs. The visitor can speak or type freely. No film dialogue or precomputed answers are loaded. Use the local server below for a single-person session. The standard web build still opens the original experience when this server is absent.

| Scene | Character | Voice | What to try next |
| --- | --- | --- | --- |
| `supper` | Maya | af_heart | Name three ingredients. Ask how to keep the eggs soft. |
| `wheels` | Theo | am_michael | Compare two tune-up quotes. Ask about the cost of wheel truing. |
| `moon` | Iris | bf_emma | Ask why the moon seems to follow a moving car. Compare a nearby fence. |
| `vinyl` | Felix | bm_george | Give the day and time of an opening. Suggest letting a visitor pick the music. |

## Run

Use Node 24, as the checks do, and the repository's pinned pnpm. Node 22.18 is the oldest that can read the TypeScript files it shares with the app. Run from the repository root.

1. Run `pnpm install --frozen-lockfile` and `pnpm --filter @ci-avatar/web build`.
2. Set up local Python environments with NumPy, faster-whisper and Kokoro 0.9.4 with its English dependencies. Set `AVATAR_ASR_PYTHON` and `AVATAR_TTS_PYTHON` to their respective executables if different from python3. Install the English spaCy model and eSpeak NG. Before starting, cache Systran faster-whisper-base.en and hexgrad/Kokoro-82M with the four voices above. The workers run offline. `AVATAR_VOICES` may point to a private directory of trusted voice packs named after each voice with a .pt suffix.
3. Set `AVATAR_HUB` to the private HTTPS Hub origin, `AVATAR_KEY_FILE` to a private file containing a user-linked inference-only key, and `AVATAR_EXPECTED_NODE` to the required short host name. Keep the key outside this repository and the static web root. An alternative is a local account broker over a restricted Unix socket specified in `AVATAR_POOL_SOCKET`. No token goes to the browser. Set `AVATAR_CONTEXT_TIER` only when a matching resident tier is available on that Hub.
4. Run `node scripts/live-stories/server.mjs`. Follow the printed loopback URL after both speech workers initialize. Use Ctrl-C to close the local server. Revoke a temporary credential on its issuing Hub after use.

## Conversation controls

Select a character to start a new conversation. The eye button switches to a close-up of the scene. The book shows recent dialogue. The circular arrow starts fresh. Tap Talk to request the microphone, then Send voice to submit, or Discard to cancel. The recording cap is 20 seconds. Stop interrupts playback and the in-flight response. The text box remains available if microphone access fails. Changing scenes creates a fresh identifier. Previously completed exchanges can remain in server memory until expiry or shutdown.

## Data flow and performance

The worklet collects mono 16 kHz PCM in the browser. Only Send transmits a clip. The speech process transcribes it. Up to four completed pairs and the current question accompany the role prompt to the configured Hub pool. Its scheduler can forward requests to a peer **before** the app can check the serving host. The server rejects an unexpected node or model before voicing its response. A host filter alone cannot restrict where requests are processed.

A short readiness prompt primes the selected role. When the scheduler sends the probe to another node, the server can make two further attempts with fresh pool sessions. The server never automatically resubmits a visitor question. Prompt and speech model initialization take place before the visitor's first turn. Streaming text is split at sentence or clause boundaries. Kokoro returns speech and phoneme durations together. The player trims the leading silence and shifts the phonemes by exactly the same amount, then schedules face motion against the audio clock. The local QA account, remote workers, recordings and operator credentials are excluded from source control.

Run `pnpm exec vitest run scripts/live-stories apps/web/src/live` to exercise the cast, message history, stream decoding, phrase boundaries and route checks. Test timing separately using browser audio. Measure from the last visitor sound to the first generated speech sample and include interrupted or unavailable turns in the attempt log. A warm first conversation and a model cold start are separate measurements.

## Hybrid speech

Keep `AVATAR_ASR_PYTHON` on the client machine with its offline Whisper cache. For a supported Apple Metal installation set `AVATAR_ASR_DEVICE=mps`. Use `cpu` otherwise. Set `AVATAR_TTS_PYTHON` separately to a trusted, persistent Kokoro worker launcher. It receives the path to `speech.py` and the argument `tts`. For a private network worker, run the same script on the other machine with the same voices. Use an authenticated encrypted connection and forward the newline-delimited JSON pipes. Keep logs on stderr. Do not forward the Hub credentials.

In this configuration microphone audio goes to the loopback recognizer, conversation text goes to the Hub, and only generated phrases go to the speech host. A movement-only turn skips both remote services. Set `AVATAR_EXPECTED_NODE` to require a particular serving host. The recognizer primes itself with a synthetic tone at startup and after 12 seconds of inactivity when a new conversation opens. This work runs alongside the Hub readiness check. The tone is discarded locally. Wait for readiness before recording. Before comparing timings, note the preparation time, model residency, concurrent encoders and simulator load. Retain slow attempts, cancellations and failures with the run.

## Walking and talking

After building the app, start the regular server above with the required serving host, for example `AVATAR_EXPECTED_NODE=beta-max AVATAR_PORT=5179 node scripts/live-stories/server.mjs`. Open [Walk with Theo](http://127.0.0.1:5179/?walk=wheels) or another story ID. Use [Talk, Send and Move](../../docs/WALK.md#talk-and-walk) in the courtyard or on the immersive control strip.

For local commands without a Hub account, use only the offline recognizer from step 2 and its cached model. Set `AVATAR_ASR_PYTHON` to its Python executable. Leave remote voice configuration unset.

```sh
AVATAR_WALK_ONLY=1 AVATAR_PORT=5196 node scripts/live-stories/server.mjs
# In a second terminal, after Speech ready
node scripts/simulate-avatar-walk.mjs moon --voice
```

The opt-in command server also serves [the courtyard](http://127.0.0.1:5196/?walk=moon). It starts no synthesizer or Hub session. The full server sends finalized visitor transcripts through the parser before inference. Standalone commands finish locally and leave the conversation history unchanged. Only the remaining question goes to Qwen4. Move uses an independent command session while audio plays. No model output enters the command parser. Recognition takes place where you configured the speech workers. Give these single-user servers only trusted local input.

### Unity Editor QA

With a private broker already running, set `AVATAR_POOL_SOCKET` to its restricted socket and run `node scripts/live-stories/unity-bridge.mjs`. Use `http://127.0.0.1:5198` for Unity's Ollama client and select `qwen4:35b-a3b`. This adapter only implements model listing and nonstreaming text requests on `/api/chat` and `/api/generate`. It checks that beta-max served the answer, and refuses images, tools and other models. It does not supply a moderation model. Check native speech, moderation and device networking separately.

Close the adapter after the test and revoke the broker session. Other processes on this Mac can use its loopback port while it runs. Never expose it to a network or ship the QA endpoint. A standalone headset's loopback refers to the headset. A distribution build needs a separately authenticated backend.

[Command tests](motion.test.mjs), [voice and interruption tests](../../apps/web/src/live/session.node.test.ts) and [Unity adapter tests](unity-bridge.test.mjs) exercise the separation between motion, conversation, and serving-host validation.

## Native visionOS room

Use the speech workers and server-side Hub account from [Run](#run). The native gateway runs in a dedicated, single-user process, separate from the web player. Use a private account broker via `AVATAR_POOL_SOCKET` or an HTTPS Hub with `AVATAR_HUB` and a restricted `AVATAR_KEY_FILE`. Choose an available context tier if needed. For the [native room](../../apps/vision-pro/ROOM.md) on the same Mac, run from the repository root.

```sh
AVATAR_ROOM=1 AVATAR_PORT=5199 AVATAR_EXPECTED_NODE=beta-max node scripts/live-stories/server.mjs
```

The simulator uses the exact origin `http://127.0.0.1:5199`. The server binds to loopback, rejects browser requests to the native route and disables the regular story endpoint and static site in room mode. Without a pass, any local process with access to that port can use the account. Use only a trusted host. Close the process and revoke temporary credentials after testing.

A headset needs a private HTTPS gateway. Before starting the loopback process, set `AVATAR_ROOM_TOKEN_FILE` to a restricted file containing a separate random 32–128 character room pass (letters, digits, underscores and hyphens). Use a private TLS reverse proxy to forward only POST /api/room/turn, with upstream Host 127.0.0.1:5199, authorization and X-Companion-Room preserved and response buffering disabled. Disable request body and authorization logging. Never expose an unauthenticated loopback port. Enter the HTTPS origin and room pass in the gear panel. The pass and Hub key are separate.

Recognition runs wherever the ASR worker is configured, including a remote worker if explicitly selected. Keep all remote worker links authenticated and encrypted. Do not record user audio in service logs. The server checks the serving node and model before voicing an answer. This does not pin the Hub scheduler. Verify the served node on every turn. Only the simulator harness exports private QA traces and audio.

### Cold starts in the private room

In room mode the server starts a placement probe while recognition and synthesis load. The first prepare request can claim that verified session once, within 15 seconds of probe completion. An expired, failed or already claimed probe requires new placement. Each generated reply still has to pass its own host and model checks. See [readiness tests](room.test.mjs) and [streaming route tests](turn.test.mjs).

The default room worker loads only June’s US English voice. For a CPU host with the Companion timestamped Kokoro service already installed, the TTS worker can instead set these environment variables.

- `AVATAR_ROOM=1` selects the private room.
- `AVATAR_ROOM_ONNX` points to the trusted local service module file. It must provide `_load`, `_phonemizer`, `_voices`, `SpeakRequest` and `_synthesize`. This executes host code. Keep this setting under operator control.
- `AVATAR_VOICES` points to a private directory containing the raw float32 `af_heart.bin` style pack. Use a local cache of the matching model and English dictionary. The regular PyTorch worker still uses its own voice format.
- When using an SSH worker wrapper, set these variables in the worker process. Never forward a Hub credential to the speech host.

The [worker test](test_speech.py) covers parallel startup of the ONNX session and English dictionary, a discarded warm-up, single-speaker selection, silent audio and the 24 kHz PCM format. Run it with `python3 -m unittest test_speech` in this directory with NumPy installed.

For a cold-process comparison, start a new gateway and both speech processes for each conversation. Begin input at process launch. Record prepare completion separately from the interval between the last audible visitor sample and the first audible generated sample. Preserve the input tail, worker delays, queueing and leading silence. Record whether the model was already resident and distinguish scheduled output from audio measured at a device speaker. The [Unity text adapter](unity-bridge.mjs) uses a separate protocol. A replay of the room worker's audio through Unity does not establish headset microphone or playback latency.
