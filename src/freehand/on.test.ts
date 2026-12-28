import { afterEach, describe, expect, it, vi } from 'vitest'
import { SHIPPED_SETS } from '../art/shippedSets'
import { LINKED_DIAGRAM_CONCEPT } from '../model/linkedDiagram'
import { budget } from '../model/testing/sankeys'
import type { EdgeItem, ID, NodeItem, ShapeDash, ShapeFont, ShapeKind, Vec2 } from '../model/types'
import { BRACKETS } from '../model/zoneWords'
import { bundledAdvance } from '../scene/nodes/fontMetrics'
import { FILL } from './fillLines'
import { CUBIC } from './line'
import {
  FREEHAND_FULL,
  FREEHAND_MOST,
  FREEHAND_NAMES,
  FREEHAND_NAME_LINES,
  FREEHAND_NAME_SIZE,
  byHand,
  fillByHand,
  freehandLoad,
  freehandNames,
  freehandPlan,
  freehandSet,
  linesOf,
  mostPieces,
  nameByHand,
  namesByHand,
  usualLetters,
  type FreehandLoad,
  type FreehandPlan,
  type NameText,
  type Part,
  type UsualLetters,
} from './on'
import { PEN_LETTERS, penSteps } from './penSigns'
import { penWords } from './penWords'
import { chance, seedOf } from './seed'

/*
 * The one place that says whether the lines of a drawing are drawn by hand, and how many passes its size allows.
 */

const PARTS: readonly Part[] = ['outline', 'zone', 'dashes', 'connector', 'head', 'edges', 'hatch', 'names']

/** Every kind of shape with what it weighs in the budget. */
const WEIGHS: ReadonlyArray<readonly [ShapeKind, number]> = [
  ['box', 8],
  ['diamond', 8],
  ['parallelogram', 8],
  ['hexagon', 12],
  ['roundedBox', 50],
  ['ellipse', 50],
  ['cloud', 50],
  ['cylinder', 50],
  ['pipe', 50],
  ['person', 80],
  ['actor', 80],
  ['zone', 50],
  ['image', 50],
  ['note', 0],
  ['text', 0],
  ['art', 0],
]
const KINDS = WEIGHS.map(([kind]) => kind)
/** The kinds whose border the pen draws: the seven plain kinds, a can, a person, a standing figure and an image. A pipe is not one. */
const OUTLINED: readonly ShapeKind[] = ['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud', 'cylinder', 'person', 'actor', 'image']
/** The kinds whose foot and upright edges are drawn by hand in 3D: the plain solids. Not a zone, a figure, an image or a pipe. */
const WIRED: readonly ShapeKind[] = ['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud', 'cylinder']

function shapes(count: number, kind: ShapeKind): Record<ID, NodeItem> {
  return Object.fromEntries(Array.from({ length: count }, (_, k) => [`shape-${k}`, { id: `shape-${k}`, kind } as NodeItem]))
}

/** Boxes at those places, named shape-0, shape-1 and so on. */
function at(...places: (readonly [number, number])[]): Record<ID, NodeItem> {
  return Object.fromEntries(places.map(([x, z], k) => [`shape-${k}`, { id: `shape-${k}`, kind: 'box', position: { x, z } } as NodeItem]))
}

/** Connectors between those pairs of shapes, each over the same waypoints. */
function between(pairs: (readonly [ID, ID])[], waypoints?: Vec2[]): Record<ID, EdgeItem> {
  return Object.fromEntries(pairs.map(([source, target], k) => [`line-${k}`, { id: `line-${k}`, source: { nodeId: source }, target: { nodeId: target }, ...(waypoints && { waypoints }) } as EdgeItem]))
}

function zoneOf(width: number, depth: number, dash?: ShapeDash): NodeItem {
  return { id: 'zone', kind: 'zone', size: { width, depth, height: 1 }, style: { ...(dash && { dash }) } } as NodeItem
}

/** The kinds that are filled with lines: a plain solid under a flat top. */
const FILLED: readonly ShapeKind[] = ['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud', 'cylinder']

/** A load of so much in all, of which the shapes alone weigh so much, with fill lines that weigh so much aside. */
const weighing = (all: number, shapes = 0, fills = 0): FreehandLoad => ({ all, shapes, fills })

function connectors(count: number): Record<ID, EdgeItem> {
  return Object.fromEntries(Array.from({ length: count }, (_, k) => [`line-${k}`, { id: `line-${k}` } as EdgeItem]))
}

/** A table that counts how often it is walked. */
function counted<T extends object>(table: T): { table: T; walks: () => number } {
  let walks = 0
  return {
    table: new Proxy(table, {
      ownKeys(target) {
        walks++
        return Reflect.ownKeys(target)
      },
    }),
    walks: () => walks,
  }
}

