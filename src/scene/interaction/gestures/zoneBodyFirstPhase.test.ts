// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { endBurst } from '../../../commands/burst'
import { registerAllCommands } from '../../../commands/defs/index'
import { runCommand } from '../../../commands/registry'
import { createDocument, createEdge, createNode } from '../../../model/defaults'
import { thereIn } from '../../../model/phases'
import type { ArchDocument, ID, NodeItem, Phase, Vec2 } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { startPlaneMove } from '../../handles/nodeDrags'
import { comesInLater } from '../../handles/ridersInZone'
import type { Mods } from '../pointer'
import { useVisuals } from '../visuals'
import { createMoveGesture } from './move'

/**
 * A zone that is dragged by its body while the first phase is shown, against a stand-in camera that looks
 * straight down with one pixel per world unit: a pointer at client (x, y) is over the plan's point (x, z = y).
 * The stores, the commands and the handle are the real ones.
 */
vi.mock('../../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  screenToVertical: (_x: number, y: number) => -y,
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
  stageOnPage: () => null,
  invalidate: () => {},
}))
vi.mock('../stage', () => ({ stageOrigin: () => ({ left: 0, top: 0 }), isOverStage: () => true }))
vi.mock('../index', async () => ({ ...(await import('../../../commands/defs/standIns')).interactionStandIn(), interaction: { claimPointer: vi.fn() } }))
vi.mock('../../../export', async () => (await import('../../../commands/defs/standIns')).exportStandIn())
vi.mock('../../../persistence', async () => (await import('../../../commands/defs/standIns')).persistenceStandIn())
// The answer is the real one, and a row can count how often a drag asked for it.
vi.mock('../../handles/ridersInZone', async (original) => {
  const real = await original<typeof import('../../handles/ridersInZone')>()
  return { ...real, comesInLater: vi.fn(real.comesInLater) }
})

beforeAll(() => registerAllCommands())

/*
 * The drawing: a depot with the phases "Now", "Soon" and "Far". In its bay (a zone) stand a cart of "Now", a bin
 * of "Now" that is gone by "Far", a hoist that comes in with "Soon" and a silo that comes in with "Far". Beside
 * the bay stand a gate of "Now" and a shed that comes in with "Soon". One connector with a bend point made by
 * hand runs from the cart to the hoist and one from the hoist to the silo.
 */
const [NOW, SOON, FAR] = ['p_now', 'p_soon', 'p_far']
const PHASES: Phase[] = [{ id: NOW, name: 'Now' }, { id: SOON, name: 'Soon' }, { id: FAR, name: 'Far' }]
const [BAY, CART, BIN, HOIST, SILO, GATE, SHED] = ['n_bay', 'n_cart', 'n_bin', 'n_hoist', 'n_silo', 'n_gate', 'n_shed']
/** The bay and all that the file has in it. */
const IN_THE_BAY: readonly ID[] = [BAY, CART, BIN, HOIST, SILO]
/** What "Now" draws of it. */
const BAY_NOW: readonly ID[] = [BAY, CART, BIN]
const BY: Vec2 = { x: 41, z: 67 }

interface Depot {
  phases?: Phase[]
  /** Whether a shape comes in with a later phase or is gone by one. */
  comeAndGo?: boolean
  /** That many more boxes of the first phase in the bay. */
  crowd?: number
}

