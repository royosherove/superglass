import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The rule that says which shapes step aside, as it is: counted, so that a row can say how often a drag asks it.
vi.mock('../../../geometry/homeLoopRoom', async (original) => {
  const real = await original<typeof import('../../../geometry/homeLoopRoom')>()
  return { ...real, homeLoopRoom: vi.fn(real.homeLoopRoom) }
})
// The rule that lays a loop by hand, as it is: a row makes one asking of it throw.
vi.mock('../../../geometry/homeLoopLayout', async (original) => {
  const real = await original<typeof import('../../../geometry/homeLoopLayout')>()
  return { ...real, homeLoopByHand: vi.fn(real.homeLoopByHand) }
})
// The curve of the glide, as it is: a row makes one frame of it throw.
vi.mock('../../../remote/glide', async (original) => {
  const real = await original<typeof import('../../../remote/glide')>()
  return { ...real, easeInOut: vi.fn(real.easeInOut) }
})
/**
 * A stand-in camera that looks straight down with one pixel per world unit, as the rows of the drag itself have
 * it (homeLoop.test.ts): a pointer at client (x, y) is over the layer-plane point (x, z = y).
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

import { loopRoomRefusalSays, movedAsideSays } from '../../../commands/defs/homeLoopWords'
import { shortcutLabel } from '../../../commands/registry'
import { crowdedHomeLoops, homeLoopByHand, layoutHomeLoops, ringPoint } from '../../../geometry/homeLoopLayout'
import { homeLoopRoom } from '../../../geometry/homeLoopRoom'
import type { HomeLoopRoomRefused } from '../../../geometry/homeLoopRoom'
import { createDocument, createEdge, createLayer, createNode } from '../../../model/defaults'
import type { NewNodeInput } from '../../../model/defaults'
import { homeLoopsOf, putHomeLoop } from '../../../model/homeLoop'
import type { ArchDocument, ID, Vec2 } from '../../../model/types'
import { easeInOut } from '../../../remote/glide'
import { keptNow, useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { drawLoop } from '../../homeLoops/sheaves'
import type { Gesture } from '../gesture'
import type { Mods, PointerSample, PressInfo } from '../pointer'
import { GLIDE_MS, REST_MS, SLOW_FRAME_MS } from '../roomGlide'
import { useVisuals } from '../visuals'
import { createHomeLoopGesture } from './homeLoop'

const MOD: Mods = { shift: false, alt: false, mod: true }
const ALT: Mods = { ...MOD, alt: true }
const at = (x: number, y: number, mods: Mods = MOD): PointerSample => ({ clientX: x, clientY: y, mods })
const press = (x: number, y: number): PressInfo => ({ ...at(x, y), pointerId: 1, pointerType: 'mouse' })

type NodeSpec = Omit<NewNodeInput, 'layerId'> & { layerId?: string; locked?: boolean; groupId?: string }

/** Client (a) with Route (b) 560 to its east, and Store (c) over the middle of the way out of a loop between them: boxes of 160 by 80. */
const ROW: NodeSpec[] = [
  { id: 'a', x: 0, z: 0, label: 'Client' },
  { id: 'b', x: 560, z: 0, label: 'Route' },
  { id: 'c', x: 280, z: -120, label: 'Store' },
]
/** The east dot of Client, the middle of Route, and bare stage far south of both. */
const DOT = [94, 0] as const
const ON_ROUTE = [560, 0] as const
const BARE = [280, 900] as const

function load(nodes: NodeSpec[] = ROW, loops: (readonly [home: ID, end: ID])[] = []): void {
  const doc: ArchDocument = createDocument('Test')
  doc.layers[0].id = 'base'
  doc.groundLayerId = 'base'
  doc.layers.push(createLayer('Upper', 1, 'upper'))
  for (const { locked, groupId, ...input } of nodes) {
    const node = createNode({ ...input, layerId: input.layerId ?? 'base' })
    if (locked) node.locked = true
    if (groupId) node.groupId = groupId
    doc.nodes[node.id] = node
  }
  for (const [home, end] of loops) putHomeLoop(doc, { id: `${home}>${end}`, home, end, color: '#41e0ff' })
  useDoc.getState().setDocument(doc)
  useDoc.getState().markSaved()
  useUI.setState({ tool: 'select', viewMode: '2d', selection: { nodeIds: [], edgeIds: [] }, pickedHomeLoopId: null, activeLayerId: 'base', focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null, editing: null, gesture: null, toasts: [], dialog: null })
  useVisuals.setState({ homeLoopDraft: null })
}

