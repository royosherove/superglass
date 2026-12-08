import { describe, expect, it } from 'vitest'
import { contrast, inkFor, isDark, mix } from '../model/colors'
import { BACKGROUNDS } from '../model/defaults'
import { DIM_FLOOR, DIM_MOST, dimLevel, NAME_KEEPS } from './dim'

/** How the drawing's own ink stands against the background at a share of its opacity, as the scene blends it. */
const drawn = (background: string, share: number): number => contrast(mix(background, inkFor(background), share), background)
/** How a shape's name stands at that share: its strongest pixel keeps less than the ink (measured: `NAME_KEEPS`). */
const nameDrawn = (background: string, share: number): number => drawn(background, (isDark(background) ? NAME_KEEPS.onDark : NAME_KEEPS.onLight) * share)

describe('the level of the step back is reckoned from the background', () => {
  it.each([
    ['near-black', '#05070c', 0.47],
    ['black', '#000000', 0.48],
    ['blueprint', '#0f2440', 0.49],
    ['graphite', '#1b1e24', 0.48],
    ['paper', '#f3f5f9', 0.67],
    ['white', '#ffffff', 0.66],
  ])('on %s (%s) what steps back keeps %f of its opacity', (_, background, level) => {
    expect(dimLevel(background)).toBe(level)
  })

  it.each(['#05070c', '#000000', '#0f2440', '#1b1e24', '#f3f5f9', '#ffffff'])('on %s it is the least hundredth at which the ink reads as words and a name, as drawn, stands 3 to 1', (background) => {
    const holds = (level: number): boolean => drawn(background, level) >= 4.5 && nameDrawn(background, level) >= 3
    expect(holds(dimLevel(background))).toBe(true)
    expect(holds(dimLevel(background) - 0.01)).toBe(false)
  })

  it.each(['#05070c', ...BACKGROUNDS.map((preset) => preset.color)])('the promise on %s, a background of the app: a dimmed name 3 to 1 or more, and the lit name at least twice the dimmed one', (background) => {
    const dimmed = nameDrawn(background, dimLevel(background))
    expect(dimmed).toBeGreaterThanOrEqual(3)
    expect(nameDrawn(background, 1) / dimmed).toBeGreaterThanOrEqual(2)
  })

  it('the fixed quarter of before does not read as words on any of them: the fault', () => {
    for (const background of ['#05070c', '#0f2440', '#f3f5f9']) expect(drawn(background, DIM_FLOOR)).toBeLessThan(3)
  })

  it('stays between the floor and what presenting uses, on every grey from black to white', () => {
    for (let grey = 0; grey < 256; grey++) {
      const level = dimLevel(`#${grey.toString(16).padStart(2, '0').repeat(3)}`)
      expect(level).toBeGreaterThanOrEqual(DIM_FLOOR)
      expect(level).toBeLessThanOrEqual(DIM_MOST)
    }
  })

  it.each(['#777777', '#808080', '#3a6ea5', '#c0392b'])('on %s, a mid tone on which the ink reads as words only over the most or not at all, it is the most', (background) => {
    expect(drawn(background, DIM_MOST)).toBeLessThan(4.5)
    expect(dimLevel(background)).toBe(DIM_MOST)
    // The promise cannot hold here: at the most a name stands under 3 to 1, and whole it is not twice that.
    expect(nameDrawn(background, DIM_MOST)).toBeLessThan(3)
  })

  it('the floor is the quarter of before and the most is what a room keeps', () => {
    expect([DIM_FLOOR, DIM_MOST]).toEqual([0.25, 0.7])
  })

  it('a share the drawing says wins over the background; with nothing said it is the reckoning', () => {
    expect(dimLevel('#05070c', 0.25)).toBe(0.25)
    expect(dimLevel('#f3f5f9', 0.9)).toBe(0.9)
    expect(dimLevel('#05070c', undefined)).toBe(0.47)
  })
})
