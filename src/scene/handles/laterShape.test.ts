// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { thereIn } from '../../model/phases'
import { FIXTURE_PHASES, FIXTURE_TURNED, phasesFixtureTurned } from '../../model/phasesFixture'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { expectNameSaidSafely } from '../../testing/namesSaid'
import { shortName } from '../../ui/phases/words'
import { IDLE, useHandleState } from './handleStore'
import { anotherShapeSays } from './laterShape'
import { startHeight, startResize } from './nodeDrags'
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
