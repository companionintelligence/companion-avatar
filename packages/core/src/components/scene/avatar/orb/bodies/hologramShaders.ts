import { ORB_MAX_RINGS } from '../orbMotion'
import { ORB_OUTPUT, ORB_POINT_SIZE } from '../orbShaders'

/** What every part of her shares: how she holds herself, the light on her, and how a point is drawn. */
const FIGURE = /* glsl */ `
uniform float uFlow;
uniform float uOrbit;
uniform float uGlow;
uniform float uScale;
uniform float uVoice;
uniform float uListen;
uniform float uThink;
uniform float uSpeak;
uniform float uPoke;
uniform vec2 uRings[${ORB_MAX_RINGS}];
uniform sampler2D uSpectrum;
uniform sampler2D uWave;
uniform vec3 uDeep;
uniform vec3 uMid;
uniform vec3 uBright;
uniform vec3 uHot;
uniform mat3 uTurn;
uniform float uLean;
uniform vec3 uMouth;
${ORB_POINT_SIZE}

varying vec4 vColour;
varying float vSize;

const vec3 NECK = vec3(0.0, -0.105, -0.06);

float held;  // 1 for what moves with the head, 0 for the shoulders

vec3 pose(vec3 p) {
  held = smoothstep(-0.2, -0.09, p.y);
  p = mix(p, NECK + uTurn * (p - NECK), held);
  p.z += uLean * smoothstep(-0.4, 0.0, p.y);
  return p;
}

/** The camera, as she sees it. Her model matrix only moves, turns and scales evenly. */
vec3 viewer() {
  return (cameraPosition - modelMatrix[3].xyz) * mat3(modelMatrix) / dot(modelMatrix[0].xyz, modelMatrix[0].xyz);
}

/** 1 for a place that her head or neck hides. */
float hidden(vec3 p, vec3 eye) {
  vec3 size = vec3(0.066, 0.108, 0.088);
  vec3 from = (eye - vec3(0.0, 0.004, -0.05)) / size;
  vec3 way = (p - eye) / size;
  vec3 closest = from + way * clamp(-dot(from, way) / dot(way, way), 0.0, 1.0);
  float head = 1.0 - smoothstep(0.7, 1.0, dot(closest, closest));
  size = vec3(0.046, 0.09, 0.05);
  from = (eye - vec3(0.0, -0.15, -0.065)) / size;
  way = (p - eye) / size;
  closest = from + way * clamp(-dot(from, way) / dot(way, way), 0.0, 1.0);
  return max(head, 1.0 - smoothstep(0.7, 1.0, dot(closest, closest)));
}

/** Light that runs outward from the mouth with each syllable, and from the face when she is touched. */
float ripple(vec3 p) {
  float sum = 0.0;
  float away = distance(p, uMouth);
  for (int i = 0; i < ${ORB_MAX_RINGS}; i++) {
    float d = (away - uRings[i].x * 0.36) / 0.016;
    sum += uRings[i].y * (1.0 - uRings[i].x) * exp(-d * d);
  }
  return sum;
}

/** A band of light that moves slowly down over her. */
float scan(float y) {
  float d = y - mix(0.17, -0.3, fract(uFlow * 0.17));
  return 0.5 * exp(-d * d / 0.00002) + 0.5 * exp(-max(d, 0.0) / 0.03) * step(0.0, d);
}

vec3 wander(vec3 p, float t) {
  return vec3(
    sin(p.y * 31.0 + t) + sin(p.z * 23.0 - t * 1.3),
    sin(p.z * 29.0 + t * 1.1) + sin(p.x * 19.0 - t),
    sin(p.x * 27.0 + t * 0.9) + sin(p.y * 21.0 - t * 1.2)) * 0.5;
}

float random(float n) {
  return fract(sin(n * 12.9898) * 43758.5453);
}

/** Three nested rings around her crown, like the ones of the logo. */
vec3 orbit(float angle, float ring) {
  float r = 0.098 + 0.016 * ring;
  vec3 p = vec3(r * sin(angle), 0.0, r * cos(angle));
  float tilt = 0.42 + 0.1 * ring;
  p.yz = mat2(cos(tilt), sin(tilt), -sin(tilt), cos(tilt)) * p.yz;
  return p + vec3(0.0, 0.07 + 0.012 * ring, -0.045);
}

/** Draws the point: brighter ones are larger, and one too small to see is dimmed instead. */
void shine(vec3 p, float light, float metres, float shown) {
  vec3 colour = mix(uDeep, uMid, smoothstep(0.0, 0.3, light));
  colour = mix(colour, uBright, smoothstep(0.25, 0.7, light));
  colour = mix(colour, uHot, smoothstep(0.65, 1.15, light));
  vec4 view = viewMatrix * modelMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * view;
  float size = orbPointSize(length(modelMatrix[0].xyz) * metres, -view.z);
  float cover = min(1.0, size / 1.2);
  vSize = max(size, 1.2) + 1.0;
  gl_PointSize = vSize;
  float a = shown * cover * cover;
  vColour = vec4(colour * a, a);
}
`

