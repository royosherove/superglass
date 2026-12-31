import { describe, expect, it, vi } from 'vitest'
import type { AnchorSide, ArchDocument, EdgeItem, ID } from '../model/types'
import { searchSteps } from './path'
import { routeEdge } from './routing'
import type { KeptWays } from './routing'
import { bySearchAlone } from './testing/bySearchAlone'
import { MADE_DRAWINGS } from './testing/madeDrawings'
import { madeDrawing } from './testing/routesHeld'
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
function eachPair(doc: ArchDocument, id: ID, kept: KeptWays | null): Asked {
  const steps: number[] = []
  const { given: routes, searches } = searching(() => withEachPair(doc.edges[id]).map((edge) => {
    const before = searchSteps()
    const route = routeEdge(doc, edge, kept)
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