function depot({ phases = PHASES, comeAndGo = true, crowd = 0 }: Depot = {}): ArchDocument {
  const doc = createDocument('Depot')
  doc.settings.snapToGrid = false
  doc.phases = phases
  const layerId = 'l_floor'
  doc.layers[0].id = layerId
  doc.groundLayerId = layerId
  const box = (id: ID, x: number, z: number, marks: Partial<NodeItem> = {}): void => {
    doc.nodes[id] = { ...createNode({ id, kind: 'box', layerId, x, z }), ...(comeAndGo ? marks : {}) }
  }
  doc.nodes[BAY] = { ...createNode({ id: BAY, kind: 'zone', layerId, x: 0, z: 0 }), size: { width: 800, depth: 600, height: 4 } }
  box(CART, -250, -150)
  box(BIN, 250, 150, { until: FAR })
  box(HOIST, -50, 150, { phase: SOON })
  box(SILO, 150, -150, { phase: FAR })
  box(GATE, -900, 1300)
  box(SHED, 900, 1700, { phase: SOON })
  for (let i = 0; i < crowd; i++) box(`n_crowd_${i}`, -300 + (i % 20) * 30, -200 + Math.floor(i / 20) * 20)
  for (const [id, from, to, bend] of [['e_cart_hoist', CART, HOIST, { x: -250, z: 150 }], ['e_hoist_silo', HOIST, SILO, { x: 150, z: 150 }]] as const) {
    doc.edges[id] = { ...createEdge({ id, source: from, target: to }), routing: 'orthogonal', waypoints: [{ ...bend }] }
  }
  return doc
}

const doc = () => useDoc.getState().doc
const steps = () => useDoc.getState().past.length
const NO_KEYS: Mods = { shift: false, alt: false, mod: false }

/** Puts a drawing on the stage with those shapes selected and that phase shown, as the app shows it: it holds the stage and is in hand. Null: no phase. */
function open(drawing: ArchDocument, phase: ID | null, picked: readonly ID[] = [BAY]): ArchDocument {
  endBurst()
  useDoc.getState().setDocument(drawing)
  useUI.setState({ tool: 'select', placing: null, selection: { nodeIds: [...picked], edgeIds: [] }, activeLayerId: drawing.groundLayerId, focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null, shownBy: null, viewMode: '2d', editing: null, gesture: null, toasts: [], dialog: null })
  useVisuals.setState({ marquee: null, guides: [], ghost: null, connection: null, dotHostId: null, hotDot: null, carriedTo: null })
  show(phase)
  return doc()
}

function show(phase: ID | null): void {
  useUI.getState().showPhase(phase)
  useUI.getState().holdPhase(phase === null ? null : { phase, ...thereIn(doc(), phase, null) })
  useDoc.getState().setPhaseForNew(phase)
}

/** Drags the bay by its body so far, with those keys held; `held`: the pointer is not let go. */
function dragBay(by: Vec2 = BY, keys: Partial<Mods> = {}, held = false) {
  const { x, z } = doc().nodes[BAY].position
  const sample = (dx: number, dz: number) => ({ clientX: x + dx, clientY: z + dz, mods: { ...NO_KEYS, ...keys } })
  const gesture = createMoveGesture({ ...sample(0, 0), pointerId: 1, pointerType: 'mouse' }, BAY, null)
  gesture.move(sample(by.x / 2, by.z / 2))
  gesture.move(sample(by.x, by.z))
  if (!held) gesture.release(sample(by.x, by.z))
  return gesture
}

