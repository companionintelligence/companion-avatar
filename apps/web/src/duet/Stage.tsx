import { useGLTF } from '@react-three/drei'
import { Canvas, useFrame } from '@react-three/fiber'
import { Suspense, useEffect, useMemo } from 'react'
import { AnimationMixer, Euler, MathUtils, Quaternion, SkinnedMesh } from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { DatacenterDiorama, MachineRoomLight } from '@ci-avatar/core'
import { NeuralBody, headBasis, neuralBodyFor, bipedBodyTracks, turnToFront } from '@ci-avatar/core/components/duet'
import type { Cast, DuetPlayer, Part } from './audio'

function Actor({ source, part, player }: { source: string; part: Part; player: DuetPlayer }) {
  const url = neuralBodyFor(source)!
  const female = url.includes('Female_')
  const { scene } = useGLTF(url, false)
  const { animations } = useGLTF(
    '/assets/animations/rocketbox/rocketbox-anims-' + (female ? 'female' : 'male') + '.glb',
    false
  )
  const rig = useMemo(() => {
    // Geometry and textures are cached. Never share skinned joints, material overrides or a mixer between actors.
    const body = clone(scene)
    turnToFront(body)
    body.traverse((part) => {
      if (part instanceof SkinnedMesh) part.frustumCulled = false
    })
    const mixer = new AnimationMixer(body)
    const arm = (name: string) => {
      const clip = animations.find((a) => a.name === name)!.clone()
      clip.tracks = bipedBodyTracks(clip.tracks)
      return mixer.clipAction(clip).play()
    }
    const talk = arm('talk').setEffectiveWeight(0)
    const listen = arm('listen')
    mixer.setTime(part === 0 ? 1.7 : 4.26)
    const head = body.getObjectByName('Bip01_Head')!
    return {
      body,
      mixer,
      head,
      talk,
      listen,
      pose: headBasis(female),
      target: new Quaternion(),
      turn: new Quaternion(),
      angle: new Euler(),
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches
    }
  }, [scene, animations, female, part])
  const speech = useMemo(() => player.speech(part), [part, player])
  const side = part === 0 ? 1 : -1
  useFrame(({ clock }, delta) => {
    const { body, mixer, head, talk, listen, pose, target, turn, angle, reduced } = rig
    const speaking = player.active === part
    const listening = player.active !== undefined && !speaking
    const t = clock.elapsedTime + part * 1.6
    const dt = Math.min(delta, 0.08)
    const weight = MathUtils.damp(talk.weight, speaking ? 0.92 : 0.04, 6, dt)
    talk.setEffectiveWeight(weight)
    listen.setEffectiveWeight(1 - weight)
    if (!reduced) mixer.update(dt * (speaking ? 0.95 : 0.72))
    body.rotation.y = side * 0.2
    body.updateWorldMatrix(true, true)
    // Counter the animated shoulders in world space. The listener turns further toward the partner.
    const nod = reduced ? 0 : speaking ? 0.036 * Math.sin(4.6 * t) : 0.021 * Math.sin(t * 2.7)
    angle.set(
      0.02 + nod,
      side * (listening && !reduced ? 0.315 : 0.145),
      reduced ? 0 : 0.024 * Math.sin(t * 1.31),
      'YXZ'
    )
    head.parent!.getWorldQuaternion(target).invert().multiply(turn.setFromEuler(angle)).multiply(pose)
    head.quaternion.slerp(target, 1 - Math.exp(-9 * dt))
  })
  useEffect(
    () => () => {
      rig.mixer.stopAllAction()
      rig.mixer.uncacheRoot(rig.body)
    },
    [rig]
  )
  return (
    <group position={[-side * 0.4, 0, 0]}>
      <primitive object={rig.body} />
      <NeuralBody scene={rig.body} source={source} female={female} ttsService={speech} />
    </group>
  )
}

function Ready({ change }: { change: (ready: boolean) => void }) {
  useEffect(() => {
    change(true)
    return () => change(false)
  }, [change])
  return null
}

interface StageProps {
  cast: Cast
  player: DuetPlayer
  canvas: (canvas: HTMLCanvasElement) => void
  ready: (ready: boolean) => void
}

export function Stage({ cast, player, canvas, ready }: StageProps) {
  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ position: [0, 1.49, 3.3], rotation: [0, 0, 0], fov: 17, near: 0.1, far: 60 }}
      gl={{ antialias: true, alpha: false }}
      onCreated={({ gl }) => canvas(gl.domElement)}
    >
      <color attach="background" args={['#133437']} />
      <MachineRoomLight castShadow={false} mapSize={512} figure={1} toon={false} />
      <DatacenterDiorama small />
      <Suspense fallback={null} key={cast.map((actor) => actor.id).join('/')}>
        <Actor part={0} source={cast[0].source} player={player} />
        <Actor part={1} source={cast[1].source} player={player} />
        <Ready change={ready} />
      </Suspense>
    </Canvas>
  )
}
