import { beforeEach, describe, expect, it } from 'vitest'
import { hundredth, sankeyLaid } from '../geometry/sankeyLaid'
import { columnOf, fedOf } from '../geometry/testing/sankeysByHand'
import type { ID, Vec2 } from '../model/types'
import { useDoc } from './docStore'

/**
 * Two bars of a Sankey in one hand, held in the store past a third bar where they cannot stay: the third is
 * laid where it stands until the hand lets go, and the gesture leaves nothing behind.
 */

const s = () => useDoc.getState()
const doc = () => s().doc
const laid = () => sankeyLaid(doc(), 'sk1')!

/** Where the laying of the drawing of the store lays a bar, and where that bar stands. */
function laidAndStands(bar: ID): { laid: Vec2; stands: Vec2 } {
  const { sankey, layout } = laid()
  const place = layout.bars.get(bar)!
  return { laid: { x: hundredth(sankey.at.x + place.x), z: hundredth(sankey.at.z + place.z) }, stands: { ...doc().nodes[bar].position } }
}

/** Where every bar is laid and where every band ends. */
const lies = (): unknown => ({ bars: [...laid().layout.bars], bands: [...laid().layout.bands] })

const drag = (ids: readonly ID[], step: Vec2): void =>
  s().apply(
    (d) => {
      for (const id of ids) d.nodes[id].position = { x: d.nodes[id].position.x + step.x, z: d.nodes[id].position.z + step.z }
    },
    { byHand: true },
  )

/** The third and the fourth of eight fed bars, the fifth that they pass, and a third of the way to where the band that feeds them has too little room. */
let inHand: ID[]
let passed: ID
let third: Vec2

beforeEach(() => {
  s().setDocument(columnOf(8, 640))
  const fed = fedOf(doc())
  inHand = [fed[2].id, fed[3].id]
  passed = fed[4].id
  const { layout, thickness } = laid()
  third = { x: (layout.bars.get('hub')!.x - layout.bars.get(passed)!.x + thickness + 6) / 3, z: (1.6 * (fed[1].z - fed[0].z)) / 3 }
  // One step that stays, so that the steps to undo are counted from more than none.
  drag([fed[7].id], { x: 70, z: 0 })
})

describe('two bars held in the store where they cannot stay', () => {
  it('leave the bar that they passed laid where it stands at each of three steps; the release gives the drawing of the start and no step more to undo', () => {
    const [before, undoable] = [doc(), s().past.length]
    s().begin()
    for (let step = 0; step < 3; step++) {
      drag(inHand, third)
      const { laid: lies, stands } = laidAndStands(passed)
      expect(stands).toEqual(before.nodes[passed].position)
      expect(lies).toEqual(stands)
    }
    s().commit()
    expect(doc()).toEqual(before)
    expect(s().past.length).toBe(undoable)
    expect(s().inGesture()).toBe(false)
  })

  it('are called off by Escape: the drawing and its laying are those of the start', () => {
    const [before, lay] = [doc(), lies()]
    s().begin()
    for (let step = 0; step < 3; step++) drag(inHand, third)
    expect(laidAndStands(passed).laid).toEqual(before.nodes[passed].position)
    s().cancel()
    expect(doc()).toBe(before)
    expect(lies()).toEqual(lay)
    for (const { id } of fedOf(doc())) expect(laidAndStands(id).laid).toEqual(laidAndStands(id).stands)
  })
})
