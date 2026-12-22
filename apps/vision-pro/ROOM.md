# Walk with June on Apple Vision Pro

In the native app, choose **Bring June into my room** beneath Bay 07. June appears standing on the local floor, about 3.5 m ahead. Movement is on the left and optional voice is on the right. Stay where you are and choose an open, level area.

| Control | What happens |
| --- | --- |
| Pinch a ring or use Left, Center or Right | June turns, walks to the corresponding mark, stops and turns back toward the starting viewpoint. |
| Pick spot | Look at clear floor and pinch. A dot and dashed line preview the destination and path. Pinch again to adjust, then choose **Walk here** or **Cancel**. |
| Set Left, Set Center or Set Right | Replace that ring with the previewed spot and walk there. Rings reset on leaving the room. |
| Walk around | Visit Right, Left and Center once, pausing at each stop. Check the whole route before starting. |
| Scan room | On a supported headset, allow world sensing to plan routes around detected surfaces. Wait for a map. Stop scan returns to manual mode. |
| Place here | When a scan blocks June’s starting point, use Pick spot to preview a new start, then confirm placement on mapped floor. This moves her directly to the new position. |
| Connect voice | Prepare the configured gateway. Talk requests microphone access. Send submits your recording, or it sends automatically after 15 seconds. Stop interrupts a response. Disconnect ends the local conversation. |
| Stay | Stop travel and cancel the rest of the route. June settles into her standing pose. |
| Wave or Present | Play a four-second upper-body gesture. The legs continue the current walk. |
| Eye symbol | Hide or show the three rings. |
| Bay 07 | Return to the window for chat, voice and the data center tour. |

The supported rectangle is 3.2 m wide and extends from 1.65 to 3.60 m ahead of the original viewpoint. The floor target is enabled only while picking a spot. Manual mode assumes clear floor. With scanning enabled, [JuneNavigation](room/JuneNavigation.swift) projects nearby ARKit reconstruction triangles onto a 10 cm grid. It reserves space around obstacles, rejects unknown floor, finds a path and simplifies it along clear lines. Mesh revisions recheck previews and active travel. If the route disappears, June stops. Sensing interruptions suspend routing until you restart scanning or switch to manual mode. The mesh stays on the device and clears on exit.

Check for missed surfaces and moving objects yourself. The map is approximate, assumes a level floor and does not provide physical collision protection, visual occlusion, stairs or continuous tracking of the viewer. The room currently supports June only. Closing the window on entry ends its web session. Save anything you need before entering.

## Speaking with June

