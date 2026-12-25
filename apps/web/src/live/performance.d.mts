import type { Body, Line } from './stage.mjs'
export function performer(
  body: Body,
  story: { id: string }
): (
  t: number,
  angle: number,
  line: Line | undefined,
  clock: number,
  listening: boolean,
  gait: { weight: number; distance: number }
) => unknown
