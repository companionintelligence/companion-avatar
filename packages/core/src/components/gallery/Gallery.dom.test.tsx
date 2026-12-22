import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CAST } from '../../services/characters'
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

beforeEach(() => {
  vi.clearAllMocks()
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
    expect(await screen.findByRole('tab', { name: 'People' })).toHaveFocus()

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(screen.queryByRole('region', { name: 'Gallery' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Open the gallery' })).toHaveFocus()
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
      [{ do: 'perform', move: 'wave' }],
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

  it('leave out gestures for an avatar with no arms', async () => {
    setSelectedAvatarModel('orb:green')
    show('moves')
    await screen.findByRole('tablist')
    expect(screen.queryByRole('button', { name: 'Play them all' })).toBeNull()
    expect(screen.getByRole('button', { name: /^Come here/ })).toBeInTheDocument()
  })
})

describe('voices', () => {
  it('are heard from the avatar itself when that is who is on screen', async () => {
    show('voices')
    await screen.findByRole('tablist')
    press('Hear June')
    expect(actions.speak.mock.calls.join(' ')).toContain('I’m June')
  })
})

it('has a card for every scene, which opens it with the gallery', async () => {
  show('scenes', sceneFor('kitchen'))
  await screen.findByRole('tablist')
  const links = screen.getAllByRole('link')
  expect(links.map((link) => link.getAttribute('href'))).toEqual(
    SCENES.map(({ id }) => `?env=${id}&gallery=scenes`)
  )
  expect(screen.getByRole('link', { current: 'page' })).toHaveTextContent('Kitchen')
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
    expect(screen.queryByRole('button', { name: 'Tell me a joke' })).toBeNull()
    expect(screen.getByRole('link', { name: 'open the studio' })).toBeInTheDocument()
    unmount()
    show('say', sceneFor('kitchen'), false)
    expect(await screen.findByRole('button', { name: 'Tell me a joke' })).toBeInTheDocument()
  })
})
