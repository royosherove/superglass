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
import { dashesRound } from '../../freehand/dashes'
import { FREEHAND_FULL } from '../../freehand/on'
import { freehandOutline } from '../../freehand/outline'
import { strokesOf } from '../../freehand/pieces'
import { bodyOutlines, outlineHeight } from '../../geometry/shapes3d'
import { NO_ZONE_WALLS, ZONE_WALLS_USUAL, zoneWalled, zoneWallTop } from '../../geometry/zoneWall'
import { strokeRibbon } from '../../geometry/strokeRibbon'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, ShapeKind } from '../../model/types'
import { keepsDetails, LINE_LIFT, outlineByHand, outlinePasses, zoneDashesByHand } from './freehandLine'

/**
 * The line by hand round a plain shape on the stage, as numbers: which line it is, where it lies, and when
 * there is none.
 */

const SEVEN: readonly ShapeKind[] = ['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud']
/** The kinds beside the seven whose border the pen draws on the stage, as seen from above. */
const FOUR: readonly ShapeKind[] = ['cylinder', 'person', 'actor', 'image']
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
  it.each([...SEVEN, ...FOUR])('is the ribbon over the strokes of the pen for the rings of the body: %s', (kind) => {
    const ribbon = outlineByHand('n-one', kind, SIZE, 2, 2)
    const strokes = strokesOf(freehandOutline('n-one', bodyOutlines(kind, SIZE.width, SIZE.depth), 2))
    expect(ribbon).toEqual(strokeRibbon(strokes, 2, outlineHeight(kind, SIZE) + LINE_LIFT))
    expect(ribbon!.left).toBe(0)
  })

  it.each([...SEVEN, 'person', 'image'] as const)('asks the pen with what an exported drawing asks it with, so both hold one line: %s', (kind) => {
    const body: FlatPart = { role: 'body', path: [], fill: '#ffffff', stroke: '#101010', strokeWidth: 2, dash: null }
    asked.length = 0
    outlineByHand('n-one', kind, SIZE, 2, 2)
    const parts = partsByHand([body], { id: 'n-one', kind, width: SIZE.width, depth: SIZE.depth }, { passes: 2, every: true, hatch: false })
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

  it.each([
    ['the usual walls', ZONE_WALLS_USUAL, 16],
    ['walls twice as large', 2, 32],
    ['walls not shown', NO_ZONE_WALLS, 2],
  ])('round a zone that is handed as tall as its wall, lies on the top of the wall, and on the floor where there is none: %s', (_, walls, top) => {
    const zone = { width: 600, depth: 400, height: 2 }
    expect(zoneWallTop(zone, walls)).toBe(top)
    const ribbon = outlineByHand('z-one', 'zone', zoneWalled(zone, walls), 2, 2)!
    expect([...new Set(Array.from(ribbon.positions).filter((_, at) => at % 3 === 1))]).toEqual([Math.fround(top + LINE_LIFT)])
    // The same line at every size of walls: the pen is asked with the footprint alone.
    expect(Array.from(ribbon.indices)).toEqual(Array.from(outlineByHand('z-one', 'zone', zone, 2, 2)!.indices))
  })

  it('round a person is ONE ribbon over two rings, the head and the shoulders; round a standing figure it lies on the plate', () => {
    expect(bodyOutlines('person', 60, 60)).toHaveLength(2)
    const person = outlineByHand('n-one', 'person', { width: 60, depth: 60, height: 6 }, 2, 1)!
    expect(person).toEqual(strokeRibbon(strokesOf(freehandOutline('n-one', bodyOutlines('person', 60, 60), 1)), 2, 6 + LINE_LIFT))
    const figure = { width: 44, depth: 44, height: 70 }
    const plate = outlineHeight('actor', figure)
    expect(plate).toBeGreaterThan(0)
    expect(plate).toBeLessThan(figure.height / 4)
    expect([...new Set(Array.from(outlineByHand('n-one', 'actor', figure, 2, 2)!.positions).filter((_, at) => at % 3 === 1))]).toEqual([Math.fround(plate + LINE_LIFT)])
  })

  it('a can alone keeps the width of its line for its body under a line by hand: its bands and its lid ring are built with its border', () => {
    expect((['cylinder', ...SEVEN, 'person', 'actor', 'image', 'zone', 'pipe'] as const).filter(keepsDetails)).toEqual(['cylinder'])
  })

  it('the frame of a zone that says a dash is as wide as its exact frame, in the lengths of that frame: the kerb of a walled zone, its own line with walls not shown', () => {
    const zone = { width: 600, depth: 400, height: 2 }
    expect(zoneDashesByHand(zone, 2, ZONE_WALLS_USUAL, 'dashed')).toEqual({ wide: 6, ink: 30, gap: 18 })
    expect(zoneDashesByHand(zone, 2, ZONE_WALLS_USUAL, 'dotted')).toEqual({ wide: 6, ink: 6 * 1.3, gap: 12 })
    expect(zoneDashesByHand(zone, 2, 2, 'dashed')).toEqual({ wide: 12, ink: 60, gap: 36 })
    expect(zoneDashesByHand(zone, 3, NO_ZONE_WALLS, 'dashed')).toEqual({ wide: 3, ink: 15, gap: 9 })
  })

  it('in dashes is ONE pass of the pen cut into pieces: each dash is seen as long as asked, its ends being half the width longer', () => {
    const zone = { width: 600, depth: 400, height: 2 }
    const whole = strokesOf(freehandOutline('z-one', bodyOutlines('zone', 600, 400), 1))
    const ribbon = outlineByHand('z-one', 'zone', zone, 6, 1, { ink: 30, gap: 18 })!
    const dashes = dashesRound(whole, 30, 18, 6)
    expect(ribbon).toEqual(strokeRibbon(dashes, 6, 2 + LINE_LIFT))
    expect(dashes.length).toBeGreaterThan(30)
    const pieces = whole.reduce((sum, stroke) => sum + stroke.length / 2 - 1, 0)
    expect(ribbon.indices.length / 6).toBeLessThan(pieces + 2 * dashes.length)
  })

  it.each(['z-one', 'frame', 'trust', 'a', 'b', 'c'])('in dashes ends where it began: no dash of the zone %s lies doubled, and the gap at its start is no smaller than half a gap', (id) => {
    for (const [ink, gap] of [
      [30, 18],
      [7.8, 12],
    ] as const) {
      const whole = strokesOf(freehandOutline(id, bodyOutlines('zone', 460, 300), 1))
      expect(whole).toHaveLength(1)
      const dashes = dashesRound(whole, ink, gap)
      const [startX, startZ] = [whole[0]![0]!, whole[0]![1]!]
      const fromStart = (dash: Float64Array): number => {
        let least = Number.POSITIVE_INFINITY
        for (let at = 0; at < dash.length; at += 2) least = Math.min(least, Math.hypot(dash[at]! - startX, dash[at + 1]! - startZ))
        return least
      }
      // Every dash but the first keeps half a gap from the start of the line (a way over a bend is a little longer than it is far).
      expect(Math.min(...dashes.slice(1).map(fromStart))).toBeGreaterThanOrEqual((gap / 2) * 0.9)
      // And the dashes are those of one way round, not of a way and a step more.
      const round = 2 * (460 + 300)
      expect(dashes.length).toBeLessThanOrEqual(Math.ceil(round / (ink + gap)))
      expect(dashes.length).toBeGreaterThan((round * 0.9) / (ink + gap) - 2)
    }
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
  it('twice under a set that draws lines by hand, for the seven plain kinds, a can, a person, a standing figure, an image and a zone, and for no other', () => {
    const doc = drawing(QUILL)
    for (const kind of [...SEVEN, ...FOUR, 'zone'] as const) expect(outlinePasses(doc, kind)).toBe(2)
    for (const kind of ['pipe', 'note', 'text', 'art'] as const) expect(outlinePasses(doc, kind)).toBe(0)
  })

  it('once for a zone that says a dash, whatever the drawing weighs, and never under any other set', () => {
    expect((['dashed', 'dotted'] as const).map((dash) => outlinePasses(drawing(QUILL), 'zone', dash))).toEqual([1, 1])
    expect(outlinePasses(drawing(QUILL, FREEHAND_FULL / 8 + 1), 'zone', 'dashed')).toBe(1)
    expect(outlinePasses(drawing('classic'), 'zone', 'dashed')).toBe(0)
  })

  it('never under any other set', () => {
    for (const kind of SEVEN) expect(outlinePasses(drawing('classic'), kind)).toBe(0)
  })

  it('once in a drawing that weighs more than the whole budget', () => {
    expect(outlinePasses(drawing(QUILL, FREEHAND_FULL / 8), 'box')).toBe(2)
    expect(outlinePasses(drawing(QUILL, FREEHAND_FULL / 8 + 1), 'box')).toBe(1)
  })
})
