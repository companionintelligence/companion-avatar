// Build-time only. Decode the same June rig and clips as the Bay 07 scene.
// All mesh coordinates are in meters. No exporter or model runs on the headset.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
const app = fileURLToPath(new URL('../', import.meta.url))
const out = resolve(process.argv[2])
mkdirSync(out, { recursive: true })
const assets = join(app, '../../assets')
const bytes = readFileSync(join(assets, 'avatars/rocketbox/Female_Adult_07.mid.glb'))
const data = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString())
const bin = 28 + bytes.readUInt32LE(12)
const parse = async (b) =>
  new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(b).buffer, '')
// GLTFLoader needs a DOM image decoder. Retain original WebP bytes for ImageIO instead.
globalThis.self = globalThis
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 })
globalThis.ProgressEvent ??= class {}
const { scene } = await parse(bytes)
const { animations } = await parse(readFileSync(join(assets, 'animations/rocketbox/rocketbox-anims-female.glb')))
scene.updateMatrixWorld(true)
const meshes = []
scene.traverse((o) => {
  if (o.isSkinnedMesh) meshes.push(o)
})
const bones = meshes[0].skeleton.bones
const joints = bones.map((b, i) => {
  const parent = bones.indexOf(b.parent)
  assert.ok(i === 0 ? parent === -1 : parent >= 0 && parent < i)
  assert.ok(b.scale.distanceTo(new T.Vector3(1, 1, 1)) < 0.0001)
  return { name: b.name, parent, rest: [...b.position.toArray(), ...b.quaternion.toArray()] }
})
const pack = (a) => {
  assert.ok(a.every(Number.isFinite))
  return Buffer.from(new Float32Array(a).buffer).toString('base64')
}
const parts = meshes.map((mesh) => {
  const g = mesh.geometry
  const { position, normal, uv, skinIndex, skinWeight } = g.attributes
  assert.deepEqual(
    mesh.skeleton.bones.map((b) => b.name),
    bones.map((b) => b.name)
  )
  const table = bones.map((b, i) => new T.Matrix4().multiplyMatrices(b.matrixWorld, mesh.skeleton.boneInverses[i]))
  const vertices = []
  for (let i = 0; i < position.count; i++) {
    const v = mesh.applyBoneTransform(i, new T.Vector3().fromBufferAttribute(position, i))
    const n = new T.Vector3(),
      source = new T.Vector3().fromBufferAttribute(normal, i)
    const indices = new T.Vector4().fromBufferAttribute(skinIndex, i).toArray()
    const weights = new T.Vector4().fromBufferAttribute(skinWeight, i).toArray()
    for (let k = 0; k < 4; k++) n.addScaledVector(source.clone().transformDirection(table[indices[k]]), weights[k])
    vertices.push(...v.toArray(), ...n.normalize().toArray(), uv.getX(i), 1 - uv.getY(i), ...indices, ...weights)
  }
  assert.ok(g.index.count % 3 === 0 && g.index.array.every((i) => i < position.count))
  const mat = data.materials.find((m) => m.name === mesh.material.name)
  const tex = data.textures[mat.pbrMetallicRoughness.baseColorTexture.index]
  const img = data.images[tex.extensions?.EXT_texture_webp?.source ?? tex.source]
  const view = data.bufferViews[img.bufferView]
  assert.equal(img.mimeType, 'image/webp')
  const filename = mat.name + '.webp'
  writeFileSync(
    join(out, filename),
    bytes.subarray(bin + view.byteOffset, bin + view.byteOffset + view.byteLength)
  )
  return {
    vertices: pack(vertices),
    triangles: Array.from(g.index.array),
    texture: filename,
    alpha: mat.alphaMode === 'BLEND'
  }
})
const clips = {}
for (const clip of animations.filter((c) =>
  ['idle', 'idle_breathe', 'stroll', 'walk', 'turn_left_90', 'turn_right_90'].includes(c.name)
)) {
  const stride = clip.tracks.find((t) => t.name === 'Bip01_Pelvis.position').values
  const travel = ['walk', 'stroll'].includes(clip.name) ? stride.at(-1) - stride[2] : 0
  const mixer = new T.AnimationMixer(scene)
  const frames = Math.round(clip.duration * 30)
  const action = mixer.clipAction(clip).setLoop(T.LoopOnce, 1)
  action.clampWhenFinished = true
  action.play()
  const values = []
  const turning = clip.name.startsWith('turn_')
  const start = new T.Quaternion()
  for (let i = 0; i <= frames; i++) {
    mixer.setTime((clip.duration * i) / frames)
    const p = bones[0].position
    if (!turning) {
      values.push(p.x, p.y, p.z - (travel * i) / frames)
      for (const b of bones) values.push(...b.quaternion.toArray())
      continue
    }
    // Retain the footwork and weight shift. The motion controller owns heading.
    const root = bones[0].quaternion
    if (i === 0) start.copy(root).invert()
    const forward = new T.Vector3(0, 0, 1).applyQuaternion(root.clone().multiply(start))
    const unyaw = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), -Math.atan2(forward.x, forward.z))
    // Remove net translation while preserving the step between feet.
    const local = new T.Vector3(
      p.x - (stride.at(-3) * i) / frames,
      p.y,
      p.z - (stride.at(-1) * i) / frames
    ).applyQuaternion(unyaw)
    values.push(...local.toArray(), ...unyaw.multiply(root).normalize().toArray())
    for (const b of bones.slice(1)) values.push(...b.quaternion.toArray())
  }
  mixer.stopAllAction()
  clips[clip.name] = { frames: frames + 1, travel, values: pack(values) }
}
// Keep model-generated rotations only. Translation, support leg and feet are
// always driven by the authored idle / locomotion clips.
if (process.argv[3]) {
  const extras = (await parse(readFileSync(process.argv[3]))).animations
  const gestures = {}
  for (const c of extras) {
    assert.ok(['greet', 'present'].includes(c.name))
    const frames = Math.round(30 * c.duration) + 1
    assert.equal(frames, 120)
    const channels = {}
    for (const tr of c.tracks) {
      if (!/^Bip01_(Spine[12]?|Head|Neck|[LR]_(Clavicle|UpperArm|Forearm|Hand))\.quaternion$/.test(tr.name))
        continue
      const q = tr.createInterpolant()
      const values = []
      for (let i = 0; i < frames; i++) values.push(...q.evaluate((c.duration * i) / (frames - 1)))
      channels[tr.name.split('.')[0]] = pack(values)
    }
    assert.equal(Object.keys(channels).length, 13)
    gestures[c.name] = { frames, channels }
  }
  assert.equal(Object.keys(gestures).length, 2)
  writeFileSync(join(app, 'room/gestures.json'), JSON.stringify(gestures) + '\n')
}
const gestures = JSON.parse(readFileSync(join(app, 'room/gestures.json'), 'utf8'))
for (const [name, clip] of Object.entries(gestures)) {
  assert.equal(clip.frames, 120)
  assert.equal(Object.keys(clip.channels).length, 13)
  const a = []
  for (let i = 0; i < clip.frames; i++) {
    a.push(...joints[0].rest.slice(0, 3))
    for (const j of joints) {
      const channel = clip.channels[j.name]
      if (!channel) {
        a.push(...j.rest.slice(3))
        continue
      }
      const q = Buffer.from(channel, 'base64')
      const v = [0, 1, 2, 3].map((k) => q.readFloatLE(i * 16 + k * 4))
      assert.ok(Math.abs(Math.hypot(...v) - 1) < 0.001)
      a.push(...v)
    }
  }
  clips[name] = { frames: clip.frames, travel: 0, values: pack(a) }
}
assert.equal(Object.keys(clips).length, 8)
writeFileSync(join(out, 'June.json'), JSON.stringify({ joints, parts, clips }))
console.log('Baked', joints.length, 'joints', parts.length, 'parts', Object.keys(clips))
