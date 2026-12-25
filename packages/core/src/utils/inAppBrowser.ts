import { Browser } from '@capacitor/browser'
import type { MouseEvent } from 'react'

import { isDesktopShell, isNativeShell } from '../config/nativeShell'

/**
 * The click handler of a link to a web page. In the phone and tablet apps the page opens in the
 * in-app browser, so the person stays in the app: App Review wants account deletion reached from
 * there (guideline 5.1.1(v)). Everywhere else the link is followed as usual.
 */
export function openInAppBrowser(event: MouseEvent<HTMLAnchorElement>, onFailure?: () => void): void {
  if (!isNativeShell() || isDesktopShell()) return
  event.preventDefault()
  Browser.open({ url: event.currentTarget.href, presentationStyle: 'fullscreen' }).catch(() => onFailure?.())
}
