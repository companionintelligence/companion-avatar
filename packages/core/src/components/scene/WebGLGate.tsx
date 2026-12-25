import { Component, type ReactNode } from 'react'
import { GraphicsFallback } from './GraphicsFallback'
import { detectWebGL2 } from '../../platform/capabilities'

/**
 * The 3D view, or what to say in its place when it cannot be drawn. An error thrown in the canvas comes out
 * here, and without a boundary it would empty the whole page. A boundary has to be a class.
 */
export class WebGLGate extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: !detectWebGL2() }

  static getDerivedStateFromError() {
    return { broken: true }
  }

  render(): ReactNode {
    return this.state.broken ? <GraphicsFallback /> : this.props.children
  }
}
