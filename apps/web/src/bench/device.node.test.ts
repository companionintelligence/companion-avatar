import { describe, expect, it } from 'vitest'

import { browserName, chipName, powerSaving } from './device'

const APPLE = 'AppleWebKit/605.1.15 (KHTML, like Gecko)'
const CHROME = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0'

describe('browserName', () => {
  it.each([
    ['iPhone, Safari 18.5', `Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) ${APPLE} Version/18.5 Mobile/15E148 Safari/604.1`, 5],
    ['iPhone, Chrome 141', `Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) ${APPLE} CriOS/141.0.7390.41 Mobile/15E148 Safari/604.1`, 5],
    ['iPhone, inside an app', `Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) ${APPLE} Mobile/15E148`, 5],
    ['iPad, Safari 26.1', `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${APPLE} Version/26.1 Safari/605.1.15`, 5],
    ['Mac, Safari 26.1', `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${APPLE} Version/26.1 Safari/605.1.15`, 0],
    ['Windows, Edge 141', `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME} Safari/537.36 Edg/141.0.0.0`, 0],
    ['Android, Chrome 141', `Mozilla/5.0 (Linux; Android 10; K) ${CHROME} Mobile Safari/537.36`, 5],
    ['Linux, Firefox 144', 'Mozilla/5.0 (X11; Linux x86_64; rv:144.0) Gecko/20100101 Firefox/144.0', 0]
  ])('%s', (name, userAgent, touchPoints) => {
    expect(browserName(userAgent, touchPoints)).toBe(name)
  })

  it('takes the name a Chromium browser gives itself, whatever else is in its list', () => {
    const brands = [
      { brand: 'Not?A_Brand', version: '8' },
      { brand: 'Chromium', version: '141' },
      { brand: 'Microsoft Edge', version: '141' }
    ]
    expect(browserName(`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME} Safari/537.36 Edg/141.0.0.0`, 0, brands)).toBe('Windows, Microsoft Edge 141')
    expect(browserName(`Mozilla/5.0 (X11; Linux x86_64) ${CHROME} Safari/537.36`, 0, brands.slice(0, 2))).toBe('Linux, Chrome 141')
  })
})

describe('chipName', () => {
  it.each([
    ['Apple GPU', 'Apple GPU'],
    ['ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Pro, Unspecified Version)', 'Apple M3 Pro'],
    ['ANGLE (NVIDIA, NVIDIA GeForce RTX 4080 Laptop GPU (0x000027E0) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'NVIDIA GeForce RTX 4080 Laptop GPU'],
    ['ANGLE (AMD, Vulkan 1.4.318 (AMD Radeon RX 7900 XT (RADV NAVI31) (0x0000744C)), radv)', 'AMD Radeon RX 7900 XT (RADV NAVI31)'],
    ['ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL 4.6 (Core Profile) Mesa 25.2)', 'Mesa Intel(R) Graphics (RPL-S)'],
    // Firefox names a chip of the same class
    ['ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar', 'NVIDIA GeForce GTX 980'],
    ['Adreno (TM) 740', 'Adreno (TM) 740']
  ])('%s', (renderer, chip) => {
    expect(chipName(renderer)).toBe(chip)
  })
})

describe('powerSaving', () => {
  it('goes by the halved rate', () => {
    expect([30, 60, 120].map(powerSaving)).toEqual(['probably on', 'not seen', 'not seen'])
  })
})
