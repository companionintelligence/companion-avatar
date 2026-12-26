import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import {
  DataTexture,
  DynamicDrawUsage,
  Float32BufferAttribute,
  FloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix4,
  Mesh,
  RGBAFormat,
  ShaderMaterial,
  Vector4
} from 'three'
import type { Splats } from './gaussian'
import { depthOrder, writeWeights, type Expression } from './depthOrder'

// Project the three oriented standard deviations through the local derivative of perspective.
// The two eigenvectors of the resulting covariance give the axes of the screen-space ellipse.
const vertexShader = /* glsl */ `
attribute float splatId;
uniform sampler2D source;
uniform sampler2D tint;
uniform vec4 viewport;
#ifdef EXPRESSIVE
uniform float weights[CHANNELS];
#endif
varying vec2 sigma;
varying vec4 paint;

vec3 orient(vec3 v, vec4 q) {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

void main() {
  int id = int(splatId);
  ivec2 uv0 = ivec2(id % WIDTH, id / WIDTH);
  ivec2 p = ivec2(uv0.x, uv0.y * ROWS);
  vec3 center = texelFetch(source, p, 0).xyz;
  vec3 scale = texelFetch(source, p + ivec2(0,1), 0).xyz;
  vec4 q = texelFetch(source, p + ivec2(0,2), 0);
  #ifdef EXPRESSIVE
  for (int i = 0; i < CHANNELS; ++i) {
    if (weights[i] != 0.) center += weights[i] * texelFetch(source, p + ivec2(0,3 + i), 0).xyz;
  }
  #endif
  vec4 view = modelViewMatrix * vec4(center, 1.);
  vec4 clip = projectionMatrix * view;
  paint = texelFetch(tint, uv0, 0);
  #ifdef MOUTH_START
  if (id >= MOUTH_START) paint.a *= smoothstep(.02, .29, weights[0]);
  #endif
  gl_Position = vec4(2., 2., 2., 1.);
  if (clip.w <= 0. || abs(clip.z) > clip.w || paint.a < 0.003) return;

  mat3 basis = mat3(modelViewMatrix) * mat3(
    orient(vec3(scale.x,0.,0.), q), orient(vec3(0.,scale.y,0.), q), orient(vec3(0.,0.,scale.z), q));
  vec2 k = .5 * viewport.zw * vec2(projectionMatrix[0][0], projectionMatrix[1][1]) / clip.w;
  vec3 u = vec3(k.x, 0., k.x * view.x / clip.w) * basis;
  vec3 v = vec3(0., k.y, k.y * view.y / clip.w) * basis;
  float a = dot(u,u) + .3;
  float b = dot(u,v);
  float c = dot(v,v) + .3;
  float spread = length(vec2(.5 * (a - c), b));
  float theta = spread < .000001 ? 0. : .5 * atan(2. * b, a - c);
  vec2 major = vec2(cos(theta), sin(theta));
  vec2 radius = sqrt(clamp(.5 * (a + c) + vec2(spread, -spread), .3, 262144.));
  sigma = position.xy * 3.;
  vec2 pixel = mat2(major, vec2(-major.y, major.x)) * (sigma * radius);
  clip.xy += 2. * pixel * clip.w / viewport.zw;
  gl_Position = clip;
}`

const fragmentShader = /* glsl */ `
varying vec2 sigma;
varying vec4 paint;
void main() {
  float d2 = dot(sigma, sigma);
  float alpha = paint.a * exp(-.5 * d2);
  if (d2 > 9. || alpha < .003) discard;
  gl_FragColor = vec4(sRGBTransferEOTF(paint).rgb, alpha);
  #include <colorspace_fragment>
}`

