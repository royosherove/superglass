import { describe, expect, it } from 'vitest'
import { answersRadius, RADIUS_BOUNDS, radiusDrawn, readRadiusWord, withRadius, withoutRadius } from './radiusWord'
import type { SaysRadius } from './radiusWord'
import { SHAPE_KINDS } from './shapeFilter'
import type { ShapeKind } from './types'
import { EXTENT } from './validate'

const WIDE = { width: 200, depth: 100 }

/** A style as memory may hold it, whatever its word is. */
const saying = (radius: unknown) => ({ radius }) as SaysRadius

/** What is no radius in memory, each by its name. */
const NO_WORD: [what: string, value: unknown][] = [
  ['a text of digits', '12'],
  ['a truth value', true],
  ['an object', { corner: 12 }],
  ['a list', [12]],
  ['what is not a number', Number.NaN],
  ['a number past every number', Number.POSITIVE_INFINITY],
  ['a number under 0', -4],
  ['0', 0],
  ['minus nought', -0],
  ['nothing', undefined],
  ['an empty value', null],
]

describe('the bounds of the radius of a shape', () => {
  it('reach from 0 to half of the widest side that a shape may have', () => {
    expect(RADIUS_BOUNDS).toEqual({ least: 0, most: EXTENT / 2 })
  })
})

describe('the radius that a shape draws', () => {
  it('is the word of a box, and never more than half of its shorter side', () => {
    expect(radiusDrawn('box', WIDE, { radius: 12 })).toBe(12)
    expect(radiusDrawn('box', WIDE, { radius: 80 })).toBe(50)
    expect(radiusDrawn('box', { width: 100, depth: 200 }, { radius: 80 })).toBe(50)
  })

  it('follows the size that is handed in, and the word stays what it was', () => {
    const style = { radius: 12 }
    expect(radiusDrawn('box', { width: 20, depth: 20 }, style)).toBe(10)
    expect(style).toEqual({ radius: 12 })
    expect(radiusDrawn('box', WIDE, style)).toBe(12)
  })

  it('is the word of a rounded box, and nothing where a rounded box says none', () => {
    expect(radiusDrawn('roundedBox', WIDE, { radius: 7 })).toBe(7)
    expect(radiusDrawn('roundedBox', WIDE, {})).toBeUndefined()
    expect(radiusDrawn('box', WIDE, {})).toBeUndefined()
    expect(radiusDrawn('box', WIDE, undefined)).toBeUndefined()
  })

  it('is the word of a zone, never more than half of its shorter side, and follows the size that is shown', () => {
    const yard = { width: 600, depth: 400 }
    expect(radiusDrawn('zone', yard, { radius: 60 })).toBe(60)
    expect(radiusDrawn('zone', yard, { radius: 250 })).toBe(200)
    expect(radiusDrawn('zone', { width: 300, depth: 100 }, { radius: 250 })).toBe(50)
    expect(radiusDrawn('zone', yard, {})).toBeUndefined()
  })

  it.each<ShapeKind>(['note', 'ellipse', 'image', 'text', 'art', 'diamond', 'cylinder'])('is nothing on the kind %s, which keeps the word', (kind) => {
    expect(radiusDrawn(kind, WIDE, { radius: 12 })).toBeUndefined()
  })

  it('is never more than the most that a style may say', () => {
    expect(radiusDrawn('box', { width: 1e9, depth: 1e9 }, { radius: 1e8 })).toBe(RADIUS_BOUNDS.most)
  })

  it.each(NO_WORD)('is nothing where the style holds %s, and nothing is thrown', (_what, value) => {
    expect(radiusDrawn('box', WIDE, saying(value))).toBeUndefined()
    expect(radiusDrawn('roundedBox', WIDE, saying(value))).toBeUndefined()
  })

  it.each(NO_WORD)('is nothing where a side of the size is %s', (_what, value) => {
    expect(radiusDrawn('box', { width: value, depth: 100 } as never, { radius: 12 })).toBeUndefined()
    expect(radiusDrawn('box', { width: 200, depth: value } as never, { radius: 12 })).toBeUndefined()
  })

  it('is nothing where no size is handed in', () => {
    expect(radiusDrawn('box', undefined, { radius: 12 })).toBeUndefined()
    expect(radiusDrawn('box', null as never, { radius: 12 })).toBeUndefined()
  })

  it('is a finite number over 0 or nothing, whatever a box is handed', () => {
    const values = [...NO_WORD.map(([, value]) => value), Number.MIN_VALUE, 0.5, 12, 1e308]
    for (const radius of values) {
      for (const side of values) {
        const answer = radiusDrawn('box', { width: side, depth: 40 } as never, saying(radius))
        expect(answer === undefined || (Number.isFinite(answer) && answer > 0), `${String(radius)} on ${String(side)}`).toBe(true)
      }
    }
  })
})

describe('the radius of a style that came from outside', () => {
  it.each([12, 0.5, RADIUS_BOUNDS.most])('%s is read as it is written', (radius) => {
    expect(readRadiusWord({ radius })).toEqual({ radius })
  })

  it('a number over the most is limited to the most', () => {
    expect(readRadiusWord({ radius: 60_000 })).toEqual({ radius: RADIUS_BOUNDS.most })
  })

  it.each(NO_WORD)('%s lays no word', (_what, value) => {
    expect(readRadiusWord({ radius: value })).toEqual({})
  })

  it('a style that says none lays no word', () => {
    expect(readRadiusWord({})).toEqual({})
  })
})

describe('the hands that lay the radius and take it off', () => {
  const style: SaysRadius & { fill: string; bold: boolean; sheen: number } = { fill: '#335577', bold: false, sheen: 3 }

  it('laid and taken off again, the style is what it was, to the byte', () => {
    const laid = withRadius(style, 12)
    expect(JSON.stringify(laid)).toBe('{"fill":"#335577","bold":false,"sheen":3,"radius":12}')
    expect(JSON.stringify(withoutRadius(laid))).toBe(JSON.stringify(style))
    expect(style).toEqual({ fill: '#335577', bold: false, sheen: 3 })
  })

  it('laid anew, the word keeps its place among the words of the style', () => {
    expect(JSON.stringify(withRadius({ radius: 4, fill: '#335577' }, 9))).toBe('{"radius":9,"fill":"#335577"}')
  })

  it('a number over the most lays the most', () => {
    expect(withRadius(style, 50_001)).toEqual({ ...style, radius: RADIUS_BOUNDS.most })
  })

  it.each(NO_WORD)('laying %s takes the word off', (_what, value) => {
    expect(withRadius({ ...style, radius: 12 }, value as never)).toEqual(style)
  })

  it('a style that says the word already, and one that has none to take off, come back themselves', () => {
    const round = { ...style, radius: 12 }
    expect(withRadius(round, 12)).toBe(round)
    expect(withoutRadius(style)).toBe(style)
    expect(withRadius(style, 0)).toBe(style)
  })
})

describe('which kinds answer the radius of a style', () => {
  it('a box, a rounded box and a zone answer, and no other kind of the list of kinds', () => {
    expect(SHAPE_KINDS.filter(answersRadius).sort()).toEqual(['box', 'roundedBox', 'zone'])
  })

  it.each(SHAPE_KINDS)('the kind %s draws a radius exactly where it answers', (kind) => {
    expect(radiusDrawn(kind, WIDE, { radius: 12 }) !== undefined).toBe(answersRadius(kind))
  })
})
