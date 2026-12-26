import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CAST } from '../../services/characters'
import { ConversationStatusState } from '../../services/conversation/conversationStatus'
import { director, enterStage, setStageStatus } from '../../services/stage'
import { defaultTTSConfig } from '../../services/tts/ttsConfig'
import { AvatarState, setSelectedAvatarModel } from '../scene/avatar/avatarState'
import { SCENES, sceneFor } from '../scene/environment/scenes'
import { Gallery, GalleryButton, GalleryRow } from './Gallery'
import { GalleryState, type Section } from './galleryState'

const [june, maya] = CAST
const actions = {
  submitMessage: vi.fn(async () => {}),
  speak: vi.fn(async () => {}),
  stopSpeaking: vi.fn()
}

function show(section: Section, scene = sceneFor('none'), scripted = true) {
  GalleryState.set({ here: false, open: true, pressed: true, section })
  return render(
    <>
      <GalleryButton />
      <Gallery scene={scene} scripted={scripted} voice={defaultTTSConfig} agent={{ actions }} />
    </>
  )
}
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const selected = () => screen.getByRole('tab', { selected: true })

/** Closing takes a step back in the history, which the browser reports a moment later. */
const settled = () => waitFor(() => expect(location.search).not.toContain('gallery'))

beforeEach(() => {
  vi.clearAllMocks()
  history.replaceState(null, '', '/?env=kitchen')
  enterStage(sceneFor('retrofutura').stage)
  setStageStatus({ ready: true })
  setSelectedAvatarModel(june.source)
})
afterEach(() => setStageStatus({ ready: false }))

