// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { archHeights, passedHeights } from '../../geometry/homeLoopArch'
import { homeLoopEndByHand, layoutHomeLoops, wayBackOutside, wayOutOutside, ringPoint } from '../../geometry/homeLoopLayout'
import type { HomeLoopEnd, LaidHomeLoop } from '../../geometry/homeLoopLayout'
import { drawingOf, passing } from '../../geometry/testing/homeLoops'
import type { Placed } from '../../geometry/testing/homeLoops'
import { drawnAsFile, showLaterNames, wearNames } from '../../commands/phaseShownTestkit'
import { selectionColor } from '../../model/colors'
import { nodeTopY } from '../../model/geometry'
import { homeLoopsOf } from '../../model/homeLoop'
import type { ArchDocument, HomeLoop, NodeItem, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { HOME_LOOP_LOOK } from '../homeLoops/drawn'
import { drawLoop } from '../homeLoops/sheaves'
import { useVisuals } from '../interaction/visuals'
import { HANDLING_SAYS } from './edgeDrags'
import { IDLE, useHandleState } from './handleStore'
import { loopEndPlaces, startLoopEndDrag } from './loopDrags'

/**
 * The handles on the two ends of a picked loop: where they stand, and what dragging one does, against the real
 * drag, the real stores and the layout of the loops. The scene is a stand-in camera that looks straight down with
 * one pixel per world unit: a pointer at client (x, y) is over the plan point (x, z = y).
 */
vi.mock('../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  worldToScreen: (p: Vec3) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../interaction', () => ({ interaction: { claimPointer: vi.fn() } }))

function press(x: number, y: number): ThreeEvent<PointerEvent> {
  const native = new PointerEvent('pointerdown', { button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y })
  return { clientX: x, clientY: y, button: 0, pointerId: 1, pointerType: 'mouse', ctrlKey: false, nativeEvent: native, stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>
}

function fire(type: 'pointermove' | 'pointerup', x: number, y: number): void {
  window.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, isPrimary: true, pointerId: 1, clientX: x, clientY: y }))
}

const HOME: Placed = { id: 'h', x: 0, z: 0 }
const EAST: Placed = { id: 'e', x: 400, z: 0 }
/** Five degrees from `EAST` as the home sees them: two loops there cannot both be thin enough. Its south edge lies clear of `EAST`. */
const BESIDE_EAST: Placed = { id: 'b', x: 398.5, z: 34.9 }
const SOUTH: Placed = { id: 's', x: 0, z: 300 }
const WEST: Placed = { id: 'w', x: -400, z: 0 }

const doc = (): ArchDocument => useDoc.getState().doc
const loop = (id: string): HomeLoop => homeLoopsOf(doc()).find((one) => one.id === id) as HomeLoop
const laidNow = (id: string): LaidHomeLoop => layoutHomeLoops(doc()).get(id) as LaidHomeLoop
const toasts = (): string[] => useUI.getState().toasts.map((toast) => toast.message)
const draft = () => useVisuals.getState().homeLoopDraft
/** What the store holds that a change would turn: the document, the steps of Undo and Redo, and the unsaved mark. */
const held = () => {
  const { doc: document, past, future, dirty } = useDoc.getState()
  return [document, past, future, dirty] as const
}
const sameAs = (now: ReturnType<typeof held>, before: ReturnType<typeof held>): boolean => now.every((part, at) => part === before[at])

function open(drawing: ArchDocument, viewMode: '2d' | '3d' = '2d'): void {
  useDoc.getState().setDocument(drawing)
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, pickedHomeLoopId: homeLoopsOf(drawing)[0].id, viewMode, gesture: null, toasts: [], focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null })
}

/** Takes hold of the handle on an end of a loop and carries it to the plan point (x, z), in two moves; lets it go there unless told to hold it. */
function carry(id: string, end: HomeLoopEnd, x: number, z: number, hold = false): void {
  const at = (loopEndPlaces(doc(), laidNow(id), null) as Record<HomeLoopEnd, Vec3>)[end]
  expect(startLoopEndDrag(press(at.x, at.z), id, end, at)).toBe(true)
  fire('pointermove', (at.x + x) / 2, (at.z + z) / 2)
  fire('pointermove', x, z)
  if (!hold) fire('pointerup', x, z)
}

