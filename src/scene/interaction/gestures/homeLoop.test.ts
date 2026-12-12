import { beforeEach, describe, expect, it, vi } from 'vitest'

// The rule of a shape and the layout of the loops, as they are: counted, so that a row can say how often a drag asks them.
vi.mock('../../../geometry/homeLoopLayout', async (original) => {
  const real = await original<typeof import('../../../geometry/homeLoopLayout')>()
  return { ...real, layoutHomeLoops: vi.fn(real.layoutHomeLoops), homeLoopByHand: vi.fn(real.homeLoopByHand) }
})
/**
 * A stand-in camera that looks straight down with one pixel per world unit: a pointer at client (x, y) is over
 * the layer-plane point (x, z = y). Everything else is the real thing.
 */
vi.mock('../../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../stage', () => ({
  stageOrigin: () => ({ left: 0, top: 0 }),
  isOverStage: () => true,
}))

import { HOME_LOOP_DRAFT, homeLoopByHand, layoutHomeLoops } from '../../../geometry/homeLoopLayout'
import type { LaidHomeLoop } from '../../../geometry/homeLoopLayout'
import { createDocument, createLayer, createNode } from '../../../model/defaults'
import type { NewNodeInput } from '../../../model/defaults'
import { homeLoopsOf, nextHomeLoopColor, putHomeLoop } from '../../../model/homeLoop'
import type { ArchDocument, ID } from '../../../model/types'
import { LIMITS } from '../../../model/validate'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { drawnHomeLoop } from '../../homeLoops/drawn'
import type { Gesture } from '../gesture'
import type { Mods, PointerSample, PressInfo } from '../pointer'
import { useVisuals } from '../visuals'
import { createHomeLoopGesture } from './homeLoop'

const MOD: Mods = { shift: false, alt: false, mod: true }
const at = (x: number, y: number, mods: Mods = MOD): PointerSample => ({ clientX: x, clientY: y, mods })
const press = (x: number, y: number): PressInfo => ({ ...at(x, y), pointerId: 1, pointerType: 'mouse' })

type NodeSpec = Omit<NewNodeInput, 'layerId'> & { layerId?: string; locked?: boolean }

/** Client (a) with Route (b) to its east and Store (c) to its south-east, boxes of 160 by 80; and whatever a row adds. */
const ROW: NodeSpec[] = [
  { id: 'a', x: 0, z: 0, label: 'Client' },
  { id: 'b', x: 300, z: 0, label: 'Route' },
  { id: 'c', x: 610, z: 407, label: 'Store' },
]

function load(nodes: NodeSpec[] = ROW, loops: (readonly [home: ID, end: ID])[] = []): void {
  const doc: ArchDocument = createDocument('Test')
  doc.layers[0].id = 'base'
  doc.groundLayerId = 'base'
  doc.layers.push(createLayer('Upper', 1, 'upper'))
  for (const input of nodes) {
    const node = createNode({ ...input, layerId: input.layerId ?? 'base' })
    if (input.locked) node.locked = true
    doc.nodes[node.id] = node
  }
  for (const [home, end] of loops) putHomeLoop(doc, { id: `${home}>${end}`, home, end, color: '#41e0ff' })
  useDoc.getState().setDocument(doc)
  useUI.setState({ tool: 'select', viewMode: '2d', selection: { nodeIds: [], edgeIds: [] }, pickedHomeLoopId: null, activeLayerId: 'base', focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null, editing: null, gesture: null, toasts: [], dialog: null })
  useVisuals.setState({ homeLoopDraft: null })
}

const doc = () => useDoc.getState().doc
const loops = () => homeLoopsOf(doc()).map(({ home, end }) => `${home}>${end}`)
const steps = () => useDoc.getState().past.length
const draft = () => useVisuals.getState().homeLoopDraft
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)
/** The east dot of Client: 14 px outside the middle of that side. */
const DOT = [94, 0] as const

/** A drag out of Client's east dot with the key held, moved to each of these places in turn. */
function dragTo(...places: (readonly [number, number])[]): Gesture {
  const gesture = createHomeLoopGesture(press(...DOT), { nodeId: 'a', side: 'e' })
  for (const [x, y] of places) gesture.move(at(x, y))
  return gesture
}

