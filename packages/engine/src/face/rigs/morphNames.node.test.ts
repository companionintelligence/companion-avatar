import { describe, expect, it } from 'vitest'

import { VISEME_KEY_PREFIX } from '../regions'
import { canonicalMorphName } from './morphNames'
import { MorphTargetFaceRig, type MorphTargetMeshLike } from './morphTargetRig'

describe('canonicalMorphName', () => {
  it('reads the Rocketbox ARKit morphs as their ARKit names', () => {
    expect(canonicalMorphName('AK_25_JawOpen')).toBe('jawOpen')
    expect(canonicalMorphName('AK_44_MouthSmileLeft')).toBe('mouthSmileLeft')
    expect(canonicalMorphName('AK_52_TongueOut')).toBe('tongueOut')
  })

  it('reads the Rocketbox visemes as the Oculus viseme ids, whatever their case', () => {
    expect(canonicalMorphName('AA_VI_00_Sil')).toBe('viseme_sil')
    expect(canonicalMorphName('AA_VI_05_KK')).toBe('viseme_kk')
    expect(canonicalMorphName('AA_VI_01_PP')).toBe('viseme_PP')
    expect(canonicalMorphName('AA_VI_10_aa')).toBe('viseme_aa')
  })

  it('returns any other name unchanged', () => {
    expect(canonicalMorphName('jawOpen')).toBe('jawOpen')
    expect(canonicalMorphName('viseme_aa')).toBe('viseme_aa')
    expect(canonicalMorphName('AA_VI_99_xx')).toBe('AA_VI_99_xx')
  })
})

describe('MorphTargetFaceRig on Rocketbox morph names', () => {
  it('drives the ARKit and viseme channels through their canonical names', () => {
    const mesh: MorphTargetMeshLike = {
      morphTargetDictionary: { AK_25_JawOpen: 0, AK_44_MouthSmileLeft: 1, AA_VI_10_aa: 2 },
      morphTargetInfluences: [0, 0, 0]
    }
    const rig = new MorphTargetFaceRig([mesh])

    expect(rig.has('jawOpen')).toBe(true)
    expect(rig.has('mouthSmileLeft')).toBe(true)
    expect(rig.has(`${VISEME_KEY_PREFIX}aa`)).toBe(true)

    rig.write('jawOpen', 0.7)
    rig.write('mouthSmileLeft', 0.4)
    rig.write(`${VISEME_KEY_PREFIX}aa`, 0.5)
    expect(mesh.morphTargetInfluences).toEqual([0.7, 0.4, 0.5])
  })
})
