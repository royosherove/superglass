import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerShapeTheme } from '../../../art'
import * as routing from '../../../geometry/routing'
import { getRoutes, MOVED_ROUTE_NEARNESS } from '../../../geometry/routing'
import { placesByPhase, movedFromPhaseOnBreaks } from '../../../model/testing/placesByPhase'
import { IN_THE_YARD, YARD, YARD_AT, YARD_TODAY, yardCarriedBreaks, yardFixture } from '../../../model/testing/zoneYard'
import { phasesFixtureScaleSays, SCALE_SAYS } from '../../../model/testing/phaseEdits'
import { movedShapeSays } from '../../handles/bendRemoval'
import { withShapesOnStage } from '../../../store/shapeOnStage'
import { READ_AS_WRITTEN, readAgain } from '../../../testing/readAgain'
import { built } from '../../../geometry/testing/builtRoutes'
import { createDocument, createEdge, createLayer, createNode } from '../../../model/defaults'
import type { NewNodeInput } from '../../../model/defaults'
import { zoneOfNode } from '../../../model/factory'
import { group } from '../../../model/group'
import { homeLoopsOf } from '../../../model/homeLoop'
import { bandsOf, sankeysOf, withSankey } from '../../../model/sankey'
import { sankeyRecord } from '../../../model/testing/sankeys'
import type { ArchDocument, ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { bridge } from '../../bridge'
import { resetDive, stepDive } from '../../layerDive'
import { nameRoom } from '../../nodes/labelLayout'
import { keepArmed } from '../armed'
import { attachmentPoint } from '../../handles/attach'
import { connectToItself, previewNode } from '../create'
import { DOT_SIDES } from '../dots'
import type { DotSide } from '../dots'
import type { Mods, PointerSample, PressInfo } from '../pointer'
import { landPicked, landSameAgain, waitingPull } from '../pullWaits'
import { flatCamera, STAGE } from '../view/testing'
import { useVisuals } from '../visuals'
import { dotWasPulled } from '../view/dotsLearned'
import { createConnectGesture } from './connect'
import { createMarqueeGesture } from './marquee'
import { createMoveGesture } from './move'
import { thereIn } from '../../../model/phases'
import { FIXTURE_MOVED, FIXTURE_PHASES, phasesFixture, phasesFixtureMoved } from '../../../model/phasesFixture'
import { createPlaceGesture } from './place'

/**
 * The gestures against a stand-in camera that looks straight down with one pixel per world unit:
 * a pointer at client (x, y) is over the layer-plane point (x, z = y). Everything else is the real thing:
 * the stores, the router, the snapping and picking maths.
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
// What this browser keeps of a person's pulls is dotsLearned.ts's own to test: here a pull is heard of.
vi.mock('../view/dotsLearned', () => ({ dotWasPulled: vi.fn() }))

vi.mock('../../../geometry/path', async (importOriginal) => (await import('../../../geometry/testing/builtRoutes')).pathThatCounts(importOriginal))

const NONE: Mods = { shift: false, alt: false, mod: false }

function at(x: number, y: number, mods: Partial<Mods> = {}): PointerSample {
  return { clientX: x, clientY: y, mods: { ...NONE, ...mods } }
}

function press(x: number, y: number, mods: Partial<Mods> = {}, pointerType = 'mouse'): PressInfo {
  return { ...at(x, y, mods), pointerId: 1, pointerType }
}

type NodeSpec = Omit<NewNodeInput, 'layerId'> & { layerId?: string; locked?: boolean }

/** Loads a document with a base layer and an upper layer, and resets the editor state. */
function load(nodes: NodeSpec[], edges: Array<[string, string, string]> = []): void {
  const doc: ArchDocument = createDocument('Test')
  // Whatever shape themes are built in, these documents start in the basic shapes.
  doc.settings.shapeTheme = 'classic'
  doc.layers[0].id = 'base'
  doc.groundLayerId = 'base'
  doc.layers.push(createLayer('Upper', 1, 'upper'))
  for (const input of nodes) {
    const node = createNode({ ...input, layerId: input.layerId ?? 'base' })
    if (input.locked) node.locked = true
    doc.nodes[node.id] = node
  }
  for (const [id, source, target] of edges) doc.edges[id] = createEdge({ id, source, target })
  useDoc.getState().setDocument(doc)
  useUI.setState({
    tool: 'select',
    placing: null,
    selection: { nodeIds: [], edgeIds: [] },
    activeLayerId: 'base',
    focusLayerIds: [],
    ghostLayerIds: [],
    shownNodeIds: null,
    diagramTransition: null,
    editing: null,
    gesture: null,
    toasts: [],
    dialog: null,
  })
  useVisuals.setState({ marquee: null, guides: [], ghost: null, connection: null, dotHostId: null, hotDot: null, carriedTo: null })
}

const doc = () => useDoc.getState().doc
const pos = (id: ID) => doc().nodes[id].position
const selected = () => useUI.getState().selection.nodeIds
const select = (nodeIds: ID[], edgeIds: ID[] = []) => useUI.getState().select({ nodeIds, edgeIds })
const history = () => useDoc.getState().past.length

/** Three boxes in a row, far enough apart that nothing lines up by accident. */
const ROW: NodeSpec[] = [
  { id: 'a', x: 0, z: 0 },
  { id: 'b', x: 300, z: 0 },
  { id: 'c', x: 610, z: 407 },
]

beforeEach(() => load(ROW, [['ab', 'a', 'b']]))

/* ------------------------------------------------------------------ move */

describe('pressing a shape', () => {
  it('selects an unselected shape at once and makes its layer the active one', () => {
    load([...ROW, { id: 'up', x: 0, z: 300, layerId: 'upper' }])
    createMoveGesture(press(0, 300), 'up', null)
    expect(selected()).toEqual(['up'])
    expect(useUI.getState().activeLayerId).toBe('upper')
  })

  it('adds with Shift', () => {
    select(['a'])
    createMoveGesture(press(300, 0, { shift: true }), 'b', null).release(at(300, 0, { shift: true }))
    expect(selected()).toEqual(['a', 'b'])
  })

  it('keeps a multi-selection while the button is down and collapses to the shape on a plain click', () => {
    select(['a', 'b'], ['ab'])
    const g = createMoveGesture(press(0, 0), 'a', null)
    expect(selected()).toEqual(['a', 'b'])
    g.release(at(1, 1))
    expect(useUI.getState().selection).toEqual({ nodeIds: ['a'], edgeIds: [] })
  })

  it('removes a selected shape on Shift-click, but only on release', () => {
    select(['a', 'b'])
    const g = createMoveGesture(press(0, 0, { shift: true }), 'a', null)
    expect(selected()).toEqual(['a', 'b'])
    g.release(at(0, 0, { shift: true }))
    expect(selected()).toEqual(['b'])
  })

  it('leaves a lone selected shape alone on a click', () => {
    select(['a'])
    createMoveGesture(press(0, 0), 'a', null).release(at(0, 0))
    expect(selected()).toEqual(['a'])
    expect(history()).toBe(0)
  })
})

/** The routes built while a drag is held after another hand removed a shape, added a connector and resized a moved shape: those two connectors of the resized shape, the new one, and two beside the shape that went. */
const BUILT_BESIDE_ANOTHER_HAND = 5

describe('dragging shapes', () => {
  it('does nothing until the pointer has travelled past the click threshold', () => {
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(2, 1))
    expect(g.dragging).toBe(false)
    expect(pos('a')).toEqual({ x: 0, z: 0 })
    expect(useUI.getState().gesture).toBeNull()
  })

  it('moves the whole selection live, snapped to the grid, as one undo step', () => {
    select(['a', 'b'])
    const g = createMoveGesture(press(10, 5), 'a', null)
    g.move(at(40, 30))
    expect(useUI.getState().gesture).toBe('move')
    g.move(at(57, 71))
    expect(pos('a')).toEqual({ x: 40, z: 60 })
    expect(pos('b')).toEqual({ x: 340, z: 60 })
    expect(pos('c')).toEqual({ x: 610, z: 407 })
    expect(history()).toBe(0)
    expect(g.release(at(57, 71))).toBe('done')
    expect(history()).toBe(1)
    useDoc.getState().undo()
    expect(pos('a')).toEqual({ x: 0, z: 0 })
    expect(pos('b')).toEqual({ x: 300, z: 0 })
  })

  it('a shape dragged two steps of the grid away and brought back before it is let go adds no undo step: the steps to redo wait and the shape is selected', () => {
    useDoc.getState().updateNode('c', { label: 'Later' })
    useDoc.getState().undo()
    const before = doc()
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(2 * doc().settings.gridSize, 0))
    expect(pos('a')).toEqual({ x: 2 * before.settings.gridSize, z: 0 })
    g.move(at(0, 0))
    expect(g.release(at(0, 0))).toBe('done')
    expect(doc()).toBe(before)
    expect([history(), useDoc.getState().future.length]).toEqual([0, 1])
    expect(selected()).toEqual(['a'])
  })

  it('a shape dragged two steps of the grid away and let go one step from where it stood adds one undo step', () => {
    const before = doc()
    const step = before.settings.gridSize
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(2 * step, 0))
    g.move(at(step, 0))
    expect(g.release(at(step, 0))).toBe('done')
    expect(pos('a')).toEqual({ x: step, z: 0 })
    expect(history()).toBe(1)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('a drag of many shapes writes after each step the places and the bends that a plain sum gives, and one Undo takes all of it back', () => {
    const third = (value: number) => Math.round(value * 1000) / 1000
    // Two hundred boxes in a grid, places with decimals; a zone with two shapes in it; five locked boxes; two boxes that rest.
    const boxes: NodeSpec[] = Array.from({ length: 200 }, (_, i) => ({ id: `n${i}`, x: (i % 20) * 300 + (i % 7) * 0.125, z: Math.floor(i / 20) * 250 + (i % 5) * 0.25 }))
    const inZone: NodeSpec[] = [
      { id: 'zone', kind: 'zone', x: 7000, z: 13, size: { width: 600, depth: 400 } },
      { id: 'p', x: 6850, z: 13, size: { width: 80, depth: 40 } },
      { id: 'q', x: 7150, z: 13, size: { width: 80, depth: 40 } },
    ]
    const locked: NodeSpec[] = Array.from({ length: 5 }, (_, i) => ({ id: `locked${i}`, x: i * 300 + 37, z: -613, locked: true }))
    const resting: NodeSpec[] = [
      { id: 'rest0', x: 41, z: 2813 },
      { id: 'rest1', x: 341, z: 2813 },
    ]
    const between: Array<[string, string, string]> = Array.from({ length: 60 }, (_, i) => [`e${i}`, `n${i}`, `n${i + 1}`])
    load([...boxes, ...inZone, ...locked, ...resting], [...between, ['pq', 'p', 'q'], ['toRest', 'n185', 'rest0'], ['toLocked', 'n3', 'locked0']])
    useDoc.getState().apply((d) => {
      for (const [id] of between) {
        const { x, z } = d.nodes[d.edges[id].source.nodeId].position
        d.edges[id].waypoints = [{ x: x + 150.125, z: z - 60.5 }, { x: x + 150.125, z: z + 60.25 }]
      }
      d.edges.pq.waypoints = [{ x: 7000, z: -87 }]
      d.edges.toRest.waypoints = [{ x: 1700, z: 2600 }]
      d.edges.toLocked.waypoints = [{ x: 950, z: -300 }]
    })
    const start = doc()
    const ids = (from: number, name: string) => Array.from({ length: from }, (_, i) => `${name}${i}`)
    const moving = [...ids(200, 'n'), 'zone', 'p', 'q']
    const travelling = [...between.map(([id]) => id), 'pq']
    select([...ids(200, 'n'), 'zone', ...ids(5, 'locked')])
    const before = history()

    const g = createMoveGesture(press(0, 0), 'n0', null)
    g.move(at(20, 20))
    for (const step of [{ x: 60, z: 40 }, { x: 100, z: -20 }, { x: -40, z: 200 }, { x: 260, z: -80 }, { x: 0, z: 0 }, { x: 20, z: 140 }]) {
      g.move(at(step.x, step.z))
      for (const id of moving) {
        expect(pos(id), id).toEqual({ x: third(start.nodes[id].position.x + step.x), z: third(start.nodes[id].position.z + step.z) })
      }
      for (const id of [...ids(5, 'locked'), ...ids(2, 'rest')]) expect(doc().nodes[id], id).toBe(start.nodes[id])
      for (const id of travelling) {
        expect(doc().edges[id].waypoints, id).toEqual(start.edges[id].waypoints!.map((w) => ({ x: third(w.x + step.x), z: third(w.z + step.z) })))
      }
      for (const id of ['toRest', 'toLocked']) expect(doc().edges[id].waypoints, id).toEqual(start.edges[id].waypoints)
      expect(history()).toBe(before)
    }
    expect(g.release(at(20, 140))).toBe('done')
    expect(history()).toBe(before + 1)
    useDoc.getState().undo()
    expect(doc().nodes).toEqual(start.nodes)
    expect(doc().edges).toEqual(start.edges)
  })

  it('a drag of many shapes goes on after another hand removes a shape, adds a connector and resizes a moved shape', () => {
    const boxes: NodeSpec[] = Array.from({ length: 60 }, (_, i) => ({ id: `n${i}`, x: (i % 10) * 300, z: Math.floor(i / 10) * 250 }))
    load(
      boxes,
      Array.from({ length: 40 }, (_, i) => [`e${i}`, `n${i}`, `n${i + 1}`]),
    )
    useDoc.getState().apply((d) => {
      for (let i = 0; i < 40; i += 2) {
        const { x, z } = d.nodes[`n${i}`].position
        d.edges[`e${i}`].waypoints = [{ x: x + 150, z: z - 60 }, { x: x + 150, z: z + 60 }]
      }
    })
    const start = doc()
    select(boxes.map((_, i) => `n${i}`))
    const g = createMoveGesture(press(0, 0), 'n0', null)
    g.move(at(20, 20))
    g.move(at(60, 40))
    getRoutes(doc())
    // In the middle of the drag: an agent, or the same drawing in a second window.
    useDoc.getState().apply((d) => {
      delete d.nodes.n7
      delete d.edges.e6
      delete d.edges.e7
      d.edges.added = createEdge({ id: 'added', source: 'n12', target: 'n33' })
      d.nodes.n20.size.width += 60
    })
    g.move(at(100, 60))

    const now = doc()
    expect(now.nodes.n7).toBeUndefined()
    expect(pos('n20')).toEqual({ x: start.nodes.n20.position.x + 100, z: start.nodes.n20.position.z + 60 })
    expect(now.nodes.n20.size.width).toBe(start.nodes.n20.size.width + 60)
    expect(now.edges.e8.waypoints).toEqual(start.edges.e8.waypoints!.map((w) => ({ x: w.x + 100, z: w.z + 60 })))
    built.routes = 0
    const kept = getRoutes(now)
    const fresh = getRoutes(JSON.parse(JSON.stringify(now)) as ArchDocument)
    expect([...kept.keys()].sort()).toEqual(Object.keys(now.edges).sort())
    expect(kept.has('added')).toBe(true)
    // While the drag is held: the connectors of the resized shape and the new one are worked out, the others moved with their shapes.
    for (const id of ['added', 'e19', 'e20']) expect(JSON.stringify(kept.get(id)), id).toBe(JSON.stringify(fresh.get(id)))
    for (const [id, route] of kept) {
      const numbers = (of: typeof route) => [...of.points, ...of.samples, of.labelAt].flatMap((p) => [p.x, p.y, p.z])
      const other = numbers(fresh.get(id)!)
      expect(numbers(route).length, id).toBe(other.length)
      expect(numbers(route).every((value, i) => Math.abs(value - other[i]) <= MOVED_ROUTE_NEARNESS), id).toBe(true)
    }
    expect(built.routes - fresh.size).toBe(BUILT_BESIDE_ANOTHER_HAND)
    expect(g.release(at(100, 60))).toBe('done')
    expect(doc()).toBe(now)
    expect(doc().nodes.n7).toBeUndefined()
    const after = getRoutes(doc())
    for (const [id, route] of after) expect(JSON.stringify(route), id).toBe(JSON.stringify(fresh.get(id)))
  })

  it.each(['the release', 'a drag cut short', 'another hand that ends it'])('after %s the routes are those of the drawing routed afresh, in the document of the last step, one step on', (ending) => {
    const boxes: NodeSpec[] = Array.from({ length: 60 }, (_, i) => ({ id: `n${i}`, x: (i % 10) * 300, z: Math.floor(i / 10) * 250 }))
    load(
      boxes,
      Array.from({ length: 40 }, (_, i) => [`e${i}`, `n${i}`, `n${i + 1}`]),
    )
    select(boxes.map((_, i) => `n${i}`))
    const before = history()
    const g = createMoveGesture(press(0, 0), 'n0', null)
    g.move(at(20, 20))
    g.move(at(60, 40.5))
    getRoutes(doc())
    g.move(at(100, 60.25))
    const last = doc()
    const held = getRoutes(last)

    if (ending === 'the release') g.release(at(100, 60.25))
    else if (ending === 'a drag cut short') g.interrupt()
    else {
      useDoc.getState().commit()
      g.move(at(140, 90))
    }

    expect(doc()).toBe(last)
    expect(history()).toBe(before + 1)
    const now = getRoutes(doc())
    expect(now).not.toBe(held)
    const fresh = getRoutes(JSON.parse(JSON.stringify(last)) as ArchDocument)
    expect(now.size).toBe(40)
    for (const [id, route] of now) expect(JSON.stringify(route), id).toBe(JSON.stringify(fresh.get(id)))
  })

  it('after Escape the routes are those of before the drag', () => {
    const boxes: NodeSpec[] = Array.from({ length: 60 }, (_, i) => ({ id: `n${i}`, x: (i % 10) * 300, z: Math.floor(i / 10) * 250 }))
    load(
      boxes,
      Array.from({ length: 40 }, (_, i) => [`e${i}`, `n${i}`, `n${i + 1}`]),
    )
    const start = doc()
    const before = getRoutes(start)
    const text = JSON.stringify([...before])
    select(boxes.map((_, i) => `n${i}`))
    const g = createMoveGesture(press(0, 0), 'n0', null)
    g.move(at(20, 20))
    g.move(at(60, 40))
    getRoutes(doc())
    g.cancel()
    expect(doc()).toBe(start)
    expect(getRoutes(doc())).toBe(before)
    expect(JSON.stringify([...getRoutes(doc())])).toBe(text)
  })

  it('a finger needs to travel further than a mouse before it drags', () => {
    const g = createMoveGesture(press(0, 0, {}, 'touch'), 'a', null)
    g.move(at(5, 0))
    expect(g.dragging).toBe(false)
    g.move(at(30, 0))
    expect(g.dragging).toBe(true)
  })

  it('called off while still only a press, it gives the selection back as it was', () => {
    select(['b'], ['ab'])
    const g = createMoveGesture(press(0, 0, {}, 'touch'), 'a', null)
    expect(selected()).toEqual(['a'])
    g.cancel()
    expect(useUI.getState().selection).toEqual({ nodeIds: ['b'], edgeIds: ['ab'] })
  })

  it('a finger leaves the camera listening until it drags: it may be the first finger of a pinch', () => {
    const finger = createMoveGesture(press(0, 0, {}, 'touch'), 'a', null)
    expect(finger.ownsCamera).toBe(false)
    finger.move(at(4, 0))
    expect(finger.ownsCamera).toBe(false)
    finger.move(at(40, 0))
    expect(finger.ownsCamera).toBe(true)
    finger.cancel()
    // A mouse has no second finger to wait for.
    expect(createMoveGesture(press(0, 0), 'a', null).ownsCamera).toBe(true)
  })

  it('Shift keeps to one axis; pressing it mid-drag applies at once', () => {
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(100, 37))
    expect(pos('a')).toEqual({ x: 100, z: 40 })
    g.modifiers?.(at(0, 0, { shift: true }))
    expect(pos('a')).toEqual({ x: 100, z: 0 })
    g.release(at(100, 37, { shift: true }))
    expect(pos('a')).toEqual({ x: 100, z: 0 })
  })

  it('Mod moves freely: no grid, no alignment, whole units', () => {
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(33.4, 298.2, { mod: true }))
    expect(pos('a')).toEqual({ x: 33, z: 298 })
    expect(useVisuals.getState().guides).toHaveLength(0)
    g.release(at(33.4, 298.2, { mod: true }))
  })

  it('lines up with another shape and shows the guide while it does', () => {
    // 'c' is off the grid at x = 610. Dragging 'a' to about x = 607 pulls it onto c's centre line.
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(607, 100))
    expect(pos('a').x).toBe(610)
    const guides = useVisuals.getState().guides
    expect(guides.some((guide) => guide.axis === 'x' && guide.at === 610)).toBe(true)
    g.release(at(607, 100))
    expect(useVisuals.getState().guides).toHaveLength(0)
  })

  it('leaves locked shapes and shapes on locked layers where they are', () => {
    load([...ROW, { id: 'pinned', x: 0, z: 300, locked: true }, { id: 'up', x: 300, z: 300, layerId: 'upper' }])
    useDoc.getState().updateLayer('upper', { locked: true })
    select(['a', 'pinned', 'up'])
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(40, 40))
    g.release(at(40, 40))
    expect(pos('a')).toEqual({ x: 40, z: 40 })
    expect(pos('pinned')).toEqual({ x: 0, z: 300 })
    expect(pos('up')).toEqual({ x: 300, z: 300 })
  })

  it('moves shapes on other layers by the same amount on their own planes', () => {
    load([...ROW, { id: 'up', x: 300, z: 300, layerId: 'upper' }])
    select(['a', 'up'])
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(60, -40))
    g.release(at(60, -40))
    expect(pos('up')).toEqual({ x: 360, z: 260 })
    expect(doc().nodes.up.layerId).toBe('upper')
  })

  it('cancel puts everything back and adds no undo step; the rest of the drag is ignored', () => {
    select(['a', 'b'])
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(80, 80))
    g.cancel()
    expect(pos('a')).toEqual({ x: 0, z: 0 })
    expect(pos('b')).toEqual({ x: 300, z: 0 })
    g.move(at(160, 160))
    g.release(at(160, 160))
    expect(pos('a')).toEqual({ x: 0, z: 0 })
    expect(history()).toBe(0)
    expect(selected()).toEqual(['a', 'b'])
  })

  it('an interrupted drag keeps what was on screen, as one undo step', () => {
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(80, 80))
    g.interrupt()
    expect(pos('a')).toEqual({ x: 80, z: 80 })
    expect(history()).toBe(1)
  })

  it('stops when the document is taken from under it', () => {
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(80, 80))
    // Another document comes onto the stage mid-drag (opened from a file, pushed by the server).
    const other = createDocument('Other')
    other.layers[0].id = 'base'
    other.groundLayerId = 'base'
    other.nodes.a = createNode({ id: 'a', layerId: 'base', x: 0, z: 0 })
    useDoc.getState().setDocument(other)
    g.move(at(200, 200))
    g.release(at(200, 200))
    expect(pos('a')).toEqual({ x: 0, z: 0 })
    expect(history()).toBe(0)
  })

  it('let go where it stands after another document came onto the stage, it throws nothing, moves nothing and makes no undo step', () => {
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(80, 80))
    const other = createDocument('Other')
    other.layers[0].id = 'base'
    other.groundLayerId = 'base'
    other.nodes.a = createNode({ id: 'a', layerId: 'base', x: 0, z: 0 })
    useDoc.getState().setDocument(other)
    expect(g.release(at(80, 80))).toBe('done')
    expect(pos('a')).toEqual({ x: 0, z: 0 })
    expect(history()).toBe(0)
  })

  it('an undo asked for mid-drag waits its turn: the drag carries on as one step', () => {
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(80, 80))
    useDoc.getState().undo()
    g.move(at(200, 200))
    g.release(at(200, 200))
    expect(pos('a')).toEqual({ x: 200, z: 200 })
    expect(history()).toBe(1)
  })

  // Reached only where the person's table gives that drag the box: elsewhere the controller hands the drag to the
  // view and this gesture is never made (`nodePointerDown`: a locked shape is ground to a drag).
  it('dragging from a locked shape, where the drag is the box’s, draws a marquee instead of moving anything', () => {
    load([...ROW, { id: 'pinned', kind: 'zone', x: 150, z: 0, size: { width: 700, depth: 300 }, locked: true }])
    const g = createMoveGesture(press(-100, -120), 'pinned', null)
    expect(selected()).toEqual(['pinned'])
    g.move(at(350, 60))
    expect(useUI.getState().gesture).toBe('marquee')
    expect(useVisuals.getState().marquee).toEqual({ left: -100, top: -120, width: 450, height: 180 })
    g.release(at(350, 60))
    expect(selected().sort()).toEqual(['a', 'b'])
    expect(pos('pinned')).toEqual({ x: 150, z: 0 })
  })
})