/** Everything that a drag must leave alone where it makes nothing. */
const kept = () => ({ doc: doc(), steps: steps(), selection: useUI.getState().selection, picked: useUI.getState().pickedHomeLoopId, toasts: toasts() })

beforeEach(() => {
  load()
  vi.mocked(layoutHomeLoops).mockClear()
  vi.mocked(homeLoopByHand).mockClear()
})

describe('a loop drawn out of a connection dot', () => {
  it('nothing is drawn until the pointer travels, and nothing over the shape it is drawn out of', () => {
    const gesture = createHomeLoopGesture(press(...DOT), { nodeId: 'a', side: 'e' })
    expect(useUI.getState().gesture).toBe('homeLoop')
    expect(draft()).toEqual({ homeId: 'a', over: null, drawn: null })
    gesture.move(at(95, 1))
    expect(gesture.dragging).toBe(false)
    expect(draft()?.drawn).toBeNull()
    gesture.move(at(150, 0))
    expect(gesture.dragging).toBe(true)
    expect(draft()?.drawn).not.toBeNull()
    gesture.move(at(40, 10))
    expect(draft()).toEqual({ homeId: 'a', over: null, drawn: null })
    gesture.cancel()
  })

  it('a shape under the pointer that can be the end wears the ring, and the ghost lies as the loop will', () => {
    const gesture = dragTo([200, 0], [300, 10])
    expect(draft()?.over).toEqual({ endId: 'b', why: null })
    const ghost = draft()?.drawn
    expect(ghost?.segments.length).toBeGreaterThan(0)
    expect(ghost?.heads).toHaveLength(2)
    // In the colour that the store will give the loop, as this background shows it.
    const asLaid = layoutHomeLoops(doc(), { draft: { home: 'a', end: { nodeId: 'b' } } }).get(HOME_LOOP_DRAFT) as LaidHomeLoop
    expect(ghost).toEqual(drawnHomeLoop(asLaid, doc().nodes.a, doc().nodes.b, nextHomeLoopColor(doc(), 'a'), doc().settings.background, 0))
    gesture.release(at(300, 10))
    // The loop that was made is drawn as the ghost was: only the mark of the pick comes.
    const [made] = homeLoopsOf(doc())
    const laid = layoutHomeLoops(doc()).get(made.id) as LaidHomeLoop
    expect(drawnHomeLoop(laid, doc().nodes.a, doc().nodes.b, made.color, doc().settings.background, 0)).toEqual(ghost)
  })

  it('over empty space the ghost ends at the pointer', () => {
    const gesture = dragTo([200, -150], [300, -300])
    expect(draft()?.over).toBeNull()
    const ghost = draft()?.drawn
    const furthest = ghost?.segments.reduce((far, point) => (Math.hypot(point.x, point.z) > Math.hypot(far.x, far.z) ? point : far))
    expect(furthest?.x).toBeCloseTo(300, 0)
    expect(furthest?.z).toBeCloseTo(-300, 0)
    gesture.cancel()
    expect(draft()).toBeNull()
  })

  it('a release on a shape makes one loop in one step and picks it', () => {
    useUI.getState().select({ nodeIds: ['c'], edgeIds: [] })
    const before = steps()
    const gesture = dragTo([200, 0], [300, 0])
    expect(gesture.release(at(300, 0))).toBe('done')
    expect(loops()).toEqual(['a>b'])
    expect(steps()).toBe(before + 1)
    expect(homeLoopsOf(doc())[0].color).toBe(nextHomeLoopColor(createDocument('Empty'), 'a'))
    expect(useUI.getState().pickedHomeLoopId).toBe(homeLoopsOf(doc())[0].id)
    expect(useUI.getState().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(draft()).toBeNull()
    expect(toasts()).toEqual([])
  })

  it('one Undo takes the loop away; Redo brings the loop back', () => {
    dragTo([200, 0], [300, 0]).release(at(300, 0))
    useDoc.getState().undo()
    expect(loops()).toEqual([])
    useDoc.getState().redo()
    expect(loops()).toEqual(['a>b'])
  })

  it('a release on empty space, on the home, on a zone or on a shape that takes no press makes nothing and no step', () => {
    load([...ROW, { id: 'zone', kind: 'zone', x: 0, z: 400, label: 'Edge' }, { id: 'held', x: 300, z: -300, label: 'Held', layerId: 'upper' }])
    useDoc.getState().updateLayer('upper', { locked: true })
    useUI.getState().select({ nodeIds: ['c'], edgeIds: [] })
    const before = kept()
    for (const [x, y] of [[450, -150], [20, 10], [0, 400], [300, -300]] as const) {
      const gesture = dragTo([200, 100], [x, y])
      expect(draft()?.over).toBeNull()
      gesture.release(at(x, y))
      expect(kept()).toEqual(before)
      expect(kept().doc).toBe(before.doc)
      expect(draft()).toBeNull()
    }
  })

  it('a press that does not travel is the click on a dot: it adds the shape beside, and no loop', () => {
    const gesture = createHomeLoopGesture(press(...DOT), { nodeId: 'a', side: 'e' })
    gesture.release(at(...DOT))
    expect(Object.keys(doc().nodes)).toHaveLength(4)
    expect(Object.keys(doc().edges)).toHaveLength(1)
    expect(loops()).toEqual([])
  })

  it('Escape, a lost window and a second finger leave the document, the selection and the pick as they were', () => {
    load(ROW, [['a', 'c']])
    useUI.getState().pickHomeLoop('a>c')
    const before = kept()
    const ends: ((gesture: Gesture) => void)[] = [(gesture) => gesture.cancel(), (gesture) => gesture.interrupt()]
    for (const end of ends) {
      const gesture = dragTo([200, 0], [300, 0])
      expect(draft()?.over).toEqual({ endId: 'b', why: null })
      end(gesture)
      expect(draft()).toBeNull()
      expect(kept()).toEqual(before)
      expect(kept().doc).toBe(before.doc)
    }
  })

  it('over a shape that can be the end the ghost stands still: it is the one drawn as the pointer came onto the shape', () => {
    const gesture = dragTo([200, 0], [300, 0])
    const ghost = draft()?.drawn
    expect(ghost).not.toBeNull()
    gesture.move(at(310, 12))
    gesture.move(at(290, -8))
    expect(draft()?.drawn).toBe(ghost)
    gesture.cancel()
  })

  it('a document that changes in mid drag is read anew: a loop that is laid meanwhile makes the pair taken, and the next loop wears the next colour', () => {
    const gesture = dragTo([200, 0], [300, 0])
    expect(draft()?.over).toEqual({ endId: 'b', why: null })
    const colour = draft()?.drawn?.color
    useDoc.getState().addHomeLoop({ home: 'a', end: 'b' })
    gesture.move(at(302, 2))
    expect(draft()?.over).toEqual({ endId: 'b', why: 'taken' })
    gesture.move(at(450, 200))
    gesture.move(at(610, 407))
    expect(draft()?.over).toEqual({ endId: 'c', why: null })
    expect(draft()?.drawn?.color).not.toBe(colour)
    gesture.release(at(610, 407))
    expect(loops()).toEqual(['a>b', 'a>c'])
  })

  it('a shape that is gone in mid drag ends the ghost, and the release makes nothing', () => {
    const gesture = dragTo([200, 0], [300, 0])
    useDoc.getState().removeNodes(['a'])
    const before = kept()
    gesture.move(at(300, 5))
    expect(draft()).toEqual({ homeId: 'a', over: null, drawn: null })
    gesture.release(at(300, 5))
    expect(kept()).toEqual(before)
  })
})

describe('by hand no loop is made that would overlap another', () => {
  it('a pair that has a loop gets no second: no ring, the ghost ends at the pointer, the release makes nothing', () => {
    load(ROW, [['a', 'b']])
    const before = kept()
    const gesture = dragTo([200, 0], [300, 10])
    expect(draft()?.over).toEqual({ endId: 'b', why: 'taken' })
    expect(draft()?.drawn).not.toBeNull()
    gesture.release(at(300, 10))
    expect(kept()).toEqual(before)
  })

  it('a loop that would overlap another is not made', () => {
    // Five degrees beside Route as Client sees the two: a loop to each cannot both be thin enough.
    load([...ROW, { id: 'near', x: 298.9, z: 26.1, label: 'Beside' }], [['a', 'near']])
    useUI.getState().select({ nodeIds: ['c'], edgeIds: [] })
    const before = kept()
    const gesture = dragTo([200, -20], [300, -30])
    expect(draft()?.over).toEqual({ endId: 'b', why: 'noRoom' })
    gesture.release(at(300, -30))
    expect(kept()).toEqual(before)
    // To a shape with room the same drag makes its loop.
    dragTo([300, 200], [610, 407]).release(at(610, 407))
    expect(loops()).toEqual(['a>near', 'a>c'])
  })

  it('two shapes that lie on each other get no loop', () => {
    load([...ROW, { id: 'on', x: 70, z: 30, label: 'On it' }])
    const before = kept()
    const gesture = dragTo([200, 100], [130, 60])
    expect(draft()?.over).toEqual({ endId: 'on', why: 'onEachOther' })
    gesture.release(at(130, 60))
    expect(kept()).toEqual(before)
  })

  it('a full diagram gets no loop', () => {
    load()
    const full = Object.fromEntries(Array.from({ length: LIMITS.loops }, (_, n) => [`h${n}`, { id: `h${n}`, home: 'b', end: 'c', color: '#41e0ff' }]))
    useDoc.getState().setDocument({ ...doc(), loops: full } as ArchDocument)
    const before = kept()
    const gesture = dragTo([200, 0], [300, 0])
    expect(draft()?.over).toEqual({ endId: 'b', why: 'full' })
    gesture.release(at(300, 0))
    expect(kept()).toEqual(before)
  })
})

describe('what a drag asks', () => {
  it('the rule of a shape once as the pointer comes onto it, and the loops laid out at most once a move: none over a shape that can be the end', () => {
    // Route has no room beside the loop to the shape five degrees from it, Queue is free, Store has its loop.
    load([...ROW, { id: 'near', x: 298.9, z: 26.1, label: 'Beside' }, { id: 'd', x: 300, z: 300, label: 'Queue' }], [['a', 'c'], ['a', 'near']])
    vi.mocked(layoutHomeLoops).mockClear()
    const gesture = createHomeLoopGesture(press(...DOT), { nodeId: 'a', side: 'e' })
    // At the press: once, without the ghost, for the loops that had no room already.
    expect(layoutHomeLoops).toHaveBeenCalledTimes(1)
    const asked = (): [rule: number, layouts: number] => [vi.mocked(homeLoopByHand).mock.calls.length, vi.mocked(layoutHomeLoops).mock.calls.length]
    // What the drag asks itself at each move. The rule lays the loops out once within itself, unless the pair is taken or the diagram full.
    const moves: [x: number, y: number, rule: number, layouts: number][] = [
      // Empty space: the ghost to the pointer, one layout a move.
      [200, -100, 0, 1],
      [220, -100, 0, 1],
      // Onto Route, which has no room: the rule, with its layout; the ghost stays as it was drawn. Over it: the ghost to the pointer.
      [300, -30, 1, 0],
      [305, -32, 0, 1],
      // Onto Queue, which is free: the rule, with its layout, which the ghost is drawn from. Over it: nothing.
      [300, 300, 1, 0],
      [305, 305, 0, 0],
      // Onto Store, which has its loop: the rule, which lays nothing out, and the ghost to the pointer.
      [610, 407, 1, 1],
      [612, 409, 0, 1],
    ]
    const whys: (string | null | undefined)[] = []
    for (const [x, y, rule, layouts] of moves) {
      const [ruleBefore, layoutsBefore] = asked()
      gesture.move(at(x, y))
      expect([x, y, asked()[0] - ruleBefore, asked()[1] - layoutsBefore]).toEqual([x, y, rule, layouts])
      whys.push(draft()?.over?.why)
    }
    expect(whys).toEqual([undefined, undefined, 'noRoom', 'noRoom', null, null, 'taken', 'taken'])
    gesture.cancel()
  })

  it('during a drag the document is the one it was: no drawn loop is laid out or written anew', () => {
    load(ROW, [['a', 'c']])
    const before = doc()
    const shown = useUI.getState().shownNodeIds
    const gesture = dragTo([200, 0], [300, 0], [450, 200], [610, 407])
    expect(doc()).toBe(before)
    expect(useUI.getState().shownNodeIds).toBe(shown)
    gesture.cancel()
    expect(doc()).toBe(before)
  })
})
