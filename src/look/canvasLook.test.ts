import { describe, expect, it } from 'vitest'
import { canvasIsOfTheLook, canvasWaitsUnder, LOOK_NAMES } from './canvasLook'
import { lookGround, lookOfTheCanvas, LOOKS } from './palette'

describe('the look that colours the canvas of a drawing', () => {
  it.each(LOOKS)('the look %s colours a canvas that has its ground, in capitals or not', (look) => {
    const ground = lookGround(look)
    expect(lookOfTheCanvas({ palette: look, background: ground })).toBe(look)
    expect(lookOfTheCanvas({ palette: look, background: ground.toUpperCase() })).toBe(look)
  })

  it.each(LOOKS)('a canvas colour of its own under the look %s is of no look', (look) => {
    expect(lookOfTheCanvas({ palette: look, background: '#6a4c93' })).toBeUndefined()
  })

  it('a drawing as drawn has a canvas of no look, whatever its colour', () => {
    for (const look of LOOKS) {
      expect(lookOfTheCanvas({ background: lookGround(look) })).toBeUndefined()
      expect(lookOfTheCanvas({ palette: 'none', background: lookGround(look) })).toBeUndefined()
    }
  })

  it.each([[undefined], [7], [null], [['#000000']], [{ toLowerCase: 'no' }]])('a canvas colour that is no text (%j) is of no look', (background) => {
    for (const look of LOOKS) expect(lookOfTheCanvas({ palette: look, background })).toBeUndefined()
  })

  it.each([['toString'], ['__proto__'], [3], [{}]])('a look that is none of the list (%j) colours nothing', (palette) => {
    expect(lookOfTheCanvas({ palette, background: lookGround('dark') })).toBeUndefined()
  })
})

describe('why a gradient of the canvas waits under a look', () => {
  it.each(LOOKS)('under %s: the look and the way out by the names that a person reads', (look) => {
    expect(canvasWaitsUnder(look)).toBe(canvasIsOfTheLook(LOOK_NAMES[look], LOOK_NAMES.none))
    expect(canvasWaitsUnder(look)).toBe(`The look ${LOOK_NAMES[look]} colours the canvas: choose As drawn first`)
  })

  it('names each of the three looks once', () => {
    expect(Object.keys(LOOK_NAMES).sort()).toEqual(['dark', 'neon', 'none'])
    expect(new Set(Object.values(LOOK_NAMES)).size).toBe(3)
  })
})
