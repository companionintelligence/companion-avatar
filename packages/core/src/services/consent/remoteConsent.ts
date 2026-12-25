/**
 * Consent before what the person types or says leaves the app (App Store guideline 5.1.2(i)).
 *
 * In the native shells (Capacitor on iOS and Android, Tauri on desktop) none of it is sent until
 * they have allowed it for that destination: a server they set up, shown by its host, or the
 * system's speech recognition. The visionOS build does the same once it calls requireConsent().
 * Every sender asks here just before its request, so a path that forgot to ask earlier is still
 * stopped. A yes is kept in localStorage per destination and kind of data, and Settings withdraws it.
 * A no is not kept: the next send asks again. The exception is Apple's recognizer on iOS, which iOS
 * asks about itself (askedByIOS).
 *
 * The web build is unchanged: `consentApplies()` is false outside a native shell and outside a build
 * that calls requireConsent(). Senders check it first, so a build it does not apply to takes no extra
 * step.
 */
import { createSimpleStore } from '@hexafield/simple-store'
import { useSyncExternalStore } from 'react'

import { isIOSShell, isNativeShell } from '../../config/nativeShell'
import { voiceRouteUrl } from '../../config/proxyRoute'

/** What is sent: the conversation, replies to be spoken, or the person's voice. */
export type ConsentKind = 'chat' | 'speech' | 'audio'

export interface ConsentDestination {
  /** A server's origin, such as https://example.com:8443, or SYSTEM_SPEECH_ID. */
  id: string
  /** What the person is shown: the server's host, or who runs the speech service. */
  name: string
}

export interface ConsentGrant extends ConsentDestination {
  kinds: ConsentKind[]
}

export interface ConsentQuestion {
  destination: ConsentDestination
  kind: ConsentKind
}

export interface ConsentState {
  grants: ConsentGrant[]
  /** The question on screen, if any. */
  question: ConsentQuestion | null
}

export const SYSTEM_SPEECH_ID = 'system-speech'
export const CONSENT_STORAGE_KEY = 'ci_avatar_remote_consent'

/** A send that was refused. Nothing left the app. */
export class ConsentDeclinedError extends Error {
  readonly destinationName: string

  constructor(destinationName: string) {
    super(`Not sent: sharing with ${destinationName} is not allowed`)
    this.name = 'ConsentDeclinedError'
    this.destinationName = destinationName
  }
}

const KINDS: readonly ConsentKind[] = ['chat', 'speech', 'audio']

/** Reading `localStorage` throws in a sandboxed document or with site data blocked. */
function storage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage
  } catch {
    return undefined
  }
}

/**
 * True where iOS asks the question itself: before the app first uses Apple's recognizer, the system's
 * alert says that speech data will be sent to Apple. A sheet of ours ahead of that alert is a custom
 * message before a permission request (App Review guideline 5.1.1(iv)), so none is shown and no answer is
 * kept. It is turned off in the device's Settings.
 */
export function askedByIOS(id: string): boolean {
  return id === SYSTEM_SPEECH_ID && isIOSShell()
}

function isGrant(value: unknown): value is ConsentGrant {
  const grant = value as Partial<ConsentGrant> | null
  return (
    typeof grant?.id === 'string' &&
    typeof grant.name === 'string' &&
    Array.isArray(grant.kinds) &&
    grant.kinds.every((kind) => KINDS.includes(kind))
  )
}

function readGrants(): ConsentGrant[] {
  try {
    const parsed: unknown = JSON.parse(storage()?.getItem(CONSENT_STORAGE_KEY) ?? '[]')
    // An earlier build asked about Apple's recognizer here. That answer would offer a Withdraw that does nothing.
    return Array.isArray(parsed) ? parsed.filter(isGrant).filter((grant) => !askedByIOS(grant.id)) : []
  } catch {
    return []
  }
}

function writeGrants(grants: ConsentGrant[]): void {
  try {
    storage()?.setItem(CONSENT_STORAGE_KEY, JSON.stringify(grants))
  } catch {
    // Full or blocked storage: the answer holds for this launch, and the next one asks again.
  }
}

export const ConsentStore = createSimpleStore<ConsentState>({ grants: readGrants(), question: null })

interface Waiter {
  question: ConsentQuestion
  settle: (allowed: boolean) => void
}

const waiters: Waiter[] = []
/** How many consent sheets are mounted. With none, nobody can be asked. */
let presenters = 0

/** Set by requireConsent(). The visionOS build is not a native shell, but it asks the same way. */
let consentRequired = false

/**
 * Makes consent apply in a build that is not a native shell. Its bundle is served from a server, so that
 * server is a destination too: a native shell's own files are not, which serverDestination() keeps.
 */
export function requireConsent(): void {
  consentRequired = true
}

export function consentApplies(): boolean {
  return consentRequired || isNativeShell()
}

/** The server a request to `url` sends data to, or null when it stays inside the app. */
export function serverDestination(url: string): ConsentDestination | null {
  let target: URL
  try {
    target = new URL(url, typeof window === 'undefined' ? undefined : window.location.href)
  } catch {
    return null
  }
  if (!['http:', 'https:', 'ws:', 'wss:'].includes(target.protocol)) return null
  // The native shells' own files: capacitor://, or https://localhost on Android and Tauri on Windows.
  if (!consentRequired && typeof window !== 'undefined' && target.origin === window.location.origin) return null
  return { id: target.origin, name: target.host }
}

