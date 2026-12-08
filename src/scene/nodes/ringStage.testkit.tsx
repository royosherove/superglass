import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import type { ReactNode } from 'react'
import * as THREE from 'three'
import { Vector3 } from 'three'
import type { Object3D, WebGLRenderer } from 'three'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { stageFrame } from '../factory/frame'
import { NodeMesh } from './NodeMesh'
import type { RingMesh } from './ring'
import { forgetLooks } from './ringLooks.testkit'
import { tracesWaiting } from './traceAhead'

/**
 * The stage the tests of a shape's rings are played on (NodeRing.test.tsx, WorkRing.test.tsx): the real shape
 * components in a react-three-fiber scene with no graphics card behind it, on the real stores, and what a test
 * reads that scene by. A file that uses it puts the stand-ins of ringLooks.testkit.tsx in the place of what a
 * shape is told (a mock is its own file's to lay) and opens and closes the stage round each test.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

/** One of each kind the ring has to go round, on one layer. */
export const SHAPES = ['box', 'cylinder', 'diamond', 'cloud', 'robot', 'person', 'actor', 'zone'] as const
/** Those whose footprint has no notch in it: the ring follows the footprint point for point. */
export const CONVEX = ['box', 'cylinder', 'diamond', 'person', 'actor', 'zone'] as const

function diagram(): ArchDocument {
  const doc = createDocument('Test')
  const layerId = doc.layers[0].id
  const add = (input: Parameters<typeof createNode>[0]) => {
    const node = createNode(input)
    doc.nodes[node.id] = node
  }
  add({ id: 'box', kind: 'box', layerId, x: 0, label: 'Queue', style: { strokeWidth: 2 } })
  add({ id: 'cylinder', kind: 'cylinder', layerId, x: 300, label: 'Store' })
  add({ id: 'diamond', kind: 'diamond', layerId, x: 600, label: 'Gate' })
  add({ id: 'cloud', kind: 'cloud', layerId, x: 900, label: 'Outside' })
  add({ id: 'robot', art: 'tiles/planning', layerId, x: 1200, label: 'Planning' })
  add({ id: 'person', kind: 'person', layerId, x: 1500, label: 'Reviewer' })
  add({ id: 'actor', kind: 'actor', layerId, x: 1800, label: 'Partner' })
  add({ id: 'zone', kind: 'zone', layerId, x: 300, z: 500, label: 'Sandbox' })
  // Pictures no other test draws, one for each test of when a picture is traced.
  add({ id: 'late', art: 'tiles/alarm', layerId, x: 0, z: 900, label: 'Alarm' })
  add({ id: 'early', art: 'tiles/batch', layerId, x: 300, z: 900, label: 'Batch' })
  add({ id: 'plain', art: 'tiles/budget', layerId, x: 600, z: 900, label: 'Budget' })
  add({ id: 'captured', art: 'tiles/cache', layerId, x: 900, z: 900, label: 'Cache' })
  add({ id: 'caught', art: 'tiles/checkpoint', layerId, x: 1200, z: 900, label: 'Checkpoint' })
  return doc
}

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0

/** For `beforeEach`: the diagram of the tests on a new stage, in AI factory's 3D view, with no shape told anything. */
export async function openStage(): Promise<void> {
  // Nothing of an earlier test waits to be traced.
  await idle()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  forgetLooks()
  time = 0
  useUI.setState({ appMode: 'factory', viewMode: '3d', hoveredNodeId: null, selection: { nodeIds: [], edgeIds: [] }, focusLayerIds: [], exporting: false, editing: null })
  useDoc.getState().setDocument(diagram())
  const canvas = document.createElement('canvas')
  const renderer = {
    render: () => {},
    setSize: () => {},
    setPixelRatio: () => {},
    getPixelRatio: () => 1,
    dispose: () => {},
    domElement: canvas,
    shadowMap: { enabled: true, type: 1, needsUpdate: false },
    xr: { enabled: false, isPresenting: false, addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
  } as unknown as WebGLRenderer
  root = createRoot(canvas)
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 } })
}

