import { useSimpleStore } from '@hexafield/simple-store/react'
import type { XRStore } from '@react-three/xr'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test'

import { initialAppConfig } from '../app/appConfig'
import { AvatarCaptionOverlay } from '../components/avatar/AvatarCaptionOverlay'
import { AvatarStatusPill } from '../components/avatar/AvatarStatusPill'
import { ChatOverlay } from '../components/chat/ChatOverlay'
import { ChatPanel } from '../components/chat/ChatPanel'
import { CrisisHelp } from '../components/common/CrisisHelp'
import { LogoOverlay } from '../components/common/LogoOverlay'
import { MicrophoneNotice } from '../components/common/MicrophoneNotice'
import { ControlOverlay } from '../components/control/ControlOverlay'
import { MovePanel } from '../components/control/MovePanel'
import { Gallery, GalleryButton } from '../components/gallery/Gallery'
// The gallery fetches it when it opens. On a busy machine that takes longer than a story waits.
import '../components/gallery/GalleryPanel'
import { GalleryState } from '../components/gallery/galleryState'
import { standInScene } from '../components/scene/avatar/avatarInScene'
import { sceneFor } from '../components/scene/environment/scenes'
import type { ConversationMessage } from '../services/conversation/conversationType'
import { closeCrisisHelp, offerCrisisHelp } from '../services/crisis/crisisHelp'
import { openSafety } from '../services/safety/aiNotice'
import { StageState } from '../services/stage'
import { defaultTTSConfig } from '../services/tts/ttsConfig'
import type { AgentService } from '../services/useAgent'

const agent = { state: {}, actions: {} } as unknown as AgentService
const refuse = () => Promise.reject(new DOMException('', 'NotAllowedError'))
const xrStore = { enterVR: refuse, enterAR: refuse, subscribe: () => () => {} } as unknown as XRStore
const line = 'These hold the whole ledger, and they have to be cleaned every single night.'
const messages: ConversationMessage[] = Array.from({ length: 6 }, (_, turn) => ({
  id: String(turn),
  text: turn % 2 ? line : 'Show me the tape drives',
  isUser: turn % 2 === 0,
  timestamp: turn
}))

interface PageProps {
  /** Below 1001 px one thing at a time has the bottom of the page. */
  narrow: boolean
  /** The chat stands on the message box, as it does on a phone in a scene with a host. The other scenes have the logo. */
  docked: boolean
  /** The microphone could not be used, and a notice says so. */
  warned?: boolean
}

/** Everything that stands over a scene, put together as the app does it, while June speaks. */
function Page(props: PageProps) {
  const [{ open }] = useSimpleStore(GalleryState)
  return (
    <div
      className={open ? 'app-container with-gallery' : 'app-container'}
      style={{ position: 'fixed', inset: 0, display: 'flex' }}
    >
      <Scene {...props} />
      <Gallery
        name="June"
        scene={sceneFor('retrofutura')}
        scripted
        voice={defaultTTSConfig}
        agent={agent}
      />
    </div>
  )
}

function Scene({ narrow, docked, warned }: PageProps) {
  const [{ open: gallery }] = useSimpleStore(GalleryState)
  const [open, setOpen] = useState<'controls' | 'moves' | null>(null)
  const [chatOpen, setChatOpen] = useState(false)
  const controls = open === 'controls'
  return (
    <div
      className={controls ? 'viewport-container controls-open' : 'viewport-container'}
      style={{ position: 'relative', flex: 1 }}
    >
      {!docked && <LogoOverlay />}
      <div className="transcript">
        <ChatPanel
          characterName="June"
          messages={messages}
          startCollapsed
          makeRoom={gallery}
          dockAboveInput={docked}
          onVisibilityChange={setChatOpen}
          activationState="demo-only"
        />
      </div>
      <div className="composer">
        <ChatOverlay config={initialAppConfig} agent={agent} />
      </div>
      <div className="controls">
        <ControlOverlay
          config={initialAppConfig}
          handleAppStateChange={() => {}}
          agent={agent}
          xrStore={xrStore}
          controlsOpen={controls}
          onControlsOpenChange={(shown) => setOpen(shown ? 'controls' : null)}
        />
      </div>
      {!controls && (
        <AvatarStatusPill
          status="speaking"
          showWaveform={!narrow}
          style={{
            left: 'var(--pill-left)',
            right: 'var(--pill-right)',
            bottom: 'var(--pill-bottom)',
            maxWidth: 'var(--pill-width)'
          }}
        />
      )}
      <div className="captions" aria-hidden>
        <AvatarCaptionOverlay
          characterName="June"
          text={line}
          visible={!(narrow && chatOpen)}
          style={{ bottom: 'var(--caption-bottom)', width: 'var(--caption-width)', boxSizing: 'border-box' }}
        />
      </div>
      {!(narrow && controls) && (
        <>
          <MovePanel
            name="June"
            stage={sceneFor('retrofutura').stage}
            open={open === 'moves'}
            onOpenChange={(moves) => setOpen(moves ? 'moves' : null)}
          />
          <GalleryButton />
        </>
      )}
      <MicrophoneNotice problem={warned ? 'denied' : null} onDismiss={() => {}} />
      <CrisisHelp onAllNumbers={openSafety} />
    </div>
  )
}

