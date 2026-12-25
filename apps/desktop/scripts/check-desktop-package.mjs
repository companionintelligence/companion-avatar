// Local checks and SteamPipe preview preparation. No network, signing or publishing.
import { closeSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

function header(file, size, offset = 0) {
  if (!lstatSync(file).isFile()) throw Error('Expected regular file')
  const fd = openSync(file, 'r')
  try {
    const data = Buffer.alloc(size)
    if (readSync(fd, data, 0, size, offset) !== size) throw Error('Truncated package file')
    return data
  } finally {
    closeSync(fd)
  }
}

export function checkMSIX(root) {
  const exe = join(root, 'avatar-companion-desktop.exe')
  const dos = header(exe, 64)
  if (dos.toString('latin1', 0, 2) !== 'MZ') throw Error('Missing DOS signature')
  const pe = header(exe, 26, dos.readUInt32LE(60))
  if (pe.readUInt32LE(0) !== 0x4550 || pe.readUInt16LE(4) !== 0x8664 || pe.readUInt16LE(24) !== 0x20b)
    throw Error('Expected Windows x64 PE32+')
  for (const [file, width] of [['Square44x44Logo', 44], ['Square150x150Logo', 150], ['StoreLogo', 50]]) {
    const png = header(join(root, 'Assets', file + '.png'), 24)
    if (png.toString('hex', 0, 16) !== '89504e470d0a1a0a0000000d49484452' ||
        png.readUInt32BE(16) !== width || png.readUInt32BE(20) !== width)
      throw Error('Invalid dimensions or format for ' + file)
  }
  const notices = readFileSync(join(root, 'THIRD-PARTY-NOTICES.txt'), 'utf8')
  for (const name of ['react-ai-voice-avatar', 'Kokoro-82M', 'Rocketbox'])
    if (!notices.includes(name)) throw Error('Missing credit for ' + name)
  if (!readFileSync(join(root, 'LICENSE.txt'), 'utf8').includes('PolyForm')) throw Error('Missing project license')
}

export function steamPreview(root, env) {
  const ids = [env.STEAM_APP_ID, env.STEAM_WINDOWS_DEPOT, env.STEAM_LINUX_DEPOT]
  if (!ids.every(id => typeof id === 'string' && /^[1-9][0-9]{0,9}$/.test(id) && Number(id) <= 4294967295))
    throw Error('Expected Steam app ID and both desktop depot IDs')
  const [app, windows, linux] = ids
  if (windows === linux) throw Error('Use distinct Windows and Linux depots')
  const { tag } = JSON.parse(readFileSync(new URL('../../../release/candidate.json', import.meta.url)))
  if (!/^v[0-9][0-9a-z.-]+$/.test(tag)) throw Error('Invalid candidate tag')
  const lines = ['"AppBuild"', '{', '  "AppID" "' + app + '"', '  "Desc" "Companion Avatar ' + tag + '"',
    '  "Preview" "1"', '  "ContentRoot" "content"', '  "BuildOutput" "output"', '  "Depots"', '  {']
  for (const [id, platform] of [[windows, 'windows'], [linux, 'linux']]) {
    lines.push('    "' + id + '"', '    {', '      "FileMapping"', '      {',
      '        "LocalPath" "' + platform + '/*"', '        "DepotPath" "."', '        "Recursive" "1"', '      }')
    for (const exclude of ['steam_appid.txt', '*.pdb', '*.key', '*.pem', '*.p12', '.env*', '*.apk', '*.aab', '*BackUpThisFolder*'])
      lines.push('      "FileExclusion" "' + exclude + '"')
    lines.push('    }')
  }
  lines.push('  }', '}', '')
  mkdirSync(root, { mode: 0o700 })
  for (const dir of ['content', 'content/windows', 'content/linux', 'output']) mkdirSync(join(root, dir))
  writeFileSync(join(root, 'preview.vdf'), lines.join('\n'), { flag: 'wx' })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , action, dir] = process.argv
  if (!dir || process.argv.length !== 4 || !['msix', 'steam'].includes(action))
    throw Error('Expected msix <package directory> or steam <unused staging directory>')
  if (action === 'msix') checkMSIX(dir)
  else steamPreview(dir, process.env)
  console.log(action === 'msix' ? 'Verified MSIX payload headers and credits' : 'Staged empty Steam preview. No SDK invoked.')
}
