import { describe, expect, it } from 'vitest'
import { searchSteps } from '../../geometry/path'
import { getRoutes } from '../../geometry/routing'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument, NodeItem } from '../../model/types'
import { CONNECTORS_BOUND, ROUTE_STEPS_BOUND, SHAPES_BOUND } from './stillBound'
import { routesPastTheBound, SLICE_STEPS } from './stillRoutes'

/**
 * The drawing that the weights of the bound were measured with (./stillBound.ts): shapes of 160 by 100 in rows
 * of fifty, 200 apart along a row and the rows 140 apart, every seventh a cylinder, and connectors that each
 * join a shape to another far along the rows. `shape` says what each is beyond that.
 */
function rowsOfFifty(
  shapes: number,
  connectors: number,
  shape: (index: number) => Partial<Parameters<typeof createNode>[0]> = () => ({}),
  connector: Partial<Parameters<typeof createEdge>[0]> = {},
): ArchDocument {
  const doc = createDocument('Made up')
  const layerId = doc.layers[0].id
  for (let index = 0; index < shapes; index++) {
    const node: NodeItem = createNode({
      id: `n${index}`,
      layerId,
      kind: index % 7 === 0 ? 'cylinder' : 'roundedBox',
      x: (index % 50) * 200,
      z: Math.floor(index / 50) * 140,
      label: `S${index}`,
      size: { width: 160, depth: 100, height: 28 },
      ...shape(index),
    })
    doc.nodes[node.id] = node
  }
  for (let index = 0; index < connectors; index++) {
    doc.edges[`e${index}`] = createEdge({ id: `e${index}`, source: `n${index % shapes}`, target: `n${(index * 7 + 1) % shapes}`, ...connector })
  }
  return doc
}

/**
 * Shapes strewn close by a rule with a seed, of mixed sizes, every third turned, and connectors between any
 * two of them, some with a side put on at one end or at both: the same drawing for the same seed.
 */
function strewn(seed: number, shapes: number, connectors: number): ArchDocument {
  let state = seed
  const next = (): number => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
  const doc = rowsOfFifty(shapes, 0, (index) => ({
    x: Math.round(next() * 40) * 60,
    z: Math.round(next() * 24) * 50,
    size: { width: 80 + Math.round(next() * 6) * 20, depth: 60 + Math.round(next() * 4) * 20, height: 28 },
    rotation: index % 3 === 0 ? Math.round(next() * 23) * 15 : 0,
  }))
  for (let index = 0; index < connectors; index++) {
    const [from, to] = [Math.floor(next() * shapes), Math.floor(next() * shapes)]
    doc.edges[`e${index}`] = createEdge({
      id: `e${index}`,
      source: `n${from}`,
      target: `n${to === from ? (from + 1) % shapes : to}`,
      ...(index % 5 === 0 ? { sourceSide: (['n', 'e', 's', 'w'] as const)[index % 4] } : {}),
      ...(index % 7 === 0 ? { targetSide: (['w', 's', 'e', 'n'] as const)[index % 4] } : {}),
    })
  }
  return doc
}

/** The search steps that `run` took. */
async function stepsOf(run: () => unknown): Promise<number> {
  const before = searchSteps()
  await run()
  return searchSteps() - before
}

/** A way to hand the thread back that hands nothing back and writes down the steps of each piece of the work between two of its calls. */
function pieces(): { handBack: () => Promise<void>; steps: () => number[] } {
  const taken: number[] = []
  let last = searchSteps()
  const mark = (): void => {
    taken.push(searchSteps() - last)
    last = searchSteps()
  }
  return {
    handBack: () => Promise.resolve(mark()),
    steps: () => {
      mark()
      return taken
    },
  }
}

/** Every route of a drawing as text: each number of each route. */
const written = (doc: ArchDocument): string => JSON.stringify([...getRoutes(doc).entries()])

/** No connector of the rows of this file takes as many steps as this to find its sides: what their work may run past a bound by. */
const ONE_CONNECTOR = 5_000_000

