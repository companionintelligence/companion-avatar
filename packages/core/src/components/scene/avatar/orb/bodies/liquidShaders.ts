/** GLSL for the drop of liquid metal (LiquidBody). Each piece replaces a chunk of three's standard material. */
import { LIQUID_BANDS } from './liquidPeaks'
import { ORB_MAX_RINGS } from '../orbMotion'

const LAST_BAND = LIQUID_BANDS - 1

export const LIQUID_VERTEX_PARS = /* glsl */ `
attribute vec4 aBead; // a droplet's size, place on its orbit, tilt and speed; 0 on the drop itself
uniform float uFlow;
uniform float uOrbit;
uniform float uScale;
uniform float uVoice;
uniform float uListen;
uniform float uThink;
uniform float uSpeak;
uniform float uPoke;
uniform vec2 uRings[${ORB_MAX_RINGS}];
uniform float uPeaks[${LIQUID_BANDS}];
varying float vHollow;

vec2 liquidTurn(vec2 v, float angle) {
  float c = cos(angle);
  float s = sin(angle);
  return vec2(c * v.x - s * v.y, s * v.x + c * v.y);
}

// A smooth hill, 1 at the middle and gone at about twice its width.
float liquidHill(float at, float width) {
  float x = at / width;
  return exp(-x * x);
}

// The dent of a touch: in, and back with a small overshoot.
float liquidDent() {
  return uPoke * sin((1.0 - uPoke) * 6.0);
}

// Folds, -1 to 1: a space bent again and again, which lays the crests over each other like satin.
float liquidFolds(vec3 d) {
  d.xy = liquidTurn(d.xy, 1.7 * uThink * length(d.xy) - uOrbit * 0.7);
  vec3 q = d * (1.05 + 0.55 * uThink);
  q += 0.75 * sin(q.yzx * 1.6 + uFlow * 0.9);
  q += 0.45 * sin(q.zxy * 2.6 - uFlow * 0.7);
  q += 0.24 * uThink * sin(q.yzx * 4.1 + uFlow * 0.5);
  return sin(q.x * 1.7 + q.y * 1.2 + q.z);
}

// The voice: the metal gathers into a rim around the outline, and each band raises a peak on it, on both sides.
float liquidCrown(vec3 d) {
  float around = atan(d.x, -d.y + 1e-5) * ${(LAST_BAND / Math.PI).toFixed(5)};
  float side = abs(around);
  int low = int(side);
  // Level at every peak, so that the peaks stand upright on it.
  float rim = mix(uPeaks[low], uPeaks[min(low + 1, ${LAST_BAND})], smoothstep(0.0, 1.0, fract(side)));

  float nearest = round(around);
  float away = sqrt(max(0.0, 2.0 - 2.0 * length(d.xy) * cos((around - nearest) * ${(Math.PI / LAST_BAND).toFixed(5)})));
  float slope = 1.0 - (sqrt(pow(min(away / 0.174, 1.0), 2.0) + 0.02) - 0.1414) / 0.8685; // round at the tip
  return 0.12 * rim * liquidHill(d.z, 0.42) + 0.27 * uPeaks[int(abs(nearest))] * slope * slope;
}

// Where the metal is, in the direction d from the middle.
vec3 liquidPoint(vec3 d) {
  float r = 1.0 + mix(0.05, 0.13, uThink) * (1.0 - uListen) * liquidFolds(d);
  // The crown takes its metal from the drop.
  r += liquidCrown(d) - 0.08 * uSpeak;

  // Each syllable, and a touch, sends a few ripples from the front to the back.
  float angle = acos(clamp(d.z, -1.0, 1.0));
  float still = smoothstep(0.0, 0.45, angle); // or they would meet in a sharp point
  for (int i = 0; i < ${ORB_MAX_RINGS}; i++) {
    float x = angle - uRings[i].x * 3.4;
    r += 0.022 * still * uRings[i].y * (1.0 - uRings[i].x) * liquidHill(x, 0.4) * cos(x * 13.0);
  }
  r -= 0.12 * liquidDent() * liquidHill(angle, 0.6);
  vec3 p = d * r;

  // Listening: the drop settles into a lens, a calm pool inside a rim, with ripples drawing in to the middle.
  float reach = length(d.xy);
  float lens = 0.42 * p.z;
  if (d.z > 0.0) {
    lens += 0.13 * liquidHill(reach - 0.74, 0.16) - 0.17 * liquidHill(reach, 0.5) + 0.16 * liquidHill(reach, 0.17);
    lens += 0.007 * sin(reach * 26.0 + uFlow * 5.0) * smoothstep(0.12, 0.3, reach) * (1.0 - smoothstep(0.5, 0.75, reach));
  }
  p.z = mix(p.z, lens, uListen);
  p.xy *= 1.0 + 0.12 * uListen;
  return p * uScale;
}

// The middle of a droplet. The drop takes them in to listen. The voice, and a touch, push them out.
vec3 liquidBead() {
  float angle = uOrbit * aBead.w + aBead.y * 6.2831853;
  float reach = 1.45 + 0.12 * sin(uFlow * 1.3 + aBead.y * 20.0) + 0.25 * uVoice + 0.6 * liquidDent();
  vec3 at = mix(reach, 0.4, uListen) * vec3(cos(angle), 0.0, sin(angle));
  at.xy = liquidTurn(at.xy, aBead.z);
  return at;
}
`

