import { describe, expect, it } from 'vitest'
import { GLOW_BOUNDS, glowOf } from './glow'

describe('how strongly a style glows', () => {
  it('has the bounds 0 and 1', () => {
    expect(GLOW_BOUNDS).toEqual({ least: 0, most: 1 })
  })

  it.each([0.4, 1, Number.MIN_VALUE])('is the number that the style says inside the bounds: %s', (glow) => {
    expect(glowOf({ glow })).toBe(glow)
  })

  it('is 0 where the style says none, and where there is no style', () => {
    expect(glowOf({})).toBe(0)
    expect(glowOf(undefined)).toBe(0)
  })

  it('is held to the bounds, and negative zero is zero', () => {
    expect(glowOf({ glow: 3 })).toBe(1)
    expect(glowOf({ glow: -1 })).toBe(0)
    expect(Object.is(glowOf({ glow: -0 }), 0)).toBe(true)
  })

  it.each([
    ['a text of letters', 'strong'],
    ['a text of digits', '0.5'],
    ['true', true],
    ['nothing', null],
    ['a list', [0.4]],
    ['what is not a number', Number.NaN],
    ['a number without end', Number.POSITIVE_INFINITY],
  ])('is 0 where the style says %s', (_what, glow) => {
    expect(glowOf({ glow: glow as number })).toBe(0)
  })
})
