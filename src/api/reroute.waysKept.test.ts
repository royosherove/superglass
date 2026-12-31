import { describe, expect, it, vi } from 'vitest'
import { searching } from '../geometry/testing/waysCounted'
import { exampleCalled, exampleDocument } from '../samples/list'
import type { ArchDocument, ID } from '../model/types'
import { chooseSides } from './reroute'
import { crowded } from './testing/yard'

/**
 * A choosing of sides keeps the ways that the router found for one connector while it tries its 25 pairs of sides:
 * the sides and the work that it tells are those of a choosing that has each way searched again.
 *
 * The rows count searches and read no clock.
 */

vi.mock('../geometry/path', async (real) => (await import('../geometry/testing/waysCounted')).counted(await real()))
vi.mock('../geometry/routing', async (real) => (await import('../geometry/testing/waysCounted')).forgetful(await real()))

/** One choosing for every connector of `doc`, whose sides it sets. `forgets`: each way is searched again at every asking. */
function choosing(doc: ArchDocument, forgets = false, workAtMost?: number) {
  const told: number[] = []
  let left = 0
  const { given: changed, searches } = searching(() => chooseSides(doc, doc, undefined, (units) => told.push(units), workAtMost, (connectors) => (left = connectors)), forgets)
  return { answer: { changed, sides: Object.values(doc.edges).map(({ id, source, target }) => `${id} ${source.side} > ${target.side}`), told, left }, searches }
}

/** An example that comes with the app, with every side and bend point given up. */
function freed(id: ID): ArchDocument {
  const doc = structuredClone(exampleDocument(exampleCalled(id)!))
  for (const edge of Object.values(doc.edges)) {
    delete edge.waypoints
    edge.source.side = 'auto'
    edge.target.side = 'auto'
  }
  return doc
}

const DRAWINGS: ReadonlyArray<[string, () => ArchDocument]> = [
  ['a crowded yard', () => crowded(12, 60)],
  ['abstract-factory', () => freed('abstract-factory')],
  ['agent-platform-2027', () => freed('agent-platform-2027')],
]

describe('the ways that a choosing of sides keeps for a connector', () => {
  it.each(DRAWINGS)('leave the sides and the work told what they are, with fewer searches: %s', (_, make) => {
    const kept = choosing(make())
    const searched = choosing(make(), true)
    expect(kept.answer).toEqual(searched.answer)
    expect(kept.answer.changed.length).toBeGreaterThan(0)
    expect(kept.searches).toBeLessThan(searched.searches)
  })

  it('leave the place where a bound of work ends the choosing', () => {
    const kept = choosing(crowded(12, 60), false, 100_000)
    expect(kept.answer).toEqual(choosing(crowded(12, 60), true, 100_000).answer)
    expect(kept.answer.left).toBeGreaterThan(0)
  })

  it('counts a kept way as work: a crowded yard tells all that its searches take', () => {
    const { told, changed } = choosing(crowded(12, 24)).answer
    expect([told.reduce((sum, units) => sum + units, 0), told.length, changed.length]).toEqual([109_819, 500, 15])
  })
})
