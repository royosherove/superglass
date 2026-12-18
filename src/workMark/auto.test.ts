import { describe, expect, it } from 'vitest'
import { PALETTE } from '../model/defaults'
import { AUTO_ON_DARK, AUTO_ON_LIGHT, autoColourName, autoColours, autoList } from './auto'
import { MARK_COLOURS } from './colours'

/** Auto: the colour that each starting point of a diagram gets by itself where data starts at two or more. */

const DARK = AUTO_ON_DARK.map(({ color }) => color)
const [FIRST, SECOND, THIRD, FOURTH, FIFTH, SIXTH] = AUTO_ON_LIGHT.map(({ color }) => color)
const NO_MARKS = new Map<string, string>()
/** What Auto gives these starting points, on a light canvas unless a list is said. */
const auto = (starts: string[], marks: Record<string, string> = {}, list = AUTO_ON_LIGHT) => Object.fromEntries(autoColours(starts, new Map(Object.entries(marks)), list))

describe('Auto, the colour of a starting point that nobody set', () => {
  it('gives no colour where data starts at fewer than two shapes', () => {
    expect(auto([])).toEqual({})
    expect(auto(['a'])).toEqual({})
    expect(auto(['a'], { x: SECOND })).toEqual({})
  })

  it('gives two or more starting points the colours of the list in its order, in the order of the document, whatever their ids', () => {
    expect(auto(['a', 'b', 'c', 'd', 'e', 'f'])).toEqual({ a: FIRST, b: SECOND, c: THIRD, d: FOURTH, e: FIFTH, f: SIXTH })
    expect(auto(['f', 'zz', 'a'])).toEqual({ f: FIRST, zz: SECOND, a: THIRD })
  })

  it('gives two starting points the first two colours of the list of their canvas, dark or light', () => {
    expect(auto(['a', 'b'], {}, autoList(true))).toEqual({ a: DARK[0], b: DARK[1] })
    expect(auto(['a', 'b'], {}, autoList(false))).toEqual({ a: FIRST, b: SECOND })
  })

  it('leaves a colour that a mark by hand of the diagram has, on a starting point or on any other shape', () => {
    expect(auto(['a', 'b'], { x: FIRST })).toEqual({ a: SECOND, b: THIRD })
    expect(auto(['a', 'b'], { x: FIRST.toUpperCase() })).toEqual({ a: SECOND, b: THIRD })
    expect(auto(['a', 'b'], { x: SECOND })).toEqual({ a: FIRST, b: THIRD })
    // A colour by hand that is none of the list takes nothing: a colour of the other canvas's list neither.
    expect(auto(['a', 'b'], { x: '#123456' })).toEqual({ a: FIRST, b: SECOND })
    expect(auto(['a', 'b'], { x: DARK[0] })).toEqual({ a: FIRST, b: SECOND })
  })

  it('counts a starting point marked by hand as one and leaves it its mark', () => {
    expect(auto(['a', 'b'], { a: '#123456' })).toEqual({ b: FIRST })
    expect(auto(['a', 'b'], { a: FIRST })).toEqual({ b: SECOND })
  })

  it('beyond six starting points gives a colour again, the one the fewest wear first', () => {
    expect(auto(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])).toMatchObject({ g: FIRST, h: SECOND })
    // The first colour is a mark's: the sixth starting point is the second to wear it, as each colour then has one wearer.
    expect(auto(['a', 'b', 'c', 'd', 'e', 'f', 'g'], { x: FIRST })).toMatchObject({ a: SECOND, e: SIXTH, f: FIRST, g: SECOND })
  })

  it('gives the same starting points the same colours every time', () => {
    expect(auto(['n_k3x9q2ab', 'n_7', 'a'])).toEqual(auto(['n_k3x9q2ab', 'n_7', 'a']))
  })

  it('moves no colour when a starting point comes later in the document', () => {
    const before = auto(['a', 'g'])
    expect(auto(['a', 'g', 'b', 'h'])).toMatchObject(before)
  })

  it('moves the later starting points up the list when an earlier one goes or takes a mark by hand', () => {
    expect(auto(['a', 'b', 'c'])).toEqual({ a: FIRST, b: SECOND, c: THIRD })
    expect(auto(['b', 'c'])).toEqual({ b: FIRST, c: SECOND })
    expect(auto(['a', 'b', 'c'], { a: '#123456' })).toEqual({ b: FIRST, c: SECOND })
  })

  it('takes the ids of a file of a stranger as they are', () => {
    expect(Object.keys(auto(['__proto__', 'constructor', 'toString']))).toEqual(['__proto__', 'constructor', 'toString'])
    expect(new Set(autoColours(['__proto__', 'constructor', 'toString'], NO_MARKS, AUTO_ON_LIGHT).values()).size).toBe(3)
  })

  it('walks 2,000 starting points once: 2,000 steps, and the six colours are worn evenly', () => {
    let steps = 0
    function* starts(): Generator<string> {
      for (let n = 0; n < 2000; n++) {
        steps++
        yield `n_${n}`
      }
    }
    const given = autoColours(starts(), NO_MARKS, AUTO_ON_LIGHT)
    expect(steps).toBe(2000)
    expect(given.size).toBe(2000)
    const worn = MARK_COLOURS.map(({ color }) => [...given.values()].filter((each) => each === color).length)
    expect(Math.max(...worn) - Math.min(...worn)).toBeLessThanOrEqual(1)
  })

  it('names each colour of both lists by its everyday name, and a colour of neither by its code', () => {
    for (const { name, color } of [...AUTO_ON_DARK, ...AUTO_ON_LIGHT]) expect(autoColourName(color)).toBe(name)
    expect(autoColourName('#123456')).toBe('#123456')
  })

  it('names a swatch of the palette, the fill of a bar of a Sankey, by its everyday name', () => {
    for (const { name, color } of PALETTE) expect(autoColourName(color)).toBe(name)
  })
})

