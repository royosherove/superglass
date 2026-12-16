// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { HOME_LOOP_RULES, homeLoopPlainHalfWidth, layoutHomeLoops, ringPoint } from '../../geometry/homeLoopLayout'
import type { LaidHomeLoop } from '../../geometry/homeLoopLayout'
import { homeLoopWidthByHand } from '../../geometry/homeLoopShape'
import { drawingOf, passing } from '../../geometry/testing/homeLoops'
import type { Placed } from '../../geometry/testing/homeLoops'
import { homeLoopBends, homeLoopWide, homeLoopsOf, patchedHomeLoop, putHomeLoop } from '../../model/homeLoop'
import type { HomeLoopTrip } from '../../model/homeLoop'
import type { ArchDocument, HomeLoop, HomeLoopPatch, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { cancelHandleDrag } from './drag'
import { IDLE, useHandleState } from './handleStore'
import { loopPlateStand, plateBox } from './loopPlate'
import { LEAST_SQUARE_FACTOR, loopLinesDrawn, loopWidthAtRest, loopWidthSquares, plainWidthByDoubleClick, startLoopWidthDrag, useLoopWidthInHand } from './loopWidth'
import type { LoopWidthSquare } from './loopWidth'
import { LOOP_SQUARE_OUT } from './metrics'
import { loopWidthText } from './readoutText'

/**
 * The squares of a picked loop that set its width: where they stand, which loop has them, and what dragging one
 * does, against the real drag, the real stores, the layout of the loops and the real answer, which is counted.
 * The scene is a stand-in camera that looks straight down with one pixel per world unit: a pointer at client
 * (x, y) is over the plan point (x, z = y).
 */
vi.mock('../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  worldToScreen: (p: Vec3) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../interaction', () => ({ interaction: { claimPointer: vi.fn() } }))
vi.mock('../../geometry/homeLoopShape', async (original) => {
  const real = await original<typeof import('../../geometry/homeLoopShape')>()
  return { ...real, homeLoopWidthByHand: vi.fn(real.homeLoopWidthByHand) }
})

const HOME: Placed = { id: 'h', x: 0, z: 0 }
const EAST: Placed = { id: 'e', x: 400, z: 0 }
const OUT = 1.5 * Math.PI
const BACK = 2.5 * Math.PI

const laidIn = (drawing: ArchDocument, id = 'h>e'): LaidHomeLoop => layoutHomeLoops(drawing).get(id) as LaidHomeLoop
/** The drawing with its loop `h>e` changed so. */
function patched(drawing: ArchDocument, patch: HomeLoopPatch): ArchDocument {
  const after = { ...drawing }
  putHomeLoop(after, patchedHomeLoop(drawing, 'h>e', patch) as HomeLoop)
  return after
}

describe('where the squares of a loop stand', () => {
  it('one at the middle of each arch, on the line, each with the way out of the loop from there', () => {
    const drawing = drawingOf([HOME, EAST], [['h', 'e']])
    const laid = laidIn(drawing)
    expect(loopWidthSquares(drawing, laid)).toEqual([
      { trip: 'out', onLine: ringPoint(laid, OUT), outward: { x: -laid.across.x, z: -laid.across.z }, beyond: 0, factor: 1 },
      { trip: 'back', onLine: ringPoint(laid, BACK), outward: laid.across, beyond: 0, factor: 1 },
    ])
  })

  it('a loop that goes round its two shapes, one of which nothing shows and one that has no room have none', () => {
    const round = drawingOf([HOME, { id: 'e', x: 130, z: 0, layer: 'upper' }], [['h', 'e']])
    const unseen = drawingOf([HOME, { id: 'e', x: 30, z: 0 }], [['h', 'e']])
    const crowded = drawingOf([HOME, EAST, { id: 'b', x: 398.5, z: 34.9 }], [['h', 'e'], ['h', 'b']])
    for (const drawing of [round, unseen, crowded]) expect(loopWidthSquares(drawing, laidIn(drawing))).toEqual([])
  })

  it('a side whose trip passes a shape has no square: the loop has the one of its other side, and none where each trip passes a shape', () => {
    const shapes = [HOME, EAST, { id: 'm', x: 120, z: -140, width: 20, depth: 20 }, { id: 's', x: 280, z: 140, width: 20, depth: 20 }]
    const out = passing(drawingOf(shapes, [['h', 'e']]), 'h>e', 'h', ['m'])
    expect(loopWidthSquares(out, laidIn(out)).map((square) => square.trip)).toEqual(['back'])
    const both = passing(out, 'h>e', 'e', ['s'])
    expect([laidIn(both).bend?.out.length, laidIn(both).bend?.back.length]).toEqual([1, 1])
    expect(loopWidthSquares(both, laidIn(both))).toEqual([])
  })

  it('a trip that the loop hides has no square', () => {
    const drawing = patched(drawingOf([HOME, EAST], [['h', 'e']]), { hidden: 'back' })
    expect(loopWidthSquares(drawing, laidIn(drawing)).map((square) => square.trip)).toEqual(['out'])
  })

  it('where the text of its trip lies across its place a square stands beyond the plate of the text; a text that lies clear of it moves nothing', () => {
    const drawing = drawingOf([HOME, EAST], [['h', 'e']])
    const laid = laidIn(drawing)
    const plate = { halfWidth: 30, halfHeight: 9 }
    const onOut = ringPoint(laid, OUT)
    const across = loopWidthSquares(drawing, laid, [{ trip: 'out', at: { x: onOut.x - 20, z: onOut.z }, plate }])
    expect(across.map((square) => square.beyond)).toEqual([9, 0])
    // Outside the loop, across its line: the square stands beyond the far edge.
    const outside = loopWidthSquares(drawing, laid, [{ trip: 'out', at: { x: onOut.x, z: onOut.z - 20 }, plate }])
    expect(outside[0].beyond).toBe(29)
    // Its plate ends 12 before the square's place along the line, and the square needs 8 of room.
    const clear = loopWidthSquares(drawing, laid, [{ trip: 'out', at: { x: onOut.x - 42, z: onOut.z }, plate }], 8)
    expect(clear[0].beyond).toBe(0)
    const tight = loopWidthSquares(drawing, laid, [{ trip: 'out', at: { x: onOut.x - 36, z: onOut.z }, plate }], 8)
    expect(tight[0].beyond).toBe(9)
  })
})

function press(x: number, y: number): ThreeEvent<PointerEvent> {
  const native = new PointerEvent('pointerdown', { button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y })
  return { clientX: x, clientY: y, button: 0, pointerId: 1, pointerType: 'mouse', ctrlKey: false, nativeEvent: native, stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>
}

function fire(type: 'pointermove' | 'pointerup', x: number, y: number): void {
  window.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, isPrimary: true, pointerId: 1, clientX: x, clientY: y }))
}

