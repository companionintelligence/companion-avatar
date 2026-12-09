import { Component, type ReactNode } from 'react'

interface AvatarBoundaryProps {
  /** The model being mounted. */
  source: string
  /** Called once, when mounting that model throws. */
  onFail: (source: string) => void
  children: ReactNode
}

/**
 * Keeps an avatar that cannot be loaded or built from taking the page with it. A custom address
 * that was wrong or unreachable threw out of the 3D canvas, which has no boundary of its own, so
 * the whole app went blank. An error boundary has to be a class.
 */
export class AvatarBoundary extends Component<AvatarBoundaryProps, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown): void {
    console.warn('[scene] the avatar failed to load:', error)
    this.props.onFail(this.props.source)
  }

  render(): ReactNode {
    return this.state.failed ? null : this.props.children
  }
}
