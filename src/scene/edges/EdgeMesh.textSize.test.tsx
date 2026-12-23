// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { connectorTextSize } from '../../model/textSize'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { LABEL_FONTS, labelFont } from '../fonts'
import { MONO_ADVANCE } from '../../look/mono'
import { EDGE_LABEL, estimateLabel } from './look'

/**
 * The text on a connector at the size that its connector or its drawing says: the real component in a scene
 * with no graphics card behind it. What is checked is the size the text renderer is handed, the plate that is
 * drawn under the text and the room the line is laid out to leave for it.
 */

/** What the connector handed on in its last drawing: the size and the font file of its text, and the room its line leaves for the plate. */
const drawn = vi.hoisted(() => ({ fontSize: 0, font: '', gap: null as { halfWidth: number; halfHeight: number } | null }))

vi.mock('./layout', async (original) => {
  const real = await original<typeof import('./layout')>()
  const layoutEdge: typeof real.layoutEdge = (route, style, options) => {
    drawn.gap = options.label ?? null
    return real.layoutEdge(route, style, options)
  }
  return { ...real, layoutEdge }
})

vi.mock('@react-three/drei', async (original) => {
  const { useImperativeHandle } = await import('react')
  return {
    ...(await original<typeof import('@react-three/drei')>()),
    // The text renderer's object, as far as a label touches it; it never says how large its text came out.
    Text: ({ ref, fontSize, font }: { ref?: React.Ref<unknown>; fontSize: number; font: string }) => {
      useImperativeHandle(ref, () => ({ fillOpacity: 1, renderOrder: 0, color: '' }), [])
      drawn.fontSize = fontSize
      drawn.font = font
      return null
    },
  }
})

import { EdgeMesh } from './EdgeMesh'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

const TEXT = 'reads'
let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore

/** Two shapes and the connector `ab` between them, which says this size for its text, or none. */
function diagram(own?: number): ArchDocument {
  const made = createDocument('mesh')
  made.nodes.a = createNode({ id: 'a', x: 0, z: 0, layerId: made.layers[0].id })
  made.nodes.b = createNode({ id: 'b', x: 600, z: 0, layerId: made.layers[0].id })
  made.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', label: TEXT, style: own === undefined ? {} : { fontSize: own } })
  return made
}

/** The connector of the document in the store, drawn in the 2D view (`flat`) or in the 3D view. */
function draw(flat: boolean): void {
  const doc = useDoc.getState().doc
  const layer = doc.layers[0].id
  const route = getRoutes(doc).get('ab')
  if (!route) throw new Error('the connector has no route')
  act(() => {
    store = root.render(
      <EdgeMesh edge={doc.edges.ab} route={route} background={doc.settings.background} sheets={[]} sourceLayerId={layer} targetLayerId={layer} flat={flat} interactive={false} plain={false} factory order={0} departing={false} />,
    )
  })
  act(() => store.getState().advance(1 / 60))
}

/** Half the width and half the height of the plate under the text, as the scene has it. */
function plate(): { halfWidth: number; halfHeight: number } {
  const plates: THREE.Mesh[] = []
  store.getState().scene.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (mesh.isMesh && mesh.geometry.type === 'ShapeGeometry') plates.push(mesh)
  })
  expect(plates).toHaveLength(1)
  plates[0].geometry.computeBoundingBox()
  const size = plates[0].geometry.boundingBox!.getSize(new THREE.Vector3())
  return { halfWidth: size.x / 2, halfHeight: size.y / 2 }
}

/** What a block of the text at this size needs: the plate, which is also the room the line leaves. */
function roomAt(size: number): { halfWidth: number; halfHeight: number } {
  const block = estimateLabel(TEXT, size)
  return { halfWidth: block.width / 2 + EDGE_LABEL.padX, halfHeight: block.height / 2 + EDGE_LABEL.padY }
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
})

afterEach(() => {
  act(() => root.unmount())
  act(() => useDoc.getState().setDocument(createDocument()))
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe.each([
  ['the 2D view', true],
  ['the 3D view', false],
])('the text on a connector in %s', (_, flat) => {
  it.each([
    ['the usual size where neither the connector nor its drawing says one', undefined, undefined],
    ['the size its drawing says for every connector', undefined, 20],
    ['its own size where it says one, whatever its drawing says', 26, 20],
  ])('is drawn at %s, on a plate and with room in its line for a block of that size', (_, own, ofDrawing) => {
    const doc = diagram(own)
    if (ofDrawing !== undefined) doc.settings.connectorFontSize = ofDrawing
    act(() => useDoc.getState().setDocument(doc))
    draw(flat)
    const size = connectorTextSize(useDoc.getState().doc.edges.ab, useDoc.getState().doc.settings)
    expect(size).toBe(own ?? ofDrawing ?? size)
    expect(drawn.fontSize).toBe(size)
    expect(drawn.gap).toEqual(roomAt(size))
    const { halfWidth, halfHeight } = plate()
    expect([halfWidth, halfHeight]).toEqual([expect.closeTo(roomAt(size).halfWidth, 3), expect.closeTo(roomAt(size).halfHeight, 3)])
  })

  it('follows its drawing at once when the drawing says another size while the connector is drawn', () => {
    act(() => useDoc.getState().setDocument(diagram()))
    draw(flat)
    act(() => useDoc.getState().updateSettings({ connectorFontSize: 20 }))
    act(() => store.getState().advance(2 / 60))
    expect(drawn.fontSize).toBe(20)
    expect(drawn.gap).toEqual(roomAt(20))
  })
})

/** The same diagram with the connector saying the monospace font for its text. */
function inMono(): ArchDocument {
  const made = diagram()
  made.edges.ab.style.font = 'mono'
  return made
}

describe.each([
  ['the 2D view', true],
  ['the 3D view', false],
])('the text on a connector that says the monospace font, in %s', (_, flat) => {
  it('is handed to the text renderer in the regular file of that font, and in the usual file where the connector says none', () => {
    act(() => useDoc.getState().setDocument(inMono()))
    draw(flat)
    expect(drawn.font).toBe(labelFont(false, false, 'mono'))
    act(() => useDoc.getState().setDocument(diagram()))
    draw(flat)
    expect(drawn.font).toBe(LABEL_FONTS.regular)
  })

  it('stands on a plate, and with room in its line, as wide as its letters in that font', () => {
    act(() => useDoc.getState().setDocument(inMono()))
    draw(flat)
    const size = connectorTextSize(useDoc.getState().doc.edges.ab, useDoc.getState().doc.settings)
    const usual = roomAt(size)
    const wide = (TEXT.length * size * MONO_ADVANCE) / 2 + EDGE_LABEL.padX
    expect(wide).toBeGreaterThan(usual.halfWidth + 4)
    expect(drawn.gap).toEqual({ halfWidth: wide, halfHeight: usual.halfHeight })
    const { halfWidth, halfHeight } = plate()
    expect([halfWidth, halfHeight]).toEqual([expect.closeTo(wide, 3), expect.closeTo(usual.halfHeight, 3)])
  })
})
