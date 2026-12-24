import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { withSankeyOf } from '../model/testing/sankeys'
import type { ArchDocument, ID, Vec2 } from '../model/types'
import { hundredth, sankeyLaid } from './sankeyLaid'
import { withBarsInHand, withSankeysSettled } from './sankeySettle'
import { moved, opened } from './testing/sankeys'
import { TANK_ROWS } from './testing/sankeysAsked'

/**
 * A Sankey of a drawing lies pulled: its bars stand where their bands run level. A bar that a hand placed
 * stays where it was put, measured from its place in the even stack, and the others lie pulled about it.
 */

const laid = (doc: ArchDocument) => sankeyLaid(doc, 'sk1')!
const at = (doc: ArchDocument, id: ID): Vec2 => doc.nodes[id].position
const topOf = (doc: ArchDocument, id: ID): number => at(doc, id).z - doc.nodes[id].size.depth / 2
const said = (doc: ArchDocument) => doc.sankeys!.sk1.hand
/** Where the even stack of its column lays the middle of a bar, as the drawing says a place. */
const evenly = (doc: ArchDocument, id: ID): number => hundredth(doc.sankeys!.sk1.at.z + (laid(doc).layout.evenly?.get(id) ?? laid(doc).layout.bars.get(id)!.z))
/** The drawing with every bar where the even stack lays it: as a file that was written before bars were pulled. */
const asEvenStacks = (doc: ArchDocument): ArchDocument => ({ ...doc, nodes: Object.fromEntries(Object.entries(doc.nodes).map(([id, bar]) => [id, { ...bar, position: { x: bar.position.x, z: evenly(doc, id) } }])) })
/** The bars that stand elsewhere than their Sankey lays them. */
const notAsLaid = (doc: ArchDocument): ID[] => {
  const { sankey, layout } = laid(doc)
  return [...layout.bars].flatMap(([id, place]) => (hundredth(sankey.at.x + place.x) === at(doc, id).x && hundredth(sankey.at.z + place.z) === at(doc, id).z ? [] : [id]))
}
const letGo = (start: ArchDocument, held: ArchDocument): ArchDocument => withSankeysSettled(start, held, true)

/** Two small sources feed one long bar that gives out far more than they bring. */
const tank = (): ArchDocument => opened(withSankeyOf(createDocument('Tank'), TANK_ROWS))

describe('a Sankey with no place by hand', () => {
  it('lies pulled once it is opened: the two small sources stand beside the part of the long bar that they feed', () => {
    const doc = tank()
    expect(topOf(doc, 'Well')).toBeCloseTo(topOf(doc, 'Tank'), 1)
    expect(Math.abs(evenly(doc, 'Well') - at(doc, 'Well').z)).toBeGreaterThan(50)
    expect(notAsLaid(doc)).toEqual([])
    expect(said(doc)).toBeUndefined()
  })

  it('ends its laying read as laid, hangs every end of a band on its bar, and a second pass answers the very drawing', () => {
    const doc = tank()
    const { layout, bands, readsAsLaid } = laid(doc)
    expect(readsAsLaid).toBe(true)
    for (const band of bands) {
      const [place, from, to] = [layout.bands.get(band.id)!, layout.bars.get(band.source.nodeId)!, layout.bars.get(band.target.nodeId)!]
      expect(Math.abs(place.from.z - from.z)).toBeLessThanOrEqual(from.length / 2)
      expect(Math.abs(place.to.z - to.z)).toBeLessThanOrEqual(to.length / 2)
    }
    expect(opened(doc)).toBe(doc)
  })

  it('opens pulled from a file whose bars stand as even stacks, each column in the order of the file and with no word in its record', () => {
    const doc = tank()
    const before = asEvenStacks(doc)
    expect(at(before, 'Well')).not.toEqual(at(doc, 'Well'))
    const after = opened(before)
    for (const id of Object.keys(doc.nodes)) expect([id, at(after, id)]).toEqual([id, at(doc, id)])
    expect(after.edges).toEqual(doc.edges)
    expect(after.sankeys).toEqual(doc.sankeys)
    expect(opened(after)).toBe(after)
  })
})

