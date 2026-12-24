import { describe, expect, it } from 'vitest'
import { hundredth } from '../geometry/sankeyLaid'
import { at, evenly, sandPlaced } from '../geometry/testing/kilnSankey'
import { sankeyOf } from '../model/sankey'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'

/**
 * A bar of a Sankey that stands by hand, through the operations: `updateShape` to beside where its Sankey would
 * lay it keeps the bar by hand, `hand` of `setSankey` lays it again, and `updateShape` exactly onto its place in
 * the even stack holds it there and says that place.
 */

const update = (doc: ArchDocument, fields: object) => applyOps(doc, [{ op: 'updateShape', shape: 'Sand', ...fields }])
const handOf = (doc: ArchDocument) => sankeyOf(doc, 'sk1')!.hand

describe('updateShape of a bar that stands by hand', () => {
  it('keeps the bar by hand a hair beside where its Sankey would lay it, and says so', () => {
    const { start, placed } = sandPlaced()
    const asked = { x: at(start, 'Sand').x, z: at(start, 'Sand').z + 4 }
    const { doc, results } = update(placed, { position: asked })
    expect(doc.nodes.Sand.position).toEqual(asked)
    const across = hundredth(asked.z - evenly(start, 'Sand'))
    expect(handOf(doc)).toEqual({ Sand: { z: across } })
    expect(results[0].say).toBe(`"Sand", a bar of the Sankey sk1, stands by hand now: ${across} across.`)
  })

  it('is laid again by hand null of setSankey for that bar: every bar stands as before it was placed', () => {
    const { start, placed } = sandPlaced()
    const beside = update(placed, { position: { x: at(start, 'Sand').x, z: at(start, 'Sand').z + 4 } }).doc
    const { doc, results } = applyOps(beside, [{ op: 'setSankey', sankey: 'sk1', hand: { Sand: null } }])
    expect(handOf(doc)).toBeUndefined()
    for (const id of Object.keys(start.nodes)) expect([id, doc.nodes[id].position]).toEqual([id, at(start, id)])
    expect(results[0].say).toBe('Changed the Sankey sk1: 1 bar put back.')
  })

  it('holds the bar within a hundredth of its place in the even stack where it is asked exactly there, and says so', () => {
    const { start, placed } = sandPlaced()
    const asked = { x: at(start, 'Sand').x, z: evenly(start, 'Sand') }
    const { doc, results } = update(placed, { position: asked })
    expect(handOf(doc)).toEqual({ Sand: { z: 0.01 } })
    expect(doc.nodes.Sand.position).toEqual({ x: asked.x, z: hundredth(asked.z + 0.01) })
    expect(results[0].say).toBe('"Sand", a bar of the Sankey sk1, stands by hand now, on its place in the even stack.')
  })

  it('says the place in the even stack and the height where the bar is made a height there too', () => {
    const { start, placed } = sandPlaced()
    const { doc, results } = update(placed, { position: { x: at(start, 'Sand').x, z: evenly(start, 'Sand') }, size: { height: 90 } })
    expect(handOf(doc)).toEqual({ Sand: { z: 0.01, height: 90 } })
    expect(results[0].say).toBe('"Sand", a bar of the Sankey sk1, stands by hand now, on its place in the even stack, 90 tall.')
  })

  it.each([
    { step: { x: 0, z: 0.02 }, figure: '0.02 across' },
    { step: { x: 0, z: -0.01 }, figure: '-0.01 across' },
    { step: { x: 30, z: 0.01 }, figure: '30 along, 0.01 across' },
    { step: { x: 30, z: 0 }, figure: '30 along' },
  ])('says the figure as ever where the bar is asked $step from its place in the even stack', ({ step, figure }) => {
    const { start, placed } = sandPlaced()
    const { results } = update(placed, { position: { x: at(start, 'Sand').x + step.x, z: hundredth(evenly(start, 'Sand') + step.z) } })
    expect(results[0].say).toBe(`"Sand", a bar of the Sankey sk1, stands by hand now: ${figure}.`)
  })
})
