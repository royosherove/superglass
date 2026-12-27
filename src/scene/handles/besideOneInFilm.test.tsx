// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { footprintBounds, nodeTopY } from '../../model/geometry'
import type { ArchDocument, NodeItem, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { gizmoStand, standCorner } from './crowding'
import { UNIT_QUAD } from './dotMaterial'
import { Handles } from './Handles'
import { IDLE, useHandleState } from './handleStore'
import type { HandleState } from './handleStore'
import { heightHandleAt } from './heightStand'
import { HEIGHT_SIZE, ORDER, SHAFT_RADIUS } from './metrics'
import { offsetPoint } from './pointer'
import { registerHandle, visibleHandles } from './registry'

/**
 * What stands beside ONE shape in the film of a recording that asked to show the tools of the canvas: the move
 * arrows and the handle of its height, the real handles in a react-three-fiber scene with no graphics card
 * behind it. The pictures of a film are stood in for by laying what the film lays (the tick, the selection of
 * the picture and its view) straight into the store.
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

extend(THREE as unknown as Parameters<typeof extend>[0])

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0
/** The corner beside a shape that the camera gave after the last drawing of the picture before. */
let cornerBefore = ''

const state = (): RootState => store.getState()

function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

/**
 * One picture as the film of a recording takes it: the stage is drawn and `read` looks at it before React draws
 * again. Where the camera gave another corner beside a shape than at the picture before, React takes a turn and
 * the stage is drawn once more first, with no time passing.
 */
function picture(read: () => void): void {
  let passed = false
  act(() => {
    time += 1 / 60
    state().advance(time)
    const corner = standCorner()
    passed = corner !== cornerBefore
    cornerBefore = corner
    if (!passed) read()
  })
  if (!passed) return
  act(() => {
    state().advance(time)
    read()
  })
}

/** The camera stands at this place and looks at the middle of the stage. */
function cameraAt(x: number, y: number, z: number): void {
  const { camera } = state()
  camera.position.set(x, y, z)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
}

/** A bakery: an oven and a mixer that have a height, and a sign of free text that lies flat. */
function bakery(): ArchDocument {
  const doc = createDocument('Bakery')
  const layerId = doc.layers[0].id
  doc.nodes.oven = createNode({ id: 'oven', layerId, kind: 'box', x: -140, z: 60 })
  doc.nodes.mixer = createNode({ id: 'mixer', layerId, kind: 'box', x: 210, z: -80 })
  doc.nodes.sign = createNode({ id: 'sign', layerId, kind: 'text', x: -260, z: -210 })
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
/** The film lays this shape as selected for the picture that it draws. */
function laid(nodeId: string): void {
  act(() => useUI.setState({ exporting: true, filmShowsTools: true, filmSelection: { nodeIds: [nodeId], edgeIds: [] } }))
  frame()
  cornerBefore = standCorner()
}
/** The person selects this shape at work. */
function person(nodeId: string): void {
  act(() => useUI.setState({ selection: { nodeIds: [nodeId], edgeIds: [] } }))
  frame()
}
/** What the person has in hand. */
function inHand(hands: Partial<HandleState>): void {
  act(() => useHandleState.setState(hands))
  frame()
}
const view = (viewMode: '2d' | '3d', gizmo = true): void => act(() => useUI.setState({ viewMode, gizmo }))
const shape = (id: string): NodeItem => useDoc.getState().doc.nodes[id]

/** Where a handle lies in the world for the camera that stands now. */
function lies(id: string): { a: Vec3; b?: Vec3 } {
  const found = visibleHandles().find(({ entry }) => entry.id === id)
  return found!.entry.extent(state().camera, state().size.height)!
}
/** Where the move arrows stand: the arrow along x starts on the line through that place, and so does the one along z. */
const arrowsStand = (): Vec3 => ({ x: lies('axis:z').a.x, y: lies('axis:x').a.y, z: lies('axis:x').a.z })
/** Where the camera that stands now gives the move arrows of a shape: outside the corner that is furthest left on the screen. */
function arrowsBeside(node: NodeItem): Vec3 {
  const stand = gizmoStand(footprintBounds(node))
  const top = nodeTopY(useDoc.getState().doc, node)
  return offsetPoint({ x: stand.corner.x, y: top, z: stand.corner.z }, { x: stand.outset.x, y: 0, z: stand.outset.z })
}
/** Where the camera that stands now gives the middle of the upright handle of a shape: above its foot on the screen. */
function uprightBeside(node: NodeItem): THREE.Vector3 {
  const { camera, size } = state()
  const at = heightHandleAt(node, nodeTopY(useDoc.getState().doc, node), { camera, viewportHeight: size.height })!
  return new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).multiplyScalar(HEIGHT_SIZE * at.scale).add(new THREE.Vector3(at.foot.x, at.foot.y, at.foot.z))
}
const near = (a: Vec3, b: Vec3): boolean => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 1e-6

/** Whether a ray of the camera through the middle of a handle finds a handle that takes the pointer. */
function takesPointer(id: string): boolean {
  const { camera, scene } = state()
  const { a, b } = lies(id)
  const along = camera.getWorldDirection(new THREE.Vector3())
  const middle = new THREE.Vector3((a.x + b!.x) / 2, (a.y + b!.y) / 2, (a.z + b!.z) / 2)
  const ray = new THREE.Raycaster()
  ray.camera = camera
  ray.set(middle.addScaledVector(along, -300), along)
  // What is drawn of a handle is a mesh; what takes the pointer for it is not.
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
/** Whether a dot of the handles is drawn with its middle at this place: the upright handle is one. */
const dotAt = (place: THREE.Vector3): boolean => meshes().some((mesh) => mesh.geometry === UNIT_QUAD && near(mesh.parent!.position, place))
const mounts = (): string[] =>
  vi
    .mocked(registerHandle)
    .mock.calls.map(([entry]) => entry.id)
    .sort()

const ARROWS = ['axis:plane', 'axis:x', 'axis:z', 'lift']
const BESIDE = [...ARROWS, 'height']
/** The switch of the move arrows as a person can have it. */
const SWITCH = [
  ['on', true],
  ['off', false],
] as const
/** What a person can have left lit or in a drag when the film is drawn. */
const HANDS: Array<[string, Partial<HandleState>]> = [
  ['nothing', {}],
  ['the upright handle lit', { hovered: 'height' }],
  ['the knob that turns lit', { hovered: 'rotate' }],
  ['the arrow that lifts lit', { hovered: 'lift' }],
  ['the upright handle in a drag', { pressed: 'height', dragging: true }],
  ['a corner in a drag', { pressed: 'resize:se', dragging: true }],
]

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
  // Off the upright: seen from straight above the arrow that lifts and the upright handle step aside at work too.
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true, camera: { position: [500, 600, 700], zoom: 1, far: 5000 } })
  vi.mocked(registerHandle).mockClear()
})

