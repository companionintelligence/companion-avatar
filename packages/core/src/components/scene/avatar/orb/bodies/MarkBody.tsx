import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'

import type { OrbBodyProps } from '../orbUniforms'
import {
  MARK_LENS_FRAGMENT_PARS,
  MARK_LENS_LIGHT,
  MARK_LENS_PARS,
  MARK_LENS_SHAPE,
  MARK_LINING_FRAGMENT,
  MARK_LINING_VERTEX,
  MARK_TILE_FRAGMENT_PARS,
  MARK_TILE_LIGHT,
  MARK_TILE_PARS,
  MARK_TILE_SHAPE
} from './markShaders'
import { hoopCurve, LOGO_SPREAD, MARK_RINGS, MARK_TILES, MarkMotion, markHoops, tileGeometry, type MarkUniforms } from './markShape'

/** Radius of the outer circle, metres. */
const MARK_RADIUS = 0.115

function tilesGeometry(detail: number): THREE.InstancedBufferGeometry {
  const tile = detail > 0.5 ? tileGeometry(8, 6, 3) : tileGeometry(6, 4, 2)
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.index = tile.index
  geometry.attributes = tile.attributes
  const tiles: number[] = []
  for (let ring = 0; ring < MARK_RINGS; ring++) {
    for (let place = 0; place < MARK_TILES; place++) tiles.push(ring, place)
  }
  geometry.setAttribute('aTile', new THREE.InstancedBufferAttribute(new Float32Array(tiles), 2))
  geometry.instanceCount = MARK_RINGS * MARK_TILES
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -0.4), 1.6)
  return geometry
}

function liningGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(Math.PI * 2, 2.94, 64, 18)
  geometry.translate(0, 1.55, 0)
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -0.4), 1.6)
  return geometry
}

/** three's standard material, so that the mark takes the light of the room, on a shape of our own. */
function litMaterial(
  settings: THREE.MeshStandardMaterialParameters,
  uniforms: MarkUniforms,
  glsl: { pars: string; shape: string; fragmentPars: string; colour?: string; light: string }
): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ ...settings, toneMapped: false })
  // The round edges are thinner than a pixel. Sampled outside its triangle, their normal would point anywhere.
  const steady = (chunk: string) => chunk.replace('varying vec3 vNormal', 'centroid varying vec3 vNormal')
  material.customProgramCacheKey = () => glsl.shape
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${glsl.pars}`)
      .replace('#include <normal_pars_vertex>', steady(THREE.ShaderChunk.normal_pars_vertex))
      .replace('#include <beginnormal_vertex>', glsl.shape)
      .replace('#include <begin_vertex>', 'vec3 transformed = markPoint;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${glsl.fragmentPars}`)
      .replace('#include <normal_pars_fragment>', steady(THREE.ShaderChunk.normal_pars_fragment))
      .replace('#include <color_fragment>', glsl.colour ?? '')
      .replace(
        '#include <lights_fragment_begin>',
        THREE.ShaderChunk.lights_fragment_begin.replace(
          'getPointLightInfo( pointLight, geometryPosition, directLight );',
          'getPointLightInfo( pointLight, geometryPosition, directLight );\n directLight.color *= smoothstep(0.35, 0.6, length(pointLight.position - geometryPosition));'
        )
      )
      .replace('#include <aomap_fragment>', glsl.light)
  }
  return material
}

export default function MarkBody({ uniforms, detail }: OrbBodyProps) {
  const group = useRef<THREE.Group>(null)
  const motion = useMemo(() => new MarkMotion(), [])
  const visitor = useMemo(() => new THREE.Vector3(), [])
  const own = useMemo<MarkUniforms>(
    () => ({
      ...uniforms,
      uHoops: { value: new THREE.Matrix4() },
      uGaze: { value: new THREE.Vector3(1, 0, LOGO_SPREAD) },
      uTurn: { value: new THREE.Vector3() },
      uTwist: { value: 0 },
      uSyllable: { value: 0 },
      uLight: { value: 0 }
    }),
    [uniforms]
  )
  const tiles = useMemo(() => tilesGeometry(detail), [detail])
  const lining = useMemo(liningGeometry, [])
  const [tilePaint, lensGlass] = useMemo(
    () => [
      litMaterial({ roughness: 0.34, metalness: 0 }, own, {
        pars: MARK_TILE_PARS,
        shape: MARK_TILE_SHAPE,
        fragmentPars: MARK_TILE_FRAGMENT_PARS,
        colour: 'diffuseColor.rgb = vTint * 0.36;',
        light: MARK_TILE_LIGHT
      }),
      litMaterial({ color: '#000000', roughness: 0.16, metalness: 0, envMapIntensity: 0.45, side: THREE.DoubleSide }, own, {
        pars: MARK_LENS_PARS,
        shape: MARK_LENS_SHAPE,
        fragmentPars: MARK_LENS_FRAGMENT_PARS,
        light: MARK_LENS_LIGHT
      })
    ],
    [own]
  )
  useEffect(() => () => tiles.dispose(), [tiles])
  useEffect(() => () => lining.dispose(), [lining])
  useEffect(
    () => () => {
      tilePaint.dispose()
      lensGlass.dispose()
    },
    [tilePaint, lensGlass]
  )

  useFrame(({ camera }, delta) => {
    const mark = group.current
    if (!mark?.parent) return
    mark.parent.worldToLocal(visitor.setFromMatrixPosition(camera.matrixWorld))
    motion.step(uniforms, visitor, delta)
    hoopCurve(markHoops(motion.aside, motion.shut), own.uHoops.value)
    own.uGaze.value.set(Math.cos(motion.towards), Math.sin(motion.towards), LOGO_SPREAD * motion.aside)
    own.uTurn.value.fromArray(motion.turns)
    own.uTwist.value = 0.35 * Math.max(0, motion.shut)
    own.uSyllable.value = motion.syllable
    own.uLight.value = motion.light
    mark.rotation.set(motion.pitch, motion.yaw, 0)
    mark.position.z = motion.lean
    const grown = THREE.MathUtils.smoothstep(uniforms.uOpacity.value, 0, 1)
    mark.scale.setScalar(MARK_RADIUS * grown * (1 + 0.4 * (uniforms.uScale.value - 1)))
  })

  return (
    <group ref={group} scale={0}>
      <mesh geometry={tiles} material={tilePaint} />
      <mesh geometry={lining}>
        <shaderMaterial vertexShader={MARK_LINING_VERTEX} fragmentShader={MARK_LINING_FRAGMENT} uniforms={own} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      <mesh frustumCulled={false} material={lensGlass}>
        <circleGeometry args={[1, 48]} />
      </mesh>
    </group>
  )
}
