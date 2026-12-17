// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SIDE_FULL } from '../../commands/defs/homeLoopWords'
import { layoutHomeLoops, ringPoint } from '../../geometry/homeLoopLayout'
import type { LaidHomeLoop } from '../../geometry/homeLoopLayout'
import { homeLoopSideByHand } from '../../geometry/homeLoopShape'
import { drawingOf } from '../../geometry/testing/homeLoops'
import { homeLoopBendAngle, homeLoopBends, homeLoopsOf, patchedHomeLoop, putHomeLoop } from '../../model/homeLoop'
import type { HomeLoopTrip } from '../../model/homeLoop'
import type { ArchDocument, HomeLoop, HomeLoopBendPoint, HomeLoopPatch, Vec2, Vec3 } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { endBurst } from '../../commands/burst'
import { cancelHandleDrag } from './drag'
import { IDLE, useHandleState } from './handleStore'
import { useVisuals } from '../interaction/visuals'
import { loopEndPlaces } from './loopDrags'
import { addLoopPoint, layLoopPoint, loopDotsDrawn, loopLinePullAt, loopPointDots, loopPointHandle, loopTakesPoint, moveLoopPointInHand, pickedLoopPoints, removeLoopPoint, removeLoopPointInHand, startLoopLinePull, startLoopPointDrag, watchLoopPointInHand } from './loopPoints'
import type { LoopLinePull } from './loopPoints'
import { loopTextPlates } from './loopWidth'
import { GIVE_BACK_PX } from './metrics'

/**
 * The dots on the points that bend a side of a picked loop, and what dragging one does, against the real drag, the
 * real stores and the layout of the loops. The scene is a stand-in camera that looks straight down with one pixel
 * per world unit: a pointer at client (x, y) is over the plan point (x, z = y).
 */
/** The stand-in camera: looking straight down, or along the plane of the loop, which is then seen edge-on. */
const camera = vi.hoisted(() => ({ edgeOn: false }))
vi.mock('../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: camera.edgeOn ? { x: 1, y: 0, z: 0 } : { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  worldToScreen: (p: Vec3) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../interaction', () => ({ interaction: { claimPointer: vi.fn() } }))
vi.mock('../../geometry/homeLoopShape', async (original) => {
  const real = await original<typeof import('../../geometry/homeLoopShape')>()
  return { ...real, homeLoopSideByHand: vi.fn(real.homeLoopSideByHand) }
})

const TIP: Record<HomeLoopTrip, number> = { out: Math.PI, back: 2 * Math.PI }
const OUT: HomeLoopBendPoint[] = [{ at: 0.3, by: 1.6 }, { at: 0.6, by: 0.7 }]
const BACK: HomeLoopBendPoint[] = [{ at: 0.5, by: 2 }]
/** As many points as a side holds, 17 degrees apart. */
const SIX: HomeLoopBendPoint[] = [46, 63, 80, 97, 114, 131].map((degrees) => ({ at: (1 - Math.cos((degrees * Math.PI) / 180)) / 2, by: 1.2 }))

const doc = (): ArchDocument => useDoc.getState().doc
const laidIn = (drawing: ArchDocument): LaidHomeLoop => layoutHomeLoops(drawing).get('h>e') as LaidHomeLoop
const loopNow = (): HomeLoop | undefined => homeLoopsOf(doc()).find((one) => one.id === 'h>e')
const pointsNow = (trip: HomeLoopTrip): readonly HomeLoopBendPoint[] => homeLoopBends(loopNow() as HomeLoop, trip)
const apartOf = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z)
/** The drawing of a loop `h>e` whose half length is 232, changed so. */
function drawing(patch: HomeLoopPatch = { outBends: OUT, backBends: BACK }): ArchDocument {
  const plain = drawingOf([{ id: 'h', x: 0, z: 0 }, { id: 'e', x: 536, z: 0 }], [['h', 'e']])
  const after = { ...plain }
  putHomeLoop(after, patchedHomeLoop(plain, 'h>e', patch) as HomeLoop)
  return after
}
function open(opened: ArchDocument): void {
  useDoc.getState().setDocument(opened)
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, pickedHomeLoopId: 'h>e', viewMode: '2d', gesture: null, toasts: [], focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null })
}
/** What the store holds that a change would turn: the document, the steps of Undo and Redo, and the unsaved mark. */
const held = () => {
  const { doc: document, past, future, dirty } = useDoc.getState()
  return [document, past, future, dirty] as const
}
const sameAs = (now: ReturnType<typeof held>, before: ReturnType<typeof held>): boolean => now.every((part, at) => part === before[at])
const steps = (): number => useDoc.getState().past.length

