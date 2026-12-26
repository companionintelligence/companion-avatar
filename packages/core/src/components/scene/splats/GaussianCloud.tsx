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
  Vector3,
  Vector4
} from 'three'
import type { Splats } from './gaussian'
import { depthOrder, type Expression } from './depthOrder'

// Project the three oriented standard deviations through the local derivative of perspective.
// The two eigenvectors of the resulting covariance give the axes of the screen-space ellipse.
const vertexShader = /* glsl */ `
attribute float splatId;
uniform sampler2D source;
uniform sampler2D tint;
uniform vec4 viewport;
#ifdef EXPRESSIVE
uniform vec3 weights;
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
  center += weights.x * texelFetch(source, p + ivec2(0,3), 0).xyz
          + weights.y * texelFetch(source, p + ivec2(0,4), 0).xyz
          + weights.z * texelFetch(source, p + ivec2(0,5), 0).xyz;
  #endif
  vec4 view = modelViewMatrix * vec4(center, 1.);
  vec4 clip = projectionMatrix * view;
  paint = texelFetch(tint, uv0, 0);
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

function createCloud(data: Splats, deltas?: Float32Array) {
  const { count, centers, scales, rotations, colors } = data
  const order = depthOrder(data, deltas)
  const width = Math.min(count, 2048)
  const height = Math.ceil(count / width)
  const rows = deltas ? 6 : 3
  const pixels = new Float32Array(width * height * rows * 4)
  const line = width * 4
  for (let i = 0; i < count; i++) {
    const k = Math.floor(i / width) * line * rows + (i % width) * 4
    for (let j = 0; j < 3; j++) {
      pixels[k + j] = centers[3 * i + j]
      pixels[k + line + j] = scales[3 * i + j]
      if (deltas) for (let f = 0; f < 3; f++) pixels[k + (3 + f) * line + j] = deltas[3 * (f * count + i) + j]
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
  const weights = new Vector3()
  const viewport = new Vector4()
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    defines: { WIDTH: width, ROWS: rows, ...(deltas ? { EXPRESSIVE: 1 } : {}) },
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
      if (face) weights.set(face.jaw, face.blink, face.smile)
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

/** WebGL2 only. Disposing a local file frees all its textures without a URL, worker or loader cache. */
export function GaussianCloud({ data, face }: { data: Splats; face?: Expression }) {
  const cloud = useMemo(() => createCloud(data, face?.deltas), [data, face?.deltas])
  useFrame(({ camera }) => cloud.update(camera.matrixWorldInverse, face))
  useEffect(() => () => cloud.dispose(), [cloud])
  return <primitive object={cloud.mesh} renderOrder={face ? 10 : -1} dispose={null} />
}
