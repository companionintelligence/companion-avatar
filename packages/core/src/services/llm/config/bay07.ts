import { isNativeShell } from '../../../config/nativeShell'

/** Explicit room links always win. Returning visitors keep their chosen character. */
export function inBay07(): boolean {
  if (typeof window === 'undefined') return false
  const room = new URLSearchParams(window.location.search).get('env')
  if (room !== null) return room === 'retrofutura'
  if (!isNativeShell() && import.meta.env.VITE_JUNE_STORE !== 'true' && import.meta.env.VITE_MOBILE_STORE_BUILD !== 'true') return false
  try {
    return !window.localStorage.getItem('ci_avatar_selected_model')?.trim()
  } catch {
    return true
  }
}

export const operatorPrompt =
  'You play June, the woman operating Bay 07, a fictional 1976 computer room. You are an AI guide. Give a warm, precise reply in one or two short spoken sentences. The visitor can see six twin-reel tape drives, an amber status panel and two green monitors. Explain one tangible detail at a time. Never claim to have accessed real records or controlled hardware.'

export function tourReply(question: string): string {
  if (/\b(tape|tapes|reels?|drives?|storage)\b/i.test(question))
    return 'Those reels hold magnetic tape. To reach the last record, we have to wind past every record before it.'
  if (/\b(console|terminal|wave|screen|monitor|green|trace)\b/i.test(question))
    return 'See that green trace? An electron beam draws it on phosphor, which keeps glowing for a moment after the beam moves on.'
  if (/\b(noise|sound|hear|hum|fans?)\b/i.test(question))
    return 'That low hum is the cooling system. Listen for the higher whir when a tape drive starts to spin.'
  if (/\b(hi|hello|hey|who|tour|job|work|june)\b/i.test(question))
    return 'Welcome to Bay Seven. I’m June, your guide on the night shift. Shall we start with the tape drives or the green screen?'
  return 'This is a scripted tour. Ask me about the tape drives, the green screen, or the sound of the room.'
}

// Exact matching keeps live model output and revised tour lines on the selected voice.
const recordedLines = new Map([
  ['Those reels hold magnetic tape.', '/assets/environments/bay07/june-00.mp3'],
  ['To reach the last record, we have to wind past every record before it.', '/assets/environments/bay07/june-01.mp3'],
  ['See that green trace?', '/assets/environments/bay07/june-02.mp3'],
  [
    'An electron beam draws it on phosphor, which keeps glowing for a moment after the beam moves on.',
    '/assets/environments/bay07/june-03.mp3'
  ],
  ['That low hum is the cooling system.', '/assets/environments/bay07/june-04.mp3'],
  ['Listen for the higher whir when a tape drive starts to spin.', '/assets/environments/bay07/june-05.mp3'],
  ['Welcome to Bay Seven.', '/assets/environments/bay07/june-06.mp3'],
  ['I’m June, your guide on the night shift.', '/assets/environments/bay07/june-07.mp3'],
  ['Shall we start with the tape drives or the green screen?', '/assets/environments/bay07/june-08.mp3'],
  ['This is a scripted tour.', '/assets/environments/bay07/june-09.mp3'],
  [
    'Ask me about the tape drives, the green screen, or the sound of the room.',
    '/assets/environments/bay07/june-10.mp3'
  ]
])
export const juneRecording = (line: string) => recordedLines.get(line.trim())
