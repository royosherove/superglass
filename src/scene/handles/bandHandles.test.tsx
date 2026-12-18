// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore, ThreeEvent } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEdge, createNode } from '../../model/defaults'
import { budget } from '../../model/testing/sankeys'
import type { ArchDocument, ID, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { drawnRoutes } from './carried'
import { startBendMove, startEndDrag, startLinePull } from './edgeDrags'
import { EdgeHandles } from './EdgeHandles'
import { IDLE, useHandleState } from './handleStore'

/**
 * The handles of a selected band of a Sankey, beside those of a plain connector of the same drawing: the budget of
 * the model's tests, laid out by the store, and two shapes below it with a connector between them.
 *
 * The real handles in a react-three-fiber scene with no graphics card behind it, under a camera that looks
 * straight down with one pixel per world unit. A ray is cast where a pointer would be and the handle that
 * answers first is pressed: the drag it would start (stood in for here) says which handle took the press.
 */
vi.mock('./edgeDrags', () => ({
  HANDLING_SAYS: { givenBack: 'Let go to remove it' },
  removeBend: vi.fn(),
  startBendMove: vi.fn(),
  startEndDrag: vi.fn(),
  startLinePull: vi.fn(),
}))

extend(THREE as unknown as Parameters<typeof extend>[0])

const BAND = 'e-Salary-Budget'
const PLAIN = 'plain'

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0

const state = (): RootState => store.getState()
const doc = () => useDoc.getState().doc

function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

function drawing(): ArchDocument {
  const file = budget()
  const layerId = file.layers[0].id
  file.nodes.left = createNode({ id: 'left', layerId, kind: 'box', x: 0, z: 520, label: 'Left' })
  file.nodes.right = createNode({ id: 'right', layerId, kind: 'box', x: 400, z: 520, label: 'Right' })
  file.edges[PLAIN] = createEdge({ id: PLAIN, source: 'left', target: 'right', routing: 'straight' })
  // A band that a file hands in with a bend point: its Sankey draws none.
  file.edges[BAND] = { ...file.edges[BAND], waypoints: [{ x: 150, z: 90 }] }
  return file
}

/** The handle that takes a press where a pointer is over a place of the sheet, or null when none does. */
function taker({ x, z }: Pick<Vec3, 'x' | 'z'>): string | null {
  const { raycaster, camera, scene } = state()
  raycaster.camera = camera
  raycaster.ray.origin.set(x, 400, z)
  raycaster.ray.direction.set(0, -1, 0)
  const handlersOf = (object: THREE.Object3D) =>
    (object as THREE.Object3D & { __r3f?: { handlers: { onPointerDown?: (e: ThreeEvent<PointerEvent>) => void } } }).__r3f?.handlers
  const first = raycaster.intersectObjects(scene.children, true).find((hit) => handlersOf(hit.object)?.onPointerDown)
  if (!first) return null
  for (const drag of [startEndDrag, startBendMove, startLinePull]) vi.mocked(drag).mockClear()
  handlersOf(first.object)?.onPointerDown?.({ stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>)
  const end = vi.mocked(startEndDrag).mock.calls[0]
  if (end) return `end:${end[2]}`
  if (vi.mocked(startBendMove).mock.calls.length > 0) return 'bend point'
  return vi.mocked(startLinePull).mock.calls.length > 0 ? 'faint dot' : 'another'
}

/** The handles that take a press somewhere along a selected connector as the stage draws it, each once, in the order met from its start. */
function handlesAlong(edgeId: ID, viewMode: '2d' | '3d'): string[] {
  time = 0
  useDoc.getState().setDocument(drawing())
  useUI.setState({ viewMode, selection: { nodeIds: [], edgeIds: [edgeId] } })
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
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 1600, height: 1200, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 500, 0], zoom: 1 } })
  act(() => {
    store = root.render(<EdgeHandles edgeId={edgeId} />)
  })
  bridge.store = store
  frame()
  frame()
  const route = drawnRoutes(doc()).get(edgeId)!
  // Every sixteenth of each piece of the line, and where the file has a bend point.
  const along = route.samples.slice(1).flatMap((to, at) => {
    const from = route.samples[at]
    return Array.from({ length: 16 }, (_, step) => ({ x: from.x + ((to.x - from.x) * step) / 16, z: from.z + ((to.z - from.z) * step) / 16 }))
  })
  const met = [...along, route.samples[route.samples.length - 1], ...(doc().edges[edgeId].waypoints ?? [])].map(taker).filter((handle) => handle !== null)
  return [...new Set(met)]
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterEach(() => {
  act(() => root.unmount())
  bridge.store = null
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe.each(['2d', '3d'] as const)('the handles of a selected connector in the %s view', (viewMode) => {
  it('are, on a band of a Sankey, its two ends alone: no faint dot at its middle to pull a bend point from, and no dot on a bend point of the file', () => {
    expect(handlesAlong(BAND, viewMode)).toEqual(['end:source', 'end:target'])
    // The bend point stays in the file: it is not drawn, and nothing here takes it out.
    expect(doc().edges[BAND].waypoints).toHaveLength(1)
  })

  it('are, on a plain connector of the same drawing, its two ends and the faint dot at its middle', () => {
    expect(handlesAlong(PLAIN, viewMode)).toEqual(['end:source', 'faint dot', 'end:target'])
  })
})
