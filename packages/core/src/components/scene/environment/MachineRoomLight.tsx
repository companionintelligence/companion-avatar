/**
 * MachineRoomLight: the companion's light in the machine room. The room itself carries its light in its picture
 * (DatacenterDiorama), so these lamps fall on the companion alone and can be set for faces: a warm key from the front
 * right, a soft fill, and a cool rim in the room's teal that lifts the shoulders off the background.
 *
 * What skin, eyes and cloth reflect is generated from the room's own lamps, so nothing has to be fetched for it.
 */
import { Environment, Lightformer } from '@react-three/drei'
import { useLayoutEffect, type Ref } from 'react'
import type { DirectionalLight } from 'three'

import { angleCounts } from '../avatar/drawnLight'

const KEY = { position: [3, 5, 5], color: '#fff1e2', intensity: 3.6 } as const
const FILL = { position: [-3, 3, 2], color: '#e9f3ff', intensity: 1.1 } as const
const RIM = { position: [-1.6, 3, -5], color: '#8fe8e0', intensity: 2.2 } as const
/** The key light's shadow camera round a standing figure at the origin, in metres. */
const SHADOW = { left: -1, right: 1, top: 1.7, bottom: -0.35, near: 4.5, far: 11 }

/** How soft the edge of a shadow is, in metres. */
const SOFT = 0.008
/**
 * The largest shadow map worth drawing. One point of it covers 2 mm of the companion, a quarter of SOFT, so the soft edge
 * hides the points. A map twice as fine looks the same on a 4K screen, takes 24 MB more, and has to be read at more places to
 * be as smooth (softShadows).
 */
const LARGEST_MAP = 1024

const face = (self: { lookAt: (x: number, y: number, z: number) => void }) => self.lookAt(0, 0, 0)

/**
 * What the reflections show. The positions are directions, not places: the camera that records them stands at the origin.
 *
 * Here and not in the component, because drei records them again whenever it is given new elements. The scene renders with
 * every piece of a reply that arrives, so the companion would stutter each time it starts to speak.
 */
const REFLECTED = (
  <>
    <color attach="background" args={['#23363c']} />
    {[-1.6, 1.6].map((x) => (
      <Lightformer key={x} form="rect" intensity={5} color="#e6f4f6" position={[x, 3, 0.4]} scale={[1, 2.4, 1]} onUpdate={face} />
    ))}
    <Lightformer form="rect" intensity={3.4} color="#fff3e4" position={[2.4, 1.4, 4]} scale={[3, 2.4, 1]} onUpdate={face} />
    <Lightformer form="rect" intensity={1.6} color="#eaf4ff" position={[-3.4, 0.8, 3]} scale={[2.6, 3, 1]} onUpdate={face} />
    <Lightformer form="rect" intensity={1.5} color="#23b5ab" position={[0, 0.8, -5]} scale={[8, 1.6, 1]} onUpdate={face} />
    <Lightformer form="rect" intensity={0.5} color="#8d9a9c" position={[0, -3, 0]} scale={[9, 9, 1]} onUpdate={face} />
  </>
)

export interface MachineRoomLightProps {
  /** Given the key light, for whoever moves it along with a companion that walks about. */
  keyLight?: Ref<DirectionalLight>
  castShadow: boolean
  mapSize: number
  /** The companion's size, which the shadow has to cover. */
  figure: number
  /**
   * For a companion drawn like a cartoon. Its flat colours add up what every lamp gives, also the ones behind it, and take
   * nothing from the generated reflections: one white lamp of strength π shows them as they were painted, and three burn them
   * out.
   */
  toon: boolean
}

export function MachineRoomLight({ keyLight, castShadow, mapSize, figure, toon }: MachineRoomLightProps) {
  // A cartoon's one lamp counts in full, whichever way it faces: by its angle, the face would come out grey.
  useLayoutEffect(() => {
    angleCounts.value = 0
    return () => {
      angleCounts.value = 1
    }
  }, [])

  const distance = Math.hypot(...KEY.position)
  const size = Math.min(mapSize, LARGEST_MAP)
  return (
    <>
      <directionalLight
        ref={keyLight}
        position={KEY.position}
        color={toon ? '#ffffff' : KEY.color}
        intensity={toon ? Math.PI : KEY.intensity}
        castShadow={castShadow}
        shadow-mapSize={[size, size]}
        shadow-bias={-0.0002}
        shadow-normalBias={0.006}
        shadow-radius={(SOFT / (SHADOW.right - SHADOW.left)) * size}
      >
        <orthographicCamera
          attach="shadow-camera"
          args={[
            SHADOW.left * figure,
            SHADOW.right * figure,
            SHADOW.top * figure,
            SHADOW.bottom * figure,
            distance + (SHADOW.near - distance) * figure,
            distance + (SHADOW.far - distance) * figure
          ]}
        />
      </directionalLight>
      <directionalLight position={FILL.position} color={FILL.color} intensity={toon ? 0 : FILL.intensity} />
      <directionalLight position={RIM.position} color={RIM.color} intensity={toon ? 0 : RIM.intensity} />
      <Environment frames={1} resolution={128} background={false} environmentIntensity={0.8}>
        {REFLECTED}
      </Environment>
    </>
  )
}
