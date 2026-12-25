import { act, cleanup, renderHook } from '@testing-library/react'
import type { Gesture } from '@ci-avatar/engine'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { ANIMATION_CLIPS } from '../../../services/animation/config/animationClips'
import type { EmotionType } from '../../../services/emote/emoteTypes'
import { useEmoteService } from '../../../services/emote/useEmoteService'
import { director } from '../../../services/stage'
import { AvatarBody, useAvatarBody } from './avatarBody'

vi.mock('./motionLibrary', () => ({ bodyClips: async () => undefined }))

let emotes: ReturnType<typeof useEmoteService>
const look = () => emotes.state.emote.currentEmotion

beforeEach(() => {
  // Every gesture takes five seconds.
  vi.spyOn(AvatarBody.prototype, 'make').mockResolvedValue(5)
  emotes = renderHook(() => useEmoteService()).result.current
  const idle = ANIMATION_CLIPS.idle_loop
  renderHook(() => useAvatarBody({ feminine: true, staged: true, idle, emoteService: emotes }))
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const perform = (move: Gesture) => act(async () => director.onEvent({ type: 'perform', move }))
const ask = (emotion: EmotionType) => emotes.actions.performAction({ emotion, holdTime: 5000 })

it('gives a gesture the look that goes with it', async () => {
  await perform('yawn')
  expect(look()).toBe('sleep')
  await perform('wave')
  expect(look()).toBe('happy')
})

it('opens its eyes again when a yawn is cut off by something without a look of its own', async () => {
  await perform('yawn')
  await perform('think')
  expect(look()).toBe('neutral')
})

it('keeps a look that was asked for by itself', async () => {
  await perform('wave')
  ask('sad')
  await perform('shrug')
  expect(look()).toBe('sad')
})

it('keeps the look of the feeling that a yawn or a gasp was made for', async () => {
  await perform('yawn')
  await act(async () => {
    director.onEvent({ type: 'feel', feeling: 'sleepy' })
    ask('sleep')
  })
  expect(look()).toBe('sleep')
})
