import { MathUtils, type PerspectiveCamera } from 'three'
import type { Point } from './navigation'

// The flat courtyard can reframe the shot. An immersive camera must always
// belong to the runtime. Keep the screen offset in sync with walk.css.
export function resizeCourtyard(camera: PerspectiveCamera, width: number, height: number) {
  camera.aspect = width / height
  if (height <= 560 && camera.aspect >= 1.5) camera.setViewOffset(width, height, width * 0.24, 0, width, height)
  else camera.clearViewOffset()
}

export function frameWalker(camera: PerspectiveCamera, p: Point) {
  const narrow = MathUtils.clamp((1.2 - camera.aspect) / 0.6, 0, 1)
  const sidePanel = camera.view?.enabled
  const back = 5.65 + narrow * 1.85
  // Stay still on wide screens until the walker approaches the edge.
  const space = sidePanel ? 0.45 : Math.max(0.32, camera.aspect * 1.85 - 0.45)
  const x = p.x - MathUtils.clamp(p.x, -space, space)
  const z = Math.max(0, p.z - 0.15)
  camera.position.set(x, 2.85 + narrow * 0.62, z + back)
  camera.lookAt(x, sidePanel ? 0.9 : 0.83 - narrow * 0.61, z)
}
