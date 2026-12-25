import { useThree } from '@react-three/fiber'
import { useEffect, useState } from 'react'

/**
 * How often the graphics context has come back after the system took it away, as a phone may do while the app is in the
 * background. three.js uploads meshes and pictures again by itself, but not what was drawn once on the graphics card, such as
 * the light of a room. That needs this number as its `key`.
 */
export const useContextReturns = (): number => {
  const canvas = useThree(({ gl }) => gl.domElement)
  const [returns, setReturns] = useState(0)
  useEffect(() => {
    const count = () => setReturns((before) => before + 1)
    canvas.addEventListener('webglcontextrestored', count)
    return () => canvas.removeEventListener('webglcontextrestored', count)
  }, [canvas])
  return returns
}
