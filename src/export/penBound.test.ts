import { describe, expect, it } from 'vitest'
import { FILL } from '../freehand/fillLines'
import { CUBIC, FREEHAND } from '../freehand/line'
import { FREEHAND_FULL, FREEHAND_MOST, freehandLoad, freehandSet } from '../freehand/on'
import { MOST_PIECES } from '../freehand/run'
import { exactRoutes } from '../geometry/routing'
import type { ArchDocument, ShapeKind } from '../model/types'
import { EXTENT } from '../model/validate'
import { loadSample, SAMPLES } from '../samples'
import { linePasses } from '../scene/edges/byHand'
import { cubicsPath } from './flat/freehand'
import { toSvgPath } from './flat/path'
import { renderSvg } from './svg'
import { connectorPoints, drawingOf, EXACT_SET, farConnectors, fillParts, fillsGetLines, isExactSvg, lettersOf, manyShapes, mostWithFillLines, outlinePoints, shapesAtOnePlace, underSet } from './testing/penFiles'
import type { NameOnShape } from './testing/penFiles'

/*
 * What the pen adds to the drawings of these rows, each written and read back as a file: connectors far apart
 * and near, longer than their way, over waypoints and with an arrowhead at both ends, zones in dots, shapes of
 * every kind, at the loads where a pass ends and just under them, and plain shapes with the lines of their fill,
 * as many as the plan fills. A row holds what it measures: that the SVG by hand has, without its fill parts, no
 * more letters than twelve times the exact SVG of the same drawing and four million; that each fill part has no
 * more letters than its pieces and its element can have (`MOST_FILL_PART`), so that the whole SVG has no more
 * than both together; that the lines by hand have no more than three million points on the stage; or that over
 * a bound of src/freehand/on.ts the lines are the exact ones. A drawing of bare filled shapes at the budget has
 * more letters than twelve times its exact SVG and four million: its rows say so.
 */

/**
 * The most letters of an SVG by hand without its fill parts, by the letters of the exact SVG of the same drawing.
 * With them a drawing of bare filled shapes at the budget has more: `mostWithFillParts` holds the whole SVG.
 */
const mostLetters = (exact: number): number => 12 * exact + 4_000_000

/**
 * A number as long as the writer lays one in a fill line: a sign, as many digits as the largest size that a
 * file may say, a point and two decimals. A point of a fill line lies inside the outline of its shape, in the
 * frame of the shape, but for the push and the bow of the pen, so it has no more digits than that size.
 */
const LONGEST_NUMBER = -(10 ** String(EXTENT).length - 0.01)

/**
 * The most letters of one piece of a fill line: the writer lays a move and a curve for it, which is eight
 * numbers and the letters between them, and a blank before the next piece.
 */
const PIECE_LETTERS = toSvgPath(cubicsPath(new Float64Array(CUBIC).fill(LONGEST_NUMBER))).length + 1

/**
 * The most letters of the element round the path of a fill part, a line with no fill and round ends, where
 * every value is as long as it can be: a colour of # and eight digits, a width of five letters (half the widest
 * line of a file, to two decimals), the strength of the line and of a see-through shape said, to two decimals.
 * Before it stand the blanks of five groups (the drawing, its layer, the shape, the group that turns the shape
 * and the group that fades it); after it the end of its line.
 */
const ELEMENT_LETTERS = '          <path d="" fill="none" stroke="#00000000" stroke-width="00.00" stroke-opacity="0.00" stroke-linejoin="round" stroke-linecap="round" opacity="0.00"/>\n'.length

/** The most letters of one fill part: as many pieces as the fill of a shape may have, each as long as a piece can be, and its element. */
const MOST_FILL_PART = FILL.pieces * PIECE_LETTERS + ELEMENT_LETTERS

/** The most letters of an SVG by hand whose shapes have so many fill parts: `mostLetters` without them, and `MOST_FILL_PART` for each. */
const mostWithFillParts = (exact: number, parts: number): number => mostLetters(exact) + parts * MOST_FILL_PART

/** The most points that the lines by hand of a drawing have on the stage: of all its connectors, and round all its shapes. */
const MOST_POINTS = 3_000_000

interface Measured {
  load: number
  passes: 0 | 1 | 2
  exact: number
  byHand: number
  pointsExact: number
  pointsByHand: number
}

