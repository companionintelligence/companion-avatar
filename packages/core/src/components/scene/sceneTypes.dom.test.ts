import { afterEach, expect, it } from 'vitest'

import { sceneInAddress } from './sceneTypes'

afterEach(() => window.history.replaceState({}, '', '/'))

// The links under Avatar in Settings, which the web app and the Vision Pro app both show.
it.each([
  ['', 'datacenter-1970s'],
  ['?env=datacenter-1970s', 'datacenter-1970s'],
  ['?env=none', 'none']
])('opens %s in the scene %s', (address, environment) => {
  window.history.replaceState({}, '', '/' + address)
  expect(sceneInAddress().environment).toBe(environment)
})
