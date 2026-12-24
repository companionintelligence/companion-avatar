import { Component, type ReactNode } from 'react'

import { sheetCardStyle, sheetOverlayStyle, sheetPrimaryButtonStyle } from './sheetStyles'

/** All that is left when a page cannot go on. */
export const PageStopped = () => (
  <main style={{ ...sheetOverlayStyle(0), position: 'fixed' }}>
    <div role="alert" style={{ ...sheetCardStyle, alignItems: 'flex-start', gap: '1rem' }}>
      <p style={{ margin: 0, lineHeight: 1.5 }}>Something went wrong, and the page has stopped.</p>
      <button type="button" style={sheetPrimaryButtonStyle} onClick={() => window.location.reload()}>
        Reload
      </button>
    </div>
  </main>
)

/**
 * The outermost part of a page. An error that nothing within catches takes the whole page away, and this says so
 * in its place. The error goes on to the window, where the reports look for it. A boundary has to be a class.
 */
export class PageBoundary extends Component<{ children: ReactNode }, { stopped: boolean }> {
  state = { stopped: false }

  static getDerivedStateFromError() {
    return { stopped: true }
  }

  componentDidCatch(error: unknown): void {
    globalThis.reportError?.(error)
  }

  render(): ReactNode {
    return this.state.stopped ? <PageStopped /> : this.props.children
  }
}