function measured(doc: ArchDocument): Measured {
  const exact = underSet(doc, EXACT_SET)
  return { load: freehandLoad(doc).all, passes: linePasses(doc), exact: lettersOf(exact), byHand: lettersOf(doc), pointsExact: connectorPoints(exact), pointsByHand: connectorPoints(doc) }
}

function expectBounded(drawing: Measured): void {
  expect(drawing.byHand).toBeLessThanOrEqual(mostLetters(drawing.exact))
  expect(drawing.pointsByHand).toBeLessThanOrEqual(MOST_POINTS)
}

describe('the examples under the most pieces of a line by hand', () => {
  it('have no connector whose route is longer than the 384 pieces reach, so the bound cuts none of their lines otherwise', () => {
    const reach = MOST_PIECES * FREEHAND.runPiece
    expect(Math.round(reach)).toBe(6_400)
    let longest = 0
    let routes = 0
    for (const { id } of SAMPLES) {
      for (const route of exactRoutes(loadSample(id)!).values()) {
        let length = 0
        for (let at = 1; at < route.samples.length; at++) length += Math.sqrt((route.samples[at].x - route.samples[at - 1].x) ** 2 + (route.samples[at].y - route.samples[at - 1].y) ** 2 + (route.samples[at].z - route.samples[at - 1].z) ** 2)
        longest = Math.max(longest, length)
        routes++
      }
    }
    expect(routes).toBeGreaterThan(400)
    expect(longest).toBeGreaterThan(1_000)
    expect(longest).toBeLessThan(reach)
  })
})

describe('the examples in the budget of lines by hand', () => {
  it('keep both passes of every line: the heaviest weighs under a tenth of the whole budget, its waypoints counted', () => {
    let heaviest = 0
    let waypoints = 0
    for (const { id } of SAMPLES) {
      const doc = underSet(loadSample(id)!, freehandSet()!)
      expect(linePasses(doc)).toBe(2)
      heaviest = Math.max(heaviest, freehandLoad(doc).all)
      for (const connector of Object.values(doc.edges)) waypoints += connector.waypoints?.length ?? 0
    }
    expect(waypoints).toBeGreaterThan(500)
    expect(heaviest).toBeLessThan(FREEHAND_FULL / 10)
  })
})

describe('straight connectors between two boxes two million apart, as a file brings them', () => {
  it('250 of them weigh 194,016 and are drawn twice: 4.45 million letters by hand for 80,150 exact, 396,000 points on the stage', () => {
    const drawing = measured(farConnectors(250, 2_000_000, true))
    expect([drawing.load, drawing.passes]).toEqual([194_016, 2])
    expect(drawing.byHand).toBeGreaterThan(20 * drawing.exact)
    expectBounded(drawing)
  })

  it.each([1_000, 4_000, 9_000, 30_000])('%d of them weigh more than the most: their lines are exact, the SVG is the exact one but for the border and the names of the two boxes', (connectors) => {
    const drawing = measured(farConnectors(connectors, 2_000_000, true))
    expect(drawing.load).toBe(connectors * 776 + 16)
    expect(drawing.passes).toBe(0)
    expect(drawing.pointsByHand).toBe(drawing.pointsExact)
    expect(drawing.byHand - drawing.exact).toBeLessThan(2_000)
    expectBounded(drawing)
  })

  it('257 of them are the heaviest drawing of two passes: 4.58 million letters by hand for 82,358 exact, 407,088 points on the stage', () => {
    const drawing = measured(farConnectors(257, 2_000_000, true))
    expect(drawing.load).toBeLessThanOrEqual(FREEHAND_FULL)
    expect(freehandLoad(farConnectors(258, 2_000_000, true)).all).toBeGreaterThan(FREEHAND_FULL)
    expect(drawing.passes).toBe(2)
    expectBounded(drawing)
  })

  it('515 of them are the heaviest drawing with every line by hand (4.67 million letters for 164,255 exact), and with one more nothing moves but the lines of the connectors, which are exact', () => {
    const [under, over] = [farConnectors(515, 2_000_000, true), farConnectors(516, 2_000_000, true)]
    const [heaviest, heavier] = [measured(under), measured(over)]
    expect(heaviest.load).toBeLessThanOrEqual(FREEHAND_MOST)
    expect(heavier.load).toBeGreaterThan(FREEHAND_MOST)
    expect([heaviest.passes, heavier.passes]).toEqual([1, 0])
    expect(heaviest.pointsByHand).toBeGreaterThan(200_000)
    expect(heavier.pointsByHand).toBe(heavier.pointsExact)
    // The two boxes keep their border by hand, in one pass, on both sides of the bound.
    expect(outlinePoints(over)).toBe(outlinePoints(under))
    expect(outlinePoints(over)).toBeGreaterThan(0)
    expectBounded(heaviest)
    expectBounded(heavier)
  })
})

