export type Phoneme = [number, string, number]
export type Line = { start: number; end: number; ipa: Phoneme[]; text: string }
export function mount(
  el: HTMLElement,
  story: { id: string; code: string; accent: string },
  signal: AbortSignal,
  frame: () => { line: Line | undefined; clock: number; listen: boolean; detail: boolean }
): Promise<void>
