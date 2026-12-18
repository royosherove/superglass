import { describe, expect, it, vi } from 'vitest'
import type { FlatPart } from '../../export/flat/types'

const QUILL = 'quill'
vi.mock('../../art/shippedSets', async (original) => ({ ...(await original<typeof import('../../art/shippedSets')>()), FREEHAND_SETS: new Set(['quill']) }))

/** What the pen was asked with, call by call. */
const asked = vi.hoisted((): unknown[][] => [])
vi.mock('../../freehand/outline', async (original) => {
  const real = await original<typeof import('../../freehand/outline')>()
  return {
    ...real,
    freehandOutline: (...call: Parameters<typeof real.freehandOutline>) => {
      asked.push(call)
      return real.freehandOutline(...call)
    },
  }
})

import { FREEHAND_ROLE, partsByHand } from '../../export/flat/freehand'
import { FREEHAND_FULL } from '../../freehand/on'
import { freehandOutline } from '../../freehand/outline'
import { strokesOf } from '../../freehand/pieces'
import { bodyOutlines, outlineHeight } from '../../geometry/shapes3d'
import { strokeRibbon } from '../../geometry/strokeRibbon'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, ShapeKind } from '../../model/types'
import { LINE_LIFT, outlineByHand, outlinePasses } from './freehandLine'

/**
 * The line by hand round a plain shape on the stage, as numbers: which line it is, where it lies, and when
 * there is none.
 */

const SEVEN: readonly ShapeKind[] = ['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud']
const SIZE = { width: 160, depth: 64, height: 24 }

/** A drawing of `count` boxes under a set. */
function drawing(shapeTheme: string, count = 1): ArchDocument {
  const doc = createDocument('Lines')
  doc.settings.shapeTheme = shapeTheme
  for (let at = 0; at < count; at++) {
    const node = createNode({ id: `n-${at}`, kind: 'box', layerId: doc.layers[0].id })
    doc.nodes[node.id] = node
  }
  return doc
}

describe('the line by hand round a shape on the stage', () => {
  it.each(SEVEN)('is the ribbon over the strokes of the pen for the rings of the body: %s', (kind) => {
    const ribbon = outlineByHand('n-one', kind, SIZE, 2, 2)
    const strokes = strokesOf(freehandOutline('n-one', bodyOutlines(kind, SIZE.width, SIZE.depth), 2))
    expect(ribbon).toEqual(strokeRibbon(strokes, 2, outlineHeight(kind, SIZE) + LINE_LIFT))
    expect(ribbon!.left).toBe(0)
  })

  it.each(SEVEN)('asks the pen with what an exported drawing asks it with, so both hold one line: %s', (kind) => {
    const body: FlatPart = { role: 'body', path: [], fill: '#ffffff', stroke: '#101010', strokeWidth: 2, dash: null }
    asked.length = 0
    outlineByHand('n-one', kind, SIZE, 2, 2)
    const parts = partsByHand([body], { id: 'n-one', kind, width: SIZE.width, depth: SIZE.depth }, { passes: 2, hatch: false })
    expect(parts.map((part) => part.role)).toEqual(['body', FREEHAND_ROLE])
    expect(asked).toHaveLength(2)
    expect(asked[0]).toEqual(asked[1])
  })

  it('lies level, a hair above the top edge of its shape, and a box of two passes is 48 pieces', () => {
    const ribbon = outlineByHand('n-one', 'box', SIZE, 2, 2)!
    const heights = new Set(Array.from(ribbon.positions).filter((_, at) => at % 3 === 1))
    expect([...heights]).toEqual([Math.fround(SIZE.height + LINE_LIFT)])
    expect(ribbon.indices.length / 6).toBe(48)
    // One pass is the first half of two: nothing moves where a heavy drawing gives up the second stroke.
    const once = outlineByHand('n-one', 'box', SIZE, 2, 1)!
    expect(once.indices.length / 6).toBe(24)
    expect(Array.from(ribbon.positions.subarray(0, once.positions.length))).toEqual(Array.from(once.positions))
  })

  it('is the same line wherever the shape stands: nothing of a place is asked', () => {
    expect(outlineByHand('n-one', 'cloud', SIZE, 2, 2)).toEqual(outlineByHand('n-one', 'cloud', { ...SIZE }, 2, 2))
    expect(outlineByHand('n-one', 'cloud', SIZE, 2, 2)).not.toEqual(outlineByHand('n-two', 'cloud', SIZE, 2, 2))
  })

  it.each([
    ['a width of nought', SIZE, 0],
    ['a width under nought', SIZE, -2],
    ['a width that is no number', SIZE, Number.NaN],
    ['a size of nought', { ...SIZE, width: 0 }, 2],
    ['a size that is not finite', { ...SIZE, depth: Number.POSITIVE_INFINITY }, 2],
    ['a height that is no number', { ...SIZE, height: Number.NaN }, 2],
  ])('is no line for %s: the shape is drawn exact', (_, size, width) => {
    expect(outlineByHand('n-one', 'box', size, width, 2)).toBeNull()
  })
})

describe('how often a drawing draws the outline of a shape by hand', () => {
  it('twice under a set that draws lines by hand, for the seven plain kinds and for no other', () => {
    const doc = drawing(QUILL)
    for (const kind of SEVEN) expect(outlinePasses(doc, kind)).toBe(2)
    for (const kind of ['cylinder', 'pipe', 'person', 'actor', 'image', 'zone', 'note', 'text', 'art'] as const) expect(outlinePasses(doc, kind)).toBe(0)
  })

  it('never under any other set', () => {
    for (const kind of SEVEN) expect(outlinePasses(drawing('classic'), kind)).toBe(0)
  })

  it('once in a drawing that weighs more than the whole budget', () => {
    expect(outlinePasses(drawing(QUILL, FREEHAND_FULL / 8), 'box')).toBe(2)
    expect(outlinePasses(drawing(QUILL, FREEHAND_FULL / 8 + 1), 'box')).toBe(1)
  })
})