describe('the routes of the still stage', () => {
  it('are worked out within the bound for the plain drawing of the budget, in no more steps than on 20 December 2026, and the stage that asks for them afterwards takes no step more', async () => {
    const plain = rowsOfFifty(SHAPES_BOUND, CONNECTORS_BOUND)
    let past = true
    const took = await stepsOf(async () => (past = await routesPastTheBound(plain)))
    expect(past).toBe(false)
    // A router that takes more steps for this drawing brings a page that shows today nearer to one that does not.
    expect([took > 0, took <= 14_500_000], `${took} steps`).toEqual([true, true])
    expect(await stepsOf(() => getRoutes(plain))).toBe(0)
  })

  it('hands the thread back after each slice: no piece of the work on the plain drawing of the budget takes more than a slice and one connector, but the last, which lays the connectors beside one another', async () => {
    const { handBack, steps } = pieces()
    expect(await routesPastTheBound(rowsOfFifty(SHAPES_BOUND, CONNECTORS_BOUND), ROUTE_STEPS_BOUND, handBack)).toBe(false)
    const taken = steps()
    const last = taken.pop() as number
    expect([taken.length >= 20, Math.max(...taken) <= SLICE_STEPS + 100_000, last <= 2_000_000], `${taken.length} slices, the longest of ${Math.max(...taken)} steps, the last piece of ${last}`).toEqual([true, true, true])
  })

  it.each([
    ['some of them turned', (index: number) => (index % 7 === 3 && index < 700 ? { rotation: (index * 17) % 360 || 17 } : {})],
    ['their names under them', () => ({ kind: 'person' as const })],
  ])('are past the bound for rows whose shapes leave connectors no lane between them (%s): the work ends within the steps of one connector, and no piece of it took more than a slice and one connector', async (_what, shape) => {
    const { handBack, steps } = pieces()
    let past = false
    const took = await stepsOf(async () => (past = await routesPastTheBound(rowsOfFifty(SHAPES_BOUND, CONNECTORS_BOUND, shape), ROUTE_STEPS_BOUND, handBack)))
    expect(past).toBe(true)
    expect([took > ROUTE_STEPS_BOUND, took <= ROUTE_STEPS_BOUND + ONE_CONNECTOR], `${took} steps`).toEqual([true, true])
    expect(Math.max(...steps())).toBeLessThanOrEqual(SLICE_STEPS + ONE_CONNECTOR)
  })

  it.each([
    ['plain rows', () => rowsOfFifty(300, 300)],
    ['rows with most shapes turned', () => rowsOfFifty(100, 100, (index) => ({ rotation: (index * 17) % 360 }))],
    ['rows with a few shapes turned', () => rowsOfFifty(300, 400, (index) => (index % 70 === 33 ? { rotation: 17 + index } : {}))],
    ['rows of persons', () => rowsOfFifty(100, 120, () => ({ kind: 'person' as const }))],
    ['rows with curved connectors', () => rowsOfFifty(200, 300, undefined, { routing: 'curved' })],
    ['shapes strewn close, some turned, with a side put on at some ends', () => strewn(57, 60, 90)],
  ])('are, worked out in slices, the routes that the router gives in one piece, to the last number: %s', async (_what, drawing) => {
    const [inSlices, inOnePiece] = [drawing(), drawing()]
    expect(await routesPastTheBound(inSlices, Infinity)).toBe(false)
    expect(written(inSlices)).toBe(written(inOnePiece))
  })

  it('counts the steps of its own diagram alone, and a diagram whose routes need no search is past no bound', async () => {
    // Two shapes side by side: the connector runs straight across, found without a search.
    const straight = rowsOfFifty(2, 1)
    expect([(await stepsOf(() => getRoutes(rowsOfFifty(60, 60)))) > 0, await routesPastTheBound(straight, 0)]).toEqual([true, false])
    // The same sixty with sixty, held against a bound of one step: its first search is past it.
    expect(await routesPastTheBound(rowsOfFifty(60, 60), 1)).toBe(true)
  })
})
