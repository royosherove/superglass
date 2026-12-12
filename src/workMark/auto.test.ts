import { describe, expect, it } from 'vitest'
import { autoColours, wishOf } from './auto'
import { MARK_COLOURS } from './colours'

/** Auto: the colour that each starting point of a diagram gets by itself where data starts at two or more. */

const [PINK, GREEN, SKY, BRICK, BLUE, ORANGE] = MARK_COLOURS.map(({ color }) => color)
const NO_MARKS = new Map<string, string>()
const auto = (starts: string[], marks: Record<string, string> = {}) => Object.fromEntries(autoColours(starts, new Map(Object.entries(marks))))

describe('Auto, the colour of a starting point that nobody set', () => {
  it('reads the wish of a shape from the letters of its id alone, the same every time', () => {
    expect(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'ab'].map(wishOf)).toEqual([1, 2, 3, 4, 5, 0, 1, 3])
    expect(wishOf('n_k3x9q2ab')).toBe(wishOf('n_k3x9q2ab'))
    expect(wishOf('')).toBe(0)
  })

  it('gives no colour where data starts at fewer than two shapes', () => {
    expect(auto([])).toEqual({})
    expect(auto(['a'])).toEqual({})
    expect(auto(['a'], { x: GREEN })).toEqual({})
  })

  it('gives each of two or more starting points the colour that it wishes, one of the six of the table', () => {
    expect(auto(['a', 'b', 'c', 'd', 'e', 'f'])).toEqual({ a: GREEN, b: SKY, c: BRICK, d: BLUE, e: ORANGE, f: PINK })
  })

  it('gives the later of two with one wish the first colour of the table that nobody wears', () => {
    expect(auto(['a', 'g'])).toEqual({ a: GREEN, g: PINK })
    expect(auto(['f', 'a', 'g'])).toEqual({ f: PINK, a: GREEN, g: SKY })
  })

  it('leaves a colour that a mark by hand of the diagram has, on a starting point or on any other shape', () => {
    expect(auto(['a', 'b'], { x: GREEN })).toEqual({ a: PINK, b: SKY })
    expect(auto(['a', 'b'], { x: GREEN.toUpperCase() })).toEqual({ a: PINK, b: SKY })
    // A colour by hand that is none of the table takes nothing.
    expect(auto(['a', 'b'], { x: '#123456' })).toEqual({ a: GREEN, b: SKY })
  })

  it('counts a starting point marked by hand as one and leaves it its mark', () => {
    expect(auto(['a', 'b'], { a: '#123456' })).toEqual({ b: SKY })
    expect(auto(['a', 'b'], { a: SKY })).toEqual({ b: PINK })
  })

  it('beyond six starting points gives a colour again, the one the fewest wear first', () => {
    expect(auto(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])).toMatchObject({ g: PINK, h: GREEN })
  })

  it('moves no colour when a starting point comes later in the document', () => {
    const before = auto(['a', 'g'])
    expect(auto(['a', 'g', 'b', 'h'])).toMatchObject(before)
  })

  it('moves, when a starting point goes, only the colour of a later one that had wished the same', () => {
    expect(auto(['a', 'g', 'b'])).toEqual({ a: GREEN, g: PINK, b: SKY })
    expect(auto(['g', 'b'])).toEqual({ g: GREEN, b: SKY })
    expect(auto(['a', 'b'])).toEqual({ a: GREEN, b: SKY })
  })

  it('takes the ids of a file of a stranger as they are', () => {
    expect(Object.keys(auto(['__proto__', 'constructor', 'toString']))).toEqual(['__proto__', 'constructor', 'toString'])
    expect(new Set(autoColours(['__proto__', 'constructor', 'toString'], NO_MARKS).values()).size).toBe(3)
  })

  it('walks 2,000 starting points once: 2,000 steps, and the six colours are worn evenly', () => {
    let steps = 0
    function* starts(): Generator<string> {
      for (let n = 0; n < 2000; n++) {
        steps++
        yield `n_${n}`
      }
    }
    const given = autoColours(starts(), NO_MARKS)
    expect(steps).toBe(2000)
    expect(given.size).toBe(2000)
    const worn = MARK_COLOURS.map(({ color }) => [...given.values()].filter((each) => each === color).length)
    expect(Math.max(...worn) - Math.min(...worn)).toBeLessThanOrEqual(1)
  })
})
