import { Bvh, useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { Suspense, useMemo } from 'react'
import { ShaderChunk, type Mesh, type MeshBasicMaterial, type Object3D } from 'three'
import { director } from '../../../services/stage'
import { RoomLamp } from './RoomLamp'
import { EnvironmentBoundary } from './StudioEnvironment'
import type { BakedRoomSpec } from './scenes/sceneSpec'

/** A piece of the room that moves, or comes and goes, as `moving` in `scripts/rooms/kit.py` set it up. */
interface Piece {
  node: Object3D
  /** Radians a second about its own x, y and z. */
  spin?: readonly [number, number, number]
  /** The thing it belongs to: it then turns only while that is on. */
  thing?: string
  when?: 'on' | 'off'
  /** How much of its speed it has, from 0 to 1. A wheel takes a moment to start and to stop. */
  pace: number
}

/**
 * Reads the texture where the face is. At an edge the middle of a pixel can lie just beside it, and a dark face would
 * shine there in the colour of whatever is next to it on the texture.
 */
const insideFace: MeshBasicMaterial['onBeforeCompile'] = (shader) => {
  const from = (chunk: string) => chunk.replace('varying vec2 vMapUv', 'centroid varying vec2 vMapUv')
  const { uv_pars_vertex, uv_pars_fragment } = ShaderChunk
  shader.vertexShader = shader.vertexShader.replace('#include <uv_pars_vertex>', from(uv_pars_vertex))
  shader.fragmentShader = shader.fragmentShader.replace('#include <uv_pars_fragment>', from(uv_pars_fragment))
}

function Walls({ model }: Pick<BakedRoomSpec, 'model'>) {
  const { scene } = useGLTF(model)
  const [room, pieces] = useMemo(() => {
    const copy = scene.clone(true)
    const pieces: Piece[] = []
    copy.traverse((node) => {
      const { spin, thing, when } = node.userData
      if (spin || when) pieces.push({ node, spin, thing, when, pace: thing ? 0 : 1 })
      const material = (node as Mesh).material as MeshBasicMaterial | undefined
      if (!material?.map) return
      // The texture holds light brighter than white by keeping all of it that many times darker.
      material.color.setScalar(material.userData.headroom ?? 1)
      material.map.anisotropy = 8
      material.onBeforeCompile = insideFace
    })
    return [copy, pieces]
  }, [scene])
  const still = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)'), [])
  useFrame((_, dt) => {
    const t = Math.min(dt, 0.1)
    for (const piece of pieces) {
      const on = !piece.thing || director.using.includes(piece.thing)
      if (piece.when) piece.node.visible = on === (piece.when === 'on')
      if (!piece.spin || still.matches) continue
      piece.pace += Math.max(-t, Math.min(t * 1.5, (on ? 1 : 0) - piece.pace))
      const [x, y, z] = piece.spin
      const by = piece.pace * t
      piece.node
        .rotateX(x * by)
        .rotateY(y * by)
        .rotateZ(z * by)
    }
  })
  // With each order the camera looks how much room there is behind it. Without a search tree that look tries every
  // triangle of the walls, and holds a phone up for several frames.
  return (
    <Bvh firstHitOnly strategy={0} maxLeafTris={150}>
      <primitive object={room} dispose={null} />
    </Bvh>
  )
}

/** A room from `scripts/rooms`: one mesh with its light baked into one texture, and the pieces in it that move. */
export function BakedRoom({ model, lights }: BakedRoomSpec) {
  return (
    <>
      {lights.map((light, i) => (
        <RoomLamp key={i} {...light} />
      ))}
      <EnvironmentBoundary fallback={null}>
        <Suspense fallback={null}>
          <Walls model={model} />
        </Suspense>
      </EnvironmentBoundary>
    </>
  )
}
