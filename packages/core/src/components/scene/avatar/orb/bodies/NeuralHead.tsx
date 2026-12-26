import { useFrame, useLoader } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { FileLoader, Group, MathUtils, Vector3 } from 'three'
import { GaussianCloud } from '../../../splats/GaussianCloud'
import { localHeads, readExpressions } from '../../../splats/localHeads'
import { decodeSplats, type Splats } from '../../../splats/gaussian'
import { headFiles } from './headFiles'
import type { OrbBodyProps } from '../orbUniforms'
import { useNeuralFace } from './useNeuralFace'
import { MarkMotion } from './markShape'

/** The converter exports metres, +Z towards the visitor, with eyes at 1.67 m. */
export default function NeuralHead({ uniforms, source, mounted }: OrbBodyProps) {
  const files = source && headFiles.get(source)
  if (files) return <BundledHead files={files} uniforms={uniforms} mounted={mounted} />
  const head = localHeads.get().find((item) => item.source === source)
  if (!head) throw new Error('Choose the local portrait again.')
  return <Portrait head={head} uniforms={uniforms} />
}

interface PortraitData {
  data: Splats
  deltas: Float32Array
}

function BundledHead({
  files,
  uniforms,
  mounted
}: Pick<OrbBodyProps, 'uniforms' | 'mounted'> & { files: string[] }) {
  const [cloud, motion] = useLoader(FileLoader, files, (loader) =>
    loader.setResponseType('arraybuffer')
  ) as ArrayBuffer[]
  const head = useMemo(() => {
    const data = decodeSplats(cloud, 'splat')
    return { data, deltas: readExpressions(motion, data.count) }
  }, [cloud, motion])
  return <Portrait head={head} uniforms={uniforms} mounted={mounted} />
}

/** Fade the capture's own shoulders and collar out over the rig's neck. Preserve the shared
 * cloud and expression order, including when a visitor changes back to an imported portrait. */
function trimShoulders(data: Splats): Splats {
  const colors = data.colors.slice()
  for (let i = 0; i < data.count; i++) {
    const y = data.centers[i * 3 + 1]
    const z = data.centers[i * 3 + 2]
    const fade = MathUtils.smoothstep(y, 1.535, 1.57) * MathUtils.smoothstep(z, -0.034, -0.008)
    colors[i * 4 + 3] = Math.round(colors[i * 4 + 3] * fade)
  }
  return { ...data, colors }
}

function Portrait({
  head,
  uniforms,
  mounted
}: Pick<OrbBodyProps, 'uniforms' | 'mounted'> & { head: PortraitData }) {
  const group = useRef<Group>(null)
  const viewer = useMemo(() => new Vector3(), [])
  const motion = useMemo(() => new MarkMotion(), [])
  const { face, updateFace } = useNeuralFace(head.deltas)
  const data = useMemo(() => (mounted ? trimShoulders(head.data) : head.data), [head, mounted])
  useFrame(({ camera }, elapsed) => {
    const node = group.current
    if (!node?.parent) return
    const dt = Math.min(0.1, elapsed)
    node.parent.worldToLocal(viewer.setFromMatrixPosition(camera.matrixWorld))
    motion.step(uniforms, viewer, dt)
    if (mounted) {
      // The biped owns all rigid movement, including nods, gait and the gaze target when reaching.
      const yaw = Math.atan2(viewer.x, viewer.z)
      const pitch = Math.atan2(viewer.y - 0.104, Math.hypot(viewer.x, viewer.z))
      const attention = MathUtils.smoothstep(viewer.z, 0, 0.25)
      updateFace(uniforms, motion, dt, yaw * attention, pitch * attention)
      return
    }
    // Single-view reconstructions have no reliable back. Follow the walk in position, but keep
    // the portrait inside its frontal cone as the walker turns. Use parent coordinates even in XR.
    const yaw = Math.atan2(viewer.x, viewer.z)
    const pitch = -Math.atan2(viewer.y, Math.hypot(viewer.x, viewer.z))
    const turn = MathUtils.clamp(motion.yaw * 0.45, -0.24, 0.24)
    const nod = MathUtils.clamp(motion.pitch * 0.35, -0.12, 0.12)
    updateFace(uniforms, motion, dt, -turn, nod)
    node.rotation.set(pitch + nod, yaw + turn, 0.02 * Math.sin(uniforms.uFlow.value * 0.7), 'YXZ')
    node.position.set(motion.lean * Math.sin(yaw), 0, motion.lean * Math.cos(yaw))
    node.scale.setScalar(MathUtils.smoothstep(uniforms.uOpacity.value, 0, 1))
  })
  return (
    <group ref={group}>
      <group position-y={mounted ? -1.59 : -1.66}>
        <GaussianCloud data={data} face={face} />
      </group>
    </group>
  )
}
