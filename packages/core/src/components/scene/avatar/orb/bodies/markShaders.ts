import { ORB_MAX_RINGS } from '../orbMotion'

/** The funnel that the tiles and the dark lining lie on. Lengths are in radii of the outer circle. */
const FUNNEL = /* glsl */ `
#define TILE_HALF 0.39269908

uniform mat4 uHoops;
uniform vec3 uGaze;
uniform float uTwist;
uniform vec3 uTurn;
uniform float uSyllable;
uniform float uPoke;
uniform sampler2D uSpectrum;

mat3 markToGaze() {
  return mat3(uGaze.x, uGaze.y, 0.0, -uGaze.y, uGaze.x, 0.0, 0.0, 0.0, 1.0);
}

// The point of the funnel at angle a, v hoops in, and how it moves with a and with v.
vec3 markFunnel(float a, float v, out vec3 withA, out vec3 withV) {
  vec4 hoop = uHoops * vec4(1.0, v, v * v, v * v * v);
  vec4 slope = uHoops * vec4(0.0, 1.0, 2.0 * v, 3.0 * v * v);
  // Here x points to the side the mark looks to.
  float b = a + uTwist * v - atan(uGaze.y, uGaze.x);
  float wide = 1.0 + uGaze.z * cos(b);
  b += uGaze.z * sin(b);
  float c = cos(b);
  float s = sin(b);
  float ct = cos(hoop.w);
  float st = sin(hoop.w);
  vec3 arm = vec3(c * ct, s, c * st);
  withA = hoop.x * wide * vec3(-s * ct, c, -s * st);
  withV = vec3(slope.y, 0.0, slope.z) + slope.x * arm + hoop.x * slope.w * c * vec3(-st, 0.0, ct) + uTwist * withA;
  mat3 toGaze = markToGaze();
  withA = toGaze * withA;
  withV = toGaze * withV;
  return toGaze * (vec3(hoop.y, 0.0, hoop.z) + hoop.x * arm);
}

// How much of the voice is in a tile's band, 0..1. The twelve bands run from the right to the left, above and below.
float markBand(float ring, float place) {
  float at = (3.0 * (3.5 - abs(place - 3.5)) + ring) / 11.0;
  float level = texture2D(uSpectrum, vec2(0.2 + 0.72 * at, 0.5)).r;
  // High notes are always weaker.
  return uSyllable * smoothstep(0.55, 1.02, level + 0.28 * at);
}
`

export const MARK_TILE_PARS = /* glsl */ `
#define GAP 0.05
#define EDGE 0.014

attribute vec2 aTile; // the ring, and the place in it

uniform float uFlow;
uniform float uThink;
uniform float uOpacity;
uniform vec2 uRings[${ORB_MAX_RINGS}];
uniform vec3 uDeep;
uniform vec3 uMid;
uniform vec3 uBright;

centroid varying vec3 vTint;
centroid varying vec3 vToLight;
centroid varying vec3 vLit; // x: light of its own, y: how open the place is, z: how far in

${FUNNEL}

vec3 markTilt(vec3 p, vec3 axis, float angle) {
  return p * cos(angle) + cross(axis, p) * sin(angle) + axis * dot(axis, p) * (1.0 - cos(angle));
}
`

