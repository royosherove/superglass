// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import { NO_TEXT_PLATE } from '../../model/colors'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument, EdgeStyle } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

/**
 * A connector that says that no plate is drawn under its text: the real component in a scene with no graphics
 * card behind it. What is checked is that no plate is drawn in the states that the connector alone can tell,
 * and that its line is laid out to leave the room for the text that it leaves with nothing said.
 */

/** What the connector handed on in its last drawing: the room its line leaves for the text, and the size the text renderer was asked for. */
const drawn = vi.hoisted(() => ({ fontSize: 0, gap: null as { halfWidth: number; halfHeight: number } | null, labelAt: null as unknown }))

vi.mock('./layout', async (original) => {
  const real = await original<typeof import('./layout')>()
  const layoutEdge: typeof real.layoutEdge = (route, style, options) => {
    drawn.gap = options.label ?? null
    const laid = real.layoutEdge(route, style, options)
    drawn.labelAt = { shown: laid.labelShown, segments: laid.segments }
    return laid
  }
  return { ...real, layoutEdge }
})

vi.mock('@react-three/drei', async (original) => {
  const { useImperativeHandle } = await import('react')
  return {
    ...(await original<typeof import('@react-three/drei')>()),
    // The text renderer's object, as far as a label touches it; it never says how large its text came out.
    Text: ({ ref, fontSize }: { ref?: React.Ref<unknown>; fontSize: number }) => {
      useImperativeHandle(ref, () => ({ fillOpacity: 1, renderOrder: 0, color: '' }), [])
      drawn.fontSize = fontSize
      return null
    },
  }
})

import { EdgeMesh } from './EdgeMesh'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0

/** Two shapes and the connector `pq` between them with a text of three words, in this style. */
function diagram(style: Partial<EdgeStyle>): ArchDocument {
  const made = createDocument('bare')
  made.nodes.p = createNode({ id: 'p', x: 0, z: 0, layerId: made.layers[0].id })
  made.nodes.q = createNode({ id: 'q', x: 700, z: 0, layerId: made.layers[0].id })
  made.edges.pq = createEdge({ id: 'pq', source: 'p', target: 'q', label: 'sends each parcel', style })
  return made
}

/** The connector of this style, drawn in the 2D view (`flat`) or in the 3D view. */
function draw(style: Partial<EdgeStyle>, flat: boolean): void {
  act(() => useDoc.getState().setDocument(diagram(style)))
  const doc = useDoc.getState().doc
  const layer = doc.layers[0].id
  const route = getRoutes(doc).get('pq')
  if (!route) throw new Error('the connector has no route')
  act(() => {
    store = root.render(
      <EdgeMesh edge={doc.edges.pq} route={route} background={doc.settings.background} sheets={[]} sourceLayerId={layer} targetLayerId={layer} flat={flat} interactive plain={false} factory={false} order={0} departing={false} />,
    )
  })
  step()
}

function step(): void {
  time += 1 / 60
  act(() => store.getState().advance(time))
}

/** How many plates the scene draws under the text of the connector. */
function plates(): number {
  let count = 0
  store.getState().scene.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (mesh.isMesh && mesh.geometry.type === 'ShapeGeometry') count++
  })
  return count
}

/** What the line was laid out with and to: the room for the text, the size of the text and the pieces of the line. */
function laidOut(): string {
  return JSON.stringify(drawn)
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  time = 0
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
  act(() => useUI.getState().select({ edgeIds: [], nodeIds: [] }))
  act(() => useUI.setState({ hoveredEdgeId: null }))
  act(() => useDoc.getState().setDocument(createDocument()))
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

const BARE: Partial<EdgeStyle> = { textBackground: NO_TEXT_PLATE }

describe.each([
  ['the 2D view', true],
  ['the 3D view', false],
])('a connector that says that no plate is drawn under its text, in %s', (_, flat) => {
  it.each<[string, Partial<EdgeStyle>, () => void]>([
    ['at rest', {}, () => {}],
    ['selected', {}, () => act(() => useUI.getState().select({ edgeIds: ['pq'], nodeIds: [] }))],
    ['under the pointer', {}, () => act(() => useUI.setState({ hoveredEdgeId: 'pq' }))],
    ['faint', { opacity: 0.25 }, () => {}],
    ['in a colour of its text', { textColor: '#ffe066' }, () => {}],
  ])('draws no plate %s, where the same connector with nothing said draws one', (_, style, enter) => {
    draw(style, flat)
    enter()
    step()
    expect(plates()).toBe(1)
    draw({ ...style, ...BARE }, flat)
    enter()
    step()
    step()
    expect(plates()).toBe(0)
  })

  it('lays its line out as the same connector with nothing said: the same room for the text, the same pieces of line', () => {
    draw({}, flat)
    const usual = laidOut()
    expect(drawn.gap).not.toBeNull()
    expect(drawn.gap!.halfWidth).toBeGreaterThan(20)
    draw(BARE, flat)
    expect(laidOut()).toBe(usual)
  })
})
