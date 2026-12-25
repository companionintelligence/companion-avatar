# Optional lower-face animation for June

This is a private web experiment on the June dual rig. Bay 07 now selects hybrid by default for June. Use `?env=retrofutura&face=off` to compare the previous speech source. Other rooms keep their previous default. See [mode tests](../../packages/core/src/services/face/neuralSpeech.node.test.ts). The model runs in a separate process on a CPU. No extra model, network endpoint or GPU is required for normal Avatar playback.

## Local setup

Use a private directory and one proxy process per session. These commands run from the repository root on macOS or Linux. The Python worker checks both SHA-256 values in [june_face.py](june_face.py) before loading the model. Obtain and review the [pinned model](https://huggingface.co/myned-ai/wav2arkit_cpu/tree/48b7d27a147d4dfcce4c8225b11209ce4cd76e05) separately. Keep model files outside the web bundle and the repository. Verify applicable model and character rights before redistribution.

```sh
umask 077
work="$(mktemp -d /tmp/june-face.XXXXXXXX)"
mkdir "$work/model"
python3 -m venv "$work/venv"
"$work/venv/bin/python" -m pip install numpy onnxruntime==1.19.2
for f in wav2arkit_cpu.onnx wav2arkit_cpu.onnx.data; do
  curl -fSL "https://huggingface.co/myned-ai/wav2arkit_cpu/resolve/48b7d27a147d4dfcce4c8225b11209ce4cd76e05/$f" -o "$work/model/$f" || exit 1
done
export APP_FACE_SOCKET="$work/motion.sock"
echo "$APP_FACE_SOCKET"
"$work/venv/bin/python" scripts/neural-face/serve.py --model "$work/model" --socket "$APP_FACE_SOCKET"
```

Wait for the ready message. In a second terminal set APP_FACE_SOCKET to the absolute path printed above, then launch the existing proxy with APP_TTS_UPSTREAM=headtts and your normal speech settings. Serve the web app and /api through the same origin. The user must already have access to a working timed HeadTTS upstream. Avoid logging the one-use face URL. Stop the worker with Ctrl+C when finished.

Open Bay 07 with June selected and one of these options.

| URL query | Mouth driver |
| --- | --- |
| `?env=retrofutura&face=timed` | Calibrated timed shapes alone |
| `?env=retrofutura&face=neural` | Calibrated neural lower face with timed fallback |
| `?env=retrofutura&face=hybrid` | Timed consonant closures and neural movement |

The proxy only forwards the synthesized reply to the local socket. A 4-byte big-endian count precedes 24 kHz signed little-endian mono samples. Each accepted utterance lasts 0.1 to 12 seconds. The optional request parameter is `audio/vnd.ci.timed-pcm;face=arkit52-v1`. The response contains a one-use faceId inside the timing line. Fetch the corresponding track at `/api/tts/face/{faceId}` within 15 seconds. Each frame contains 52 unsigned bytes normalized to 0–1 at 30 Hz. A single proxy instance owns the handle. A load balancer would need session affinity for the two requests.

A warmed worker emits up to nine frames per packet. The client samples by current playback time and crossfades over 85 ms. Playback proceeds if the worker is absent, late, overloaded or interrupted. HeadTTS still synthesizes a complete phrase. Eyes, brows, pose and gaze remain with Avatar. No visitor microphone bytes are sent to the face worker.

## Verification

Run these in the existing pnpm workspace. [Client mixing and cancellation](../../packages/core/src/services/face/neuralSpeech.node.test.ts), [microphone conversion](../../packages/core/src/services/stt/useJuneTalk.dom.test.tsx), [negotiation](../../apps/proxy/test/timed-pcm.test.ts) and [socket handoff](../../apps/proxy/test/faceMotion.test.ts) have focused tests. The proxy unit fixtures do not require the model.

```sh
pnpm exec vitest run packages/core/src/services/face packages/core/src/services/stt/useJuneTalk.dom.test.tsx packages/core/src/services/tts/timedStream.node.test.ts packages/core/src/services/tts/ttsService.dom.test.ts packages/engine/src/face
(cd apps/proxy && pnpm exec vitest run test/faceMotion.test.ts test/timed-pcm.test.ts test/routes.tts.test.ts)
```
