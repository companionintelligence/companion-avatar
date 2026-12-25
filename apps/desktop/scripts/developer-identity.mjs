// codesign accepts a full certificate fingerprint. Resolve the requested name to
// a unique Developer ID Application identity even when a renewed certificate
// has the same display name as the previous one.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export function identity(output, selection = '') {
  const choices = [...output.matchAll(/^\s*\d+\) ([0-9a-f]{40}) "(Developer ID Application: [^"\r\n]+)"\s*$/gim)]
    .filter(([, hash, name]) => !selection || hash.toUpperCase() === selection.toUpperCase() || name === selection)
  const unique = [...new Set(choices.map(([, hash]) => hash.toUpperCase()))]
  if (unique.length > 1) throw new Error('Multiple Developer ID certificates match. Set APPLE_SIGNING_IDENTITY to the full fingerprint.')
  if (!unique.length && selection) throw new Error('No matching valid Developer ID Application identity.')
  return unique[0] ?? ''
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.stdout.write(identity(readFileSync(0, 'utf8'), process.env.APPLE_SIGNING_IDENTITY))
  } catch (error) {
    console.error('desktop-notarize: ' + error.message)
    process.exitCode = 2
  }
}
