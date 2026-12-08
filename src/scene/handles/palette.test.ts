import { describe, expect, it } from 'vitest'
import { luminance, selectionColor } from '../../model/colors'
import { BACKGROUNDS } from '../../model/defaults'
import { handlePalette } from './palette'

/** WCAG contrast ratio between two colours. */
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('handle colours', () => {
  it.each(BACKGROUNDS)('on $name: border in the selection colour, with a fill that contrasts with it', ({ color }) => {
    const p = handlePalette(color)
    expect(p.line).toBe(selectionColor(color))
    // Border against fill: the pair must read whatever shape colour ends up behind the handle.
    expect(contrast(p.line, p.fill)).toBeGreaterThan(4.5)
    // …and the border against the scene itself.
    expect(contrast(p.line, color)).toBeGreaterThan(3)
  })

  it.each(BACKGROUNDS)('on $name: the three axis colours stand out from the scene and from each other', ({ color }) => {
    const p = handlePalette(color)
    for (const axis of [p.x, p.y, p.z]) expect(contrast(axis, color)).toBeGreaterThan(2.4)
    expect(new Set([p.x, p.y, p.z]).size).toBe(3)
  })

  it.each(BACKGROUNDS)('on $name: an arrow in use differs from itself at rest and still stands out', ({ color }) => {
    const p = handlePalette(color)
    for (const axis of [p.x, p.y, p.z, p.line]) {
      expect(contrast(p.lit(axis), axis)).toBeGreaterThan(1.3)
      expect(contrast(p.lit(axis), color)).toBeGreaterThan(2.4)
    }
  })
})
