import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { CanvasTexture, SRGBColorSpace, type Mesh, type MeshBasicMaterial } from 'three'
import { StageState, director } from '../../../services/stage'

/** A ring on the floor where a walk is going, so a tap is answered before the first step. */
export function GoalMark() {
  const ring = useRef<Mesh>(null)
  const shown = useRef(0)
  useFrame(({ clock }, dt) => {
    const mark = ring.current
    if (!mark) return
    const { goal } = director
    if (goal) mark.position.set(goal.x, 0.012, goal.z)
    shown.current += ((goal ? 1 : 0) - shown.current) * Math.min(1, dt * 9)
    mark.visible = shown.current > 0.02
    mark.scale.setScalar(0.8 + 0.2 * shown.current + 0.04 * Math.sin(clock.elapsedTime * 5))
    ;(mark.material as MeshBasicMaterial).opacity = 0.75 * shown.current
  })
  return (
    <mesh ref={ring} rotation-x={-Math.PI / 2} visible={false} renderOrder={2} raycast={() => null}>
      <ringGeometry args={[0.2, 0.245, 48]} />
      <meshBasicMaterial color="#5fd6c4" transparent opacity={0} depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

/** A soft dark spot, darkest between the feet. */
function spot(): CanvasTexture | undefined {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const context = canvas.getContext('2d')
  if (!context) return undefined
  const fade = context.createRadialGradient(64, 64, 4, 64, 64, 64)
  for (const [at, dark] of [
    [0, 0.62],
    [0.35, 0.42],
    [0.7, 0.12],
    [1, 0]
  ])
    fade.addColorStop(at, `rgba(4, 9, 12, ${dark})`)
  context.fillStyle = fade
  context.fillRect(0, 0, 128, 128)
  return new CanvasTexture(canvas)
}

/** What stands an avatar on the floor under light from everywhere. `faint` is for a floor of any colour. */
export function FootShadow({ faint = false }: { faint?: boolean }) {
  const texture = useMemo(spot, [])
  useEffect(() => () => texture?.dispose(), [texture])
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={0.012} renderOrder={1} raycast={() => null}>
      <planeGeometry args={[1.15, 0.95]} />
      <meshBasicMaterial
        map={texture}
        transparent
        opacity={faint ? 0.6 : 1}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  )
}

/** Half the width of the marked floor, metres. */
const reach = 3.6

/** Dots every half metre, fading out toward the edge. */
function dots(): CanvasTexture | undefined {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const context = canvas.getContext('2d')
  if (!context) return undefined
  const metre = canvas.width / (reach * 2)
  for (let x = -reach + 0.1; x < reach; x += 0.5)
    for (let z = -reach + 0.1; z < reach; z += 0.5) {
      const fade = 1 - Math.hypot(x, z) / reach
      if (fade <= 0) continue
      context.fillStyle = `rgba(140, 152, 170, ${Math.min(0.75, fade * 1.6)})`
      context.beginPath()
      context.arc((x + reach) * metre, (z + reach) * metre, 0.016 * metre, 0, Math.PI * 2)
      context.fill()
    }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

/**
 * The studio has no floor to see, so a walk there would look like sliding about in fog. This one appears for
 * the walk and goes again once the avatar is back in its place. Somebody who stands on it sees it `always`.
 */
export function StudioFloor({ always = false }: { always?: boolean }) {
  const plane = useRef<Mesh>(null)
  const texture = useMemo(dots, [])
  useEffect(() => () => texture?.dispose(), [texture])
  useFrame((_, dt) => {
    const mesh = plane.current
    if (!mesh) return
    const { away, busy } = StageState.get()
    const material = mesh.material as MeshBasicMaterial
    material.opacity += ((always || away || busy ? 1 : 0) - material.opacity) * Math.min(1, dt * 2.5)
    mesh.visible = material.opacity > 0.01
  })
  return (
    <mesh ref={plane} rotation-x={-Math.PI / 2} position-y={0.001} visible={false} raycast={() => null}>
      <planeGeometry args={[reach * 2, reach * 2]} />
      <meshBasicMaterial map={texture} transparent opacity={0} depthWrite={false} toneMapped={false} />
    </mesh>
  )
}
