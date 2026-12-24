import { describe, expect, it } from 'vitest'
import { isSankey } from '../model/sankey'
import type { ArchDocument, ID, Vec2 } from '../model/types'
import { hundredth, sankeyLaid } from './sankeyLaid'
import { withBarsInHand } from './sankeySettle'
import { AWAY, at, evenly, kiln, letGo, letGoAt, notAsLaid, putAt, said, sandPlaced } from './testing/kilnSankey'
import { opened } from './testing/sankeys'

/**
 * A bar that is dropped exactly on its place in the even stack of its column, where its Sankey would lay it far
 * from there, stays where it was dropped: the record says the least step that it can say, a hundredth across
 * the flow. Dropped exactly where its Sankey lays it, a bar says no place.
 */

/** Where the laying of a drawing has the middle of a bar, as the drawing says a place. */
function laidAt(doc: ArchDocument, id: ID): Vec2 {
  const { sankey, layout } = sankeyLaid(doc, 'sk1')!
  const place = layout.bars.get(id)!
  return { x: hundredth(sankey.at.x + place.x), z: hundredth(sankey.at.z + place.z) }
}

/** The place of Sand in the even stack of its column: far from where the kiln lays it. */
const slotOf = (start: ArchDocument): Vec2 => ({ x: at(start, 'Sand').x, z: evenly(start, 'Sand') })

const aHundredthFrom = (place: Vec2, slot: Vec2): boolean => place.x === slot.x && Math.abs(hundredth(place.z - slot.z)) <= 0.01

/** What holds of Sand held on its place in the even stack and let go there: `byHand` is what the record then says of it. */
function staysOnItsSlot(from: ArchDocument, slot: Vec2, byHand: object): void {
  const held = withBarsInHand(from, putAt(from, 'Sand', slot))
  expect(said(held)).toEqual({ Sand: byHand })
  expect(aHundredthFrom(laidAt(held, 'Sand'), slot)).toBe(true)
  expect(withBarsInHand(from, held)).toBe(held)
  const back = letGo(from, held)
  expect(said(back)).toEqual({ Sand: byHand })
  expect(aHundredthFrom(at(back, 'Sand'), slot)).toBe(true)
  expect(isSankey(back.sankeys!.sk1)).toBe(true)
  expect(notAsLaid(back)).toEqual([])
  expect(letGo(back, back)).toBe(back)
  expect(opened(back)).toBe(back)
}

describe('a bar dropped exactly on its place in the even stack, where its Sankey would lay it out of reach', () => {
  it('stays within a hundredth of where it was dropped, under the hand and let go, where it stood by hand before', () => {
    const { start, placed } = sandPlaced()
    expect(Math.abs(at(start, 'Sand').z - slotOf(start).z)).toBeGreaterThan(50)
    staysOnItsSlot(placed, slotOf(start), { z: 0.01 })
  })

  it('stays within a hundredth of where it was dropped where it was never placed and is dragged there from where it lies', () => {
    const start = kiln()
    staysOnItsSlot(start, slotOf(start), { z: 0.01 })
  })

  it('stays within a hundredth of where it was dropped and as tall as its entry says, where its entry says a height too', () => {
    const start = kiln()
    const away = putAt(start, 'Sand', { x: at(start, 'Sand').x + AWAY.x, z: at(start, 'Sand').z + AWAY.z })
    const tall = letGo(start, withBarsInHand(start, { ...away, nodes: { ...away.nodes, Sand: { ...away.nodes.Sand, size: { ...away.nodes.Sand.size, height: 90 } } } }))
    expect(said(tall)!.Sand).toMatchObject({ x: AWAY.x, height: 90 })
    staysOnItsSlot(tall, slotOf(start), { z: 0.01, height: 90 })
  })
})

describe('a bar dropped exactly where its Sankey lays it', () => {
  it('says no place: a placed bar of a column that lies as its even stack is laid again there', () => {
    const start = kiln()
    expect(evenly(start, 'Pots')).toBe(at(start, 'Pots').z)
    const placed = letGoAt(start, 'Pots', { x: at(start, 'Pots').x + 40, z: at(start, 'Pots').z + 60 })
    expect(said(placed)).toHaveProperty('Pots')
    const back = letGoAt(placed, 'Pots', at(start, 'Pots'))
    expect(said(back)).toBeUndefined()
    for (const id of Object.keys(start.nodes)) expect([id, at(back, id)]).toEqual([id, at(start, id)])
  })
})