afterEach(() => {
  act(() => root.unmount())
  bridge.store = null
  useUI.setState({ exporting: false, filmShowsTools: false, filmSelection: null, viewMode: '2d', gizmo: useUI.getInitialState().gizmo, selection: { nodeIds: [], edgeIds: [] } })
  useHandleState.setState({ ...IDLE })
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('what stands beside one shape in the film of a recording that asked to show the tools', () => {
  it.each(SWITCH)('one laid shape in the 3D view has the four move arrows and the handle of its height beside the handles of its top face, as at work with the switch on: the switch of the person %s', (_, gizmo) => {
    show(bakery())
    view('3d', true)
    person('oven')
    const atWork = onStage()
    expect(atWork).toEqual(expect.arrayContaining([...BESIDE, 'rotate']))
    expect(atWork.filter((id) => id.startsWith('resize:')).length).toBeGreaterThan(0)

    view('3d', gizmo)
    plates.drawn.length = 0
    laid('oven')
    expect(onStage()).toEqual(atWork)
    expect(plates.drawn).toEqual([])
  })

  it('a laid free text has the four move arrows and no handle of a height', () => {
    show(bakery())
    view('3d', false)
    laid('sign')
    expect(onStage()).toEqual(expect.arrayContaining(ARROWS))
    expect(onStage()).not.toContain('height')
  })

  it('in the flat view the laid shape has the handles of its top face alone, as at work there', () => {
    show(bakery())
    view('2d')
    person('oven')
    const atWork = onStage()
    expect(atWork.filter((id) => BESIDE.includes(id))).toEqual([])
    laid('oven')
    expect(onStage()).toEqual(atWork)
  })

  it('take no pointer: a ray onto an arrow and onto the upright handle finds a handle at work and none in the film', () => {
    show(bakery())
    view('3d', true)
    person('oven')
    expect(['axis:x', 'axis:z', 'lift', 'height'].map(takesPointer)).toEqual([true, true, true, true])
    laid('oven')
    expect(['axis:x', 'axis:z', 'lift', 'height'].map(takesPointer)).toEqual([false, false, false, false])
  })

  it.each(HANDS)(
    'over sixty pictures in which the camera turns one whole round they stand where the camera of each picture gives them, mounted once, at rest and with no plate, and nothing of the person is written: the person left %s',
    (_, hands) => {
      show(bakery())
      view('3d', true)
      person('oven')
      const atRest = onStage()
      view('3d', false)
      person('mixer')
      inHand(hands)
      plates.drawn.length = 0
      vi.mocked(registerHandle).mockClear()
      laid('oven')
      const mounted = mounts()
      expect(mounted).toEqual(expect.arrayContaining(BESIDE))
      expect(onStage()).toEqual(atRest)

      let writes = 0
      const stops = [
        useHandleState.subscribe(() => void writes++),
        useUI.subscribe((now, before) => {
          if (now.selection !== before.selection || now.gizmo !== before.gizmo) writes++
        }),
      ]
      const late = { arrows: 0, upright: 0 }
      const corners = new Set<string>()
      for (let turned = 1; turned <= 60; turned++) {
        const angle = (turned / 60) * 2 * Math.PI
        cameraAt(800 * Math.cos(angle), 600, 800 * Math.sin(angle))
        picture(() => {
          corners.add(standCorner())
          if (!near(arrowsStand(), arrowsBeside(shape('oven')))) late.arrows++
          if (!dotAt(uprightBeside(shape('oven')))) late.upright++
        })
        expect(onStage()).toEqual(atRest)
      }
      stops.forEach((stop) => stop())
      expect(corners.size).toBe(4)
      expect(late).toEqual({ arrows: 0, upright: 0 })
      expect(mounts()).toEqual(mounted)
      expect(plates.drawn).toEqual([])
      expect(lit()).toBe(0)
      expect(shafts()).toEqual([SHAFT_RADIUS])
      expect(writes).toBe(0)
      expect(useUI.getState().selection.nodeIds).toEqual(['mixer'])
      expect(useUI.getState().gizmo).toBe(false)
    },
    60_000,
  )

  it('the upright handle stands where the camera of a picture gives it after the one drawing of that picture', () => {
    show(bakery())
    laid('oven')
    let late = 0
    for (let turned = 1; turned <= 60; turned++) {
      const angle = (turned / 60) * 2 * Math.PI
      cameraAt(800 * Math.cos(angle), 600, 800 * Math.sin(angle))
      act(() => {
        time += 1 / 60
        state().advance(time)
        if (!dotAt(uprightBeside(shape('oven')))) late++
      })
    }
    expect(late).toBe(0)
  }, 60_000)
})