describe('what a drawing weighs in the budget of lines by hand', () => {
  it.each(WEIGHS)('a %s weighs %i', (kind, weight) => {
    expect(freehandLoad({ nodes: shapes(3, kind), edges: {} }).all).toBe(3 * weight)
  })

  it('a connector whose ends name no shape weighs 8', () => {
    expect(freehandLoad({ nodes: {}, edges: connectors(5) }).all).toBe(40)
    expect(freehandLoad({ nodes: at([0, 0]), edges: between([['shape-0', 'gone']]) }).all).toBe(8 + 8)
    expect(freehandLoad({ nodes: at([0, 0]), edges: between([['__proto__', 'constructor']]) }).all).toBe(8 + 8)
  })

  it.each([
    ['two shapes on one place', [0, 0], 8],
    ['100 units apart along x: six pieces of 100 / 6', [100, 0], 8 + 2 * 6],
    ['101 units apart: a seventh piece', [0, 101], 8 + 2 * 7],
    ['300 along x and 400 along z: a way of 700, 42 pieces', [300, -400], 8 + 2 * 42],
    ['6,400 units apart: 384 pieces', [-6_400, 0], 8 + 2 * 384],
    ['two million apart: 384 pieces at the most', [1_000_000, -1_000_000], 776],
  ] as const)('a connector weighs 8 and 2 more for every piece of its way between the middles of its shapes: %s', (_, [x, z], weight) => {
    expect(freehandLoad({ nodes: at([0, 0], [x, z]), edges: between([['shape-0', 'shape-1']]) }).all).toBe(2 * 8 + weight)
    expect(freehandLoad({ nodes: at([0, 0], [x, z]), edges: between([['shape-1', 'shape-0']]) }).all).toBe(2 * 8 + weight)
  })

  it.each([
    ['two shapes on one place: the free pieces alone', [0, 0], 16],
    ['300 along x and 400 along z: 42 and the free ones', [300, -400], 58],
    ['6,000 units apart: 360 and the free ones', [6_000, 0], 376],
    ['two million apart: as many as the pen ever cuts', [1_000_000, -1_000_000], 384],
    ['a place that is no number', [Number.NaN, 0], 16],
  ] as const)('the pen cuts the line of a connector into the pieces that it weighs by and 16 more, 384 at the most: %s', (_, [x, z], pieces) => {
    const line = Object.values(between([['shape-0', 'shape-1']]))[0]
    expect(mostPieces(line, at([0, 0], [x, z]))).toBe(pieces)
    expect(mostPieces(line, {})).toBe(16)
  })

  it('the way of a connector goes over its waypoints', () => {
    const edges = between([['shape-0', 'shape-1']], [{ x: 0, z: 500 }, { x: 100, z: 500 }])
    // 500 down, 100 across, 500 back up: 1,100 units, 66 pieces; and the two waypoints.
    expect(freehandLoad({ nodes: at([0, 0], [100, 0]), edges }).all).toBe(2 * 8 + 8 + 2 * 66 + 2 * 16)
  })

  it('a waypoint weighs 16 wherever it lies: 200 on one place weigh 3,200, as many as 200 a thousand apart beyond what their way weighs', () => {
    const onOnePlace = Array.from({ length: 200 }, () => ({ x: 50, z: 0 }))
    expect(freehandLoad({ nodes: at([0, 0], [100, 0]), edges: between([['shape-0', 'shape-1']], onOnePlace) }).all).toBe(2 * 8 + 8 + 2 * 6 + 200 * 16)
    const apart = Array.from({ length: 200 }, (_, k) => ({ x: k % 2 ? 1_000 : 0, z: 0 }))
    expect(freehandLoad({ nodes: at([0, 0], [100, 0]), edges: between([['shape-0', 'shape-1']], apart) }).all).toBe(2 * 8 + 776 + 200 * 16)
    expect(mostPieces(Object.values(between([['shape-0', 'shape-1']], onOnePlace))[0], at([0, 0], [100, 0]))).toBe(16 + 6)
  })

  it.each([
    ['an arrow at both ends', 'arrow', 'arrow', 12],
    ['an arrow at its end alone', 'none', 'arrow', 8],
    ['an arrow at its start alone', 'arrow', 'none', 8],
    ['an arrow and a dot', 'arrow', 'dot', 8],
    ['a bar at both ends', 'bar', 'bar', 8],
    ['no head', 'none', 'none', 8],
  ] as const)('a connector with %s (%s, %s) weighs %d on one place', (_, arrowStart, arrowEnd, weight) => {
    const [line] = Object.values(between([['shape-0', 'shape-1']]))
    expect(freehandLoad({ nodes: at([0, 0], [0, 0]), edges: { [line.id]: { ...line, style: { arrowStart, arrowEnd } } as EdgeItem } }).all).toBe(2 * 8 + weight)
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])('a connector with the number %d in its way has no line by hand and weighs 8, and 16 for a waypoint', (bad) => {
    expect(freehandLoad({ nodes: at([0, 0], [bad, 0]), edges: between([['shape-0', 'shape-1']]) }).all).toBe(2 * 8 + 8)
    expect(freehandLoad({ nodes: at([0, 0], [900, 0]), edges: between([['shape-0', 'shape-1']], [{ x: 5, z: bad }]) }).all).toBe(2 * 8 + 8 + 16)
  })

  it.each([
    ['dashed', 600, 400, 50 + 8 * 125],
    ['dotted', 600, 400, 50 + 8 * 304],
    ['dashed', 100_000, 100_000, 50 + 8 * 512],
    ['dotted', 100_000, 100_000, 4_146],
    ['dashed', 0, 0, 50],
    ['dotted', Number.NaN, 400, 50],
    ['dashed', Number.POSITIVE_INFINITY, 400, 50],
  ] as const)('a zone that says %s, %d by %d, weighs 50 and 8 more for every dash round it, 512 dashes at the most: %d', (dash, width, depth, weight) => {
    expect(freehandLoad({ nodes: { zone: zoneOf(width, depth, dash) }, edges: {} }).all).toBe(weight)
  })

  it('a zone with a solid line weighs 50 at every size, and a dash on another kind weighs nothing', () => {
    expect(freehandLoad({ nodes: { zone: zoneOf(100_000, 100_000) }, edges: {} }).all).toBe(50)
    expect(freehandLoad({ nodes: { zone: zoneOf(600, 400, 'zigzag' as ShapeDash) }, edges: {} }).all).toBe(50)
    expect(freehandLoad({ nodes: { box: { ...zoneOf(600, 400, 'dashed'), kind: 'box' } }, edges: {} }).all).toBe(8)
  })

  it('an empty drawing weighs nought', () => {
    expect(freehandLoad({ nodes: {}, edges: {} }).all).toBe(0)
  })

  it('a note, a text and a picture shape weigh nought beside what does weigh', () => {
    const nodes = { ...shapes(4, 'box'), note: { id: 'note', kind: 'note' } as NodeItem, text: { id: 'text', kind: 'text' } as NodeItem, picture: { id: 'picture', kind: 'art' } as NodeItem }
    expect(freehandLoad({ nodes, edges: {} }).all).toBe(32)
  })

  it('a shape that is hidden weighs what it weighs shown: the weight is of the file', () => {
    const hidden = Object.fromEntries(Object.entries(shapes(10, 'hexagon')).map(([id, shape]) => [id, { ...shape, hidden: true, layerId: 'folded' } as NodeItem]))
    expect(freehandLoad({ nodes: hidden, edges: {} }).all).toBe(120)
  })

  it.each([['constructor'], ['toString'], ['__proto__'], ['star'], [''], [undefined], [7]])('a shape of the kind %j, which the table does not know, weighs nought and the sum stays a number', (kind) => {
    const nodes = { ...shapes(2, 'box'), odd: { id: 'odd', kind } as unknown as NodeItem }
    expect(freehandLoad({ nodes, edges: connectors(1) }).all).toBe(24)
  })

  it('2,000 boxes with 3,000 connectors weigh 40,000, a fifth of the budget', () => {
    expect(freehandLoad({ nodes: shapes(2_000, 'box'), edges: connectors(3_000) }).all).toBe(40_000)
    expect(FREEHAND_FULL).toBe(5 * 40_000)
  })

  it('10,000 boxes with 15,000 connectors weigh 200,000, the whole budget', () => {
    expect(freehandLoad({ nodes: shapes(10_000, 'box'), edges: connectors(15_000) }).all).toBe(200_000)
    expect(FREEHAND_FULL).toBe(200_000)
  })

  it('the largest file, 20,000 rounded boxes with 40,000 connectors, weighs 1,320,000', () => {
    expect(freehandLoad({ nodes: shapes(20_000, 'roundedBox'), edges: connectors(40_000) }).all).toBe(1_320_000)
  })

  it('asked again with the same two tables, the load is not reckoned again', () => {
    const nodes = counted(shapes(50, 'cloud'))
    const edges = counted(connectors(20))
    const first = freehandLoad({ nodes: nodes.table, edges: edges.table })
    expect([first.all, first.shapes, nodes.walks(), edges.walks()]).toEqual([2_660, 2_500, 1, 1])
    for (let again = 0; again < 5; again++) expect(freehandLoad({ nodes: nodes.table, edges: edges.table }).all).toBe(2_660)
    expect([nodes.walks(), edges.walks()]).toEqual([1, 1])
  })

  it('the same shapes with another table of connectors are reckoned anew, and so is a copy of the same shapes', () => {
    const nodes = shapes(50, 'cloud')
    expect(freehandLoad({ nodes, edges: connectors(20) }).all).toBe(2_660)
    expect(freehandLoad({ nodes, edges: connectors(21) }).all).toBe(2_668)
    expect(freehandLoad({ nodes: { ...nodes, more: { id: 'more', kind: 'box' } as NodeItem }, edges: connectors(21) }).all).toBe(2_676)
    expect(freehandLoad({ nodes, edges: {} }).all).toBe(2_500)
  })
})