function press(x: number, y: number): ThreeEvent<PointerEvent> {
  const native = new PointerEvent('pointerdown', { button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y })
  return { clientX: x, clientY: y, button: 0, pointerId: 1, pointerType: 'mouse', ctrlKey: false, nativeEvent: native, stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>
}
function fire(type: 'pointermove' | 'pointerup', { x, z }: Vec2, mod = false): void {
  window.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, isPrimary: true, pointerId: 1, clientX: x, clientY: z, ctrlKey: mod, metaKey: mod }))
}
/** Where the dot of a point of the loop stands now. */
const dotAt = (trip: HomeLoopTrip, place: number): Vec2 => (loopPointDots(doc(), laidIn(doc())).find((dot) => dot.trip === trip && dot.place === place) as { at: Vec2 }).at
/** Where the line of a trip lies at this share of the way, on the loop as this drawing has it, and that place this far further out. */
function lineAt(of: ArchDocument, trip: HomeLoopTrip, at: number, out = 0): Vec2 {
  const lies = laidIn(of)
  const on = ringPoint(lies, TIP[trip] + homeLoopBendAngle(at))
  const way = trip === 'out' ? -1 : 1
  return { x: on.x + way * lies.across.x * out, z: on.z + way * lies.across.z * out }
}
/** Takes hold of the dot of a point of the loop, `off` beside its middle. */
function hold(trip: HomeLoopTrip, place: number, off = 0): { to: (at: Vec2, mod?: boolean) => void; letGo: () => void } {
  const { x, z } = dotAt(trip, place)
  let last = { x: x + off, z: z + off }
  expect(startLoopPointDrag(press(last.x, last.z), 'h>e', trip, { x, y: 0, z }, place)).toBe(true)
  return {
    to: (at, mod) => {
      last = { x: at.x + off, z: at.z + off }
      fire('pointermove', last, mod)
    },
    letGo: () => fire('pointerup', last),
  }
}
/** What the reader of a file says of the points of the drawing as it stands, and the points of the loop as it then reads them. */
function readAgain(): { says: string[]; out: readonly HomeLoopBendPoint[]; back: readonly HomeLoopBendPoint[] } {
  const { doc: read, warnings } = parseDocument(JSON.parse(serializeDocument(doc())))
  const loop = homeLoopsOf(read)[0]
  return { says: warnings.filter((warning) => /point/i.test(warning)), out: homeLoopBends(loop, 'out'), back: homeLoopBends(loop, 'back') }
}

/** A press of the stage itself, which hears a press on the line of a loop, and what the line of the loop offers a hand there. */
const stagePress = ({ x, z }: Vec2): PointerEvent => new PointerEvent('pointerdown', { button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: z })
const pullAt = (trip: HomeLoopTrip, { x, z }: Vec2): LoopLinePull | null => loopLinePullAt('h>e', trip, x, z)
/** The point of the loop in hand. */
const inHand = () => useHandleState.getState().loopPointInHand

beforeEach(() => {
  camera.edgeOn = false
  cancelHandleDrag()
  open(drawing())
  useHandleState.setState({ ...IDLE })
  endBurst()
  vi.mocked(homeLoopSideByHand).mockClear()
})

describe('the dots of a picked loop', () => {
  it('one on the line at each point of each side, by its trip and its place, and none on a loop without a point', () => {
    const laid = laidIn(doc())
    expect(loopPointDots(doc(), laid)).toEqual([
      ...OUT.map(({ at }, place) => ({ trip: 'out', place, at: ringPoint(laid, TIP.out + homeLoopBendAngle(at)) })),
      { trip: 'back', place: 0, at: ringPoint(laid, TIP.back + homeLoopBendAngle(0.5)) },
    ])
    expect(loopPointHandle('back', 0)).toBe('loopPoint:back:0')
    const plain = drawing({})
    expect(loopPointDots(plain, laidIn(plain))).toEqual([])
  })

  it('a trip that is hidden wears none, and a loop that has no room wears none', () => {
    const hidden = drawing({ outBends: OUT, backBends: BACK, hidden: 'back' })
    expect(loopPointDots(hidden, laidIn(hidden)).map((dot) => dot.trip)).toEqual(['out', 'out'])
    const crowded = drawingOf([{ id: 'h', x: 0, z: 0 }, { id: 'e', x: 400, z: 0 }, { id: 'b', x: 398.5, z: 34.9 }], [['h', 'e'], ['h', 'b']])
    putHomeLoop(crowded, patchedHomeLoop(crowded, 'h>e', { outBends: OUT }) as HomeLoop)
    expect([laidIn(crowded).crowded, loopPointDots(crowded, laidIn(crowded))]).toEqual([true, []])
  })
})

