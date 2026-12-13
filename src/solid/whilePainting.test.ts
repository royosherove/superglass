import { describe, expect, it } from 'vitest'
import { buildSolid } from './build'
import type { SolidArrays } from './build'
import { frontPicture } from './front'
import { BICYCLE, LEGO_PERSON } from './testing/figures'
import { partsOf } from './testing/partsOf'

/** The solid of a figure, built anew: no picture of it is kept yet. */
function fresh(figure: unknown): SolidArrays {
  const built = buildSolid(partsOf(figure))
  if (!built.ok) throw new Error(built.problem)
  return built.solid
}

/** A figure of `count` flat boxes, one behind the other, that each fill the picture. */
const boxes = (count: number): unknown => ({
  superglass: 'shape/1',
  parts: Array.from({ length: count }, (_, at) => ({ is: 'box', at: [0, 50, at * 2], size: [100, 100, 1], colour: '#1f5fbf' })),
})

/** How often the painter asks while it paints this figure. */
function askings(figure: unknown): number {
  let asked = 0
  frontPicture(fresh(figure), '#ffffff', () => {
    asked++
  })
  return asked
}

describe('the front picture, asked while it is painted', () => {
  it.each([
    ['the person', LEGO_PERSON],
    ['the bicycle', BICYCLE],
  ])('paints %s to the pixels of a picture that asks nothing', (_, figure) => {
    const plain = frontPicture(fresh(figure), '#ffffff')
    const asking = frontPicture(fresh(figure), '#ffffff', () => {})
    expect([asking.width, asking.height]).toEqual([plain.width, plain.height])
    expect(asking.data).toEqual(plain.data)
  })

  it('asks while it paints, and far more often for a figure of many large parts than for one box', () => {
    const one = askings(boxes(1))
    expect(one).toBeGreaterThan(0)
    expect(askings(boxes(60))).toBeGreaterThan(one * 20)
  })

  it.each(['first', 'middle', 'last'] as const)('ends with what the function throws at its %s asking, and then paints the picture anew as one that never was stopped', (when) => {
    const whole = frontPicture(fresh(LEGO_PERSON), '#ffffff')
    const all = askings(LEGO_PERSON)
    const stopsAt = { first: 1, middle: Math.ceil(all / 2), last: all }[when]
    const stop = new Error('stop')
    const solid = fresh(LEGO_PERSON)
    let asked = 0
    expect(() =>
      frontPicture(solid, '#ffffff', () => {
        if (++asked === stopsAt) throw stop
      }),
    ).toThrow(stop)
    expect(asked).toBe(stopsAt)
    // Nothing of the stopped painting was kept: the same solid is painted from its first asking again.
    asked = 0
    const again = frontPicture(solid, '#ffffff', () => {
      asked++
    })
    expect(asked).toBe(all)
    expect(again.data).toEqual(whole.data)
  })

  it('asks nothing for a picture that is kept', () => {
    const solid = fresh(BICYCLE)
    const first = frontPicture(solid, '#ffffff')
    let asked = 0
    expect(
      frontPicture(solid, '#ffffff', () => {
        asked++
      }),
    ).toBe(first)
    expect(asked).toBe(0)
  })
})