const LEAST = HOME_LOOP_RULES.minHalfWidth
const doc = (): ArchDocument => useDoc.getState().doc
const loopNow = (): HomeLoop | undefined => homeLoopsOf(doc()).find((one) => one.id === 'h>e')
const laidNow = (): LaidHomeLoop => laidIn(doc())
/** What the plate beside the square in hand says; null while none is dragged. */
const plate = (): string | null => {
  const { said } = useLoopWidthInHand.getState()
  return said && loopWidthText(said.width, said.says)
}
/** What the store holds that a change would turn: the document, the steps of Undo and Redo, and the unsaved mark. */
const held = () => {
  const { doc: document, past, future, dirty } = useDoc.getState()
  return [document, past, future, dirty] as const
}
const sameAs = (now: ReturnType<typeof held>, before: ReturnType<typeof held>): boolean => now.every((part, at) => part === before[at])

function open(drawing: ArchDocument): void {
  useDoc.getState().setDocument(drawing)
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, pickedHomeLoopId: 'h>e', viewMode: '2d', gesture: null, toasts: [], focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null })
}

/**
 * Takes hold of the square of a trip of the loop `h>e`, `off` beside its middle. `to` puts the pointer `across`
 * units farther from the middle of the loop than at the press (less than nought: nearer) and `along` units along
 * the loop; `letGo` lets go there.
 */
