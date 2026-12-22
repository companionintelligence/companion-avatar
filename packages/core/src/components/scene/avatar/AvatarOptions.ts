export const AvatarOptions = {
  // The HumGen pipeline avatar — exported as native VRM 1.0 (VRM humanoid + expression
  // manager keep the head/teeth/eyes coherent; ARKit-52 as custom expressions). The
  // earlier RPM re-skin/retarget GLB was broken (floating teeth); this VRM stands,
  // animates, and lip-syncs. See docs/FACIAL-ANIMATION-PLAN.md + pipeline/generate_vrm.py;
  // the export then goes through scripts/rebind-aria-vrm.mjs.
  Aria: '/assets/avatars/humgen-aria-02.vrm',
  Ash: '/assets/avatars/25-1-3_CI_model_female_Ash.glb',
  Cara: '/assets/avatars/25-1-3_CI_model_female_Cara.glb',
  Greg: '/assets/avatars/25-1-3_CI_model_male_Greg.glb',
  Brit: '/assets/avatars/25-1-3_CI_model_female_Brit.glb',
  Jack: '/assets/avatars/25-1-3_CI_model_male_Jack.glb',
  Courtney: '/assets/avatars/25-1-3_CI_model_female_Courtney.glb',
  Liam: '/assets/avatars/LiamCES2.glb',
  'Glasses Short Hair': '/assets/avatars/25-1-3_CI_model_female_glasses_short_hair.glb',
  'Liam CES': '/assets/avatars/LiamCES.glb',
  Shanee: '/assets/avatars/25-1-3_CI_model_female_Shanee.glb',
  'RPM Mixamo T-Pose': '/assets/avatars/rpm-mixamo-t-posed.glb',
  Brad: '/assets/avatars/25-1-3_CI_model_male_Brad.glb',
  'Unbranded Woman Short Hair': '/assets/avatars/unbranded-woman-short-hair.glb',
  // Legacy VRoid / Reallusion / Mixamo VRM avatars. Erik, Mira and Scout have
  // no bound expression presets. The picker labels those as body motion only. VRM0 files are auto-migrated to VRM1 expression names by
  // @pixiv/three-vrm (a->aa, i->ih, u->ou, e->ee, o->oh).
  'Work Boy': '/assets/avatars/vrm/workboy.vrm', // VRM1 native
  'Casual Person': '/assets/avatars/vrm/casualperson.vrm', // VRM1 native
  Erik: '/assets/avatars/vrm/erik.vrm',
  Yuki: '/assets/avatars/vrm/yuki.vrm',
  'Sport Woman': '/assets/avatars/vrm/sportwoman.vrm',
  'Casual Man': '/assets/avatars/vrm/casualman.vrm',
  Scout: '/assets/avatars/vrm/scout.vrm',
  // Not Maya, as its file is: she is one of the cast. See services/characters.
  Mira: '/assets/avatars/vrm/maya.vrm',
  'Sport Boy': '/assets/avatars/vrm/sportboy.vrm',
  Kenji: '/assets/avatars/vrm/kenji.vrm',
  // Microsoft Rocketbox (MIT), the 'mid' level of ch-bas/rocketbox-threejs v0.1.3. Their clips are
  // ROCKETBOX_FEMALE_CLIPS and ROCKETBOX_MALE_CLIPS; credits are in NOTICE.md and under the picker.
  'Rocketbox Female 01': '/assets/avatars/rocketbox/Female_Adult_01.mid.glb',
  'Rocketbox Female 02': '/assets/avatars/rocketbox/Female_Adult_02.mid.glb',
  'Rocketbox Female 04': '/assets/avatars/rocketbox/Female_Adult_04.mid.glb',
  'Rocketbox Female 07': '/assets/avatars/rocketbox/Female_Adult_07.mid.glb',
  'Rocketbox Female 09': '/assets/avatars/rocketbox/Female_Adult_09.mid.glb',
  'Rocketbox Female 13': '/assets/avatars/rocketbox/Female_Adult_13.mid.glb',
  'Rocketbox Male 01': '/assets/avatars/rocketbox/Male_Adult_01.mid.glb',
  'Rocketbox Male 05': '/assets/avatars/rocketbox/Male_Adult_05.mid.glb',
  'Rocketbox Male 04': '/assets/avatars/rocketbox/Male_Adult_04.mid.glb',
  'Rocketbox Male 07': '/assets/avatars/rocketbox/Male_Adult_07.mid.glb',
  'Rocketbox Male 09': '/assets/avatars/rocketbox/Male_Adult_09.mid.glb',
  'Rocketbox Male 13': '/assets/avatars/rocketbox/Male_Adult_13.mid.glb'
}

/** Whether an avatar source is one of the Microsoft Rocketbox avatars, which have a Biped skeleton and their own clips. */
export const isRocketboxAvatar = (source: string): boolean => source.includes('/rocketbox/')

export const AnimationOptions = {}
