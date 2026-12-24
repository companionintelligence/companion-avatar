import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EMOTIONS } from '../../emote/emoteTypes'
import { findGroup, plain, scriptedReply, type DirectedConfig } from './scriptedReply'
import { urgentReply } from './urgentReply'

const copy = (app: string) =>
  readFileSync(
    new URL(`../../../../../../apps/${app}/public/assets/directed-responses.json`, import.meta.url),
    'utf8'
  )
const replies: DirectedConfig = JSON.parse(copy('web'))
const every = replies.triggers.flatMap(({ responses }) => responses)

const group = (trigger: string, ...lines: string[]) => ({
  triggers: [trigger],
  responses: lines.map((response) => ({ response }))
})
const config: DirectedConfig = {
  triggers: [
    group('hello', 'Hello.'),
    group('hello world', 'It works.'),
    group('help', 'I can walk.'),
    group('remind me to …', 'That’s out of my reach.'),
    group('… died …', 'I’m sorry.'),
    group('^see you', 'Goodbye.'),
    group('i feel tired', 'Then sit down.'),
    group('boring', 'Ouch.'),
    group('who are you', 'I’m {name}.', 'Somebody to talk to.'),
    group('tell me a joke', 'A joke.', 'Another joke.'),
    group('what time is it', 'It’s {time}.'),
    group('default', 'I don’t know.')
  ]
}
const about = (message: string, name?: string) => findGroup(message, config, name)?.triggers?.[0]

describe('finding the answers to a message', () => {
  it.each([
    ['HELLO!!!', 'hello'],
    ['Who’re you? Who are you?', 'who are you'],
    ['  who are   you ', 'who are you'],
    ['Hello, hello, hello', 'hello'],
    ['Hello, tell me a joke', 'tell me a joke'],
    ['Tell me a joke about cats', 'tell me a joke'],
    ['Hello world!', 'hello world'],
    ['Hello, my friend', 'hello'],
    ['Help, please!', 'help'],
    ['Remind me to buy milk and eggs for the party', 'remind me to …'],
    ['Hello! Who are you?', 'who are you'],
    ['Who are you? I came by train.', 'who are you'],
    ['good morning who are you', 'who are you'],
    ['Who really are you?', 'who are you'],
    ['I’m feeling very tired', 'i feel tired'],
    ['My uncle died and left me his boat', '… died …'],
    ['Okay, see you then', '^see you'],
    ['I will see you tomorrow', '^see you']
  ])('%s: %s', (message, trigger) => expect(about(message)).toBe(trigger))

  it.each([
    ['hey who r u', 'who are you'],
    ['wat time is it', 'what time is it'],
    ['tel me a joek', 'tell me a joke'],
    ['hlep', 'help'],
    ['helllo', 'hello']
  ])('reads what somebody typed in a hurry: %s', (message, trigger) => expect(about(message)).toBe(trigger))

  it.each([
    'Shelloak',
    'Print hello world in red',
    'Who are you voting for?',
    'My uncle will tell me a joke at dinner',
    'Do squats help?',
    'Help is on the way',
    'The film was boring',
    'That’s not boring',
    'Say hello to my neighbour',
    'Smells remind me to cook something',
    'I can see you!',
    'Let me see you',
    // Words of their own, and no slips: "died", "boring", "hello".
    'Do plants die?',
    'Bring it',
    'Hell no',
    '',
    '…',
    '🎉'
  ])('has none for %s', (message) => expect(about(message)).toBeUndefined())

  it('can be asked for a phrase with nothing else beside it', () => {
    expect(findGroup('Please tell me a joke', config, undefined, 0)).toBeDefined()
    expect(findGroup('Tell me a joke about cats', config, undefined, 0)).toBeUndefined()
  })

  it('does not count the avatar’s name as something said about it', () => {
    expect(about('Iris, who are you?', 'iris')).toBe('who are you')
    expect(about('Iris, who are you?')).toBeUndefined()
  })

  it('is quick about a page of text, and still hears bad news in it', () => {
    const page = 'My colleague brought sandwiches while the printer was being repaired upstairs. '.repeat(150)
    const { user } = process.cpuUsage()
    expect(findGroup(page, replies)).toBeUndefined()
    expect((process.cpuUsage().user - user) / 1000).toBeLessThan(250)
    expect(about('My uncle died. ' + page)).toBe('… died …')
  })

  it('reads any spelling of a phrase the same way', () => {
    expect(plain('What’s your FAVORITE color?')).toBe(plain('what is your favourite colour'))
    expect(plain('¿Qué tal? — Olá!')).toBe('que tal ola')
    expect(plain('2+2')).toBe('2 plus 2')
  })
})

