// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { group } from '../../model/group'
import { nodeBaseY, nodeTopY } from '../../model/geometry'
import type { ArchDocument, NodeItem, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { Handles } from './Handles'
import { FRAME, IDLE, useHandleState } from './handleStore'
import { heightOfSeveralAt } from './heightStand'
import { HEIGHT_SIZE, ORDER, SHAFT_RADIUS } from './metrics'
import { centreOfSeveral } from './moveSet'
import { registerHandle, visibleHandles } from './registry'

/**
 * The move arrows of several shapes and the one handle of their heights in the film of a recording that asked to
 * show the tools of the canvas: the real handles in a react-three-fiber scene with no graphics card behind it. The pictures of a film are stood in
 * for by laying what the film lays (the tick, the selection of the picture and its view) straight into the store.
 */
vi.mock('./hover', async (original) => ({ ...(await original<typeof import('./hover')>()), refreshHoverSoon: vi.fn() }))
/** A plate needs a page to stand on: the plates are counted by what each is handed. */
const plates = vi.hoisted(() => ({ drawn: [] as Array<{ text: string }> }))
vi.mock('./Readout', () => ({
  Readout: (props: { text: string }) => {
    plates.drawn.push(props)
    return null
  },
}))
/** Every handle that is mounted tells the registry once: the mounts are counted there. */
vi.mock('./registry', async (original) => {
  const real = await original<typeof import('./registry')>()
  return { ...real, registerHandle: vi.fn(real.registerHandle) }
})
/** The middle of several shapes is worked out from the shapes: the times that it is asked are counted. */
vi.mock('./moveSet', async (original) => {
  const real = await original<typeof import('./moveSet')>()
  return { ...real, centreOfSeveral: vi.fn(real.centreOfSeveral) }
})

extend(THREE as unknown as Parameters<typeof extend>[0])

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0

const state = (): RootState => store.getState()

function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

/** The camera stands at this place and looks at the middle of the stage. */
function cameraAt(x: number, y: number, z: number): void {
  const { camera } = state()
  camera.position.set(x, y, z)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
}

/** Five cranes on a quay: the first three stand free, the last two are one whole group; two chalk marks of free text lie flat; a hoist stands on a deck above them. */
function quay(): ArchDocument {
  const doc = createDocument('Quay')
  const layerId = doc.layers[0].id
  const cranes = [
    ['crane-1', -420, -60],
    ['crane-2', -180, 90],
    ['crane-3', 40, -150],
    ['crane-4', 260, 40],
    ['crane-5', 470, 40],
  ] as const
  for (const [id, x, z] of cranes) doc.nodes[id] = createNode({ id, layerId, kind: 'box', x, z })
  group(doc, ['crane-4', 'crane-5'], 'berth')
  doc.nodes['mark-1'] = createNode({ id: 'mark-1', layerId, kind: 'text', x: -420, z: 260 })
  doc.nodes['mark-2'] = createNode({ id: 'mark-2', layerId, kind: 'text', x: -180, z: 300 })
  doc.layers.push(createLayer('Deck', 1, 'deck'))
  doc.nodes.hoist = createNode({ id: 'hoist', layerId: 'deck', kind: 'box', x: -300, z: 200 })
  return doc
}

/** The handles on this drawing, with nothing selected, under a camera that looks down at a slant. */
function show(doc: ArchDocument): void {
  useDoc.getState().setDocument(doc)
  act(() => {
    store = root.render(<Handles />)
  })
  bridge.store = store
  frame()
  frame()
}

const onStage = (): string[] =>
  visibleHandles()
    .map(({ entry }) => entry.id)
    .sort()
/** The film lays these shapes as selected for the picture that it draws, as a new list each time. */
function laid(nodeIds: string[]): void {
  act(() => useUI.setState({ exporting: true, filmShowsTools: true, filmSelection: { nodeIds, edgeIds: [] } }))
  frame()
}
/** The person selects these shapes at work. */
function person(nodeIds: string[]): void {
  act(() => useUI.setState({ selection: { nodeIds, edgeIds: [] } }))
  frame()
}
const view = (viewMode: '2d' | '3d', gizmo = true): void => act(() => useUI.setState({ viewMode, gizmo }))
const shapes = (...ids: string[]): NodeItem[] => ids.map((id) => useDoc.getState().doc.nodes[id])
const middleOf = (...ids: string[]): Vec3 => centreOfSeveral(useDoc.getState().doc, shapes(...ids))!

/** Where a handle lies in the world for the camera that stands now. */
function lies(id: string): { a: Vec3; b?: Vec3 } {
  const found = visibleHandles().find(({ entry }) => entry.id === id)
  return found!.entry.extent(state().camera, state().size.height)!
}
/** Where the move arrows stand: the arrow along x starts on the line through that place, and so does the one along z. */
const arrowsStand = (): Vec3 => ({ x: lies('axis:z').a.x, y: lies('axis:x').a.y, z: lies('axis:x').a.z })
/** How the camera that stands now gives the handle of the heights of these shapes, borne by this one of them. */
function heightsOf(id: string, among: string[]) {
  const { camera, size } = state()
  const doc = useDoc.getState().doc
  const bearer = doc.nodes[id]
  return heightOfSeveralAt(bearer, nodeBaseY(doc, bearer), nodeTopY(doc, bearer), middleOf(...among), { camera, viewportHeight: size.height })!
}
/** Where that gives the lower end of the handle beside its bearer: half its height up the screen from its foot. */
function heightsBeside(id: string, among: string[]): Vec3 {
  const { camera } = state()
  const at = heightsOf(id, among)
  return new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).multiplyScalar((HEIGHT_SIZE / 2) * at.scale).add(new THREE.Vector3(at.foot.x, at.foot.y, at.foot.z))
}
function expectAt(at: Vec3, place: Vec3): void {
  expect(at.x).toBeCloseTo(place.x, 6)
  expect(at.y).toBeCloseTo(place.y, 6)
  expect(at.z).toBeCloseTo(place.z, 6)
}

