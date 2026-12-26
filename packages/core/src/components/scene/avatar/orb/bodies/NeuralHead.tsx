import { useFrame, useLoader } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { FileLoader, Group, MathUtils, Vector3 } from 'three'
import { GaussianCloud } from '../../../splats/GaussianCloud'
import { localHeads, readExpressions } from '../../../splats/localHeads'
import { decodeSplats, type Splats } from '../../../splats/gaussian'
import { headFiles } from './headFiles'
import type { OrbBodyProps } from '../orbUniforms'
import { MarkMotion } from './markShape'

/** The converter exports metres, +Z towards the visitor, with eyes at 1.67 m. */
export default function NeuralHead({ uniforms, source }: OrbBodyProps) {
  const files = source && headFiles.get(source)
  if (files) return <BundledHead files={files} uniforms={uniforms} />
  const head = localHeads.get().find((item) => item.source === source)
  if (!head) throw new Error('Choose the local portrait again.')
  return <Portrait head={head} uniforms={uniforms} />
}

interface PortraitData {
  data: Splats
  deltas: Float32Array
}

function BundledHead({ files, uniforms }: Pick<OrbBodyProps, 'uniforms'> & { files: string[] }) {
  const [cloud, motion] = useLoader(FileLoader, files, loader => loader.setResponseType('arraybuffer')) as ArrayBuffer[]
  const head = useMemo(() => {
    const data = decodeSplats(cloud, 'splat')
    return { data, deltas: readExpressions(motion, data.count) }
  }, [cloud, motion])
  return <Portrait head={head} uniforms={uniforms} />
}

function Portrait({ head, uniforms }: Pick<OrbBodyProps, 'uniforms'> & { head: PortraitData }) {
  const group = useRef<Group>(null)
  const viewer = useMemo(() => new Vector3(), [])
  const motion = useMemo(() => new MarkMotion(), [])
  const face = useMemo(() => ({ jaw: 0, blink: 0, smile: 0, deltas: head.deltas }), [head])
  useFrame(({ camera }, elapsed) => {
    const node = group.current
    if (!node?.parent) return
    const dt = Math.min(0.1, elapsed)
    node.parent.worldToLocal(viewer.setFromMatrixPosition(camera.matrixWorld))
    motion.step(uniforms, viewer, dt)
    const speaking = uniforms.uSpeak.value
    const voice = Math.max(motion.syllable, uniforms.uVoice.value * speaking)
    const open = Math.min(0.95, 1.15 * voice) * (1 - 0.42 * uniforms.uSparkle.value)
    face.jaw = MathUtils.damp(face.jaw, open, open > face.jaw ? 38 : 20, dt)
    face.blink = MathUtils.clamp(motion.shut, 0, 1)
    face.smile = 0.08 + 0.19 * uniforms.uListen.value + 0.36 * uniforms.uPoke.value
    // Single-view reconstructions have no reliable back. Follow the walk in position, but keep
    // the portrait inside its frontal cone as the walker turns. Use parent coordinates even in XR.
    const yaw = Math.atan2(viewer.x, viewer.z)
    const pitch = -Math.atan2(viewer.y, Math.hypot(viewer.x, viewer.z))
    node.rotation.set(
      pitch + MathUtils.clamp(motion.pitch * 0.35, -0.12, 0.12),
      yaw + MathUtils.clamp(motion.yaw * 0.45, -0.24, 0.24),
      0.02 * Math.sin(uniforms.uFlow.value * 0.7),
      'YXZ'
    )
    node.position.set(motion.lean * Math.sin(yaw), 0, motion.lean * Math.cos(yaw))
    node.scale.setScalar(MathUtils.smoothstep(uniforms.uOpacity.value, 0, 1))
  })
  return (
    <group ref={group}>
      <group position-y={-1.66}>
        <GaussianCloud data={head.data} face={face} />
      </group>
    </group>
  )
}
