import * as THREE from 'three'

/**
 * Has the graphics card start on the shaders that `things` need among the lamps of `scene`.
 *
 * three.js makes them for whatever it draws into at that moment, and a buffer needs others than the screen. Effects have the
 * scene drawn into a buffer of theirs. `intoBuffer` says so: without it the right shaders are still missing when the first
 * frame needs them, and stop it.
 */
export const startShaders = (
  gl: THREE.WebGLRenderer,
  things: THREE.Object3D,
  camera: THREE.Camera,
  scene: THREE.Scene,
  intoBuffer: boolean
): void => {
  if (!intoBuffer) {
    gl.compile(things, camera, scene)
    return
  }
  const before = gl.getRenderTarget()
  const buffer = new THREE.WebGLRenderTarget(1, 1)
  try {
    gl.setRenderTarget(buffer)
    gl.compile(things, camera, scene)
  } finally {
    gl.setRenderTarget(before)
    buffer.dispose()
  }
}