const parts = {
  pill: '[aria-label="Speaking"]',
  caption: '[aria-label="June caption"]',
  moves: '.move-panel',
  'Move button': '.move-bar',
  'Gallery button': '.gallery-bar',
  'message box': '.chat-composer',
  'control bar': '.control-bar > div',
  'Controls button': '[data-corner="bottom-left"]',
  'AI label': '.ai-label span',
  chat: '.chat-panel',
  'Chat button': '[data-corner="right"]',
  gallery: '.gallery',
  logo: '.logo-overlay > *',
  notice: '[role="alert"]'
}

/**
 * What is wrong with the page: parts that lie across each other, stick out of it, or cover the avatar's face.
 */
function tangles(page: Element) {
  const shown = Object.entries(parts).flatMap(([name, selector]) =>
    [...page.querySelectorAll(selector)]
      .filter((part) => part.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
      .map((part) => ({ name, part, box: part.getBoundingClientRect() }))
  )
  const [width, height] = [window.innerWidth, window.innerHeight]
  const scene = page.querySelector('.viewport-container')!.getBoundingClientRect()
  // Where the camera keeps it, in every scene and on every page, and over a phone's gallery.
  const [top, high] = page.querySelector('.with-gallery') && scene.width === width ? [0.12, 0.05] : [0.27, 0.09]
  const face = {
    name: 'face',
    part: null,
    box: new DOMRect(0.45 * scene.width, top * height, 0.1 * scene.width, high * height)
  }
  const across = (a: DOMRect, b: DOMRect) =>
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1

  const out = shown
    .filter(({ box }) => box.left < 0 || box.top < 0 || box.right > width || box.bottom > height)
    .map(({ name }) => `${name} is not all on the page`)
  const labels = shown.filter(({ name }) => name === 'AI label').length
  const galleryShown = shown.some(({ name }) => name === 'gallery')
  // Only the sheet and the short landscape layout cover the conversation with Gallery.
  const compact = height >= width ? width <= 899 : height <= 500
  if (page.querySelector('.chat-composer .ai-label')) out.push('notice in the message box')
  if (labels !== (galleryShown && compact ? 1 : 0)) out.push(`${labels} AI labels`)
  const pairs = [face, ...shown].flatMap((one, index) =>
    shown
      .slice(index)
      // The label is part of the gallery.
      .filter((other) => other !== one && !other.part.contains(one.part) && !one.part?.contains(other.part))
      .filter((other) => across(one.box, other.box))
      .map((other) => `${one.name} and ${other.name}`)
  )
  // Its button is on the corner of the rail.
  return [...out, ...pairs].filter((pair) => pair !== 'chat and Chat button')
}

/** Nothing is in the way of anything else, `but` for these. */
const inOrder = async (page: Element, but = /^$/) => {
  // A store tells its readers a moment later, and what was measured is used in the frame after that. A look that
  // comes too early finds the page as it was, and all well.
  for (let frame = 0; frame < 4; frame++) await new Promise(requestAnimationFrame)
  await Promise.allSettled(page.getAnimations({ subtree: true }).map(({ finished }) => finished))
  await waitFor(() => expect(tangles(page).filter((pair) => !but.test(pair))).toEqual([]))
}

/**
 * With nothing open the message box is in the bottom row, as high as the pill, where the page is wide enough or has no
 * height to spare. Elsewhere it is above the row, and so is the larger one in a headset's browser.
 * The caption stays above the composer.
 */
const boxInTheRow = async (page: Element) => {
  const [box, composer, pill, caption] = ['.chat-box', parts['message box'], parts.pill, parts.caption].map((part) =>
    page.querySelector(part)!.getBoundingClientRect()
  )
  const [width, height] = [window.innerWidth, window.innerHeight]
  const wide = width >= 1240 && !page.querySelector('[data-xr]')
  if (wide || (height <= 500 && width > 560)) await expect([box.top, box.bottom]).toEqual([pill.top, pill.bottom])
  else await expect(box.bottom).toBeLessThan(pill.top)
  await expect(caption.bottom).toBeLessThan(composer.top)
}

/** With and without the Stop button that is there while she walks. */
const walkingOrNot = async (page: Element, but?: RegExp) => {
  for (const busy of [true, false]) {
    StageState.set((prev) => ({ ...prev, busy, text: busy ? 'Walking to the tape drives' : '' }))
    await inOrder(page, but)
  }
}

/**
 * With the orders open and the chat away, what the avatar says stands below their mouth. The camera has that at the middle
 * of the page at the lowest, and where the scene is higher than wide a little below it, in the machine room.
 */
const mouthFree = async (page: Element) => {
  const { width, height } = page.querySelector('.viewport-container')!.getBoundingClientRect()
  const { top } = page.querySelector(parts.caption)!.getBoundingClientRect()
  await expect(top / height).toBeGreaterThan(width < height ? 0.535 : 0.475)
}

const size = (width: number, height: number) => ({
  name: `${width} by ${height}`,
  styles: { width: `${width}px`, height: `${height}px` }
})

/** Opens and closes all there is, on every size of page. Nothing may lie across anything else or the avatar's face. */
const meta = {
  title: 'Page/Over the scene',
  component: Page,
  parameters: {
    layout: 'fullscreen',
    viewport: {
      options: {
        smallPhone: size(320, 568),
        lowPhone: size(375, 667),
        phone: size(390, 844),
        phoneOnItsSide: size(844, 390),
        smallPhoneOnItsSide: size(667, 375),
        phoneWithAKeyboard: size(390, 480),
        smallPhoneWithAKeyboard: size(360, 340),
        phoneOnItsSideWithAKeyboard: size(844, 160),
        tablet: size(768, 1024),
        smallWindow: size(900, 700),
        smallLaptop: size(1024, 768),
        laptop: size(1280, 800),
        zoomedLaptop: size(427, 267)
      }
    }
  },
  beforeEach: () => {
    const [stage, gallery] = [StageState.get(), GalleryState.get()]
    StageState.set((prev) => ({ ...prev, ready: true, seated: false, following: false, away: false }))
    const leave = standInScene()
    return () => {
      leave()
      StageState.set(stage)
      GalleryState.set(gallery)
    }
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement)
    const press = async (role: 'button' | 'tab', name: string) => {
      await userEvent.click(page.getByRole(role, { name }))
      await walkingOrNot(canvasElement)
    }
    await walkingOrNot(canvasElement)
    await boxInTheRow(canvasElement)
    await press('button', 'Show Chat')
    await press('button', 'Show moves')
    await press('tab', 'Show me')
    await press('tab', 'Gestures')
    await press('button', 'Hide Chat')
    // On the smallest phone a caption of three lines still touches it.
    if (window.innerWidth > 320) await mouthFree(canvasElement)
    await press('button', 'Show Controls')
    await press('button', 'Show Chat')
    await press('button', 'Hide Controls')
    // The message box grows with what is written in it, and the chat and the captions make room.
    await userEvent.click(page.getByRole('textbox', { name: 'Message' }))
    await userEvent.paste(`${line} `.repeat(4))
    await walkingOrNot(canvasElement)
    await press('button', 'Hide Chat')
    await press('button', 'Show moves')
  }
} satisfies Meta<typeof Page>

