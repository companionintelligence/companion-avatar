import { expect, test } from '@playwright/test'

import { AvatarOptions, isRocketboxAvatar } from '../packages/core/src/components/scene/avatar/AvatarOptions'
import { assertSpeechMode, harnessUrl } from './support/harnessUrl'

/**
 * The Microsoft Rocketbox avatars in the web build. Each one loads without a page error, its clip set
 * is there, and its face takes the shapes the file names with a prefix (AK_ for ARKit, AA_VI_ for the
 * visemes): the harness writes through the same canonical names the face rig uses.
 */
interface HarnessWindow {
  __harnessReady?: boolean
  __avatarLoaded?: boolean
  __harness: {
    listClips: () => string[]
    captureClip: (clip: string) => number
    setMorph: (entries: Record<string, number>) => number
    faceSnapshot: () => { jawOpen: number }
  }
}

const ROCKETBOX = Object.keys(AvatarOptions).filter((name) =>
  isRocketboxAvatar(AvatarOptions[name as keyof typeof AvatarOptions])
)

test('there are Rocketbox avatars to load', () => {
  expect(ROCKETBOX.length).toBeGreaterThan(0)
})

for (const avatar of ROCKETBOX) {
  test(`${avatar} loads, has its clips and drives its face`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(`${error.name}: ${error.message}`))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })

    await page.goto(harnessUrl({ avatar }), { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => (window as unknown as HarnessWindow).__harnessReady === true, undefined, {
      timeout: 30_000
    })
    await assertSpeechMode(page)
    await page.waitForFunction(() => (window as unknown as HarnessWindow).__avatarLoaded === true, undefined, {
      timeout: 60_000
    })

    const set = /female/i.test(avatar) ? 'female' : 'male'
    const clip = `rocketbox-${set}-idle`
    const clips = await page.evaluate(() => (window as unknown as HarnessWindow).__harness.listClips())
    expect(clips).toContain(clip)
    // The head can be located before the mixer has registered its actions.
    await expect
      .poll(() => page.evaluate((name) => (window as unknown as HarnessWindow).__harness.captureClip(name), clip), {
        timeout: 30_000
      })
      .toBeGreaterThan(0)

    const drivable = await page.evaluate(() =>
      (window as unknown as HarnessWindow).__harness.setMorph({ jawOpen: 0.8, viseme_aa: 0.6 })
    )
    expect(drivable).toBeGreaterThanOrEqual(2)
    await expect
      .poll(() => page.evaluate(() => (window as unknown as HarnessWindow).__harness.faceSnapshot().jawOpen))
      .toBeGreaterThan(0.5)

    expect(errors).toEqual([])
  })
}
