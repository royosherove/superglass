import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { makeDoc } from '../geometry/testing/drawing'
import { useDoc } from '../store/docStore'
import { bridge } from './bridge'
import { shapesMoved } from './shapesMoved'

/**
 * The stage places a shape that a held drag only moved at its next frame, and puts it back at the frame after
 * the drag was called off or undone: nothing of the shape is rendered then, so each change of the document
 * asks for a frame.
 */
describe('the stage is asked for a frame', () => {
  let asked = 0

  beforeEach(() => {
    bridge.store = { getState: () => ({ invalidate: () => void asked++ }) } as unknown as typeof bridge.store
    useDoc.getState().setDocument(makeDoc([{ id: 'a', x: 0, z: 0 }]))
    useDoc.getState().begin()
    asked = 0
  })

  afterEach(() => {
    useDoc.getState().cancel()
    bridge.store = null
  })

  it('at a step of a drag that moves a shape, and not at one that moves none', () => {
    shapesMoved.step((draft) => void (draft.nodes.a.position.x = 40))
    expect(asked).toBe(1)
    shapesMoved.step((draft) => void (draft.nodes.a.position.x = 40))
    expect(asked).toBe(1)
    shapesMoved.end()
  })

  it('when the drag is called off', () => {
    shapesMoved.step((draft) => void (draft.nodes.a.position.x = 40))
    shapesMoved.end()
    asked = 0
    useDoc.getState().cancel()
    expect(asked).toBe(1)
  })

  it('when the whole drag is undone afterwards', () => {
    shapesMoved.step((draft) => void (draft.nodes.a.position.x = 40))
    shapesMoved.end()
    useDoc.getState().commit()
    asked = 0
    useDoc.getState().undo()
    expect(useDoc.getState().doc.nodes.a.position.x).toBe(0)
    expect(asked).toBe(1)
  })
})
