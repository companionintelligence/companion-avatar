/**
 * What assets/animations holds that no avatar plays: 5 of its 23 MB. It stays in the source, and pack-assets.mjs leaves it
 * out of the apps. A clip that is taken up into animationClips.ts or gestures.ts has to go from this list, or the apps ask
 * for a file they do not carry; unplayed-clips.test.mjs says so.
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
  'warrior-idle.glb'
]
