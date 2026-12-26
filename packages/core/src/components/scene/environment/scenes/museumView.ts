import { createSimpleStore } from '@hexafield/simple-store'
import { bays } from './museum'
import type { SceneSpec } from './sceneSpec'

/** True catalogue names appear on close-ups. The guide uses shorter names that are easy to say. */
export const exhibitNames: Readonly<Record<string, string>> = {
  cpu: 'IBM 1401',
  tape: 'IBM 2401',
  reader: 'IBM 1402',
  printer: 'IBM 1403',
  cray: 'Cray-1',
  altair: 'Altair 8800',
  apple: 'Apple II & IBM 5110',
  vax: 'VAX-11/780',
  c64: 'Commodore 64',
  amiga: 'Amiga 500',
  microvax: 'MicroVAX II',
  mac: 'Macintosh',
  next: 'NeXT workstation',
  pentium: 'Pentium PC',
  imac: 'iMac G3',
  thinkpad: 'ThinkPad'
}

export const MuseumView = createSimpleStore<{ room?: string; exhibit?: string }>({})

const spans: Readonly<Record<string, number>> = {
  cray: 2.36, apple: 1.79, vax: 1.79, microvax: 1.62, thinkpad: 0.54, mac: 0.68, pentium: 0.98, next: 0.98
}
const sightLines: Readonly<Record<string, number>> = {
  thinkpad: 0.91, microvax: 0.72, printer: 0.74, reader: 0.74, vax: 0.93, cpu: 0.93
}

/** Optical axis in room metres for a visitor at the display case, on a flat screen only. */
export function detailView(scene: SceneSpec, id: string, aspect: number, verticalFov: number) {
  const index = scene.stage.things.findIndex((t) => t.id === id)
  if (!scene.id.startsWith('museum-') || !bays[index]) return
  const { x, z, yaw } = bays[index]
  // Fit the silhouette rather than the entire desk. The CRT sits above the keyboard at 78 cm.
  const cabinet = ['cray', 'vax', 'cpu', 'tape', 'reader', 'printer'].includes(id)
  const span = spans[id] ?? (cabinet ? 1.52 : 0.86)
  const height = sightLines[id] ?? 1.01
  const half = Math.tan((verticalFov * Math.PI) / 360)
  const vertical = id === 'thinkpad' ? 0.53 : id === 'microvax' ? 1.82 : cabinet ? 2.49 : 0.83
  const offset = id === 'cray' ? 0.78 : cabinet ? 0.45 : id === 'thinkpad' ? 0.16 : 0.235
  const distance = Math.min(4.55, offset + Math.max(span / aspect, vertical) / (2 * half))
  const eye = distance * (cabinet ? 0.14 : id === 'thinkpad' ? 0.36 : 0.29)
  // Aim across the centre aisle so a nearby cabinet cannot block the back row on portrait phones.
  const side = index % 2 === 0 ? 0.13 : -0.13
  return {
    eye: [x + Math.sin(yaw + side) * distance, height + eye, z + Math.cos(yaw + side) * distance] as const,
    target: [x, height + (aspect < 1 ? 0.03 : 0), z] as const
  }
}
