import { Color, DataTexture, MathUtils, RepeatWrapping, SphereGeometry, SRGBColorSpace } from 'three'

/** A single photograph provides little evidence behind the ears. An opaque inner skull and
 * hair layer close that blind spot on a turn, with a hairline that rises towards the forehead.
 * All dimensions are relative to the atlas at the base of the skull, in metres. */
export function scalp(source: string) {
  const short = source === 'orb:jack' || source === 'orb:john'
  const hair = new Color(source === 'orb:jane' ? '#76513a' : source === 'orb:sasha' ? '#694b38' : '#372d29')
  const skin = new Color(source === 'orb:john' ? '#996048' : source === 'orb:jack' ? '#b37859' : '#bd886d')
  const cap = new SphereGeometry(1, 64, 40)
  const position = cap.attributes.position
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i)
    // Taper towards the chin, wider at the temples. Extend the crown towards the occiput.
    const width =
      0.055 + 0.009 * MathUtils.smoothstep(y, -0.75, 0) + 0.015 * MathUtils.smoothstep(-z, -0.3, 0.25)
    position.setXYZ(
      i,
      x * width,
      0.092 + y * (short ? 0.124 : 0.118),
      z * (z > 0 ? 0.015 : 0.096) + 0.012
    )
  }
  cap.computeVertexNormals()

  // A small, local albedo map. Strands sweep over the crown from the same part on each frame.
  const w = 512,
    h = 256
  const rgb = new Uint8Array(w * h * 4)
  const tmp = new Color()
  for (let j = 0; j < h; j++) {
    const latitude = (j / h - 0.5) * Math.PI
    for (let i = 0; i < w; i++) {
      const angle = (i / w) * 2 * Math.PI
      const y = Math.sin(latitude)
      const z = Math.sin(angle) * Math.cos(latitude)
      const sweep = angle + 0.18 * y + Math.sin(angle * 4 + 2 * y) * 0.07
      const grain = Math.sin(113 * sweep) + 0.34 * Math.sin(223 * sweep) + 0.22 * Math.sin(69 * sweep + y)
      const curve = MathUtils.smoothstep(z, -0.65, 0.65)
      const hairline = -0.88 + 1.63 * curve + grain * 0.018
      const coverage = MathUtils.smoothstep(y - hairline, -0.04, 0.03)
      const sheen = 0.54 + 0.13 * y + 0.1 * grain + 0.1 * Math.sin(sweep * 13 + 2 * latitude)
      tmp
        .copy(skin)
        .lerp(hair, coverage)
        .multiplyScalar(0.8 + coverage * (sheen - 0.8))
        .convertLinearToSRGB()
      const offset = (j * w + i) * 4
      rgb[offset] = 255 * tmp.r
      rgb[offset + 1] = 255 * tmp.g
      rgb[offset + 2] = 255 * tmp.b
      rgb[offset + 3] = 255
    }
  }
  const map = new DataTexture(rgb, w, h)
  map.colorSpace = SRGBColorSpace
  map.wrapS = RepeatWrapping
  map.needsUpdate = true
  return { cap, map, short, skin, hair: new Color(0.55, 0.53, 0.5) }
}