describe('of the shipped sets as the build has them', () => {
  /** The one shipped set whose small file says that its lines are drawn by hand. */
  const penned = freehandSet()
  const ids = [...SHIPPED_SETS.map((set) => set.id).filter((id) => id !== penned), 'classic', 'x-a-set-from-outside', 'no such set', '', 'freehand', 'constructor', '__proto__']

  it('there are shipped sets to ask', () => {
    expect(SHIPPED_SETS.length).toBeGreaterThan(3)
  })

  it.each(ids)('the lines of a drawing in the set "%s" are exact, and it has no plan at any load', (shapeTheme) => {
    expect(linesOf({ shapeTheme })).toBe('exact')
    expect(freehandPlan({ shapeTheme }, weighing(0))).toBeNull()
    expect(freehandPlan({ shapeTheme }, weighing(FREEHAND_FULL + 1))).toBeNull()
  })

  it('a drawing that says no set at all has exact lines', () => {
    expect(linesOf({} as { shapeTheme: string })).toBe('exact')
  })

  it('one shipped set is the set by hand: a drawing in it has a plan of two passes up to the whole budget and of one over it', () => {
    expect(SHIPPED_SETS.map((set) => set.id)).toContain(penned)
    const shapeTheme = penned!
    expect(linesOf({ shapeTheme })).toBe('freehand')
    expect(freehandPlan({ shapeTheme }, weighing(FREEHAND_FULL))).toEqual({ passes: 2, every: true, hatch: true })
    expect(freehandPlan({ shapeTheme }, weighing(FREEHAND_FULL + 1))).toEqual({ passes: 1, every: true, hatch: false })
    expect(freehandPlan({ shapeTheme }, weighing(FREEHAND_MOST))).toEqual({ passes: 1, every: true, hatch: false })
    expect(freehandPlan({ shapeTheme }, weighing(FREEHAND_MOST + 1))).toEqual({ passes: 1, every: false, hatch: false })
  })

  it('a plan of null answers no to every part, for every kind and for none', () => {
    const asked = PARTS.flatMap((part) => [undefined, ...KINDS].map((kind) => byHand(null, part, kind)))
    expect(asked).toHaveLength(PARTS.length * (KINDS.length + 1))
    expect(asked.filter(Boolean)).toEqual([])
  })
})

/** A shape of a kind and a size with a line so wide, as a file says it. */
function sized(kind: ShapeKind, width: unknown, depth: unknown, strokeWidth: unknown = 2, id = 'sized'): NodeItem {
  return { id, kind, size: { width, depth, height: 20 }, style: { strokeWidth } } as NodeItem
}

/** Shapes of the usual size of a box, each with a line of 2. */
function usual(count: number, kind: ShapeKind = 'box'): Record<ID, NodeItem> {
  return Object.fromEntries(Array.from({ length: count }, (_, k) => [`usual-${k}`, sized(kind, 160, 80, 2, `usual-${k}`)]))
}

/** What the fill lines of a shape of the usual size weigh: the lines that cross its box, five widths of its line apart. */
const USUAL_FILL = 17

describe('what the fill lines of a drawing weigh, aside from its lines', () => {
  const fills = (...shapes: NodeItem[]): number => freehandLoad({ nodes: Object.fromEntries(shapes.map((shape, k) => [`s-${k}`, shape])), edges: {} }).fills

  it.each(FILLED)('a %s of the usual size weighs about the strokes of its fill, and its other sums are what they were', (kind) => {
    expect(Math.ceil(((160 + 80) * FILL.slantSine) / (FILL.gapWidths * 2))).toBe(USUAL_FILL)
    const load = freehandLoad({ nodes: usual(3, kind), edges: {} })
    expect(load.fills).toBe(3 * USUAL_FILL)
    expect([load.all, load.shapes]).toEqual([3 * WEIGHS.find(([known]) => known === kind)![1], 3 * WEIGHS.find(([known]) => known === kind)![1]])
  })

  it('a shape weighs the same on whatever layer it says it lies: the load is handed no layer and nothing of what is shown', () => {
    const onALayer = { ...sized('box', 160, 80), layerId: 'a-layer-that-is-hidden' } as NodeItem
    expect(fills(onALayer, sized('box', 160, 80))).toBe(2 * USUAL_FILL)
  })

  it.each(KINDS.filter((kind) => !FILLED.includes(kind)))('a %s is not filled with lines and weighs nought there', (kind) => {
    expect(fills(sized(kind, 160, 80))).toBe(0)
  })

  it('a kind that the table does not know weighs nought', () => {
    expect(fills(sized('constructor' as ShapeKind, 160, 80), sized('__proto__' as ShapeKind, 160, 80), sized(undefined as unknown as ShapeKind, 160, 80))).toBe(0)
  })

  it('a shape of a kind alone, with no size and no style, weighs nought', () => {
    expect(freehandLoad({ nodes: shapes(5, 'box'), edges: {} })).toEqual({ all: 40, shapes: 40, fills: 0 })
  })

  it.each([
    ['a width that is no number', sized('box', Number.NaN, 80)],
    ['a depth without end', sized('box', 160, Number.POSITIVE_INFINITY)],
    ['a width of nought', sized('box', 0, 80)],
    ['a depth under nought', sized('box', 160, -80)],
    ['a size in a text', sized('box', '160', '80')],
    ['a line of nought', sized('box', 160, 80, 0)],
    ['a line under nought', sized('box', 160, 80, -2)],
    ['a line that is no number', sized('box', 160, 80, Number.NaN)],
    ['a line without end', sized('box', 160, 80, Number.POSITIVE_INFINITY)],
    ['a line in a text', sized('box', 160, 80, '2')],
    ['a size that is no object', { id: 'odd', kind: 'box', size: 7, style: { strokeWidth: 2 } } as unknown as NodeItem],
    ['a style that is null', { id: 'odd', kind: 'box', size: { width: 160, depth: 80, height: 20 }, style: null } as unknown as NodeItem],
  ] as const)('a shape whose size or whose width of line is no finite number above nought weighs nought: %s', (_, shape) => {
    expect(fills(shape)).toBe(0)
  })

  it.each([
    ['a box 100,000 wide', sized('box', 100_000, 100_000)],
    ['a box as wide as a number goes', sized('box', Number.MAX_VALUE, 80)],
    ['a box whose two sides overflow together', sized('box', Number.MAX_VALUE, Number.MAX_VALUE)],
    ['a line of a hair', sized('box', 160, 80, Number.MIN_VALUE)],
  ] as const)('a shape weighs %i at the most, whatever its size and its line: %s', (_, shape) => {
    expect(FILL.lines).toBe(64)
    expect(fills(shape)).toBe(FILL.lines)
  })

  it('a second asking with the same tables walks nothing, and the three sums come from one walk', () => {
    const nodes = counted(usual(40))
    const edges = counted(connectors(3))
    const first = freehandLoad({ nodes: nodes.table, edges: edges.table })
    expect([nodes.walks(), edges.walks()]).toEqual([1, 1])
    expect(freehandLoad({ nodes: nodes.table, edges: edges.table })).toBe(first)
    expect([nodes.walks(), edges.walks()]).toEqual([1, 1])
    expect(first).toEqual({ all: 40 * 8 + 3 * 8, shapes: 40 * 8, fills: 40 * USUAL_FILL })
  })

  it('20,000 boxes 100,000 wide: the fill lines weigh 64 a shape and the lines what they weigh without a size', () => {
    const nodes = Object.fromEntries(Array.from({ length: 20_000 }, (_, k) => [`wide-${k}`, sized('box', 100_000, 100_000, 2, `wide-${k}`)]))
    expect(freehandLoad({ nodes, edges: {} })).toEqual({ all: 160_000, shapes: 160_000, fills: 20_000 * FILL.lines })
  })
})

