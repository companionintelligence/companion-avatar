// Capture only input channel 0. Never copy it into the speaker output.
class JuneMicrophone extends AudioWorkletProcessor {
  process(inputs) {
    const samples = inputs[0]?.[0]
    if (samples?.length) this.port.postMessage(samples)
    return true
  }
}

registerProcessor('june-microphone', JuneMicrophone)
