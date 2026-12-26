import { AnimationMixer, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { loadBody, loadClips } from '../../../../../engine/src/motion/testing'
import { bipedBodyTracks } from './animationTrackBinding'
import { AvatarOptions, isFeminineAvatar, isRocketboxAvatar } from './AvatarOptions'
import { bindClip } from './motionLibrary'

// Each set is shared across rigs. Ensure scaling a child does not change the clip for the next adult.
const sets = {
  male: loadClips('animations/rocketbox/rocketbox-anims-male.glb'),
  female: loadClips('animations/rocketbox/rocketbox-anims-female.glb')
}
const people = Object.values(AvatarOptions).filter((url) => isRocketboxAvatar(url) && /\.(low|hd)\.glb$/.test(url))

describe('an idle fitted to each Rocketbox skeleton', () => {
  it('covers all 115 distinct characters without counting alternate clothing', () => {
    expect(new Set(people.map((url) => url.split('/').at(-1)?.split('.')[0])).size).toBe(115)
  })

  it.each(people)('%s stands on the floor when its shared clip starts', async (file) => {
    const { root } = await loadBody(file.slice('/assets/'.length))
    const { animations, scene } = await sets[isFeminineAvatar(file) ? 'female' : 'male']
    const idle = animations.find((clip) => clip.name === 'idle')!
    const hips = idle.tracks.find((track) => track.name === 'Bip01_Pelvis.position')!
    const original = hips.values.slice()
    const bound = bindClip(idle, scene, root, 'idle')
    bound.tracks = bipedBodyTracks(bound.tracks)
    const mixer = new AnimationMixer(root)
    const lowerAnkle = () =>
      Math.min(
        ...['L', 'R'].map((side) => root.getObjectByName(`Bip01_${side}_Foot`)!.getWorldPosition(new Vector3()).y)
      )
    const rest = lowerAnkle()
    mixer.clipAction(bound).play()
    mixer.update(0.1)
    // Shoes and normal weight shifts account for a few cm. Using an adult's pelvis
    // track lifted the four smaller skeletons 16 to 19 cm off the floor.
    expect(Math.abs(lowerAnkle() - rest)).toBeLessThan(0.05)
    expect(hips.values).toEqual(original)
  })
})
