/**
 * GLSL for the Swarm: one body made of tens of thousands of birds.
 *
 * Nothing is simulated. A bird has a fixed seat in the flock, and its place is a pure function of that seat and of the
 * shell's phases. Two shapes share the seats, and the birds cross from one to the other when the conversation changes:
 *
 * - the cup, at rest, listening and speaking: streams rise from a wisp of a tail, turn over a rim and sink into a throat
 *   with a warm light in it. The mouth is the creature's front: it turns, opens, and sends the voice out over the rim;
 * - the shoals, while it thinks: two strands chase each other around the light.
 *
 * The birds are opaque dots that write depth, so near ones hide far ones without sorting, and the picture is the same
 * whether the screen blends in linear light (a desktop) or not (a phone).
 */

import { ORB_OUTPUT, ORB_POINT_SIZE } from '../orbShaders'
import { TRAIL_LENGTH } from '../voiceTrail'

/** The pose of the body, shared by the birds and the light in the throat. */
const BODY = /* glsl */ `
uniform float uFlow;
uniform float uOrbit;
uniform float uScale;
uniform float uListen;
uniform float uThink;
uniform float uSpeak;
uniform vec2 uHead; // where the mouth points: yaw and pitch, radians
uniform vec2 uTail; // the same for the tail, which comes after

const float PI = 3.14159265;
const float TAU = 6.2831853;
const float BEND = 1.6; // how far the stem curls from the tail to the mouth, radians
const vec3 MIDDLE = vec3(0.0, 0.03, 0.045);

vec2 spin(vec2 v, float angle) {
  float c = cos(angle);
  float s = sin(angle);
  return vec2(c * v.x + s * v.y, c * v.y - s * v.x);
}

// Point v the way the body looks at height t: 0 is the tail, 1 the rim.
vec3 turned(vec3 v, float t) {
  vec2 look = mix(uTail, uHead, smoothstep(0.05, 0.7, t));
  v.yz = spin(v.yz, -look.y);
  v.xz = spin(v.xz, look.x);
  return v;
}

vec3 stem(float t, float size) {
  float curl = BEND * (1.0 - t);
  return -size / BEND * vec3(0.0, 1.0 - cos(curl), sin(curl));
}

// The light sits in the throat, and in the middle of the shoals while they circle.
vec3 heartAt() {
  vec3 throat = turned(stem(0.62, 0.23), 0.62) + MIDDLE;
  return mix(throat, vec3(0.0), uThink) * mix(1.0, uScale, 0.35);
}
`

