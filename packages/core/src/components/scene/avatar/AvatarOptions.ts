export const AvatarOptions = {
  // The HumGen pipeline avatar — exported as native VRM 1.0 (VRM humanoid + expression
  // manager keep the head/teeth/eyes coherent; ARKit-52 as custom expressions). The
  // earlier RPM re-skin/retarget GLB was broken (floating teeth); this VRM stands,
  // animates, and lip-syncs. See docs/FACIAL-ANIMATION-PLAN.md + pipeline/generate_vrm.py;
  // the export then goes through scripts/rebind-aria-vrm.mjs.
  Aria: '/assets/avatars/humgen-aria-03.vrm',
  // Ready Player Me (CC BY-NC 4.0), rebuilt by scripts/rpm-hd.mjs; credits are in NOTICE.md.
  Ash: '/assets/avatars/25-1-3_CI_model_female_Ash.hd.glb',
  Cara: '/assets/avatars/25-1-3_CI_model_female_Cara.hd.glb',
  Greg: '/assets/avatars/25-1-3_CI_model_male_Greg.hd.glb',
  Brit: '/assets/avatars/25-1-3_CI_model_female_Brit.hd.glb',
  Courtney: '/assets/avatars/25-1-3_CI_model_female_Courtney.hd.glb',
  Liam: '/assets/avatars/LiamCES2.hd.glb',
  Noor: '/assets/avatars/25-1-3_CI_model_female_glasses_short_hair.hd.glb',
  'Liam in silver': '/assets/avatars/LiamCES.hd.glb',
  Shanee: '/assets/avatars/25-1-3_CI_model_female_Shanee.hd.glb',
  Nia: '/assets/avatars/rpm-mixamo-t-posed.hd.glb',
  Brad: '/assets/avatars/25-1-3_CI_model_male_Brad.hd.glb',
  Tess: '/assets/avatars/unbranded-woman-short-hair.hd.glb',
  // Legacy VRoid / Reallusion / Mixamo VRM avatars. Mira and Scout have no face shapes to use, and the picker labels them as
  // body motion only. Erik's presets are empty, but vrmPrepare.ts binds them to the few face shapes his mesh has: basic mouth
  // motion. VRM0 files are auto-migrated to VRM1 expression names by
  // @pixiv/three-vrm (a->aa, i->ih, u->ou, e->ee, o->oh).
  Toby: '/assets/avatars/vrm/workboy.vrm', // VRM1 native
  Rowan: '/assets/avatars/vrm/casualperson.vrm', // VRM1 native
  Erik: '/assets/avatars/vrm/erik.vrm',
  Yuki: '/assets/avatars/vrm/yuki.vrm',
  Lena: '/assets/avatars/vrm/sportwoman.vrm',
  Marco: '/assets/avatars/vrm/casualman.vrm',
  Scout: '/assets/avatars/vrm/scout.vrm',
  // Not Maya, as its file is: she is one of the cast. See services/characters.
  Mira: '/assets/avatars/vrm/maya.vrm',
  Finn: '/assets/avatars/vrm/sportboy.vrm',
  Kenji: '/assets/avatars/vrm/kenji.vrm',
  // Companion Intelligence's own figure, made by scripts/avatars/companion.mjs. The last three hold only their
  // colours, and take the rest from the first one's file.
  Companion: '/assets/avatars/ci-companion-teal-01.glb',
  'Companion Coral': '/assets/avatars/ci-companion-coral-01.glb',
  'Companion Violet': '/assets/avatars/ci-companion-violet-01.glb',
  'Companion Amber': '/assets/avatars/ci-companion-amber-01.glb',
  // Microsoft Rocketbox (MIT), rebuilt by scripts/rocketbox-hd.mjs from the 2048 px files of ch-bas/rocketbox-threejs
  // v0.1.3. Their clips are ROCKETBOX_FEMALE_CLIPS and ROCKETBOX_MALE_CLIPS; credits are in NOTICE.md and under the picker.
  // Who they are is in services/characters.
  'Rocketbox Female 01': '/assets/avatars/rocketbox/Female_Adult_01.hd.glb',
  'Rocketbox Female 02': '/assets/avatars/rocketbox/Female_Adult_02.hd.glb',
  'Rocketbox Female 04': '/assets/avatars/rocketbox/Female_Adult_04.hd.glb',
  'Rocketbox Female 07': '/assets/avatars/rocketbox/Female_Adult_07.hd.glb',
  'Rocketbox Female 09': '/assets/avatars/rocketbox/Female_Adult_09.hd.glb',
  'Rocketbox Female 13': '/assets/avatars/rocketbox/Female_Adult_13.hd.glb',
  'Rocketbox Male 01': '/assets/avatars/rocketbox/Male_Adult_01.hd.glb',
  'Rocketbox Male 05': '/assets/avatars/rocketbox/Male_Adult_05.hd.glb',
  'Rocketbox Male 04': '/assets/avatars/rocketbox/Male_Adult_04.hd.glb',
  'Rocketbox Male 07': '/assets/avatars/rocketbox/Male_Adult_07.hd.glb',
  'Rocketbox Male 09': '/assets/avatars/rocketbox/Male_Adult_09.hd.glb',
  'Rocketbox Male 13': '/assets/avatars/rocketbox/Male_Adult_13.hd.glb',
  // Four of them in other clothes, made by scripts/avatars/outfits.mjs. Each takes all but its cloth from the file
  // above.
  'Rocketbox Female 01 Rust': '/assets/avatars/rocketbox/Female_Adult_01.rust-01.glb',
  'Rocketbox Female 09 Plum': '/assets/avatars/rocketbox/Female_Adult_09.plum-02.glb',
  'Rocketbox Male 07 Navy': '/assets/avatars/rocketbox/Male_Adult_07.navy-02.glb',
  'Rocketbox Male 13 Blue': '/assets/avatars/rocketbox/Male_Adult_13.blue-01.glb'
}

/** June, who shows visitors round Bay 07. Her gestures and the mouth movements of her voice are made for this head and body. */
export const JUNE = AvatarOptions['Rocketbox Female 07']

/** Whether an avatar source is one of the Microsoft Rocketbox avatars, which have a Biped skeleton and their own clips. */
export const isRocketboxAvatar = (source: string): boolean => source.includes('/rocketbox/')

/**
 * Whether an avatar has a woman's body, and so plays the women's clips. Its file name tells, but for five: Nia, Aria, Mira
 * and Yuki are women whose files do not say so, and Noor's says female, but that body is a man's.
 */
export const isFeminineAvatar = (source: string): boolean =>
  /female|woman|rpm-mixamo-t-posed|humgen-aria|maya|yuki/i.test(source) && !source.includes('glasses_short_hair')

export const AnimationOptions = {}