describe('the first bar that a hand places in a pulled Sankey', () => {
  /** Spring is put between its column and the next, 120 farther across the flow. */
  const STEP = { x: 30, z: 120 }
  const placed = (): { start: ArchDocument; put: Vec2; after: ArchDocument } => {
    const start = tank()
    const held = withBarsInHand(start, moved(start, ['Spring'], STEP))
    return { start, put: at(held, 'Spring'), after: letGo(start, held) }
  }

  it('stands where the hand put it, and the record says how far that is from its place in the even stack', () => {
    const { start, put, after } = placed()
    expect(put).toEqual({ x: at(start, 'Spring').x + STEP.x, z: at(start, 'Spring').z + STEP.z })
    expect(at(after, 'Spring')).toEqual(put)
    expect(said(after)).toEqual({ Spring: { x: STEP.x, z: hundredth(put.z - evenly(start, 'Spring')) } })
    expect(laid(after).hand.get('Spring')).toMatchObject({ followed: true })
  })

  it('leaves the other bars where they stand while the hand holds it, and pulled about it once the hand lets go', () => {
    const { start, after } = placed()
    const held = withBarsInHand(start, moved(start, ['Spring'], STEP))
    expect(notAsLaid(held)).toEqual([])
    for (const id of Object.keys(start.nodes)) if (id !== 'Spring') expect([id, laid(held).layout.bars.get(id)]).toEqual([id, laid(start).layout.bars.get(id)])
    expect(notAsLaid(after)).toEqual([])
    expect(topOf(after, 'Well')).toBeCloseTo(topOf(after, 'Tank'), 1)
    expect(Math.abs(evenly(after, 'Well') - at(after, 'Well').z)).toBeGreaterThan(50)
  })

  it('moves nothing when the drawing is laid again', () => {
    const { after } = placed()
    expect(opened(after)).toBe(after)
    expect(letGo(after, after)).toBe(after)
  })

  it('stays by hand where the hand puts it back exactly on its place in the even stack and the Sankey would lay it out of reach: the record says the least step, a hundredth across the flow', () => {
    const { start, after } = placed()
    const slot = { x: at(start, 'Spring').x, z: evenly(start, 'Spring') }
    expect(Math.abs(at(start, 'Spring').z - slot.z)).toBeGreaterThan(50)
    const back = letGo(after, { ...after, nodes: { ...after.nodes, Spring: { ...after.nodes.Spring, position: slot } } })
    expect(said(back)).toEqual({ Spring: { z: 0.01 } })
    expect(at(back, 'Spring')).toEqual({ x: slot.x, z: hundredth(slot.z + 0.01) })
    expect(notAsLaid(back)).toEqual([])
    expect(opened(back)).toBe(back)
  })

  it('stays by hand where it is put within reach of its place in the even stack and the Sankey would lay it out of reach: it stands where it was put, under the hand and let go', () => {
    const { start, after } = placed()
    const near = { x: at(start, 'Spring').x, z: evenly(start, 'Spring') + 6 }
    const moves = { ...after, nodes: { ...after.nodes, Spring: { ...after.nodes.Spring, position: near } } }
    expect(Math.abs(at(start, 'Spring').z - near.z)).toBeGreaterThan(50)
    const held = withBarsInHand(after, moves)
    expect(said(held)).toEqual({ Spring: { z: 6 } })
    expect(withBarsInHand(after, held)).toBe(held)
    const back = letGo(after, held)
    expect(at(back, 'Spring')).toEqual(near)
    expect(said(back)).toEqual({ Spring: { z: 6 } })
    expect(notAsLaid(back)).toEqual([])
    expect(letGo(back, back)).toBe(back)
    expect(opened(back)).toBe(back)
  })

  it('is laid again where it is put within reach of where its Sankey lays it: a bar of a column that the pull leaves as it lies', () => {
    const start = tank()
    const step = { x: 40, z: 60 }
    const placed = letGo(start, withBarsInHand(start, moved(start, ['Baths'], step)))
    expect(said(placed)).toEqual({ Baths: step })
    const back = letGo(placed, withBarsInHand(placed, moved(placed, ['Baths'], { x: -step.x + 6, z: -step.z - 6 })))
    expect(said(back)).toBeUndefined()
    for (const id of Object.keys(start.nodes)) expect([id, at(back, id)]).toEqual([id, at(start, id)])
  })

  it('stays where it stood where the hand brings it back before it lets go: the record says no place and no bar moves', () => {
    const start = tank()
    const away = withBarsInHand(start, moved(start, ['Spring'], STEP))
    const back = letGo(start, withBarsInHand(start, moved(away, ['Spring'], { x: -STEP.x, z: -STEP.z })))
    expect(said(back)).toBeUndefined()
    expect(back.nodes).toEqual(start.nodes)
  })

  it('stands with a second bar that the hand places beside it, each where it was put, and a second pass moves nothing', () => {
    const { after } = placed()
    const held = withBarsInHand(after, moved(after, ['Garden'], { x: -40, z: 25 }))
    const both = letGo(after, held)
    expect(at(both, 'Spring')).toEqual(at(after, 'Spring'))
    expect(at(both, 'Garden')).toEqual(at(held, 'Garden'))
    expect(Object.keys(said(both)!).sort()).toEqual(['Garden', 'Spring'])
    expect(said(both)!.Garden).toEqual({ x: -40, z: hundredth(at(held, 'Garden').z - evenly(after, 'Garden')) })
    expect(notAsLaid(both)).toEqual([])
    expect(opened(both)).toBe(both)
  })

  it('changes places with a neighbour past whose middle it is put, and the Sankey stays pulled', () => {
    const start = tank()
    const past = at(start, 'Well').z - at(start, 'Spring').z - 4
    const after = letGo(start, withBarsInHand(start, moved(start, ['Spring'], { x: 0, z: past })))
    expect(said(after)).toBeUndefined()
    expect(at(after, 'Spring').z).toBeLessThan(at(after, 'Well').z)
    expect(topOf(after, 'Spring')).toBeCloseTo(topOf(after, 'Tank'), 1)
    expect(notAsLaid(after)).toEqual([])
  })
})