describe('a thousand straight connectors between two boxes nearer to each other', () => {
  it('600 apart they weigh 80,016 and are drawn twice: 1.36 million letters by hand for 271,035 exact, 156,000 points on the stage', () => {
    const drawing = measured(farConnectors(1_000, 600))
    expect([drawing.load, drawing.passes]).toEqual([80_016, 2])
    expect(drawing.pointsByHand).toBeGreaterThan(50 * drawing.pointsExact)
    expectBounded(drawing)
  })

  it.each([6_000, 60_000])('%d apart they weigh more than the most and their lines are exact', (apart) => {
    const drawing = measured(farConnectors(1_000, apart))
    expect(drawing.load).toBeGreaterThan(FREEHAND_MOST)
    expect(drawing.passes).toBe(0)
    expect(drawing.pointsByHand).toBe(drawing.pointsExact)
    expectBounded(drawing)
  })
})

describe('connectors whose line is far longer than the way that the file says between the middles of their shapes', () => {
  const shapeAt = (id: string, kind: ShapeKind, x: number, width: number, depth: number): Parameters<typeof drawingOf>[0][number] => ({ id, kind, x, z: 0, width, depth })
  const INSIDE = [shapeAt('s0', 'zone', 0, 100_000, 100_000), shapeAt('s1', 'box', 0, 160, 100)]
  const WALLED = [shapeAt('s0', 'box', 0, 160, 100), shapeAt('s1', 'box', 600, 160, 100), shapeAt('wall', 'box', 300, 60, 100_000)]

  it.each([
    ['from a zone 100,000 a side to a box in its middle, straight', INSIDE, 'straight', 1_000, 8_058],
    ['from a zone 100,000 a side to a box in its middle, round the corners', INSIDE, 'orthogonal', 1_000, 8_058],
    ['between two boxes 600 apart, round a wall 100,000 long', WALLED, 'orthogonal', 1_000, 80_024],
    ['from a zone 100,000 a side to a box in its middle, as many as two passes carry: 2.8 million points', INSIDE, 'straight', 24_990, 199_978],
    ['from a zone 100,000 a side to a box in its middle, as many as a file may bring: 2.24 million points', INSIDE, 'straight', 40_000, 320_058],
  ] as const)('%s: each line has the pieces that it weighs by and 16 more', (_, shapes, routing, connectors, load) => {
    const drawing = measured(drawingOf(shapes, connectors, routing))
    expect(drawing.load).toBe(load)
    // One pass has two points for each piece that a connector may have, the points of the exact line, and 24 for each of two arrowheads.
    const pieces = (load - shapes.length * 8 - connectors * 8) / 2 + connectors * 16
    expect(drawing.passes).toBeGreaterThan(0)
    expect(drawing.pointsByHand).toBeLessThanOrEqual(drawing.passes * (2 * pieces + drawing.pointsExact + connectors * 2 * 24))
    expectBounded(drawing)
  })
})

describe('connectors from a zone 100,000 a side to a box in its middle with an arrowhead by hand at both ends', () => {
  const INSIDE = [
    { id: 's0', kind: 'zone', x: 0, z: 0, width: 100_000, depth: 100_000 },
    { id: 's1', kind: 'box', x: 0, z: 0, width: 160, depth: 100 },
  ] as const

  it.each([
    ['16,661 are as many as two passes carry', 16_661, 199_990, 2],
    ['24,990 have one pass', 24_990, 299_938, 1],
    ['33,328 are as many as one pass carries', 33_328, 399_994, 1],
  ] as const)('%s: each weighs 12 and has 80 points in a pass', (_, connectors, load, passes) => {
    const drawing = measured(drawingOf(INSIDE, connectors, 'straight', { style: { arrowStart: 'arrow', arrowEnd: 'arrow' } }))
    expect([drawing.load, drawing.passes]).toEqual([load, passes])
    expect(drawing.pointsByHand).toBe(connectors * passes * 80)
    expectBounded(drawing)
  })

  it('40,000, as many as a file may bring, weigh more than the most and their lines are exact', () => {
    const drawing = measured(drawingOf(INSIDE, 40_000, 'straight', { style: { arrowStart: 'arrow', arrowEnd: 'arrow' } }))
    expect([drawing.load, drawing.passes]).toEqual([480_058, 0])
    expect(drawing.pointsByHand).toBe(drawing.pointsExact)
    expectBounded(drawing)
  })
})

