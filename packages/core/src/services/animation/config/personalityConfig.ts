import type { PersonalityConfiguration } from '../animationTypes'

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

export const personalityConfigurations: Record<string, PersonalityConfiguration> = {
  friendly: {
    defaultCycleInterval: 8000,
    blendTime: 800,
    randomizeOrder: true,
    categories: ['idle', 'gesture', 'expression', 'communication'],
    weights: {
      idle: 0.3,
      gesture: 0.3,
      movement: 0.1,
      expression: 0.1,
      action: 0.0,
      communication: 0.2
    }
  },
  energetic: {
    defaultCycleInterval: 5000,
    blendTime: 600,
    randomizeOrder: true,
    categories: ['idle', 'gesture', 'movement', 'action'],
    weights: {
      idle: 0.2,
      gesture: 0.2,
      movement: 0.3,
      expression: 0.1,
      action: 0.1,
      communication: 0.1
    }
  },
  calm: {
    defaultCycleInterval: 12000,
    blendTime: 1200,
    randomizeOrder: false,
    categories: ['idle', 'expression'],
    weights: {
      idle: 0.7,
      gesture: 0.2,
      movement: 0.0,
      expression: 0.1,
      action: 0.0,
      communication: 0.0
    }
  },
  professional: {
    defaultCycleInterval: 10000,
    blendTime: 1000,
    randomizeOrder: false,
    categories: ['idle', 'gesture', 'communication'],
    weights: {
      idle: 0.5,
      gesture: 0.2,
      movement: 0.1,
      expression: 0.0,
      action: 0.0,
      communication: 0.2
    }
  },
  playful: {
    defaultCycleInterval: 6000,
    blendTime: 700,
    randomizeOrder: true,
    categories: ['idle', 'gesture', 'movement', 'action', 'expression'],
    weights: {
      idle: 0.2,
      gesture: 0.2,
      movement: 0.3,
      expression: 0.1,
      action: 0.1,
      communication: 0.1
    }
  },
  thoughtful: {
    defaultCycleInterval: 15000,
    blendTime: 1500,
    randomizeOrder: false,
    categories: ['idle', 'expression'],
    weights: {
      idle: 0.8,
      gesture: 0.1,
      movement: 0.0,
      expression: 0.1,
      action: 0.0,
      communication: 0.0
    }
  }
}

export const getPersonalityConfiguration = (personality: string): PersonalityConfiguration => {
  return personalityConfigurations[personality] || personalityConfigurations.friendly
}

export const getAvailablePersonalities = (): string[] => {
  return Object.keys(personalityConfigurations)
}