describe('a drag of a dot of a picked loop', () => {
  it('the dot stays under the pointer at every move, however far the pointer goes, and what is written is read again from a file as it stands, with nothing to say', () => {
    const hand = hold('out', 0, 2)
    const far = { x: -9000, z: -9000 }
    for (const at of [lineAt(doc(), 'out', 0.3, 30), lineAt(doc(), 'out', 0.26, 55), lineAt(doc(), 'out', 0.34, 12)]) {
      hand.to(at)
      expect(apartOf(dotAt('out', 0), at)).toBeLessThan(1e-6)
      expect(readAgain()).toEqual({ says: [], out: pointsNow('out'), back: BACK })
    }
    hand.to(far)
    expect(readAgain()).toEqual({ says: [], out: pointsNow('out'), back: BACK })
    expect([pointsNow('out').length, pointsNow('out')[1], useUI.getState().gesture]).toEqual([2, OUT[1], 'move'])
    hand.letGo()
    expect(homeLoopSideByHand).toHaveBeenCalledTimes(1)
  })

  it('let go, it is one step of Undo with the loop still picked, and Undo gives the points of before', () => {
    const before = steps()
    const hand = hold('back', 0)
    hand.to(lineAt(doc(), 'back', 0.45, 40))
    hand.to(lineAt(doc(), 'back', 0.4, 60))
    hand.letGo()
    expect([steps() - before, useUI.getState().pickedHomeLoopId, useHandleState.getState().pressed, pointsNow('back')[0].at]).toEqual([1, 'h>e', null, expect.closeTo(0.4, 6)])
    useDoc.getState().undo()
    expect([pointsNow('out'), pointsNow('back')]).toEqual([OUT, BACK])
  })

  it('a dragged point never passes its neighbour: it stops a twelfth of a half turn short of it and keeps its place', () => {
    const hand = hold('out', 0)
    hand.to(lineAt(doc(), 'out', 0.8, 80))
    expect([pointsNow('out').length, pointsNow('out')[1]]).toEqual([2, OUT[1]])
    expect(homeLoopBendAngle(pointsNow('out')[0].at)).toBeCloseTo(homeLoopBendAngle(0.6) - Math.PI / 12, 6)
    hand.letGo()
  })

  it('pulled back onto the line that its side takes without it, the point is not written and a hollow handle stands on that line; let go there, the side is without it in one step of Undo', () => {
    const before = steps()
    const bare = drawing({ outBends: [OUT[1]], backBends: BACK })
    const hand = hold('out', 0)
    hand.to(lineAt(doc(), 'out', 0.3, 40))
    expect(useHandleState.getState().givenBack).toBeNull()
    const near = lineAt(bare, 'out', 0.28, GIVE_BACK_PX - 1)
    hand.to(near)
    const back = useHandleState.getState().givenBack as Vec3
    expect([pointsNow('out'), apartOf(back, lineAt(bare, 'out', 0.28)) < 1.5]).toEqual([[OUT[1]], true])
    // Beyond the reach of the line it is a point again, the same one.
    hand.to(lineAt(bare, 'out', 0.28, GIVE_BACK_PX + 2))
    expect([pointsNow('out').length, useHandleState.getState().givenBack]).toEqual([2, null])
    hand.to(near)
    hand.letGo()
    expect([pointsNow('out'), steps() - before, useHandleState.getState().givenBack, useUI.getState().pickedHomeLoopId]).toEqual([[OUT[1]], 1, null, 'h>e'])
  })

  it('with the key that ignores the grid held nothing is given back to the line', () => {
    const bare = drawing({ outBends: [OUT[1]], backBends: BACK })
    const hand = hold('out', 0)
    hand.to(lineAt(bare, 'out', 0.28, 2), true)
    expect([pointsNow('out').length, useHandleState.getState().givenBack]).toEqual([2, null])
    hand.letGo()
  })

  it('Escape gives the document of before, a press that does not travel writes nothing, and a drag that ends with the points of the press lays no step', () => {
    const before = held()
    const hand = hold('out', 1)
    hand.to(lineAt(doc(), 'out', 0.7, 90))
    expect(sameAs(held(), before)).toBe(false)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect([sameAs(held(), before), useHandleState.getState().pressed]).toEqual([true, null])
    hold('out', 1).letGo()
    expect(sameAs(held(), before)).toBe(true)
    const again = hold('back', 0)
    const home = dotAt('back', 0)
    again.to(lineAt(doc(), 'back', 0.6, 70))
    again.to(home)
    again.letGo()
    expect([pointsNow('back'), steps() - before[1].length]).toEqual([BACK, 0])
  })

  it('a window that loses focus ends the drag as letting go does, and a loop that is gone meanwhile is written no more', () => {
    const before = steps()
    const hand = hold('out', 0)
    hand.to(lineAt(doc(), 'out', 0.3, 50))
    window.dispatchEvent(new Event('blur'))
    expect([steps() - before, useHandleState.getState().pressed]).toEqual([1, null])
    const gone = hold('out', 0)
    useDoc.getState().removeHomeLoop('h>e')
    const without = doc()
    gone.to({ x: 100, z: -200 })
    expect(doc()).toBe(without)
    gone.letGo()
    expect(loopNow()).toBeUndefined()
  })

  it.each([
    ['let go there', (hand: ReturnType<typeof hold>) => hand.letGo()],
    ['ended there by a window that loses focus', () => window.dispatchEvent(new Event('blur'))],
  ])('what another hand wrote in the middle of a drag that comes back to where it began stays, and the drag lays no step over it: %s', (_ending, end) => {
    const before = steps()
    const hand = hold('back', 0)
    const home = dotAt('back', 0)
    hand.to(lineAt(doc(), 'back', 0.6, 70))
    useDoc.getState().updateNode('h', { label: 'Renamed meanwhile' })
    hand.to(home)
    end(hand)
    expect([doc().nodes.h.label, pointsNow('back'), steps() - before, useHandleState.getState().pressed]).toEqual(['Renamed meanwhile', BACK, 0, null])
  })

  it('a loop that goes in the middle of a drag takes its handles with it: a move onto the line that it had stands no hollow handle there', () => {
    const bare = drawing({ outBends: [OUT[1]], backBends: BACK })
    const hand = hold('out', 0)
    hand.to(lineAt(doc(), 'out', 0.3, 40))
    useDoc.getState().removeHomeLoop('h>e')
    hand.to(lineAt(bare, 'out', 0.28, GIVE_BACK_PX - 1))
    expect(useHandleState.getState().givenBack).toBeNull()
    hand.letGo()
  })

  it('where the plane of the loop is seen edge-on the side stays as the last move left it, and the drag goes on when the plane is seen again', () => {
    const hand = hold('out', 0)
    hand.to(lineAt(doc(), 'out', 0.3, 40))
    const stood = doc()
    camera.edgeOn = true
    hand.to(lineAt(doc(), 'out', 0.4, 90))
    expect(doc()).toBe(stood)
    camera.edgeOn = false
    const on = lineAt(doc(), 'out', 0.35, 60)
    hand.to(on)
    expect(apartOf(dotAt('out', 0), on)).toBeLessThan(1e-6)
    hand.letGo()
  })
})

