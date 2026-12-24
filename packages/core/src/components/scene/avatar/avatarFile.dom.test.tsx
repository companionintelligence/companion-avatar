import { act, render } from '@testing-library/react'
import { Suspense } from 'react'
import { BoxGeometry, Group, Mesh, Vector3, type Object3D } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The part of three it is made of asks for a graphics chip when it is imported.
vi.mock('@pixiv/three-vrm/nodes', () => ({ MToonNodeMaterial: class {} }))

const load = vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation(() => {})
const { AvatarState } = await import('./avatarState')
const { useAvatarFile } = await import('./avatarFile')
const chosen = AvatarState.get().selectedModel
const askedAtOnce = load.mock.calls.map(([path]) => path)

const Avatar = ({ path }: { path: string }) => <p>{useAvatarFile(path, false).scene.name}</p>

/** The page with a picker: `choose` picks an avatar, `arrives` is the moment its file is there. */
const visit = () => {
  const page = render(null)
  return {
    page,
    choose: (path: string) => {
      AvatarState.set((now) => ({ ...now, selectedModel: path }))
      page.rerender(
        <Suspense fallback={null}>
          <Avatar key={path} path={path} />
        </Suspense>
      )
    },
    arrives: async (path: string, ...skeleton: Object3D[]) => {
      const scene = new Group()
      scene.name = path
      const shape = new BoxGeometry()
      scene.add(new Mesh(shape), ...skeleton)
      const [, onLoad] = load.mock.calls.findLast(([url]) => url === path)!
      await act(async () => onLoad({ scene } as never))
      return shape
    }
  }
}
const timesAsked = (path: string) => load.mock.calls.filter(([url]) => url === path).length

/** The bare joints of a body, with its left at `left` metres. */
const skeletonOf = (left: number) => {
  const joint = (name: string, x = 0) => Object.assign(new Group(), { name }).translateX(x)
  const hips = joint('Hips')
  for (const part of ['Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot'])
    hips.add(joint(`Left${part}`, left), joint(`Right${part}`, -left))
  return hips
}

describe('the file of an avatar', () => {
  beforeEach(() => load.mockClear())

  it('sets out for the first avatar before the 3D view is ready', () => {
    expect(askedAtOnce).toEqual([chosen])
  })

  it('is let go of when another avatar has taken its place', async () => {
    const { choose, arrives, page } = visit()
    choose('/a.glb')
    const shape = await arrives('/a.glb')
    const gone = vi.fn()
    shape.addEventListener('dispose', gone)
    choose('/b.glb')
    expect(gone, 'it stays until the next one is there').not.toHaveBeenCalled()
    await arrives('/b.glb')
    expect(page.getByText('/b.glb')).toBeInTheDocument()
    expect(gone).toHaveBeenCalledOnce()
  })

  // One from elsewhere can be made the other way round. One that says it is a VRM is turned by AvatarModel.
  it.each([
    ['/facing-us.glb', 0.2, 0.2],
    ['/with-its-back-to-us', -0.2, 0.2],
    ['/drawn.vrm', -0.2, -0.2]
  ])('%s: its left was made at %f and is at %f', async (path, made, left) => {
    const { choose, arrives } = visit()
    const skeleton = skeletonOf(made)
    choose(path)
    await arrives(path, skeleton)
    expect(skeleton.getObjectByName('LeftArm')!.getWorldPosition(new Vector3()).x).toBeCloseTo(left)
  })

  // Somebody who skims through the picker passes many avatars over before they are there.
  it('is not kept for an avatar that was passed over on its way', async () => {
    const { choose, arrives, page } = visit()
    choose('/first.glb')
    await arrives('/first.glb')
    choose('/passed.glb')
    choose('/wanted.glb')
    await arrives('/passed.glb')
    await arrives('/wanted.glb')
    expect(page.getByText('/wanted.glb')).toBeInTheDocument()
    choose('/passed.glb')
    expect(timesAsked('/passed.glb')).toBe(2)
  })

  it('is not asked for again by somebody who returns to the avatar that is still there', async () => {
    const { choose, arrives, page } = visit()
    choose('/here.glb')
    await arrives('/here.glb')
    choose('/other.glb')
    choose('/here.glb')
    await arrives('/other.glb')
    expect(page.getByText('/here.glb')).toBeInTheDocument()
    expect(timesAsked('/here.glb')).toBe(1)
    choose('/other.glb')
    expect(timesAsked('/other.glb'), 'the other one is not kept').toBe(2)
  })
})