describe('opening and closing', () => {
  it('loads when it is opened, takes the focus, and gives it back', async () => {
    GalleryState.set({ here: false, open: false, pressed: false, section: 'people' })
    render(
      <>
        <GalleryButton />
        <Gallery scene={sceneFor('none')} scripted voice={defaultTTSConfig} agent={{ actions }} />
      </>
    )
    expect(screen.queryByRole('region', { name: 'Gallery' })).toBeNull()

    const opener = screen.getByRole('button', { name: 'Open the gallery' })
    opener.focus()
    fireEvent.click(opener)
    // On a phone it hides the message box, so it says who is answering before it is all there.
    expect(screen.getByRole('region', { name: 'Gallery' })).toHaveTextContent(/No AI or person is answering|You are/)
    // The focus comes after the panel, in an effect, so on a busy computer the tab can be there without it for a moment.
    const people = await screen.findByRole('tab', { name: 'People' })
    await waitFor(() => expect(people).toHaveFocus())

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(screen.queryByRole('region', { name: 'Gallery' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Open the gallery' })).toHaveFocus()
    await settled()
  })

  it('goes with the browser’s Back and Forward buttons, and its address says where it is', async () => {
    GalleryState.set({ here: false, open: false, pressed: false, section: 'people' })
    render(
      <>
        <GalleryButton />
        <Gallery scene={sceneFor('none')} scripted voice={defaultTTSConfig} agent={{ actions }} />
      </>
    )
    press('Open the gallery')
    fireEvent.click(await screen.findByRole('tab', { name: 'Voices' }))
    expect(location.search).toBe('?env=kitchen&gallery=voices')

    act(() => history.back())
    await waitFor(() => expect(screen.queryByRole('tablist')).toBeNull())
    expect(location.search).toBe('?env=kitchen')
    act(() => history.forward())
    expect(await screen.findByRole('tabpanel', { name: 'Voices' })).toBeInTheDocument()

    // The step that opened it is taken back, and does not stay behind as a second copy of the page.
    press('Close the gallery')
    await settled()
    expect(history.state).toBeNull()
  })

  it('leaves the address behind when a page that was opened with it closes it', async () => {
    history.replaceState(null, '', '/?env=kitchen&gallery=voices')
    show('voices')
    await screen.findByRole('tablist')
    press('Close the gallery')
    expect(location.search).toBe('?env=kitchen')
  })

  it('keeps its arrow keys from the avatar', async () => {
    const heard = vi.fn()
    window.addEventListener('keydown', heard)
    show('say')
    fireEvent.keyDown(await screen.findByRole('button', { name: 'Come here' }), { key: 'ArrowDown' })
    expect(heard).not.toHaveBeenCalled()
    window.removeEventListener('keydown', heard)
  })

  it('leaves Escape to an avatar that is walking, and to a field', async () => {
    show('people')
    await screen.findByRole('tablist')
    setStageStatus({ busy: true })
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.getByRole('tablist')).toBeInTheDocument()
    setStageStatus({ busy: false })
    const field = document.body.appendChild(document.createElement('textarea'))
    fireEvent.keyDown(field, { key: 'Escape' })
    expect(screen.getByRole('tablist')).toBeInTheDocument()
    field.remove()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByRole('tablist')).toBeNull()
  })

  it('is offered in the settings only of a page that has it', async () => {
    const onOpen = vi.fn()
    const row = render(<GalleryRow style={{}} onOpen={onOpen} />)
    expect(row.container).toBeEmptyDOMElement()
    show('people')
    await screen.findByRole('tablist')
    press('Close the gallery')
    press(/^Gallery of people/)
    expect(onOpen).toHaveBeenCalledOnce()
    expect(await screen.findByRole('tablist')).toBeInTheDocument()
    press('Close the gallery')
    await settled()
  })

  it('moves between its sections with the arrow keys', async () => {
    show('people')
    fireEvent.keyDown(await screen.findByRole('tab', { name: 'People' }), { key: 'ArrowLeft' })
    expect(selected()).toHaveTextContent('Things to say')
    expect(selected()).toHaveFocus()
    expect(screen.getByRole('tabpanel', { name: 'Things to say' })).toBeInTheDocument()
    fireEvent.keyDown(selected(), { key: 'ArrowRight' })
    expect(selected()).toHaveTextContent('People')
  })

  it('grows and shrinks by its grip', async () => {
    show('people')
    await screen.findByRole('tablist')
    press('Make the gallery larger')
    expect(screen.getByRole('region', { name: 'Gallery' })).toHaveAttribute('data-tall', 'true')
    press('Make the gallery smaller')
    expect(screen.getByRole('region', { name: 'Gallery' })).toHaveAttribute('data-tall', 'false')
  })
})

describe('people', () => {
  it('are shown when they are chosen', async () => {
    show('people')
    fireEvent.click(await screen.findByRole('radio', { name: /^Maya/ }))
    expect(AvatarState.get().selectedModel).toBe(maya.source)
  })

  it('say who is at home in a scene', async () => {
    show('people', sceneFor('kitchen'))
    expect(await screen.findByText(/^Maya is at home/)).toBeInTheDocument()
  })
})

describe('moves', () => {
  it('are orders to the avatar', async () => {
    const order = vi.spyOn(director, 'order')
    show('moves')
    await screen.findByRole('tablist')
    press(/^Wave/)
    press(/^Surprised/)
    press(/^Turn around/)
    expect(order.mock.calls.map(([actions]) => actions)).toEqual([
      { do: 'perform', move: 'wave' },
      [{ do: 'feel', feeling: 'surprised' }],
      [{ do: 'turn', side: 'around' }]
    ])
  })

  it('play one after another until they are stopped, or the gallery closes', async () => {
    const order = vi.spyOn(director, 'order')
    show('moves')
    await screen.findByRole('tablist')
    press('Play them all')
    expect(screen.getByRole('status')).toHaveTextContent(/^Wave, 1 of \d+$/)
    press('Stop')
    expect(order).toHaveBeenLastCalledWith({ do: 'stop' })
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    expect(screen.getByRole('button', { name: 'Play them all' })).toBeInTheDocument()
  })

  it('can be stopped when only one plays, and show which', async () => {
    show('moves')
    await screen.findByRole('tablist')
    press(/^Dance/)
    expect(screen.getByRole('button', { name: /^Dance/ })).toHaveAttribute('aria-current', 'true')
    press(/^Bow/)
    expect(screen.getByRole('button', { name: /^Dance/ })).not.toHaveAttribute('aria-current')
    press('Stop')
    expect(screen.getByRole('button', { name: /^Bow/ })).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('button', { name: 'Play them all' })).toBeInTheDocument()
  })

  it('leave out gestures for an avatar with no arms', async () => {
    setSelectedAvatarModel('orb:green')
    show('moves')
    await screen.findByRole('tablist')
    expect(screen.queryByRole('button', { name: 'Play them all' })).toBeNull()
    expect(screen.getByRole('button', { name: /^Come here/ })).toBeInTheDocument()
  })
})

