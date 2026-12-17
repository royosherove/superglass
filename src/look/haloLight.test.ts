import { describe, expect, it } from 'vitest'
import { HALO_HUE_LEAST } from './glow'
import { haloReadsAsLight } from './haloLight'

describe('whether a halo reads as light', () => {
  const INK = '#1c2433'
  const AMBER = '#ffb627'

  it.each(['#0f2440', '#1b1e24', '#000000'])('does on the dark canvas %s, in dark ink as in a light colour', (canvas) => {
    expect(haloReadsAsLight(INK, canvas)).toBe(true)
    expect(haloReadsAsLight(AMBER, canvas)).toBe(true)
  })

  it.each(['#f3f5f9', '#ffffff'])('does on the light canvas %s in a light colour and does not in dark ink with no hue', (canvas) => {
    expect(haloReadsAsLight(AMBER, canvas)).toBe(true)
    expect(haloReadsAsLight(INK, canvas)).toBe(false)
    expect(haloReadsAsLight('#000000', canvas)).toBe(false)
    expect(haloReadsAsLight('#8a94a6', canvas)).toBe(false)
    expect(haloReadsAsLight('#0b1f4d', canvas)).toBe(false)
  })

  it.each(['#f3f5f9', '#ffffff'])('does on the light canvas %s in a dark colour with a hue of its own: a strong blue, a dark red', (canvas) => {
    expect(haloReadsAsLight('#1f55e0', canvas)).toBe(true)
    expect(haloReadsAsLight('#8b1a1a', canvas)).toBe(true)
  })

  it('takes a hue from 0.35 of the range between the strongest and the weakest channel', () => {
    expect(HALO_HUE_LEAST).toBe(0.35)
    expect(haloReadsAsLight('#5a0101', '#ffffff')).toBe(false)
    expect(haloReadsAsLight('#5b0101', '#ffffff')).toBe(true)
  })
})
