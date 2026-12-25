import { useEffect, useState } from 'react'

export const useResponsiveLayout = (breakpoint: number = 1000) => {
  // Read the width on the first render, so a phone does not paint the desktop layout for one frame.
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth <= breakpoint)

  useEffect(() => {
    const checkScreenSize = () => {
      setIsMobile(window.innerWidth <= breakpoint)
    }

    checkScreenSize()
    window.addEventListener('resize', checkScreenSize)

    return () => window.removeEventListener('resize', checkScreenSize)
  }, [breakpoint])

  return { isMobile }
}

/**
 * Whether the message box stands in the bottom row, beside the voice pill. It does while the control bar is closed, on a
 * screen where the pill has room there even when it names its state and shows the waveform and Stop. On a narrower one the
 * box stands just above the row.
 */
export const useSharedRow = (controlsOpen: boolean) => !useResponsiveLayout(1239).isMobile && !controlsOpen