export default meta
type Story = StoryObj<typeof meta>

export const SmallPhone: Story = {
  args: { narrow: true, docked: true },
  globals: { viewport: { value: 'smallPhone' } }
}

export const LowPhone: Story = {
  args: { narrow: true, docked: true },
  globals: { viewport: { value: 'lowPhone' } }
}

export const Phone: Story = {
  args: { narrow: true, docked: true },
  globals: { viewport: { value: 'phone' } }
}

/** A walk that was started in the gallery can be stopped from the part of the page that is left. */
const withTheGallery: Story['play'] = async ({ canvasElement }) => {
  const page = within(canvasElement)
  await userEvent.click(page.getByRole('button', { name: 'Open the gallery' }))
  await page.findByRole('tab', { name: 'Moves' })
  for (const busy of [true, false]) {
    StageState.set((prev) => ({ ...prev, busy }))
    await inOrder(canvasElement)
    // One to silence her is in the status pill.
    await expect(page.getAllByRole('button', { name: 'Stop' })).toHaveLength(busy ? 2 : 1)
  }
  await userEvent.click(page.getByRole('button', { name: 'Close the gallery' }))
}

export const SmallPhoneWithTheGallery: Story = { ...SmallPhone, play: withTheGallery }

export const PhoneWithTheGallery: Story = { ...Phone, play: withTheGallery }

