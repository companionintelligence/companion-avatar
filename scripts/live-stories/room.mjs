// Dedicated native client endpoint. Bind to loopback and never pass a Hub credential to the app.
import { timingSafeEqual } from 'node:crypto'
export const room = Object.freeze({
  id: 'room',
  name: 'June',
  role: 'Companion Intelligence guide in a mixed reality room',
  voice: 'af_heart'
})
export function nativeRoom(headers, secret) {
  if (headers.origin || headers.referer || headers['sec-fetch-site'] || headers['x-companion-room'] !== '1')
    return false
  if (!secret) return !headers.authorization && !headers.forwarded && !headers['x-forwarded-for']
  const supplied = Buffer.from(headers.authorization || '')
  const wanted = Buffer.from('Bearer ' + secret)
  return supplied.length === wanted.length && timingSafeEqual(supplied, wanted)
}
