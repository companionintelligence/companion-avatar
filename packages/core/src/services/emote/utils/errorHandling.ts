import type { EmoteResult } from '../emoteTypes'

export const safeExecute = <T>(operation: () => T, errorMessage: string): EmoteResult<T> => {
  try {
    return { success: true, data: operation() }
  } catch (error) {
    console.warn(errorMessage, error)
    return { success: false, error: errorMessage }
  }
}
