import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { sendToGraphicsCard } from './sendToGraphicsCard'

beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }))
afterEach(() => void vi.useRealTimers())

/** A graphics card that takes 8 ms for a picture, and builds the programs it was asked for until `build` is called. */
const card = () => {
  const taken: Array<{ picture: THREE.Texture; at: number }> = []
  let ready = false
  const programs = new Map([['program', { isReady: () => ready }]])
  const compile = vi.fn()
  const renderer = {
    compile,
    initTexture: (picture: THREE.Texture) => {
      taken.push({ picture, at: performance.now() })
      vi.advanceTimersByTime(8)
    },
    properties: { get: () => (compile.mock.calls.length > 0 ? { programs } : {}) }
  } as unknown as THREE.WebGLRenderer
  return { renderer, compile, taken, build: () => void (ready = true) }
}

const avatarWith = (...materials: THREE.Material[]) => {
  const avatar = new THREE.Group()
  materials.forEach((material) => avatar.add(new THREE.Mesh(new THREE.BufferGeometry(), material)))
  return avatar
}

const send = (avatar: THREE.Object3D, renderer: THREE.WebGLRenderer) => {
  const gone = new AbortController()
  const view = { renderer, camera: new THREE.PerspectiveCamera(), scene: new THREE.Scene(), intoBuffer: false, signal: gone.signal }
  const done = vi.fn()
  void sendToGraphicsCard(avatar, view).then(done)
  return { ...view, gone, done }
}

describe('sendToGraphicsCard', () => {
  it('is done once every picture is on the card and every program is built, for the lamps of the scene', async () => {
    const [skin, folds, toon] = [new THREE.Texture(), new THREE.Texture(), new THREE.Texture()]
    const avatar = avatarWith(
      new THREE.MeshStandardMaterial({ map: skin, normalMap: folds }),
      // Shares a picture, and one that keeps its picture in its uniforms, as the toon material of a VRM does
      new THREE.MeshStandardMaterial({ map: skin }),
      new THREE.ShaderMaterial({ uniforms: { map: { value: toon } } })
    )
    const { renderer, compile, taken, build } = card()
    const { done, camera, scene } = send(avatar, renderer)

    await vi.advanceTimersByTimeAsync(500)
    expect(compile.mock.calls).toEqual([[avatar, camera, scene]])
    expect(taken.map(({ picture }) => picture)).toEqual([skin, folds, toon])
    expect(done).not.toHaveBeenCalled()

    build()
    await vi.advanceTimersByTimeAsync(10)
    expect(done).toHaveBeenCalledOnce()
  })

  it('lets the page draw between a few pictures and the next', async () => {
    const pictures = Array.from({ length: 6 }, () => new THREE.Texture())
    const { renderer, taken, build } = card()
    build()
    const { done } = send(avatarWith(...pictures.map((map) => new THREE.MeshStandardMaterial({ map }))), renderer)

    await vi.advanceTimersByTimeAsync(500)
    expect(done).toHaveBeenCalledOnce()
    expect(taken).toHaveLength(6)
    // Two take 16 ms, which is more than the 12 there are at a time
    const pauses = taken.slice(1).map(({ at }, i) => at - taken[i].at - 8)
    expect(pauses.map((pause) => pause > 0)).toEqual([false, true, false, true, false])
  })

  it('stops for an avatar that is taken away', async () => {
    const pictures = Array.from({ length: 6 }, () => new THREE.Texture())
    const { renderer, taken } = card()
    const { gone, done } = send(avatarWith(...pictures.map((map) => new THREE.MeshStandardMaterial({ map }))), renderer)

    await vi.advanceTimersByTimeAsync(5)
    const before = taken.length
    expect(before).toBeGreaterThan(0)
    expect(before).toBeLessThan(6)
    gone.abort()
    await vi.advanceTimersByTimeAsync(500)
    expect(taken).toHaveLength(before)
    expect(done).toHaveBeenCalledOnce()
  })

  it('asks the card for nothing when the avatar is gone before the first step', async () => {
    const { renderer, compile, taken } = card()
    const { gone } = send(avatarWith(new THREE.MeshStandardMaterial({ map: new THREE.Texture() })), renderer)
    gone.abort()
    await vi.advanceTimersByTimeAsync(500)
    expect(compile).not.toHaveBeenCalled()
    expect(taken).toHaveLength(0)
  })
})
