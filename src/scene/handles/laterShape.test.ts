// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { thereIn } from '../../model/phases'
import { FIXTURE_MOVED, FIXTURE_PHASES, FIXTURE_TURNED, phasesFixtureMoved, phasesFixtureTurned } from '../../model/phasesFixture'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { expectNameSaidSafely } from '../../testing/namesSaid'
import { shortName } from '../../ui/phases/words'
import { IDLE, useHandleState } from './handleStore'
import { ASIDE_SAYS, BENT, bentFixture, BESIDE, PILOT, showPhase, TODAY } from './bentTestkit'
import { anotherShapeSays, bendsAsideAmong, bendsAsideOf, bendsAsideSays, moveStartsIn, movesFromPhaseOn, otherPlaceAmong, otherPlaceSays, placeRefused, pullRefusedSays, tidyRefusedSays } from './laterShape'
import { startAxisMove, startGroupResize, startHeight, startPlaneMove, startResize, startRotate } from './nodeDrags'
import { RESIZE_HANDLES } from './resizeMath'

/*
 * The handles of a shape that the stage draws as another shape than the file's: "Review", a reviewer of
 * "Today", is a database from "Pilot" on.
 */

const REVIEW = FIXTURE_TURNED.shape
const doc = () => useDoc.getState().doc
const said = (): string[] => useUI.getState().toasts.map((toast) => toast.message)

const hold = (phase: ID): void => {
  const { shapes, gone } = thereIn(doc(), phase, null)
  useUI.getState().holdPhase({ phase, shapes, gone })
}

/** A press of the left button on a handle, as the scene hands it on. */
function press(): ThreeEvent<PointerEvent> {
  const native = new PointerEvent('pointerdown', { button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: 300, clientY: 200 })
  return { nativeEvent: native, stopPropagation: () => {}, button: 0, clientX: 300, clientY: 200, pointerId: 1, pointerType: 'mouse' } as unknown as ThreeEvent<PointerEvent>
}

/** The pointer dragged a long way and let go. */
function dragAndLetGo(): void {
  for (const [type, x] of [['pointermove', 420], ['pointermove', 460], ['pointerup', 460]] as const) {
    window.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: 260 }))
  }
}

beforeEach(() => {
  useDoc.getState().setDocument(phasesFixtureTurned())
  useUI.setState({ toasts: [], gesture: null })
  useHandleState.setState({ ...IDLE })
})
afterEach(() => useUI.getState().holdPhase(null))

describe('the sentence of a handle that resizes nothing', () => {
  it('names the phase from which on the shape is another shape, and where it is resized', () => {
    expect(anotherShapeSays({ name: 'Pilot' })).toBe('From “Pilot” on this shape is drawn as a different shape. Show an earlier phase to resize it.')
  })

  it('is 120 letters at the most whatever the phase is named, and a name cannot close its marks', () => {
    expect(anotherShapeSays({ name: 'A very long name of a phase '.repeat(20) }).length).toBeLessThanOrEqual(120)
    expect(anotherShapeSays({ name: 'A name of a phase that is forty letters.' }).length).toBe(120)
    expect(anotherShapeSays({ name: 'So ” on' })).toContain('“So ’ on”')
  })

  it('says the phase on one line with a mark that is not seen written out by its number, and is 120 letters at the most for a name of such marks alone', () => {
    expectNameSaidSafely((name) => anotherShapeSays({ name }), { cut: (name) => shortName(name, 32) })
    expect(anotherShapeSays({ name: String.fromCharCode(0x200b).repeat(32) }).length).toBeLessThanOrEqual(120)
    const mixed = anotherShapeSays({ name: `A phase of thirty letters and ${String.fromCharCode(0x202e).repeat(3)}` })
    expect(mixed.length).toBeLessThanOrEqual(120)
    expect(mixed).not.toMatch(/\\u[0-9a-f]{0,3}(…|”)/)
  })
})

