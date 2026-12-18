// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument, EdgeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { resetLiveChanges } from '../liveChanges'
import type { EdgeLineObject } from './lineMaterial'
import { arrowSize, twoLines } from './look'
import { forgetEdgeLeft } from './run'

/**
 * A whole connector that means trust: the real component in a react-three-fiber scene with no graphics card
 * behind it, as EdgeMesh.test.tsx mounts it. `EdgeMesh` asks the one question (look.ts, `twoLines`) and hands
 * the pair to the line, to its halo and to the target of the pointer: what is checked is what each is handed.
 */

/** What the target of the pointer was last handed as its width. */
const target = vi.hoisted(() => ({ width: 0 }))

vi.mock('./EdgeHit', () => ({
  EdgeHit: ({ width }: { width: number }) => {
    target.width = width
    return null
  },
}))

// A stand-in of the shipped sets: Quill says that its lines are drawn by hand.
vi.mock('../../art/shippedSets', async (original) => ({ ...(await original<typeof import('../../art/shippedSets')>()), FREEHAND_SETS: new Set(['quill']) }))

vi.mock('../stage/sheets/floorView', async (original) => ({
  ...(await original<typeof import('../stage/sheets/floorView')>()),
  edgeThroughSheets: () => 1,
}))

vi.mock('../../factory', async (original) => ({
  ...(await original<typeof import('../../factory')>()),
  connectorLook: () => ({ tint: null, emphasis: 1, glow: 0 }),
  stagePicture: () => null,
}))

import { EdgeMesh } from './EdgeMesh'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

/** The stand-in set that draws the lines of a drawing by hand. */
const HAND = 'quill'
const WIDTH = 2.5
const PAIR = twoLines({ means: 'trusts' }, WIDTH)!

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0
let doc: ArchDocument

function state(): RootState {
  return store.getState()
}

function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

/** Two shapes and the connector `ab` between them, with an arrowhead where it ends, as `given` changes it; `theme`: the set that draws the drawing. */
function mount(given: Partial<EdgeItem>, theme?: string): void {
  doc = createDocument('pair')
  if (theme) doc.settings.shapeTheme = theme
  doc.nodes.a = createNode({ id: 'a', x: 0, z: 0, layerId: doc.layers[0].id })
  doc.nodes.b = createNode({ id: 'b', x: 600, z: 0, layerId: doc.layers[0].id })
  doc.edges.ab = { ...createEdge({ id: 'ab', source: 'a', target: 'b' }), ...given }
  act(() => useDoc.getState().setDocument(doc))
  const layer = doc.layers[0].id
  const route = getRoutes(doc).get('ab')
  if (!route) throw new Error('the connector has no route')
  act(() => {
    store = root.render(
      <EdgeMesh key="ab" edge={doc.edges.ab} route={route} background={doc.settings.background} sheets={[]} sourceLayerId={layer} targetLayerId={layer} flat interactive plain={false} factory={false} order={0} departing={false} />,
    )
  })
  state().scene.background = new THREE.Color(doc.settings.background)
  frame()
}

/** The line of the connector and its arrowheads as the scene has them this frame. */
function parts(): { line: EdgeLineObject; heads: THREE.Mesh[] } {
  const lines: EdgeLineObject[] = []
  const heads: THREE.Mesh[] = []
  state().scene.traverse((object) => {
    const mesh = object as THREE.Mesh
    if ((object as { isLineSegments2?: boolean }).isLineSegments2) lines.push(object as unknown as EdgeLineObject)
    else if (mesh.isMesh && mesh.geometry.type === 'ConeGeometry') heads.push(mesh)
  })
  expect(lines).toHaveLength(1)
  return { line: lines[0], heads }
}

/** How wide a head is across the line, in the units of the drawing. */
function across(head: THREE.Mesh): number {
  const box = new THREE.Box3().setFromObject(head)
  return box.max.z - box.min.z
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  time = 0
  target.width = 0
  useUI.getState().clearSelection()
  useUI.setState({ hoveredEdgeId: null })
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
  vi.restoreAllMocks()
  resetLiveChanges()
  forgetEdgeLeft('ab')
  useUI.getState().clearSelection()
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('a connector that means trusts', () => {
  it('is one line as wide as the pair with its middle left out, under a target of the pointer as wide as the pair, with the head of a connector that says nothing', () => {
    mount({})
    const plain = parts()
    expect(plain.line.material.linewidth).toBe(WIDTH)
    expect(plain.line.material.defines).not.toHaveProperty('EDGE_TWO')
    expect(target.width).toBe(WIDTH)
    const head = across(plain.heads[0])
    act(() => root.unmount())
    root = createRoot(document.createElement('canvas'))
    void root.configure({ gl: state().gl, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 500, 0], zoom: 1 } })

    mount({ means: 'trusts' })
    const pair = parts()
    expect(pair.line.material.linewidth).toBe(PAIR.whole)
    expect(pair.line.material.uniforms.edgeTwo.value).toBe(PAIR.gap / PAIR.whole)
    expect(target.width).toBe(PAIR.whole)
    // The head of today, which is wider than the pair.
    expect(pair.heads).toHaveLength(1)
    expect(across(pair.heads[0])).toBeCloseTo(head, 9)
    expect(across(pair.heads[0])).toBeCloseTo(arrowSize(WIDTH).width, 1)
    expect(across(pair.heads[0])).toBeGreaterThan(PAIR.whole)
  })

  it('selected, is the pair of its heavier mark', () => {
    mount({ means: 'trusts' })
    act(() => useUI.getState().select({ nodeIds: [], edgeIds: ['ab'] }))
    frame()
    const marked = twoLines({ means: 'trusts' }, WIDTH + 1)!
    expect(parts().line.material.linewidth).toBe(marked.whole)
    expect(parts().line.material.uniforms.edgeTwo.value).toBe(marked.gap / marked.whole)
    expect(target.width).toBe(marked.whole)
  })

  it('dotted, as an agent makes it in AI factory, is the pair of the line its dots are drawn at', () => {
    mount({ means: 'trusts', style: { ...createEdge({ source: 'a', target: 'b' }).style, dash: 'dotted' } })
    const dotted = twoLines({ means: 'trusts' }, WIDTH * 1.3)!
    expect(parts().line.material.linewidth).toBe(dotted.whole)
    expect(parts().line.material.defines).not.toHaveProperty('EDGE_ROUND_DOTS')
  })

  it('under a set that draws lines by hand is one pass of the pen with a whole head, where a connector that says nothing is two passes and the strokes of its head', () => {
    mount({}, HAND)
    const pieces = (line: EdgeLineObject) => line.geometry.getAttribute('instanceStart').count
    const twice = pieces(parts().line)
    act(() => root.unmount())
    root = createRoot(document.createElement('canvas'))
    void root.configure({ gl: state().gl, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 500, 0], zoom: 1 } })

    mount({ means: 'trusts' }, HAND)
    const once = parts()
    // One pass: both lines of the pair follow the one wobble. The line that says nothing is that pass twice
    // and the strokes of its head, which are pieces of the line too; the pair ends at a whole head.
    expect(once.heads).toHaveLength(1)
    expect(pieces(once.line)).toBeGreaterThan(4)
    expect(twice).toBeGreaterThan(2 * pieces(once.line))
    expect(once.line.material.linewidth).toBe(PAIR.whole)
    expect(once.line.material.uniforms.edgeTwo.value).toBe(PAIR.gap / PAIR.whole)
  })
})