export const HOLOGRAM_SKIN_VERTEX = /* glsl */ `
${FIGURE}
uniform vec3 uBoxMin;
uniform vec3 uBoxSize;
uniform float uRoom;
uniform float uReach[6];
uniform float uMien[6];

attribute vec3 aNormal;
attribute vec3 aLook;  // tone, openness, room
attribute vec3 aOpen;
attribute vec3 aWide;
attribute vec3 aRound;
attribute vec3 aBlink;
attribute vec3 aBrows;
attribute vec3 aSmile;

void main() {
  vec3 rest = uBoxMin + position * uBoxSize;
  vec3 p = rest
    + aOpen * uReach[0] * uMien[0] + aWide * uReach[1] * uMien[1] + aRound * uReach[2] * uMien[2]
    + aBlink * uReach[3] * uMien[3] + aBrows * uReach[4] * uMien[4] + aSmile * uReach[5] * uMien[5];
  p = pose(p);
  vec3 n = normalize(mix(aNormal, uTurn * aNormal, held));
  float seed = random(float(gl_VertexID) * 0.137 + 1.7);
  float other = random(float(gl_VertexID) * 0.311 + 5.3);

  // The voice: her shoulders ride on its spectrum, her face hardly.
  float band = texture2D(uSpectrum, vec2(min(0.95, abs(rest.x) / 0.14), 0.5)).r;
  p += n * (0.012 * band * (1.0 - held) + (uScale - 1.0) * 0.05 * (1.0 - 0.9 * held));

  // Her lower edge comes apart in sparks that drift up.
  float edge = clamp(max(smoothstep(0.07, 0.125, abs(rest.x)) * (1.0 - held), smoothstep(-0.17, -0.27, rest.y)), 0.0, 1.0) * (1.0 - 0.35 * uListen);
  float life = fract(seed + uFlow * (0.08 + 0.1 * other));
  p += edge * life * (n * 0.03 + vec3(0.0, 0.035, 0.0) + 0.012 * wander(p, uFlow + seed * 6.0));
  float shown = mix(1.0, (1.0 - edge) * 0.7 + 0.5 * edge * sin(3.14 * life) * step(0.72, other), smoothstep(0.0, 0.25, edge));

  // Thinking: her crown comes loose, circles her head and settles again.
  float loose = uThink * smoothstep(0.02, 0.11, rest.y + 0.5 * rest.x + 0.03 * other);
  float turn = fract(other + uOrbit * 0.09);
  float out_ = loose * smoothstep(0.0, 0.25, turn) * (1.0 - smoothstep(0.75, 1.0, turn));
  vec3 round_ = orbit(atan(rest.x, rest.z + 0.045) + (seed - 0.5) * 0.7 + uOrbit * (0.5 + 0.2 * seed), floor(seed * 2.999));
  p = mix(p, round_ + 0.004 * wander(p, seed * 40.0), out_);

  vec3 toViewer = normalize(viewer() - p);
  float facing = dot(n, toViewer);
  float wave = ripple(p);
  p += n * wave * mix(0.007, 0.0015, uSpeak);

  vec3 key = normalize(vec3(-0.5, 0.5, 0.8));
  float open = aLook.y * aLook.y;
  float tone = aLook.x * smoothstep(0.1, 0.75, aLook.x);
  float diffuse = max(0.0, 0.2 + 0.8 * dot(n, key));
  float fill = max(0.0, n.z) * 0.14 + max(0.0, dot(n, normalize(vec3(0.9, 0.0, 0.4)))) * 0.1;
  float gloss = pow(max(0.0, dot(reflect(-key, n), toViewer)), 16.0);
  float front = smoothstep(-0.05, 0.3, facing);
  float rim = pow(1.0 - clamp(facing, 0.0, 1.0), 3.0);
  float light = open * (tone * (0.02 + 0.95 * diffuse * diffuse + fill) + 0.28 * gloss * aLook.x + 0.45 * rim * tone);
  light = mix(0.03, light, front) * (0.75 + 0.3 * uGlow);
  light += front * (0.35 * scan(rest.y) + 0.5 * wave);
  light = mix(light, 0.55 + 0.4 * seed, out_);
  shown *= mix(1.0, 0.75, out_);

  float room = aLook.z * uRoom * mix(0.55, 1.0, clamp(1.6 * facing, 0.0, 1.0));
  // Keep both sides of the face readable. Project a warm bounce from the left
  // and a narrow cyan edge from the right in the original, undeformed space.
  float plane = smoothstep(-0.052, -0.008, rest.z);
  float skin = held * plane * front;
  float trace = 0.5 + 0.5 * cos(1500.0 * rest.y + 2.0 * uFlow);
  float gain = clamp(0.85 * light + 0.08 * skin, 0.0, 1.1);
  shine(p, gain, room * mix(0.7, 1.35, clamp(light, 0.0, 1.0)), shown * clamp(0.22 + 1.5 * light, 0.0, 1.0));
  vec3 rose = mix(vec3(0.084, 0.014, 0.21), vec3(1.0, 0.42, 0.48), gain);
  float keySide = smoothstep(-0.03, 0.046, -rest.x - 0.009 * n.x);
  vec3 pixel = mix(vColour.rgb, rose * vColour.a, skin * keySide * 0.91);
  float edgeLight = smoothstep(0.1, 0.98, n.x) * (0.24 + 0.6 * rim);
  pixel += vec3(0.05, 0.49, 0.69) * edgeLight * vColour.a;
  // Luminous traces fall away below the collar instead of crossing her lips.
  float grid = pow(max(0.0, sin(rest.x * 252.0 + rest.y * 53.0)), 18.0);
  pixel += vec3(0.15, 0.65, 0.88) * grid * (1.0 - held) * vColour.a;
  vColour.rgb = pixel * (0.91 + 0.12 * trace);
}
`

