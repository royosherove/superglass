import { describe, expect, it } from 'vitest'
import { answersRadius, cornerDrawn, CUT_CORNER, radiusDrawn, withCorner, withoutCorner } from './radiusWord'
import type { SaysCorner, SaysRadius } from './radiusWord'
import { SHAPE_KINDS } from './shapeFilter'
import { LATER_WORDS, NO_CORNER_WORDS } from './testing/cornerWords'
import type { ShapeKind } from './types'

const WIDE = { width: 200, depth: 100 }

type Style = SaysRadius & SaysCorner & { fill?: string }

/** A style as memory may hold it, whatever its word for the corners is. */
const saying = (corner: unknown, radius?: number): Style => ({ ...(radius === undefined ? {} : { radius }), ...(corner === undefined ? {} : { corner }) }) as Style

/** A style that counts how often its radius and its word for the corners are read. */
function counted(radius: unknown, corner: unknown): { style: Style; reads: { radius: number; corner: number } } {
  const reads = { radius: 0, corner: 0 }
  const style = Object.defineProperties(
    {},
    {
      radius: { enumerable: true, get: () => (reads.radius++, radius) },
      corner: { enumerable: true, get: () => (reads.corner++, corner) },
    },
  ) as Style
  return { style, reads }
}

const ANSWERING = SHAPE_KINDS.filter(answersRadius)
const WORDS = [CUT_CORNER, 'notch-2', undefined]
const RADII = [12, 70, undefined]

describe('the corners that a shape draws', () => {
  it('the one word that this build knows is cut', () => {
    expect(CUT_CORNER).toBe('cut')
    expect([...ANSWERING].sort()).toEqual(['box', 'roundedBox', 'zone'] satisfies ShapeKind[])
  })

  it('are cut exactly where the kind answers and the word is cut, and how much is what the radius alone answers', () => {
    let asked = 0
    for (const kind of SHAPE_KINDS) {
      for (const corner of WORDS) {
        for (const radius of RADII) {
          const alone = radiusDrawn(kind, WIDE, saying(undefined, radius))
          const cut = answersRadius(kind) && corner === CUT_CORNER
          expect(cornerDrawn(kind, WIDE, saying(corner, radius)), `${kind} ${corner} ${radius}`).toEqual(alone === undefined && !cut ? undefined : { size: alone, cut })
          asked++
        }
      }
    }
    expect(asked).toBe(SHAPE_KINDS.length * 9)
  })

  it('with the word laid the radius of every kind is what it is without it', () => {
    let kinds = 0
    for (const kind of SHAPE_KINDS) {
      for (const radius of RADII) expect(radiusDrawn(kind, WIDE, saying(CUT_CORNER, radius)), kind).toBe(radiusDrawn(kind, WIDE, saying(undefined, radius)))
      kinds++
    }
    expect(kinds).toBe(SHAPE_KINDS.length)
    expect(kinds).toBeGreaterThan(ANSWERING.length)
  })

  it.each(ANSWERING)('a %s that is cut and says no radius, or has no size, is cut with no size', (kind) => {
    expect(cornerDrawn(kind, WIDE, saying(CUT_CORNER))).toEqual({ size: undefined, cut: true })
    expect(cornerDrawn(kind, undefined, saying(CUT_CORNER, 12))).toEqual({ size: undefined, cut: true })
    expect(cornerDrawn(kind, { width: 0, depth: 100 }, saying(CUT_CORNER, 12))).toEqual({ size: undefined, cut: true })
  })

  it.each(ANSWERING)('a %s with no style, or with neither word, answers nothing', (kind) => {
    expect(cornerDrawn(kind, WIDE, undefined)).toBeUndefined()
    expect(cornerDrawn(kind, WIDE, {})).toBeUndefined()
  })

  it.each(LATER_WORDS)('the word %s is round', (word) => {
    expect(cornerDrawn('box', WIDE, saying(word, 12))).toEqual({ size: 12, cut: false })
    expect(cornerDrawn('box', WIDE, saying(word))).toBeUndefined()
  })

  it.each(NO_CORNER_WORDS)('%s as the word of a box throws nothing and is round', (_what, value) => {
    expect(cornerDrawn('box', WIDE, saying(value, 12))).toEqual({ size: 12, cut: false })
    expect(cornerDrawn('box', WIDE, saying(value))).toBeUndefined()
  })

  it('reads the radius once and the word once where the kind answers, and no style where it does not', () => {
    for (const kind of SHAPE_KINDS) {
      const { style, reads } = counted(12, CUT_CORNER)
      cornerDrawn(kind, WIDE, style)
      expect(reads, kind).toEqual(answersRadius(kind) ? { radius: 1, corner: 1 } : { radius: 0, corner: 0 })
    }
  })
})

describe('the hands that lay the word for the corners and take it off', () => {
  const plain: Style = { fill: '#335577', radius: 12 }

  it('laid and taken off again the style is what it was, to the byte', () => {
    const cut = withCorner(plain, CUT_CORNER)
    expect(JSON.stringify(cut)).toBe('{"fill":"#335577","radius":12,"corner":"cut"}')
    expect(JSON.stringify(withoutCorner(cut))).toBe(JSON.stringify(plain))
    expect(JSON.stringify(withCorner(cut, undefined))).toBe(JSON.stringify(plain))
  })

  it('a style that says it already comes back itself', () => {
    const cut = withCorner(plain, CUT_CORNER)
    expect(withCorner(cut, CUT_CORNER)).toBe(cut)
    expect(withoutCorner(plain)).toBe(plain)
    expect(withCorner(plain, undefined)).toBe(plain)
  })

  it('laid anew the word keeps its place', () => {
    expect(Object.keys(withCorner({ corner: 'notch-2', radius: 12, fill: '#335577' } as Style, CUT_CORNER))).toEqual(['corner', 'radius', 'fill'])
  })

  it.each([...LATER_WORDS.map((word): [string, unknown] => [`the word ${word}`, word]), ...NO_CORNER_WORDS, ['nothing', null] as [string, unknown]])('%s lays no word and takes off a word that stood', (_what, value) => {
    expect(withCorner(plain, value as string)).toBe(plain)
    expect(withCorner({ ...plain, corner: CUT_CORNER }, value as string)).toEqual(plain)
    expect('corner' in withCorner({ ...plain, corner: CUT_CORNER }, value as string)).toBe(false)
  })
})