describe('a starting point that brings a colour of its own', () => {
  /** What these starting points wear as Auto's colour where some bring their own, on a light canvas. */
  const withOwn = (starts: string[], own: Record<string, string>, marks: Record<string, string> = {}, comesIn: Record<string, string> = {}) =>
    Object.fromEntries(autoColours(starts, new Map(Object.entries(marks)), AUTO_ON_LIGHT, new Map(Object.entries(comesIn).map(([id, color]) => [id, [{ color }]])), new Map(Object.entries(own))))

  it('wears its own colour among others, and the others take the colours of the list in its order', () => {
    expect(withOwn(['a', 'b', 'c'], { b: '#ff6b63' })).toEqual({ a: FIRST, b: '#ff6b63', c: SECOND })
  })

  it('wears its own colour where it is the only starting point, and Auto still gives a lone other none', () => {
    expect(withOwn(['a'], { a: '#ff6b63' })).toEqual({ a: '#ff6b63' })
    expect(withOwn(['a'], {})).toEqual({})
  })

  it('keeps its mark by hand, or what comes in from outside, before its own colour', () => {
    expect(withOwn(['a', 'b'], { a: '#ff6b63', b: '#2fc55e' }, { a: SIXTH })).toEqual({ b: '#2fc55e' })
    expect(withOwn(['a', 'b'], { a: '#ff6b63', b: '#2fc55e' }, {}, { a: SIXTH })).toEqual({ b: '#2fc55e' })
  })

  it('has its colour passed over by Auto where it is one of the list', () => {
    expect(withOwn(['a', 'b', 'c'], { c: FIRST })).toEqual({ a: SECOND, b: THIRD, c: FIRST })
    // A colour of its own that a mark by hand hides is worn by nobody.
    expect(withOwn(['a', 'b', 'c'], { c: FIRST }, { c: SIXTH })).toEqual({ a: FIRST, b: SECOND })
  })
})
