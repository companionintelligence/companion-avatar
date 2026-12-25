import { useFrame } from '@react-three/fiber'

import { setListenerPose } from '../../services/tts/audioGraph'

/** Moves the ears that hear the avatar's voice along with the headset. */
export function VoiceListener() {
  useFrame(({ camera }) => {
    const m = camera.matrixWorld.elements
    setListenerPose([m[12], m[13], m[14]], [-m[8], -m[9], -m[10]], [m[4], m[5], m[6]])
  })
  return null
}
