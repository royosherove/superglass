// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { layoutHomeLoops } from '../../geometry/homeLoopLayout'
import { getRoutes } from '../../geometry/routing'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { homeLoopsOf, putHomeLoop } from '../../model/homeLoop'
import type { ArchDocument, ID, NodeItem, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { HANDLING_SAYS, startEndDrag } from '../handles/edgeDrags'
import { IDLE, useHandleState } from '../handles/handleStore'
import { loopEndPlaces, startLoopEndDrag } from '../handles/loopDrags'
import { sayNamesUnderPoint } from '../names'
import { nameOnStage, outOfName } from '../nodes/labelLayout'
import { shapeForEnd } from './endUnder'
import { createConnectGesture } from './gestures/connect'
import { createHomeLoopGesture } from './gestures/homeLoop'
import type { PointerSample, PressInfo } from './pointer'
import { useVisuals } from './visuals'

/**
 * The end of a line let go on the name of a shape, for every line that is drawn by hand: a connector of the
 * Connector tool, one pulled out of a dot, the end of a connector that is moved, a loop and the end of a loop.
 * The real gestures and stores; the camera is a stand-in that looks straight down with one pixel per world unit.
 *
 * A bicycle shop: "Till" stands alone, and "Repairs" and "Parts" stand in the zone "Workshop". Every name is read on
 * a plate beside its shape, over the ground of the zone.
 */
vi.mock('../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  worldToScreen: (p: Vec3) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('./index', () => ({ interaction: { claimPointer: vi.fn() } }))
vi.mock('./controller', async (original) => ({ ...(await original<typeof import('./controller')>()), claimPointer: vi.fn() }))

type Spot = readonly [x: number, z: number]
/** The middles of the plates that are read, by the shape. */
const PLATES: Record<ID, Spot> = { till: [120, 0], repairs: [520, 0], parts: [520, 200], workshop: [330, -170] }
const GROUND: Spot = [600, 100]
/** The names that stand there only while their shape is pointed at. */
let came: ID[] = []
let takeBack = (): void => {}

const at = ([x, y]: Spot, mod = false): PointerSample => ({ clientX: x, clientY: y, mods: { shift: false, alt: false, mod } })
const press = (spot: Spot, mod = false): PressInfo => ({ ...at(spot, mod), pointerId: 1, pointerType: 'mouse' })

function shop(): ArchDocument {
  const doc = createDocument('Bicycle shop')
  const layerId = doc.layers[0].id
  const box = (id: ID, x: number, z: number): NodeItem => createNode({ id, layerId, kind: 'image', label: id, x, z, size: { width: 100, depth: 60 } })
  for (const node of [box('till', 0, 0), box('repairs', 420, 0), box('parts', 420, 200), createNode({ id: 'workshop', layerId, kind: 'zone', x: 460, z: 60, size: { width: 400, depth: 480 } })]) doc.nodes[node.id] = node
  return doc
}

/** The middle of the name that lies on the layer under a shape. */
function lyingName(id: ID): Spot {
  const name = nameOnStage(doc().nodes[id])!
  const { x, z } = outOfName(name, 0, (name.top + name.bottom) / 2)
  return [x, z]
}

const doc = (): ArchDocument => useDoc.getState().doc
const lines = (): string[] => Object.values(doc().edges).map((edge) => `${edge.source.nodeId}>${edge.target.nodeId}`)
const loops = (): string[] => homeLoopsOf(doc()).map((loop) => `${loop.home}>${loop.end}`)

beforeEach(() => {
  came = []
  useDoc.getState().setDocument(shop())
  useUI.setState({ tool: 'connect', viewMode: '2d', selection: { nodeIds: [], edgeIds: [] }, gesture: null, toasts: [], focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null, pickedHomeLoopId: null })
  useVisuals.setState({ connection: null, pulled: null, carriedTo: null, homeLoopDraft: null })
  useHandleState.setState({ ...IDLE })
  takeBack = sayNamesUnderPoint((spot, answers) => Object.keys(PLATES).find((id) => Math.abs(PLATES[id][0] - spot.x) < 30 && Math.abs(PLATES[id][1] - spot.y) < 8 && answers(id, came.includes(id))) ?? null)
})
afterEach(() => takeBack())

describe('a connector of the Connector tool', () => {
  /** Draws a connector from Till, begun at `from`, to `to`: by a drag, or by two clicks. */
  function draw(to: Spot, by: 'drag' | 'clicks' = 'drag', from: Spot = [0, 0]): ID | null | undefined {
    const gesture = createConnectGesture(press(from), { nodeId: 'till', side: null })
    if (by === 'clicks') gesture.release(at(from))
    gesture.move(at([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]))
    gesture.move(at(to))
    const lit = useVisuals.getState().connection?.targetId
    if (by === 'clicks') gesture.press?.(1, at(to))
    gesture.release(at(to))
    return lit
  }

  it.each(['drag', 'clicks'] as const)('lights the shape whose name the pointer is on and joins it, not the zone behind the name (%s)', (by) => {
    expect(draw(PLATES.repairs, by)).toBe('repairs')
    expect(lines()).toEqual(['till>repairs'])
  })

  it('does so where it began on a name as well', () => {
    expect(draw(PLATES.parts, 'drag', PLATES.till)).toBe('parts')
    expect(lines()).toEqual(['till>parts'])
  })

  it('joins the zone on its empty ground and at its own title', () => {
    draw(GROUND)
    draw(PLATES.workshop)
    expect(lines()).toEqual(['till>workshop', 'till>workshop'])
  })

  it('passes by a name that stands there only while its shape is pointed at', () => {
    came = ['repairs']
    draw(PLATES.repairs)
    expect(lines()).toEqual(['till>workshop'])
  })

  it('joins the selected shape by its name that has moved, where no other shape is under that name', () => {
    came = ['repairs']
    useUI.setState({ selection: { nodeIds: ['repairs'], edgeIds: [] } })
    draw(PLATES.repairs)
    expect(lines()).toEqual(['till>repairs'])
    takeBack()
    takeBack = sayNamesUnderPoint((_, answers) => (answers('repairs', true) ? 'repairs' : null))
    draw([420, 200])
    expect(lines()).toEqual(['till>repairs', 'till>parts'])
  })

  it('joins the shape whose name lies under it on the layer', () => {
    takeBack()
    draw(lyingName('repairs'))
    expect(lines()).toEqual(['till>repairs'])
  })

  it('makes nothing where a first click slips on the name of its own shape', () => {
    const gesture = createConnectGesture(press(PLATES.repairs), { nodeId: 'repairs', side: null })
    const slipped: Spot = [PLATES.repairs[0] + 6, PLATES.repairs[1]]
    gesture.move(at(slipped))
    gesture.release(at(slipped))
    expect(lines()).toEqual([])
  })
})

it('a connector pulled out of a dot joins the shape whose name it is let go on, attached automatically', () => {
  const gesture = createConnectGesture(press([64, 0]), { nodeId: 'till', side: 'e' })
  gesture.move(at([300, 0]))
  gesture.move(at(PLATES.repairs))
  expect(useVisuals.getState().carriedTo).toEqual({ nodeId: 'repairs', dot: null })
  gesture.release(at(PLATES.repairs))
  expect(Object.values(doc().edges).map((edge) => edge.target)).toEqual([{ nodeId: 'repairs', side: 'auto' }])
})

/* ---- the handles: they hear the window */

const grab = (x: number, y: number): ThreeEvent<PointerEvent> => {
  const native = new PointerEvent('pointerdown', { button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y })
  return { clientX: x, clientY: y, button: 0, pointerId: 1, pointerType: 'mouse', ctrlKey: false, nativeEvent: native, stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>
}
function letGoAt([x, y]: Spot): void {
  for (const type of ['pointermove', 'pointerup']) window.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, isPrimary: true, pointerId: 1, clientX: x, clientY: y }))
}

