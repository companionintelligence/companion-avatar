// Source inventory for assets/avatars, assets/animations,
// assets/environments and assets/voices, with its author, source and licence. scripts/pack-assets.mjs
// excludes retiredModels.json fixtures and clips in scripts/unplayed-clips.mjs.
//
// scripts/third-party-notices.mjs renders this list into THIRD-PARTY-NOTICES.txt, and
// scripts/third-party-notices.test.mjs fails when a file under those folders is not listed here
// exactly once, or when an entry names a file that does not exist. Add the credit with the file.
//
// Facts below were read from the files' own glTF/VRM metadata on 2026-11-14, from
// docs/DIORAMA.md (the machines' source names) and from the public pages each entry names. Where the
// repository does not record an author or a licence, the entry says so.

import { readFileSync, readdirSync } from 'node:fs'
import { rocketboxLibrary } from './rocketbox-library.mjs'

/** The owner's decision that lets the apps ship these files. */
export const ASSET_DECISION =
  'On 2026-11-14 the owner, LifeScope Inc. (DBA Companion Intelligence), stated that it has ' +
  'permission to redistribute the avatars, animations and props listed below. Unused clips and ' +
  'retired avatar models stay in the repository. The props appear as the machines in the machine room. ' +
  'An entry says so where the files were changed. The terms each file came with are ' +
  'recorded here as credit; they are not the terms under which you may reuse a file. Do not ' +
  'extract or reuse these files outside the app without your own permission from their authors.'

/** The folders under assets/ that the apps bundle. */
export const ASSET_FOLDERS = ['avatars', 'animations', 'environments', 'voices']

const tables = new URL('../../packages/core/src/services/tts/recorded/', import.meta.url)
/** What the hosts are recorded saying, from the tables the app plays it by. */
const HOST_LINES = readdirSync(tables)
  .flatMap((file) => JSON.parse(readFileSync(new URL(file, tables), 'utf8')))
  .map(({ url }) => url.slice('/assets/'.length))
  .filter((file) => file.startsWith('voices/'))

// Keep the four converted heads, their expression displacements and their gallery pictures
// together under the source credit. They are distinct from the procedural orb designs.
const gaussianHeads = ['jack', 'jane', 'john', 'sasha']
const headPictures = gaussianHeads.map((id) => `orb-${id}.webp`)

/** The remaining pictures, made by scripts/avatars/portraits.mjs from the catalogue. */
const portraits = new URL('../../assets/avatars/portraits-02/', import.meta.url)
const PORTRAITS = readdirSync(portraits)
  .filter((file) => file.endsWith('.webp') && !headPictures.includes(file))
  .map((file) => `avatars/portraits-02/${file}`)

/**
 * The machines in the machine room, by title, author and page. The repository had recorded only each model's source name
 * (docs/DIORAMA.md); the rest comes from matching those names against Sketchfab's public model pages on 2026-11-14.
 */
const MACHINES = [
  ['IBM RAMAC 305 - FIRST HARD DRIVE - 1956', 'museudocomputador', 'https://sketchfab.com/3d-models/ibm-ramac-305-first-hard-drive-1956-03f81005695944cca90ab1aecc11975a'],
  ['IBM 1401 Central Processing Unit', 'maxdragon (maxdragonn)', 'https://sketchfab.com/3d-models/ibm-1401-central-processing-unit-62a34be60e0548bf938b52989f86136d'],
  ['IBM 2401', 'maxdragon (maxdragonn)', 'https://sketchfab.com/3d-models/ibm-2401-61f8ce78c76b46dfade5ccc7ad020a1b'],
  ['IBM 3350 "Madrid"', 'maxdragon (maxdragonn)', 'https://sketchfab.com/3d-models/ibm-3350-madrid-6d1b6c37642a44388c06992e0923f990'],
  ['Xerox Alto - Son of Douglas Engelbart - 1973', 'museudocomputador', 'https://sketchfab.com/3d-models/xerox-alto-son-of-douglas-engelbart-1973-fc49263ee9b94ea98caa11c65e663a90'],
  ['Plugboard - "Ancient" Coding', 'museudocomputador', 'https://sketchfab.com/3d-models/plugboard-ancient-coding-b483e91712804a7bb387969c6d054870'],
  [
    'CP-500 - Prologica - TRS 80 Model III Clone',
    'probably museudocomputador; not certain',
    'https://sketchfab.com/3d-models/cp-500-prologica-trs-80-model-iii-clone-63ac1d69330b4d0a9629b62b30a14c9b (a later upload of the same name by another account is under ' +
      'Sketchfab\'s Standard licence: https://sketchfab.com/3d-models/cp-500-prologica-trs-80-model-iii-clone-7822662afaa44bbfb9efc05cc3b62154)'
  ]
]

const MIXAMO_CLIPS = [
  'Agreeing', 'Arm-Gesture', 'basic-idle', 'bow', 'Clapping', 'Cocky-Head-Turn', 'Crazy-Gesture',
  'dance-action', 'dance', 'Hands-Forward-Gesture', 'Happy-Hand-Gesture', 'Head-Gesture',
  'idle-stable', 'idle', 'Looking-1', 'Looking-Behind', 'Looking', 'Pointing-Forward', 'Praying',
  'Reacting', 'Salute', 'Shaking-It-Off', 'Shoulder-Rubbing', 'Spin-In-Place', 'spin',
  'standing-idle-watch', 'Surprised', 'Talking-1', 'Talking-2', 'Talking', 'Telling-A-Secret',
  'think', 'Thinking', 'throw', 'unarmed-idle', 'walking', 'warrior-idle', 'Waving', 'Whatever-Gesture'
]

