# Live stories in Companion Avatar

This optional web mode uses the four film sets and their adult Rocketbox rigs. The visitor can speak or type freely. No film dialogue or precomputed answers are loaded. Use the local server below for a single-person session. The standard web build still opens the original experience when this server is absent.

| Scene | Character | Voice | What to try next |
| --- | --- | --- | --- |
| `supper` | Maya | af_heart | Name three ingredients. Ask how to keep the eggs soft. |
| `wheels` | Theo | am_michael | Compare two tune-up quotes. Ask about the cost of wheel truing. |
| `moon` | Iris | bf_emma | Ask why the moon seems to follow a moving car. Compare a nearby fence. |
| `vinyl` | Felix | bm_george | Give the day and time of an opening. Suggest letting a visitor pick the music. |

## Run

Use Node 22 or newer and the repository's pinned pnpm. Run from the repository root.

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
