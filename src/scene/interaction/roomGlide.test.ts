import { afterEach, describe, expect, it, vi } from 'vitest'

// The rule, as it is: kept, so that a row can read what it was handed.
vi.mock('../../geometry/homeLoopRoom', async (original) => {
  const real = await original<typeof import('../../geometry/homeLoopRoom')>()
  return { ...real, homeLoopRoom: vi.fn(real.homeLoopRoom) }
})

import { homeLoopRoom } from '../../geometry/homeLoopRoom'
import { thereIn } from '../../model/phases'
import { FIXTURE_PHASES, FIXTURE_TURNED, phasesFixtureTurned } from '../../model/phasesFixture'
import { keptNow, useDoc } from '../../store/docStore'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { GLIDE_MS, REST_MS, roomAsked, stepAside, withMoves } from './roomGlide'

afterEach(() => {
  useUI.getState().holdPhase(null)
  useDoc.getState().cancel()
  vi.unstubAllGlobals()
})

describe('shapes that are asked aside', () => {
  const store = () => useDoc.getState()
  const stage = () => {
    store().setDocument(phasesFixtureTurned())
    return store().doc
  }

  it('a move that cannot be read opens no bracket: the document is kept as it stands', () => {
    const before = stage()
    expect(() => stepAside([{ id: 'n_not_there', to: { x: 1, z: 2 } }], () => {})).toThrow()
    expect(store().inGesture()).toBe(false)
    store().updateNode('n_ticket', { label: 'Renamed' })
    expect(keptNow().doc).toBe(store().doc)
    expect(store().past).toEqual([before])
  })

  it('a first frame that cannot be asked for ends the bracket that was opened: the document is the very one of before', () => {
    const before = stage()
    vi.stubGlobal('requestAnimationFrame', () => {
      throw new Error('no frame')
    })
    expect(() => stepAside([{ id: 'n_ticket', to: { x: 1, z: 2 } }], () => {})).toThrow('no frame')
    expect([store().inGesture(), store().doc === before, keptNow().doc === before]).toEqual([false, true, true])
  })
})

describe('the room that a new loop is asked for', () => {
  it('is asked of the shapes as the stage draws them: a shape that is another shape from a later phase on is asked as that shape', () => {
    useDoc.getState().setDocument(phasesFixtureTurned())
    const { doc } = useDoc.getState()
    const { shapes, gone } = thereIn(doc, FIXTURE_PHASES.pilot, null)
    useUI.getState().holdPhase({ phase: FIXTURE_PHASES.pilot, shapes, gone })

    roomAsked(doc, 'n_ticket', 'n_build', new Set(Object.keys(doc.nodes)), new Set())
    const [asked] = vi.mocked(homeLoopRoom).mock.calls[0]
    expect(asked).toBe(withShapesOnStage(doc))
    expect(asked.nodes[FIXTURE_TURNED.shape]).not.toBe(doc.nodes[FIXTURE_TURNED.shape])
  })

  it('a drawing with its moves has each of those shapes on its place, as the shape of the file, and every other shape the very object', () => {
    const doc = phasesFixtureTurned()
    const moved = withMoves(doc, [{ id: FIXTURE_TURNED.shape, to: { x: 1, z: 2 } }])
    const { position, ...rest } = moved.nodes[FIXTURE_TURNED.shape]
    const { position: _was, ...before } = doc.nodes[FIXTURE_TURNED.shape]
    expect([position, rest]).toEqual([{ x: 1, z: 2 }, before])
    expect(moved.nodes.n_ticket).toBe(doc.nodes.n_ticket)
  })

  it('the pointer rests for a moment that a hand does not feel as a wait, and the glide is short', () => {
    expect(REST_MS).toBeGreaterThanOrEqual(150)
    expect(REST_MS).toBeLessThanOrEqual(200)
    expect(GLIDE_MS).toBe(160)
  })
})
