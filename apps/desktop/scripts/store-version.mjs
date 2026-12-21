// Explicitly prepare a disposable checkout. Normal desktop and Android tags keep their
// existing versions. All replacements are checked before any file is changed.
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export const files = [
  ['apps/desktop/package.json', /^  "version": "([^"]+)"/m],
  ['apps/desktop/src-tauri/tauri.conf.json', /^  "version": "([^"]+)"/m],
  ['apps/desktop/src-tauri/Cargo.toml', /^version = "([^"]+)"/m],
  ['apps/desktop/src-tauri/Cargo.lock', /^name = "avatar-companion-desktop"\r?\nversion = "([^"]+)"/m],
  ['snap/snapcraft.yaml', /^version: '([^']+)'/m],
]

export function prepare(root, version) {
  if (!/^[1-9]\d*\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(version) ||
      version.split('.').some(n => Number(n) > 65535)) throw new Error('Expected a numeric major.minor.patch store version')
  let previous
  const updates = files.map(([file, pattern]) => {
    const dest = resolve(root, file)
    const source = readFileSync(dest, 'utf8')
    const match = pattern.exec(source)
    if (!match || (previous && match[1] !== previous)) throw new Error('Unexpected or inconsistent version in ' + file)
    previous = match[1]
    return [dest, source.replace(pattern, line => line.replace(match[1], version))]
  })
  for (const [file, contents] of updates) writeFileSync(file, contents)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [flag, root, version] = process.argv.slice(2)
  if (flag !== '--stage' || !root || !version) throw new Error('Usage: node store-version.mjs --stage <disposable repo root> <major.minor.patch>')
  prepare(root, version)
  console.log('Prepared desktop and Snap version', version)
}
