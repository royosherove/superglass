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
import { FILL, freehandFill } from '../../freehand/fillLines'
import { FREEHAND_FULL } from '../../freehand/on'
import { freehandOutline } from '../../freehand/outline'
import { strokesOf } from '../../freehand/pieces'
import { bodyOutlines, outlineHeight } from '../../geometry/shapes3d'
import { NO_ZONE_WALLS, ZONE_WALLS_USUAL, zoneWalled, zoneWallTop } from '../../geometry/zoneWall'
import { strokeRibbon } from '../../geometry/strokeRibbon'
import type { StrokeRibbon } from '../../geometry/strokeRibbon'
import { isDark } from '../../model/colors'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, NodeItem, ShapeKind } from '../../model/types'
import { filledByHand, keepsDetails, LINE_LIFT, nameBlock, outlineByHand, outlinePasses, withFill, zoneDashesByHand } from './freehandLine'
import { faceLabelBox } from './labelLayout'
import { fitScale, fontVariant, layoutText } from './textFit'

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

describe('the fill lines of a plain shape, in the one ribbon of its line', () => {
  /** The kinds whose fill gets lines: a plain solid under a flat top. */
  const EIGHT: readonly ShapeKind[] = [...SEVEN, 'cylinder']
  const OTHERS: readonly ShapeKind[] = ['person', 'actor', 'image', 'zone', 'pipe', 'note', 'text']
  const USUAL = { width: 160, depth: 80, height: 24 }
  /** The pieces of the outline of a box at two passes: four sides, twice, six pieces each. */
  const OUTLINE = 48
  const STROKES = 17

  const piecesOf = (ribbon: StrokeRibbon): number => ribbon.indices.length / 6
  /** The four corners of a piece of a ribbon, as seen from above. */
  const cornersOf = (ribbon: StrokeRibbon, piece: number): { x: number; y: number; z: number }[] => [0, 1, 2, 3].map((corner) => ({ x: ribbon.positions[(piece * 4 + corner) * 3], y: ribbon.positions[(piece * 4 + corner) * 3 + 1], z: ribbon.positions[(piece * 4 + corner) * 3 + 2] }))
  /** How wide a piece is where it begins. */
  const wideAt = (ribbon: StrokeRibbon, piece: number): number => {
    const [left, right] = cornersOf(ribbon, piece)
    return Math.sqrt((left.x - right.x) ** 2 + (left.z - right.z) ** 2)
  }
  const outline = (): StrokeRibbon => outlineByHand('n-one', 'box', USUAL, 2, 2)!

  /** A drawing under a set with one shape of a kind, as the file says it. */
  function oneShape(shapeTheme: string, kind: ShapeKind, change: (node: NodeItem) => void = () => {}): { doc: ArchDocument; node: NodeItem } {
    const doc = drawing(shapeTheme, 0)
    const node = createNode({ id: 'n-one', kind, layerId: doc.layers[0].id, label: 'Orders' })
    change(node)
    doc.nodes[node.id] = node
    return { doc, node }
  }
  const filled = (shapeTheme: string, kind: ShapeKind, change?: (node: NodeItem) => void): boolean => {
    const { doc, node } = oneShape(shapeTheme, kind, change)
    return filledByHand(doc, node)
  }

  it('a box of the usual size wears ONE ribbon: the 48 pieces of its outline at two passes, to the number, and then six pieces for each stroke of its fill', () => {
    const strokes = strokesOf(freehandFill('n-one', bodyOutlines('box', USUAL.width, USUAL.depth), 2))
    const whole = withFill(outline(), 'n-one', 'box', USUAL, 2)
    expect([piecesOf(outline()), strokes.length]).toEqual([OUTLINE, STROKES])
    expect(piecesOf(whole)).toBe(OUTLINE + STROKES * 6)
    expect([...whole.positions.subarray(0, OUTLINE * 12)]).toEqual([...outline().positions])
    expect([...whole.indices.subarray(0, OUTLINE * 6)]).toEqual([...outline().indices])
    expect(whole.left).toBe(0)
  })

  it('the pieces of the fill are half as wide as the line and lie at the height of the line', () => {
    const whole = withFill(outline(), 'n-one', 'box', USUAL, 2)
    const height = outlineHeight('box', USUAL) + LINE_LIFT
    expect(wideAt(whole, 0)).toBeCloseTo(2, 4)
    for (let stroke = 0; stroke < STROKES; stroke++) expect(wideAt(whole, OUTLINE + stroke * 6)).toBeCloseTo(2 * FILL.widthShare, 4)
    const heights = new Set(Array.from({ length: piecesOf(whole) }, (_, piece) => cornersOf(whole, piece).map((corner) => corner.y)).flat())
    expect([...heights]).toEqual([Math.fround(height)])
  })

  it.each(EIGHT)('one stroke of one pass for every piece that the ground gives, whatever the passes of the line: %s', (kind) => {
    const strokes = strokesOf(freehandFill('n-one', bodyOutlines(kind, USUAL.width, USUAL.depth), 2))
    expect(strokes.length).toBeGreaterThan(8)
    for (const passes of [1, 2] as const) {
      const line = outlineByHand('n-one', kind, USUAL, 2, passes)!
      expect(piecesOf(withFill(line, 'n-one', kind, USUAL, 2)) - piecesOf(line)).toBe(strokes.length * 6)
    }
  })

  it('where the ground gives nothing the ribbon is the ribbon of the line, the very same', () => {
    const line = outline()
    expect(withFill(line, 'n-one', 'box', USUAL, 2, { x: 0, z: 0, width: 4_000, depth: 4_000 })).toBe(line)
    expect(withFill(line, 'n-one', 'box', { ...USUAL, width: Number.NaN }, 2)).toBe(line)
    expect(withFill(line, 'n-one', 'box', USUAL, Number.POSITIVE_INFINITY)).toBe(line)
  })

  it('the lines are the same wherever the shape stands and however it is turned: they are made in its own frame', () => {
    const here = oneShape(QUILL, 'box').node
    const there = { ...here, position: { x: 4_321, z: -987 }, lift: 30 }
    expect(nameBlock(there)).toEqual(nameBlock(here))
    expect(withFill(outline(), here.id, 'box', here.size, 2, nameBlock(there))).toEqual(withFill(outline(), here.id, 'box', here.size, 2, nameBlock(here)))
  })

  it.each(EIGHT)('under a set that draws by hand the fill of a %s gets lines', (kind) => {
    expect(filled(QUILL, kind)).toBe(true)
    expect(filled('classic', kind)).toBe(false)
  })

  it.each(OTHERS)('the fill of a %s gets none', (kind) => {
    expect(filled(QUILL, kind, (node) => void (node.style.strokeWidth = 2))).toBe(false)
  })

  it('a picture shape gets none', () => {
    const doc = drawing(QUILL, 0)
    const node = createNode({ id: 'n-art', art: 'tiles/planning', layerId: doc.layers[0].id })
    doc.nodes[node.id] = node
    expect([node.kind, filledByHand(doc, node)]).toEqual(['art', false])
  })

  it('none for a line of no width, and none where the colour of the line stands under 1.3 to 1 against the fill', () => {
    expect(filled(QUILL, 'box', (node) => void (node.style.strokeWidth = 0))).toBe(false)
    expect(filled(QUILL, 'box', (node) => void (node.style.stroke = node.style.fill))).toBe(false)
    expect(filled(QUILL, 'box', (node) => void (node.style.stroke = isDark(node.style.fill) ? '#ffffff' : '#000000'))).toBe(true)
    // A line with no colour of its own on a fill that the ink of the canvas is not told from keeps the shade of the fill: that one reads.
    expect(filled(QUILL, 'box', (node) => void (node.style.fill = '#f5f7fb'))).toBe(true)
  })

  it('none in a drawing that is too heavy with its fill lines: the line of every shape stays by hand, twice', () => {
    const count = Math.floor(FREEHAND_FULL / (8 + STROKES)) + 1
    const doc = drawing(QUILL, count)
    for (const node of Object.values(doc.nodes)) node.size = { ...USUAL }
    const node = doc.nodes['n-0']
    expect([filledByHand(doc, node), outlinePasses(doc, 'box')]).toEqual([false, 2])
    delete doc.nodes[`n-${count - 1}`]
    expect(filledByHand({ ...doc, nodes: { ...doc.nodes } }, node)).toBe(true)
  })

  describe('the block of the name', () => {
    const named = (kind: ShapeKind, label: string, change: (node: NodeItem) => void = () => {}): NodeItem => oneShape(QUILL, kind, (node) => {
      node.label = label
      node.size = { ...USUAL }
      change(node)
    }).node
    /** The room that the stage lays that name in on the face of an unturned shape, by the functions that the stage asks. */
    function laid(node: NodeItem): { width: number; depth: number; size: number } {
      const variant = fontVariant(node.style.bold, node.style.italic)
      const { maxWidth, maxHeight } = faceLabelBox(node.kind, node.size, node.style.fontSize)
      const scale = fitScale(node.label, node.style.fontSize, maxWidth, maxHeight, variant, node.style.font)
      const block = layoutText(node.label, node.style.fontSize * scale, maxWidth, variant, node.style.font)
      return { width: block.width, depth: block.height, size: node.style.fontSize * scale }
    }

    it.each(EIGHT)('is the room that the stage lays the name in on the face, with a margin of 0.35 of the size it is drawn at all round: %s', (kind) => {
      const node = named(kind, 'Orders of the day')
      const room = laid(node)
      const block = nameBlock(node)!
      expect([block.x, block.z]).toEqual([0, 0])
      expect(block.width).toBeCloseTo(room.width + 2 * FILL.blockMargin * room.size, 9)
      expect(block.depth).toBeCloseTo(room.depth + 2 * FILL.blockMargin * room.size, 9)
    })

    it('grows with a name of three lines, and is the same block whether the name lies or stands and while it is typed: it reads the file alone', () => {
      const [one, three] = [named('box', 'Orders'), named('box', 'Orders\nof the\nday')]
      expect(nameBlock(three)!.depth).toBeGreaterThan(nameBlock(one)!.depth * 2)
      expect(nameBlock(one)).toBe(nameBlock(one))
    })

    it('a shape turned a quarter has the block turned with it, and at any other turn the box of the level name in its own frame', () => {
      const level = nameBlock(named('box', 'Orders of the day', (node) => void (node.size = { width: 120, depth: 120, height: 24 })))!
      const quarter = nameBlock(named('box', 'Orders of the day', (node) => void Object.assign(node, { size: { width: 120, depth: 120, height: 24 }, rotation: 90 })))!
      const eighth = nameBlock(named('box', 'Orders of the day', (node) => void Object.assign(node, { size: { width: 120, depth: 120, height: 24 }, rotation: 45 })))!
      expect(quarter.width).toBeCloseTo(level.depth, 9)
      expect(quarter.depth).toBeCloseTo(level.width, 9)
      expect(eighth.width).toBeCloseTo((level.width + level.depth) * Math.SQRT1_2, 9)
      expect(eighth.depth).toBeCloseTo(eighth.width, 9)
    })

    it('no block for an empty name, for a name of blanks, for a name under its shape and for a title in a corner', () => {
      expect([named('box', ''), named('box', '   '), named('person', 'Reviewer'), named('zone', 'Sandbox')].map(nameBlock)).toEqual([undefined, undefined, undefined, undefined])
    })

    it.each(EIGHT)('no fill line runs through the name of a %s: no corner of a piece of the fill lies in the room of the name', (kind) => {
      const node = named(kind, 'Orders of the day')
      const room = laid(node)
      const line = outlineByHand(node.id, kind, USUAL, 2, 2)!
      const [bare, whole] = [withFill(line, node.id, kind, USUAL, 2), withFill(line, node.id, kind, USUAL, 2, nameBlock(node))]
      const inRoom = (ribbon: StrokeRibbon): number => {
        let inside = 0
        for (let piece = piecesOf(line); piece < piecesOf(ribbon); piece++) for (const corner of cornersOf(ribbon, piece)) if (Math.abs(corner.x) < room.width / 2 && Math.abs(corner.z) < room.depth / 2) inside++
        return inside
      }
      expect(inRoom(bare)).toBeGreaterThan(0)
      expect(inRoom(whole)).toBe(0)
      expect(piecesOf(whole)).toBeGreaterThan(piecesOf(line))
    })

    it('a shape 100,000 wide with a name of 10,000 letters has no more strokes than the ground allows a shape', () => {
      const node = named('box', 'word '.repeat(2_000), (wide) => void (wide.size = { width: 100_000, depth: 100_000, height: 24 }))
      const line = outlineByHand(node.id, 'box', node.size, 2, 2)!
      const strokes = (piecesOf(withFill(line, node.id, 'box', node.size, 2, nameBlock(node))) - piecesOf(line)) / 6
      expect(strokes).toBeGreaterThan(0)
      expect(strokes).toBeLessThanOrEqual(FILL.pieces)
    })
  })
})