export const LIQUID_NORMAL = /* glsl */ `
vec3 objectNormal = position;
vec3 liquidAt;
vHollow = 0.0;
if (aBead.x > 0.0) {
  liquidAt = liquidBead() + aBead.x * (1.0 - uListen) * position;
} else {
  // The normal, from two more points of the surface close by.
  vec3 side = normalize(cross(abs(position.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), position));
  vec3 up = cross(position, side);
  liquidAt = liquidPoint(position);
  objectNormal = normalize(cross(
    liquidPoint(normalize(position + 0.006 * side)) - liquidAt,
    liquidPoint(normalize(position + 0.006 * up)) - liquidAt
  ));
  // The bottom of a fold sees mostly dark metal.
  vHollow = 0.6 * uThink * (1.0 - smoothstep(-0.9, 0.3, liquidFolds(position)));
}
`

export const LIQUID_POSITION = /* glsl */ `
vec3 transformed = liquidAt;
`

export const LIQUID_FRAGMENT_PARS = /* glsl */ `
uniform float uGlow;
uniform vec3 uDeep;
uniform vec3 uMid;
uniform vec3 uBright;
uniform vec3 uHot;
varying float vHollow;

// The film on the metal: its colour turns from ink through petrol and teal to aqua as the surface turns away.
vec3 liquidFilm(float facing) {
  float turn = 1.0 - facing;
  vec3 tone = mix(uDeep * 0.4 + 0.06, uMid * 0.8 + 0.03, smoothstep(0.1, 0.6, turn));
  return mix(tone, uBright, smoothstep(0.5, 0.92, turn));
}

// A rectangular lamp: 1 inside, soft at the edge.
float liquidLamp(vec2 at, vec2 from, vec2 to, vec2 blur) {
  vec2 inside = smoothstep(from - blur, from + blur, at) * (1.0 - smoothstep(to - blur, to + blur, at));
  return inside.x * inside.y;
}

// What the metal sees besides the scene: night over a teal sea, with two long lamps above and one at each side.
// r points to where the light comes from.
vec3 liquidStudio(vec3 r) {
  vec2 above = r.xz / max(r.y, 0.04);
  float key = liquidLamp(above, vec2(-2.0, 0.1), vec2(1.2, 0.95), vec2(0.7, 0.05)) * mix(1.0, 0.05, smoothstep(0.1, 1.0, above.y));
  float strip = liquidLamp(above, vec2(-3.4, -0.8), vec2(3.0, -0.55), vec2(1.2, 0.04));
  vec2 beside = r.yz / max(abs(r.x), 0.04);
  float side = liquidLamp(beside, vec2(-0.7, -1.7), vec2(1.1, -0.75), vec2(0.4, 0.06)) * (r.x < 0.0 ? 1.0 : 0.35);
  float sea = 1.0 - smoothstep(-0.03, 0.02, r.y);

  vec3 light = uHot * (1.9 * key + 1.3 * strip) * smoothstep(0.0, 0.12, r.y) + uBright * side;
  light += mix(uMid, uDeep, 0.3) * sea * (0.03 + 1.2 * exp(r.y * 5.0));
  light += uMid * 0.16 * (1.0 - smoothstep(-1.0, 0.1, r.z));
  return light;
}

// Dawn: a thin warm line where the sea meets the sky, on one side only.
vec3 liquidDawn(vec3 r) {
  return vec3(0.64, 0.24, 0.05) * exp(-abs(r.y - 0.02) * 26.0) * smoothstep(0.3, 0.95, r.x);
}

// Bends the brightest light over, so that highlights stay smooth and bloom stays quiet.
vec3 liquidShoulder(vec3 c) {
  return mix(c, 0.6 + 0.5 * (1.0 - exp(-(c - 0.6) / 0.5)), step(0.6, c));
}
`

/** The colour of the metal has to be there before the environment's light is added up. */
export const LIQUID_FILM = /* glsl */ `
// Never quite edge-on: the last degree would draw a dotted white line around everything.
float liquidFacing = clamp(dot(normal, normalize(vViewPosition)), 0.12, 1.0);
diffuseColor.rgb = liquidFilm(liquidFacing);
`

/** three makes a surface rougher where its normals change fast. The triangles here are so small that it shows as a pattern. */
export const LIQUID_ROUGHNESS = /* glsl */ `
#include <lights_physical_fragment>
material.roughness = roughnessFactor;
`

export const LIQUID_LIGHT = /* glsl */ `
vec3 liquidRay = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
vec3 liquidScene = radiance * 0.45 * smoothstep(-0.9, 0.15, liquidRay.y);
#ifdef USE_ENVMAP
  // The room dims its environment to a seventh, for the sake of its walls. A mirror needs more of it than that.
  liquidScene *= max(1.0, 0.7 / envMapIntensity);
#endif
vec3 liquidTint = F_Schlick(diffuseColor.rgb, 1.0, liquidFacing);
outgoingLight = (liquidScene + liquidStudio(liquidRay) * (0.6 + 0.5 * uGlow)) * liquidTint + liquidDawn(liquidRay);
outgoingLight = liquidShoulder(outgoingLight * (1.0 - vHollow));
#include <opaque_fragment>
`
