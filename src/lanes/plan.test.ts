import { describe, expect, it } from 'vitest'
import { createNode } from '../model/defaults'
import { zoneOfNode } from '../model/factory'
import { footprintBounds } from '../model/geometry'
import type { ArchDocument, ID } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { applyLanes } from './apply'
import { planLanes, stripOf, unitsOf } from './plan'
import type { LanesPlan } from './plan'
import { freeOptions, LANES, laneOfFixture, lanesFixture } from './testkit'

function planned(doc: ArchDocument): LanesPlan {
  const plan = planLanes(doc, laneOfFixture, LANES, freeOptions(doc))
  if (!plan.ok) throw new Error(`refused: ${plan.why}`)
  return plan
}

function inLanes(): { before: ArchDocument; doc: ArchDocument; plan: LanesPlan } {
  const before = lanesFixture()
  const doc = structuredClone(before)
  const plan = planned(doc)
  applyLanes(doc, plan)
  return { before, doc, plan }
}

/** Across the flow, from where to where the shapes of these ids stand. */
function span(doc: ArchDocument, ids: readonly ID[]): [number, number] {
  const rects = ids.map((id) => footprintBounds(doc.nodes[id]))
  return [Math.min(...rects.map((r) => r.minZ)), Math.max(...rects.map((r) => r.maxZ))]
}

const PLATFORM = ['a1', 'a2', 'a3']
const SECURITY = ['b1', 'zMixed', 'm1', 'm2', 'm3']
const DATA = ['c1', 'zData', 'd1', 'd2']