Start the [private room gateway](../../scripts/live-stories/README.md#native-visionos-room) separately. The simulator defaults to loopback. On a headset, open the gear, enter the private HTTPS origin and a separate room pass, then choose **Connect voice**. No Hub key belongs in the headset or app bundle. Connection prepares the language model route and recognition before Talk is enabled. Movement and gestures work offline.

[JuneVoice](room/JuneVoice.swift) sends a completed audio clip to the configured gateway. Speech recognition receives microphone audio, the Hub receives text, and the synthesizer receives response phrases. Choose processors you trust. Room geometry is never part of these requests. Voice conversation history is separate from the Bay 07 window. The gateway retains recent exchanges in memory until expiry or shutdown. The client requires a verified Qwen4 response from beta-max before playing speech. [JuneAudio](room/JuneAudio.swift) queues 24 kHz speech and drives jaw movement from its playback envelope. It does not estimate phonemes. Use Stay to stop walking independently of voice.

## How this build works

The [native builder](scripts/vision-builder.mjs) adds a SwiftUI mixed immersive space and an entry ornament to a generated WebSpatial project. [Installation](scripts/install-room.mjs) checks the expected project structure and stops on template drift. The web client, including the plain browser preview, has no native room control. Run the native [preview or store build](APP_STORE_PUBLISHING.md) to include it.

[Asset baking](scripts/bake-room.mjs) reads the canonical Rocketbox Female Adult 07 mesh and animation library. It writes three material surfaces with local index buffers, original WebP images, an 80-joint hierarchy and eight 30 Hz clips. Keeping separate surfaces avoids a compositor index-validation failure seen in the visionOS 27 simulator. See [Rocketbox credits](../../NOTICE.md#microsoft-rocketbox-avatars-and-clips).

[JuneMotion](room/JuneMotion.swift) integrates motion in small steps, limits travel after a stall, brakes on approach and uses distance for stride phase. [JuneRig](room/JuneRig.swift) synchronizes the two walking clips at right-foot contact. It mixes idle and breathing, two directional turns, stroll and walk, adds a head lead, and fades in gestures through an upper-body mask. The turn clips have their net displacement and heading removed to avoid applying movement twice. The [room controls](room/JuneSpace.swift) stop the route on inactivity.

[JuneFeet](room/JuneFeet.swift) applies two-bone inverse kinematics to the mixed pose just before rendering. Boot contact probes and short-lived foot anchors reduce sliding during stance. Repositioning releases both anchors. The foot solver uses the same flat local floor as the walking patch.

## Authoring new gestures

The shipped input is [two sets of local rotations](room/gestures.json), each 120 samples across 13 joints. The authoring run used the [Kimodo Qwen adapter](https://github.com/ubaada/kimodo-qwen-adapter/tree/9d78389a1478e1e622adf80adf9448e449cb5973), [Kimodo](https://github.com/nv-tlabs/kimodo/tree/e1c219c99b4b94ba48be1fb6a1cbc64ecee4c954) and [SOMA RP v1.2](https://huggingface.co/nvidia/Kimodo-SOMA-RP-v1.2) on an RTX 4080 Laptop GPU. Qwen3-Embedding-0.6B encodes the motion prompts. It operates independently of the chat model. No generation service, model weights, user recording or GPU server is needed at playback.

After following the adapter setup, run the following in an isolated authoring directory. Both prompt batches are included to preserve the original order and random seeds. Only the greeting and invitation were selected.

```bash
python adapter/kimodo_glb.py generate --prompt "A woman stands with her arms relaxed by her sides. She raises her right hand and waves a friendly hello, then returns her arm to her side. Feet planted." --out greet.npz --prompt "Standing still, she turns her head to the left and extends her left hand palm upwards toward something nearby. A natural inviting gesture. She lowers her arm and looks back." --out present.npz --frames 120 --seed 31
python adapter/kimodo_glb.py generate --frames 120 --seed 42 \
--prompt "A person is explaining something calmly to a friend in front of them. They gesture with both hands at waist level, palms open, elbows bent, while standing still." --out explain.npz \
--prompt "A standing person politely shows somebody the way to their left with an open left palm, bending the elbow. Their hand is at belly height. They lower the arm and stand still." --out invite.npz \
--prompt "A woman stands facing forward. She is talking. She uses a small gesture with her right hand in front of her chest as she speaks. She tilts her head then relaxes." --out converse.npz
cp invite.npz selected.npz
mv present.npz high-reach.npz
mv selected.npz present.npz
```

Use a fresh directory for each generation. From this app directory, point MOTION at that directory. Bake against the local model, inspect the take and run the checks before committing any changed samples.

```bash
python "$MOTION/adapter/kimodo_glb.py" bake \
  --glb ../../assets/avatars/rocketbox/Female_Adult_07.mid.glb \
  --clip "$MOTION/greet.npz" --clip "$MOTION/present.npz" \
  --bone-map room/soma-map.json --anims-only --out "$MOTION/kimodo.glb"
node scripts/bake-room.mjs "$MOTION/preview" "$MOTION/kimodo.glb"
```

Omit the GLB argument to build from the checked-in samples without rewriting them. Keep the original motion masters outside the repository.

## Verification

Run in this directory with the workspace dependencies installed and Xcode selected.

```bash
zsh scripts/test-room.zsh
```

This runs packaging and voice tests, bakes June, exercises motion and obstacle routing, measures stance drift on five clips at four frame rates, renders a mixed-rate offline audio stream, checks the microphone converter with synthetic inputs and typechecks both visionOS targets. It requires no Hub credentials.

For an installed QA build on a disposable Vision Pro simulator, supply its UDID in SID. The following launch argument runs a scripted route, including the same action handlers for a ring, a custom spot, both gestures and the return button. The script is compiled only for the simulator. It bypasses gaze and pinch input.

```bash
xcrun simctl launch --terminate-running-process "$SID" com.companionintelligence.avatar \
  --june-room-check --june-return-check
```

Replace the return argument with `--june-tour-check` for a single lap. Launch normally to test the entry button. Before distribution, test on a headset with clear floor space. Check scale, foot contact, steering, ring selection, route cancellation, interruptions, Digital Crown exit and re-entry. A scripted simulator pass cannot establish physical alignment or input reliability.

### Simulator fixture and recorded speech

Add `--june-table` to render a low table and inject its surface through the same map projection used for routing. The simulator background is scenery and is not sensed. A mat and projected markers beneath the solved boots distinguish the fixture from this background. Optional `--june-wide` moves only that fixture, floor and rig 80 cm farther away to keep feet in frame. Both flags are simulator-only.

For a private two-turn run, start the loopback gateway and place two authorized raw PCM clips (mono, signed 16-bit little endian, 16 kHz) in the installed QA app’s `Documents/JuneQA` directory. Use `0.pcm` and `1.pcm` for sales, or `2.pcm` and `3.pcm` for marketing. Launch with `--june-room-check --june-table --june-wide --june-sales` or substitute `--june-marketing`. The test plays each recording to completion before submitting it. To synchronize a screen recorder, add `--june-wait`. When the recorder confirms it has started, create an empty `start` file in JuneQA within 45 seconds of voice readiness. Clear the file between runs. It exercises recognition, model routing, dialogue and audio rendering while walking. It bypasses microphone capture and manual Send.

Collect the private `trace.json` and associated PCM from that directory, then remove the test inputs and outputs from the simulator. Never commit or ship them. Measure from the last voiced visitor sample to the first voiced reply sample using the render start timestamps and sample offsets. Record connection and model startup separately. A warm simulator result cannot establish cold-start latency, physical microphone delay or room-speaker timing.