describe('which drawings and which shapes get fill lines', () => {
  const penned = freehandSet()!
  const SAYS: FreehandPlan = { passes: 2, every: true, hatch: true }
  const INK = '#16181d'
  const PALE = '#ffffff'

  it('a light drawing under the set by hand says fill lines, and no drawing under another set has a plan to say them', () => {
    const light = freehandLoad({ nodes: usual(12), edges: connectors(4) })
    expect(freehandPlan({ shapeTheme: penned }, light)).toEqual(SAYS)
    for (const shapeTheme of ['classic', 'x-a-set-from-outside', '', 'freehand']) expect(freehandPlan({ shapeTheme }, light)).toBeNull()
  })

  it('a drawing that weighs the whole budget with its fill lines says them; one more, and it does not: the passes and every line stay as they were', () => {
    expect(freehandPlan({ shapeTheme: penned }, weighing(FREEHAND_FULL - 500, 0, 500))).toEqual(SAYS)
    expect(freehandPlan({ shapeTheme: penned }, weighing(FREEHAND_FULL - 500, 0, 501))).toEqual({ passes: 2, every: true, hatch: false })
    expect(freehandPlan({ shapeTheme: penned }, weighing(FREEHAND_FULL + 1, 0, 0))).toEqual({ passes: 1, every: true, hatch: false })
    expect(freehandPlan({ shapeTheme: penned }, weighing(FREEHAND_MOST + 1, 0, 0))).toEqual({ passes: 1, every: false, hatch: false })
    for (const fills of [Number.NaN, Number.POSITIVE_INFINITY]) expect(freehandPlan({ shapeTheme: penned }, weighing(8, 8, fills))).toEqual({ passes: 2, every: true, hatch: false })
  })

  it('boxes of the usual size keep their fill lines up to 8,000 of them', () => {
    const [most, more] = [8_000, 8_001].map((count) => freehandPlan({ shapeTheme: penned }, freehandLoad({ nodes: usual(count), edges: {} })))
    expect(8_000 * (8 + USUAL_FILL)).toBe(FREEHAND_FULL)
    expect([most, more]).toEqual([SAYS, { passes: 2, every: true, hatch: false }])
  })

  it('the part of the fill lines is by hand for the eight filled kinds under a plan that says them, and for no kind under a plan that does not', () => {
    expect(KINDS.filter((kind) => byHand(SAYS, 'hatch', kind))).toEqual(KINDS.filter((kind) => FILLED.includes(kind)))
    expect(KINDS.filter((kind) => byHand(SAYS, 'hatch', kind))).toHaveLength(8)
    expect([byHand(SAYS, 'hatch'), byHand(SAYS, 'hatch', 'constructor' as ShapeKind)]).toEqual([false, false])
    for (const plan of [null, { ...SAYS, hatch: false }, { passes: 1, every: false, hatch: false }] as const) expect([undefined, ...KINDS].filter((kind) => byHand(plan, 'hatch', kind))).toEqual([])
    // A plan that says them without every line still fills: the fill lines have a bound of their own, 64 a shape.
    expect(byHand({ passes: 1, every: false, hatch: true }, 'hatch', 'box')).toBe(true)
  })

  it('a shape gets its fill lines by the plan, its kind, the width of its line and whether the line reads on its fill', () => {
    expect(FILLED.filter((kind) => fillByHand(SAYS, kind, 2, INK, PALE))).toEqual(FILLED)
    expect(KINDS.filter((kind) => fillByHand(SAYS, kind, 2, INK, PALE))).toEqual(KINDS.filter((kind) => FILLED.includes(kind)))
    expect(KINDS.filter((kind) => fillByHand({ ...SAYS, hatch: false }, kind, 2, INK, PALE))).toEqual([])
    expect(KINDS.filter((kind) => fillByHand(null, kind, 2, INK, PALE))).toEqual([])
    expect([0, -2, Number.NaN, Number.POSITIVE_INFINITY].filter((width) => fillByHand(SAYS, 'box', width, INK, PALE))).toEqual([])
  })

  it.each([
    ['ink on white', '#16181d', '#ffffff', true],
    ['a grey that stands 1.3 to 1 and more on white', '#dedede', '#ffffff', true],
    ['a grey that stands under 1.3 to 1 on white', '#e6e6e6', '#ffffff', false],
    ['the fill itself', '#4c6ef5', '#4c6ef5', false],
  ] as const)('the fill lines are drawn where the line stands 1.3 to 1 or more against the fill: %s', (_, line, fill, drawn) => {
    expect(fillByHand(SAYS, 'box', 2, line, fill)).toBe(drawn)
  })
})