describe('planLanes', () => {
  it('lays each key in one strip, the strips in the order of the list and apart', () => {
    const { doc, plan } = inLanes()
    const [platform, security, data] = [span(doc, PLATFORM), span(doc, SECURITY), span(doc, DATA)]
    expect(platform[1]).toBeLessThan(security[0])
    expect(security[1]).toBeLessThan(data[0])
    expect(plan.lanes.map((lane) => [lane.key, lane.shapes])).toEqual([['platform', 3], ['security', 4], ['data', 3]])
    expect(plan.shapes).toBe(10)
  })

  it('sets a shape after what feeds it, over the shapes of every layer', () => {
    const { doc } = inLanes()
    for (const edge of Object.values(doc.edges)) expect(doc.nodes[edge.source.nodeId].position.x, edge.id).toBeLessThan(doc.nodes[edge.target.nodeId].position.x)
  })

  it('lays a lane in ONE row whatever the layers: each shape keeps its layer and none lies on another in the flat view', () => {
    const { before, doc } = inLanes()
    // Platform's three stand at three ranks, two on the lower layer and one on the upper: side by side.
    expect(span(doc, ['a3'])).toEqual(span(doc, ['a1']))
    expect(span(doc, ['a2'])).toEqual(span(doc, ['a1']))
    for (const node of Object.values(doc.nodes)) expect(node.layerId, node.id).toBe(before.nodes[node.id].layerId)
    const shapes = Object.values(doc.nodes).filter((node) => node.kind !== 'zone')
    for (const a of shapes) {
      for (const b of shapes) {
        if (a.id >= b.id) continue
        const [ra, rb] = [footprintBounds(a), footprintBounds(b)]
        expect(ra.minX < rb.maxX && ra.maxX > rb.minX && ra.minZ < rb.maxZ && ra.maxZ > rb.minZ, `${a.id} on ${b.id}`).toBe(false)
      }
    }
  })

  it('stands two shapes of one rank under each other in their lane though they are on two layers', () => {
    const doc = lanesFixture()
    doc.nodes.upper = createNode({ id: 'upper', layerId: 'top', x: 0, z: 0, label: 'upper', size: { width: 120, depth: 80 } })
    const plan = planLanes(doc, (node) => (node.id === 'upper' ? 'platform' : laneOfFixture(node)), LANES, freeOptions(doc))
    if (!plan.ok) throw new Error(`refused: ${plan.why}`)
    applyLanes(doc, plan)
    const [a1, upper] = [footprintBounds(doc.nodes.a1), footprintBounds(doc.nodes.upper)]
    expect([upper.minX, upper.maxX]).toEqual([a1.minX, a1.maxX])
    expect(a1.maxZ).toBeLessThan(upper.minZ)
    expect(upper.maxZ).toBeLessThan(span(doc, SECURITY)[0])
  })

  it('carries a zone whole: every shape stands in the zone it stood in, where it stood in it', () => {
    const { before, doc } = inLanes()
    for (const node of Object.values(doc.nodes)) expect(zoneOfNode(doc, node)?.id, node.id).toBe(zoneOfNode(before, before.nodes[node.id])?.id)
    const inZone = (d: ArchDocument, id: ID, zone: ID) => ({ x: d.nodes[id].position.x - d.nodes[zone].position.x, z: d.nodes[id].position.z - d.nodes[zone].position.z })
    expect(inZone(doc, 'm3', 'zMixed')).toEqual(inZone(before, 'm3', 'zMixed'))
    expect(doc.nodes.zMixed.size).toEqual(before.nodes.zMixed.size)
  })

  it('stands a zone in the strip of its own key, and a zone with none in that of most of its shapes, and says which zones are mixed', () => {
    const doc = lanesFixture()
    const strip = (id: ID) => stripOf(unitsOf(doc).find((unit) => unit.head.id === id)!, laneOfFixture, LANES)
    expect(strip('zData')).toBe('data')
    expect(strip('zMixed')).toBe('security')
    expect(strip('note')).toBeNull()
    expect(planned(doc).mixed).toEqual([{ zone: 'zMixed', keys: ['security', 'platform'] }])
  })

  it('of two keys with as many shapes in a zone, the earlier lane has the zone', () => {
    const doc = lanesFixture()
    delete doc.nodes.m2
    expect(stripOf(unitsOf(doc).find((unit) => unit.head.id === 'zMixed')!, laneOfFixture, LANES)).toBe('platform')
  })

  it('leaves a locked shape and a shape with no key where they are, and lays nothing on them', () => {
    const { before, doc, plan } = inLanes()
    expect(doc.nodes.locked.position).toEqual(before.nodes.locked.position)
    expect(doc.nodes.note.position).toEqual(before.nodes.note.position)
    expect(plan.stayed).toEqual(['locked'])
  })

  it('moves a row past a shape that stays in its way', () => {
    const doc = lanesFixture()
    // Where the first row of the first lane would begin.
    doc.nodes.locked.position = { x: 0, z: -40 }
    const plan = planned(doc)
    applyLanes(doc, plan)
    const stays = footprintBounds(doc.nodes.locked)
    for (const id of Object.keys(plan.places)) {
      const r = footprintBounds(doc.nodes[id])
      expect(r.minX < stays.maxX && r.maxX > stays.minX && r.minZ < stays.maxZ && r.maxZ > stays.minZ, id).toBe(false)
    }
  })

  it('gives up the bend points of a moved shape’s connector within reach, and nothing else of it', () => {
    const { before, doc, plan } = inLanes()
    expect(plan.gaveUp).toEqual(['e1'])
    expect(doc.edges.e1).toEqual({ ...before.edges.e1, waypoints: undefined })
    expect('waypoints' in doc.edges.e1).toBe(false)
    expect(doc.edges.e2).toEqual(before.edges.e2)
  })

  it('keeps the bend points of a connector that is not within reach', () => {
    const doc = lanesFixture()
    const plan = planLanes(doc, laneOfFixture, LANES, { ...freeOptions(doc), reach: new Set() })
    expect(plan.ok && plan.gaveUp).toEqual([])
  })

  it('moves nothing at a second press', () => {
    const { doc } = inLanes()
    expect(planned(doc).places).toEqual({})
  })

  it('leaves a drawing that a file keeps and reads with no repair', () => {
    const { doc } = inLanes()
    const read = parseDocument(JSON.parse(serializeDocument(doc)))
    expect(read.repairs).toBe(0)
    expect(read.doc.nodes).toEqual(doc.nodes)
  })

  it('refuses where no shape has a key', () => {
    const doc = lanesFixture()
    expect(planLanes(doc, () => null, LANES, freeOptions(doc))).toEqual({ ok: false, why: 'no-key' })
  })

  it('refuses where nothing that has a key may move', () => {
    const doc = lanesFixture()
    expect(planLanes(doc, laneOfFixture, LANES, { ...freeOptions(doc), movable: new Set(['note']) })).toEqual({ ok: false, why: 'nothing-moves' })
  })

  it('refuses where all that may move is of one key, and names the lane', () => {
    const doc = lanesFixture()
    expect(planLanes(doc, (node) => (node.kind === 'zone' ? null : 'platform'), LANES, freeOptions(doc))).toEqual({ ok: false, why: 'one-lane', lane: LANES[0] })
  })
})
