import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { applyLanes, keepFirst, placesOf, putBack, standsAsPut } from './apply'
import { planLanes } from './plan'
import { freeOptions, LANES, laneOfFixture, lanesFixture } from './testkit'

/** One press on a copy: the drawing in lanes. */
function pressed(before: ArchDocument): ArchDocument {
  const doc = structuredClone(before)
  const plan = planLanes(doc, laneOfFixture, LANES, freeOptions(doc))
  if (!plan.ok) throw new Error(`refused: ${plan.why}`)
  applyLanes(doc, plan)
  return doc
}

describe('the way back from the lanes', () => {
  it('holds where every moved shape stood and was put, and the route of every changed connector', () => {
    const before = lanesFixture()
    const doc = pressed(before)
    const places = placesOf(before, doc)
    expect(places.shapes.a2).toEqual({ was: before.nodes.a2.position, put: doc.nodes.a2.position })
    expect(Object.keys(places.shapes)).not.toContain('locked')
    expect(places.connectors).toEqual({ e1: { waypoints: [{ x: 100, z: -120 }], source: { side: before.edges.e1.source.side }, target: { side: before.edges.e1.target.side } } })
  })

  it('puts the drawing back deep-equal to the one before', () => {
    const before = lanesFixture()
    const doc = pressed(before)
    // Ten shapes moved, and two zones with them.
    expect(Object.keys(placesOf(before, doc).shapes)).toHaveLength(12)
    expect(putBack(doc, placesOf(before, doc))).toBe(10)
    expect(doc).toEqual(before)
  })

  it('puts back what still exists, leaves a shape made since, and takes a shape moved by hand in the lanes back too', () => {
    const before = lanesFixture()
    const doc = pressed(before)
    const places = placesOf(before, doc)
    delete doc.nodes.a1
    delete doc.edges.e1
    doc.nodes.made = { ...structuredClone(before.nodes.b1), id: 'made', position: { x: 5000, z: 5000 } }
    doc.nodes.a2.position = { x: -900, z: -900 }
    doc.nodes.b1.label = 'Renamed'
    putBack(doc, places)
    expect(doc.nodes.a2.position).toEqual(before.nodes.a2.position)
    expect(doc.nodes.b1).toEqual({ ...before.nodes.b1, label: 'Renamed' })
    expect(doc.nodes.made.position).toEqual({ x: 5000, z: 5000 })
    expect(doc.nodes.a1).toBeUndefined()
  })

  it('is live while at least half of the held shapes stand where they were put', () => {
    const before = lanesFixture()
    const doc = pressed(before)
    const places = placesOf(before, doc)
    expect(standsAsPut(doc, places)).toBe(true)
    expect(standsAsPut(before, places)).toBe(false)
    const ids = Object.keys(places.shapes)
    for (const id of ids.slice(0, Math.floor(ids.length / 2))) doc.nodes[id].position = { x: 9000, z: 9000 }
    expect(standsAsPut(doc, places)).toBe(true)
    doc.nodes[ids[ids.length - 1]].position = { x: 9000, z: 9000 }
    expect(standsAsPut(doc, places)).toBe(false)
    expect(standsAsPut(lanesFixture(), { shapes: {}, connectors: {} })).toBe(false)
  })

  it('keeps the first place of a held shape at one more press, takes a new one from where it stood, and renews where each was put', () => {
    const before = lanesFixture()
    const first = pressed(before)
    const held = placesOf(before, first)
    // A hand moves a shape out of its lane; the next press brings it back into it.
    const moved = structuredClone(first)
    moved.nodes.a2.position = { x: first.nodes.a2.position.x, z: first.nodes.a2.position.z + 2000 }
    moved.nodes.note.position = { x: -400, z: 40 }
    const second = pressed(moved)
    const kept = keepFirst(held, placesOf(moved, second), second)
    expect(kept.shapes.a2).toEqual({ was: before.nodes.a2.position, put: second.nodes.a2.position })
    expect(kept.shapes.a1.was).toEqual(before.nodes.a1.position)
    expect(kept.connectors.e1).toEqual(held.connectors.e1)
    for (const [id, place] of Object.entries(kept.shapes)) expect(place.put, id).toEqual(second.nodes[id].position)
  })
})