describe('what "show only" has taken off the stage', () => {
  it('is not moved with the selection, and is not something to line up with', () => {
    select(['a', 'b'])
    useUI.getState().showOnly(['a'])
    const g = createMoveGesture(press(0, 0), 'a', null)
    // Close to the centre line of 'c' (x = 610), which is not shown: no pull, no guide.
    g.move(at(607, 100))
    expect(pos('a')).toEqual({ x: 600, z: 100 })
    expect(pos('b')).toEqual({ x: 300, z: 0 })
    expect(useVisuals.getState().guides).toHaveLength(0)
    g.release(at(607, 100))
  })

  it('does not ride along in a zone', () => {
    load([
      { id: 'zone', kind: 'zone', x: 0, z: 0, size: { width: 400, depth: 300 } },
      { id: 'seen', x: 60, z: 40, size: { width: 80, depth: 40 } },
      { id: 'unseen', x: -60, z: -40, size: { width: 80, depth: 40 } },
    ])
    useUI.getState().showOnly(['zone', 'seen'])
    const g = createMoveGesture(press(-180, -130), 'zone', null)
    g.move(at(-80, -70))
    g.release(at(-80, -70))
    expect(pos('seen')).toEqual({ x: 160, z: 100 })
    expect(pos('unseen')).toEqual({ x: -60, z: -40 })
  })

  it('is out of the marquee\'s reach, connectors included', () => {
    useUI.getState().showOnly(['a', 'c'])
    const g = createMarqueeGesture(press(-200, -200))
    g.move(at(800, 600))
    g.release(at(800, 600))
    expect(selected().sort()).toEqual(['a', 'c'])
    expect(useUI.getState().selection.edgeIds).toEqual([])
  })
})

describe('connectors between shapes that move together', () => {
  const BENT = [{ x: 150, z: -120 }]
  const bend = (id: ID) => doc().edges[id].waypoints

  beforeEach(() => {
    load(ROW, [
      ['ab', 'a', 'b'],
      ['bc', 'b', 'c'],
    ])
    useDoc.getState().apply((d) => {
      d.edges.ab.waypoints = BENT.map((p) => ({ ...p }))
      d.edges.bc.waypoints = [{ x: 450, z: 200 }]
    })
  })

  it('keep their hand-placed bends: the bends travel with the pair, as one undo step', () => {
    select(['a', 'b'])
    const before = history()
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(100, 60))
    expect(bend('ab')).toEqual([{ x: 250, z: -60 }])
    g.move(at(-40, 200))
    expect(bend('ab')).toEqual([{ x: 110, z: 80 }])
    // 'c' stays put, so the bend between 'b' and 'c' stays where it was put.
    expect(bend('bc')).toEqual([{ x: 450, z: 200 }])
    g.release(at(-40, 200))
    expect(history()).toBe(before + 1)
    useDoc.getState().undo()
    expect(bend('ab')).toEqual(BENT)
    expect(pos('a')).toEqual({ x: 0, z: 0 })
  })

  it('leave a bend alone when only one of its two shapes moves', () => {
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(100, 60))
    g.release(at(100, 60))
    expect(pos('a')).toEqual({ x: 100, z: 60 })
    expect(bend('ab')).toEqual(BENT)
  })

  it('put the bends back when the drag is cancelled', () => {
    select(['a', 'b'])
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(100, 60))
    g.cancel()
    expect(bend('ab')).toEqual(BENT)
  })

  it('a copy made with Alt takes its own bends along and leaves the original\'s alone', () => {
    select(['a', 'b'], ['ab'])
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(0, 200, { alt: true }))
    g.release(at(0, 200, { alt: true }))
    const [copy] = useUI.getState().selection.edgeIds
    expect(copy).not.toBe('ab')
    expect(bend(copy)).toEqual([{ x: 150, z: 80 }])
    expect(bend('ab')).toEqual(BENT)
  })

  it('a zone carries the bends of the connectors inside it', () => {
    load(
      [
        { id: 'zone', kind: 'zone', x: 0, z: 0, size: { width: 600, depth: 400 } },
        { id: 'p', x: -150, z: 0, size: { width: 80, depth: 40 } },
        { id: 'q', x: 150, z: 0, size: { width: 80, depth: 40 } },
      ],
      [['pq', 'p', 'q']],
    )
    useDoc.getState().apply((d) => {
      d.edges.pq.waypoints = [{ x: 0, z: -100 }]
    })
    const g = createMoveGesture(press(-290, -190), 'zone', null)
    g.move(at(-190, -130))
    g.release(at(-190, -130))
    expect(pos('p')).toEqual({ x: -50, z: 60 })
    expect(bend('pq')).toEqual([{ x: 100, z: -40 }])
  })
})

