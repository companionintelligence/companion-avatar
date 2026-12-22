import { getAudioGraph } from '../tts/audioGraph'

/** Two palms meeting: a burst of noise that is gone in a tenth of a second. Silent until there has been a sound. */
export function playClap(at?: { x: number; y: number; z: number }): void {
  const { context } = getAudioGraph() ?? {}
  if (context?.state !== 'running') return
  const rate = context.sampleRate
  const buffer = context.createBuffer(1, Math.ceil(rate * 0.12), rate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++)
    samples[i] = (Math.random() * 2 - 1) * Math.exp(-i / (rate * 0.011))
  const source = new AudioBufferSourceNode(context, { buffer })
  const flesh = new BiquadFilterNode(context, { type: 'bandpass', frequency: 1300, Q: 0.6 })
  const gain = new GainNode(context, { gain: 0.7 })
  source.connect(flesh).connect(gain)
  if (at)
    gain
      .connect(
        new PannerNode(context, { panningModel: 'HRTF', positionX: at.x, positionY: at.y, positionZ: at.z })
      )
      .connect(context.destination)
  else gain.connect(context.destination)
  source.start()
}
