import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { BackSide, Float32BufferAttribute, SphereGeometry, type MeshBasicMaterial } from 'three'

/** Clear out to here from the middle of the view, and dark from there on, radians. */
const [clear, dark] = [0.6, 1.05]

/** A sphere to look out of, whose shade is thickest where the eyes are not. */
function shade(): SphereGeometry {
  const geometry = new SphereGeometry(0.4, 32, 32).rotateX(-Math.PI / 2)
  const { position } = geometry.attributes
  const colours: number[] = []
  for (let i = 0; i < position.count; i++) {
    const off = Math.acos(Math.min(1, Math.max(-1, -position.getZ(i) / 0.4)))
    const share = Math.min(1, Math.max(0, (off - clear) / (dark - clear)))
    colours.push(0, 0, 0, share * share * (3 - 2 * share))
  }
  return geometry.setAttribute('color', new Float32BufferAttribute(colours, 4))
}

/**
 * Darkens the edge of the view while it glides, where the floor rushing by would make somebody ill who is
 * standing still. Its parent goes along with the head.
 */
export function DarkEdge({ on }: { on: () => boolean }) {
  const material = useRef<MeshBasicMaterial>(null)
  const geometry = useMemo(shade, [])
  useEffect(() => () => geometry.dispose(), [geometry])
  useFrame((_, dt) => {
    if (!material.current) return
    const { opacity } = material.current
    material.current.opacity = opacity + ((on() ? 1 : 0) - opacity) * (1 - Math.exp(-dt * 9))
    material.current.visible = material.current.opacity > 0.01
  })
  return (
    <mesh geometry={geometry} renderOrder={1000} frustumCulled={false} pointerEvents="none">
      <meshBasicMaterial
        ref={material}
        vertexColors
        transparent
        opacity={0}
        side={BackSide}
        depthTest={false}
        depthWrite={false}
        toneMapped={false}
        fog={false}
      />
    </mesh>
  )
}
