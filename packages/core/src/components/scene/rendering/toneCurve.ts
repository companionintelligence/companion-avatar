import * as THREE from 'three'

/**
 * The tone curve for faces: three's Cineon curve on the brightest channel, which keeps the colour, mixed with 40 % of the
 * same curve per channel, which lets highlights go white. Per channel alone, light skin loses 45 % of its colour and turns
 * yellow; without a curve, everything brighter than 1 is cut off to white.
 */
const CURVE = /* glsl */ `
vec3 CustomToneMapping( vec3 color ) {
  color *= toneMappingExposure;
  float peak = max( max( color.r, max( color.g, color.b ) ), 1e-4 );
  vec4 c = max( vec4( color, peak ) - 0.004, 0.0 );
  c = pow( ( c * ( 6.2 * c + 0.5 ) ) / ( c * ( 6.2 * c + 1.7 ) + 0.06 ), vec4( 2.2 ) );
  return mix( color / peak * c.a, c.rgb, 0.4 );
}`

const NONE = 'vec3 CustomToneMapping( vec3 color ) { return color; }'

/**
 * Puts the curve in the place three leaves for one, which every material uses when the renderer's toneMapping is
 * CustomToneMapping. Has to run before the first frame.
 */
export function installToneCurve(): void {
  const chunks = THREE.ShaderChunk as Record<string, string>
  if (chunks.tonemapping_pars_fragment.includes(CURVE)) return
  if (!chunks.tonemapping_pars_fragment.includes(NONE)) throw new Error('three no longer has an empty CustomToneMapping to fill')
  chunks.tonemapping_pars_fragment = chunks.tonemapping_pars_fragment.replace(NONE, () => CURVE)
}
