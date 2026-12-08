import { SAMPLE_RATE } from './pause'

/**
 * A stretch as a recogniser takes it: a WAV of 16 kHz, one channel, 16 bits (whisper.cpp's server takes WAV
 * alone unless it is started with `--convert`), made here from the samples a browser hands over, with no
 * dependency.
 */

const HEAD = 44

/**
 * The samples at `SAMPLE_RATE`: each is the mean of the samples of `rate` that fall in its place, which also
 * takes out most of what 16 kHz cannot carry. A browser's context runs at the machine's own rate (44.1 or 48
 * kHz), never asked to run at another.
 */
export function atSampleRate(samples: Float32Array, rate: number): Float32Array {
  if (rate === SAMPLE_RATE) return samples
  const step = rate / SAMPLE_RATE
  const out = new Float32Array(Math.floor(samples.length / step))
  for (let i = 0; i < out.length; i++) {
    const from = Math.floor(i * step)
    const to = Math.max(from + 1, Math.floor((i + 1) * step))
    let sum = 0
    for (let j = from; j < to; j++) sum += samples[j]
    out[i] = sum / (to - from)
  }
  return out
}

/** The WAV file of these samples (each -1 to 1, at `SAMPLE_RATE`). */
export function wavOf(samples: Float32Array): Uint8Array {
  const bytes = new Uint8Array(HEAD + samples.length * 2)
  const view = new DataView(bytes.buffer)
  const text = (at: number, word: string): void => {
    for (let i = 0; i < word.length; i++) view.setUint8(at + i, word.charCodeAt(i))
  }
  text(0, 'RIFF')
  view.setUint32(4, bytes.length - 8, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // one channel
  view.setUint32(24, SAMPLE_RATE, true)
  view.setUint32(28, SAMPLE_RATE * 2, true) // bytes a second
  view.setUint16(32, 2, true) // bytes a sample
  view.setUint16(34, 16, true) // bits a sample
  text(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(HEAD + i * 2, Math.round(sample * 0x7fff), true)
  }
  return bytes
}