describe('Alt-drag', () => {
  it('brings the loop between two dragged shapes into their copies', () => {
    useDoc.getState().addHomeLoop({ home: 'a', end: 'b' })
    select(['a', 'b'], ['ab'])
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(0, 200, { alt: true }))
    const copies = selected()
    g.release(at(0, 200, { alt: true }))
    expect(homeLoopsOf(doc()).map(({ home, end }) => [home, end])).toEqual([['a', 'b'], copies])
  })

  it('duplicates the selection with the connectors between the copies, and drags the copies', () => {
    select(['a', 'b'], ['ab'])
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(0, 200, { alt: true }))
    const copies = selected()
    expect(copies).toHaveLength(2)
    expect(copies).not.toContain('a')
    expect(Object.keys(doc().nodes)).toHaveLength(5)
    expect(Object.keys(doc().edges)).toHaveLength(2)
    // The copy of the connector joins the two copies and is selected like the original was.
    const [edgeCopy] = useUI.getState().selection.edgeIds
    expect(edgeCopy).not.toBe('ab')
    expect(copies).toContain(doc().edges[edgeCopy].source.nodeId)
    expect(copies).toContain(doc().edges[edgeCopy].target.nodeId)
    expect(pos('a')).toEqual({ x: 0, z: 0 })
    expect(pos(copies[0])).toEqual({ x: 0, z: 200 })
    expect(pos(copies[1])).toEqual({ x: 300, z: 200 })
    g.release(at(0, 200, { alt: true }))
    expect(history()).toBe(1)
    useDoc.getState().undo()
    expect(Object.keys(doc().nodes)).toHaveLength(3)
  })

  it('copies two bars with the band between them as a Sankey of their own: the band of the first stays its only band', () => {
    const drawing = structuredClone(doc())
    drawing.edges.ab = { ...drawing.edges.ab, sankey: 'sk1', value: 5 }
    useDoc.getState().setDocument(withSankey(drawing, sankeyRecord()))
    select(['a', 'b'], ['ab'])
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(0, 200, { alt: true }))
    g.release(at(0, 200, { alt: true }))
    expect(sankeysOf(doc()).map((sankey) => sankey.id)).toEqual(['sk1', 'sk2'])
    expect(bandsOf(doc(), 'sk1').map((band) => band.id)).toEqual(['ab'])
    expect(bandsOf(doc(), 'sk2').map((band) => [band.source.nodeId, band.target.nodeId])).toEqual([selected()])
    useDoc.getState().undo()
    expect(sankeysOf(doc()).map((sankey) => sankey.id)).toEqual(['sk1'])
  })

  it('leaves the copied Sankey where the drag let it go: its frame and its bars stand as far from the first as the drag went', () => {
    const drawing = structuredClone(doc())
    drawing.edges.ab = { ...drawing.edges.ab, sankey: 'sk1', value: 5 }
    useDoc.getState().setDocument(withSankey(drawing, sankeyRecord()))
    const first = { a: { ...pos('a') }, b: { ...pos('b') } }
    select(['a', 'b'], ['ab'])
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(0, 200, { alt: true }))
    g.release(at(0, 200, { alt: true }))
    const [from, to] = selected()
    const went = { x: pos(from).x - first.a.x, z: pos(from).z - first.a.z }
    expect(Math.hypot(went.x, went.z)).toBeGreaterThan(100)
    expect({ x: pos(to).x - first.b.x, z: pos(to).z - first.b.z }).toEqual(went)
    const [sk1, sk2] = sankeysOf(doc())
    expect({ x: sk2.at.x - sk1.at.x, z: sk2.at.z - sk1.at.z }).toEqual(went)
    expect({ a: pos('a'), b: pos('b') }).toEqual(first)
    useDoc.getState().undo()
    expect(sankeysOf(doc()).map((sankey) => sankey.id)).toEqual(['sk1'])
    expect(Object.keys(doc().nodes)).toHaveLength(Object.keys(drawing.nodes).length)
  })

  it('cancel removes the copies and gives the selection back', () => {
    select(['a', 'b'], ['ab'])
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(0, 200, { alt: true }))
    g.cancel()
    expect(Object.keys(doc().nodes)).toHaveLength(3)
    expect(useUI.getState().selection).toEqual({ nodeIds: ['a', 'b'], edgeIds: ['ab'] })
    expect(history()).toBe(0)
  })

  it('Alt pressed once the drag is under way starts it over as a copy', () => {
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(0, 200))
    expect(pos('a')).toEqual({ x: 0, z: 200 })
    expect(Object.keys(doc().nodes)).toHaveLength(3)
    // The key goes down while the pointer stands still.
    g.modifiers?.(at(0, 200, { alt: true }))
    expect(Object.keys(doc().nodes)).toHaveLength(4)
    expect(pos('a')).toEqual({ x: 0, z: 0 })
    const [copy] = selected()
    expect(copy).not.toBe('a')
    expect(pos(copy)).toEqual({ x: 0, z: 200 })
    // Letting go of the key first does not take the copy back.
    g.modifiers?.(at(0, 200))
    g.move(at(40, 200))
    expect(Object.keys(doc().nodes)).toHaveLength(4)
    expect(pos(copy)).toEqual({ x: 40, z: 200 })
    g.release(at(40, 200))
    expect(history()).toBe(1)
    useDoc.getState().undo()
    expect(Object.keys(doc().nodes)).toHaveLength(3)
    expect(pos('a')).toEqual({ x: 0, z: 0 })
  })

  it('a copy begun mid-drag is taken back whole by Escape', () => {
    select(['a', 'b'], ['ab'])
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(0, 200))
    g.move(at(0, 200, { alt: true }))
    expect(Object.keys(doc().nodes)).toHaveLength(5)
    g.cancel()
    expect(Object.keys(doc().nodes)).toHaveLength(3)
    expect(pos('a')).toEqual({ x: 0, z: 0 })
    expect(useUI.getState().selection).toEqual({ nodeIds: ['a', 'b'], edgeIds: ['ab'] })
    expect(history()).toBe(0)
  })

  it('does not duplicate what cannot move', () => {
    load([...ROW, { id: 'pinned', x: 0, z: 300, locked: true }])
    select(['a', 'pinned'])
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(100, 0, { alt: true }))
    g.release(at(100, 0, { alt: true }))
    expect(Object.keys(doc().nodes)).toHaveLength(5)
    expect(selected()).toHaveLength(1)
  })

  describe('let go where it began', () => {
    /** What a drag that made nothing leaves: the drawing as it read before the press, no step of Undo, and this selection. */
    const madeNothing = (before: ArchDocument, nodeIds: ID[], edgeIds: ID[] = []): void => {
      expect(doc()).toEqual(before)
      expect([Object.keys(doc().nodes).length, Object.keys(doc().edges).length]).toEqual([3, 1])
      expect(useUI.getState().selection).toEqual({ nodeIds, edgeIds })
      expect(history()).toBe(0)
    }

    it('makes no copy: the shape dragged out and brought back leaves no step of Undo and is selected again', () => {
      const before = doc()
      const g = createMoveGesture(press(0, 0), 'a', null)
      g.move(at(0, 200, { alt: true }))
      expect(Object.keys(doc().nodes)).toHaveLength(4)
      g.move(at(0, 0, { alt: true }))
      g.release(at(0, 0, { alt: true }))
      madeNothing(before, ['a'])
    })

    it('makes no copy where the grid takes the few pixels of the drag back', () => {
      const before = doc()
      const g = createMoveGesture(press(0, 0), 'a', null)
      g.move(at(6, 4, { alt: true }))
      expect(Object.keys(doc().nodes)).toHaveLength(4)
      g.release(at(6, 4, { alt: true }))
      madeNothing(before, ['a'])
    })

    it('makes no copy where the key went down once the drag was under way, and the shape is back where it stood', () => {
      const before = doc()
      const g = createMoveGesture(press(0, 0), 'a', null)
      g.move(at(0, 200))
      g.modifiers?.(at(0, 200, { alt: true }))
      expect(Object.keys(doc().nodes)).toHaveLength(4)
      g.move(at(0, 0, { alt: true }))
      // The key is let go before the button.
      g.release(at(0, 0))
      madeNothing(before, ['a'])
    })

    it('makes no copy of two shapes and none of the connector between them', () => {
      select(['a', 'b'], ['ab'])
      const before = doc()
      const g = createMoveGesture(press(0, 0), 'a', null)
      g.move(at(0, 200, { alt: true }))
      expect([Object.keys(doc().nodes).length, Object.keys(doc().edges).length]).toEqual([5, 2])
      g.move(at(0, 0, { alt: true }))
      g.release(at(0, 0, { alt: true }))
      madeNothing(before, ['a', 'b'], ['ab'])
    })

    it('makes no copy where the pointer is lost with the copy still on its shape', () => {
      const before = doc()
      const g = createMoveGesture(press(0, 0), 'a', null)
      g.move(at(6, 4, { alt: true }))
      expect(Object.keys(doc().nodes)).toHaveLength(4)
      g.interrupt()
      madeNothing(before, ['a'])
    })

    it('one step of the grid away keeps the copy, as one step of Undo', () => {
      const g = createMoveGesture(press(0, 0), 'a', null)
      g.move(at(20, 0, { alt: true }))
      g.release(at(20, 0, { alt: true }))
      const [copy] = selected()
      expect(copy).not.toBe('a')
      expect([pos('a'), pos(copy)]).toEqual([{ x: 0, z: 0 }, { x: 20, z: 0 }])
      expect([Object.keys(doc().nodes).length, Object.keys(doc().edges).length]).toEqual([4, 1])
      expect(history()).toBe(1)
      useDoc.getState().undo()
      expect(Object.keys(doc().nodes)).toHaveLength(3)
    })
  })
})

describe('dragging zones', () => {
  const ZONED: NodeSpec[] = [
    { id: 'zone', kind: 'zone', x: 0, z: 0, size: { width: 400, depth: 300 } },
    { id: 'in', x: 60, z: 40, size: { width: 80, depth: 40 } },
    { id: 'out', x: 500, z: 0, size: { width: 80, depth: 40 } },
  ]
  // Grab the zone by its rim, clear of the shape inside.
  const rim = [-180, -130] as const

  beforeEach(() => load(ZONED, [['io', 'in', 'out']]))

  it('carries the shapes inside along', () => {
    const g = createMoveGesture(press(...rim), 'zone', null)
    g.move(at(rim[0] + 100, rim[1] + 60))
    g.release(at(rim[0] + 100, rim[1] + 60))
    expect(pos('zone')).toEqual({ x: 100, z: 60 })
    expect(pos('in')).toEqual({ x: 160, z: 100 })
    expect(pos('out')).toEqual({ x: 500, z: 0 })
    expect(selected()).toEqual(['zone'])
    expect(history()).toBe(1)
  })

  it('Mod at the start of the drag moves the zone alone', () => {
    const g = createMoveGesture(press(...rim), 'zone', null)
    g.move(at(rim[0] + 100, rim[1] + 60, { mod: true }))
    g.release(at(rim[0] + 100, rim[1] + 60, { mod: true }))
    expect(pos('zone')).toEqual({ x: 100, z: 60 })
    expect(pos('in')).toEqual({ x: 60, z: 40 })
  })

  it('Alt on a lone zone moves it alone instead of duplicating it', () => {
    const g = createMoveGesture(press(...rim), 'zone', null)
    g.move(at(rim[0] + 100, rim[1] + 60, { alt: true }))
    g.release(at(rim[0] + 100, rim[1] + 60, { alt: true }))
    expect(Object.keys(doc().nodes)).toHaveLength(3)
    expect(pos('zone')).toEqual({ x: 100, z: 60 })
    expect(pos('in')).toEqual({ x: 60, z: 40 })
  })

  it('Alt on a zone among other shapes duplicates it together with what is inside', () => {
    select(['zone', 'out'])
    const g = createMoveGesture(press(...rim), 'zone', null)
    g.move(at(rim[0], rim[1] + 400, { alt: true }))
    g.release(at(rim[0], rim[1] + 400, { alt: true }))
    // zone, the shape inside it and the other selected shape, plus the connector between the last two.
    expect(Object.keys(doc().nodes)).toHaveLength(6)
    expect(Object.keys(doc().edges)).toHaveLength(2)
    expect(selected()).toHaveLength(2)
    expect(pos('zone')).toEqual({ x: 0, z: 0 })
    expect(pos('in')).toEqual({ x: 60, z: 40 })
    const insideCopy = Object.values(doc().nodes).find((n) => n.id !== 'in' && n.size.width === 80 && n.position.x === 60)
    expect(insideCopy?.position).toEqual({ x: 60, z: 440 })
  })
})

/* --------------------------------------------------------------- marquee */

describe('marquee', () => {
  const FIELD: NodeSpec[] = [
    { id: 'zone', kind: 'zone', x: 150, z: 0, size: { width: 700, depth: 300 } },
    { id: 'a', x: 0, z: 0 },
    { id: 'b', x: 300, z: 0 },
    { id: 'pinned', x: 150, z: 100, size: { width: 60, depth: 30 }, locked: true },
    { id: 'far', x: 900, z: 600 },
  ]

  beforeEach(() => load(FIELD, [['ab', 'a', 'b']]))

  it('a click on empty space clears the selection; Shift-click keeps it', () => {
    select(['a'])
    createMarqueeGesture(press(700, 700, { shift: true })).release(at(700, 700, { shift: true }))
    expect(selected()).toEqual(['a'])
    createMarqueeGesture(press(700, 700)).release(at(701, 700))
    expect(selected()).toEqual([])
  })

  it('selects live what the rectangle touches: shapes, and connectors by their label point', () => {
    const g = createMarqueeGesture(press(-100, -60))
    g.move(at(-90, -50))
    expect(useUI.getState().gesture).toBe('marquee')
    expect(selected()).toEqual([])
    g.move(at(20, 60))
    expect(selected()).toEqual(['a'])
    g.move(at(400, 60))
    expect(selected().sort()).toEqual(['a', 'b'])
    expect(useUI.getState().selection.edgeIds).toEqual(['ab'])
    expect(useVisuals.getState().marquee).toEqual({ left: -100, top: -60, width: 500, height: 120 })
    g.move(at(20, 60))
    expect(selected()).toEqual(['a'])
    g.release(at(20, 60))
    expect(selected()).toEqual(['a'])
    expect(useVisuals.getState().marquee).toBeNull()
  })

  it('never picks up locked shapes, and a zone only once it is surrounded', () => {
    const g = createMarqueeGesture(press(-150, -100))
    g.move(at(450, 130))
    expect(selected().sort()).toEqual(['a', 'b'])
    g.move(at(520, 170))
    expect(selected().sort()).toEqual(['a', 'b'])
    g.release(at(520, 170))
    const all = createMarqueeGesture(press(-220, -170))
    all.move(at(520, 170))
    expect(selected().sort()).toEqual(['a', 'b', 'zone'])
    all.release(at(520, 170))
  })

  it('Shift adds to what was selected before', () => {
    select(['far'])
    const g = createMarqueeGesture(press(-100, -60, { shift: true }))
    g.move(at(20, 60))
    expect(selected().sort()).toEqual(['a', 'far'])
    g.release(at(20, 60))
    expect(selected().sort()).toEqual(['a', 'far'])
  })

  it('cancel gives the old selection back', () => {
    select(['far'])
    const g = createMarqueeGesture(press(-100, -60))
    g.move(at(400, 60))
    g.cancel()
    expect(selected()).toEqual(['far'])
    expect(useVisuals.getState().marquee).toBeNull()
  })

  it('ignores content that does not react: layers that are out of focus', () => {
    load([...FIELD, { id: 'up', x: 0, z: 0, layerId: 'upper' }, { id: 'up2', x: 300, z: 0, layerId: 'upper' }], [
      ['ab', 'a', 'b'],
      ['riser', 'a', 'up2'],
      ['above', 'up', 'up2'],
    ])
    useUI.getState().setFocusLayers(['base'])
    const g = createMarqueeGesture(press(-100, -60))
    g.move(at(400, 60))
    expect(selected().sort()).toEqual(['a', 'b'])
    // The riser ends on the layer that is out of focus: it is drawn faint, so it is not caught either.
    expect(useUI.getState().selection.edgeIds).toEqual(['ab'])
    g.release(at(400, 60))

    // With both layers in focus everything under the rectangle is caught.
    useUI.getState().setFocusLayers(['base', 'upper'])
    const both = createMarqueeGesture(press(-100, -60))
    both.move(at(400, 60))
    expect(selected().sort()).toEqual(['a', 'b', 'up', 'up2'])
    expect(useUI.getState().selection.edgeIds.sort()).toEqual(['ab', 'above', 'riser'])
    both.release(at(400, 60))
  })

  it('ignores content on a layer the camera has dived through', () => {
    load([...FIELD, { id: 'up', x: 0, z: 0, layerId: 'upper' }])
    useUI.getState().setGhostLayers(['upper'])
    const g = createMarqueeGesture(press(-100, -60))
    g.move(at(20, 60))
    expect(selected()).toEqual(['a'])
    g.release(at(20, 60))
  })

  it('makes the layer active when everything it caught is on one layer', () => {
    load([{ id: 'up1', x: 0, z: 0, layerId: 'upper' }, { id: 'up2', x: 300, z: 0, layerId: 'upper' }, { id: 'a', x: 0, z: 400 }])
    const g = createMarqueeGesture(press(-100, -60))
    g.move(at(400, 60))
    g.release(at(400, 60))
    expect(useUI.getState().activeLayerId).toBe('upper')
    const both = createMarqueeGesture(press(-100, -60))
    both.move(at(400, 460))
    both.release(at(400, 460))
    expect(useUI.getState().activeLayerId).toBe('upper')
    expect(selected()).toHaveLength(3)
  })

  it('a finger taps to clear the selection but never draws a marquee: its drags pan the view', () => {
    select(['a'])
    const g = createMarqueeGesture(press(700, 700, {}, 'touch'), { tapOnly: true })
    expect(g.ownsCamera).toBe(false)
    g.move(at(-200, -200))
    expect(useVisuals.getState().marquee).toBeNull()
    expect(useUI.getState().gesture).toBeNull()
    g.release(at(-200, -200))
    expect(selected()).toEqual(['a'])
    createMarqueeGesture(press(700, 700, {}, 'touch'), { tapOnly: true }).release(at(702, 701))
    expect(selected()).toEqual([])
  })
})

