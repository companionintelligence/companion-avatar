# NOTICE

This file records attribution that the licences of our dependencies and
upstream projects legally require us to reproduce. It is not a full dependency
list — see [THIRD_PARTY.md](THIRD_PARTY.md) for that, and [CREDITS.md](CREDITS.md)
for acknowledgements.

## Voice avatar animation

The audio lip sync and avatar motion code draws on
[react-ai-voice-avatar](https://github.com/927tanmay/react-ai-voice-avatar).
Copyright (c) 2026 Tanmay (927tanmay) and contributors.
The [MIT notice](apps/web/public/credits/react-ai-voice-avatar.txt) is included
in the web distribution and the generated native app notices.

## Copyleft and reciprocal-licence dependencies

The desktop app links a few Rust crates under the Mozilla Public License 2.0
(at the time of writing `cssparser`, `dtoa-short`, `option-ext` and
`selectors`, which Tauri uses), unmodified. Every build also carries ONNX
Runtime's `.wasm` (see [Voice activity detection](#voice-activity-detection)),
which is built with [Eigen](https://gitlab.com/libeigen/eigen), also under the
Mozilla Public License 2.0. Everything else the apps carry is under a permissive
licence (MIT, Apache-2.0, ISC, BSD, Zlib, OFL-1.1 or similar).

## Notices inside the apps

The desktop, Android and iOS apps each carry `THIRD-PARTY-NOTICES.txt` and
`LICENSE.txt`, and every native release attaches a `THIRD-PARTY-NOTICES.txt` that
covers the desktop and Android apps.
`scripts/third-party-notices.mjs` writes them from `pnpm-lock.yaml`,
`apps/desktop/src-tauri/Cargo.lock` and the Android build's resolved
libraries, with each licence text and, for the MPL-2.0 crates, where their
source is. The asset credits below come from `scripts/third-party/assets.mjs`,
whose test fails when a file is added under `assets/` without one.

## Bundled avatars, animations, props, scenes and voices

The PolyForm Noncommercial license covers Companion Intelligence's own code and
assets only. The avatars, animation clips and props under `assets/` were made
with or obtained from third parties and keep the terms they came with, except
the [Companion avatars](#companion-avatars), which are our own.

**Distribution decision, 2026-11-14.** The owner, LifeScope Inc. (DBA Companion
Intelligence), stated on 2026-11-14 that it has permission to redistribute
these files, and decided that the desktop and Android apps ship all of
`assets/` as it is. Files that were changed since then are marked below. The
apps exclude the retired models listed in [retiredModels.json](packages/core/src/components/scene/avatar/retiredModels.json), unused clips and the machine models in
`assets/props/`, which they show as part of the machine room. That permission is
the owner's: it does not let anyone else
extract or reuse the files outside this repository's own builds. For that, ask
their authors.

The credits below cover every media file that the apps bundle from `assets/`,
with the [rooms](#rooms) and the [recorded voices](#recorded-voices), which are
our own. Embedded terms were read from the files' own metadata (VRM `meta`, glTF
`asset`) on 2026-11-14.

### Ready Player Me avatars

Avatars made with Ready Player Me. Copyright Ready Player Me. Licensed under the
Creative Commons Attribution-NonCommercial 4.0 International licence
([CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)).

`assets/avatars/25-1-3_CI_model_*.hd.glb` (eight files), `LiamCES.hd.glb`,
`LiamCES2.hd.glb`, `unbranded-woman-short-hair.hd.glb` and
`rpm-mixamo-t-posed.hd.glb`. All twelve are changed:
[`scripts/rpm-materials.mjs`](scripts/rpm-materials.mjs) and
[`scripts/rpm-hd.mjs`](scripts/rpm-hd.mjs) rebuilt them from the Avatar
Creator's exports, and [`scripts/third-party/assets.mjs`](scripts/third-party/assets.mjs)
says what it changed. All but the last carry the glTF copyright "Ready Player Me".

`pipeline/rpm-mixamo-t-posed.glb`, which the Blender pipeline reads and no app
ships, is one of those exports, re-exported with Blender with a Mixamo
animation track added.

### VRM avatars

The app bundles `casualperson.vrm`, `sportboy.vrm` and `sportwoman.vrm` from the table.
The other seven files remain in the repository for importer and animation tests.

| File | Author | Embedded terms |
| --- | --- | --- |
| `casualman.vrm` | moop | Redistribution prohibited; author only; commercial use disallowed |
| `casualperson.vrm` | moop | VRM 1.0 license; author only; personal non-profit use only; credit required; no redistribution |
| `workboy.vrm` | moop | VRM 1.0 license; author only; personal non-profit use only; credit required; no redistribution |
| `sportboy.vrm` | moop | Redistribution prohibited; author only; commercial use disallowed |
| `sportwoman.vrm` | moop | Redistribution prohibited; author only; commercial use disallowed |
| `erik.vrm` | not stated | Redistribution prohibited; author only; commercial use disallowed |
| `maya.vrm` | not stated | Redistribution prohibited; author only; commercial use disallowed |
| `scout.vrm` | not stated | Redistribution prohibited; author only; commercial use disallowed |
| `kenji.vrm` | not stated | VRoid Hub terms (credit necessary; redistribution disallowed; no commercial use) |
| `yuki.vrm` | not stated | VRoid Hub terms (credit necessary; redistribution allowed; no commercial use) |

`assets/avatars/humgen-aria-03.vrm` is Companion Intelligence's own avatar
(authors: Companion Intelligence), made with Human Generator 3D under the Human
Generator Asset License, and repaired by Companion Intelligence with
[`scripts/repair-aria-vrm.mjs`](scripts/repair-aria-vrm.mjs). Its embedded VRM 1.0 terms: author only, personal
non-profit use, credit required, no redistribution, no modification.

### Microsoft Rocketbox avatars and clips

The Rocketbox avatars and animation clips come from the Microsoft Rocketbox library, copyright (c) 2020 Microsoft, and are licensed under the MIT licence. The licence text is reproduced below, as the library's `LICENSE-ROCKETBOX.md` gives it. The owner's decision of 2026-11-14 above does not apply to these files: their MIT licence is what permits their use.

`assets/avatars/rocketbox/` holds 115 distinct avatars, and `assets/animations/rocketbox/` holds the female and male clip sets, `rocketbox-anims-female.glb` and `rocketbox-anims-male.glb`. The twelve rebuilt avatars and the shared clips come from release v0.1.3 of [ch-bas/rocketbox-threejs](https://github.com/ch-bas/rocketbox-threejs) (tag commit `2ab4d4908ca0ec177dc9ff1c1b867de57c997c6f`), which converted the library to glTF. The library is [microsoft/Microsoft-Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) at commit `0943055db6ec570bcef9f2c8b41c9e5467c808f9`.

- The other 103 avatars are unchanged `.low.glb` files from [the v0.3.0 release](https://github.com/ch-bas/rocketbox-threejs/releases/tag/v0.3.0). The [library inventory](scripts/third-party/rocketbox-library.mjs) records the archive and file hashes. Display names and fictional roles belong to the application.
- The clip sets are unchanged v0.1.3 release files.
- The twelve HD avatars are changed. [`scripts/rocketbox-hd.mjs`](scripts/rocketbox-hd.mjs) rebuilt them from the release's `high` and `mid` levels, with a smoother mesh, the `high` level's textures (2048 px, but 1024 px for the hair of `Female_Adult_02`) and no reflection inside the mouth. [`scripts/companion-clothes.mjs`](scripts/companion-clothes.mjs) painted their clothes in Companion Intelligence's colours and put its mark or logo on four of them.
- The Hologram avatar, `assets/avatars/drawn/hologram-01.bin`, is made of points of light taken from the rebuilt `Female_Adult_07` ([`scripts/hologram-points.mjs`](scripts/hologram-points.mjs)). The [Gaussian heads](#gaussian-heads-and-portraits) have separate source credits.

The sha256 of each file in the two `rocketbox/` folders is in [`scripts/third-party/assets.mjs`](scripts/third-party/assets.mjs). The conversion pipeline and loader of rocketbox-threejs are MIT licensed too; this app ships none of their code.

Four of these avatars have a second file in the same folder, in other clothes: `Female_Adult_01.rust-01.glb`, `Female_Adult_09.plum-02.glb`, `Male_Adult_07.navy-02.glb` and `Male_Adult_13.blue-01.glb`. [`scripts/avatars/outfits.mjs`](scripts/avatars/outfits.mjs) changed the colour of one garment in each, and nothing else. They are under the same MIT licence.

This project is not affiliated with or endorsed by Microsoft. The original authors ask researchers who use the avatars to consider citing: Gonzalez-Franco M, et al. (2020). *The Rocketbox Library and the Utility of Freely Available Rigged Avatars.* Frontiers in Virtual Reality 1:561558. doi:10.3389/frvir.2020.561558

<details>
<summary>MIT License (Microsoft Rocketbox)</summary>

```
MIT License

Copyright (c) 2020 Microsoft

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

</details>

### Companion avatars

The four `assets/avatars/ci-companion-*.glb` files remain in the repository as
test fixtures and are excluded from the app package. They are Companion Intelligence's own, under the
[PolyForm Noncommercial License 1.0.0](LICENSE). They are made by
[`scripts/avatars/companion.mjs`](scripts/avatars/companion.mjs) from
`CI_Companion.glb` of
[Companion Unity](https://github.com/companionintelligence/companion-unity),
where a script generates every vertex, bone and blend shape of it.

### Gaussian heads and portraits

Jack, Jane, John and Sasha come from [Navod Peiris’s gsplat-talkinghead presets](https://github.com/NavodPeiris/gsplat-talkinghead/tree/5da2574ef3fc9820c3d74cc89e00a0c3c771091a/gsplat-talkinghead/assets).
Copyright (c) 2026 Navod Peiris. The [upstream software’s MIT notice](apps/web/public/credits/gsplat-talkinghead.txt)
ships with the web and visionOS builds and appears in generated native notices.
The owner separately confirmed redistribution rights for these four presets and their portraits.

[The converter](scripts/gsplat/convert.py) writes each head’s Gaussians to `assets/avatars/drawn/gaussian-01/` and
12 expression fields for speech, blinks, smiles and gaze to `assets/avatars/drawn/gaussian-02/`. Their gallery pictures
are the four corresponding `orb-*.webp` files in `assets/avatars/portraits-02/`.
The apps exclude the upstream ZIP archives and LAM model weights.

### Pictures of the avatars

`assets/avatars/portraits-02/` holds one picture of each avatar and orb,
photographed in the app by
[`scripts/avatars/portraits.mjs`](scripts/avatars/portraits.mjs). A picture is
under the terms of the avatar that it shows. Companion Intelligence owns the procedural orb designs.

### Animation clips

- **Mixamo**: the 39 clips `assets/animations/*.glb` are Adobe Mixamo
  animations (each holds the track `Armature|mixamo.com|Layer0`), used under the
  Adobe Mixamo terms. `throw.glb` is changed: the body it was exported with is
  taken out.
- **Ready Player Me Animation Library**: the 7 clips in
  `assets/animations/rpm/feminine/`. Copyright (c) 2023 Ready Player Me OÜ,
  [Ready Player Me Animation Library License](https://github.com/readyplayerme/animation-library/blob/master/LICENSE.md).
- **VRMA**: `dance_move`, `finger_gun`, `pose`, `spin_dance`, `squat`,
  `surprise_greet` and `victory_sign` in `assets/animations/vrm/`. Their source
  is not recorded; they appear to be VRoid Project's (pixiv Inc.) VRM animation
  set of 7, <https://booth.pm/ja/items/5512385>.
- **ChatVRM**: `assets/animations/vrm/idle_loop.vrma` and its copy
  `idle_loop copy.vrma` are `public/idle_loop.vrma` from
  [pixiv/ChatVRM](https://github.com/pixiv/ChatVRM), MIT License, Copyright (c)
  2023 pixiv Inc. The licence text follows this list.
- `assets/animations/neutral.json` is a three.js animation clip whose source and
  author are not recorded.
- **Kimodo**: June's two gestures for Vision Pro, in
  `apps/vision-pro/room/gestures.json`, were made with NVIDIA's
  [Kimodo](https://github.com/nv-tlabs/kimodo) and its model
  [Kimodo-SOMA-RP-v1.2](https://huggingface.co/nvidia/Kimodo-SOMA-RP-v1.2). The
  model's licence, the [NVIDIA Open Model License](https://www.nvidia.com/en-us/agreements/enterprise-software/nvidia-open-model-license/),
  claims no ownership of its outputs. [ROOM.md](apps/vision-pro/ROOM.md#authoring-new-gestures)
  tells how they were made.

<details>
<summary>MIT License (pixiv/ChatVRM)</summary>

```
MIT License

Copyright (c) 2023 pixiv Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

</details>

### Diorama props

The machine models in `assets/props/` are Sketchfab models under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), converted to GLB,
rescaled and centred (`ibm-1401-mainframe.glb` also lost its backdrop). The
apps do not carry these files. They carry the machine room that
[`scripts/machine-room.py`](scripts/machine-room.py) builds from seven of them
(marked with *), `assets/environments/machine-room-02.glb` and
`machine-room-02.small.glb`: there the machines are cut down to the sides one
can see, the IBM 1401, 2401 and 3350 are painted anew, and the light of the room
is part of one picture that covers everything. The
repository recorded only each model's source name (`docs/DIORAMA.md`); the
authors were found by matching those names on Sketchfab on 2026-11-14.

| File | Sketchfab model | Author |
| --- | --- | --- |
| `ibm-ramac-305.glb` * | [IBM RAMAC 305 - FIRST HARD DRIVE - 1956](https://sketchfab.com/3d-models/ibm-ramac-305-first-hard-drive-1956-03f81005695944cca90ab1aecc11975a) | museudocomputador |
| `ibm-1401-mainframe.glb` | [IBM 1401 - MAINFRAME - Date: 1959](https://sketchfab.com/3d-models/ibm-1401-mainframe-date-1959-0d5ead7d38c84a5c916b214c50ca0a77) | museudocomputador |
| `ibm-1401-cpu.glb` * | [IBM 1401 Central Processing Unit](https://sketchfab.com/3d-models/ibm-1401-central-processing-unit-62a34be60e0548bf938b52989f86136d) | maxdragon |
| `engelbart-mouse.glb` | [First Mouse - Douglas Engelbart - Date:1963](https://sketchfab.com/3d-models/first-mouse-douglas-engelbart-date1963-8f4a2b1d7fb6420191a77042bb275d15) | museudocomputador |
| `plugboard.glb` * | [Plugboard - "Ancient" Coding](https://sketchfab.com/3d-models/plugboard-ancient-coding-b483e91712804a7bb387969c6d054870) | museudocomputador |
| `kenbak-1.glb` | [Kenbak-1 // First Personal Computer](https://sketchfab.com/3d-models/kenbak-1-first-personal-computer-bd931bcaf2094846a7708a5106ffd294) | museudocomputador |
| `xerox-alto.glb` * | [Xerox Alto - Son of Douglas Engelbart - 1973](https://sketchfab.com/3d-models/xerox-alto-son-of-douglas-engelbart-1973-fc49263ee9b94ea98caa11c65e663a90) | museudocomputador |
| `ibm-3350-disk.glb` * | [IBM 3350 "Madrid"](https://sketchfab.com/3d-models/ibm-3350-madrid-6d1b6c37642a44388c06992e0923f990) | maxdragon |
| `ibm-2401-tape.glb` * | [IBM 2401](https://sketchfab.com/3d-models/ibm-2401-61f8ce78c76b46dfade5ccc7ad020a1b) | maxdragon |
| `ibm-3178-terminal.glb` | [IBM 3178](https://sketchfab.com/3d-models/ibm-3178-891ae8149d8547a5971381237d13e2e6) | probably maxdragon; mixlabshadow also has a model of that name (also CC BY 4.0) |
| `prologica-cp500.glb` * | [CP-500 - Prologica - TRS 80 Model III Clone](https://sketchfab.com/3d-models/cp-500-prologica-trs-80-model-iii-clone-63ac1d69330b4d0a9629b62b30a14c9b) | probably museudocomputador; a later upload of the same name by another account is under Sketchfab's Standard licence |
| `commodore-pet.glb` | Commodore PET | unknown: several Sketchfab models share the name, so the author and licence are not known |

The props depict historical, trademarked hardware; the names belong to their
owners.

### Studio lighting

One image, `assets/environments/studio_small_03_1k.hdr`, lights the studio and,
more weakly, the other scenes, except the machine room:
"Studio Small 03" by Greg Zaal, from
[Poly Haven](https://polyhaven.com/a/studio_small_03), under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) (Poly Haven
licenses all of its assets that way,
[polyhaven.com/license](https://polyhaven.com/license)). It is the 1k Radiance
HDR that [pmndrs/drei-assets](https://github.com/pmndrs/drei-assets) hosts for
drei's studio preset (commit `456060a2`, 1,680,234 bytes), unchanged. CC0 asks
for no credit; it is given because it is due. The distribution decision above
is not what lets the apps ship it, and it does not restrict it: anyone may
reuse this file.

### Rooms

These rooms and their sounds, in `assets/environments/`, are Companion
Intelligence's own, under the [PolyForm Noncommercial License 1.0.0](LICENSE).

- **Night Shift** (Bay 07):
  [`packages/core/retrofutura.mjs`](packages/core/retrofutura.mjs) makes the
  room, `bay07-02.glb`, and [`scripts/bay07-audio.py`](scripts/bay07-audio.py) the
  machine-room sound, `bay07.wav`. June, its host, is the Rocketbox avatar
  `Female_Adult_07` credited above.
- **The kitchen, the workshop, the observatory and the record shop**: each room
  is modelled and lit by the script of its name in
  [`scripts/rooms/`](scripts/rooms) and baked by
  [`build.py`](scripts/rooms/build.py) there. Its sounds, the `.mp3` files in the
  folder of its name, are computed by the script of its name in
  [`scripts/rooms/sounds/`](scripts/rooms/sounds). No outside model, picture or
  recording went into these four. Their lettering is set in the font that comes
  with Blender.

### Recorded voices

The hosts' own lines are recorded. The scripts and the recordings are Companion
Intelligence's own, under the [PolyForm Noncommercial License 1.0.0](LICENSE).
The speech is synthetic, from the model
[Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M), which is under the
Apache License 2.0. The audio files contain no model weights or voice
embeddings.

- June's eleven tour lines in `assets/environments/bay07/` are in the voice
  `bf_emma`.
- All the other lines are in `assets/voices/`.
  [`scripts/voices/record.mjs`](scripts/voices/record.mjs) renders them on the
  computer it runs on, each in the voice that
  [the character](packages/core/src/services/characters/characters.ts) has.

Live conversation uses the selected speech service.

### Pictures of the scenes

[`scripts/rooms/cards.mjs`](scripts/rooms/cards.mjs) takes one picture of each
scene in the app, `card.webp` in the scene's folder in `assets/environments/`.
What is our own in them is under the
[PolyForm Noncommercial License 1.0.0](LICENSE). The avatars and props in them
keep their terms:

- Night Shift (`retrofutura`), the kitchen, the workshop, the observatory and the
  record shop are rooms of our own, each with a
  [Microsoft Rocketbox avatar](#microsoft-rocketbox-avatars-and-clips) in it,
  MIT.
- The studio (`none`) and the machine room (`datacenter-1970s`) have a
  [Companion avatar](#companion-avatars) of our own in them.
- The machine room is furnished with seven of the
  [diorama props](#diorama-props): models by museudocomputador and maxdragon
  under CC BY 4.0, changed as that section says.

## Voice activity detection

Every build of the app ships these files unmodified from the npm packages that
`pnpm-lock.yaml` pins, under `assets/vad/` (`scripts/vite-vad-assets.mjs`),
with their licence texts beside them (`LICENSES.txt`, from
`scripts/third-party/licenses/voice-activity.txt`).

| File | From | Licence |
| --- | --- | --- |
| `vad.worklet.bundle.min.js` | [`@ricky0123/vad-web`](https://github.com/ricky0123/vad) | ISC, Copyright (c) 2022-present ricky0123 |
| `silero_vad_v5.onnx` | [Silero VAD](https://github.com/snakers4/silero-vad), distributed in `@ricky0123/vad-web` | MIT, Copyright (c) 2020-present Silero Team |
| `ort-wasm-simd-threaded.mjs`, `ort-wasm-simd-threaded.wasm` | [`onnxruntime-web`](https://github.com/microsoft/onnxruntime) | MIT, Copyright (c) Microsoft Corporation |

The `.wasm` also holds the libraries ONNX Runtime is built with. Their notices
ship beside it as `ThirdPartyNotices.txt`, copied unchanged from the ONNX
Runtime 1.23.2 Python package
(`scripts/third-party/licenses/onnxruntime-1.23.2-ThirdPartyNotices.txt`).

## First-party code

Except as noted above, the contents of this repository are
Copyright (c) LifeScope INC, DBA Companion Intelligence (<https://ci.computer>),
licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE).

Required Notice: Copyright LifeScope INC, DBA Companion Intelligence (https://ci.computer)

---

_Generated by [`scripts/generate-attribution.mjs`](https://github.com/companionintelligence/CI-Engineering/blob/main/scripts/generate-attribution.mjs) for `CI-Spatial-Agent-Web`. Regenerate rather than editing generated sections by hand._