/** Whether a ray of the camera through the middle of an arrow finds a handle that takes the pointer. */
function takesPointer(id: string): boolean {
  const { camera, scene } = state()
  const { a, b } = lies(id)
  const along = camera.getWorldDirection(new THREE.Vector3())
  const middle = new THREE.Vector3((a.x + b!.x) / 2, (a.y + b!.y) / 2, (a.z + b!.z) / 2)
  const ray = new THREE.Raycaster()
  ray.camera = camera
  ray.set(middle.addScaledVector(along, -300), along)
  // What is drawn of an arrow is a mesh; what takes the pointer for it is not.
  return ray.intersectObjects(scene.children, true).some((hit) => !(hit.object as THREE.Mesh).isMesh)
}

function meshes(): THREE.Mesh[] {
  const found: THREE.Mesh[] = []
  state().scene.traverse((object) => {
    if ((object as THREE.Mesh).isMesh) found.push(object as THREE.Mesh)
  })
  return found
}
/** How many meshes are drawn in the order of a lit handle. */
const lit = (): number => meshes().filter((mesh) => mesh.renderOrder === ORDER.hot).length
/** The weights of the shafts of the arrows that are drawn, each weight once: a lit arrow is thicker. */
const shafts = (): number[] => [...new Set(meshes().filter((mesh) => mesh.geometry.type === 'CylinderGeometry' && mesh.renderOrder !== ORDER.halo).map((mesh) => mesh.scale.x))]
const mounts = (): string[] =>
  vi
    .mocked(registerHandle)
    .mock.calls.map(([entry]) => entry.id)
    .sort()