/* --------------------------------------------------------------- connect */

describe('connecting from a dot', () => {
  const from = (side: DotSide) => createConnectGesture(press(90, 0), { nodeId: 'a', side })
  /** The list of shapes that a pull let go on empty space opens, its first row taken: the same shape again. */
  const sameAgain = () => landSameAgain(waitingPull()!)

  it('shows a preview from that side, and the shape under the pointer as the drop target', () => {
    const g = from('e')
    expect(useUI.getState().gesture).toBe('connect')
    g.move(at(200, 120))
    const free = useVisuals.getState().connection
    expect(free?.sourceId).toBe('a')
    expect(free?.targetId).toBeNull()
    expect(free?.from).toMatchObject({ x: 80, z: 0 })
    expect(free?.to).toMatchObject({ x: 200, z: 120 })
    g.move(at(300, 10))
    const onto = useVisuals.getState().connection
    expect(onto?.targetId).toBe('b')
    // The line stops at the target's outline, on the side facing the source.
    expect(onto?.to.x).toBeCloseTo(220)
    g.cancel()
    expect(useVisuals.getState().connection).toBeNull()
    expect(Object.keys(doc().edges)).toHaveLength(1)
  })

  it('released on another shape: connects from that side and selects the connector', () => {
    const g = from('s')
    g.move(at(300, 10))
    expect(g.release(at(300, 10))).toBe('done')
    const id = useUI.getState().selection.edgeIds[0]
    expect(doc().edges[id]).toMatchObject({ source: { nodeId: 'a', side: 's' }, target: { nodeId: 'b', side: 'auto' } })
    expect(selected()).toEqual([])
    expect(history()).toBe(1)
  })

  it('released on empty space, the first row of its list taken: a shape like the source there, connected, selected and open for typing', () => {
    useDoc.getState().updateNode('a', { style: { fill: '#ff0000' }, size: { width: 120 } })
    const before = history()
    const g = from('e')
    g.move(at(293, 388))
    g.release(at(293, 388))
    sameAgain()
    const [id] = selected()
    const made = doc().nodes[id]
    expect(made.position).toEqual({ x: 300, z: 380 })
    expect(made).toMatchObject({ kind: 'roundedBox', layerId: 'base', size: { width: 120 }, style: { fill: '#ff0000' } })
    const edge = Object.values(doc().edges).find((e) => e.target.nodeId === id)
    expect(edge).toMatchObject({ source: { nodeId: 'a', side: 'e' }, target: { side: 'auto' } })
    expect(useUI.getState().editing).toEqual({ type: 'node', id })
    expect(history()).toBe(before + 1)
    useDoc.getState().undo()
    expect(doc().nodes[id]).toBeUndefined()
    expect(Object.keys(doc().edges)).toHaveLength(1)
  })

  it('a click on the dot adds the shape beside the source, on that side', () => {
    const g = from('s')
    g.release(at(90, 0))
    const [id] = selected()
    expect(doc().nodes[id].position).toEqual({ x: 0, z: 160 })
    expect(useUI.getState().editing).toEqual({ type: 'node', id })
  })

  it('a drop so close that the new shape would cover the source goes beside it instead', () => {
    const g = from('s')
    g.move(at(20, 60))
    g.release(at(20, 60))
    sameAgain()
    expect(doc().nodes[selected()[0]].position).toEqual({ x: 0, z: 160 })
  })

  it('lands where it is dropped: near an edge of the other shape, on that side at that point', () => {
    // 'b' is 160 x 80 around (300, 0): its west side is x = 220, its south side z = 40.
    const g = from('e')
    g.move(at(224, 20))
    const preview = useVisuals.getState().connection
    expect(preview?.targetId).toBe('b')
    expect(preview?.onEdge).toBe(true)
    // The line ends exactly where the connector will attach.
    expect(preview?.to.x).toBeCloseTo(220)
    expect(preview?.to.z).toBeCloseTo(20, 1)
    g.release(at(224, 20))
    const west = doc().edges[useUI.getState().selection.edgeIds[0]]
    expect(west.source).toEqual({ nodeId: 'a', side: 'e' })
    expect(west.target.nodeId).toBe('b')
    expect(west.target.side).toBe('w')
    expect(west.target.offset).toBeGreaterThan(0.4)
    expect(west.target.offset).toBeLessThan(0.6)

    const second = from('e')
    second.move(at(350, 36))
    second.release(at(350, 36))
    const south = doc().edges[useUI.getState().selection.edgeIds[0]]
    expect(south.target).toMatchObject({ nodeId: 'b', side: 's' })
    expect(south.target.offset).toBeGreaterThan(0.5)
  })

  it('on the south side of a shape named underneath, the preview ends below the name, where the connector will', () => {
    load([...ROW, { id: 'p', kind: 'person', x: 300, z: 300 }])
    const person = doc().nodes.p
    const room = nameRoom(person)!
    const g = from('e')
    // The pointer on the name, a little off its middle.
    const pointer = at(person.position.x + 12, person.position.z + (room.top + room.bottom) / 2)
    g.move(pointer)
    const preview = useVisuals.getState().connection
    expect(preview).toMatchObject({ targetId: 'p', onEdge: true })
    g.release(pointer)
    const edge = doc().edges[useUI.getState().selection.edgeIds[0]]
    expect(edge.target).toMatchObject({ nodeId: 'p', side: 's' })
    const end = getRoutes(doc()).get(edge.id)!.points.at(-1)!
    // Below the name, not on the outline above it.
    expect(end.z).toBeGreaterThan(person.position.z + room.bottom - 0.01)
    expect(preview!.to.x).toBeCloseTo(end.x, 3)
    expect(preview!.to.z).toBeCloseTo(end.z, 3)
  })

  it('from the south dot of a shape named underneath, the preview starts below the name, where the connector will', () => {
    load([...ROW, { id: 'p', kind: 'person', x: 300, z: 300 }])
    const person = doc().nodes.p
    const room = nameRoom(person)!
    // The dot stands below the name; the connector is pulled out of it to the west edge of another shape.
    const g = createConnectGesture(press(person.position.x, person.position.z + room.bottom + 14), { nodeId: 'p', side: 's' })
    const pointer = at(534, 409)
    g.move(pointer)
    const preview = useVisuals.getState().connection
    expect(preview).toMatchObject({ sourceId: 'p', targetId: 'c', onEdge: true })
    g.release(pointer)
    const edge = doc().edges[useUI.getState().selection.edgeIds[0]]
    expect(edge.source).toMatchObject({ nodeId: 'p', side: 's' })
    const start = getRoutes(doc()).get(edge.id)!.points[0]
    // Below the name, with the air the router leaves under it.
    expect(start.z).toBeGreaterThan(person.position.z + room.bottom + 1)
    expect(preview!.from.x).toBeCloseTo(start.x, 3)
    expect(preview!.from.z).toBeCloseTo(start.z, 3)
  })

  it('over the middle of the other shape it attaches automatically, and the whole shape is the target', () => {
    const g = from('e')
    g.move(at(300, 2))
    expect(useVisuals.getState().connection).toMatchObject({ targetId: 'b', onEdge: false })
    g.release(at(300, 2))
    const edge = doc().edges[useUI.getState().selection.edgeIds[0]]
    expect(edge.target).toEqual({ nodeId: 'b', side: 'auto' })
  })

  it('snaps to the middle of a side when dropped close to it, unless Mod is held', () => {
    const g = from('e')
    g.move(at(224, 5))
    g.release(at(224, 5))
    expect(doc().edges[useUI.getState().selection.edgeIds[0]].target).toEqual({ nodeId: 'b', side: 'w', offset: 0 })

    const free = from('e')
    free.move(at(224, 5, { mod: true }))
    free.release(at(224, 5, { mod: true }))
    const target = doc().edges[useUI.getState().selection.edgeIds[0]].target
    expect(target.side).toBe('w')
    expect(target.offset).toBeGreaterThan(0.05)
  })

  it('catches the edge of a shape from just outside it', () => {
    const g = from('e')
    g.move(at(215, -10))
    expect(useVisuals.getState().connection).toMatchObject({ targetId: 'b', onEdge: true })
    g.cancel()
  })

  it('lands within 12 px of a shape as a moved end does: it connects, and adds no shape', () => {
    // 'b' begins at x = 220: 11 px west of it, where a drop used to add a shape on top of the one aimed at.
    const g = from('e')
    g.move(at(209, -10))
    expect(useVisuals.getState().connection).toMatchObject({ targetId: 'b', onEdge: true })
    g.release(at(209, -10))
    expect(Object.keys(doc().nodes)).toHaveLength(3)
    expect(doc().edges[useUI.getState().selection.edgeIds[0]].target).toMatchObject({ nodeId: 'b', side: 'w' })
    // 14 px off it is empty stage, and a drop there adds a shape as ever.
    const off = from('e')
    off.move(at(206, -10))
    expect(useVisuals.getState().connection?.targetId).toBeNull()
    off.cancel()
  })

  it('let go on a dot of another shape as it is drawn: connects to the middle of that side, and adds no shape', () => {
    // The dots are placed for a camera: straight down at one pixel a unit, as this file's stand-in scene is.
    const scene = bridge as unknown as { root: { camera: unknown; size: { width: number; height: number } } | null }
    scene.root = { camera: flatCamera(), size: STAGE }
    try {
      // The west dot of 'b' stands at (206, 0), 14 px outside its outline: beyond the catch of 12.
      const g = from('e')
      g.move(at(150, 30))
      g.move(at(204, 2))
      expect(useVisuals.getState().carriedTo).toEqual({ nodeId: 'b', dot: 'w' })
      expect(useVisuals.getState().connection).toMatchObject({ targetId: 'b', onEdge: true, to: { x: 220, z: 0 } })
      g.release(at(204, 2))
      expect(Object.keys(doc().nodes)).toHaveLength(3)
      expect(doc().edges[useUI.getState().selection.edgeIds[0]].target).toEqual({ nodeId: 'b', side: 'w', offset: 0 })
    } finally {
      scene.root = null
    }
  })

  it('let go just outside a shape while the dots of the neighbour it came over are up: connects to it, and adds no shape', () => {
    // A shape 38 px below 'b': its north edge at z 78.
    load([...ROW, { id: 'd', x: 300, z: 118 }])
    const scene = bridge as unknown as { root: { camera: unknown; size: { width: number; height: number } } | null }
    scene.root = { camera: flatCamera(), size: STAGE }
    try {
      const g = from('e')
      g.move(at(300, 0))
      expect(useVisuals.getState().carriedTo).toEqual({ nodeId: 'b', dot: null })
      // 6 px above 'd', 32 px below 'b' (its dots are up to 34 px) and beside the way to its south dot.
      g.move(at(360, 72))
      expect(useVisuals.getState()).toMatchObject({ carriedTo: { nodeId: 'd', dot: null }, connection: { targetId: 'd', onEdge: true } })
      g.release(at(360, 72))
      expect(Object.keys(doc().nodes)).toHaveLength(4)
      expect(doc().edges[useUI.getState().selection.edgeIds[0]].target).toMatchObject({ nodeId: 'd', side: 'n' })
    } finally {
      scene.root = null
    }
  })

  it('says which shape it has found while it is pulled, and no more once it is let go, called off or cut off', () => {
    const carried = () => useVisuals.getState().carriedTo
    const pull = () => {
      const g = from('e')
      expect(carried()).toBeNull()
      // On the west edge of 'b', 20 px from its middle: a place of its own. Then within the snap: the dot's point.
      g.move(at(224, 20))
      expect(carried()).toEqual({ nodeId: 'b', dot: null })
      g.move(at(224, 5))
      expect(carried()).toEqual({ nodeId: 'b', dot: 'w' })
      return g
    }
    pull().release(at(224, 5))
    expect(carried()).toBeNull()
    pull().cancel()
    expect(carried()).toBeNull()
    pull().interrupt()
    expect(carried()).toBeNull()
  })

  it('keeps the dots of the shape it left up while the pointer is within their reach, and names none with Mod', () => {
    const g = from('e')
    g.move(at(224, 5, { mod: true }))
    expect(useVisuals.getState().carriedTo).toEqual({ nodeId: 'b', dot: null })
    // 30 px west of 'b', over nothing: its dots are still up, as they are at rest (34 px). 40 px off they go.
    g.move(at(190, 5))
    expect(useVisuals.getState()).toMatchObject({ carriedTo: { nodeId: 'b', dot: null }, connection: { targetId: null } })
    g.move(at(180, 5))
    expect(useVisuals.getState().carriedTo).toBeNull()
    g.cancel()
  })

  it('shows no dots for a locked shape, and its dots hold nothing', () => {
    load([...ROW.slice(0, 1), { id: 'b', x: 300, z: 0, locked: true }, ROW[2]])
    const scene = bridge as unknown as { root: { camera: unknown; size: { width: number; height: number } } | null }
    scene.root = { camera: flatCamera(), size: STAGE }
    try {
      const g = from('e')
      g.move(at(204, 2))
      expect(useVisuals.getState()).toMatchObject({ carriedTo: null, connection: { targetId: null } })
      g.cancel()
    } finally {
      scene.root = null
    }
  })

  it('does not land on a shape that "show only" has taken off the stage: the drop is one on empty space', () => {
    useUI.getState().showOnly(['a', 'c'])
    const g = from('e')
    g.move(at(300, 2))
    expect(useVisuals.getState().connection?.targetId).toBeNull()
    g.release(at(300, 2))
    sameAgain()
    expect(Object.values(doc().edges).filter((e) => e.target.nodeId === 'b')).toHaveLength(1)
    expect(Object.keys(doc().nodes)).toHaveLength(4)
    useUI.getState().showOnly(null)
  })

  it('released back on the shape it left, away from where it was pressed: a loop from that side, selected, that one undo takes away', () => {
    const g = from('e')
    g.move(at(200, 120))
    g.move(at(10, 5))
    // While it is held there the whole shape is the target, and the pull ends where the loop comes back into it.
    const held = useVisuals.getState()
    expect(held.connection).toMatchObject({ sourceId: 'a', targetId: 'a', onEdge: false })
    expect(held.connection?.to).toEqual(held.pulled?.route.points[held.pulled.route.points.length - 1])
    expect(g.release(at(10, 5))).toBe('done')
    const [id] = useUI.getState().selection.edgeIds
    expect(doc().edges[id]).toMatchObject({ source: { nodeId: 'a', side: 'e' }, target: { nodeId: 'a', side: 'auto' } })
    expect(Object.keys(doc().nodes)).toHaveLength(3)
    expect(useVisuals.getState().connection).toBeNull()
    expect(history()).toBe(1)
    useDoc.getState().undo()
    expect(Object.keys(doc().edges)).toEqual(['ab'])
  })

  it.each(DOT_SIDES)('a loop can be pulled out of the %s dot: it leaves that side and comes back into another', (side) => {
    const g = from(side)
    g.move(at(200, 120))
    g.move(at(10, 5))
    g.release(at(10, 5))
    const [id] = useUI.getState().selection.edgeIds
    expect(doc().edges[id]).toMatchObject({ source: { nodeId: 'a', side }, target: { nodeId: 'a', side: 'auto' } })
    const route = getRoutes(doc()).get(id)!
    expect(route.sourceSide).toBe(side)
    expect(route.targetSide).not.toBe(side)
    expect(route.length).toBeGreaterThan(50)
  })

  it('let go on the shape it left within the dot\'s own reach of where it was pressed: nothing, as before; one pixel farther it is a loop', () => {
    // The press is on the shape itself, as where a dot is seen over its own shape in the 3D view.
    const pressed = () => createConnectGesture(press(75, 0), { nodeId: 'a', side: 'e' })
    const home = pressed()
    home.move(at(200, 120))
    home.move(at(67, 6))
    expect(useVisuals.getState().pulled).toBeNull()
    expect(useVisuals.getState().connection).toMatchObject({ sourceId: 'a', targetId: null })
    home.release(at(67, 6))
    expect(Object.keys(doc().edges)).toEqual(['ab'])
    expect(waitingPull()).toBeNull()
    expect(history()).toBe(0)
    const past = pressed()
    past.move(at(200, 120))
    past.move(at(64, 0))
    past.release(at(64, 0))
    expect(Object.values(doc().edges).filter((edge) => edge.source.nodeId === 'a' && edge.target.nodeId === 'a')).toHaveLength(1)
  })

  it.each(DOT_SIDES)('a zone takes no loop: a pull out of its %s dot let go on the zone itself makes nothing, as before', (side) => {
    load([{ id: 'zone', kind: 'zone', x: 0, z: 0, size: { width: 400, depth: 300 } }, { id: 'out', x: 500, z: 0 }])
    const dot = { n: [0, -164], e: [214, 0], s: [0, 164], w: [-214, 0] }[side]
    const g = createConnectGesture(press(dot[0], dot[1]), { nodeId: 'zone', side })
    g.move(at(300, 200))
    g.move(at(100, 60))
    expect(useVisuals.getState().connection?.targetId).toBeNull()
    expect(useVisuals.getState().pulled).toBeNull()
    g.release(at(100, 60))
    expect(doc().edges).toEqual({})
    expect(waitingPull()).toBeNull()
  })

  describe('onto a zone', () => {
    /** The row of boxes, a zone below them and a small box that stands in it, clear of its middle. */
    const ZONE: NodeSpec = { id: 'zone', kind: 'zone', x: 300, z: 400, size: { width: 400, depth: 300 } }
    const IN_ZONE: NodeSpec = { id: 'in', x: 420, z: 490, size: { width: 80, depth: 60 } }
    beforeEach(() => load([...ROW, ZONE, IN_ZONE]))
    const made = () => Object.values(doc().edges)
    const target = () => useVisuals.getState().connection?.targetId

    it('let go over the middle of a zone it ends on the zone, attached automatically: one undo step, the connector in hand, no list of shapes', () => {
      const g = from('s')
      g.move(at(300, 400))
      expect(target()).toBe('zone')
      g.release(at(300, 400))
      expect(made()).toHaveLength(1)
      expect(made()[0]).toMatchObject({ source: { nodeId: 'a', side: 's' }, target: { nodeId: 'zone', side: 'auto' } })
      expect(useUI.getState().selection.edgeIds).toEqual([made()[0].id])
      expect(waitingPull()).toBeNull()
      expect(Object.keys(doc().nodes)).toHaveLength(5)
      expect(history()).toBe(1)
      useDoc.getState().undo()
      expect(made()).toEqual([])
    })

    it.each([
      ['on its ground near the west frame', 112, 430, 'w', { x: 100, z: 430 }],
      ['on its title, in from its north-west corner', 170, 262, 'n', { x: 170, z: 250 }],
      ['just off its south frame', 260, 558, 's', { x: 260, z: 550 }],
    ] as const)('let go %s it stands on the frame beside the pointer, on that side at that place', (_where, x, y, side, place) => {
      const g = from('s')
      g.move(at(x, y, { mod: true }))
      expect(target()).toBe('zone')
      g.release(at(x, y, { mod: true }))
      const end = made()[0].target
      expect(end).toMatchObject({ nodeId: 'zone', side })
      const stands = attachmentPoint(doc().nodes.zone, side, end.offset ?? 0)
      expect(stands.x).toBeCloseTo(place.x, 0)
      expect(stands.z).toBeCloseTo(place.z, 0)
    })

    it('let go on a shape that stands in the zone it ends on that shape, and no connector goes to the zone', () => {
      const g = from('s')
      g.move(at(420, 490))
      expect(target()).toBe('in')
      g.release(at(420, 490))
      expect(made().map((edge) => edge.target.nodeId)).toEqual(['in'])
    })

    it('what wears the look of the target is what a release takes: the zone on its ground, the shape on the shape, never one for the other', () => {
      for (const [x, y, takes] of [[300, 400, 'zone'], [420, 490, 'in'], [380, 470, 'in'], [330, 430, 'zone']] as const) {
        load([...ROW, ZONE, IN_ZONE])
        const g = from('s')
        g.move(at(x, y))
        expect([target(), useVisuals.getState().carriedTo?.nodeId], `at ${x}, ${y}`).toEqual([takes, takes])
        g.release(at(x, y))
        expect(made().map((edge) => edge.target.nodeId), `at ${x}, ${y}`).toEqual([takes])
      }
    })

    it('from a dot of a shape that stands in a zone, the ground of that zone and of a zone round it is empty space: the list of shapes opens, and the chosen shape lands in the zone, joined', () => {
      load([...ROW, { id: 'round', kind: 'zone', x: 300, z: 400, size: { width: 700, depth: 500 } }, ZONE, IN_ZONE])
      for (const [x, y, zone] of [[250, 330, 'zone'], [40, 400, 'round']] as const) {
        const g = createConnectGesture(press(470, 490), { nodeId: 'in', side: 'e' })
        g.move(at(x, y))
        expect(target()).toBeNull()
        g.release(at(x, y))
        expect(made().filter((edge) => edge.target.nodeId === zone || edge.target.nodeId === 'round')).toEqual([])
        expect(waitingPull()).toMatchObject({ sourceId: 'in', side: 'e' })
        const id = sameAgain()!
        expect(zoneOfNode(doc(), doc().nodes[id])?.id).toBe(zone)
        expect(made().some((edge) => edge.source.nodeId === 'in' && edge.target.nodeId === id)).toBe(true)
      }
    })

    it('out of a dot of a zone it ends on a zone beside it and on a zone that stands in it; the zone it stands in is empty space, and back on itself it makes nothing', () => {
      const zones: NodeSpec[] = [
        { id: 'round', kind: 'zone', x: 0, z: 0, size: { width: 1200, depth: 900 } },
        { id: 'first', kind: 'zone', x: 0, z: 0, size: { width: 400, depth: 300 } },
        { id: 'within', kind: 'zone', x: 100, z: 60, size: { width: 120, depth: 100 } },
        { id: 'beside', kind: 'zone', x: 420, z: 0, size: { width: 200, depth: 200 } },
      ]
      const lands = (x: number, y: number): string | undefined => {
        load(zones)
        const g = createConnectGesture(press(214, 0), { nodeId: 'first', side: 'e' })
        g.move(at(300, 200))
        g.move(at(x, y))
        g.release(at(x, y))
        return made()[0]?.target.nodeId
      }
      expect(lands(420, 0)).toBe('beside')
      expect(lands(100, 60)).toBe('within')
      expect(lands(-100, -60)).toBeUndefined()
      expect(waitingPull()).toBeNull()
      expect(lands(0, -350)).toBeUndefined()
      expect(waitingPull()).toMatchObject({ sourceId: 'first', side: 'e' })
    })
  })

  it('reaches shapes on other layers, but not content that does not react', () => {
    load([...ROW, { id: 'up', x: 300, z: 300, layerId: 'upper' }])
    const g = from('s')
    g.move(at(300, 300))
    expect(useVisuals.getState().connection?.targetId).toBe('up')
    g.cancel()
    useDoc.getState().updateLayer('upper', { locked: true })
    const again = from('s')
    again.move(at(300, 300))
    expect(useVisuals.getState().connection?.targetId).toBeNull()
    again.cancel()
  })

  it('does not land on a shape of a layer that is out of focus or a ghost: the drop is one on empty space', () => {
    load([...ROW, { id: 'up', x: 300, z: 300, layerId: 'upper' }])
    useUI.getState().setFocusLayers(['base'])
    const g = from('s')
    g.move(at(300, 300))
    expect(useVisuals.getState().connection?.targetId).toBeNull()
    g.release(at(300, 300))
    sameAgain()
    const [id] = selected()
    expect(doc().nodes[id]).toMatchObject({ layerId: 'base', position: { x: 300, z: 300 } })
    expect(Object.values(doc().edges).some((e) => e.target.nodeId === 'up')).toBe(false)

    load([...ROW, { id: 'up', x: 300, z: 300, layerId: 'upper' }])
    useUI.getState().setGhostLayers(['upper'])
    const ghosted = from('s')
    ghosted.move(at(300, 300))
    expect(useVisuals.getState().connection?.targetId).toBeNull()
    ghosted.cancel()
  })
})