const store = () => useDoc.getState()
const doc = () => store().doc
const placeOf = (id: ID): Vec2 => ({ ...doc().nodes[id].position })
const loops = () => homeLoopsOf(doc()).map(({ home, end }) => `${home}>${end}`)
const draft = () => useVisuals.getState().homeLoopDraft
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)
/** What every end but a release that makes the loop must leave as it was: the very document, its unsaved mark, the steps of Undo and Redo. */
const held = () => ({ doc: doc(), dirty: store().dirty, past: store().past, future: store().future })

/** The frames that the glide asked for, run by hand: each call is one frame, this many milliseconds after the last. */
const frames = new Map<number, FrameRequestCallback>()
let clock = 0
let asked = 0
function frame(after = 16): void {
  clock += after
  const due = [...frames.values()]
  frames.clear()
  for (const run of due) run(clock)
}
/** Frames until the glide has landed: none is asked for any more. */
function land(): void {
  for (let count = 0; frames.size > 0 && count < 100; count++) frame()
}

/** What the one rule answers for the loop from Client to Route on the open drawing. */
function ruled(document: ArchDocument = doc()) {
  const shown = new Set(Object.keys(document.nodes))
  return vi.mocked(homeLoopRoom).getMockImplementation()!(document, 'a', 'b', { shown, crowdedBefore: crowdedHomeLoops(layoutHomeLoops(document, { shown })), inert: () => false, nameOnStage: () => null })
}

const ended = vi.fn()
/** A drag out of Client's east dot with the key held, moved to each of these places in turn. */
function dragTo(...places: (readonly [number, number])[]): Gesture {
  const gesture = createHomeLoopGesture(press(...DOT), { nodeId: 'a', side: 'e' }, ended)
  for (const [x, y] of places) gesture.move(at(x, y))
  return gesture
}
/** The drag onto Route with the pointer rested there: the rule has been asked, and whatever steps aside is on its way. */
function restOnRoute(): Gesture {
  const gesture = dragTo(ON_ROUTE)
  vi.advanceTimersByTime(REST_MS)
  return gesture
}
/** The same with the glide landed: the preview stands. */
function previewOnRoute(): Gesture {
  const gesture = restOnRoute()
  land()
  return gesture
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  frames.clear()
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => (frames.set(++asked, run), asked))
  vi.stubGlobal('cancelAnimationFrame', (id: number) => void frames.delete(id))
  load()
  vi.mocked(homeLoopRoom).mockClear()
  ended.mockClear()
})