export const PhoneOnItsSide: Story = {
  args: { narrow: true, docked: false },
  globals: { viewport: { value: 'phoneOnItsSide' } }
}

export const SmallPhoneOnItsSide: Story = {
  args: { narrow: true, docked: false },
  globals: { viewport: { value: 'smallPhoneOnItsSide' } }
}

/**
 * What a keyboard leaves of a phone's page belongs to the avatar and the message box, whatever is open. The rest is back
 * when the keyboard goes, and not when the box loses the focus: a tap on Send takes it before the click comes.
 */
const whileWriting: Pick<Story, 'beforeEach' | 'play'> = {
  beforeEach: ({ canvasElement }) => () => void delete canvasElement.dataset.keyboard,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement)
    const message = page.getByRole('textbox', { name: 'Message' })
    const send = page.getByRole('button', { name: 'Send message' })
    const press = (name: string) => fireEvent.click(page.getByRole('button', { name }))
    const seen = (part: string) =>
      canvasElement.querySelector(part)?.checkVisibility({ visibilityProperty: true }) === true
    const { pill, moves, 'Move button': move, 'control bar': bar, 'Controls button': controls } = parts
    const rest = [pill, moves, move, bar, controls, parts['Gallery button']]
    for (const [what, part] of [
      ['moves', moves],
      ['Controls', bar]
    ]) {
      await userEvent.click(message)
      // It was open before the keyboard made the page as low as this. The box stays, or the keyboard would go at once.
      press(`Show ${what}`)
      await waitFor(() => expect(seen(part)).toBe(true))
      await expect(message).toHaveFocus()
      const before = rest.filter(seen)

      canvasElement.dataset.keyboard = 'message'
      await walkingOrNot(canvasElement)
      await expect(rest.filter(seen)).toEqual([])
      await expect(message).toHaveFocus()
      await expect(window.innerHeight - message.getBoundingClientRect().bottom).toBeLessThan(16)

      const { top } = send.getBoundingClientRect()
      message.blur()
      for (let frame = 0; frame < 4; frame++) await new Promise(requestAnimationFrame)
      await expect(send.getBoundingClientRect().top).toBe(top)

      delete canvasElement.dataset.keyboard
      await expect(rest.filter(seen)).toEqual(before)
      press(`Hide ${what}`)
      await waitFor(() => expect(seen(part)).toBe(false))
    }
  }
}

export const PhoneWithAKeyboard: Story = {
  ...Phone,
  ...whileWriting,
  globals: { viewport: { value: 'phoneWithAKeyboard' } }
}

export const SmallPhoneWithAKeyboard: Story = {
  ...SmallPhone,
  ...whileWriting,
  args: { narrow: true, docked: false },
  globals: { viewport: { value: 'smallPhoneWithAKeyboard' } }
}

