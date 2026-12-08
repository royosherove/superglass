import { describe, expect, it } from 'vitest'
import { CUT_MS, SAMPLE_RATE } from './pause'
import { atSampleRate, wavOf } from './wav'

describe('a stretch as a WAV', () => {
  it('writes 16 kHz, one channel, 16 bits, little-endian, with the head a WAV has', () => {
    const wav = wavOf(new Float32Array([0, 1, -1, 0.5, 2]))
    const view = new DataView(wav.buffer)
    const text = (at: number) => String.fromCharCode(...wav.slice(at, at + 4))
    expect([text(0), text(8), text(12), text(36)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data'])
    expect([view.getUint32(4, true), view.getUint16(20, true), view.getUint16(22, true), view.getUint32(24, true), view.getUint32(28, true), view.getUint16(34, true), view.getUint32(40, true)]).toEqual([
      wav.length - 8,
      1,
      1,
      SAMPLE_RATE,
      SAMPLE_RATE * 2,
      16,
      10,
    ])
    // A sample out of range is held at the range's end, never wrapped round.
    expect([0, 1, 2, 3, 4].map((i) => view.getInt16(44 + i * 2, true))).toEqual([0, 32767, -32767, 16384, 32767])
  })

  it("brings a browser's own rate down to 16 kHz by the mean of what falls in each sample", () => {
    const at48 = new Float32Array(48_000).fill(0.25)
    const down = atSampleRate(at48, 48_000)
    expect(down.length).toBe(SAMPLE_RATE)
    expect(down[0]).toBeCloseTo(0.25)
    expect(atSampleRate(new Float32Array([0, 1, 1, 0, 1, 0]), 48_000)).toEqual(new Float32Array([2 / 3, 1 / 3]))
    expect(atSampleRate(new Float32Array(44_100), 44_100).length).toBe(SAMPLE_RATE)
    const same = new Float32Array([0.1])
    expect(atSampleRate(same, SAMPLE_RATE)).toBe(same)
  })

  it('keeps the longest stretch, one cut at 25 seconds, under the megabyte the server takes', () => {
    expect(wavOf(new Float32Array((CUT_MS / 1000) * SAMPLE_RATE)).length).toBeLessThan(1_000_000)
  })
})