const ARROWS = ['axis:plane', 'axis:x', 'axis:z', 'lift']
/** The move arrows with the one handle of the heights, as the stage lists them. */
const WITH_HEIGHTS = [...ARROWS, 'height'].sort()
const CORNERS = ['ne', 'nw', 'se', 'sw'].map((corner) => `${FRAME}:${corner}`)
const PAIR = ['crane-1', 'crane-2']
const BERTH = ['crane-4', 'crane-5']

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  time = 0
  plates.drawn.length = 0
  useUI.setState({ viewMode: '3d', tool: 'select', editing: null, gesture: null, exporting: false, diagramTransition: null, selection: { nodeIds: [], edgeIds: [] } })
  useHandleState.setState({ ...IDLE })
  root = createRoot(document.createElement('canvas'))
  const renderer = {
    render: () => {},
    setSize: () => {},
    setPixelRatio: () => {},
    getPixelRatio: () => 1,
    dispose: () => {},
    domElement: document.createElement('canvas'),
    shadowMap: { enabled: false, type: 1, needsUpdate: false },
    xr: { enabled: false, isPresenting: false, addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
  } as unknown as WebGLRenderer
  // Off the upright: seen from straight above the arrow that lifts and the handle of the heights step aside at work too.
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true, camera: { position: [500, 600, 700], zoom: 1, far: 5000 } })
  vi.mocked(registerHandle).mockClear()
  vi.mocked(centreOfSeveral).mockClear()
})

