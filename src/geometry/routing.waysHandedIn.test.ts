import { describe, expect, it, vi } from 'vitest'
import { createEdge } from '../model/defaults'
import type { AnchorSide, ArchDocument, EdgeItem, ID } from '../model/types'
import { searchSteps } from './path'
import { routeEdge } from './routing'
import type { KeptRoutes, KeptWays } from './routing'
import { bySearchAlone } from './testing/bySearchAlone'
import { MADE_DRAWINGS } from './testing/madeDrawings'
import { FIRST, madeDrawing, twoAndAThird } from './testing/routesHeld'
import { searching } from './testing/waysCounted'

/**
 * `routeEdge` with the ways of an earlier asking (`KeptWays`): whoever asks for one connector between many pairs of
 * sides has each way searched once, and is answered what it is answered without them, search steps and all.
 *
 * The rows count searches and their steps, and read no clock.
 */

vi.mock('./path', async (real) => (await import('./testing/waysCounted')).counted(await real()))

const SIDES: readonly AnchorSide[] = ['auto', 'n', 'e', 's', 'w']

/** The connector with each of the 25 pairs of sides, each a new object: none is the document's own. */
const withEachPair = (edge: EdgeItem): EdgeItem[] => SIDES.flatMap((from) => SIDES.map((to) => ({ ...edge, source: { ...edge.source, side: from }, target: { ...edge.target, side: to } })))

interface Asked {
  /** The answers as text, for a route holds functions. */
  routes: string[]
  /** The search steps that each asking told. */
  steps: number[]
  /** The searches that were made for all of them. */
  searches: number
}

/** Asks for the connector between each pair of its sides, one after the other. */
function eachPair(doc: ArchDocument, id: ID, kept: KeptWays | null, whole: KeptRoutes | null = null): Asked {
  const steps: number[] = []
  const { given: routes, searches } = searching(() => withEachPair(doc.edges[id]).map((edge) => {
    const before = searchSteps()
    const route = routeEdge(doc, edge, kept, whole)
    steps.push(searchSteps() - before)
    return JSON.stringify(route)
  }))
  return { routes, steps, searches }
}

const connectorsOf = (doc: ArchDocument): ID[] => Object.keys(doc.edges)

describe('a connector that is asked for between many pairs of sides, with the ways of the askings before', () => {
  it.each(MADE_DRAWINGS.map(({ name }) => name))('has the routes and the search steps of an asking without them, for every connector of %s', (name) => {
    const doc = madeDrawing(name)
    let [without, withThem] = [0, 0]
    // The first asking that walks lays out the lanes of the drawing for every later one, and tells those steps too.
    for (const id of connectorsOf(doc)) routeEdge(doc, { ...doc.edges[id] })
    for (const id of connectorsOf(doc)) {
      const alone = eachPair(doc, id, null)
      const kept = eachPair(doc, id, new Map())
      expect(kept.routes, id).toEqual(alone.routes)
      expect(kept.steps, id).toEqual(alone.steps)
      without += alone.searches
      withThem += kept.searches
    }
    expect(withThem, 'fewer searches').toBeLessThan(without)
  })

  it('searches nothing the second time, and tells the steps of the first time again', () => {
    const doc = madeDrawing('rows-with-fat-shapes')
    let told = 0
    for (const id of connectorsOf(doc)) {
      const kept: KeptWays = new Map()
      const first = eachPair(doc, id, kept)
      const again = eachPair(doc, id, kept)
      expect(first.searches, id).toBeGreaterThan(0)
      expect(again.searches, id).toBe(0)
      expect(again.steps, id).toEqual(first.steps)
      expect(again.routes, id).toEqual(first.routes)
      told += first.steps.reduce((sum, steps) => sum + steps, 0)
    }
    expect(told, 'the searches took steps').toBeGreaterThan(0)
  })

  it('does not search a way that is known again where more bends are allowed, and tells the steps of a search that allows them', () => {
    const doc = madeDrawing('rows-with-fat-shapes')
    const stepsOf = (run: () => unknown): number => {
      const before = searchSteps()
      run()
      return searchSteps() - before
    }
    bySearchAlone(() => {
      for (const id of connectorsOf(doc)) {
        const kept: KeptWays = new Map()
        // With both sides free a pair of them may take the bends by which it would still gain, and a side that is held may take any number.
        const [free] = withEachPair(doc.edges[id])
        const { sourceSide, targetSide } = routeEdge(doc, free, kept)!
        const held = { ...free, source: { ...free.source, side: sourceSide }, target: { ...free.target, side: targetSide } }
        const ask = (ways: KeptWays | null) => searching(() => JSON.stringify(routeEdge(doc, { ...held }, ways)))
        expect(ask(kept), id).toEqual({ given: ask(null).given, searches: 0 })
        expect(stepsOf(() => ask(kept)), id).toBe(stepsOf(() => ask(null)))
      }
    })
  })

  it('does not keep the way of the walk: a drawing in which connectors take it has the same routes with the ways and without', () => {
    const doc = madeDrawing('yard-with-one-gate')
    const walked = connectorsOf(doc).filter((id) => {
      const [free] = withEachPair(doc.edges[id])
      const searched = bySearchAlone(() => routeEdge(doc, { ...free }))
      return JSON.stringify(searched) !== JSON.stringify(routeEdge(doc, free))
    })
    expect(walked.length, 'connectors that take the way of the walk').toBeGreaterThan(0)
    for (const id of walked) {
      const kept: KeptWays = new Map()
      const twice = [eachPair(doc, id, kept).routes, eachPair(doc, id, kept).routes]
      const { routes } = eachPair(doc, id, null)
      expect(twice, id).toEqual([routes, routes])
    }
  })
})

