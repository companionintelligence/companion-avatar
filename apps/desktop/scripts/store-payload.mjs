// Inspect the actual dist directory immediately before Tauri embeds it in a store binary.
import { verifyReports } from '../../../scripts/check-xr-reports.mjs'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const tables = fileURLToPath(new URL('../../../packages/core/src/services/tts/recorded/', import.meta.url))
/** Every file the hosts' own lines are recorded in, from the tables the app plays them by. */
export const hostLines = readdirSync(tables).flatMap(file =>
  JSON.parse(readFileSync(join(tables, file), 'utf8')).map(({ url }) => url.slice(1)))

export function verifyAssets(dist, expected = '') {
  const required = [
    'index.html',
    'assets/environments/bay07-02.glb',
    'assets/environments/bay07.wav',
    'credits/react-ai-voice-avatar.txt',
    'assets/avatars/rocketbox/Female_Adult_07.mid.glb',
    'assets/animations/rocketbox/rocketbox-anims-female.glb',
    ...Array.from({length: 11}, (_, i) => 'assets/environments/bay07/june-' + String(i).padStart(2, '0') + '.mp3'),
    ...hostLines,
  ]
  for (const file of required) {
    const p = join(dist, file)
    if (!existsSync(p) || !statSync(p).isFile() || !statSync(p).size) throw new Error('Missing native asset ' + file)
  }
  for (const helper of ['test.js', 'rename.sh']) {
    if (existsSync(join(dist, 'assets/animations', helper))) throw new Error('Unexpected animation helper ' + helper)
  }
  if (existsSync(join(dist, 'config.json'))) throw new Error('Unexpected baked-in config.json')
  // User-selected local inference servers are supported. Block only private QA defaults.
  const blocked = /(?:127\.0\.0\.1|localhost):(?:15430|15880|15898)\b|\.juneqa\b|demo-\d+@|\b(?:hub-)?beta-(?:max|glass)(?:[-.][a-z0-9-]+)*\.ci0\.pw\b/i
  let scripts = 0
  for (const file of readdirSync(dist, {recursive: true})) {
    if (/(?:^|[\\/])(?:JuneQA|[0-3]\.wav|\.env(?:\..*)?)$/i.test(file)) throw new Error('Test fixture or environment in ' + file)
    if (!/\.(?:js|mjs|html|json|map)$/i.test(file)) continue
    if (/\.m?js$/i.test(file)) scripts++
    if (blocked.test(readFileSync(join(dist, file), 'utf8'))) throw new Error('Private service marker in ' + file)
  }
  if (!scripts) throw new Error('No bundled JavaScript')
  verifyReports(dist, expected)
  return { scripts, tourClips: 11, hostLines: hostLines.length }
}

export function verify(dist, notices, expected) {
  const result = verifyAssets(dist, expected)
  const legal = readFileSync(join(notices, 'THIRD-PARTY-NOTICES.txt'), 'utf8')
  for (const credit of ['react-ai-voice-avatar', 'Kokoro-82M', 'Rocketbox']) {
    if (!legal.includes(credit)) throw new Error('Missing desktop notice ' + credit)
  }
  if (!readFileSync(join(notices, 'LICENSE.txt'), 'utf8').includes('PolyForm')) throw new Error('Missing repository license')
  return result
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const desktop = fileURLToPath(new URL('../', import.meta.url))
  const dist = join(desktop, '../web/dist')
  if (process.argv[2] === '--assets') console.log('June native assets', verifyAssets(dist, process.env.VITE_XR_SENTRY_DSN))
  else console.log('June desktop payload', verify(dist, join(desktop, 'src-tauri/notices'), process.env.VITE_XR_SENTRY_DSN))
}