/** Moves the selection so far by the square of the handle. */
function squareBy(by: Vec2): void {
  const at = { ...doc().nodes[BAY].position }
  const pointer = (to: Vec2) => ({ bubbles: true, button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: to.x, clientY: to.z })
  const press = { clientX: at.x, clientY: at.z, button: 0, pointerId: 1, pointerType: 'mouse', nativeEvent: new PointerEvent('pointerdown', pointer(at)), stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>
  startPlaneMove(press, useUI.getState().selection.nodeIds, { x: at.x, y: 0, z: at.z })
  const to = { x: at.x + by.x, z: at.z + by.z }
  window.dispatchEvent(new PointerEvent('pointermove', pointer(to)))
  window.dispatchEvent(new PointerEvent('pointerup', pointer(to)))
}

/** Moves the selection that many steps to the right by the arrow key. */
function arrowRight(times: number): void {
  for (let i = 0; i < times; i++) runCommand('edit.nudge.right')
  endBurst()
}

const further = (shape: NodeItem, by: Vec2): NodeItem => ({ ...shape, position: { x: shape.position.x + by.x, z: shape.position.z + by.z } })
/** The shapes that an act left as the same object. */
const stayed = (was: ArchDocument, ids: readonly ID[] = Object.keys(was.nodes)): ID[] => ids.filter((id) => doc().nodes[id] === was.nodes[id])
/** The shapes that an act wrote. */
const moved = (was: ArchDocument): ID[] => Object.keys(was.nodes).filter((id) => doc().nodes[id] !== was.nodes[id])
/** That drawing with these shapes that distance further and the bend points between two of them too. */
function carried(was: ArchDocument, ids: readonly ID[], by: Vec2): Pick<ArchDocument, 'nodes' | 'edges'> {
  const nodes = Object.fromEntries(Object.values(was.nodes).map((shape) => [shape.id, ids.includes(shape.id) ? further(shape, by) : shape]))
  const edges = Object.fromEntries(Object.values(was.edges).map((edge) => {
    const both = ids.includes(edge.source.nodeId) && ids.includes(edge.target.nodeId)
    return [edge.id, both ? { ...edge, waypoints: edge.waypoints?.map((bend) => ({ x: bend.x + by.x, z: bend.z + by.z })) } : edge]
  }))
  return { nodes, edges }
}
const written = (): Pick<ArchDocument, 'nodes' | 'edges'> => ({ nodes: doc().nodes, edges: doc().edges })

afterEach(() => show(null))

describe('a zone dragged by its body with the first phase shown', () => {
  it('takes every shape that the file has in it that distance further, those that come in with a later phase too, and leaves the shape beside it; one Undo gives back the document of before', () => {
    const was = open(depot(), NOW)
    dragBay()
    expect(stayed(was, IN_THE_BAY)).toEqual([])
    expect(written()).toEqual(carried(was, IN_THE_BAY, BY))
    expect(stayed(was, [GATE, SHED])).toEqual([GATE, SHED])
    expect(steps()).toBe(1)
    useDoc.getState().undo()
    expect(doc()).toBe(was)
  })

  it('moves the shapes that the arrow key and the square of the handle move, and leaves the file that the arrow key leaves for the same distance, shape by shape and bend point by bend point', () => {
    const lockedHoist = (): ArchDocument => {
      const drawing = depot()
      drawing.nodes[HOIST].locked = true
      return drawing
    }
    // A bend point beside a shape that moves alone is given back press by press under the keys and once under a drag: where the hoist stays, the shapes alone are held.
    for (const [told, made, rides, bends] of [['all free', depot, IN_THE_BAY, true], ['the hoist locked', lockedHoist, IN_THE_BAY.filter((id) => id !== HOIST), false]] as const) {
      const was = open(made(), NOW)
      arrowRight(40)
      const byKey = { moved: moved(was), file: written() }
      const went = { x: doc().nodes[BAY].position.x - was.nodes[BAY].position.x, z: doc().nodes[BAY].position.z - was.nodes[BAY].position.z }
      expect(Math.abs(went.x) + Math.abs(went.z), told).toBe(40)
      expect(byKey.moved, told).toEqual(Object.keys(was.nodes).filter((id) => rides.includes(id)))

      const again = open(made(), NOW)
      squareBy(went)
      expect(moved(again), `${told}, the square`).toEqual(byKey.moved)

      const third = open(made(), NOW)
      dragBay(went)
      expect(moved(third), `${told}, the body`).toEqual(byKey.moved)
      for (const id of Object.keys(third.nodes)) expect(doc().nodes[id], `${told}, the body, ${id}`).toEqual(byKey.file.nodes[id])
      if (bends) for (const id of Object.keys(third.edges)) expect(doc().edges[id], `${told}, the body, ${id}`).toEqual(byKey.file.edges[id])
    }
  })

  it('asks once in a drag which shapes come in later, with 400 shapes in the zone', () => {
    open(depot({ crowd: 400 }), NOW)
    vi.mocked(comesInLater).mockClear()
    dragBay()
    expect(comesInLater).toHaveBeenCalledTimes(1)
    expect(doc().nodes[HOIST].position).toEqual({ x: -50 + BY.x, z: 150 + BY.z })
  })

  it('judges the guides and the snap by what the stage draws: a shape that comes in later and reaches out of the zone lines up with nothing', () => {
    const drawing = depot()
    drawing.nodes.n_boom = { ...createNode({ id: 'n_boom', kind: 'box', layerId: drawing.layers[0].id, x: 380, z: 0 }), phase: SOON }
    drawing.nodes.n_post = createNode({ id: 'n_post', kind: 'box', layerId: drawing.layers[0].id, x: 700, z: 1000 })
    const was = open(drawing, NOW)
    // The east side of the boom would stand 3 short of the west side of the post.
    const gesture = dragBay({ x: 157, z: 0 }, {}, true)
    expect(useVisuals.getState().guides).toEqual([])
    gesture.release({ clientX: 157, clientY: 0, mods: NO_KEYS })
    expect(doc().nodes[BAY].position).toEqual({ x: 157, z: 0 })
    expect(doc().nodes.n_boom.position).toEqual({ x: was.nodes.n_boom.position.x + 157, z: 0 })
  })
})

describe('a drag of a zone by its body that the first phase shown does not change', () => {
  it.each([
    ['a drawing with no phases', () => depot({ phases: [], comeAndGo: false }), null],
    ['a drawing with one phase', () => depot({ phases: PHASES.slice(0, 1), comeAndGo: false }), NOW],
    ['a drawing whose phases bring no shape in later', () => depot({ comeAndGo: false }), NOW],
    ['no phase shown, which is all phases at once', () => depot(), null],
  ] as const)('%s: all that the file has in the zone goes along and nothing else is written', (_name, made, phase) => {
    const was = open(made(), phase)
    dragBay()
    expect(written()).toEqual(carried(was, IN_THE_BAY, BY))
    expect(stayed(was, [GATE, SHED])).toEqual([GATE, SHED])
    expect(steps()).toBe(1)
  })

  it.each([
    ['Control or Command held', { mod: true }],
    ['Alt held and the zone the whole selection', { alt: true }],
  ] as const)('%s: the zone goes alone', (_name, keys) => {
    const was = open(depot(), NOW)
    dragBay(BY, keys)
    expect(moved(was)).toEqual([BAY])
    expect(doc().nodes[BAY]).toEqual(further(was.nodes[BAY], BY))
  })

  it('a drag that makes copies copies what the stage draws and no shape that comes in later', () => {
    const was = open(depot(), NOW, [BAY, GATE])
    dragBay(BY, { alt: true })
    expect(moved(was)).toEqual([])
    const copies = Object.values(doc().nodes).filter((shape) => !was.nodes[shape.id])
    expect(copies.map((shape) => shape.kind).sort()).toEqual(['box', 'box', 'box', 'zone'])
    expect(copies.filter((shape) => shape.phase !== undefined)).toEqual([])
  })

  it('a selected shape that the stage does not draw stays', () => {
    const was = open(depot(), NOW, [BAY, SILO])
    dragBay()
    expect(stayed(was, [SILO, GATE, SHED])).toEqual([SILO, GATE, SHED])
    for (const id of BAY_NOW) expect(doc().nodes[id], id).toEqual(further(was.nodes[id], BY))
  })

  it('a shape of the first phase that "show only" took off the stage stays', () => {
    const was = open(depot(), NOW)
    useUI.getState().showOnly([BAY, BIN])
    dragBay()
    expect(stayed(was, [CART, GATE, SHED])).toEqual([CART, GATE, SHED])
    for (const id of [BAY, BIN]) expect(doc().nodes[id], id).toEqual(further(was.nodes[id], BY))
  })

  it('a locked shape that comes in later stays', () => {
    const drawing = depot()
    drawing.nodes[SILO].locked = true
    const was = open(drawing, NOW)
    dragBay()
    expect(stayed(was, [SILO])).toEqual([SILO])
    for (const id of BAY_NOW) expect(doc().nodes[id], id).toEqual(further(was.nodes[id], BY))
  })
})
