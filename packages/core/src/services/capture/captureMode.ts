declare global {
  interface Window {
    __CI_CAPTURE_MODE__?: boolean
  }
}

/**
 * Whether the app is being photographed for the product video, see video/capture.config.mjs.
 *
 * video/ commits its pictures, so two runs on an unchanged page should give the same ones. The indicator lamps of the
 * machine room blink all the time, which nobody notices and which changes the whole picture by a shade. They hold
 * still while this is on. The avatar does not: it breathes, blinks and looks about as ever, so pictures with it in
 * them differ a little from run to run.
 *
 * It is a global and not part of the address, so that it cannot reach a visitor. The capture sets it before the app
 * starts.
 */
export const isCaptureMode = () => typeof window !== 'undefined' && window.__CI_CAPTURE_MODE__ === true
