import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { decodeSplats, readSplats } from './gaussian'
import { depthOrder } from './depthOrder'
import { clearLocalRoom, LocalRoomState, openLocalRoom } from './localRoomState'

function splat() {
  const buffer = new ArrayBuffer(32)
  new Float32Array(buffer, 0, 6).set([1, 2, 3, 0.125, 0.25, 0.5])
  new Uint8Array(buffer, 24).set([0, 45, 190, 122, 255, 128, 128, 128])
  return buffer
}

function ply(name = 'f_dc_1') {
  const fields = [
    'z',
    'y',
    'x',
    'scale_1',
    'scale_0',
    'scale_2',
    'rot_2',
    'rot_0',
    'rot_3',
    'rot_1',
    'opacity',
    'f_dc_0',
    name,
    'f_dc_2',
    'f_rest_0'
  ]
  const header = new TextEncoder().encode(
    [
      'ply',
      'format binary_little_endian 1.0',
      'comment a local café',
      'element vertex 1',
      ...fields.map((field) => 'property float ' + field),
      'end_header',
      ''
    ].join('\r\n')
  )
  const all = new Uint8Array(header.length + fields.length * 4)
  all.set(header)
  const floats = new DataView(all.buffer, header.length)
  const values = [3, 2, 1, Math.log(0.25), Math.log(0.5), 0, 0, 3, 0, 0, 0, -4, 0, 4, 123]
  values.forEach((value, i) => floats.setFloat32(4 * i, value, true))
  return all.buffer
}

describe('Local Gaussian imports', () => {
  it('reads 32 byte .splat rows with normalized xyzw rotations', () => {
    const data = decodeSplats(splat(), 'splat')
    expect(data.count).toBe(1)
    expect([...data.centers]).toEqual([1, 2, 3])
    expect([...data.scales]).toEqual([0.125, 0.25, 0.5])
    expect([...data.colors]).toEqual([0, 45, 190, 122])
    expect([...data.rotations]).toEqual([0, 0, 0, 1])
  })

  it('reads float fields by name with CRLF, UTF-8 and unused higher SH bands', () => {
    const data = decodeSplats(ply(), 'ply')
    expect([...data.centers]).toEqual([1, 2, 3])
    expect([...data.scales]).toEqual([0.5, 0.25, 1])
    expect([...data.colors]).toEqual([0, 128, 255, 128])
    expect([...data.rotations]).toEqual([0, 0, 0, 1])
  })

  it('rejects point clouds, bad lengths, NaNs, bad scales and degenerate rotations', () => {
    expect(() => decodeSplats(ply('intensity'), 'ply')).toThrow(/trained Gaussian/)
    expect(() => decodeSplats(ply().slice(0, -4), 'ply')).toThrow()
    expect(() => decodeSplats(new ArrayBuffer(33), 'splat')).toThrow()
    const buffer = splat()
    new Float32Array(buffer)[3] = -1
    expect(() => decodeSplats(buffer, 'splat')).toThrow()
    new Float32Array(buffer)[3] = NaN
    expect(() => decodeSplats(buffer, 'splat')).toThrow()
    const singular = splat()
    new Uint8Array(singular, 28).fill(128)
    expect(() => decodeSplats(singular, 'splat')).toThrow()
  })

  it('refuses oversized files before reading bytes', async () => {
    const arrayBuffer = vi.fn()
    await expect(
      readSplats({
        name: 'large.ply',
        size: 129 * 1024 * 1024,
        arrayBuffer
      } as unknown as File)
    ).rejects.toThrow(/smaller/)
    expect(arrayBuffer).not.toHaveBeenCalled()
  })

  it('ignores late completions and keeps a good room when the next file fails', async () => {
    const old = {
      name: 'first.splat',
      size: 32,
      arrayBuffer: async () => splat()
    } as File
    const loading = openLocalRoom(old)
    clearLocalRoom()
    await loading
    expect(LocalRoomState.get().data).toBeUndefined()
    await openLocalRoom(old)
    expect(LocalRoomState.get().data?.count).toBe(1)
    await openLocalRoom({ name: 'bad.obj' } as File)
    expect(LocalRoomState.get().data?.count).toBe(1)
    expect(LocalRoomState.get().error).toMatch(/.ply/)
    clearLocalRoom()
  })

  it('sorts back to front, including deformation, without re-sorting on translation', () => {
    const data = {
      ...decodeSplats(splat(), 'splat'),
      count: 3,
      centers: new Float32Array([0, 0, 0, 0, 0, 1, 0, 0, -1])
    }
    const deltas = new Float32Array(27)
    deltas[2] = 3
    const order = depthOrder(data, deltas)
    expect(order.update(0, 0, 1)).toBe(true)
    expect([...order.indices]).toEqual([2, 0, 1])
    expect(order.update(0, 0, 1)).toBe(false)
    expect(order.update(0, 0, 1, { jaw: 1, blink: 0, smile: 0 })).toBe(true)
    expect([...order.indices]).toEqual([2, 1, 0])
    order.update(0, 0, -1)
    expect([...order.indices]).toEqual([1, 0, 2])
    expect(() => depthOrder(data, new Float32Array(2))).toThrow()

    const expanded = new Float32Array(12 * 9)
    expanded[11 * 9 + 2] = 3
    const gaze = depthOrder(data, expanded)
    const extra = new Float32Array(9)
    gaze.update(0, 0, 1)
    expect([...gaze.indices]).toEqual([2, 0, 1])
    extra[8] = 1
    expect(gaze.update(0, 0, 1, { jaw: 0, blink: 0, smile: 0, extra })).toBe(true)
    expect([...gaze.indices]).toEqual([2, 1, 0])
  })

  it('decodes the complete bundled workshop', () => {
    const bytes = readFileSync(
      new URL('../../../../../../assets/environments/gaussian-workshop-01.splat', import.meta.url)
    )
    const data = decodeSplats(Uint8Array.from(bytes).buffer, 'splat')
    expect(data.count).toBe(250656)
  })
})