export const MARK_TILE_SHAPE = /* glsl */ `
  float ring = aTile.x;
  float middle = (aTile.y + 0.5) * 2.0 * TILE_HALF + (ring < 0.5 ? uTurn.x : (ring < 1.5 ? uTurn.y : uTurn.z));
  float thick = 0.08 - 0.01 * ring;
  vec3 withA;
  vec3 withV;
  markFunnel(middle + position.x * TILE_HALF, ring + 0.5 + 0.5 * position.y, withA, withV);
  vec3 face = normalize(cross(withA, withV));
  // How far a step along the tile's sides goes, measured square to its other side, so that every gap is as wide.
  float perA = dot(withA, normalize(cross(withV, face)));
  float perV = dot(withV, normalize(cross(face, withA)));
  float fit = min(1.0, 0.75 * TILE_HALF * perA / (0.5 * GAP + EDGE));
  float edge = EDGE * fit;
  float gapV = (ring < 0.5 && position.y < 0.0) || (ring > 1.5 && position.y > 0.0) ? 0.0 : 0.5 * GAP;
  float grown = smoothstep(0.0, 0.6, uOpacity * 1.2 - 0.3 * (2.0 - ring));
  float halfA = max(TILE_HALF - (0.5 * GAP * fit + edge) / perA, 0.0) * grown;
  float halfV = max(0.5 - (gapV + edge) / perV, 0.0) * grown;
  float a = middle + position.x * halfA + normal.x * edge / perA;
  float v = ring + 0.5 + position.y * halfV + normal.y * edge / perV;
  vec3 markPoint = markFunnel(a, v, withA, withV);
  face = normalize(cross(withA, withV));
  vec3 objectNormal = normalize(normal.x * normalize(cross(withV, face)) + normal.y * normalize(cross(face, withA)) + normal.z * face);
  markPoint += face * (position.z * (0.5 * thick - edge) - 0.5 * thick + normal.z * edge);

  // While it thinks, a light goes from tile to tile, the other way round in every other ring.
  float way = ring == 1.0 ? -1.0 : 1.0;
  float behind = mod(way * (uFlow * (2.2 + ring) - way * aTile.y), 8.0);
  float chase = uThink * exp(-1.1 * behind) * smoothstep(8.0, 7.7, behind);

  // With its band of the voice a tile opens like a petal: it leans back over its middle and moves out.
  float band = markBand(ring, aTile.y);
  float lift = band + 4.0 * uPoke * (1.0 - uPoke) + 0.2 * chase;
  vec3 hinge = markFunnel(middle, ring + 0.5, withA, withV);
  vec3 axis = normalize(withA);
  float lean = lift * (ring < 0.5 ? 0.55 : 0.25);
  markPoint = hinge + markTilt(markPoint - hinge, axis, lean);
  objectNormal = markTilt(objectNormal, axis, lean);
  markPoint.xy += vec2(cos(middle), sin(middle)) * lift * (ring < 0.5 ? 0.17 : 0.05);

  // A pulse of light runs out from the opening with each syllable.
  float pulse = 0.0;
  for (int i = 0; i < ${ORB_MAX_RINGS}; i++) {
    float gone = (3.0 - v) - 4.0 * uRings[i].x;
    pulse += uRings[i].y * exp(-7.0 * gone * gone) * (1.0 - uRings[i].x);
  }

  vec4 core = uHoops * vec4(1.0, 3.1, 9.61, 29.791);
  vToLight = mat3(modelViewMatrix) * (markToGaze() * vec3(core.y, 0.0, core.z) - markPoint) / length(modelViewMatrix[0].xyz);
  vTint = ring < 0.5 ? uDeep : (ring < 1.5 ? uMid : uBright);
  // The sides of a tile darken towards the bottom of the gap, and each ring lies in the shade of the one before it.
  float open = normal.z < -0.4 ? 1.0 : smoothstep(-1.6, 1.0, position.z + 0.4 * normal.z);
  if (ring > 0.5) open *= mix(0.35, 1.0, smoothstep(-1.1, 0.4, position.y));
  vLit = vec3(0.45 * pulse + chase + 0.35 * band, open, v);
`

export const MARK_TILE_FRAGMENT_PARS = /* glsl */ `
uniform float uLight;
uniform vec3 uHot;

centroid varying vec3 vTint;
centroid varying vec3 vToLight;
centroid varying vec3 vLit;
`

/** Replaces the ambient occlusion step of three's standard material: it is where all the light has been added up. */
export const MARK_TILE_LIGHT = /* glsl */ `
  float inside = smoothstep(-0.2, 3.0, vLit.z);
  float open = mix(1.0, 0.6, inside) * vLit.y;
  reflectedLight.indirectDiffuse *= open;
  reflectedLight.indirectSpecular *= open;
  reflectedLight.directDiffuse *= mix(1.0, 0.75, inside) * vLit.y;
  // A lamp's reflection must not burn a hole into the picture.
  reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(0.8)) * vLit.y;
  float reach = dot(vToLight, vToLight);
  float facing = max(dot(normal, vToLight / sqrt(reach)), 0.0);
  float core = uLight * facing / (0.2 + reach);
  // The paint glows a little of its own, so that the logo's colours hold in a dim room.
  totalEmissiveRadiance += vTint * (0.26 * vLit.y + 0.45 * core) + uHot * 0.03 * core + mix(vTint, uHot, 0.4) * vLit.x * vLit.y;
`

