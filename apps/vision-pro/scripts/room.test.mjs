import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { patchProject } from './vision-builder.mjs'
import { addResources, addSpace } from './install-room.mjs'

const floats = (s) => {
  const b = Buffer.from(s, 'base64')
  return new Float32Array(b.buffer, b.byteOffset, b.length / 4)
}
test('package a mixed space alongside the pinned SDK window and volume', (t) => {
  const project = mkdtempSync(join(tmpdir(), 'room-sdk-'))
  t.after(() => rmSync(project, { force: true, recursive: true }))
  const sdk = fileURLToPath(new URL('../node_modules/@webspatial/platform-visionos/', import.meta.url))
  for (const folder of ['web-spatial', 'web-spatial.xcodeproj'])
    cpSync(join(sdk, folder), join(project, folder), { recursive: true })
  patchProject(project)
  const main = readFileSync(join(project, 'web-spatial/WebSpatialApp.swift'), 'utf8')
  const pbx = readFileSync(join(project, 'web-spatial.xcodeproj/project.pbxproj'), 'utf8')
  assert.equal(main.match(/\.modifier\(RoomEntry/g)?.length, 1)
  assert.equal(main.match(/ImmersiveSpace\(id: "JuneRoom"\)/g)?.length, 1)
  assert.ok(main.includes('in: .mixed') && main.includes('.windowStyle(.volumetric)'))
  for (const file of [
    'JuneRig.swift',
    'JuneMotion.swift',
    'JuneSpace.swift',
    'JuneAudio.swift',
    'JuneVoice.swift',
    'JuneFeet.swift',
    'JuneNavigation.swift',
    'JuneRoom'
  ]) {
    assert.ok(pbx.includes(file + ' in ' + (file.endsWith('swift') ? 'Sources' : 'Resources')))
  }
  assert.throws(() => patchProject(project))
  const dir = join(project, 'web-spatial/JuneRoom')
  const { joints, parts, clips } = JSON.parse(readFileSync(join(dir, 'June.json'), 'utf8'))
  assert.equal(joints.length, 80)
  assert.equal(parts.length, 3)
  for (const part of parts) {
    assert.equal(readFileSync(join(dir, part.texture)).toString('ascii', 8, 12), 'WEBP')
    const vertices = floats(part.vertices)
    assert.equal(vertices.length % 16, 0)
    assert.ok(part.triangles.length > 0 && part.triangles.every((x) => x >= 0 && x < vertices.length / 16))
    for (let k = 0; k < vertices.length; k += 16) {
      const indices = vertices.subarray(k + 8, k + 12),
        weights = vertices.subarray(k + 12, k + 16)
      assert.ok(indices.every((i) => i >= 0 && i < 80 && Number.isInteger(i)))
      assert.ok(Math.abs(weights.reduce((s, w) => s + w, 0) - 1) < 0.005)
    }
  }
  assert.ok(clips.stroll.travel > 1 && clips.walk.travel > clips.stroll.travel)
  for (const name of [
    'idle',
    'idle_breathe',
    'walk',
    'stroll',
    'turn_left_90',
    'turn_right_90',
    'present',
    'greet'
  ]) {
    const clip = clips[name]
    const v = floats(clip.values)
    const pitch = joints.length * 4 + 3
    assert.equal(v.length, pitch * clip.frames)
    assert.ok(v.every(Number.isFinite))
    if (name === 'walk' || name === 'stroll') assert.ok(Math.abs(v[2] - v.at(2 - pitch)) < 0.005)
    if (name === 'present' || name === 'greet') {
      assert.equal(clip.frames, 120)
      for (let i = 0; i < clip.frames; i++) {
        const frame = v.subarray(i * pitch, (i + 1) * pitch)
        joints.forEach(({ name, rest }, j) => {
          const q = frame.subarray(3 + j * 4, 7 + j * 4)
          assert.ok(Math.abs(Math.hypot(...q) - 1) < 0.001)
          if (/Foot|Thigh|Toe|Calf|Pelvis/.test(name)) assert.deepEqual(q, new Float32Array(rest.slice(3)))
        })
      }
    }
  }
})
test('unknown SDK layout fails before changing the project', () => {
  assert.throws(() => addResources('different project'), /Review WebSpatial/)
  assert.throws(() => addSpace('different app'), /Review WebSpatial/)
})