describe('a pull out of a dot is counted, for the sentence that teaches the dots (view/dotsLearned.ts)', () => {
  const from = (side: DotSide) => createConnectGesture(press(90, 0), { nodeId: 'a', side })

  beforeEach(() => vi.mocked(dotWasPulled).mockClear())

  it('a drag let go on another shape counts once', () => {
    const g = from('e')
    g.move(at(300, 10))
    g.release(at(300, 10))
    expect(dotWasPulled).toHaveBeenCalledTimes(1)
  })

  it('a drag let go on a zone counts once', () => {
    load([...ROW, { id: 'zone', kind: 'zone', x: 300, z: 400, size: { width: 400, depth: 300 } }])
    const g = from('s')
    g.move(at(300, 400))
    g.release(at(300, 400))
    expect(dotWasPulled).toHaveBeenCalledTimes(1)
  })

  it('a drag let go on empty space, which opens the list of shapes there, counts once', () => {
    const g = from('e')
    g.move(at(293, 388))
    g.release(at(293, 388))
    expect(dotWasPulled).toHaveBeenCalledTimes(1)
  })

  it('a click on a dot does not count: it was not dragged', () => {
    const edges = Object.keys(doc().edges).length
    from('e').release(at(90, 0))
    expect(Object.keys(doc().edges)).toHaveLength(edges + 1)
    expect(dotWasPulled).not.toHaveBeenCalled()
  })

  it('a drag let go back on its own shape counts once: it made a loop; one that is called off there does not count, and makes none', () => {
    const back = from('e')
    back.move(at(300, 10))
    back.move(at(10, 0))
    back.release(at(10, 0))
    expect(dotWasPulled).toHaveBeenCalledTimes(1)
    const edges = Object.keys(doc().edges)
    const off = from('e')
    off.move(at(300, 10))
    off.move(at(10, 0))
    off.cancel()
    expect(dotWasPulled).toHaveBeenCalledTimes(1)
    expect(Object.keys(doc().edges)).toEqual(edges)
  })

  it('a drag with the Connect tool does not count: it began on no dot', () => {
    const g = createConnectGesture(press(0, 0), { nodeId: 'a', side: null })
    g.move(at(300, 10))
    g.release(at(300, 10))
    expect(Object.values(doc().edges).some((edge) => edge.source.nodeId === 'a' && edge.target.nodeId === 'b' && edge.id !== 'ab')).toBe(true)
    expect(dotWasPulled).not.toHaveBeenCalled()
  })
})

describe('a pull out of a dot let go on empty space asks which shape it leads to (../pullWaits.ts)', () => {
  /** A connector pulled out of the east dot of "a" and let go on a free place of the grid. */
  const letGo = () => {
    const g = createConnectGesture(press(90, 0), { nodeId: 'a', side: 'e' })
    g.move(at(400, 200))
    return g.release(at(400, 200))
  }
  const counts = () => [Object.keys(doc().nodes).length, Object.keys(doc().edges).length]
  const connectorInto = (id: ID) => Object.values(doc().edges).find((edge) => edge.target.nodeId === id)!

  it('makes nothing yet: the list of shapes opens, and the pull waits with its shape, its side and its place', () => {
    const before = counts()
    const steps = history()
    expect(letGo()).toBe('done')
    expect(counts()).toEqual(before)
    expect(history()).toBe(steps)
    expect(useUI.getState().dialog).toBe('palette')
    expect(waitingPull()).toEqual({ sourceId: 'a', side: 'e', at: { x: 400, z: 200 }, page: { x: 400, y: 200 }, from: { x: 90, y: 0 } })
  })

  it('stays drawn as it was let go while the list stands, and goes when the list is closed: nothing is made, the selection is as it was', () => {
    select(['b'])
    const before = counts()
    letGo()
    expect(useVisuals.getState().connection).toMatchObject({ sourceId: 'a', targetId: null, to: { x: 400, z: 200 } })
    useUI.getState().openDialog(null)
    expect(waitingPull()).toBeNull()
    expect(useVisuals.getState().connection).toBeNull()
    expect(useVisuals.getState().pulled).toBeNull()
    expect(counts()).toEqual(before)
    expect(selected()).toEqual(['b'])
  })

  it('the same shape again: a shape like the source there, joined from the dot’s side, selected and open for typing, in one undo step', () => {
    const steps = history()
    letGo()
    const id = landSameAgain(waitingPull()!)!
    expect(doc().nodes[id]).toMatchObject({ kind: doc().nodes.a.kind, size: doc().nodes.a.size, position: { x: 400, z: 200 } })
    expect(connectorInto(id).source).toMatchObject({ nodeId: 'a', side: 'e' })
    expect(selected()).toEqual([id])
    expect(useUI.getState().editing).toEqual({ type: 'node', id })
    expect(history()).toBe(steps + 1)
  })

  it('a picked shape lands there in place of the copy, joined from the dot’s side, selected and open for typing; one undo takes both away', () => {
    const before = counts()
    const steps = history()
    letGo()
    const id = landPicked(waitingPull()!, { kind: 'cylinder' })!
    expect(doc().nodes[id]).toMatchObject({ kind: 'cylinder', layerId: 'base', position: { x: 400, z: 200 } })
    expect(connectorInto(id).source).toMatchObject({ nodeId: 'a', side: 'e' })
    expect(selected()).toEqual([id])
    expect(useUI.getState().editing).toEqual({ type: 'node', id })
    expect(history()).toBe(steps + 1)
    useDoc.getState().undo()
    expect(counts()).toEqual(before)
  })
})

