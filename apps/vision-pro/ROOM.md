# Walk with June on Apple Vision Pro

In the native app, choose **Bring June into my room** beneath Bay 07. June appears standing on the local floor, about 3.5 m ahead. The glass panel sits to your left. Stay where you are and choose an open, level area.

| Control | What happens |
| --- | --- |
| Pinch a ring or use Left, Center or Right | June turns, walks to the corresponding mark, stops and turns back toward the starting viewpoint. |
| Pick spot | Look at clear floor and pinch. A dot and dashed line preview the destination and path. Pinch again to adjust, then choose **Walk here** or **Cancel**. |
| Set Left, Set Center or Set Right | Replace that ring with the previewed spot and walk there. Rings reset on leaving the room. |
| Walk around | Visit Right, Left and Center once, pausing at each stop. Check the whole route before starting. |
| Stay | Stop travel and cancel the rest of the route. June settles into her standing pose. |
| Wave or Present | Play a four-second upper-body gesture. The legs continue the current walk. |
| Eye symbol | Hide or show the three rings. |
| Bay 07 | Return to the window for chat, voice and the data center tour. |

The supported rectangle is 3.2 m wide and extends from 1.65 to 3.60 m ahead of the original viewpoint. The floor target is enabled only while picking a spot. The app does not scan the room, infer clearance, avoid furniture, track a moving viewer or persist a map. Pick clear paths yourself. The room scene currently supports June only and runs locally. Closing the window on entry ends its web session. Save anything you need before entering.

## How this build works

The [native builder](scripts/vision-builder.mjs) adds a SwiftUI mixed immersive space and an entry ornament to a generated WebSpatial project. [Installation](scripts/install-room.mjs) checks the expected project structure and stops on template drift. The web client, including the plain browser preview, has no native room control. Run the native [preview or store build](APP_STORE_PUBLISHING.md) to include it.

[Asset baking](scripts/bake-room.mjs) reads the canonical Rocketbox Female Adult 07 mesh and animation library. It writes three material surfaces with local index buffers, original WebP images, an 80-joint hierarchy and eight 30 Hz clips. Keeping separate surfaces avoids a compositor index-validation failure seen in the visionOS 27 simulator. See [Rocketbox credits](../../NOTICE.md#microsoft-rocketbox-avatars-and-clips).

[JuneMotion](room/JuneMotion.swift) integrates motion in small steps, limits travel after a stall, brakes on approach and uses distance for stride phase. [JuneRig](room/JuneRig.swift) synchronizes the two walking clips at right-foot contact. It mixes idle and breathing, two directional turns, stroll and walk, adds a head lead, and fades in gestures through an upper-body mask. The turn clips have their net displacement and heading removed to avoid applying movement twice. The [room controls](room/JuneSpace.swift) stop the route on inactivity.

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
node --test scripts/*.test.mjs
out=$(mktemp -d)
xcrun swiftc room/JuneMotion.swift tests/JuneMotionTests.swift -o "$out/motion"
"$out/motion"
xcrun --sdk xros swiftc -sdk "$(xcrun --sdk xros --show-sdk-path)" \
  -target arm64-apple-xros26.0 -swift-version 5 -typecheck room/*.swift
```

For an installed QA build on a disposable Vision Pro simulator, supply its UDID in SID. The following launch argument runs a scripted route, including the same action handlers for a ring, a custom spot, both gestures and the return button. The script is compiled only for the simulator. It bypasses gaze and pinch input.

```bash
xcrun simctl launch --terminate-running-process "$SID" com.companionintelligence.avatar \
  --june-room-check --june-return-check
```

Replace the return argument with `--june-tour-check` for a single lap. Launch normally to test the entry button. Before distribution, test on a headset with clear floor space. Check scale, foot contact, steering, ring selection, route cancellation, interruptions, Digital Crown exit and re-entry. A scripted simulator pass cannot establish physical alignment or input reliability.
