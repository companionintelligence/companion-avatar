/** What the device says about itself. All of it stays on the page. */

interface Brand {
  brand: string
  version: string
}

/** Chromium's own account of itself, and the battery and memory it tells about. TypeScript's DOM types have none of it. */
interface ChromiumNavigator extends Navigator {
  userAgentData?: { brands: Brand[]; getHighEntropyValues?: (hints: string[]) => Promise<Record<string, unknown>> }
  getBattery?: () => Promise<{ charging: boolean; level: number }>
  deviceMemory?: number
}

interface GpuAdapter {
  info?: { vendor?: string; architecture?: string; device?: string; description?: string }
  features: Iterable<string>
  limits: Record<string, number>
}

/** "iPhone, Safari 18.5" or "Windows, Microsoft Edge 141". An iPad browses as a Mac, but no Mac has a touch screen. */
export const browserName = (userAgent: string, touchPoints: number, brands: Brand[] = []): string => {
  const system =
    /iPhone|iPod/.test(userAgent) ? 'iPhone'
    : /iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1) ? 'iPad'
    : /Macintosh/.test(userAgent) ? 'Mac'
    : /Windows/.test(userAgent) ? 'Windows'
    : /Android/.test(userAgent) ? 'Android'
    : 'Linux'
  const own = brands.find(({ brand }) => brand !== 'Chromium' && !/not.*brand/i.test(brand))
  if (own) return `${system}, ${own.brand} ${own.version}`
  for (const [mark, name] of [['Edg', 'Edge'], ['CriOS', 'Chrome'], ['Chrome', 'Chrome'], ['Firefox', 'Firefox'], ['Version', 'Safari']]) {
    const version = new RegExp(`\\b${mark}/(\\d+(?:\\.\\d+)?)`).exec(userAgent)?.[1]
    if (version) return `${system}, ${name} ${name === 'Safari' ? version : parseInt(version)}`
  }
  // The web view inside an iPhone or Mac app leaves out the name and version of the browser
  return `${system}, inside an app`
}

/** The chip's name without what the browser wraps round it: "ANGLE (Apple, ANGLE Metal Renderer: Apple M3, ...)" */
export const chipName = (renderer: string): string => {
  const inside = /^ANGLE \([^,]+, (.*)\)(, or similar)?$/.exec(renderer)?.[1] ?? renderer
  return (
    /Metal Renderer: ([^,]+)/.exec(inside)?.[1] ??
    /^Vulkan [\d.]+ \((.+)\)/.exec(inside)?.[1] ??
    inside.replace(/ Direct3D.*|, (OpenGL|D3D).*/, '')
  )
    .replace(/ \(0x[\da-f]+\)/i, '')
    .trim()
}

/** Where a device saves power, its browser shows half the pictures. Nothing tells a page so directly. */
export const powerSaving = (rate: number): 'probably on' | 'not seen' => (rate < 40 ? 'probably on' : 'not seen')

const LIMITS = [
  'MAX_TEXTURE_SIZE', 'MAX_RENDERBUFFER_SIZE', 'MAX_SAMPLES', 'MAX_3D_TEXTURE_SIZE', 'MAX_ARRAY_TEXTURE_LAYERS',
  'MAX_TEXTURE_IMAGE_UNITS', 'MAX_VERTEX_TEXTURE_IMAGE_UNITS', 'MAX_VERTEX_ATTRIBS', 'MAX_VERTEX_UNIFORM_VECTORS',
  'MAX_FRAGMENT_UNIFORM_VECTORS', 'MAX_VARYING_VECTORS', 'MAX_UNIFORM_BLOCK_SIZE', 'MAX_DRAW_BUFFERS'
] as const

const describeGraphics = (gl: WebGL2RenderingContext) => {
  const named = gl.getExtension('WEBGL_debug_renderer_info')
  const renderer = String(gl.getParameter(named ? named.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  return {
    chip: chipName(renderer),
    renderer,
    vendor: String(gl.getParameter(named ? named.UNMASKED_VENDOR_WEBGL : gl.VENDOR)),
    samples: gl.getParameter(gl.SAMPLES) as number,
    powerPreference: gl.getContextAttributes()?.powerPreference,
    limits: Object.fromEntries(LIMITS.map((name) => [name, gl.getParameter(gl[name])])),
    extensions: gl.getSupportedExtensions() ?? []
  }
}

/** Some browsers never answer when a chip is not to their liking. */
const inTime = <T>(answer: Promise<T>, otherwise: T): Promise<T> =>
  Promise.race([answer, new Promise<T>((resolve) => setTimeout(resolve, 2000, otherwise))]).catch(() => otherwise)

const describeWebGpu = async () => {
  const { gpu } = navigator as unknown as { gpu?: { requestAdapter: (options: object) => Promise<GpuAdapter | null> } }
  if (!gpu) return null
  const adapter = await inTime(gpu.requestAdapter({ powerPreference: 'high-performance' }), null)
  if (!adapter) return null
  const { vendor, architecture, device, description } = adapter.info ?? {}
  const { maxTextureDimension2D, maxBufferSize, maxStorageBufferBindingSize, maxComputeInvocationsPerWorkgroup } = adapter.limits
  return {
    vendor, architecture, device, description,
    features: [...adapter.features],
    limits: { maxTextureDimension2D, maxBufferSize, maxStorageBufferBindingSize, maxComputeInvocationsPerWorkgroup }
  }
}

/** Whether the browser can draw the scene at all. */
export const hasWebGL2 = (): boolean => document.createElement('canvas').getContext('webgl2') !== null

export const describeDevice = async (gl: WebGL2RenderingContext) => {
  const own = navigator as ChromiumNavigator
  const shell = window as { Capacitor?: { isNativePlatform?: () => boolean }; __TAURI_INTERNALS__?: unknown }
  const matches = (query: string) => window.matchMedia(query).matches
  const details = own.userAgentData?.getHighEntropyValues?.(['platformVersion', 'model', 'architecture', 'fullVersionList'])
  const battery = own.getBattery && (await inTime(own.getBattery(), null as null | { charging: boolean; level: number }))
  return {
    name: browserName(own.userAgent, own.maxTouchPoints, own.userAgentData?.brands),
    userAgent: own.userAgent,
    brands: own.userAgentData?.brands,
    details: details && (await inTime(details, {})),
    shell: shell.Capacitor?.isNativePlatform?.() ? 'Capacitor' : shell.__TAURI_INTERNALS__ ? 'Tauri' : 'browser',
    screen: {
      width: screen.width,
      height: screen.height,
      ratio: window.devicePixelRatio,
      page: [window.innerWidth, window.innerHeight],
      wideColour: matches('(color-gamut: p3)'),
      highRange: matches('(dynamic-range: high)')
    },
    touchPoints: own.maxTouchPoints,
    cores: own.hardwareConcurrency,
    memoryGB: own.deviceMemory,
    battery: battery ? { charging: battery.charging, level: battery.level } : undefined,
    secure: window.isSecureContext,
    graphics: describeGraphics(gl),
    webgpu: await describeWebGpu()
  }
}

export type Device = Awaited<ReturnType<typeof describeDevice>>
