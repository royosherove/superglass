// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { Handles } from './Handles'
import { IDLE, useHandleState } from './handleStore'
import { refreshHoverSoon } from './hover'

/**
 * The handles of a selection ask the scene to look again where the pointer rests whenever something other than
 * the pointer may have moved a handle under it or away from it. The real handles in a react-three-fiber scene
 * with no graphics card behind it; the look itself (hover.ts) is stood in for and counted.
 */
vi.mock('./hover', async (original) => ({ ...(await original<typeof import('./hover')>()), refreshHoverSoon: vi.fn() }))

extend(THREE as unknown as Parameters<typeof extend>[0])

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0

const state = (): RootState => store.getState()
const looks = () => vi.mocked(refreshHoverSoon).mock.calls.length

function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

/** One box, selected, with its handles drawn and at rest: whatever they asked for while they appeared is forgotten. */
function open(): void {
  const doc = createDocument('Test')
  doc.nodes.a = createNode({ id: 'a', layerId: doc.layers[0].id, kind: 'box', x: 0, z: 0 })
  useDoc.getState().setDocument(doc)
  useUI.setState({ selection: { nodeIds: ['a'], edgeIds: [] } })
  act(() => {
    store = root.render(<Handles />)
  })
  bridge.store = store
  frame()
  frame()
  vi.mocked(refreshHoverSoon).mockClear()
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  time = 0
  useUI.setState({ viewMode: '2d', tool: 'select', panHeld: false, editing: null, gesture: null, exporting: false, diagramTransition: null })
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
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 500, 0], zoom: 1 } })
})

afterEach(() => {
  act(() => root.unmount())
  bridge.store = null
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the handles while the camera travels under a pointer at rest', () => {
  it('ask the scene to look again after every frame in which the camera stands otherwise than in the frame before, and after no other', () => {
    open()
    frame()
    frame()
    expect(looks()).toBe(0)

    // A view on its way: each of its frames asks once, and the frames after it has come to rest ask no more.
    for (let step = 1; step <= 3; step++) {
      state().camera.position.x += 10
      frame()
      expect(looks()).toBe(step)
    }
    frame()
    frame()
    expect(looks()).toBe(3)
  })

  it('ask it after a frame in which the view has come nearer too: its lens has changed', () => {
    open()
    const camera = state().camera as THREE.OrthographicCamera
    camera.zoom = 2
    camera.updateProjectionMatrix()
    frame()
    expect(looks()).toBe(1)
    frame()
    expect(looks()).toBe(1)
  })

  it('never while a handle is pressed: that press is the pointer\'s own', () => {
    open()
    useHandleState.setState({ pressed: 'resize:ne' })
    state().camera.position.x += 10
    frame()
    expect(looks()).toBe(0)
  })

  it('never while no handle is on the stage', () => {
    open()
    act(() => useUI.setState({ selection: { nodeIds: [], edgeIds: [] } }))
    frame()
    vi.mocked(refreshHoverSoon).mockClear()
    state().camera.position.x += 10
    frame()
    expect(looks()).toBe(0)
  })
})
