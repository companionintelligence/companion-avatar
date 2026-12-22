// Invoke the pinned SDK's build command with a fix scoped to its generated copy.
// An ID restored by visionOS survives process exit. The SDK's Swift dictionary
// does not, and the default WindowGroup force-unwraps that missing scene.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { installRoom } from './install-room.mjs'

export function restoreWindow(source) {
  const target = '            let spatialScene = SpatialApp.Instance.getScene(windowData)\n' +
    '            SpatialSceneView(spatialScene: spatialScene!)'
  const parts = source.split(target)
  if (parts.length !== 3 || !parts[1].includes('.windowStyle(.plain)') ||
    !parts[2].includes('.windowStyle(.volumetric)')) throw new Error('Review WebSpatial scene template')
  const view = style => `            Group {
                if let scene = app.getScene(windowData) {
                    SpatialSceneView(spatialScene: scene)
                } else {
                    ProgressView().task {
                        guard !Task.isCancelled, app.getScene(windowData) == nil else { return }
                        windowData = app.createScene(startURL, .${style}, .visible, app.getSceneOptions()).id
                    }
                }
            }`
  return parts[0] + view('window') + parts[1] + view('volume') + parts[2]
}

export function patchProject(project) {
  const file = join(project, 'web-spatial/WebSpatialApp.swift')
  const updated = restoreWindow(readFileSync(file, 'utf8'))
  installRoom(project, updated)
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const loadBuilder = createRequire(import.meta.url)
  if (process.argv[2] !== 'build') throw new Error('Only a local WebSpatial build is allowed')
  if (loadBuilder('@webspatial/builder/package.json').version !== '1.1.0') {
    throw new Error('Check WebSpatial window restoration before changing builder versions')
  }
  const resources = loadBuilder('@webspatial/builder/dist/lib/resource')
  const initialize = resources.ResourceManager.initPlatform
  resources.ResourceManager.initPlatform = function (platform) {
    initialize.call(this, platform)
    patchProject(resources.PROJECT_DIRECTORY)
  }
  loadBuilder('@webspatial/builder/dist')()
}