describe('a connector that is asked for between the same pairs of sides again, with the routes of the askings before', () => {
  it.each(MADE_DRAWINGS.map(({ name }) => name))('has the routes and the search steps of an asking without them, from the first connector of a drawing that nobody routed yet: %s', (name) => {
    // Two drawings of their own: the first walk of each lays its lanes, and only the asking that did tells that.
    const [doc, same] = [madeDrawing(name), madeDrawing(name)]
    let again = 0
    for (const id of connectorsOf(doc).slice(0, 40)) {
      const [ways, routes]: [KeptWays, KeptRoutes] = [new Map(), new Map()]
      for (let round = 0; round < 2; round++) {
        const known = routes.size
        expect(eachPair(doc, id, ways, routes), id).toEqual({ ...eachPair(same, id, null), searches: expect.any(Number) })
        again += known
      }
    }
    expect(again, 'routes that were known at the second asking').toBeGreaterThan(0)
  })

  it('is given the very route of the asking before', () => {
    const doc = twoAndAThird('between')
    const routes: KeptRoutes = new Map()
    const held = (): EdgeItem => ({ ...doc.edges[FIRST], source: { ...doc.edges[FIRST].source, side: 'n' }, target: { ...doc.edges[FIRST].target, side: 's' } })
    expect(routeEdge(doc, held(), new Map(), routes)).toBe(routeEdge(doc, held(), new Map(), routes))
  })

  it('is routed anew where the sides taken at its free end are others', () => {
    let others = 0
    for (const third of ['between', 'aside'] as const) {
      const doc = twoAndAThird(third)
      for (const side of ['n', 'e', 's', 'w'] as const) {
        const free: EdgeItem = { ...doc.edges[FIRST], source: { ...doc.edges[FIRST].source, side } }
        const routes: KeptRoutes = new Map()
        const alone = routeEdge(doc, { ...free }, new Map(), routes)!
        // Another connector leaves the shape by the side that the free end took.
        const taken = { ...doc, edges: { ...doc.edges, other: createEdge({ id: 'other', source: 'b', target: 'm', sourceSide: alone.targetSide }) } }
        const beside = routeEdge(taken, { ...free }, new Map(), routes)!
        expect(JSON.stringify(beside), `${third} ${side}`).toBe(JSON.stringify(routeEdge(taken, { ...free })))
        if (beside.targetSide !== alone.targetSide) others++
      }
    }
    expect(others, 'free ends that take another side').toBeGreaterThan(0)
  })

  it('is routed anew with bend points, and where its text stands elsewhere along it', () => {
    const doc = twoAndAThird('aside', { label: 'bread' })
    const routes: KeptRoutes = new Map()
    const asked: EdgeItem[] = [{}, { waypoints: [{ x: 240, z: 300 }] }, { waypoints: [{ x: 240, z: -300 }] }, { labelAlong: 0.2 }].map((more) => ({ ...doc.edges[FIRST], ...more }))
    const given = asked.map((edge) => JSON.stringify(routeEdge(doc, edge, new Map(), routes)))
    expect(given).toEqual(asked.map((edge) => JSON.stringify(routeEdge(doc, { ...edge }))))
    expect(new Set(given).size).toBe(asked.length)
  })
})
