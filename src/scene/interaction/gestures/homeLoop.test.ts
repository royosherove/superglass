import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The rule of a shape and the layout of the loops, as they are: counted, so that a row can say how often a drag asks them.
vi.mock('../../../geometry/homeLoopLayout', async (original) => {
  const real = await original<typeof import('../../../geometry/homeLoopLayout')>()
  return { ...real, layoutHomeLoops: vi.fn(real.layoutHomeLoops), homeLoopByHand: vi.fn(real.homeLoopByHand) }
})
// The shape that a release over empty space adds, as it is: counted, so that a row can say how often a drag works it out.
vi.mock('../create', async (original) => {
  const real = await original<typeof import('../create')>()
  return { ...real, copyADropAdds: vi.fn(real.copyADropAdds) }
})
/** Whether the sight of the stand-in camera meets the floor of a layer: a row that looks past its horizon says no. */
const sight = vi.hoisted(() => ({ meetsFloor: true }))
/**
 * A stand-in camera that looks straight down with one pixel per world unit: a pointer at client (x, y) is over
 * the layer-plane point (x, z = y). Everything else is the real thing.
 */
vi.mock('../../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => (sight.meetsFloor ? { x, y: planeY, z: y } : null),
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
import type { ArchDocument, ID, NodeItem } from '../../../model/types'
import { LIMITS } from '../../../model/validate'
import { apartOnStage } from '../../../store/apartOnStage'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { homeLoopRefusalSays } from '../../../ui/chrome/hints'
import { drawnHomeLoop } from '../../homeLoops/drawn'
import type { DrawnHomeLoop } from '../../homeLoops/drawn'
import { drawLoop, loopsToDraw } from '../../homeLoops/sheaves'
import { copyADropAdds, sayNoSpot, spotBeside } from '../create'
import { overlapsSource } from '../dots'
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
  // A drag that a row leaves on a shape waits there for its rest: that wait never runs out under another row.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  load()
  vi.mocked(layoutHomeLoops).mockClear()
  vi.mocked(homeLoopByHand).mockClear()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('a loop drawn out of a connection dot', () => {
  it('nothing is drawn until the pointer travels, and nothing over the shape it is drawn out of', () => {
    const gesture = createHomeLoopGesture(press(...DOT), { nodeId: 'a', side: 'e' })
    expect(useUI.getState().gesture).toBe('homeLoop')
    expect(draft()).toEqual({ homeId: 'a', over: null, drawn: null, overEmpty: false })
    gesture.move(at(95, 1))
    expect(gesture.dragging).toBe(false)
    expect(draft()?.drawn).toBeNull()
    gesture.move(at(150, 0))
    expect(gesture.dragging).toBe(true)
    expect(draft()?.drawn).not.toBeNull()
    gesture.move(at(40, 10))
    expect(draft()).toEqual({ homeId: 'a', over: null, drawn: null, overEmpty: false })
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

  it('a release back on the shape it left makes nothing and no step', () => {
    useUI.getState().select({ nodeIds: ['c'], edgeIds: [] })
    const before = kept()
    const gesture = dragTo([200, 100], [20, 10])
    expect(draft()).toEqual({ homeId: 'a', over: null, drawn: null, overEmpty: false })
    gesture.release(at(20, 10))
    expect(kept()).toEqual(before)
    expect(kept().doc).toBe(before.doc)
    expect(draft()).toBeNull()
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
    expect(draft()).toEqual({ homeId: 'a', over: null, drawn: null, overEmpty: false })
    gesture.release(at(300, 5))
    expect(kept()).toEqual(before)
  })
})

describe('a loop let go on empty space adds a shape like the first there, with the loop to it', () => {
  const NO_KEY: Mods = { shift: false, alt: false, mod: false }
  /** The shapes that were not in the document before. */
  const added = (before: ArchDocument): NodeItem[] => Object.values(doc().nodes).filter((node) => !(node.id in before.nodes))
  /** A drag out of Client's east dot to a place, let go there: the one shape that it added. */
  function dropAt(x: number, y: number, mods: Mods = MOD): NodeItem {
    const before = doc()
    dragTo([200, 100], [x, y]).release(at(x, y, mods))
    const made = added(before)
    expect(made).toHaveLength(1)
    return made[0]
  }

  it('on bare stage: nothing before the release; then one shape like the first at the drop, on the grid and on its layer, selected with its name open, and the loop not picked', () => {
    useUI.getState().select({ nodeIds: ['c'], edgeIds: [] })
    const before = kept()
    const gesture = dragTo([200, -100], [447, -153])
    expect(draft()).toMatchObject({ over: null, overEmpty: true })
    expect(kept()).toEqual(before)
    expect(kept().doc).toBe(before.doc)
    expect(gesture.release(at(447, -153))).toBe('done')
    const [made] = added(before.doc)
    const client = doc().nodes.a
    expect(made).toMatchObject({ kind: client.kind, size: client.size, style: client.style, layerId: 'base', position: { x: 440, z: -160 } })
    expect(Object.keys(doc().nodes)).toHaveLength(4)
    expect(loops()).toEqual([`a>${made.id}`])
    expect(homeLoopsOf(doc())[0].color).toBe(nextHomeLoopColor(before.doc, 'a'))
    expect(Object.keys(doc().edges)).toHaveLength(0)
    expect(steps()).toBe(before.steps + 1)
    const ui = useUI.getState()
    expect(ui.selection).toEqual({ nodeIds: [made.id], edgeIds: [] })
    expect(ui.editing).toEqual({ type: 'node', id: made.id })
    expect(ui.pickedHomeLoopId).toBeNull()
    expect(ui.tool).toBe('select')
    expect(draft()).toBeNull()
    expect(toasts()).toEqual([])
  })

  it('the shape stands at the same place, on the grid, with the key still held at the release and with it let go', () => {
    const held = dropAt(447, -153, MOD).position
    load()
    expect(dropAt(447, -153, NO_KEY).position).toEqual(held)
    expect(held).toEqual({ x: 440, z: -160 })
  })

  it('one Undo takes the shape and its loop away together and leaves the document as it was; Redo lays both again', () => {
    const before = doc()
    const made = dropAt(447, -153)
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
    expect(loops()).toEqual([])
    useDoc.getState().redo()
    expect(doc().nodes[made.id]).toEqual(made)
    expect(loops()).toEqual([`a>${made.id}`])
  })

  it('a shape that takes no press is empty space: the shape stands there, on the layer of the first', () => {
    load([...ROW, { id: 'held', x: 300, z: -300, label: 'Held', layerId: 'upper' }])
    useDoc.getState().updateLayer('upper', { locked: true })
    const made = dropAt(300, -300)
    expect(made).toMatchObject({ kind: doc().nodes.a.kind, layerId: 'base', position: { x: 300, z: -300 } })
    expect(loops()).toEqual([`a>${made.id}`])
  })

  it('a drop so near that the shape would lie on the first lands at the tidy place beside it, on the side of the dot', () => {
    const beside = spotBeside(doc().nodes.a, 'e', doc().settings.gridSize)
    expect(overlapsSource(doc().nodes.a, { x: 100, z: 20 })).toBe(true)
    const made = dropAt(100, 20)
    expect(made.position).toEqual(beside)
    expect(overlapsSource(doc().nodes.a, made.position)).toBe(false)
    expect(loops()).toEqual([`a>${made.id}`])
  })

  it('a full diagram: no shape, no loop and no step; one message says why', () => {
    const full = Object.fromEntries(Array.from({ length: LIMITS.loops }, (_, n) => [`h${n}`, { id: `h${n}`, home: 'b', end: 'c', color: '#41e0ff' }]))
    useDoc.getState().setDocument({ ...doc(), loops: full } as ArchDocument)
    useUI.getState().select({ nodeIds: ['c'], edgeIds: [] })
    const before = kept()
    dragTo([200, -100], [447, -153]).release(at(447, -153))
    expect(kept()).toEqual({ ...before, toasts: [homeLoopRefusalSays('full', 'Client', '')] })
    expect(kept().doc).toBe(before.doc)
    expect(useUI.getState().editing).toBeNull()
  })

  it('a drop whose loop would overlap a loop that had room: no shape, no loop and no step; the message calls the new shape a shape', () => {
    // Where Route stands in the other rows, five degrees beside the shape that Client has its loop to. That shape
    // takes no press, so the pointer over it is over empty space.
    load([ROW[0], ROW[2], { id: 'near', x: 298.9, z: 26.1, label: 'Beside', layerId: 'upper' }], [['a', 'near']])
    useDoc.getState().updateLayer('upper', { locked: true })
    const before = kept()
    dragTo([200, -100], [300, 0]).release(at(300, 0))
    expect(kept()).toEqual({ ...before, toasts: ['No room for a loop to a shape: it would overlap another loop.'] })
    expect(kept().doc).toBe(before.doc)
    // With room, the same drag adds its shape.
    expect(dropAt(447, -153).position).toEqual({ x: 440, z: -160 })
  })

  it('the rule of the new shape is asked once, at the release, and never while the pointer moves over empty space', () => {
    const gesture = dragTo([200, -100], [300, -150], [447, -153])
    expect(homeLoopByHand).not.toHaveBeenCalled()
    gesture.release(at(447, -153))
    expect(homeLoopByHand).toHaveBeenCalledTimes(1)
  })
})

describe('while a loop is pulled over empty space the shape that a release adds is shown', () => {
  /** A picture of a robot, for a first shape made of artwork. */
  const ROBOT = readFileSync(fileURLToPath(new URL('../../../art/testing/robot.svg', import.meta.url)), 'utf8')
  const OTHERS = ROW.slice(1)
  const TURNED: NodeSpec[] = [{ id: 'a', x: 0, z: 0, label: 'Client', kind: 'diamond', rotation: 30, lift: 12 }, ...OTHERS]
  const ARTWORK: NodeSpec[] = [{ id: 'a', x: 0, z: 0, label: 'Client', artSvg: ROBOT, size: { width: 192, depth: 144 } }, ...OTHERS]
  /** A place over bare stage, off the grid; and one so near Client that a shape there would lie on it. */
  const [BARE, NEAR] = [[447, -153], [100, 20]] as const
  const placeholder = () => draft()?.adds

  afterEach(() => {
    sight.meetsFloor = true
  })

  it.each([
    ['on bare stage, on the grid', ROW, '2d', BARE],
    ['so near that it stands at the tidy place beside the first', ROW, '2d', NEAR],
    ['after a first shape that is turned and lifted', TURNED, '2d', BARE],
    ['after a first shape made of artwork', ARTWORK, '2d', BARE],
    ['in the 3D view', TURNED, '3d', BARE],
  ] as const)('over empty space the placeholder is the shape that the release adds: the same kind, size, turn, lift, artwork and layer at the same place: %s', (_where, nodes, viewMode, [x, y]) => {
    load([...nodes])
    useUI.setState({ viewMode })
    const before = doc()
    const first = before.nodes.a
    const gesture = dragTo([200, -100], [x, y])
    const shown = placeholder()?.shape
    expect(shown).toMatchObject({ kind: first.kind, size: first.size, rotation: first.rotation, lift: first.lift, layerId: first.layerId })
    expect(shown?.artSvg).toBe(first.artSvg)
    // Nothing is made before the release.
    expect(doc()).toBe(before)
    gesture.release(at(x, y))
    const made = Object.values(doc().nodes).filter((node) => !(node.id in before.nodes))
    expect(made).toHaveLength(1)
    expect(made[0]).toEqual({ ...shown, id: made[0].id })
  })

  it('there is no placeholder before the pointer travels, back on the first shape, over a shape, and where no floor of the layer is met', () => {
    load(ROW, [['a', 'c']])
    const gesture = createHomeLoopGesture(press(...DOT), { nodeId: 'a', side: 'e' })
    const seen: [where: string, stands: boolean][] = [['at the press', placeholder() !== undefined]]
    const moveTo = (where: string, x: number, y: number): void => {
      gesture.move(at(x, y))
      seen.push([where, placeholder() !== undefined])
      // Where none stands the drag writes nothing of it, not an empty value.
      if (!placeholder()) expect(draft()).not.toHaveProperty('adds')
      expect(draft()?.overEmpty).toBe(placeholder() !== undefined)
    }
    moveTo('not travelled yet', 95, 1)
    moveTo('over empty space', ...BARE)
    moveTo('back on the first shape', 40, 10)
    moveTo('over a shape that can be the end', 300, 10)
    moveTo('over a shape that cannot', 610, 407)
    moveTo('over empty space again', ...BARE)
    sight.meetsFloor = false
    moveTo('where no floor of the layer is met', 450, -150)
    expect(seen).toEqual([
      ['at the press', false],
      ['not travelled yet', false],
      ['over empty space', true],
      ['back on the first shape', false],
      ['over a shape that can be the end', false],
      ['over a shape that cannot', false],
      ['over empty space again', true],
      ['where no floor of the layer is met', false],
    ])
    gesture.cancel()
  })

  it('Escape, a lost window and a second finger take the placeholder away with the ghost, and so does a first shape that is gone', () => {
    const ends: ((gesture: Gesture) => void)[] = [(gesture) => gesture.cancel(), (gesture) => gesture.interrupt()]
    for (const end of ends) {
      const gesture = dragTo([200, -100], BARE)
      expect(placeholder()).toBeDefined()
      const before = kept()
      end(gesture)
      expect(draft()).toBeNull()
      expect(kept()).toEqual(before)
    }
    const gesture = dragTo([200, -100], BARE)
    expect(placeholder()).toBeDefined()
    useDoc.getState().removeNodes(['a'])
    gesture.move(at(450, -150))
    expect(draft()).toEqual({ homeId: 'a', over: null, drawn: null, overEmpty: false })
    expect(draft()).not.toHaveProperty('adds')
    gesture.cancel()
  })

  it('the placeholder is lit in the colour of the ghost line, and the ghost runs to its middle', () => {
    const gesture = dragTo([200, -100], BARE)
    const ghost = draft()?.drawn
    expect(placeholder()?.color).toBe(ghost?.color)
    const furthest = ghost?.segments.reduce((far, point) => (Math.hypot(point.x, point.z) > Math.hypot(far.x, far.z) ? point : far))
    expect(placeholder()?.shape.position).toEqual({ x: 440, z: -160 })
    expect(furthest?.x).toBeCloseTo(440, 0)
    expect(furthest?.z).toBeCloseTo(-160, 0)
    gesture.cancel()
  })

  it('a move over empty space works the shape out once, and a move over a shape does not work it out', () => {
    const gesture = dragTo([200, -100])
    vi.mocked(copyADropAdds).mockClear()
    gesture.move(at(220, -100))
    expect(copyADropAdds).toHaveBeenCalledTimes(1)
    for (const [x, y] of [[300, 10], [305, 12], [610, 407], [40, 10]]) gesture.move(at(x, y))
    expect(copyADropAdds).toHaveBeenCalledTimes(1)
    gesture.cancel()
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

describe('in the 3D view the ghost over a shape is the loop as that view draws it', () => {
  /** The row of shapes with one more on the layer above, clear of the others as the stand-in camera sees them. */
  const WITH_ONE_ABOVE: NodeSpec[] = [...ROW, { id: 'u', x: 300, z: -300, label: 'Above', layerId: 'upper' }]
  /** What the 3D view draws of a loop of the document. */
  const asTheViewDraws = (id: ID): DrawnHomeLoop => drawLoop(loopsToDraw(doc(), layoutHomeLoops(doc()), 1, true).filter((loop) => loop.id === id)[0])
  const heights = (drawn: DrawnHomeLoop | null | undefined): number[] => (drawn?.segments ?? []).map((point) => point.y)

  beforeEach(() => {
    load(WITH_ONE_ABOVE)
    useUI.setState({ viewMode: '3d' })
  })

  it.each([
    ['on the layer of the first', 'b', [300, 10]],
    ['on the layer above', 'u', [300, -300]],
  ] as const)('an end %s wears the ring and the ghost stands up as an arch; the release makes the loop in one step, picked, drawn where its ghost stood', (_where, endId, place) => {
    const before = steps()
    const gesture = dragTo([200, -100], place)
    expect(draft()?.over).toEqual({ endId, why: null })
    const ghost = draft()?.drawn
    expect(Math.max(...heights(ghost))).toBeGreaterThan(Math.min(...heights(ghost)) + 20)
    expect(steps()).toBe(before)
    gesture.release(at(place[0], place[1]))
    const [made] = homeLoopsOf(doc())
    expect(loops()).toEqual([`a>${endId}`])
    expect(steps()).toBe(before + 1)
    expect(useUI.getState().pickedHomeLoopId).toBe(made.id)
    expect(useUI.getState().selection).toEqual({ nodeIds: [], edgeIds: [] })
    // The pieces, the arrowheads and the line under the arch of the ghost are those of the loop that is drawn now.
    expect(asTheViewDraws(made.id)).toEqual(ghost)
    useDoc.getState().undo()
    expect(loops()).toEqual([])
    useDoc.getState().redo()
    expect(loops()).toEqual([`a>${endId}`])
  })

  it('the ghost stands still over the shape: it is the one drawn as the pointer came onto the shape', () => {
    const gesture = dragTo([200, -100], [300, 0])
    const ghost = draft()?.drawn
    expect(ghost?.shadow).toBeDefined()
    gesture.move(at(310, 12))
    gesture.move(at(290, -8))
    expect(draft()?.drawn).toBe(ghost)
    gesture.cancel()
  })

  it('over empty space the ghost lies on the floor of the first shape, out to the pointer', () => {
    const gesture = dragTo([200, -150], [300, -150])
    expect(draft()).toMatchObject({ over: null, overEmpty: true })
    expect(new Set(heights(draft()?.drawn)).size).toBe(1)
    gesture.cancel()
  })

  it('a pair that has its loop gets no ring, and the release makes nothing', () => {
    load(WITH_ONE_ABOVE, [['a', 'b']])
    useUI.setState({ viewMode: '3d' })
    const before = kept()
    const gesture = dragTo([200, -100], [300, 10])
    expect(draft()?.over).toEqual({ endId: 'b', why: 'taken' })
    gesture.release(at(300, 10))
    expect(kept()).toEqual(before)
  })

  it('Escape leaves the document, the selection and the pick as they were', () => {
    const before = kept()
    dragTo([200, -100], [300, 10]).cancel()
    expect(draft()).toBeNull()
    expect(kept()).toEqual(before)
    expect(kept().doc).toBe(before.doc)
  })
})

describe('in the 3D view a loop let go on empty space', () => {
  beforeEach(() => useUI.setState({ viewMode: '3d' }))
  afterEach(() => {
    sight.meetsFloor = true
  })

  it('on the floor of the first shape: one shape like the first there, on the grid and on its layer, with the loop to it, selected with its name open', () => {
    const before = kept()
    dragTo([200, -100], [447, -153]).release(at(447, -153))
    const made = Object.values(doc().nodes).filter((node) => !(node.id in before.doc.nodes))
    expect(made).toHaveLength(1)
    expect(made[0]).toMatchObject({ kind: doc().nodes.a.kind, layerId: 'base', position: { x: 440, z: -160 } })
    expect(loops()).toEqual([`a>${made[0].id}`])
    expect(steps()).toBe(before.steps + 1)
    expect(useUI.getState().selection).toEqual({ nodeIds: [made[0].id], edgeIds: [] })
    expect(useUI.getState().editing).toEqual({ type: 'node', id: made[0].id })
    expect(toasts()).toEqual([])
  })

  it('a release that meets no floor of the layer makes no shape, no loop and no step, and says why as a connector let go there does', () => {
    const before = kept()
    const gesture = dragTo([200, -100], [447, -153])
    sight.meetsFloor = false
    gesture.release(at(447, -153))
    const said = toasts()
    expect({ ...kept(), toasts: [] }).toEqual(before)
    expect(kept().doc).toBe(before.doc)
    useUI.setState({ toasts: [] })
    sayNoSpot(447, -153, 'base')
    expect(said).toHaveLength(1)
    expect(said).toEqual(toasts())
  })

  it('back on the first shape, and on a shape that has this loop, a release says nothing where no floor is met', () => {
    load(ROW, [['a', 'b']])
    useUI.setState({ viewMode: '3d' })
    const before = kept()
    for (const place of [[40, 10], [300, 10]] as const) {
      const gesture = dragTo([200, -100], place)
      sight.meetsFloor = false
      gesture.release(at(place[0], place[1]))
      expect(kept()).toEqual(before)
      sight.meetsFloor = true
    }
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

describe('a loop drawn out of a dot ends on a zone and begins on one', () => {
  /** South of the row the zone Team, with the shape Review and the smaller zone Desk in it; north of Route the zone Guests. */
  const ZONED: NodeSpec[] = [
    ...ROW,
    { id: 'team', kind: 'zone', x: 0, z: 400, label: 'Team', size: { width: 440, depth: 300 } },
    { id: 'in', x: -100, z: 440, label: 'Review', size: { width: 120, depth: 60 } },
    { id: 'desk', kind: 'zone', x: 120, z: 440, label: 'Desk', size: { width: 150, depth: 120 } },
    { id: 'guests', kind: 'zone', x: 300, z: -400, label: 'Guests', size: { width: 300, depth: 200 } },
  ]
  /** A drag out of the north dot of Team, or out of the east dot of Review, with the key held. */
  const from = (nodeId: 'team' | 'in', ...places: (readonly [number, number])[]): Gesture => {
    const gesture = createHomeLoopGesture(nodeId === 'team' ? press(0, 236) : press(-26, 440), { nodeId, side: nodeId === 'team' ? 'n' : 'e' })
    for (const [x, y] of places) gesture.move(at(x, y))
    return gesture
  }

  beforeEach(() => load(ZONED))

  it.each([
    ['empty ground', [0, 300]],
    ['frame', [219, 400]],
    ['title', [-205, 258]],
  ] as const)('over the %s of a zone the zone is the end and wears the ring, and the ghost lies as the loop will', (_part, place) => {
    dragTo([100, 150], place)
    expect(draft()).toMatchObject({ over: { endId: 'team', why: null }, overEmpty: false })
    expect(draft()?.adds).toBeUndefined()
    const asLaid = layoutHomeLoops(doc(), { draft: { home: 'a', end: { nodeId: 'team' } } }).get(HOME_LOOP_DRAFT) as LaidHomeLoop
    expect(draft()?.drawn).toEqual(drawnHomeLoop(asLaid, doc().nodes.a, doc().nodes.team, nextHomeLoopColor(doc(), 'a'), doc().settings.background, 0))
    expect(draft()?.drawn?.heads).toHaveLength(2)
  })

  it('over a shape that stands in the zone the shape is the end, and of two zones that lie in each other the inner one', () => {
    const gesture = dragTo([100, 150], [-100, 440])
    expect(draft()?.over).toEqual({ endId: 'in', why: null })
    gesture.move(at(120, 440))
    expect(draft()?.over).toEqual({ endId: 'desk', why: null })
    gesture.cancel()
  })

  it('a release on the zone makes one loop in one step and picks it, and no shape; one Undo takes it away', () => {
    const before = { steps: steps(), shapes: Object.keys(doc().nodes) }
    dragTo([100, 150], [0, 300]).release(at(0, 300))
    expect(loops()).toEqual(['a>team'])
    expect(steps()).toBe(before.steps + 1)
    expect(useUI.getState().pickedHomeLoopId).toBe(homeLoopsOf(doc())[0].id)
    expect(useUI.getState().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(Object.keys(doc().nodes)).toEqual(before.shapes)
    expect(toasts()).toEqual([])
    useDoc.getState().undo()
    expect(loops()).toEqual([])
  })

  it('from a dot of a zone a loop runs to a shape and to a second zone', () => {
    from('team', [100, 150], [300, 10]).release(at(300, 10))
    from('team', [100, 150], [300, -400]).release(at(300, -400))
    expect(loops()).toEqual(['team>b', 'team>guests'])
    expect(toasts()).toEqual([])
  })

  it('from a dot of a zone a release over empty space adds a zone like the first there, with the loop to it', () => {
    const before = doc()
    from('team', [100, 150], [-500, -300]).release(at(-500, -300))
    const [made] = Object.values(doc().nodes).filter((node) => !(node.id in before.nodes))
    expect(made).toMatchObject({ kind: 'zone', size: before.nodes.team.size, position: { x: -500, z: -300 } })
    expect(loops()).toEqual([`team>${made.id}`])
  })

  it('a zone that is removed takes its loops with it and leaves the shapes that stood in it; one Undo brings the zone and its loops back', () => {
    dragTo([100, 150], [0, 300]).release(at(0, 300))
    from('team', [100, 150], [300, 10]).release(at(300, 10))
    const withLoops = doc()
    useDoc.getState().removeNodes(['team'])
    expect(loops()).toEqual([])
    expect(Object.keys(doc().nodes)).toEqual(Object.keys(withLoops.nodes).filter((id) => id !== 'team'))
    useDoc.getState().undo()
    expect(loops()).toEqual(['a>team', 'team>b'])
    expect(doc().nodes.team).toEqual(withLoops.nodes.team)
  })

  it('back on the zone that it left a release makes nothing; over a shape that stands in that zone no ring, the reason, and a release makes nothing', () => {
    const before = kept()
    const back = from('team', [100, 150], [0, 300])
    expect(draft()).toEqual({ homeId: 'team', over: null, drawn: null, overEmpty: false })
    back.release(at(0, 300))
    const inside = from('team', [100, 150], [-100, 440])
    expect(draft()).toMatchObject({ over: { endId: 'in', why: 'inside' }, overEmpty: false })
    inside.release(at(-100, 440))
    expect(kept()).toEqual(before)
  })

  it('over the ground of the zone that holds the first shape the outline of a new shape stands, and a release adds that shape with the loop to it', () => {
    const before = doc()
    const gesture = from('in', [0, 420], [0, 320])
    expect(draft()).toMatchObject({ over: null, overEmpty: true, adds: { shape: { kind: before.nodes.in.kind, position: { x: 0, z: 320 } } } })
    gesture.release(at(0, 320))
    const [made] = Object.values(doc().nodes).filter((node) => !(node.id in before.nodes))
    expect(made).toMatchObject({ kind: before.nodes.in.kind, position: { x: 0, z: 320 } })
    expect(loops()).toEqual([`in>${made.id}`])
  })

  it('a zone that does not hold the first shape is its end, though it lies in the zone that does', () => {
    from('in', [0, 420], [120, 440])
    expect(draft()?.over).toEqual({ endId: 'desk', why: null })
  })

  it('in the 3D view a zone is the end as well, and the release makes the loop, picked', () => {
    useUI.setState({ viewMode: '3d' })
    const gesture = dragTo([100, 150], [0, 300])
    expect(draft()?.over).toEqual({ endId: 'team', why: null })
    expect(draft()?.drawn?.arch).toBeDefined()
    gesture.release(at(0, 300))
    expect(loops()).toEqual(['a>team'])
    expect(useUI.getState().pickedHomeLoopId).toBe(homeLoopsOf(doc())[0].id)
  })
})

describe('a loop drawn from anywhere on a shape, which has no side: the Connect tool with the key held', () => {
  /** A drag that begins in the middle of Client, moved to each of these places in turn. */
  function dragFromTheShape(...places: (readonly [number, number])[]): Gesture {
    const gesture = createHomeLoopGesture(press(10, 5), { nodeId: 'a', side: null })
    for (const [x, y] of places) gesture.move(at(x, y))
    return gesture
  }

  it('over a shape that can be the end it is the drag from a dot: the same ring and ghost, and one loop in one step at the release', () => {
    const fromADot = dragTo([200, 0], [300, 10])
    const ghost = draft()?.drawn
    fromADot.cancel()
    const before = steps()
    const gesture = dragFromTheShape([200, 0], [300, 10])
    expect(draft()?.over).toEqual({ endId: 'b', why: null })
    expect(ghost).not.toBeNull()
    expect(draft()?.drawn).toEqual(ghost)
    expect(gesture.release(at(300, 10))).toBe('done')
    expect(loops()).toEqual(['a>b'])
    expect(steps()).toBe(before + 1)
    expect(useUI.getState().pickedHomeLoopId).toBe(homeLoopsOf(doc())[0].id)
  })

  it('over empty space the ghost runs to the pointer and no shape to be is shown', () => {
    vi.mocked(copyADropAdds).mockClear()
    dragFromTheShape([200, -150], [300, -300])
    expect(draft()).toMatchObject({ homeId: 'a', over: null, overEmpty: false })
    expect(draft()?.adds).toBeUndefined()
    const furthest = draft()?.drawn?.segments.reduce((far, point) => (Math.hypot(point.x, point.z) > Math.hypot(far.x, far.z) ? point : far))
    expect(furthest?.x).toBeCloseTo(300, 0)
    expect(furthest?.z).toBeCloseTo(-300, 0)
    expect(copyADropAdds).not.toHaveBeenCalled()
  })

  it('a release over empty space makes nothing, lays no step and says nothing, where no floor is met either', () => {
    for (const meetsFloor of [true, false]) {
      sight.meetsFloor = meetsFloor
      const before = kept()
      dragFromTheShape([200, -150], [300, -300]).release(at(300, -300))
      expect(kept()).toEqual(before)
      expect(kept().doc).toBe(before.doc)
      expect(draft()).toBeNull()
    }
    sight.meetsFloor = true
  })

  it('a press that does not travel makes nothing: no shape is added beside', () => {
    const before = kept()
    const gesture = dragFromTheShape([11, 6])
    expect(gesture.dragging).toBe(false)
    gesture.release(at(11, 6))
    expect(kept()).toEqual(before)
    expect(kept().doc).toBe(before.doc)
  })

  it('a release back on its own shape makes nothing and no step', () => {
    const before = kept()
    const gesture = dragFromTheShape([200, 100], [20, 10])
    expect(draft()).toEqual({ homeId: 'a', over: null, drawn: null, overEmpty: false })
    gesture.release(at(20, 10))
    expect(kept()).toEqual(before)
    expect(kept().doc).toBe(before.doc)
  })

  it('Escape over a shape ends the ghost and makes nothing', () => {
    const before = kept()
    dragFromTheShape([200, 0], [300, 10]).cancel()
    expect(draft()).toBeNull()
    expect(kept()).toEqual(before)
  })
})

describe('a loop drawn where the flat view draws the layers apart', () => {
  it('starts at the shape as it is drawn, ends at the shape that is drawn under the pointer, and is laid; no shape steps aside', () => {
    load([...ROW, { id: 'over', layerId: 'upper', x: 0, z: 0, label: 'Desk' }])
    useDoc.getState().updateSettings({ layersApart: true })
    const { a, b } = apartOnStage(doc()).nodes
    const places = Object.values(doc().nodes).map((shape) => shape.position)
    expect(a.position.z).toBeGreaterThan(0)
    const gesture = createHomeLoopGesture(press(DOT[0], a.position.z), { nodeId: 'a', side: 'e' })
    gesture.move(at(200, a.position.z))
    expect(draft()?.drawn?.segments.every((point) => point.z > a.position.z - 100)).toBe(true)
    gesture.move(at(b.position.x, b.position.z))
    vi.runAllTimers()
    expect(draft()?.over).toEqual({ endId: 'b', why: null })
    gesture.release(at(b.position.x, b.position.z))
    expect(loops()).toEqual(['a>b'])
    expect(Object.values(doc().nodes).map((shape) => shape.position)).toEqual(places)
    expect(toasts()).toEqual([])
  })
})
