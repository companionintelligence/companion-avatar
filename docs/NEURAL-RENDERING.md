# Neural portraits and scenes

## Try the presenters

| Goal | In Avatar | What to observe |
| --- | --- | --- |
| Lead a workshop tour | [Open Gaussian workshop](https://opencompanion.org/?env=gaussian-workshop) with Jane and type “Show me the drill.” | The host walks around the furniture and points at the drill. Try “Show me the chair.” |
| Talk with a portrait | Under **Settings → Avatar** search for **neural**, choose Jack, Jane, John or Sasha and save. Try Studio for a closer view. | The body turns, the eyes move independently and the mouth rounds and closes with the speech. |
| Carry a prop | In the [Machine room](https://opencompanion.org/?env=datacenter-1970s), choose a neural presenter. Ask “Grab the spare reel”. Wait for the pickup, then ask “Put it on the tape shelf”. | The presenter walks to the desk, lifts the reel and places it on the shelf. The Move panel offers the same actions. |
| Preview another head | [Convert an authorized bundle](GSPLAT-ASSETS.md) and select its matching files under **Add neural heads**. | The head stays in this session. A missing half or invalid file leaves the previous selection available. |
| Try a personal capture | In [Studio](https://opencompanion.org/?env=none), open a local Gaussian scene. Adjust up axis, scale, rotation and offsets, then save. | The file stays in the browser. The import supplies appearance only. Static scenery does not identify furniture or create a safe walking surface. |

All four presets come from [gsplat-talkinghead](https://github.com/NavodPeiris/gsplat-talkinghead#avatars).
The [converter](GSPLAT-ASSETS.md) stores neutral positions and twelve motion fields. The client fetches the selected pair from the same
origin. Local imports use the browser file API. Neither path routes the portrait through a speech provider.

## What runs where

| Part | Runtime | Data or budget |
| --- | --- | --- |
| Portrait | WebGL 2 instanced ellipses, depth sorted for the current view | 20,018 Gaussians per head. 640,576 bytes for the splats and 971,866–972,062 for the motion data. The four pairs total 6,450,020 bytes. The renderer adds 25 points inside the mouth to cover gaps. |
| Expressions | Existing speech analyser and conversation state, with shape offsets applied on the GPU | Timed mouth shapes take priority. When timings are missing the presenter uses speech text and acoustic cues. The eyes track the viewer, with brief glances and blinks. |
| Workshop | WebGL 2, a separate floor plan and four object targets | 250,656 Gaussians, 8,020,992 bytes. 158,479 learned from [DX.GL multiview captures](https://huggingface.co/datasets/dxgl/multiview-datasets), plus 92,177 authored for the room. Static DC colour, no higher-order spherical harmonics. |
| Imported scene | Local .splat or little-endian 3D Gaussian PLY | At most 500,000 points and 128 MiB. Triangle meshes and ordinary point clouds need a conversion or reconstruction step. |
| Optional video | [FlashHead portrait relay](../scripts/neural-face/portrait/README.md) on a separate GPU worker | Keep audio as the presentation clock. On interruption cancel work, discard late frames and keep the local rig available. |

The client uses neither model weights nor a CUDA server for splat playback. Voice and text inference retain their existing
configuration. The four bundled heads attach to animated Rocketbox skeletons. The rig supplies the walk, arm reach and
hand attachment. A fitted cap covers the back of each single-view head. Fine hair and the neckline are less reliable from
the side. The mouth interior has no detailed teeth or tongue. A local import remains a portrait until it has a body fit. The workshop's objects are part of one static cloud. To move a workshop
object independently, export it as a separate cloud and update collision bounds and grab points with its transform.

## Verify movement and speech

| Concern | Evidence |
| --- | --- |
| Body selection, embedded head removal and restoration | [Rig tests](../packages/core/src/components/scene/avatar/neuralBodyFit.node.test.ts) |
| Speech timing, silence, interruption, gaze and reduced motion | [Facial motion tests](../packages/core/src/components/scene/avatar/orb/bodies/useNeuralFace.node.test.ts) |
| Voice selection | [Voice tests](../packages/core/src/services/characters/castVoice.node.test.ts) cover Jane (Heart), John (George), Jack (Michael) and Sasha (Emma). An explicit voice selection takes priority. |
| Local Kokoro output | [Timing tests](../scripts/live-stories/timedSpeech.test.mjs) cover signed clip offsets, independently rounded ONNX spans and missing audio. |

For a private simulator using the local speech worker, pass its response with PCM, rate and IPA spans to
[`timedSpeech`](../scripts/live-stories/timedSpeech.mjs). Send the returned `header` followed by `bytes` in one
`audio/vnd.ci.timed-pcm` response to the app's timed speech request. The browser schedules the shapes against the
same playback clock as the audio. Use a separate test for end-of-speech to the first audible model answer.
Exclude the introductory disclosure and any movement acknowledgements from answer timing.

## Integration decisions

| Project | Fit | Recommendation |
| --- | --- | --- |
| [gsplat-talkinghead](https://github.com/NavodPeiris/gsplat-talkinghead) | Local 3D head from an existing LAM asset | Use the converted presets now. Use the timed speech path for live conversation. Compare side views before extending the head pose range. Keep [LAM weight terms](https://github.com/aigc3d/LAM/blob/master/LICENSE_WEIGHT) separate from the assets and renderer. |
| [SoulX-FlashHead Lite](https://github.com/Soul-AILab/SoulX-FlashHead) | Audio-driven streaming video | Keep as an optional portrait stream for flat displays. Measure cold first-frame delay on the actual worker. The upstream 4090 throughput claim cannot predict a 4080 first-turn time. Check [the separate Lite VAE terms](https://huggingface.co/Soul-AILab/SoulX-FlashHead-1_3B). |
| [Apple HUGS](https://machinelearning.apple.com/research/hugs) | Separating a person and scene in a short monocular capture, reposing the whole body | Keep the rig for gripping. In a research trial, measure hand penetration and separation in addition to wrist accuracy. Use a finger rig for grasp closure. Review [CUDA, SMPL and data prerequisites](https://github.com/apple-aiml-research/ml-hugs). |
| [FateAvatar](https://github.com/zjwfufu/FateAvatar) | Reconstructing a whole head from monocular video | Test a full turn and inspect hair, ears and back-of-head coverage. Review the separately sourced FLAME and Gaussian dependencies before package integration. |
| [LivePortrait](https://github.com/KlingAIResearch/LivePortrait) | Source portrait driven by a performance clip or motion template | Useful for authoring demonstrations. Speech alone needs a motion driver. Its [license notes](https://github.com/KlingAIResearch/LivePortrait/blob/main/LICENSE) call out the bundled InsightFace detector models. |
| [SadTalker](https://github.com/OpenTalker/SadTalker) | Generating a talking-face video from a still and an audio track | Use as an offline reference for the same utterance. Keep it off the interactive response path unless a measured streaming implementation meets the interruption budget. |

## Next measurements

1. Time first application mount, visible 3D frame, end of visitor speech to audible reply and first matching mouth movement separately. Report cold and warm distributions and count abandoned turns.
2. Capture left and right views and GPU frame times on representative headsets. Test small phones for peak texture memory and context loss. A desktop preview cannot certify those targets.
3. Compare motion against the same lines for each renderer. Check blink leakage, speech closure, interruptions and rotations. Do not send visitor audio or private capture data to the portrait relay.