describe('connectors over waypoints, 200 each, as many as a file may bring to one', () => {
  const NEAR = [
    { id: 's0', kind: 'box', x: 0, z: 0, width: 160, depth: 100 },
    { id: 's1', kind: 'box', x: 300, z: 0, width: 160, depth: 100 },
  ] as const
  /** So many waypoints in turn at the four corners of a square of that side round a middle. */
  const cornersOf = (count: number, middle: number, side: number): { x: number; z: number }[] => Array.from({ length: count }, (_, i) => ({ x: middle + (i % 2 ? side : -side) / 2, z: (i % 4 < 2 ? side : -side) / 2 }))
  const ON_ONE_PLACE = cornersOf(200, 150, 0.001)
  const AT_THE_CORNERS_OF_THE_WORLD = cornersOf(200, 0, 2_000_000)

  it.each([
    ['61 are the heaviest drawing of two passes', 61, 2],
    ['123 are the heaviest drawing with every line by hand', 123, 1],
  ] as const)('curved, the waypoints within a thousandth of one place, each weighs 3,246: %s', (_, connectors, passes) => {
    const [heaviest, heavier] = [connectors, connectors + 1].map((count) => measured(drawingOf(NEAR, count, 'curved', { waypoints: ON_ONE_PLACE })))
    expect([heaviest.load, heaviest.passes]).toEqual([connectors * 3_246 + 16, passes])
    expect(heavier.passes).toBe(passes - 1)
    expect(heaviest.byHand).toBeGreaterThan(2_000_000)
    expectBounded(heaviest)
    expectBounded(heavier)
  })

  it('250 curved ones on one place weigh more than the most: their lines are exact, the SVG is the exact one but for the border and the names of the two boxes', () => {
    const drawing = measured(drawingOf(NEAR, 250, 'curved', { waypoints: ON_ONE_PLACE }))
    expect([drawing.load, drawing.passes]).toEqual([811_516, 0])
    expect(drawing.pointsByHand).toBe(drawing.pointsExact)
    expect(drawing.byHand - drawing.exact).toBeLessThan(2_000)
    expectBounded(drawing)
  })

  it.each([
    ['50 are as many as two passes carry', 50, 198_816, 2],
    ['100 are as many as one pass carries', 100, 397_616, 1],
  ] as const)('the waypoints at the corners of the world, each weighs 3,976: %s, under three million points on the stage', (_, connectors, load, passes) => {
    const doc = drawingOf(NEAR, connectors, 'orthogonal', { waypoints: AT_THE_CORNERS_OF_THE_WORLD })
    expect([freehandLoad(doc).all, linePasses(doc)]).toEqual([load, passes])
    expect(connectorPoints(doc)).toBeGreaterThan(connectorPoints(underSet(doc, EXACT_SET)))
    expect(connectorPoints(doc)).toBeLessThanOrEqual(MOST_POINTS)
  })

  it('257 with the waypoints at the corners of the world weigh more than the most: their lines on the stage are the exact ones', () => {
    const doc = drawingOf(NEAR, 257, 'orthogonal', { waypoints: AT_THE_CORNERS_OF_THE_WORLD })
    expect(linePasses(doc)).toBe(0)
    expect(connectorPoints(doc)).toBe(connectorPoints(underSet(doc, EXACT_SET)))
  })

  it('19,000 curved connectors between two boxes 10 apart, each over eight waypoints on one place, weigh 138 each: their lines are exact', () => {
    const close = [NEAR[0], { ...NEAR[1], x: 10 }]
    const doc = drawingOf(close, 19_000, 'curved', { waypoints: cornersOf(8, 5, 0.001) })
    expect(connectorPoints(doc)).toBe(connectorPoints(underSet(doc, EXACT_SET)))
    expect([freehandLoad(doc).all, linePasses(doc)]).toEqual([19_000 * 138 + 16, 0])
  })
})