it('says so where nobody can be shown, and offers no orders', async () => {
  AvatarState.set((now) => ({ ...now, failedModel: now.selectedModel }))
  setStageStatus({ ready: false })
  const { unmount } = show('moves')
  expect(await screen.findByText(/there is nobody to move/)).toBeInTheDocument()
  unmount()
  show('say')
  expect(await screen.findByRole('button', { name: 'Tell me a joke' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Come here' })).toBeNull()
})

describe('voices', () => {
  it('are heard from the avatar itself when that is who is on screen', async () => {
    show('voices')
    await screen.findByRole('tablist')
    press('Hear June')
    expect(actions.speak.mock.calls.join(' ')).toContain('I’m June')
  })

  it('give way to the avatar when it is asked something, and leave its own voice alone', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockReturnValue()
    const device = { getVoices: () => [], speak: vi.fn(), cancel: vi.fn() }
    vi.stubGlobal('speechSynthesis', device)
    vi.stubGlobal('SpeechSynthesisUtterance', class {})
    const status = (now: 'idle' | 'thinking' | 'speaking') =>
      act(() => ConversationStatusState.set({ status: now }))
    show('voices')
    await screen.findByRole('tablist')

    press('Hear Maya')
    status('thinking')
    expect(pause).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Hear Maya' })).toBeInTheDocument()

    // Nobody has recorded Ruby, so she has a voice of the device, which the avatar may use after her.
    status('idle')
    press('Hear Ruby')
    await waitFor(() => expect(device.speak).toHaveBeenCalled())
    act(() => device.speak.mock.calls[0][0].onend())
    status('speaking')
    expect(device.cancel).not.toHaveBeenCalled()
    status('idle')
    vi.unstubAllGlobals()
  })
})

describe('the scene cards', () => {
  it('keeps the other scenes in order with the gallery still open', async () => {
    show('scenes', sceneFor('kitchen'))
    const other = await screen.findByRole('group', { name: 'Other scenes' })
    const links = within(other).getAllByRole('link')
    expect(links.map((link) => link.getAttribute('href'))).toEqual(
      SCENES.filter(({ id }) => !id.startsWith('museum-')).map(({ id }) => `?env=${id}&gallery=scenes`)
    )
    expect(screen.getAllByRole('link')).toHaveLength(SCENES.length)
    expect(screen.getByRole('link', { current: 'page' })).toHaveTextContent('Kitchen')
  })

  it('offers four direct room links under Computer history, with the current decade marked', async () => {
    history.replaceState(null, '', '/?env=museum-1980s&gallery=scenes')
    show('scenes', sceneFor('museum-1980s'))
    const museum = await screen.findByRole('group', { name: 'Computer history' })
    const links = within(museum).getAllByRole('link')
    expect(links).toHaveLength(4)
    for (const [i, decade] of ['1960s', '1970s', '1980s', '1990s'].entries()) {
      expect(links[i]).toHaveAttribute('href', `?env=museum-${decade}`)
      expect(links[i].querySelector('strong')).toHaveTextContent(decade)
      expect(links[i].querySelector('img')).toHaveAttribute('src', `/assets/environments/museum-${decade}/card.webp`)
    }
    expect(screen.getByRole('link', { current: 'page' })).toBe(links[2])
    fireEvent.error(links[2].querySelector('img')!)
    expect(links[2]).toHaveAccessibleName(/1980s.*Pixels and sound/)
  })
})

describe('things to say', () => {
  it('are sent as if they had been typed', async () => {
    show('say')
    await screen.findByRole('tablist')
    press('Take two steps back')
    press('Tell me a joke')
    expect(actions.submitMessage.mock.calls).toEqual([['Take two steps back'], ['Tell me a joke']])
  })

  it('keep to the script of a host until a model is connected', async () => {
    const { unmount } = show('say', sceneFor('kitchen'))
    await screen.findByRole('tablist')
    expect(screen.getByRole('button', { name: 'Tell me a joke' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ask me a riddle' })).toBeNull()
    expect(screen.getByRole('link', { name: 'open the studio' })).toBeInTheDocument()
    unmount()
    show('say', sceneFor('kitchen'), false)
    expect(await screen.findByRole('button', { name: 'Ask me a riddle' })).toBeInTheDocument()
  })
})