afterEach(() => {
  store().cancel()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('in the 2D view the shapes under a new loop step aside while the drag rests on its end', () => {
  it('a pointer that only crosses the shape moves nothing and asks nothing; after the rest the shape under the line glides to the place that the rule gives', () => {
    const before = held()
    const [from, { moves }] = [placeOf('c'), ruled()]
    expect(moves).toHaveLength(1)
    const gesture = dragTo(ON_ROUTE)
    vi.advanceTimersByTime(REST_MS - 1)
    expect(held()).toEqual(before)
    expect(homeLoopRoom).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    expect(homeLoopRoom).toHaveBeenCalledTimes(1)
    frame()
    for (let passed = 0; passed < GLIDE_MS / 2; passed += 16) frame(16)
    // Half the time is half the way, by the curve of the glide.
    expect(placeOf('c').z).toBeCloseTo((from.z + moves[0].to.z) / 2, 6)
    land()
    expect(placeOf('c')).toEqual(moves[0].to)
    expect([placeOf('a'), placeOf('b')]).toEqual([before.doc.nodes.a.position, before.doc.nodes.b.position])
    gesture.cancel()
  })

  it('the rule is asked once as the rest ends, and never at a move over the shape, at a frame or at the release', () => {
    const gesture = previewOnRoute()
    for (const x of [550, 570, 560]) gesture.move(at(x, 5))
    gesture.release(at(...ON_ROUTE))
    expect(homeLoopRoom).toHaveBeenCalledTimes(1)
  })

  it('places alone are written: every shape keeps its size, its turn and its layer, and no connector goes', () => {
    load([...ROW, { id: 'd', x: 280, z: 400, label: 'Far' }])
    store().apply((draft) => {
      const edge = createEdge({ id: 'e1', source: 'c', target: 'd' })
      draft.edges[edge.id] = { ...edge, waypoints: [{ x: 400, z: 100 }] }
    })
    const before = doc()
    const gesture = previewOnRoute()
    const { position: _from, ...shapeBefore } = before.nodes.c
    const { position: _to, ...shapeNow } = doc().nodes.c
    expect(shapeNow).toEqual(shapeBefore)
    // The far end did not move: the bend of the connector stays where a hand put it.
    expect(doc().edges).toEqual(before.edges)
    gesture.cancel()
  })

  it('a connector between two shapes that make the same move takes its bends along, and none is removed', () => {
    // Two boxes side by side over the way out: both go the same steps north.
    load([ROW[0], ROW[1], { id: 'c', x: 200, z: -120, label: 'Store', size: { width: 60, depth: 80 } }, { id: 'd', x: 360, z: -120, label: 'Cache', size: { width: 60, depth: 80 } }])
    store().apply((draft) => {
      const edge = createEdge({ id: 'e1', source: 'c', target: 'd' })
      draft.edges[edge.id] = { ...edge, waypoints: [{ x: 280, z: -150 }] }
    })
    const [c, d] = [placeOf('c'), placeOf('d')]
    const gesture = previewOnRoute()
    const by = { x: placeOf('c').x - c.x, z: placeOf('c').z - c.z }
    expect(by).not.toEqual({ x: 0, z: 0 })
    expect({ x: placeOf('d').x - d.x, z: placeOf('d').z - d.z }).toEqual(by)
    expect(doc().edges.e1.waypoints).toEqual([{ x: 280 + by.x, z: -150 + by.z }])
    gesture.cancel()
  })

  it('the ghost is the loop as it will lie among the shapes on their places, and the status line is handed how many a release moves', () => {
    const gesture = previewOnRoute()
    const among = doc()
    const after = homeLoopByHand(among, 'a', 'b', new Set(Object.keys(among.nodes)))
    if (after.why !== null) throw new Error('The loop has no room after the moves.')
    const [home, end] = [among.nodes.a, among.nodes.b]
    expect(draft()).toMatchObject({ over: { endId: 'b', why: null }, room: { moves: 1, held: false } })
    expect(draft()?.drawn).toEqual(drawLoop({ laid: after.laid, home, end, color: draft()!.drawn!.color, background: among.settings.background, level: 0, arch: null }))
    gesture.cancel()
  })

  it('while shapes stand aside the pointer is asked against the drawing as it stood: a shape that stepped aside under the pointer is no end', () => {
    const before = held()
    const gesture = previewOnRoute()
    const { x, z } = placeOf('c')
    // Where Store stands now was bare stage: the pointer there is off Route, and Store is back.
    gesture.move(at(x, z - 30))
    expect(draft()?.over).toBeNull()
    expect(held()).toEqual(before)
    expect(held().doc).toBe(before.doc)
    gesture.cancel()
  })
})

describe('every end but a release on the shape puts each shape back, to the number', () => {
  const ENDS: [string, (gesture: Gesture) => void][] = [
    ['a move off the shape', (gesture) => gesture.move(at(...BARE))],
    ['a return onto the first shape', (gesture) => gesture.move(at(0, 0))],
    ['Escape and a second finger', (gesture) => gesture.cancel()],
    ['a lost window', (gesture) => gesture.interrupt()],
    ['a release back on the first shape', (gesture) => gesture.release(at(0, 0))],
  ]

  it.each(ENDS)('%s: the document is the very one of before, as saved as it was, and Undo and Redo hold what they held', (_name, end) => {
    // A step of before the drag, taken back: Undo and Redo both hold something.
    store().updateNode('b', { label: 'Routes' })
    store().updateNode('b', { label: 'Route' })
    store().undo()
    store().markSaved()
    for (const standing of [restOnRoute, previewOnRoute]) {
      const before = held()
      const gesture = standing()
      frame()
      frame()
      expect(doc()).not.toBe(before.doc)
      end(gesture)
      expect(held()).toEqual(before)
      expect(held().doc).toBe(before.doc)
      expect(store().inGesture()).toBe(false)
      expect(frames.size).toBe(0)
      gesture.cancel()
    }
  })

  it('a first shape that is gone ends the preview before anything else', () => {
    const gesture = previewOnRoute()
    const base = keptNow().doc
    // Whoever takes the shape away does so in the bracket that the drag holds: the drag gives the bracket back.
    store().removeNodes(['a'])
    gesture.move(at(...ON_ROUTE))
    expect(doc()).toBe(base)
    expect(store().inGesture()).toBe(false)
    gesture.cancel()
  })

  it('a rule that throws as the rest ends, and a frame of the glide that throws, put every shape back and end the drag', () => {
    const before = held()
    dragTo(ON_ROUTE)
    vi.mocked(homeLoopRoom).mockImplementationOnce(() => {
      throw new Error('the rule broke')
    })
    expect(() => vi.advanceTimersByTime(REST_MS)).toThrow('the rule broke')
    expect([held(), draft(), ended.mock.calls.length]).toEqual([before, null, 1])

    const gesture = restOnRoute()
    frame()
    vi.mocked(easeInOut).mockImplementationOnce(() => {
      throw new Error('the frame broke')
    })
    expect(() => frame()).toThrow('the frame broke')
    expect([held(), draft(), ended.mock.calls.length, frames.size]).toEqual([before, null, 2, 0])
    expect(held().doc).toBe(before.doc)
    // The drag makes nothing more.
    gesture.release(at(...ON_ROUTE))
    expect(loops()).toEqual([])
  })

  it('a bracket that somebody else closed under the drag is theirs: the drag ends as interrupted and writes nothing more', () => {
    const gesture = previewOnRoute()
    store().commit()
    const theirs = held()
    gesture.move(at(...ON_ROUTE))
    expect(draft()).toBeNull()
    gesture.release(at(...ON_ROUTE))
    expect(held()).toEqual(theirs)
    expect(keptNow().doc).toBe(doc())
  })
})

describe('an error as the drag ends leaves no preview behind', () => {
  const broke = (): never => {
    throw new Error('it broke')
  }
  /** As the controller runs a step of a drag: one that throws is cancelled, and the error goes on. */
  function stepped(gesture: Gesture, run: () => unknown): void {
    try {
      run()
    } catch (error) {
      gesture.cancel()
      throw error
    }
  }
  /** Runs `run` with a listener that throws the first time `when` holds of what it is told. */
  function listenerBreaks<S>(of: { subscribe(listener: (state: S, before: S) => void): () => void }, when: (state: S, before: S) => boolean, run: () => void): void {
    let thrown = false
    const stop = of.subscribe((state, before) => {
      if (thrown || !when(state, before)) return
      thrown = true
      broke()
    })
    try {
      run()
    } finally {
      stop()
    }
  }

  const AT_THE_RELEASE: [string, (release: () => void) => void][] = [
    ['the command that lays the loop', (release) => (vi.mocked(homeLoopByHand).mockImplementationOnce(broke), release())],
    ['a listener of the document, as the loop is laid', (release) => listenerBreaks<{ doc: ArchDocument }>(useDoc, ({ doc: now }) => homeLoopsOf(now).length > 0, release)],
    ['a listener of the ghost, as the release ends it', (release) => listenerBreaks(useVisuals, (now, was) => was.homeLoopDraft !== null && now.homeLoopDraft === null, release)],
  ]

  /** The bracket is closed and is nobody's preview, every shape is back, and the next edit is kept and is one step of Undo. */
  function standsAsBefore(before: ReturnType<typeof held>): void {
    expect(store().inGesture()).toBe(false)
    expect(frames.size).toBe(0)
    expect(held()).toEqual(before)
    expect(held().doc).toBe(before.doc)
    expect(keptNow().doc).toBe(doc())

    store().updateNode('a', { label: 'Client one' })
    expect(keptNow()).toEqual({ doc: doc(), dirty: true })
    expect(keptNow().doc.nodes.a.label).toBe('Client one')
    expect(store().past).toHaveLength(before.past.length + 1)
    store().undo()
    expect(doc()).toBe(before.doc)
  }

  it.each(AT_THE_RELEASE)('%s throws at the release: the error goes on, and the document is the very one of before', (_name, breaks) => {
    const before = held()
    const gesture = previewOnRoute()
    expect(() => stepped(gesture, () => breaks(() => gesture.release(at(...ON_ROUTE))))).toThrow('it broke')
    standsAsBefore(before)
  })

  it('the rule throws once the shapes are on their way: every shape is back, the drag ends and makes nothing more', () => {
    const before = held()
    const asIs = vi.mocked(homeLoopByHand).getMockImplementation()!
    const gesture = dragTo(ON_ROUTE)
    let thrown = false
    // The first asking after a frame of the glide is asked for: the loop among the shapes on their places.
    vi.mocked(homeLoopByHand).mockImplementation((...asking) => {
      if (thrown || frames.size === 0) return asIs(...asking)
      thrown = true
      return broke()
    })
    try {
      expect(() => vi.advanceTimersByTime(REST_MS)).toThrow('it broke')
    } finally {
      vi.mocked(homeLoopByHand).mockImplementation(asIs)
    }
    expect([draft(), ended.mock.calls.length]).toEqual([null, 1])
    gesture.release(at(...ON_ROUTE))
    expect(loops()).toEqual([])
    standsAsBefore(before)
  })
})

describe('nothing of a preview is kept, sent or put into Undo', () => {
  it('while shapes are on their way and while they stand aside, the drawing to keep is the document of before with its unsaved mark, and Undo holds nothing new', () => {
    const before = held()
    const gesture = restOnRoute()
    frame()
    for (const _each of [1, 2, 3]) {
      frame()
      expect(doc()).not.toBe(before.doc)
      expect(keptNow()).toEqual({ doc: before.doc, dirty: before.dirty })
      expect(keptNow().doc).toBe(before.doc)
      expect(store().past).toBe(before.past)
    }
    land()
    expect(keptNow().doc).toBe(before.doc)
    gesture.cancel()
    expect(keptNow().doc).toBe(before.doc)
  })

  it('after the release the drawing to keep is the document with the loop and the moves', () => {
    previewOnRoute().release(at(...ON_ROUTE))
    expect(keptNow()).toEqual({ doc: doc(), dirty: true })
    expect(loops()).toEqual(['a>b'])
  })
})

describe('a release with the shapes aside', () => {
  it('lays the loop among them and picks it: one step; one Undo gives the document of before, to the number, and Redo the loop and the moves', () => {
    const before = held()
    const { moves } = ruled()
    previewOnRoute().release(at(...ON_ROUTE))
    const after = doc()
    expect(loops()).toEqual(['a>b'])
    expect(placeOf('c')).toEqual(moves[0].to)
    expect(useUI.getState().pickedHomeLoopId).not.toBeNull()
    expect(store().past).toHaveLength(before.past.length + 1)
    expect(store().inGesture()).toBe(false)

    store().undo()
    expect(doc()).toBe(before.doc)
    store().redo()
    expect(doc()).toBe(after)
  })

  it('says in one sentence how many moved, with the key of Undo', () => {
    previewOnRoute().release(at(...ON_ROUTE))
    expect(toasts()).toEqual([movedAsideSays(1, shortcutLabel('edit.undo'))])
  })

  it('in mid glide every shape lands on its place first: no place half-way is kept', () => {
    const { moves } = ruled()
    const gesture = restOnRoute()
    frame()
    frame()
    expect(placeOf('c')).not.toEqual(moves[0].to)
    gesture.release(at(...ON_ROUTE))
    expect(placeOf('c')).toEqual(moves[0].to)
    expect(frames.size).toBe(0)
  })

  it('a loop that is refused at the release after all takes the shapes back and says why as before', () => {
    const before = held()
    const gesture = previewOnRoute()
    // The pair gets its loop from somewhere else while the preview stands.
    store().addHomeLoop({ home: 'a', end: 'b' })
    const said = toasts().length
    gesture.release(at(...ON_ROUTE))
    expect(held()).toEqual(before)
    expect(toasts()).toHaveLength(said + 1)
  })

  it('before the pointer has rested a release makes the loop as before and moves nothing', () => {
    const from = placeOf('c')
    dragTo(ON_ROUTE).release(at(...ON_ROUTE))
    vi.advanceTimersByTime(REST_MS * 2)
    expect([loops(), placeOf('c'), toasts(), frames.size]).toEqual([['a>b'], from, [], 0])
    expect(homeLoopRoom).not.toHaveBeenCalled()
  })
})

describe('Alt held makes the loop and moves nothing', () => {
  it('held while the preview stands: the shapes are back at once and the document is the one of before; let go, they are aside again without a second question', () => {
    const before = held()
    const { moves } = ruled()
    const gesture = previewOnRoute()
    gesture.modifiers?.(at(...ON_ROUTE, ALT))
    expect(held()).toEqual(before)
    expect(held().doc).toBe(before.doc)
    expect(draft()?.room).toEqual({ moves: 1, held: true })

    gesture.modifiers?.(at(...ON_ROUTE))
    land()
    expect(placeOf('c')).toEqual(moves[0].to)
    expect(draft()?.room).toEqual({ moves: 1, held: false })
    expect(homeLoopRoom).toHaveBeenCalledTimes(1)
    gesture.cancel()
  })

  it('held at the release: the loop is made, no shape moves and nothing is said of room', () => {
    const from = placeOf('c')
    const steps = store().past.length
    previewOnRoute().release(at(...ON_ROUTE, ALT))
    expect([loops(), placeOf('c'), toasts()]).toEqual([['a>b'], from, []])
    expect(store().past).toHaveLength(steps + 1)
  })

  it('held through the rest: nothing moves until it is let go', () => {
    const before = doc()
    const gesture = createHomeLoopGesture(press(...DOT), { nodeId: 'a', side: 'e' })
    gesture.move(at(...ON_ROUTE, ALT))
    vi.advanceTimersByTime(REST_MS)
    expect(doc()).toBe(before)
    expect(frames.size).toBe(0)
    gesture.modifiers?.(at(...ON_ROUTE))
    expect(frames.size).toBe(1)
    gesture.cancel()
  })
})

describe('where the shapes cannot step aside', () => {
  it('nothing moves, the loop is made over them as before, and one sentence at the release says why by the name of the shape', () => {
    load([ROW[0], ROW[1], { ...ROW[2], locked: true }])
    const before = doc()
    const gesture = previewOnRoute()
    expect(doc()).toBe(before)
    expect(draft()?.room).toBeUndefined()
    gesture.release(at(...ON_ROUTE))
    expect([loops(), placeOf('c')]).toEqual([['a>b'], before.nodes.c.position])
    expect(toasts()).toEqual([loopRoomRefusalSays('locked', 'Store')])
  })

  it('with Alt held at the release nothing is said', () => {
    load([ROW[0], ROW[1], { ...ROW[2], locked: true }])
    previewOnRoute().release(at(...ON_ROUTE, ALT))
    expect([loops(), toasts()]).toEqual([['a>b'], []])
  })

  it('more shapes than may move stay, and the sentence says so', () => {
    load([ROW[0], ROW[1]])
    const laid = homeLoopByHand(doc(), 'a', 'b', new Set(['a', 'b']))
    if (laid.why !== null) throw new Error('The loop has no room.')
    // Nine small shapes along the way out of the loop.
    const many: NodeSpec[] = Array.from({ length: 9 }, (_, at) => {
      const { x, z } = ringPoint(laid.laid, Math.PI + ((40 + 12.5 * at) * Math.PI) / 180)
      return { id: `s${at}`, x, z, label: `S${at}`, size: { width: 20, depth: 20 } }
    })
    load([ROW[0], ROW[1], ...many])
    const before = doc()
    const refused = ruled().refused as { why: HomeLoopRoomRefused; shape: ID }
    expect(refused.why).toBe('tooMany')
    previewOnRoute().release(at(...ON_ROUTE))
    expect(Object.values(doc().nodes).map((shape) => shape.position)).toEqual(Object.values(before.nodes).map((shape) => shape.position))
    expect(toasts()).toEqual([loopRoomRefusalSays('tooMany', doc().nodes[refused.shape].label)])
  })

  it('a shape of a group would leave its group behind: no room is made, the loop is made as before and nothing is said', () => {
    load([ROW[0], ROW[1], { ...ROW[2], groupId: 'g' }, { id: 'd', x: 280, z: -400, label: 'Mate', groupId: 'g' }])
    const before = doc()
    const gesture = previewOnRoute()
    expect(doc()).toBe(before)
    expect(draft()?.room).toBeUndefined()
    gesture.release(at(...ON_ROUTE))
    expect([loops(), placeOf('c'), toasts()]).toEqual([['a>b'], before.nodes.c.position, []])
  })
})

describe('where no room is asked for', () => {
  it('a loop whose line covers no shape: the document is the one it was through the rest, and the release is the one of before', () => {
    load([ROW[0], ROW[1]])
    const before = doc()
    const gesture = previewOnRoute()
    expect([doc(), draft()?.room, frames.size]).toEqual([before, undefined, 0])
    gesture.release(at(...ON_ROUTE))
    expect([loops(), toasts()]).toEqual([['a>b'], []])
  })

  it('in the 3D view nothing is asked and no shape moves', () => {
    useUI.setState({ viewMode: '3d' })
    const before = doc()
    const gesture = previewOnRoute()
    expect(homeLoopRoom).not.toHaveBeenCalled()
    gesture.release(at(...ON_ROUTE))
    expect(placeOf('c')).toEqual(before.nodes.c.position)
    expect(loops()).toEqual(['a>b'])
  })

  it('over empty space nothing is asked', () => {
    const gesture = dragTo(BARE)
    vi.advanceTimersByTime(REST_MS * 2)
    expect(homeLoopRoom).not.toHaveBeenCalled()
    gesture.cancel()
  })
})

describe('an end that is a zone', () => {
  it('the shape outside under the line steps aside; the zone and the shape that stands in it stay', () => {
    load([ROW[0], ROW[2], { id: 'b', kind: 'zone', x: 700, z: 0, label: 'Team', size: { width: 400, depth: 400 } }, { id: 'in', x: 600, z: -100, label: 'Inside' }])
    const before = doc()
    // The frame of the zone, west of the shape that stands in it.
    const gesture = dragTo([501, 100])
    expect(draft()?.over).toEqual({ endId: 'b', why: null })
    vi.advanceTimersByTime(REST_MS)
    land()
    expect(placeOf('c')).not.toEqual(before.nodes.c.position)
    expect([placeOf('b'), placeOf('in')]).toEqual([before.nodes.b.position, before.nodes.in.position])
    gesture.cancel()
    expect(doc()).toBe(before)
  })
})

describe('the glide is calm', () => {
  it('where the system asks for less motion the shapes stand on their places at once', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const { moves } = ruled()
    const gesture = restOnRoute()
    expect([placeOf('c'), frames.size]).toEqual([moves[0].to, 0])
    gesture.cancel()
  })

  it('where a frame comes too late the shapes land at once', () => {
    const { moves } = ruled()
    const gesture = restOnRoute()
    frame()
    frame(SLOW_FRAME_MS + 1)
    expect([placeOf('c'), frames.size]).toEqual([moves[0].to, 0])
    gesture.cancel()
  })

  it('a cancel is at once and asks for no frame, and no timer or frame outlives the drag', () => {
    const gesture = dragTo(ON_ROUTE)
    gesture.cancel()
    vi.advanceTimersByTime(REST_MS * 2)
    expect(homeLoopRoom).not.toHaveBeenCalled()
    expect([frames.size, vi.getTimerCount()]).toEqual([0, 0])
  })
})