export const HOLOGRAM_HAIR_VERTEX = /* glsl */ `
${FIGURE}
uniform sampler2D uStrands;
uniform vec2 uStrandSize;  // nodes, strands

void main() {
  float strand = position.x;
  float seed = position.z;
  float along = fract(position.y + uFlow * (0.012 + 0.05 * uThink) * (0.6 + 0.8 * seed));

  // Between the four nearest nodes, on a smooth curve.
  float at = along * (uStrandSize.x - 1.0);
  int i = int(min(floor(at), uStrandSize.x - 2.0));
  float f = at - float(i);
  int last = int(uStrandSize.x) - 1;
  vec3 a = texelFetch(uStrands, ivec2(max(i - 1, 0), int(strand)), 0).xyz;
  vec3 b = texelFetch(uStrands, ivec2(i, int(strand)), 0).xyz;
  vec3 c = texelFetch(uStrands, ivec2(i + 1, int(strand)), 0).xyz;
  vec3 d = texelFetch(uStrands, ivec2(min(i + 2, last), int(strand)), 0).xyz;
  vec3 rest = 0.5 * (2.0 * b + (c - a) * f + (2.0 * a - 5.0 * b + 4.0 * c - d) * f * f + (3.0 * b - a - 3.0 * c + d) * f * f * f);
  vec3 along3 = normalize(0.5 * ((c - a) + 2.0 * (2.0 * a - 5.0 * b + 4.0 * c - d) * f + 3.0 * (3.0 * b - a - 3.0 * c + d) * f * f) + 1e-5);
  // A sloping bob. The projected strands turn in at the jaw on one side.
  float end = -0.118 - 0.245 * rest.x;
  float fringe = smoothstep(end - 0.012, end + 0.016, rest.y);
  rest.x += 0.011 * smoothstep(0.025, 0.105, rest.y);
  rest.x *= 1.0 - 0.12 * (1.0 - smoothstep(end, end + 0.052, rest.y));
  vec3 p = pose(rest);

  float tip = smoothstep(0.5, 1.0, along);
  float swing = tip * (0.006 + 0.004 * uThink);
  p += swing * wander(rest * 0.6, uFlow * 1.2 + seed);

  // Each strand hums with the voice, like a string.
  float hum = texture2D(uWave, vec2(fract(along * 1.5 + strand * 0.013), 0.5)).r - 0.5;
  p.x += sign(rest.x) * hum * 0.03 * smoothstep(0.1, 0.6, along);

  float life = fract(seed * 7.0 + uFlow * 0.12);
  float stray = tip * step(0.8, fract(seed * 31.0)) * (1.0 - 0.6 * uListen);
  p += stray * life * vec3(0.02 * sign(rest.x), 0.045, 0.01) + stray * 0.015 * life * wander(p, uFlow + seed * 9.0);

  vec3 eye = viewer();
  vec3 toViewer = normalize(eye - p);
  vec3 key = normalize(vec3(-0.45, 0.8, 0.5));
  float across = dot(along3, normalize(key + toViewer));
  float gloss = pow(sqrt(max(0.0, 1.0 - across * across)), 40.0);
  // Squares are products here: pow() is undefined for a number below 0. What hangs down is out of the light.
  float lengthwise = dot(along3, key);
  float soft = sqrt(max(0.0, 1.0 - lengthwise * lengthwise)) * smoothstep(-0.4, 0.0, lengthwise);
  float wave = ripple(p);
  float light = 0.12 + 0.2 * soft + 0.55 * gloss;
  light += 0.35 * pow(0.5 + 0.5 * sin(along * 9.0 - uFlow * 2.2 + strand * 2.4), 12.0);
  light *= (0.65 + 0.3 * uGlow) * mix(1.0, 0.4, smoothstep(-0.03, -0.12, rest.z));
  light += 0.2 * scan(rest.y) + 0.45 * wave;
  float dark = hidden(p, eye);
  float shown = mix(1.0, 0.06, dark) * (1.0 - 0.75 * tip * (1.0 - stray)) * mix(1.0, sin(3.14 * life), stray);
  shine(p, light, 0.0013 + 0.0008 * light, fringe * shown * clamp(0.27 + 1.2 * light, 0.0, 1.0));
  vec3 fibre = mix(vec3(0.98, 0.09, 0.42), vec3(0.005, 0.78, 1.0), smoothstep(-0.09, 0.065, rest.x));
  float ribbon = pow(0.5 + 0.5 * sin(strand * 14.1), 6.0);
  vColour.rgb = vColour.rgb * 0.47 + fibre * vColour.a * (0.14 + 0.83 * light + 0.37 * ribbon);
}
`