describe('a double click on a dot', () => {
  it('takes that point off its side in one step of Undo, and the stage hears nothing of the click', () => {
    const before = steps()
    const stopPropagation = vi.fn()
    removeLoopPoint({ stopPropagation } as unknown as ThreeEvent<MouseEvent>, 'h>e', 'out', 0)
    expect([pointsNow('out'), pointsNow('back'), steps() - before, stopPropagation.mock.calls.length]).toEqual([[OUT[1]], BACK, 1, 1])
    removeLoopPoint({ stopPropagation } as unknown as ThreeEvent<MouseEvent>, 'h>e', 'out', 0)
    expect([pointsNow('out'), Object.hasOwn(loopNow() as HomeLoop, 'outBends'), steps() - before]).toEqual([[], false, 2])
  })
})

describe('the line of a picked loop under a hand', () => {
  const toasts = (): string[] => useUI.getState().toasts.map((toast) => toast.message)
  const laidHeight = (): number => (loopEndPlaces(doc(), laidIn(doc()), null) as { home: Vec3 }).home.y

  it('answers the place on the line where a point can be laid, says a full side, and lays none too near a point or past the ends of a side', () => {
    open(drawing({ outBends: SIX, backBends: BACK }))
    const off = lineAt(doc(), 'back', 0.3, 3)
    const onBack = pullAt('back', off) as LoopLinePull
    // The place is on the line, no further from the pointer than the line is, at the height at which the loop is drawn.
    expect([onBack.why, onBack.side.trip, apartOf(onBack.at, off) <= 3.01, onBack.at.y]).toEqual([null, 'back', true, laidHeight()])
    expect([pullAt('back', lineAt(doc(), 'back', 0.52))?.why, pullAt('back', lineAt(doc(), 'back', 0.05))?.why, pullAt('out', lineAt(doc(), 'out', 0.21))?.why]).toEqual(['none', 'none', 'full'])
  })

  it('is not asked on a text of the loop, on a trip that is hidden, or on a loop that is not there', () => {
    open(drawing({ outLabel: 'asks', hidden: 'back' }))
    const [text] = loopTextPlates(doc(), null, 'h>e')
    expect([text.trip, pullAt('out', text.at), pullAt('out', lineAt(doc(), 'out', 0.3))?.why, pullAt('back', lineAt(doc(), 'back', 0.3)), loopLinePullAt('none', 'out', 0, 0)]).toEqual(['out', null, null, null, null])
  })

  it('a pull lays a point where the line was grabbed once the press travels, the point follows the pointer, and it is one step of Undo; a press that does not travel writes nothing', () => {
    open(drawing({}))
    const before = held()
    const grabbed = lineAt(doc(), 'out', 0.4)
    expect(startLoopLinePull(stagePress(grabbed), 'h>e', pullAt('out', grabbed) as LoopLinePull)).toBe(true)
    fire('pointerup', grabbed)
    expect(sameAs(held(), before)).toBe(true)
    expect(startLoopLinePull(stagePress(grabbed), 'h>e', pullAt('out', grabbed) as LoopLinePull)).toBe(true)
    for (const at of [lineAt(doc(), 'out', 0.4, 30), lineAt(doc(), 'out', 0.45, 70)]) {
      fire('pointermove', at)
      expect([pointsNow('out').length, apartOf(dotAt('out', 0), at) < 0.1, useHandleState.getState().pressed]).toEqual([1, true, 'loopPoint:out:0'])
    }
    fire('pointerup', lineAt(doc(), 'out', 0.45, 70))
    expect([steps() - before[1].length, readAgain().says, useUI.getState().pickedHomeLoopId]).toEqual([1, [], 'h>e'])
  })

  it('on a side that is full the press says so once it travels and writes nothing, and a place that takes no point is not pulled', () => {
    open(drawing({ outBends: SIX }))
    const before = held()
    const between = lineAt(doc(), 'out', 0.21)
    expect(startLoopLinePull(stagePress(between), 'h>e', pullAt('out', between) as LoopLinePull)).toBe(true)
    expect(toasts()).toEqual([])
    fire('pointermove', { x: between.x, z: between.z - 20 })
    fire('pointermove', { x: between.x, z: between.z - 40 })
    fire('pointerup', { x: between.x, z: between.z - 40 })
    expect([toasts(), sameAs(held(), before), SIDE_FULL]).toEqual([[SIDE_FULL], true, 'A side of a loop holds 6 points at most.'])
    const nowhere = pullAt('back', { x: Number.NaN, z: Number.NaN }) as LoopLinePull
    expect([nowhere.why, startLoopLinePull(stagePress({ x: 0, z: 0 }), 'h>e', nowhere), sameAs(held(), before)]).toEqual(['none', false, true])
  })

  /** Pulls the line of the way out between its two points, where a point may stand. */
  function pullBetween(): void {
    const grabbed = lineAt(doc(), 'out', 0.45)
    expect(startLoopLinePull(stagePress(grabbed), 'h>e', pullAt('out', grabbed) as LoopLinePull)).toBe(true)
  }

  it('a point that a pull has laid is a dragged point from there on: it stops short of its neighbour and keeps its place', () => {
    pullBetween()
    fire('pointermove', lineAt(doc(), 'out', 0.45, 40))
    fire('pointermove', lineAt(doc(), 'out', 0.8, 80))
    expect([pointsNow('out').length, pointsNow('out')[0], pointsNow('out')[2]]).toEqual([3, OUT[0], OUT[1]])
    expect(homeLoopBendAngle(pointsNow('out')[1].at)).toBeCloseTo(homeLoopBendAngle(0.6) - Math.PI / 12, 6)
    fire('pointerup', lineAt(doc(), 'out', 0.8, 80))
  })

  it('a pull whose first move goes to where no point may stand writes nothing, and let go there it lays no step', () => {
    const before = held()
    pullBetween()
    const tooNear = lineAt(doc(), 'out', 0.6, 40)
    fire('pointermove', tooNear)
    expect(doc()).toBe(before[0])
    fire('pointerup', tooNear)
    expect(sameAs(held(), before)).toBe(true)
  })

  it('a window that is lost in the middle of a pull keeps the point that the pull laid, as one step of Undo: it is not all back, and Undo gives the drawing of before', () => {
    open(drawing({}))
    const before = held()
    const grabbed = lineAt(doc(), 'out', 0.4)
    expect(startLoopLinePull(stagePress(grabbed), 'h>e', pullAt('out', grabbed) as LoopLinePull)).toBe(true)
    fire('pointermove', lineAt(doc(), 'out', 0.4, 50))
    window.dispatchEvent(new Event('blur'))
    expect([pointsNow('out').length, steps() - before[1].length, useHandleState.getState().pressed]).toEqual([1, 1, null])
    // The pointer that moves after the window is lost writes nothing more.
    const kept = doc()
    fire('pointermove', lineAt(doc(), 'out', 0.6, 90))
    expect(doc()).toBe(kept)
    useDoc.getState().undo()
    expect(doc()).toBe(before[0])
  })

  it('two clicks lay a point where the line lies, with the line where it lay, in one step of Undo; a full side says so, and a place that is no number lays nothing', () => {
    open(drawing({ outBends: SIX }))
    const before = steps()
    const [was, asked] = [laidIn(doc()), lineAt(doc(), 'back', 0.35, 2)]
    layLoopPoint('h>e', pullAt('back', asked) as LoopLinePull)
    expect([pointsNow('back'), steps() - before]).toEqual([[{ at: expect.closeTo(0.35, 2), by: expect.closeTo(1, 3) }], 1])
    for (let step = 0; step <= 24; step++) expect(apartOf(ringPoint(laidIn(doc()), TIP.back + (step * Math.PI) / 24), ringPoint(was, TIP.back + (step * Math.PI) / 24))).toBeLessThan(0.05)
    layLoopPoint('h>e', pullAt('out', lineAt(doc(), 'out', 0.21)) as LoopLinePull)
    layLoopPoint('h>e', pullAt('back', { x: Number.NaN, z: 0 }) as LoopLinePull)
    expect([toasts(), pointsNow('out'), pointsNow('back').length, steps() - before]).toEqual([[SIDE_FULL], SIX, 1, 1])
  })
})