/** How far a plan point lies from the outline of a box that is not turned, in the diagram's units. */
function fromOutline(box: NodeItem, point: Vec3): number {
  const [dx, dz] = [Math.abs(point.x - box.position.x) - box.size.width / 2, Math.abs(point.z - box.position.z) - box.size.depth / 2]
  return dx > 0 || dz > 0 ? Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) : -Math.max(dx, dz)
}

afterEach(drawnAsFile)
beforeEach(() => {
  open(drawingOf([HOME, EAST, SOUTH, WEST], [['h', 'e']]))
  useHandleState.setState({ ...IDLE })
  useVisuals.setState({ homeLoopDraft: null })
})

describe('where the two handles of a loop stand', () => {
  const flat = (id = 'h>e') => loopEndPlaces(doc(), laidNow(id), null) as Record<HomeLoopEnd, Vec3>

  it('in the flat view each stands on the line of the loop at the outline of its shape, at the height of the line: the trip out leaves there and lands there', () => {
    const { home, end } = flat()
    const out = wayOutOutside(laidNow('h>e'), doc().nodes.h, doc().nodes.e)
    expect([home.x, home.z]).toEqual(Object.values(ringPoint(laidNow('h>e'), out?.from as number)))
    expect([end.x, end.z]).toEqual(Object.values(ringPoint(laidNow('h>e'), out?.to as number)))
    expect(fromOutline(doc().nodes.h, home)).toBeLessThan(2)
    expect(fromOutline(doc().nodes.e, end)).toBeLessThan(2)
    expect([home.y, end.y]).toEqual([HOME_LOOP_LOOK.lift, HOME_LOOP_LOOK.lift])
  })

  it('so they do on a loop that passes a shape', () => {
    open(passing(drawingOf([HOME, EAST, { id: 'm', x: 200, z: -140 }], [['h', 'e']]), 'h>e', 'h', ['m']))
    const { home, end } = flat()
    expect(fromOutline(doc().nodes.h, home)).toBeLessThan(2)
    expect(fromOutline(doc().nodes.e, end)).toBeLessThan(2)
  })

  it('where a trip stands as an arch they stand at its two feet, each at the top of its shape: the start on the shape that the loop starts at, whichever trip stands', () => {
    const laid = laidNow('h>e')
    const [h, e] = [doc().nodes.h, doc().nodes.e]
    const [out, back] = [wayOutOutside(laid, h, e), wayBackOutside(laid, h, e)]
    const at = (angle: number, shape: NodeItem): Vec3 => ({ ...ringPoint(laid, angle), y: nodeTopY(doc(), shape) })
    const sorted = (place: Vec3) => [place.x, place.y, place.z]
    const byWayOut = loopEndPlaces(doc(), laid, 'wayOut') as Record<HomeLoopEnd, Vec3>
    expect([sorted(byWayOut.home), sorted(byWayOut.end)]).toEqual([sorted(at(out?.from as number, h)), sorted(at(out?.to as number, e))])
    const byWayBack = loopEndPlaces(doc(), laid, 'wayBack') as Record<HomeLoopEnd, Vec3>
    expect([sorted(byWayBack.home), sorted(byWayBack.end)]).toEqual([sorted(at(back?.to as number, h)), sorted(at(back?.from as number, e))])
    for (const places of [byWayOut, byWayBack]) {
      expect(fromOutline(h, places.home)).toBeLessThan(2)
      expect(fromOutline(e, places.end)).toBeLessThan(2)
    }
  })

  it('a trip that passes a shape stands as hops: the handles are at the first foot of the first and the last foot of the last', () => {
    open(passing(drawingOf([HOME, EAST, { id: 'm', x: 200, z: -140 }], [['h', 'e']]), 'h>e', 'h', ['m']))
    const { home, end } = loopEndPlaces(doc(), laidNow('h>e'), 'wayOut') as Record<HomeLoopEnd, Vec3>
    expect(fromOutline(doc().nodes.h, home)).toBeLessThan(2)
    expect(fromOutline(doc().nodes.e, end)).toBeLessThan(2)
    expect([home.y, end.y]).toEqual([nodeTopY(doc(), doc().nodes.h), nodeTopY(doc(), doc().nodes.e)])
  })

  it('a loop of which nothing is drawn has none', () => {
    open(drawingOf([HOME, { id: 'on', x: 0, z: 0 }], [['h', 'on']]))
    expect(loopEndPlaces(doc(), laidNow('h>on'), null)).toBeNull()
    expect(loopEndPlaces(doc(), laidNow('h>on'), 'wayOut')).toBeNull()
  })
})