describe('a handle of a shape that is drawn as another shape than the file’s', () => {
  it.each([
    ['a handle of the frame', () => startResize(press(), REVIEW, RESIZE_HANDLES[0], 'nwse-resize')],
    ['the handle of the height', () => startHeight(press(), [REVIEW], { x: 0, y: 0, z: 0 }, 'ns-resize')],
  ])('resizes nothing and says from which phase on it is another shape: %s', (_name, start) => {
    hold(FIXTURE_PHASES.scale)
    const before = doc()
    start()
    expect(said()).toEqual(['From “Pilot” on this shape is drawn as a different shape. Show an earlier phase to resize it.'])
    // The press is the handle's: it is drawn as in use until the pointer is let go.
    expect(useHandleState.getState().pressed).not.toBeNull()
    dragAndLetGo()
    expect(useHandleState.getState().pressed).toBeNull()
    expect(doc()).toBe(before)
    expect(useDoc.getState().past).toHaveLength(0)
    expect(useUI.getState().gesture).toBeNull()
  })

  it('says nothing where the stage draws the shape of the file: with no phase shown and as of a phase before the change', () => {
    startResize(press(), REVIEW, RESIZE_HANDLES[0], 'nwse-resize')
    dragAndLetGo()
    hold(FIXTURE_PHASES.today)
    startResize(press(), REVIEW, RESIZE_HANDLES[0], 'nwse-resize')
    dragAndLetGo()
    expect(said()).toEqual([])
  })
})

describe('the sentence of an act that changes nothing where a shape stands in another place', () => {
  it('names the phase from which on the shape stands there, and where it is resized, turned or moved', () => {
    expect(otherPlaceSays({ name: 'Pilot' }, 'resize')).toBe('From “Pilot” on this shape stands in another place. Show an earlier phase to resize it.')
    expect(otherPlaceSays({ name: 'Pilot' }, 'turn')).toBe('From “Pilot” on this shape stands in another place. Show an earlier phase to turn it.')
    expect(otherPlaceSays({ name: 'Pilot' }, 'move')).toBe('From “Pilot” on this shape stands in another place. Show an earlier phase to move it.')
    expect(otherPlaceSays({ name: 'Pilot' }, 'arrange')).toBe('From “Pilot” on this shape stands in another place. Show an earlier phase to arrange it.')
  })

  it('is 120 letters at the most whatever the phase is named, and a name cannot close its marks', () => {
    for (const act of ['resize', 'turn', 'move', 'arrange'] as const) expect(otherPlaceSays({ name: 'A very long name of a phase '.repeat(20) }, act).length).toBeLessThanOrEqual(120)
    expect(otherPlaceSays({ name: 'A name of a phase that is forty letters.' }, 'resize').length).toBe(114)
    expect(otherPlaceSays({ name: 'So ” on' }, 'move')).toContain('“So ’ on”')
  })
})

