import { useEffect, useState } from 'react'
import { GaussianCloud } from '../splats/GaussianCloud'
import { decodeSplats, type Splats } from '../splats/gaussian'

/** Only visiting the workshop loads the scene. Closing it cancels any outstanding request. */
export function GaussianWorkshop() {
  const [data, setData] = useState<Splats>()
  useEffect(() => {
    const request = new AbortController()
    const load = async () => {
      const response = await fetch('/assets/environments/gaussian-workshop-01.splat', {
        signal: request.signal
      })
      if (!response.ok) throw new Error('Missing Gaussian workshop')
      const buffer = await response.arrayBuffer()
      if (!request.signal.aborted) setData(decodeSplats(buffer, 'splat'))
    }
    load().catch((error) => {
      if (!request.signal.aborted) console.warn('[scene] Could not load the Gaussian workshop', error)
    })
    return () => request.abort()
  }, [])
  return data ? <GaussianCloud data={data} /> : null
}
