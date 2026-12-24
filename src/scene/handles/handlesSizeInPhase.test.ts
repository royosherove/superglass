// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { pressPhase } from '../../commands/phaseShownTestkit'
import { FIXTURE_MOVED, FIXTURE_PHASES, phasesFixture, phasesFixtureMoved } from '../../model/phasesFixture'
import { drawnSized, sizedFromPhaseOnBreaks } from '../../model/testing/sizesByPhase'
import { IN_THE_YARD, YARD, yardFixture } from '../../model/testing/zoneYard'
import type { ArchDocument, Vec2 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { READ_AS_WRITTEN, readAgain } from '../../testing/readAgain'
import { IDLE, useHandleState } from './handleStore'
import { startGroupResize, startHeight, startResize, startRotate } from './nodeDrags'
import { RESIZE_HANDLES, resizeHandlePoint } from './resizeMath'

/*
 * The handles of a shape while a later phase is shown: a pull sizes the shape from that phase on.
 *
 * The scene is a stand-in camera that looks straight down with one pixel per world unit: a pointer at client
 * (x, y) is over the plan's point (x, z = y), and at the height -y on an upright.
 */
vi.mock('../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  screenToVertical: (_x: number, y: number) => -y,
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../interaction', () => ({ interaction: { claimPointer: vi.fn() } }))

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
/** Two shapes that the first phase draws; in the drawing that says so the first stands in another place from Pilot on. */
const [REVIEW, BUILD] = [FIXTURE_MOVED.shape, 'n_build']
const SOUTH_EAST = RESIZE_HANDLES.find((handle) => handle.id === 'se')!
const NO_PLACE = { x: 0, y: 0, z: 0 }

const doc = () => useDoc.getState().doc
const steps = () => useDoc.getState().past.length
const said = (): string[] => useUI.getState().toasts.map((toast) => toast.message)
const drawnAt = (phase: string, id: string = REVIEW) => drawnSized(doc(), phase, id)

function press(at: Vec2): ThreeEvent<PointerEvent> {
  const native = new PointerEvent('pointerdown', { button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: at.x, clientY: at.z })
  return { clientX: at.x, clientY: at.z, button: 0, pointerId: 1, pointerType: 'mouse', ctrlKey: false, nativeEvent: native, stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>
}

/** The pointer dragged from `from` by `by` in two moves, and let go there. */
function dragAndLetGo(from: Vec2, by: Vec2): void {
  const to = { x: from.x + by.x, z: from.z + by.z }
  for (const [type, at] of [['pointermove', { x: from.x + by.x / 2, z: from.z + by.z / 2 }], ['pointermove', to], ['pointerup', to]] as const) {
    window.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, isPrimary: true, pointerId: 1, clientX: at.x, clientY: at.z, ctrlKey: true }))
  }
}

/** Opens a drawing with that phase shown as a press on it shows it; null shows none. */
function open(made: ArchDocument, phase: string | null): ArchDocument {
  useDoc.getState().setDocument(made)
  useUI.setState({ toasts: [], gesture: null })
  useHandleState.setState({ ...IDLE })
  pressPhase(phase)
  return doc()
}

/** The south-east corner of the shape as that phase draws it. */
const cornerAt = (phase: string): Vec2 => resizeHandlePoint({ ...doc().nodes[REVIEW], ...drawnAt(phase) }, SOUTH_EAST)

/** Each pull on a handle that sizes shapes, with the shapes that it sizes: it starts where the phase draws the handle. */
const PULLS = [
  ['a corner of the shape', [REVIEW], (phase: string) => (startResize(press(cornerAt(phase)), REVIEW, SOUTH_EAST, 'nwse-resize'), dragAndLetGo(cornerAt(phase), { x: 40, z: 40 }))],
  ['the handle of the height', [REVIEW], () => (startHeight(press({ x: 0, z: 0 }), [REVIEW], NO_PLACE, 'ns-resize'), dragAndLetGo({ x: 0, z: 0 }, { x: 0, z: -40 }))],
  ['a corner of the frame of several', [REVIEW, BUILD], () => (startGroupResize(press({ x: 0, z: 0 }), [REVIEW, BUILD], SOUTH_EAST, 'nwse-resize'), dragAndLetGo({ x: 0, z: 0 }, { x: 60, z: 60 }))],
] as const

