// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'

/*
 * The words of a connector between two layers, as the real component draws them in the flat view and in 3D, in a
 * scene with no graphics card behind it: how high their plate lies, and which pieces of the line are drawn.
 */

/** The pieces of the line that the connector handed on in its last drawing. */
const drawn = vi.hoisted(() => ({ segments: [] as readonly { x: number; y: number; z: number }[] }))

vi.mock('./EdgeLine', async (original) => ({
  ...(await original<typeof import('./EdgeLine')>()),
  EdgeLine: ({ segments }: { segments: readonly Vec3[] }) => {
    drawn.segments = segments
    return null
  },
}))

vi.mock('@react-three/drei', async (original) => ({
  ...(await original<typeof import('@react-three/drei')>()),
  // The text renderer never says how large its text came out: the room is the estimate.
  Text: () => null,
}))

import { EdgeMesh } from './EdgeMesh'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore

/** The oven on the lower layer and the shop on the upper one, with a connector from the first to the second. */
function bakery(): ArchDocument {
  const made = createDocument('bakery')
  made.layers.push(createLayer('Shop', 1, 'shop'))
  made.nodes.oven = createNode({ id: 'oven', x: 0, z: 0, layerId: made.layers[0].id })
  made.nodes.counter = createNode({ id: 'counter', x: 600, z: 0, layerId: 'shop' })
  made.edges.bread = createEdge({ id: 'bread', source: 'oven', target: 'counter', label: 'brings bread' })
  return made
}

function draw(flat: boolean): void {
  const doc = useDoc.getState().doc
  const route = getRoutes(doc).get('bread')
  if (!route) throw new Error('the connector has no route')
  act(() => {
    store = root.render(
      <EdgeMesh edge={doc.edges.bread} route={route} background={doc.settings.background} sheets={[]} sourceLayerId={doc.layers[0].id} targetLayerId="shop" flat={flat} interactive={false} plain={false} factory order={0} />,
    )
  })
  act(() => store.getState().advance(1 / 60))
}

/** The one plate of the scene, as a box in the world. */
function plate(): THREE.Box3 {
  const plates: THREE.Mesh[] = []
  store.getState().scene.updateMatrixWorld(true)
  store.getState().scene.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (mesh.isMesh && mesh.geometry.type === 'ShapeGeometry') plates.push(mesh)
  })
  expect(plates).toHaveLength(1)
  return new THREE.Box3().setFromObject(plates[0])
}

/** The highest place of the connector's way. */
function top(): number {
  return Math.max(...getRoutes(useDoc.getState().doc).get('bread')!.samples.map((p) => p.y))
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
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
  act(() => useDoc.getState().setDocument(bakery()))
})

afterEach(() => {
  act(() => root.unmount())
  act(() => useDoc.getState().setDocument(createDocument()))
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the words of a connector between two layers', () => {
  it('lie over both ends of the line in the flat view, and no piece of the line is drawn inside their plate', () => {
    draw(true)
    const box = plate()
    expect(box.min.y).toBeGreaterThan(top())
    const inside = (p: { x: number; z: number }) => p.x > box.min.x + 0.01 && p.x < box.max.x - 0.01 && p.z > box.min.z && p.z < box.max.z
    expect(drawn.segments.length).toBeGreaterThan(0)
    expect(drawn.segments.filter(inside)).toEqual([])
    // Both sides of the words have their line: the lower one up to the plate, the upper one from it on.
    expect(drawn.segments.some((p) => Math.abs(p.x - box.min.x) < 0.01)).toBe(true)
    expect(drawn.segments.some((p) => Math.abs(p.x - box.max.x) < 0.01)).toBe(true)
  })

  it('stand halfway up the climb in the 3D view, as they did', () => {
    draw(false)
    const box = plate()
    expect((box.min.y + box.max.y) / 2).toBeCloseTo(getRoutes(useDoc.getState().doc).get('bread')!.labelAt.y, 6)
  })
})
