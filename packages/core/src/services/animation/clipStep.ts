/** Seconds after which a frame is not slow any more: the page was in the background. Drawing without a graphics card takes half of it. */
const LONGEST_FRAME = 1

/**
 * How far the clips of an avatar move on in a frame, for the seconds since the last one. A page in the background draws
 * none. Its next one would make up for all the time it was away: a gesture and the blend back to standing would both be
 * over in one step, and the avatar would drop into the pose it was modelled in. So the clips go on where they were.
 */
export const clipStep = (seconds: number): number => (seconds > LONGEST_FRAME ? 0 : seconds)