export const SWARM_VERTEX = /* glsl */ `
// position is a seat, not a place. x: along the stream, 0..1. y: around the body, 0..1. z: off the surface, -2..2.
attribute vec2 aBird; // random numbers: its lane's, and its own

uniform float uGlow;
uniform float uPoke;
uniform float uOpacity;
uniform vec4 uNow; // the voice now: low, middle, high, whole
uniform sampler2D uSpectrum;
uniform sampler2D uTrail;
uniform vec3 uDeep;
uniform vec3 uMid;
uniform vec3 uBright;
uniform vec3 uHot;
uniform vec3 uLive;
uniform float uGrain;
${BODY}
${ORB_POINT_SIZE}

varying vec4 vColour;

const float STREAMS = 17.0;
const float RIM = 0.42; // the part of a stream that is on the outside, from the tail to the rim

struct Seat {
  vec3 at;
  vec3 normal;
  float light; // added to the light it catches
  float shade; // what the body's own shadow leaves of it
  float live;  // how much of the voice it carries
  float ends;  // 0 where a stream begins and ends
};

// A smooth field that moves the flock as one. It costs six sines, where a noise function costs dozens of hashes.
vec3 drift(vec3 p, float t) {
  vec3 q = p;
  q += 0.6 * sin(q.yzx * 1.7 + vec3(t, 1.3 * t + 2.0, 0.7 * t + 4.0));
  q += 0.35 * sin(q.zxy * 3.1 + vec3(1.1 * t + 1.0, 0.9 * t, 1.4 * t + 5.0));
  return q - p;
}

Seat cupSeat(float lane) {
  float u = fract(position.x + uFlow * 0.03);
  float inside = step(RIM, u);
  // Height on the body: from the tail (0) up to the rim (1), then down the inside to the throat.
  float t = mix(pow(u / RIM, 0.62), 0.45 + 0.55 * sqrt((1.0 - u) / (1.0 - RIM)), inside);
  float low = (1.0 - t) * (1.0 - inside);

  // At rest it swims like a jellyfish: the mouth closes, and the squeeze runs down to the tail.
  float squeeze = pow(0.5 + 0.5 * sin(2.4 * uFlow - 2.2 * low), 2.0);
  float calm = 1.0 - max(uListen, uSpeak);
  float open = 0.33 - 0.15 * squeeze * calm + 0.53 * uListen + (0.37 + 0.3 * uNow.w) * uSpeak;

  // The birds gather in streams, closer the calmer it is, and each stream ends in a wisp.
  float stream = position.y * STREAMS;
  float which = floor(stream);
  float ownStream = fract(sin(which * 12.9898 + 4.0) * 43758.5453);
  float offMiddle = fract(stream) - 0.5;
  float gather = (0.35 + 0.5 * ownStream) * (1.0 - 0.8 * smoothstep(0.3, 1.0, open));
  gather = max(gather, 0.93 * smoothstep(0.35, 0.8, low));
  float angle = (stream - gather * offMiddle) / STREAMS * TAU + mix(5.0, 3.4, open) * (RIM - u) + 0.1 * uFlow;
  float crest = 0.5 + 0.5 * cos(TAU * offMiddle);

  float bud = 0.074 * pow(sin(0.8 * PI * pow(t, 1.5) + 0.05), 1.2);
  float dish = 0.009 + 0.018 * t * t + 0.047 * pow(t, 5.0);
  float petal = 0.6 * sin(2.0 * angle + uFlow * 0.4) + 0.4 * sin(3.0 * angle - uFlow * 0.3 + 1.3);
  float radius = mix(bud, dish, open);
  radius *= 1.0 + 0.09 * petal * t * t * (1.0 - 0.5 * uSpeak) + 0.07 * (crest - 0.5) * (1.0 - open);

  // The voice leaves the throat and runs out over the rim: the rim shows what was said a moment ago.
  float delay = 0.55 * (mix(1.0 - t, t - 0.45, inside) + 0.1 * lane);
  float said = texture2D(uTrail, vec2((uFlow - delay) / ${TRAIL_LENGTH.toFixed(2)}, 0.5)).a * uSpeak;
  // Each part of the rim answers its own band, low at the chin and high at the brow. Left mirrors right.
  float height = clamp(0.5 + 0.5 * sin(angle) + 0.35 * (lane - 0.5), 0.0, 1.0);
  float band = texture2D(uSpectrum, vec2(mix(0.16, 0.92, height), 0.5)).r * uSpeak;
  float lip = pow(t, 5.0);
  radius += lip * (0.02 * said + 0.018 * band * band);
  radius += position.z * (0.0015 + 0.003 * t) - 0.004 * inside * (1.0 - t * t);

  float size = mix(0.27, 0.2, open);
  float curl = BEND * (1.0 - t);
  vec3 ahead = vec3(0.0, sin(curl), cos(curl));
  vec3 outward = vec3(cos(angle), sin(angle) * cos(curl), -sin(angle) * sin(curl));

  Seat seat;
  seat.at = stem(t, size) + max(radius, 0.0) * outward;
  seat.at += ahead * (0.012 * petal * pow(t, 4.0) + 0.02 * said * inside);
  seat.at += 0.008 * drift(seat.at * 13.0, uFlow * 0.5) * (1.0 - 0.65 * t);
  // The wisps of the tail each go their own way.
  seat.at += 0.05 * low * low * drift(vec3(ownStream * 9.0, which, 2.2 * low), uFlow * 0.45 - 1.5 * low);
  seat.at.x += 0.06 * low * low * sin(uFlow * 0.7 - low * 2.5);
  seat.at = turned(seat.at, t) + MIDDLE;
  seat.normal = normalize(outward - ahead * mix(0.3, 0.3 + 2.5 * t * t * t, open)) * (1.0 - 2.0 * inside);
  seat.normal = turned(seat.normal, t);

  // While it listens, thin rings of light sink into the throat.
  float ripple = pow(0.5 + 0.5 * sin(22.0 * u - 4.0 * uFlow), 10.0) * inside * uListen;
  seat.light = 0.25 * (crest - 0.6) * (1.0 - open) + 0.15 * low + 0.45 * ripple;
  seat.shade = mix(1.0, 0.25 + 0.75 * smoothstep(0.47, 0.62, t), inside);
  seat.live = 0.9 * said * inside + 0.5 * band * band * lip;
  seat.ends = smoothstep(0.0, 0.05, u) * smoothstep(1.0, 0.97, u);
  return seat;
}

// Two strands, each broad behind its head and fine at the tail, on two circles that cross.
Seat shoalSeat(float lane) {
  float along = fract(position.x + uFlow * 0.02);
  float second = step(0.5, position.y);
  float side = fract(2.0 * position.y) * TAU;
  vec2 oval = vec2(cos(side), sin(side));
  float broad = sqrt(along) * pow(1.0 - along, 0.8);
  float twist = 2.6 * along + 0.25 * uOrbit + 1.3 * second;
  vec2 cut = spin(oval * vec2(0.036, 0.013) * (broad + 0.03) * (1.0 + 0.2 * position.z), twist);
  vec2 cutNormal = spin(oval * vec2(0.36, 1.0), twist);
  float loose = along * along * (lane - 0.5);

  float course = 0.8 * uOrbit + PI * second - 5.6 * along;
  vec3 outward = vec3(cos(course), sin(course), 0.0);
  Seat seat;
  seat.at = outward * (mix(0.084, 0.072, second) + cut.x + 0.03 * loose) + vec3(0.0, 0.0, cut.y + 0.04 * loose);
  seat.normal = normalize(outward * cutNormal.x + vec3(0.0, 0.0, cutNormal.y));
  // The circles lean two ways, and never so far that they hide the light.
  float lean = 2.2 * second + 0.12 * uOrbit;
  float tilt = 0.95 + 0.12 * sin(0.3 * uOrbit + second);
  seat.at.xy = spin(seat.at.xy, lean);
  seat.at.yz = spin(seat.at.yz, tilt);
  seat.at.xy = spin(seat.at.xy, -lean);
  seat.normal.xy = spin(seat.normal.xy, lean);
  seat.normal.yz = spin(seat.normal.yz, tilt);
  seat.normal.xy = spin(seat.normal.xy, -lean);
  seat.at += 0.006 * (0.4 + along) * drift(seat.at * 13.0, uFlow * 0.4);

  float pulse = pow(0.5 + 0.5 * sin(12.0 * along - 1.3 * uFlow), 6.0);
  seat.light = 0.42 * (1.0 - along) * (1.0 - along) - 0.12 + 0.3 * pulse;
  seat.shade = 1.0;
  seat.live = 0.0;
  seat.ends = smoothstep(0.0, 0.01, along) * smoothstep(1.0, 0.94, along);
  return seat;
}

void main() {
  float lane = aBird.x;
  float own = aBird.y;
  Seat cup = cupSeat(lane);
  Seat shoal = shoalSeat(lane);
  // Every bird leaves for the other shape at its own moment.
  float think = smoothstep(0.5 * own, 0.5 * own + 0.5, uThink);
  vec3 p = mix(cup.at, shoal.at, think);
  vec3 normal = mix(cup.normal, shoal.normal, think);
  float ends = mix(cup.ends, shoal.ends, think);

  // A touch startles the flock: it bursts and gathers again. uPoke falls from 1 to 0, and the burst is 0 at both ends.
  float burst = 6.75 * uPoke * uPoke * (1.0 - uPoke);
  p += burst * (0.03 * (0.3 + own) * normalize(p + 1e-4) + 0.012 * drift(p * 30.0 + own * 20.0, uFlow));
  // A few birds fly apart from the rest.
  if (own < 0.02) p += 0.05 * drift(p * 9.0 + own * 400.0, uFlow * 0.4);

  vec3 toHeart = heartAt() - p;
  float warmth = exp(-dot(toHeart, toHeart) / 0.0016) * (0.65 + 0.35 * dot(normal, normalize(toHeart)));
  p *= mix(1.0, uScale, 0.35);

  vec4 view = modelViewMatrix * vec4(p, 1.0);
  float size = length(modelMatrix[0].xyz);
  float near = clamp(0.5 + 0.5 * (view.z - modelViewMatrix[3].z) / (0.09 * size), 0.0, 1.0);

  // Waves of density roll through the flock, as they do through starlings.
  float roll = sin(9.0 * position.x + 2.0 * sin(TAU * position.y) - 0.8 * uFlow) + 0.6 * sin(3.0 * TAU * position.y + 9.0 * position.x - 0.4 * uFlow);
  float dense = mix(smoothstep(-1.1, 1.2, roll), 0.6, think);

  float light = 0.5 * max(dot(normal, vec3(-0.485, 0.728, 0.485)), 0.0) + 0.25 * near + 0.22 * (lane - 0.5) + 0.16 * dense;
  light = (light + mix(cup.light, shoal.light, think)) * (0.7 + 0.3 * uGlow) + warmth;
  light *= mix(cup.shade, shoal.shade, think);
  vec3 colour = mix(uDeep * 0.45, uDeep, smoothstep(-0.1, 0.22, light));
  colour = mix(colour, uMid, smoothstep(0.15, 0.48, light));
  colour = mix(colour, uBright, smoothstep(0.42, 0.78, light));
  colour = mix(colour, uHot, smoothstep(0.78, 1.25, light));
  float live = clamp(mix(cup.live, shoal.live, think) + 0.6 * uPoke, 0.0, 1.0);
  colour = mix(colour, mix(uLive, uHot, 0.5 * live), 0.85 * live);
  vColour = vec4(colour, uOpacity * ends);

  gl_Position = projectionMatrix * view;
  float metres = size * uGrain * mix(0.75, 1.3, own * own) * mix(0.62, 1.25, dense) * (0.4 + 0.6 * ends) * (1.0 + 0.4 * live);
  gl_PointSize = max(1.0, orbPointSize(metres, -view.z));
}
`

