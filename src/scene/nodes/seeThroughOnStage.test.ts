import { describe, expect, it } from 'vitest'
import { partsOf } from '../../solid/testing/partsOf'
import { CORNERS, seenFrom } from '../../solid/seeThrough'
import { showFrom, stageSolid } from './solids'

const box = (x: number, z: number, opacity?: number, colour?: string) => ({ is: 'box', at: [x, 10, z], size: [20, 20, 4], ...(colour && { colour }), ...(opacity && { opacity }) })
const figure = (...parts: unknown[]) => stageSolid(partsOf({ superglass: 'shape/1', parts }), '#336699')!
/** The corners of one box. */
const BOX = 36

describe('a figure with parts that are seen through, on the stage', () => {
  it('has its solid parts in one geometry and the others in another', () => {
    const held = figure(box(0, 10, 0.4), box(0, 0), box(0, -10, 0.7))
    expect(held.geometry()?.getAttribute('position').count).toBe(BOX)
    expect(held.seeThrough()?.getAttribute('position').count).toBe(2 * BOX)
    const colours = held.seeThrough()!.getAttribute('color')
    expect([colours.itemSize, colours.getW(0), colours.getW(BOX)]).toEqual([4, expect.closeTo(0.4), expect.closeTo(0.7)])
  })

  it('has one geometry where every part is solid, or none', () => {
    expect(figure(box(0, 0)).seeThrough()).toBeNull()
    expect(figure(box(0, 0, 0.5)).geometry()).toBeNull()
  })

  it('is drawn from the furthest part to the nearest, from wherever it is seen', () => {
    const geometry = figure(box(0, 10, 0.4), box(0, -10, 0.7)).seeThrough()!
    const first = (z: number): number => {
      showFrom(geometry, seenFrom(1, 1, z))
      expect(geometry.drawRange.count).toBe(2 * BOX)
      return geometry.getAttribute('color').getW(geometry.index!.getX(geometry.drawRange.start))
    }
    expect(first(1)).toBeCloseTo(0.7)
    expect(first(-1)).toBeCloseTo(0.4)
    expect(geometry.index?.count).toBe(2 * BOX * CORNERS)
  })

  it('takes the fill of its shape in a part with no colour', () => {
    const held = figure(box(0, 0, 0.5), box(0, 10, 0.5, '#ffffff')).seeThrough()!.getAttribute('color')
    expect(held.getX(0)).toBeCloseTo(0.0331, 3)
    expect(held.getX(BOX)).toBe(1)
  })
})
