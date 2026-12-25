import type { Page } from '@playwright/test'

import { roomName } from '../../packages/core/src/components/scene/environment/scenes'

/**
 * Eyes on the 3D scene, for a test that has to know where the avatar is. three.js announces every scene to its
 * devtools, and the one that React draws leads to its camera, so the app needs nothing of its own for this.
 */

/** A place on the floor of the scene, metres. */
export interface Spot {
  x: number
  z: number
}

/** As much of three.js as is needed here. */
interface Vector extends Spot {
  y: number
  clone(): Vector
  set(x: number, y: number, z: number): Vector
  project(camera: unknown): Vector
}
interface Node3D {
  name: string
  isBone?: boolean
  isSkinnedMesh?: boolean
  geometry: { uuid: string }
  position: Vector
  parent: Node3D
  getObjectByName(name: string): Node3D | undefined
  getWorldPosition(into: Vector): Vector
  localToWorld(point: Vector): Vector
  traverse(see: (node: Node3D) => void): void
  traverseVisible(see: (node: Node3D) => void): void
}
interface Drawn {
  scene: Node3D
  camera: { position: Vector }
  raycaster: { far: number; set(from: Vector, way: Vector): void; intersectObject(node: Node3D): { distance: number }[] }
  gl: { domElement: HTMLCanvasElement }
}
declare global {
  interface Window {
    /** What is being drawn, once something is. */
    drawn(): Drawn | undefined
    avatar(): Node3D | undefined
  }
}

/** Starts watching. Call it before the page opens. */
export async function watchStage(page: Page) {
  await page.addInitScript(() => {
    type Announced = Node3D & { isScene?: boolean; __r3f?: { root: { getState(): Drawn } } }
    const scenes: Announced[] = []
    const devtools = new EventTarget()
    devtools.addEventListener('observe', (event) => {
      const { detail } = event as CustomEvent<Announced>
      if (detail.isScene) scenes.push(detail)
    })
    Object.assign(window, { __THREE_DEVTOOLS__: devtools })
    window.drawn = () => scenes.map((scene) => scene.__r3f?.root.getState()).find(Boolean)
    window.avatar = () => window.drawn()?.scene.getObjectByName('scene-avatar')
  })
}

/** Where the avatar stands. */
export const avatarAt = (page: Page): Promise<Spot> =>
  page.evaluate(() => {
    const { x, z } = window.avatar()!.position
    return { x, z }
  })

/** Where on the page a spot on the floor is. */
export const onPage = (page: Page, spot: Spot): Promise<{ x: number; y: number }> =>
  page.evaluate(({ x, z }) => {
    const { camera, gl } = window.drawn()!
    const avatar = window.avatar()!
    const at = avatar.parent.localToWorld(avatar.position.clone().set(x, 0, z)).project(camera)
    const { left, top, width, height } = gl.domElement.getBoundingClientRect()
    return { x: left + ((at.x + 1) / 2) * width, y: top + ((1 - at.y) / 2) * height }
  }, spot)

/** Where the visitor looks from. */
export const viewFrom = (page: Page): Promise<Spot> =>
  page.evaluate(() => {
    const { x, z } = window.drawn()!.camera.position
    return { x, z }
  })

/** How far above the camera the room goes on, metres. Nothing where it is out in the open, or the room is not there yet. */
export const roomAbove = (page: Page): Promise<number | undefined> =>
  page.evaluate((name) => {
    const { scene, camera, raycaster } = window.drawn()!
    const room = scene.getObjectByName(name)
    raycaster.far = Infinity
    raycaster.set(camera.position.clone(), camera.position.clone().set(0, 1, 0))
    return room && raycaster.intersectObject(room)[0]?.distance
  }, roomName)

/** Which body is on screen, or nothing while there is none. Another avatar has another body. */
export const bodyOnScreen = (page: Page): Promise<string | undefined> =>
  page.evaluate(() => {
    let body: string | undefined
    window.avatar()?.traverseVisible((node) => {
      if (node.isSkinnedMesh) body ??= node.geometry.uuid
    })
    return body
  })

/** How high the higher hand is, metres. */
export const handHeight = (page: Page): Promise<number> =>
  page.evaluate(() => {
    let height = 0
    window.avatar()!.traverse((node) => {
      if (node.isBone && /hand$/i.test(node.name))
        height = Math.max(height, node.getWorldPosition(node.position.clone()).y)
    })
    return height
  })
