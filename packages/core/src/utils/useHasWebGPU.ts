import { useState, useEffect } from "react";

/** The desktop guide draws with WebGPU only at an address that asks for it. Immersive sessions need WebGL. */
export function requestsWebGPU() {
  return typeof location !== 'undefined' && new URLSearchParams(location.search).get('renderer') === 'webgpu'
}

export const useHasWebGPU = () => {
    const [available, setAvailable] = useState<boolean>(true);
  
    useEffect(() => {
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
    }, []);
  
    return available;
  }