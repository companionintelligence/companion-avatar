export type Phoneme = [number, string, number]
export type Line = { start: number; end: number; ipa: Phoneme[]; text: string }
export function mount(
  el: HTMLElement,
  story: { id: string; code: string; accent: string },
  signal: AbortSignal,
  frame: () => { line: Line | undefined; clock: number; listen: boolean; detail: boolean }
): Promise<void>

export type Body = {
  a: import('three').Group
  at: (name: string) => import('three').Vector3
  mixer: import('three').AnimationMixer
  stride: number
  act: Record<string, import('three').AnimationAction>
}
export function loadBody(scene: import('three').Scene, code: string, walking: boolean): Promise<Body>
