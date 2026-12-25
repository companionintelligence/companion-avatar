import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'

import { liquidGeometry } from './liquidGeometry'
import { LiquidPeaks } from './liquidPeaks'
import {
  LIQUID_FILM,
  LIQUID_FRAGMENT_PARS,
  LIQUID_LIGHT,
  LIQUID_NORMAL,
  LIQUID_POSITION,
  LIQUID_ROUGHNESS,
  LIQUID_VERTEX_PARS
} from './liquidShaders'
import type { OrbBodyProps } from '../orbUniforms'

/** Radius of the drop at rest, metres: about a head's. */
const RADIUS = 0.086

/** three's own metal, so that it reflects the scene's environment map, with the drop's shape and light patched in. */
function liquidMaterial(uniforms: Record<string, THREE.IUniform>): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ metalness: 1, roughness: 0.2, transparent: true, toneMapped: false })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${LIQUID_VERTEX_PARS}`)
      .replace('#include <beginnormal_vertex>', LIQUID_NORMAL)
      .replace('#include <begin_vertex>', LIQUID_POSITION)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${LIQUID_FRAGMENT_PARS}`)
      .replace('#include <emissivemap_fragment>', LIQUID_FILM)
      .replace('#include <lights_physical_fragment>', LIQUID_ROUGHNESS)
      .replace('#include <opaque_fragment>', LIQUID_LIGHT)
  }
  return material
}

/** A drop of dark liquid metal, with a few droplets around it. The voice raises a crown of peaks on it. */
export default function LiquidBody({ uniforms, detail }: OrbBodyProps) {
  const meshRef = useRef<THREE.Mesh>(null)
  const peaks = useMemo(() => new LiquidPeaks(), [])
  // The shader has 18 peaks around the drop. With a multiple of 18 segments each tip gets a vertex of its own.
  const geometry = useMemo(() => liquidGeometry(18 * Math.round(2 + 3 * detail)), [detail])
  const material = useMemo(() => liquidMaterial({ ...uniforms, uPeaks: { value: peaks.heights } }), [uniforms, peaks])
  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => () => material.dispose(), [material])
  const eye = useMemo(() => new THREE.Vector3(), [])

  useFrame(({ camera }, delta) => {
    material.opacity = uniforms.uOpacity.value
    peaks.step(uniforms.uSpectrum.value.image.data as Uint8Array, uniforms.uSpeak.value, delta)
    // It faces the viewer: the crown stands around its outline, and the lens looks at them.
    meshRef.current?.lookAt(camera.getWorldPosition(eye))
  })

  return (
    <mesh
      ref={meshRef}
      geometry={geometry}
      material={material}
      scale={RADIUS}
      renderOrder={11}
      // The shader moves the droplets away from where the geometry has them.
      frustumCulled={false}
    />
  )
}
