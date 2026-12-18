import { afterEach, describe, expect, it, vi } from 'vitest'
import { SHIPPED_SETS } from '../art/shippedSets'
import type { EdgeItem, ID, NodeItem, ShapeKind } from '../model/types'
import { FREEHAND_FULL, byHand, freehandLoad, freehandPlan, freehandSet, linesOf, type FreehandPlan, type Part } from './on'

/*
 * The one place that says whether the lines of a drawing are drawn by hand, and how many passes its size allows.
 */

const PARTS: readonly Part[] = ['outline', 'zone', 'connector', 'head', 'edges', 'hatch']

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
  ['person', 50],
  ['actor', 50],
  ['zone', 50],
  ['image', 50],
  ['note', 0],
  ['text', 0],
  ['art', 0],
]
const KINDS = WEIGHS.map(([kind]) => kind)
/** The kinds whose border the pen draws: the seven plain kinds, a can, a person, a standing figure and an image. A pipe is not one. */
const OUTLINED: readonly ShapeKind[] = ['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud', 'cylinder', 'person', 'actor', 'image']

function shapes(count: number, kind: ShapeKind): Record<ID, NodeItem> {
  return Object.fromEntries(Array.from({ length: count }, (_, k) => [`shape-${k}`, { id: `shape-${k}`, kind } as NodeItem]))
}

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
    expect(freehandLoad({ nodes: shapes(3, kind), edges: {} })).toBe(3 * weight)
  })

  it('every connector weighs 8', () => {
    expect(freehandLoad({ nodes: {}, edges: connectors(5) })).toBe(40)
  })

  it('an empty drawing weighs nought', () => {
    expect(freehandLoad({ nodes: {}, edges: {} })).toBe(0)
  })

  it('a note, a text and a picture shape weigh nought beside what does weigh', () => {
    const nodes = { ...shapes(4, 'box'), note: { id: 'note', kind: 'note' } as NodeItem, text: { id: 'text', kind: 'text' } as NodeItem, picture: { id: 'picture', kind: 'art' } as NodeItem }
    expect(freehandLoad({ nodes, edges: {} })).toBe(32)
  })

  it('a shape that is hidden weighs what it weighs shown: the weight is of the file', () => {
    const hidden = Object.fromEntries(Object.entries(shapes(10, 'hexagon')).map(([id, shape]) => [id, { ...shape, hidden: true, layerId: 'folded' } as NodeItem]))
    expect(freehandLoad({ nodes: hidden, edges: {} })).toBe(120)
  })

  it.each([['constructor'], ['toString'], ['__proto__'], ['star'], [''], [undefined], [7]])('a shape of the kind %j, which the table does not know, weighs nought and the sum stays a number', (kind) => {
    const nodes = { ...shapes(2, 'box'), odd: { id: 'odd', kind } as unknown as NodeItem }
    expect(freehandLoad({ nodes, edges: connectors(1) })).toBe(24)
  })

  it('2,000 boxes with 3,000 connectors weigh 40,000, a fifth of the budget', () => {
    expect(freehandLoad({ nodes: shapes(2_000, 'box'), edges: connectors(3_000) })).toBe(40_000)
    expect(FREEHAND_FULL).toBe(5 * 40_000)
  })

  it('10,000 boxes with 15,000 connectors weigh 200,000, the whole budget', () => {
    expect(freehandLoad({ nodes: shapes(10_000, 'box'), edges: connectors(15_000) })).toBe(200_000)
    expect(FREEHAND_FULL).toBe(200_000)
  })

  it('the largest file, 20,000 rounded boxes with 40,000 connectors, weighs 1,320,000', () => {
    expect(freehandLoad({ nodes: shapes(20_000, 'roundedBox'), edges: connectors(40_000) })).toBe(1_320_000)
  })

  it('asked again with the same two tables, the load is not reckoned again', () => {
    const nodes = counted(shapes(50, 'cloud'))
    const edges = counted(connectors(20))
    const first = freehandLoad({ nodes: nodes.table, edges: edges.table })
    expect([first, nodes.walks(), edges.walks()]).toEqual([2_660, 1, 1])
    for (let again = 0; again < 5; again++) expect(freehandLoad({ nodes: nodes.table, edges: edges.table })).toBe(2_660)
    expect([nodes.walks(), edges.walks()]).toEqual([1, 1])
  })

  it('the same shapes with another table of connectors are reckoned anew, and so is a copy of the same shapes', () => {
    const nodes = shapes(50, 'cloud')
    expect(freehandLoad({ nodes, edges: connectors(20) })).toBe(2_660)
    expect(freehandLoad({ nodes, edges: connectors(21) })).toBe(2_668)
    expect(freehandLoad({ nodes: { ...nodes, more: { id: 'more', kind: 'box' } as NodeItem }, edges: connectors(21) })).toBe(2_676)
    expect(freehandLoad({ nodes, edges: {} })).toBe(2_500)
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
    expect(freehandPlan({ shapeTheme }, 0)).toBeNull()
    expect(freehandPlan({ shapeTheme }, FREEHAND_FULL + 1)).toBeNull()
  })

  it('a drawing that says no set at all has exact lines', () => {
    expect(linesOf({} as { shapeTheme: string })).toBe('exact')
  })

  it('one shipped set is the set by hand: a drawing in it has a plan of two passes up to the whole budget and of one over it', () => {
    expect(SHIPPED_SETS.map((set) => set.id)).toContain(penned)
    const shapeTheme = penned!
    expect(linesOf({ shapeTheme })).toBe('freehand')
    expect(freehandPlan({ shapeTheme }, FREEHAND_FULL)).toEqual({ passes: 2, hatch: false })
    expect(freehandPlan({ shapeTheme }, FREEHAND_FULL + 1)).toEqual({ passes: 1, hatch: false })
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
    expect(on.freehandPlan({ shapeTheme: 'pen' }, on.freehandLoad({ nodes, edges: connectors(15_000) }))).toEqual({ passes: 2, hatch: false })
    expect(on.freehandPlan({ shapeTheme: 'pen' }, on.freehandLoad({ nodes, edges: connectors(15_001) }))).toEqual({ passes: 1, hatch: false })
  })

  it.each([
    [0, 2],
    [FREEHAND_FULL, 2],
    [FREEHAND_FULL + 1, 1],
    [1_320_000, 1],
    [Number.POSITIVE_INFINITY, 1],
    [Number.NaN, 1],
  ])('a load of %d gets %i passes and no fill lines', async (load, passes) => {
    const on = await theOnePlace()
    expect(on.freehandPlan({ shapeTheme: 'quill' }, load)).toEqual({ passes, hatch: false })
    expect(on.freehandPlan({ shapeTheme: 'ruler' }, load)).toBeNull()
  })

  it.each<FreehandPlan>([
    { passes: 2, hatch: false },
    { passes: 1, hatch: false },
  ])('under the plan %j the outline of eleven kinds and the line of a zone are by hand, and nothing else is: not the outline of a pipe', async (plan) => {
    const on = await theOnePlace()
    expect(KINDS.filter((kind) => on.byHand(plan, 'outline', kind))).toEqual(KINDS.filter((kind) => OUTLINED.includes(kind)))
    expect(KINDS.filter((kind) => on.byHand(plan, 'outline', kind))).toHaveLength(11)
    expect(on.byHand(plan, 'outline', 'pipe')).toBe(false)
    expect(on.byHand(plan, 'outline')).toBe(false)
    expect(on.byHand(plan, 'outline', 'constructor' as ShapeKind)).toBe(false)
    expect([undefined, ...KINDS].map((kind) => on.byHand(plan, 'zone', kind)).filter((answer) => !answer)).toEqual([])
    const others = PARTS.filter((part) => part !== 'outline' && part !== 'zone').flatMap((part) => [undefined, ...KINDS].map((kind) => on.byHand(plan, part, kind)))
    expect(others).toHaveLength(4 * (KINDS.length + 1))
    expect(others.filter(Boolean)).toEqual([])
  })

  it('the line round a shape is by hand for those eleven kinds and for a zone, never for a zone that says a dash, and never without a plan', async () => {
    const on = await theOnePlace()
    const plan: FreehandPlan = { passes: 2, hatch: false }
    expect(KINDS.filter((kind) => on.lineByHand(plan, kind))).toEqual(KINDS.filter((kind) => OUTLINED.includes(kind) || kind === 'zone'))
    expect((['dashed', 'dotted'] as const).map((dash) => on.lineByHand(plan, 'zone', dash))).toEqual([false, false])
    // A dash is a word of a zone alone: on any other kind it changes nothing.
    expect(on.lineByHand(plan, 'box', 'dashed')).toBe(true)
    expect(KINDS.filter((kind) => on.lineByHand(null, kind))).toEqual([])
  })
})