export const SWARM_FRAGMENT = /* glsl */ `
varying vec4 vColour;

void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  // The corners must not write depth, or they would cut squares out of the light behind them.
  if (d > 1.0) discard;
  gl_FragColor = vec4(vColour.rgb, 1.0);
  ${ORB_OUTPUT}
  gl_FragColor *= (1.0 - smoothstep(0.6, 1.0, d)) * vColour.a;
}
`

export const SWARM_HEART_VERTEX = /* glsl */ `
${BODY}
varying vec2 vAt;

void main() {
  vAt = position.xy * 2.0;
  vec4 view = modelViewMatrix * vec4(heartAt(), 1.0);
  view.xy += position.xy * length(modelMatrix[0].xyz) * 0.24;
  gl_Position = projectionMatrix * view;
}
`

/** The light: a white core in an amber glow. Its alpha keeps up with its colour, so it is amber on a white page too. */
export const SWARM_HEART_FRAGMENT = /* glsl */ `
uniform float uFlow;
uniform float uGlow;
uniform float uOpacity;
uniform float uThink;
uniform float uSpeak;
uniform vec4 uNow;
uniform vec3 uHeart;
varying vec2 vAt;

void main() {
  float d2 = dot(vAt, vAt);
  float beat = 0.75 + 0.25 * uGlow + 0.7 * uNow.w * uSpeak + 0.2 * uThink * sin(3.0 * uFlow);
  float edge = max(0.0, 1.0 - d2);
  float core = min(1.0, exp(-d2 * 900.0 / beat) * 1.3 * beat);
  float glow = min(0.92, (0.8 * exp(-d2 * 90.0 / beat) + 0.12 * exp(-d2 * 14.0)) * edge * beat);
  gl_FragColor = vec4(mix(uHeart, vec3(1.0, 0.97, 0.9), core), 1.0);
  ${ORB_OUTPUT}
  gl_FragColor *= max(core, glow) * uOpacity;
}
`
