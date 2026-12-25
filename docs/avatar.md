# Avatar — Rig, Face Systems, Catalog & Pipeline

How an avatar loads, what its rig must provide, the **face** puppetry (visemes + emotes),
the catalog of shippable avatars, and the Blender→VRM pipeline that produces new ones.
Body animation is in [`animation.md`](animation.md); the big picture in [`architecture.md`](architecture.md).

Code: `packages/core/src/components/scene/avatar/` (`AvatarModel.tsx`, `AvatarOptions.ts`),
`services/visemes/`, `services/emote/`, `services/face/` (capability tiers), `pipeline/`.

## Loading an avatar

`AvatarModel` loads the selected model, detects VRM vs GLB, wires the face services to
whatever the rig exposes, and loads the animation catalog for that skeleton. It is shown with
the first clip, the one it stands with; the others load after that. Selecting a new model
remounts cleanly (fresh refs/effects).

[`avatarFile.ts`](../packages/core/src/components/scene/avatar/avatarFile.ts) reads the file. For the first
avatar it starts to fetch before the 3D view is ready to ask. An avatar that was replaced, or passed over on
its way, is let go of ([test](../packages/core/src/components/scene/avatar/avatarFile.dom.test.tsx)).

```mermaid
flowchart TD
  sel["AvatarState.selectedModel"] --> load["useAvatarFile (GLTFLoader + VRMLoaderPlugin)"]
  load --> isvrm{"path ends .vrm ?"}
  isvrm -->|VRM| vrm["vrm.expressionManager<br/>vrm.humanoid"]
  isvrm -->|GLB| glb["traverse scene:<br/>morph targets + bones"]
  vrm --> face["viseme + emote services<br/>setupForVRM"]
  glb --> facem["viseme + emote services<br/>setupForMorphTargets (viseme_* + ARKit)"]
  isvrm --> cat["getAvatarCatalog(isVRM)<br/>VRMA_CLIPS | GLB_CLIPS"]
  cat --> anim["useExternalAnimations → mixer → animationService.setup"]
  face --> frame["useFrame: viseme/emote/animation update per frame"]
  facem --> frame
  anim --> frame
```

## The rig contract

What a model must carry to lip-sync + emote + animate. Two families:

| | GLB (RPM / Mixamo / HumGen-GLB) | VRM (VRoid / Reallusion / HumGen-VRM) |
|---|---|---|
| **Body rig** | RPM bones: `Hips, Spine, Spine1, Spine2, Neck, Head, LeftEye, RightEye`, arm/leg chains | VRM **humanoid** bones (mapped) |
| **Animation** | shared `GLB_CLIPS` target RPM bone names directly | `VRMA_CLIPS` retargeted via the humanoid map (`@pixiv/three-vrm-animation`) |
| **Steps and gestures** | made over for the skeleton at hand, whose joints are found by name ([`joints.ts`](../packages/engine/src/motion/joints.ts), [how](animation.md#from-a-recording-to-an-avatar)) | the same, by the humanoid map |
| **Visemes** | 14 Oculus `viseme_*` morph targets (prefix mandatory) | 5 VRM mouth expressions `aa/ee/ih/oh/ou` |
| **Emotes** | ARKit-52 morph targets (eye/brow/mouth/cheek/jaw/nose) | VRM expression presets + custom expressions |

VRM0 files auto-migrate to VRM1 expression names via `@pixiv/three-vrm`
(`a→aa, i→ih, u→ou, e→ee, o→oh`; `joy→happy, sorrow→sad, fun→relaxed`).

## Face system A — visemes / lip-sync

`whisper (word timings) → visemesSequence → visemesUpdate → visemesToRig`, driven by TTS.
The service auto-detects the rig and drives the richest viseme set it has.

- **GLB / Oculus (14):** `viseme_PP FF TH DD kk CH SS nn RR aa E I O U`
- **VRM (5):** `aa ee ih oh ou` — GLB's 14 collapse to these via `convertToVRMTarget`

```mermaid
flowchart LR
  tts["TTS whisper<br/>words · wtimes · wdurations"] --> seq["lipsyncConvert (en)<br/>→ viseme sequence"]
  seq --> upd["visemesUpdate<br/>attack/release curves"]
  upd --> rig{"VRM ?"}
  rig -->|yes| vrmset["expressionManager.setValue(aa/ee/ih/oh/ou)"]
  rig -->|no| morph["morphTargetInfluences[viseme_*]"]
```

## Face system B — emotes / mood

`EmotionType` → a `FacialTarget` (ARKit-vocabulary channels) + head/gaze, with automatic
blink and gaze, and a barge-in relax. A drawn person shows the whole faces in its file instead
([looks](animation.md#looks)). `EmotionType` =
`neutral · happy · angry · sad · fear · disgust · love · sleep · alert`.

| Emotion | Signature facial channels (from `moodConfigurations`) |
|---|---|
| happy | `mouthSmile 0.6` |
| angry | `browDownL/R 0.6`, `mouthFrownL/R 0.7`, `jawForward 0.3`, `handFist 1` |
| sad | `browInnerUp 0.6`, `eyeSquintL/R 0.7`, `mouthFrownL/R 0.8`, `mouthPucker 0.5` |
| neutral | `eyesLookDown 0.1` (resting) |

`FacialTarget` is essentially the **ARKit-52** blendshape set (eyeBlink*, browInnerUp,
mouthSmile, jawForward, cheekSquint*, noseSneer*, …). See the tiers below.

## Facial capability tiers

Heads carry different amounts of facial detail; `services/face/` detects the richest tier
a loaded head can drive and the driver maps a common (ARKit-52) vocabulary onto it.
Full plan: [`FACIAL-ANIMATION-PLAN.md`](FACIAL-ANIMATION-PLAN.md).

```mermaid
flowchart LR
  none["none<br/>body only"] --> vb["vrm-basic<br/>5 visemes + presets ~12"]
  vb --> ov["oculus-viseme<br/>15 visemes"]
  ov --> ak["arkit<br/>52 blendshapes"]
  ak --> facs["facs<br/>43 AUs (HumGen)"]
  facs --> mh["metahuman<br/>~700 (roadmap, ARKit-bridged)"]
```

| Tier | Channels | Heads |
|---|---|---|
| `vrm-basic` | ~12 | VRoid / legacy VRM |
| `oculus-viseme` | 15 | GLB with `viseme_*` |
| `arkit` | 52 | RPM pro models, HumGen (`prepare_for_arkit`), HumGen-VRM custom expressions |
| `facs` | 43 | HumGen native (authoring) |
| `metahuman` | ~700 | roadmap — license unblocked 2025, ARKit-52 bridge |

> **VRM facial expressiveness is per-avatar, and the tier alone doesn't capture it.** A `vrm-basic`
> head only *animates* its face if its expression presets carry real morph **binds**. Anime/VRoid VRMs
> (**Yuki, Kenji**) bind happy/angry/sad/surprised/relaxed + the five visemes and express clearly;
> some realistic imports declare the preset names but bind them to nothing —
> `expressionManager.setValue('happy', 0.8)` succeeds and `update()` runs, but the mesh doesn't move,
> so the face reads as neutral. **Erik** is one of them, but his mesh has seven face shapes, and
> `vrmPrepare.ts` binds them to the blink, the five vowels, the smile and the frown as he loads. They
> move little, so the picker says "Basic mouth motion".
> **Mira** and **Scout** have none to bind and are body-only. Mira's helmet hides her face
> entirely. GLB (`arkit`/`oculus-viseme`) heads drive morph influences directly and always express.
> The [visual-tests faces page](visual-tests/faces.md) uses Yuki/Kenji for VRM faces.

## The avatar catalog

`AvatarOptions` names every model file that comes with the app, and `ORB_AVATAR_OPTIONS` the
[ones that are drawn in code](#drawn-avatars). `shippedAvatars.node.test.ts` checks the first against the
folder: every file is in the catalog, has a name, and has a head and two eyes that the app can find.

| Family | Avatars | Face |
|---|---|---|
| GLB, Microsoft Rocketbox (Biped skeleton) | the cast below, all but Companion | ARKit shapes and the 15 visemes |
| VRM 1.0, made with HumGen | Aria | five visemes, and most of ARKit-52 as custom expressions |
| GLB, our own figure | Companion | the 15 visemes, a smile and blinks |
| GLB, Ready Player Me | Greg (default), Ash, Cara, Courtney, Shanee, Brad, Noor, Tess, Nia, Brit, Liam, Liam in silver | ARKit shapes and the 15 visemes |
| VRM, illustrated | Toby, Rowan, Marco, Yuki, Kenji, Finn, Lena | five visemes and the emotion presets |
| VRM, few face shapes | Erik | the blink, five visemes, a smile and a frown, all small |
| VRM, no face shapes to use | Mira, Scout | body motion only |

Three more VRM avatars, all CC0, are fetched when somebody chooses one (`cc0Avatars.ts`). Everything else about where
the files come from is in [NOTICE.md](../NOTICE.md).

### Who they are

`CAST` in `services/characters/characters.ts` gives some avatars a name to answer to, a job that goes with their clothes, a
line for a connected model to play them by, and [a voice](VOICE-PIPELINE.md#whose-voice). [A scene](SCENES.md) names one of
them as its `host`.

| | Name | Key in `AvatarOptions` | Other clothes |
|---|---|---|---|
| <img src="../assets/avatars/portraits-02/Female_Adult_07.hd.webp" width="64" alt=""> | June, night-shift operator | `Rocketbox Female 07` | |
| <img src="../assets/avatars/portraits-02/Female_Adult_01.hd.webp" width="64" alt=""> | Maya, kitchen companion | `Rocketbox Female 01` | rust shirt |
| <img src="../assets/avatars/portraits-02/Female_Adult_02.hd.webp" width="64" alt=""> | Iris, science guide | `Rocketbox Female 02` | |
| <img src="../assets/avatars/portraits-02/Male_Adult_05.hd.webp" width="64" alt=""> | Theo, cycle mechanic | `Rocketbox Male 05` | |
| <img src="../assets/avatars/portraits-02/Male_Adult_04.hd.webp" width="64" alt=""> | Felix, record-shop owner | `Rocketbox Male 04` | |
| <img src="../assets/avatars/portraits-02/Female_Adult_04.hd.webp" width="64" alt=""> | Ruby, travel photographer | `Rocketbox Female 04` | |
| <img src="../assets/avatars/portraits-02/Female_Adult_09.hd.webp" width="64" alt=""> | Harriet, librarian | `Rocketbox Female 09` | plum cardigan |
| <img src="../assets/avatars/portraits-02/Female_Adult_13.hd.webp" width="64" alt=""> | Stella, event planner | `Rocketbox Female 13` | |
| <img src="../assets/avatars/portraits-02/Male_Adult_01.hd.webp" width="64" alt=""> | Jasper, tennis coach | `Rocketbox Male 01` | |
| <img src="../assets/avatars/portraits-02/Male_Adult_07.hd.webp" width="64" alt=""> | Oscar, architect | `Rocketbox Male 07` | navy blazer |
| <img src="../assets/avatars/portraits-02/Male_Adult_09.hd.webp" width="64" alt=""> | Simon, sound engineer | `Rocketbox Male 09` | |
| <img src="../assets/avatars/portraits-02/Male_Adult_13.hd.webp" width="64" alt=""> | Arthur, history teacher | `Rocketbox Male 13` | blue cardigan |
| <img src="../assets/avatars/portraits-02/ci-companion-teal-01.webp" width="64" alt=""> | Companion, everyday helper | `Companion` | coral, violet and amber hoodies |

Every other avatar answers to its name in the catalog. Names are said out loud, so one of the cast has a single word for
a name, and no other name begins with it (`characters.node.test.ts`).

### The picker

`AvatarPicker` is in the settings and on the gallery's People page. It has the avatar on screen on top, with their other
clothes, and everybody there is below, as pictures, in the sections of `ROSTER` (`services/characters/roster.ts`). Its
stories show each state. The address of a model of your own goes in the box under it in the settings.

A choice is stored as a path, so a file that is renamed or removed needs a line in `REPLACED_MODELS`
(`avatarState.ts`), which opens what took its place.

### Other clothes and other colours

`Female_Adult_01.rust-01.glb` holds one picture, of a shirt dyed rust, and names Maya's own file as the buffer to take
all the rest from. That makes it 600 KB instead of 4 MB. Her own file has to stay beside it as it is, to the byte:
`shippedAvatars.node.test.ts` compares the sizes. The colours of the Companion work the same way.

| Script | Makes |
|---|---|
| `scripts/avatars/outfits.mjs` | the other clothes: only pixels with the garment's own colour change |
| `scripts/avatars/companion.mjs` | the Companion, from the figure that Companion Unity builds: larger, with eyes that turn, in four colours |
| `scripts/avatars/portraits.mjs` | the pictures for the picker, taken in the app and in the studio's light: all framed by the eyes and the top of the head |

### Adding an avatar

1. Put the file in `assets/avatars/` under a name that was never used, because the apps cache it for a year. Name it in
   `AvatarOptions`, and credit it in `scripts/third-party/assets.mjs` and in NOTICE.md.
2. For one of the cast, add them to `CAST`. Any other avatar is in the picker without that.
3. With `pnpm dev:web` running, take a picture of it, by the name it has in the picker:
   `node scripts/avatars/portraits.mjs http://127.0.0.1:5173 "Maya"`.
4. Run the tests `shippedAvatars`, `characters`, `roster` and `third-party-notices`. They say what is missing.

### Rocketbox and one-morph files

The Rocketbox avatars are the only ones with a Biped skeleton (`Bip01_Spine1`, `Bip01_L_UpperArm`, …)
and morph names with a prefix (`AK_25_JawOpen`, `AA_VI_10_aa`). `canonicalMorphName` reads those as
`jawOpen` and `viseme_aa`, and `resolveBones` matches the Biped names. They play the two Rocketbox clip
files (`ROCKETBOX_FEMALE_CLIPS` and `ROCKETBOX_MALE_CLIPS`): each entry takes one animation from its
file (`fileAnimation`), and only its body joints drive the avatar (`bipedBodyTracks`), so the head,
neck and face stay with the gaze and face services. The rotation keys are normalised, because the
quantised clips are a little short of unit length.

The 24 `.hd.glb` files and Aria are rebuilt, with the skeletons they had. The Ready Player Me ones have eight joints more:

- `scripts/rocketbox-hd.mjs` makes the twelve Rocketbox avatars from the release's `high` and `mid` files. They have
  2048 px textures, the release's 67 face shapes, a strip of skin under the neckline that closes the gap at the collar, and
  no reflection inside the mouth.
- `scripts/rpm-materials.mjs` and then `scripts/rpm-hd.mjs` make the twelve Ready Player Me avatars from the exports
  this repository used to ship (they are in git, at `016aea5`). The first redraws their pictures: a red tongue and single
  teeth in a mouth that mirrored the lights, hair with strands, skin with pores, sharper eyes, clear lenses and cloth that
  is not metal. The second smooths the mesh. Brit, Liam and Liam in silver came with two face shapes, `mouthOpen` and
  `mouthSmile`. They now have the 72 of Ash, whose head has the same points, so they speak and emote like the others.
  It also puts two joints along each upper arm and each forearm. `armTwist.ts` turns them, so that a roll of the arm
  spreads along the sleeve instead of wringing it at the shoulder or the wrist.
- `scripts/repair-aria-vrm.mjs` makes Aria from the file that the HumGen pipeline produced. Its header lists what was wrong.

The first two round the mesh where one would see its corners: an edge whose middle is more than 0.3 mm off the curve that the
normals at its ends describe gets a new point on that curve (`refine` in `scripts/avatar-mesh.mjs`, checked by
`scripts/avatar-mesh.test.mjs`). With the camera a metre away, 0.3 mm is 0.7 of a pixel on a 4K screen and
0.4 on a phone. So does an edge across a joint, or it would span the fold of an elbow like a web. Hems and other sharp edges
stay straight, and so does an edge that another part touches. One pass is enough: a second one would make the outline a little
rounder, but it opens slits between parts and leaves teeth beside the straight edges. The other edges stay whole, which keeps a
head under 8,192 vertices: three.js stores the face shapes in a picture with two pixels for each vertex, and where a picture
can be 16,384 pixels wide, one vertex more would begin a second row and double it.

Each script's header says how to run it. `scripts/avatar-mesh.mjs` is the part that the two mesh scripts share, and
`scripts/third-party/assets.mjs` records what each file was made from. A rebuilt file needs a new name, and the old one
an entry in `REPLACED_MODELS` (`avatarState.ts`), because `/assets/` is cached for a year.

`Greg` is the default because it is fully rigged (ARKit morphs + Oculus visemes), so the
out-of-box companion lip-syncs and emotes.

A custom avatar can be a **one-morph** head, with only `mouthOpen` and `mouthSmile`. Speech can open its mouth and
nothing else: the acoustic tier writes `jawOpen`, which reaches `mouthOpen` through the rig's legacy alias, and the timed
tiers' `viseme:` keys are folded onto the same jaw (`packages/engine/src/face/rigs/visemeFold.ts`), so the jaw follows the
words rather than the loudness. A feeling with a smile in it reaches `mouthSmile` the same way. It is the only feeling that
such a head can show.

## Phones, tablets and 4K screens

Every device loads the same file. What it keeps of it depends on the screen:

- **Pictures.** `avatarTextures.ts` halves each picture as it loads, for as long as the skin or cloth it covers still gets
  `RenderQuality.avatarPixelsPerMetre` (1,400 on phones, 2,300 elsewhere) and never keeps more than 2,048 px. That is as
  much as a screen can show at a metre, which is as close as the camera gets. Only in a scene with a host it comes closer,
  0.7 m for the close-up, so there everything larger than a phone keeps more. One 4,096 px picture takes 85 MiB of graphics
  memory against 21, and on Mira, the one avatar that has them, the two could not be told apart on a 4K screen. Twice as many pixels
  per metre made no difference to Greg either, on a phone that draws at pixel ratio 3.
- **Meshes.** There is no simpler model for a distance. The avatars have 12,000 to 60,000 triangles, Aria 98,000, and there is
  one of them on the screen.
- **Memory.** An avatar that is replaced is freed, also if it was still loading, and its decoded pictures do not wait for the
  browser to clear up (`modelMemory.ts`). Pointers test a simple shape instead of the triangles (`avatarHitShape.ts`), and
  nothing is loaded that is not shown.
- **Light and effects.** `RendererConfig.ts` sets shadows, effects and the detail of the drawn avatars for each kind of
  device. From there the pixel ratio and the shadows follow what the device can draw 60 times a second
  ([AdaptivePicture](../RENDERING.md#adaptivepicturetsx)).

## Clothes

The Rocketbox and Ready Player Me licences allow changes, so those avatars wear Companion's colours:
`scripts/companion-clothes.mjs` recolours cloth by its colour and place on the picture, keeps its folds and weave, and prints
the logo or its round mark where `WARDROBE` says. The two rebuild scripts call it.

Some of the VRM files forbid changes and most do not say, so all ten stay as their authors made them. **Finn** came with another company's name
on his shirt. `shirtPrint.ts` covers it as he loads: it gives the chest a small mesh of its own with Companion's logo on it. It
knows him by the title in his file and by the size of the shirt's picture, so no other avatar is touched.

## Drawn avatars

Not every avatar is a model file. Ten are drawn in code (`packages/core/src/components/scene/avatar/orb/`). They are in the
settings like any model, and their source is a token rather than a URL.

![The Green Orb, the Companion Mark, the Hologram, the Swarm and the Liquid Metal in the machine room](media/orb/drawn-avatars.jpg)

| Name | Source | What it is |
|---|---|---|
| Green Orb | `orb:green` | a floating ball of light in CI phthalo |
| Blue, Violet, Coral, Amber and Pearl Orb | `orb:blue` and so on | the same ball in other colours |
| Companion Mark | `orb:companion` | the round mark of the logo as a funnel of 24 tiles, which turns, looks and blinks |
| Hologram | `orb:hologram` | a woman's head of 14,500 points of light, who looks at the visitor, blinks and moves her lips |
| Swarm | `orb:swarm` | thousands of particles in a slow current |
| Liquid Metal | `orb:liquid` | a drop of metal that raises a crown of peaks with the voice |

`ORB_AVATAR_OPTIONS` (`orbCatalog.ts`) holds them apart from `AvatarOptions`, because `scripts/pack-assets.mjs` checks every
`AvatarOptions` entry against a file, and the render matrices load each one as a model.

They show the conversation with light and movement. They read the same signals as a model's face: the voice's analyser (TTS, or
a live talk reply) and `ConversationStatusState`.

- `OrbAvatar` is what they share: it places and sizes them, listens to the conversation and the voice (`orbMotion.ts`,
  `orbVoice.ts`), and writes the result to uniforms (`orbUniforms.ts`) before each frame.
- A body, in `bodies/`, only draws. To add one, write the body, add it to `orbBodies.ts` and give it a design in
  `orbCatalog.ts`. Its code loads when a visitor chooses it.
- `RenderQuality.drawnDetail` says how many particles or triangles a device gets: 35 % on phones, all on a desktop.
- A shader animates on `uFlow` and `uOrbit`, not on a clock. They run slower for a visitor who prefers less motion.
- Glowing ones lay a soft shade on the room behind them, or their light would drown in it. All use premultiplied blending, so
  they still read on a light page.
- The Hologram's points come from a file, `assets/avatars/drawn/hologram-01.bin`, which `scripts/hologram-points.mjs` makes from
  a Rocketbox avatar.

### The Green Orb

![The Green Orb at rest, listening and thinking (top), and speaking (bottom)](media/orb/green-orb-states.png)

| State | What the orb does |
|---|---|
| idle | floats about a centimetre up and down and breathes slowly |
| listening | the filaments brighten and it breathes faster |
| thinking | the filaments race and the motes spin |
| speaking | swells and glows with the voice; syllable onsets send rings out, at most one every 0.4 s |
| touched | flashes, and sends one ring |

It has four shaders (`orbShaders.ts`): the ball (a ray through a sphere, with ridged-noise filaments reaching out from a hot
core), a halo, the rings, and the motes. With `prefers-reduced-motion` it neither floats nor rings, and its glow still follows
the voice.

The look follows the orb in [danieloquelis/Unity-QuestConversationalAI](https://github.com/danieloquelis/Unity-QuestConversationalAI).
None of its files are used: that orb is built from a third-party particle pack, and this one is our own code.

## The HumGen → VRM pipeline

New parametric avatars are generated headlessly in Blender (`pipeline/`) and exported as
**native VRM 1.0** — the approach that produces a coherent head (earlier RPM re-skin /
retarget attempts floated the teeth/eyes).

```mermaid
flowchart LR
  hg["HumGen3D human<br/>+ outfit + hair"] --> face["load_facial_rig →<br/>prepare_for_arkit (ARKit-52)"]
  face --> vis["derive 15 Oculus visemes"]
  vis --> hum["map Rigify → VRM humanoid bones"]
  hum --> parts["bone-parent eye/teeth meshes → head<br/>(fixes floating teeth)"]
  parts --> mat["rebuild skin/eye materials from raw color maps<br/>(fixes blotches + white eyes)"]
  mat --> rest["canonicalize humanoid rest pose<br/>(legs straight — VRMA clips don't fold them)"]
  rest --> exp["bind VRM expressions:<br/>5 visemes + presets + ARKit-52 custom"]
  exp --> vrm["export .vrm (io_scene_vrm)"]
  vrm --> bind["optimize, then bring the mesh<br/>into the skeleton's pose"]
  bind --> looks["repair hair, lashes, mouth shapes,<br/>neckline and materials"]
```

Entry: `pipeline/generate_vrm.py` + `lib/vrm_export.py`. The export moves the skeleton into a T-pose and
leaves the mesh in HumGen's A-pose, so raised arms would stretch. `scripts/rebind-aria-vrm.mjs` brings the
two together before the file ships ([commands](../pipeline/README.md#native-vrm-10-path-generate_vrmpy--the-recommended-avatar-export)).
The export also loses much of her looks: [`scripts/repair-aria-vrm.mjs`](../scripts/repair-aria-vrm.mjs) says what, and puts
it right.
After that the `.vrm` drops into the catalog like any VRM and is validated visually via the capture harness.

[`vrmBind.node.test.ts`](../packages/core/src/components/scene/avatar/vrmBind.node.test.ts) measures in every VRM of the
app whether the hands of the mesh are at the hands of the skeleton.
[`gestures.node.test.ts`](../packages/engine/src/motion/gestures.node.test.ts) plays every gesture on Aria, and fails
when an elbow or a wrist bends further than a body can.

## Avatar switching

`AvatarModel` loads `AvatarState.selectedModel` (not a hardcoded default) and is **keyed**
by it, so switching remounts with fresh morph targets, skeleton family, and startup greet. The
[render matrix](../tests/render-matrix.spec.ts) loads every avatar of the catalog in turn, and the
[visual tests](visual-tests/) have films of some of them.