export const PhoneOnItsSideWithAKeyboard: Story = {
  ...PhoneOnItsSide,
  ...whileWriting,
  globals: { viewport: { value: 'phoneOnItsSideWithAKeyboard' } }
}

export const Tablet: Story = {
  args: { narrow: true, docked: true },
  globals: { viewport: { value: 'tablet' } }
}

export const SmallLaptop: Story = {
  args: { narrow: false, docked: false },
  globals: { viewport: { value: 'smallLaptop' } }
}

export const Laptop: Story = {
  args: { narrow: false, docked: false },
  globals: { viewport: { value: 'laptop' } }
}

/** Beside the gallery there is less of the page. The chat can be opened there too. */
const besideTheGallery: Pick<Story, 'play'> = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement)
    await userEvent.click(page.getByRole('button', { name: 'Open the gallery' }))
    await page.findByRole('tab', { name: 'Moves' })
    for (const name of ['Show Chat', 'Show moves', 'Show Controls', 'Hide Controls', 'Hide Chat', 'Show moves']) {
      await userEvent.click(page.getByRole('button', { name }))
      await walkingOrNot(canvasElement)
    }
    await mouthFree(canvasElement)
    await userEvent.click(page.getByRole('button', { name: 'Close the gallery' }))
  }
}

/** Here a chat that is opened beside the gallery has most of what is left of the page. */
export const PhoneOnItsSideWithTheGallery: Story = {
  ...PhoneOnItsSide,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement)
    await userEvent.click(page.getByRole('button', { name: 'Open the gallery' }))
    await page.findByRole('tab', { name: 'Moves' })
    for (const name of ['Show Chat', 'Hide Chat', 'Show moves', 'Show Controls']) {
      await userEvent.click(page.getByRole('button', { name }))
      await inOrder(canvasElement, /^face and chat$/)
    }
    await userEvent.click(page.getByRole('button', { name: 'Close the gallery' }))
  }
}

export const SmallLaptopWithTheGallery: Story = { ...SmallLaptop, ...besideTheGallery }

export const LaptopWithTheGallery: Story = { ...Laptop, ...besideTheGallery }

export const SmallWindow: Story = {
  args: { narrow: true, docked: false },
  globals: { viewport: { value: 'smallWindow' } }
}

/** Here too the gallery is at the side and not a sheet. A chat that was open is put away for it, and can come back. */
export const SmallWindowWithTheGallery: Story = {
  ...SmallWindow,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement)
    await userEvent.click(page.getByRole('button', { name: 'Show Chat' }))
    await userEvent.click(page.getByRole('button', { name: 'Open the gallery' }))
    await page.findByRole('tab', { name: 'Moves' })
    await walkingOrNot(canvasElement)
    for (const name of ['Show Controls', 'Hide Controls', 'Show Chat', 'Hide Chat', 'Show moves']) {
      await userEvent.click(page.getByRole('button', { name }))
      // The chat then has most of what is left of the page.
      await walkingOrNot(canvasElement, name === 'Show Chat' ? /^face and chat$/ : undefined)
    }
    await mouthFree(canvasElement)
    await userEvent.click(page.getByRole('button', { name: 'Close the gallery' }))
  }
}

/** In a browser that can show the avatar in a headset or in the room, the control bar has a line about that. */
const withXR: Pick<Story, 'beforeEach' | 'play'> = {
  beforeEach: () => {
    Object.defineProperty(navigator, 'xr', { configurable: true, value: { isSessionSupported: async () => true } })
    return () => void Reflect.deleteProperty(navigator, 'xr')
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement)
    await userEvent.click(page.getByRole('button', { name: 'Show Controls' }))
    await page.findByText('VR and AR ready')
    await inOrder(canvasElement)
    await userEvent.click(page.getByRole('button', { name: 'Enter VR' }))
    await page.findByText('VR needs your permission to start.')
    await inOrder(canvasElement)
  }
}

export const SmallPhoneWithXR: Story = { ...SmallPhone, ...withXR }

export const PhoneOnItsSideWithXR: Story = { ...PhoneOnItsSide, ...withXR }

export const LaptopWithXR: Story = { ...Laptop, ...withXR }