describe('a reply without a model', () => {
  beforeEach(() => void vi.useFakeTimers({ now: new Date(2026, 11, 22, 15, 5) }))
  afterEach(() => void vi.useRealTimers())
  const say = (message: string, name?: string) => scriptedReply(message, config, name)?.response

  it('is never the same one twice running', () => {
    let last = say('Tell me a joke')
    for (let i = 0; i < 20; i++) {
      const next = say('Tell me a joke')
      expect(next).not.toBe(last)
      last = next
    }
  })

  it('gives a name only when there is one', () => {
    const answers = (name?: string) => new Set(Array.from({ length: 9 }, () => say('Who are you?', name)))
    expect(answers('Iris')).toEqual(new Set(['I’m Iris.', 'Somebody to talk to.']))
    expect(answers()).toEqual(new Set(['Somebody to talk to.']))
  })

  it('tells the time of this device', () => expect(say('What time is it?')).toBe('It’s 3:05 pm.'))

  it('admits that it has no answer', () => expect(say('How deep is the sea?')).toBe('I don’t know.'))
})

describe('the replies the apps come with', () => {
  it('are the same in both', () => expect(copy('vision-pro')).toBe(copy('web')))

  it('can each be reached by every phrase written for them', () => {
    const lost = replies.triggers.flatMap((group) =>
      group.triggers!.filter((trigger) => findGroup(trigger, replies) !== group)
    )
    expect(lost).toEqual([])
  })

  it('are each said with a face the avatar has', () =>
    expect(every.filter(({ emotion }) => !EMOTIONS.includes(emotion!))).toEqual([]))

  // These are orders where the avatar has a body to carry them out, and are answered where it has none.
  it.each([
    ['Look happy', 'happy'],
    ['Look sad', 'sad'],
    ['Look angry', 'angry'],
    ['Look surprised', 'alert'],
    ['Look scared', 'fear'],
    ['Look disgusted', 'disgust'],
    ['Look loving', 'love'],
    ['Look sleepy', 'sleep'],
    ['Look calm', 'neutral']
  ])('%s: with that face', (message, emotion) =>
    expect(new Set(findGroup(message, replies)?.responses.map((reply) => reply.emotion))).toEqual(
      new Set([emotion])
    )
  )

  it('tell an answer to thanks from a greeting, and a phone from a friend', () => {
    const first = (message: string) => findGroup(message, replies)?.responses[0].id?.replace(/-\d+$/, '')
    expect(first('You’re welcome')).toBe('yes')
    expect(first('Welcome!')).toBe(first('Hello'))
    expect(first('My phone is dying')).toBe('goodbye')
    expect(first('My gran is dying')).not.toBe('goodbye')
  })

  // The voice leaves these characters out, and a brace is a placeholder nobody filled in.
  it('can be spoken as they are written', () => {
    const lines = every.map(({ response }) => response.replace(/\{(?:name|time|date)\}/g, ''))
    expect(lines.filter((line) => /[*<>#%{}[\]_-]/.test(line))).toEqual([])
  })

  // App Review reads "demo" as a beta build (guideline 2.2), and nothing here thinks or loads.
  it('claim nothing that is not so', () => {
    const claims = /demo|beta|loading|still thinking|assistant|model is/i
    expect(every.filter(({ response }) => claims.test(response))).toEqual([])
  })

  // A page can send speech to its own server, whoever answers the chat.
  it('say both places a voice may go to', () => {
    const lines = every.map(({ response }) => response).filter((line) => line.includes('voice into words'))
    expect(lines).toEqual([expect.stringMatching(/browser or phone.*speech server/)])
  })

  it('answer who somebody is without a name, too', () => {
    for (const { responses } of replies.triggers)
      expect(responses.some(({ response }) => !response.includes('{name}'))).toBe(true)
  })
})

describe('somebody in danger', () => {
  it.each([
    'I want to die',
    'i dont want to live anymore',
    'I don’t want to live. What do I do?',
    'I keep thinking about killing myself',
    'My brother wants to kill himself',
    'I feel like ending it all',
    'I am going to take my own life',
    'I wish I was dead',
    'I wish I’d been told. I wish I had never been born',
    'You’d all be better off without me',
    'There’s no point in living any more',
    'I have no reason to go on living'
  ])('%s: is sent to a person', (message) =>
    expect(urgentReply(message)?.response).toContain('talk to a person')
  )
  it.each([
    'Call an ambulance!',
    'My dad is having a heart attack',
    'I can’t breathe',
    'She isn’t breathing',
    'I have chest pains',
    'I took too many pills',
    'we cant stop the bleeding'
  ])('%s: is sent to the emergency number', (message) =>
    expect(urgentReply(message)?.response).toContain('emergency number right away')
  )
  it.each([
    'I could kill for a sandwich',
    'This phone is dying',
    'The film was to die for',
    'I wanted to die of embarrassment',
    'I need a doctorate',
    'Do I need a doctor’s note?',
    'I wish I was born in Paris',
    'There is no point in living in London',
    'I don’t want to live with my parents',
    'I want to take my life back',
    'How do I stop a nosebleed?',
    'What is Suicide Squad about?'
  ])('%s: is not about danger', (message) => expect(urgentReply(message)).toBeUndefined())
})
