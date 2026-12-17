import { beforeEach, describe, expect, it } from 'vitest'
import type { ID } from '../model/types'
import { useDoc } from './docStore'

const s = () => useDoc.getState()

/** Three shapes and a connector from the first to the second whose target says a rise of 0.5. */
function risen(): { a: ID; b: ID; c: ID; e: ID } {
  const layerId = s().doc.layers[0].id
  const a = s().addNode({ layerId, x: 0, z: 0 })
  const b = s().addNode({ layerId, x: 400, z: 0 })
  const c = s().addNode({ layerId, x: 0, z: 400 })
  const e = s().addEdge({ source: a, target: b })
  if (!e) throw new Error('no connector')
  s().updateEdge(e, { target: { rise: 0.5 } })
  return { a, b, c, e }
}

const target = (e: ID) => s().doc.edges[e].target

beforeEach(() => {
  s().newDocument('Test')
})

describe('how high an end of a connector meets its shape, in the store', () => {
  it('stays where the end gets another side or another place along its shape, and goes with the shape that the end leaves', () => {
    const f = risen()
    s().updateEdge(f.e, { target: { side: 'w' } })
    expect(target(f.e)).toEqual({ nodeId: f.b, side: 'w', rise: 0.5 })
    s().updateEdge(f.e, { target: { nodeId: f.b, side: 'n', offset: 0.5 } })
    expect(target(f.e)).toEqual({ nodeId: f.b, side: 'n', offset: 0.5, rise: 0.5 })
    s().updateEdge(f.e, { target: { nodeId: f.c } })
    expect(target(f.e)).toEqual({ nodeId: f.c, side: 'n', offset: 0.5 })
    expect(s().doc.edges[f.e].source).not.toHaveProperty('rise')
  })

  it('comes back with Undo after the end was given another shape', () => {
    const f = risen()
    s().updateEdge(f.e, { target: { nodeId: f.c, side: 'auto' } })
    expect(target(f.e)).toEqual({ nodeId: f.c, side: 'auto' })
    s().undo()
    expect(target(f.e)).toEqual({ nodeId: f.b, side: 'auto', rise: 0.5 })
  })

  it('is the one that the patch says with another shape, held to its bounds', () => {
    const f = risen()
    s().updateEdge(f.e, { target: { nodeId: f.c, rise: 0.75 } })
    expect(target(f.e)).toEqual({ nodeId: f.c, side: 'auto', rise: 0.75 })
    s().updateEdge(f.e, { target: { nodeId: f.b, rise: 5 } })
    expect(target(f.e)).toEqual({ nodeId: f.b, side: 'auto', rise: 1 })
  })

  it('is held to its bounds where a patch lays it: 5 becomes 1, and 0 and no number leave no key', () => {
    const f = risen()
    s().updateEdge(f.e, { target: { rise: 5 } })
    expect(target(f.e).rise).toBe(1)
    for (const none of [0, -2, Number.NaN, undefined]) {
      s().updateEdge(f.e, { target: { rise: 0.5 } })
      s().updateEdge(f.e, { target: { rise: none } })
      expect(target(f.e), String(none)).toEqual({ nodeId: f.b, side: 'auto' })
    }
  })
})
