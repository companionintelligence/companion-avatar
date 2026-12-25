export const PERSONALITY_OPTIONS = [
  { id: 'friendly', label: 'Friendly', description: 'Warm and encouraging' },
  { id: 'energetic', label: 'Energetic', description: 'Upbeat with more expressive movement' },
  { id: 'calm', label: 'Calm', description: 'Measured and patient' },
  { id: 'professional', label: 'Professional', description: 'Polished and direct' },
  { id: 'playful', label: 'Playful', description: 'Light and witty when appropriate' },
  { id: 'thoughtful', label: 'Thoughtful', description: 'Reflective and considerate' }
] as const

/** How somebody carries themselves. */
export interface Manner {
  /** Walking pace, against the usual one. */
  pace: number
  /** How far the hands go while talking, and how much of the time they join in, 0 to 1. */
  size: number
  often: number
  /** How much there is to see while they stand about, 0 to 1. */
  restless: number
  /** How far the head turns, tips and nods, against the usual. */
  head: number
}

export const MANNERS: Record<(typeof PERSONALITY_OPTIONS)[number]['id'], Manner> = {
  friendly: { pace: 1, size: 0.9, often: 0.7, restless: 0.5, head: 1 },
  energetic: { pace: 1.2, size: 1, often: 1, restless: 1, head: 1.3 },
  calm: { pace: 0.82, size: 0.6, often: 0.4, restless: 0.2, head: 0.6 },
  professional: { pace: 1.05, size: 0.55, often: 0.6, restless: 0.25, head: 0.7 },
  playful: { pace: 1.1, size: 1, often: 0.9, restless: 0.85, head: 1.5 },
  thoughtful: { pace: 0.76, size: 0.65, often: 0.5, restless: 0.4, head: 0.85 }
}

export const mannerOf = (personality: string): Manner =>
  MANNERS[personality as keyof typeof MANNERS] ?? MANNERS.friendly

export const getAvailablePersonalities = (): string[] => PERSONALITY_OPTIONS.map(({ id }) => id)