export const HOLOGRAM_EYE_VERTEX = /* glsl */ `
${FIGURE}
uniform vec3 uEye;        // the centre of her left eye
uniform vec2 uGaze;       // yaw and pitch
uniform vec2 uLids;       // the corners of the lids, from the nose outwards
uniform vec4 uLidCurves;  // high: at the corners and its rise; low: the same
uniform float uShut;

attribute vec2 aPart;     // 0 white, 1 to 3 the rings of the iris, 4 the catch light, 5 the lashes; and the side

float lid(vec2 curve, float x) {
  float s = 2.0 * (x - uLids.x) / (uLids.y - uLids.x) - 1.0;
  return curve.x + curve.y * (1.0 - s * s);
}

void main() {
  float side = aPart.y;
  float kind = aPart.x;
  float light = 0.1;
  float shown = 1.0;
  float metres = 0.0009;
  vec3 p;
  if (kind > 4.5) {
    float x = mix(uLids.x, uLids.y + 0.002, position.x);
    float y = mix(lid(uLidCurves.xy, x), lid(uLidCurves.zw, x), uShut);
    float aside = x - uEye.x;
    p = vec3(x, y + 0.0004 + position.y * 0.0014, uEye.z + sqrt(max(0.0, 0.00025 - aside * aside)) + 0.0012);
    p.x *= side;
    metres = 0.0021;
  } else {
    vec2 way = vec2(position.x * cos(position.y), position.x * sin(position.y));
    vec2 look = uGaze * vec2(side, 1.0);
    if (kind > 3.5) look = look * 0.8 + vec2(-0.13 * side, 0.15);
    vec3 dir = normalize(vec3(way, 1.0 - 0.5 * dot(way, way)));
    dir.yz = mat2(cos(look.y), sin(look.y), -sin(look.y), cos(look.y)) * dir.yz;
    dir.xz = mat2(cos(look.x), -sin(look.x), sin(look.x), cos(look.x)) * dir.xz;
    p = vec3(uEye.xy, uEye.z) + dir * 0.0155;
    float low = lid(uLidCurves.zw, p.x);
    float high = mix(lid(uLidCurves.xy, p.x), low, uShut);
    shown = smoothstep(0.0, 0.0006, high - p.y) * smoothstep(0.0, 0.0006, p.y - low);
    p.x *= side;
  }
  p = pose(p);
  if (kind < 0.5) { light = 0.42; metres = 0.0011; }
  else if (kind < 1.5) { light = 0.3; metres = 0.0011; }
  else if (kind < 2.5) { light = 0.55; metres = 0.0012; }
  else if (kind < 3.5) { light = 0.85; metres = 0.0012; }
  else if (kind < 4.5) { light = 1.6; metres = 0.0024; }
  vec3 eye = viewer();
  shown *= smoothstep(0.0, 0.3, dot(normalize(eye - p), uTurn * vec3(0.2 * side, 0.0, 1.0)));
  shine(p, light, metres, shown);
  if (kind > 1.5 && kind < 4.5)
    vColour.rgb = mix(vec3(0.025, 0.43, 0.98), vec3(0.55, 1.0, 1.0), smoothstep(0.4, 1.15, light)) * vColour.a;
  if (kind > 4.5) vColour = vec4(0.0008, 0.004, 0.006, 0.9) * vColour.a;
}
`