describe('20,000 zones in dots, each as large as a file may say', () => {
  it('weigh 4,146 each: their dashes are the exact frame, and the SVG is the exact one to the letter', () => {
    const doc = manyShapes(20_000, 'zone', 100_000, 'dotted')
    expect(Object.values(doc.nodes)[0].size.width).toBe(100_000)
    expect(freehandLoad(doc).all).toBe(20_000 * 4_146)
    expect(outlinePoints(doc)).toBe(0)
    expect(isExactSvg(doc)).toBe(true)
  })

  it('96 of them are the most whose dashes are by hand: 2.2 million letters for 92,000 exact', () => {
    const doc = manyShapes(96, 'zone', 100_000, 'dotted')
    expect(freehandLoad(doc).all).toBeLessThanOrEqual(FREEHAND_MOST)
    expect(freehandLoad(manyShapes(97, 'zone', 100_000, 'dotted')).all).toBeGreaterThan(FREEHAND_MOST)
    expect(outlinePoints(doc)).toBeGreaterThan(96 * 512 * 2)
    expect(lettersOf(doc)).toBeLessThanOrEqual(mostLetters(lettersOf(underSet(doc, EXACT_SET))))
  })
})

describe('40,000 connectors, as many as a file may bring', () => {
  it('are written as an SVG under a set of exact lines, and under the set by hand, where their lines are exact too', () => {
    const doc = farConnectors(40_000, 600)
    expect(Object.keys(doc.edges)).toHaveLength(40_000)
    const exact = lettersOf(underSet(doc, EXACT_SET))
    expect(exact).toBeGreaterThan(40_000 * 200)
    expect(lettersOf(doc) - exact).toBeLessThan(2_000)
  })
})

describe('the lines round the shapes of a drawing, each shape 4,000 a side', () => {
  const LARGE = 4_000

  it.each<ShapeKind>(['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud', 'cylinder', 'person', 'actor', 'image', 'zone'])('a %s has no more than six points in a pass for each one that it weighs', (kind) => {
    const doc = manyShapes(10, kind, LARGE)
    expect(outlinePoints(doc)).toBeGreaterThan(0)
    expect(outlinePoints(doc) / 2).toBeLessThanOrEqual(6 * freehandLoad(doc).shapes)
  })

  it('2,500 persons are the heaviest drawing of two passes: 2.29 million points on the stage', () => {
    const doc = manyShapes(2_500, 'person', LARGE)
    expect(freehandLoad(doc)).toEqual({ all: FREEHAND_FULL, shapes: FREEHAND_FULL, fills: 0 })
    expect(outlinePoints(doc)).toBeGreaterThan(2_000_000)
    expect(outlinePoints(doc)).toBeLessThanOrEqual(MOST_POINTS)
  })

  it('8,000 clouds weigh the most with a line by hand: 2.36 million points in one pass; one cloud more, and every line of the drawing is exact', () => {
    const [most, more] = [manyShapes(8_000, 'cloud', LARGE), manyShapes(8_001, 'cloud', LARGE)]
    expect(freehandLoad(most).shapes).toBe(FREEHAND_MOST)
    expect(outlinePoints(most)).toBeGreaterThan(2_000_000)
    expect(outlinePoints(most)).toBeLessThanOrEqual(MOST_POINTS)
    expect(outlinePoints(more)).toBe(0)
  })

  it.each([4_000, 5_000])('%d persons have one pass and no more than 2.29 million points', (count) => {
    const points = outlinePoints(manyShapes(count, 'person', LARGE))
    expect(points).toBeGreaterThan(count * 400)
    expect(points).toBeLessThanOrEqual(2_300_000)
  })

  it('20,000 persons, as many shapes as a file may bring, have no line by hand: the SVG is the exact one to the letter', () => {
    const doc = manyShapes(20_000, 'person', LARGE)
    expect(Object.keys(doc.nodes)).toHaveLength(20_000)
    expect(outlinePoints(doc)).toBe(0)
    expect(isExactSvg(doc)).toBe(true)
  })
})

