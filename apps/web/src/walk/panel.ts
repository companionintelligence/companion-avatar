import * as T from 'three'
import { symbol } from './symbols'

// A world-space strip, reachable by controller or the runtime's pinch ray.
export class Panel {
  private canvas = document.createElement('canvas')
  // Upload both halves of the strip together. Android XR's accelerated canvas
  // copy can leave one triangle sampling the previous courtyard frame.
  private pixels = new Uint8Array(1296 * 228 * 4)
  private tex = new T.DataTexture(this.pixels, 1296, 228)
  private previous = ''
  hover?: string
  private anchor = new T.Vector3()
  private placed = false
  private buttons: string[] = []
  private yaw = 0
  mesh = new T.Mesh(
    new T.PlaneGeometry(1.08, 0.19),
    new T.MeshBasicMaterial({
      map: this.tex,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false
    })
  )
  constructor() {
    this.canvas.width = 1296
    this.canvas.height = 228
    this.tex.flipY = true
    this.tex.magFilter = this.tex.minFilter = T.LinearFilter
    this.tex.colorSpace = T.SRGBColorSpace
    this.mesh.renderOrder = 30
  }
  reset() {
    this.placed = false
    this.hover = undefined
  }
  update(head: T.Vector3, look: number, text: string, buttons: string[], active: string) {
    const pos = this.mesh.position
    const diff = Math.abs(Math.atan2(Math.sin(look - this.yaw), Math.cos(look - this.yaw)))
    if (
      !this.placed ||
      this.anchor.distanceTo(head) > 0.36 ||
      diff > 0.64 ||
      Math.abs(head.y - 0.29 - pos.y) > 0.32 ||
      Math.hypot(head.x - pos.x, head.z - pos.z) < 1 ||
      Math.hypot(head.x - pos.x, head.z - pos.z) > 2
    ) {
      this.yaw = look
      this.placed = true
      this.anchor.copy(head)
      pos.set(head.x + 1.48 * Math.sin(look), head.y - 0.29, head.z + 1.48 * Math.cos(look))
      this.mesh.lookAt(head)
      this.mesh.updateMatrixWorld()
    }
    this.buttons = buttons
    const signature = text + buttons.join() + active + this.hover
    if (signature === this.previous) return
    this.previous = signature
    const c = this.canvas.getContext('2d', { willReadFrequently: true })!
    c.clearRect(0, 0, 1296, 228)
    c.fillStyle = 'rgba(5,20,28,.96)'
    c.beginPath()
    c.roundRect(0, 0, 1296, 228, 40)
    c.fill()
    c.textAlign = 'center'
    c.font = '600 32px Manrope, sans-serif'
    c.fillStyle = '#f0f9fb'
    c.fillText(text, 648, 59, 1218)
    const w = 1296 / buttons.length
    buttons.forEach((name, i) => {
      const target = this.hover === name
      c.fillStyle = target ? '#edf9fa' : active === name ? '#72ddd4' : name === 'Talk' ? '#156066' : '#1b3542'
      c.beginPath()
      c.roundRect(i * w + 9, 85, w - 18, 127, 23)
      c.fill()
      c.fillStyle = target || active === name ? '#061922' : '#eff9fa'
      symbol(c, name, (i + 0.5) * w, 125, 48)
      c.font = '700 34px Manrope, sans-serif'
      c.fillText(name, (i + 0.5) * w, 192, w - 28)
    })
    this.pixels.set(c.getImageData(0, 0, 1296, 228).data)
    this.tex.needsUpdate = true
  }
  pick(ray: T.Raycaster) {
    const hit = ray.intersectObject(this.mesh, false)[0]
    if (!hit?.uv) return
    const i = Math.floor(hit.uv.x * this.buttons.length)
    return { point: hit.point, action: hit.uv.y < 0.64 ? this.buttons[i] : undefined }
  }
}