afterEach(() => pressPhase(null))

describe('a pull on a handle that sizes shapes while a later phase is shown', () => {
  it.each(PULLS)('%s sizes them from that phase on: earlier phases draw every shape as they did, nothing is refused, and the pull is one step of Undo', (_name, sized, pull) => {
    for (const drawing of [phasesFixture, phasesFixtureMoved]) {
      for (const phase of [PILOT, SCALE]) {
        const told = `${drawing.name} ${phase}`
        const was = open(drawing(), phase)
        pull(phase)
        expect(said(), told).toEqual([])
        expect(sizedFromPhaseOnBreaks(was, doc(), phase, sized), told).toEqual([])
        expect(steps(), told).toBe(1)
        expect(readAgain(doc()), told).toMatchObject(READ_AS_WRITTEN)
        useDoc.getState().undo()
        expect(doc(), told).toBe(was)
      }
    }
  })

  it('a corner of a zone sizes the zone from that phase on and leaves what stands in it where and as it is', () => {
    const was = open(yardFixture(), PILOT)
    const corner = resizeHandlePoint(was.nodes[YARD], SOUTH_EAST)
    startResize(press(corner), YARD, SOUTH_EAST, 'nwse-resize')
    dragAndLetGo(corner, { x: 40, z: 40 })
    expect(said()).toEqual([])
    const [entry] = doc().nodes[YARD].later ?? []
    expect([entry?.from, Object.keys(entry ?? {}).sort()]).toEqual([PILOT, ['from', 'position', 'size']])
    expect(doc().nodes[YARD]).toEqual({ ...was.nodes[YARD], later: [entry] })
    for (const id of IN_THE_YARD.filter((one) => one !== YARD)) expect(doc().nodes[id], id).toBe(was.nodes[id])
    expect(steps()).toBe(1)
    useDoc.getState().undo()
    expect(doc()).toBe(was)
  })

  it('a corner of the shape starts where the phase draws it: the corner across stays where that phase has it', () => {
    open(phasesFixtureMoved(), PILOT)
    const { position, size } = drawnAt(PILOT)
    const across = { x: position.x - size.width / 2, z: position.z - size.depth / 2 }
    startResize(press(cornerAt(PILOT)), REVIEW, SOUTH_EAST, 'nwse-resize')
    dragAndLetGo(cornerAt(PILOT), { x: 40, z: 40 })
    const now = drawnAt(PILOT)
    expect(now.size.width).toBe(size.width + 40)
    expect({ x: now.position.x - now.size.width / 2, z: now.position.z - now.size.depth / 2 }).toEqual(across)
  })

  it.each(PULLS)('%s writes the size of the file with no phase shown and with the first phase shown', (_name, sized, pull) => {
    for (const phase of [null, TODAY]) {
      const was = open(phasesFixture(), phase)
      pull(TODAY)
      for (const id of sized) {
        expect(doc().nodes[id].size, `${phase}`).not.toEqual(was.nodes[id].size)
        expect(doc().nodes[id].later, `${phase}`).toBeUndefined()
      }
      expect(steps(), `${phase}`).toBe(1)
    }
  })
})

describe('the handle that turns a shape while a later phase is shown', () => {
  it('turns it about the middle where that phase draws it, in every phase, and is refused nowhere', () => {
    const was = open(phasesFixtureMoved(), PILOT)
    const { position } = drawnAt(PILOT)
    // From straight below the middle as drawn to its right: a quarter of a turn.
    startRotate(press({ x: position.x, z: position.z + 100 }), REVIEW, 'grab')
    dragAndLetGo({ x: position.x, z: position.z + 100 }, { x: 100, z: -100 })
    expect(said()).toEqual([])
    expect(Math.abs(doc().nodes[REVIEW].rotation - was.nodes[REVIEW].rotation) % 180).toBe(90)
    expect(doc().nodes[REVIEW].later).toEqual(was.nodes[REVIEW].later)
    expect(steps()).toBe(1)
  })
})