describe('a point of a picked loop in hand', () => {
  const HELD = { loopId: 'h>e', trip: 'out', place: 1 } as const
  const take = (point: typeof HELD | { loopId: string; trip: HomeLoopTrip; place: number }) => useHandleState.setState({ loopPointInHand: point })

  it('a click on a dot takes its point in hand and writes nothing; a drag of a dot leaves the dragged point in hand; a point that is given back to the line leaves none in hand', () => {
    const before = held()
    hold('out', 1).letGo()
    expect([inHand(), sameAs(held(), before)]).toEqual([HELD, true])
    const hand = hold('back', 0)
    hand.to(lineAt(doc(), 'back', 0.4, 60))
    expect(inHand()).toBeNull()
    hand.letGo()
    expect(inHand()).toEqual({ loopId: 'h>e', trip: 'back', place: 0 })
    const bare = drawing({ outBends: [OUT[1]], backBends: pointsNow('back') })
    const back = hold('out', 0)
    back.to(lineAt(bare, 'out', 0.28, GIVE_BACK_PX - 1))
    back.letGo()
    expect([pointsNow('out').length, inHand()]).toEqual([1, null])
  })

  it('a point that a pull lays is in hand at the release, and so is one that two clicks lay; a press on the line that does not travel leaves in hand what was', () => {
    const grabbed = lineAt(doc(), 'back', 0.25)
    take(HELD)
    startLoopLinePull(stagePress(grabbed), 'h>e', pullAt('back', grabbed) as LoopLinePull)
    fire('pointerup', grabbed)
    expect(inHand()).toEqual(HELD)
    startLoopLinePull(stagePress(grabbed), 'h>e', pullAt('back', grabbed) as LoopLinePull)
    fire('pointermove', lineAt(doc(), 'back', 0.25, 30))
    fire('pointerup', lineAt(doc(), 'back', 0.25, 30))
    expect([pointsNow('back').length, inHand()]).toEqual([2, { loopId: 'h>e', trip: 'back', place: 0 }])
    layLoopPoint('h>e', pullAt('out', lineAt(doc(), 'out', 0.8)) as LoopLinePull)
    expect([pointsNow('out').length, inHand()]).toEqual([3, { loopId: 'h>e', trip: 'out', place: 2 }])
  })

  it('removed, the point in hand goes and never the loop, in one step of Undo, and the nearest dot of the loop that is left is in hand; with none left none is, and nothing more is taken', () => {
    const before = steps()
    take(HELD)
    expect(removeLoopPointInHand()).toBe(true)
    expect([pointsNow('out'), pointsNow('back'), steps() - before, inHand()]).toEqual([[OUT[0]], BACK, 1, { loopId: 'h>e', trip: 'out', place: 0 }])
    expect(removeLoopPointInHand()).toBe(true)
    expect([pointsNow('out'), inHand()]).toEqual([[], { loopId: 'h>e', trip: 'back', place: 0 }])
    expect(removeLoopPointInHand()).toBe(true)
    expect([pointsNow('back'), inHand(), loopNow() !== undefined, steps() - before]).toEqual([[], null, true, 3])
    const bare = held()
    expect([removeLoopPointInHand(), sameAs(held(), bare)]).toEqual([false, true])
    useDoc.getState().undo()
    expect(pointsNow('back')).toEqual(BACK)
  })

  it('moved, the point in hand stands that far from where it stood, stays in hand and stops short of its neighbour; steps in quick succession are one step of Undo, and what is written is read again from a file with nothing to say', () => {
    const before = steps()
    take({ loopId: 'h>e', trip: 'back', place: 0 })
    const stood = dotAt('back', 0)
    expect(moveLoopPointInHand({ x: 10, z: 0 })).toBe(true)
    expect(moveLoopPointInHand({ x: 0, z: 20 })).toBe(true)
    expect([apartOf(dotAt('back', 0), { x: stood.x + 10, z: stood.z + 20 }) < 1e-6, inHand(), steps() - before, readAgain().says]).toEqual([true, { loopId: 'h>e', trip: 'back', place: 0 }, 1, []])
    endBurst()
    take({ loopId: 'h>e', trip: 'out', place: 0 })
    for (let step = 0; step < 40; step++) moveLoopPointInHand({ x: 20, z: 0 })
    expect([pointsNow('out').length, pointsNow('out')[1], inHand()]).toEqual([2, OUT[1], { loopId: 'h>e', trip: 'out', place: 0 }])
    expect(homeLoopBendAngle(pointsNow('out')[0].at)).toBeCloseTo(homeLoopBendAngle(0.6) - Math.PI / 12, 6)
    expect([readAgain().says, readAgain().out]).toEqual([[], pointsNow('out')])
    // Stopped at its bounds, a step more writes nothing; with no point in hand nothing is asked.
    const stopped = held()
    expect([moveLoopPointInHand({ x: 20, z: 0 }), sameAs(held(), stopped)]).toEqual([false, true])
    useHandleState.setState({ loopPointInHand: null })
    expect([moveLoopPointInHand({ x: 0, z: -20 }), sameAs(held(), stopped)]).toEqual([false, true])
  })

  it('is let go when another hand changes the points of the loop, at every step back, in the 3D view, at a press on another handle and when the handles of the loop go; a change of the loop that leaves its points keeps it', () => {
    const stop = watchLoopPointInHand('h>e')
    take(HELD)
    useDoc.getState().updateHomeLoop('h>e', { outLabel: 'asks' })
    expect(inHand()).toEqual(HELD)
    useDoc.getState().updateHomeLoop('h>e', { backBends: null })
    expect(inHand()).toBeNull()
    take(HELD)
    useDoc.getState().undo()
    expect(inHand()).toBeNull()
    take(HELD)
    useUI.setState({ viewMode: '3d' })
    expect(inHand()).toBeNull()
    useUI.setState({ viewMode: '2d' })
    take(HELD)
    useHandleState.setState({ pressed: 'loopWidth:out' })
    expect(inHand()).toBeNull()
    useHandleState.setState({ pressed: null })
    take(HELD)
    stop()
    expect(inHand()).toBeNull()
  })
})

