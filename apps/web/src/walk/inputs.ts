/** Runtimes translate the primary gesture into select. Never infer a
 * selection from a gaze, hover or joint distance. */
type Source = Pick<XRInputSource, 'hand' | 'profiles' | 'targetRayMode'>
export function inputKind(input: Source) {
  if (input.hand || input.profiles.some((profile) => /hand-select|hand-tracking/.test(profile))) return 'hand'
  return input.targetRayMode === 'tracked-pointer' ? 'controller' : 'pointer'
}

export function inputHint(input: Source) {
  switch (inputKind(input)) {
    case 'hand':
      return 'Point and pinch'
    case 'controller':
      return 'Trigger to select   ·   Grip to stay'
    default:
      return 'Aim and select'
  }
}

/** Whether the strip says that nothing points at it. On a phone nothing does until a finger touches the glass. */
export function pointerMissing(since: number | undefined, now: number, mode?: XRInteractionMode) {
  return mode !== 'screen-space' && since !== undefined && now - since > 2800
}

export function gripStops(input: Source, active: boolean, placed: boolean) {
  return active && placed && inputKind(input) === 'controller'
}
