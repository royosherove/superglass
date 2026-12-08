import { describe, expect, it } from 'vitest'
import { applyLanes } from './apply'
import { planLanes } from './plan'
import { lanesOf } from './stand'
import { freeOptions, LANES, laneOfFixture, lanesFixture } from './testkit'

function inLanes() {
  const doc = lanesFixture()
  const plan = planLanes(doc, laneOfFixture, LANES, freeOptions(doc))
  if (!plan.ok) throw new Error(`refused: ${plan.why}`)
  // The locked shape of the fixture is of Platform and stays far from its lane: it is taken out of the count.
  delete doc.nodes.locked
  applyLanes(doc, plan)
  return { doc, plan }
}

describe('lanesOf', () => {
  it('says a scattered drawing does not stand in lanes', () => {
    expect(lanesOf(lanesFixture(), laneOfFixture, LANES).apart).toBe(false)
  })

  it('says the strips are apart after the press, each where the plan laid it, in the order down the page', () => {
    const { doc, plan } = inLanes()
    const standing = lanesOf(doc, laneOfFixture, LANES)
    expect(standing.apart).toBe(true)
    expect(standing.lanes.map((lane) => lane.title)).toEqual(['Platform', 'Security', 'Data'])
    for (const [i, lane] of standing.lanes.entries()) {
      expect(lane.from).toBeGreaterThanOrEqual(plan.lanes[i].from)
      expect(lane.to).toBeLessThanOrEqual(plan.lanes[i].to)
    }
  })

  it('counts a zone with all that is in it for the strip its zone stands in, and says the shapes of other keys in it', () => {
    const { doc } = inLanes()
    const [platform, security, data] = lanesOf(doc, laneOfFixture, LANES).lanes
    expect(platform.others).toEqual([])
    expect(security.others).toEqual([{ key: 'platform', shapes: 1 }])
    expect(data.others).toEqual([{ key: 'security', shapes: 2 }])
  })

  it('counts the shapes of a lane on each layer, those in its zones too', () => {
    const { doc } = inLanes()
    expect(lanesOf(doc, laneOfFixture, LANES).lanes.map((lane) => lane.onLayer)).toEqual([{ low: 2, top: 1 }, { low: 4 }, { top: 1, low: 2 }])
  })

  it('says the strips are no longer apart when a shape is dragged into another strip', () => {
    const { doc } = inLanes()
    doc.nodes.a2.position = { ...doc.nodes.c1.position, x: doc.nodes.a2.position.x }
    expect(lanesOf(doc, laneOfFixture, LANES).apart).toBe(false)
  })

  it('does not count a shape with no key, and one lane alone is no lanes', () => {
    const { doc } = inLanes()
    doc.nodes.note.position = { ...doc.nodes.c1.position }
    expect(lanesOf(doc, laneOfFixture, LANES).apart).toBe(true)
    expect(lanesOf(doc, (node) => (node.kind === 'zone' ? null : 'platform'), LANES)).toMatchObject({ apart: false, lanes: [{ key: 'platform' }] })
  })
})