function hold(trip: HomeLoopTrip, off = 0): { to: (across: number, along?: number) => void; letGo: () => void } {
  const square = loopWidthSquares(doc(), laidNow()).find((one) => one.trip === trip) as LoopWidthSquare
  const { along: way } = laidNow()
  const { onLine, outward } = square
  const at = { x: onLine.x + outward.x * LOOP_SQUARE_OUT, y: 0, z: onLine.z + outward.z * LOOP_SQUARE_OUT }
  let [x, z] = [at.x + off, at.z + off]
  expect(startLoopWidthDrag(press(x, z), 'h>e', square, at)).toBe(true)
  return {
    to: (across, along = 0) => {
      x = at.x + off + outward.x * across + way.x * along
      z = at.z + off + outward.z * across + way.z * along
      fire('pointermove', x, z)
    },
    letGo: () => fire('pointerup', x, z),
  }
}

/** A drag of a square in two moves, let go at its end. */
function pull(trip: HomeLoopTrip, across: number, along = 0, off = 0): void {
  const hand = hold(trip, off)
  hand.to(across / 2, along / 2)
  hand.to(across, along)
  hand.letGo()
}

/** A loop `h>e` whose half length is 232, with a loop from `h` to each other shape. */
const long = (others: Placed[] = []): ArchDocument => drawingOf([HOME, { id: 'e', x: 536, z: 0 }, ...others], [['h', 'e'], ...others.map((other) => ['h', other.id] as const)])
/** A loop beside `h>e` at its home, which holds it thin until it is wide enough to take that loop in. */
const BESIDE: Placed = { id: 'n', x: 380, z: -200 }
/** A shorter loop inside `h>e` that stands beside it once `h>e` is thin, and then holds it far thinner. */
const INSIDE: Placed = { id: 'n', x: 300, z: -120 }
/** A shorter loop that lies inside `h>e` while that loop is plain, and a loop beside the two that holds `h>e` thin: with a width of its own `h>e` would lie far thinner. */
const HELD_PLAIN: Placed[] = [{ id: 'm', x: 300, z: 120 }, { id: 'f', x: 400, z: 400 }]

beforeEach(() => {
  // A row that failed with a square in hand leaves the next one a free pointer.
  cancelHandleDrag()
  open(drawingOf([HOME, EAST], [['h', 'e']]))
  useHandleState.setState({ ...IDLE })
  useLoopWidthInHand.setState({ said: null })
  vi.mocked(homeLoopWidthByHand).mockClear()
})

