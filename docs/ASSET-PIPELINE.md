# Asset pipeline

How a new room, sound, recording, portrait or avatar gets into the app and gets its credit. After
that, the design for [avatars made in Blender](#avatars-made-in-blender).

## How a file gets into the app

[`assets/`](../assets/README.md) has the only copy of every model, picture and sound. To change one
that a script makes, change the script and run it again.

| New | Made with | In `assets/` |
|---|---|---|
| Room | a script of its own in [`scripts/rooms/`](../scripts/rooms), run by `build.py` | `environments/<room>.glb` |
| Sound of a room | a script of the room's name in [`scripts/rooms/sounds/`](../scripts/rooms/sounds) | `environments/<room>/<sound>.mp3` |
| Picture of a scene for the gallery | [`scripts/rooms/cards.mjs`](../scripts/rooms/cards.mjs) | `environments/<scene>/card.webp` |
| Recording of a host's line | [`scripts/voices/record.mjs`](../scripts/voices/record.mjs) ([how](VOICE-PIPELINE.md#recorded-lines)) | `voices/<character>/<hash>.mp3` |
| Avatar | any tool that keeps to the [rig contract](AVATAR-PIPELINE.md#2-the-rig-contract-what-every-avatar-must-expose) ([all the steps](avatar.md#adding-an-avatar)) | `avatars/<file>` |
| Other clothes and colours | [`outfits.mjs`](../scripts/avatars/outfits.mjs) and [`companion.mjs`](../scripts/avatars/companion.mjs) | beside the avatar's own file |
| Portrait of an avatar | [`scripts/avatars/portraits.mjs`](../scripts/avatars/portraits.mjs) | `avatars/portraits-02/<file>.webp` |

Each new file also needs three things:

1. A name in the app's source. A scene names its room and its sounds, and `AvatarOptions.ts` names the
   avatars. `record.mjs` writes the tables of recorded lines itself. Cards and portraits are found by
   the name of their scene or avatar.
2. A credit in `ASSET_GROUPS` in [`assets.mjs`](../scripts/third-party/assets.mjs): author, source,
   licence, and what was changed. The notices in the desktop and phone apps are made from it. Recorded
   lines and portraits get into it by themselves, and every other file is listed by name.
   [NOTICE.md](../NOTICE.md) has the same credits in words, so change it too.
3. A run of the [credits test](../scripts/third-party-notices.test.mjs), which fails for a file without
   a credit, a credit without a file, and a group without an author, a source or a licence:
   `pnpm exec vitest run --project scripts scripts/third-party-notices.test.mjs`.

[`pack-assets.mjs`](../scripts/pack-assets.mjs) copies the folders into each app before the app is
served or built. It stops when the avatar catalog, a scene or a table of recorded lines names a file
that is not there. It leaves `assets/props/` behind: the apps carry the finished machine room.

Browsers keep everything under `/assets/` for a year ([`_headers`](../apps/web/public/_headers),
[`default.conf`](../nginx/default.conf)), so a file that changes after a release needs a new name.

### A scene with a room

1. Write `scripts/rooms/<room>.py` with one function, `build(room)`. A `-` in the room's name is a `_`
   in the script's. The walls, surfaces, lights and moving pieces are in
   [`kit.py`](../scripts/rooms/kit.py). Places are in the app's metres: the avatar starts at the origin
   and faces the visitor, who stands at +Z.
2. Look at it until it is right, then bake its light into the file. This takes Blender and `cwebp`, and
   a bake takes minutes.

   ```sh
   Blender -b --factory-startup -P scripts/rooms/build.py -- kitchen --look --out /tmp/kitchen
   Blender -b --factory-startup -P scripts/rooms/build.py -- kitchen --bake
   ```

3. If something in it can be heard, write `scripts/rooms/sounds/<room>.py` and run it. It needs numpy
   and `ffmpeg`, computes each sound, and prints the `loop` that the scene needs. Name a sound with
   small letters and hyphens only, and add the room to `sounds` in
   [`release-candidate.mjs`](../scripts/release-candidate.mjs), the list of what an app may carry.
4. Describe the scene in a file in
   [`environment/scenes/`](../packages/core/src/components/scene/environment/scenes), as
   [`SceneSpec`](../packages/core/src/components/scene/environment/scenes/sceneSpec.ts) says. List it in
   `SCENES` in `index.ts` there, and its id in
   [`EnvironmentPreset`](../packages/core/src/components/scene/environment/environmentTypes.ts).
   `node scripts/floor-plan.mjs assets/environments/<room>.glb` prints a map of the floor and the
   outlines of what stands on it.
5. Record what its host says.
6. With `pnpm dev:web` running, take its card:
   `node scripts/rooms/cards.mjs http://127.0.0.1:5173 <scene>`.
7. Credit the room, its sounds and its card, and add the scene to the table in [SCENES.md](SCENES.md).
8. Run the tests. They say what is missing, and whether the floor plan in the scene is that of the room:
   `pnpm exec vitest run rooms scenes scenesDoc galleryContent recordings third-party-notices release-candidate`.

## Avatars made in Blender

> The design, drafted 2026-07-04, of a headless HumGen3D + RPM-animation-library → GLB/VRM pipeline
> that emits avatars satisfying the app's [rig contract](AVATAR-PIPELINE.md#2-the-rig-contract-what-every-avatar-must-expose).

It was built. [pipeline/README.md](../pipeline/README.md) has the versions, the commands and what was
learned on the way. The app's Aria came out of `generate_vrm.py`, which replaced strategy D below for
HumGen avatars and keeps their own skeleton ([how](avatar.md#the-humgen--vrm-pipeline)). The sections
keep their numbers because the scripts refer to them.

### 1. What it needs

Blender 4.5 LTS, HumGen3D with its content packs, the VRM Add-on for Blender, and the RPM animation
library (238 GLB clips on the RPM/Mixamo skeleton).

### 2. The core decision — skeleton strategy

A HumGen3D human ships with its **own Rigify-derived rig**, not the RPM/Mixamo skeleton — that's the
central mismatch. Two resolutions:

- **Strategy D — re-skin the HumGen mesh onto the RPM skeleton (recommended).** Import the RPM T-pose
  armature (`Masculine_TPose.glb`/`Feminine_TPose.glb` — already the exact rig), transfer the HumGen
  body weights to it, reparent, delete HumGen's rig. **Result: all 238 RPM clips + the app's existing
  GLB clips play natively with zero per-clip retargeting**, and the output matches
  `pipeline/rpm-mixamo-t-posed.glb` bone-for-bone — exactly what the GLB path, head-bone finder, and gaze
  service expect. One-time rigging complexity, then trivial per avatar.
- **Strategy R — retarget clips onto the HumGen rig** (Auto-Rig Pro Remap or Rokoko). More per-clip
  work and you'd still hand-author the head/neck/eye bones the app looks up.

**→ Strategy D.**

### 3. End-to-end flow (headless)

```
HumGen3D generate human (from_preset / randomize body+face+skin+hair+clothing)
  → re-skin body → RPM skeleton (import T-pose, transfer weights, reparent, drop HG rig)   [Strategy D]
  → rename/bind face morphs to the app's names (viseme_* + ARKit-52 for GLB; VRM expression presets)
  → (GLB) bake procedural skin → textures → export_scene.gltf → assets/avatars/<name>.glb
  → (VRM) configure VRM humanoid + expressions → export_scene.vrm → assets/avatars/vrm/<name>.vrm
```

Body animations are **not** embedded per-avatar — they stay the shared RPM clip library (how the app
already loads external animations); the pipeline just guarantees the skeleton matches.

### 4. Invocation

```bash
"/Applications/Blender 4.5.app/Contents/MacOS/Blender" \
  --background --factory-startup --python pipeline/generate_avatar.py -- \
  --seed 42 --gender male --name Aria --emit glb,vrm \
  --out assets/avatars
```

Author interactively with **BlenderMCP** (poke the HumGen API, confirm real shape-key/bone names, see
exports); ship with **`blender --background`** (reproducible, batchable, CI). Same script both ways.

### 5. The `pipeline/` folder

Its [README](../pipeline/README.md#layout) says what each file does. `validate_avatar.mjs` checks a GLB
for the viseme_* prefix set, the ARKit-52 morph names and the RPM bones
`Hips/Spine/Spine1/Spine2/Neck/Head/LeftEye/RightEye`. `batch.sh` runs it on every file it makes, and no
workflow does. It knows only the Ready Player Me names, so it fails Aria and the Rocketbox avatars,
whose own names the app reads as well. The test `shippedAvatars` checks every file in the catalog.
Nothing adds an avatar to the catalog by itself: see [Adding an avatar](avatar.md#adding-an-avatar).

### 6. Gaps / risks (before building)

These were written before the pipeline was. Its [README](../pipeline/README.md) says how the first five
came out.

1. **HumGen rig ≠ RPM/VRM humanoid** — the weight-transfer (Strategy D) is the highest-effort/risk
   step; clean face/hand weights or you get deformation artifacts.
2. **Viseme/ARKit morph names are unverified on the real product.** HumGen advertises FACS/ARKit
   shape keys, but the exact names won't match `viseme_aa`…`viseme_U` / ARKit-52 spellings —
   `facemorphs.py` needs a rename/bind table built by inspecting the *installed* HumGen mesh. Biggest
   unknown; author it via BlenderMCP against the real addon.
3. **Headless HumGen** runs under `--background` but hard-requires the `.hgpack` packs installed + a
   content path set; some UI-only ops need `bpy.context.temp_override`. Pre-seed `userpref.blend`.
4. **HumGen3D v4 API signatures approximate** — verify `Human`, `.randomize()`, `finish_creation_phase()`,
   export calls against `help.humgen3d.com/api` + the installed source.
5. **VRM `vrm_addon_extension` paths differ VRM0 vs VRM1 / by addon version** — target **VRM1** and
   adjust the app's `rotateVRM0` hack accordingly.
6. **Pin Blender 4.5 LTS** — HumGen 4.0.27 + VRM addon are far more likely validated there; glTF/VRM
   operator options drift 4.x→5.x.
7. **Licensing** — HumGen has a separate "Human Generator Asset License" governing
   commercial use of generated humans. RPM library is free but "intended for RPM avatars" —
   Strategy D keeps outputs on the RPM skeleton (the intended use). For the files already in
   `assets/` (humgen-aria-03 and the RPM clips included), the owner stated it has permission to
   redistribute them on 2026-11-14, and the native builds ship them; `NOTICE.md` credits them. A
   new generated avatar or clip still needs its licence checked before it is added.

### 7. Toolchain (owned plugins)

`HumGen3D` (generate) → `SpeedRetopo`/`UV Packmaster` (clean) → `Auto-Rig Pro` (rig + retarget, if
Strategy R) → `SimpleBake` (8K skin → web atlas) → `Better FBX`/glTF exporter (export). The owned
copies are kept in team storage.