describe('a shape that the stage draws at a place that it says of a later phase', () => {
  const MOVED = FIXTURE_MOVED.shape
  const NO_PLACE = { x: 0, y: 0, z: 0 }
  const REFUSED = (act: string): string => `From “Pilot” on this shape stands in another place. Show an earlier phase to ${act} it.`
  const STARTS = [
    ['a handle of the frame', 'resize', () => startResize(press(), MOVED, RESIZE_HANDLES[0], 'nwse-resize')],
    ['a corner of the frame of several', 'resize', () => startGroupResize(press(), [MOVED, 'n_build'], RESIZE_HANDLES[0], 'nwse-resize')],
    ['the handle of the height', 'resize', () => startHeight(press(), [MOVED], NO_PLACE, 'ns-resize')],
    ['the handle that turns', 'turn', () => startRotate(press(), MOVED, 'grab')],
    ['an arrow that moves', 'move', () => startAxisMove(press(), [MOVED], NO_PLACE, 'x', 'ew-resize')],
    ['the square that moves', 'move', () => startPlaneMove(press(), [MOVED], NO_PLACE)],
  ] as const
  beforeEach(() => useDoc.getState().setDocument(phasesFixtureMoved()))

  it.each(STARTS.filter(([, act]) => act === 'move'))('is not refused a move by %s while that phase is shown', (_name, _act, start) => {
    hold(FIXTURE_PHASES.scale)
    start()
    dragAndLetGo()
    expect(said()).toEqual([])
  })

  it.each(STARTS.filter(([, act]) => act !== 'move'))('is not changed by %s while that phase is shown: nothing is written, no step of Undo is made, and it says why', (_name, act, start) => {
    hold(FIXTURE_PHASES.scale)
    const before = doc()
    start()
    expect(said()).toEqual([REFUSED(act)])
    expect(useHandleState.getState().pressed).not.toBeNull()
    dragAndLetGo()
    expect(useHandleState.getState().pressed).toBeNull()
    expect(doc()).toBe(before)
    expect(useDoc.getState().past).toHaveLength(0)
    expect(useUI.getState().gesture).toBeNull()
  })

  it.each(STARTS)('is not refused %s with no phase shown and with an earlier phase shown', (_name, _act, start) => {
    for (const shown of [null, FIXTURE_PHASES.today]) {
      if (shown) hold(shown)
      start()
      dragAndLetGo()
    }
    expect(said()).toEqual([])
  })

  it('refuses a move of a zone in which it rides along, and no resize of that zone', () => {
    const { position } = doc().nodes[MOVED]
    useDoc.getState().apply((draft) => {
      draft.nodes.n_zone = { ...draft.nodes[MOVED], id: 'n_zone', kind: 'zone', concept: undefined, later: undefined, position: { ...position }, size: { width: 400, depth: 400, height: 0 } }
    })
    hold(FIXTURE_PHASES.pilot)
    expect(otherPlaceAmong(['n_zone'], 'move')?.name).toBe('Pilot')
    expect(otherPlaceAmong(['n_zone'], 'arrange')?.name).toBe('Pilot')
    expect(otherPlaceAmong(['n_zone'], 'resize')).toBeUndefined()
    expect(placeRefused(['n_zone'], 'move')).toBe(true)
    expect(placeRefused(['n_build'], 'move')).toBe(false)
    expect(said()).toEqual([REFUSED('move')])
  })

  it('says the sentence of another shape for a resize and a height where it is another shape too, and its own for a turn', () => {
    useDoc.getState().apply((draft) => {
      draft.nodes[MOVED].later = [{ from: FIXTURE_PHASES.pilot, concept: 'database', position: { ...FIXTURE_MOVED.later[0].position } }]
    })
    hold(FIXTURE_PHASES.pilot)
    const saidBy = (start: () => void): string[] => {
      useUI.setState({ toasts: [] })
      start()
      dragAndLetGo()
      return said()
    }
    expect(saidBy(() => startResize(press(), MOVED, RESIZE_HANDLES[0], 'nwse-resize'))).toEqual([anotherShapeSays({ name: 'Pilot' })])
    expect(saidBy(() => startHeight(press(), [MOVED], NO_PLACE, 'ns-resize'))).toEqual([anotherShapeSays({ name: 'Pilot' })])
    expect(saidBy(() => startRotate(press(), MOVED, 'grab'))).toEqual([REFUSED('turn')])
  })
})

describe('the sentence of a pull that bends nothing where an end of the connector stands elsewhere', () => {
  it('names the phase from which on the end stands there, and sends a person to an earlier phase only where one draws the connector', () => {
    expect(bendsAsideSays({ name: 'Pilot' }, true)).toBe('From “Pilot” on an end of this connector stands elsewhere. Show an earlier phase to bend it.')
    expect(bendsAsideSays({ name: 'Pilot' }, false)).toBe('From “Pilot” on an end of this connector stands elsewhere. Its route is automatic there.')
  })

  it('is 120 letters at the most whatever the phase is named, and a name cannot close its marks', () => {
    for (const earlier of [true, false]) expect(bendsAsideSays({ name: 'A very long name of a phase '.repeat(20) }, earlier).length).toBeLessThanOrEqual(120)
    expect(bendsAsideSays({ name: 'A name of a phase of 32 letters..' }, true).length).toBe(119)
    expect(bendsAsideSays({ name: 'A name of a phase of 32 letters..' }, false).length).toBe(115)
    expect(bendsAsideSays({ name: 'So ” on' }, true)).toContain('“So ’ on”')
  })
})

describe('a connector of which the stage sets the bend points aside', () => {
  beforeEach(() => useDoc.getState().setDocument(phasesFixtureMoved()))

  it('is asked of the document of the store: none with no phase and with the first phase, the phase from which on an end stands elsewhere after it', () => {
    const asked = (): Array<string | undefined> => ['e_review_manual_deploy', 'e_review_deploy_pipeline', 'e_ticket_build', 'no such connector'].map((id) => bendsAsideOf(id)?.name)
    expect(asked()).toEqual([undefined, undefined, undefined, undefined])
    hold(FIXTURE_PHASES.today)
    expect(asked()).toEqual([undefined, undefined, undefined, undefined])
    hold(FIXTURE_PHASES.scale)
    expect(asked()).toEqual(['Pilot', 'Pilot', undefined, undefined])
  })

  it('says why a pull bends nothing: with an earlier phase to show where one draws the connector, and without where it came in after the shape moved', () => {
    expect(pullRefusedSays('e_review_manual_deploy')).toBeUndefined()
    hold(FIXTURE_PHASES.pilot)
    expect(pullRefusedSays('e_review_manual_deploy')).toBe('From “Pilot” on an end of this connector stands elsewhere. Show an earlier phase to bend it.')
    expect(pullRefusedSays('e_reviewer_agent_review')).toBe('From “Pilot” on an end of this connector stands elsewhere. Its route is automatic there.')
    expect(pullRefusedSays('e_ticket_build')).toBeUndefined()
    hold(FIXTURE_PHASES.scale)
    expect(pullRefusedSays('e_review_deploy_pipeline')).toBe('From “Pilot” on an end of this connector stands elsewhere. Its route is automatic there.')
  })
})