describe('a square of a picked loop dragged across the loop', () => {
  it.each(['out', 'back'] as const)('30 units towards the middle on the square of the way %s lay the loop 30 thinner on each side: both arches move, and the file says the width', (trip) => {
    const before = laidNow()
    pull(trip, -30)
    const after = laidNow()
    expect(after.ry).toBeCloseTo(before.ry - 30, 9)
    for (const a of [OUT, BACK]) expect(Math.hypot(ringPoint(after, a).x - ringPoint(before, a).x, ringPoint(after, a).z - ringPoint(before, a).z)).toBeCloseTo(30, 9)
    expect(homeLoopWide(loopNow() as HomeLoop)).toBeCloseTo((before.ry - 30) / before.rx, 12)
  })

  it('30 units away from the middle lay it 30 rounder', () => {
    const before = laidNow().ry
    pull('back', 30)
    expect(laidNow().ry).toBeCloseTo(before + 30, 9)
  })

  it('the same travel along the loop writes nothing and lays no step', () => {
    const before = held()
    pull('out', 0, 30)
    expect(sameAs(held(), before)).toBe(true)
  })

  it('the pointer keeps its place on the square: pressed 3 px beside its middle, it lays the same width', () => {
    const before = laidNow().ry
    pull('out', -30, 0, 3)
    expect(laidNow().ry).toBeCloseTo(before - 30, 9)
  })

  it('on a loop that passes a shape the square of the side that is not bent moves its own arch by the travel', () => {
    open(passing(drawingOf([HOME, EAST, { id: 'm', x: 120, z: -140, width: 20, depth: 20 }], [['h', 'e']]), 'h>e', 'h', ['m']))
    const before = laidNow()
    pull('back', -30)
    const after = laidNow()
    expect(after.ry).toBeCloseTo(before.ry - 30, 9)
    expect(Math.hypot(ringPoint(after, BACK).x - ringPoint(before, BACK).x, ringPoint(after, BACK).z - ringPoint(before, BACK).z)).toBeCloseTo(30, 9)
  })

  it('within 4 px of the width that the loop has by itself it is plain: no width is in the file; a pixel farther it has a width of its own', () => {
    open(patched(drawingOf([HOME, EAST], [['h', 'e']]), { wide: 0.3 }))
    const { rx, ry } = laidNow()
    const plain = homeLoopPlainHalfWidth(rx)
    pull('out', plain - ry - 3.9)
    expect(homeLoopWide(loopNow() as HomeLoop)).toBeUndefined()
    expect(laidNow().ry).toBe(plain)
    open(patched(drawingOf([HOME, EAST], [['h', 'e']]), { wide: 0.3 }))
    pull('out', plain - ry - 4.1)
    expect(homeLoopWide(loopNow() as HomeLoop)).toBeCloseTo((plain - 4.1) / rx, 12)
  })
})

describe('the plate beside the square in hand', () => {
  it('says the width of the loop as it lies and, where the loop waits, why: the thinnest, a circle, the plain width; it goes with the release', () => {
    const { rx, ry } = laidNow()
    expect(plate()).toBeNull()
    const hand = hold('out')
    hand.to(-30)
    expect(plate()).toBe(`Width ${Math.round(2 * (ry - 30))}`)
    for (const far of [-ry, -5000]) {
      hand.to(far)
      expect([plate(), laidNow().ry]).toEqual([`Width ${2 * LEAST}, the thinnest`, LEAST])
    }
    hand.to(5000)
    expect([plate(), laidNow().ry]).toEqual([`Width ${Math.round(2 * rx)}, a circle`, rx])
    hand.to(2)
    expect(plate()).toBe(`Width ${Math.round(2 * ry)}, the plain width`)
    expect(homeLoopWide(loopNow() as HomeLoop)).toBeUndefined()
    hand.letGo()
    expect(plate()).toBeNull()
  })

  it('a loop that waits at a shorter loop inside it says that another loop holds it, with one number through the whole wait, is never thinner than the hand asked, and goes on to where the pointer is', () => {
    open(long([INSIDE]))
    const before = laidNow().ry
    const hand = hold('out')
    const waited = new Set<string | null>()
    let wentOn = false
    // From past the reach of the plain width, which holds the loop too.
    for (let inward = 5; inward <= 120; inward++) {
      hand.to(-inward)
      const [asked, lies] = [before - inward, laidNow().ry]
      expect(lies).toBeGreaterThanOrEqual(asked - 1e-9)
      if (lies > asked + 0.01) {
        expect(wentOn).toBe(false)
        waited.add(plate())
      } else if (waited.size > 0) wentOn = true
    }
    expect([...waited]).toEqual([expect.stringMatching(/^Width \d+, held by another loop$/)])
    expect(wentOn).toBe(true)
    expect(laidNow().ry).toBeCloseTo(before - 120, 9)
  })

  it('a loop that a loop beside it holds thin says so at every move outward, also near its plain width, and then lies where the pointer is', () => {
    open(long([BESIDE]))
    const before = laidNow().ry
    expect(before).toBeLessThan(30)
    const hand = hold('back')
    const waited = new Set<string | null>()
    for (let outward = 3; outward <= 200; outward++) {
      hand.to(outward)
      expect(Math.abs(laidNow().ry - before)).toBeLessThan(0.1)
      waited.add(plate())
    }
    expect([...waited]).toEqual([`Width ${Math.round(2 * before)}, held by another loop`])
    hand.to(206)
    expect(laidNow().ry).toBeCloseTo(before + 206, 9)
    expect(plate()).toBe(`Width ${Math.round(2 * (before + 206))}`)
    hand.letGo()
  })

  it('a plain loop that its neighbours hold stays as it lies at every move outward: the plate says that another loop holds it, no width is in the file, and let go it lays no step; pulled inward to where it fits, it lies where the pointer is', () => {
    open(long(HELD_PLAIN))
    const [before, lay] = [held(), laidNow().ry]
    expect(lay).toBeLessThan(homeLoopPlainHalfWidth(232) - 50)
    const hand = hold('back')
    for (const outward of [5, 6, 20, 60, 5]) {
      hand.to(outward)
      expect([outward, laidNow().ry, homeLoopWide(loopNow() as HomeLoop), plate()]).toEqual([outward, lay, undefined, `Width ${Math.round(2 * lay)}, held by another loop`])
    }
    hand.letGo()
    expect(sameAs(held(), before)).toBe(true)
    pull('back', -30)
    expect(laidNow().ry).toBeCloseTo(lay - 30, 9)
  })

  it('one move of the pointer asks for one answer, also where the loop waits', () => {
    open(long([INSIDE]))
    const hand = hold('out')
    for (let inward = 20; inward < 30; inward++) hand.to(-inward)
    expect(plate()).toMatch(/held by another loop$/)
    expect(homeLoopWidthByHand).toHaveBeenCalledTimes(10)
    hand.letGo()
    expect(homeLoopWidthByHand).toHaveBeenCalledTimes(11)
  })
})

