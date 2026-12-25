/** sharp, which reads and writes pictures. It is there already: the Vision Pro app's build tools need it. */
import { createRequire } from 'node:module'

const vision = createRequire(new URL('../apps/vision-pro/package.json', import.meta.url))
export const sharp = createRequire(vision.resolve('@webspatial/builder/package.json'))('sharp')
