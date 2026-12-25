import * as THREE from 'three'

const SAMPLES = 12
const FIVE = /shadow = \(\s*(?:texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( \d, 5, phi \) \* radius, shadowCoord\.z \) \)\s*\+?\s*){5}\) \* 0\.2;/
const MORE = /* glsl */ `shadow = 0.0;
				for ( int i = 0; i < ${SAMPLES}; i ++ ) shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, ${SAMPLES}, phi ) * radius, shadowCoord.z ) );
				shadow /= ${SAMPLES}.0;`

/**
 * three reads a shadow at five places around a point. That leaves a jagged edge on a face, or a grainy one once the edge is
 * wide enough to be soft. This makes it 12 places for directional and spot lights, the only kinds the app casts shadows
 * with. Every pixel of the avatar pays for each place. Eight leave visible dots where a shadow ends on a face. More than 12
 * look the same as long as that edge is no wider than eight points of the shadow map, which MachineRoomLight sees to. Has to
 * run before the first frame.
 */
export function installSoftShadows(): void {
  const chunks = THREE.ShaderChunk as Record<string, string>
  if (chunks.shadowmap_pars_fragment.includes(MORE)) return
  if (!FIVE.test(chunks.shadowmap_pars_fragment)) throw new Error('three no longer reads its shadows at five places')
  chunks.shadowmap_pars_fragment = chunks.shadowmap_pars_fragment.replace(FIVE, () => MORE)
}