describe('the Connect tool', () => {
  const start = () => createConnectGesture(press(0, 0), { nodeId: 'a', side: null })

  it('shows no dots while it is dragged, and attaches both ends automatically wherever it is let go', () => {
    const g = start()
    // On the west edge of 'b', where an end pulled out of a dot would keep its place.
    g.move(at(224, 20))
    expect(useVisuals.getState()).toMatchObject({ carriedTo: null, connection: { targetId: 'b' } })
    g.release(at(224, 20))
    const edge = Object.values(doc().edges).find((e) => e.id !== 'ab')
    expect(edge).toMatchObject({ source: { nodeId: 'a', side: 'auto' }, target: { nodeId: 'b', side: 'auto' } })
    expect(useVisuals.getState().carriedTo).toBeNull()
  })

  beforeEach(() => useUI.setState({ tool: 'connect' }))

  it('press and drag to another shape connects them, sides automatic, without selecting', () => {
    select(['c'])
    const g = start()
    g.move(at(150, 5))
    g.move(at(300, 5))
    expect(g.release(at(300, 5))).toBe('done')
    const edge = Object.values(doc().edges).find((e) => e.id !== 'ab')
    expect(edge).toMatchObject({ source: { nodeId: 'a', side: 'auto' }, target: { nodeId: 'b', side: 'auto' } })
    expect(useUI.getState().selection).toEqual({ nodeIds: ['c'], edgeIds: [] })
    expect(useUI.getState().tool).toBe('connect')
  })

  it('a finger leaves the camera listening until it starts to drag: it may be the first finger of a pinch', () => {
    const g = createConnectGesture(press(0, 0, {}, 'touch'), { nodeId: 'a', side: null })
    expect(g.ownsCamera).toBe(false)
    g.move(at(2, 1))
    expect(g.ownsCamera).toBe(false)
    g.move(at(150, 5))
    expect(g.dragging).toBe(true)
    expect(g.ownsCamera).toBe(true)
    g.cancel()
    // The same from a connection dot; a mouse has the camera to itself from the press on.
    expect(createConnectGesture(press(80, 0, {}, 'touch'), { nodeId: 'a', side: 'e' }).ownsCamera).toBe(false)
    expect(start().ownsCamera).toBe(true)
  })

  it('after a first tap, the finger that comes next has the camera to itself', () => {
    const g = createConnectGesture(press(0, 0, {}, 'touch'), { nodeId: 'a', side: null })
    expect(g.release(at(0, 0))).toBe('pending')
    g.press?.(1, at(300, 5))
    expect(g.ownsCamera).toBe(true)
    expect(g.release(at(300, 5))).toBe('done')
    expect(Object.values(doc().edges).some((e) => e.source.nodeId === 'a' && e.target.nodeId === 'b' && e.id !== 'ab')).toBe(true)
  })

  it('a drag that ends on empty space adds nothing', () => {
    const g = start()
    g.move(at(200, 300))
    expect(g.release(at(200, 300))).toBe('done')
    expect(Object.keys(doc().nodes)).toHaveLength(3)
    expect(Object.keys(doc().edges)).toHaveLength(1)
  })

  it('click, then click: the connection waits with the pointer up and follows it', () => {
    const g = start()
    expect(g.release(at(1, 0))).toBe('pending')
    expect(g.pending).toBe(true)
    g.move(at(300, 5))
    expect(useVisuals.getState().connection?.targetId).toBe('b')
    g.press?.(1, at(300, 5))
    expect(g.pending).toBe(false)
    expect(g.release(at(300, 5))).toBe('done')
    expect(Object.keys(doc().edges)).toHaveLength(2)
    expect(useVisuals.getState().connection).toBeNull()
  })

  /** The first click, on 'a', is done: the tool waits for the second with the pointer up. */
  const clicked = () => {
    const g = start()
    g.release(at(0, 0))
    return g
  }
  /** The connectors from 'a' to itself. */
  const loopsOnA = () => Object.values(doc().edges).filter((edge) => edge.source.nodeId === 'a' && edge.target.nodeId === 'a')
  const RIGHT_DOT_LOOP = { source: { nodeId: 'a', side: 'e' }, target: { nodeId: 'a', side: 'auto' } }

  it('a second click on empty space calls it off', () => {
    const g = clicked()
    g.press?.(1, at(200, 300))
    expect(g.release(at(200, 300))).toBe('done')
    expect(Object.keys(doc().edges)).toEqual(['ab'])
    expect(history()).toBe(0)
  })

  it('a second click on the same shape makes a loop out of its right side: selected, the tool still in hand, one undo step', () => {
    vi.mocked(dotWasPulled).mockClear()
    const g = clicked()
    // While the pointer waits over the shape, the shape is the target and the loop is drawn as it will be.
    g.move(at(5, 5))
    const waiting = useVisuals.getState()
    expect(waiting.connection).toMatchObject({ sourceId: 'a', targetId: 'a', onEdge: false })
    expect(waiting.pulled?.edge).toMatchObject(RIGHT_DOT_LOOP)
    expect(waiting.connection?.to).toEqual(waiting.pulled?.route.points[waiting.pulled.route.points.length - 1])
    g.press?.(1, at(5, 5))
    expect(g.release(at(5, 5))).toBe('done')
    const [id] = useUI.getState().selection.edgeIds
    expect(doc().edges[id]).toMatchObject(RIGHT_DOT_LOOP)
    expect(useUI.getState().selection).toEqual({ nodeIds: [], edgeIds: [id] })
    expect(Object.keys(doc().nodes)).toHaveLength(3)
    expect(useVisuals.getState()).toMatchObject({ connection: null, pulled: null })
    expect(useUI.getState().tool).toBe('connect')
    // It began on no dot: it is not counted as a pull.
    expect(dotWasPulled).not.toHaveBeenCalled()
    expect(history()).toBe(1)
    useDoc.getState().undo()
    expect(Object.keys(doc().edges)).toEqual(['ab'])
    useDoc.getState().redo()
    expect(loopsOnA().map((edge) => edge.id)).toEqual([id])
  })

  it('the loop of the second click is, to the letter, the loop a pull out of the right dot makes, and the one made with no pointer', () => {
    const second = clicked()
    second.press?.(1, at(5, 5))
    second.release(at(5, 5))
    const [byTool] = loopsOnA()
    useDoc.getState().undo()
    const pull = createConnectGesture(press(90, 0), { nodeId: 'a', side: 'e' })
    pull.move(at(200, 120))
    pull.move(at(10, 5))
    pull.release(at(10, 5))
    const [byPull] = loopsOnA()
    useDoc.getState().undo()
    const made = connectToItself('a')!
    const byKeys = doc().edges[made]
    expect(byPull).toMatchObject(RIGHT_DOT_LOOP)
    expect({ ...byTool, id: byPull.id }).toEqual(byPull)
    expect({ ...byKeys, id: byPull.id }).toEqual(byPull)
    expect(useUI.getState().selection).toEqual({ nodeIds: [], edgeIds: [byKeys.id] })
  })

  it('a press with the tool that is dragged and let go back on its own shape makes nothing, as before', () => {
    const g = start()
    g.move(at(150, 5))
    g.move(at(5, 5))
    expect(useVisuals.getState()).toMatchObject({ pulled: null, connection: { targetId: null } })
    expect(g.release(at(5, 5))).toBe('done')
    expect(Object.keys(doc().edges)).toEqual(['ab'])
  })

  it('a zone takes no loop from the tool: a second click on the zone it began on calls it off, as before', () => {
    load([{ id: 'zone', kind: 'zone', x: 0, z: 0, size: { width: 400, depth: 300 } }, { id: 'out', x: 500, z: 0 }])
    useUI.setState({ tool: 'connect' })
    const g = createConnectGesture(press(100, 60), { nodeId: 'zone', side: null })
    g.release(at(100, 60))
    g.move(at(110, 70))
    expect(useVisuals.getState()).toMatchObject({ pulled: null, connection: { targetId: null } })
    g.press?.(1, at(110, 70))
    expect(g.release(at(110, 70))).toBe('done')
    expect(doc().edges).toEqual({})
    expect(history()).toBe(0)
  })

  it('keeps both ends automatic wherever on the other shape it is let go', () => {
    const g = start()
    g.move(at(224, 20))
    g.release(at(224, 20))
    const edge = Object.values(doc().edges).find((e) => e.id !== 'ab')
    expect(edge).toMatchObject({ source: { nodeId: 'a', side: 'auto' }, target: { nodeId: 'b', side: 'auto' } })
  })

  it('does not reach a shape that is not shown', () => {
    useUI.getState().showOnly(['a', 'c'])
    const g = start()
    g.move(at(300, 5))
    expect(useVisuals.getState().connection?.targetId).toBeNull()
    g.cancel()
    useUI.getState().showOnly(null)
  })

  it('can connect to a zone', () => {
    load([...ROW, { id: 'zone', kind: 'zone', x: 300, z: 400, size: { width: 400, depth: 300 } }])
    const g = start()
    g.move(at(300, 400))
    g.release(at(300, 400))
    expect(Object.values(doc().edges).some((e) => e.target.nodeId === 'zone')).toBe(true)
  })

  it('of zones that lie in each other it connects to the inner one under the pointer, whichever was made first', () => {
    const outer: NodeSpec = { id: 'outer', kind: 'zone', x: 300, z: 400, size: { width: 500, depth: 400 } }
    const inner: NodeSpec = { id: 'inner', kind: 'zone', x: 300, z: 400, size: { width: 200, depth: 150 } }
    for (const zones of [[outer, inner], [inner, outer]]) {
      load([...ROW, ...zones])
      const g = start()
      g.move(at(300, 400))
      g.release(at(300, 400))
      expect(Object.values(doc().edges).map((edge) => edge.target.nodeId)).toEqual(['inner'])
    }
  })

  it('from a shape onto the zone it stands in it still connects: the tool looks through no zone', () => {
    load([{ id: 'zone', kind: 'zone', x: 0, z: 0, size: { width: 600, depth: 400 } }, { id: 'a', x: 0, z: 0 }])
    const g = start()
    g.move(at(-250, -150))
    g.release(at(-250, -150))
    expect(Object.values(doc().edges).map((edge) => [edge.source.nodeId, edge.target.nodeId])).toEqual([['a', 'zone']])
  })

  it('looks through a shape on an inert layer to the one underneath', () => {
    // 'up' sits right over 'b', one layer up: out of focus, the connection lands on 'b'.
    load([...ROW, { id: 'up', x: 300, z: 0, layerId: 'upper' }])
    const over = start()
    over.move(at(300, 5))
    expect(useVisuals.getState().connection?.targetId).toBe('up')
    over.cancel()
    useUI.getState().setFocusLayers(['base'])
    const through = start()
    through.move(at(300, 5))
    expect(useVisuals.getState().connection?.targetId).toBe('b')
    through.release(at(300, 5))
    expect(Object.values(doc().edges).some((e) => e.source.nodeId === 'a' && e.target.nodeId === 'b' && e.id !== 'ab')).toBe(true)
  })
})

/* ----------------------------------------------------------------- place */

describe('the place tool', () => {
  it('drops the armed shape where the pointer is released, snapped, selects it and goes back to Select', () => {
    useUI.getState().startPlacing({ kind: 'hexagon' })
    const g = createPlaceGesture(press(400, 300))
    g.move(at(447, 333))
    expect(g.release(at(447, 333))).toBe('done')
    const [id] = selected()
    expect(doc().nodes[id]).toMatchObject({ kind: 'hexagon', layerId: 'base', position: { x: 440, z: 340 } })
    expect(useUI.getState().tool).toBe('select')
    expect(history()).toBe(1)
  })

  it('opens the dropped shape for typing, so the name typed next goes into it', () => {
    for (const spec of [{ kind: 'roundedBox' }, { kind: 'diamond' }, { kind: 'zone' }, { concept: 'database' }] as const) {
      useUI.getState().startPlacing(spec)
      createPlaceGesture(press(400, 300)).release(at(400, 300))
      expect(useUI.getState().editing).toEqual({ type: 'node', id: selected()[0] })
      useUI.getState().setEditing(null)
    }
  })

  it('a picture carries no text: it is dropped and selected, nothing more', () => {
    useUI.getState().startPlacing({ imageSrc: 'data:image/png;base64,AAAA' })
    createPlaceGesture(press(400, 300)).release(at(400, 300))
    expect(doc().nodes[selected()[0]].kind).toBe('image')
    expect(useUI.getState().editing).toBeNull()
  })

  it('Shift keeps the shape armed for another, and opens none of them', () => {
    useUI.getState().startPlacing({ kind: 'box' })
    createPlaceGesture(press(400, 300)).release(at(400, 300, { shift: true }))
    expect(useUI.getState().tool).toBe('place')
    expect(useUI.getState().placing).toEqual({ kind: 'box' })
    expect(useUI.getState().editing).toBeNull()
    createPlaceGesture(press(600, 300)).release(at(600, 300, { shift: true }))
    expect(Object.keys(doc().nodes)).toHaveLength(5)
    expect(useUI.getState().editing).toBeNull()
  })

  it('a shape armed to stay is dropped on every plain release, and opens none of them', () => {
    const spec = { concept: 'database' }
    useUI.getState().startPlacing(spec)
    keepArmed(spec)
    createPlaceGesture(press(400, 300)).release(at(400, 300))
    createPlaceGesture(press(600, 300)).release(at(600, 300))
    expect(Object.keys(doc().nodes)).toHaveLength(5)
    expect(useUI.getState().tool).toBe('place')
    expect(useUI.getState().placing).toBe(spec)
    expect(useUI.getState().editing).toBeNull()
    // Each drop is an undo step of its own.
    expect(history()).toBe(2)
  })

  it('a shape whose spec says to keep it armed is dropped on every plain release too', () => {
    useUI.getState().startPlacing({ kind: 'hexagon', keep: true })
    createPlaceGesture(press(400, 300)).release(at(400, 300))
    createPlaceGesture(press(600, 300)).release(at(600, 300))
    expect(Object.keys(doc().nodes)).toHaveLength(5)
    expect(useUI.getState().tool).toBe('place')
    expect(useUI.getState().editing).toBeNull()
    useUI.getState().setTool('select')
    useUI.getState().startPlacing({ kind: 'hexagon' })
    createPlaceGesture(press(400, 500)).release(at(400, 500))
    expect(useUI.getState().tool).toBe('select')
  })

  it('a shape armed to stay that is for writing in still opens, as it does with Shift held', () => {
    const spec = { kind: 'note' } as const
    useUI.getState().startPlacing(spec)
    keepArmed(spec)
    createPlaceGesture(press(400, 300)).release(at(400, 300))
    expect(useUI.getState().tool).toBe('place')
    expect(useUI.getState().editing).toEqual({ type: 'node', id: selected()[0] })
  })

  it('the same shape armed again without being kept goes back to Select after one drop', () => {
    const kept = { kind: 'box' } as const
    useUI.getState().startPlacing(kept)
    keepArmed(kept)
    useUI.getState().setTool('select')
    useUI.getState().startPlacing({ kind: 'box' })
    createPlaceGesture(press(400, 300)).release(at(400, 300))
    expect(useUI.getState().tool).toBe('select')
  })

  it('drops onto the active layer, with the settings of a concept', () => {
    useUI.setState({ activeLayerId: 'upper' })
    useUI.getState().startPlacing({ concept: 'database' })
    createPlaceGesture(press(100, 100)).release(at(100, 100))
    expect(doc().nodes[selected()[0]]).toMatchObject({ kind: 'cylinder', concept: 'database', layerId: 'upper', label: 'Database' })
  })

  it('opens free text and sticky notes for typing straight away', () => {
    for (const kind of ['text', 'note'] as const) {
      useUI.getState().startPlacing({ kind })
      createPlaceGesture(press(100, 500)).release(at(100, 500))
      expect(useUI.getState().editing).toEqual({ type: 'node', id: selected()[0] })
      useUI.getState().setEditing(null)
    }
  })

  it('refuses, and says why, when the active layer is locked', () => {
    useDoc.getState().updateLayer('base', { locked: true })
    useUI.getState().startPlacing({ kind: 'box' })
    createPlaceGesture(press(400, 300)).release(at(400, 300))
    expect(Object.keys(doc().nodes)).toHaveLength(3)
    expect(useUI.getState().toasts.at(-1)?.message).toMatch(/locked/)
  })

  it('Mod drops without snapping', () => {
    useUI.getState().startPlacing({ kind: 'box' })
    createPlaceGesture(press(400, 300)).release(at(447.3, 333.8, { mod: true }))
    expect(doc().nodes[selected()[0]].position).toEqual({ x: 447, z: 334 })
  })
})

/* --------------------------------------------------- artwork and themes */

/** The example artwork, 96 × 96: a body low in the picture, an antenna standing up from the middle of its top. */
const ROBOT = readFileSync(fileURLToPath(new URL('../../../art/testing/robot.svg', import.meta.url)), 'utf8')