describe('with shipped sets that say that their lines are drawn by hand', () => {
  /** The one place, loaded over a stand-in of the shipped sets: three sets in the choosers' order, of which the second and the third say the word. */
  async function theOnePlace(): Promise<typeof import('./on')> {
    vi.resetModules()
    vi.doMock('../art/shippedSets', () => ({
      SHIPPED_SETS: [
        { id: 'ruler', name: 'Ruler', description: '' },
        { id: 'quill', name: 'Quill', description: '' },
        { id: 'pen', name: 'Pen', description: '' },
      ],
      FREEHAND_SETS: new Set(['pen', 'quill']),
    }))
    return import('./on')
  }

  afterEach(() => {
    vi.doUnmock('../art/shippedSets')
    vi.resetModules()
  })

  it('the lines are by hand for exactly those sets, by the id that the drawing stores', async () => {
    const on = await theOnePlace()
    expect(['ruler', 'quill', 'pen', 'classic', 'Pen', 'pen ', 'x-pen', ''].map((shapeTheme) => on.linesOf({ shapeTheme }))).toEqual(['exact', 'freehand', 'freehand', 'exact', 'exact', 'exact', 'exact', 'exact'])
  })

  it('the set by hand is the first of them in the order of the choosers', async () => {
    expect((await theOnePlace()).freehandSet()).toBe('quill')
  })

  it('10,000 boxes with 15,000 connectors get two passes, one connector more gets one', async () => {
    const on = await theOnePlace()
    const nodes = shapes(10_000, 'box')
    expect(on.freehandPlan({ shapeTheme: 'pen' }, on.freehandLoad({ nodes, edges: connectors(15_000) }))).toEqual({ passes: 2, every: true, hatch: true })
    expect(on.freehandPlan({ shapeTheme: 'pen' }, on.freehandLoad({ nodes, edges: connectors(15_001) }))).toEqual({ passes: 1, every: true, hatch: false })
  })

  it.each([
    [0, 2, true],
    [FREEHAND_FULL, 2, true],
    [FREEHAND_FULL + 1, 1, true],
    [FREEHAND_MOST, 1, true],
    [FREEHAND_MOST + 1, 1, false],
    [1_320_000, 1, false],
    [Number.POSITIVE_INFINITY, 1, false],
    [Number.NaN, 1, false],
  ])('a load of %d gets %i passes, every line by hand: %s, and fill lines up to the whole budget alone', async (load, passes, every) => {
    const on = await theOnePlace()
    expect(FREEHAND_MOST).toBe(400_000)
    expect(on.freehandPlan({ shapeTheme: 'quill' }, weighing(load))).toEqual({ passes, every, hatch: load <= FREEHAND_FULL })
    expect(on.freehandPlan({ shapeTheme: 'ruler' }, weighing(load))).toBeNull()
  })

  it.each([
    ['the shapes weigh the most and nothing else weighs', 400_000, 400_000, { passes: 1, every: true, hatch: false }],
    ['the shapes weigh the most and a connector weighs more', 400_008, 400_000, { passes: 1, every: false, hatch: false }],
    ['the shapes weigh the most and the rest a thousand times more', 400_000_000, 400_000, { passes: 1, every: false, hatch: false }],
    ['the shapes weigh a box more than the most', 400_008, 400_008, null],
    ['20,000 round shapes with 40,000 connectors', 1_320_000, 1_000_000, null],
    ['the shapes weigh no number', Number.NaN, Number.NaN, null],
    ['the shapes weigh without end', Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, null],
  ] as const)('where the shapes alone weigh more than the most there is no plan, and nothing moves at that bound but the outlines: %s', async (_, all, shapes, plan) => {
    const on = await theOnePlace()
    expect(on.freehandPlan({ shapeTheme: 'quill' }, weighing(all, shapes))).toEqual(plan)
  })

  it('5,000 round shapes with 8,000 connectors of 300 units keep their outlines by hand and have exact connectors; 8,001 round shapes are exact', async () => {
    const on = await theOnePlace()
    const round = (count: number): Record<ID, NodeItem> => Object.fromEntries(Object.entries(shapes(count, 'roundedBox')).map(([id, shape], k) => [id, { ...shape, position: { x: (k % 2) * 300, z: 0 } }]))
    const lines = between(Array.from({ length: 8_000 }, () => ['shape-0', 'shape-1'] as const))
    const large = on.freehandLoad({ nodes: round(5_000), edges: lines })
    expect(large).toEqual({ all: 250_000 + 8_000 * (8 + 2 * 18), shapes: 250_000, fills: 0 })
    const plan = on.freehandPlan({ shapeTheme: 'pen' }, large)
    expect(plan).toEqual({ passes: 1, every: false, hatch: false })
    expect([on.lineByHand(plan, 'roundedBox'), on.byHand(plan, 'connector'), on.byHand(plan, 'head')]).toEqual([true, false, false])
    expect(on.freehandPlan({ shapeTheme: 'pen' }, on.freehandLoad({ nodes: round(8_000), edges: {} }))).toEqual({ passes: 1, every: true, hatch: false })
    expect(on.freehandPlan({ shapeTheme: 'pen' }, on.freehandLoad({ nodes: round(8_001), edges: {} }))).toBeNull()
    expect(on.freehandLoad({ nodes: shapes(20_000, 'person'), edges: {} })).toEqual({ all: 1_600_000, shapes: 1_600_000, fills: 0 })
  })

  it.each<FreehandPlan>([
    { passes: 2, every: true, hatch: false },
    { passes: 1, every: true, hatch: false },
  ])('under the plan %j the outline of eleven kinds, the line and the dashes of a zone, the line of a connector, an arrowhead and the edges of eight kinds in 3D are by hand, and nothing else is: not the outline of a pipe', async (plan) => {
    const on = await theOnePlace()
    expect(KINDS.filter((kind) => on.byHand(plan, 'outline', kind))).toEqual(KINDS.filter((kind) => OUTLINED.includes(kind)))
    expect(KINDS.filter((kind) => on.byHand(plan, 'outline', kind))).toHaveLength(11)
    expect(on.byHand(plan, 'outline', 'pipe')).toBe(false)
    expect(on.byHand(plan, 'outline')).toBe(false)
    expect(on.byHand(plan, 'outline', 'constructor' as ShapeKind)).toBe(false)
    expect([undefined, ...KINDS].map((kind) => on.byHand(plan, 'zone', kind)).filter((answer) => !answer)).toEqual([])
    // The line of a connector has no kind: it is by hand whatever kind is named with it.
    expect([undefined, ...KINDS].map((kind) => on.byHand(plan, 'connector', kind)).filter(Boolean)).toHaveLength(KINDS.length + 1)
    expect([undefined, ...KINDS].map((kind) => on.byHand(plan, 'head', kind)).filter(Boolean)).toHaveLength(KINDS.length + 1)
    expect([undefined, ...KINDS].map((kind) => on.byHand(plan, 'dashes', kind)).filter(Boolean)).toHaveLength(KINDS.length + 1)
    expect(KINDS.filter((kind) => on.byHand(plan, 'edges', kind))).toEqual(KINDS.filter((kind) => WIRED.includes(kind)))
    expect(KINDS.filter((kind) => on.byHand(plan, 'edges', kind))).toHaveLength(8)
    expect(on.byHand(plan, 'edges', 'zone')).toBe(false)
    expect(on.byHand(plan, 'edges')).toBe(false)
    expect(on.byHand(plan, 'edges', 'constructor' as ShapeKind)).toBe(false)
    // A name is by hand on every kind but a note.
    expect([undefined, ...KINDS].filter((kind) => !on.byHand(plan, 'names', kind))).toEqual(['note'])
    expect([undefined, ...KINDS].filter((kind) => on.byHand(plan, 'hatch', kind))).toEqual([])
  })

  it('the foot and the uprights of a shape weigh nothing in the load, and over the most that a drawing weighs with every line by hand they are exact', async () => {
    const on = await theOnePlace()
    const round = shapes(8_000, 'roundedBox')
    const atTheMost = on.freehandLoad({ nodes: round, edges: {} })
    const over = on.freehandLoad({ nodes: round, edges: connectors(1) })
    expect([atTheMost.all, over.all]).toEqual([FREEHAND_MOST, FREEHAND_MOST + 8])
    const [every, notEvery] = [atTheMost, over].map((load) => on.freehandPlan({ shapeTheme: 'pen' }, load))
    expect([every?.every, notEvery?.every]).toEqual([true, false])
    expect(WIRED.map((kind) => on.byHand(every, 'edges', kind)).filter((answer) => !answer)).toEqual([])
    expect(KINDS.filter((kind) => on.byHand(notEvery, 'edges', kind))).toEqual([])
    // Nothing else moves at that bound for a shape: its outline keeps its one pass.
    expect(on.lineByHand(notEvery, 'roundedBox')).toBe(true)
  })

  it('under a plan that does not say every line, the outlines, the solid line of a zone and the names stay by hand, and the dashes of a zone, the line of a connector and an arrowhead are exact', async () => {
    const on = await theOnePlace()
    const plan: FreehandPlan = { passes: 1, every: false, hatch: false }
    expect(PARTS.filter((part) => [undefined, ...KINDS].some((kind) => on.byHand(plan, part, kind)))).toEqual(['outline', 'zone', 'names'])
    expect(KINDS.filter((kind) => on.byHand(plan, 'outline', kind))).toEqual(KINDS.filter((kind) => OUTLINED.includes(kind)))
    expect(KINDS.filter((kind) => on.lineByHand(plan, kind))).toEqual(KINDS.filter((kind) => OUTLINED.includes(kind) || kind === 'zone'))
    expect((['dashed', 'dotted'] as const).map((dash) => on.lineByHand(plan, 'zone', dash))).toEqual([false, false])
    expect((['dashed', 'dotted'] as const).map((dash) => on.lineByHand({ ...plan, every: true }, 'zone', dash))).toEqual([true, true])
    // A dash that another kind says is not the dash of a zone: its border is asked as before.
    expect(on.lineByHand(plan, 'box', 'dashed')).toBe(true)
  })

  it('the corner brackets of a zone are never drawn by hand, under any plan, and the solid line of a zone is as before', async () => {
    const on = await theOnePlace()
    const plans: FreehandPlan[] = [
      { passes: 2, every: true, hatch: true },
      { passes: 1, every: true, hatch: false },
      { passes: 1, every: false, hatch: false },
    ]
    for (const plan of plans) {
      expect(on.lineByHand(plan, 'zone', BRACKETS)).toBe(false)
      expect(on.lineByHand(plan, 'zone')).toBe(true)
      // A frame that another kind is asked with is not the frame of a zone: its border is asked as before.
      expect(on.lineByHand(plan, 'box', BRACKETS)).toBe(true)
    }
    expect(on.lineByHand(null, 'zone', BRACKETS)).toBe(false)
  })

  it('the line round a shape is by hand for those eleven kinds and for a zone, and never without a plan', async () => {
    const on = await theOnePlace()
    const plan: FreehandPlan = { passes: 2, every: true, hatch: false }
    expect(KINDS.filter((kind) => on.lineByHand(plan, kind))).toEqual(KINDS.filter((kind) => OUTLINED.includes(kind) || kind === 'zone'))
    expect(KINDS.filter((kind) => on.lineByHand(null, kind))).toEqual([])
  })
})