describe('plain shapes with the lines of their fill, all at one place, as many as the plan fills', () => {
  /** A made-up name of forty wide letters, in large letters, on a shape turned by no quarter turn. */
  const WIDE_NAME: NameOnShape = { name: 'M'.repeat(40), textSize: 1_000, turn: 33.33 }

  interface FillPart {
    pieces: number
    letters: number
  }

  interface Filled {
    shapes: number
    filled: boolean
    exact: number
    byHand: number
    /** The fill parts as the flat drawing lays them: the pieces of each and the letters of its path. */
    parts: FillPart[]
    /** The letters that the SVG has round the path of a fill part: its element with the blanks before it and the end of its line. */
    element: number
  }

  /** The pieces and the letters of the path of every fill part of a drawing. */
  function fillPartsOf(doc: ArchDocument): { parts: FillPart[]; firstPath: string | undefined } {
    const paths = fillParts(doc).map((part) => ({ pieces: part.path.filter((command) => command.op === 'C').length, path: toSvgPath(part.path) }))
    return { parts: paths.map(({ pieces, path }) => ({ pieces, letters: path.length })), firstPath: paths[0]?.path }
  }

  /** As many such shapes as the plan fills, and `more`: the drawing written once by hand and once exact, with its fill parts. */
  function filledDrawing(kind: ShapeKind, side: number, named?: NameOnShape, more = 0): Filled {
    const shapes = mostWithFillLines(shapesAtOnePlace(1, kind, side, named)) + more
    const doc = shapesAtOnePlace(shapes, kind, side, named)
    const svg = renderSvg(doc).svg
    const { parts, firstPath } = fillPartsOf(doc)
    // The shapes differ by their id alone and an element says none: every element is as long as the first, whose line is found once.
    const at = firstPath === undefined ? -1 : svg.indexOf(` d="${firstPath}"`)
    const element = firstPath === undefined || at < 0 ? 0 : svg.indexOf('\n', at) - svg.lastIndexOf('\n', at) - firstPath.length
    return { shapes, filled: fillsGetLines(doc), exact: lettersOf(underSet(doc, EXACT_SET)), byHand: svg.length, parts, element }
  }

  /** The letters of all fill parts of a drawing in its SVG. */
  const fillLetters = (drawing: Filled): number => drawing.parts.reduce((sum, part) => sum + part.letters + drawing.element, 0)

  /** Every shape has one fill part; without them the SVG keeps the bound of its other lines, and whole it keeps the bound with the most of every fill part. */
  function expectBoundedWithFill(drawing: Filled): void {
    expect(drawing.filled).toBe(true)
    expect(drawing.parts).toHaveLength(drawing.shapes)
    expect(Math.max(...drawing.parts.map((part) => part.pieces))).toBeLessThanOrEqual(FILL.pieces)
    expect(Math.max(...drawing.parts.map((part) => part.letters / part.pieces))).toBeLessThanOrEqual(PIECE_LETTERS)
    expect(drawing.element).toBeGreaterThan(0)
    expect(drawing.element).toBeLessThanOrEqual(ELEMENT_LETTERS)
    expect(drawing.byHand - fillLetters(drawing)).toBeLessThanOrEqual(mostLetters(drawing.exact))
    expect(drawing.byHand).toBeLessThanOrEqual(mostWithFillParts(drawing.exact, drawing.parts.length))
  }

  it('a piece has 92 letters at the most, and a fill part 256 pieces of them and its element', () => {
    expect(PIECE_LETTERS).toBe(92)
    expect(MOST_FILL_PART).toBe(FILL.pieces * 92 + ELEMENT_LETTERS)
  })

  it.each([
    ['ellipse', 1_754],
    ['box', 2_777],
  ] as const)('bare shapes of the kind %s as large as a file may say, %d of them: more letters than twelve times the exact SVG and four million, and no more than that with the most of every fill part', (kind, shapes) => {
    const drawing = filledDrawing(kind, EXTENT)
    expect(drawing.shapes).toBe(shapes)
    expect(drawing.byHand).toBeGreaterThan(mostLetters(drawing.exact))
    expectBoundedWithFill(drawing)
  })

  it('one bare ellipse more than the plan fills: no shape has a fill part, and the SVG has no more letters than twelve times the exact one and four million', () => {
    const drawing = filledDrawing('ellipse', EXTENT, undefined, 1)
    expect([drawing.filled, drawing.parts]).toEqual([false, []])
    expect(drawing.byHand).toBeLessThanOrEqual(mostLetters(drawing.exact))
  })

  it('ellipses 20,000 a side, turned, each under a wide name in large letters: the name cuts the fill lines, 116 pieces in a shape where a bare one has 63, and the bound with the fill parts holds', () => {
    const drawing = filledDrawing('ellipse', 20_000, WIDE_NAME)
    const bare = fillPartsOf(shapesAtOnePlace(1, 'ellipse', 20_000)).parts
    expect(bare.map((part) => part.pieces)).toEqual([63])
    expect(Math.max(...drawing.parts.map((part) => part.pieces))).toBe(116)
    expect(drawing.shapes).toBe(1_754)
    expect(drawing.byHand).toBeGreaterThan(mostLetters(drawing.exact))
    expectBoundedWithFill(drawing)
  })
})
