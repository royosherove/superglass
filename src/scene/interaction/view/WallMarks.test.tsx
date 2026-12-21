// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CompassSide } from '../../../geometry/outline'
import { createDocument, createNode } from '../../../model/defaults'
import type { ArchDocument } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { bridge } from '../../bridge'
import { useVisuals } from '../visuals'
import { wallPlaces } from '../wallPlaces'
import type { PlaceHeld } from '../wallPlaces'
import { ConnectionDots } from './ConnectionDots'
import { RENDER_ORDER } from './screen'

/**
 * The marks of a wall's nine places as they are drawn: the real dots and marks in a react-three-fiber scene with
 * no graphics card behind it. The eye stands south and a little east of the drawing and looks down at it, one
 * pixel a unit: the south and the east walls of a shape face it, the north and the west walls do not.
 *
 * A made-up drawing: a vat 200 by 120 and 120 high in the middle, and as many more vats as a row asks for.
 */
vi.mock('../controller', async (original) => ({ ...(await original<typeof import('../controller')>()), dotHover: vi.fn(), dotPointerDown: vi.fn() }))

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

function vats(more = 0): ArchDocument {
  const doc = createDocument('vats')
  doc.layers[0].id = 'floor'
  doc.groundLayerId = 'floor'
  doc.nodes.vat = createNode({ id: 'vat', layerId: 'floor', kind: 'box', x: 0, z: 0, size: { width: 200, depth: 120, height: 120 } })
  for (let i = 0; i < more; i++) {
    doc.nodes[`vat${i}`] = createNode({ id: `vat${i}`, layerId: 'floor', kind: 'box', x: 300 * (1 + (i % 20)), z: 300 * Math.floor(i / 20), size: { width: 200, depth: 120, height: 120 } })
  }
  return doc
}

/** The drawing on the stage with a stand-in for the body of the vat, which takes a ray as a shape does. */
function open(doc: ArchDocument = vats()): void {
  useDoc.getState().setDocument(doc)
  act(() => {
    store = root.render(
      <>
        <ConnectionDots />
        <mesh name="body" position={[0, 60, 0]}>
          <boxGeometry args={[200, 120, 120]} />
        </mesh>
      </>,
    )
  })
  bridge.store = store
  frame()
}

/** An end is carried over a wall of a vat: what `landCarried` writes. */
function carried(side: CompassSide, held: PlaceHeld | null, nodeId = 'vat'): void {
  act(() => useVisuals.setState({ carriedTo: { nodeId, dot: null }, carriedOnWall: { nodeId, side, held } }))
  frame()
  frame()
}

/** What is drawn with a render order, by the middles of its meshes in the scene. */
function drawnOf(order: number): THREE.Vector3[] {
  const found: THREE.Vector3[] = []
  state().scene.traverseVisible((object) => {
    if (object.type === 'Mesh' && object.renderOrder === order) found.push(object.getWorldPosition(new THREE.Vector3()))
  })
  return found
}

const marks = () => drawnOf(RENDER_ORDER.wallMarkHalo)
const rings = () => drawnOf(RENDER_ORDER.wallMark)
const lit = () => drawnOf(RENDER_ORDER.wallMarkLit)
const dots = () => drawnOf(RENDER_ORDER.dot)
const pointsOf = (side: CompassSide) => wallPlaces(useDoc.getState().doc, useDoc.getState().doc.nodes.vat, side).map(({ point }) => new THREE.Vector3(point.x, point.y, point.z))
const near = (a: THREE.Vector3[], b: THREE.Vector3[]) => a.length === b.length && a.every((p, i) => p.distanceTo(b[i]) < 1e-6)

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  time = 0
  useUI.setState({
    tool: 'select',
    selection: { nodeIds: [], edgeIds: [] },
    activeLayerId: 'floor',
    focusLayerIds: [],
    ghostLayerIds: [],
    shownNodeIds: null,
    viewMode: '3d',
    diagramTransition: null,
    editing: null,
    gesture: null,
  })
  useVisuals.setState({ dotHostId: null, hotDot: null, carriedTo: null, carriedOnWall: null, onWork: false })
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
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 1280, height: 720, top: 0, left: 0 }, orthographic: true, camera: { position: [900, 2000, 2000], zoom: 1 } })
})

