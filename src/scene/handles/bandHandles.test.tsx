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
import { bandBowByHand, startBandBowDrag, useBandDotInSight } from './bandBow'
import { startBendMove, startEndDrag, startLinePull } from './edgeDrags'
import { EdgeHandles } from './EdgeHandles'
import { IDLE, useHandleState } from './handleStore'
import { Handles } from './Handles'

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

vi.mock('./bandBow', async (real) => ({ ...(await real<typeof import('./bandBow')>()), startBandBowDrag: vi.fn() }))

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
  for (const drag of [startEndDrag, startBendMove, startLinePull, startBandBowDrag]) vi.mocked(drag).mockClear()
  handlersOf(first.object)?.onPointerDown?.({ stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>)
  const end = vi.mocked(startEndDrag).mock.calls[0]
  if (end) return `end:${end[2]}`
  if (vi.mocked(startBandBowDrag).mock.calls.length > 0) return 'dot of the bend'
  if (vi.mocked(startBendMove).mock.calls.length > 0) return 'bend point'
  return vi.mocked(startLinePull).mock.calls.length > 0 ? 'faint dot' : 'another'
}

/**
 * The handles that take a press somewhere along a selected connector as the stage draws it, each once, in the
 * order met from its start. `whole`: all that the stage mounts for the pick, not the handles of a connector alone;
 * `file` is the drawing and `handles` what the handles are told.
 */
function handlesAlong(edgeId: ID, viewMode: '2d' | '3d', whole = false, file = drawing(), handles: Partial<typeof IDLE> = {}): string[] {
  time = 0
  useDoc.getState().setDocument(file)
  useUI.setState({ viewMode, tool: 'select', editing: null, gesture: null, exporting: false, diagramTransition: null, selection: { nodeIds: [], edgeIds: [edgeId] } })
  useHandleState.setState({ ...IDLE, ...handles })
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
    store = root.render(whole ? <Handles /> : <EdgeHandles edgeId={edgeId} />)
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
  const middle = bandBowByHand(doc(), edgeId, 'curve')?.at
  const met = [...along, ...(middle ? [middle] : []), route.samples[route.samples.length - 1], ...(doc().edges[edgeId].waypoints ?? [])].map(taker).filter((handle) => handle !== null)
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

/** A slim band of the budget, which bends a long way; and the same drawing with a bend said on it. */
const SLIM = 'e-Budget-Spending'
function bentBy(bow: number): ArchDocument {
  const file = drawing()
  file.edges[SLIM] = { ...file.edges[SLIM], bow }
  return file
}

describe.each(['2d', '3d'] as const)('what the stage mounts for a picked band of a Sankey in the %s view', (viewMode) => {
  it('is its two ends and one dot at its middle, which takes the press where the middle line of the band is drawn', () => {
    expect([...new Set(handlesAlong(SLIM, viewMode, true))].sort()).toEqual(['dot of the bend', 'end:source', 'end:target'])
    // Where the dot stands, and nowhere a tenth of the band away from it.
    const { at, from, to } = bandBowByHand(doc(), SLIM, 'curve')!
    expect(taker(at)).toBe('dot of the bend')
    expect(vi.mocked(startBandBowDrag).mock.calls[0].slice(1)).toEqual([SLIM, at])
    expect(taker({ x: at.x + (to.x - from.x) / 10, z: at.z + (to.z - from.z) / 10 })).toBeNull()
  })

  it('follows the bend that is drawn: the dot of a bent band takes the press on the bent line and not where the straight one lay', () => {
    const straight = bandBowByHand(drawing(), SLIM, 'curve')!.at
    expect(handlesAlong(SLIM, viewMode, true, bentBy(40))).toContain('dot of the bend')
    expect(taker({ x: straight.x, z: straight.z + 40 })).toBe('dot of the bend')
    expect(taker(straight)).toBeNull()
  })

  it('is, for a plain connector of the same drawing, what it was: its two ends and the faint dot at its middle', () => {
    expect(handlesAlong(PLAIN, viewMode, true)).toEqual(['end:source', 'faint dot', 'end:target'])
  })

  it('has no dot while an end of the band is carried', () => {
    expect(handlesAlong(SLIM, viewMode, true, drawing(), { pressed: 'end:source', dragging: true })).not.toContain('dot of the bend')
  })

  it('has no dot while the stage is shown to a room, and has it again after', () => {
    useUI.setState({ presenting: true })
    try {
      expect(handlesAlong(SLIM, viewMode, true)).toEqual(['end:source', 'end:target'])
      act(() => useUI.setState({ presenting: false }))
      frame()
      expect(taker(bandBowByHand(doc(), SLIM, 'curve')!.at)).toBe('dot of the bend')
    } finally {
      useUI.setState({ presenting: false })
    }
  })

  it('keeps the dot in hand while it stands, and lets it go when the stage is shown to a room and when the band is picked no more', () => {
    const inHand = (): ID | null => useHandleState.getState().bandDotInHand
    const take = (): void => act(() => useHandleState.setState({ bandDotInHand: SLIM }))
    handlesAlong(SLIM, viewMode, true, bentBy(40))
    take()
    frame()
    expect(inHand()).toBe(SLIM)
    try {
      act(() => useUI.setState({ presenting: true }))
      expect(inHand()).toBeNull()
    } finally {
      act(() => useUI.setState({ presenting: false }))
    }
    take()
    act(() => useUI.getState().select({ nodeIds: [], edgeIds: [] }))
    expect(inHand()).toBeNull()
  })

  it('gives the dot up far out and wears it again nearer, and tells who follows it once each way: not at every step of the zoom', () => {
    handlesAlong(SLIM, viewMode, true)
    const { at } = bandBowByHand(doc(), SLIM, 'curve')!
    const camera = state().camera as THREE.OrthographicCamera
    let told = 0
    const stop = useBandDotInSight.subscribe(() => (told += 1))
    const zoomTo = (zoom: number): void => {
      camera.zoom = zoom
      camera.updateProjectionMatrix()
      frame()
    }
    try {
      // Sixty steps out to a fiftieth, where the band is a few pixels long, and sixty back.
      for (let step = 1; step <= 60; step += 1) zoomTo(1 - (step / 60) * 0.98)
      expect(useBandDotInSight.getState().seen).toBe(false)
      expect(taker(at)).not.toBe('dot of the bend')
      for (let step = 59; step >= 0; step -= 1) zoomTo(1 - (step / 60) * 0.98)
      expect(useBandDotInSight.getState().seen).toBe(true)
      expect(taker(at)).toBe('dot of the bend')
      expect(told).toBe(2)
    } finally {
      stop()
    }
  })

  it('has no dot on a band that takes no bend: the widest band of the budget on a short run', () => {
    const wide = drawing()
    wide.sankeys = { sk1: { ...wide.sankeys!.sk1, along: 80 } }
    expect(bandBowByHand(wide, BAND, 'curve')).toBeNull()
    expect(handlesAlong(BAND, viewMode, true, wide)).toEqual(['end:source', 'end:target'])
  })
})
