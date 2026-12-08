import { describe, expect, it } from 'vitest'
import { getRoutes } from '../../../geometry/routing'
import type { ArchDocument, ID, Vec2 } from '../../../model/types'
import { tiny } from '../../../samples/testing'
import { workflowFlat } from '../../../samples/workflow'
import { doublingsBack, planOf, slideLeg } from '../../../scene/handles/waypointMath'
import { loopsOf, routeWith, withoutLoops } from './loops'

function withBends(doc: ArchDocument, edgeId: ID, waypoints: Vec2[]): ArchDocument {
  return { ...doc, edges: { ...doc.edges, [edgeId]: { ...doc.edges[edgeId], waypoints } } }
}

/** tiny's Client > Route with its one leg slid 40 units: two bend points. */
function slidTiny(): { doc: ArchDocument; corners: Vec2[] } {
  const doc = tiny()
  const slid = slideLeg(getRoutes(doc).get('e_ab')!.points, undefined, 0, { x: -80, z: 40 })!
  return { doc: withBends(doc, 'e_ab', slid.waypoints), corners: slid.waypoints }
}

describe('withoutLoops (rule D)', () => {
  it('leaves a slid leg alone: it does not loop', () => {
    const { doc, corners } = slidTiny()
    expect(loopsOf(doc, 'e_ab')).toBe(0)
    expect(withoutLoops(doc, 'e_ab', 0)).toEqual(corners)
  })

  it("takes the second corner too when the first went: the line is its one leg again", () => {
    const { doc, corners } = slidTiny()
    const firstGone = withBends(doc, 'e_ab', [corners[1]])
    // With the first of the two gone the router goes to the second and doubles back: a hairpin.
    expect(loopsOf(firstGone, 'e_ab')).toBe(1)
    expect(withoutLoops(firstGone, 'e_ab', 0)).toEqual([])
    expect(planOf(routeWith(firstGone, 'e_ab', [])!.points).corners).toHaveLength(2)
  })

  it('keeps the first corner when the second went: no loop is left', () => {
    const { doc, corners } = slidTiny()
    const secondGone = withBends(doc, 'e_ab', [corners[0]])
    expect(loopsOf(secondGone, 'e_ab')).toBe(0)
    expect(withoutLoops(secondGone, 'e_ab', 0)).toEqual([corners[0]])
  })

  it('keeps what looped before the gesture: allowed is the count from before', () => {
    const { doc, corners } = slidTiny()
    const firstGone = withBends(doc, 'e_ab', [corners[1]])
    expect(withoutLoops(firstGone, 'e_ab', 1)).toEqual([corners[1]])
  })

  it('looks one bend point further where the nearest alone would leave a hairpin: a shape moved beside a slid leg', () => {
    const { doc, corners } = slidTiny()
    // Client moved 60 units toward Route: its corner of the slid leg stands behind the connector's end.
    const moved = { ...doc, nodes: { ...doc.nodes, n_a: { ...doc.nodes.n_a, position: { ...doc.nodes.n_a.position, x: doc.nodes.n_a.position.x + 60 } } } }
    expect(loopsOf(moved, 'e_ab')).toBe(1)
    // The nearest bend point alone leaves the count as it is (a hairpin 9 units wide); with the second gone
    // too the line is one leg.
    expect(loopsOf(withBends(moved, 'e_ab', [corners[1]]), 'e_ab')).toBe(1)
    expect(withoutLoops(moved, 'e_ab', 0)).toEqual([])
    // What looped before the gesture stays.
    expect(withoutLoops(moved, 'e_ab', 1)).toEqual(corners)
  })

  it('goes on where the nearest alone makes two loops of one: the leg slid past its own shape’s side', () => {
    // The leg slid 60 units (past Client's lower side), then Client moved toward Route, to x -140: the line
    // runs down, back under the shape, round a box 8 units high and up its own leg again.
    const corners = [{ x: -98.75, z: 60 }, { x: -56.25, z: 60 }]
    const slid = withBends(tiny(), 'e_ab', corners)
    expect(loopsOf(slid, 'e_ab')).toBe(0)
    const moved = { ...slid, nodes: { ...slid.nodes, n_a: { ...slid.nodes.n_a, position: { ...slid.nodes.n_a.position, x: -140 } } } }
    expect(loopsOf(moved, 'e_ab')).toBe(1)
    // Either corner alone leaves the line looping as often or more; with both gone it is one leg.
    expect(loopsOf(withBends(moved, 'e_ab', [corners[0]]), 'e_ab')).toBeGreaterThanOrEqual(1)
    expect(loopsOf(withBends(moved, 'e_ab', [corners[1]]), 'e_ab')).toBe(2)
    expect(withoutLoops(moved, 'e_ab', 0)).toEqual([])
    expect(loopsOf(withBends(moved, 'e_ab', []), 'e_ab')).toBe(0)
  })

  it('leaves a connector that is not right-angled as it is', () => {
    const { doc, corners } = slidTiny()
    const straight = { ...doc, edges: { ...doc.edges, e_ab: { ...doc.edges.e_ab, routing: 'straight' as const, waypoints: [corners[1]] } } }
    expect(withoutLoops(straight, 'e_ab', 0)).toEqual([corners[1]])
  })

  it('changes nothing of dev-workflow by asking: every connector keeps its bend points', () => {
    const doc = workflowFlat()
    const frozen = JSON.stringify(doc)
    for (const edge of Object.values(doc.edges)) {
      const allowed = loopsOf(doc, edge.id)
      expect(withoutLoops(doc, edge.id, allowed), edge.id).toEqual(edge.waypoints ?? [])
    }
    expect(JSON.stringify(doc)).toBe(frozen)
  })

  it('asks the document’s own router: a route with other bend points keeps its lane', () => {
    const doc = tiny()
    const asIs = getRoutes(doc).get('e_ab')!
    expect(routeWith(doc, 'e_ab', undefined)!.points).toEqual(asIs.points)
    expect(doublingsBack(routeWith(doc, 'e_ab', [{ x: -80, z: 40 }])!.points)).toBe(1)
    expect(routeWith(doc, 'nobody', [])).toBeUndefined()
  })
})