const VRM0_AUTHOR_ONLY =
  'VRM 0.x licence "Redistribution_Prohibited"; allowed user: author only; commercial use: disallowed'
const VRM1_AUTHOR_ONLY =
  'VRM Public License 1.0 (https://vrm.dev/licenses/1.0/): avatar use by the author only; ' +
  'personal non-profit use; credit required; redistribution not allowed; modification prohibited'

const SYNTHETIC =
  'Synthetic speech from the model Kokoro-82M, which is under the Apache License 2.0. ' +
  'No model weights or voice embeddings are bundled with these recordings.'

export const ASSET_GROUPS = [
  {
    title: 'Ready Player Me avatars',
    author: 'Ready Player Me',
    source: 'Made with the Ready Player Me Avatar Creator (https://readyplayer.me) for Companion Intelligence',
    license: 'CC BY-NC 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-nc/4.0/',
    credit:
      'Avatars made with Ready Player Me. Copyright Ready Player Me. Licensed under the Creative ' +
      'Commons Attribution-NonCommercial 4.0 International licence (CC BY-NC 4.0), ' +
      'https://creativecommons.org/licenses/by-nc/4.0/. Provided as is, without warranties.',
    changes:
      'Changed by Companion Intelligence with scripts/rpm-materials.mjs and then scripts/rpm-hd.mjs, from the files that this repository had at commit 016aea5 under the same names without ' +
      '".hd". Those are as the Avatar Creator exported them, except rpm-mixamo-t-posed.glb: it had been re-exported with Blender (Khronos glTF Blender I/O ' +
      '4.1.63), with a Mixamo animation track added, which the rebuilt file does not have. The first redrew the pictures: a red tongue, single teeth, hair with strands, skin with pores, sharper eyes, clear lenses, woven cloth without metal, and less mirror-like surfaces everywhere. The tops of Ash and Cara use the picture of the same top from 25-1-3_CI_model_female_glasses_short_hair, those of Greg and Brit the one from Courtney, and the boots of Brad the one from there too, because those have more colours. rpm-mixamo-t-posed is split into the parts it is made of. ' +
      'The mesh of each file has more points, curved to follow its normals. ' +
      'Each arm has four more joints, two along the upper arm and two along the forearm, which spread its twist. ' +
      'Brit, LiamCES and LiamCES2 have the 72 face shapes of Ash in place of their own two. ' +
      'With scripts/companion-clothes.mjs, a word that the sleeve cut off is gone from the jackets of Brit, Courtney, Greg and Shanee, the name on the sleeve of Brad is the right way round, ' +
      'and the shirt of rpm-mixamo-t-posed is petrol, with the logo of Companion Intelligence in place of two blank ovals.',
    notes: [
      'All but rpm-mixamo-t-posed.hd.glb carry asset.copyright "Ready Player Me" in their glTF header.',
      'Ready Player Me published Avatar Creator output under CC BY-NC 4.0. readyplayer.me no longer resolves.'
    ],
    files: [
      'avatars/25-1-3_CI_model_female_Ash.hd.glb',
      'avatars/25-1-3_CI_model_female_Brit.hd.glb',
      'avatars/25-1-3_CI_model_female_Cara.hd.glb',
      'avatars/25-1-3_CI_model_female_Courtney.hd.glb',
      'avatars/25-1-3_CI_model_female_Shanee.hd.glb',
      'avatars/25-1-3_CI_model_female_glasses_short_hair.hd.glb',
      'avatars/25-1-3_CI_model_male_Brad.hd.glb',
      'avatars/25-1-3_CI_model_male_Greg.hd.glb',
      'avatars/LiamCES.hd.glb',
      'avatars/LiamCES2.hd.glb',
      'avatars/unbranded-woman-short-hair.hd.glb',
      'avatars/rpm-mixamo-t-posed.hd.glb'
    ]
  },
  {
    title: 'VRM avatars (VRoid Studio and other VRM authors)',
    source: 'The VRM metadata embedded in each file. Where present, the author’s licence link is listed with the file.',
    license: 'The terms embedded in each file, listed per file',
    notes: [
      'Author, title and terms are as the files\' own VRM metadata states them. "Not stated" means the metadata names no author.'
    ],
    items: [
      { file: 'avatars/vrm/casualman.vrm', title: 'casual man', author: 'moop', terms: VRM0_AUTHOR_ONLY },
      { file: 'avatars/vrm/sportboy.vrm', title: 'ubiq sport boy', author: 'moop', terms: VRM0_AUTHOR_ONLY },
      { file: 'avatars/vrm/sportwoman.vrm', title: 'sport woman', author: 'moop', terms: VRM0_AUTHOR_ONLY },
      { file: 'avatars/vrm/casualperson.vrm', title: 'casual person', author: 'moop', terms: VRM1_AUTHOR_ONLY, tool: 'VRoid Studio 1.22.0' },
      { file: 'avatars/vrm/workboy.vrm', title: 'Work Boy', author: 'moop', terms: VRM1_AUTHOR_ONLY, tool: 'VRoid Studio 1.22.0' },
      { file: 'avatars/vrm/erik.vrm', title: 'not stated', author: 'not stated', terms: VRM0_AUTHOR_ONLY },
      { file: 'avatars/vrm/maya.vrm', title: 'not stated', author: 'not stated', terms: VRM0_AUTHOR_ONLY },
      { file: 'avatars/vrm/scout.vrm', title: 'not stated', author: 'not stated', terms: VRM0_AUTHOR_ONLY },
      {
        file: 'avatars/vrm/kenji.vrm',
        title: 'not stated',
        author: 'not stated',
        terms:
          'VRoid Hub licence: credit necessary; redistribution disallowed; modification allowed; ' +
          'personal and corporate commercial use disallowed (https://hub.vroid.com/license?allowed_to_use_user=everyone&characterization_allowed_user=everyone&corporate_commercial_use=disallow&credit=necessary&modification=allow&personal_commercial_use=disallow&redistribution=disallow&sexual_expression=disallow&version=1&violent_expression=disallow)'
      },
      {
        file: 'avatars/vrm/yuki.vrm',
        title: 'not stated',
        author: 'not stated',
        terms:
          'VRoid Hub licence: credit necessary; redistribution allowed; modification allowed; ' +
          'personal and corporate commercial use disallowed (https://hub.vroid.com/license?allowed_to_use_user=everyone&characterization_allowed_user=everyone&corporate_commercial_use=disallow&credit=necessary&modification=allow&personal_commercial_use=disallow&redistribution=allow&sexual_expression=allow&version=1&violent_expression=allow)'
      }
    ]
  },
  {
    title: 'HumGen avatar',
    author: 'Companion Intelligence (the authors named in the file\'s VRM metadata)',
    source: 'Generated with Human Generator 3D (HumGen3D, https://www.humgen3d.com) and exported with the VRM Add-on for Blender 4.3.1',
    license: 'Human Generator Asset License (the tier is not recorded in the repository)',
    credit: 'Made with Human Generator 3D.',
    changes:
      'Changed by Companion Intelligence, its author, with scripts/repair-aria-vrm.mjs: redrawn hair, brows, lashes, eyes and shoes, less shine on the skin, ' +
      'a dress with an inside, teeth and tongue that follow the jaw, and all 52 ARKit face shapes and 15 speech sounds.',
    notes: [
      'Embedded VRM 1.0 terms: avatar use by the author only; personal non-profit use; credit required; redistribution not allowed; modification prohibited (https://vrm.dev/licenses/1.0/).'
    ],
    files: ['avatars/humgen-aria-03.vrm']
  },
  {
    title: 'Microsoft Rocketbox avatars, rebuilt (MIT)',
    author: 'Microsoft (the Rocketbox library); converted to glTF by ch-bas (rocketbox-threejs, MIT); rebuilt by Companion Intelligence',
    source:
      'Microsoft Rocketbox library, github.com/microsoft/Microsoft-Rocketbox, at commit 0943055db6ec570bcef9f2c8b41c9e5467c808f9 (archived), as converted in ' +
      'github.com/ch-bas/rocketbox-threejs release v0.1.3 (tag commit 2ab4d4908ca0ec177dc9ff1c1b867de57c997c6f). Each file is made from two of that release: ' +
      'the one at the "high" level, from rocketbox-threejs-high.zip, sha256 707812936135e0b70036a58667c3fcd8da65e4ea9da24c7485f96f7537b7adea, and ' +
      'the one at the "mid" level, from rocketbox-threejs-mid.zip, sha256 6b212909b4dc295462f95c3d6dd925f50e13116224373fec84e5a43d35b8ada7.',
    license: 'MIT',
    licenseText: 'MIT',
    holder: 'Copyright (c) 2020 Microsoft',
    credit:
      'Rocketbox avatars: the Microsoft Rocketbox library, copyright (c) 2020 Microsoft, MIT licence. Converted to glTF by ch-bas/rocketbox-threejs. ' +
      'Not affiliated with or endorsed by Microsoft.',
    changes:
      'Converted by ch-bas/rocketbox-threejs (Blender for the FBX to glTF step, then glTF-Transform with meshopt-compressed geometry and WebP textures), ' +
      'then changed by scripts/rocketbox-hd.mjs. The head and the body have more triangles at the joints and where one saw corners, curved to follow the normals of the release, and meet ' +
      'at the neckline without a gap. The colour, normal and hair textures are those of the "high" level (2048 px, but 1024 px for the hair of Female 02) and ' +
      'the roughness maps those of the "mid" level (1024 px), all unchanged but for the clothes: scripts/companion-clothes.mjs paints each avatar\'s clothes in ' +
      'Companion Intelligence\'s colours, puts its round mark on those of Female 02, Male 01 and Male 05, and its logo on the shirt of Male 09 in place of a printed face. ' +
      'A mask takes the reflection off the inside of the mouth. ' +
      'The skeleton, the skin weights and the 67 face shapes are those of the release.',
    notes: [
      'Each file carries asset.copyright "Copyright (c) 2020 Microsoft. Microsoft Rocketbox, MIT License" in its glTF header.',
      'Permission to reuse these files comes from their MIT licence, not from the ASSET_DECISION above, which does not apply to them.',
      'The original authors ask researchers who use the avatars to consider citing Gonzalez-Franco M, et al. (2020), The Rocketbox Library and the Utility of Freely Available Rigged Avatars, Frontiers in Virtual Reality 1:561558, doi:10.3389/frvir.2020.561558.',
      'The conversion pipeline and the loader of rocketbox-threejs are MIT licensed (copyright 2026 bassem chagra). This app ships none of their code.'
    ],
    items: [
      {
        file: 'avatars/rocketbox/Female_Adult_01.hd.glb',
        title: 'Rocketbox Female 01 (Female_Adult_01)',
        author: 'Microsoft (Rocketbox)',
        license: 'MIT',
        source:
          'release v0.1.3, Female_Adult_01.high.glb, 3,500,948 bytes, sha256 980983ffa590566883a3281593a819ab31e053dfa87161b537d28a07ddefaa8c, and ' +
          'Female_Adult_01.mid.glb, 1,284,072 bytes, sha256 7babb8654de360c819570a4e0ebf81484e23e81b00811f5ecd22917986fa83e7. ' +
          'Rebuilt file: 3,682,140 bytes, sha256 535c17ee42117295ac2d3fbd54d62b2dc3c1c85a3d54ad540b294d119ec6ee39'
      },
      {
        file: 'avatars/rocketbox/Female_Adult_02.hd.glb',
        title: 'Rocketbox Female 02 (Female_Adult_02)',
        author: 'Microsoft (Rocketbox)',
        license: 'MIT',
        source:
          'release v0.1.3, Female_Adult_02.high.glb, 3,528,236 bytes, sha256 f2f6bd85c7a8d676cbe847aa73be4137ba00a7218436751a816740955c74ac8f, and ' +
          'Female_Adult_02.mid.glb, 1,229,428 bytes, sha256 52c777f370ffa82fff0ab5ddebdfd23fd14a57076386a9d273af8304431621d6. ' +
          'Rebuilt file: 3,821,224 bytes, sha256 f1ff456c2fd99540048bfe40081a07f5f6b66110f91ed23a61f1927c091d60dc'
      },
      {
        file: 'avatars/rocketbox/Female_Adult_04.hd.glb',
        title: 'Rocketbox Female 04 (Female_Adult_04)',
        author: 'Microsoft (Rocketbox)',
        license: 'MIT',
        source:
          'release v0.1.3, Female_Adult_04.high.glb, 2,991,188 bytes, sha256 3dee402c57da1e27747cb76f54065c9e86ad759376a98d48b645ff7a177ffd26, and ' +
          'Female_Adult_04.mid.glb, 1,319,032 bytes, sha256 09bab770b3138479cc70554a63b25cc2c4813cc2b589e9eb1008098c0052ef2d. ' +
          'Rebuilt file: 3,258,092 bytes, sha256 52c0d7ffb31ea86e6be6c7f76faf79d7ce93f162a9a1223b16b6fc2923565ad1'
      },
      {
        file: 'avatars/rocketbox/Female_Adult_07.hd.glb',
        title: 'Rocketbox Female 07 (Female_Adult_07)',
        author: 'Microsoft (Rocketbox)',
        license: 'MIT',
        source:
          'release v0.1.3, Female_Adult_07.high.glb, 3,980,368 bytes, sha256 7caf843742a7262b730d9c64cc1a898d3e924eab310ef7b9015d54ae0e307c1b, and ' +
          'Female_Adult_07.mid.glb, 1,341,984 bytes, sha256 4554979fe7d925fbf98639dc2bec988846918c300c9c3434b5b42ffd975ab8d1. ' +
          'Rebuilt file: 4,135,404 bytes, sha256 e4fbbaa0b67265e91ba3a56ac50662df270ce5adfa784ba4f26b492c98f43c51'
      },
      {
        file: 'avatars/rocketbox/Female_Adult_09.hd.glb',
        title: 'Rocketbox Female 09 (Female_Adult_09)',
        author: 'Microsoft (Rocketbox)',
        license: 'MIT',
        source:
          'release v0.1.3, Female_Adult_09.high.glb, 3,902,896 bytes, sha256 b082c3f165747d686d82a368f0be693b2e9c567c977714bd72214848a71441e7, and ' +
          'Female_Adult_09.mid.glb, 1,288,636 bytes, sha256 4f134160c319b3f5c620f743236c1fcf7a6fe58f02a23a19aa591eeff3144d7c. ' +
          'Rebuilt file: 4,250,268 bytes, sha256 038ea1039ea21c61d30258b34f4d77fd4cec0761729a1eda1efc7e7becbb0d1c'
      },
      {
        file: 'avatars/rocketbox/Female_Adult_13.hd.glb',
        title: 'Rocketbox Female 13 (Female_Adult_13)',
        author: 'Microsoft (Rocketbox)',
        license: 'MIT',
        source:
          'release v0.1.3, Female_Adult_13.high.glb, 3,298,480 bytes, sha256 d9ea8c4bd4e820cf1d21e9ecc9ddeef4143c8c56f0cda50a76be1964a450db70, and ' +
          'Female_Adult_13.mid.glb, 1,316,744 bytes, sha256 cf5167689114bf5422266311d2f54eab03db9570f8e2ed2d969df8d487794a5c. ' +
          'Rebuilt file: 3,559,372 bytes, sha256 eab212743d0a0cec2aa1656b722bd79bf38829a0881e50cd5cfddf7064f4277b'
      },
      {
        file: 'avatars/rocketbox/Male_Adult_01.hd.glb',
        title: 'Rocketbox Male 01 (Male_Adult_01)',
        author: 'Microsoft (Rocketbox)',
        license: 'MIT',
        source:
          'release v0.1.3, Male_Adult_01.high.glb, 3,175,364 bytes, sha256 a3deef3473004fa7f2d2e34d5849b3d94b33171c384afc8ac2b622e02fbdafe7, and ' +
          'Male_Adult_01.mid.glb, 1,169,500 bytes, sha256 3573078d5b3dbb76eb9f3ea17f702324b0df018bacf182680bde04884ea1c183. ' +
          'Rebuilt file: 3,404,940 bytes, sha256 c2ccaf8a2b0847336a7441f11b01e366fbc47981592bb29cead1499db4bfb890'
      },
      {
        file: 'avatars/rocketbox/Male_Adult_05.hd.glb',
        title: 'Rocketbox Male 05 (Male_Adult_05)',
        author: 'Microsoft (Rocketbox)',
        license: 'MIT',
        source:
          'release v0.1.3, Male_Adult_05.high.glb, 4,664,004 bytes, sha256 6aaa72d1ec414149d9eb331bd2eb1b4c64ef9556a741878fc61fa47841945dc9, and ' +
          'Male_Adult_05.mid.glb, 1,383,044 bytes, sha256 eff0654ea5cd7bdc45eb3fa0ebbae12c15b55660e6e4d6c66bd71b826505ea22. ' +
          'Rebuilt file: 4,587,092 bytes, sha256 5368fae73f6ad5fdd4cedc609f83adeea2d8163bb881cbfada061e3a880194db'
      },
      {
        file: 'avatars/rocketbox/Male_Adult_04.hd.glb',
        title: 'Rocketbox Male 04 (Male_Adult_04)',
        author: 'Microsoft (Rocketbox)',
        license: 'MIT',
        source:
          'release v0.1.3, Male_Adult_04.high.glb, 4,019,920 bytes, sha256 b074796c0c8c14e25f38fc85c0b66c21a7c5a8e11736c960e0c20501553afeb2, and ' +
          'Male_Adult_04.mid.glb, 1,310,556 bytes, sha256 c72120a146114550aa5fe6fe601465c94e1da01cb23eb2c212ffedd46f59773f. ' +
          'Rebuilt file: 4,063,032 bytes, sha256 b28fc11836b2103a3c427faf1d657685a2d9136bdd0353ba3a379404fcd56e81'
      },
      {
        file: 'avatars/rocketbox/Male_Adult_07.hd.glb',
        title: 'Rocketbox Male 07 (Male_Adult_07)',
        author: 'Microsoft (Rocketbox)',
        license: 'MIT',
        source:
          'release v0.1.3, Male_Adult_07.high.glb, 4,074,836 bytes, sha256 82dd4fdb39ac205aac4fa2bdcdcf027fa5d95ad8abb570a2145ff9e38c0d6bac, and ' +
          'Male_Adult_07.mid.glb, 1,118,276 bytes, sha256 fea541d04fd4d62a656fc49ba9b88aa8f254dbbffc85af888fa9a7b932246ca3. ' +
          'Rebuilt file: 4,052,876 bytes, sha256 dea6fe3a4156f51fad4ea143e6f4267943592bcff0734dc021ff182c89806079'
      },
      {
        file: 'avatars/rocketbox/Male_Adult_09.hd.glb',
        title: 'Rocketbox Male 09 (Male_Adult_09)',
        author: 'Microsoft (Rocketbox)',
        license: 'MIT',
        source:
          'release v0.1.3, Male_Adult_09.high.glb, 3,348,720 bytes, sha256 16a536976dfcbc1cc431ad5c017480020b1660aabdbba5da79b0818ad48a62fd, and ' +
          'Male_Adult_09.mid.glb, 1,112,096 bytes, sha256 771fc45c454df61dcc72efd3da75f3a08fee8b44f06048849aae23557567ec19. ' +
          'Rebuilt file: 3,256,720 bytes, sha256 90cdc77ac357c332f27f9451b871c3ae66b5f8890f1e0488d3f344d960701316'
      },
      {
        file: 'avatars/rocketbox/Male_Adult_13.hd.glb',
        title: 'Rocketbox Male 13 (Male_Adult_13)',
        author: 'Microsoft (Rocketbox)',
        license: 'MIT',
        source:
          'release v0.1.3, Male_Adult_13.high.glb, 2,817,928 bytes, sha256 bfa74787acaafad587212089c1c60c21611d8412c55bfbbe911e1ff335ae38b0, and ' +
          'Male_Adult_13.mid.glb, 950,120 bytes, sha256 a6cb818a17e852538f4430b3ea98bd2cb5cc860174078846bfeb8cc722add3cb. ' +
          'Rebuilt file: 3,004,232 bytes, sha256 0b220abe87bdbed09f1e76a6935e7422a2e84b7a8d59d14a9c857163bffead00'
      }
    ]
  },
  rocketboxLibrary,
  {
    title: 'Microsoft Rocketbox avatars in other clothes (MIT)',
    author: 'Microsoft (the Rocketbox library); converted to glTF by ch-bas (rocketbox-threejs, MIT); clothes recoloured by Companion Intelligence',
    source: 'The avatars above of the same names, recoloured by scripts/avatars/outfits.mjs.',
    license: 'MIT',
    licenseText: 'MIT',
    holder: 'Copyright (c) 2020 Microsoft',
    credit:
      'Rocketbox avatars: the Microsoft Rocketbox library, copyright (c) 2020 Microsoft, MIT licence. Converted to glTF by ch-bas/rocketbox-threejs. ' +
      'Not affiliated with or endorsed by Microsoft.',
    changes:
      'The colour of one garment in the picture of the clothes, and nothing else. Each file holds that picture and ' +
      'takes its shape, skeleton and other pictures from the avatar it was made from.',
    files: [
      'avatars/rocketbox/Female_Adult_01.rust-01.glb',
      'avatars/rocketbox/Female_Adult_09.plum-02.glb',
      'avatars/rocketbox/Male_Adult_07.navy-02.glb',
      'avatars/rocketbox/Male_Adult_13.blue-01.glb'
    ]
  },
  {
    title: 'Companion avatars',
    author: 'Companion Intelligence',
    source:
      'CI_Companion.glb from Companion Unity, https://github.com/companionintelligence/companion-unity, where ' +
      'Tools~/avatar/build_ci_companion.py generates all of it in Blender (sha256 ' +
      'd674d0d826fec5fde4984a577ae53ca721943b26a62e9b08684d08d4623f2f65). First-party.',
    license: 'PolyForm Noncommercial License 1.0.0, as the rest of the app',
    changes: 'Made larger and given eyes that turn, in four sets of colours, by scripts/avatars/companion.mjs.',
    files: [
      'avatars/ci-companion-teal-01.glb',
      'avatars/ci-companion-coral-01.glb',
      'avatars/ci-companion-violet-01.glb',
      'avatars/ci-companion-amber-01.glb'
    ]
  },
  {
    title: 'Gaussian heads and portraits (Jack, Jane, John and Sasha)',
    author: 'Navod Peiris (gsplat-talkinghead), converted and rendered by Companion Intelligence',
    source: 'https://github.com/NavodPeiris/gsplat-talkinghead/tree/5da2574ef3fc9820c3d74cc89e00a0c3c771091a/gsplat-talkinghead/assets',
    license: 'MIT licence for upstream software. The owner separately confirmed redistribution rights for these four presets and their portraits.',
    licenseUrl: 'https://github.com/NavodPeiris/gsplat-talkinghead/blob/5da2574ef3fc9820c3d74cc89e00a0c3c771091a/LICENSE',
    licenseText: 'MIT',
    holder: 'Copyright (c) 2026 Navod Peiris',
    changes: 'scripts/gsplat/convert.py exports Gaussian splats and 12 fields for speech, blinking, smiling and eye movements. Gallery portraits were rendered from the converted heads.',
    notes: ['No source archives or LAM model weights are bundled.'],
    files: [
      ...gaussianHeads.flatMap((id) => [`avatars/drawn/gaussian-01/${id}.splat`, `avatars/drawn/gaussian-02/${id}.face`]),
      ...headPictures.map((file) => `avatars/portraits-02/${file}`)
    ]
  },
  {
    title: 'Pictures of the avatars',
    author: 'Companion Intelligence, of the avatars credited above',
    source: 'Photographed in the app by scripts/avatars/portraits.mjs.',
    license: 'The terms of the avatar that each picture shows; for the orbs, PolyForm Noncommercial License 1.0.0, as the rest of the app',
    files: PORTRAITS
  },
  {
    title: 'Hologram avatar (MIT)',
    author: 'Microsoft (the Rocketbox library); made into points of light by Companion Intelligence',
    source: 'Made with scripts/hologram-points.mjs from avatars/rocketbox/Female_Adult_07.hd.glb, which is listed above with its own sources',
    license: 'MIT',
    licenseText: 'MIT',
    holder: 'Copyright (c) 2020 Microsoft',
    changes: 'Only the head, the neck and the shoulders are left, as 14,500 points, 420 strands of hair and a thin shell, with six face shapes. The file holds no texture.',
    files: ['avatars/drawn/hologram-01.bin']
  },
  {
    title: 'Mixamo animation clips',
    author: 'Adobe (Mixamo)',
    source: 'Adobe Mixamo, https://www.mixamo.com. Each file holds the track "Armature|mixamo.com|Layer0" and was exported with Blender (Khronos glTF Blender I/O)',
    license: 'Adobe Mixamo terms, part of the Adobe General Terms of Use (https://www.adobe.com/legal/terms.html; FAQ: https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html)',
    changes: 'throw.glb was exported with a body. It is taken out, as in the others; the movement is as it was.',
    notes: ['Which Mixamo animation each clip came from is not recorded; the file names are Companion Intelligence\'s.'],
    files: MIXAMO_CLIPS.map((name) => `animations/${name}.glb`)
  },
  {
    title: 'Ready Player Me Animation Library clips',
    author: 'Copyright (c) 2023 Ready Player Me OÜ',
    source: 'Ready Player Me Animation Library, https://github.com/readyplayerme/animation-library (feminine set, converted with FBX2glTF 0.9.7)',
    license: 'Ready Player Me Animation Library License, https://github.com/readyplayerme/animation-library/blob/master/LICENSE.md',
    files: [
      'animations/rpm/feminine/F_Dances_001.glb',
      'animations/rpm/feminine/F_Dances_005.glb',
      'animations/rpm/feminine/F_Dances_006.glb',
      'animations/rpm/feminine/F_Standing_Idle_001.glb',
      'animations/rpm/feminine/F_Standing_Idle_Variations_002.glb',
      'animations/rpm/feminine/F_Talking_Variations_001.glb',
      'animations/rpm/feminine/F_Talking_Variations_002.glb'
    ]
  },
  {
    title: 'Microsoft Rocketbox animation clips (MIT)',
    author: 'Microsoft (the Rocketbox library); converted by ch-bas (rocketbox-threejs, MIT)',
    source:
      'The Rocketbox clips converted in github.com/ch-bas/rocketbox-threejs release v0.1.3 (rocketbox-threejs-animations.zip, ' +
      'sha256 5d55aadd98c6e9eec288f8513334283c7e5680623bb18357aaa2f377cafebf0f), made on the Rocketbox female and male skeletons ' +
      '(Female_Adult_01 and Male_Adult_01), from the Microsoft Rocketbox library at commit 0943055db6ec570bcef9f2c8b41c9e5467c808f9.',
    license: 'MIT',
    licenseText: 'MIT',
    holder: 'Copyright (c) 2020 Microsoft',
    credit:
      'Rocketbox animations: the Microsoft Rocketbox library, copyright (c) 2020 Microsoft, MIT licence. Converted by ch-bas/rocketbox-threejs. ' +
      'Not affiliated with or endorsed by Microsoft.',
    changes:
      'Unchanged files. Each file holds 25 clips. The app plays part of them, and makes some over for the skeletons of other avatars ' +
      'as it runs. Their face tracks are left out.',
    items: [
      {
        file: 'animations/rocketbox/rocketbox-anims-female.glb',
        title: 'Rocketbox female clip set (Female_Adult_01 skeleton)',
        author: 'Microsoft (Rocketbox)',
        license: 'MIT',
        source: 'release v0.1.3, rocketbox-anims-female.glb, 1,379,516 bytes, sha256 27a7c5b08461ce8c714f4377c0464efb49f9240f8cb609933fc07d65c110f389'
      },
      {
        file: 'animations/rocketbox/rocketbox-anims-male.glb',
        title: 'Rocketbox male clip set (Male_Adult_01 skeleton)',
        author: 'Microsoft (Rocketbox)',
        license: 'MIT',
        source: 'release v0.1.3, rocketbox-anims-male.glb, 1,532,664 bytes, sha256 10d4eafc626f2791940b88f623143c50ee03769095601f5177f6b361b3574583'
      }
    ]
  },
  {
    title: 'VRM animation clips (VRMA)',
    author: 'Not recorded in the repository; they appear to be by VRoid Project (pixiv Inc.)',
    source:
      'Not recorded. The seven motions match VRoid Project\'s "VRMアニメーション7種セット (.vrma)" ' +
      '(VRM animation set of 7), https://booth.pm/ja/items/5512385. The files are THREE.GLTFExporter ' +
      're-exports, so they cannot be matched to that pack byte for byte',
    license: 'The terms of that pack, as published on its BOOTH page',
    files: [
      'animations/vrm/dance_move.vrma',
      'animations/vrm/finger_gun.vrma',
      'animations/vrm/pose.vrma',
      'animations/vrm/spin_dance.vrma',
      'animations/vrm/squat.vrma',
      'animations/vrm/surprise_greet.vrma',
      'animations/vrm/victory_sign.vrma'
    ]
  },
  {
    title: 'ChatVRM idle animation',
    author: 'Copyright (c) 2023 pixiv Inc.',
    source: 'pixiv/ChatVRM, public/idle_loop.vrma, https://github.com/pixiv/ChatVRM (both files are byte-identical copies of it)',
    license: 'MIT',
    licenseText: 'MIT',
    holder: 'Copyright (c) 2023 pixiv Inc.',
    files: ['animations/vrm/idle_loop.vrma', 'animations/vrm/idle_loop copy.vrma']
  },
  {
    title: 'NeutralIdle clip (three.js JSON)',
    author: 'Unknown: not recorded in the repository',
    source: 'Unknown: not recorded in the repository',
    license: 'Unknown: not recorded in the repository',
    files: ['animations/neutral.json']
  },
  {
    title: 'Development helper files',
    author: 'Companion Intelligence',
    source: 'This repository (first-party, not used by the app at run time)',
    license: 'PolyForm Noncommercial License 1.0.0, as the rest of the app',
    files: ['animations/rename.sh', 'animations/test.js']
  },
  {
    title: 'Machine room (1970s mainframe hall)',
    author: 'Companion Intelligence (the room, its furniture, tape reels and light); museudocomputador and maxdragon (the machines in it)',
    source: 'Built and lit with scripts/machine-room.py from the Sketchfab models below, and packed with scripts/machine-room-pack.mjs',
    license: 'CC BY 4.0 for the machines, as listed below; PolyForm Noncommercial License 1.0.0 for the rest, as the app',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    changes:
      'The machines were scaled to their real size (the plugboard to about half of it) and cut down to the sides one can see, and the mesh of the RAMAC was ' +
      'simplified. The IBM 1401, 2401 and 3350 had lost their pictures and are painted ' +
      'anew; the glass of the RAMAC and of the 2401 is left out. All of them are part of one mesh with one picture, which holds the light of the room.',
    notes: [
      ...MACHINES.map(([title, author, page]) => `Machine: ${title}, by ${author}, CC BY 4.0, ${page}`),
      'The machines depict historical, trademarked hardware; the names belong to their owners.'
    ],
    files: ['environments/machine-room-02.glb', 'environments/machine-room-02.small.glb']
  },
  {
    title: 'Night Shift room and ambience',
    author: 'Companion Intelligence',
    source: 'Generated with packages/core/retrofutura.mjs and scripts/bay07-audio.py.',
    license: 'PolyForm Noncommercial License 1.0.0, as the rest of the app',
    files: ['environments/bay07-02.glb', 'environments/bay07.wav']
  },
  {
    title: 'The kitchen, the workshop, the observatory and the record shop',
    author: 'Companion Intelligence',
    source:
      'Each room is modelled and lit by the script of its name in scripts/rooms and baked by scripts/rooms/build.py. ' +
      'Its sounds are computed by the script of its name in scripts/rooms/sounds.',
    license: 'PolyForm Noncommercial License 1.0.0, as the rest of the app',
    notes: [
      'No outside model, picture or recording went into them. The lettering is set in the font that comes with Blender.'
    ],
    files: [
      'kitchen.glb', 'kitchen/sizzle.mp3', 'kitchen/tune.mp3',
      'workshop.glb', 'workshop/chain.mp3', 'workshop/wheel.mp3',
      'observatory.glb', 'observatory/bells.mp3', 'observatory/drive.mp3', 'observatory/orrery.mp3',
      'record-shop.glb', 'record-shop/neon.mp3', 'record-shop/side-two.mp3'
    ].map((file) => 'environments/' + file)
  },
  {
    title: 'Night Shift tour recordings',
    author: 'Companion Intelligence',
    source: 'Original tour script in packages/core/src/services/llm/config/bay07.ts, rendered with https://huggingface.co/hexgrad/Kokoro-82M using bf_emma.',
    license: 'PolyForm Noncommercial License 1.0.0 for the app tour script and bundled recordings',
    notes: [SYNTHETIC],
    files: Array.from({ length: 11 }, (_, i) => 'environments/bay07/june-' + String(i).padStart(2, '0') + '.mp3')
  },
  {
    title: 'What the hosts say',
    author: 'Companion Intelligence',
    source:
      'Original scripts, gathered by packages/core/src/services/tts/linesToRecord.ts. scripts/voices/record.mjs renders ' +
      'them on the computer it runs on, with https://huggingface.co/hexgrad/Kokoro-82M, in the voices ' +
      'packages/core/src/services/characters/characters.ts names.',
    license: 'PolyForm Noncommercial License 1.0.0 for the scripts and the bundled recordings',
    notes: [SYNTHETIC],
    files: HOST_LINES
  },
  {
    title: 'Pictures of the scenes',
    author: 'Companion Intelligence, of the rooms and avatars credited above',
    source: 'Taken in the app by scripts/rooms/cards.mjs.',
    license:
      'PolyForm Noncommercial License 1.0.0, as the rest of the app, for what is our own in them. ' +
      'The avatars in them, and the machines in the machine room, keep the terms they have in this list.',
    notes: [
      'Night Shift (retrofutura), the kitchen, the workshop, the observatory, the record shop and the four computer history galleries are rooms of our own, each with a Microsoft Rocketbox avatar (MIT) in it. The studio (none) and the machine room (datacenter-1970s) have a Companion avatar of our own in them. The machines in the machine room are made from models by museudocomputador and maxdragon (CC BY 4.0), which this list names one by one.'
    ],
    files: ['retrofutura', 'kitchen', 'workshop', 'observatory', 'record-shop', 'none', 'datacenter-1970s', 'museum-1960s', 'museum-1970s', 'museum-1980s', 'museum-1990s'].map(
      (scene) => 'environments/' + scene + '/card.webp'
    )
  },
  {
    title: 'Gaussian workshop and gallery preview',
    author: 'Companion Intelligence, with four DX.GL captures from Poly Haven subjects',
    source: 'https://huggingface.co/datasets/dxgl/multiview-datasets/tree/60fe6e9ca49702cf915c869faa6c4b44b9e21eab',
    license: 'CC0 1.0 Universal for the four source assets. Original room geometry under the repository licence.',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    credit: 'Drill, measuring tape, modern armchair and potted plant from the DX.GL multiview datasets.',
    notes: [
      '158,479 learned splats use degree-zero colour. We positioned them among 92,177 authored Gaussians.',
      'The preview shows this composite. The scene is static. Navigation uses separate floor and object bounds.'
    ],
    files: ['environments/gaussian-workshop-01.splat', 'environments/gaussian-workshop/card.webp']
  },
  {
    title: 'Studio lighting (HDRI)',
    author: 'Greg Zaal (Poly Haven)',
    source:
      'Poly Haven, "Studio Small 03", https://polyhaven.com/a/studio_small_03. The file is the 1k Radiance HDR ' +
      'that pmndrs/drei-assets hosts for drei\'s studio preset: hdri/studio_small_03_1k.hdr at commit ' +
      '456060a26bbeb8fdf79326f224b6d99b8bcce736 (1,680,234 bytes, git blob 3565559df49fe13dece328c2118710f6770bc162)',
    license: 'CC0 1.0 Universal (public domain dedication)',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    credit:
      'Studio Small 03 by Greg Zaal, from Poly Haven (https://polyhaven.com). CC0 asks for no credit; it is ' +
      'given because it is due.',
    notes: [
      'Poly Haven licenses all of its assets as CC0 (https://polyhaven.com/license), and its API names Greg Zaal as the only author of this one (https://api.polyhaven.com/info/studio_small_03, read 2026-11-24).',
      'CC0 lets anyone reuse this file for any purpose. The owner\'s decision above is not what lets the apps ship it, and the request not to reuse the files outside the app does not apply to it.',
      'The studio is lit with it, and the other scenes use less of it. The apps used to fetch it from raw.githack.com every time the scene started; they now carry it.'
    ],
    files: ['environments/studio_small_03_1k.hdr']
  }
]

// Keep the authors and terms of fixture files in the repository catalogue. Generated
// app notices should refer to the models and portrait files in the app.
const retired = new Set(JSON.parse(readFileSync(
  new URL('../../packages/core/src/components/scene/avatar/retiredModels.json', import.meta.url), 'utf8'
)).fixtures)
export const APP_ASSET_GROUPS = ASSET_GROUPS.map((group) => ({
  ...group,
  ...(group.files && { files: group.files.filter((file) => !retired.has(file)) }),
  ...(group.items && { items: group.items.filter(({ file }) => !retired.has(file)) })
})).filter((group) => group.files?.length || group.items?.length)

/** Every file the catalogue lists, as a path under assets/ with forward slashes. */
export function catalogueFiles(groups = ASSET_GROUPS) {
  return groups.flatMap((group) => [...(group.files ?? []), ...(group.items ?? []).map((item) => item.file)])
}