describe('shape themes and shapes made of artwork', () => {
  beforeEach(() => {
    // A theme that draws two concepts with artwork and leaves the rest as their basic shapes.
    registerShapeTheme({ id: 'toys', name: 'Toys', description: '' }, { database: ROBOT, 'always-on-agent': ROBOT })
  })

  it('previews and drops an armed concept the way the diagram\'s shape theme draws it', () => {
    useDoc.getState().setShapeTheme('toys')
    useUI.getState().startPlacing({ concept: 'database' })
    // The ghost is drawn from this: the artwork, at the artwork's size, in its colour.
    expect(previewNode({ concept: 'database' })).toMatchObject({
      kind: 'art',
      art: 'toys/database',
      size: { width: 96, depth: 96, height: 24 },
      style: { fill: '#2fc55e' },
    })
    createPlaceGesture(press(400, 300)).release(at(400, 300))
    expect(doc().nodes[selected()[0]]).toMatchObject({
      kind: 'art',
      art: 'toys/database',
      concept: 'database',
      label: 'Database',
      layerId: 'base',
      position: { x: 400, z: 300 },
      size: { width: 96, depth: 96 },
    })
    expect(useUI.getState().tool).toBe('select')
  })

  it('keeps the basic shape for a concept the theme has no artwork for, and for every concept in the classic theme', () => {
    useDoc.getState().setShapeTheme('toys')
    expect(previewNode({ concept: 'queue' })).toMatchObject({ kind: 'pipe' })
    useUI.getState().startPlacing({ concept: 'queue' })
    createPlaceGesture(press(400, 300)).release(at(400, 300))
    expect(doc().nodes[selected()[0]]).toMatchObject({ kind: 'pipe', concept: 'queue' })

    useDoc.getState().setShapeTheme('classic')
    expect(previewNode({ concept: 'database' })).toMatchObject({ kind: 'cylinder' })
    expect(previewNode({ concept: 'database' }).art).toBeUndefined()
    // A basic shape armed by kind is that shape in any theme.
    expect(previewNode({ kind: 'cylinder' }, 'toys')).toMatchObject({ kind: 'cylinder' })
  })

  it('a connection dropped on empty space from a themed concept offers another of the same concept first', () => {
    load([{ id: 'db', concept: 'database', theme: 'toys', x: 0, z: 0, label: 'Orders' }])
    useDoc.getState().setShapeTheme('toys')
    useDoc.getState().updateNode('db', { style: { fill: '#ff0000' }, size: { width: 120, depth: 120 } })
    const g = createConnectGesture(press(60, 0), { nodeId: 'db', side: 'e' })
    g.move(at(400, 200))
    g.release(at(400, 200))
    landSameAgain(waitingPull()!)
    const [id] = selected()
    const made = doc().nodes[id]
    expect(made).toMatchObject({
      kind: 'art',
      art: 'toys/database',
      concept: 'database',
      // What the concept is called, not what the source says; the look the source was given.
      label: 'Database',
      size: { width: 120, depth: 120 },
      style: { fill: '#ff0000' },
      position: { x: 400, z: 200 },
    })
    expect(made.artSvg).toBeUndefined()
    expect(Object.values(doc().edges).find((e) => e.target.nodeId === id)).toMatchObject({ source: { nodeId: 'db', side: 'e' } })
    expect(useUI.getState().editing).toEqual({ type: 'node', id })

    // Both are the same concept in the same theme, so a change of theme re-skins both alike.
    useDoc.getState().setShapeTheme('classic')
    expect(doc().nodes.db.kind).toBe('cylinder')
    expect(doc().nodes[id]).toMatchObject({ kind: 'cylinder', concept: 'database' })
    expect(doc().nodes[id].art).toBeUndefined()
  })

  it('…and from a shape with artwork of its own, one made of the same artwork', () => {
    load([{ id: 'bot', artSvg: ROBOT, x: 0, z: 0, label: 'Robbie' }])
    const g = createConnectGesture(press(40, 0), { nodeId: 'bot', side: 's' })
    // A click on the dot: the new shape goes beside the source.
    g.release(at(40, 0))
    const [id] = selected()
    const made = doc().nodes[id]
    expect(made).toMatchObject({ kind: 'art', artSvg: ROBOT, label: '', size: doc().nodes.bot.size })
    expect(made.art).toBeUndefined()
    expect(made.concept).toBeUndefined()
    expect(made.position.x).toBe(0)
    expect(made.position.z).toBeGreaterThan(96)
  })

  it('a connection lands on a shape made of artwork by the outline around its picture', () => {
    load([
      { id: 'a', x: 0, z: 0 },
      { id: 'bot', artSvg: ROBOT, x: 400, z: 300 },
    ])
    const g = createConnectGesture(press(90, 0), { nodeId: 'a', side: 'e' })
    // In the empty corner of the picture, beside the antenna: not on the shape.
    g.move(at(360, 260))
    expect(useVisuals.getState().connection?.targetId).toBeNull()
    g.move(at(400, 320))
    const onto = useVisuals.getState().connection
    expect(onto?.targetId).toBe('bot')
    // The line stops at the picture's outline (the body ends about 37 from the middle), not at its frame.
    expect(Math.hypot((onto?.to.x ?? 0) - 400, (onto?.to.z ?? 0) - 300)).toBeLessThan(47)
    g.release(at(400, 320))
    expect(Object.values(doc().edges).some((e) => e.source.nodeId === 'a' && e.target.nodeId === 'bot')).toBe(true)
  })

  it('the marquee catches shapes made of artwork like any other', () => {
    load([
      { id: 'bot', artSvg: ROBOT, x: 400, z: 300 },
      { id: 'far', x: 900, z: 900 },
    ])
    const g = createMarqueeGesture(press(300, 200))
    g.move(at(380, 280))
    expect(selected()).toEqual(['bot'])
    g.release(at(380, 280))
    expect(selected()).toEqual(['bot'])
  })

  it('moving a shape made of artwork snaps and undoes like any other', () => {
    load([{ id: 'bot', artSvg: ROBOT, x: 400, z: 300 }])
    const g = createMoveGesture(press(400, 310), 'bot', 30)
    g.move(at(447, 371))
    expect(pos('bot')).toEqual({ x: 440, z: 360 })
    g.release(at(447, 371))
    expect(history()).toBe(1)
  })
})

/* ---------------------------------------------------------------- reveal */

describe('a layer that is waiting to be revealed', () => {
  /** Looking straight down from far above with the reveal on: only the top layer is shown. */
  const zoomedOut = () => {
    stepDive(doc(), { y: 6000, forwardY: -1 }, { dive: false, reveal: true }, 10)
    useUI.getState().setGhostLayers(['base'])
  }
  afterEach(() => resetDive())

  it('takes no new shapes, and says why: a shape dropped on it would not be drawn', () => {
    load([...ROW, { id: 'up', x: 300, z: 300, layerId: 'upper' }])
    zoomedOut()
    // Made active again from the layers panel, after the editor had moved on to the layer that is in view.
    useUI.setState({ activeLayerId: 'base' })
    useUI.getState().startPlacing({ kind: 'box' })
    createPlaceGesture(press(400, 300)).release(at(400, 300))
    expect(Object.keys(doc().nodes)).toHaveLength(4)
    expect(useUI.getState().toasts.at(-1)?.message).toMatch(/^Layer 1 has not come into view yet\. Zoom in until it appears/)
    expect(useUI.getState().tool).toBe('place')
  })

  it('leaves the layer that is in view to work on as ever', () => {
    load([...ROW, { id: 'up', x: 300, z: 300, layerId: 'upper' }])
    zoomedOut()
    useUI.setState({ activeLayerId: 'upper' })
    useUI.getState().startPlacing({ kind: 'box' })
    createPlaceGesture(press(400, 300)).release(at(400, 300))
    expect(doc().nodes[selected()[0]]).toMatchObject({ kind: 'box', layerId: 'upper' })
  })

  it('has nothing on it that a connection can land on or a marquee can catch', () => {
    load([{ id: 'up', x: 0, z: 300, layerId: 'upper' }, ...ROW])
    zoomedOut()
    const g = createConnectGesture(press(0, 340), { nodeId: 'up', side: 's' })
    g.move(at(300, 0))
    expect(useVisuals.getState().connection?.targetId).toBeNull()
    g.cancel()
    const m = createMarqueeGesture(press(-200, -200))
    m.move(at(700, 500))
    expect(selected()).toEqual(['up'])
    m.cancel()
  })

  it('takes shapes again once the reveal has let it through', () => {
    load([...ROW, { id: 'up', x: 300, z: 300, layerId: 'upper' }])
    zoomedOut()
    // Zoomed all the way in on the top layer: the one below has appeared.
    stepDive(doc(), { y: 260, forwardY: -1 }, { dive: false, reveal: true }, 10)
    useUI.getState().setGhostLayers([])
    useUI.setState({ activeLayerId: 'base' })
    useUI.getState().startPlacing({ kind: 'box' })
    createPlaceGesture(press(400, 300)).release(at(400, 300))
    expect(doc().nodes[selected()[0]]).toMatchObject({ kind: 'box', layerId: 'base' })
  })
})

/* ---------------------------------------------------------------- groups */

describe('shapes of one group', () => {
  /** a, b and c in a row are made one group; d stands apart and is in none. */
  const FIELD: NodeSpec[] = [
    { id: 'a', x: 0, z: 0 },
    { id: 'b', x: 300, z: 0 },
    { id: 'c', x: 600, z: 0 },
    { id: 'd', x: 1200, z: 600 },
  ]
  const C_LOCKED: NodeSpec[] = [FIELD[0], FIELD[1], { ...FIELD[2], locked: true }, FIELD[3]]

  function loadGroup(nodes: NodeSpec[] = FIELD): void {
    load(nodes, [['ab', 'a', 'b']])
    const grouped = structuredClone(doc())
    group(grouped, ['a', 'b', 'c'], 'u1')
    useDoc.getState().setDocument(grouped)
  }

  /** The shapes of every selection that was written while `act` ran, each sorted. */
  function written(act: () => void): ID[][] {
    const seen: ID[][] = []
    const stop = useUI.subscribe((now, was) => {
      if (now.selection !== was.selection) seen.push([...now.selection.nodeIds].sort())
    })
    act()
    stop()
    return seen
  }

  const places = () => ['a', 'b', 'c', 'd'].map((id) => pos(id))
  const AT_REST = [{ x: 0, z: 0 }, { x: 300, z: 0 }, { x: 600, z: 0 }, { x: 1200, z: 600 }]

  beforeEach(() => loadGroup())

  it('a press on one selects them all at once, the pressed one last, and a drag moves them all as one undo step', () => {
    const g = createMoveGesture(press(300, 0), 'b', null)
    expect(selected()).toEqual(['a', 'c', 'b'])
    g.move(at(340, 60))
    g.release(at(340, 60))
    expect(places()).toEqual([{ x: 40, z: 60 }, { x: 340, z: 60 }, { x: 640, z: 60 }, { x: 1200, z: 600 }])
    expect(history()).toBe(1)
    useDoc.getState().undo()
    expect(places()).toEqual(AT_REST)
  })

  it('a click again on one of them selects that one alone, and a drag then moves it alone', () => {
    createMoveGesture(press(300, 0), 'b', null).release(at(300, 0))
    const again = createMoveGesture(press(300, 0), 'b', null)
    expect(selected()).toEqual(['a', 'c', 'b'])
    again.release(at(300, 0))
    expect(selected()).toEqual(['b'])
    const g = createMoveGesture(press(300, 0), 'b', null)
    g.move(at(340, 60))
    g.release(at(340, 60))
    expect(places()).toEqual([{ x: 0, z: 0 }, { x: 340, z: 60 }, { x: 600, z: 0 }, { x: 1200, z: 600 }])
  })

  it('a click on another of them then selects that other one', () => {
    select(['b'])
    createMoveGesture(press(600, 0), 'c', null).release(at(600, 0))
    expect(selected()).toEqual(['c'])
  })

  it('with the group and a shape outside it selected, a click on one of the group selects the group', () => {
    select(['a', 'b', 'c', 'd'])
    const g = createMoveGesture(press(0, 0), 'a', null)
    expect(selected()).toEqual(['a', 'b', 'c', 'd'])
    g.release(at(0, 0))
    expect(selected()).toEqual(['b', 'c', 'a'])
  })

  it('selected connectors do not count: a click on one of the group selected whole selects that one', () => {
    select(['a', 'b', 'c'], ['ab'])
    createMoveGesture(press(0, 0), 'a', null).release(at(0, 0))
    expect(useUI.getState().selection).toEqual({ nodeIds: ['a'], edgeIds: [] })
  })

  it('Shift and a press on one adds the whole group to what is selected, to a part of it too', () => {
    select(['d'])
    createMoveGesture(press(300, 0, { shift: true }), 'b', null).release(at(300, 0, { shift: true }))
    expect(selected()).toEqual(['d', 'a', 'c', 'b'])
    select(['d', 'a'])
    createMoveGesture(press(300, 0, { shift: true }), 'b', null).release(at(300, 0, { shift: true }))
    expect(selected()).toEqual(['d', 'a', 'c', 'b'])
  })

  it('Shift and a click on a selected one takes that one shape off, whatever else is selected', () => {
    select(['a', 'b', 'c', 'd'])
    createMoveGesture(press(0, 0, { shift: true }), 'a', null).release(at(0, 0, { shift: true }))
    expect(selected()).toEqual(['b', 'c', 'd'])
  })

  it('one that "show only" keeps off the stage is not selected with its group, and stays behind in a drag when it is selected all the same', () => {
    useUI.getState().showOnly(['a', 'b', 'd'])
    createMoveGesture(press(0, 0), 'a', null).release(at(0, 0))
    expect(selected()).toEqual(['b', 'a'])
    select(['a', 'b', 'c'])
    const g = createMoveGesture(press(0, 0), 'a', null)
    g.move(at(40, 60))
    g.release(at(40, 60))
    expect(places()).toEqual([{ x: 40, z: 60 }, { x: 340, z: 60 }, { x: 600, z: 0 }, { x: 1200, z: 600 }])
  })

  it('a locked one is selected with its group and stays where it is in a drag', () => {
    loadGroup(C_LOCKED)
    const g = createMoveGesture(press(0, 0), 'a', null)
    expect(selected()).toEqual(['b', 'c', 'a'])
    g.move(at(40, 60))
    g.release(at(40, 60))
    expect(places()).toEqual([{ x: 40, z: 60 }, { x: 340, z: 60 }, { x: 600, z: 0 }, { x: 1200, z: 600 }])
  })

  it('the box over a part of the group selects all of it in the frame that catches one, and none of it once it is drawn back', () => {
    const g = createMarqueeGesture(press(-100, -60))
    const frames = written(() => {
      g.move(at(-90, -50))
      g.move(at(20, 60))
      g.move(at(400, 60))
      g.move(at(-90, -50))
      g.release(at(-90, -50))
    })
    // Over a alone; over a, b and the connector between them; back off them all. Never a part of the group.
    expect(frames).toEqual([['a', 'b', 'c'], ['a', 'b', 'c'], []])
  })

  it('a locked shape of the group stays out of the box', () => {
    loadGroup(C_LOCKED)
    const g = createMarqueeGesture(press(-100, -60))
    g.move(at(20, 60))
    expect(selected()).toEqual(['a', 'b'])
    g.release(at(20, 60))
  })

  it('Shift and the box add the whole group to what was selected before', () => {
    select(['d'])
    const g = createMarqueeGesture(press(-100, -60, { shift: true }))
    g.move(at(20, 60))
    expect(selected()).toEqual(['d', 'a', 'b', 'c'])
    g.release(at(20, 60))
  })
})

describe('in a drawing with no group', () => {
  it('a press, a click, Shift and the box select what they selected before there were groups', () => {
    createMoveGesture(press(300, 0), 'b', null).release(at(300, 0))
    expect(selected()).toEqual(['b'])
    createMoveGesture(press(0, 0, { shift: true }), 'a', null).release(at(0, 0, { shift: true }))
    expect(selected()).toEqual(['b', 'a'])
    select(['a', 'b'], ['ab'])
    createMoveGesture(press(0, 0), 'a', null).release(at(0, 0))
    expect(useUI.getState().selection).toEqual({ nodeIds: ['a'], edgeIds: [] })
    const box = createMarqueeGesture(press(-100, -60))
    box.move(at(400, 60))
    box.release(at(400, 60))
    expect(useUI.getState().selection).toEqual({ nodeIds: ['a', 'b'], edgeIds: ['ab'] })
  })
})

