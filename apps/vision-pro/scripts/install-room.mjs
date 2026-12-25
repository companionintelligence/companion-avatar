// Modify only a generated, disposable WebSpatial project.
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const files = [
  'JuneMotion.swift',
  'JuneRig.swift',
  'JuneSpace.swift',
  'JuneNavigation.swift',
  'JuneAudio.swift',
  'JuneVoice.swift',
  'JuneFeet.swift',
  'JuneRoom'
]

function insert(source, needle, text) {
  if (source.split(needle).length !== 2) throw Error('Review WebSpatial template for ' + needle)
  return source.replace(needle, text + needle)
}
export function addSpace(source) {
  const windowID = 'SpatialScene.WindowStyle.window.rawValue'
  if (source.includes('JuneRoomView')) throw Error('Already installed June room')
  return insert(
    insert(
      source,
      '\n        }\n        defaultValue: {\n            let scene = SpatialApp.Instance.createScene(\n                startURL,\n                .window,',
      '\n            .modifier(RoomEntry(windowID: ' + windowID + '))'
    ),
    '        WindowGroup(id: "loading",',
    '        ImmersiveSpace(id: "JuneRoom") {\n            JuneRoomView(windowID: ' +
      windowID +
      ')\n        }\n        .immersionStyle(selection: .constant(.mixed), in: .mixed)\n\n'
  )
}
export function addResources(project) {
  if (project.includes('JuneRig.swift')) throw Error('Already installed June resources')
  for (const [i, name] of files.entries()) {
    const isSwift = name.endsWith('.swift')
    const build = 'CF701400000000000000000' + i
    const ref = 'CF701500000000000000000' + i
    const type = isSwift ? 'sourcecode.swift' : 'folder'
    const phase = isSwift ? 'Sources' : 'Resources'
    project = insert(
      project,
      '/* End PBXBuildFile section */',
      '\t\t' + build + ' /* ' + name + ' in ' + phase + ' */ = {isa = PBXBuildFile; fileRef = ' + ref + '; };\n'
    )
    project = insert(
      project,
      '/* End PBXFileReference section */',
      '\t\t' +
        ref +
        ' /* ' +
        name +
        ' */ = {isa = PBXFileReference; lastKnownFileType = ' +
        type +
        '; path = ' +
        name +
        '; sourceTree = "<group>"; };\n'
    )
    project = insert(
      project,
      '\t\t\t\t2B06AEC32E4C1AE8000327E9 /* WebSpatialApp.swift */,',
      '\t\t\t\t' + ref + ' /* ' + name + ' */,\n'
    )
    project = insert(
      project,
      isSwift
        ? '\t\t\t\t2B06AEDE2E4C1AE8000327E9 /* WebSpatialApp.swift in Sources */,'
        : '\t\t\t\t2B2F1D712BEBFAAC006897EE /* Assets.xcassets in Resources */,',
      '\t\t\t\t' + build + ' /* ' + name + ' in ' + phase + ' */,\n'
    )
  }
  return project
}
export function installRoom(project, restored) {
  const native = join(project, 'web-spatial')
  const pbx = join(project, 'web-spatial.xcodeproj/project.pbxproj')
  const main = addSpace(restored)
  const pbxData = addResources(readFileSync(pbx, 'utf8'))
  execFileSync(process.execPath, [join(here, 'bake-room.mjs'), join(native, 'JuneRoom')], { stdio: 'inherit' })
  for (const f of files.filter((f) => f.endsWith('.swift')))
    copyFileSync(join(here, '../room', f), join(native, f))
  writeFileSync(join(native, 'WebSpatialApp.swift'), main)
  writeFileSync(pbx, pbxData)
}
