// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../../../geometry/routing'
import { createDocument, createNode } from '../../../model/defaults'
import { nodeBaseY } from '../../../model/geometry'
import type { ArchDocument, EdgeItem } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import type { Mods, PointerSample, PressInfo } from '../pointer'
import { useVisuals } from '../visuals'
import { createConnectGesture } from './connect'

/**
 * A new connector pulled out of a dot and let go on the wall of a shape that stands tall, against the real
 * gesture, the real stores and the document's own router. The camera is a stand-in with one pixel per world
 * unit that looks north and down at 45 degrees: the south walls stand before it.
 */
vi.mock('../../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({
    origin: { x, y: (3000 - y) * Math.SQRT1_2, z: (3000 + y) * Math.SQRT1_2 },
    direction: { x: 0, y: -Math.SQRT1_2, z: -Math.SQRT1_2 },
  }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: 2 * y * Math.SQRT1_2 + planeY }),
  worldToScreen: (p: { x: number; y: number; z: number }) => ({ x: p.x, y: (p.z - p.y) * Math.SQRT1_2, behind: false }),
  invalidate: () => {},
}))
vi.mock('../stage', () => ({
  stageOrigin: () => ({ left: 0, top: 0 }),
  isOverStage: () => true,
}))

const at = (x: number, y: number, mods: Partial<Mods> = {}): PointerSample => ({ clientX: x, clientY: y, mods: { shift: false, alt: false, mod: false, ...mods } })
const press = (sample: PointerSample): PressInfo => ({ ...sample, pointerId: 1, pointerType: 'mouse' })

const doc = (): ArchDocument => useDoc.getState().doc
const pulled = () => useVisuals.getState().pulled
const made = (): EdgeItem => doc().edges[useUI.getState().selection.edgeIds[0]]

/** Where a point of the south wall of "tall" is seen: `along` world units from its middle, `height` over its base. */
function onWall(along: number, height: number, mods: Partial<Mods> = {}): PointerSample {
  const node = doc().nodes.tall
  const z = node.position.z + node.size.depth / 2
  return at(node.position.x + along, (z - nodeBaseY(doc(), node) - height) * Math.SQRT1_2, mods)
}

/** The pull out of the east dot of "low", begun on the dot and carried clear of its shape. */
function pull() {
  const low = doc().nodes.low
  const dot = at(low.position.x + low.size.width / 2 + 14, (low.position.z - nodeBaseY(doc(), low) - low.size.height) * Math.SQRT1_2)
  const gesture = createConnectGesture(press(dot), { nodeId: 'low', side: 'e' })
  gesture.move(at(dot.clientX + 60, dot.clientY))
  return gesture
}

beforeEach(() => {
  const drawing = createDocument('Test')
  drawing.settings.shapeTheme = 'classic'
  const layerId = drawing.layers[0].id
  drawing.nodes.low = createNode({ id: 'low', layerId, kind: 'box', x: -400, z: 300 })
  drawing.nodes.tall = createNode({ id: 'tall', layerId, kind: 'box', x: 0, z: 0, size: { width: 200, depth: 120, height: 120 } })
  useDoc.getState().setDocument(drawing)
  useUI.setState({ appMode: 'basic', viewMode: '3d', tool: 'select', placing: null, selection: { nodeIds: [], edgeIds: [] }, activeLayerId: layerId, editing: null, gesture: null, toasts: [] })
  useVisuals.setState({ connection: null, pulled: null, carriedTo: null })
})

describe('a new connector let go on the wall of a shape that stands tall', () => {
  it('is drawn in hand at the height of the pointer, and is made as it was drawn, in one undo step', () => {
    const g = pull()
    g.move(onWall(40, 64))
    const held = pulled()!
    expect(held.edge.target).toMatchObject({ nodeId: 'tall', side: 's', rise: 0.5 })
    const tall = doc().nodes.tall
    expect(held.route.points[held.route.points.length - 1].y).toBeCloseTo(nodeBaseY(doc(), tall) + 60, 5)
    expect(useVisuals.getState().connection?.to.y).toBeCloseTo(nodeBaseY(doc(), tall) + 60, 5)
    expect(Object.keys(doc().edges)).toHaveLength(0)

    const steps = useDoc.getState().past.length
    expect(g.release(onWall(40, 64))).toBe('done')
    expect({ ...made(), id: held.edge.id }).toEqual(held.edge)
    expect(getRoutes(doc()).get(made().id)!.points).toEqual(held.route.points)
    expect(useDoc.getState().past.length).toBe(steps + 1)

    useDoc.getState().undo()
    expect(Object.keys(doc().edges)).toHaveLength(0)
    useDoc.getState().redo()
    expect(Object.values(doc().edges)[0].target).toMatchObject({ nodeId: 'tall', side: 's', rise: 0.5 })
  })

  it('close to the top it stands on the top, with Mod held once the pull has begun at the very height, and near the foot it has no rise', () => {
    const top = pull()
    top.release(onWall(40, 113))
    expect(made().target.rise).toBe(1)

    const free = pull()
    free.release(onWall(40, 64, { mod: true }))
    expect(made().target.rise).toBe(0.533)

    const foot = pull()
    foot.release(onWall(40, 15))
    expect(made().target).toMatchObject({ nodeId: 'tall', side: 's' })
    expect('rise' in made().target).toBe(false)
  })
})