describe('how a drag of a square ends', () => {
  it('let go, it is one step of Undo with the loop still picked; Undo gives the loop of before and Redo the width of the drag', () => {
    const [steps, before] = [useDoc.getState().past.length, laidNow().ry]
    pull('out', -30)
    expect([useDoc.getState().past.length, useUI.getState().pickedHomeLoopId, useUI.getState().gesture]).toEqual([steps + 1, 'h>e', null])
    useDoc.getState().undo()
    expect([laidNow().ry, homeLoopWide(loopNow() as HomeLoop)]).toEqual([before, undefined])
    useDoc.getState().redo()
    expect(laidNow().ry).toBeCloseTo(before - 30, 9)
  })

  it('Escape gives back the very document of before and lays no step', () => {
    const before = held()
    const hand = hold('out')
    hand.to(-30)
    expect(useUI.getState().gesture).toBe('resize')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(sameAs(held(), before)).toBe(true)
    expect([plate(), useUI.getState().gesture]).toEqual([null, null])
  })

  it('a press that does not travel writes nothing and lays no step', () => {
    const before = held()
    hold('out').letGo()
    expect(sameAs(held(), before)).toBe(true)
    expect(homeLoopWidthByHand).not.toHaveBeenCalled()
  })

  it('let go where the loop lies as wide as at the press, it lays no step', () => {
    const before = held()
    const hand = hold('out')
    hand.to(-30)
    hand.to(0)
    hand.letGo()
    expect(sameAs(held(), before)).toBe(true)
  })

  /** A shape and a loop that `h>e` has nothing to do with: what somebody else writes while a square of `h>e` is in hand. */
  const apart = (): ArchDocument => drawingOf([HOME, EAST, { id: 'k', x: 0, z: 2000 }, { id: 'a', x: 400, z: 2000 }], [['h', 'e'], ['k', 'a']])
  /** What a drag leaves behind it where it laid no step: the steps of Undo and Redo as they were, and nothing in hand. */
  const ended = () => [useDoc.getState().past, useDoc.getState().future, useDoc.getState().inGesture(), useUI.getState().gesture, plate()] as const

  it('let go where the loop lies as wide as at the press after another shape was written meanwhile: what was written stays, the loop says no width as at the press, and the drag lays no step', () => {
    open(apart())
    const [past, future, lay] = [useDoc.getState().past, useDoc.getState().future, laidNow().ry]
    const hand = hold('out')
    hand.to(-30)
    useDoc.getState().updateNode('k', { label: 'Written meanwhile' })
    const written = doc().nodes
    hand.to(0)
    hand.letGo()
    expect([doc().nodes, doc().nodes.k.label]).toEqual([written, 'Written meanwhile'])
    expect(doc().nodes).toBe(written)
    expect([homeLoopWide(loopNow() as HomeLoop), laidNow().ry]).toEqual([undefined, lay])
    expect(ended()).toEqual([past, future, false, null, null])
    expect(useDoc.getState().dirty).toBe(true)
  })

  it('the same after another loop was written meanwhile, on a loop that said a width at the press: it says that very width again', () => {
    open(patched(apart(), { wide: 0.3 }))
    const [past, future, lay] = [useDoc.getState().past, useDoc.getState().future, laidNow().ry]
    const hand = hold('back')
    hand.to(40)
    expect(useDoc.getState().updateHomeLoop('k>a', { wide: 0.5 })).toBe(true)
    const other = homeLoopsOf(doc()).find((one) => one.id === 'k>a')
    hand.to(0)
    hand.letGo()
    expect(homeLoopsOf(doc()).find((one) => one.id === 'k>a')).toBe(other)
    expect([other?.wide, (loopNow() as HomeLoop).wide, laidNow().ry]).toEqual([0.5, 0.3, lay])
    expect(ended()).toEqual([past, future, false, null, null])
  })

  /** Another window comes to the front in the middle of the drag. */
  const loseWindow = (): boolean => window.dispatchEvent(new Event('blur'))

  it('the window loses focus where the loop lies as wide as at the press: the very document of before, no step, and nothing is pressed', () => {
    const before = held()
    const hand = hold('out')
    hand.to(-30)
    hand.to(0)
    loseWindow()
    expect(sameAs(held(), before)).toBe(true)
    expect([useHandleState.getState().pressed, useDoc.getState().inGesture(), useUI.getState().gesture, plate()]).toEqual([null, false, null, null])
  })

  it('the window loses focus where the loop lies as wide as at the press after another shape was written meanwhile: what was written stays and the drag lays no step', () => {
    open(apart())
    const [past, future, lay] = [useDoc.getState().past, useDoc.getState().future, laidNow().ry]
    const hand = hold('out')
    hand.to(-30)
    useDoc.getState().updateNode('k', { label: 'Written meanwhile' })
    const written = doc().nodes
    hand.to(0)
    loseWindow()
    expect(doc().nodes).toBe(written)
    expect([homeLoopWide(loopNow() as HomeLoop), laidNow().ry]).toEqual([undefined, lay])
    expect(ended()).toEqual([past, future, false, null, null])
    expect(useHandleState.getState().pressed).toBeNull()
  })

  it('the window loses focus where the loop lies otherwise: the width stays as one step of Undo, which gives the document of before', () => {
    const [before, steps, lay] = [doc(), useDoc.getState().past.length, laidNow().ry]
    const hand = hold('out')
    hand.to(-30)
    loseWindow()
    expect(laidNow().ry).toBeCloseTo(lay - 30, 9)
    expect([useDoc.getState().past.length, useHandleState.getState().pressed, useUI.getState().gesture, plate()]).toEqual([steps + 1, null, null, null])
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('the window loses focus after another drawing came onto the stage: that drawing is not written, no step is laid and nothing is pressed', () => {
    const hand = hold('out')
    hand.to(-30)
    useDoc.getState().setDocument(patched(drawingOf([HOME, EAST], [['h', 'e']]), { wide: 0.3 }))
    const arrived = held()
    loseWindow()
    expect(sameAs(held(), arrived)).toBe(true)
    expect([useHandleState.getState().pressed, useUI.getState().gesture, plate()]).toEqual([null, null, null])
  })

  it('a loop that goes while its square is in hand takes the plate with it; nothing is thrown, nothing more is written, and what took it stays', () => {
    const hand = hold('out')
    hand.to(-30)
    useDoc.getState().removeHomeLoop('h>e')
    const gone = doc()
    expect(() => hand.to(-40)).not.toThrow()
    expect([plate(), doc()]).toEqual([null, gone])
    hand.letGo()
    expect([homeLoopsOf(doc()), useUI.getState().gesture]).toEqual([[], null])
  })
})

describe('another drawing opens while a square is in hand', () => {
  it('the drag ends there: the plate and the word of the drag go at once, and a window that loses focus after it writes nothing', () => {
    const hand = hold('out')
    hand.to(-30)
    useDoc.getState().setDocument({ ...drawingOf([HOME, EAST], [['h', 'e']]), id: 'another' })
    const arrived = held()
    expect([useHandleState.getState().pressed, useDoc.getState().inGesture(), useUI.getState().gesture, plate()]).toEqual([null, false, null, null])
    window.dispatchEvent(new Event('blur'))
    hand.letGo()
    expect(sameAs(held(), arrived)).toBe(true)
  })
})

describe('a square at rest under the pointer and a double click on it', () => {
  const shaped = (): ArchDocument => patched(drawingOf([HOME, EAST], [['h', 'e']]), { wide: 0.3 })
  const twice = (): ThreeEvent<MouseEvent> => ({ stopPropagation: vi.fn() }) as unknown as ThreeEvent<MouseEvent>

  it('the plate says the width of the loop as it lies and what a drag does, and what a double click does only on a loop that says a width', () => {
    expect(loopWidthAtRest(doc(), laidNow())).toBe(`Width ${Math.round(2 * laidNow().ry)}. Drag in for thinner, out for rounder.`)
    open(shaped())
    expect(loopWidthAtRest(doc(), laidNow())).toBe(`Width ${Math.round(0.6 * laidNow().rx)}. Drag in for thinner, out for rounder. Double-click for the plain width.`)
  })

  it('a double click gives the plain loop again in one step that Undo takes back, and stays on the square: the stage hears nothing of it', () => {
    const plain = laidNow()
    open(shaped())
    const steps = useDoc.getState().past.length
    const click = twice()
    plainWidthByDoubleClick(click, 'h>e')
    expect([homeLoopWide(loopNow() as HomeLoop), laidNow(), useDoc.getState().past.length]).toEqual([undefined, plain, steps + 1])
    expect(click.stopPropagation).toHaveBeenCalledTimes(1)
    useDoc.getState().undo()
    expect(homeLoopWide(loopNow() as HomeLoop)).toBe(0.3)
  })

  it('on a loop that says no width it writes nothing and lays no step, and still stays on the square', () => {
    const before = held()
    const click = twice()
    plainWidthByDoubleClick(click, 'h>e')
    expect(sameAs(held(), before)).toBe(true)
    expect(click.stopPropagation).toHaveBeenCalledTimes(1)
  })
})

describe('a square on a side that points bend', () => {
  /** The drawing of the loop `h>e` with these points on its way out. */
  function bent(points: { at: number; by: number }[]): ArchDocument {
    const drawing = drawingOf([HOME, EAST], [['h', 'e']])
    putHomeLoop(drawing, { ...(homeLoopsOf(drawing)[0] as HomeLoop), outBends: points })
    return drawing
  }
  const across = (laid: LaidHomeLoop, a: number): number => Math.abs((ringPoint(laid, a).x - laid.centre.x) * laid.across.x + (ringPoint(laid, a).z - laid.centre.z) * laid.across.z)

  it('stands on the line where it lies and says how many times as far out that is as the plain side; the square of the other side says 1', () => {
    const drawing = bent([{ at: 0.5, by: 2 }])
    const laid = laidIn(drawing)
    const squares = loopWidthSquares(drawing, laid)
    expect(squares.map((square) => [square.trip, square.factor])).toEqual([['out', 2], ['back', 1]])
    expect(squares[0].onLine).toEqual(ringPoint(laid, OUT))
    expect(across(laid, OUT)).toBeCloseTo(2 * laid.ry, 9)
  })

  it(`a side that its points hold under ${LEAST_SQUARE_FACTOR} of its plain side has no square, and one at ${LEAST_SQUARE_FACTOR} has`, () => {
    const under = bent([{ at: 0.5, by: 0.2 }])
    expect(loopWidthSquares(under, laidIn(under)).map((square) => square.trip)).toEqual(['back'])
    const at = bent([{ at: 0.5, by: LEAST_SQUARE_FACTOR }])
    expect(loopWidthSquares(at, laidIn(at)).map((square) => square.trip)).toEqual(['out', 'back'])
  })

  it('30 units out on the square of the bent side: the line there moves 30, under the hand, the loop is laid 15 wider and the points keep what they say', () => {
    const points = [{ at: 0.5, by: 2 }]
    open(bent(points))
    const before = laidNow()
    pull('out', 30)
    const after = laidNow()
    expect(across(after, OUT) - across(before, OUT)).toBeCloseTo(30, 9)
    expect(after.ry).toBeCloseTo(before.ry + 15, 9)
    expect(homeLoopBends(loopNow() as HomeLoop, 'out')).toEqual(points)
  })

  it('30 units out on the square of the other side lay the loop 30 wider: either square moves both sides', () => {
    open(bent([{ at: 0.5, by: 2 }]))
    const before = laidNow()
    pull('back', 30)
    expect(laidNow().ry).toBeCloseTo(before.ry + 30, 9)
    expect(across(laidNow(), OUT)).toBeCloseTo(2 * (before.ry + 30), 9)
  })

  it('the plate of the square of a bent side says the width of the loop itself and lies on no piece of its own bent line', () => {
    // Two points that bring the line up steeply on each side of the square: the line stands beside the square, not under it alone.
    const drawing = bent([{ at: 0.38, by: 0.5 }, { at: 0.5, by: 2.6 }, { at: 0.62, by: 0.5 }])
    const laid = laidIn(drawing)
    const [square] = loopWidthSquares(drawing, laid)
    // One unit of the plan is one pixel of this page: east is right and south is down.
    const lines = loopLinesDrawn(drawing, new Map([[laid.id, laid]])).map((line) => line.map(({ x, z }) => ({ x, y: z })))
    const at = { x: square.onLine.x + square.outward.x * LOOP_SQUARE_OUT, y: square.onLine.z + square.outward.z * LOOP_SQUARE_OUT }
    const says = loopWidthText(2 * laid.ry, 'dragged')
    expect(says).toBe(`Width ${Math.round(2 * laid.ry)}`)
    const stand = loopPlateStand(at, square.outward, says, { lines, squares: [at], room: { left: -2000, top: -2000, right: 2000, bottom: 2000 } }, null, true)
    const box = plateBox(at, square.outward, stand, says)
    // Each piece of the bent side walked in steps of under a pixel.
    const walked = lines.flatMap((line) => line.slice(1).flatMap((to, piece) => Array.from({ length: 40 }, (_, step) => ({ x: line[piece].x + ((to.x - line[piece].x) * step) / 40, y: line[piece].y + ((to.y - line[piece].y) * step) / 40 }))))
    expect(walked.length).toBeGreaterThan(1000)
    expect(walked.filter(({ x, y }) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom)).toEqual([])
  })

  it('a double click on a square gives the plain width alone: the points stay', () => {
    const points = [{ at: 0.3, by: 1.5 }]
    open(patched(bent(points), { wide: 0.9 }))
    plainWidthByDoubleClick({ stopPropagation: vi.fn() } as unknown as ThreeEvent<MouseEvent>, 'h>e')
    expect(homeLoopWide(loopNow() as HomeLoop)).toBeUndefined()
    expect(homeLoopBends(loopNow() as HomeLoop, 'out')).toEqual(points)
  })
})