describe('the names of a drawing by the pen', () => {
  const PLAN: FreehandPlan = { passes: 2, every: true, hatch: true }
  const TEXT: NameText = { words: 'Proof box', kind: 'roundedBox', inks: false, size: 15 }
  const sign = (code: number): string => String.fromCharCode(code)

  /** What is asked of the reasons: the part taken as yes, a plan, no weight and a plain name, but for what is given. */
  interface Given {
    part?: boolean
    plan?: FreehandPlan | null
    names?: number
    text?: Partial<NameText>
  }
  const reasonOf = (given: Given): UsualLetters | null => usualLetters(given.part ?? true, given.plan === undefined ? PLAN : given.plan, given.names ?? 0, { ...TEXT, ...given.text })

  /** Each reason with what makes it alone, in the rank of the one place. */
  const REASONS: ReadonlyArray<readonly [UsualLetters, Given]> = [
    ['part', { part: false }],
    ['plan', { plan: null }],
    ['weight', { names: FREEHAND_NAMES + 1 }],
    ['mono', { text: { font: 'mono' } }],
    ['note', { text: { kind: 'note' } }],
    ['line', { text: { line: true } }],
    ['inks', { text: { inks: true } }],
    ['long', { text: { words: 'ab\n'.repeat(FREEHAND_NAME_LINES) } }],
    ['signs', { text: { words: `Caf${sign(1488)}` } }],
    ['small', { text: { size: FREEHAND_NAME_SIZE - 0.01 } }],
  ]

  /** The cubics that the pen lays for words, a line feed ending a line. */
  function cubicsOf(words: string): number {
    const laid = penWords(words.split('\n'), 15, 'regular', 'shape-1|name', bundledAdvance) ?? []
    return laid.reduce((sum, line) => sum + line.cubics.length / CUBIC, 0)
  }

  const named = (labels: readonly unknown[], kind: ShapeKind = 'box'): Record<ID, NodeItem> => Object.fromEntries(labels.map((label, k) => [`shape-${k}`, { id: `shape-${k}`, kind, label } as NodeItem]))
  const labelled = (labels: readonly unknown[]): Record<ID, EdgeItem> => Object.fromEntries(labels.map((label, k) => [`line-${k}`, { id: `line-${k}`, label } as EdgeItem]))

  it('names are a part by hand for every kind but a note, asked before any plan, and for a kind no plan says otherwise', () => {
    const kinds = [undefined, ...KINDS]
    expect(kinds.filter((kind) => !namesByHand(kind))).toEqual(['note'])
    expect(kinds.filter((kind) => byHand(PLAN, 'names', kind) !== namesByHand(kind))).toEqual([])
    expect(kinds.filter((kind) => !nameByHand(PLAN, 0, { ...TEXT, kind }))).toEqual(['note'])
    expect(kinds.filter((kind) => byHand(null, 'names', kind))).toEqual([])
  })

  it('says the pen for a name with no reason for the usual letters and for no other: under every shipped set and load, for every kind, font, ink, size and name', () => {
    const loads = [weighing(0), weighing(FREEHAND_FULL), weighing(FREEHAND_FULL + 1), weighing(FREEHAND_MOST), weighing(FREEHAND_MOST + 1), weighing(FREEHAND_MOST + 1, FREEHAND_MOST + 1)]
    const plans = SHIPPED_SETS.flatMap((set) => loads.map((load) => freehandPlan({ shapeTheme: set.id }, load)))
    expect(plans.filter((plan) => plan !== null).length).toBeGreaterThanOrEqual(loads.length - 1)
    const weights = [0, FREEHAND_NAMES, FREEHAND_NAMES + 1]
    const fonts: (ShapeFont | undefined)[] = [undefined, 'mono']
    const sizes = [6, 9, 10, 11, 13, 15, 22, 40]
    const words = ['Mixer', 'Proof box', 'Oven 3', 'Cooling tunnel no. 4', 'Weigh and label\nevery tray', 'Pack & ship', 'Night baker', 'Timer: 45 min', 'dough', 'by 6 am', '', `Caf${sign(233)}`, `Caf${sign(1488)}`]
    let asked = 0
    let byThePen = 0
    const wrong: string[] = []
    for (const plan of plans) for (const names of weights) for (const kind of [undefined, ...KINDS]) for (const font of fonts) for (const inks of [false, true]) for (const size of sizes) for (const name of words) {
      asked++
      const usual = plan === null || names > FREEHAND_NAMES || kind === 'note' || font === 'mono' || inks || size < 12 || name.endsWith(sign(1488))
      const answer = nameByHand(plan, names, { words: name, kind, font, inks, size })
      if (answer) byThePen++
      if (answer === usual) wrong.push([kind, font, inks, size, name].join(' '))
    }
    expect(asked).toBe(plans.length * weights.length * (KINDS.length + 1) * fonts.length * 2 * sizes.length * words.length)
    expect(wrong).toEqual([])
    expect(byThePen).toBeGreaterThan(0)
  })

  it('names each reason for the usual letters alone, the first in the rank where two meet, and none where the pen writes', () => {
    expect(reasonOf({})).toBeNull()
    expect(REASONS.map(([, given]) => reasonOf(given))).toEqual(REASONS.map(([reason]) => reason))
    for (let first = 0; first < REASONS.length; first++) {
      for (let second = first + 1; second < REASONS.length; second++) {
        const [one, other] = [REASONS[first][1], REASONS[second][1]]
        // Two reasons that are both in the words meet in one name: the words of the one, then those of the other.
        const words = one.text?.words !== undefined && other.text?.words !== undefined ? { words: one.text.words + other.text.words } : null
        const both: Given = { ...one, ...other, text: { ...one.text, ...other.text, ...words } }
        expect(reasonOf(both), `${REASONS[first][0]} and ${REASONS[second][0]}`).toBe(REASONS[first][0])
      }
    }
  })

  it('takes the monospace font as a reason on every kind of shape and on a connector', () => {
    expect([undefined, ...KINDS].filter((kind) => kind !== 'note').map((kind) => reasonOf({ text: { kind, font: 'mono' } }))).toEqual(KINDS.map(() => 'mono'))
  })

  it('lets the pen write at the most that names weigh, and keeps the usual letters for every name of the drawing one cubic over it', () => {
    expect(reasonOf({ names: FREEHAND_NAMES })).toBeNull()
    expect(['Mixer', 'Oven 3', 'a', ''].map((words) => reasonOf({ names: FREEHAND_NAMES + 1, text: { words } }))).toEqual(['weight', 'weight', 'weight', 'weight'])
    expect(reasonOf({ names: Number.NaN })).toBe('weight')
  })

  it('lets the pen write at the least size, and not just under it', () => {
    expect(FREEHAND_NAME_SIZE).toBe(12)
    expect([9, 10, 11, 11.99, 12, 13, 15].map((size) => reasonOf({ text: { size } }))).toEqual(['small', 'small', 'small', 'small', null, null, null])
    expect(reasonOf({ text: { size: FREEHAND_NAME_SIZE } })).toBeNull()
    expect(reasonOf({ text: { size: FREEHAND_NAME_SIZE - 0.001 } })).toBe('small')
    expect(reasonOf({ text: { size: Number.NaN } })).toBe('small')
  })

  it.each([
    ['a mark that comes after its letter as a sign of its own', 769],
    ['a tab', 9],
    ['a no-break space', 160],
    ['a letter of another writing', 1488],
    ['half of a pair', 55357],
  ])('keeps the usual letters for a name with %s', (_, code) => {
    expect(reasonOf({ text: { words: `Oven${sign(code)}3` } })).toBe('signs')
  })

  it('reads a line feed as the end of a line, and lets the pen write a name of as many inked signs as it lays in a name', () => {
    expect(reasonOf({ text: { words: 'Weigh and label\nevery tray\n' } })).toBeNull()
    expect(reasonOf({ text: { words: 'a'.repeat(PEN_LETTERS.signs) } })).toBeNull()
    expect(reasonOf({ text: { words: 'a'.repeat(PEN_LETTERS.signs + 1) } })).toBe('long')
  })

  it('keeps the usual letters for a name of one sign more than the pen lays in a name, counted with its spaces and line feeds', () => {
    const most = `${'ab cd ef \n'.repeat(PEN_LETTERS.signs / 10 - 1)}ab cd efgh`
    expect(most).toHaveLength(PEN_LETTERS.signs)
    expect(reasonOf({ text: { words: most } })).toBeNull()
    expect([' ', '\n', 'a'].map((one) => reasonOf({ text: { words: most + one } }))).toEqual(['long', 'long', 'long'])
  })

  it('lets the pen write a name of the most lines, and keeps the usual letters for a name of one line more, its last line empty or not', () => {
    const lines = (count: number): string => Array.from({ length: count }, () => 'ab').join('\n')
    expect(reasonOf({ text: { words: lines(FREEHAND_NAME_LINES) } })).toBeNull()
    expect([lines(FREEHAND_NAME_LINES + 1), `${lines(FREEHAND_NAME_LINES)}\n`].map((words) => reasonOf({ text: { words } }))).toEqual(['long', 'long'])
  })

  it('splits a name that is too long nowhere: a label of 100,000 line feeds and one of 41 short lines make 0 lists of lines, for the reasons and for the weight', () => {
    const feeds = '\n'.repeat(100_000)
    const short = 'ab\n'.repeat(FREEHAND_NAME_LINES)
    // The signs of the rows are read from the table of the pen before anything is counted.
    const signs = cubicsOf('ab')
    const split = vi.spyOn(String.prototype, 'split')
    const reasons = [feeds, short].map((words) => reasonOf({ text: { words } }))
    const weight = freehandNames({ nodes: named([feeds, short]), edges: labelled([feeds, short]) })
    const lists = split.mock.calls.length
    reasonOf({})
    const listsOfAName = split.mock.calls.length - lists
    split.mockRestore()
    expect([reasons, weight, lists, listsOfAName]).toEqual([['long', 'long'], 2 * FREEHAND_NAME_LINES * signs, 0, 1])
  })

  it('lets the pen write a name with accents, quotation marks, a dash or a degree sign', () => {
    // An e with an acute accent, a u with two dots, a sharp s, an o with a stroke; then the signs of a text.
    expect([233, 252, 223, 248, 8217, 8220, 8221, 8211, 8212, 8230, 183, 176].filter((code) => reasonOf({ text: { words: `Oven${sign(code)}3` } }) !== null)).toEqual([])
  })

  it('reads a letter and the accent after it as one sign: the pen writes the name, which weighs what the name of one sign weighs', () => {
    const whole = `Caf${sign(233)} M${sign(252)}ller`
    const apart = whole.normalize('NFD')
    expect(apart.length).toBe(whole.length + 2)
    expect(reasonOf({ text: { words: apart } })).toBeNull()
    expect(reasonOf({ text: { words: sign(233).normalize('NFD').repeat(PEN_LETTERS.signs) } })).toBeNull()
    expect(reasonOf({ text: { words: `Ove${sign(770)}${sign(769)}n` } })).toBe('signs')
    expect(freehandNames({ nodes: named([apart]), edges: labelled([apart]) })).toBe(2 * cubicsOf(whole))
  })

  /** Signs that are drawn as nothing or taken off the ends of a name: white space of every width, marks of direction and of joining. */
  const UNSEEN = [9, 10, 11, 12, 13, 32, 133, 160, 173, 5760, 8192, 8193, 8194, 8195, 8202, 8203, 8204, 8205, 8206, 8232, 8233, 8239, 8287, 8288, 12288, 65038, 65039, 65279, 6158]

  it('weighs a name of the most signs the same with one unseen sign before it, after it or inside it: 87 such names, 2,000 of each, are over the most that names weigh', () => {
    const most = 'w'.repeat(PEN_LETTERS.signs)
    const whole = cubicsOf(most)
    const labels = UNSEEN.flatMap((code) => [sign(code) + most, most + sign(code), most.slice(0, 80) + sign(code) + most.slice(80)])
    expect(labels).toHaveLength(87)
    expect(labels.filter((label) => freehandNames({ nodes: named([label]), edges: {} }) !== whole)).toEqual([])
    const drawing = labels.map((label) => freehandNames({ nodes: named(Array.from({ length: 2000 }, () => label)), edges: {} }))
    expect(drawing.filter((names) => reasonOf({ names }) !== 'weight')).toEqual([])
  })

  it('weighs every sign that the pen writes and no other, in one walk: 6,000 seeded labels with strangers among their signs never weigh under what the pen lays for their signs', () => {
    let seed = 20261227
    const next = (): number => (seed = (seed * 1103515245 + 12345) % 2147483648)
    const strangers = [...UNSEEN, 233, 223, 8212, 1488, 8594]
    let under = 0
    for (let k = 0; k < 6000; k++) {
      let label = ''
      const length = 1 + (next() % 24)
      for (let at = 0; at < length; at++) label += next() % 5 === 0 ? sign(strangers[next() % strangers.length]) : sign(33 + (next() % 94))
      const written = [...label].filter((one) => penSteps(one.charCodeAt(0)) > 0).join('')
      if (freehandNames({ nodes: named([label]), edges: {} }) < cubicsOf(written)) under++
    }
    expect(under).toBe(0)
  })

  it('weighs the labels of shapes and of connectors by the cubics of their signs, whether or not they are shown', () => {
    const weight = cubicsOf('Oven 3') + cubicsOf('Proof\nbox') + cubicsOf('hot')
    expect(cubicsOf('hot')).toBeGreaterThan(0)
    expect(freehandNames({ nodes: named(['Oven 3', 'Proof\nbox']), edges: labelled(['hot']) })).toBe(weight)
    const hidden = Object.fromEntries(Object.entries(named(['Oven 3', 'Proof\nbox'])).map(([id, shape]) => [id, { ...shape, hidden: true } as NodeItem]))
    expect(freehandNames({ nodes: hidden, edges: labelled(['hot']) })).toBe(weight)
  })

  it('weighs nought for a shape that is drawn with a line of a link or of an id under its name, as the file keeps it and with its name as it is drawn', () => {
    const box = named(['Oven 3'])
    const linked = { id: 'linked', kind: 'box', label: 'Oven plan', concept: LINKED_DIAGRAM_CONCEPT, linkedDiagram: 'ovens.superglass.json' } as NodeItem
    const kept = { ...box, linked }
    const drawn = { ...box, linked: { ...linked, label: 'Oven plan\nAll the ovens of the town' } }
    expect([kept, drawn].map((nodes) => freehandNames({ nodes, edges: {} }))).toEqual([cubicsOf('Oven 3'), cubicsOf('Oven 3')])
  })

  it('weighs nought for a label that is no text, for a note and for a name that the pen does not lay, and counts a shape whose id is a name of every object', () => {
    expect(freehandNames({ nodes: named([undefined, null, 7, ['Oven'], { length: 4 }]), edges: labelled([undefined, 7]) })).toBe(0)
    expect(freehandNames({ nodes: named(['Oven 3'], 'note'), edges: {} })).toBe(0)
    expect(freehandNames({ nodes: named(['a'.repeat(PEN_LETTERS.signs + 1)]), edges: {} })).toBe(0)
    // A name with a sign that the pen does not write stays printed and weighs the signs that it does write: never under what is laid.
    expect(freehandNames({ nodes: named([`Caf${sign(1488)}`]), edges: {} })).toBe(cubicsOf('Caf'))
    expect(freehandNames({ nodes: named([`Caf${sign(233)}`]), edges: {} })).toBe(cubicsOf(`Caf${sign(233)}`))
    const odd = { ['__proto__']: { id: '__proto__', kind: 'box', label: 'hot' }, constructor: { id: 'constructor', kind: 'box', label: 'hot' } } as unknown as Record<ID, NodeItem>
    expect(Object.keys(odd)).toHaveLength(2)
    expect(freehandNames({ nodes: odd, edges: {} })).toBe(2 * cubicsOf('hot'))
  })

  it('weighs a bar of a Sankey by the words that lie beside it: the first line of its name and its amount, each once', () => {
    const doc = budget()
    const { nodes, edges } = doc
    doc.sankeys!.sk1.unit = 'kg'
    const amounts = ['80 kg', '20 kg', '100 kg', '30 kg', '10 kg', '15 kg', '25 kg', '15 kg', '5 kg']
    const labels = Object.keys(nodes)
    const all = [...labels, ...amounts].reduce((sum, words) => sum + cubicsOf(words), 0)
    expect(freehandNames(doc)).toBe(all)
    // The same shapes and connectors without the record of the Sankey are plain ones, and are asked anew.
    expect(freehandNames({ nodes, edges })).toBe(labels.reduce((sum, words) => sum + cubicsOf(words), 0))
    const Rent = (label: string): Record<ID, NodeItem> => ({ ...nodes, Rent: { ...nodes.Rent, label } })
    expect(freehandNames({ ...doc, nodes: Rent('\n Rent\nof the whole house') })).toBe(all)
    // Words of any length lie beside a bar, cut: as many signs as the pen lays weigh.
    expect(freehandNames({ ...doc, nodes: Rent('l'.repeat(5000)) })).toBe(all - cubicsOf('Rent') + cubicsOf('l'.repeat(PEN_LETTERS.signs)))
    const linked = { ...nodes, Rent: { ...nodes.Rent, concept: LINKED_DIAGRAM_CONCEPT, linkedDiagram: 'rent.superglass.json' } }
    expect(freehandNames({ ...doc, nodes: linked })).toBe(all)
  })

  it('weighs 20,000 shapes in one walk, and walks nothing when it is asked again with the same tables', () => {
    const boxes = counted(named(Array.from({ length: 20_000 }, () => 'Weigh and label')))
    const lines = counted(labelled(['hot']))
    const first = freehandNames({ nodes: boxes.table, edges: lines.table })
    expect(first).toBe(20_000 * cubicsOf('Weigh and label') + cubicsOf('hot'))
    expect([boxes.walks(), lines.walks()]).toEqual([1, 1])
    expect(freehandNames({ nodes: boxes.table, edges: lines.table })).toBe(first)
    expect([boxes.walks(), lines.walks()]).toEqual([1, 1])
    expect(freehandNames({ nodes: boxes.table, edges: {} })).toBe(first - cubicsOf('hot'))
    expect(boxes.walks()).toBe(2)
  })

  it('keeps 2,000 names of twelve letters of the mean weight under the most that names weigh, and not 20,000', () => {
    // Twelve small letters of the mean weight: four cubics a letter.
    const twelve = 'proofcabinet'
    expect([twelve.length, freehandNames({ nodes: named([twelve]), edges: {} })]).toEqual([12, 48])
    expect(freehandNames({ nodes: named(Array.from({ length: 2_000 }, () => twelve)), edges: {} })).toBeLessThanOrEqual(FREEHAND_NAMES)
    expect(freehandNames({ nodes: named(Array.from({ length: 20_000 }, () => twelve)), edges: {} })).toBeGreaterThan(FREEHAND_NAMES)
  })

  it('leaves the load and the plan of a drawing with 20,000 long names as they are without a name', () => {
    const long = 'Weigh and label every tray of the night shift'
    const bare = shapes(20_000, 'box')
    const lines = connectors(100)
    const withNames = {
      nodes: Object.fromEntries(Object.entries(bare).map(([id, shape]) => [id, { ...shape, label: long }])),
      edges: Object.fromEntries(Object.entries(lines).map(([id, line]) => [id, { ...line, label: long }])),
    }
    expect(freehandNames(withNames)).toBeGreaterThan(FREEHAND_NAMES)
    const loads = [freehandLoad({ nodes: bare, edges: lines }), freehandLoad(withNames)]
    expect(loads[1]).toEqual(loads[0])
    expect(loads[0].all).toBeGreaterThan(0)
    for (const set of SHIPPED_SETS) expect(freehandPlan({ shapeTheme: set.id }, loads[1])).toEqual(freehandPlan({ shapeTheme: set.id }, loads[0]))
  })

  it('never gives the pen a name that the pen refuses: a thousand seeded names', () => {
    const next = chance(seedOf('a thousand names for the pen and the one place'))
    const held = [...Array.from({ length: 95 }, (_, k) => 32 + k), 32, 32, 32, 10, 10]
    const pools = [held, [...held, 233, 223, 8212, 9, 160, 1488]]
    let given = 0
    let refused = 0
    for (let name = 0; name < 1000; name++) {
      const pool = pools[name % 2]
      const length = Math.floor(next() * (name % 5 === 0 ? 2 * PEN_LETTERS.signs : 30))
      const words = Array.from({ length }, () => sign(pool[Math.floor(next() * pool.length)])).join('')
      if (reasonOf({ text: { words, kind: undefined } }) !== null) continue
      given++
      if (penWords(words.split('\n'), 15, 'regular', `shape-${name}|name`, bundledAdvance) === null) refused++
    }
    expect(given).toBeGreaterThan(300)
    expect(given).toBeLessThan(1000)
    expect(refused).toBe(0)
  })
})
