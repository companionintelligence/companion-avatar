# Avatar Pipeline

> How human avatars load, and the **rig contract** every avatar must satisfy.
> Drafted 2026-07-04. The guide to avatars is [avatar.md](avatar.md). See
> [ASSET-PIPELINE.md](ASSET-PIPELINE.md) for how a new one gets into the app.

## 1. Loading — one loader, two runtime paths

`packages/core/src/components/scene/avatar/AvatarModel.tsx` loads every avatar but the
[orbs](avatar.md#drawn-avatars-the-orbs), which are drawn in code, through a single `GLTFLoader` with
`@pixiv/three-vrm`'s `VRMLoaderPlugin` (+ `MToonMaterialLoaderPlugin` under WebGPU), then branches on
extension:

```ts
const isVRM = selectedModel.toLowerCase().endsWith('.vrm')
const avatarScene = isVRM ? vrm?.scene : gltf.scene
```

- **VRM path** (Aria and the files in `assets/avatars/vrm/`): bones from `vrm.humanoid`, visemes/emotes
  via `vrm.expressionManager`, `VRMUtils.rotateVRM0` for VRM0 orientation.
- **GLB path** (all the others, with the default `Greg`): traverse `gltf.scene` for morph targets +
  bones by name.

Once loaded, every avatar faces +Z. The app reads that from where the eye bones are
([`shippedAvatars.node.test.ts`](../packages/core/src/services/emote/modules/shippedAvatars.node.test.ts)).

Camera framing finds the head bone (VRM: `humanoid.getRawBone('head')`; GLB: first bone whose name
`includes('head')`) and puts the camera in front of the face, as far away as the scene says
([`headLocate.ts`](../packages/core/src/components/scene/avatar/headLocate.ts)).

## 2. The rig contract (what every avatar MUST expose)

Verified from the service code **and** from a shipping asset (`25-1-3_CI_model_male_Greg.hd.glb`). This
is the **Ready Player Me export profile** — reproduce it or the avatar breaks. The Rocketbox avatars
have the same shapes and bones under other names, which the app reads as these
([how](avatar.md#rocketbox-and-one-morph-files)).

**A. Visemes (lip-sync)** — `services/visemes/visemeTypes.ts`
- **GLB → 15 Oculus visemes**, morph targets **prefixed `viseme_`**: `viseme_sil, viseme_PP,
  viseme_FF, viseme_TH, viseme_DD, viseme_kk, viseme_CH, viseme_SS, viseme_nn, viseme_RR, viseme_aa,
  viseme_E, viseme_I, viseme_O, viseme_U`. The prefix is mandatory.
- **VRM → 5 mouth expressions** `aa, ee, ih, oh, ou`. Auto-detected; an `OCULUS_TO_VRM_MAPPING`
  collapses 15 → 5.

**B. Facial morphs (emotes)** — `services/emote/emoteTypes.ts` `FacialTarget` is most of the
**ARKit-52 blendshape set** (`eyeBlinkLeft/Right, browDownLeft/Right, browInnerUp, mouthSmile,
mouthFrownLeft/Right, jawForward, cheekSquint*, noseSneer*, …`). GLB collection keeps morphs
whose name includes `eye/brow/mouth/nose/cheek/jaw`. VRM emotes route through VRM expression presets
(`happy, angry, sad, relaxed, surprised, blink, neutral`).

**C. Humanoid bones** — the face and gaze services find `Head`, `Neck`, `Spine`, `Spine2`, `LeftEye` and
`RightEye` by the names that RPM, Mixamo, VRoid and Biped rigs give them
([`boneResolver.ts`](../packages/engine/src/rig/boneResolver.ts)); VRM uses its humanoid map. Neck drives
gaze; eyes drive the "is the user in view" cone test. Steps and gestures need the hips, both arms and
both legs too ([`joints.ts`](../packages/engine/src/motion/joints.ts)). RPM/Mixamo naming (`Hips, Spine,
Spine1, Spine2, Neck, Head, LeftArm, LeftForeArm, LeftHand, …`).

## 3. Avatar catalog (`AvatarOptions.ts`)

[avatar.md](avatar.md#the-avatar-catalog) lists the avatars and what each face can do. The default is
`Greg` (`25-1-3_CI_model_male_Greg.hd.glb`).

## 4. Animation split

The mixer plays `.vrma` clips on VRM avatars and `.glb` clips on GLB avatars. Steps and gestures are
laid over that. They are converted for the skeleton at hand, so either kind of avatar can use either
kind of recording. See [animation.md](animation.md#two-layers).

## 5. Why generate avatars (roadmap)

Personalization (roadmap P2). The [Blender pipeline](ASSET-PIPELINE.md#avatars-made-in-blender) makes GLB
and VRM files that satisfy the rig contract above from a HumGen3D human. Its `validate_avatar.mjs`
checks that a GLB has the `viseme_*` set, the ARKit morphs and the RPM bones.
