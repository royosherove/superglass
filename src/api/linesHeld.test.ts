import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MADE_DRAWINGS } from '../geometry/testing/madeDrawings'
import { changed, madeDrawing } from '../geometry/testing/routesHeld'
import { seeded } from '../geometry/testing/sankeysByHand'
import { getRoutes } from '../geometry/routing'
import type { RoutedEdge } from '../geometry/routeTypes'
import type { AnchorSide, ArchDocument, EdgeItem } from '../model/types'
import { arrowOf } from './arrowsJoined'
import { legsOf } from './check'
import { cutsBetween, drawnConnectors, planLegs } from './connectorCrossings'
import { planTidy } from './connectorTidy'
import { holdLines } from './linesHeld'
import type { DrawnLine, LinesHeld } from './linesHeld'
import { crowded } from './testing/yard'

/**
 * The connectors of a drawing held against each other, with the reading before in hand: the answer is that of a
 * reading that holds every two of them, and only those that lie otherwise are held. The rows count and read no clock.
 */

vi.mock('./connectorCrossings', async (importOriginal) => {
  const real = await importOriginal<typeof import('./connectorCrossings')>()
  return { ...real, cutsBetween: vi.fn(real.cutsBetween) }
})

vi.mock('./linesHeld', async (importOriginal) => {
  const real = await importOriginal<typeof import('./linesHeld')>()
  return { ...real, holdLines: vi.fn(real.holdLines) }
})

beforeEach(() => void vi.mocked(cutsBetween).mockClear())

/** The connectors of a drawing as they are drawn, each an object that stands while its route does. */
function reader(): (doc: ArchDocument) => DrawnLine[] {
  const known = new WeakMap<RoutedEdge, DrawnLine>()
  return (doc) => {
    const routes = getRoutes(doc)
    return drawnConnectors(doc).map((edge) => {
      const route = routes.get(edge.id)!
      let line = known.get(route)
      if (line?.edge !== edge) {
        const [xs, zs] = [route.points.map(({ x }) => x), route.points.map(({ z }) => z)]
        const bounds = { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
        known.set(route, (line = { edge, legs: legsOf(route.points), plan: planLegs(route.points), arrow: arrowOf(edge, route.points, null), bounds }))
      }
      return line!
    })
  }
}

const SIDES: readonly AnchorSide[] = ['auto', 'n', 'e', 's', 'w']

describe('the connectors of a drawing held against each other, with the reading before', () => {
  it.each(MADE_DRAWINGS.map(({ name }) => name))('say what they say without it, while connectors are turned one after another and some are turned back: %s', (name) => {
    const linesOf = reader()
    const random = seeded(7)
    const first = madeDrawing(name)
    const ids = Object.keys(first.edges)
    const any = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]
    let doc = first
    let last: LinesHeld = holdLines(linesOf(doc), true, null)
    let said = 0
    for (let step = 0; step < 40; step++) {
      const id = any(ids)
      const turned = (edge: EdgeItem): EdgeItem => ({ ...edge, source: { ...edge.source, side: any(SIDES) }, target: { ...edge.target, side: any(SIDES) } })
      // Every third one goes back to where it was first.
      doc = changed(doc, id, (edge) => (step % 3 === 2 ? first.edges[id] : turned(edge)))
      const lines = linesOf(doc)
      const next = holdLines(lines, true, last)
      expect(next, `after ${step + 1} turns`).toEqual(holdLines(lines, true, null))
      said += next.pairs.length
      last = next
    }
    expect(said, 'connectors that say something to each other').toBeGreaterThan(0)
  })

  it('are held only where one of the two lies otherwise', () => {
    const linesOf = reader()
    const doc = madeDrawing('open-rows')
    const before = holdLines(linesOf(doc), true, null)
    const all = vi.mocked(cutsBetween).mock.calls.length
    vi.mocked(cutsBetween).mockClear()
    holdLines(linesOf(doc), true, before)
    expect(cutsBetween, 'the same drawing again').not.toHaveBeenCalled()
    const [id] = Object.keys(doc.edges)
    const after = linesOf(changed(doc, id, (edge) => ({ ...edge })))
    const lie = after.filter((line, at) => line !== before.lines[at])
    holdLines(after, true, before)
    const held = vi.mocked(cutsBetween).mock.calls
    expect(held.length).toBeGreaterThan(0)
    expect(held.length).toBeLessThan(all / 4)
    for (const [one, other] of held) expect(lie.some(({ plan }) => plan === one || plan === other)).toBe(true)
  })

  it('are all held anew where more than a quarter of them lie otherwise, where one is gone and where they stand in another order', () => {
    const linesOf = reader()
    const lines = linesOf(madeDrawing(MADE_DRAWINGS[0].name))
    const before = holdLines(lines, true, null)
    const all = vi.mocked(cutsBetween).mock.calls.length
    const many = Math.ceil(lines.length / 4) + 1
    for (const next of [lines.map((line, at) => (at < many ? { ...line } : line)), [lines[1], lines[0], ...lines.slice(2)]]) {
      vi.mocked(cutsBetween).mockClear()
      expect(holdLines(next, true, before)).toEqual(holdLines(next, true, null))
      expect(cutsBetween).toHaveBeenCalledTimes(2 * all)
    }
    expect(holdLines(lines.slice(1), true, before)).toEqual(holdLines(lines.slice(1), true, null))
  })

  it('are read so by a tidy: each reading of a press is handed the one before it', () => {
    vi.mocked(holdLines).mockClear()
    const doc = crowded(12, 24)
    planTidy(doc, Object.keys(doc.edges), false)
    const readings = vi.mocked(holdLines).mock
    expect(readings.calls.length).toBeGreaterThan(10)
    expect(readings.calls.map(([, , last]) => last)).toEqual([null, ...readings.results.slice(0, -1).map(({ value }) => value)])
  })
})
