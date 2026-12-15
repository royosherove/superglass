import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dragOfShapes } from '../geometry/routing'
import { makeDoc } from '../geometry/testing/drawing'
import { thereIn } from '../model/phases'
import { FIXTURE_MOVED, FIXTURE_PHASES, phasesFixtureMoved } from '../model/phasesFixture'
import { useDoc } from '../store/docStore'
import { withShapesOnStage } from '../store/shapeOnStage'
import { useUI } from '../store/uiStore'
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

describe('a step of a drag while a later phase is shown', () => {
  const { pilot: PILOT, today: TODAY } = FIXTURE_PHASES
  const doc = () => useDoc.getState().doc

  beforeEach(() => {
    useDoc.getState().setDocument(phasesFixtureMoved())
    useUI.getState().holdPhase({ phase: PILOT, ...thereIn(doc(), PILOT, null) })
    useDoc.getState().setPhaseForNew(PILOT)
    useDoc.getState().begin()
  })

  afterEach(() => {
    shapesMoved.end()
    useDoc.getState().cancel()
    useUI.getState().holdPhase(null)
    useDoc.getState().setPhaseForNew(null)
    vi.restoreAllMocks()
  })

  it('with the word, writes the move from that phase on and tells the router the two drawings as the stage draws them', () => {
    const told = vi.spyOn(dragOfShapes, 'step')
    const before = doc()
    const stood = withShapesOnStage(before).nodes.n_build.position
    shapesMoved.step((draft) => void (draft.nodes.n_build.position.x += 40), true)
    expect(before.nodes.n_build.position).toEqual(doc().nodes.n_build.position)
    expect(withShapesOnStage(doc()).nodes.n_build.position).toEqual({ x: stood.x + 40, z: stood.z })
    expect(told).toHaveBeenCalledTimes(1)
    expect(told.mock.calls[0][0]).toBe(withShapesOnStage(doc()))
    expect(told.mock.calls[0][1]).toBe(withShapesOnStage(before))
    // The drawings told are those of the stage, in which "Review" stands where "Pilot" draws it.
    expect(told.mock.calls[0][1].nodes[FIXTURE_MOVED.shape].position).toEqual(FIXTURE_MOVED.later[0].position)
  })

  it('without the word, writes the move into the file: the shape stands there in the first phase too', () => {
    shapesMoved.step((draft) => void (draft.nodes.n_build.position.x += 40))
    useUI.getState().holdPhase({ phase: TODAY, ...thereIn(doc(), TODAY, null) })
    expect(withShapesOnStage(doc()).nodes.n_build.position).toEqual(doc().nodes.n_build.position)
  })
})