describe('a point that is added without the pointer', () => {
  it('stands at the middle of the widest free stretch of the way out, with the line where it lay, in one step of Undo, and is in hand; a way out that is full or hidden gives it to the way back; a loop of which no side takes one gets none', () => {
    open(drawing({}))
    const [before, was] = [steps(), laidIn(doc())]
    expect([loopTakesPoint('h>e'), addLoopPoint('h>e')]).toEqual([true, true])
    expect([pointsNow('out'), pointsNow('back'), steps() - before, inHand()]).toEqual([[{ at: expect.closeTo(0.5, 6), by: expect.closeTo(1, 6) }], [], 1, { loopId: 'h>e', trip: 'out', place: 0 }])
    for (let step = 0; step <= 24; step++) expect(apartOf(ringPoint(laidIn(doc()), TIP.out + (step * Math.PI) / 24), ringPoint(was, TIP.out + (step * Math.PI) / 24))).toBeLessThan(0.05)
    // Asked again, the next one stands in the wider of the two stretches that the first left, on the same side.
    expect([addLoopPoint('h>e'), pointsNow('out').length, pointsNow('back').length, readAgain().says]).toEqual([true, 2, 0, []])
    open(drawing({ outBends: SIX }))
    expect([addLoopPoint('h>e'), pointsNow('out').length, pointsNow('back').length, inHand()]).toEqual([true, 6, 1, { loopId: 'h>e', trip: 'back', place: 0 }])
    open(drawing({ hidden: 'out' }))
    expect([addLoopPoint('h>e'), pointsNow('out').length, pointsNow('back').length]).toEqual([true, 0, 1])
    open(drawing({ outBends: SIX, backBends: SIX }))
    useHandleState.setState({ loopPointInHand: null })
    const full = held()
    expect([loopTakesPoint('h>e'), addLoopPoint('h>e'), sameAs(held(), full), inHand()]).toEqual([false, false, true, null])
    expect([loopTakesPoint('none'), addLoopPoint('none')]).toEqual([false, false])
  })
})