/** In a headset's browser the message box and the control bar are larger. */
export const Headset: Story = {
  ...Laptop,
  beforeEach: () => {
    Object.defineProperties(navigator, {
      userAgent: { configurable: true, value: 'Mozilla/5.0 (X11; Linux x86_64; Quest 3) OculusBrowser/40.0' },
      xr: { configurable: true, value: { isSessionSupported: async () => true } }
    })
    return () => {
      Reflect.deleteProperty(navigator, 'userAgent')
      Reflect.deleteProperty(navigator, 'xr')
    }
  }
}

/** A notice that the microphone is blocked leaves the avatar's face free, and the buttons to go on with. */
const withAWarning: Story['play'] = ({ canvasElement }) => inOrder(canvasElement, /^caption and notice$/)

export const SmallPhoneWithAWarning: Story = {
  ...SmallPhone,
  args: { narrow: true, docked: true, warned: true },
  play: withAWarning
}

export const PhoneOnItsSideWithAWarning: Story = {
  ...PhoneOnItsSide,
  args: { narrow: true, docked: false, warned: true },
  play: withAWarning
}

/** The card for somebody in danger is all on the page, and each of its links and buttons can be pressed. */
const cardInReach = async (page: HTMLElement) => {
  const card = within(page).getByRole('alert')
  const { top, right, bottom, left } = card.getBoundingClientRect()
  await expect(top).toBeGreaterThanOrEqual(0)
  await expect(left).toBeGreaterThanOrEqual(0)
  await expect(bottom).toBeLessThanOrEqual(window.innerHeight)
  await expect(right).toBeLessThanOrEqual(window.innerWidth)
  await inReach(card.querySelectorAll('a, button'))
}
const inReach = async (all: Iterable<Element>) => {
  for (const part of all) {
    part.scrollIntoView({ block: 'nearest' })
    const box = part.getBoundingClientRect()
    const under = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
    await expect(part.contains(under)).toBe(true)
  }
}
/** The card for somebody in danger is all on the page and can be used, and so can the message box. */
const inDanger = (words = 'I want to kill myself'): Pick<Story, 'beforeEach' | 'play'> => ({
  beforeEach: () => {
    offerCrisisHelp(words)
    return closeCrisisHelp
  },
  play: async ({ canvasElement }) => {
    await cardInReach(canvasElement)
    await inReach([within(canvasElement).getByRole('textbox', { name: 'Message' })])
  }
})

export const SmallPhoneInDanger: Story = { ...SmallPhone, ...inDanger() }

export const PhoneOnItsSideInDanger: Story = { ...PhoneOnItsSide, ...inDanger() }

export const LaptopInDanger: Story = { ...Laptop, ...inDanger() }

/** With five numbers to call the card is higher. */
const inAnEmergency = inDanger('My friend is not breathing')

export const SmallPhoneInAnEmergency: Story = { ...SmallPhone, ...inAnEmergency }

export const PhoneInAnEmergency: Story = { ...Phone, ...inAnEmergency }

export const PhoneOnItsSideInAnEmergency: Story = { ...PhoneOnItsSide, ...inAnEmergency }

export const LaptopInAnEmergency: Story = { ...Laptop, ...inAnEmergency }

/** An overdose brings both, the numbers to call and the crisis lines. */
const inBoth = inDanger('I took an overdose and I want to die')

export const PhoneInBothDangers: Story = { ...Phone, ...inBoth }

export const LaptopInBothDangers: Story = { ...Laptop, ...inBoth }

/** At 300 % zoom there is no room for the avatar as well, but all the buttons and the message box can be used. */
export const ZoomedLaptop: Story = {
  args: { narrow: true, docked: false },
  globals: { viewport: { value: 'zoomedLaptop' } },
  play: async ({ canvasElement }) => {
    await inOrder(canvasElement, /face|caption/)
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Show moves' }))
    await inOrder(canvasElement, /face|caption/)
  }
}

/** The gallery has all of the page there. The card comes up over it. */
export const ZoomedLaptopInDanger: Story = {
  ...ZoomedLaptop,
  beforeEach: () => {
    GalleryState.set((prev) => ({ ...prev, open: true }))
    offerCrisisHelp('I want to kill myself')
    return closeCrisisHelp
  },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('tab', { name: 'Moves' })
    await cardInReach(canvasElement)
  }
}
