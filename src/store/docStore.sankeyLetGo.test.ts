import { describe, expect, it } from 'vitest'
import { hundredth } from '../geometry/sankeyLaid'
import { at, said, sandPlaced } from '../geometry/testing/kilnSankey'
import { useDoc } from './docStore'

/**
 * A bar of a Sankey that stands by hand, held in the store and let go beside where its Sankey lays it: the
 * release lays it there as one step to undo.
 */

const s = () => useDoc.getState()
const doc = () => s().doc

describe('a placed bar that is dragged in the store to beside where its Sankey lays it', () => {
  it('stays by hand under the hand, lies as before it was placed once the hand lets go, and one Undo gives it back by hand', () => {
    const { start, placed } = sandPlaced()
    s().setDocument(placed)
    const [from, to] = [at(placed, 'Sand'), { x: at(start, 'Sand').x, z: at(start, 'Sand').z + 4 }]
    const undoable = s().past.length
    s().begin()
    for (const part of [1 / 3, 2 / 3, 1]) {
      s().apply(
        (d) => {
          d.nodes.Sand.position = { x: hundredth(from.x + (to.x - from.x) * part), z: hundredth(from.z + (to.z - from.z) * part) }
        },
        { byHand: true },
      )
    }
    expect(at(doc(), 'Sand')).toEqual(to)
    expect(said(doc())).toHaveProperty('Sand')
    s().commit()
    expect(said(doc())).toBeUndefined()
    for (const id of Object.keys(start.nodes)) expect([id, at(doc(), id)]).toEqual([id, at(start, id)])
    expect(s().past.length).toBe(undoable + 1)
    s().undo()
    expect(at(doc(), 'Sand')).toEqual(from)
    expect(said(doc())).toEqual(said(placed))
  })
})
