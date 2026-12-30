import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { applyOps } from '../api/ops'
import { markWritten } from '../model/formatMarks'
import { frontPicture } from './front'
import { readParts } from './parts'
import type { ShapeParts } from './parts'
import { solidOf } from './solid'

/** Where an outline stands, about what it turns, and which of two that lie one over the other is seen: what the pages and the refusals say of it. */

const SQUARE = 'M 0 0 L 24 0 L 24 24 L 0 24 Z'
const FAR_SQUARE = 'M 500 300 L 524 300 L 524 324 L 500 324 Z'

function figure(...parts: unknown[]): ShapeParts {
  const read = readParts({ [markWritten('parts')]: 'shape/1', parts })
  if (!read.ok) throw new Error(read.problems.join(' '))
  return read.parts
}

function solid(...parts: unknown[]) {
  const built = solidOf(figure(...parts))
  if (!built.ok) throw new Error(built.problem)
  return built.solid
}

const outline = (path: string, more: object = {}) => ({ is: 'outline', at: [0, 0, 0], path, height: 4, ...more })

describe('an outline', () => {
  it('needs no centring of its own: drawn anywhere on its page it makes the same figure', () => {
    expect(Array.from(solid(outline(FAR_SQUARE)).positions)).toEqual(Array.from(solid(outline(SQUARE)).positions))
  })

  it('stands with the 0 0 of its path on "at" and rises by "height" from there', () => {
    // A box of 2 about the same point: an outline about its middle would make the figure 24 wide and 5 tall.
    const both = solid(outline(SQUARE), { is: 'box', at: [0, 0, 0], size: [2, 2, 2] })
    expect([both.width, both.height, both.depth]).toEqual([25, 5, 25])
  })

  it('turns about the 0 0 of its path', () => {
    const both = solid(outline(SQUARE, { turn: [0, 180, 0] }), { is: 'box', at: [12, 1, 12], size: [2, 2, 2] })
    // Turned about its middle it would stay under the box, 24 wide.
    expect(both.width).toBeCloseTo(37, 3)
  })

  it('hides what faces the reader at the same height after it, and lies behind what is higher', () => {
    const upright = { turn: [90, 0, 0] }
    const DISC = 'M 6 12 A 6 6 0 1 0 18 12 A 6 6 0 1 0 6 12 Z'
    const blue = (height: number): number => {
      const { data } = frontPicture(solid(outline(SQUARE, { ...upright, colour: '#e2572b' }), outline(DISC, { ...upright, height, colour: '#2b57e2' })), '#ffffff')
      let seen = 0
      for (let at = 0; at < data.length; at += 4) if (data[at + 3] > 0 && data[at + 2] > data[at]) seen += 1
      return seen
    }
    expect(blue(4)).toBe(0)
    expect(blue(4.6)).toBeGreaterThan(1000)
  })

  it('is see-through with its whole figure, by the style beside the parts', () => {
    const { doc } = applyOps(createDocument('Bakery'), [{ op: 'addShape', label: 'Sign', style: { opacity: 0.4 }, parts: figure(outline(SQUARE)) }])
    expect(Object.values(doc.nodes)[0]).toMatchObject({ style: { opacity: 0.4 }, parts: { parts: [{ is: 'outline' }] } })
  })
})