describe('the end of a connector that is moved', () => {
  function carry(to: Spot): void {
    useDoc.getState().setDocument({ ...shop(), edges: { tr: createEdge({ id: 'tr', source: 'till', target: 'repairs' }) } })
    const end = getRoutes(doc()).get('tr')!.points.at(-1)!
    expect(startEndDrag(grab(end.x, end.z), 'tr', 'target')).toBe(true)
    letGoAt(to)
  }

  it('goes to the shape whose name it is let go on, attached automatically', () => {
    carry(PLATES.parts)
    expect(doc().edges.tr.target).toEqual({ nodeId: 'parts', side: 'auto' })
  })

  it('goes back from the name of the shape at its other end, and says that the other end is there', () => {
    carry(PLATES.till)
    expect(lines()).toEqual(['till>repairs'])
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual([HANDLING_SAYS.otherEnd])
  })
})

describe('a loop', () => {
  it('drawn onto the name of a shape ends at that shape', () => {
    const gesture = createHomeLoopGesture(press([64, 0], true), { nodeId: 'till', side: 'e' })
    gesture.move(at([300, 0], true))
    gesture.move(at(PLATES.repairs, true))
    gesture.release(at(PLATES.repairs, true))
    expect(loops()).toEqual(['till>repairs'])
  })

  it('has its end moved to the shape whose name it is let go on', () => {
    const drawing = shop()
    putHomeLoop(drawing, { id: 'round', home: 'till', end: 'repairs', color: '#41e0ff' })
    useDoc.getState().setDocument(drawing)
    useUI.setState({ pickedHomeLoopId: 'round' })
    const { end } = loopEndPlaces(doc(), layoutHomeLoops(doc()).get('round')!, null)!
    startLoopEndDrag(grab(end.x, end.z), 'round', 'end', end)
    letGoAt(PLATES.parts)
    expect(loops()).toEqual(['till>parts'])
  })
})

it('of the names that lie on a layer the one under the pointer has the end, and a zone behind it only where none does', () => {
  takeBack()
  const ray = (x: number, z: number) => ({ origin: { x, y: 5000, z }, direction: { x: 0, y: -1, z: 0 } })
  const under = (x: number, z: number, takes = (_: NodeItem) => true) => shapeForEnd(doc(), ray(x, z), { x, y: z }, takes)?.id ?? null
  expect(under(...lyingName('parts'))).toBe('parts')
  expect(under(...lyingName('parts'), (node) => node.id !== 'parts')).toBe('workshop')
  expect(under(...GROUND)).toBe('workshop')
  expect(under(-400, -400)).toBeNull()
})
