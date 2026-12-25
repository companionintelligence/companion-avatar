/**
 * The voice as two short rows of numbers a shader can draw: its spectrum and its waveform.
 *
 * Browser speech has no audio graph to measure. For it both rows are made up from the same syllable pulse that moves the
 * rest of the avatar, so an avatar that draws the voice does not freeze.
 */

export const ORB_SPECTRUM_BANDS = 64
export const ORB_WAVE_SAMPLES = 256

/** The part of the spectrum a voice fills, in hertz. */
const LOWEST = 80
const HIGHEST = 8000
/** How much of the gap to a quieter value is closed each second. A louder value shows at once. */
const FALL = 9

export class OrbVoice {
  /** Low to high, evenly spaced to the ear, 0..255. */
  readonly spectrum = new Uint8Array(ORB_SPECTRUM_BANDS)
  /** 128 is silence. */
  readonly wave = new Uint8Array(ORB_WAVE_SAMPLES).fill(128)

  private readonly level = new Float32Array(ORB_SPECTRUM_BANDS)
  private bins = new Uint8Array(0)
  private samples = new Uint8Array(0)
  private phase = 0

  /** Reads the voice now. `energy` (0..1) stands in for it when there is no analyser. */
  update(analyser: AnalyserNode | null, energy: number, dt: number): void {
    this.phase += dt
    if (analyser) this.measure(analyser)
    const keep = Math.exp(-FALL * dt)
    for (let band = 0; band < ORB_SPECTRUM_BANDS; band++) {
      const now = analyser ? this.loudest(analyser, band) : this.imagined(band, energy)
      this.level[band] = Math.max(now, this.level[band] * keep)
      this.spectrum[band] = Math.round(255 * this.level[band])
    }
    for (let i = 0; i < ORB_WAVE_SAMPLES; i++) {
      this.wave[i] = analyser ? this.samples[Math.floor((i * this.samples.length) / ORB_WAVE_SAMPLES)] : this.imaginedWave(i, energy)
    }
  }

  private measure(analyser: AnalyserNode): void {
    if (this.bins.length !== analyser.frequencyBinCount) this.bins = new Uint8Array(analyser.frequencyBinCount)
    if (this.samples.length !== analyser.fftSize) this.samples = new Uint8Array(analyser.fftSize)
    analyser.getByteFrequencyData(this.bins)
    analyser.getByteTimeDomainData(this.samples)
  }

  private loudest(analyser: AnalyserNode, band: number): number {
    const hertzPerBin = analyser.context.sampleRate / analyser.fftSize
    const edge = (at: number) => (LOWEST * (HIGHEST / LOWEST) ** (at / ORB_SPECTRUM_BANDS)) / hertzPerBin
    const first = Math.min(this.bins.length - 1, Math.floor(edge(band)))
    const last = Math.min(this.bins.length - 1, Math.max(first, Math.ceil(edge(band + 1)) - 1))
    let loudest = 0
    for (let bin = first; bin <= last; bin++) loudest = Math.max(loudest, this.bins[bin])
    return loudest / 255
  }

  /** Two wandering humps, about where a voice has its first two formants. */
  private imagined(band: number, energy: number): number {
    const at = band / ORB_SPECTRUM_BANDS
    const hump = (centre: number, width: number) => Math.exp(-(((at - centre) / width) ** 2))
    const first = hump(0.35 + 0.08 * Math.sin(this.phase * 5.1), 0.1)
    const second = 0.7 * hump(0.65 + 0.1 * Math.sin(this.phase * 3.7 + 1), 0.09)
    return energy * Math.min(1, first + second) * (0.8 + 0.2 * Math.sin(band * 2.3 + this.phase * 21))
  }

  private imaginedWave(i: number, energy: number): number {
    const at = (i / ORB_WAVE_SAMPLES) * Math.PI * 2
    const tone = Math.sin(at * 3 + this.phase * 11) + 0.5 * Math.sin(at * 7 - this.phase * 17) + 0.25 * Math.sin(at * 13)
    return Math.round(128 + 60 * energy * tone)
  }
}
