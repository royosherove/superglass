// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { createDocument, createNode } from '../../../model/defaults'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { stageFrame } from '../../factory/frame'
import { noteNamesUnder } from '../../names'
import { useVisuals } from '../visuals'
import { ConnectionDots } from './ConnectionDots'

/*
 * The lower dot of a shape hangs under the readable name of its shape. In the film of a recording that name is laid
 * out in the frame of the picture, which may have another shape than the stage; at work it is laid out on the stage. The real dots in a react-three-fiber scene with no graphics card behind
 * it, on a stage of 800 by 600 under a camera that looks straight down with one pixel for one unit. How it looks
 * is seen in the browser.
 */

extend(THREE as unknown as Parameters<typeof extend>[0])

const STAGE = { width: 800, height: 600, top: 0, left: 0 }
const before = { ...stageFrame }
let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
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
  root = createRoot(document.createElement('canvas'))
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: STAGE, orthographic: true, camera: { position: [0, 500, 0], zoom: 1 } })
  const doc = createDocument('Quay')
  doc.nodes.crane = createNode({ id: 'crane', layerId: doc.layers[0].id, x: 0, z: 0 })
  useDoc.getState().setDocument(doc)
  useUI.setState({ viewMode: '2d', tool: 'select', gesture: null, diagramTransition: null, selection: { nodeIds: [], edgeIds: [] } })
  act(() => {
    store = root.render(<ConnectionDots />)
  })
})

afterEach(() => {
  act(() => root.unmount())
  noteNamesUnder(new Map())
  Object.assign(stageFrame, { width: before.width, height: before.height })
  useUI.setState({ exporting: false, filmShowsTools: false, filmHover: null })
  useVisuals.setState({ dotHostId: null })
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

/** Where the lowest dot stands on the stage, in pixels, with the frame of the picture and the name's box in it as given. */
function lowestDot(frame: { width: number; height: number }, name: { x: number; y: number }): number[] {
  Object.assign(stageFrame, frame)
  noteNamesUnder(new Map([['crane', { ...name, width: 60, height: 16 }]]))
  act(() => store.getState().advance((time += 1 / 60)))
  const dots: THREE.Vector3[] = []
  store.getState().scene.traverse((object) => {
    if (object.type === 'Group' && object.children.length === 2 && (object.children[0] as THREE.Mesh).geometry?.type === 'CircleGeometry') dots.push(object.position)
  })
  expect(dots).toHaveLength(4)
  const lowest = dots.reduce((low, dot) => (dot.z > low.z ? dot : low))
  return [400 + lowest.x, 300 + lowest.z].map((at) => Math.round(at))
}

it.each([
  ['the shape of the stage', { width: 800, height: 600 }, { x: 370, y: 380 }],
  ['a higher shape than the stage', { width: 800, height: 760 }, { x: 370, y: 460 }],
  ['a wider shape than the stage', { width: 1000, height: 600 }, { x: 470, y: 380 }],
])('the lower dot of a film stands 14 px under the name of its shape in a picture of %s', (_, frame, name) => {
  act(() => useUI.setState({ exporting: true, filmShowsTools: true, filmHover: { nodeId: 'crane', edgeId: null, loopId: null } }))
  expect(lowestDot(frame, name)).toEqual([400, 410])
})

it.each([
  ['the same shape', { width: 800, height: 600 }],
  ['a higher shape', { width: 800, height: 760 }],
  ['a wider shape', { width: 1000, height: 600 }],
])('at work the lower dot stands 14 px under the name where the stage has it, with a frame of %s said before as well', (_, frame) => {
  act(() => useVisuals.setState({ dotHostId: 'crane' }))
  expect(lowestDot(frame, { x: 370, y: 380 })).toEqual([400, 410])
})