afterEach(() => {
  act(() => root.unmount())
  bridge.store = null
  useVisuals.setState({ dotHostId: null, hotDot: null, carriedTo: null, carriedOnWall: null })
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the wall under a carried end', () => {
  it('shows its nine places as rings where an end would stand, each the same size on the screen, and none lit where none holds', () => {
    open()
    carried('s', null)
    expect(near(marks(), pointsOf('s'))).toBe(true)
    expect(rings()).toHaveLength(9)
    expect(lit()).toHaveLength(0)
    const sizes = new Set<number>()
    state().scene.traverseVisible((object) => void (object.type === 'Group' && object.children.length === 3 && sizes.add(object.scale.x)))
    expect([...sizes]).toEqual([1])
  })

  it('lights the place that holds the end: one disc there, and eight rings', () => {
    open()
    carried('s', { offset: 0, rise: 0.5 })
    expect(marks()).toHaveLength(9)
    expect(near(lit(), [pointsOf('s')[4]])).toBe(true)
    expect(rings()).toHaveLength(8)
    carried('s', { offset: 1, rise: 1 })
    expect(near(lit(), [pointsOf('s')[8]])).toBe(true)
    expect(rings()).toHaveLength(8)
  })

  it('is one wall at a time: from the south wall to the east wall there are nine marks, never eighteen', () => {
    open()
    carried('s', null)
    expect(marks()).toHaveLength(9)
    carried('e', { offset: -1, rise: 0 })
    expect(near(marks(), pointsOf('e'))).toBe(true)
    expect(lit()).toHaveLength(1)
  })

  it('among 200 shapes that stand tall the marks in the scene are nine', () => {
    open(vats(200))
    carried('s', null, 'vat117')
    expect(marks()).toHaveLength(9)
    carried('e', null, 'vat3')
    expect(marks()).toHaveLength(9)
  })

  it('leaves the four dots as they are, and takes no ray: what lies under a mark answers', () => {
    open()
    carried('s', { offset: 0, rise: 1 })
    expect(dots()).toHaveLength(4)
    const { raycaster, camera, scene } = state()
    // Nothing draws here, so nothing has said yet where the things of the scene stand.
    scene.updateMatrixWorld()
    for (const point of pointsOf('s').slice(3, 6)) {
      const seen = point.clone().project(camera)
      raycaster.setFromCamera(new THREE.Vector2(seen.x, seen.y), camera)
      const hits = raycaster.intersectObjects(scene.children, true)
      expect(hits[0]?.object.name).toBe('body')
      expect(hits.every((hit) => hit.object.name === 'body')).toBe(true)
    }
  })

  it('that does not face the eye shows the three places of its top edge alone', () => {
    open()
    carried('n', { offset: 0, rise: 1 })
    expect(near(marks(), pointsOf('n').slice(6))).toBe(true)
    expect(near(lit(), [pointsOf('n')[7]])).toBe(true)
    carried('w', null)
    expect(near(marks(), pointsOf('w').slice(6))).toBe(true)
  })

  it('seen so small that two marks would touch shows the one that holds alone, and none where none holds', () => {
    open()
    const camera = state().camera as THREE.OrthographicCamera
    camera.zoom = 0.2
    camera.updateProjectionMatrix()
    carried('s', { offset: -1, rise: 0.5 })
    expect(near(marks(), [pointsOf('s')[3]])).toBe(true)
    expect(lit()).toHaveLength(1)
    carried('s', null)
    expect(marks()).toHaveLength(0)
  })
})

describe('no mark is drawn', () => {
  it('at rest: the pointer on a shape that stands tall brings its four dots and nothing else', () => {
    open()
    act(() => useVisuals.setState({ dotHostId: 'vat' }))
    frame()
    expect(dots()).toHaveLength(4)
    expect(marks()).toHaveLength(0)
  })

  it('while the carried end is on the shape and on no wall of it, and once it is carried no longer', () => {
    open()
    act(() => useVisuals.setState({ carriedTo: { nodeId: 'vat', dot: 's' }, carriedOnWall: null }))
    frame()
    expect(dots()).toHaveLength(4)
    expect(marks()).toHaveLength(0)
    carried('s', null)
    expect(marks()).toHaveLength(9)
    act(() => useVisuals.setState({ carriedTo: null, carriedOnWall: null }))
    frame()
    expect(marks()).toHaveLength(0)
  })
})