export const HOLOGRAM_POINT_FRAGMENT = /* glsl */ `
uniform float uOpacity;

varying vec4 vColour;
varying float vSize;

void main() {
  // The edge of the dot is one pixel wide at any size.
  float inside = clamp(vSize * (0.5 - length(gl_PointCoord - 0.5)), 0.0, 1.0);
  gl_FragColor = vColour * (inside * uOpacity);
  ${ORB_OUTPUT}
}
`

export const HOLOGRAM_VEIL_VERTEX = /* glsl */ `
${FIGURE}
uniform vec3 uBoxMin;
uniform vec3 uBoxSize;
uniform float uReach[6];
uniform float uMien[6];

attribute vec3 aNormal;
attribute vec3 aOpen;

void main() {
  vec3 rest = uBoxMin + position * uBoxSize;
  vec3 p = pose(rest + aOpen * uReach[0] * uMien[0]);
  vec3 n = normalize(mix(aNormal, uTurn * aNormal, held));
  float facing = abs(dot(n, normalize(viewer() - p)));
  float edge = max(smoothstep(0.05, 0.1, abs(rest.x)) * (1.0 - held), smoothstep(-0.1, -0.2, rest.y));
  vColour = vec4(uDeep * 0.25, smoothstep(0.05, 0.6, facing) * (1.0 - edge));
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
}
`

export const HOLOGRAM_VEIL_FRAGMENT = /* glsl */ `
uniform float uOpacity;
uniform float uVeil;

varying vec4 vColour;

void main() {
  float a = vColour.a * uVeil * uOpacity;
  gl_FragColor = vec4(vColour.rgb * a, a);
  ${ORB_OUTPUT}
}
`