describe('an end of a picked loop dragged by its handle', () => {
  it('let go on another shape, the same loop runs there: its id and its colour, one step of Undo, still picked, and Undo puts it back', () => {
    const before = doc()
    const was = loop('h>e')
    carry('h>e', 'end', 0, 300)
    expect(loop('h>e')).toEqual({ ...was, end: 's' })
    expect(homeLoopsOf(doc())).toHaveLength(1)
    expect(useDoc.getState().past).toHaveLength(1)
    expect([useUI.getState().pickedHomeLoopId, useUI.getState().gesture, toasts(), draft()]).toEqual(['h>e', null, [], null])
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('the handle of the start moves the start', () => {
    carry('h>e', 'home', -400, 0)
    expect(loop('h>e')).toMatchObject({ id: 'h>e', home: 'w', end: 'e' })
    expect(useDoc.getState().past).toHaveLength(1)
  })

  it('nothing is put into the store before the release: the document, the steps and the unsaved mark are the very ones through every move', () => {
    const before = held()
    carry('h>e', 'end', 0, 300, true)
    expect(sameAs(held(), before)).toBe(true)
    fire('pointermove', 200, 500)
    expect(sameAs(held(), before)).toBe(true)
    fire('pointermove', -400, 0)
    expect(sameAs(held(), before)).toBe(true)
    fire('pointerup', -400, 0)
    expect(loop('h>e').end).toBe('w')
    expect(useDoc.getState().past).toEqual([before[0]])
  })

  it('the window loses focus while an end is held over a shape that takes it: the loop runs where it ran, no step is laid and nothing is said', () => {
    const before = held()
    carry('h>e', 'end', 0, 300, true)
    window.dispatchEvent(new Event('blur'))
    expect(sameAs(held(), before)).toBe(true)
    expect([useUI.getState().gesture, toasts(), draft()]).toEqual([null, [], null])
  })

  it('over a shape that takes the end the ghost is the loop as the layout then lays it, in the colour of the picked loop, and the loop as it stood is left out of the stage', () => {
    carry('h>e', 'end', 0, 300, true)
    const answer = homeLoopEndByHand(doc(), 'h>e', 'end', 's', new Set(Object.keys(doc().nodes)))
    if (answer.why !== null) throw new Error(answer.why)
    const { background } = doc().settings
    const color = selectionColor(background)
    const lies = drawLoop({ laid: answer.laid, home: doc().nodes.h, end: doc().nodes.s, color, background, level: 0, arch: null }, 'wayOut')
    expect(draft()).toEqual({ homeId: 'h', over: { endId: 's', why: null }, drawn: { ...lies, color }, carried: { loopId: 'h>e', end: 'end', at: { x: 0, y: 0, z: 300 } } })
    expect(useUI.getState().gesture).toBe('move')
    fire('pointerup', 0, 300)
  })

  it('in the 3D view the ghost over such a shape stands as the arch of the loop as it will lie, with its dashed line on the floor', () => {
    open(doc(), '3d')
    carry('h>e', 'end', 0, 300, true)
    const answer = homeLoopEndByHand(doc(), 'h>e', 'end', 's', new Set(Object.keys(doc().nodes)))
    if (answer.why !== null) throw new Error(answer.why)
    const { background } = doc().settings
    const color = selectionColor(background)
    const lies = drawLoop({ laid: answer.laid, home: doc().nodes.h, end: doc().nodes.s, color, background, level: 0, arch: archHeights(doc(), answer.laid), passed: passedHeights(doc(), answer.laid) }, 'wayOut')
    expect(draft()?.drawn).toEqual({ ...lies, color })
    expect(lies.shadow?.pieces.length).toBeGreaterThan(0)
    expect(Math.max(...lies.segments.map((point) => point.y))).toBeGreaterThan(nodeTopY(doc(), doc().nodes.h))
    fire('pointerup', 0, 300)
    expect(loop('h>e').end).toBe('s')
  })

  it('over empty space the ghost runs flat from the end that stays to the pointer, and a release there leaves the loop as it was and says the sentence of a connector', () => {
    const before = held()
    carry('h>e', 'end', 200, 500, true)
    expect(draft()).toMatchObject({ homeId: 'h', over: null, carried: { loopId: 'h>e', end: 'end', at: { x: 200, y: 0, z: 500 } } })
    const ghost = draft()?.drawn
    expect(ghost?.segments.length).toBeGreaterThan(0)
    expect(new Set(ghost?.segments.map((point) => point.y))).toEqual(new Set([HOME_LOOP_LOOK.lift]))
    fire('pointerup', 200, 500)
    expect(sameAs(held(), before)).toBe(true)
    expect([toasts(), draft()]).toEqual([[HANDLING_SAYS.noShape], null])
  })

  it('Escape leaves the loop as it was, lays no step and says nothing', () => {
    const before = held()
    carry('h>e', 'end', 0, 300, true)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(sameAs(held(), before)).toBe(true)
    expect([toasts(), draft(), useUI.getState().gesture, useUI.getState().pickedHomeLoopId]).toEqual([[], null, null, 'h>e'])
  })

  it('a press that does not travel changes nothing and says nothing', () => {
    const before = held()
    const at = (loopEndPlaces(doc(), laidNow('h>e'), null) as Record<HomeLoopEnd, Vec3>).end
    expect(startLoopEndDrag(press(at.x, at.z), 'h>e', 'end', at)).toBe(true)
    fire('pointerup', at.x, at.z)
    expect(sameAs(held(), before)).toBe(true)
    expect([toasts(), draft()]).toEqual([[], null])
  })

  it('a handle pressed within 24 px of its middle keeps the pointer where it took hold; pressed further off, the end follows the pointer', () => {
    const handle = (loopEndPlaces(doc(), laidNow('h>e'), null) as Record<HomeLoopEnd, Vec3>).end
    for (const [off, put] of [[10, 200], [30, 230]]) {
      expect(startLoopEndDrag(press(handle.x + off, handle.z), 'h>e', 'end', handle)).toBe(true)
      fire('pointermove', 100 + off, 250)
      fire('pointermove', 200 + off, 500)
      const at = draft()?.carried?.at
      fire('pointerup', 200 + off, 500)
      expect(at, `pressed ${off} px from the middle`).toMatchObject({ x: put, z: 500 })
    }
  })

  it('back within 2 px of where it was picked up, an end is where it was', () => {
    const before = held()
    const at = (loopEndPlaces(doc(), laidNow('h>e'), null) as Record<HomeLoopEnd, Vec3>).end
    // Off its own shape, on the line from the middle of the shape through the handle: so many px from where it was picked up.
    const { position } = doc().nodes.e
    const [dx, dz] = [at.x - position.x, at.z - position.z]
    const away = (px: number): [number, number] => [at.x + (dx / Math.hypot(dx, dz)) * px, at.z + (dz / Math.hypot(dx, dz)) * px]
    expect(startLoopEndDrag(press(at.x, at.z), 'h>e', 'end', at)).toBe(true)
    fire('pointermove', 200, 500)
    fire('pointermove', ...away(4))
    const further = draft()
    fire('pointermove', ...away(1))
    const back = draft()
    fire('pointerup', ...away(1))
    expect(further?.carried?.at?.x).toBeCloseTo(away(4)[0])
    expect(back).toEqual({ homeId: 'h', over: null, drawn: null, carried: { loopId: 'h>e', end: 'end', at: null } })
    expect(sameAs(held(), before)).toBe(true)
    expect(toasts()).toEqual([])
  })

  it('back over the shape that the end is on, the loop is drawn as it was, and a release there changes nothing and says nothing', () => {
    const before = held()
    carry('h>e', 'end', 0, 300, true)
    fire('pointermove', 400, 0)
    expect(draft()).toEqual({ homeId: 'h', over: null, drawn: null, carried: { loopId: 'h>e', end: 'end', at: null } })
    fire('pointerup', 400, 0)
    expect(sameAs(held(), before)).toBe(true)
    expect(toasts()).toEqual([])
  })

  it('the shape that has the other end takes neither end: the loop is not turned round, and one message says why', () => {
    const before = held()
    carry('h>e', 'end', 0, 0, true)
    expect(draft()?.over).toEqual({ endId: 'h', why: 'otherEnd' })
    fire('pointerup', 0, 0)
    carry('h>e', 'home', 400, 0)
    expect(sameAs(held(), before)).toBe(true)
    expect(toasts()).toEqual(['The other end of the loop is on "h". This end went back to where it was.', 'The other end of the loop is on "e". This end went back to where it was.'])
  })

  it('a pair that has its loop in that direction takes no second: the loop is as it was, and one message says why', () => {
    open(drawingOf([HOME, EAST, SOUTH], [['h', 'e'], ['h', 's']]))
    const before = held()
    carry('h>e', 'end', 0, 300)
    expect(sameAs(held(), before)).toBe(true)
    expect(toasts()).toEqual(['There is already a loop from "h" to "s". This end went back to where it was.'])
  })

  it('where the moved loop would overlap another it is as it was, and one message says why', () => {
    open(drawingOf([HOME, EAST, BESIDE_EAST, SOUTH], [['h', 's'], ['h', 'e']]))
    const before = held()
    carry('h>s', 'end', 398.5, 70, true)
    expect(draft()?.over).toEqual({ endId: 'b', why: 'noRoom' })
    fire('pointerup', 398.5, 70)
    expect(sameAs(held(), before)).toBe(true)
    expect(toasts()).toEqual(['No room for a loop to "b": it would overlap another loop. This end went back to where it was.'])
  })

  it('a shape that the loop passes takes the end: it is passed no longer, and one message says so after the release', () => {
    open(passing(drawingOf([HOME, EAST, { id: 'm', x: 200, z: -140 }], [['h', 'e']]), 'h>e', 'h', ['m']))
    const before = doc()
    carry('h>e', 'end', 200, -140)
    expect(loop('h>e')).toEqual({ id: 'h>e', home: 'h', end: 'm', color: '#41e0ff' })
    expect(toasts()).toEqual(['The loop no longer passes "m".'])
    expect(useDoc.getState().past).toEqual([before])
    useDoc.getState().undo()
    expect(loop('h>e').out).toEqual(['m'])
  })

  it('each message names a shape as the stage draws it: by the phase that is shown, and by the step that is told', () => {
    open(drawingOf([HOME, EAST, SOUTH], [['h', 'e'], ['h', 's']]))
    showLaterNames({ s: 'Second look' })
    carry('h>e', 'end', 0, 300)
    wearNames({ s: 'Look at noon' })
    carry('h>e', 'end', 0, 300)
    expect(toasts()).toEqual(['Second look', 'Look at noon'].map((name) => `There is already a loop from "h" to "${name}". This end went back to where it was.`))
    open(passing(drawingOf([HOME, EAST, { id: 'm', x: 200, z: -140 }], [['h', 'e']]), 'h>e', 'h', ['m']))
    wearNames({})
    showLaterNames({ m: 'Third look' })
    carry('h>e', 'end', 200, -140)
    expect(toasts()).toEqual(['The loop no longer passes "Third look".'])
  })

  it('an end that moves on elsewhere keeps the shape that the loop passes, and nothing is said', () => {
    open(passing(drawingOf([HOME, EAST, { id: 'm', x: 200, z: -140 }, { id: 'f', x: 800, z: 0 }], [['h', 'e']]), 'h>e', 'h', ['m']))
    carry('h>e', 'end', 800, 0)
    expect(loop('h>e')).toEqual({ id: 'h>e', home: 'h', end: 'f', color: '#41e0ff', out: ['m'] })
    expect(toasts()).toEqual([])
  })

  it('a zone takes an end where a new loop may end on it, and none from a shape that stands in it', () => {
    open(drawingOf([{ id: 'zone', x: 0, z: 600, width: 600, depth: 300, kind: 'zone' }, { id: 'in', x: 100, z: 620 }, HOME, EAST], [['h', 'e'], ['in', 'e']]))
    carry('h>e', 'end', -200, 600)
    expect(loop('h>e').end).toBe('zone')
    // Seen from a shape that stands in it, the ground of the zone is empty space.
    carry('in>e', 'end', -200, 600)
    expect(loop('in>e').end).toBe('e')
    expect(toasts()).toEqual([HANDLING_SAYS.noShape])
  })
})
