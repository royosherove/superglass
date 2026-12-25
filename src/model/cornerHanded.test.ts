import { describe, expect, it } from 'vitest'
import { cornerDrawn, cornerHanded, cutCorner, CUT_CORNER, radiusDrawn } from './radiusWord'
import type { SaysCorner, SaysRadius } from './radiusWord'
import { LATER_WORDS, NO_CORNER_WORDS } from './testing/cornerWords'
import type { ShapeKind } from './types'

const SIZE = { width: 200, depth: 100 }
const ANSWER: ShapeKind[] = ['box', 'roundedBox', 'zone']

/** A style that counts how often each of its two words is read. */
function counted(radius: unknown, corner: unknown): { style: SaysRadius & SaysCorner; reads: () => { radius: number; corner: number } } {
  const reads = { radius: 0, corner: 0 }
  const style = Object.defineProperties({}, {
    radius: { enumerable: true, get: () => (reads.radius++, radius) },
    corner: { enumerable: true, get: () => (reads.corner++, corner) },
  }) as SaysRadius & SaysCorner
  return { style, reads: () => ({ ...reads }) }
}

describe('the corners of a shape as its outline is built', () => {
  it.each(ANSWER)('are the radius as a number where a %s is round, and nothing where it says neither word', (kind) => {
    expect(cornerHanded(kind, SIZE, { radius: 30 })).toBe(30)
    expect(cornerHanded(kind, SIZE, { radius: 30 })).toBe(radiusDrawn(kind, SIZE, { radius: 30 }))
    expect(cornerHanded(kind, SIZE, {})).toBeUndefined()
    expect(cornerHanded(kind, SIZE, undefined)).toBeUndefined()
  })

  it.each(ANSWER)('are the pair that the one question answers where a %s says cut', (kind) => {
    expect(cornerHanded(kind, SIZE, { radius: 30, corner: CUT_CORNER })).toEqual(cornerDrawn(kind, SIZE, { radius: 30, corner: CUT_CORNER }))
    expect(cornerHanded(kind, SIZE, { radius: 70, corner: CUT_CORNER })).toEqual({ size: 50, cut: true })
    expect(cornerHanded(kind, SIZE, { corner: CUT_CORNER })).toEqual({ size: undefined, cut: true })
  })

  it('are nothing for a kind that does not answer the word, whatever its style says', () => {
    for (const kind of ['cylinder', 'note', 'image', 'ellipse', 'diamond', 'art', 'text'] satisfies ShapeKind[]) expect(cornerHanded(kind, SIZE, { radius: 30, corner: CUT_CORNER })).toBeUndefined()
  })

  it('are round for every other word, and nothing is thrown for what is no word', () => {
    for (const word of [...LATER_WORDS, ...NO_CORNER_WORDS.map(([, value]) => value)]) {
      expect(cornerHanded('box', SIZE, { radius: 30, corner: word as string })).toBe(30)
      expect(cornerHanded('zone', SIZE, { corner: word as string })).toBeUndefined()
    }
  })

  it('read each word of the style once at the most', () => {
    for (const [radius, corner] of [[30, CUT_CORNER], [30, undefined], [undefined, CUT_CORNER], ['30', 7]]) {
      const { style, reads } = counted(radius, corner)
      cornerHanded('box', SIZE, style)
      expect(reads()).toEqual({ radius: 1, corner: 1 })
    }
    const { style, reads } = counted(30, CUT_CORNER)
    cornerHanded('ellipse', SIZE, style)
    expect(reads()).toEqual({ radius: 0, corner: 0 })
  })

  it('hand on the same value at every asking: of 60 askings of one cut shape none differs from the first', () => {
    const style = { radius: 30, corner: CUT_CORNER }
    const first = cornerHanded('box', SIZE, style)
    const differing = Array.from({ length: 60 }, () => cornerHanded('box', { ...SIZE }, { ...style })).filter((value) => !Object.is(value, first))
    expect(differing).toHaveLength(0)
    expect(Object.is(cornerHanded('zone', SIZE, { corner: CUT_CORNER }), cornerHanded('roundedBox', { width: 9, depth: 9 }, { corner: CUT_CORNER }))).toBe(true)
    expect(Object.is(cornerHanded('box', SIZE, { radius: 31, corner: CUT_CORNER }), first)).toBe(false)
  })
})

describe('the cuts that are kept, one for each size', () => {
  it('cannot be changed by who is handed one', () => {
    expect(Object.isFrozen(cutCorner(12))).toBe(true)
  })

  it('keep one that is asked again and again while 2,000 other sizes pass, and let go of those asked longest ago', () => {
    const stays = cutCorner(7.5)
    const early = cutCorner(1000)
    for (let size = 1001; size <= 3000; size++) {
      cutCorner(size)
      expect(Object.is(cutCorner(7.5), stays)).toBe(true)
    }
    expect(Object.is(cutCorner(1000), early)).toBe(false)
    expect(cutCorner(1000)).toEqual(early)
  })
})
