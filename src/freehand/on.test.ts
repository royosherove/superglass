import { afterEach, describe, expect, it, vi } from 'vitest'
import { SHIPPED_SETS } from '../art/shippedSets'
import type { EdgeItem, ID, NodeItem, ShapeDash, ShapeKind, Vec2 } from '../model/types'
import { FREEHAND_FULL, FREEHAND_MOST, byHand, freehandLoad, freehandPlan, freehandSet, linesOf, mostPieces, type FreehandLoad, type FreehandPlan, type Part } from './on'

/*
 * The one place that says whether the lines of a drawing are drawn by hand, and how many passes its size allows.
 */

const PARTS: readonly Part[] = ['outline', 'zone', 'dashes', 'connector', 'head', 'edges', 'hatch']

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

/** A load of so much in all, of which the shapes alone weigh so much. */
const weighing = (all: number, shapes = 0): FreehandLoad => ({ all, shapes })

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
    expect(freehandPlan({ shapeTheme }, weighing(FREEHAND_FULL))).toEqual({ passes: 2, every: true, hatch: false })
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
    expect(on.freehandPlan({ shapeTheme: 'pen' }, on.freehandLoad({ nodes, edges: connectors(15_000) }))).toEqual({ passes: 2, every: true, hatch: false })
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
  ])('a load of %d gets %i passes, every line by hand: %s, and no fill lines', async (load, passes, every) => {
    const on = await theOnePlace()
    expect(FREEHAND_MOST).toBe(400_000)
    expect(on.freehandPlan({ shapeTheme: 'quill' }, weighing(load))).toEqual({ passes, every, hatch: false })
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
    expect(large).toEqual({ all: 250_000 + 8_000 * (8 + 2 * 18), shapes: 250_000 })
    const plan = on.freehandPlan({ shapeTheme: 'pen' }, large)
    expect(plan).toEqual({ passes: 1, every: false, hatch: false })
    expect([on.lineByHand(plan, 'roundedBox'), on.byHand(plan, 'connector'), on.byHand(plan, 'head')]).toEqual([true, false, false])
    expect(on.freehandPlan({ shapeTheme: 'pen' }, on.freehandLoad({ nodes: round(8_000), edges: {} }))).toEqual({ passes: 1, every: true, hatch: false })
    expect(on.freehandPlan({ shapeTheme: 'pen' }, on.freehandLoad({ nodes: round(8_001), edges: {} }))).toBeNull()
    expect(on.freehandLoad({ nodes: shapes(20_000, 'person'), edges: {} })).toEqual({ all: 1_600_000, shapes: 1_600_000 })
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
    const others = PARTS.filter((part) => part !== 'outline' && part !== 'zone' && part !== 'dashes' && part !== 'connector' && part !== 'head' && part !== 'edges').flatMap((part) => [undefined, ...KINDS].map((kind) => on.byHand(plan, part, kind)))
    expect(others).toHaveLength(KINDS.length + 1)
    expect(others.filter(Boolean)).toEqual([])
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

  it('under a plan that does not say every line, the outlines and the solid line of a zone stay by hand, and the dashes of a zone, the line of a connector and an arrowhead are exact', async () => {
    const on = await theOnePlace()
    const plan: FreehandPlan = { passes: 1, every: false, hatch: false }
    expect(PARTS.filter((part) => [undefined, ...KINDS].some((kind) => on.byHand(plan, part, kind)))).toEqual(['outline', 'zone'])
    expect(KINDS.filter((kind) => on.byHand(plan, 'outline', kind))).toEqual(KINDS.filter((kind) => OUTLINED.includes(kind)))
    expect(KINDS.filter((kind) => on.lineByHand(plan, kind))).toEqual(KINDS.filter((kind) => OUTLINED.includes(kind) || kind === 'zone'))
    expect((['dashed', 'dotted'] as const).map((dash) => on.lineByHand(plan, 'zone', dash))).toEqual([false, false])
    expect((['dashed', 'dotted'] as const).map((dash) => on.lineByHand({ ...plan, every: true }, 'zone', dash))).toEqual([true, true])
    // A dash that another kind says is not the dash of a zone: its border is asked as before.
    expect(on.lineByHand(plan, 'box', 'dashed')).toBe(true)
  })

  it('the line round a shape is by hand for those eleven kinds and for a zone, and never without a plan', async () => {
    const on = await theOnePlace()
    const plan: FreehandPlan = { passes: 2, every: true, hatch: false }
    expect(KINDS.filter((kind) => on.lineByHand(plan, kind))).toEqual(KINDS.filter((kind) => OUTLINED.includes(kind) || kind === 'zone'))
    expect(KINDS.filter((kind) => on.lineByHand(null, kind))).toEqual([])
  })
})
