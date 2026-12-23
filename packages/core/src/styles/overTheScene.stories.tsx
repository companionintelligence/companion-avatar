import { useSimpleStore } from '@hexafield/simple-store/react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { expect, userEvent, waitFor, within } from 'storybook/test'

import { initialAppConfig } from '../app/appConfig'
import { AvatarCaptionOverlay } from '../components/avatar/AvatarCaptionOverlay'
import { AvatarStatusPill } from '../components/avatar/AvatarStatusPill'
import { ChatOverlay } from '../components/chat/ChatOverlay'
import { ChatPanel } from '../components/chat/ChatPanel'
import { ControlOverlay } from '../components/control/ControlOverlay'
import { MovePanel } from '../components/control/MovePanel'
import { Gallery, GalleryButton } from '../components/gallery/Gallery'
import { GalleryState } from '../components/gallery/galleryState'
import { sceneFor } from '../components/scene/environment/scenes'
import type { ConversationMessage } from '../services/conversation/conversationType'
import { StageState } from '../services/stage'
import { defaultTTSConfig } from '../services/tts/ttsConfig'
import type { AgentService } from '../services/useAgent'

const agent = { state: {}, actions: {} } as unknown as AgentService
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
  /** The chat stands on the message box, as it does on a phone in a scene with a host. */
  docked: boolean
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

function Scene({ narrow, docked }: PageProps) {
  const [open, setOpen] = useState<'controls' | 'moves' | null>(null)
  const [chatOpen, setChatOpen] = useState(false)
  const controls = open === 'controls'
  return (
    <div
      className={controls ? 'viewport-container controls-open' : 'viewport-container'}
      style={{ position: 'relative', flex: 1 }}
    >
      <div className="transcript">
        <ChatPanel
          characterName="June"
          messages={messages}
          startCollapsed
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
          xrStore={null}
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
            bottom: 'var(--pill-bottom)',
            maxWidth: 'var(--pill-width)',
            boxSizing: 'border-box'
          }}
        />
      )}
      <AvatarCaptionOverlay
        characterName="June"
        text={line}
        visible={!(narrow && chatOpen)}
        style={{ bottom: 'var(--caption-bottom)', width: 'var(--caption-width)', boxSizing: 'border-box' }}
      />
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
  chat: '.chat-panel',
  'Chat button': '[data-corner="right"]',
  gallery: '.gallery'
}

/** What is wrong with the page: parts that lie across each other, stick out of it, or cover the avatar's face. */
function tangles(page: Element) {
  const shown = Object.entries(parts)
    .map(([name, selector]) => ({ name, part: page.querySelector(selector) }))
    .filter(({ part }) => part?.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
    .map(({ name, part }) => ({ name, box: part!.getBoundingClientRect() }))
  const [width, height] = [window.innerWidth, window.innerHeight]
  // Where the camera keeps it, in every scene and on every page, and over a phone's gallery.
  const [top, high] = page.querySelector('.with-gallery') ? [0.12, 0.05] : [0.27, 0.09]
  const face = { name: 'face', box: new DOMRect(0.45 * width, top * height, 0.1 * width, high * height) }
  const across = (a: DOMRect, b: DOMRect) =>
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1

  const out = shown
    .filter(({ box }) => box.left < 0 || box.top < 0 || box.right > width || box.bottom > height)
    .map(({ name }) => `${name} is not all on the page`)
  const pairs = [face, ...shown].flatMap((one, index) =>
    shown
      .slice(index)
      .filter((other) => other !== one && across(one.box, other.box))
      .map((other) => `${one.name} and ${other.name}`)
  )
  // Its button is on the corner of the rail.
  return [...out, ...pairs].filter((pair) => pair !== 'chat and Chat button')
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
        phone: size(390, 844),
        phoneOnItsSide: size(844, 390),
        tablet: size(768, 1024),
        smallLaptop: size(1024, 768),
        laptop: size(1280, 800)
      }
    }
  },
  beforeEach: () => {
    const [stage, gallery] = [StageState.get(), GalleryState.get()]
    StageState.set((prev) => ({ ...prev, ready: true, seated: false, following: false, away: false }))
    return () => {
      StageState.set(stage)
      GalleryState.set(gallery)
    }
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement)
    /** With and without the Stop button that is there while she walks. */
    const inOrder = async () => {
      for (const busy of [true, false]) {
        StageState.set((prev) => ({ ...prev, busy, text: busy ? 'Walking to the tape drives' : '' }))
        await waitFor(() => expect(tangles(canvasElement)).toEqual([]))
      }
    }
    const press = async (role: 'button' | 'tab', name: string) => {
      await userEvent.click(page.getByRole(role, { name }))
      await inOrder()
    }
    await inOrder()
    await press('button', 'Show Chat')
    await press('button', 'Show moves')
    await press('tab', 'Show me')
    await press('tab', 'Gestures')
    await press('button', 'Hide Chat')
    await press('button', 'Show Controls')
    await press('button', 'Show Chat')
    await press('button', 'Hide Controls')
  }
} satisfies Meta<typeof Page>

export default meta
type Story = StoryObj<typeof meta>

export const SmallPhone: Story = {
  args: { narrow: true, docked: true },
  globals: { viewport: { value: 'smallPhone' } }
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
    await waitFor(() => expect(tangles(canvasElement)).toEqual([]))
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
