import { bay07 } from '../../../components/scene/environment/scenes/bay07'
import { openScene } from '../../../components/scene/environment/scenes/openScene'
import { guideReply } from './guide'

export const inBay07 = (): boolean => openScene()?.id === bay07.id

/** June's scripted answer. Her script is with the rest of her scene. */
export const tourReply = (question: string): string => guideReply(bay07, question)!.response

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
