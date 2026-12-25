// Run in a disposable Snapcraft checkout only. Snapcraft runs the build in a separate environment.
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export function configureSnap(source, channel, dsn = '') {
  const grade = /^grade: (stable|devel)$/m.exec(source)?.[1]
  const allowed = grade === 'devel' ? ['none', 'edge', 'beta'] : ['none', 'edge', 'beta', 'candidate', 'stable']
  if (!grade || !allowed.includes(channel)) throw Error('Requested channel does not match Snap grade')
  if (dsn === '') return source
  if (!/^https:\/\/[a-f0-9]{32}@o\d+\.ingest(?:\.(?:us|de))?\.sentry\.io\/[1-9]\d*$/.test(dsn) || dsn.trim() !== dsn)
    throw Error('Invalid public XR ingestion address')
  const marker = '    build-environment:\n      - VITE_XR_PACKAGE: desktop'
  if (source.split(marker).length !== 2 || source.includes('VITE_XR_SENTRY_DSN:'))
    throw Error('Unrecognized Snap build environment')
  return source.replace(marker, marker + '\n      - VITE_XR_SENTRY_DSN: ' + JSON.stringify(dsn))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = new URL('../../../snap/snapcraft.yaml', import.meta.url)
  const source = readFileSync(file, 'utf8')
  const recipe = configureSnap(source, process.env.CHANNEL, process.env.XR_SENTRY_DSN)
  if (recipe !== source) writeFileSync(file, recipe)
  console.log('Snap channel allowed. Optional diagnostics:', recipe === source ? 'unconfigured' : 'opt-in')
}