export function systemSpeechDestination(): ConsentDestination {
  return { id: SYSTEM_SPEECH_ID, name: isIOSShell() ? 'Apple' : 'your device’s speech service' }
}

/**
 * Where the audio of the person's voice goes: the proxy in Settings when it does the transcription
 * (remoteStt.ts asks about the same address), else the system's recognizer. Null when it goes
 * nowhere: there is no recognizer, or the server address stays inside the app.
 */
export function voiceDestination(remoteStt: boolean): ConsentDestination | null {
  if (typeof window === 'undefined') return null
  if (remoteStt) return serverDestination(voiceRouteUrl('/api/stt'))
  const speech = window as Window & { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }
  return speech.SpeechRecognition || speech.webkitSpeechRecognition ? systemSpeechDestination() : null
}

const allows = (grants: ConsentGrant[], id: string, kind: ConsentKind) =>
  grants.some((grant) => grant.id === id && grant.kinds.includes(kind))

export function hasConsent(id: string, kind: ConsentKind): boolean {
  return allows(ConsentStore.get().grants, id, kind)
}

/**
 * Resolves true when `kind` may be sent to `destination`: it stays in the app, iOS asks about it
 * itself, it was allowed before, or the person allows it now. Resolves false when they refuse, when
 * nothing can ask them, or when `signal` aborts first. Nothing may be sent unless this resolved true.
 */
export function askConsent(
  destination: ConsentDestination | null,
  kind: ConsentKind,
  signal?: AbortSignal
): Promise<boolean> {
  if (!destination || askedByIOS(destination.id) || hasConsent(destination.id, kind)) return Promise.resolve(true)
  if (presenters === 0 || signal?.aborted) return Promise.resolve(false)

  return new Promise<boolean>((resolve) => {
    // A cancelled send stops waiting. The question stays: the next send needs the same answer.
    const cancel = () => {
      const index = waiters.indexOf(waiter)
      if (index >= 0) waiters.splice(index, 1)
      resolve(false)
    }
    const waiter: Waiter = {
      question: { destination, kind },
      settle: (allowed) => {
        signal?.removeEventListener('abort', cancel)
        resolve(allowed)
      }
    }
    signal?.addEventListener('abort', cancel, { once: true })
    waiters.push(waiter)
    if (!ConsentStore.get().question) ConsentStore.set((state) => ({ ...state, question: waiter.question }))
  })
}

/** askConsent for a request to a URL. */
export function askToSend(url: string, kind: ConsentKind, signal?: AbortSignal): Promise<boolean> {
  return askConsent(serverDestination(url), kind, signal)
}

/** The person's answer to the question on screen. */
export function answerConsent(allowed: boolean): void {
  const { question, grants } = ConsentStore.get()
  if (!question) return

  let next = grants
  if (allowed) {
    const { destination, kind } = question
    const known = grants.find((grant) => grant.id === destination.id)
    next = [
      ...grants.filter((grant) => grant.id !== destination.id),
      { ...destination, kinds: [...new Set([...(known?.kinds ?? []), kind])] }
    ]
    writeGrants(next)
  }

  const same = (other: ConsentQuestion) =>
    other.destination.id === question.destination.id && other.kind === question.kind
  const answered = waiters.filter((waiter) => same(waiter.question))
  const rest = waiters.filter((waiter) => !same(waiter.question))
  waiters.splice(0, waiters.length, ...rest)
  ConsentStore.set({ grants: next, question: rest[0]?.question ?? null })
  for (const waiter of answered) waiter.settle(allowed)
}

/** Forgets everything allowed for one destination. The next send to it asks again. */
export function withdrawConsent(id: string): void {
  const grants = ConsentStore.get().grants.filter((grant) => grant.id !== id)
  writeGrants(grants)
  ConsentStore.set((state) => ({ ...state, grants }))
}

/** The consent sheet calls this while it is mounted, and the returned function when it goes. */
export function registerConsentPresenter(): () => void {
  presenters += 1
  return () => {
    presenters -= 1
    if (presenters > 0) return
    const unanswered = waiters.splice(0)
    ConsentStore.set((state) => ({ ...state, question: null }))
    for (const waiter of unanswered) waiter.settle(false)
  }
}

const subscribe = (listener: () => void) => ConsentStore.subscribe(listener)
const snapshot = () => ConsentStore.get()

export function useConsentState(): ConsentState {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}

/**
 * True while voice input must wait for a yes of ours: consent applies, the audio would leave, iOS does not
 * ask about it itself, and none is given.
 */
export function useVoiceBlocked(remoteStt: boolean): boolean {
  const { grants } = useConsentState()
  if (!consentApplies()) return false
  const destination = voiceDestination(remoteStt)
  return destination !== null && !askedByIOS(destination.id) && !allows(grants, destination.id, 'audio')
}

/** Test hook: forget pending questions and read the stored answers again. */
export function __resetConsentForTests(): void {
  for (const waiter of waiters.splice(0)) waiter.settle(false)
  presenters = 0
  consentRequired = false
  ConsentStore.set({ grants: readGrants(), question: null })
}