export const MARK_LINING_VERTEX = /* glsl */ `
varying float vIn;
varying float vLeak;

${FUNNEL}

void main() {
  vec3 withA;
  vec3 withV;
  vIn = position.y;
  vLeak = markBand(0.0, floor(mod((position.x - uTurn.x) / (2.0 * TILE_HALF), 8.0)));
  vec3 p = markFunnel(position.x, position.y, withA, withV);
  // It backs away where tiles jump out, or they would go through it.
  float jump = 0.22 * uSyllable + 1.2 * uPoke * (1.0 - uPoke);
  p -= (0.05 + jump * (1.0 - smoothstep(0.7, 1.6, vIn))) * normalize(cross(withA, withV));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`

export const MARK_LINING_FRAGMENT = /* glsl */ `
uniform float uLight;
uniform vec3 uHot;
uniform vec3 uMid;

varying float vIn;
varying float vLeak;

void main() {
  // Light from the opening gets in behind the tiles, and further out where they lift. Seen from outside it is dark.
  float deep = exp(-1.3 * (3.0 - vIn));
  float leak = vLeak * exp(-3.5 * (vIn - 1.15) * (vIn - 1.15));
  vec3 light = mix(uMid, uHot, deep) * deep * uLight * 0.5 + mix(uHot, vec3(1.0), 0.15 * leak) * 1.5 * leak;
  gl_FragColor = vec4(vec3(0.0012, 0.0080, 0.0144) + (gl_FrontFacing ? light : vec3(0.0)), 1.0);
  #include <colorspace_fragment>
}
`

export const MARK_LENS_PARS = /* glsl */ `
uniform mat4 uHoops;
uniform vec3 uGaze;

varying vec2 vAt;
varying vec3 vRay;
`

export const MARK_LENS_SHAPE = /* glsl */ `
  vec4 hoop = uHoops * vec4(1.0, 3.02, 9.1204, 27.5436);
  float ct = cos(hoop.w);
  float st = sin(hoop.w);
  mat3 toGaze = mat3(uGaze.x, uGaze.y, 0.0, -uGaze.y, uGaze.x, 0.0, 0.0, 0.0, 1.0);
  mat3 frame = toGaze * mat3(vec3(ct, 0.0, st), vec3(0.0, 1.0, 0.0), vec3(-st, 0.0, ct));
  float size = max(hoop.x, 0.0) * 1.05;
  float bulge = 1.0 - dot(position.xy, position.xy);
  vec3 markPoint = toGaze * vec3(hoop.y, 0.0, hoop.z) + frame * vec3(position.xy, 0.22 * bulge) * size;
  vec3 objectNormal = frame * normalize(vec3(0.6 * position.xy, 1.0));
  vAt = position.xy * size;
  vRay = transpose(frame) * (markPoint - (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz);
`

export const MARK_LENS_FRAGMENT_PARS = /* glsl */ `
uniform float uLight;
uniform vec3 uMid;
uniform vec3 uBright;
uniform vec3 uHot;

varying vec2 vAt;
varying vec3 vRay;

// Where the line of sight is once it has gone this much deeper.
vec2 markBehind(float depth) {
  return vAt + vRay.xy / max(-vRay.z, 0.3) * depth;
}
`

export const MARK_LENS_LIGHT = /* glsl */ `
  float glow = length(markBehind(0.12));
  float pearl = length(markBehind(0.16));
  vec3 light = uMid * exp(-10.0 * glow * glow) * 0.3 + uHot * exp(-70.0 * pearl * pearl) * 0.7;
  light += mix(uHot, vec3(1.0), 0.6) * smoothstep(0.07, 0.04, pearl) * 1.2;
  totalEmissiveRadiance = vec3(0.0012, 0.0080, 0.0144) + light * uLight;
`