function createCloud(data: Splats, deltas?: Float32Array, mouthStart?: number) {
  const { count, centers, scales, rotations, colors } = data
  const order = depthOrder(data, deltas)
  const width = Math.min(count, 2048)
  const height = Math.ceil(count / width)
  const channels = deltas ? deltas.length / (3 * count) : 0
  const rows = 3 + channels
  const pixels = new Float32Array(width * height * rows * 4)
  const line = width * 4
  for (let i = 0; i < count; i++) {
    const k = Math.floor(i / width) * line * rows + (i % width) * 4
    for (let j = 0; j < 3; j++) {
      pixels[k + j] = centers[3 * i + j]
      pixels[k + line + j] = scales[3 * i + j]
      if (deltas) for (let f = 0; f < channels; f++) pixels[k + (3 + f) * line + j] = deltas[3 * (f * count + i) + j]
    }
    for (let j = 0; j < 4; j++) pixels[k + 2 * line + j] = rotations[4 * i + j]
  }
  const source = new DataTexture(pixels, width, height * rows, RGBAFormat, FloatType)
  const rgba = new Uint8Array(width * height * 4)
  rgba.set(colors)
  const tint = new DataTexture(rgba, width, height)
  source.needsUpdate = tint.needsUpdate = true

  const geometry = new InstancedBufferGeometry()
  const indices = new InstancedBufferAttribute(order.indices, 1).setUsage(DynamicDrawUsage)
  geometry.setAttribute('splatId', indices)
  geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  geometry.instanceCount = count
  const weights = new Float32Array(channels)
  const viewport = new Vector4()
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    defines: {
      WIDTH: width,
      ROWS: rows,
      ...(deltas ? { EXPRESSIVE: 1, CHANNELS: channels } : {}),
      ...(mouthStart ? { MOUTH_START: mouthStart } : {})
    },
    uniforms: {
      source: { value: source },
      tint: { value: tint },
      weights: { value: weights },
      viewport: { value: viewport }
    },
    transparent: true,
    depthTest: true,
    depthWrite: false,
    toneMapped: false
  })
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.raycast = () => {}
  mesh.onBeforeRender = (renderer) => {
    renderer.getCurrentViewport(viewport)
    material.uniformsNeedUpdate = true
  }
  const view = new Matrix4()
  return {
    mesh,
    update(cameraInverse: Matrix4, face?: Expression) {
      mesh.updateWorldMatrix(true, false)
      const m = view.multiplyMatrices(cameraInverse, mesh.matrixWorld).elements
      writeWeights(weights, face)
      if (order.update(m[2], m[6], m[10], face)) indices.needsUpdate = true
    },
    dispose() {
      source.dispose()
      tint.dispose()
      geometry.dispose()
      material.dispose()
    }
  }
}

/** Single-view capture leaves a hole behind the teeth once the jaw opens. Fit a
 * dark inner surface behind the lips, anchored to the press (or legacy smile) field.
 * Its depth hides the back of the neck while leaving nearer teeth and lips visible. */
function mouthInterior(data: Splats, deltas?: Float32Array) {
  const { count, centers } = data
  if (!deltas) return null
  const span = 3 * count
  const field = deltas.length === 12 * span ? 3 : 2
  let x = 0,
    y = 0,
    z = 0,
    total = 0
  for (let k = 0; k < span; k += 3) {
    const i = field * span + k
    const weight = deltas[i] ** 2 + deltas[i + 1] ** 2 + deltas[i + 2] ** 2
    x += weight * centers[k]
    y += weight * centers[k + 1]
    z += weight * centers[k + 2]
    total += weight
  }
  if (!total) return null
  const added = 25
  const size = count + added
  const positions = new Float32Array(size * 3)
  positions.set(centers)
  const scales = new Float32Array(size * 3)
  scales.set(data.scales)
  const rotations = new Float32Array(size * 4)
  rotations.set(data.rotations)
  const colors = new Uint8Array(size * 4)
  colors.set(data.colors)
  const channels = deltas.length / span
  const motion = new Float32Array(size * 3 * channels)
  for (let i = 0; i < channels; i++) {
    motion.set(deltas.subarray(i * span, (i + 1) * span), i * size * 3)
  }
  for (let i = 0; i < added; i++) {
    const k = count + i
    const row = Math.floor(i / 5)
    positions.set([x / total + ((i % 5) - 2) * 0.006, y / total + (row - 2) * 0.004, z / total - 0.023], k * 3)
    colors.set(row <= 1 ? [99, 39, 53, 255] : [47, 14, 20, 255], k * 4)
    rotations[k * 4 + 3] = 1
    scales.set([0.005, 0.0045, 0.002], k * 3)
    motion[k * 3 + 1] = -0.019
  }
  return createCloud({ count: size, centers: positions, scales, rotations, colors }, motion, count)
}

/** WebGL2 only. Disposing a local file frees all its textures without a URL, worker or loader cache. */
export function GaussianCloud({ data, face }: { data: Splats; face?: Expression }) {
  const cloud = useMemo(
    () => mouthInterior(data, face?.deltas) ?? createCloud(data, face?.deltas),
    [data, face?.deltas]
  )
  useFrame(({ camera }) => cloud.update(camera.matrixWorldInverse, face))
  useEffect(() => () => cloud.dispose(), [cloud])
  return <primitive object={cloud.mesh} renderOrder={face ? 10 : -1} dispose={null} />
}
