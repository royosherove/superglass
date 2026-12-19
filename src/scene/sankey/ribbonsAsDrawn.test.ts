import { describe, expect, it } from 'vitest'
import { chain, settledInto } from '../../geometry/testing/sankeys'
import { budget } from '../../model/testing/sankeys'
import type { ArchDocument } from '../../model/types'
import { bandArrays, gapsDrawn } from './bandArrays'

/** One number for every element of an array of the mesh, in its order: two arrays have it alike only where they are alike to the element. */
function sumOf(numbers: Float32Array | Uint32Array): string {
  const bits = new Uint32Array(numbers.buffer, numbers.byteOffset, numbers.length)
  let sum = 0x811c9dc5
  for (const one of bits) sum = Math.imul(sum ^ one, 0x01000193) >>> 0
  return `${numbers.length}:${sum.toString(16)}`
}

/** The three arrays of each gap of the Sankey of a drawing, as their sums. */
function drawn(doc: ArchDocument): string[] {
  return gapsDrawn(doc, 'sk1').map((gap) => {
    const { arrays } = bandArrays(gap.bands, undefined, gap.at)
    return [sumOf(arrays.points), sumOf(arrays.colours), sumOf(arrays.corners)].join(' ')
  })
}

describe('a Sankey in Ribbons', () => {
  it('is drawn to the element as before a second style was built: flat, and on a staircase of four columns', () => {
    expect(drawn(settledInto(budget()))).toEqual(HELD.flat)
    expect(drawn(settledInto(chain(4, 40)))).toEqual(HELD.stepped)
  })
})

/** The sums as the mesh stood while Ribbons was the one style that was drawn. */
const HELD: { flat: string[]; stepped: string[] } = { flat: ['2352:ec28bab9 3136:db25525 2304:8a015005'], stepped: Array.from({ length: 3 }, () => '294:3446be9b 392:a7d06d89 288:58d8f265') }
