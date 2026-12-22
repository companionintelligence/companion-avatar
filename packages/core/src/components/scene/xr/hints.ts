import type { RealRoomStatus } from '../../../services/stage/realRoom'

interface Situation {
  /** The avatar's name, or nothing for one without. */
  name?: string
  /** Whether the visitor holds a phone, rather than wearing the thing. */
  phone: boolean
  /** Whether there is room for the avatar where the ring is. */
  free: boolean
  waiting: boolean
}

/** What to tell the visitor, in one short line. Nothing while all is well. */
export function hintFor(state: RealRoomStatus['state'], { name, phone, free, waiting }: Situation): string {
  const who = name ?? 'the avatar'
  const device = phone ? 'phone' : 'headset'
  switch (state) {
    case 'lost':
      return `Your ${device} has lost its place. Look around slowly.`
    case 'looking':
      return phone
        ? 'Move your phone slowly, and aim it at the floor.'
        : 'Look around slowly, so your headset can find the floor.'
    case 'placing':
      if (!free) return 'There is no room there. Try another spot.'
      return phone
        ? `Aim at the floor where ${who} should stand, then tap.`
        : `Point at the floor where ${who} should stand, then select.`
    default:
      return waiting ? `${who[0].toUpperCase()}${who.slice(1)} has stopped. Keep going?` : ''
  }
}