describe('the points of the picked loop, counted', () => {
  it('are as many as the stage draws, with the one in hand counted from 1 along the line; none in hand, a point that is not drawn and no loop picked are said so', () => {
    expect(pickedLoopPoints()).toEqual({ inHand: null, of: 3 })
    useHandleState.setState({ loopPointInHand: { loopId: 'h>e', trip: 'back', place: 0 } })
    expect(pickedLoopPoints()).toEqual({ inHand: 3, of: 3 })
    useHandleState.setState({ loopPointInHand: { loopId: 'h>e', trip: 'out', place: 5 } })
    expect(pickedLoopPoints()).toEqual({ inHand: null, of: 3 })
    useUI.setState({ viewMode: '3d' })
    expect(pickedLoopPoints()).toEqual({ inHand: null, of: 0 })
    useUI.setState({ viewMode: '2d', pickedHomeLoopId: null })
    expect(pickedLoopPoints()).toBeNull()
  })
})

describe('the dots that the stage draws on a loop', () => {
  const walk = (): string[] => loopDotsDrawn('h>e').map(({ trip, place }) => `${trip} ${place}`)

  it('stand in the order in which the line of the loop runs: along the way out from the shape that the loop starts at, then along the way back; a trip that is hidden has none, and a loop that is not there has none', () => {
    expect(walk()).toEqual(['out 0', 'out 1', 'back 0'])
    expect(loopDotsDrawn('h>e').map(({ at }) => at)).toEqual(loopPointDots(doc(), laidIn(doc())).map(({ at }) => at))
    open(drawing({ outBends: OUT, backBends: BACK, hidden: 'back' }))
    expect(walk()).toEqual(['out 0', 'out 1'])
    expect(loopDotsDrawn('none')).toEqual([])
  })

  it('are none in the 3D view and none while an end of the loop is carried away from where it was, and writing nothing', () => {
    const before = held()
    useUI.setState({ viewMode: '3d' })
    expect(walk()).toEqual([])
    useUI.setState({ viewMode: '2d' })
    const carried = { loopId: 'h>e', end: 'end' as const, at: { x: 300, y: 0, z: 40 } }
    useVisuals.setState({ homeLoopDraft: { homeId: 'h', over: null, drawn: null, carried } })
    expect(walk()).toEqual([])
    // Back where the end was picked up the loop is drawn as it was, with its dots.
    useVisuals.setState({ homeLoopDraft: { homeId: 'h', over: null, drawn: null, carried: { ...carried, at: null } } })
    expect(walk()).toHaveLength(3)
    useVisuals.setState({ homeLoopDraft: null })
    expect([walk().length, sameAs(held(), before)]).toEqual([3, true])
  })

  it('a point in hand that the stage does not draw is neither removed nor moved', () => {
    useHandleState.setState({ loopPointInHand: { loopId: 'h>e', trip: 'out', place: 1 } })
    const before = held()
    useVisuals.setState({ homeLoopDraft: { homeId: 'h', over: null, drawn: null, carried: { loopId: 'h>e', end: 'end', at: { x: 300, y: 0, z: 40 } } } })
    expect([moveLoopPointInHand({ x: 20, z: 0 }), sameAs(held(), before)]).toEqual([false, true])
    removeLoopPointInHand()
    expect(sameAs(held(), before)).toBe(true)
    useVisuals.setState({ homeLoopDraft: null })
  })
})
