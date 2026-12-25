import { useState, useEffect, useRef } from "react";

/** The desktop guide draws with WebGPU only at an address that asks for it. Immersive sessions need WebGL. */
export function requestsWebGPU() {
  return typeof location !== 'undefined' && new URLSearchParams(location.search).get('renderer') === 'webgpu'
}

/**
 * Whether the device has a WebGPU adapter. To ask, the browser sets up a second graphics device beside the one the scene
 * draws with, so pass `ask` as false until the answer is needed. It asks only once, and reads true until the browser has
 * answered.
 */
export const useHasWebGPU = (ask = true) => {
    const [available, setAvailable] = useState<boolean>(true);
    const asked = useRef(false);
  
    useEffect(() => {
      if (!ask || asked.current) return;
      asked.current = true;
      async function checkWebGPU() {
        if (!("gpu" in navigator)) {
          setAvailable(false);
          return;
        }
        try {
          const adapter = await navigator.gpu.requestAdapter();
          setAvailable(!!adapter);
        } catch {
          setAvailable(false);
        }
      }
      checkWebGPU();
    }, [ask]);
  
    return available;
  }