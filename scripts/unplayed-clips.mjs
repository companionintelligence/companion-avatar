/**
 * What assets/animations holds that no avatar plays: 7 of its 23 MB. It stays in the source, and pack-assets.mjs leaves it
 * out of the apps. A clip that is taken up into animationClips.ts has to go from this list; unplayed-clips.test.mjs says so.
 */
export const UNPLAYED = [
  'idle.glb',
  'neutral.json',
  'rename.sh',
  'spin.glb',
  'test.js',
  'think.glb',
  'unarmed-idle.glb',
  'vrm/idle_loop copy.vrma',
  'vrm/spin_dance.vrma',
  'vrm/squat.vrma',
  'warrior-idle.glb'
]