afterEach(() => {
  act(() => root.unmount())
  bridge.store = null
  useUI.setState({ exporting: false, filmShowsTools: false, filmSelection: null, viewMode: '2d', gizmo: useUI.getInitialState().gizmo, selection: { nodeIds: [], edgeIds: [] } })
  useHandleState.setState({ ...IDLE })
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('several shapes at work, under a camera that looks down at a slant', () => {
  it('have the four move arrows and the handle of the heights with the switch on, and none of them with it off', () => {
    show(quay())
    view('3d', true)
    person(PAIR)
    expect(onStage()).toEqual([...ARROWS.slice(0, 3), 'height', 'lift'])
    view('3d', false)
    frame()
    expect(onStage()).toEqual([])
  })
})

describe('the move arrows of several shapes in the film of a recording that asked to show the tools', () => {
  it.each([
    ['on', true],
    ['off', false],
  ] as const)('two laid shapes in the 3D view have the four move arrows and the handle of the heights with no plate, with the switch of the person %s', (_, gizmo) => {
    show(quay())
    view('3d', gizmo)
    plates.drawn.length = 0
    laid(PAIR)
    expect(onStage()).toEqual(WITH_HEIGHTS)
    expect(plates.drawn).toEqual([])
  })

  it('the handle of the heights stands at the shape laid last that has a height, and at the other one when the order of the laid ids is turned', () => {
    show(quay())
    laid(['crane-1', 'crane-2', 'mark-1'])
    expectAt(lies('height').a, heightsBeside('crane-2', ['crane-1', 'crane-2', 'mark-1']))
    laid(['crane-2', 'crane-1', 'mark-1'])
    expectAt(lies('height').a, heightsBeside('crane-1', ['crane-2', 'crane-1', 'mark-1']))
  })

  it('the handle of the heights stands clear of the move arrows, on the left of a bearer that has them at its right, at the same place at work and in the film', () => {
    show(quay())
    const turned = ['crane-2', 'crane-1']
    // From far enough for the middle of the two to lie within the reach of the handle at the right of the first.
    state().camera.zoom = 0.5
    state().camera.updateProjectionMatrix()
    view('3d', true)
    person(turned)
    const atWork = lies('height').a
    expect(heightsOf('crane-1', turned).left).toBe(true)
    expectAt(atWork, heightsBeside('crane-1', turned))
    laid(turned)
    expectAt(lies('height').a, atWork)
    // Borne by the other one the arrows stand at its left: the handle stays at its right.
    laid(PAIR)
    expect(heightsOf('crane-2', PAIR).left).toBe(false)
    expectAt(lies('height').a, heightsBeside('crane-2', PAIR))
  })

  it('two laid free texts have the four move arrows alone', () => {
    show(quay())
    laid(['mark-1', 'mark-2'])
    expect(onStage()).toEqual(ARROWS)
    expect(plates.drawn).toEqual([])
  })

  it('a laid whole group in the 3D view has its four corners, the four move arrows and the handle of the heights', () => {
    show(quay())
    view('3d', false)
    laid(BERTH)
    expect(onStage()).toEqual([...WITH_HEIGHTS, ...CORNERS].sort())
  })

  it('in the flat view neither has an arrow: two laid shapes have no handle and a laid whole group its four corners', () => {
    show(quay())
    view('2d')
    laid(PAIR)
    expect(onStage()).toEqual([])
    laid(BERTH)
    expect(onStage()).toEqual(CORNERS)
  })

  it('stand at the middle of the laid shapes, and at the new middle when the drawing on the stage moves them', () => {
    show(quay())
    laid(PAIR)
    expectAt(arrowsStand(), middleOf(...PAIR))
    act(() =>
      useDoc.getState().apply((draft) => {
        draft.nodes['crane-2'].position.x += 130
        draft.nodes['crane-2'].position.z -= 75
      }),
    )
    frame()
    expectAt(arrowsStand(), middleOf(...PAIR))
  })

  it('stand at the middle of the laid shapes that take handles: a locked one, one on a hidden layer and one that the drawing does not hold are left out', () => {
    const doc = quay()
    doc.nodes['crane-3'].locked = true
    doc.layers.find((layer) => layer.id === 'deck')!.visible = false
    show(doc)
    laid([...PAIR, 'crane-3', 'hoist', 'removed-since'])
    expect(onStage()).toEqual(WITH_HEIGHTS)
    expectAt(arrowsStand(), middleOf(...PAIR))
    laid(['crane-3', 'hoist', 'removed-since'])
    expect(onStage()).toEqual([])
  })

  it('a handle that the person left lit does not show: the arrows and the handle of the heights stand, none in the order or the weight of a lit one', () => {
    show(quay())
    view('3d', true)
    person(PAIR)
    act(() => useHandleState.setState({ hovered: 'axis:x' }))
    frame()
    expect(lit()).toBeGreaterThan(0)
    expect(shafts().length).toBe(2)

    laid(PAIR)
    expect(onStage()).toEqual(WITH_HEIGHTS)
    expect(lit()).toBe(0)
    expect(shafts()).toEqual([SHAFT_RADIUS])
    // The square between the arrows: lit at work, at rest in the film.
    act(() => useHandleState.setState({ hovered: 'axis:plane' }))
    frame()
    expect(lit()).toBe(0)
    act(() => useUI.setState({ exporting: false, filmShowsTools: false, filmSelection: null }))
    frame()
    expect(lit()).toBe(1)
  })

  it('a handle that the person left in a drag takes no handle away: at work the others step back, in the film the arrows and the handle of the heights stand', () => {
    show(quay())
    view('3d', true)
    person(PAIR)
    act(() => useHandleState.setState({ pressed: 'height', dragging: true }))
    frame()
    expect(onStage()).toEqual(['height'])
    laid(PAIR)
    expect(onStage()).toEqual(WITH_HEIGHTS)
  })

  it('take no pointer: a ray onto an arrow finds a handle at work and none in the film', () => {
    show(quay())
    view('3d', true)
    person(PAIR)
    expect(['axis:x', 'axis:z', 'lift'].map(takesPointer)).toEqual([true, true, true])
    laid(PAIR)
    expect(['axis:x', 'axis:z', 'lift'].map(takesPointer)).toEqual([false, false, false])
  })

  it('are mounted once over sixty pictures in which the same shapes stay laid and the camera turns, and write nothing of the person', () => {
    show(quay())
    view('3d', false)
    person(['crane-3'])
    vi.mocked(registerHandle).mockClear()
    laid(PAIR)
    expect(mounts()).toEqual(WITH_HEIGHTS)

    let writes = 0
    const stops = [
      useHandleState.subscribe(() => void writes++),
      useUI.subscribe((now, before) => {
        if (now.selection !== before.selection || now.gizmo !== before.gizmo) writes++
      }),
    ]
    for (let picture = 1; picture <= 60; picture++) {
      const turn = (picture / 60) * Math.PI
      cameraAt(800 * Math.cos(turn), 600, 800 * Math.sin(turn))
      laid([...PAIR])
      expect(onStage()).toEqual(WITH_HEIGHTS)
    }
    stops.forEach((stop) => stop())
    expect(mounts()).toEqual(WITH_HEIGHTS)
    expect(writes).toBe(0)
    expect(useUI.getState().selection.nodeIds).toEqual(['crane-3'])
    expect(useUI.getState().gizmo).toBe(false)
  })

  it('come and go with the look of a take that turns between the flat view and the 3D view: five mounts for each look of the 3D view', () => {
    show(quay())
    vi.mocked(registerHandle).mockClear()
    for (let look = 0; look < 10; look++) {
      view(look % 2 === 0 ? '3d' : '2d')
      laid(PAIR)
      expect(onStage()).toEqual(look % 2 === 0 ? WITH_HEIGHTS : [])
    }
    expect(mounts()).toHaveLength(5 * WITH_HEIGHTS.length)
  })

  it('an arrow seen end on, the handle of the heights seen from straight above and the square seen edge on step aside as at work, and the others stand', () => {
    show(quay())
    laid(PAIR)
    const { y } = middleOf(...PAIR)
    cameraAt(0, 900, 0)
    frame()
    expect(onStage()).toEqual(['axis:plane', 'axis:x', 'axis:z'])
    state().camera.position.set(900, y, 0)
    state().camera.lookAt(0, y, 0)
    state().camera.updateMatrixWorld()
    frame()
    expect(onStage()).toEqual(['axis:z', 'height', 'lift'])
  })

  it('one set of arrows over ninety pictures that each lay other shapes, and one handle of the heights for each shape that comes to bear it', () => {
    show(quay())
    const free = ['crane-1', 'crane-2', 'crane-3']
    vi.mocked(registerHandle).mockClear()
    for (let picture = 0; picture < 90; picture++) {
      const pair = [free[picture % 3], free[(picture + 1) % 3]]
      laid(pair)
      expect(onStage()).toEqual(WITH_HEIGHTS)
      expectAt(arrowsStand(), middleOf(...pair))
    }
    // Every picture lays another shape last: the handle of the heights is mounted anew at each.
    expect(mounts()).toEqual([...ARROWS, ...Array.from({ length: 90 }, () => 'height')].sort())
  })

  it('a laid selection of 2,000 shapes has one set of arrows and one handle of the heights, and a picture in which nothing moved asks no shape again', () => {
    const doc = createDocument('Yard of containers')
    const layerId = doc.layers[0].id
    const ids = Array.from({ length: 2000 }, (_, at) => `box-${at}`)
    ids.forEach((id, at) => (doc.nodes[id] = createNode({ id, layerId, kind: 'box', x: (at % 50) * 160, z: Math.floor(at / 50) * 160 })))
    show(doc)
    vi.mocked(registerHandle).mockClear()
    laid(ids)
    expect(mounts()).toEqual(WITH_HEIGHTS)
    expect(onStage()).toEqual(WITH_HEIGHTS)

    const asked = vi.mocked(centreOfSeveral).mock.calls.length
    for (let picture = 0; picture < 5; picture++) frame()
    laid([...ids])
    expect(vi.mocked(centreOfSeveral).mock.calls.length).toBe(asked)
    expect(mounts()).toEqual(WITH_HEIGHTS)
  })
})
