import { describe, expect, it } from 'vitest'
import { CONNECTOR_HALO, CONNECTOR_HALO_WIDTHS, GLOW_BOUNDS, glowOf, HALO_SHARE_WHILE_LIT, haloBandWidth, HALOS_MOST, haloShown, haloWearers, SHAPE_HALO } from './glow'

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

describe('how strongly a standing halo is drawn', () => {
  it('is the glow of its style where its thing is drawn whole and nothing else is lit', () => {
    expect(haloShown({ glow: 0.8 }, 1, false)).toBe(0.8)
  })

  it('is as faint as its thing is drawn', () => {
    expect(haloShown({ glow: 0.8 }, 0.25, false)).toBeCloseTo(0.2, 10)
    expect(haloShown({ glow: 0.8 }, 0, false)).toBe(0)
    expect(haloShown({ glow: 0.8 }, Number.NaN, false)).toBe(0)
    expect(haloShown({ glow: 0.8 }, 3, false)).toBe(0.8)
  })

  it('is lower by one share while something else is lit', () => {
    expect(HALO_SHARE_WHILE_LIT).toBeGreaterThan(0)
    expect(HALO_SHARE_WHILE_LIT).toBeLessThan(0.5)
    expect(haloShown({ glow: 1 }, 1, true)).toBe(HALO_SHARE_WHILE_LIT)
  })

  it('is none for a style with no glow, and for the last of one that nobody could see', () => {
    expect(haloShown({}, 1, false)).toBe(0)
    expect(haloShown(undefined, 1, false)).toBe(0)
    expect(haloShown({ glow: 0.5 }, 0.001, false)).toBe(0)
  })

  it('tells the smallest glow that a file can say from none', () => {
    expect(haloShown({ glow: 0.01 }, 1, false)).toBeGreaterThan(0)
  })
})

describe('the halo of a glowing connector', () => {
  it('has bands that grow wider and fainter, the nearest wider than its line', () => {
    const { bands } = CONNECTOR_HALO
    expect(bands.length).toBeGreaterThan(0)
    expect(bands[0].widths).toBeGreaterThan(1)
    for (let i = 1; i < bands.length; i++) {
      expect(bands[i].widths).toBeGreaterThan(bands[i - 1].widths)
      expect(bands[i].share).toBeLessThan(bands[i - 1].share)
    }
  })

  it('is never wider than four widths of its line, however small the line is drawn', () => {
    expect(CONNECTOR_HALO_WIDTHS).toBe(4)
    for (const line of [40, 2.5, 1.25, 0.01]) {
      for (const band of CONNECTOR_HALO.bands) expect(haloBandWidth(line, band)).toBeLessThanOrEqual(line * CONNECTOR_HALO_WIDTHS)
    }
  })

  it('has no width for a line of no width', () => {
    expect(haloBandWidth(0, CONNECTOR_HALO.bands[0])).toBe(0)
    expect(haloBandWidth(Number.NaN, CONNECTOR_HALO.bands[0])).toBe(0)
  })

  it('shows less than all of its colour at its strongest', () => {
    expect(CONNECTOR_HALO.strength).toBeGreaterThan(0)
    expect(CONNECTOR_HALO.strength).toBeLessThan(1)
  })
})

describe('the band of a glowing shape', () => {
  it('reaches a little way out from the outline and shows less than all of its colour at the outline', () => {
    expect(SHAPE_HALO.reach).toBeGreaterThan(0)
    expect(SHAPE_HALO.reach).toBeLessThan(40)
    expect(SHAPE_HALO.strength).toBeGreaterThan(0)
    expect(SHAPE_HALO.strength).toBeLessThan(1)
  })
})

describe('which glowing things wear their halo', () => {
  const NONE = { shapes: new Set<string>(), connectors: new Set<string>() }
  const worn = (found: ReturnType<typeof haloWearers>) => ({ shapes: [...found.shapes], connectors: [...found.connectors] })

  it('is every one of them in a drawing within the bound', () => {
    expect(worn(haloWearers({ shapes: ['a', 'b'], connectors: ['p'] }, NONE))).toEqual({ shapes: ['a', 'b'], connectors: ['p'] })
  })

  it('is fifty at the most, shapes and connectors together', () => {
    expect(HALOS_MOST).toBe(50)
    const many = Array.from({ length: 20000 }, (_, at) => `n${at}`)
    const found = haloWearers({ shapes: many, connectors: many }, NONE)
    expect(found.shapes.size + found.connectors.size).toBe(HALOS_MOST)
  })

  it('goes by turns past the bound, a shape and then a connector, each in the order of the drawing', () => {
    expect(worn(haloWearers({ shapes: ['a', 'b', 'c', 'd'], connectors: ['p', 'q', 'r'] }, NONE, 5))).toEqual({ shapes: ['a', 'b', 'c'], connectors: ['p', 'q'] })
  })

  it('gives the turns of the shorter list to the longer one', () => {
    expect(worn(haloWearers({ shapes: ['a', 'b', 'c', 'd'], connectors: ['p'] }, NONE, 4))).toEqual({ shapes: ['a', 'b', 'c'], connectors: ['p'] })
  })

  it('takes what is in hand first', () => {
    const inHand = { shapes: new Set(['d']), connectors: new Set(['r']) }
    expect(worn(haloWearers({ shapes: ['a', 'b', 'c', 'd'], connectors: ['p', 'q', 'r'] }, inHand, 4))).toEqual({ shapes: ['d', 'a'], connectors: ['r', 'p'] })
  })

  it('takes the first in the order of the drawing where more is in hand than the bound allows', () => {
    const inHand = { shapes: new Set(['d', 'b', 'c']), connectors: new Set<string>() }
    expect(worn(haloWearers({ shapes: ['a', 'b', 'c', 'd'], connectors: ['p'] }, inHand, 2))).toEqual({ shapes: ['b', 'c'], connectors: [] })
  })

  it('counts a shape and a connector of one id as two things, and a thing in hand that does not glow as none', () => {
    const inHand = { shapes: new Set(['x', 'gone']), connectors: new Set<string>() }
    expect(worn(haloWearers({ shapes: ['x'], connectors: ['x'] }, inHand, 2))).toEqual({ shapes: ['x'], connectors: ['x'] })
  })

  it('is nothing at a bound of nought', () => {
    expect(worn(haloWearers({ shapes: ['a'], connectors: ['p'] }, NONE, 0))).toEqual({ shapes: [], connectors: [] })
  })
})