describe('dragging a shape that the stage draws at a place that it says of a later phase', () => {
  const REVIEW = FIXTURE_MOVED.shape
  const REFUSED = 'From “Pilot” on this shape stands in another place. Show an earlier phase to move it.'
  const said = (): string[] => useUI.getState().toasts.map((toast) => toast.message)
  const hold = (phase: ID | null): void => useUI.getState().holdPhase(phase === null ? null : { phase, ...thereIn(doc(), phase, null) })
  const drag = (mods: Partial<Mods> = {}): void => {
    const { x, z } = pos(REVIEW)
    const g = createMoveGesture(press(x, z, mods), REVIEW, null)
    g.move(at(x + 60, z + 40, mods))
    g.move(at(x + 80, z + 40, mods))
    g.release(at(x + 80, z + 40, mods))
  }
  beforeEach(() => {
    useDoc.getState().setDocument(phasesFixtureMoved())
    useUI.setState({ activeLayerId: doc().groundLayerId })
  })
  afterEach(() => {
    hold(null)
    useDoc.getState().setPhaseForNew(null)
  })

  it('moves it while that phase is shown: it selects the shape, makes one step of Undo and refuses nothing', () => {
    hold(FIXTURE_PHASES.pilot)
    const before = doc()
    drag()
    expect(selected()).toEqual([REVIEW])
    expect(doc()).not.toBe(before)
    expect(history()).toBe(1)
    expect(said()).toEqual([])
  })

  it('lines a dragged shape up with that shape where the phase shown draws it, not where the file has it', () => {
    const fixture = phasesFixtureMoved()
    fixture.settings.snapToGrid = false
    useDoc.getState().setDocument(fixture)
    hold(FIXTURE_PHASES.pilot)
    const { x, z } = pos('n_build')
    const drawnAt = FIXTURE_MOVED.later[0].position.z
    const g = createMoveGesture(press(x, z), 'n_build', null)
    g.move(at(x + 30, drawnAt - 3))
    g.release(at(x + 30, drawnAt - 3))
    expect(pos('n_build').z).toBe(drawnAt)
  })

  it('moves it with an earlier phase shown, in one step of Undo', () => {
    hold(FIXTURE_PHASES.today)
    const start = { ...pos(REVIEW) }
    drag()
    expect(pos(REVIEW)).not.toEqual(start)
    expect(history()).toBe(1)
    expect(said()).not.toContain(REFUSED)
  })

  it('with the key that copies held, makes a copy that stands at that place as its own and drags the copy', () => {
    hold(FIXTURE_PHASES.pilot)
    useDoc.getState().setPhaseForNew(FIXTURE_PHASES.pilot)
    const original = doc().nodes[REVIEW]
    drag({ alt: true })
    const [copy] = selected().map((id) => doc().nodes[id])
    expect(copy.id).not.toBe(REVIEW)
    expect(copy).toMatchObject({ phase: FIXTURE_PHASES.pilot, position: { x: FIXTURE_MOVED.later[0].position.x + 80, z: FIXTURE_MOVED.later[0].position.z + 40 } })
    expect(copy.later).toBeUndefined()
    expect(doc().nodes[REVIEW]).toBe(original)
    expect(said()).not.toContain(REFUSED)
  })

  it('with the key that copies held, brought back to where that phase draws it and let go, makes no copy', () => {
    hold(FIXTURE_PHASES.pilot)
    useDoc.getState().setPhaseForNew(FIXTURE_PHASES.pilot)
    const before = doc()
    const { x, z } = FIXTURE_MOVED.later[0].position
    const g = createMoveGesture(press(x, z, { alt: true }), REVIEW, null)
    g.move(at(x + 80, z + 40, { alt: true }))
    expect(Object.keys(doc().nodes)).toHaveLength(Object.keys(before.nodes).length + 1)
    g.move(at(x, z, { alt: true }))
    g.release(at(x, z, { alt: true }))
    expect(doc()).toEqual(before)
    expect([Object.keys(doc().nodes).length, Object.keys(doc().edges).length]).toEqual([Object.keys(before.nodes).length, Object.keys(before.edges).length])
    expect(selected()).toEqual([REVIEW])
    expect(history()).toBe(0)
    expect(said()).toEqual([])
  })

  describe('and a box dragged over the stage', () => {
    const DRAWN = FIXTURE_MOVED.later[0].position
    const asInTheFile = (): { x: number; z: number } => ({ ...pos(REVIEW) })
    /** What a small box around that point of the stage catches. */
    const boxed = ({ x, z }: { x: number; z: number }, reach = 20): { nodeIds: ID[]; edgeIds: ID[] } => {
      const box = createMarqueeGesture(press(x - reach, z - reach))
      box.move(at(x + reach, z + reach))
      box.release(at(x + reach, z + reach))
      return useUI.getState().selection
    }
    /** A connector that ends at that shape and is there from Pilot on, and where its name stands in a drawing. */
    const LINE = 'e_reviewer_agent_review'
    const nameOf = (drawing: ArchDocument): { x: number; z: number } => getRoutes(drawing).get(LINE)!.labelAt

    it('catches the shape where the phase shown draws it, and nothing of it where the file has it', () => {
      hold(FIXTURE_PHASES.pilot)
      expect(boxed(DRAWN).nodeIds).toEqual([REVIEW])
      expect(boxed(asInTheFile())).toEqual({ nodeIds: [], edgeIds: [] })
    })

    it('catches a connector by its name where its line runs in the phase shown', () => {
      hold(FIXTURE_PHASES.pilot)
      const [drawn, inTheFile] = [nameOf(withShapesOnStage(doc())), nameOf(doc())]
      expect(Math.hypot(drawn.x - inTheFile.x, drawn.z - inTheFile.z)).toBeGreaterThan(30)
      expect(boxed(drawn, 10).edgeIds).toEqual([LINE])
      expect(boxed(inTheFile, 10).edgeIds).not.toContain(LINE)
    })

    it.each([
      ['no phase', null],
      ['the first phase', FIXTURE_PHASES.today],
    ])('with %s shown catches it where the file has it, and asks its lines of the very drawing of the store', (_, phase) => {
      hold(phase)
      const asked = vi.spyOn(routing, 'getRoutes')
      expect(boxed(asInTheFile()).nodeIds).toEqual([REVIEW])
      expect(boxed(DRAWN)).toEqual({ nodeIds: [], edgeIds: [] })
      expect(asked.mock.calls.map(([drawing]) => drawing === doc())).toEqual([true, true])
      asked.mockRestore()
    })
  })
})


describe('a drag made with a later phase shown moves the shapes from that phase on', () => {
  const REVIEW = 'n_review'
  const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
  const BY = { x: 37, z: 53 }
  const said = (): string[] => useUI.getState().toasts.map((toast) => toast.message)
  /** Opens a drawing with no snapping to a grid, so that a drag ends where the pointer does. */
  const open = (drawing: ArchDocument, change: (drawing: ArchDocument) => void = () => {}): void => {
    drawing.settings.snapToGrid = false
    change(drawing)
    useDoc.getState().setDocument(drawing)
    useUI.setState({ activeLayerId: doc().groundLayerId, toasts: [] })
  }
  /** Shows a phase as the app does: it holds the stage and is the phase in hand. */
  const show = (phase: ID | null, inHand: ID | null = phase): void => {
    useUI.getState().holdPhase(phase === null ? null : { phase, ...thereIn(doc(), phase, null) })
    useDoc.getState().setPhaseForNew(inHand)
  }
  const drawnAt = (id: ID) => withShapesOnStage(doc()).nodes[id].position
  /** Presses the shape where the stage draws it and drags it over these points, each from where it stood. */
  const dragOver = (id: ID, stops: ReadonlyArray<{ x: number; z: number }>, end: 'release' | 'cancel' | 'hold' = 'release') => {
    const { x, z } = drawnAt(id)
    const g = createMoveGesture(press(x, z), id, null)
    for (const stop of stops) g.move(at(x + stop.x, z + stop.z))
    const last = stops[stops.length - 1]
    if (end === 'release') g.release(at(x + last.x, z + last.z))
    if (end === 'cancel') g.cancel()
    return g
  }
  afterEach(() => show(null))

  it.each([
    ['a drawing in which no shape says a later place, under Pilot', phasesFixture, PILOT, []],
    ['a drawing in which no shape says a later place, under Scale', phasesFixture, SCALE, []],
    ['a shape that stands elsewhere from Pilot on, under Pilot', phasesFixtureMoved, PILOT, []],
    ['a shape that stands elsewhere from Pilot on, under Scale', phasesFixtureMoved, SCALE, []],
    ['a shape of which Scale says its own place, under Pilot', phasesFixtureScaleSays, PILOT, [SCALE]],
  ] as const)('%s: earlier phases draw every shape where they did, the phase shown where the drag left it, a later phase that says its own place keeps it; the file keeps its place and every other shape is the same object', (_name, drawing, phase, keeps) => {
    open(drawing())
    show(phase)
    const was = doc()
    const start = { ...drawnAt(REVIEW) }
    dragOver(REVIEW, [{ x: 20, z: 20 }, BY])
    expect(movedFromPhaseOnBreaks(was, doc(), phase, REVIEW, { x: start.x + BY.x, z: start.z + BY.z }, keeps)).toEqual([])
    expect(history()).toBe(1)
    expect(said()).toEqual([])
  })

  it.each([
    ['the first phase', TODAY, TODAY],
    ['no phase', null, null],
    ['a word that is no phase', null, 'p_none'],
  ] as const)('with %s in hand the drag is the move of the file: the shape stands there in every phase', (_name, shown, inHand) => {
    open(phasesFixture())
    show(shown, inHand)
    const start = { ...pos(REVIEW) }
    dragOver(REVIEW, [BY])
    expect(pos(REVIEW)).toEqual({ x: start.x + BY.x, z: start.z + BY.z })
    expect(Object.values(placesByPhase(doc())).map((places) => places[REVIEW])).toEqual([pos(REVIEW), pos(REVIEW), pos(REVIEW)])
  })

  it('is one step of Undo however many steps it had: Undo gives back the document of before, Redo lays the same text again, and Escape gives back the document of before as the same object', () => {
    open(phasesFixtureMoved())
    show(PILOT)
    const before = doc()
    dragOver(REVIEW, [{ x: 10, z: 0 }, { x: 20, z: 10 }, { x: 30, z: 20 }, BY])
    const moved = doc()
    expect(history()).toBe(1)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
    useDoc.getState().redo()
    expect(JSON.stringify(doc())).toBe(JSON.stringify(moved))
    const redone = doc()
    dragOver(REVIEW, [{ x: 10, z: 0 }, BY], 'cancel')
    expect(doc()).toBe(redone)
    expect(history()).toBe(1)
  })

  it('makes no step of Undo where the pointer comes back to where it pressed before it has moved the shape', () => {
    open(phasesFixtureMoved())
    show(PILOT)
    const before = doc()
    dragOver(REVIEW, [{ x: 0, z: 0 }])
    expect(doc()).toBe(before)
    expect(history()).toBe(0)
  })

  it('interrupted after another drawing came onto the stage, it writes nothing there: a shape that says of a later phase the place where it stands keeps its word, with no step of Undo', () => {
    open(phasesFixtureMoved())
    show(PILOT)
    const g = dragOver(REVIEW, [BY], 'hold')
    const other = phasesFixture()
    other.nodes[REVIEW].later = [{ from: PILOT, position: { ...other.nodes[REVIEW].position } }]
    useDoc.getState().setDocument(other)
    const arrived = doc()
    g.interrupt()
    expect(doc()).toBe(arrived)
    expect(history()).toBe(0)
    expect(useDoc.getState().dirty).toBe(false)
  })

  it('let go on the very place that a later phase says: the file reads back with no repair as the same text and every phase draws the shape there; a drag that passes over that place and ends elsewhere leaves the word of the later phase as it was', () => {
    const onto = { x: SCALE_SAYS.x - phasesFixture().nodes[REVIEW].position.x, z: SCALE_SAYS.z - phasesFixture().nodes[REVIEW].position.z }
    open(phasesFixtureScaleSays())
    show(PILOT)
    const was = doc()
    dragOver(REVIEW, [{ x: 5, z: 5 }, onto])
    expect(readAgain(doc())).toMatchObject(READ_AS_WRITTEN)
    expect(movedFromPhaseOnBreaks(was, doc(), PILOT, REVIEW, SCALE_SAYS)).toEqual([])
    expect(doc().nodes[REVIEW].later).toEqual([{ from: PILOT, position: SCALE_SAYS }])

    open(phasesFixtureScaleSays())
    show(PILOT)
    const word = doc().nodes[REVIEW].later?.[0]
    dragOver(REVIEW, [onto, BY])
    expect(doc().nodes[REVIEW].later?.[1]).toBe(word)
    expect(readAgain(doc())).toMatchObject(READ_AS_WRITTEN)
  })

  /** "Build" to "Review" with one bend point by hand, on which a drag of this far sets "Review". */
  const bent = (drawing: ArchDocument): void => {
    const { x, z } = drawing.nodes[REVIEW].position
    Object.assign(drawing.edges.e_build_review, { routing: 'orthogonal', waypoints: [{ x: x - 120, z: z + 180 }] })
  }
  const ONTO_THE_BEND = { x: -120, z: 180 }

  it('leaves the bend points of the file as they are and says of none that it was given back; with the first phase shown the same drag gives one back and says so', () => {
    open(phasesFixture(), bent)
    show(PILOT)
    const bends = doc().edges.e_build_review.waypoints
    dragOver(REVIEW, [ONTO_THE_BEND])
    expect(doc().edges.e_build_review.waypoints).toBe(bends)
    expect(said()).toEqual([])

    open(phasesFixture(), bent)
    show(TODAY)
    dragOver(REVIEW, [ONTO_THE_BEND])
    expect(said()).toEqual([movedShapeSays(1)])
  })

  it('while the drag is held the lines follow: the route to the moved shape ends on it where the phase shown draws it now', () => {
    open(phasesFixture(), bent)
    show(PILOT)
    dragOver(REVIEW, [{ x: 10, z: 10 }, { x: 60, z: 240 }], 'hold')
    const drawn = withShapesOnStage(doc())
    const end = getRoutes(drawn).get('e_build_review')!.points.at(-1)!
    const { position, size } = drawn.nodes[REVIEW]
    expect(Math.abs(end.x - position.x)).toBeLessThanOrEqual(size.width)
    expect(Math.abs(end.z - position.z)).toBeLessThanOrEqual(size.depth)
    expect(position).toEqual({ x: pos(REVIEW).x + 60, z: pos(REVIEW).z + 240 })
    useDoc.getState().cancel()
  })

  it('a drag of a zone moves it from the phase in hand on and carries what that phase draws in it, in one step of Undo; with the first phase in hand it moves what the stage draws of it in the file', () => {
    for (const phase of [PILOT, SCALE]) {
      open(yardFixture())
      show(phase)
      useUI.getState().select({ nodeIds: [YARD] })
      const was = doc()
      dragOver(YARD, [BY])
      expect(yardCarriedBreaks(was, doc(), phase, BY), phase).toEqual([])
      expect(useDoc.getState().past.length, phase).toBe(1)
      useDoc.getState().undo()
      expect(doc(), phase).toBe(was)
    }
    open(yardFixture())
    show(TODAY)
    useUI.getState().select({ nodeIds: [YARD] })
    const was = doc()
    dragOver(YARD, [BY])
    for (const id of YARD_TODAY) expect(doc().nodes[id], id).toEqual({ ...was.nodes[id], position: { x: was.nodes[id].position.x + BY.x, z: was.nodes[id].position.z + BY.z } })
    for (const id of IN_THE_YARD.filter((one) => !YARD_TODAY.includes(one))) expect(doc().nodes[id], id).toBe(was.nodes[id])
  })

  it('where the stage holds a later phase and none is in hand, a drag that takes a zone along is of every phase: it is refused where the zone, or a shape that rides in it, stands elsewhere', () => {
    const refused = 'From “Pilot” on this shape stands in another place. Show an earlier phase to move it.'
    const zoned = (drawing: ArchDocument): void => {
      const { position } = drawing.nodes[REVIEW]
      drawing.nodes.n_zone = { ...drawing.nodes.n_build, id: 'n_zone', kind: 'zone', concept: undefined, position: { ...position }, size: { width: 400, depth: 400, height: 0 } }
    }
    const elsewhere = (drawing: ArchDocument): void => {
      drawing.nodes[YARD].later = [{ from: PILOT, position: { x: YARD_AT.x + 60, z: YARD_AT.z } }]
    }
    for (const [zone, made] of [['n_zone', () => open(phasesFixtureMoved(), zoned)], [YARD, () => open(yardFixture(), elsewhere)]] as const) {
      made()
      show(PILOT, null)
      useUI.getState().select({ nodeIds: [zone] })
      const before = doc()
      dragOver(zone, [BY])
      expect(doc(), zone).toBe(before)
      expect(said(), zone).toEqual([refused])
    }
  })
})
