import { VISEME_IDS } from './visemeFold'

const ARKIT_PREFIXED = /^AK_\d+_(.+)$/
const VISEME_PREFIXED = /^AA_VI_\d+_(.+)$/

/**
 * The name a morph target stands for. Microsoft Rocketbox heads carry their ARKit and Oculus
 * viseme morphs with an index and a prefix (`AK_25_JawOpen`, `AA_VI_10_aa`), so the face code
 * would find neither `jawOpen` nor `viseme_aa`. Any other name is returned unchanged.
 */
export function canonicalMorphName(name: string): string {
  const arkit = ARKIT_PREFIXED.exec(name)
  if (arkit) return arkit[1].charAt(0).toLowerCase() + arkit[1].slice(1)
  const viseme = VISEME_PREFIXED.exec(name)
  if (viseme) {
    const id = VISEME_IDS.find((known) => known.toLowerCase() === viseme[1].toLowerCase())
    if (id) return `viseme_${id}`
  }
  return name
}