/** For `afterEach`. */
export function closeStage(): void {
  act(() => root.unmount())
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
}

/** Puts this on the stage, in the place of whatever was on it. */
export function show(children: ReactNode): void {
  act(() => {
    store = root.render(children)
  })
}

/** Puts these shapes of the diagram on the stage and, unless told not to, draws a frame. */
export function mount(ids: readonly string[], draw = true): void {
  show(
    <>
      {ids.map((id) => (
        <NodeMesh key={id} id={id} />
      ))}
    </>,
  )
  if (draw) frame()
}

export function state(): RootState {
  return store.getState()
}

/** Draws one frame through React, as the app does when something was told to it. */
export function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

/** The frame callbacks alone: nothing is told to React, nothing is rendered. */
export function bareFrame(): void {
  time += 1 / 60
  state().advance(time)
}

/** The page has its idle moments: every picture that waits to be traced is traced. */
export async function idle(): Promise<void> {
  for (let turn = 0; tracesWaiting() > 0; turn++) {
    if (turn > 2000) throw new Error('Pictures still wait to be traced')
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

export function node(id: string): NodeItem {
  return useDoc.getState().doc.nodes[id]
}

export function shape(id: string, leaving = false): Object3D {
  const group = state().scene.getObjectByName(leaving ? `node-leaving:${id}` : `node:${id}`)
  if (!group) throw new Error(`No shape ${id} in the scene`)
  return group
}

/** The rings of a lens in a shape's group. */
export function ringsOf(id: string, leaving = false): RingMesh[] {
  return shape(id, leaving).children.filter((child) => child.name === 'node-ring') as RingMesh[]
}

export function ringOf(id: string, leaving = false): RingMesh {
  const rings = ringsOf(id, leaving)
  if (rings.length !== 1) throw new Error(`${rings.length} rings round ${id}`)
  return rings[0]
}

/** Every ring of a lens anywhere in the scene. */
export function allRings(): Object3D[] {
  const found: Object3D[] = []
  state().scene.traverse((object) => {
    if (object.name === 'node-ring') found.push(object)
  })
  return found
}

/* What the two rings that mark a shape are read by: the lit one and the one of a shape at work. */

export const band = (ring: RingMesh) => ({ inner: ring.material.uniforms.inner.value as number, outer: ring.material.uniforms.outer.value as number })
export const strength = (ring: RingMesh) => ring.material.uniforms.opacity.value as number

/** The stage through a parallel camera that shows a unit of the drawing `zoom` pixels wide, `elevation` degrees above the ground, from the south. */
export function look(zoom: number, elevation = 90): void {
  const { x, z } = node('person').position
  const camera = new THREE.OrthographicCamera(-stageFrame.width / 2, stageFrame.width / 2, stageFrame.height / 2, -stageFrame.height / 2, 0.1, 10_000)
  const angle = (elevation * Math.PI) / 180
  camera.position.set(x, 2000 * Math.sin(angle), z + 2000 * Math.cos(angle))
  if (elevation === 90) camera.up.set(0, 0, -1)
  camera.lookAt(x, 0, z)
  camera.zoom = zoom
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld(true)
  act(() => state().set({ camera }))
}

/** Where the name under a shape begins, in the shape's own frame: how far south of its middle. */
export function nameSouth(id: string): number {
  state().scene.updateMatrixWorld(true)
  const text = shape(id).getObjectByName('text')
  if (!text) throw new Error(`No name under ${id}`)
  return shape(id).worldToLocal(text.getWorldPosition(new Vector3())).z
}

/** How far from its shape's south edge that name begins on the screen, in pixels of the stage. */
export function nameFromEdge(id: string): number {
  const seen = (south: number): Vector3 => shape(id).localToWorld(new Vector3(0, 0, south)).project(state().camera)
  const name = seen(nameSouth(id))
  const edge = seen(node(id).size.depth / 2)
  return Math.hypot(((name.x - edge.x) * stageFrame.width) / 2, ((name.y - edge.y) * stageFrame.height) / 2)
}