describe('the one question of a move made by hand: does it count from the phase in hand on', () => {
  const MOVED = FIXTURE_MOVED.shape
  beforeEach(() => useDoc.getState().setDocument(phasesFixtureMoved()))
  afterEach(() => useUI.getState().holdPhase(null))

  it('a move of shapes does, and it starts from the drawing as the stage draws it: a shape that the phase draws elsewhere stands there, every other shape is the one of the file', () => {
    hold(FIXTURE_PHASES.pilot)
    expect(movesFromPhaseOn([MOVED, 'n_build'])).toBe(true)
    const starts = moveStartsIn(true)
    expect(starts.nodes[MOVED].position).toEqual(FIXTURE_MOVED.later[0].position)
    expect(starts.nodes.n_build).toBe(doc().nodes.n_build)
  })

  it('a move that takes a zone along does not: it is of every phase and starts from the file', () => {
    useDoc.getState().apply((draft) => {
      draft.nodes.n_zone = { ...draft.nodes.n_build, id: 'n_zone', kind: 'zone', concept: undefined, size: { width: 400, depth: 400, height: 0 } }
    })
    hold(FIXTURE_PHASES.pilot)
    expect(movesFromPhaseOn(['n_build', 'n_zone'])).toBe(false)
    expect(moveStartsIn(false)).toBe(doc())
  })

  it('with no phase shown the drawing as the stage draws it is the file itself', () => {
    expect(moveStartsIn(true)).toBe(doc())
  })
})

describe('the one question for several connectors, and the sentence of a tidy that tidied nothing', () => {
  afterEach(() => showPhase(null))

  it('answers the phase of the first of them that the stage draws without the bend points of the file, bent by hand or not', () => {
    useDoc.getState().setDocument(bentFixture())
    showPhase(PILOT)
    expect(bendsAsideAmong([BESIDE, BENT])?.name).toBe('Pilot')
    expect(bendsAsideAmong([BESIDE, 'e_build_review'])?.name).toBe('Pilot')
    expect(bendsAsideAmong([BESIDE, 'e_ticket_build'])).toBeUndefined()
    expect(bendsAsideAmong([])).toBeUndefined()
    expect(pullRefusedSays(BENT)).toBe(ASIDE_SAYS)
    for (const phase of [TODAY, null]) {
      showPhase(phase)
      expect(bendsAsideAmong([BESIDE, BENT, 'e_build_review']), String(phase)).toBeUndefined()
    }
  })

  it('answers the earliest of their phases, whichever connector comes first: the phase before it tidies', () => {
    const drawing = bentFixture()
    const ticket = drawing.nodes.n_ticket
    ticket.later = [{ from: FIXTURE_PHASES.scale, position: { x: ticket.position.x, z: ticket.position.z - 300 } }]
    useDoc.getState().setDocument(drawing)
    showPhase(FIXTURE_PHASES.scale)
    expect(bendsAsideOf('e_ticket_build')?.name).toBe('Scale')
    expect(bendsAsideAmong(['e_ticket_build', BENT])?.name).toBe('Pilot')
    expect(bendsAsideAmong([BENT, 'e_ticket_build'])?.name).toBe('Pilot')
  })

  it('names the phase from which on the end stands there, and sends a person to an earlier phase', () => {
    expect(tidyRefusedSays({ name: 'Pilot' })).toBe('From “Pilot” on an end of a connector stands elsewhere. Show an earlier phase to tidy them.')
  })

  it('is 120 letters at the most whatever the phase is named, and a name cannot close its marks', () => {
    expect(tidyRefusedSays({ name: 'A very long name of a phase '.repeat(20) }).length).toBeLessThanOrEqual(120)
    expect(tidyRefusedSays({ name: 'A name of a phase of 32 letters..' }).length).toBe(118)
    expect(tidyRefusedSays({ name: 'So ” on' })).toContain('“So ’ on”')
  })
})
