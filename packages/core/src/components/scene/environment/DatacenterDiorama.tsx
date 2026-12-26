/**
 * DatacenterDiorama: the 1970s mainframe hall the companion stands in, and the scene the web app opens on.
 *
 * Its light is painted into one picture (scripts/machine-room.py, docs/DIORAMA.md), so the room needs no lamps while it
 * runs: a phone draws the same room as a desktop, in one go. What moves is drawn on top: the tape reels turn and the
 * machines' little lamps blink. The companion has its own light, MachineRoomLight.
 *
 * The room fades in when its file has arrived. The companion does not wait for it, and if it never comes the companion
 * stands before the plain page.
 */
import { Bvh, useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { Suspense, useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { isCaptureMode } from '../../../services/capture/captureMode'
import { director } from '../../../services/stage'
import { MachineRoomProps } from './MachineRoomProps'
import { EnvironmentBoundary } from './StudioEnvironment'

/** The room with its picture at 4096 px, and at 2048 px for phones and tablets. */
const ROOM = '/assets/environments/machine-room-02.glb'
const SMALL_ROOM = '/assets/environments/machine-room-02.small.glb'

const FADE_SECONDS = 0.8
/** Seconds a drive takes to wind, stop and rewind. */
const WIND = 7.3
/** Later than every part of a companion: three-vrm gives the parts of a cartoon avatar an order of up to 19. */
const AFTER_COMPANION = 20

/** The lamps: lit keys in a soft glow. Two numbers of its own say when each one blinks. */
const lampMaterial = () =>
  new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, shown: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float time;
      attribute vec2 uv1;
      varying vec3 lampColor;
      varying float lit;
      varying vec2 across;
      void main() {
        // A few lamps are always on. The rest go on and off, each at its own pace.
        float beat = floor( time * ( 0.5 + 2.5 * uv1.y ) + 17.0 * uv1.x );
        lit = max( step( 0.85, uv1.x ), step( 0.55, fract( sin( beat * 12.9898 + uv1.y * 78.233 ) * 43758.5453 ) ) );
        lampColor = color;
        across = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
      }`,
    fragmentShader: /* glsl */ `
      uniform float shown;
      varying vec3 lampColor;
      varying float lit;
      varying vec2 across;
      void main() {
        vec2 edge = abs( across ) - vec2( 0.36, 0.27 );
        float soft = fwidth( across.x );
        float key = 1.0 - smoothstep( -soft, soft, max( edge.x, edge.y ) );
        float glow = pow( max( 1.0 - length( across ), 0.0 ), 2.0 ) * 0.45 * lit;
        gl_FragColor = vec4( lampColor * mix( glow, mix( 0.1, 1.0, lit ), key ), key ) * shown;
        #include <colorspace_fragment>
      }`,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    // Each lamp's key covers what is behind it, its glow only adds light.
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    toneMapped: false
  })

function Room({ url }: { url: string }) {
  const { scene } = useGLTF(url)
  const { room, painted, walls, reels, lamps } = useMemo(() => {
    const room = scene.clone(true)
    const painted: THREE.MeshBasicMaterial[] = []
    const walls: THREE.Mesh[] = []
    const reels: THREE.Mesh[] = []
    const lamps = lampMaterial()
    room.traverse((child) => {
      const mesh = child as THREE.Mesh
      if (!mesh.isMesh) return
      if (mesh.name === 'Lamps') {
        mesh.raycast = () => {}
        mesh.material = lamps
        mesh.renderOrder = 1
        return
      }
      const material = (mesh.material as THREE.MeshBasicMaterial).clone()
      // The picture already holds the finished colours.
      material.toneMapped = false
      material.transparent = true
      material.opacity = 0
      if (material.map) material.map.anisotropy = 8
      mesh.material = material
      painted.push(material)
      walls.push(mesh)
      if (mesh.name.startsWith('Reel')) reels.push(mesh)
    })
    return { room, painted, walls, reels, lamps }
  }, [scene])

  useEffect(
    () => () => {
      painted.forEach((material) => material.dispose())
      lamps.dispose()
    },
    [painted, lamps]
  )

  const still = useMemo(
    () => isCaptureMode() || window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    []
  )
  useFrame(({ clock }, delta) => {
    const [first] = painted
    if (first.transparent) {
      const opacity = still ? 1 : Math.min(1, first.opacity + Math.min(delta, 0.1) / FADE_SECONDS)
      for (const material of painted) {
        material.opacity = opacity
        material.transparent = opacity < 1
        material.needsUpdate = opacity === 1
      }
      lamps.uniforms.shown.value = opacity
      // Once it is opaque, the room is drawn after the companion, who hides part of it. Not before that: the companion's hair
      // would blend with the page instead of the room.
      if (opacity === 1) for (const mesh of walls) mesh.renderOrder = AFTER_COMPANION
    }
    if (still) return
    lamps.uniforms.time.value = clock.elapsedTime
    reels.forEach((reel, i) => {
      // Both reels of a drive turn together: a pull, a pause, a pull back.
      const drive = Math.floor(i / 2)
      const phase = (clock.elapsedTime / WIND + drive * 0.37) % 1
      const winding = director.using.includes('tape')
      const speed = winding ? 9 : phase < 0.45 ? 4.2 : phase < 0.6 ? 0 : phase < 0.8 ? -7 : 0
      reel.rotation.z -= Math.min(delta, 0.1) * speed * (i % 2 ? 1 : 0.86)
    })
  })

  // The camera looks for the walls behind it. Without a search tree that look tries every triangle of the room.
  return (
    <Bvh firstHitOnly strategy={0} maxLeafTris={150}>
      <primitive object={room} dispose={null} />
    </Bvh>
  )
}

export interface DatacenterDioramaProps {
  /** Takes the smaller picture, for phones and tablets. */
  small?: boolean
}

export function DatacenterDiorama({ small = false }: DatacenterDioramaProps) {
  return (
    <EnvironmentBoundary fallback={null}>
      <Suspense fallback={null}>
        <Room url={small ? SMALL_ROOM : ROOM} />
        <MachineRoomProps />
      </Suspense>
    </EnvironmentBoundary>
  )
}
