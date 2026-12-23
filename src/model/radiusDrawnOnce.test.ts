import { describe, expect, it } from 'vitest'
import { radiusDrawn } from './radiusWord'
import type { SaysRadius } from './radiusWord'
import type { ShapeKind } from './types'

const SIZE = { width: 200, depth: 100 }

/** A style that counts how often its radius is read. */
function counted(value: unknown): { style: SaysRadius; reads: () => number } {
  let reads = 0
  const style = Object.defineProperty({}, 'radius', { enumerable: true, get: () => (reads++, value) }) as SaysRadius
  return { style, reads: () => reads }
}

/** What the text of a file, of a copy or of an operation can hold as the radius of a style: every value that JSON writes. */
const WRITTEN: Array<[what: string, value: unknown, drawn: number | undefined]> = [
  ['a radius', 12, 12],
  ['a radius past half the short side', 70, 50],
  ['the most that a number says', Number.MAX_VALUE, 50],
  ['the least that a number says', Number.MIN_VALUE, Number.MIN_VALUE],
  ['nought', 0, undefined],
  ['nought below', -0, undefined],
  ['a number under nought', -12, undefined],
  ['a text', '12', undefined],
  ['an empty text', '', undefined],
  ['yes', true, undefined],
  ['nothing', null, undefined],
  ['a list', [12], undefined],
  ['a record', { radius: 12 }, undefined],
  ['a record with a word of every record', JSON.parse('{"__proto__": 12, "valueOf": 12, "toString": 12}'), undefined],
]

describe('the radius that the stage asks of a shape', () => {
  it.each(WRITTEN)('reads the style once and throws nothing where it holds %s', (_what, value, drawn) => {
    const { style, reads } = counted(value)
    expect(radiusDrawn('box', SIZE, style)).toBe(drawn)
    expect(reads()).toBe(1)
  })

  it.each(WRITTEN)('answers the same for a frozen style that holds %s', (_what, value, drawn) => {
    expect(radiusDrawn('roundedBox', SIZE, Object.freeze({ radius: value }) as SaysRadius)).toBe(drawn)
  })

  it('reads no style where the kind has no such corner', () => {
    for (const kind of ['ellipse', 'zone', 'note', 'image', 'art', 'text'] satisfies ShapeKind[]) {
      const { style, reads } = counted(12)
      expect(radiusDrawn(kind, SIZE, style)).toBeUndefined()
      expect(reads()).toBe(0)
    }
  })

  it.each([
    ['no size', undefined],
    ['a size of texts', { width: '200', depth: '100' }],
    ['a size of nought', { width: 0, depth: 100 }],
    ['a size past every number', { width: Infinity, depth: NaN }],
    ['an empty size', {}],
  ])('answers nothing and throws nothing for %s', (_what, size) => {
    expect(radiusDrawn('box', size as { width: number; depth: number } | undefined, { radius: 12 })).toBeUndefined()
  })

  it('answers nothing for a shape with no style', () => {
    expect(radiusDrawn('box', SIZE, undefined)).toBeUndefined()
  })
})
