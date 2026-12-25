// AudioWorklet runs at the capture context's 16 kHz. No data leaves this page until Send.
class StoryMic extends AudioWorkletProcessor {
  constructor() {
    super()
    this.data = new Int16Array(320000)
    this.n = 0
    this.port.onmessage = () => {
      const pcm = this.data.slice(0, this.n)
      this.port.postMessage(pcm, [pcm.buffer])
    }
  }
  process(inputs) {
    const channel = inputs[0]?.[0]
    if (channel)
      for (const f of channel) {
        if (this.n === this.data.length) {
          this.port.postMessage('limit')
          return false
        }
        this.data[this.n++] = Math.max(-32768, Math.min(32767, Math.round(f * 32767)))
      }
    return true
  }
}
registerProcessor('story-mic', StoryMic)
