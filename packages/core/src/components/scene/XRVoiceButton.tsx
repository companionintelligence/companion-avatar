import { useXR } from '@react-three/xr'
import { useEffect, useMemo } from 'react'
import { CanvasTexture, SRGBColorSpace } from 'three'
import { watchXRVoiceSession } from './xrVoiceSession'
import type { JuneTalk } from '../../services/stt/useJuneTalk'

/** DOM controls are outside immersive presentations. Use the XR store's ray and pinch pointers. */
export function XRVoiceButton({ talk }: { talk: JuneTalk }) {
  const session = useXR((state) => state.session)
  const { cancel, error, label, stage, stopSpeaking } = talk
  useEffect(() => {
    if (session) return watchXRVoiceSession(session, cancel, stopSpeaking)
  }, [session, cancel, stopSpeaking])
  const texture = useMemo(() => {
    if (!session) return
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 128
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.fillStyle = stage === 'recording' ? '#ffb168' : '#ffe8b3'
    ctx.fillRect(0, 0, 512, 128)
    ctx.fillStyle = '#202c2b'
    ctx.font = 'bold 48px system-ui'
    ctx.textAlign = 'center'
    ctx.fillText(error ? 'Retry voice' : label, 256, 80)
    const value = new CanvasTexture(canvas)
    value.colorSpace = SRGBColorSpace
    return value
  }, [session, stage, error, label])
  useEffect(() => () => texture?.dispose(), [texture])
  if (!texture) return null
  return (
    <mesh position={[0.42, 1.2, 0.38]} rotation={[0, -0.24, 0]} onClick={(event) => {
      event.stopPropagation()
      talk.toggle()
    }}>
      <planeGeometry args={[0.4, 0.1]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  )
}
