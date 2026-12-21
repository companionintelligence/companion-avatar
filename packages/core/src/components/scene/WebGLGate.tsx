import { useState, type ReactNode } from 'react'
import { GraphicsFallback } from './GraphicsFallback'
import { detectWebGL2 } from '../../platform/capabilities'

export const WebGLGate = ({ children }: { children: ReactNode }) => {
  const [hasWebGL] = useState(detectWebGL2)

  if (hasWebGL) {
    return <>{children}</>
  }

  return <GraphicsFallback />
}
