/**
 * On localhost, @react-three/xr injects its WebXR emulator, whose "Enter XR" button sits fixed at the top centre, over the
 * Companion Intelligence logo. It lives in a shadow root, out of reach of the page's styles, so this adds one rule inside each
 * emulator root as it appears, moving the button to the top left. Nothing happens where the emulator isn't injected.
 */
const RULE = `div[style], div { left: 1.25rem !important; right: auto !important; transform: none !important; }`

const patch = (el: Element) => {
  const root = el.shadowRoot
  if (!root || root.querySelector('style[data-ci-xr-left]')) return
  if (!root.textContent?.includes('Enter XR')) return
  const style = document.createElement('style')
  style.dataset.ciXrLeft = ''
  style.textContent = RULE
  root.appendChild(style)
}

export function moveXREmulatorButton(): () => void {
  const scan = () => {
    for (const el of Array.from(document.body.children)) patch(el)
  }
  scan()
  const observer = new MutationObserver(scan)
  observer.observe(document.body, { childList: true, subtree: false, characterData: false })
  // The emulator fills its shadow root a moment after adding the host, so look again shortly after.
  const timer = window.setInterval(scan, 1000)
  window.setTimeout(() => window.clearInterval(timer), 10000)
  return () => {
    observer.disconnect()
    window.clearInterval(timer)
  }
}
